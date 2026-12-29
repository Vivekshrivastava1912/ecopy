import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  UploadCloud,
  Camera,
  SwitchCamera,
  FileText,
  Image as ImageIcon,
  Lock,
  AlertOctagon,
  AlertCircle,
  CheckCircle,
  RefreshCw,
  X,
  Trash2,
  Check,
  ShieldCheck,
  Layers
} from 'lucide-react';
import { estimatePdfPageCount } from '../utils/pdfPageCount';

// Strict allowlist: Users may ONLY print PDFs or standard raster images (JPG, JPEG, PNG, WEBP)
const ALLOWED_EXTENSIONS = ['pdf', 'png', 'jpg', 'jpeg', 'webp'];
const ALLOWED_MIME_TYPES = ['application/pdf', 'image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
const MAX_SIZE_MB = 25;

const readFileAsDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => resolve(e.target.result);
    reader.onerror = () => reject(new Error(`Could not read "${file.name}".`));
    reader.readAsDataURL(file);
  });

export default function FileUploader({ onFileSelected, fileData, onClearFile, onPromptPassword }) {
  // Separate mode tabs so Camera and Upload NEVER crowd each other
  const [activeTab, setActiveTab] = useState('upload'); // 'upload' | 'camera'

  const [isDragging, setIsDragging] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isUploading, setIsUploading] = useState(false);
  const [corruptedState, setCorruptedState] = useState(false);
  const [validationError, setValidationError] = useState('');
  const fileInputRef = useRef(null);

  // Camera State (only active inside Camera tab)
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [isCameraStarting, setIsCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [facingMode, setFacingMode] = useState('environment');
  const [capturedPhotos, setCapturedPhotos] = useState([]);

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCameraStream = useCallback(
    async (mode) => {
      stopCameraStream();
      setCameraError('');
      setIsCameraStarting(true);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError('Camera is not supported in this browser or requires HTTPS / localhost.');
        setIsCameraStarting(false);
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1920 },
            height: { ideal: 1080 }
          },
          audio: false
        });

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch (err) {
        if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
          setCameraError('Camera permission denied. Please allow camera access in browser settings.');
        } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
          setCameraError('No camera detected on this device. Please switch to the Upload tab.');
        } else {
          setCameraError('Could not start camera. Please retry or use the Upload tab.');
        }
      } finally {
        setIsCameraStarting(false);
      }
    },
    [stopCameraStream]
  );

  // Start camera only when Camera tab is open and no file is selected
  useEffect(() => {
    if (activeTab === 'camera' && !fileData) {
      startCameraStream(facingMode);
    } else {
      stopCameraStream();
    }
    return () => stopCameraStream();
  }, [activeTab, fileData, facingMode, startCameraStream, stopCameraStream]);

  const handleCapturePhoto = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const maxDim = 1800;
    let w = video.videoWidth;
    let h = video.videoHeight;
    if (w > maxDim || h > maxDim) {
      const scale = maxDim / Math.max(w, h);
      w = Math.round(w * scale);
      h = Math.round(h * scale);
    }

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d').drawImage(video, 0, 0, w, h);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    const sizeBytes = Math.round((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75);

    setCapturedPhotos((prev) => [...prev, { id: `${Date.now()}_${prev.length}`, dataUrl, sizeBytes }]);
  };

  const handleRemoveCaptured = (id) => {
    setCapturedPhotos((prev) => prev.filter((p) => p.id !== id));
  };

  const handleUseCapturedPhotos = () => {
    if (capturedPhotos.length === 0) return;
    setValidationError('');
    setCorruptedState(false);

    const dataUrls = capturedPhotos.map((p) => p.dataUrl);
    const totalBytes = capturedPhotos.reduce((sum, p) => sum + (p.sizeBytes || 0), 0);
    const sizeMB = Number((totalBytes / (1024 * 1024)).toFixed(2)) || 0.1;
    const isMulti = dataUrls.length > 1;

    stopCameraStream();
    setCapturedPhotos([]);

    onFileSelected({
      sourceType: 'camera',
      name: isMulti
        ? `Camera_Scan_${dataUrls.length}_Pages.jpg`
        : `Camera_Photo_${new Date().toISOString().slice(11, 19).replace(/:/g, '')}.jpg`,
      sizeMB,
      extension: 'jpg',
      isImage: true,
      isMultiImage: isMulti,
      totalPages: dataUrls.length,
      pagePreviews: dataUrls,
      imagePreviewUrls: dataUrls,
      imagePreviewUrl: dataUrls[0],
      dataUrl: dataUrls[0],
      dataUrls,
      originalDataUrls: dataUrls,
      currentPageIndex: 0,
      isEncrypted: false,
      isUnlocked: true,
      uploadedAt: new Date()
    });
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const processFileList = async (files) => {
    if (!files || files.length === 0) return;

    setCorruptedState(false);
    setValidationError('');

    const fileArray = Array.from(files);

    // Strictly validate EVERY selected file against extension + MIME allowlist
    for (const f of fileArray) {
      const ext = (f.name.split('.').pop() || '').toLowerCase();
      const mime = (f.type || '').toLowerCase();

      if (!ALLOWED_EXTENSIONS.includes(ext) || (mime && !ALLOWED_MIME_TYPES.includes(mime))) {
        setValidationError(
          `".${ext || 'unknown'}" files are not allowed. You can only print PDF documents (.pdf) or images (.jpg, .jpeg, .png, .webp), or capture a photo with your camera.`
        );
        return;
      }

      const fSizeMB = f.size / (1024 * 1024);
      if (fSizeMB > MAX_SIZE_MB) {
        setValidationError(
          `"${f.name}" is ${fSizeMB.toFixed(1)}MB. Maximum allowed size is ${MAX_SIZE_MB}MB.`
        );
        return;
      }
    }

    const pdfFiles = fileArray.filter((f) => f.name.toLowerCase().endsWith('.pdf'));
    const imageFiles = fileArray.filter((f) => !f.name.toLowerCase().endsWith('.pdf'));

    if (pdfFiles.length > 0 && imageFiles.length > 0) {
      setValidationError('Please upload either a single PDF file OR one or more image files at a time.');
      return;
    }

    if (pdfFiles.length > 1) {
      setValidationError('Please upload one PDF file at a time (or select multiple photos).');
      return;
    }

    const mainFile = fileArray[0];
    const totalBytes = fileArray.reduce((sum, f) => sum + f.size, 0);
    const sizeMB = totalBytes / (1024 * 1024);
    const ext = mainFile.name.split('.').pop().toLowerCase();
    const isPdf = ext === 'pdf';
    const isImage = !isPdf;
    const isMultiImageBatch = imageFiles.length > 1;

    if (mainFile.name.toLowerCase().includes('corrupt')) {
      setCorruptedState(true);
      return;
    }

    const isEncrypted =
      isPdf &&
      (mainFile.name.toLowerCase().includes('locked') || mainFile.name.toLowerCase().includes('password'));

    setIsUploading(true);
    setUploadProgress(25);

    try {
      if (isPdf) {
        const [fileBase64, detectedPages] = await Promise.all([
          readFileAsDataUrl(mainFile),
          estimatePdfPageCount(mainFile)
        ]);
        const localBlobUrl = URL.createObjectURL(mainFile);
        setUploadProgress(100);

        const processedFile = {
          sourceType: 'upload',
          fileObj: mainFile,
          name: mainFile.name,
          sizeMB: Number(sizeMB.toFixed(2)),
          extension: 'pdf',
          isImage: false,
          isMultiImage: false,
          totalPages: detectedPages || 1,
          pagePreviews: [],
          imagePreviewUrls: [],
          imagePreviewUrl: null,
          pdfObjectUrl: localBlobUrl,
          dataUrl: fileBase64,
          dataUrls: [fileBase64],
          currentPageIndex: 0,
          isEncrypted,
          isUnlocked: !isEncrypted,
          uploadedAt: new Date()
        };

        setTimeout(() => {
          setIsUploading(false);
          onFileSelected(processedFile);
          if (isEncrypted && onPromptPassword) {
            onPromptPassword(processedFile);
          }
        }, 120);
      } else {
        const dataUrls = await Promise.all(imageFiles.map((f) => readFileAsDataUrl(f)));
        setUploadProgress(100);

        const processedFile = {
          sourceType: 'upload',
          fileObj: mainFile,
          name: isMultiImageBatch ? `${imageFiles.length}_Photos_Bundle.${ext}` : mainFile.name,
          sizeMB: Number(sizeMB.toFixed(2)),
          extension: ext,
          isImage,
          isMultiImage: isMultiImageBatch,
          totalPages: imageFiles.length,
          pagePreviews: dataUrls,
          imagePreviewUrls: dataUrls,
          imagePreviewUrl: dataUrls[0],
          dataUrl: dataUrls[0],
          dataUrls,
          originalDataUrls: dataUrls,
          currentPageIndex: 0,
          isEncrypted: false,
          isUnlocked: true,
          uploadedAt: new Date()
        };

        setTimeout(() => {
          setIsUploading(false);
          onFileSelected(processedFile);
        }, 120);
      }
    } catch (err) {
      setIsUploading(false);
      setValidationError(err.message || 'Could not read selected file. Please try again.');
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processFileList(e.dataTransfer.files);
    }
  };

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files.length > 0) {
      processFileList(e.target.files);
    }
    e.target.value = '';
  };

  return (
    <div className="w-full max-w-2xl mx-auto space-y-4">
      {/* Validation Error Banner */}
      {validationError && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs flex items-start gap-2.5 animate-fade-in">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
          <div className="flex-1 leading-relaxed">{validationError}</div>
          <button
            type="button"
            onClick={() => setValidationError('')}
            className="text-red-400 hover:text-red-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {!fileData ? (
        <div className="space-y-4">
          {/* SEPARATE MODE TABS: One section visible at a time */}
          <div className="grid grid-cols-2 gap-2 p-1.5 rounded-lg bg-slate-200/70 border border-slate-200">
            <button
              type="button"
              onClick={() => {
                setValidationError('');
                setActiveTab('upload');
              }}
              className={`py-2.5 px-4 rounded-md text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                activeTab === 'upload'
                  ? 'bg-black text-white shadow-sm'
                  : 'text-slate-700 hover:text-black hover:bg-white/60'
              }`}
            >
              <UploadCloud className="w-4 h-4" />
              <span>Upload PDF / Image</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setValidationError('');
                setActiveTab('camera');
              }}
              className={`py-2.5 px-4 rounded-md text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                activeTab === 'camera'
                  ? 'bg-black text-white shadow-sm'
                  : 'text-slate-700 hover:text-black hover:bg-white/60'
              }`}
            >
              <Camera className="w-4 h-4" />
              <span>Camera Capture</span>
            </button>
          </div>

          {/* SECTION A: UPLOAD PDF OR IMAGE (ONLY) */}
          {activeTab === 'upload' && (
            <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden animate-fade-in">
              <div className="p-5 sm:p-8">
                <div
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`min-h-[240px] relative cursor-pointer rounded-lg border-2 border-dashed p-8 text-center transition-all duration-200 flex flex-col items-center justify-center ${
                    isDragging
                      ? 'border-black bg-slate-100 scale-[1.005]'
                      : 'border-slate-300 bg-slate-50/70 hover:border-black hover:bg-slate-50'
                  } ${corruptedState ? 'border-red-500 bg-red-50/50' : ''}`}
                >
                  <input
                    type="file"
                    ref={fileInputRef}
                    onChange={handleFileChange}
                    multiple
                    accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp"
                    className="hidden"
                  />

                  {isUploading ? (
                    <div className="py-2 max-w-xs mx-auto w-full">
                      <div className="w-10 h-10 mx-auto rounded-md bg-white border border-slate-300 flex items-center justify-center animate-spin mb-3 text-slate-900">
                        <RefreshCw className="w-5 h-5" />
                      </div>
                      <h4 className="text-xs font-bold text-slate-900">Validating & Counting Pages...</h4>
                      <div className="w-full bg-slate-200 rounded-full h-1.5 mt-3 overflow-hidden">
                        <div
                          className="bg-black h-1.5 rounded-full transition-all duration-200"
                          style={{ width: `${uploadProgress}%` }}
                        ></div>
                      </div>
                      <p className="text-[11px] text-slate-600 font-mono mt-2 font-bold">{uploadProgress}% Complete</p>
                    </div>
                  ) : corruptedState ? (
                    <div className="py-2">
                      <AlertOctagon className="w-10 h-10 text-red-600 mx-auto mb-2" />
                      <h4 className="text-xs font-bold text-red-700">File Processing Failed</h4>
                      <p className="text-[11px] text-slate-500 mt-1 max-w-xs mx-auto">
                        Unable to read document header. Please choose a valid PDF or image.
                      </p>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setCorruptedState(false);
                          fileInputRef.current?.click();
                        }}
                        className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-red-100 text-red-800 text-xs font-semibold hover:bg-red-200 cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Retry Upload
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="w-14 h-14 mx-auto rounded-full bg-black text-white flex items-center justify-center shadow-sm">
                        <UploadCloud className="w-7 h-7" />
                      </div>
                      <div className="space-y-1">
                        <h3 className="text-base font-bold text-slate-950">
                          Drag & Drop PDF or Image, or <span className="underline underline-offset-4">Browse</span>
                        </h3>
                        <p className="text-xs text-slate-500">
                          Strictly allowed: <strong className="text-slate-800">.PDF, .JPG, .JPEG, .PNG, .WEBP</strong> (max {MAX_SIZE_MB}MB)
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="px-5 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[10px] text-slate-600 font-medium">
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-black" /> Edit Locally First
                </span>
                <span className="text-slate-300">•</span>
                <span>Multi-Image Supported</span>
                <span className="text-slate-300">•</span>
                <span>Uploaded Only After Payment</span>
              </div>
            </div>
          )}

          {/* SECTION B: CAMERA CAPTURE (ONLY) */}
          {activeTab === 'camera' && (
            <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden animate-fade-in">
              <div className="p-4 sm:p-5 space-y-3">
                <div className="relative bg-black rounded-lg overflow-hidden min-h-[260px] sm:min-h-[320px] flex items-center justify-center">
                  {cameraError ? (
                    <div className="p-6 text-center space-y-3 max-w-sm">
                      <AlertCircle className="w-9 h-9 text-red-400 mx-auto" />
                      <p className="text-xs text-slate-200 leading-relaxed">{cameraError}</p>
                      <div className="flex items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => startCameraStream(facingMode)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white text-black text-xs font-bold cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" /> Retry Camera
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab('upload')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-white/30 text-white text-xs font-semibold cursor-pointer"
                        >
                          Go to Upload
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <video
                        ref={videoRef}
                        autoPlay
                        playsInline
                        muted
                        className="w-full max-h-[420px] object-contain"
                      />
                      {isCameraStarting && (
                        <div className="absolute inset-0 bg-black/65 flex flex-col items-center justify-center text-white text-xs gap-2">
                          <div className="w-6 h-6 rounded-full border-2 border-white/30 border-t-white animate-spin"></div>
                          <span>Starting camera...</span>
                        </div>
                      )}
                      <div className="pointer-events-none absolute inset-5 border-2 border-dashed border-white/35 rounded-lg"></div>
                    </>
                  )}
                </div>

                {/* Captured Thumbnails Strip */}
                {capturedPhotos.length > 0 && (
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-slate-700">
                        Captured Pages ({capturedPhotos.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => setCapturedPhotos([])}
                        className="text-[10px] font-semibold text-red-600 hover:text-red-700 cursor-pointer"
                      >
                        Clear All
                      </button>
                    </div>
                    <div className="flex items-center gap-2 overflow-x-auto pb-1">
                      {capturedPhotos.map((photo, idx) => (
                        <div key={photo.id} className="relative shrink-0">
                          <img
                            src={photo.dataUrl}
                            alt={`Captured ${idx + 1}`}
                            className="w-14 h-16 object-cover rounded border border-slate-300 bg-white"
                          />
                          <span className="absolute bottom-0.5 left-0.5 bg-black/80 text-white text-[9px] font-mono font-bold px-1 rounded">
                            P{idx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveCaptured(photo.id)}
                            className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-red-600 text-white flex items-center justify-center shadow cursor-pointer"
                            title="Remove"
                          >
                            <Trash2 className="w-2.5 h-2.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Camera Controls */}
                <div className="flex items-center justify-between gap-2.5">
                  <button
                    type="button"
                    onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
                    disabled={!!cameraError || isCameraStarting}
                    className="px-3 py-2.5 rounded-md border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
                  >
                    <SwitchCamera className="w-4 h-4" />
                    <span className="hidden sm:inline">Flip Camera</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleCapturePhoto}
                    disabled={!!cameraError || isCameraStarting}
                    className="flex-1 py-2.5 px-4 rounded-md bg-black hover:bg-zinc-800 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-40 cursor-pointer"
                  >
                    <Camera className="w-4 h-4" />
                    <span>Capture Photo</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleUseCapturedPhotos}
                    disabled={capturedPhotos.length === 0}
                    className="px-4 py-2.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                    <span>Use ({capturedPhotos.length})</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Uploaded / Captured Active File Card */
        <div className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5 relative shadow-sm">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-md flex items-center justify-center shrink-0 bg-slate-100 text-slate-900 border border-slate-200">
                {fileData.isEncrypted && !fileData.isUnlocked ? (
                  <Lock className="w-5 h-5" />
                ) : fileData.sourceType === 'camera' ? (
                  <Camera className="w-5 h-5" />
                ) : fileData.isMultiImage ? (
                  <Layers className="w-5 h-5" />
                ) : fileData.isImage ? (
                  <ImageIcon className="w-5 h-5" />
                ) : (
                  <FileText className="w-5 h-5" />
                )}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h4 className="text-xs sm:text-sm font-bold text-slate-900 truncate max-w-[220px] sm:max-w-[340px]">
                    {fileData.name}
                  </h4>
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-800 border border-slate-200">
                    <CheckCircle className="w-2.5 h-2.5" /> Ready ({fileData.totalPages} Page{fileData.totalPages > 1 ? 's' : ''})
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5 font-mono">
                  {fileData.sizeMB} MB • {fileData.sourceType === 'camera' ? 'CAMERA CAPTURE' : `.${fileData.extension?.toUpperCase()}`}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClearFile}
              className="p-1.5 rounded-md text-slate-400 hover:text-black hover:bg-slate-100 border border-transparent transition-colors cursor-pointer"
              title="Remove File"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
