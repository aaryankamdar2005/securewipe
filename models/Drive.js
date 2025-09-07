class Drive {
    constructor(data) {
        this.id = data.id;
        this.path = data.path;
        this.model = data.model;
        this.manufacturer = data.manufacturer || 'Unknown';
        this.serial = data.serial;
        this.size = data.size;
        this.type = data.type;
        this.bus = data.bus;
        this.rotational = data.rotational || false;
        this.firmware = data.firmware;
        this.wwn = data.wwn;
        
        // Capabilities
        this.supports_sanitize = data.supports_sanitize || false;
        this.supports_secure_erase = data.supports_secure_erase || false;
        this.supports_encryption = data.supports_encryption || false;
        this.supports_overwrite = data.supports_overwrite || true;
        
        // Method recommendations
        this.recommended_method = data.recommended_method;
        this.nist_category = data.nist_category;
        this.estimated_time_minutes = data.estimated_time_minutes;
        
        // Safety flags
        this.is_simulation = data.is_simulation || false;
        this.is_vm_drive = data.is_vm_drive || false;
        this.safe_for_testing = data.safe_for_testing || false;
        
        // Metadata
        this.detected_at = data.detected_at || new Date().toISOString();
        this.last_updated = data.last_updated || new Date().toISOString();
    }

    // Get human readable size
    getFormattedSize() {
        const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB', 'PB'];
        if (this.size === 0) return '0 Bytes';
        
        const i = Math.floor(Math.log(this.size) / Math.log(1024));
        const size = (this.size / Math.pow(1024, i)).toFixed(2);
        return `${size} ${sizes[i]}`;
    }

    // Check if drive is safe for demo operations
    isSafeForDemo() {
        return this.is_simulation || (this.is_vm_drive && this.safe_for_testing);
    }

    // Get available wipe methods for this drive
    getCompatibleMethods() {
        const methods = [];
        
        if (this.supports_sanitize) {
            methods.push({
                id: 'sanitize',
                name: 'Hardware Sanitize',
                category: 'Purge',
                estimated_time: this.estimated_time_minutes
            });
        }
        
        if (this.supports_secure_erase) {
            methods.push({
                id: 'secure_erase',
                name: 'Secure Erase',
                category: 'Purge', 
                estimated_time: this.estimated_time_minutes
            });
        }
        
        if (this.supports_overwrite) {
            methods.push({
                id: 'overwrite',
                name: 'Data Overwrite',
                category: 'Clear',
                estimated_time: this.estimated_time_minutes * 3 // Multiple passes
            });
        }
        
        return methods;
    }

    // Validate drive data
    validate() {
        const errors = [];
        
        if (!this.id) errors.push('Drive ID is required');
        if (!this.path) errors.push('Drive path is required');
        if (!this.model) errors.push('Drive model is required');
        if (!this.size || this.size <= 0) errors.push('Valid drive size is required');
        if (!this.type) errors.push('Drive type is required');
        
        return {
            valid: errors.length === 0,
            errors: errors
        };
    }

    // Convert to JSON for API responses
    toJSON() {
        return {
            id: this.id,
            path: this.path,
            model: this.model,
            manufacturer: this.manufacturer,
            serial: this.serial,
            size: this.size,
            formatted_size: this.getFormattedSize(),
            type: this.type,
            bus: this.bus,
            rotational: this.rotational,
            firmware: this.firmware,
            wwn: this.wwn,
            capabilities: {
                sanitize: this.supports_sanitize,
                secure_erase: this.supports_secure_erase,
                encryption: this.supports_encryption,
                overwrite: this.supports_overwrite
            },
            recommendations: {
                method: this.recommended_method,
                nist_category: this.nist_category,
                estimated_time_minutes: this.estimated_time_minutes
            },
            safety: {
                is_simulation: this.is_simulation,
                is_vm_drive: this.is_vm_drive,
                safe_for_testing: this.safe_for_testing,
                safe_for_demo: this.isSafeForDemo()
            },
            metadata: {
                detected_at: this.detected_at,
                last_updated: this.last_updated
            }
        };
    }

    // Create drive instance from detection data
    static fromDetectionData(data) {
        return new Drive(data);
    }

    // Create simulation drive
    static createSimulation(options = {}) {
        return new Drive({
            id: options.id || `sim_${Date.now()}`,
            path: '/dev/null', // Safe simulation path
            model: options.model || 'Simulation Drive',
            manufacturer: options.manufacturer || 'SecureWipe Demo',
            serial: options.serial || `SIM-${Math.random().toString(36).substr(2, 9)}`,
            size: options.size || 1024 * 1024 * 1024, // 1GB default
            type: options.type || 'Simulation',
            bus: options.bus || 'Virtual',
            supports_sanitize: options.supports_sanitize !== false,
            supports_secure_erase: options.supports_secure_erase !== false,
            recommended_method: options.recommended_method || 'simulation',
            nist_category: options.nist_category || 'Clear',
            estimated_time_minutes: options.estimated_time_minutes || 5,
            is_simulation: true,
            safe_for_testing: true
        });
    }
}

module.exports = Drive;
