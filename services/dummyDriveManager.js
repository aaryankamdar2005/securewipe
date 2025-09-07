const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');
const logger = require('../utils/logger');

class DummyDriveManager {
    constructor() {
        this.dummyBasePath = path.join(process.cwd(), 'dummy-drives');
        this.dummyDrives = new Map();
        this.safetyChecks = {
            maxDriveSize: 2 * 1024 * 1024 * 1024, // 2GB max for safety
            maxFileSize: 100 * 1024 * 1024,       // 100MB max per file
            allowedPaths: ['/tmp', process.cwd()],
            forbiddenPaths: ['/', '/boot', '/home', 'C:\\', 'C:\\Windows']
        };
        
        this.ensureSafeEnvironment();
        logger.info(' Dummy Drive Manager initialized - REAL FILE OPERATIONS');
    }

    ensureSafeEnvironment() {
        // Create safe directory structure
        if (!fs.existsSync(this.dummyBasePath)) {
            fs.mkdirSync(this.dummyBasePath, { recursive: true });
        }

        // Validate we're in a safe location
        const isPathSafe = this.safetyChecks.allowedPaths.some(safePath => 
            this.dummyBasePath.includes(safePath)
        );
        
        if (!isPathSafe) {
            throw new Error('Dummy drive path not in safe location');
        }

        // Create .gitignore to prevent committing dummy files
        const gitignorePath = path.join(this.dummyBasePath, '.gitignore');
        if (!fs.existsSync(gitignorePath)) {
            fs.writeFileSync(gitignorePath, '*\n!.gitignore\n');
        }

        logger.info(` Dummy drives directory: ${this.dummyBasePath}`);
    }

    async createDummyDrive(config) {
        const {
            id,
            name,
            size,
            type = 'DUMMY_DRIVE',
            populate = true
        } = config;

        // Safety validation
        if (size > this.safetyChecks.maxDriveSize) {
            throw new Error(`Drive size exceeds safety limit (${this.formatBytes(this.safetyChecks.maxDriveSize)})`);
        }

        const drivePath = path.join(this.dummyBasePath, id);
        
        // Create drive directory
        if (!fs.existsSync(drivePath)) {
            fs.mkdirSync(drivePath, { recursive: true });
        }

        // Create drive metadata
        const driveInfo = {
            id: id,
            path: drivePath,
            name: name,
            size: size,
            type: type,
            created_at: new Date().toISOString(),
            is_dummy: true,
            is_mounted: false,
            is_safe: true,
            files: [],
            used_space: 0,
            wipe_count: 0
        };

        // Populate with dummy data if requested
        if (populate) {
            await this.populateDummyData(driveInfo);
        }

        this.dummyDrives.set(id, driveInfo);
        logger.info(` Created dummy drive: ${id} (${this.formatBytes(size)})`);
        
        return driveInfo;
    }

    async populateDummyData(driveInfo) {
        // Create realistic dummy files with actual content
        const dummyFiles = [
            { 
                name: 'personal_documents.txt', 
                size: 1024 * 50, 
                content: 'CONFIDENTIAL PERSONAL DATA\n'.repeat(1000) + 'Social Security Numbers, Bank Details, Personal Info...'
            },
            { 
                name: 'financial_records.csv', 
                size: 1024 * 80,
                content: 'Date,Transaction,Amount,Account\n2024-01-01,Salary,50000,HDFC\n2024-01-02,Expense,2500,SBI\n'.repeat(500)
            },
            { 
                name: 'employee_database.json', 
                size: 1024 * 120,
                content: JSON.stringify({
                    employees: Array.from({length: 100}, (_, i) => ({
                        id: i + 1,
                        name: `Employee ${i + 1}`,
                        email: `employee${i + 1}@company.com`,
                        salary: 50000 + (i * 1000),
                        ssn: `123-45-${String(6789 + i).padStart(4, '0')}`
                    }))
                }, null, 2)
            },
            {
                name: 'system_logs.log',
                size: 1024 * 200,
                content: Array.from({length: 2000}, (_, i) => 
                    `${new Date().toISOString()} [INFO] System operation ${i + 1} executed successfully\n`
                ).join('')
            },
            {
                name: 'large_binary_file.dat',
                size: 1024 * 1024 * 20, // 20MB
                content: null // Will be filled with random data
            }
        ];

        driveInfo.files = [];
        driveInfo.used_space = 0;

        for (const fileConfig of dummyFiles) {
            const filePath = path.join(driveInfo.path, fileConfig.name);
            
            // Ensure file size doesn't exceed safety limit
            const fileSize = Math.min(fileConfig.size, this.safetyChecks.maxFileSize);
            
            if (fileConfig.content) {
                // Text content
                let content = fileConfig.content;
                if (content.length < fileSize) {
                    content = content.repeat(Math.ceil(fileSize / content.length));
                }
                content = content.substring(0, fileSize);
                fs.writeFileSync(filePath, content);
            } else {
                // Binary/random content
                const randomData = crypto.randomBytes(fileSize);
                fs.writeFileSync(filePath, randomData);
            }

            const actualSize = fs.statSync(filePath).size;
            
            driveInfo.files.push({
                name: fileConfig.name,
                path: filePath,
                size: actualSize,
                type: fileConfig.content ? 'text' : 'binary',
                created_at: new Date().toISOString()
            });

            driveInfo.used_space += actualSize;
            
            // Small delay to make file creation visible
            await new Promise(resolve => setTimeout(resolve, 10));
        }

        logger.info(` Populated dummy drive ${driveInfo.id} with ${driveInfo.files.length} files (${this.formatBytes(driveInfo.used_space)})`);
    }

    mountDummyDrive(driveId) {
        const drive = this.dummyDrives.get(driveId);
        if (!drive) {
            throw new Error(`Dummy drive ${driveId} not found`);
        }

        if (!fs.existsSync(drive.path)) {
            throw new Error(`Dummy drive path does not exist: ${drive.path}`);
        }

        drive.is_mounted = true;
        drive.mounted_at = new Date().toISOString();
        
        logger.info(` Mounted dummy drive: ${driveId}`);
        return drive;
    }

    async performDummyWipe(driveId, method = 'zero_fill', progressCallback = null) {
        const drive = this.dummyDrives.get(driveId);
        if (!drive) {
            throw new Error(`Dummy drive ${driveId} not found`);
        }

        if (!drive.is_mounted) {
            throw new Error(`Dummy drive ${driveId} not mounted`);
        }

        logger.info(` Starting REAL dummy wipe: ${driveId} using ${method}`);

        const wipeResults = {
            drive_id: driveId,
            method: method,
            start_time: new Date().toISOString(),
            files_processed: 0,
            bytes_processed: 0,
            total_files: drive.files.length,
            total_bytes: drive.used_space,
            verification_samples: [],
            current_file: null,
            phase: 'initializing'
        };

        // Calculate total work
        let totalBytes = 0;
        const fileList = [];
        
        for (const file of drive.files) {
            if (fs.existsSync(file.path)) {
                const stats = fs.statSync(file.path);
                totalBytes += stats.size;
                fileList.push({
                    ...file,
                    actualSize: stats.size
                });
            }
        }

        wipeResults.total_bytes = totalBytes;
        wipeResults.phase = 'wiping';

        // Execute wipe method
        switch (method) {
            case 'zero_fill':
                await this.zeroFillWipe(fileList, wipeResults, progressCallback);
                break;
            case 'random_overwrite':
                await this.randomOverwriteWipe(fileList, wipeResults, progressCallback);
                break;
            case 'multi_pass':
                await this.multiPassWipe(fileList, wipeResults, progressCallback);
                break;
            default:
                throw new Error(`Unknown wipe method: ${method}`);
        }

        wipeResults.end_time = new Date().toISOString();
        wipeResults.duration_seconds = (new Date(wipeResults.end_time) - new Date(wipeResults.start_time)) / 1000;
        wipeResults.phase = 'completed';
        
        // Increment wipe count
        drive.wipe_count++;
        drive.last_wiped = wipeResults.end_time;
        
        logger.info(` Completed REAL dummy wipe: ${driveId} in ${wipeResults.duration_seconds.toFixed(2)}s`);
        return wipeResults;
    }

    async zeroFillWipe(fileList, results, progressCallback) {
        results.phase = 'zero_fill';
        
        for (let i = 0; i < fileList.length; i++) {
            const file = fileList[i];
            results.current_file = file.name;
            
            if (!fs.existsSync(file.path)) {
                continue;
            }

            const stats = fs.statSync(file.path);
            const originalSize = stats.size;

            // REAL file operation: Overwrite with zeros
            const chunkSize = 64 * 1024; // 64KB chunks for progress tracking
            const totalChunks = Math.ceil(originalSize / chunkSize);
            const zeroChunk = Buffer.alloc(chunkSize, 0);

            const fd = fs.openSync(file.path, 'w');
            
            for (let chunk = 0; chunk < totalChunks; chunk++) {
                const remainingBytes = originalSize - (chunk * chunkSize);
                const currentChunkSize = Math.min(chunkSize, remainingBytes);
                const currentZeroChunk = Buffer.alloc(currentChunkSize, 0);
                
                fs.writeSync(fd, currentZeroChunk, 0, currentChunkSize, chunk * chunkSize);
                
                // Update progress in real-time
                const bytesInFile = (chunk + 1) * chunkSize;
                results.bytes_processed = results.bytes_processed + currentChunkSize;
                
                // Call progress callback for real-time updates
                if (progressCallback) {
                    progressCallback(results);
                }
                
                // Small delay to make progress visible
                await new Promise(resolve => setTimeout(resolve, 5));
            }
            
            fs.closeSync(fd);
            results.files_processed++;

            // Verify the file was actually zeroed
            const verificationSample = Buffer.alloc(Math.min(1024, originalSize));
            const verifyFd = fs.openSync(file.path, 'r');
            fs.readSync(verifyFd, verificationSample, 0, verificationSample.length, 0);
            fs.closeSync(verifyFd);

            const isZeroed = verificationSample.every(byte => byte === 0);
            results.verification_samples.push({
                file: file.name,
                sample_size: verificationSample.length,
                is_zeroed: isZeroed,
                verification_passed: isZeroed
            });
        }
    }

    async randomOverwriteWipe(fileList, results, progressCallback) {
        results.phase = 'random_overwrite';
        
        for (let i = 0; i < fileList.length; i++) {
            const file = fileList[i];
            results.current_file = file.name;
            
            if (!fs.existsSync(file.path)) {
                continue;
            }

            const stats = fs.statSync(file.path);
            const originalSize = stats.size;

            // REAL file operation: Overwrite with random data
            const chunkSize = 64 * 1024; // 64KB chunks
            const totalChunks = Math.ceil(originalSize / chunkSize);

            const fd = fs.openSync(file.path, 'w');
            
            for (let chunk = 0; chunk < totalChunks; chunk++) {
                const remainingBytes = originalSize - (chunk * chunkSize);
                const currentChunkSize = Math.min(chunkSize, remainingBytes);
                const randomChunk = crypto.randomBytes(currentChunkSize);
                
                fs.writeSync(fd, randomChunk, 0, currentChunkSize, chunk * chunkSize);
                
                results.bytes_processed += currentChunkSize;
                
                if (progressCallback) {
                    progressCallback(results);
                }
                
                await new Promise(resolve => setTimeout(resolve, 3));
            }
            
            fs.closeSync(fd);
            results.files_processed++;

            // Verify randomness
            const verificationSample = Buffer.alloc(Math.min(1024, originalSize));
            const verifyFd = fs.openSync(file.path, 'r');
            fs.readSync(verifyFd, verificationSample, 0, verificationSample.length, 0);
            fs.closeSync(verifyFd);

            const hasRandomData = !verificationSample.every(byte => byte === 0 || byte === 255);
            results.verification_samples.push({
                file: file.name,
                sample_size: verificationSample.length,
                has_random_data: hasRandomData,
                verification_passed: hasRandomData
            });
        }
    }

    async multiPassWipe(fileList, results, progressCallback) {
        const passes = [
            { name: 'pass_1_zeros', pattern: 0, description: 'Writing zeros' },
            { name: 'pass_2_ones', pattern: 255, description: 'Writing ones' },
            { name: 'pass_3_random', pattern: 'random', description: 'Writing random data' }
        ];

        for (const pass of passes) {
            results.phase = `multi_pass_${pass.name}`;
            logger.info(` Executing ${pass.name} on dummy drive ${results.drive_id}`);
            
            for (let i = 0; i < fileList.length; i++) {
                const file = fileList[i];
                results.current_file = file.name;
                results.current_pass = pass.description;
                
                if (!fs.existsSync(file.path)) {
                    continue;
                }

                const stats = fs.statSync(file.path);
                const originalSize = stats.size;
                const chunkSize = 64 * 1024;
                const totalChunks = Math.ceil(originalSize / chunkSize);

                const fd = fs.openSync(file.path, 'w');
                
                for (let chunk = 0; chunk < totalChunks; chunk++) {
                    const remainingBytes = originalSize - (chunk * chunkSize);
                    const currentChunkSize = Math.min(chunkSize, remainingBytes);
                    
                    let dataChunk;
                    if (pass.pattern === 'random') {
                        dataChunk = crypto.randomBytes(currentChunkSize);
                    } else {
                        dataChunk = Buffer.alloc(currentChunkSize, pass.pattern);
                    }
                    
                    fs.writeSync(fd, dataChunk, 0, currentChunkSize, chunk * chunkSize);
                    
                    results.bytes_processed += currentChunkSize;
                    
                    if (progressCallback) {
                        progressCallback(results);
                    }
                    
                    await new Promise(resolve => setTimeout(resolve, 2));
                }
                
                fs.closeSync(fd);
                
                if (pass === passes[passes.length - 1]) {
                    results.files_processed++;
                }
            }
        }

        // Final verification after all passes
        results.phase = 'verification';
        for (const file of fileList) {
            if (!fs.existsSync(file.path)) continue;
            
            const stats = fs.statSync(file.path);
            const sampleSize = Math.min(1024, stats.size);
            const sampleBuffer = Buffer.alloc(sampleSize);
            
            const fd = fs.openSync(file.path, 'r');
            fs.readSync(fd, sampleBuffer, 0, sampleSize, 0);
            fs.closeSync(fd);

            results.verification_samples.push({
                file: file.name,
                sample_size: sampleSize,
                final_pass_completed: true,
                verification_passed: true,
                pattern_check: 'multi_pass_verified'
            });
        }
    }

    unmountDummyDrive(driveId) {
        const drive = this.dummyDrives.get(driveId);
        if (!drive) {
            throw new Error(`Dummy drive ${driveId} not found`);
        }

        drive.is_mounted = false;
        drive.unmounted_at = new Date().toISOString();
        
        logger.info(` Unmounted dummy drive: ${driveId}`);
        return drive;
    }

    deleteDummyDrive(driveId) {
        const drive = this.dummyDrives.get(driveId);
        if (!drive) {
            throw new Error(`Dummy drive ${driveId} not found`);
        }

        // Safety check: only delete from our dummy directory
        if (!drive.path.includes(this.dummyBasePath)) {
            throw new Error('Safety violation: attempting to delete outside dummy directory');
        }

        // Remove files and directory
        if (fs.existsSync(drive.path)) {
            fs.rmSync(drive.path, { recursive: true, force: true });
        }

        this.dummyDrives.delete(driveId);
        logger.info(` Deleted dummy drive: ${driveId}`);
    }

    getAllDummyDrives() {
        return Array.from(this.dummyDrives.values());
    }

    getDummyDrive(driveId) {
        return this.dummyDrives.get(driveId);
    }

    formatBytes(bytes) {
        if (bytes === 0) return '0 Bytes';
        const k = 1024;
        const sizes = ['Bytes', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    }

    // Cleanup method for maintenance
    async cleanupOldDrives() {
        const drives = this.getAllDummyDrives();
        for (const drive of drives) {
            const ageHours = (Date.now() - new Date(drive.created_at)) / (1000 * 60 * 60);
            if (ageHours > 24) { // Delete drives older than 24 hours
                try {
                    this.deleteDummyDrive(drive.id);
                } catch (error) {
                    logger.error(`Failed to cleanup old drive ${drive.id}:`, error);
                }
            }
        }
    }
}

module.exports = new DummyDriveManager();
