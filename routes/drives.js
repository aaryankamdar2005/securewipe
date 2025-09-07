const express = require('express');
const router = express.Router();
const driveDetection = require('../services/vmDriveDetection');
const dummyDriveManager = require('../services/dummyDriveManager');
const logger = require('../utils/logger');

//  Define formatBytes as standalone function
function formatBytes(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

//  Define generateDriveDescription as standalone function
function generateDriveDescription(drive) {
    if (drive.is_dummy) {
        return `Dummy drive with real files - performs actual file operations safely`;
    } else if (drive.is_real_hardware) {
        return `Real ${drive.is_usb_drive ? 'USB' : 'hardware'} drive - CAUTION: Will destroy data permanently`;
    } else {
        return `Simulation drive - 100% safe, no real operations`;
    }
}

// GET /api/drives - Detect available drives
router.get('/', async (req, res) => {
    try {
        const { mode = 'auto', include_real = 'true', include_dummy = 'true' } = req.query;
        
        logger.info(`Drive detection requested: mode=${mode}, include_real=${include_real}, include_dummy=${include_dummy}`);
        
        const drives = await driveDetection.detectDrives(mode);
        
        // Filter based on parameters
        let filteredDrives = drives;
        
        if (include_real === 'false') {
            filteredDrives = filteredDrives.filter(drive => !drive.is_real_hardware);
        }
        
        if (include_dummy === 'false') {
            filteredDrives = filteredDrives.filter(drive => !drive.is_dummy);
        }

        const response = {
            success: true,
            mode: mode,
            platform: process.platform,
            count: filteredDrives.length,
            drives: filteredDrives.map(drive => ({
                ...drive,
                //  Use standalone function (no this.)
                ui_info: {
                    icon: drive.is_dummy ? '🔧' : (drive.is_real_hardware ? '' : ''),
                    color: drive.is_dummy ? 'orange' : (drive.is_real_hardware ? 'red' : 'blue'),
                    safety_level: drive.is_dummy ? 'SAFE' : (drive.is_real_hardware ? 'CAUTION' : 'SIMULATION'),
                    description: drive.description || generateDriveDescription(drive)
                }
            })),
            drive_types: {
                real_hardware: filteredDrives.filter(d => d.is_real_hardware).length,
                dummy_drives: filteredDrives.filter(d => d.is_dummy).length,
                simulated: filteredDrives.filter(d => d.is_simulation).length,
                usb_drives: filteredDrives.filter(d => d.is_usb_drive).length
            },
            safety_notice: "Dummy drives perform real file operations safely. Real drives require confirmation.",
            features: {
                real_progress_tracking: true,
                dummy_file_operations: true,
                safety_validation: true,
                multi_platform_support: true
            }
        };

        res.json(response);

    } catch (error) {
        logger.error('Drive detection failed:', error);
        res.status(500).json({
            success: false,
            error: 'Drive detection failed',
            details: error.message
        });
    }
});

// GET /api/drives/dummy - Dummy drives only
router.get('/dummy', async (req, res) => {
    try {
        const drives = await driveDetection.detectDrives('dummy-only');
        
        // Get detailed dummy drive information
        const detailedDrives = drives.map(drive => {
            const dummyDrive = dummyDriveManager.getDummyDrive(drive.id);
            return {
                ...drive,
                dummy_details: {
                    files: dummyDrive?.files?.map(file => ({
                        name: file.name,
                        size: formatBytes(file.size), //  Use standalone function
                        type: file.type
                    })) || [],
                    used_space: formatBytes(dummyDrive?.used_space || 0), //  Use standalone function
                    wipe_count: dummyDrive?.wipe_count || 0,
                    last_wiped: dummyDrive?.last_wiped || null,
                    is_mounted: dummyDrive?.is_mounted || false
                }
            };
        });
        
        res.json({
            success: true,
            mode: 'dummy-only',
            platform: process.platform,
            count: detailedDrives.length,
            drives: detailedDrives,
            safety_notice: "Dummy drives perform real file operations safely - no risk to system",
            operations_info: {
                file_operations: "Real file creation, overwriting, and deletion",
                progress_tracking: "Real-time progress based on actual bytes processed",
                verification: "Actual file readback verification",
                safety: "Operates only on controlled dummy files"
            }
        });

    } catch (error) {
        logger.error('Dummy drive detection failed:', error);
        res.status(500).json({
            success: false,
            error: 'Dummy drive detection failed',
            details: error.message
        });
    }
});

// GET /api/drives/real - USB drives only
router.get('/real', async (req, res) => {
    try {
        const drives = await driveDetection.detectDrives('usb-real');
        
        res.json({
            success: true,
            mode: 'usb-real',
            platform: process.platform,
            count: drives.length,
            drives: drives,
            safety_notice: "Only USB/removable drives shown for safety - REAL HARDWARE OPERATIONS",
            warning: "These operations will permanently destroy data on real hardware"
        });

    } catch (error) {
        logger.error('Real USB detection failed:', error);
        res.status(500).json({
            success: false,
            error: 'USB drive detection failed',
            details: error.message
        });
    }
});

// GET /api/drives/simulation - Simulation drives only
router.get('/simulation', async (req, res) => {
    try {
        const drives = await driveDetection.detectDrives('simulation');
        
        res.json({
            success: true,
            mode: 'simulation',
            count: drives.length,
            drives: drives,
            safety_notice: "100% safe simulation drives - no real hardware affected",
            simulation_info: {
                safety: "Completely safe - no real operations",
                progress: "Simulated progress using timers",
                purpose: "Demonstration and training only"
            }
        });

    } catch (error) {
        logger.error('Simulation drive listing failed:', error);
        res.status(500).json({
            success: false,
            error: 'Simulation drive listing failed',
            details: error.message
        });
    }
});

// GET /api/drives/cache - Show cached drives info
router.get('/cache', (req, res) => {
    try {
        const cacheInfo = driveDetection.getCacheInfo();
        
        res.json({
            success: true,
            cache_info: cacheInfo,
            drives: driveDetection.getAllCachedDrives(),
            dummy_drives_status: dummyDriveManager.getAllDummyDrives().map(drive => ({
                id: drive.id,
                name: drive.name,
                files_count: drive.files?.length || 0,
                used_space: formatBytes(drive.used_space || 0), //  Use standalone function
                is_mounted: drive.is_mounted,
                wipe_count: drive.wipe_count || 0
            }))
        });

    } catch (error) {
        logger.error('Cache info failed:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to get cache info'
        });
    }
});

// POST /api/drives/dummy/create - Create new dummy drive
router.post('/dummy/create', async (req, res) => {
    try {
        const { id, name, size, type } = req.body;
        
        if (!id || !name || !size) {
            return res.status(400).json({
                success: false,
                error: 'Missing required fields: id, name, size'
            });
        }
        
        const dummyDrive = await dummyDriveManager.createDummyDrive({
            id: id,
            name: name,
            size: parseInt(size),
            type: type || 'DUMMY_CUSTOM'
        });
        
        res.json({
            success: true,
            message: 'Dummy drive created successfully',
            dummy_drive: dummyDrive
        });
        
    } catch (error) {
        logger.error('Dummy drive creation failed:', error);
        res.status(500).json({
            success: false,
            error: 'Dummy drive creation failed',
            details: error.message
        });
    }
});

// DELETE /api/drives/dummy/:id - Delete dummy drive
router.delete('/dummy/:id', async (req, res) => {
    try {
        const { id } = req.params;
        
        dummyDriveManager.deleteDummyDrive(id);
        
        res.json({
            success: true,
            message: `Dummy drive ${id} deleted successfully`
        });
        
    } catch (error) {
        logger.error('Dummy drive deletion failed:', error);
        res.status(500).json({
            success: false,
            error: 'Dummy drive deletion failed',
            details: error.message
        });
    }
});

module.exports = router;
