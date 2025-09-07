const crypto = require('crypto');
const sodium = require('libsodium-wrappers');
const logger = require('./logger');

class CryptoUtils {
    constructor() {
        this.ready = false;
        this.initSodium();
    }

    async initSodium() {
        try {
            await sodium.ready;
            this.ready = true;
            logger.info('Cryptographic utilities initialized with libsodium');
        } catch (error) {
            logger.error('Failed to initialize sodium:', error);
        }
    }

    // Generate Ed25519 keypair
    generateEd25519KeyPair() {
        if (!this.ready) throw new Error('Crypto utils not ready');
        return sodium.crypto_sign_keypair();
    }

    // Sign data with Ed25519
    signEd25519(data, privateKey) {
        if (!this.ready) throw new Error('Crypto utils not ready');
        const message = Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8');
        return sodium.crypto_sign_detached(message, privateKey);
    }

    // Verify Ed25519 signature
    verifyEd25519(data, signature, publicKey) {
        if (!this.ready) throw new Error('Crypto utils not ready');
        try {
            const message = Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8');
            const sig = Buffer.isBuffer(signature) ? signature : Buffer.from(signature, 'hex');
            const pub = Buffer.isBuffer(publicKey) ? publicKey : Buffer.from(publicKey, 'hex');
            
            return sodium.crypto_sign_verify_detached(sig, message, pub);
        } catch (error) {
            logger.error('Ed25519 verification failed:', error);
            return false;
        }
    }

    // Validate certificate signature
    validateCertificateSignature(certificate) {
        if (!certificate.signature) {
            return { valid: false, error: 'No signature present' };
        }
        
        try {
            const canonicalForm = this.canonicalizeCertificate(certificate);
            const isValid = this.verifyEd25519(
                canonicalForm,
                certificate.signature.value,
                certificate.signature.public_key
            );
            
            return { 
                valid: isValid, 
                error: isValid ? null : 'Invalid signature',
                public_key_fingerprint: this.generateFingerprint(certificate.signature.public_key)
            };
        } catch (error) {
            return { valid: false, error: error.message };
        }
    }

    // Generate secure hash
    hash(data, algorithm = 'sha256') {
        return crypto.createHash(algorithm).update(data).digest('hex');
    }

    // Generate cryptographically secure random bytes
    randomBytes(size = 32) {
        return crypto.randomBytes(size);
    }

    // Generate random hex string
    randomHex(size = 32) {
        return this.randomBytes(size).toString('hex');
    }

    // Generate UUID v4
    generateUUID() {
        return crypto.randomUUID();
    }

    // Create HMAC
    createHMAC(data, key, algorithm = 'sha256') {
        return crypto.createHmac(algorithm, key).update(data).digest('hex');
    }

    // Verify HMAC
    verifyHMAC(data, providedHmac, key, algorithm = 'sha256') {
        const calculatedHmac = this.createHMAC(data, key, algorithm);
        return crypto.timingSafeEqual(
            Buffer.from(providedHmac, 'hex'),
            Buffer.from(calculatedHmac, 'hex')
        );
    }

    // Generate certificate fingerprint
    generateFingerprint(publicKey, algorithm = 'sha256') {
        const keyBuffer = Buffer.isBuffer(publicKey) 
            ? publicKey 
            : Buffer.from(publicKey, 'hex');
        
        const hash = crypto.createHash(algorithm).update(keyBuffer).digest('hex');
        return `${algorithm}:${hash.substring(0, 16)}`;
    }

    // Timing-safe string comparison
    timingSafeEqual(a, b) {
        if (a.length !== b.length) return false;
        return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
    }

    // Generate nonce for one-time use
    generateNonce(size = 24) {
        return crypto.randomBytes(size).toString('base64');
    }

    // Create merkle tree hash (simplified)
    createMerkleHash(left, right) {
        const combined = left + right;
        return this.hash(combined);
    }

    // Validate hash format
    isValidHash(hashValue, algorithm = 'sha256') {
        const expectedLength = {
            'md5': 32,
            'sha1': 40,
            'sha256': 64,
            'sha512': 128
        }[algorithm];
        
        if (!expectedLength || !hashValue) return false;
        
        const hexRegex = new RegExp(`^[a-f0-9]{${expectedLength}}$`, 'i');
        return hexRegex.test(hashValue);
    }

    // Generate demo keypair with metadata
    generateDemoKeyPair() {
        const keyPair = this.generateEd25519KeyPair();
        
        return {
            privateKey: Buffer.from(keyPair.privateKey).toString('hex'),
            publicKey: Buffer.from(keyPair.publicKey).toString('hex'),
            algorithm: 'Ed25519',
            fingerprint: this.generateFingerprint(keyPair.publicKey),
            generated: new Date().toISOString(),
            demo: true,
            purpose: 'SIH 2025 Demo Certificate Signing'
        };
    }

    // Create certificate canonical form for signing
    canonicalizeCertificate(certificate) {
        // Remove signature and hash fields, then sort keys recursively
        const cleanCert = { ...certificate };
        delete cleanCert.signature;
        delete cleanCert.cert_hash;
        
        const sortObject = (obj) => {
            if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) {
                return obj;
            }
            
            const sorted = {};
            Object.keys(obj).sort().forEach(key => {
                sorted[key] = sortObject(obj[key]);
            });
            return sorted;
        };
        
        return JSON.stringify(sortObject(cleanCert), null, 0);
    }

    // Secure password derivation (for future use)
    deriveKey(password, salt, iterations = 100000, keylen = 32) {
        return crypto.pbkdf2Sync(password, salt, iterations, keylen, 'sha256');
    }

    // Generate salt for password derivation
    generateSalt(size = 32) {
        return crypto.randomBytes(size);
    }
}

module.exports = new CryptoUtils();
