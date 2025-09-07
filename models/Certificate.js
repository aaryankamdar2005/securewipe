const { v4: uuidv4 } = require('uuid');
const crypto = require('crypto');

class Certificate {
    constructor(data) {
        this.id = data.id || uuidv4();
        this.schema_version = data.schema_version || '1.2-SIH2025';
        this.standard = data.standard || 'NIST SP 800-88 Rev. 1';
        
        // SIH Demo information
        this.demo_info = data.demo_info || {
            event: 'Smart India Hackathon 2025',
            problem_statement: 'SIH25070',
            team: 'CodeCrafters',
            safety_mode: true
        };
        
        // Device information
        this.device = data.device || {};
        this.wipe = data.wipe || {};
        this.host = data.host || {};
        this.location = data.location || {};
        this.compliance = data.compliance || {};
        
        // Certificate metadata
        this.metadata = data.metadata || {
            issued_by: 'SecureWipe SIH Demo CA',
            issued_at: new Date().toISOString(),
            certificate_version: '1.0-SIH2025'
        };
        
        // Cryptographic data
        this.signature = data.signature || null;
        this.cert_hash = data.cert_hash || null;
        this.sih_demo = data.sih_demo !== false; // Default to true for SIH
    }

    // Generate certificate hash
    generateHash() {
        const canonicalData = this.getCanonicalData();
        this.cert_hash = crypto.createHash('sha256')
            .update(canonicalData)
            .digest('hex');
        return this.cert_hash;
    }

    // Get canonical representation for signing
    getCanonicalData() {
        const data = {
            id: this.id,
            schema_version: this.schema_version,
            standard: this.standard,
            device: this.device,
            wipe: this.wipe,
            host: this.host,
            location: this.location,
            compliance: this.compliance,
            metadata: this.metadata
        };
        
        // Sort keys recursively for deterministic JSON
        const sortKeys = (obj) => {
            if (obj === null || typeof obj !== 'object' || obj instanceof Array) {
                return obj;
            }
            const sorted = {};
            Object.keys(obj).sort().forEach(key => {
                sorted[key] = sortKeys(obj[key]);
            });
            return sorted;
        };
        
        return JSON.stringify(sortKeys(data), null, 0);
    }

    // Validate certificate data
    validate() {
        const errors = [];
        
        // Required fields validation
        if (!this.id) errors.push('Certificate ID is required');
        if (!this.device.model) errors.push('Device model is required');
        if (!this.wipe.method) errors.push('Wipe method information is required');
        if (!this.wipe.session_id) errors.push('Wipe session ID is required');
        if (!this.metadata.issued_at) errors.push('Issue timestamp is required');
        
        // Compliance validation
        if (!this.compliance.nist_sp_800_88) errors.push('NIST SP 800-88 compliance flag required');
        if (!['Clear', 'Purge', 'Destroy'].includes(this.compliance.category)) {
            errors.push('Valid NIST category is required');
        }
        
        // Signature validation (if present)
        if (this.signature) {
            if (!this.signature.algorithm || !this.signature.value || !this.signature.public_key) {
                errors.push('Complete signature information required');
            }
        }
        
        return {
            valid: errors.length === 0,
            errors: errors
        };
    }

    // Check if certificate has expired (if applicable)
    isExpired() {
        if (!this.metadata.expires_at) return false; // Never expires
        return new Date(this.metadata.expires_at) < new Date();
    }

    // Get certificate age in days
    getAgeInDays() {
        const issued = new Date(this.metadata.issued_at);
        const now = new Date();
        return Math.floor((now - issued) / (1000 * 60 * 60 * 24));
    }

    // Get certificate summary for listings
    getSummary() {
        return {
            id: this.id,
            device_model: this.device.model,
            device_type: this.device.type,
            wipe_method: this.wipe.method?.name,
            nist_category: this.compliance.category,
            issued_at: this.metadata.issued_at,
            operator: this.wipe.operator,
            is_demo: this.sih_demo,
            privacy_mode: this.device.privacy_mode || false,
            cert_hash: this.cert_hash?.substring(0, 16) + '...'
        };
    }

    // Generate QR code data
    generateQRData() {
        return JSON.stringify({
            cert_id: this.id,
            cert_hash: this.cert_hash,
            device: this.device.model,
            method: this.wipe.method?.name,
            category: this.compliance.category,
            issued: this.metadata.issued_at,
            verify_url: `https://securewipe-sih.demo/verify/${this.id}`,
            demo: this.sih_demo
        });
    }

    // Convert to JSON for API responses
    toJSON() {
        return {
            id: this.id,
            schema_version: this.schema_version,
            standard: this.standard,
            demo_info: this.demo_info,
            device: this.device,
            wipe: this.wipe,
            host: this.host,
            location: this.location,
            compliance: this.compliance,
            metadata: this.metadata,
            signature: this.signature,
            cert_hash: this.cert_hash,
            sih_demo: this.sih_demo
        };
    }

    // Create certificate from wipe session
    static fromWipeSession(wipeSession, options = {}) {
        return new Certificate({
            device: {
                type: wipeSession.drive_info.type,
                model: wipeSession.drive_info.model,
                serial: options.privacy_mode 
                    ? Certificate.hashIdentifier(wipeSession.drive_info.serial)
                    : wipeSession.drive_info.serial,
                firmware: wipeSession.drive_info.firmware,
                capacity_bytes: wipeSession.drive_info.size,
                bus: wipeSession.drive_info.bus,
                privacy_mode: options.privacy_mode || false,
                is_simulation: wipeSession.drive_info.is_simulation || false
            },
            wipe: {
                session_id: wipeSession.id,
                method: {
                    name: wipeSession.method.name,
                    type: wipeSession.method.type,
                    nist_category: wipeSession.nist_category,
                    description: wipeSession.method.description,
                    effectiveness: wipeSession.method.effectiveness
                },
                timing: {
                    start_time_utc: wipeSession.start_time,
                    end_time_utc: wipeSession.end_time,
                    duration_seconds: Math.round(
                        (new Date(wipeSession.end_time) - new Date(wipeSession.start_time)) / 1000
                    )
                },
                verification: wipeSession.verification_results,
                operator: wipeSession.operator
            },
            compliance: {
                nist_sp_800_88: true,
                category: wipeSession.nist_category,
                confidence_level: Certificate.getConfidenceLevel(wipeSession.method),
                standards_met: ['NIST SP 800-88', 'ISO 27040']
            },
            host: {
                platform: process.platform,
                wipeos_version: 'SecureWipe SIH Demo v1.0.0',
                node_version: process.version,
                safety_mode: wipeSession.safety_mode
            },
            location: {
                country: 'IN',
                region: 'SIH Demo Environment'
            }
        });
    }

    // Hash identifier for privacy
    static hashIdentifier(identifier) {
        return crypto.createHash('sha256')
            .update(identifier + (process.env.PRIVACY_SALT || 'sih2025'))
            .digest('hex')
            .substring(0, 16);
    }

    // Get confidence level based on method
    static getConfidenceLevel(method) {
        const confidenceLevels = {
            'Purge': 'Very High (99.9%+)',
            'Clear': 'High (95%+)',
            'Destroy': 'Maximum (100%)'
        };
        return confidenceLevels[method.category] || 'Medium';
    }
}

module.exports = Certificate;
