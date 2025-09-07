const express = require('express');
const router = express.Router();
const certificateService = require('../services/certificateService');
const wipeEngine = require('../services/wipeEngine');
const logger = require('../utils/logger');
const Joi = require('joi');

const generateCertSchema = Joi.object({
    wipe_session_id: Joi.string().required(),
    privacy_mode: Joi.boolean().default(false),
    operator_name: Joi.string().optional()
});

// POST /api/certificates/generate - Generate certificate
router.post('/generate', async (req, res) => {
    try {
        const { error, value } = generateCertSchema.validate(req.body);
        if (error) {
            return res.status(400).json({
                success: false,
                error: 'Invalid input',
                details: error.details[0].message
            });
        }

        const { wipe_session_id, privacy_mode, operator_name } = value;
        
        // Get wipe session
        const wipeSession = wipeEngine.getWipeStatus(wipe_session_id);
        if (!wipeSession) {
            return res.status(404).json({
                success: false,
                error: 'Wipe session not found',
                wipe_session_id
            });
        }

        if (wipeSession.status !== 'completed') {
            return res.status(400).json({
                success: false,
                error: 'Cannot generate certificate for incomplete wipe',
                current_status: wipeSession.status
            });
        }

        logger.info(`Certificate generation requested for wipe: ${wipe_session_id}`);
        
        const certificateInfo = await certificateService.generateCertificate(wipeSession, {
            privacy_mode,
            operator_name
        });
        
        res.json({
            success: true,
            certificate_info: certificateInfo,
            message: 'Certificate generated successfully',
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
});

// GET /api/certificates/:id - Get certificate by ID
router.get('/:id', (req, res) => {
    try {
        const { id } = req.params;
        const fs = require('fs');
        const path = require('path');
        
        const certPath = path.join(__dirname, '../public/certificates', `${id}.json`);
        
        if (!fs.existsSync(certPath)) {
            return res.status(404).json({
                success: false,
                error: 'Certificate not found',
                certificate_id: id
            });
        }

        const certificate = JSON.parse(fs.readFileSync(certPath, 'utf8'));
        
        res.json({
            success: true,
            certificate: certificate,
            retrieved_at: new Date().toISOString()
        });
        
    } catch (error) {
        logger.error('Get certificate failed:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to retrieve certificate'
        });
    }
});

// GET /api/certificates - List all certificates
router.get('/', (req, res) => {
    try {
        const fs = require('fs');
        const path = require('path');
        
        const certDir = path.join(__dirname, '../public/certificates');
        const files = fs.readdirSync(certDir).filter(f => f.endsWith('.json'));
        
        const certificates = files.map(file => {
            const certPath = path.join(certDir, file);
            const cert = JSON.parse(fs.readFileSync(certPath, 'utf8'));
            return {
                id: cert.id,
                device_model: cert.device.model,
                wipe_method: cert.wipe.method.name,
                nist_category: cert.wipe.method.nist_category,
                issued_at: cert.metadata.issued_at,
                is_demo: cert.sih_demo || false
            };
        });
        
        res.json({
            success: true,
            count: certificates.length,
            certificates: certificates.sort((a, b) => new Date(b.issued_at) - new Date(a.issued_at))
        });
        
    } catch (error) {
        logger.error('List certificates failed:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to list certificates'
        });
    }
});

module.exports = router;
