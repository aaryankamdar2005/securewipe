const express = require('express');
const router = express.Router();
const vmTestUtils = require('../utils/vmTestUtils');
const logger = require('../utils/logger');
const path = require('path');
const fs = require('fs');

// GET /api/vm-test/environment - Check VM test environment
router.get('/environment', async (req, res) => {
    try {
        const envCheck = await vmTestUtils.checkVMEnvironment();
        
        res.json({
            success: true,
            environment: envCheck,
            safety_status: envCheck.is_vm ? 'VM_DETECTED' : 'PHYSICAL_SYSTEM',
            testing_allowed: envCheck.safe_for_testing,
            timestamp: new Date().toISOString()
        });
        
    } catch (error) {
        logger.error('VM environment check failed:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to check VM environment'
        });
    }
});

// POST /api/vm-test/setup - Setup VM test environment
router.post('/setup', async (req, res) => {
    try {
        const { test_type = 'basic', size_mb = 100 } = req.body;
        
        // Safety check
        if (size_mb > 1000) { // 1GB max for safety
            return res.status(400).json({
                success: false,
                error: 'Test size too large for safety',
                max_size_mb: 1000
            });
        }
        
        const setupResult = await vmTestUtils.setupTestEnvironment(test_type, size_mb);
        
        res.json({
            success: true,
            setup: setupResult,
            message: 'VM test environment setup completed',
            safety_verified: true
        });
        
    } catch (error) {
        logger.error('VM test setup failed:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to setup VM test environment',
            details: error.message
        });
    }
});

// POST /api/vm-test/execute - Execute VM safe test
router.post('/execute', async (req, res) => {
    try {
        const { test_id, method = 'safe_overwrite' } = req.body;
        
        if (!test_id) {
            return res.status(400).json({
                success: false,
                error: 'Test ID is required'
            });
        }
        
        logger.info(`Executing VM safe test: ${test_id} with method: ${method}`);
        
        const testResult = await vmTestUtils.executeTest(test_id, method);
        
        res.json({
            success: true,
            test_result: testResult,
            safety_confirmed: true,
            executed_at: new Date().toISOString()
        });
        
    } catch (error) {
        logger.error('VM test execution failed:', error);
        res.status(500).json({
            success: false,
            error: 'VM test execution failed',
            details: error.message
        });
    }
});

// GET /api/vm-test/results/:test_id - Get test results
router.get('/results/:test_id', async (req, res) => {
    try {
        const { test_id } = req.params;
        const results = await vmTestUtils.getTestResults(test_id);
        
        if (!results) {
            return res.status(404).json({
                success: false,
                error: 'Test results not found',
                test_id: test_id
            });
        }
        
        res.json({
            success: true,
            test_id: test_id,
            results: results,
            retrieved_at: new Date().toISOString()
        });
        
    } catch (error) {
        logger.error('Failed to get test results:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to retrieve test results'
        });
    }
});

// DELETE /api/vm-test/cleanup/:test_id - Cleanup test environment
router.delete('/cleanup/:test_id', async (req, res) => {
    try {
        const { test_id } = req.params;
        
        const cleanupResult = await vmTestUtils.cleanupTest(test_id);
        
        res.json({
            success: true,
            test_id: test_id,
            cleanup: cleanupResult,
            message: 'Test environment cleaned up successfully'
        });
        
    } catch (error) {
        logger.error('Test cleanup failed:', error);
        res.status(500).json({
            success: false,
            error: 'Test cleanup failed',
            details: error.message
        });
    }
});

// GET /api/vm-test/safety-check - Perform comprehensive safety check
router.get('/safety-check', async (req, res) => {
    try {
        const safetyCheck = await vmTestUtils.comprehensiveSafetyCheck();
        
        res.json({
            success: true,
            safety_check: safetyCheck,
            overall_status: safetyCheck.safe ? 'SAFE' : 'UNSAFE',
            recommendations: safetyCheck.recommendations,
            checked_at: new Date().toISOString()
        });
        
    } catch (error) {
        logger.error('Safety check failed:', error);
        res.status(500).json({
            success: false,
            error: 'Safety check failed',
            details: error.message
        });
    }
});

module.exports = router;
