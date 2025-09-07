const { exec } = require('child_process');
const util = require('util');
const path = require('path');
const os = require('os');
const logger = require('../utils/logger');
const dummyDriveManager = require('./dummyDriveManager');

const execPromise = util.promisify(exec);

class SafeDriveDetection {
    constructor() {
        this.safetyChecks = {
            usbOnly: true,
            maxDriveSize: 2 * 1024 * 1024 * 1024 * 1024, // 2TB USB limit
            forbiddenPaths: ['/dev/sda', '/dev/nvme0n1', 'C:\\', '/boot', '/'],
            forbiddenMountPoints: ['/', '/boot', '/usr', '/var', '/home', 'C:\\Windows']
        };
        
        this.lastDetectedDrives = [];
        this.platform = process.platform;
        
        logger.info(' Safe Drive Detection initialized - REAL + DUMMY + SIMULATION');
    }

    async detectDrives(mode = 'auto') {
        logger.info(`Detecting drives in ${mode} mode on ${this.platform}`);
        
        let drives = [];
        
        switch (mode) {
            case 'dummy-only':
                drives = await this.getDummyDrives();
                break;
            case 'usb-real':
                drives = await this.detectRealUSBDrives();
                break;
            case 'simulation':
                drives = await this.getSimulationDrives();
                break;
            case 'auto':
            default:
                // Get all types: dummy drives + real USB + simulation
                const dummyDrives = await this.getDummyDrives();
                const usbDrives = await this.detectRealUSBDrives();
                const simDrives = await this.getSimulationDrives();
                drives = [...dummyDrives, ...usbDrives, ...simDrives];
                break;
        }
        
        this.lastDetectedDrives = drives;
        logger.info(` Total drives detected: ${drives.length}`);
        return drives;
    }

   async getDummyDrives() {
    try {
        const dummyConfigs = [
            {
                id: 'dummy_enterprise_ssd',
                name: 'Enterprise SSD 1TB (DUMMY - REAL FILES)',
                size: 500 * 1024 * 1024,
                type: 'DUMMY_ENTERPRISE_SSD'
            },
            {
                id: 'dummy_consumer_hdd',
                name: 'Consumer HDD 500GB (DUMMY - REAL FILES)', 
                size: 300 * 1024 * 1024,
                type: 'DUMMY_CONSUMER_HDD'
            },
            {
                id: 'dummy_usb_drive',
                name: 'USB Drive 32GB (DUMMY - REAL FILES)',
                size: 100 * 1024 * 1024,
                type: 'DUMMY_USB'
            }
        ];

        const dummyDrives = [];

        for (const config of dummyConfigs) {
            let drive = dummyDriveManager.getDummyDrive(config.id);
            
            if (!drive) {
                //  ACTUALLY CREATE the dummy drive with real files
                logger.info(` Creating missing dummy drive: ${config.id}`);
                drive = await dummyDriveManager.createDummyDrive(config);
                logger.info(`Created dummy drive with real files: ${config.id}`);
            }
            
            //  VERIFY the directory actually exists
            const fs = require('fs');
            if (!fs.existsSync(drive.path)) {
                logger.error(` Dummy drive directory missing: ${drive.path}`);
                continue; // Skip this drive if directory doesn't exist
            }

            // Convert to standard drive format
            const standardDrive = {
                id: drive.id,
                path: drive.path,
                model: drive.name,
                serial: `DUMMY-${drive.id.toUpperCase()}-${Date.now()}`,
                size: drive.size,
                type: drive.type,
                platform: 'dummy',
                transport: 'DUMMY',
                is_dummy: true,
                is_real_hardware: false,
                safe_for_testing: true,
                supports_real_wipe: true,
                recommended_method: 'dummy_multi_pass',
                nist_category: 'Clear',
                detected_at: new Date().toISOString(),
                dummy_info: {
                    files_count: drive.files?.length || 0,
                    used_space: drive.used_space || 0,
                    is_mounted: drive.is_mounted,
                    wipe_count: drive.wipe_count || 0,
                    last_wiped: drive.last_wiped || null,
                    directory_exists: fs.existsSync(drive.path) //  Verify existence
                },
                description: 'Dummy drive with real files - performs actual file operations safely'
            };

            dummyDrives.push(standardDrive);
        }

        logger.info(` Found ${dummyDrives.length} dummy drives with verified directories`);
        return dummyDrives;

    } catch (error) {
        logger.error('Dummy drive detection failed:', error);
        return [];
    }
}


    async detectRealUSBDrives() {
        try {
            switch (this.platform) {
                case 'linux':
                    return await this.detectLinuxUSB();
                case 'win32':
                    return await this.detectWindowsUSB();
                case 'darwin':
                    return await this.detectMacUSB();
                default:
                    logger.warn(`Platform ${this.platform} not supported for real USB detection`);
                    return [];
            }
        } catch (error) {
            logger.error('Real USB detection failed:', error);
            return []; // Safe fallback
        }
    }

    async detectLinuxUSB() {
        const { stdout } = await execPromise('lsblk -J -o NAME,SIZE,TYPE,MOUNTPOINT,MODEL,TRAN,HOTPLUG,RM,VENDOR');
        const blockDevices = JSON.parse(stdout);
        
        const usbDrives = blockDevices.blockdevices.filter(drive => {
            return this.isLinuxUSBDrive(drive) && this.isLinuxSafeForWiping(drive);
        }).map(drive => this.createLinuxUSBDriveObject(drive));
        
        logger.info(` Found ${usbDrives.length} safe Linux USB drives`);
        return usbDrives;
    }

    async detectWindowsUSB() {
        const { stdout } = await execPromise('wmic logicaldisk get size,deviceid,drivetype,volumename,description /format:csv');
        const lines = stdout.split('\n').filter(line => line.trim());
        
        const usbDrives = [];
        for (let i = 1; i < lines.length; i++) {
            const fields = lines[i].split(',');
            if (fields.length >= 5) {
                const drive = {
                    deviceId: fields[2],
                    driveType: parseInt(fields[3]),
                    size: parseInt(fields[4]),
                    volumeName: fields[5],
                    description: fields[1]
                };
                
                if (this.isWindowsUSBDrive(drive) && this.isWindowsSafeForWiping(drive)) {
                    usbDrives.push(this.createWindowsUSBDriveObject(drive));
                }
            }
        }
        
        logger.info(` Found ${usbDrives.length} safe Windows USB drives`);
        return usbDrives;
    }

    async detectMacUSB() {
        // macOS USB detection implementation
        return [];
    }

    // Linux USB validation methods
    isLinuxUSBDrive(drive) {
        const usbIndicators = [
            drive.tran === 'usb',
            drive.hotplug === true,
            drive.rm === true,
            drive.type === 'disk'
        ];
        return usbIndicators.filter(Boolean).length >= 2;
    }

    isLinuxSafeForWiping(drive) {
        const unsafeConditions = [
            drive.name === 'sda',
            drive.name === 'nvme0n1',
            drive.mountpoint === '/',
            drive.mountpoint === '/boot',
            drive.mountpoint?.includes('/home'),
            this.parseSizeToBytes(drive.size) > this.safetyChecks.maxDriveSize
        ];
        return !unsafeConditions.some(condition => condition);
    }

    createLinuxUSBDriveObject(usbDrive) {
        return {
            id: `usb_linux_${usbDrive.name}`,
            path: `/dev/${usbDrive.name}`,
            model: usbDrive.model || `USB-${usbDrive.name.toUpperCase()}`,
            vendor: usbDrive.vendor || 'Unknown',
            serial: `USB-LINUX-${usbDrive.name}-${Date.now()}`,
            size: this.parseSizeToBytes(usbDrive.size),
            type: 'USB_LINUX_REAL',
            platform: 'linux',
            transport: 'usb',
            mountpoint: usbDrive.mountpoint,
            is_usb_drive: true,
            is_real_hardware: true,
            safe_for_testing: true,
            supports_real_wipe: true,
            recommended_method: 'linux_usb_dd_wipe',
            nist_category: 'Clear',
            detected_at: new Date().toISOString()
        };
    }

    // Windows USB validation methods
    isWindowsUSBDrive(drive) {
        return drive.driveType === 2 && drive.size > 0;
    }

    isWindowsSafeForWiping(drive) {
        const unsafeConditions = [
            drive.deviceId === 'C:',
            drive.description?.includes('Fixed'),
            drive.size > this.safetyChecks.maxDriveSize
        ];
        return !unsafeConditions.some(condition => condition);
    }

    createWindowsUSBDriveObject(usbDrive) {
        return {
            id: `usb_windows_${usbDrive.deviceId.replace(':', '')}`,
            path: usbDrive.deviceId,
            model: usbDrive.volumeName || `USB-${usbDrive.deviceId}`,
            vendor: 'Windows USB',
            serial: `USB-WIN-${usbDrive.deviceId}-${Date.now()}`,
            size: usbDrive.size,
            type: 'USB_WINDOWS_REAL',
            platform: 'win32',
            is_usb_drive: true,
            is_real_hardware: true,
            safe_for_testing: true,
            supports_real_wipe: true,
            recommended_method: 'windows_usb_format_wipe',
            nist_category: 'Clear',
            detected_at: new Date().toISOString()
        };
    }

    // Simulation drives (unchanged for backwards compatibility)
    async getSimulationDrives() {
        const simulationDrives = [
            {
                id: "sim_nvme0n1",
                path: "/dev/null",
                model: "Samsung SSD 970 EVO Plus (SIMULATION)",
                serial: "SIM-S6S2NS0T123456",
                size: 1000204886016,
                type: "NVMe_SIMULATION",
                platform: 'simulation',
                is_simulation: true,
                safe_for_testing: true,
                recommended_method: "nvme_sanitize_crypto",
                nist_category: "Purge",
                detected_at: new Date().toISOString(),
                description: "100% safe simulation - no real operations"
            },
            {
                id: "sim_sda",
                path: "/dev/null",
                model: "WD Blue 1TB HDD (SIMULATION)",
                serial: "SIM-WCC6Y7ST123456",
                size: 1000204886016,
                type: "SATA_HDD_SIMULATION",
                platform: 'simulation',
                is_simulation: true,
                safe_for_testing: true,
                recommended_method: "ata_secure_erase_enhanced",
                nist_category: "Purge",
                detected_at: new Date().toISOString(),
                description: "100% safe simulation - no real operations"
            }
        ];

        logger.info(` Loaded ${simulationDrives.length} simulation drives`);
        return simulationDrives;
    }

    parseSizeToBytes(sizeStr) {
        if (!sizeStr) return 0;
        const units = { 'K': 1024, 'M': 1024**2, 'G': 1024**3, 'T': 1024**4 };
        const match = sizeStr.toString().match(/^(\d+(?:\.\d+)?)(K|M|G|T)?$/);
        if (!match) return parseInt(sizeStr) || 0;
        const [, size, unit] = match;
        return Math.floor(parseFloat(size) * (units[unit] || 1));
    }

    // Cache methods (unchanged)
    getDriveById(driveId) {
        const drive = this.lastDetectedDrives?.find(drive => drive.id === driveId);
        logger.info(` Drive lookup: ${driveId} -> ${drive ? 'FOUND' : 'NOT_FOUND'}`);
        return drive;
    }

    getAllCachedDrives() {
        return this.lastDetectedDrives || [];
    }

    getCacheInfo() {
        return {
            cached_drives_count: this.lastDetectedDrives?.length || 0,
            cached_drive_ids: this.lastDetectedDrives?.map(d => d.id) || [],
            platforms: [...new Set(this.lastDetectedDrives?.map(d => d.platform) || [])],
            real_drives: this.lastDetectedDrives?.filter(d => d.is_real_hardware).length || 0,
            dummy_drives: this.lastDetectedDrives?.filter(d => d.is_dummy).length || 0,
            simulated_drives: this.lastDetectedDrives?.filter(d => d.is_simulation).length || 0
        };
    }

    async getDriveByIdFresh(driveId) {
        logger.info(` Fresh detection requested for drive: ${driveId}`);
        const drives = await this.detectDrives('auto');
        return drives.find(drive => drive.id === driveId);
    }
}

module.exports = new SafeDriveDetection();
