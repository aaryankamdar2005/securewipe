const express = require('express');
const router = express.Router();
const wipeEngine = require('../services/wipeEngine');
const dummyDriveManager = require('../services/dummyDriveManager');
const logger = require('../utils/logger');
const Joi = require('joi');

// Define getSafetyNotice as standalone function
function getSafetyNotice(drive) {
    if (drive.is_real_hardware) {
        return 'REAL HARDWARE WIPE IN PROGRESS - DATA WILL BE PERMANENTLY ERASED';
    } else if (drive.is_dummy) {
        return 'DUMMY WIPE WITH REAL FILE OPERATIONS - Safe for system, demonstrates real progress';
    } else {
        return 'Simulation wipe - no real data affected, timer-based progress';
    }
}

//  Define formatBytes as standalone function  
function formatBytes(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

// Enhanced validation schema
const startWipeSchema = Joi.object({
    drive_id: Joi.string().required(),
    method: Joi.string().default('auto'),
    operator: Joi.string().default('wipe_user'),
    privacy_mode: Joi.boolean().default(false),
    confirmed_real_wipe: Joi.boolean().default(false),
    confirmed_dummy_wipe: Joi.boolean().default(false),
    safety_acknowledgment: Joi.string().valid(
        'I understand this will permanently erase data',
        'I understand this will perform real file operations on dummy drive'
    ).optional()
});

// POST /api/wipe/start - Start wipe operation with real-time progress
router.post('/start', async (req, res) => {
    try {
        const { error, value } = startWipeSchema.validate(req.body);
        if (error) {
            return res.status(400).json({
                success: false,
                error: 'Invalid wipe request',
                details: error.details[0].message
            });
        }

        const { 
            drive_id, 
            method, 
            operator, 
            privacy_mode, 
            confirmed_real_wipe, 
            confirmed_dummy_wipe,
            safety_acknowledgment 
        } = value;

        // Get drive information
        const driveDetection = require('../services/vmDriveDetection');
        const drive = driveDetection.getDriveById(drive_id);
        
        if (!drive) {
            return res.status(404).json({
                success: false,
                error: 'Drive not found',
                drive_id: drive_id
            });
        }

        // Enhanced safety confirmations
        if (drive.is_real_hardware) {
            if (!confirmed_real_wipe) {
                return res.status(400).json({
                    success: false,
                    error: 'Real hardware wipe requires explicit confirmation',
                    required_field: 'confirmed_real_wipe',
                    drive_info: {
                        model: drive.model,
                        path: drive.path,
                        size_gb: Math.round(drive.size / (1024 * 1024 * 1024)),
                        is_usb: drive.is_usb_drive
                    },
                    warning: 'THIS WILL PERMANENTLY ERASE ALL DATA ON THE DEVICE'
                });
            }
        }
        
        if (drive.is_dummy) {
            if (!confirmed_dummy_wipe) {
                // Get dummy drive details for confirmation
                const dummyDrive = dummyDriveManager.getDummyDrive(drive_id);
                
                return res.status(400).json({
                    success: false,
                    error: 'Dummy drive wipe requires confirmation',
                    required_field: 'confirmed_dummy_wipe',
                    dummy_info: {
                        model: drive.model,
                        files_count: dummyDrive?.files?.length || 0,
                        total_size: formatBytes(dummyDrive?.used_space || 0), //  Use standalone function
                        wipe_count: dummyDrive?.wipe_count || 0
                    },
                    operation_info: 'This will perform REAL file operations on dummy files (safe for system)',
                    note: 'Dummy wipes demonstrate real progress tracking without system risk'
                });
            }
        }

        logger.info(`Wipe requested: ${drive_id} (${drive.is_real_hardware ? 'REAL' : (drive.is_dummy ? 'DUMMY' : 'SIMULATION')})`);

        // Start wipe with enhanced options
        const wipeSession = await wipeEngine.startWipe(drive_id, method, {
            operator: operator,
            privacy_mode: privacy_mode,
            confirmed_real_wipe: confirmed_real_wipe,
            confirmed_dummy_wipe: confirmed_dummy_wipe
        });

        res.json({
            success: true,
            wipe_session: {
                id: wipeSession.id,
                drive_id: wipeSession.drive_id,
                status: wipeSession.status,
                progress: wipeSession.progress,
                method: wipeSession.method,
                is_real_wipe: wipeSession.is_real_wipe,
                is_dummy_wipe: wipeSession.is_dummy_wipe,
                platform: wipeSession.platform,
                real_time_tracking: {
                    enabled: true,
                    current_phase: wipeSession.current_phase,
                    phase_description: wipeSession.phase_description,
                    files_processed: wipeSession.files_processed,
                    total_files: wipeSession.total_files,
                    bytes_processed: wipeSession.bytes_processed,
                    total_bytes: wipeSession.total_bytes
                }
            },
            safety_notice: getSafetyNotice(drive), // Use standalone function
            websocket_info: {
                endpoint: '/ws',
                events: ['wipe_progress', 'wipe_completed', 'wipe_failed'],
                real_time: 'Progress updates broadcast in real-time'
            }
        });

    } catch (error) {
        logger.error('Wipe start failed:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to start wipe operation',
            details: error.message
        });
    }
});

// GET /api/wipe/status/:id - Get detailed wipe status
router.get('/status/:id', (req, res) => {
    try {
        const { id } = req.params;
        const wipeSession = wipeEngine.getWipeStatus(id);

        if (!wipeSession) {
            return res.status(404).json({
                success: false,
                error: 'Wipe session not found',
                session_id: id
            });
        }

        res.json({
            success: true,
            wipe_session: wipeSession,
            real_time_info: {
                last_update: new Date().toISOString(),
                progress_type: wipeSession.is_real_wipe ? 'real_operations' : 'simulation',
                tracking_method: wipeSession.is_dummy_wipe ? 'file_operations' : (
                    wipeSession.is_real_wipe ? 'hardware_feedback' : 'timer_simulation'
                )
            }
        });

    } catch (error) {
        logger.error('Status check failed:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to get wipe status'
        });
    }
});

// GET /api/wipe/progress/:id - Real-time progress endpoint
router.get('/progress/:id', (req, res) => {
    try {
        const { id } = req.params;
        const wipeSession = wipeEngine.getWipeStatus(id);

        if (!wipeSession) {
            return res.status(404).json({
                success: false,
                error: 'Wipe session not found'
            });
        }

        const progressData = {
            session_id: wipeSession.id,
            progress: wipeSession.progress,
            status: wipeSession.status,
            current_phase: wipeSession.current_phase,
            phase_description: wipeSession.phase_description,
            current_file: wipeSession.current_file,
            files_processed: wipeSession.files_processed,
            total_files: wipeSession.total_files,
            bytes_processed: wipeSession.bytes_processed,
            total_bytes: wipeSession.total_bytes,
            transfer_rate: wipeSession.transfer_rate,
            eta_seconds: wipeSession.eta_seconds,
            timestamp: new Date().toISOString(),
            progress_type: wipeSession.is_real_wipe ? 'real' : 'simulated'
        };

        res.json({
            success: true,
            progress: progressData
        });

    } catch (error) {
        logger.error('Progress check failed:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to get progress'
        });
    }
});

// POST /api/wipe/stop/:id - Emergency stop
router.post('/stop/:id', (req, res) => {
    try {
        const { id } = req.params;
        const stoppedSession = wipeEngine.emergencyStop(id);

        if (!stoppedSession) {
            return res.status(404).json({
                success: false,
                error: 'Wipe session not found',
                session_id: id
            });
        }

        logger.info(`Emergency stop executed for wipe: ${id}`);

        res.json({
            success: true,
            message: 'Wipe operation stopped safely',
            wipe_session: stoppedSession,
            stop_info: {
                stopped_at: stoppedSession.end_time,
                final_progress: stoppedSession.progress,
                reason: stoppedSession.stop_reason
            }
        });

    } catch (error) {
        logger.error('Emergency stop failed:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to stop wipe operation'
        });
    }
});

// GET /api/wipe/active - List active wipes with detailed progress
router.get('/active', (req, res) => {
    try {
        const activeWipes = wipeEngine.getAllActiveWipes();

        const detailedWipes = activeWipes.map(session => ({
            id: session.id,
            drive_id: session.drive_id,
            status: session.status,
            progress: session.progress,
            is_real_wipe: session.is_real_wipe,
            is_dummy_wipe: session.is_dummy_wipe,
            platform: session.platform,
            start_time: session.start_time,
            current_phase: session.current_phase,
            phase_description: session.phase_description,
            files_processed: session.files_processed,
            total_files: session.total_files,
            bytes_processed: session.bytes_processed,
            total_bytes: session.total_bytes,
            transfer_rate: session.transfer_rate,
            eta_seconds: session.eta_seconds
        }));

        res.json({
            success: true,
            active_wipes_count: detailedWipes.length,
            sessions: detailedWipes,
            real_time_tracking: {
                enabled: true,
                update_frequency: 'Real-time via WebSocket',
                progress_types: {
                    dummy: 'Real file operations progress',
                    real: 'Hardware operation progress', 
                    simulation: 'Timer-based simulation'
                }
            }
        });

    } catch (error) {
        logger.error('Active wipes listing failed:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to list active wipes'
        });
    }
});

module.exports = router;
