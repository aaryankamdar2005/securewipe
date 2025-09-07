const vmTestUtils = require('../utils/vmTestUtils');
const logger = require('../utils/logger');

describe('VM Safety Tests', () => {
    let testId;

    beforeAll(async () => {
        logger.info('Starting VM safety test suite');
    });

    afterEach(async () => {
        // Cleanup any active tests
        if (testId) {
            await vmTestUtils.cleanupTest(testId);
            testId = null;
        }
    });

    afterAll(async () => {
        logger.info('VM safety test suite completed');
    });

    test('VM Environment Detection', async () => {
        const envCheck = await vmTestUtils.checkVMEnvironment();
        
        expect(envCheck).toHaveProperty('is_vm');
        expect(envCheck).toHaveProperty('safe_for_testing');
        expect(envCheck).toHaveProperty('safety_level');
        
        logger.info(`VM Environment: ${envCheck.is_vm ? 'VM' : 'Physical'}`);
    });

    test('Test Environment Setup', async () => {
        const setup = await vmTestUtils.setupTestEnvironment('basic', 10);
        testId = setup.id;
        
        expect(setup).toHaveProperty('id');
        expect(setup).toHaveProperty('safety_verified', true);
        expect(setup.size_mb).toBe(10);
        
        logger.info(`Test environment setup: ${setup.id}`);
    });

    test('Safe File Overwrite', async () => {
        // Setup test
        const setup = await vmTestUtils.setupTestEnvironment('file_overwrite', 5);
        testId = setup.id;
        
        // Execute safe overwrite
        const results = await vmTestUtils.executeTest(testId, 'safe_overwrite');
        
        expect(results).toHaveProperty('verification_passed', true);
        expect(results.files_processed).toBeGreaterThan(0);
        expect(results.files_verified).toBe(results.files_processed);
        
        logger.info(`Safe overwrite test passed: ${results.files_verified}/${results.files_processed} files`);
    });

    test('Safety Limits Enforcement', async () => {
        // Test size limit enforcement
        await expect(
            vmTestUtils.setupTestEnvironment('basic', 2000) // Over 1GB limit
        ).rejects.toThrow('exceeds safety limit');
        
        logger.info('Safety limits properly enforced');
    });

    test('Comprehensive Safety Check', async () => {
        const safetyCheck = await vmTestUtils.comprehensiveSafetyCheck();
        
        expect(safetyCheck).toHaveProperty('safe');
        expect(safetyCheck).toHaveProperty('checks');
        expect(safetyCheck).toHaveProperty('recommendations');
        expect(Array.isArray(safetyCheck.recommendations)).toBe(true);
        
        logger.info(`Safety check status: ${safetyCheck.safe ? 'SAFE' : 'UNSAFE'}`);
        safetyCheck.recommendations.forEach(rec => logger.info(`Recommendation: ${rec}`));
    });

    test('Test Cleanup', async () => {
        // Setup a test to cleanup
        const setup = await vmTestUtils.setupTestEnvironment('basic', 1);
        const testIdToClean = setup.id;
        
        // Cleanup
        const cleanupResult = await vmTestUtils.cleanupTest(testIdToClean);
        
        expect(cleanupResult.success).toBe(true);
        expect(cleanupResult.test_id).toBe(testIdToClean);
        
        // Verify test is no longer available
        const results = await vmTestUtils.getTestResults(testIdToClean);
        expect(results).toBeNull();
        
        logger.info(`Test cleanup successful: ${testIdToClean}`);
    });

    test('Multiple Concurrent Tests', async () => {
        // Setup multiple small tests
        const setup1 = await vmTestUtils.setupTestEnvironment('basic', 1);
        const setup2 = await vmTestUtils.setupTestEnvironment('file_overwrite', 1);
        
        // Execute both
        const [results1, results2] = await Promise.all([
            vmTestUtils.executeTest(setup1.id, 'safe_overwrite'),
            vmTestUtils.executeTest(setup2.id, 'zero_fill')
        ]);
        
        expect(results1.verification_passed).toBe(true);
        expect(results2.verification_passed).toBe(true);
        
        // Cleanup both
        await vmTestUtils.cleanupTest(setup1.id);
        await vmTestUtils.cleanupTest(setup2.id);
        
        logger.info('Concurrent tests completed successfully');
    });
});

// Manual test runner for SIH demo
if (require.main === module) {
    console.log(' Running VM Safety Tests for SIH Demo');
    console.log('=====================================');
    
    async function runDemoTests() {
        try {
            // Environment check
            console.log('\n1. Checking VM Environment...');
            const env = await vmTestUtils.checkVMEnvironment();
            console.log(`   Result: ${env.is_vm ? ' VM Detected' : '  Physical System'}`);
            console.log(`   Safety: ${env.safety_level}`);
            
            // Safety check
            console.log('\n2. Comprehensive Safety Check...');
            const safety = await vmTestUtils.comprehensiveSafetyCheck();
            console.log(`   Result: ${safety.safe ? ' SAFE' : ' UNSAFE'}`);
            safety.recommendations.forEach(rec => console.log(`   • ${rec}`));
            
            if (!safety.safe) {
                console.log('\n System not safe for testing. Aborting.');
                return;
            }
            
            // Test execution
            console.log('\n3. Setting up test environment...');
            const setup = await vmTestUtils.setupTestEnvironment('basic', 5);
            console.log(`   Test ID: ${setup.id}`);
            
            console.log('\n4. Executing safe overwrite test...');
            const results = await vmTestUtils.executeTest(setup.id, 'safe_overwrite');
            console.log(`   Result: ${results.verification_passed ? ' PASSED' : ' FAILED'}`);
            console.log(`   Files: ${results.files_verified}/${results.files_processed} verified`);
            
            console.log('\n5. Cleaning up...');
            await vmTestUtils.cleanupTest(setup.id);
            console.log('    Cleanup completed');
            
            console.log('\n All VM safety tests completed successfully!');
            
        } catch (error) {
            console.error('\n Test failed:', error.message);
        }
    }
    
    runDemoTests();
}
