const certificateService = require('../services/certificateService');
const transparencyLog = require('../services/transparencyLog');
const logger = require('../utils/logger');
const path = require('path');
const fs = require('fs');

class CertificateController {
    async generateCertificate(req, res) {
        try {
            const { wipe_session_id, privacy_mode = false, operator_name } = req.body;
            
            if (!wipe_session_id) {
                return res.status(400).json({
                    success: false,
                    error: 'Wipe session ID is required',
                    required_fields: ['wipe_session_id']
                });
            }

            logger.info(`📜 Certificate generation requested for session: ${wipe_session_id}`);
            
            // Get wipe session
            const wipeEngine = require('../services/wipeEngine');
            const wipeSession = wipeEngine.getWipeStatus(wipe_session_id);
            
            if (!wipeSession) {
                return res.status(404).json({
                    success: false,
                    error: 'Wipe session not found',
                    wipe_session_id: wipe_session_id
                });
            }

            if (wipeSession.status !== 'completed') {
                return res.status(400).json({
                    success: false,
                    error: 'Cannot generate certificate for incomplete wipe',
                    current_status: wipeSession.status,
                    message: 'Wait for wipe to complete before generating certificate'
                });
            }
            
            const certificateInfo = await certificateService.generateCertificate(wipeSession, {
                privacy_mode,
                operator_name
            });
            
            // Add to transparency log
            await transparencyLog.addCertificate(certificateInfo.certificate);
            
            logger.info(`✅ Certificate generated successfully: ${certificateInfo.id}`);
            
            res.json({
                success: true,
                certificate_info: certificateInfo,
                message: 'Certificate generated and signed successfully',
                transparency: {
                    submitted: true,
                    public_verification: true
                },
                sih_demo: true
            });
            
        } catch (error) {
            logger.error('Certificate generation failed:', error);
            res.status(500).json({
                success: false,
                error: 'Certificate generation failed',
                details: error.message
            });
        }
    }

    async getCertificate(req, res) {
        try {
            const { id } = req.params;
            const { format = 'json' } = req.query;
            
            if (!id) {
                return res.status(400).json({
                    success: false,
                    error: 'Certificate ID is required'
                });
            }

            const certPath = path.join(__dirname, '../public/certificates', `${id}.${format}`);
            
            if (!fs.existsSync(certPath)) {
                return res.status(404).json({
                    success: false,
                    error: 'Certificate not found',
                    certificate_id: id,
                    available_formats: ['json', 'pdf']
                });
            }

            if (format === 'pdf') {
                res.setHeader('Content-Type', 'application/pdf');
                res.setHeader('Content-Disposition', `attachment; filename="securewipe-certificate-${id}.pdf"`);
                return res.sendFile(certPath);
            } else {
                const certificate = JSON.parse(fs.readFileSync(certPath, 'utf8'));
                res.json({
                    success: true,
                    certificate: certificate,
                    retrieved_at: new Date().toISOString(),
                    verification_url: `/api/verify/${id}`
                });
            }
            
        } catch (error) {
            logger.error('Failed to retrieve certificate:', error);
            res.status(500).json({
                success: false,
                error: 'Failed to retrieve certificate',
                details: error.message
            });
        }
    }

    async listCertificates(req, res) {
        try {
            const { limit = 50, offset = 0, demo_only = true } = req.query;
            
            const certDir = path.join(__dirname, '../public/certificates');
            
            if (!fs.existsSync(certDir)) {
                return res.json({
                    success: true,
                    count: 0,
                    certificates: [],
                    message: 'No certificates found'
                });
            }

            const files = fs.readdirSync(certDir)
                .filter(f => f.endsWith('.json'))
                .sort((a, b) => {
                    const statA = fs.statSync(path.join(certDir, a));
                    const statB = fs.statSync(path.join(certDir, b));
                    return statB.mtime - statA.mtime; // Newest first
                });
            
            const certificates = files
                .slice(parseInt(offset), parseInt(offset) + parseInt(limit))
                .map(file => {
                    try {
                        const certPath = path.join(certDir, file);
                        const cert = JSON.parse(fs.readFileSync(certPath, 'utf8'));
                        
                        // Filter demo certificates if requested
                        if (demo_only && !cert.sih_demo) return null;
                        
                        return {
                            id: cert.id,
                            device_model: cert.device.model,
                            device_type: cert.device.type,
                            wipe_method: cert.wipe.method.name,
                            nist_category: cert.wipe.method.nist_category,
                            issued_at: cert.metadata.issued_at,
                            operator: cert.wipe.operator,
                            is_demo: cert.sih_demo || false,
                            privacy_mode: cert.device.privacy_mode,
                            file_size: fs.statSync(certPath).size
                        };
                    } catch (e) {
                        logger.warn(`Skipping invalid certificate file: ${file}`);
                        return null;
                    }
                })
                .filter(cert => cert !== null);
            
            const totalCount = files.length;
            
            res.json({
                success: true,
                count: certificates.length,
                total: totalCount,
                offset: parseInt(offset),
                limit: parseInt(limit),
                certificates: certificates,
                has_more: parseInt(offset) + parseInt(limit) < totalCount
            });
            
        } catch (error) {
            logger.error('Failed to list certificates:', error);
            res.status(500).json({
                success: false,
                error: 'Failed to list certificates',
                details: error.message
            });
        }
    }

    async verifyCertificate(req, res) {
        try {
            const { id } = req.params;
            
            const certPath = path.join(__dirname, '../public/certificates', `${id}.json`);
            
            if (!fs.existsSync(certPath)) {
                return res.status(404).json({
                    success: false,
                    error: 'Certificate not found for verification',
                    certificate_id: id
                });
            }

            const certificate = JSON.parse(fs.readFileSync(certPath, 'utf8'));
            
            // Verify cryptographic signature
            const verificationResult = await certificateService.verifyCertificate(
                certificate,
                certificate.signature.value
            );
            
            // Check transparency log
            const transparencyVerification = await transparencyLog.verifyCertificate(id);
            
            const result = {
                certificate_id: id,
                cryptographic_verification: verificationResult,
                transparency_verification: transparencyVerification,
                certificate_details: {
                    device: certificate.device.model,
                    method: certificate.wipe.method.name,
                    issued: certificate.metadata.issued_at,
                    nist_category: certificate.wipe.method.nist_category
                },
                overall_status: verificationResult.valid && transparencyVerification.found ? 'VALID' : 'INVALID',
                verified_at: new Date().toISOString()
            };
            
            logger.info(`🔍 Certificate verification: ${id} - ${result.overall_status}`);
            
            res.json({
                success: true,
                verification: result,
                sih_demo: certificate.sih_demo || false
            });
            
        } catch (error) {
            logger.error('Certificate verification failed:', error);
            res.status(500).json({
                success: false,
                error: 'Certificate verification failed',
                details: error.message
            });
        }
    }
}

module.exports = new CertificateController();
