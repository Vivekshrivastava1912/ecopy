# Ecopy — Smart Cloud Printing Kiosk (Web Platform)

Automated self-service cloud printing platform with strict input controls, live camera capture, client-side editing, post-payment storage upload, and a FIFO print queue built for a future Windows/PC Desktop Print Agent.

## Key Features (Implemented on Web)
- **Strict 2-Option Input Control** (users cannot upload arbitrary files):
  1. **Camera Capture**: Capture single or multiple document photos directly using webcam or mobile camera (with front/back camera flip).
  2. **Restricted File Upload**: Strictly accepts `.pdf`, `.jpg`, `.jpeg`, `.png`, and `.webp` (validated on both client and server by extension + MIME type, max 25MB). Rejects `.docx`, `.txt`, `.svg`, archives, and executables.
- **Pre-Payment Local Edit Studio**:
  - Rotate orientation (`0°`, `90°`, `180°`, `270°`)
  - Print Color Mode (**Black & White** or **Full Color**) + Clean Scan / High-Contrast presets
  - Brightness & contrast sliders + Fit/Fill sizing
  - Optional diagonal **Watermark** text
  - All edits run **100% locally in the browser** — nothing is uploaded until payment succeeds.
- **Smart Page Range & Kiosk Pricing**:
  - Client-side PDF page counting (accurate page ranges like `1-3, 5`)
  - Kiosk selection with B&W-only enforcement & live pricing calculation (duplex 15% discount)
- **Post-Payment Upload & FIFO Print Queue**:
  - Payment success triggers upload to the active **Storage Provider** (**Cloudinary** now, **AWS S3** ready via adapter) and enqueues the job in MongoDB with status `QUEUED`.
  - Live polling shows queue position and status (`QUEUED` → `PROCESSING` → `PRINTING` → `COMPLETED`).
- **Zero-Trace Privacy & Receipt Confirmation**:
  - 5-minute confirmation popup after print completion:
    - **YES**: Immediately purges uploaded files from cloud storage; keeps MongoDB audit record as `COLLECTED_PURGED`.
    - **NO**: Logs `FAILED_TEST_CASE` with a stable support ticket ID and refund flag.
    - **Timeout (00:00)**: Auto-purges cloud files and marks `TIMEOUT_PURGED`.

## Folder Structure
```text
Ecapy/
├── client/                         # React + Vite + Tailwind web app
│   └── src/
│       ├── components/
│       │   ├── CameraCaptureModal.jsx
│       │   ├── FileUploader.jsx
│       │   ├── DocumentEditor.jsx
│       │   ├── Configurator.jsx
│       │   ├── PaymentModal.jsx
│       │   ├── ExecutionScreen.jsx
│       │   ├── PasswordPromptModal.jsx
│       │   ├── Toast.jsx
│       │   ├── Navbar.jsx
│       │   └── Footer.jsx
│       ├── utils/
│       │   └── pdfPageCount.js
│       └── App.jsx
├── server/                         # Express + Mongoose API
│   ├── config/
│   │   ├── db.js
│   │   └── cloudinary.js
│   ├── models/
│   │   ├── Kiosk.js
│   │   └── PrintJob.js
│   ├── routes/
│   │   ├── kioskRoutes.js
│   │   └── printRoutes.js
│   ├── services/
│   │   └── storage/                # Pluggable storage adapter
│   │       ├── index.js
│   │       ├── cloudinaryProvider.js
│   │       └── s3Provider.js
│   ├── utils/
│   │   └── fileValidation.js
│   ├── .env.example
│   └── server.js
└── docs/
    ├── ARCHITECTURE.md
    ├── ROADMAP.md
    ├── DESKTOP_AGENT_API.md
    └── S3_MIGRATION.md
```

## Local Setup

### 1. Backend
```bash
cd server
npm install
cp .env.example .env   # Fill in MONGO_URI and CLOUDINARY_* values
npm run dev            # Runs on http://localhost:5050
```

### 2. Frontend
```bash
cd client
npm install
npm run dev            # Runs on http://localhost:5173 (proxies /api -> :5050)
```

### 3. Production Build Check
```bash
cd client
npm run build
```

## Documentation
- [Architecture & Flow Diagrams](docs/ARCHITECTURE.md)
- [Phase-Wise Roadmap](docs/ROADMAP.md)
- [Desktop Print Agent API Contract](docs/DESKTOP_AGENT_API.md)
- [AWS S3 Migration Guide](docs/S3_MIGRATION.md)
