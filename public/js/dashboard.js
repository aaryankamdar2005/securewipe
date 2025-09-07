// SecureWipe SIH 2025 Dashboard JavaScript

class SecureWipeDashboard {
    constructor() {
        this.selectedDrive = null;
        this.currentWipe = null;
        this.ws = null;
        this.stats = {
            totalWipes: 0,
            totalCerts: 0,
            dataErased: 0
        };
        
        this.initializeWebSocket();
        this.bindEventListeners();
        this.loadInitialStats();
    }

    // Initialize WebSocket connection for real-time updates
    initializeWebSocket() {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${protocol}//${window.location.host}`;
        
        try {
            this.ws = new WebSocket(wsUrl);
            
            this.ws.onmessage = (event) => {
                const data = JSON.parse(event.data);
                this.handleWebSocketMessage(data);
            };
            
            this.ws.onopen = () => {
                this.addLog('🔗 Connected to SecureWipe backend');
                this.showNotification('Connected to backend', 'success');
            };
            
            this.ws.onerror = () => {
                this.addLog('❌ WebSocket connection failed - using polling fallback');
                this.showNotification('Connection issue - using backup mode', 'warning');
            };
            
            this.ws.onclose = () => {
                this.addLog('🔌 WebSocket disconnected');
                // Attempt reconnection after 5 seconds
                setTimeout(() => this.initializeWebSocket(), 5000);
            };
        } catch (error) {
            console.error('WebSocket initialization failed:', error);
        }
    }

    // Bind event listeners to UI elements
    bindEventListeners() {
        // Drive detection
        const detectBtn = document.getElementById('detectDrives');
        if (detectBtn) {
            detectBtn.addEventListener('click', () => this.detectDrives());
        }

        // Wipe controls
        const startWipeBtn = document.getElementById('startWipeBtn');
        if (startWipeBtn) {
            startWipeBtn.addEventListener('click', () => this.startWipe());
        }

        const stopBtn = document.getElementById('emergencyStopBtn');
        if (stopBtn) {
            stopBtn.addEventListener('click', () => this.emergencyStop());
        }

        // Certificate actions
        const verifyBtn = document.querySelector('[onclick*="verifyCertificate"]');
        if (verifyBtn) {
            verifyBtn.onclick = () => this.verifyCertificate();
        }

        // Keyboard shortcuts
        document.addEventListener('keydown', (e) => {
            if (e.ctrlKey && e.key === 'd') {
                e.preventDefault();
                this.detectDrives();
            }
            if (e.ctrlKey && e.key === 'w' && this.selectedDrive) {
                e.preventDefault();
                this.startWipe();
            }
        });
    }

    // Handle WebSocket messages
    handleWebSocketMessage(data) {
        switch(data.type) {
            case 'welcome':
                this.addLog(`✅ ${data.message}`);
                break;
            case 'wipe_started':
                this.handleWipeStarted(data.session);
                break;
            case 'wipe_progress':
                this.updateProgress(data.session);
                break;
            case 'wipe_completed':
                this.handleWipeCompleted(data.session);
                break;
            case 'error':
                this.addLog(`❌ Error: ${data.message}`);
                this.showNotification(data.message, 'error');
                break;
        }
    }

    // Load initial statistics
    async loadInitialStats() {
        try {
            const response = await fetch('/api/transparency/stats');
            const result = await response.json();
            
            if (result.success) {
                this.updateStatsDisplay(result.stats);
            }
        } catch (error) {
            console.error('Failed to load initial stats:', error);
        }
    }

    // Detect drives
    async detectDrives() {
        const mode = document.getElementById('detectionMode')?.value || 'simulation';
        const detectBtn = document.getElementById('detectDrives');
        
        if (detectBtn) {
            detectBtn.disabled = true;
            detectBtn.textContent = '🔄 Detecting...';
        }

        this.addLog(`🔍 Detecting drives in ${mode} mode...`);
        
        try {
            const response = await fetch(`/api/drives?mode=${mode}`);
            const result = await response.json();
            
            if (result.success) {
                this.displayDrives(result.drives);
                this.addLog(`✅ Found ${result.drives.length} drives (${result.safety.safety_level} safety)`);
                this.showNotification(`Found ${result.drives.length} drives`, 'success');
            } else {
                this.addLog(`❌ Drive detection failed: ${result.error}`);
                this.showNotification(result.error, 'error');
            }
        } catch (error) {
            this.addLog(`❌ Error: ${error.message}`);
            this.showNotification('Drive detection failed', 'error');
        } finally {
            if (detectBtn) {
                detectBtn.disabled = false;
                detectBtn.textContent = '🔍 Detect Drives';
            }
        }
    }

    // Display detected drives
    displayDrives(drives) {
        const drivesList = document.getElementById('drivesList');
        if (!drivesList) return;

        drivesList.innerHTML = '';
        
        drives.forEach(drive => {
            const driveElement = this.createDriveElement(drive);
            drivesList.appendChild(driveElement);
        });
    }

    // Create drive element
    createDriveElement(drive) {
        const driveElement = document.createElement('div');
        driveElement.className = 'drive-item';
        driveElement.onclick = () => this.selectDrive(drive);
        
        const statusClass = drive.safe_for_testing ? 'status-safe' : 
                           drive.is_simulation ? 'status-safe' : 'status-warning';
        const safetyText = drive.is_simulation ? '🛡️ SIMULATION' : 
                          drive.safe_for_testing ? '✅ VM SAFE' : '⚠️ UNSAFE';
        
        driveElement.innerHTML = `
            <div class="drive-header">
                <h4>${this.escapeHtml(drive.model)}</h4>
                <span class="status-indicator ${statusClass}"></span>
            </div>
            <div class="drive-details">
                <div><strong>ID:</strong> ${this.escapeHtml(drive.id)}</div>
                <div><strong>Size:</strong> ${this.formatBytes(drive.size)}</div>
                <div><strong>Type:</strong> ${this.escapeHtml(drive.type)}</div>
                <div><strong>Bus:</strong> ${this.escapeHtml(drive.bus)}</div>
                <div><strong>Method:</strong> ${this.escapeHtml(drive.recommended_method)}</div>
                <div><strong>NIST:</strong> <span class="nist-badge nist-${drive.nist_category.toLowerCase()}">${drive.nist_category}</span></div>
                <div><strong>Safety:</strong> ${safetyText}</div>
                ${drive.estimated_time_minutes ? `<div><strong>Est. Time:</strong> ${drive.estimated_time_minutes} min</div>` : ''}
            </div>
        `;
        
        return driveElement;
    }

    // Select a drive
    selectDrive(drive) {
        this.selectedDrive = drive;
        
        // Update UI
        document.querySelectorAll('.drive-item').forEach(el => el.classList.remove('selected'));
        event.currentTarget.classList.add('selected');
        
        // Show drive details
        this.showDriveDetails(drive);
        
        // Enable wipe button
        const startWipeBtn = document.getElementById('startWipeBtn');
        if (startWipeBtn) {
            startWipeBtn.disabled = false;
        }
        
        this.addLog(`📋 Selected drive: ${drive.model} (${drive.id})`);
        this.showNotification(`Selected ${drive.model}`, 'info');
    }

    // Show drive details
    showDriveDetails(drive) {
        const detailsDiv = document.getElementById('driveDetails');
        const infoDiv = document.getElementById('selectedDriveInfo');
        
        if (!detailsDiv || !infoDiv) return;
        
        infoDiv.innerHTML = `
            <div class="drive-info-grid">
                <div><strong>Model:</strong> ${this.escapeHtml(drive.model)}</div>
                <div><strong>Serial:</strong> ${this.escapeHtml(drive.serial)}</div>
                <div><strong>Capacity:</strong> ${this.formatBytes(drive.size)}</div>
                <div><strong>Firmware:</strong> ${this.escapeHtml(drive.firmware || 'N/A')}</div>
                <div><strong>Recommended Method:</strong> ${this.escapeHtml(drive.recommended_method)}</div>
                <div><strong>NIST Category:</strong> <span class="nist-badge nist-${drive.nist_category.toLowerCase()}">${drive.nist_category}</span></div>
                <div><strong>Safety Status:</strong> ${drive.is_simulation ? '🛡️ Pure Simulation' : 
                    drive.safe_for_testing ? '✅ VM Safe Testing' : '⚠️ Not Safe'}</div>
                <div><strong>Supports Sanitize:</strong> ${drive.supports_sanitize ? '✅' : '❌'}</div>
                <div><strong>Supports Secure Erase:</strong> ${drive.supports_secure_erase ? '✅' : '❌'}</div>
            </div>
        `;
        
        detailsDiv.classList.remove('hidden');
    }

    // Start wipe operation
    async startWipe() {
        if (!this.selectedDrive) {
            this.showNotification('Please select a drive first', 'warning');
            return;
        }
        
        const confirmMessage = `Are you sure you want to wipe ${this.selectedDrive.model}?\n\n` +
                              `⚠️ DEMO MODE: This is a safe simulation.\n` +
                              `Method: ${this.selectedDrive.recommended_method}\n` +
                              `NIST Category: ${this.selectedDrive.nist_category}\n` +
                              `Estimated Time: ${this.selectedDrive.estimated_time_minutes || 'Unknown'} minutes`;
        
        if (!confirm(confirmMessage)) {
            return;
        }
        
        this.addLog(`🚀 Starting secure wipe of ${this.selectedDrive.model}`);
        
        try {
            const response = await fetch('/api/wipe/start', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    drive_id: this.selectedDrive.id,
                    method: 'auto',
                    operator: 'sih_demo',
                    confirm_safety: true
                })
            });
            
            const result = await response.json();
            
            if (result.success) {
                this.currentWipe = result.wipe_session;
                this.startWipeUI();
                this.addLog(`✅ Wipe started: ${this.currentWipe.id}`);
                this.showNotification('Secure wipe started', 'success');
            } else {
                this.addLog(`❌ Wipe failed to start: ${result.error}`);
                this.showNotification(result.error, 'error');
            }
        } catch (error) {
            this.addLog(`❌ Error starting wipe: ${error.message}`);
            this.showNotification('Failed to start wipe', 'error');
        }
    }

    // Initialize wipe UI
    startWipeUI() {
        const startWipeBtn = document.getElementById('startWipeBtn');
        const stopBtn = document.getElementById('emergencyStopBtn');
        const progressContainer = document.getElementById('progressContainer');
        const logContainer = document.getElementById('wipeLog');
        
        if (startWipeBtn) {
            startWipeBtn.disabled = true;
            startWipeBtn.textContent = '🔒 Wiping...';
        }
        
        if (stopBtn) {
            stopBtn.disabled = false;
        }
        
        if (progressContainer) {
            progressContainer.style.display = 'block';
        }
        
        if (logContainer) {
            logContainer.classList.remove('hidden');
        }
        
        // Start progress polling if WebSocket unavailable
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
            this.pollWipeProgress();
        }
    }

    // Poll wipe progress (fallback)
    async pollWipeProgress() {
        if (!this.currentWipe) return;
        
        try {
            const response = await fetch(`/api/wipe/status/${this.currentWipe.id}`);
            const result = await response.json();
            
            if (result.success) {
                this.updateProgress(result.wipe_session);
                
                if (result.wipe_session.status === 'completed') {
                    this.handleWipeCompleted(result.wipe_session);
                    return;
                }
                
                // Continue polling if still running
                if (['running', 'verifying'].includes(result.wipe_session.status)) {
                    setTimeout(() => this.pollWipeProgress(), 2000);
                }
            }
        } catch (error) {
            this.addLog(`❌ Error polling progress: ${error.message}`);
        }
    }

    // Handle wipe started
    handleWipeStarted(wipeSession) {
        this.addLog(`🚀 Wipe operation started: ${wipeSession.method.name}`);
        this.showNotification(`Started: ${wipeSession.method.name}`, 'info');
    }

    // Update progress display
    updateProgress(wipeSession) {
        const progressFill = document.getElementById('progressFill');
        const progressDetails = document.getElementById('progressDetails');
        const phaseDescription = document.getElementById('phaseDescription');
        
        if (progressFill) {
            const progress = Math.round(wipeSession.progress);
            progressFill.style.width = `${progress}%`;
            progressFill.textContent = `${progress}%`;
            
            // Add progress color coding
            if (progress < 30) {
                progressFill.style.background = 'linear-gradient(90deg, #ea4335, #fbbc04)';
            } else if (progress < 70) {
                progressFill.style.background = 'linear-gradient(90deg, #fbbc04, #34a853)';
            } else {
                progressFill.style.background = 'linear-gradient(90deg, #34a853, #1a73e8)';
            }
        }
        
        if (progressDetails) {
            const elapsed = Math.round((Date.now() - new Date(wipeSession.start_time)) / 1000);
            progressDetails.innerHTML = `
                <div>Status: <strong>${wipeSession.status}</strong> | Method: <strong>${wipeSession.method.name}</strong></div>
                <div>Elapsed: <strong>${this.formatDuration(elapsed)}</strong> | Progress: <strong>${Math.round(wipeSession.progress)}%</strong></div>
            `;
        }
        
        if (phaseDescription && wipeSession.phase_description) {
            phaseDescription.textContent = `Current Phase: ${wipeSession.phase_description}`;
        }
        
        this.addLog(`📊 Progress: ${Math.round(wipeSession.progress)}% - ${wipeSession.current_phase || 'running'}`);
    }

    // Handle wipe completed
    async handleWipeCompleted(wipeSession) {
        this.addLog(`🎉 Wipe completed successfully in ${this.formatDuration(wipeSession.timing?.elapsed_seconds || 0)}`);
        this.showNotification('Wipe completed successfully!', 'success');
        
        const startWipeBtn = document.getElementById('startWipeBtn');
        const stopBtn = document.getElementById('emergencyStopBtn');
        
        if (startWipeBtn) {
            startWipeBtn.disabled = false;
            startWipeBtn.textContent = '🧹 Start Secure Wipe';
        }
        
        if (stopBtn) {
            stopBtn.disabled = true;
        }
        
        // Update stats
        this.stats.totalWipes++;
        this.stats.dataErased += Math.round(this.selectedDrive.size / (1024**3));
        
        // Generate certificate
        await this.generateCertificate(wipeSession);
    }

    // Generate certificate
    async generateCertificate(wipeSession) {
        this.addLog(`📜 Generating certificate...`);
        
        try {
            const response = await fetch('/api/certificates/generate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    wipe_session_id: wipeSession.id,
                    privacy_mode: false
                })
            });
            
            const result = await response.json();
            
            if (result.success) {
                this.displayCertificate(result.certificate_info);
                this.stats.totalCerts++;
                this.updateStatsDisplay();
                this.addLog(`✅ Certificate generated: ${result.certificate_info.id}`);
                this.showNotification('Certificate generated successfully!', 'success');
            } else {
                this.addLog(`❌ Certificate generation failed: ${result.error}`);
                this.showNotification('Certificate generation failed', 'error');
            }
        } catch (error) {
            this.addLog(`❌ Error generating certificate: ${error.message}`);
            this.showNotification('Certificate generation error', 'error');
        }
    }

    // Display certificate
    displayCertificate(certInfo) {
        const resultDiv = document.getElementById('certificateResult');
        const detailsDiv = document.getElementById('certificateDetails');
        const qrDiv = document.getElementById('qrCodeContainer');
        
        if (!resultDiv || !detailsDiv) return;
        
        const cert = certInfo.certificate;
        
        detailsDiv.innerHTML = `
            <div class="certificate-info-grid">
                <p><strong>Certificate ID:</strong> <code>${cert.id}</code></p>
                <p><strong>Device:</strong> ${this.escapeHtml(cert.device.model)} (${this.formatBytes(cert.device.capacity_bytes)})</p>
                <p><strong>Method:</strong> ${this.escapeHtml(cert.wipe.method.name)}</p>
                <p><strong>NIST Category:</strong> <span class="nist-badge nist-${cert.wipe.method.nist_category.toLowerCase()}">${cert.wipe.method.nist_category}</span></p>
                <p><strong>Effectiveness:</strong> ${cert.wipe.method.effectiveness || '99%+'}</p>
                <p><strong>Duration:</strong> ${cert.wipe.timing.duration_human || this.formatDuration(cert.wipe.timing.duration_seconds)}</p>
                <p><strong>Issued:</strong> ${new Date(cert.metadata.issued_at).toLocaleString()}</p>
                <p><strong>Operator:</strong> ${this.escapeHtml(cert.wipe.operator)}</p>
                <p><strong>Hash:</strong> <code>${cert.cert_hash.substring(0, 32)}...</code></p>
                <p><strong>Demo Mode:</strong> ${cert.sih_demo ? '✅ Yes' : '❌ No'}</p>
            </div>
        `;
        
        // Generate QR code
        if (qrDiv && certInfo.qr_data) {
            this.generateQRCode(qrDiv, certInfo.qr_data);
        }
        
        resultDiv.style.display = 'block';
        
        // Store for download
        window.currentCertificate = certInfo;
        
        // Smooth scroll to certificate
        resultDiv.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    // Generate QR code
    generateQRCode(container, data) {
        container.innerHTML = '';
        
        if (typeof QRCode !== 'undefined') {
            QRCode.toCanvas(container, data, {
                width: 200,
                margin: 2,
                color: {
                    dark: '#000000',
                    light: '#FFFFFF'
                }
            }, function(error) {
                if (error) {
                    container.innerHTML = '<div class="qr-error">QR generation failed</div>';
                }
            });
        } else {
            container.innerHTML = `
                <div class="qr-placeholder">
                    <div style="width:200px;height:200px;border:2px dashed #ccc;display:flex;align-items:center;justify-content:center;background:#f9f9f9;">
                        <div style="text-align:center;">
                            <div style="font-size:24px;margin-bottom:8px;">📱</div>
                            <div style="font-size:12px;color:#666;">QR Code</div>
                            <div style="font-size:10px;color:#999;margin-top:4px;">${data.substring(0,20)}...</div>
                        </div>
                    </div>
                </div>
            `;
        }
    }

    // Emergency stop
    async emergencyStop() {
        if (!this.currentWipe) return;
        
        if (!confirm('Are you sure you want to stop the wipe operation?\n\n⚠️ This will safely terminate the current operation.')) {
            return;
        }
        
        this.addLog(`⛔ Emergency stop requested`);
        
        try {
            const response = await fetch(`/api/wipe/stop/${this.currentWipe.id}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    reason: 'User requested emergency stop'
                })
            });
            
            const result = await response.json();
            
            if (result.success) {
                this.addLog('✅ Wipe stopped safely');
                this.showNotification('Operation stopped safely', 'info');
            } else {
                this.addLog(`❌ Stop failed: ${result.error}`);
                this.showNotification('Failed to stop operation', 'error');
            }
        } catch (error) {
            this.addLog(`❌ Error stopping wipe: ${error.message}`);
            this.showNotification('Stop operation error', 'error');
        }
    }

    // Download certificate
    downloadCertificate(format) {
        if (!window.currentCertificate) {
            this.showNotification('No certificate available for download', 'warning');
            return;
        }
        
        const url = window.currentCertificate.download_urls[format];
        if (!url) {
            this.showNotification(`${format.toUpperCase()} format not available`, 'error');
            return;
        }
        
        const a = document.createElement('a');
        a.href = url;
        a.download = `securewipe-certificate-${window.currentCertificate.id}.${format}`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        
        this.addLog(`📥 Downloaded certificate as ${format.toUpperCase()}`);
        this.showNotification(`Certificate downloaded (${format.toUpperCase()})`, 'success');
    }

    // Verify certificate
    async verifyCertificate() {
        if (!window.currentCertificate) {
            this.showNotification('No certificate to verify', 'warning');
            return;
        }
        
        this.addLog(`🔍 Verifying certificate...`);
        
        try {
            const response = await fetch(`/api/verify/${window.currentCertificate.id}`);
            const result = await response.json();
            
            if (result.success) {
                const verification = result.verification;
                const isValid = verification.overall_status === 'VALID';
                
                this.addLog(`${isValid ? '✅' : '❌'} Certificate verification: ${verification.overall_status}`);
                
                const message = isValid ? 
                    'Certificate is cryptographically valid!' :
                    'Certificate verification failed!';
                    
                this.showNotification(message, isValid ? 'success' : 'error');
                
                // Show detailed results
                this.showVerificationDetails(verification);
            } else {
                this.addLog(`❌ Certificate verification failed: ${result.error}`);
                this.showNotification('Verification failed', 'error');
            }
        } catch (error) {
            this.addLog(`❌ Verification error: ${error.message}`);
            this.showNotification('Verification error', 'error');
        }
    }

    // Show verification details
    showVerificationDetails(verification) {
        const detailsHtml = `
            <div class="verification-details">
                <h5>🔍 Verification Results</h5>
                <div class="verification-summary">
                    <strong>Overall Status:</strong> 
                    <span class="status-badge status-${verification.overall_status.toLowerCase()}">
                        ${verification.overall_status}
                    </span>
                </div>
                <div class="verification-checks">
                    ${verification.verification_results.map(result => `
                        <div class="check-result">
                            <span class="check-icon">${result.status === 'PASS' ? '✅' : '❌'}</span>
                            <span class="check-name">${result.check.replace('_', ' ').toUpperCase()}</span>
                            <span class="check-status">${result.status}</span>
                        </div>
                    `).join('')}
                </div>
                <div class="verification-timestamp">
                    <small>Verified at: ${new Date(verification.verified_at).toLocaleString()}</small>
                </div>
            </div>
        `;
        
        this.showModal('Certificate Verification', detailsHtml);
    }

    // Update statistics display
    updateStatsDisplay(stats = null) {
        if (stats) {
            this.stats = {
                totalWipes: stats.total_certificates || 0,
                totalCerts: stats.total_certificates || 0,
                dataErased: Object.values(stats.devices_by_type || {}).reduce((sum, count) => sum + count * 100, 0) // Estimate
            };
        }
        
        const totalWipesEl = document.getElementById('totalWipes');
        const totalCertsEl = document.getElementById('totalCerts');
        const dataErasedEl = document.getElementById('dataErased');
        
        if (totalWipesEl) totalWipesEl.textContent = this.stats.totalWipes;
        if (totalCertsEl) totalCertsEl.textContent = this.stats.totalCerts;
        if (dataErasedEl) totalCertsEl.textContent = this.stats.dataErased;
    }

    // Utility methods
    addLog(message) {
        const logContent = document.getElementById('logContent');
        if (!logContent) return;
        
        const timestamp = new Date().toLocaleTimeString();
        const logEntry = document.createElement('div');
        logEntry.innerHTML = `<span style="color: #4285f4;">[${timestamp}]</span> ${message}`;
        
        logContent.appendChild(logEntry);
        logContent.scrollTop = logContent.scrollHeight;
        
        // Limit log entries to prevent memory issues
        if (logContent.children.length > 100) {
            logContent.removeChild(logContent.firstChild);
        }
    }

    showNotification(message, type = 'info') {
        // Create notification element if it doesn't exist
        let notificationContainer = document.getElementById('notifications');
        if (!notificationContainer) {
            notificationContainer = document.createElement('div');
            notificationContainer.id = 'notifications';
            notificationContainer.className = 'notification-container';
            document.body.appendChild(notificationContainer);
        }
        
        const notification = document.createElement('div');
        notification.className = `notification notification-${type}`;
        notification.innerHTML = `
            <div class="notification-content">
                <span class="notification-icon">${this.getNotificationIcon(type)}</span>
                <span class="notification-message">${this.escapeHtml(message)}</span>
                <button class="notification-close" onclick="this.parentElement.parentElement.remove()">×</button>
            </div>
        `;
        
        notificationContainer.appendChild(notification);
        
        // Auto-remove after 5 seconds
        setTimeout(() => {
            if (notification.parentNode) {
                notification.remove();
            }
        }, 5000);
    }

    getNotificationIcon(type) {
        const icons = {
            success: '✅',
            error: '❌',
            warning: '⚠️',
            info: 'ℹ️'
        };
        return icons[type] || icons.info;
    }

    showModal(title, content) {
        const modal = document.createElement('div');
        modal.className = 'modal-overlay';
        modal.innerHTML = `
            <div class="modal">
                <div class="modal-header">
                    <h3>${this.escapeHtml(title)}</h3>
                    <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">×</button>
                </div>
                <div class="modal-body">
                    ${content}
                </div>
                <div class="modal-footer">
                    <button class="btn" onclick="this.closest('.modal-overlay').remove()">Close</button>
                </div>
            </div>
        `;
        
        document.body.appendChild(modal);
        
        // Close on background click
        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                modal.remove();
            }
        });
    }

    formatBytes(bytes) {
        if (bytes === 0) return '0 Bytes';
        const k = 1024;
        const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    }

    formatDuration(seconds) {
        if (seconds < 60) return `${seconds}s`;
        if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
        const hours = Math.floor(seconds / 3600);
        const mins = Math.floor((seconds % 3600) / 60);
        return `${hours}h ${mins}m`;
    }

    escapeHtml(unsafe) {
        return unsafe
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    }
}

// Global functions for backward compatibility
function detectDrives() {
    dashboard.detectDrives();
}

function startWipe() {
    dashboard.startWipe();
}

function emergencyStop() {
    dashboard.emergencyStop();
}

function downloadCertificate(format) {
    dashboard.downloadCertificate(format);
}

function verifyCertificate() {
    dashboard.verifyCertificate();
}

// Initialize dashboard when DOM is loaded
let dashboard;
document.addEventListener('DOMContentLoaded', function() {
    dashboard = new SecureWipeDashboard();
    
    // Auto-detect drives on load
    setTimeout(() => dashboard.detectDrives(), 1000);
    
    console.log('🔒 SecureWipe SIH Dashboard loaded');
});

// Export for modules if needed
if (typeof module !== 'undefined' && module.exports) {
    module.exports = SecureWipeDashboard;
}
