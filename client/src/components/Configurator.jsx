import React, { useState, useEffect } from 'react';
import {
  Settings,
  Layers,
  Copy,
  Palette,
  Check,
  AlertCircle,
  Sparkles,
  Eye,
  MapPin,
  Camera
} from 'lucide-react';

export default function Configurator({
  fileData,
  editedConfig,
  kiosks = [],
  selectedKiosk,
  onSelectKiosk,
  onConfigChange,
  onProceedToPayment
}) {
  const initialIsColor =
    selectedKiosk && !selectedKiosk.supportsColor
      ? false
      : typeof editedConfig?.isColor === 'boolean'
        ? editedConfig.isColor
        : false;

  const [pageRangeMode, setPageRangeMode] = useState('all'); // 'all', 'custom'
  const [customRange, setCustomRange] = useState('');
  const [pagesToPrint, setPagesToPrint] = useState(fileData ? fileData.totalPages : 1);
  const [isColor, setIsColor] = useState(initialIsColor);
  const [isDuplex, setIsDuplex] = useState(false);
  const [copies, setCopies] = useState(1);
  const [pageRangeError, setPageRangeError] = useState('');

  // Enforce B&W if user switches to a B&W-only kiosk
  useEffect(() => {
    if (selectedKiosk && !selectedKiosk.supportsColor && isColor) {
      setIsColor(false);
    }
  }, [selectedKiosk, isColor]);

  // Real-time Page Range Validation
  useEffect(() => {
    if (!fileData) return;

    if (pageRangeMode === 'all') {
      setPagesToPrint(fileData.totalPages);
      setPageRangeError('');
    } else {
      if (!customRange.trim()) {
        setPageRangeError('Specify page numbers (e.g. 1-3 or 2, 4)');
        setPagesToPrint(0);
        return;
      }

      let calculatedCount = 0;
      let hasError = false;
      let outOfBounds = false;

      const parts = customRange.split(',').map((s) => s.trim());
      for (const part of parts) {
        if (!part) continue;
        if (part.includes('-')) {
          const [startStr, endStr] = part.split('-');
          const start = parseInt(startStr, 10);
          const end = parseInt(endStr, 10);

          if (isNaN(start) || isNaN(end) || start > end || start < 1) {
            hasError = true;
            break;
          }
          if (end > fileData.totalPages) {
            outOfBounds = true;
          }
          calculatedCount += Math.min(end, fileData.totalPages) - start + 1;
        } else {
          const pageNum = parseInt(part, 10);
          if (isNaN(pageNum) || pageNum < 1) {
            hasError = true;
            break;
          }
          if (pageNum > fileData.totalPages) {
            outOfBounds = true;
          } else {
            calculatedCount += 1;
          }
        }
      }

      if (hasError) {
        setPageRangeError('Invalid format. Example valid: 1-3 or 2, 4');
        setPagesToPrint(0);
      } else if (outOfBounds) {
        setPageRangeError(`Exceeds document limit! (Total: ${fileData.totalPages} pages)`);
        setPagesToPrint(0);
      } else {
        setPageRangeError('');
        setPagesToPrint(calculatedCount);
      }
    }
  }, [pageRangeMode, customRange, fileData]);

  const bwRate = selectedKiosk?.pricing?.bwPerPage ?? 2.0;
  const colorRate = selectedKiosk?.pricing?.colorPerPage > 0 ? selectedKiosk.pricing.colorPerPage : 10.0;
  const ratePerPage = isColor ? colorRate : bwRate;
  const duplexMultiplier = isDuplex ? 0.85 : 1.0;
  const totalPrice = Number((pagesToPrint * ratePerPage * copies * duplexMultiplier).toFixed(2));

  useEffect(() => {
    if (onConfigChange) {
      onConfigChange({
        pagesToPrint,
        pageRange: pageRangeMode === 'all' ? `1-${fileData?.totalPages}` : customRange,
        isColor,
        isDuplex,
        copies,
        totalPrice,
        hasValidationError: !!pageRangeError || pagesToPrint <= 0
      });
    }
  }, [pagesToPrint, pageRangeMode, customRange, isColor, isDuplex, copies, totalPrice, pageRangeError]);

  const isPdf =
    fileData?.extension?.toLowerCase() === 'pdf' ||
    fileData?.name?.toLowerCase().endsWith('.pdf');
  const colorSupported = selectedKiosk ? selectedKiosk.supportsColor : true;

  return (
    <div className="w-full space-y-5 animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Settings className="w-4 h-4 text-black" />
          <h3 className="text-sm sm:text-base font-bold text-slate-900">Print Configuration & Pricing</h3>
        </div>
        <span className="text-xs text-slate-500 font-mono">Live Cost Calculator</span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Document Preview Box (Left Column) */}
        <div className="lg:col-span-5 rounded-lg border border-slate-200 bg-white p-4 flex flex-col justify-between shadow-sm">
          <div>
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5 text-black" /> Final Print Preview
              </span>
              <span className="text-[10px] font-mono text-slate-800 font-bold bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                {editedConfig?.rotation || 0}° • {isColor ? 'COLOR' : 'B&W'}
              </span>
            </div>

            <div className="aspect-[3/4] w-full rounded-md bg-slate-50 border border-slate-200 overflow-hidden relative flex items-center justify-center p-2">
              {isPdf ? (
                <div
                  className="w-full h-full flex items-center justify-center overflow-hidden bg-white rounded relative"
                  style={{ filter: isColor ? 'none' : 'grayscale(100%) contrast(115%)' }}
                >
                  <iframe
                    src={`${fileData?.pdfObjectUrl || fileData?.dataUrl}#page=1&view=Fit&toolbar=0&navpanes=0&scrollbar=0`}
                    className="w-full h-full rounded border-0"
                    style={{ transform: `rotate(${editedConfig?.rotation || 0}deg)` }}
                    title="PDF Live Preview"
                  />
                  {editedConfig?.watermarkText && (
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <span className="text-lg font-black text-slate-900/25 uppercase tracking-widest -rotate-45 font-mono">
                        {editedConfig.watermarkText}
                      </span>
                    </div>
                  )}
                </div>
              ) : (fileData?.pagePreviews?.[0] || fileData?.imagePreviewUrl) ? (
                <img
                  src={fileData.pagePreviews?.[0] || fileData.imagePreviewUrl}
                  alt="Final Edited Preview"
                  className="max-w-full max-h-full object-contain rounded shadow-sm"
                  style={{ filter: isColor ? 'none' : 'grayscale(100%)' }}
                />
              ) : (
                <div className="text-xs text-slate-400">Preview unavailable</div>
              )}
            </div>
          </div>

          {/* Applied Edits Badges */}
          <div className="mt-3 flex flex-wrap gap-1.5 justify-center">
            {fileData?.sourceType === 'camera' && (
              <span className="inline-flex items-center gap-1 text-[10px] font-mono bg-emerald-50 text-emerald-700 border border-emerald-200 px-1.5 py-0.5 rounded">
                <Camera className="w-2.5 h-2.5" /> Camera
              </span>
            )}
            <span className="text-[10px] font-mono bg-slate-100 text-slate-700 border border-slate-200 px-1.5 py-0.5 rounded">
              {pagesToPrint}/{fileData?.totalPages || 1} pg
            </span>
            {editedConfig?.watermarkText && (
              <span className="text-[10px] font-mono bg-slate-100 text-slate-700 border border-slate-200 px-1.5 py-0.5 rounded">
                Watermark: {editedConfig.watermarkText}
              </span>
            )}
          </div>
        </div>

        {/* Configuration Controls (Right Column) */}
        <div className="lg:col-span-7 space-y-4">
          {/* Kiosk Target Selector (for PC Desktop Agent Queue) */}
          {kiosks.length > 0 && (
            <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-2 shadow-sm">
              <label className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-black" /> Select Target Kiosk Queue
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {kiosks.map((k) => {
                  const isOffline = k.status === 'OFFLINE';
                  const active = selectedKiosk?.kioskId === k.kioskId;
                  return (
                    <button
                      key={k.kioskId}
                      type="button"
                      disabled={isOffline}
                      onClick={() => onSelectKiosk && onSelectKiosk(k)}
                      className={`p-2.5 rounded-md border text-left transition-all ${
                        active
                          ? 'bg-black text-white border-black'
                          : isOffline
                            ? 'bg-slate-50 text-slate-400 border-slate-200 cursor-not-allowed opacity-60'
                            : 'bg-slate-50 text-slate-800 border-slate-200 hover:border-slate-400 cursor-pointer'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] font-bold">{k.kioskId}</span>
                        <span
                          className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${
                            isOffline
                              ? 'bg-red-100 text-red-700'
                              : active
                                ? 'bg-white/20 text-white'
                                : 'bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          {isOffline ? 'OFFLINE' : k.supportsColor ? 'B&W + Color' : 'B&W Only'}
                        </span>
                      </div>
                      <p className="text-[11px] font-semibold truncate mt-0.5">{k.name}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Page Range Selection */}
          <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3 shadow-sm">
            <label className="text-xs font-bold text-slate-900 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-black" /> Page Selection
              </span>
              <span className="text-[11px] text-slate-500 font-mono">
                Total {fileData ? fileData.totalPages : 1} Page(s)
              </span>
            </label>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPageRangeMode('all')}
                className={`py-2 px-3 rounded-md border text-xs font-semibold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                  pageRangeMode === 'all'
                    ? 'bg-black text-white border-black font-bold'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Check className={`w-3.5 h-3.5 ${pageRangeMode === 'all' ? 'opacity-100' : 'opacity-0'}`} />
                All Pages (1-{fileData ? fileData.totalPages : 1})
              </button>

              <button
                type="button"
                onClick={() => setPageRangeMode('custom')}
                className={`py-2 px-3 rounded-md border text-xs font-semibold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                  pageRangeMode === 'custom'
                    ? 'bg-black text-white border-black font-bold'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                Custom Pages
              </button>
            </div>

            {pageRangeMode === 'custom' && (
              <div className="pt-1 space-y-1 animate-fade-in">
                <input
                  type="text"
                  value={customRange}
                  onChange={(e) => setCustomRange(e.target.value)}
                  placeholder={`e.g. 1-3 or 2, 4 (Max: ${fileData ? fileData.totalPages : 1})`}
                  className={`w-full bg-slate-50 border rounded-md px-3 py-2 text-xs text-slate-900 placeholder-slate-400 font-mono outline-none transition-colors ${
                    pageRangeError ? 'border-red-500 bg-red-50/50' : 'border-slate-200 focus:border-black'
                  }`}
                />
                {pageRangeError ? (
                  <p className="text-[11px] text-red-600 font-semibold flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    {pageRangeError}
                  </p>
                ) : (
                  <p className="text-[10px] text-slate-400 font-mono">
                    Comma-separated pages or ranges (e.g. 1-3, 5)
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Color Mode & Copies */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5 mb-2.5">
                <Palette className="w-4 h-4 text-black" /> Color Mode
              </span>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIsColor(false)}
                  className={`py-2 px-2.5 rounded-md border text-xs font-semibold transition-all cursor-pointer ${
                    !isColor
                      ? 'bg-black text-white border-black font-bold'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  B&W (₹{bwRate}/pg)
                </button>

                <button
                  type="button"
                  disabled={!colorSupported}
                  onClick={() => colorSupported && setIsColor(true)}
                  className={`py-2 px-2.5 rounded-md border text-xs font-semibold transition-all ${
                    isColor
                      ? 'bg-black text-white border-black font-bold'
                      : !colorSupported
                        ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer'
                  }`}
                >
                  {colorSupported ? `Color (₹${colorRate}/pg)` : 'No Color'}
                </button>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <Copy className="w-4 h-4 text-black" /> Copies & Layout
                </span>
                <span className="text-[10px] text-slate-500 font-mono">15% Duplex Off</span>
              </div>

              <div className="flex items-center justify-between gap-2 bg-slate-50 p-1.5 rounded-md border border-slate-200">
                <span className="text-xs text-slate-700 font-medium">Copies:</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCopies(Math.max(1, copies - 1))}
                    className="w-6 h-6 rounded bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 font-bold text-xs cursor-pointer"
                  >
                    -
                  </button>
                  <span className="w-5 text-center text-xs font-bold font-mono text-slate-900">{copies}</span>
                  <button
                    type="button"
                    onClick={() => setCopies(copies + 1)}
                    className="w-6 h-6 rounded bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 font-bold text-xs cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsDuplex(!isDuplex)}
                className={`w-full py-1.5 px-2.5 rounded-md border text-xs font-semibold flex items-center justify-between transition-all cursor-pointer ${
                  isDuplex
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                <span>Double-Sided</span>
                <span className={`w-3.5 h-3.5 rounded border flex items-center justify-center ${isDuplex ? 'bg-white text-black' : 'border-slate-400'}`}>
                  {isDuplex && <Check className="w-3 h-3 text-black stroke-[3]" />}
                </span>
              </button>
            </div>
          </div>

          {/* Price Bar & Payment Button */}
          <div className="rounded-lg border border-slate-200 bg-white p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-sm">
            <div>
              <p className="text-[11px] text-slate-500 font-mono">Total Payable Amount</p>
              <div className="flex items-baseline gap-1.5">
                <span className="text-2xl sm:text-3xl font-black text-slate-900 font-mono">₹{totalPrice.toFixed(2)}</span>
                <span className="text-[11px] text-slate-500">
                  ({pagesToPrint} pg × ₹{ratePerPage} × {copies})
                </span>
              </div>
            </div>

            <button
              type="button"
              disabled={!!pageRangeError || pagesToPrint <= 0}
              onClick={onProceedToPayment}
              className={`w-full sm:w-auto px-6 py-3 rounded-md font-bold text-xs tracking-wider transition-all flex items-center justify-center gap-2 shadow-sm ${
                !!pageRangeError || pagesToPrint <= 0
                  ? 'bg-slate-200 text-slate-400 cursor-not-allowed border border-slate-200'
                  : 'bg-black hover:bg-zinc-800 text-white cursor-pointer'
              }`}
            >
              <Sparkles className="w-4 h-4" />
              <span>PAY ₹{totalPrice.toFixed(2)} & QUEUE</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
