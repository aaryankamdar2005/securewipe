const { exec } = require('child_process');
const util = require('util');
const fs = require('fs').promises;
const path = require('path');
const crypto = require('crypto');
const logger = require('./logger');

const execPromise = util.promisify(exec);

class VMTestUtils {
    constructor() {
        this.testDataDir = path.join(__dirname, '../data/vm-tests');
        this.maxTestSize = 1024 * 1024 * 1024; // 1GB safety limit
        this.activeTests = new Map();
        this.ensureTestDirectory();
    }

    async ensureTestDirectory() {
        try {
            await fs.mkdir(this.testDataDir, { recursive: true });
            logger.info('VM test directory initialized');
        } catch (error) {
            logger.error('Failed to create VM test directory:', error);
        }
    }

    // Check if we're running in a VM environment
    async checkVMEnvironment() {
        const checks = {
            dmi_check: false,
            virtualization_check: false,
            hypervisor_check: false,
            container_check: false
        };

        try {
            // Check DMI information
            try {
                const { stdout: dmiOutput } = await execPromise('sudo dmidecode -s system-manufacturer 2>/dev/null || echo "unknown"');
                const manufacturer = dmiOutput.toLowerCase().trim();
                checks.dmi_check = ['vmware', 'virtualbox', 'qemu', 'microsoft corporation', 'xen'].some(vm => 
                    manufacturer.includes(vm)
                );
            } catch (error) {
                logger.debug('DMI check failed:', error.message);
            }

            // Check for virtualization
            try {
                const { stdout: virtOutput } = await execPromise('systemd-detect-virt 2>/dev/null || echo "none"');
                checks.virtualization_check = virtOutput.trim() !== 'none' && virtOutput.trim() !== '';
            } catch (error) {
                logger.debug('Virtualization check failed:', error.message);
            }

            // Check for hypervisor
            try {
                const { stdout: cpuOutput } = await execPromise('grep -i hypervisor /proc/cpuinfo 2>/dev/null || echo ""');
                checks.hypervisor_check = cpuOutput.trim().length > 0;
            } catch (error) {
                logger.debug('Hypervisor check failed:', error.message);
            }

            // Check for container
            try {
                const cgroupExists = await fs.access('/proc/1/cgroup').then(() => true).catch(() => false);
                if (cgroupExists) {
                    const cgroup = await fs.readFile('/proc/1/cgroup', 'utf8');
                    checks.container_check = cgroup.includes('docker') || cgroup.includes('lxc') || cgroup.includes('containerd');
                }
            } catch (error) {
                logger.debug('Container check failed:', error.message);
            }

            const isVM = Object.values(checks).some(check => check);
            
            const environment = {
                is_vm: isVM,
                is_physical: !isVM,
                safe_for_testing: isVM,
                checks: checks,
                detected_platform: this.detectPlatform(checks),
                safety_level: isVM ? 'HIGH' : 'MAXIMUM_CAUTION_REQUIRED'
            };

            logger.info(`VM Environment Check: ${isVM ? 'VM DETECTED' : 'PHYSICAL SYSTEM'}`);
            return environment;

        } catch (error) {
            logger.error('VM environment check failed:', error);
            return {
                is_vm: false,
                is_physical: true,
                safe_for_testing: false,
                error: error.message,
                safety_level: 'UNKNOWN_ASSUME_UNSAFE'
            };
        }
    }

    detectPlatform(checks) {
        if (checks.container_check) return 'CONTAINER';
        if (checks.dmi_check) return 'VIRTUALIZED';
        if (checks.hypervisor_check) return 'HYPERVISOR';
        if (checks.virtualization_check) return 'VIRTUAL_MACHINE';
        return 'PHYSICAL_OR_UNKNOWN';
    }

    // Setup safe test environment
    async setupTestEnvironment(testType = 'basic', sizeMB = 100) {
        try {
            // Safety checks
            if (sizeMB > 1000) {
                throw new Error('Test size exceeds safety limit of 1000MB');
            }

            const testId = `vm_test_${crypto.randomBytes(8).toString('hex')}`;
            const testDir = path.join(this.testDataDir, testId);
            
            await fs.mkdir(testDir, { recursive: true });
            
            const testConfig = {
                id: testId,
                type: testType,
                size_mb: sizeMB,
                size_bytes: sizeMB * 1024 * 1024,
                created_at: new Date().toISOString(),
                status: 'initialized',
                files: {},
                safety_verified: true
            };

            // Create test files based on type
            switch (testType) {
                case 'basic':
                    await this.setupBasicTest(testDir, testConfig);
                    break;
                case 'file_overwrite':
                    await this.setupFileOverwriteTest(testDir, testConfig);
                    break;
                case 'loop_device':
                    await this.setupLoopDeviceTest(testDir, testConfig);
                    break;
                default:
                    throw new Error(`Unknown test type: ${testType}`);
            }

            this.activeTests.set(testId, testConfig);
            
            logger.info(`VM test environment setup: ${testId} (${testType})`);
            return testConfig;

        } catch (error) {
            logger.error('Failed to setup test environment:', error);
            throw error;
        }
    }

    async setupBasicTest(testDir, config) {
        // Create a test file with sensitive data
        const testFilePath = path.join(testDir, 'sensitive_data.txt');
        const sensitiveData = `
CONFIDENTIAL TEST DATA - ${crypto.randomBytes(16).toString('hex')}
Created: ${new Date().toISOString()}
Test ID: ${config.id}
This file should be completely overwritten during testing.
${crypto.randomBytes(1024).toString('hex')}
        `.trim();

        await fs.writeFile(testFilePath, sensitiveData);
        
        config.files.sensitive_data = {
            path: testFilePath,
            original_size: sensitiveData.length,
            original_hash: crypto.createHash('sha256').update(sensitiveData).digest('hex'),
            type: 'sensitive_test_data'
        };
    }

    async setupFileOverwriteTest(testDir, config) {
        // Create multiple files of different sizes
        const files = [
            { name: 'small.dat', size: 1024 },
            { name: 'medium.dat', size: 64 * 1024 },
            { name: 'large.dat', size: Math.min(config.size_bytes - 100 * 1024, 10 * 1024 * 1024) }
        ];

        for (const file of files) {
            const filePath = path.join(testDir, file.name);
            const data = crypto.randomBytes(file.size);
            await fs.writeFile(filePath, data);
            
            config.files[file.name] = {
                path: filePath,
                original_size: file.size,
                original_hash: crypto.createHash('sha256').update(data).digest('hex'),
                type: 'random_test_data'
            };
        }
    }

    async setupLoopDeviceTest(testDir, config) {
        // Create a file that can be used as a loop device
        const loopFilePath = path.join(testDir, 'loop_device.img');
        const sizeBytes = Math.min(config.size_bytes, 100 * 1024 * 1024); // Max 100MB
        
        // Create sparse file
        await execPromise(`truncate -s ${sizeBytes} "${loopFilePath}"`);
        
        // Write test pattern
        const testPattern = Buffer.alloc(1024).fill(0x55); // Fill with pattern
        const fd = await fs.open(loopFilePath, 'r+');
        await fd.write(testPattern, 0, testPattern.length, 0);
        await fd.close();
        
        config.files.loop_device = {
            path: loopFilePath,
            original_size: sizeBytes,
            type: 'loop_device_image',
            pattern: '0x55'
        };
    }

    // Execute safe test
    async executeTest(testId, method = 'safe_overwrite') {
        try {
            const testConfig = this.activeTests.get(testId);
            if (!testConfig) {
                throw new Error(`Test ${testId} not found`);
            }

            testConfig.status = 'running';
            testConfig.started_at = new Date().toISOString();
            testConfig.method = method;

            logger.info(`Executing VM test: ${testId} with method: ${method}`);

            let results = {};

            switch (method) {
                case 'safe_overwrite':
                    results = await this.executeSafeOverwrite(testConfig);
                    break;
                case 'zero_fill':
                    results = await this.executeZeroFill(testConfig);
                    break;
                case 'random_overwrite':
                    results = await this.executeRandomOverwrite(testConfig);
                    break;
                default:
                    throw new Error(`Unknown test method: ${method}`);
            }

            testConfig.status = 'completed';
            testConfig.completed_at = new Date().toISOString();
            testConfig.results = results;

            logger.info(`VM test completed: ${testId}`);
            return results;

        } catch (error) {
            logger.error(`VM test execution failed: ${testId}:`, error);
            
            const testConfig = this.activeTests.get(testId);
            if (testConfig) {
                testConfig.status = 'failed';
                testConfig.error = error.message;
            }
            
            throw error;
        }
    }

    async executeSafeOverwrite(config) {
        const results = {
            method: 'safe_overwrite',
            files_processed: 0,
            files_verified: 0,
            verification_passed: false,
            details: []
        };

        for (const [fileName, fileInfo] of Object.entries(config.files)) {
            try {
                // Read original content
                const originalContent = await fs.readFile(fileInfo.path);
                const originalHash = crypto.createHash('sha256').update(originalContent).digest('hex');

                // Overwrite with zeros
                const zeroBuffer = Buffer.alloc(originalContent.length, 0);
                await fs.writeFile(fileInfo.path, zeroBuffer);

                // Verify overwrite
                const newContent = await fs.readFile(fileInfo.path);
                const newHash = crypto.createHash('sha256').update(newContent).digest('hex');
                const allZeros = newContent.every(byte => byte === 0);

                results.files_processed++;
                
                const fileResult = {
                    file: fileName,
                    original_hash: originalHash,
                    new_hash: newHash,
                    overwrite_verified: allZeros,
                    hash_changed: originalHash !== newHash
                };

                if (allZeros && originalHash !== newHash) {
                    results.files_verified++;
                }

                results.details.push(fileResult);

            } catch (error) {
                results.details.push({
                    file: fileName,
                    error: error.message
                });
            }
        }

        results.verification_passed = results.files_verified === results.files_processed;
        return results;
    }

    async executeZeroFill(config) {
        const results = {
            method: 'zero_fill',
            files_processed: 0,
            files_verified: 0,
            verification_passed: false,
            details: []
        };

        for (const [fileName, fileInfo] of Object.entries(config.files)) {
            try {
                // Use dd command for zero fill
                const ddCommand = `dd if=/dev/zero of="${fileInfo.path}" bs=1024 count=${Math.ceil(fileInfo.original_size / 1024)} conv=notrunc 2>/dev/null`;
                await execPromise(ddCommand);

                // Verify
                const content = await fs.readFile(fileInfo.path);
                const allZeros = content.every(byte => byte === 0);

                results.files_processed++;
                
                if (allZeros) {
                    results.files_verified++;
                }

                results.details.push({
                    file: fileName,
                    zero_fill_verified: allZeros,
                    command_used: 'dd if=/dev/zero'
                });

            } catch (error) {
                results.details.push({
                    file: fileName,
                    error: error.message
                });
            }
        }

        results.verification_passed = results.files_verified === results.files_processed;
        return results;
    }

    async executeRandomOverwrite(config) {
        const results = {
            method: 'random_overwrite',
            files_processed: 0,
            files_verified: 0,
            verification_passed: false,
            details: []
        };

        for (const [fileName, fileInfo] of Object.entries(config.files)) {
            try {
                // Overwrite with random data
                const randomData = crypto.randomBytes(fileInfo.original_size);
                await fs.writeFile(fileInfo.path, randomData);

                // Verify that content changed
                const newContent = await fs.readFile(fileInfo.path);
                const newHash = crypto.createHash('sha256').update(newContent).digest('hex');
                const contentChanged = newHash !== fileInfo.original_hash;

                results.files_processed++;
                
                if (contentChanged) {
                    results.files_verified++;
                }

                results.details.push({
                    file: fileName,
                    content_changed: contentChanged,
                    new_hash: newHash,
                    original_hash: fileInfo.original_hash
                });

            } catch (error) {
                results.details.push({
                    file: fileName,
                    error: error.message
                });
            }
        }

        results.verification_passed = results.files_verified === results.files_processed;
        return results;
    }

    // Get test results
    async getTestResults(testId) {
        const testConfig = this.activeTests.get(testId);
        if (!testConfig) return null;

        return {
            id: testId,
            type: testConfig.type,
            status: testConfig.status,
            created_at: testConfig.created_at,
            started_at: testConfig.started_at,
            completed_at: testConfig.completed_at,
            method: testConfig.method,
            results: testConfig.results,
            error: testConfig.error,
            safety_verified: testConfig.safety_verified
        };
    }

    // Cleanup test environment
    async cleanupTest(testId) {
        try {
            const testConfig = this.activeTests.get(testId);
            if (!testConfig) {
                return { success: false, error: 'Test not found' };
            }

            const testDir = path.join(this.testDataDir, testId);
            
            // Remove test directory and all files
            await fs.rm(testDir, { recursive: true, force: true });
            
            // Remove from active tests
            this.activeTests.delete(testId);

            logger.info(`Cleaned up VM test: ${testId}`);
            
            return {
                success: true,
                test_id: testId,
                cleaned_at: new Date().toISOString()
            };

        } catch (error) {
            logger.error(`Failed to cleanup test ${testId}:`, error);
            return {
                success: false,
                test_id: testId,
                error: error.message
            };
        }
    }

    // Comprehensive safety check
    async comprehensiveSafetyCheck() {
        const checks = {
            vm_environment: await this.checkVMEnvironment(),
            disk_space: await this.checkDiskSpace(),
            permissions: await this.checkPermissions(),
            system_resources: await this.checkSystemResources()
        };

        const recommendations = [];
        let overallSafe = true;

        // Evaluate VM environment
        if (!checks.vm_environment.is_vm) {
            overallSafe = false;
            recommendations.push('This appears to be a physical system. VM testing is recommended for safety.');
        }

        // Evaluate disk space
        if (checks.disk_space.available_gb < 5) {
            overallSafe = false;
            recommendations.push('Insufficient disk space. At least 5GB free space recommended.');
        }

        // Evaluate permissions
        if (!checks.permissions.can_write_test_dir) {
            overallSafe = false;
            recommendations.push('Cannot write to test directory. Check permissions.');
        }

        if (overallSafe) {
            recommendations.push('System appears safe for VM testing.');
        }

        return {
            safe: overallSafe,
            checks: checks,
            recommendations: recommendations,
            checked_at: new Date().toISOString()
        };
    }

    async checkDiskSpace() {
        try {
            const { stdout } = await execPromise(`df -BG "${this.testDataDir}" | tail -1 | awk '{print $4}' | sed 's/G//'`);
            const availableGB = parseInt(stdout.trim());
            
            return {
                available_gb: availableGB,
                sufficient: availableGB >= 5,
                path: this.testDataDir
            };
        } catch (error) {
            return {
                available_gb: 0,
                sufficient: false,
                error: error.message
            };
        }
    }

    async checkPermissions() {
        try {
            const testFile = path.join(this.testDataDir, 'permission_test');
            await fs.writeFile(testFile, 'test');
            await fs.unlink(testFile);
            
            return {
                can_write_test_dir: true,
                test_dir: this.testDataDir
            };
        } catch (error) {
            return {
                can_write_test_dir: false,
                error: error.message
            };
        }
    }

    async checkSystemResources() {
        try {
            const { stdout: memOutput } = await execPromise("free -m | awk 'NR==2{print $7}'");
            const availableMemoryMB = parseInt(memOutput.trim());
            
            return {
                available_memory_mb: availableMemoryMB,
                sufficient_memory: availableMemoryMB >= 512,
                load_average: await this.getLoadAverage()
            };
        } catch (error) {
            return {
                available_memory_mb: 0,
                sufficient_memory: false,
                error: error.message
            };
        }
    }

    async getLoadAverage() {
        try {
            const { stdout } = await execPromise("uptime | awk -F'load average:' '{print $2}' | awk '{print $1}' | sed 's/,//'");
            return parseFloat(stdout.trim());
        } catch (error) {
            return 0;
        }
    }
}

module.exports = new VMTestUtils();
