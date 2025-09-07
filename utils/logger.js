const winston = require('winston');
const path = require('path');

// Create logs directory if it doesn't exist
const fs = require('fs');
const logDir = path.join(__dirname, '../logs');
if (!fs.existsSync(logDir)) {
    fs.mkdirSync(logDir, { recursive: true });
}

// Custom format for SIH demo
const sihFormat = winston.format.combine(
    winston.format.timestamp({
        format: 'YYYY-MM-DD HH:mm:ss'
    }),
    winston.format.errors({ stack: true }),
    winston.format.printf(({ timestamp, level, message, stack }) => {
        const logMessage = `[${timestamp}] [SIH-SecureWipe] ${level.toUpperCase()}: ${message}`;
        return stack ? `${logMessage}\n${stack}` : logMessage;
    })
);

// Create logger instance
const logger = winston.createLogger({
    level: process.env.LOG_LEVEL || 'info',
    format: sihFormat,
    defaultMeta: { 
        service: 'securewipe-sih-backend',
        version: '1.0.0-SIH2025',
        team: 'CodeCrafters',
        ps_id: 'SIH25070'
    },
    transports: [
        // File transport for all logs
        new winston.transports.File({ 
            filename: path.join(logDir, 'securewipe-error.log'), 
            level: 'error',
            maxsize: 10485760, // 10MB
            maxFiles: 5,
            tailable: true
        }),
        new winston.transports.File({ 
            filename: path.join(logDir, 'securewipe-combined.log'),
            maxsize: 10485760, // 10MB
            maxFiles: 5,
            tailable: true
        })
    ]
});

// Add console transport in development
if (process.env.NODE_ENV !== 'production') {
    logger.add(new winston.transports.Console({
        format: winston.format.combine(
            winston.format.colorize(),
            winston.format.printf(({ timestamp, level, message }) => {
                return `🔒 [${timestamp}] ${level}: ${message}`;
            })
        )
    }));
}

// Add safety logging methods
logger.logSafetyEvent = function(event, details) {
    this.info(`SAFETY_EVENT: ${event}`, { 
        event_type: 'SAFETY',
        event_name: event,
        details: details,
        timestamp: new Date().toISOString()
    });
};

logger.logWipeEvent = function(event, wipeId, details) {
    this.info(`WIPE_EVENT: ${event}`, {
        event_type: 'WIPE_OPERATION',
        event_name: event,
        wipe_id: wipeId,
        details: details,
        timestamp: new Date().toISOString()
    });
};

logger.logCertificateEvent = function(event, certId, details) {
    this.info(`CERTIFICATE_EVENT: ${event}`, {
        event_type: 'CERTIFICATE',
        event_name: event,
        certificate_id: certId,
        details: details,
        timestamp: new Date().toISOString()
    });
};

logger.logSecurityEvent = function(event, details) {
    this.warn(`SECURITY_EVENT: ${event}`, {
        event_type: 'SECURITY',
        event_name: event,
        details: details,
        timestamp: new Date().toISOString(),
        requires_attention: true
    });
};

// Startup banner
logger.info('=====================================');
logger.info('  SecureWipe SIH 2025 Backend Logger');
logger.info('  Team: CodeCrafters');
logger.info('  PS: SIH25070 - Secure Data Wiping');
logger.info('  Mode: SAFE DEMONSTRATION');
logger.info('=====================================');

module.exports = logger;
