# Ecopy — System Architecture

## End-to-End Flow

```mermaid
flowchart TD
    A["User opens Web App"] --> B{"Choose Input"}
    B -->|"Option 1"| C["Camera Capture (1+ photos)"]
    B -->|"Option 2"| D["Upload PDF or Image (JPG/PNG/WEBP)"]
    C --> E["Strict Client Validation (MIME + Ext + Size)"]
    D --> E
    E --> F["Local Edit Studio (Browser Only)"]
    F -->|"Rotate, B&W/Color, Watermark, Brightness/Contrast"| G["Configure Pages, Copies, Duplex & Kiosk"]
    G --> H["Payment Checkout"]
    H -->|"Failed / Cancelled"| G
    H -->|"Success"| I["POST /api/print/create-job"]
    I --> J["Server File Validation"]
    J --> K["Storage Adapter (Cloudinary now / S3 later)"]
    K --> L["MongoDB PrintJob (status: QUEUED, FIFO)"]
    L --> M["Web Polls GET /api/print/job/:jobId"]
    L --> N["PC Desktop Print Agent Polls GET /api/print/queue/next"]
    N --> O["Agent locks job -> PROCESSING"]
    O --> P["Agent downloads & prints -> PRINTING"]
    P --> Q["Agent reports COMPLETED / FAILED_PAPER_JAM"]
    Q --> M
    M --> R{"5-Min Confirmation Popup"}
    R -->|"YES"| S["Purge from Storage + MongoDB: COLLECTED_PURGED"]
    R -->|"NO"| T["MongoDB: FAILED_TEST_CASE + Ticket + Refund Flag"]
    R -->|"Timeout (00:00)"| U["Auto-Purge from Storage + MongoDB: TIMEOUT_PURGED"]
```

## Key Architectural Decisions

### 1. Zero Upload Before Payment
- Editing happens entirely in the browser (HTML5 `<canvas>` for images, local ObjectURL preview + metadata for PDFs).
- Files reach cloud storage **only** inside `POST /api/print/create-job` after payment completes.
- Benefits: drastically lower storage/bandwidth cost, zero abandoned files from unpaid sessions, stronger user privacy.

### 2. Strict File Allowlist (Security)
Both client (`FileUploader.jsx`) and server (`server/utils/fileValidation.js`) enforce:
- Allowed extensions: `.pdf`, `.jpg`, `.jpeg`, `.png`, `.webp`
- Allowed MIME types: `application/pdf`, `image/jpeg`, `image/jpg`, `image/png`, `image/webp`
- Max size: `25MB`
- Disallowed formats (`.docx`, `.txt`, `.svg`, `.zip`, `.exe`, etc.) are rejected immediately.

### 3. Storage Provider Abstraction
Route handlers never talk directly to Cloudinary SDK methods. They call `getStorageProvider()` from `server/services/storage/index.js`:
- `upload(fileData, options)`
- `delete(keysOrUrls, meta)`
- `getDownloadUrl(key, fallbackUrl)`

This lets the platform switch from Cloudinary to AWS S3 by setting `STORAGE_PROVIDER=s3` and enabling `s3Provider.js` — with zero changes to frontend or route logic.

### 4. Atomic FIFO Queue for Desktop Print Agent
`PrintJob` has a compound index `{ kioskId: 1, status: 1, createdAt: 1 }`.
When the Desktop Agent requests `GET /api/print/queue/next?kioskId=EX-01`, MongoDB executes an atomic `findOneAndUpdate` sorted by oldest `createdAt` first, transitioning the job from `QUEUED` → `PROCESSING`. This guarantees:
- Strict First-In-First-Out execution.
- No two agent instances can print the same job twice.

## PrintJob State Machine

```mermaid
stateDiagram-v2
    [*] --> QUEUED: Payment Verified & File Uploaded
    QUEUED --> PROCESSING: Desktop Agent Claims Job
    PROCESSING --> PRINTING: Sent to Printer Spooler
    PRINTING --> COMPLETED: Print Succeeded
    PRINTING --> FAILED_PAPER_JAM: Printer / Hardware Error
    COMPLETED --> COLLECTED_PURGED: User Clicks YES (Storage Purged)
    COMPLETED --> FAILED_TEST_CASE: User Clicks NO (Ticket + Refund)
    COMPLETED --> TIMEOUT_PURGED: 5-Min Timer Expires (Storage Purged)
```
