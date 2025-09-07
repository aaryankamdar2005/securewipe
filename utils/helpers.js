// utils/helpers.js
function getSafetyNotice(drive) {
    if (drive.is_real_hardware) {
        return 'REAL HARDWARE WIPE IN PROGRESS - DATA WILL BE PERMANENTLY ERASED';
    } else if (drive.is_dummy) {
        return 'DUMMY WIPE WITH REAL FILE OPERATIONS - Safe for system, demonstrates real progress';
    } else {
        return 'Simulation wipe - no real data affected, timer-based progress';
    }
}

function formatBytes(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

module.exports = {
    getSafetyNotice,
    formatBytes
};
