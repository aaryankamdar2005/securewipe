const express = require('express');
const router = express.Router();
const transparencyLog = require('../services/transparencyLog');
const logger = require('../utils/logger');

// GET /api/transparency/stats - Get public statistics
router.get('/stats', async (req, res) => {
    try {
        const stats = await transparencyLog.getPublicStats();
        
        res.json({
            success: true,
            stats: stats,
            message: 'Public transparency statistics',
            last_updated: new Date().toISOString()
        });
        
    } catch (error) {
        logger.error('Failed to get transparency stats:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to retrieve transparency statistics'
        });
    }
});

// GET /api/transparency/log - Get transparency log entries
router.get('/log', async (req, res) => {
    try {
        const { limit = 100, offset = 0 } = req.query;
        const entries = await transparencyLog.getEntries(
            parseInt(limit), 
            parseInt(offset)
        );
        
        res.json({
            success: true,
            entries: entries,
            pagination: {
                limit: parseInt(limit),
                offset: parseInt(offset),
                has_more: entries.length === parseInt(limit)
            }
        });
        
    } catch (error) {
        logger.error('Failed to get transparency log:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to retrieve transparency log'
        });
    }
});

// GET /api/transparency/verify/:hash - Verify certificate in transparency log
router.get('/verify/:hash', async (req, res) => {
    try {
        const { hash } = req.params;
        const verification = await transparencyLog.verifyCertificate(hash);
        
        res.json({
            success: true,
            certificate_hash: hash,
            verification: verification,
            verified_at: new Date().toISOString()
        });
        
    } catch (error) {
        logger.error('Transparency verification failed:', error);
        res.status(500).json({
            success: false,
            error: 'Transparency verification failed'
        });
    }
});

// GET /api/transparency/merkle-proof/:hash - Get merkle proof for certificate
router.get('/merkle-proof/:hash', async (req, res) => {
    try {
        const { hash } = req.params;
        const proof = await transparencyLog.getMerkleProof(hash);
        
        if (!proof) {
            return res.status(404).json({
                success: false,
                error: 'Certificate not found in transparency log'
            });
        }
        
        res.json({
            success: true,
            certificate_hash: hash,
            merkle_proof: proof,
            generated_at: new Date().toISOString()
        });
        
    } catch (error) {
        logger.error('Merkle proof generation failed:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to generate merkle proof'
        });
    }
});

module.exports = router;
