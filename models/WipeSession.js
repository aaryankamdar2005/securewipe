const { v4: uuidv4 } = require('uuid');

class WipeSession {
    constructor(data) {
        this.id = data.id || uuidv4();
        this.drive_id = data.drive_id;
        this.drive_info = data.drive_info;
        this.method = data.method;
        this.nist_category = data.nist_category;
        this.status = data.status || 'initializing';
        this.progress = data.progress || 0;
        this.current_phase = data.current_phase || 'init';
        this.phase_description = data.phase_description || '';
        
        // Timing information
        this.start_time = data.start_time || new Date().toISOString();
        this.end_time = data.end_time || null;
        this.estimated_duration = data.estimated_duration || 0;
        
        // Operation details
        this.operator = data.operator || 'system';
        this.privacy_mode = data.privacy_mode || false;
        this.commands_executed = data.commands_executed || [];
        this.verification_results = data.verification_results || {};
        
        // Safety tracking
        this.safety_mode = data.safety_mode || true;
        this.safety_verified = data.safety_verified || false;
        
        // Metadata
        this.created_at = data.created_at || new Date().toISOString();
        this.updated_at = data.updated_at || new Date().toISOString();
    }

    // Update session status
    updateStatus(status, progress = null, phase = null) {
        this.status = status;
        if (progress !== null) this.progress = Math.min(Math.max(progress, 0), 100);
        if (phase) this.current_phase = phase;
        this.updated_at = new Date().toISOString();
        
        // Set end time if completed or failed
        if (['completed', 'failed', 'stopped'].includes(status)) {
            this.end_time = new Date().toISOString();
        }
    }

    // Calculate elapsed time
    getElapsedTime() {
        const start = new Date(this.start_time);
        const end = this.end_time ? new Date(this.end_time) : new Date();
        return Math.floor((end - start) / 1000); // seconds
    }

    // Calculate estimated remaining time
    getEstimatedRemaining() {
        if (this.progress === 0 || this.status !== 'running') return null;
        
        const elapsed = this.getElapsedTime();
        const totalEstimated = (elapsed / this.progress) * 100;
        return Math.floor(totalEstimated - elapsed);
    }

    // Check if session is active
    isActive() {
        return ['initializing', 'running', 'verifying'].includes(this.status);
    }

    // Check if session is complete
    isComplete() {
        return ['completed', 'failed', 'stopped'].includes(this.status);
    }

    // Add verification result
    addVerificationResult(key, data) {
        if (!this.verification_results) {
            this.verification_results = {};
        }
        this.verification_results[key] = {
            ...data,
            timestamp: new Date().toISOString()
        };
        this.updated_at = new Date().toISOString();
    }

    // Add executed command
    addExecutedCommand(command) {
        this.commands_executed.push({
            command: command,
            timestamp: new Date().toISOString(),
            safety_mode: this.safety_mode
        });
        this.updated_at = new Date().toISOString();
    }

    // Validate session data
    validate() {
        const errors = [];
        
        if (!this.drive_id) errors.push('Drive ID is required');
        if (!this.method) errors.push('Wipe method is required');
        if (!['initializing', 'running', 'verifying', 'completed', 'failed', 'stopped'].includes(this.status)) {
            errors.push('Invalid status value');
        }
        if (this.progress < 0 || this.progress > 100) {
            errors.push('Progress must be between 0 and 100');
        }
        
        return {
            valid: errors.length === 0,
            errors: errors
        };
    }

    // Get session summary
    getSummary() {
        return {
            id: this.id,
            drive_id: this.drive_id,
            drive_model: this.drive_info?.model,
            method_name: this.method?.name,
            nist_category: this.nist_category,
            status: this.status,
            progress: this.progress,
            elapsed_time: this.getElapsedTime(),
            estimated_remaining: this.getEstimatedRemaining(),
            operator: this.operator,
            safety_mode: this.safety_mode
        };
    }

    // Convert to JSON for API responses
    toJSON() {
        return {
            id: this.id,
            drive_id: this.drive_id,
            drive_info: this.drive_info,
            method: this.method,
            nist_category: this.nist_category,
            status: this.status,
            progress: this.progress,
            current_phase: this.current_phase,
            phase_description: this.phase_description,
            timing: {
                start_time: this.start_time,
                end_time: this.end_time,
                estimated_duration: this.estimated_duration,
                elapsed_seconds: this.getElapsedTime(),
                estimated_remaining: this.getEstimatedRemaining()
            },
            operation: {
                operator: this.operator,
                privacy_mode: this.privacy_mode,
                commands_executed: this.commands_executed,
                verification_results: this.verification_results
            },
            safety: {
                safety_mode: this.safety_mode,
                safety_verified: this.safety_verified
            },
            metadata: {
                created_at: this.created_at,
                updated_at: this.updated_at
            }
        };
    }

    // Create session from drive and method
    static create(driveId, driveInfo, method, options = {}) {
        return new WipeSession({
            drive_id: driveId,
            drive_info: driveInfo,
            method: method,
            nist_category: method.category,
            operator: options.operator || 'system',
            privacy_mode: options.privacy_mode || false,
            estimated_duration: options.estimated_duration || 300, // 5 minutes default
            safety_mode: true, // Always enabled for SIH demo
            safety_verified: options.safety_verified || false
        });
    }

    // Create test session for demos
    static createDemo(options = {}) {
        return new WipeSession({
            drive_id: options.drive_id || 'demo_drive',
            drive_info: {
                model: 'Demo Drive',
                type: 'Simulation',
                size: 1024 * 1024 * 1024 // 1GB
            },
            method: {
                name: 'Demo Wipe Method',
                category: 'Clear',
                safe_simulation: true
            },
            nist_category: 'Clear',
            operator: 'sih_demo',
            estimated_duration: 60, // 1 minute for demo
            safety_mode: true,
            safety_verified: true
        });
    }
}

module.exports = WipeSession;
