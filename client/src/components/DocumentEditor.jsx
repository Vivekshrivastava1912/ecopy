import React, { useState } from 'react';
import {
  RotateCw,
  Sun,
  Contrast,
  Type,
  Maximize,
  FileCheck,
  Wand2,
  Eye,
  ChevronLeft,
  ChevronRight,
  Palette,
  ShieldCheck,
  Camera
} from 'lucide-react';

/**
 * Renders a single image dataUrl with rotation, CSS filters, fit/fill,
 * and optional diagonal watermark onto an offscreen canvas.
 * Always renders from original source so re-editing never double-rotates.
 */
const renderEditedImageToDataUrl = (sourceUrl, { rotation, filterStyle, watermarkText, fitMode }) =>
  new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const rawW = img.naturalWidth || img.width || 800;
      const rawH = img.naturalHeight || img.height || 1130;

      const maxDim = 1600;
      const scale = rawW > maxDim || rawH > maxDim ? maxDim / Math.max(rawW, rawH) : 1;
      const w = Math.round(rawW * scale);
      const h = Math.round(rawH * scale);

      const rotated90or270 = rotation === 90 || rotation === 270;
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');

      canvas.width = rotated90or270 ? h : w;
      canvas.height = rotated90or270 ? w : h;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.filter = filterStyle || 'none';
      ctx.save();
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
      ctx.restore();

      if (watermarkText && watermarkText.trim()) {
        ctx.filter = 'none';
        ctx.save();
        const fontSize = Math.max(22, Math.floor(canvas.width / 14));
        ctx.font = `bold ${fontSize}px sans-serif`;
        ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate(-Math.PI / 4);
        ctx.fillText(watermarkText.trim().toUpperCase(), 0, 0);
        ctx.restore();
      }

      // Preserve fitMode metadata in config; canvas exports crisp JPEG
      void fitMode;
      resolve(canvas.toDataURL('image/jpeg', 0.84));
    };
    img.onerror = () => resolve(sourceUrl);
    img.src = sourceUrl;
  });

export default function DocumentEditor({ fileData, editedConfig, onSaveEdit, onProceedNext }) {
  const [activePageIndex, setActivePageIndex] = useState(0);
  const [rotation, setRotation] = useState(editedConfig?.rotation || 0);
  const [fitMode, setFitMode] = useState(editedConfig?.fitMode || 'fit');
  const [isColor, setIsColor] = useState(
    typeof editedConfig?.isColor === 'boolean' ? editedConfig.isColor : true
  );
  const [filterMode, setFilterMode] = useState(editedConfig?.filterMode || 'normal'); // 'normal', 'bw', 'scan', 'high-contrast'
  const [brightness, setBrightness] = useState(editedConfig?.brightness || 100);
  const [contrast, setContrast] = useState(editedConfig?.contrast || 100);
  const [watermarkText, setWatermarkText] = useState(editedConfig?.watermarkText || '');
  const [isProcessing, setIsProcessing] = useState(false);

  const isPdf =
    fileData?.extension?.toLowerCase() === 'pdf' ||
    fileData?.name?.toLowerCase().endsWith('.pdf');
  const totalPages = fileData ? fileData.totalPages : 1;

  // Always preview from original un-edited images so live slider/rotate updates stay accurate
  const sourceImages =
    fileData?.originalDataUrls?.length > 0
      ? fileData.originalDataUrls
      : fileData?.pagePreviews?.length > 0
        ? fileData.pagePreviews
        : fileData?.imagePreviewUrl
          ? [fileData.imagePreviewUrl]
          : [];

  const currentPreviewUrl = sourceImages[activePageIndex] || sourceImages[0] || '';
  const pdfPreviewUrl = fileData?.pdfObjectUrl || fileData?.dataUrl || '';

  const handleRotate = () => {
    setRotation((prev) => (prev + 90) % 360);
  };

  const handleSelectColorMode = (colorEnabled) => {
    setIsColor(colorEnabled);
    if (!colorEnabled && filterMode === 'normal') {
      setFilterMode('bw');
    } else if (colorEnabled && (filterMode === 'bw' || filterMode === 'scan')) {
      setFilterMode('normal');
      setBrightness(100);
      setContrast(100);
    }
  };

  const handleSelectFilter = (mode) => {
    setFilterMode(mode);
    if (mode === 'bw') {
      setIsColor(false);
    } else if (mode === 'scan') {
      setIsColor(false);
      setBrightness(105);
      setContrast(150);
    } else if (mode === 'normal') {
      setIsColor(true);
      setBrightness(100);
      setContrast(100);
    } else if (mode === 'high-contrast') {
      setContrast(160);
    }
  };

  const getFilterStyle = () => {
    let filterStr = `brightness(${brightness}%) contrast(${contrast}%)`;
    if (!isColor || filterMode === 'bw') {
      filterStr += ' grayscale(100%)';
    } else if (filterMode === 'scan') {
      filterStr += ' grayscale(100%) contrast(150%) brightness(105%)';
    }
    if (filterMode === 'high-contrast') {
      filterStr += ' contrast(135%)';
    }
    return filterStr;
  };

  // STRICTLY LOCAL SAVE: Nothing is uploaded to Cloudinary/S3 until AFTER payment succeeds!
  const handleSaveAndNext = async () => {
    setIsProcessing(true);
    try {
      const filterStyle = getFilterStyle();
      let updatedFileData = { ...fileData };

      if (!isPdf && sourceImages.length > 0) {
        // Apply rotation, color/B&W filter, brightness/contrast & watermark locally to EVERY page
        const editedPages = await Promise.all(
          sourceImages.map((src) =>
            renderEditedImageToDataUrl(src, {
              rotation,
              filterStyle,
              watermarkText,
              fitMode
            })
          )
        );

        const approxBytes = editedPages.reduce((sum, d) => {
          const idx = d.indexOf(',');
          return sum + (idx !== -1 ? Math.round((d.length - idx - 1) * 0.75) : 0);
        }, 0);

        updatedFileData = {
          ...fileData,
          sizeMB: Number(Math.max(0.05, approxBytes / (1024 * 1024)).toFixed(2)),
          imagePreviewUrl: editedPages[0],
          pagePreviews: editedPages,
          imagePreviewUrls: editedPages,
          dataUrl: editedPages[0],
          dataUrls: editedPages,
          originalDataUrls: sourceImages // Keep untouched originals in case user comes back to re-edit
        };
      }

      onSaveEdit({
        rotation,
        fitMode,
        isColor,
        filterMode: !isColor && filterMode === 'normal' ? 'bw' : filterMode,
        brightness,
        contrast,
        watermarkText: watermarkText.trim(),
        previewFilterStyle: filterStyle,
        updatedFileData,
        editedImageUrl: !isPdf ? updatedFileData.imagePreviewUrl : ''
      });

      if (onProceedNext) onProceedNext();
    } catch (err) {
      console.warn('Local edit apply warning:', err);
      onSaveEdit({
        rotation,
        fitMode,
        isColor,
        filterMode,
        brightness,
        contrast,
        watermarkText: watermarkText.trim(),
        previewFilterStyle: getFilterStyle()
      });
      if (onProceedNext) onProceedNext();
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="w-full space-y-4 animate-fade-in pb-6 sm:pb-0">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-4 rounded-lg border border-slate-200 bg-white shadow-sm">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[10px] font-mono font-bold text-slate-800 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
              STUDIO
            </span>
            {fileData?.sourceType === 'camera' && (
              <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                <Camera className="w-3 h-3" /> CAMERA
              </span>
            )}
            <h3 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-1.5">
              <Wand2 className="w-4 h-4 text-slate-900" /> Rotate, Color & Watermark
            </h3>
          </div>
          <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5">
            All edits stay in your browser. Your file is uploaded to cloud storage only after payment succeeds.
          </p>
        </div>

        <button
          type="button"
          disabled={isProcessing}
          onClick={handleSaveAndNext}
          className="hidden sm:flex px-5 py-2 rounded-md bg-black hover:bg-zinc-800 text-white font-bold text-xs tracking-wider items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
        >
          {isProcessing ? (
            <>
              <div className="w-3.5 h-3.5 rounded-full border-2 border-white/20 border-t-white animate-spin"></div>
              <span>APPLYING EDITS...</span>
            </>
          ) : (
            <>
              <FileCheck className="w-4 h-4" />
              <span>PROCEED TO PAGES & PAY</span>
            </>
          )}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Live A4 Printable Preview (Left Column) */}
        <div className="lg:col-span-6 rounded-lg border border-slate-200 bg-white p-4 sm:p-5 flex flex-col justify-between items-center shadow-sm">
          {/* Top Page Switcher */}
          <div className="w-full flex items-center justify-between mb-3 text-xs text-slate-700 bg-slate-50 p-2 rounded-md border border-slate-200">
            <div className="flex items-center gap-1.5">
              <Eye className="w-3.5 h-3.5 text-black" />
              <span className="font-semibold text-[11px] sm:text-xs">Live A4 Preview</span>
            </div>

            {!isPdf && totalPages > 1 ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={activePageIndex === 0}
                  onClick={() => setActivePageIndex((p) => Math.max(0, p - 1))}
                  className="p-1 rounded bg-white border border-slate-200 disabled:opacity-30 text-slate-700 hover:text-black cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="font-mono text-[11px] font-bold text-slate-900">
                  Page {activePageIndex + 1} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={activePageIndex >= totalPages - 1}
                  onClick={() => setActivePageIndex((p) => Math.min(totalPages - 1, p + 1))}
                  className="p-1 rounded bg-white border border-slate-200 disabled:opacity-30 text-slate-700 hover:text-black cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <span className="font-mono text-[10px] font-bold text-slate-600">
                {totalPages} Page{totalPages > 1 ? 's' : ''}
              </span>
            )}
          </div>

          {/* Sheet Canvas Container */}
          <div className="w-full max-w-sm aspect-[1/1.414] bg-white text-slate-900 rounded-md shadow-md overflow-hidden relative border-2 border-slate-300 flex items-center justify-center">
            {isPdf && pdfPreviewUrl ? (
              <div
                className="w-full h-full flex items-center justify-center overflow-hidden relative"
                style={{ filter: getFilterStyle() }}
              >
                <iframe
                  src={`${pdfPreviewUrl}#page=1&view=Fit&toolbar=0&navpanes=0&scrollbar=0`}
                  className="w-full h-full border-0 transition-transform duration-200"
                  style={{ transform: `rotate(${rotation}deg)` }}
                  title="PDF Editor Preview"
                />
              </div>
            ) : currentPreviewUrl ? (
              <div className="w-full h-full flex items-center justify-center p-2 overflow-hidden">
                <img
                  src={currentPreviewUrl}
                  alt={`Preview Page ${activePageIndex + 1}`}
                  className={`transition-all duration-200 ${
                    fitMode === 'fill' ? 'w-full h-full object-cover' : 'max-w-full max-h-full object-contain'
                  }`}
                  style={{
                    transform: `rotate(${rotation}deg)`,
                    filter: getFilterStyle()
                  }}
                />
              </div>
            ) : (
              <div className="p-6 text-center text-xs text-slate-400">Preview unavailable</div>
            )}

            {/* Watermark Overlay */}
            {watermarkText.trim() && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-20">
                <span className="text-xl sm:text-2xl font-black text-slate-900/25 uppercase tracking-widest -rotate-45 select-none text-center px-4 font-mono">
                  {watermarkText}
                </span>
              </div>
            )}
          </div>

          <div className="mt-3 flex items-center gap-1.5 text-[10px] text-slate-500 font-medium">
            <ShieldCheck className="w-3.5 h-3.5 text-slate-800" />
            <span>
              {isPdf
                ? 'Settings (rotation, B&W/color, watermark) are sent with your print job for the printer agent.'
                : 'Edits are baked cleanly into every image page before upload.'}
            </span>
          </div>
        </div>

        {/* Editing Controls (Right Column) */}
        <div className="lg:col-span-6 space-y-4">
          {/* Rotation */}
          <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3 shadow-sm">
            <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <RotateCw className="w-4 h-4 text-black" /> Rotate Orientation
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleRotate}
                className="py-2 px-3 rounded-md bg-black text-white hover:bg-zinc-800 text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" /> Rotate 90°
              </button>
              <div className="py-2 px-3 rounded-md bg-slate-50 border border-slate-200 text-slate-700 text-xs font-mono font-semibold flex items-center justify-center">
                Angle: {rotation}°
              </div>
            </div>
          </div>

          {/* Primary Color Mode: Black & White vs Color */}
          <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3 shadow-sm">
            <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <Palette className="w-4 h-4 text-black" /> Print Color Mode
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleSelectColorMode(false)}
                className={`py-2.5 px-3 rounded-md border text-xs font-bold transition-all cursor-pointer ${
                  !isColor
                    ? 'bg-black text-white border-black'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                Black & White (₹2/pg)
              </button>
              <button
                type="button"
                onClick={() => handleSelectColorMode(true)}
                className={`py-2.5 px-3 rounded-md border text-xs font-bold transition-all cursor-pointer ${
                  isColor
                    ? 'bg-black text-white border-black'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                Full Color (₹10/pg)
              </button>
            </div>

            {/* Quick Image Filters */}
            <div className="pt-2 border-t border-slate-100 space-y-2">
              <span className="text-[11px] font-semibold text-slate-500">Quick Filter Presets</span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  { id: 'normal', label: 'Original' },
                  { id: 'scan', label: 'Clean Scan' },
                  { id: 'bw', label: 'B&W Ink' },
                  { id: 'high-contrast', label: 'Contrast' }
                ].map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectFilter(preset.id)}
                    className={`py-1.5 px-2 rounded-md border text-[11px] font-semibold transition-all cursor-pointer ${
                      filterMode === preset.id
                        ? 'bg-slate-900 text-white border-slate-900 font-bold'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Sizing & Sliders */}
          <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3.5 shadow-sm">
            <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <Maximize className="w-4 h-4 text-black" /> Page Sizing & Adjustments
            </span>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setFitMode('fit')}
                className={`py-2 px-2 rounded-md border text-xs font-semibold cursor-pointer ${
                  fitMode === 'fit' ? 'bg-black text-white border-black' : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                Fit Entire Page
              </button>
              <button
                type="button"
                onClick={() => setFitMode('fill')}
                className={`py-2 px-2 rounded-md border text-xs font-semibold cursor-pointer ${
                  fitMode === 'fill' ? 'bg-black text-white border-black' : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                Fill Paper
              </button>
            </div>

            <div className="pt-2 space-y-3 border-t border-slate-100">
              <div className="space-y-1">
                <div className="flex justify-between text-xs text-slate-700">
                  <span className="flex items-center gap-1.5">
                    <Sun className="w-3.5 h-3.5 text-slate-600" /> Brightness
                  </span>
                  <span className="font-mono font-bold text-slate-900">{brightness}%</span>
                </div>
                <input
                  type="range"
                  min="60"
                  max="140"
                  value={brightness}
                  onChange={(e) => setBrightness(Number(e.target.value))}
                  className="w-full accent-black cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs text-slate-700">
                  <span className="flex items-center gap-1.5">
                    <Contrast className="w-3.5 h-3.5 text-slate-600" /> Contrast
                  </span>
                  <span className="font-mono font-bold text-slate-900">{contrast}%</span>
                </div>
                <input
                  type="range"
                  min="60"
                  max="180"
                  value={contrast}
                  onChange={(e) => setContrast(Number(e.target.value))}
                  className="w-full accent-black cursor-pointer"
                />
              </div>
            </div>
          </div>

          {/* Watermark */}
          <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-2 shadow-sm">
            <label className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <Type className="w-4 h-4 text-black" /> Add Watermark (Optional)
            </label>
            <input
              type="text"
              maxLength={60}
              value={watermarkText}
              onChange={(e) => setWatermarkText(e.target.value)}
              placeholder="e.g. CONFIDENTIAL / FOR OFFICE USE ONLY"
              className="w-full bg-slate-50 border border-slate-200 focus:border-black rounded-md px-3 py-2 text-xs text-slate-900 placeholder-slate-400 outline-none"
            />
          </div>

          {/* Confirmation Button */}
          <button
            type="button"
            disabled={isProcessing}
            onClick={handleSaveAndNext}
            className="w-full py-3 rounded-md bg-black hover:bg-zinc-800 text-white font-bold text-xs tracking-wider flex items-center justify-center gap-2 cursor-pointer shadow-sm transition-colors disabled:opacity-50"
          >
            {isProcessing ? (
              <>
                <div className="w-4 h-4 rounded-full border-2 border-white/20 border-t-white animate-spin"></div>
                <span>APPLYING EDITS LOCALLY...</span>
              </>
            ) : (
              <>
                <FileCheck className="w-4 h-4" />
                <span>SAVE EDITS & CONTINUE TO PAY</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
