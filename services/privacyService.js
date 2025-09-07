const crypto = require('crypto');
const logger = require('../utils/logger');

class PrivacyService {
    constructor() {
        this.salt = process.env.PRIVACY_SALT || 'securewipe_sih_2025_default_salt';
        this.hashAlgorithm = 'sha256';
        this.hashLength = 16; // First 16 characters of hash
        
        logger.info('Privacy Service initialized with hash-based identifier protection');
    }

    // Hash sensitive identifiers for privacy protection
    hashIdentifier(identifier, customSalt = null) {
        if (!identifier) return null;
        
        const salt = customSalt || this.salt;
        const hash = crypto.createHash(this.hashAlgorithm)
            .update(identifier + salt)
            .digest('hex');
            
        return `HASH_${hash.substring(0, this.hashLength)}`;
    }

    // Hash multiple identifiers at once
    hashMultipleIdentifiers(identifiers, customSalt = null) {
        if (!Array.isArray(identifiers)) return [];
        
        return identifiers.map(id => ({
            original_provided: false, // Never expose original
            hashed: this.hashIdentifier(id, customSalt),
            hash_algorithm: this.hashAlgorithm,
            privacy_protected: true
        }));
    }

    // Create privacy-safe device info
    createPrivacySafeDeviceInfo(deviceInfo, privacyMode = false) {
        if (!privacyMode) {
            return {
                ...deviceInfo,
                privacy_mode: false,
                note: 'Full identifiers disclosed with user consent'
            };
        }
        
        return {
            model: deviceInfo.model, // Model is not sensitive
            manufacturer: deviceInfo.manufacturer,
            type: deviceInfo.type,
            size: deviceInfo.size,
            bus: deviceInfo.bus,
            
            // Hash sensitive identifiers
            serial: this.hashIdentifier(deviceInfo.serial),
            wwn: deviceInfo.wwn ? this.hashIdentifier(deviceInfo.wwn) : null,
            
            // Privacy metadata
            privacy_mode: true,
            privacy_method: 'SHA256_HASH_TRUNCATED',
            identifiers_hashed: ['serial', 'wwn'],
            note: 'Sensitive identifiers are cryptographically hashed for privacy'
        };
    }

    // Generate privacy notice for certificates
    generatePrivacyNotice(privacyMode) {
        if (!privacyMode) {
            return {
                privacy_level: 'FULL_DISCLOSURE',
                description: 'All device identifiers are included in the certificate',
                identifiers_protected: [],
                hash_method: null
            };
        }
        
        return {
            privacy_level: 'IDENTIFIER_PROTECTION',
            description: 'Sensitive device identifiers are cryptographically hashed',
            identifiers_protected: ['serial_number', 'wwn', 'unique_ids'],
            hash_method: {
                algorithm: this.hashAlgorithm,
                salt: 'SALTED',
                truncation: this.hashLength,
                reversible: false
            },
            notice: 'Original identifiers cannot be recovered from hashed values'
        };
    }

    // Validate hash format
    isValidHash(hashValue) {
        if (!hashValue || typeof hashValue !== 'string') return false;
        
        // Check for our hash format: HASH_[16 hex characters]
        const hashPattern = /^HASH_[a-f0-9]{16}$/i;
        return hashPattern.test(hashValue);
    }

    // Generate demonstration identifiers (for SIH demo)
    generateDemoIdentifiers(deviceType = 'generic') {
        const demoPatterns = {
            'nvme': 'SIM-NVMe-',
            'sata': 'SIM-SATA-', 
            'ufs': 'SIM-UFS-',
            'generic': 'SIM-DEV-'
        };
        
        const pattern = demoPatterns[deviceType] || demoPatterns['generic'];
        const randomSuffix = crypto.randomBytes(4).toString('hex').toUpperCase();
        
        return {
            serial: pattern + randomSuffix,
            wwn: `0x5002538e${crypto.randomBytes(4).toString('hex')}`,
            demo: true,
            note: 'Generated for SIH demonstration purposes'
        };
    }

    // Compliance check for privacy regulations
    checkPrivacyCompliance(certificateData) {
        const compliance = {
            gdpr_compliant: true,
            data_minimization: true,
            purpose_limitation: true,
            storage_limitation: true,
            issues: []
        };
        
        // Check for unnecessary personal data
        if (certificateData.location && (certificateData.location.lat || certificateData.location.lon)) {
            compliance.issues.push('Precise location data may violate privacy principles');
            compliance.gdpr_compliant = false;
        }
        
        // Check for sensitive identifiers in non-privacy mode
        if (!certificateData.device.privacy_mode) {
            if (certificateData.device.serial && !certificateData.device.serial.startsWith('SIM-')) {
                compliance.issues.push('Device serial number disclosed without privacy protection');
            }
        }
        
        // Check data retention
        if (!certificateData.metadata.expires_at) {
            compliance.storage_limitation = false;
            compliance.issues.push('No data retention policy specified');
        }
        
        return compliance;
    }

    // Anonymize certificate data for public transparency
    anonymizeForTransparency(certificateData) {
        return {
            id: certificateData.id,
            cert_hash: certificateData.cert_hash,
            
            // Device info - anonymized
            device_type: certificateData.device.type,
            device_model: certificateData.device.model,
            device_size_gb: Math.round(certificateData.device.capacity_bytes / (1024**3)),
            
            // Wipe info
            wipe_method: certificateData.wipe.method.name,
            nist_category: certificateData.compliance.category,
            
            // Timing (rounded for privacy)
            issued_date: certificateData.metadata.issued_at.split('T')[0], // Date only
            
            // Geographic (country level only)
            country: certificateData.location.country,
            
            // Metadata
            privacy_mode: certificateData.device.privacy_mode,
            demo_certificate: certificateData.sih_demo,
            
            // Anonymization metadata
            anonymized: true,
            anonymization_method: 'PRIVACY_SERVICE_V1',
            anonymized_at: new Date().toISOString()
        };
    }
}

module.exports = new PrivacyService();
