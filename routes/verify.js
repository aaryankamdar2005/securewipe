const express = require('express');
const router = express.Router();
const certificateService = require('../services/certificateService');
const transparencyLog = require('../services/transparencyLog');
const logger = require('../utils/logger');
const path = require('path');
const fs = require('fs');
const Joi = require('joi');

// Validation schemas
const batchVerifySchema = Joi.object({
    certificate_ids: Joi.array().items(Joi.string()).min(1).max(50).required()
});

const uploadVerifySchema = Joi.object({
    certificate_json: Joi.alternatives().try(Joi.string(), Joi.object()).required(),
    signature: Joi.string().optional()
});

// GET /api/verify/:id - Verify certificate by ID
router.get('/:id', async (req, res) => {
    try {
        const { id } = req.params;
        
        if (!id || typeof id !== 'string') {
            return res.status(400).json({
                success: false,
                error: 'Valid certificate ID is required'
            });
        }

        logger.info(`Certificate verification requested: ${id}`);
        
        // Load certificate
        const certPath = path.join(__dirname, '../public/certificates', `${id}.json`);
        
        if (!fs.existsSync(certPath)) {
            return res.status(404).json({
                success: false,
                error: 'Certificate not found',
                certificate_id: id,
                suggestion: 'Verify the certificate ID is correct'
            });
        }

        const certificate = JSON.parse(fs.readFileSync(certPath, 'utf8'));
        
        // Perform multi-layered verification
        const verificationResults = await this.performComprehensiveVerification(certificate);
        
        const overallValid = verificationResults.every(result => result.status === 'PASS');
        
        const response = {
            certificate_id: id,
            overall_status: overallValid ? 'VALID' : 'INVALID',
            verification_results: verificationResults,
            certificate_summary: {
                device_model: certificate.device?.model,
                wipe_method: certificate.wipe?.method?.name,
                nist_category: certificate.compliance?.category,
                issued_at: certificate.metadata?.issued_at,
                operator: certificate.wipe?.operator,
                is_demo: certificate.sih_demo || false
            },
            verified_at: new Date().toISOString(),
            verification_method: 'comprehensive_multi_layer'
        };
        
        logger.info(`Certificate verification completed: ${id} - ${response.overall_status}`);
        
        res.json({
            success: true,
            verification: response
        });
        
    } catch (error) {
        logger.error('Certificate verification failed:', error);
        res.status(500).json({
            success: false,
            error: 'Certificate verification failed',
            details: error.message,
            certificate_id: req.params.id
        });
    }
});

// POST /api/verify/batch - Verify multiple certificates
router.post('/batch', async (req, res) => {
    try {
        const { error, value } = batchVerifySchema.validate(req.body);
        if (error) {
            return res.status(400).json({
                success: false,
                error: 'Invalid batch verification request',
                details: error.details[0].message
            });
        }

        const { certificate_ids } = value;
        
        logger.info(`Batch verification requested for ${certificate_ids.length} certificates`);
        
        const verificationPromises = certificate_ids.map(async (id) => {
            try {
                // Reuse single certificate verification logic
                const certPath = path.join(__dirname, '../public/certificates', `${id}.json`);
                
                if (!fs.existsSync(certPath)) {
                    return {
                        certificate_id: id,
                        success: false,
                        error: 'Certificate not found'
                    };
                }

                const certificate = JSON.parse(fs.readFileSync(certPath, 'utf8'));
                const verificationResults = await this.performComprehensiveVerification(certificate);
                const overallValid = verificationResults.every(result => result.status === 'PASS');
                
                return {
                    certificate_id: id,
                    success: true,
                    overall_status: overallValid ? 'VALID' : 'INVALID',
                    verification_count: verificationResults.length,
                    passed_checks: verificationResults.filter(r => r.status === 'PASS').length
                };
                
            } catch (error) {
                return {
                    certificate_id: id,
                    success: false,
                    error: error.message
                };
            }
        });
        
        const results = await Promise.all(verificationPromises);
        
        const summary = {
            total_requested: results.length,
            successful_verifications: results.filter(r => r.success).length,
            valid_certificates: results.filter(r => r.success && r.overall_status === 'VALID').length,
            invalid_certificates: results.filter(r => r.success && r.overall_status === 'INVALID').length,
            errors: results.filter(r => !r.success).length
        };
        
        res.json({
            success: true,
            summary: summary,
            results: results,
            batch_verified_at: new Date().toISOString()
        });
        
    } catch (error) {
        logger.error('Batch verification failed:', error);
        res.status(500).json({
            success: false,
            error: 'Batch verification failed',
            details: error.message
        });
    }
});

// POST /api/verify/upload - Verify uploaded certificate file
router.post('/upload', async (req, res) => {
    try {
        const { error, value } = uploadVerifySchema.validate(req.body);
        if (error) {
            return res.status(400).json({
                success: false,
                error: 'Invalid upload verification request',
                details: error.details[0].message
            });
        }

        const { certificate_json, signature } = value;
        
        let certificate;
        try {
            certificate = typeof certificate_json === 'string' 
                ? JSON.parse(certificate_json) 
                : certificate_json;
        } catch (parseError) {
            return res.status(400).json({
                success: false,
                error: 'Invalid JSON format',
                details: parseError.message
            });
        }
        
        logger.info(`Upload verification requested for certificate: ${certificate.id || 'unknown'}`);
        
        // Use provided signature or extract from certificate
        const signatureToVerify = signature || certificate.signature?.value;
        
        if (!signatureToVerify) {
            return res.status(400).json({
                success: false,
                error: 'No signature found',
                message: 'Signature must be provided separately or included in certificate'
            });
        }
        
        // Perform verification on uploaded certificate
        const verificationResults = await this.performComprehensiveVerification(certificate);
        const overallValid = verificationResults.every(result => result.status === 'PASS');
        
        res.json({
            success: true,
            verification: {
                overall_status: overallValid ? 'VALID' : 'INVALID',
                verification_results: verificationResults,
                certificate_info: {
                    id: certificate.id,
                    device: certificate.device?.model,
                    method: certificate.wipe?.method?.name,
                    issued: certificate.metadata?.issued_at
                },
                upload_verified_at: new Date().toISOString()
            }
        });
        
    } catch (error) {
        logger.error('Upload verification failed:', error);
        res.status(500).json({
            success: false,
            error: 'Upload verification failed',
            details: error.message
        });
    }
});

// GET /api/verify/qr/:hash - Verify certificate by QR code hash
router.get('/qr/:hash', async (req, res) => {
    try {
        const { hash } = req.params;
        
        // Search for certificate with matching hash
        const certificatesDir = path.join(__dirname, '../public/certificates');
        const files = fs.readdirSync(certificatesDir).filter(f => f.endsWith('.json'));
        
        let matchingCertificate = null;
        let certificateId = null;
        
        for (const file of files) {
            const certPath = path.join(certificatesDir, file);
            const cert = JSON.parse(fs.readFileSync(certPath, 'utf8'));
            
            if (cert.cert_hash === hash) {
                matchingCertificate = cert;
                certificateId = cert.id;
                break;
            }
        }
        
        if (!matchingCertificate) {
            return res.status(404).json({
                success: false,
                error: 'Certificate not found for provided hash',
                hash: hash
            });
        }
        
        // Perform verification
        const verificationResults = await this.performComprehensiveVerification(matchingCertificate);
        const overallValid = verificationResults.every(result => result.status === 'PASS');
        
        res.json({
            success: true,
            verification: {
                certificate_id: certificateId,
                overall_status: overallValid ? 'VALID' : 'INVALID',
                qr_hash: hash,
                device: matchingCertificate.device?.model,
                method: matchingCertificate.wipe?.method?.name,
                issued: matchingCertificate.metadata?.issued_at,
                verification_summary: {
                    total_checks: verificationResults.length,
                    passed_checks: verificationResults.filter(r => r.status === 'PASS').length
                }
            },
            qr_verified_at: new Date().toISOString()
        });
        
    } catch (error) {
        logger.error('QR verification failed:', error);
        res.status(500).json({
            success: false,
            error: 'QR verification failed',
            details: error.message
        });
    }
});

// GET /api/verify/stats - Get verification statistics
router.get('/stats', async (req, res) => {
    try {
        const certificatesDir = path.join(__dirname, '../public/certificates');
        const files = fs.readdirSync(certificatesDir).filter(f => f.endsWith('.json'));
        
        const stats = {
            total_certificates: files.length,
            verification_stats: {
                total_verifications_performed: 0,
                valid_certificates: 0,
                invalid_certificates: 0
            },
            certificate_types: {},
            methods_distribution: {},
            nist_categories: { Purge: 0, Clear: 0, Destroy: 0 },
            demo_certificates: 0
        };
        
        files.forEach(file => {
            try {
                const certPath = path.join(certificatesDir, file);
                const cert = JSON.parse(fs.readFileSync(certPath, 'utf8'));
                
                // Count by device type
                const deviceType = cert.device?.type || 'Unknown';
                stats.certificate_types[deviceType] = (stats.certificate_types[deviceType] || 0) + 1;
                
                // Count by wipe method
                const method = cert.wipe?.method?.name || 'Unknown';
                stats.methods_distribution[method] = (stats.methods_distribution[method] || 0) + 1;
                
                // Count by NIST category
                const category = cert.compliance?.category;
                if (category && stats.nist_categories[category] !== undefined) {
                    stats.nist_categories[category]++;
                }
                
                // Count demo certificates
                if (cert.sih_demo) {
                    stats.demo_certificates++;
                }
                
            } catch (error) {
                logger.warn(`Skipping invalid certificate file: ${file}`);
            }
        });
        
        res.json({
            success: true,
            statistics: stats,
            generated_at: new Date().toISOString()
        });
        
    } catch (error) {
        logger.error('Failed to generate verification stats:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to generate verification statistics'
        });
    }
});

// Helper method for comprehensive verification
router.performComprehensiveVerification = async function(certificate) {
    const results = [];
    
    // 1. Cryptographic signature verification
    try {
        const cryptoVerification = await certificateService.verifyCertificate(
            certificate,
            certificate.signature?.value
        );
        
        results.push({
            check: 'cryptographic_signature',
            status: cryptoVerification.valid ? 'PASS' : 'FAIL',
            details: {
                algorithm: certificate.signature?.algorithm,
                public_key_fingerprint: cryptoVerification.public_key_fingerprint,
                verified_at: cryptoVerification.verified_at
            },
            error: cryptoVerification.error
        });
    } catch (error) {
        results.push({
            check: 'cryptographic_signature',
            status: 'FAIL',
            error: error.message
        });
    }
    
    // 2. Transparency log verification
    try {
        const transparencyVerification = await transparencyLog.verifyCertificate(
            certificate.cert_hash
        );
        
        results.push({
            check: 'transparency_log',
            status: transparencyVerification.found ? 'PASS' : 'FAIL',
            details: {
                entry_index: transparencyVerification.entry_index,
                added_at: transparencyVerification.added_at,
                merkle_root: transparencyVerification.merkle_root
            }
        });
    } catch (error) {
        results.push({
            check: 'transparency_log',
            status: 'FAIL',
            error: error.message
        });
    }
    
    // 3. Structural validation
    try {
        const Certificate = require('../models/Certificate');
        const certInstance = new Certificate(certificate);
        const structuralValidation = certInstance.validate();
        
        results.push({
            check: 'structural_validation',
            status: structuralValidation.valid ? 'PASS' : 'FAIL',
            details: {
                schema_version: certificate.schema_version,
                required_fields_present: structuralValidation.valid
            },
            errors: structuralValidation.errors
        });
    } catch (error) {
        results.push({
            check: 'structural_validation',
            status: 'FAIL',
            error: error.message
        });
    }
    
    // 4. NIST compliance check
    try {
        const nistCompliance = this.validateNISTCompliance(certificate);
        
        results.push({
            check: 'nist_compliance',
            status: nistCompliance.compliant ? 'PASS' : 'WARN',
            details: {
                category: certificate.compliance?.category,
                standard: certificate.standard,
                method_appropriate: nistCompliance.method_appropriate
            },
            warnings: nistCompliance.warnings
        });
    } catch (error) {
        results.push({
            check: 'nist_compliance',
            status: 'FAIL',
            error: error.message
        });
    }
    
    // 5. Certificate hash integrity
    try {
        const cryptoUtils = require('../utils/cryptoUtils');
        const canonicalData = cryptoUtils.canonicalizeCertificate(certificate);
        const calculatedHash = cryptoUtils.hash(canonicalData);
        const hashMatches = calculatedHash === certificate.cert_hash;
        
        results.push({
            check: 'hash_integrity',
            status: hashMatches ? 'PASS' : 'FAIL',
            details: {
                provided_hash: certificate.cert_hash,
                calculated_hash: calculatedHash,
                hash_matches: hashMatches
            }
        });
    } catch (error) {
        results.push({
            check: 'hash_integrity',
            status: 'FAIL',
            error: error.message
        });
    }
    
    return results;
};

// Helper method for NIST compliance validation
router.validateNISTCompliance = function(certificate) {
    const result = {
        compliant: true,
        method_appropriate: true,
        warnings: []
    };
    
    try {
        const category = certificate.compliance?.category;
        const deviceType = certificate.device?.type;
        const method = certificate.wipe?.method?.type;
        
        // Check if NIST category is valid
        if (!['Clear', 'Purge', 'Destroy'].includes(category)) {
            result.compliant = false;
            result.warnings.push('Invalid NIST category');
        }
        
        // Check method appropriateness for device type
        if (deviceType?.includes('HDD') && category === 'Clear') {
            result.warnings.push('Clear category may not be sufficient for HDD - consider Purge');
        }
        
        if (deviceType?.includes('SSD') && method?.includes('overwrite')) {
            result.method_appropriate = false;
            result.warnings.push('Overwrite methods not recommended for SSDs');
        }
        
    } catch (error) {
        result.compliant = false;
        result.warnings.push(`NIST validation error: ${error.message}`);
    }
    
    return result;
};

module.exports = router;
