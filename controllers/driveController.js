const vmDriveDetection = require('../services/vmDriveDetection');
const logger = require('../utils/logger');
const Joi = require('joi');

class DriveController {
    async detectDrives(req, res) {
        try {
            const { mode = 'simulation' } = req.query;
            
            // Validate mode
            const validModes = ['simulation', 'vm-safe'];
            if (!validModes.includes(mode)) {
                return res.status(400).json({
                    success: false,
                    error: 'Invalid detection mode',
                    valid_modes: validModes
                });
            }

            logger.info(`Drive detection requested - Mode: ${mode}`);
            
            const drives = await vmDriveDetection.detectDrives(mode);
            
            // Add safety warnings
            const safetyInfo = {
                mode: mode,
                safety_level: mode === 'simulation' ? 'MAXIMUM' : 'HIGH',
                real_drives_accessible: false,
                note: 'All operations are safe for demonstration'
            };
            
            res.json({
                success: true,
                count: drives.length,
                drives: drives,
                safety: safetyInfo,
                message: `Detected ${drives.length} drives in ${mode} mode`,
                timestamp: new Date().toISOString()
            });
            
        } catch (error) {
            logger.error('Drive detection failed:', error);
            res.status(500).json({
                success: false,
                error: 'Failed to detect drives',
                details: error.message,
                fallback_available: true
            });
        }
    }

    async getDriveInfo(req, res) {
        try {
            const { id } = req.params;
            
            if (!id) {
                return res.status(400).json({
                    success: false,
                    error: 'Drive ID is required'
                });
            }

            const drive = vmDriveDetection.getDriveById(id);
            
            if (!drive) {
                return res.status(404).json({
                    success: false,
                    error: 'Drive not found',
                    drive_id: id,
                    suggestion: 'Run drive detection first'
                });
            }

            // Generate enhanced drive info
            const enhancedDriveInfo = await this.enhanceDriveInfo(drive);
            
            res.json({
                success: true,
                drive: enhancedDriveInfo,
                safety_verified: true,
                last_updated: new Date().toISOString()
            });
            
        } catch (error) {
            logger.error('Get drive info failed:', error);
            res.status(500).json({
                success: false,
                error: 'Failed to get drive information',
                details: error.message
            });
        }
    }

    async getSmartData(req, res) {
        try {
            const { id } = req.params;
            const smartData = await this.generateRealisticSmartData(id);
            
            res.json({
                success: true,
                drive_id: id,
                smart_data: smartData,
                note: 'Simulated SMART data for demo purposes',
                timestamp: new Date().toISOString()
            });
            
        } catch (error) {
            logger.error('Get SMART data failed:', error);
            res.status(500).json({
                success: false,
                error: 'Failed to get SMART data'
            });
        }
    }

    async enhanceDriveInfo(drive) {
        return {
            ...drive,
            enhanced_info: {
                estimated_wipe_time: this.calculateWipeTime(drive),
                compatible_methods: await this.getCompatibleMethods(drive),
                safety_rating: this.calculateSafetyRating(drive),
                nist_compliance: this.getNISTCompliance(drive)
            },
            smart_preview: await this.generateRealisticSmartData(drive.id)
        };
    }

    calculateWipeTime(drive) {
        const sizeGB = drive.size / (1024 ** 3);
        const timeFactors = {
            'NVMe': 60,    // GB per minute
            'SATA_SSD': 40,
            'SATA_HDD': 8,
            'UFS': 100,
            'VM': 200
        };
        
        const factor = timeFactors[drive.type.split('_')[0]] || 30;
        return Math.ceil(sizeGB / factor);
    }

    async getCompatibleMethods(drive) {
        const allMethods = require('../config/supported-methods.json');
        return allMethods.filter(method => 
            method.compatible_types.includes(drive.type) ||
            (drive.is_simulation && method.simulation_supported)
        );
    }

    calculateSafetyRating(drive) {
        if (drive.is_simulation) return 'MAXIMUM_SAFETY';
        if (drive.safe_for_testing) return 'VM_SAFE';
        return 'UNSAFE_FOR_DEMO';
    }

    getNISTCompliance(drive) {
        return {
            supports_clear: true,
            supports_purge: !drive.is_vm_drive,
            recommended_category: drive.type.includes('HDD') ? 'Purge' : 'Clear',
            standards_met: ['NIST SP 800-88', 'ISO 27040']
        };
    }

    async generateRealisticSmartData(driveId) {
        return {
            drive_id: driveId,
            attributes: {
                temperature: Math.floor(Math.random() * 20) + 30,
                power_on_hours: Math.floor(Math.random() * 8760),
                power_cycles: Math.floor(Math.random() * 500),
                wear_leveling_count: Math.floor(Math.random() * 100),
                available_spare: Math.floor(Math.random() * 10) + 90,
                critical_warning: 0
            },
            health_status: 'PASSED',
            percentage_used: Math.floor(Math.random() * 5),
            data_units_read: Math.floor(Math.random() * 1000000),
            data_units_written: Math.floor(Math.random() * 500000),
            last_updated: new Date().toISOString(),
            note: 'SIMULATION DATA - For demo purposes only'
        };
    }
}

module.exports = new DriveController();
