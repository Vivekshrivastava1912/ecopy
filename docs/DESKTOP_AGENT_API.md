# Desktop Print Agent — API Contract

This document defines the contract between the Ecopy backend API and the future **PC Desktop Print Agent** app installed at each kiosk PC.

## Authentication
Set `AGENT_API_KEY` in `server/.env` (and Vercel environment variables).
Every Desktop Agent request must include:
```http
x-agent-key: <AGENT_API_KEY>
```
*(In local development, if `AGENT_API_KEY` is unset, requests are allowed without the header.)*

---

## 1. Poll & Claim Next Queued Job (FIFO)
Atomically locks the oldest `QUEUED` job for a kiosk and returns downloadable URL(s) plus print instructions.

```http
GET /api/print/queue/next?kioskId=EX-01&agentId=win-kiosk-01
x-agent-key: <AGENT_API_KEY>
```

### Response — Queue Empty
```json
{
  "success": true,
  "job": null,
  "message": "Queue is empty"
}
```

### Response — Job Claimed
Status automatically transitions `QUEUED` → `PROCESSING`.
```json
{
  "success": true,
  "job": {
    "jobId": "JOB-ABC1234",
    "kioskId": "EX-01",
    "sourceType": "camera",
    "fileName": "Camera_Scan_2_Pages.jpg",
    "fileType": "jpg",
    "totalPages": 2,
    "pageRange": "1-2",
    "pagesToPrintCount": 2,
    "isColor": false,
    "isDuplex": false,
    "copies": 1,
    "rotation": 90,
    "filterMode": "bw",
    "fitMode": "fit",
    "watermarkText": "CONFIDENTIAL",
    "storageProvider": "cloudinary",
    "files": [
      {
        "pageIndex": 1,
        "key": "ecopy_prints/JOB-ABC1234_p1_Camera_Scan",
        "url": "https://res.cloudinary.com/.../JOB-ABC1234_p1.jpg",
        "expiresInSeconds": null
      },
      {
        "pageIndex": 2,
        "key": "ecopy_prints/JOB-ABC1234_p2_Camera_Scan",
        "url": "https://res.cloudinary.com/.../JOB-ABC1234_p2.jpg",
        "expiresInSeconds": null
      }
    ],
    "status": "PROCESSING",
    "lockedAt": "2026-12-29T10:30:00.000Z"
  }
}
```

> **Note for AWS S3 migration:** When `storageProvider` is `"s3"`, `files[].url` will automatically be a short-lived presigned GET URL with `expiresInSeconds` (default `300`). The Desktop Agent code does **not** need to change!

> **Note for PDF vs Images:**
> - For **images** (`jpg`, `png`, `webp`, camera photos): rotation, color/B&W filter, brightness/contrast, and watermark are already baked into the downloaded image file(s) by the web editor.
> - For **PDFs** (`fileType === "pdf"`): apply `pageRange`, `rotation`, `isColor`, `watermarkText`, `fitMode`, `isDuplex`, and `copies` locally before sending to the OS print spooler.

---

## 2. Update Job Execution Status
Report progress back so the user's web screen updates live.

```http
POST /api/print/job/:jobId/agent-status
x-agent-key: <AGENT_API_KEY>
Content-Type: application/json
```

### Allowed `status` values
| Status | When to send | Effect on Web UI |
| :--- | :--- | :--- |
| `PRINTING` | Right before dispatching to OS print spooler | Shows "Printing Document" |
| `COMPLETED` | Spooler confirms job sent successfully | Automatically opens 5-min YES/NO confirmation popup |
| `FAILED_PAPER_JAM` | Printer offline, paper jam, or download failure | Shows error screen with retry & WhatsApp support |

### Example Request
```json
{
  "status": "COMPLETED"
}
```
Or on error:
```json
{
  "status": "FAILED_PAPER_JAM",
  "reason": "Out of paper on tray 1"
}
```

---

## 3. Inspect Active Queue (Monitoring / Admin)
```http
GET /api/print/queue?kioskId=EX-01
```
Returns all active `QUEUED`, `PROCESSING`, and `PRINTING` jobs ordered oldest-first (FIFO).

---

## 4. Check Single Job Status (Web Polling)
```http
GET /api/print/job/:jobId
```
Used by `ExecutionScreen.jsx` every 3 seconds to display live `queuePosition` and status updates.

---

## Reference Desktop Agent Polling Loop (Pseudocode)
```js
const API_BASE = 'https://your-api.vercel.app';
const KIOSK_ID = 'EX-01';
const AGENT_ID = 'pc-kiosk-01';
const HEADERS = { 'x-agent-key': process.env.AGENT_API_KEY };

async function pollLoop() {
  while (true) {
    try {
      const res = await fetch(`${API_BASE}/api/print/queue/next?kioskId=${KIOSK_ID}&agentId=${AGENT_ID}`, { headers: HEADERS });
      const { job } = await res.json();

      if (job) {
        await reportStatus(job.jobId, 'PRINTING');
        const localPaths = await downloadFilesToTemp(job.files);
        if (job.fileType === 'pdf') {
          await applyPdfSettingsAndPrint(localPaths[0], job);
        } else {
          await printImages(localPaths, job);
        }
        await deleteTempFiles(localPaths);
        await reportStatus(job.jobId, 'COMPLETED');
      }
    } catch (err) {
      console.error('Agent loop error:', err);
    }
    await sleep(3000); // Poll every 3 seconds
  }
}
```
