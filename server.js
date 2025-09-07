const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const WebSocket = require('ws');
const http = require('http');
require('dotenv').config();

const driveRoutes = require('./routes/drives');
const wipeRoutes = require('./routes/wipe');
const certificateRoutes = require('./routes/certificates');
const verifyRoutes = require('./routes/verify');
const transparencyRoutes = require('./routes/transparency');
const vmTestRoutes = require('./routes/vm-test');
const logger = require('./utils/logger');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });
const PORT = process.env.PORT || 3000;

//  SAFETY BANNER - ALWAYS DISPLAYED
console.log('\n =====================================');
console.log('   SECUREWIPE - SIH 2025 DEMO');
console.log('   SIMULATION MODE - SAFE TESTING');
console.log('   NO REAL DRIVES WILL BE TOUCHED');
console.log(' =====================================\n');

// Middleware
// Completely disable CSP for demo
app.use(helmet({
    contentSecurityPolicy: false
}));


app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.static('public'));

// Safety middleware - blocks dangerous operations
app.use((req, res, next) => {
    const dangerousEndpoints = ['/format', '/dd', '/destroy', '/rm'];
    if (dangerousEndpoints.some(endpoint => req.path.includes(endpoint))) {
        return res.status(403).json({ 
            error: 'Dangerous operation blocked',
            message: 'This is a safe demo environment' 
        });
    }
    next();
});

// Routes
app.use('/api/drives', driveRoutes);
app.use('/api/wipe', wipeRoutes);
app.use('/api/certificates', certificateRoutes);
app.use('/api/verify', verifyRoutes);
app.use('/api/transparency', transparencyRoutes);
app.use('/api/vm-test', vmTestRoutes);

// Dashboard
app.get('/dashboard', (req, res) => {
    res.sendFile(__dirname + '/public/dashboard.html');
});

// Health check with safety confirmation
app.get('/api/health', (req, res) => {
    res.json({
        status: 'OK',
        mode: 'SAFE_SIMULATION',
        version: '1.0.0-SIH2025',
        timestamp: new Date().toISOString(),
        safety: {
            real_drives_accessible: false,
            simulation_mode: true,
            vm_testing_available: true
        }
    });
});

// WebSocket for real-time updates
wss.on('connection', (ws) => {
    logger.info('WebSocket client connected');
    
    ws.send(JSON.stringify({
        type: 'welcome',
        message: 'Connected to SecureWipe SIH Demo',
        safety_mode: true
    }));
});

// Broadcast function for wipe progress
global.broadcast = (data) => {
    wss.clients.forEach(client => {
        if (client.readyState === WebSocket.OPEN) {
            client.send(JSON.stringify(data));
        }
    });
};

// Error handling
app.use((err, req, res, next) => {
    logger.error('Server error:', err);
    res.status(500).json({ 
        error: 'Internal server error',
        message: 'Check logs for details',
        safe_mode: true
    });
});

server.listen(PORT, () => {
    logger.info(` SecureWipe SIH Backend running on port ${PORT}`);
    logger.info(` Dashboard: http://localhost:${PORT}/dashboard`);
    logger.info(` SAFETY: Simulation mode enabled - no real drives accessed`);
    
    console.log('\n Ready for SIH Demo!');
    console.log(`   Dashboard: http://localhost:${PORT}/dashboard`);
    console.log(`   API Health: http://localhost:${PORT}/api/health`);
});

// Graceful shutdown
process.on('SIGTERM', () => {
    logger.info('Shutting down gracefully...');
    server.close(() => {
        process.exit(0);
    });
});
