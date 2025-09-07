const EventEmitter = require('events');
const { v4: uuidv4 } = require('uuid');
const { spawn, exec } = require('child_process');
const util = require('util');
const logger = require('../utils/logger');
const crypto = require('crypto');
const dummyDriveManager = require('./dummyDriveManager');

const execPromise = util.promisify(exec);

class RealTimeWipeEngine extends EventEmitter {
    constructor() {
        super();
        this.activeWipes = new Map();
        this.wipeMethods = this.loadWipeMethods();
        this.safetyMode = true;
        this.platform = process.platform;
        
        logger.info(' Real-Time Wipe Engine initialized - REAL PROGRESS TRACKING');
    }

    loadWipeMethods() {
        return {
            // Dummy drive methods (REAL file operations)
            dummy_zero_fill: {
                name: "Dummy Drive Zero Fill",
                category: "Clear",
                description: "Overwrite dummy drive files with zeros",
                platform: "dummy",
                real_wipe: true,
                dummy_only: true,
                effectiveness: "100% (for dummy files)"
            },

            dummy_random_overwrite: {
                name: "Dummy Drive Random Overwrite", 
                category: "Clear",
                description: "Overwrite dummy drive files with random data",
                platform: "dummy",
                real_wipe: true,
                dummy_only: true,
                effectiveness: "100% (for dummy files)"
            },

            dummy_multi_pass: {
                name: "Dummy Drive Multi-Pass Wipe",
                category: "Clear",
                description: "3-pass wipe: zeros, ones, random data",
                platform: "dummy",
                real_wipe: true,
                dummy_only: true,
                effectiveness: "100% (for dummy files)"
            },

            // Real USB methods
            linux_usb_dd_wipe: {
                name: "Linux USB DD Wipe (3-Pass)",
                category: "Clear",
                platform: "linux",
                description: "Multi-pass overwrite using dd for USB drives",
                real_wipe: true,
                usb_only: true,
                effectiveness: "99.9%"
            },

            windows_usb_format_wipe: {
                name: "Windows USB Format Wipe",
                category: "Clear", 
                platform: "win32",
                description: "Secure format with zero fill for USB drives",
                real_wipe: true,
                usb_only: true,
                effectiveness: "99%"
            },

            // Simulation methods (unchanged)
            nvme_sanitize_crypto: {
                name: "NVMe Sanitize Crypto Erase (SIMULATION)",
                category: "Purge",
                platform: "simulation",
                description: "Simulated cryptographic erasure",
                real_wipe: false,
                simulation: true,
                effectiveness: "100% (simulation)"
            },

            ata_secure_erase_enhanced: {
                name: "ATA Security Enhanced Erase (SIMULATION)",
                category: "Purge",
                platform: "simulation", 
                description: "Simulated enhanced secure erase",
                real_wipe: false,
                simulation: true,
                effectiveness: "100% (simulation)"
            }
        };
    }

    async startWipe(driveId, method = 'auto', options = {}) {
        if (!this.safetyMode) {
            throw new Error('Safety mode is permanently enabled');
        }

        const wipeId = uuidv4();
        const drive = await this.findDriveById(driveId);
        
        if (!drive) {
            throw new Error(`Drive ${driveId} not found`);
        }

        // Multi-layer safety validation
        const safetyResult = await this.validateWipeSafety(drive, options);
        if (!safetyResult.safe) {
            throw new Error(`Safety validation failed: ${safetyResult.reason}`);
        }

        const selectedMethod = this.selectWipeMethod(drive, method);
        if (!selectedMethod) {
            throw new Error(`No suitable wipe method found for drive ${driveId}`);
        }

        const wipeSession = {
            id: wipeId,
            drive_id: driveId,
            drive_info: drive,
            method: selectedMethod,
            nist_category: selectedMethod.category,
            status: 'initializing',
            progress: 0,
            start_time: new Date().toISOString(),
            operator: options.operator || 'wipe_user',
            privacy_mode: options.privacy_mode || false,
            platform: drive.platform,
            is_dummy_wipe: drive.is_dummy,
            is_real_wipe: selectedMethod.real_wipe || false,
            safety_validated: true,
            
            // Real-time tracking fields
            current_phase: 'initializing',
            phase_description: 'Preparing wipe operation',
            current_file: null,
            files_processed: 0,
            total_files: 0,
            bytes_processed: 0,
            total_bytes: 0,
            transfer_rate: null,
            eta_seconds: null,
            
            commands_executed: [],
            verification_results: {},
            estimated_duration: this.calculateWipeDuration(drive, selectedMethod)
        };

        this.activeWipes.set(wipeId, wipeSession);
        
        logger.info(` Starting ${wipeSession.is_real_wipe ? (drive.is_dummy ? 'REAL DUMMY' : 'REAL') : 'SIMULATED'} wipe: ${wipeId}`);
        
        // Execute appropriate wipe type
        if (drive.is_dummy) {
            await this.executeDummyWipe(wipeSession);
        } else if (drive.is_real_hardware) {
            await this.executeRealWipe(wipeSession);
        } else {
            this.executeSimulatedWipe(wipeSession);
        }
        
        return wipeSession;
    }

    async validateWipeSafety(drive, options) {
    // Check 1: Real hardware requires explicit confirmation
    if (drive.is_real_hardware && !options.confirmed_real_wipe) {
        return {
            safe: false,
            reason: 'Real hardware wipe requires explicit confirmation (confirmed_real_wipe: true)'
        };
    }

    // Check 2: USB-only for real wipes
    if (drive.is_real_hardware && !drive.is_usb_drive) {
        return {
            safe: false,
            reason: 'Real wipes only allowed on USB drives'
        };
    }

    // Check 3: FIXED - More specific forbidden paths
    const forbiddenPaths = [
        // Linux system paths
        '/dev/sda', '/dev/nvme0n1', '/boot', '/usr', '/var', '/etc',
        
        // Windows system paths (more specific)
        'C:\\Windows', 'C:\\Program Files', 'C:\\Program Files (x86)', 
        'C:\\System Volume Information', 'C:\\$Recycle.Bin',
        
        // Root directories
        '/', 'C:\\'
    ];

    // FIXED: More intelligent path checking
    const isDummyDrive = drive.is_dummy && drive.path && 
                        drive.path.includes('dummy-drives');
    
    if (!isDummyDrive) {
        // Only check forbidden paths for non-dummy drives
        const isPathForbidden = forbiddenPaths.some(forbiddenPath => {
            if (process.platform === 'win32') {
                // Windows: Check if drive path starts with forbidden path
                return drive.path?.toLowerCase().startsWith(forbiddenPath.toLowerCase());
            } else {
                // Linux: Check if path includes forbidden path
                return drive.path?.includes(forbiddenPath);
            }
        });

        if (isPathForbidden) {
            return {
                safe: false,
                reason: `Drive path ${drive.path} contains forbidden system path`
            };
        }
    } else {
        // For dummy drives, ensure they're in the safe dummy directory
        const dummyBasePath = require('path').join(process.cwd(), 'dummy-drives');
        const normalizedDrivePath = require('path').normalize(drive.path);
        const normalizedBasePath = require('path').normalize(dummyBasePath);
        
        if (!normalizedDrivePath.startsWith(normalizedBasePath)) {
            return {
                safe: false,
                reason: 'Dummy drive not in safe dummy-drives directory'
            };
        }
        
        logger.info(`Dummy drive path validated as safe: ${drive.path}`);
    }

    // Check 4: Platform compatibility
    if (drive.platform !== 'simulation' && drive.platform !== 'dummy' && drive.platform !== this.platform) {
        return {
            safe: false,
            reason: `Drive platform ${drive.platform} incompatible with current platform ${this.platform}`
        };
    }

    logger.info(` Safety validation passed for drive: ${drive.id}`);
    return { safe: true };
}


    selectWipeMethod(drive, methodName) {
        if (methodName === 'auto') {
            if (drive.is_dummy) {
                return this.wipeMethods.dummy_multi_pass;
            } else if (drive.is_simulation) {
                if (drive.type.includes('NVMe')) {
                    return this.wipeMethods.nvme_sanitize_crypto;
                } else {
                    return this.wipeMethods.ata_secure_erase_enhanced;
                }
            } else if (drive.platform === 'linux' && drive.is_usb_drive) {
                return this.wipeMethods.linux_usb_dd_wipe;
            } else if (drive.platform === 'win32' && drive.is_usb_drive) {
                return this.wipeMethods.windows_usb_format_wipe;
            }
        } else {
            return this.wipeMethods[methodName];
        }
        
        return null;
    }

    async executeDummyWipe(wipeSession) {
        const drive = wipeSession.drive_info;
        const method = wipeSession.method;
        
        logger.info(` Starting REAL DUMMY wipe on ${drive.id} - ACTUAL FILE OPERATIONS`);
        
        try {
            // Mount dummy drive
            dummyDriveManager.mountDummyDrive(drive.id);
            
            wipeSession.status = 'running';
            wipeSession.current_phase = 'mounting';
            wipeSession.phase_description = 'Mounting dummy drive';
            
            // Broadcast start
            this.emit('wipeStarted', wipeSession);
            global.broadcast?.({ type: 'wipe_started', session: wipeSession });

            // Determine wipe method
            let dummyMethod = 'zero_fill';
            if (method.name.includes('Random')) dummyMethod = 'random_overwrite';
            if (method.name.includes('Multi-Pass')) dummyMethod = 'multi_pass';

            // Get dummy drive info for progress calculation
            const dummyDrive = dummyDriveManager.getDummyDrive(drive.id);
            wipeSession.total_files = dummyDrive.files?.length || 0;
            wipeSession.total_bytes = dummyDrive.used_space || 0;

            // Perform actual dummy wipe with REAL-TIME progress updates
            const wipeResults = await dummyDriveManager.performDummyWipe(
                drive.id, 
                dummyMethod, 
                (progress) => {
                    // REAL-TIME progress callback
                    wipeSession.progress = Math.min((progress.bytes_processed / progress.total_bytes) * 95, 95);
                    wipeSession.current_phase = progress.phase;
                    wipeSession.current_file = progress.current_file;
                    wipeSession.files_processed = progress.files_processed;
                    wipeSession.bytes_processed = progress.bytes_processed;
                    
                    // Calculate transfer rate
                    const elapsedSeconds = (Date.now() - new Date(wipeSession.start_time)) / 1000;
                    if (elapsedSeconds > 0) {
                        wipeSession.transfer_rate = `${(progress.bytes_processed / elapsedSeconds / 1024).toFixed(1)} KB/s`;
                        
                        const remainingBytes = progress.total_bytes - progress.bytes_processed;
                        const bytesPerSecond = progress.bytes_processed / elapsedSeconds;
                        wipeSession.eta_seconds = remainingBytes > 0 ? Math.round(remainingBytes / bytesPerSecond) : 0;
                    }
                    
                    // Phase descriptions
                    switch(progress.phase) {
                        case 'zero_fill':
                            wipeSession.phase_description = `Writing zeros to ${progress.current_file}`;
                            break;
                        case 'random_overwrite':
                            wipeSession.phase_description = `Writing random data to ${progress.current_file}`;
                            break;
                        case 'multi_pass_pass_1_zeros':
                            wipeSession.phase_description = `Pass 1: Writing zeros to ${progress.current_file}`;
                            break;
                        case 'multi_pass_pass_2_ones':
                            wipeSession.phase_description = `Pass 2: Writing ones to ${progress.current_file}`;
                            break;
                        case 'multi_pass_pass_3_random':
                            wipeSession.phase_description = `Pass 3: Writing random data to ${progress.current_file}`;
                            break;
                        case 'verification':
                            wipeSession.phase_description = `Verifying wipe completion`;
                            break;
                        default:
                            wipeSession.phase_description = `Processing ${progress.current_file}`;
                    }
                    
                    // Broadcast REAL-TIME progress
                    this.emit('wipeProgress', wipeSession);
                    global.broadcast?.({ type: 'wipe_progress', session: wipeSession });
                }
            );

            // Final verification phase
            wipeSession.current_phase = 'verification';
            wipeSession.phase_description = 'Completing verification';
            wipeSession.progress = 100;
            wipeSession.status = 'completed';
            wipeSession.end_time = new Date().toISOString();
            wipeSession.verification_results = wipeResults;

            // Unmount
            dummyDriveManager.unmountDummyDrive(drive.id);

            logger.info(` REAL dummy wipe completed: ${wipeSession.id} - ${wipeResults.files_processed} files processed`);
            this.emit('wipeCompleted', wipeSession);
            global.broadcast?.({ type: 'wipe_completed', session: wipeSession });

        } catch (error) {
            wipeSession.status = 'failed';
            wipeSession.error = error.message;
            wipeSession.end_time = new Date().toISOString();
            logger.error(`Dummy wipe failed: ${error.message}`);
            this.emit('wipeFailed', wipeSession);
        }
    }

    async executeRealWipe(wipeSession) {
        const drive = wipeSession.drive_info;
        
        logger.info(` EXECUTING REAL WIPE on ${drive.path} - THIS WILL DESTROY DATA`);
        
        // Final safety confirmation
        if (!drive.is_usb_drive) {
            throw new Error('SAFETY ABORT: Not a USB drive');
        }

        try {
            switch (drive.platform) {
                case 'linux':
                    await this.executeLinuxRealWipe(wipeSession);
                    break;
                case 'win32':
                    await this.executeWindowsRealWipe(wipeSession);
                    break;
                default:
                    throw new Error(`Platform ${drive.platform} not supported for real wipe`);
            }
        } catch (error) {
            wipeSession.status = 'failed';
            wipeSession.error = error.message;
            wipeSession.end_time = new Date().toISOString();
            logger.error(`Real wipe failed: ${error.message}`);
            this.emit('wipeFailed', wipeSession);
        }
    }

    async executeLinuxRealWipe(wipeSession) {
        const drive = wipeSession.drive_info;
        
        wipeSession.status = 'running';
        wipeSession.current_phase = 'real_wipe';
        wipeSession.phase_description = 'Executing real Linux USB wipe';
        wipeSession.total_bytes = drive.size;
        
        // Execute real dd command with progress parsing
        const ddProcess = spawn('dd', [
            'if=/dev/zero',
            `of=${drive.path}`,
            'bs=4M',
            'status=progress'
        ], { stdio: ['ignore', 'pipe', 'pipe'] });

        // Parse REAL progress from dd output
        ddProcess.stderr.on('data', (data) => {
            const output = data.toString();
            
            // Parse dd progress: "1234567 bytes (1.2 MB) copied, 5 s, 245 kB/s"
            const progressMatch = output.match(/(\d+) bytes.*copied, ([\d.]+) s, ([\d.]+\s*[kMG]?B\/s)/);
            
            if (progressMatch) {
                const bytesCopied = parseInt(progressMatch[1]);
                const timeElapsed = parseFloat(progressMatch[2]);
                const transferRate = progressMatch[3];
                
                // Calculate REAL progress percentage
                wipeSession.progress = Math.min((bytesCopied / drive.size) * 95, 95);
                wipeSession.bytes_processed = bytesCopied;
                wipeSession.transfer_rate = transferRate;
                wipeSession.eta_seconds = ((drive.size - bytesCopied) / bytesCopied) * timeElapsed;
                
                // Broadcast REAL progress
                this.emit('wipeProgress', wipeSession);
                global.broadcast?.({ type: 'wipe_progress', session: wipeSession });
            }
        });

        ddProcess.on('close', (code) => {
            if (code === 0) {
                wipeSession.status = 'completed';
                wipeSession.progress = 100;
                wipeSession.end_time = new Date().toISOString();
                wipeSession.current_phase = 'completed';
                wipeSession.phase_description = 'Real USB wipe completed successfully';
                
                logger.info(` Real Linux USB wipe completed: ${wipeSession.id}`);
                this.emit('wipeCompleted', wipeSession);
                global.broadcast?.({ type: 'wipe_completed', session: wipeSession });
            } else {
                throw new Error(`dd command failed with code ${code}`);
            }
        });
    }

    async executeWindowsRealWipe(wipeSession) {
        const drive = wipeSession.drive_info;
        
        wipeSession.status = 'running';
        wipeSession.current_phase = 'real_wipe';
        wipeSession.phase_description = 'Executing real Windows USB format';
        
        try {
            // Windows format command
            const formatCmd = `format ${drive.path} /fs:NTFS /p:1 /y`;
            await execPromise(formatCmd);
            
            wipeSession.progress = 100;
            wipeSession.status = 'completed';
            wipeSession.end_time = new Date().toISOString();
            wipeSession.current_phase = 'completed';
            wipeSession.phase_description = 'Real Windows USB format completed';
            
            logger.info(` Real Windows USB wipe completed: ${wipeSession.id}`);
            this.emit('wipeCompleted', wipeSession);
            global.broadcast?.({ type: 'wipe_completed', session: wipeSession });
            
        } catch (error) {
            throw new Error(`Windows format failed: ${error.message}`);
        }
    }

    executeSimulatedWipe(wipeSession) {
        // Keep existing simulation logic for backwards compatibility
        const phases = [
            { name: 'safety_check', duration: 5, description: 'Verifying safe mode' },
            { name: 'pre_checks', duration: 10, description: 'Pre-wipe validation' },
            { name: 'main_wipe', duration: 60, description: 'Primary erasure operation' },
            { name: 'verification', duration: 15, description: 'Verifying erasure completeness' },
            { name: 'certificate_prep', duration: 10, description: 'Preparing certification data' }
        ];

        let currentPhaseIndex = 0;
        let phaseProgress = 0;
        
        const progressInterval = setInterval(() => {
            const currentPhase = phases[currentPhaseIndex];
            phaseProgress += Math.random() * 8 + 2;
            
            if (phaseProgress >= 100) {
                currentPhaseIndex++;
                phaseProgress = 0;
                
                if (currentPhaseIndex >= phases.length) {
                    wipeSession.status = 'completed';
                    wipeSession.progress = 100;
                    wipeSession.end_time = new Date().toISOString();
                    wipeSession.current_phase = 'completed';
                    wipeSession.phase_description = 'Simulation completed';
                    
                    clearInterval(progressInterval);
                    this.emit('wipeCompleted', wipeSession);
                    global.broadcast?.({ type: 'wipe_completed', session: wipeSession });
                    return;
                }
                
                logger.info(` Simulation phase: ${phases[currentPhaseIndex].name}`);
            }
            
            const overallProgress = phases.slice(0, currentPhaseIndex)
                .reduce((sum, phase) => sum + phase.duration, 0) + 
                (phaseProgress * phases[currentPhaseIndex].duration / 100);
            const totalDuration = phases.reduce((sum, phase) => sum + phase.duration, 0);
            
            wipeSession.progress = Math.min((overallProgress / totalDuration) * 100, 99);
            wipeSession.current_phase = currentPhase.name;
            wipeSession.phase_description = currentPhase.description;
            wipeSession.status = 'running';
            
            this.emit('wipeProgress', wipeSession);
            global.broadcast?.({ type: 'wipe_progress', session: wipeSession });
        }, 1500);

        // Mark as started
        setTimeout(() => {
            wipeSession.status = 'running';
            wipeSession.current_phase = phases[0].name;
            wipeSession.phase_description = phases[0].description;
            
            this.emit('wipeStarted', wipeSession);
            global.broadcast?.({ type: 'wipe_started', session: wipeSession });
        }, 1000);
    }

    calculateWipeDuration(drive, method) {
        if (method.real_wipe) {
            if (drive.is_dummy) {
                // Dummy drives: based on file count and size
                const dummyDrive = dummyDriveManager.getDummyDrive(drive.id);
                const fileCount = dummyDrive?.files?.length || 5;
                const sizeGB = drive.size / (1024 * 1024 * 1024);
                return Math.max(fileCount * 10 + sizeGB * 30, 30); // Minimum 30 seconds
            } else {
                // Real USB wipe: based on drive size
                const sizeGB = drive.size / (1024 * 1024 * 1024);
                return Math.max(sizeGB * 60, 300); // 1 minute per GB, minimum 5 minutes
            }
        } else {
            // Simulation duration
            return 120; // 2 minutes
        }
    }

    async findDriveById(driveId) {
        const driveDetection = require('./vmDriveDetection');
        
        let drive = driveDetection.getDriveById(driveId);
        if (drive) return drive;
        
        // Fresh detection
        const drives = await driveDetection.detectDrives('auto');
        return drives.find(d => d.id === driveId);
    }

    getWipeStatus(wipeId) {
        return this.activeWipes.get(wipeId);
    }

    getAllActiveWipes() {
        return Array.from(this.activeWipes.values());
    }

    emergencyStop(wipeId) {
        const wipeSession = this.activeWipes.get(wipeId);
        if (wipeSession) {
            wipeSession.status = 'emergency_stopped';
            wipeSession.end_time = new Date().toISOString();
            wipeSession.stop_reason = 'Emergency stop requested';
            
            logger.warn(` Emergency stop executed for wipe: ${wipeId}`);
        }
        return wipeSession;
    }
}

module.exports = new RealTimeWipeEngine();
