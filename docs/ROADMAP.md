# Ecopy — Phase-Wise Implementation Roadmap

This project is structured into clear phases so the web platform works end-to-end now while staying cleanly ready for AWS S3 and the PC Desktop Print Agent app.

---

## Completed Phases (Web + Backend Queue)

### Phase 1 — Storage Abstraction & Backend Queue Engine (Done)
- Created pluggable storage adapter under `server/services/storage/`:
  - `cloudinaryProvider.js` (active today)
  - `s3Provider.js` (migration-ready stub)
  - `index.js` (switched via `STORAGE_PROVIDER` env var)
- Added strict server-side file validator (`server/utils/fileValidation.js`): allows **only** `.pdf`, `.jpg`, `.jpeg`, `.png`, `.webp`.
- Updated `PrintJob` MongoDB schema (`server/models/PrintJob.js`) with queue fields (`status: 'QUEUED'`, `queuePosition`, `agentId`, `lockedAt`, `printedAt`, `ticketId`), edit metadata (`sourceType`, `rotation`, `filterMode`, `fitMode`, `brightness`, `contrast`, `watermarkText`), and storage-agnostic fields (`storageProvider`, `storageKey`, `storageKeys`, `storageUrl`, `storageUrls`).
- Added Desktop Agent FIFO queue endpoints in `server/routes/printRoutes.js`:
  - `GET /api/print/queue`
  - `GET /api/print/queue/next` (atomic claim via `findOneAndUpdate`)
  - `POST /api/print/job/:jobId/agent-status`
  - `GET /api/print/job/:jobId`
- Updated `confirm-received`, `DELETE /job/:jobId`, and `timeout-purge` to delete assets via the active storage provider.
- Updated `server/.env.example` with `STORAGE_PROVIDER`, `AWS_*`, and `AGENT_API_KEY`.

### Phase 2 — Camera Capture & Strict Input Validation (Done)
- Built `client/src/components/CameraCaptureModal.jsx`:
  - Live webcam/mobile camera stream via `getUserMedia`
  - Front/back camera flip
  - Multi-page document capture with thumbnail strip, remove, and confirmation
- Built `client/src/utils/pdfPageCount.js` for client-side PDF page counting.
- Updated `client/src/components/FileUploader.jsx` with 2 explicit options:
  1. **Take Photo via Camera**
  2. **Upload PDF or Image** (strictly `.pdf`, `.jpg`, `.jpeg`, `.png`, `.webp` only)
- Replaced native browser `alert()` errors with inline validation banners.

### Phase 3 — Pre-Payment Local Edit Studio & Configurator Sync (Done)
- Refactored `client/src/components/DocumentEditor.jsx` so **zero cloud uploads happen before payment**:
  - Rotate (`0°/90°/180°/270°`), Color vs B&W toggle, Quick Filter Presets, Brightness/Contrast, Sizing (`fit`/`fill`), and diagonal Watermark.
  - Bakes edits cleanly onto every page of single/multi-image bundles from untouched originals so re-editing never double-applies transforms.
  - Preserves original PDF locally with real inline preview and saves edit metadata for the Desktop Agent.
- Updated `client/src/components/Configurator.jsx`:
  - Syncs Color/B&W mode from editor.
  - Adds target Kiosk selector (with B&W-only enforcement & dynamic per-kiosk pricing).
  - Shows final preview and applied edit badges.

### Phase 4 — Post-Payment Upload, Live Queue Tracking & Privacy Purge (Done)
- Refactored `client/src/components/PaymentModal.jsx`:
  - Uploads final edited file(s) strictly **after** payment succeeds via `POST /api/print/create-job`.
  - Handles multi-photo bundles and honest error/413 states without creating fake completed jobs.
- Refactored `client/src/components/ExecutionScreen.jsx`:
  - Starts in live `QUEUE_STATUS` view, polling `/api/print/job/:jobId` every 3s for queue position and Desktop Agent progress.
  - Automatically opens the 5-minute confirmation popup when status becomes `COMPLETED`.
  - Includes a web-testing shortcut button so receipt confirmation & cloud purge can be tested before the Desktop Agent is deployed.
  - Uses stable `ticketId` from backend on failure.
- Wired `Toast.jsx` (fixed hook ordering bug + updated to light theme) and kiosk loading in `client/src/App.jsx`.

---

## Upcoming Phases

### Phase 5 — Migrate Storage from Cloudinary to AWS S3
- Create private S3 bucket (`ap-south-1`), block public access, enable SSE-S3 encryption, and add lifecycle auto-delete rule (e.g. 24h safety net).
- Install `@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner` in `server/`.
- Enable `server/services/storage/s3Provider.js` and switch `STORAGE_PROVIDER=s3`.
- Optional: upgrade large-file uploads (>4.5MB on Vercel) to direct browser-to-S3 **presigned PUT URLs** so Vercel serverless payload limits never block large PDFs.
- See [S3_MIGRATION.md](S3_MIGRATION.md).

### Phase 6 — Build PC Desktop Print Agent App
- Lightweight desktop app (Electron, Tauri, or Python/Node background service) installed on the kiosk PC connected to the physical printer.
- Polls `GET /api/print/queue/next?kioskId=EX-01` with `x-agent-key`.
- Downloads files locally, applies PDF transforms (rotation, grayscale, watermark, page range) if `fileType === 'pdf'`, dispatches silently to the OS print spooler (SumatraPDF CLI / CUPS / printer SDK).
- Reports `PRINTING` → `COMPLETED` (or `FAILED_PAPER_JAM`) via `POST /api/print/job/:jobId/agent-status`.
- Deletes local temp files immediately after spooling completes.
- See [DESKTOP_AGENT_API.md](DESKTOP_AGENT_API.md).

### Phase 7 — Production Security & Real Payments
- Remove any hardcoded credential fallbacks from `server/config/cloudinary.js` and `server/config/db.js` after configuring all env vars in Vercel, and **rotate** exposed MongoDB & Cloudinary secrets.
- Integrate real payment gateway (Razorpay / PhonePe / Cashfree) with **server-side webhook signature verification** before enqueuing jobs (preventing client-side payment spoofing).
- Add real client-side PDF decryption (if password-protected PDF support is required in production) and rate limiting on public API routes.
