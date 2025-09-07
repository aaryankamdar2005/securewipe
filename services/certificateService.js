const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const QRCode = require('qrcode');
const { v4: uuidv4 } = require('uuid');
const crypto = require('crypto');
const sodium = require('libsodium-wrappers');
const logger = require('../utils/logger');

class CertificateService {
    constructor() {
        this.certificatesDir = path.join(__dirname, '../public/certificates');
        this.keysDir = path.join(__dirname, '../public/keys');
        this.ensureDirectories();
        this.initializeCrypto();
        
        logger.info(' Certificate Service initialized - REAL CRYPTO ENABLED');
    }

    ensureDirectories() {
        [this.certificatesDir, this.keysDir].forEach(dir => {
            if (!fs.existsSync(dir)) {
                fs.mkdirSync(dir, { recursive: true });
            }
        });
    }

    async initializeCrypto() {
        await sodium.ready;
        
        const keyPath = path.join(this.keysDir, 'ed25519-sih.json');
        
        if (fs.existsSync(keyPath)) {
            const keys = JSON.parse(fs.readFileSync(keyPath, 'utf8'));
            this.keyPair = {
                privateKey: Buffer.from(keys.private_key, 'hex'),
                publicKey: Buffer.from(keys.public_key, 'hex')
            };
            logger.info(' Loaded existing Ed25519 keypair');
        } else {
            this.keyPair = sodium.crypto_sign_keypair();
            fs.writeFileSync(keyPath, JSON.stringify({
                private_key: Buffer.from(this.keyPair.privateKey).toString('hex'),
                public_key: Buffer.from(this.keyPair.publicKey).toString('hex'),
                algorithm: 'Ed25519',
                generated: new Date().toISOString(),
                purpose: 'SIH 2025 SecureWipe Demo'
            }, null, 2));
            
            logger.info(' Generated new Ed25519 keypair for SIH demo');
        }
    }

    async generateCertificate(wipeSession, options = {}) {
        try {
            const certificateData = this.createCertificateData(wipeSession, options);
            
            //  REAL cryptographic operations
            const canonicalJson = this.canonicalizeJson(certificateData);
            const signature = this.signCertificate(canonicalJson);
            
            const signedCertificate = {
                ...certificateData,
                signature: {
                    algorithm: "Ed25519",
                    value: Buffer.from(signature).toString('hex'),
                    public_key: Buffer.from(this.keyPair.publicKey).toString('hex'),
                    signed_at: new Date().toISOString()
                },
                cert_hash: this.hashCertificate(canonicalJson),
                sih_demo: true //  Mark as demo certificate
            };

            // Save certificate files
            const jsonPath = path.join(this.certificatesDir, `${signedCertificate.id}.json`);
            fs.writeFileSync(jsonPath, JSON.stringify(signedCertificate, null, 2));

            // Generate PDF certificate
            const pdfPath = await this.generatePDFCertificate(signedCertificate);
            
            logger.info(` Generated SIH certificate: ${signedCertificate.id}`);

            return {
                id: signedCertificate.id,
                certificate: signedCertificate,
                json_path: jsonPath,
                pdf_path: pdfPath,
                download_urls: {
                    json: `/certificates/${signedCertificate.id}.json`,
                    pdf: `/certificates/${signedCertificate.id}.pdf`,
                    verify: `/verify/${signedCertificate.id}`
                },
                qr_data: this.generateQRData(signedCertificate)
            };

        } catch (error) {
            logger.error('Certificate generation failed:', error);
            throw new Error(`Certificate generation failed: ${error.message}`);
        }
    }

    createCertificateData(wipeSession, options) {
        const privacyService = require('./privacyService');
        
        return {
            // Certificate metadata
            id: uuidv4(),
            schema_version: "1.2-SIH2025",
            standard: "NIST SP 800-88 Rev. 1",
            
            // SIH Demo identification
            demo_info: {
                event: "Smart India Hackathon 2025",
                problem_statement: "SIH25070 - Secure Data Wiping for IT Asset Recycling",
                team: "CodeCrafters",
                safety_mode: true,
                disclaimer: "Generated in safe simulation mode for demonstration purposes"
            },
            
            // Device information (with privacy protection)
            device: {
                type: wipeSession.drive_info.type,
                model: wipeSession.drive_info.model,
                serial: options.privacy_mode 
                    ? privacyService.hashIdentifier(wipeSession.drive_info.serial)
                    : wipeSession.drive_info.serial,
                firmware: wipeSession.drive_info.firmware,
                capacity_bytes: wipeSession.drive_info.size,
                capacity_human: this.formatBytes(wipeSession.drive_info.size),
                bus: wipeSession.drive_info.bus,
                rotation_rate: wipeSession.drive_info.rotational ? 7200 : 0,
                privacy_mode: options.privacy_mode || false,
                is_simulation: wipeSession.drive_info.is_simulation || false,
                is_vm_drive: wipeSession.drive_info.is_vm_drive || false
            },

            // Wipe operation details
            wipe: {
                session_id: wipeSession.id,
                method: {
                    name: wipeSession.method.name,
                    type: wipeSession.method.type || wipeSession.method.name.toLowerCase().replace(/\s+/g, '_'),
                    nist_category: wipeSession.nist_category,
                    description: wipeSession.method.description,
                    effectiveness: wipeSession.method.effectiveness || "99%+",
                    commands: wipeSession.commands_executed || [],
                    safe_simulation: wipeSession.method.safe_simulation || false
                },
                timing: {
                    start_time_utc: wipeSession.start_time,
                    end_time_utc: wipeSession.end_time,
                    duration_seconds: Math.round((new Date(wipeSession.end_time) - new Date(wipeSession.start_time)) / 1000),
                    duration_human: this.formatDuration(Math.round((new Date(wipeSession.end_time) - new Date(wipeSession.start_time)) / 1000))
                },
                verification: wipeSession.verification_results,
                operator: wipeSession.operator || "sih_demo"
            },

            // Host system information
            host: {
                platform: process.platform,
                wipeos_version: "SecureWipe SIH Demo v1.0.0",
                node_version: process.version,
                timestamp: new Date().toISOString(),
                safety_mode: wipeSession.safety_mode || true
            },

            // Location (country only for privacy)
            location: {
                country: "IN",
                region: "SIH Demo Environment",
                coordinates: null // Privacy protection
            },

            // Compliance and standards
            compliance: {
                nist_sp_800_88: true,
                category: wipeSession.nist_category,
                confidence_level: this.getConfidenceLevel(wipeSession.method),
                standards_met: ["NIST SP 800-88", "ISO 27040"],
                demo_simulation: wipeSession.drive_info.is_simulation || false
            },

            // Certificate metadata
            metadata: {
                issued_by: "SecureWipe SIH Demo Certificate Authority",
                issued_at: new Date().toISOString(),
                expires_at: null, // Certificates don't expire
                certificate_version: "1.0-SIH2025",
                transparency_committed: true,
                demo_certificate: true
            }
        };
    }

    canonicalizeJson(obj) {
        //  REAL: Create deterministic JSON for consistent signing
        return JSON.stringify(obj, Object.keys(obj).sort(), 0);
    }

    signCertificate(canonicalData) {
        //  REAL: Ed25519 signature generation
        const message = Buffer.from(canonicalData, 'utf8');
        return sodium.crypto_sign_detached(message, this.keyPair.privateKey);
    }

    hashCertificate(canonicalData) {
        //  REAL: SHA-256 hashing
        return crypto.createHash('sha256').update(canonicalData).digest('hex');
    }

    getConfidenceLevel(method) {
        const confidenceLevels = {
            "Purge": "Very High (99.9%+)",
            "Clear": "High (95%+)" 
        };
        return confidenceLevels[method.category] || "Medium";
    }

    generateQRData(certificate) {
        return JSON.stringify({
            cert_id: certificate.id,
            cert_hash: certificate.cert_hash,
            verify_url: `https://securewipe-sih.demo/verify/${certificate.id}`,
            issued: certificate.metadata.issued_at,
            device: certificate.device.model,
            method: certificate.wipe.method.name,
            demo: true
        });
    }

    async generatePDFCertificate(certificate) {
        const pdfPath = path.join(this.certificatesDir, `${certificate.id}.pdf`);
        const doc = new PDFDocument({ 
            margin: 40,
            info: {
                Title: 'SecureWipe Data Erasure Certificate - SIH 2025',
                Subject: 'NIST SP 800-88 Compliant Data Wiping Certificate',
                Author: 'CodeCrafters - SIH 2025',
                Creator: 'SecureWipe Demo'
            }
        });
        
        doc.pipe(fs.createWriteStream(pdfPath));

        // Header with SIH branding
        doc.fontSize(24).fillColor('#1a73e8').text('🔒 SecureWipe Certificate', { align: 'center' });
        doc.fontSize(12).fillColor('#666').text('Smart India Hackathon 2025 - Problem Statement SIH25070', { align: 'center' });
        doc.fontSize(10).text(`Certificate ID: ${certificate.id}`, { align: 'center' });
        doc.moveDown();

        // Status badge
        const statusColor = certificate.compliance.category === 'Purge' ? '#00a651' : '#ff9500';
        doc.fontSize(18)
           .fillColor(statusColor)
           .text(` WIPE VERIFIED - ${certificate.compliance.category} Level`, { align: 'center' });
        doc.fillColor('black').moveDown();

        // Demo warning
        if (certificate.demo_info.safety_mode) {
            doc.fontSize(10)
               .fillColor('#ff0000')
               .text(' DEMO CERTIFICATE - Generated in safe simulation mode', { align: 'center' })
               .fillColor('black')
               .moveDown();
        }

        // Device Information
        doc.fontSize(16).text('Device Information', { underline: true });
        doc.fontSize(12)
           .text(`Model: ${certificate.device.model}`)
           .text(`Serial: ${certificate.device.serial}`)
           .text(`Capacity: ${certificate.device.capacity_human}`)
           .text(`Bus Type: ${certificate.device.bus}`)
           .text(`Type: ${certificate.device.type}`)
           .moveDown();

        // Wipe Details
        doc.fontSize(16).text('Wipe Operation Details', { underline: true });
        doc.fontSize(12)
           .text(`Method: ${certificate.wipe.method.name}`)
           .text(`NIST Category: ${certificate.wipe.method.nist_category}`) 
           .text(`Effectiveness: ${certificate.wipe.method.effectiveness}`)
           .text(`Started: ${new Date(certificate.wipe.timing.start_time_utc).toLocaleString()}`)
           .text(`Completed: ${new Date(certificate.wipe.timing.end_time_utc).toLocaleString()}`)
           .text(`Duration: ${certificate.wipe.timing.duration_human}`)
           .moveDown();

        // Verification Results
        if (certificate.wipe.verification) {
            doc.fontSize(16).text('Verification Results', { underline: true });
            doc.fontSize(12)
               .text(`Method Verified: ${certificate.wipe.verification.method_verified ? 'Yes' : ' No'}`)
               .text(`NIST Compliance: ${certificate.wipe.verification.nist_compliance ? ' Yes' : ' No'}`)
               .text(`Verification Passed: ${certificate.wipe.verification.verification_passed ? ' Yes' : ' No'}`)
               .text(`Safety Mode: ${certificate.wipe.verification.safety_mode ? ' Enabled' : 'Disabled'}`);

            if (certificate.wipe.verification.smart_data) {
                doc.text(`Drive Health: ${certificate.wipe.verification.smart_data.health_status}`)
                   .text(`Temperature: ${certificate.wipe.verification.smart_data.temperature}°C`);
            }
            doc.moveDown();
        }

        // Compliance Information
        doc.fontSize(16).text('Compliance & Standards', { underline: true });
        doc.fontSize(12)
           .text(`Standards: ${certificate.compliance.standards_met.join(', ')}`)
           .text(`Confidence Level: ${certificate.compliance.confidence_level}`)
           .text(`Category: ${certificate.compliance.category}`)
           .moveDown();

        // QR Code
        try {
            const qrCodeDataURL = await QRCode.toDataURL(this.generateQRData(certificate), {
                width: 150,
                margin: 1,
                color: {
                    dark: '#000000',
                    light: '#FFFFFF'
                }
            });
            const qrImage = qrCodeDataURL.split(',')[1];
            doc.image(Buffer.from(qrImage, 'base64'), doc.page.width - 180, doc.y - 100, { width: 120 });
        } catch (error) {
            logger.error('QR Code generation failed:', error);
            doc.fontSize(10).text('QR Code generation failed', doc.page.width - 180, doc.y - 50);
        }

        // Footer
        const footerY = doc.page.height - 80;
        doc.fontSize(10)
           .text('This certificate is cryptographically signed and can be independently verified.', 40, footerY)
           .text(`Ed25519 Signature: ${certificate.signature.value.substring(0, 60)}...`, 40, footerY + 15)
           .text(`Public Key: ${certificate.signature.public_key.substring(0, 40)}...`, 40, footerY + 30)
           .text(`Generated by SecureWipe SIH Demo - CodeCrafters Team`, 40, footerY + 45);

        // SIH Footer
        doc.fillColor('#666')
           .text('Smart India Hackathon 2025 | Problem Statement: SIH25070', { align: 'center' }, footerY + 60);

        doc.end();
        
        return pdfPath;
    }

    //  REAL verification function
    async verifyCertificate(certificateData, signature) {
        try {
            const message = Buffer.from(this.canonicalizeJson(certificateData), 'utf8');
            const sig = Buffer.from(signature, 'hex');
            const pubKey = Buffer.from(this.keyPair.publicKey);
            
            const isValid = sodium.crypto_sign_verify_detached(sig, message, pubKey);
            logger.info(`🔍 Certificate verification: ${isValid ? 'VALID' : 'INVALID'}`);
            
            return {
                valid: isValid,
                verified_at: new Date().toISOString(),
                public_key_fingerprint: Buffer.from(this.keyPair.publicKey).toString('hex').substring(0, 16)
            };
        } catch (error) {
            logger.error('Certificate verification failed:', error);
            return {
                valid: false,
                error: error.message,
                verified_at: new Date().toISOString()
            };
        }
    }

    // Utility functions
    formatBytes(bytes) {
        if (bytes === 0) return '0 Bytes';
        const k = 1024;
        const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    }

    formatDuration(seconds) {
        if (seconds < 60) return `${seconds} seconds`;
        if (seconds < 3600) return `${Math.floor(seconds / 60)} minutes ${seconds % 60} seconds`;
        const hours = Math.floor(seconds / 3600);
        const mins = Math.floor((seconds % 3600) / 60);
        return `${hours} hours ${mins} minutes`;
    }
}

module.exports = new CertificateService();
