📀 Drive Detection Routes
GET /api/drives
Detect all available drives (dummy + real + simulation)

Query Parameters:

mode (optional): auto | dummy-only | usb-real | simulation

include_real (optional): true | false

include_dummy (optional): true | false

Example Request:

bash
curl http://localhost:3000/api/drives?mode=auto&include_real=true
Response:

json
{
  "success": true,
  "mode": "auto",
  "platform": "win32",
  "count": 5,
  "drives": [
    {
      "id": "dummy_enterprise_ssd",
      "path": "C:\\Users\\DELL\\Desktop\\securewipe\\dummy-drives\\dummy_enterprise_ssd",
      "model": "Enterprise SSD 1TB (DUMMY - REAL FILES)",
      "size": 524288000,
      "type": "DUMMY_ENTERPRISE_SSD",
      "is_dummy": true,
      "supports_real_wipe": true,
      "dummy_info": {
        "files_count": 5,
        "used_space": "50.0 MB",
        "wipe_count": 0
      }
    }
  ],
  "drive_types": {
    "real_hardware": 0,
    "dummy_drives": 3,
    "simulated": 2,
    "usb_drives": 0
  }
}
GET /api/drives/dummy
Get only dummy drives with real file operations

Response:

json
{
  "success": true,
  "mode": "dummy-only",
  "count": 3,
  "drives": [
    {
      "id": "dummy_enterprise_ssd",
      "model": "Enterprise SSD 1TB (DUMMY - REAL FILES)",
      "dummy_details": {
        "files": [
          {"name": "personal_documents.txt", "size": "48.8 KB"},
          {"name": "financial_records.csv", "size": "78.1 KB"},
          {"name": "employee_database.json", "size": "117.2 KB"}
        ],
        "used_space": "50.0 MB",
        "wipe_count": 0
      }
    }
  ]
}
GET /api/drives/real
Get only real USB drives (destructive operations)

Response:

json
{
  "success": true,
  "mode": "usb-real",
  "count": 1,
  "drives": [
    {
      "id": "usb_linux_sdb",
      "path": "/dev/sdb",
      "model": "SanDisk Ultra USB 3.0",
      "size": 16106127360,
      "is_usb_drive": true,
      "is_real_hardware": true
    }
  ],
  "warning": "These operations will permanently destroy data on real hardware"
}
GET /api/drives/simulation
Get only simulation drives (100% safe)

Response:

json
{
  "success": true,
  "mode": "simulation",
  "count": 2,
  "drives": [
    {
      "id": "sim_nvme0n1",
      "model": "Samsung SSD 970 EVO Plus (SIMULATION)",
      "type": "NVMe_SIMULATION",
      "is_simulation": true,
      "recommended_method": "nvme_sanitize_crypto"
    }
  ]
}
🔥 Wipe Operation Routes
POST /api/wipe/start
Start a secure wipe operation

Content-Type: application/json

🔧 Dummy Drive Wipe (Safe Real Operations)
Request Body:

json
{
  "drive_id": "dummy_enterprise_ssd",
  "method": "dummy_multi_pass",
  "operator": "demo_user",
  "privacy_mode": false,
  "confirmed_dummy_wipe": true,
  "safety_acknowledgment": "I understand this will perform real file operations on dummy drive"
}
curl Example:

bash
curl -X POST http://localhost:3000/api/wipe/start \
  -H "Content-Type: application/json" \
  -d '{
    "drive_id": "dummy_enterprise_ssd",
    "method": "dummy_multi_pass",
    "operator": "demo_user",
    "confirmed_dummy_wipe": true
  }'
💽 Simulated SSD Wipe (NVMe)
Request Body:

json
{
  "drive_id": "sim_nvme0n1",
  "method": "nvme_sanitize_crypto",
  "operator": "test_user",
  "privacy_mode": false
}
curl Example:

bash
curl -X POST http://localhost:3000/api/wipe/start \
  -H "Content-Type: application/json" \
  -d '{
    "drive_id": "sim_nvme0n1",
    "method": "nvme_sanitize_crypto",
    "operator": "test_user"
  }'
🖥️ Simulated HDD Wipe (SATA)
Request Body:

json
{
  "drive_id": "sim_sda",
  "method": "ata_secure_erase_enhanced",
  "operator": "test_user",
  "privacy_mode": false
}
curl Example:

bash
curl -X POST http://localhost:3000/api/wipe/start \
  -H "Content-Type: application/json" \
  -d '{
    "drive_id": "sim_sda",
    "method": "ata_secure_erase_enhanced",
    "operator": "test_user"
  }'
⚠️ Real USB Drive Wipe (DESTRUCTIVE)
Request Body:

json
{
  "drive_id": "usb_linux_sdb",
  "method": "auto",
  "operator": "admin_user",
  "privacy_mode": false,
  "confirmed_real_wipe": true,
  "safety_acknowledgment": "I understand this will permanently erase data"
}
curl Example:

bash
curl -X POST http://localhost:3000/api/wipe/start \
  -H "Content-Type: application/json" \
  -d '{
    "drive_id": "usb_linux_sdb",
    "method": "auto",
    "operator": "admin_user",
    "confirmed_real_wipe": true,
    "safety_acknowledgment": "I understand this will permanently erase data"
  }'
Wipe Start Response:
json
{
  "success": true,
  "wipe_session": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "drive_id": "dummy_enterprise_ssd",
    "status": "running",
    "progress": 0,
    "method": {
      "name": "Dummy Drive Multi-Pass Wipe",
      "category": "Clear"
    },
    "real_time_tracking": {
      "enabled": true,
      "current_phase": "mounting",
      "phase_description": "Mounting dummy drive",
      "total_files": 5,
      "total_bytes": 52428800
    }
  },
  "safety_notice": "DUMMY WIPE WITH REAL FILE OPERATIONS - Safe for system, demonstrates real progress"
}
📊 Progress Monitoring Routes
GET /api/wipe/status/:id
Get detailed wipe status

Example:

bash
curl http://localhost:3000/api/wipe/status/550e8400-e29b-41d4-a716-446655440000
Response:

json
{
  "success": true,
  "wipe_session": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "status": "running",
    "progress": 45.7,
    "current_phase": "multi_pass_pass_2_ones",
    "phase_description": "Pass 2: Writing ones to financial_records.csv",
    "files_processed": 2,
    "total_files": 5,
    "bytes_processed": 1048576,
    "total_bytes": 2097152
  }
}
GET /api/wipe/progress/:id
Get real-time progress data

Example:

bash
curl http://localhost:3000/api/wipe/progress/550e8400-e29b-41d4-a716-446655440000
Response:

json
{
  "success": true,
  "progress": {
    "session_id": "550e8400-e29b-41d4-a716-446655440000",
    "progress": 67.3,
    "status": "running",
    "current_file": "system_logs.log",
    "transfer_rate": "512.5 KB/s",
    "eta_seconds": 15,
    "progress_type": "real"
  }
}
POST /api/wipe/stop/:id
Emergency stop wipe operation

Example:

bash
curl -X POST http://localhost:3000/api/wipe/stop/550e8400-e29b-41d4-a716-446655440000
Response:

json
{
  "success": true,
  "message": "Wipe operation stopped safely",
  "wipe_session": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "status": "emergency_stopped",
    "final_progress": 34.2
  }
}
GET /api/wipe/active
List all active wipe operations

Response:

json
{
  "success": true,
  "active_wipes_count": 2,
  "sessions": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "drive_id": "dummy_enterprise_ssd",
      "status": "running",
      "progress": 45.7,
      "current_phase": "wiping",
      "start_time": "2025-09-07T15:30:00.000Z"
    }
  ]
}
📜 Certificate Generation Routes
POST /api/certificates/generate
Generate cryptographic certificate after wipe completion

Request Body Examples:

For Dummy Drive:

json
{
  "wipe_session_id": "550e8400-e29b-41d4-a716-446655440000",
  "privacy_mode": false
}
For Privacy Mode:

json
{
  "wipe_session_id": "550e8400-e29b-41d4-a716-446655440000",
  "privacy_mode": true
}
curl Example:

bash
curl -X POST http://localhost:3000/api/certificates/generate \
  -H "Content-Type: application/json" \
  -d '{
    "wipe_session_id": "550e8400-e29b-41d4-a716-446655440000",
    "privacy_mode": false
  }'
Response:

json
{
  "success": true,
  "message": "Certificate generated successfully",
  "certificate": {
    "certificate_id": "cert-a1b2c3d4-e5f6-7890-abcd-ef1234567890",
    "download_urls": {
      "json": "/certificates/cert-a1b2c3d4-e5f6-7890-abcd-ef1234567890.json",
      "pdf": "/certificates/cert-a1b2c3d4-e5f6-7890-abcd-ef1234567890.pdf",
      "verify": "/verify/cert-a1b2c3d4-e5f6-7890-abcd-ef1234567890"
    },
    "digital_signature": {
      "algorithm": "Ed25519",
      "signature": "a1b2c3d4e5f67890...",
      "public_key": "302a300506032b6570...",
      "signed_at": "2025-09-07T15:35:00.000Z"
    }
  }
}
✅ Certificate Verification Routes
GET /verify/:certificate_id
Verify certificate authenticity

Example:

bash
curl http://localhost:3000/verify/cert-a1b2c3d4-e5f6-7890-abcd-ef1234567890
Response:

json
{
  "success": true,
  "certificate_valid": true,
  "verification": {
    "signature_valid": true,
    "algorithm": "Ed25519",
    "verified_at": "2025-09-07T15:40:00.000Z",
    "certificate_hash_match": true
  },
  "certificate_details": {
    "issued_at": "2025-09-07T15:35:00.000Z",
    "device_model": "Enterprise SSD 1TB (DUMMY - REAL FILES)",
    "wipe_method": "Dummy Drive Multi-Pass Wipe",
    "nist_category": "Clear"
  }
}
🛠️ Management Routes
POST /api/drives/dummy/init
Initialize all dummy drives

Request Body:

json
{}
Response:

json
{
  "success": true,
  "message": "Dummy drive initialization completed",
  "results": [
    {
      "id": "dummy_enterprise_ssd",
      "status": "created",
      "message": "Created dummy drive: Enterprise SSD 1TB (DUMMY - REAL FILES)"
    }
  ]
}
POST /api/drives/dummy/create
Create custom dummy drive

Request Body:

json
{
  "id": "dummy_custom_drive",
  "name": "Custom Test Drive (DUMMY)",
  "size": 104857600,
  "type": "DUMMY_CUSTOM"
}
Response:

json
{
  "success": true,
  "message": "Dummy drive created successfully",
  "dummy_drive": {
    "id": "dummy_custom_drive",
    "path": "C:\\Users\\DELL\\Desktop\\securewipe\\dummy-drives\\dummy_custom_drive",
    "size": 104857600,
    "files_count": 5
  }
}
DELETE /api/drives/dummy/:id
Delete dummy drive

Example:

bash
curl -X DELETE http://localhost:3000/api/drives/dummy/dummy_custom_drive
Response:

json
{
  "success": true,
  "message": "Dummy drive dummy_custom_drive deleted successfully"
}
📋 Available Wipe Methods
Dummy Drive Methods (Safe Real Operations)
dummy_zero_fill - Single pass with zeros

dummy_random_overwrite - Single pass with random data

dummy_multi_pass - 3-pass wipe (zeros, ones, random)

Simulation Methods (100% Safe)
nvme_sanitize_crypto - Simulated NVMe cryptographic erase

ata_secure_erase_enhanced - Simulated ATA enhanced secure erase

auto - Automatically selects appropriate method

Real Hardware Methods (USB Only)
linux_usb_dd_wipe - Linux dd command with progress

windows_usb_format_wipe - Windows secure format

auto - Platform-appropriate real method

🛡️ Safety & Confirmation Requirements
Dummy Drives (Safe Real Files)
json
{
  "confirmed_dummy_wipe": true
}
Real Hardware (Destructive)
json
{
  "confirmed_real_wipe": true,
  "safety_acknowledgment": "I understand this will permanently erase data"
}
Simulation Drives
No confirmation required - completely safe

⚡ Complete Testing Workflow
bash
# 1. Initialize dummy drives
curl -X POST http://localhost:3000/api/drives/dummy/init

# 2. Check available drives
curl http://localhost:3000/api/drives

# 3. Start dummy wipe (safe real operations)
curl -X POST http://localhost:3000/api/wipe/start \
  -H "Content-Type: application/json" \
  -d '{
    "drive_id": "dummy_enterprise_ssd",
    "method": "dummy_multi_pass",
    "operator": "test_user",
    "confirmed_dummy_wipe": true
  }'

# 4. Monitor progress (use session_id from step 3)
curl http://localhost:3000/api/wipe/progress/[session-id]

# 5. Generate certificate (after completion)
curl -X POST http://localhost:3000/api/certificates/generate \
  -H "Content-Type: application/json" \
  -d '{
    "wipe_session_id": "[session-id]",
    "privacy_mode": false
  }'

# 6. Verify certificate
curl http://localhost:3000/verify/[certificate-id]
🚨 Error Responses
Drive Not Found
json
{
  "success": false,
  "error": "Drive not found",
  "drive_id": "invalid_drive_id"
}
Missing Confirmation
json
{
  "success": false,
  "error": "Dummy drive wipe requires confirmation",
  "required_field": "confirmed_dummy_wipe",
  "dummy_info": {
    "model": "Enterprise SSD 1TB (DUMMY - REAL FILES)",
    "files_count": 5,
    "total_size": "50.0 MB"
  }
}
Safety Validation Failed
json
{
  "success": false,
  "error": "Failed to start wipe operation",
  "details": "Safety validation failed: Real wipes only allowed on USB drives"
}