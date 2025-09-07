const fs = require('fs').promises;
const path = require('path');
const crypto = require('crypto');
const logger = require('../utils/logger');

class TransparencyLog {
    constructor() {
        this.logPath = path.join(__dirname, '../data/transparency-log.json');
        this.merkleTree = [];
        this.entries = [];
        this.statistics = {
            total_certificates: 0,
            devices_by_type: {},
            methods_used: {},
            nist_categories: { Purge: 0, Clear: 0, Destroy: 0 }
        };
        
        this.initializeLog();
        logger.info('Transparency Log initialized');
    }

    async initializeLog() {
        try {
            const logExists = await fs.access(this.logPath).then(() => true).catch(() => false);
            
            if (logExists) {
                await this.loadExistingLog();
            } else {
                await this.createNewLog();
            }
        } catch (error) {
            logger.error('Failed to initialize transparency log:', error);
            await this.createNewLog();
        }
    }

    async loadExistingLog() {
        try {
            const logData = await fs.readFile(this.logPath, 'utf8');
            const parsed = JSON.parse(logData);
            
            this.entries = parsed.entries || [];
            this.statistics = parsed.statistics || this.statistics;
            this.merkleTree = this.rebuildMerkleTree();
            
            logger.info(`Loaded transparency log with ${this.entries.length} entries`);
        } catch (error) {
            logger.error('Failed to load existing log, creating new:', error);
            await this.createNewLog();
        }
    }

    async createNewLog() {
        const genesisEntry = {
            index: 0,
            timestamp: new Date().toISOString(),
            event: 'LOG_INITIALIZED',
            certificate_hash: null,
            device_type: null,
            method: null,
            merkle_root: 'genesis_block_hash',
            demo: true,
            sih_info: {
                team: 'CodeCrafters',
                problem_statement: 'SIH25070',
                event: 'Smart India Hackathon 2025'
            }
        };
        
        this.entries = [genesisEntry];
        this.merkleTree = ['genesis_block_hash'];
        await this.saveLog();
        
        logger.info('Created new transparency log');
    }

    async addCertificate(certificate) {
        try {
            const privacyService = require('./privacyService');
            const anonymizedData = privacyService.anonymizeForTransparency(certificate);
            
            const entry = {
                index: this.entries.length,
                timestamp: new Date().toISOString(),
                event: 'CERTIFICATE_ADDED',
                certificate_id: certificate.id,
                certificate_hash: certificate.cert_hash,
                device_data: anonymizedData,
                merkle_parent: this.getCurrentMerkleRoot(),
                demo: certificate.sih_demo || false
            };
            
            // Add entry hash
            entry.entry_hash = this.calculateEntryHash(entry);
            
            // Update merkle tree
            this.merkleTree.push(entry.entry_hash);
            entry.merkle_root = this.getCurrentMerkleRoot();
            
            // Add to entries
            this.entries.push(entry);
            
            // Update statistics
            this.updateStatistics(anonymizedData);
            
            // Save to file
            await this.saveLog();
            
            logger.info(`Added certificate ${certificate.id} to transparency log at index ${entry.index}`);
            
            return {
                entry_index: entry.index,
                entry_hash: entry.entry_hash,
                merkle_root: entry.merkle_root,
                added_at: entry.timestamp
            };
            
        } catch (error) {
            logger.error('Failed to add certificate to transparency log:', error);
            throw error;
        }
    }

    calculateEntryHash(entry) {
        // Create deterministic hash of entry data (excluding the hash itself)
        const hashableData = {
            index: entry.index,
            timestamp: entry.timestamp,
            event: entry.event,
            certificate_hash: entry.certificate_hash,
            device_data: entry.device_data,
            merkle_parent: entry.merkle_parent
        };
        
        const dataString = JSON.stringify(hashableData, Object.keys(hashableData).sort());
        return crypto.createHash('sha256').update(dataString).digest('hex');
    }

    rebuildMerkleTree() {
        const tree = ['genesis_block_hash'];
        
        for (let i = 1; i < this.entries.length; i++) {
            const entry = this.entries[i];
            if (entry.entry_hash) {
                tree.push(entry.entry_hash);
            } else {
                // Recalculate hash if missing
                tree.push(this.calculateEntryHash(entry));
            }
        }
        
        return tree;
    }

    getCurrentMerkleRoot() {
        if (this.merkleTree.length === 0) return 'genesis_block_hash';
        if (this.merkleTree.length === 1) return this.merkleTree[0];
        
        // Simple merkle root calculation (for demo purposes)
        const combinedHashes = this.merkleTree.join('');
        return crypto.createHash('sha256').update(combinedHashes).digest('hex');
    }

    updateStatistics(anonymizedData) {
        this.statistics.total_certificates++;
        
        // Update device types
        const deviceType = anonymizedData.device_type;
        this.statistics.devices_by_type[deviceType] = 
            (this.statistics.devices_by_type[deviceType] || 0) + 1;
        
        // Update methods
        const method = anonymizedData.wipe_method;
        this.statistics.methods_used[method] = 
            (this.statistics.methods_used[method] || 0) + 1;
        
        // Update NIST categories
        const nistCategory = anonymizedData.nist_category;
        if (this.statistics.nist_categories[nistCategory] !== undefined) {
            this.statistics.nist_categories[nistCategory]++;
        }
    }

    async saveLog() {
        try {
            const logData = {
                version: '1.0',
                log_info: {
                    created: this.entries[0]?.timestamp,
                    last_updated: new Date().toISOString(),
                    description: 'SecureWipe SIH Demo Transparency Log',
                    purpose: 'Public audit trail for certificate verification',
                    team: 'CodeCrafters',
                    sih_ps: 'SIH25070'
                },
                entries: this.entries,
                statistics: this.statistics,
                merkle_tree: {
                    current_root: this.getCurrentMerkleRoot(),
                    tree_size: this.merkleTree.length,
                    last_updated: new Date().toISOString()
                }
            };
            
            await fs.writeFile(this.logPath, JSON.stringify(logData, null, 2));
        } catch (error) {
            logger.error('Failed to save transparency log:', error);
            throw error;
        }
    }

    async getPublicStats() {
        return {
            total_certificates: this.statistics.total_certificates,
            log_entries: this.entries.length,
            devices_by_type: this.statistics.devices_by_type,
            methods_used: this.statistics.methods_used,
            nist_categories: this.statistics.nist_categories,
            merkle_tree_info: {
                root: this.getCurrentMerkleRoot(),
                size: this.merkleTree.length
            },
            last_updated: new Date().toISOString(),
            demo_info: {
                sih_event: 'Smart India Hackathon 2025',
                team: 'CodeCrafters',
                problem_statement: 'SIH25070'
            }
        };
    }

    async getEntries(limit = 100, offset = 0) {
        const start = Math.max(0, offset);
        const end = Math.min(this.entries.length, start + limit);
        
        return this.entries.slice(start, end).map(entry => ({
            index: entry.index,
            timestamp: entry.timestamp,
            event: entry.event,
            certificate_id: entry.certificate_id,
            device_model: entry.device_data?.device_model,
            wipe_method: entry.device_data?.wipe_method,
            nist_category: entry.device_data?.nist_category,
            country: entry.device_data?.country,
            demo: entry.demo,
            entry_hash: entry.entry_hash
        }));
    }

    async verifyCertificate(certificateHash) {
        const entry = this.entries.find(e => e.certificate_hash === certificateHash);
        
        if (!entry) {
            return {
                found: false,
                message: 'Certificate not found in transparency log'
            };
        }
        
        // Verify entry integrity
        const calculatedHash = this.calculateEntryHash(entry);
        const hashMatches = calculatedHash === entry.entry_hash;
        
        return {
            found: true,
            entry_index: entry.index,
            added_at: entry.timestamp,
            merkle_root: entry.merkle_root,
            integrity_verified: hashMatches,
            device_info: {
                model: entry.device_data?.device_model,
                type: entry.device_data?.device_type,
                method: entry.device_data?.wipe_method,
                category: entry.device_data?.nist_category
            }
        };
    }

    async getMerkleProof(certificateHash) {
        const entry = this.entries.find(e => e.certificate_hash === certificateHash);
        
        if (!entry) {
            return null;
        }
        
        // Simple proof for demo (real implementation would use proper merkle tree)
        return {
            leaf_hash: entry.entry_hash,
            leaf_index: entry.index,
            merkle_root: this.getCurrentMerkleRoot(),
            proof_path: this.generateSimpleProofPath(entry.index),
            tree_size: this.merkleTree.length,
            generated_at: new Date().toISOString()
        };
    }

    generateSimpleProofPath(index) {
        // Simplified proof path for demo purposes
        // Real implementation would use proper merkle tree algorithms
        return [
            {
                direction: 'left',
                hash: this.merkleTree[(index - 1) % this.merkleTree.length] || 'genesis_block_hash'
            },
            {
                direction: 'right', 
                hash: this.merkleTree[(index + 1) % this.merkleTree.length] || this.getCurrentMerkleRoot()
            }
        ];
    }
}

module.exports = new TransparencyLog();
