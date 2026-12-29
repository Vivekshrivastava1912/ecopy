import express from 'express';
import PrintJob from '../models/PrintJob.js';
import { getStorageProvider, getActiveStorageProviderName } from '../services/storage/index.js';
import { validatePrintFile } from '../utils/fileValidation.js';
import { connectDB } from '../config/db.js';

const router = express.Router();

// Optional API key check for Desktop Print Agent endpoints
const verifyAgentKey = (req, res, next) => {
  const configuredKey = process.env.AGENT_API_KEY;
  if (!configuredKey) return next(); // Open in dev if AGENT_API_KEY is not set
  const providedKey = req.headers['x-agent-key'];
  if (!providedKey || providedKey !== configuredKey) {
    return res.status(401).json({ success: false, error: 'Unauthorized desktop agent key' });
  }
  next();
};

const collectJobPurgeTargets = (job, body = {}) => {
  const targets = [
    body.storageKey,
    ...(body.storageKeys || []),
    body.cloudinaryPublicId,
    body.cloudinaryUrl,
    ...(body.cloudinaryPublicIds || []),
    job?.storageKey,
    ...(job?.storageKeys || []),
    job?.storageUrl,
    ...(job?.storageUrls || []),
    job?.cloudinaryPublicId,
    job?.cloudinaryUrl,
    job?.filePreviewData,
    ...(job?.cloudinaryPublicIds || [])
  ].filter(Boolean);

  return Array.from(new Set(targets));
};

const sanitizeFileName = (name = 'doc') => {
  return String(name).replace(/[^a-zA-Z0-9]/g, '_').substring(0, 20) || 'doc';
};

// @route   POST /api/print/upload-document
// @desc    Direct file upload endpoint (strictly PDF/JPG/PNG/WEBP only).
//          Note: Main web flow uploads strictly AFTER payment via /api/print/create-job.
router.post('/upload-document', async (req, res) => {
  try {
    await connectDB();
    const {
      fileData,
      fileName,
      fileType,
      fileSizeMB = 1,
      existingPublicId,
      filterMode = 'normal',
      rotation = 0,
      isBw = false
    } = req.body;

    if (!fileData) {
      return res.status(400).json({ success: false, message: 'No file data received' });
    }

    const validation = validatePrintFile({ fileName, fileType, fileData, fileSizeMB });
    if (!validation.valid) {
      return res.status(400).json({
        success: false,
        errorCode: validation.errorCode,
        message: validation.message
      });
    }

    const storage = getStorageProvider();
    const targetKey = existingPublicId || `ecopy_${Date.now()}_${sanitizeFileName(fileName)}`;

    const uploadResult = await storage.upload(fileData, {
      key: targetKey,
      filterMode,
      rotation,
      isBw: isBw || filterMode === 'bw' || filterMode === 'scan'
    });

    if (!uploadResult || !uploadResult.success) {
      return res.status(500).json({
        success: false,
        error: uploadResult?.error || 'Storage upload failed'
      });
    }

    res.json({
      success: true,
      storageProvider: uploadResult.provider,
      storageKey: uploadResult.key,
      storageUrl: uploadResult.url,
      cloudinaryUrl: uploadResult.url,
      publicId: uploadResult.key,
      totalPages: uploadResult.totalPages || 1,
      pagePreviews: uploadResult.pagePreviews || [uploadResult.url],
      mainPreviewUrl: uploadResult.mainPreviewUrl || uploadResult.url,
      resourceType: uploadResult.resourceType || 'image',
      format: uploadResult.format,
      bytes: uploadResult.bytes
    });
  } catch (err) {
    console.error('[Storage Upload Route Error]:', err);
    res.status(500).json({ success: false, error: err.message || 'Upload processing error' });
  }
});

// @route   POST /api/print/create-job
// @desc    POST-PAYMENT endpoint: Validates file, uploads final edited asset(s)
//          to active storage provider (Cloudinary now, AWS S3 later), and
//          enqueues PrintJob in MongoDB with status 'QUEUED' for the Desktop Agent.
router.post('/create-job', async (req, res) => {
  try {
    await connectDB();
    const {
      kioskId = 'EX-01',
      sourceType = 'upload',
      fileName,
      fileSizeMB = 1,
      fileType = 'pdf',
      totalPages = 1,
      pageRange = 'All',
      pagesToPrintCount = 1,
      isColor = false,
      rotation = 0,
      filterMode = 'normal',
      fitMode = 'fit',
      brightness = 100,
      contrast = 100,
      watermarkText = '',
      isDuplex = false,
      copies = 1,
      totalCost = 2.0,
      paymentMethod = 'UPI',
      // Post-payment upload payloads (single or multi-page image bundle)
      fileData = '',
      filesData = [],
      // Optional pre-uploaded references (backward compatible)
      cloudinaryUrl = '',
      cloudinaryPublicId = '',
      cloudinaryResourceType = 'image',
      filePreviewData = ''
    } = req.body;

    // Validate all incoming files strictly (PDF + JPG/JPEG/PNG/WEBP only)
    const primaryData = fileData || (Array.isArray(filesData) && filesData[0]) || filePreviewData;
    const validation = validatePrintFile({ fileName, fileType, fileData: primaryData, fileSizeMB });
    if (!validation.valid) {
      return res.status(400).json({
        success: false,
        errorCode: validation.errorCode,
        message: validation.message
      });
    }

    if (Array.isArray(filesData) && filesData.length > 0) {
      for (let i = 0; i < filesData.length; i++) {
        const itemValidation = validatePrintFile({
          fileName: `${fileName || 'page'}_${i + 1}.jpg`,
          fileType: 'jpg',
          fileData: filesData[i],
          fileSizeMB: 0
        });
        if (!itemValidation.valid) {
          return res.status(400).json({
            success: false,
            errorCode: itemValidation.errorCode,
            message: `Page ${i + 1}: ${itemValidation.message}`
          });
        }
      }
    }

    const jobId = 'JOB-' + Math.random().toString(36).substring(2, 9).toUpperCase();
    const transactionId = 'TXN-' + Math.random().toString(36).substring(2, 10).toUpperCase();
    const isBwRequested = !isColor || filterMode === 'bw' || filterMode === 'scan';
    const storage = getStorageProvider();
    const storageProviderName = getActiveStorageProviderName();

    let finalUrl = cloudinaryUrl || '';
    let finalKey = cloudinaryPublicId || '';
    let finalResourceType = cloudinaryResourceType || 'image';
    let detectedTotalPages = Number(totalPages) || 1;
    const storageKeys = [];
    const storageUrls = [];

    // 1. Multi-image bundle (e.g., Camera photos or multiple uploaded images)
    if (Array.isArray(filesData) && filesData.length > 0) {
      for (let i = 0; i < filesData.length; i++) {
        const pageData = filesData[i];
        if (!pageData || (!pageData.startsWith('data:') && !pageData.startsWith('http'))) continue;

        const uploadResult = await storage.upload(pageData, {
          key: `${jobId}_p${i + 1}_${sanitizeFileName(fileName)}`,
          filterMode,
          rotation: 0, // Canvas already rotated/watermarked image pages on client
          isBw: isBwRequested
        });

        if (!uploadResult?.success) {
          // Clean up any partial uploads from this failed job
          if (storageKeys.length > 0) {
            await storage.delete(storageKeys, { resourceType: finalResourceType }).catch(() => {});
          }
          return res.status(500).json({
            success: false,
            error: uploadResult?.error || `Failed to upload page ${i + 1} to ${storageProviderName}`
          });
        }

        storageKeys.push(uploadResult.key);
        storageUrls.push(uploadResult.url);
        if (i === 0) {
          finalUrl = uploadResult.url;
          finalKey = uploadResult.key;
          finalResourceType = uploadResult.resourceType || 'image';
        }
      }
      detectedTotalPages = Math.max(detectedTotalPages, storageUrls.length);
    }
    // 2. Single file (PDF or single edited image) uploaded strictly AFTER payment
    else if (!finalUrl && primaryData && (primaryData.startsWith('data:') || primaryData.startsWith('http'))) {
      const uploadResult = await storage.upload(primaryData, {
        key: `${jobId}_${sanitizeFileName(fileName)}`,
        filterMode,
        rotation: validation.extension === 'pdf' ? rotation : 0,
        isBw: isBwRequested
      });

      if (!uploadResult?.success) {
        return res.status(500).json({
          success: false,
          error: uploadResult?.error || `Failed to upload document to ${storageProviderName}`
        });
      }

      finalUrl = uploadResult.url;
      finalKey = uploadResult.key;
      finalResourceType = uploadResult.resourceType || 'image';
      if (uploadResult.totalPages && uploadResult.totalPages > detectedTotalPages) {
        detectedTotalPages = uploadResult.totalPages;
      }
      storageKeys.push(finalKey);
      storageUrls.push(finalUrl);
    } else if (finalKey) {
      storageKeys.push(finalKey);
      if (finalUrl) storageUrls.push(finalUrl);
    }

    if (!finalUrl) {
      return res.status(400).json({
        success: false,
        errorCode: 'MISSING_FILE_PAYLOAD',
        message: 'No printable file payload received after payment.'
      });
    }

    // Apply B&W URL transform for image URLs if using Cloudinary and pre-uploaded URL was passed
    if (
      storageProviderName === 'cloudinary' &&
      isBwRequested &&
      finalUrl &&
      !finalUrl.toLowerCase().endsWith('.pdf') &&
      !finalUrl.includes('/e_grayscale/')
    ) {
      finalUrl = finalUrl.replace('/upload/', '/upload/e_grayscale/');
    }

    // Compute real FIFO queue position for this kiosk
    const activeAhead = await PrintJob.countDocuments({
      kioskId,
      status: { $in: ['QUEUED', 'PROCESSING', 'PRINTING'] }
    });
    const queuePosition = activeAhead + 1;

    const newJob = new PrintJob({
      jobId,
      kioskId,
      sourceType: sourceType === 'camera' ? 'camera' : 'upload',
      fileName: fileName || 'Uploaded_Document.pdf',
      fileSizeMB: Number(fileSizeMB) || 1,
      fileType: validation.extension || fileType,
      totalPages: detectedTotalPages,
      pageRange: pageRange || `1-${detectedTotalPages}`,
      pagesToPrintCount: Number(pagesToPrintCount) || detectedTotalPages,
      isColor: Boolean(isColor),
      rotation: Number(rotation) || 0,
      filterMode: filterMode || 'normal',
      fitMode: fitMode || 'fit',
      brightness: Number(brightness) || 100,
      contrast: Number(contrast) || 100,
      watermarkText: String(watermarkText || '').trim().substring(0, 80),
      isDuplex: Boolean(isDuplex),
      copies: Number(copies) || 1,
      totalCost: Number(totalCost) || 2.0,
      status: 'QUEUED',
      queuePosition,
      paymentStatus: 'SUCCESS',
      paymentMethod,
      transactionId,
      // Pluggable storage fields
      storageProvider: storageProviderName,
      storageKey: finalKey,
      storageKeys,
      storageUrl: finalUrl,
      storageUrls,
      // Legacy Cloudinary fields
      cloudinaryUrl: finalUrl,
      cloudinaryPublicId: finalKey,
      cloudinaryPublicIds: storageKeys,
      cloudinaryResourceType: finalResourceType,
      isFilePurged: false,
      feedbackStatus: 'PENDING',
      filePreviewData: ''
    });

    await newJob.save();
    console.log(`[Ecopy Server] Payment confirmed -> Job QUEUED: ${newJob.jobId} (Kiosk: ${kioskId}, Pos: #${queuePosition}, Storage: ${storageProviderName})`);

    res.json({
      success: true,
      message: 'Payment successful. File uploaded and print job added to queue.',
      job: newJob
    });
  } catch (err) {
    console.error('[Ecopy Server Error] create-job failed:', err);
    res.status(500).json({ success: false, error: err.message || 'Job creation failed' });
  }
});

// @route   GET /api/print/queue
// @desc    Inspect active print queue for a kiosk (FIFO order)
router.get('/queue', async (req, res) => {
  try {
    await connectDB();
    const { kioskId } = req.query;
    const filter = { status: { $in: ['QUEUED', 'PROCESSING', 'PRINTING'] } };
    if (kioskId) filter.kioskId = kioskId;

    const jobs = await PrintJob.find(filter).sort({ createdAt: 1 }).limit(50);
    res.json({
      success: true,
      kioskId: kioskId || 'ALL',
      count: jobs.length,
      data: jobs
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// @route   GET /api/print/queue/next
// @desc    DESKTOP AGENT endpoint: Atomically claim next QUEUED job (FIFO) for a kiosk.
//          Returns job metadata + downloadable URL(s) from active storage provider.
router.get('/queue/next', verifyAgentKey, async (req, res) => {
  try {
    await connectDB();
    const { kioskId = 'EX-01', agentId = 'desktop-agent' } = req.query;

    const job = await PrintJob.findOneAndUpdate(
      { kioskId, status: 'QUEUED' },
      {
        $set: {
          status: 'PROCESSING',
          agentId: String(agentId).substring(0, 64),
          lockedAt: new Date()
        }
      },
      { sort: { createdAt: 1 }, new: true }
    );

    if (!job) {
      return res.json({ success: true, job: null, message: 'Queue is empty' });
    }

    const storage = getStorageProvider(job.storageProvider || 'cloudinary');
    const keys = job.storageKeys?.length > 0 ? job.storageKeys : [job.storageKey || job.cloudinaryPublicId].filter(Boolean);
    const urls = job.storageUrls?.length > 0 ? job.storageUrls : [job.storageUrl || job.cloudinaryUrl].filter(Boolean);

    const files = await Promise.all(
      keys.map(async (key, idx) => {
        const download = await storage.getDownloadUrl(key, urls[idx] || '');
        return {
          pageIndex: idx + 1,
          key,
          url: download.url,
          expiresInSeconds: download.expiresInSeconds
        };
      })
    );

    res.json({
      success: true,
      job: {
        jobId: job.jobId,
        kioskId: job.kioskId,
        sourceType: job.sourceType,
        fileName: job.fileName,
        fileType: job.fileType,
        totalPages: job.totalPages,
        pageRange: job.pageRange,
        pagesToPrintCount: job.pagesToPrintCount,
        isColor: job.isColor,
        isDuplex: job.isDuplex,
        copies: job.copies,
        rotation: job.rotation,
        filterMode: job.filterMode,
        fitMode: job.fitMode,
        watermarkText: job.watermarkText,
        storageProvider: job.storageProvider,
        files,
        status: job.status,
        lockedAt: job.lockedAt
      }
    });
  } catch (err) {
    console.error('[Ecopy Server Error] queue/next failed:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// @route   POST /api/print/job/:jobId/agent-status
// @desc    DESKTOP AGENT endpoint: Update print execution status (PRINTING | COMPLETED | FAILED_PAPER_JAM)
router.post('/job/:jobId/agent-status', verifyAgentKey, async (req, res) => {
  try {
    await connectDB();
    const { jobId } = req.params;
    const { status, reason = '' } = req.body || {};
    const allowedStatuses = ['PRINTING', 'COMPLETED', 'FAILED_PAPER_JAM'];

    if (!allowedStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        error: `Invalid agent status. Allowed: ${allowedStatuses.join(', ')}`
      });
    }

    const job = await PrintJob.findOne({ jobId });
    if (!job) {
      return res.status(404).json({ success: false, error: `Job ${jobId} not found` });
    }

    job.status = status;
    if (status === 'COMPLETED') {
      job.printedAt = new Date();
    }
    if (status === 'FAILED_PAPER_JAM') {
      job.failureReason = reason || 'Printer reported a hardware or paper jam error';
    }
    await job.save();

    res.json({ success: true, jobId: job.jobId, status: job.status, printedAt: job.printedAt });
  } catch (err) {
    console.error('[Ecopy Server Error] agent-status failed:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// @route   GET /api/print/job/:jobId
// @desc    Get single job status & live queue position (used by web ExecutionScreen polling)
router.get('/job/:jobId', async (req, res) => {
  try {
    await connectDB();
    const { jobId } = req.params;
    const job = await PrintJob.findOne({ jobId });
    if (!job) {
      return res.status(404).json({ success: false, error: 'Job not found' });
    }

    let liveQueuePosition = 0;
    if (job.status === 'QUEUED') {
      const ahead = await PrintJob.countDocuments({
        kioskId: job.kioskId,
        status: { $in: ['QUEUED', 'PROCESSING', 'PRINTING'] },
        createdAt: { $lt: job.createdAt }
      });
      liveQueuePosition = ahead + 1;
    }

    res.json({
      success: true,
      job: {
        ...job.toObject(),
        queuePosition: job.status === 'QUEUED' ? liveQueuePosition : job.queuePosition
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// @route   POST /api/print/job/:jobId/confirm-received
// @desc    When user confirms "YES" (Print Received): Purge file from storage provider, preserve MongoDB audit status
router.post('/job/:jobId/confirm-received', async (req, res) => {
  const { jobId } = req.params;
  try {
    await connectDB();
    const job = await PrintJob.findOne({ jobId });
    const targets = collectJobPurgeTargets(job, req.body || {});
    const storage = getStorageProvider(job?.storageProvider || 'cloudinary');

    console.log(`[Ecopy Server] Confirm Received: Purging ${targets.length} asset ref(s) from ${storage.name} for ${jobId}`);
    await storage.delete(targets, { resourceType: job?.cloudinaryResourceType || 'image' });

    if (job) {
      job.status = 'COLLECTED_PURGED';
      job.feedbackStatus = 'CONFIRMED_RECEIVED';
      job.isFilePurged = true;
      job.purgedAt = new Date();
      job.shreddedAt = new Date();
      job.filePreviewData = '';
      await job.save();
    }

    res.json({
      success: true,
      jobId,
      storageProvider: storage.name,
      status: job?.status || 'COLLECTED_PURGED',
      feedbackStatus: job?.feedbackStatus || 'CONFIRMED_RECEIVED',
      isFilePurged: true,
      message: `Entire PDF/Image permanently deleted from ${storage.name}. Database record preserved.`
    });
  } catch (err) {
    console.error('[Ecopy Server Error] confirm-received failed:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// @route   DELETE /api/print/job/:jobId
// @desc    Backwards-compatible delete endpoint
router.delete('/job/:jobId', async (req, res) => {
  const { jobId } = req.params;
  try {
    await connectDB();
    const job = await PrintJob.findOne({ jobId });
    const targets = collectJobPurgeTargets(job, req.body || {});
    const storage = getStorageProvider(job?.storageProvider || 'cloudinary');

    await storage.delete(targets, { resourceType: job?.cloudinaryResourceType || 'image' });

    if (job) {
      job.status = 'COLLECTED_PURGED';
      job.feedbackStatus = 'CONFIRMED_RECEIVED';
      job.isFilePurged = true;
      job.purgedAt = new Date();
      job.filePreviewData = '';
      await job.save();
    }

    res.json({
      success: true,
      jobId,
      message: `Full file purged from ${storage.name}. Database record status preserved.`
    });
  } catch (err) {
    console.error('[Ecopy Server Error] delete-job failed:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// @route   POST /api/print/job/:jobId/timeout-purge
// @desc    When 5-min confirmation timer expires: Purge file from storage provider, preserve MongoDB status
router.post('/job/:jobId/timeout-purge', async (req, res) => {
  const { jobId } = req.params;
  try {
    await connectDB();
    const job = await PrintJob.findOne({ jobId });
    const targets = collectJobPurgeTargets(job, req.body || {});
    const storage = getStorageProvider(job?.storageProvider || 'cloudinary');

    await storage.delete(targets, { resourceType: job?.cloudinaryResourceType || 'image' });

    if (job) {
      job.status = 'TIMEOUT_PURGED';
      job.feedbackStatus = 'TIMEOUT_NO_ACTION';
      job.isFilePurged = true;
      job.purgedAt = new Date();
      job.shreddedAt = new Date();
      job.filePreviewData = '';
      await job.save();
      console.log(`[Ecopy Server] 5-Min Timeout expired for ${jobId}. Assets purged from ${storage.name}.`);
    }

    res.json({
      success: true,
      jobId,
      status: 'TIMEOUT_PURGED',
      message: `Session timed out. File deleted from ${storage.name}. Database record preserved.`
    });
  } catch (err) {
    console.error('[Ecopy Server Error] timeout-purge failed:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// @route   POST /api/print/report-failed
// @desc    When user clicks "NO" (Print Not Received): Log failure, generate stable ticketId
router.post('/report-failed', async (req, res) => {
  const { jobId, reason = 'User reported printout not received' } = req.body;
  try {
    await connectDB();
    const ticketId = 'TKT-' + Math.random().toString(36).substring(2, 7).toUpperCase();
    const job = await PrintJob.findOne({ jobId });
    if (job) {
      job.status = 'FAILED_TEST_CASE';
      job.feedbackStatus = 'NOT_RECEIVED';
      job.paymentStatus = 'REFUNDED';
      job.failureReason = reason;
      if (!job.ticketId) job.ticketId = ticketId;
      await job.save();
    }

    const finalTicketId = job?.ticketId || ticketId;
    console.log(`[Ecopy Server] User reported NO for ${jobId}. Ticket: ${finalTicketId}`);

    res.json({
      success: true,
      jobId,
      ticketId: finalTicketId,
      status: 'FAILED_TEST_CASE',
      message: 'Failure recorded. Support ticket created and refund flag activated.',
      supportWhatsapp: `https://wa.me/919876543210?text=Printout%20Not%20Received%20Job%20${jobId}%20Ticket%20${finalTicketId}`
    });
  } catch (err) {
    console.error('[Ecopy Server Error] report-failed failed:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// @route   GET /api/print/jobs
// @desc    Get recent print jobs from MongoDB
router.get('/jobs', async (req, res) => {
  try {
    await connectDB();
    const jobs = await PrintJob.find().sort({ createdAt: -1 }).limit(20);
    res.json({ success: true, count: jobs.length, data: jobs });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
