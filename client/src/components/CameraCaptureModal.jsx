import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Camera, SwitchCamera, X, Trash2, Check, AlertCircle, RefreshCw } from 'lucide-react';

export default function CameraCaptureModal({ isOpen, onClose, onCaptureComplete }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  const [facingMode, setFacingMode] = useState('environment'); // 'environment' (back) or 'user' (front)
  const [photos, setPhotos] = useState([]); // Array of { id, dataUrl, sizeBytes }
  const [cameraError, setCameraError] = useState('');
  const [isStarting, setIsStarting] = useState(false);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(async (mode) => {
    stopStream();
    setCameraError('');
    setIsStarting(true);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Camera is not supported in this browser or requires HTTPS / localhost.');
      setIsStarting(false);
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
      console.warn('Camera access error:', err);
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        setCameraError('Camera permission denied. Please allow camera access in browser settings and retry.');
      } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        setCameraError('No camera device detected on this device. Please use the PDF/Image upload option.');
      } else {
        setCameraError('Could not start camera. Please check permissions or use the upload option.');
      }
    } finally {
      setIsStarting(false);
    }
  }, [stopStream]);

  useEffect(() => {
    if (isOpen) {
      setPhotos([]);
      startCamera(facingMode);
    } else {
      stopStream();
    }
    return () => stopStream();
  }, [isOpen, facingMode, startCamera, stopStream]);

  if (!isOpen) return null;

  const handleCapture = () => {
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
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, w, h);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    const approxBytes = Math.round((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75);

    setPhotos((prev) => [
      ...prev,
      {
        id: `${Date.now()}_${prev.length}`,
        dataUrl,
        sizeBytes: approxBytes
      }
    ]);
  };

  const handleRemovePhoto = (id) => {
    setPhotos((prev) => prev.filter((p) => p.id !== id));
  };

  const handleFlipCamera = () => {
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
  };

  const handleConfirm = () => {
    if (photos.length === 0) return;
    stopStream();
    onCaptureComplete(photos);
    onClose();
  };

  const handleClose = () => {
    stopStream();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-fade-in">
      <div className="max-w-2xl w-full bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-md bg-black text-white flex items-center justify-center">
              <Camera className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-950">Capture Document Photo</h3>
              <p className="text-[11px] text-slate-500">Take one or multiple photos to print as pages</p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            className="p-1.5 rounded-md text-slate-500 hover:text-black hover:bg-slate-200 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Camera Viewport */}
        <div className="relative bg-black flex-1 min-h-[260px] sm:min-h-[340px] flex items-center justify-center overflow-hidden">
          {cameraError ? (
            <div className="p-6 text-center space-y-3 max-w-sm">
              <div className="w-11 h-11 mx-auto rounded-full bg-red-500/20 text-red-400 flex items-center justify-center">
                <AlertCircle className="w-6 h-6" />
              </div>
              <p className="text-xs text-slate-200 leading-relaxed">{cameraError}</p>
              <button
                type="button"
                onClick={() => startCamera(facingMode)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white text-black text-xs font-bold hover:bg-slate-100 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Retry Camera
              </button>
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full max-h-[50vh] object-contain"
              />
              {isStarting && (
                <div className="absolute inset-0 bg-black/60 flex flex-col items-center justify-center text-white gap-2">
                  <div className="w-6 h-6 rounded-full border-2 border-white/30 border-t-white animate-spin"></div>
                  <span className="text-xs font-medium">Starting camera...</span>
                </div>
              )}

              {/* Subtle Document Framing Guide */}
              <div className="pointer-events-none absolute inset-4 sm:inset-6 border-2 border-dashed border-white/35 rounded-lg"></div>
            </>
          )}
        </div>

        {/* Captured Thumbnails Strip */}
        {photos.length > 0 && (
          <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-bold text-slate-700">
                Captured Pages ({photos.length})
              </span>
              <button
                type="button"
                onClick={() => setPhotos([])}
                className="text-[10px] font-semibold text-red-600 hover:text-red-700 cursor-pointer"
              >
                Clear All
              </button>
            </div>
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {photos.map((photo, idx) => (
                <div key={photo.id} className="relative shrink-0 group">
                  <img
                    src={photo.dataUrl}
                    alt={`Capture ${idx + 1}`}
                    className="w-14 h-18 object-cover rounded border border-slate-300 bg-white"
                  />
                  <span className="absolute bottom-0.5 left-0.5 bg-black/80 text-white text-[9px] font-mono font-bold px-1 rounded">
                    P{idx + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemovePhoto(photo.id)}
                    className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-red-600 text-white flex items-center justify-center shadow hover:bg-red-700 cursor-pointer"
                    title="Remove photo"
                  >
                    <Trash2 className="w-2.5 h-2.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Controls Footer */}
        <div className="px-4 sm:px-5 py-3.5 border-t border-slate-200 bg-white flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleFlipCamera}
            disabled={!!cameraError || isStarting}
            className="px-3 py-2 rounded-md border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
          >
            <SwitchCamera className="w-4 h-4" />
            <span className="hidden sm:inline">Flip Camera</span>
          </button>

          <button
            type="button"
            onClick={handleCapture}
            disabled={!!cameraError || isStarting}
            className="px-5 py-2.5 rounded-full bg-black hover:bg-zinc-800 text-white text-xs font-bold flex items-center gap-2 shadow-sm disabled:opacity-40 cursor-pointer"
          >
            <Camera className="w-4 h-4" />
            <span>Capture Photo</span>
          </button>

          <button
            type="button"
            onClick={handleConfirm}
            disabled={photos.length === 0}
            className="px-4 py-2 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed cursor-pointer transition-colors"
          >
            <Check className="w-4 h-4" />
            <span>Use ({photos.length})</span>
          </button>
        </div>
      </div>
    </div>
  );
}
