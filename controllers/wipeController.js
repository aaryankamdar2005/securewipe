const wipeEngine = require('../services/wipeEngine');
const certificateService = require('../services/certificateService');
const logger = require('../utils/logger');
const Joi = require('joi');

class WipeController {
    constructor() {
        this.startWipeSchema = Joi.object({
            drive_id: Joi.string().required(),
            method: Joi.string().default('auto'),
            operator: Joi.string().default('sih_demo'),
            privacy_mode: Joi.boolean().default(false),
            confirm_safety: Joi.boolean().default(false)
        });
    }

    async startWipe(req, res) {
        try {
            const { error, value } = this.startWipeSchema.validate(req.body);
            if (error) {
                return res.status(400).json({
                    success: false,
                    error: 'Invalid input parameters',
                    details: error.details[0].message,
                    required_fields: ['drive_id']
                });
            }

            const { drive_id, method, operator, privacy_mode, confirm_safety } = value;
            
            // Safety confirmation for demo
            if (!confirm_safety && process.env.NODE_ENV !== 'test') {
                return res.status(400).json({
                    success: false,
                    error: 'Safety confirmation required',
                    message: 'Please confirm you understand this is a demo',
                    required_parameter: 'confirm_safety: true'
                });
            }

            logger.info(`🚀 Wipe operation requested - Drive: ${drive_id}, Method: ${method}, Operator: ${operator}`);
            
            const wipeSession = await wipeEngine.startWipe(drive_id, method, {
                operator,
                privacy_mode
            });
            
            // Log the start event
            this.logWipeEvent('STARTED', wipeSession);
            
            res.json({
                success: true,
                wipe_session: wipeSession,
                message: 'Secure wipe operation started successfully',
                safety_notice: 'Running in safe demonstration mode',
                estimated_completion: new Date(Date.now() + wipeSession.estimated_duration * 1000).toISOString()
            });
            
        } catch (error) {
            logger.error('Failed to start wipe operation:', error);
            res.status(500).json({
                success: false,
                error: 'Failed to start wipe operation',
                details: error.message,
                troubleshooting: 'Check drive availability and method compatibility'
            });
        }
    }

    async getWipeStatus(req, res) {
        try {
            const { id } = req.params;
            
            if (!id) {
                return res.status(400).json({
                    success: false,
                    error: 'Wipe session ID is required'
                });
            }

            const wipeSession = wipeEngine.getWipeStatus(id);
            
            if (!wipeSession) {
                return res.status(404).json({
                    success: false,
                    error: 'Wipe session not found',
                    wipe_id: id,
                    suggestion: 'Check if wipe session ID is correct'
                });
            }

            // Calculate additional status info
            const statusInfo = this.calculateStatusInfo(wipeSession);
            
            res.json({
                success: true,
                wipe_session: {
                    ...wipeSession,
                    ...statusInfo
                },
                last_updated: new Date().toISOString()
            });
            
        } catch (error) {
            logger.error('Failed to get wipe status:', error);
            res.status(500).json({
                success: false,
                error: 'Failed to retrieve wipe status',
                details: error.message
            });
        }
    }

    async stopWipe(req, res) {
        try {
            const { id } = req.params;
            const { reason = 'User requested stop' } = req.body;
            
            logger.warn(`🛑 Emergency stop requested for wipe session: ${id}, Reason: ${reason}`);
            
            const stoppedSession = wipeEngine.emergencyStop(id);
            
            if (!stoppedSession) {
                return res.status(404).json({
                    success: false,
                    error: 'Wipe session not found or already completed',
                    wipe_id: id
                });
            }

            // Log the stop event
            this.logWipeEvent('STOPPED', stoppedSession, reason);
            
            res.json({
                success: true,
                wipe_session: stoppedSession,
                message: 'Wipe operation stopped safely',
                stop_reason: reason,
                note: 'No real hardware was affected during this demonstration'
            });
            
        } catch (error) {
            logger.error('Failed to stop wipe operation:', error);
            res.status(500).json({
                success: false,
                error: 'Failed to stop wipe operation',
                details: error.message
            });
        }
    }

    async getActiveWipes(req, res) {
        try {
            const activeWipes = wipeEngine.getAllActiveWipes();
            
            const enhancedWipes = activeWipes.map(wipe => ({
                ...wipe,
                status_info: this.calculateStatusInfo(wipe)
            }));
            
            res.json({
                success: true,
                count: enhancedWipes.length,
                active_wipes: enhancedWipes,
                system_capacity: {
                    max_concurrent: 10,
                    current_load: enhancedWipes.length,
                    available_slots: 10 - enhancedWipes.length
                },
                timestamp: new Date().toISOString()
            });
            
        } catch (error) {
            logger.error('Failed to get active wipes:', error);
            res.status(500).json({
                success: false,
                error: 'Failed to retrieve active wipes',
                details: error.message
            });
        }
    }

    calculateStatusInfo(wipeSession) {
        const now = Date.now();
        const startTime = new Date(wipeSession.start_time).getTime();
        const elapsed = Math.floor((now - startTime) / 1000);
        
        let eta = null;
        if (wipeSession.status === 'running' && wipeSession.progress > 0) {
            const totalTime = (elapsed / wipeSession.progress) * 100;
            eta = Math.floor(totalTime - elapsed);
        }
        
        return {
            elapsed_seconds: elapsed,
            elapsed_human: this.formatDuration(elapsed),
            estimated_remaining: eta,
            eta_human: eta ? this.formatDuration(eta) : null,
            progress_rate: wipeSession.progress > 0 ? (wipeSession.progress / elapsed).toFixed(2) : null
        };
    }

    formatDuration(seconds) {
        if (seconds < 60) return `${seconds}s`;
        if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
        const hours = Math.floor(seconds / 3600);
        const mins = Math.floor((seconds % 3600) / 60);
        return `${hours}h ${mins}m`;
    }

    logWipeEvent(event, wipeSession, details = null) {
        const logEntry = {
            timestamp: new Date().toISOString(),
            event: event,
            wipe_id: wipeSession.id,
            drive_id: wipeSession.drive_id,
            drive_model: wipeSession.drive_info?.model,
            method: wipeSession.method?.name,
            operator: wipeSession.operator,
            details: details,
            safety_mode: true
        };
        
        logger.info(`Wipe Event: ${JSON.stringify(logEntry)}`);
    }
}

module.exports = new WipeController();
