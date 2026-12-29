import React, { useState, useEffect } from 'react';
import {
  CreditCard,
  QrCode,
  ShieldCheck,
  X,
  RefreshCw,
  AlertCircle,
  Clock,
  Smartphone,
  ArrowRight
} from 'lucide-react';

export default function PaymentModal({
  isOpen,
  onClose,
  config,
  fileData,
  editedConfig,
  selectedKiosk,
  onPaymentSuccess,
  showToast
}) {
  const [paymentMethod, setPaymentMethod] = useState('upi'); // 'upi', 'card', 'qr'
  const [upiId, setUpiId] = useState('user@upi');
  const [paymentState, setPaymentState] = useState('IDLE'); // 'IDLE', 'PROCESSING', 'UPLOADING_QUEUE', 'PENDING_WEBHOOK', 'FAILED'
  const [webhookTimer, setWebhookTimer] = useState(6);
  const [failureReason, setFailureReason] = useState('');

  useEffect(() => {
    if (!isOpen) {
      setPaymentState('IDLE');
      setFailureReason('');
    }
  }, [isOpen]);

  useEffect(() => {
    let interval;
    if (paymentState === 'PENDING_WEBHOOK' && webhookTimer > 0) {
      interval = setInterval(() => {
        setWebhookTimer((prev) => prev - 1);
      }, 1000);
    } else if (paymentState === 'PENDING_WEBHOOK' && webhookTimer === 0) {
      executeUploadAndEnqueue();
    }
    return () => clearInterval(interval);
  }, [paymentState, webhookTimer]);

  if (!isOpen) return null;

  const totalAmount = config ? config.totalPrice : 2.0;

  // STRICT POST-PAYMENT FLOW:
  // Only after payment succeeds do we upload the final edited file(s) to storage (Cloudinary now / S3 later)
  // and enqueue the PrintJob in MongoDB for the Desktop Print Agent.
  const executeUploadAndEnqueue = async () => {
    setPaymentState('UPLOADING_QUEUE');
    setFailureReason('');

    const isPdf =
      fileData?.extension?.toLowerCase() === 'pdf' ||
      fileData?.name?.toLowerCase().endsWith('.pdf');
    const isMultiImage = !isPdf && Array.isArray(fileData?.dataUrls) && fileData.dataUrls.length > 1;

    const payload = {
      kioskId: selectedKiosk?.kioskId || 'EX-01',
      sourceType: fileData?.sourceType || 'upload',
      fileName: fileData ? fileData.name : 'document.pdf',
      fileSizeMB: fileData ? fileData.sizeMB : 1,
      fileType: fileData ? fileData.extension : 'pdf',
      totalPages: fileData ? fileData.totalPages : 1,
      pageRange: config?.pageRange || 'All',
      pagesToPrintCount: config?.pagesToPrint || 1,
      isColor: Boolean(config?.isColor),
      rotation: editedConfig?.rotation || 0,
      filterMode: editedConfig?.filterMode || (config?.isColor ? 'normal' : 'bw'),
      fitMode: editedConfig?.fitMode || 'fit',
      brightness: editedConfig?.brightness || 100,
      contrast: editedConfig?.contrast || 100,
      watermarkText: editedConfig?.watermarkText || '',
      isDuplex: Boolean(config?.isDuplex),
      copies: config?.copies || 1,
      totalCost: config?.totalPrice || 2.0,
      paymentMethod: paymentMethod.toUpperCase(),
      // Final edited payload sent ONLY after payment succeeds
      fileData: isMultiImage ? '' : fileData?.dataUrl || '',
      filesData: isMultiImage ? fileData.dataUrls : []
    };

    try {
      const res = await fetch('/api/print/create-job', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      let data = {};
      try {
        data = await res.json();
      } catch {
        data = {};
      }

      if (!res.ok || !data?.success || !data?.job) {
        const message =
          res.status === 413
            ? 'File payload is too large for the serverless upload limit (~4.5MB). Please compress the PDF or use fewer/smaller photos.'
            : data?.message || data?.error || `Server rejected print job (HTTP ${res.status}).`;
        setPaymentState('FAILED');
        setFailureReason(message);
        if (showToast) {
          showToast({ type: 'error', title: 'Upload Failed', message });
        }
        return;
      }

      setPaymentState('IDLE');
      if (showToast) {
        showToast({
          type: 'success',
          title: 'Payment Verified & Queued',
          message: `Job ${data.job.jobId} added to queue #${data.job.queuePosition} on ${data.job.storageProvider?.toUpperCase() || 'CLOUD'}.`
        });
      }
      onPaymentSuccess(data.job);
    } catch (err) {
      const msg = err?.message || 'Network error while uploading print job. Please retry.';
      setPaymentState('FAILED');
      setFailureReason(msg);
      if (showToast) {
        showToast({ type: 'error', title: 'Network Error', message: msg });
      }
    }
  };

  const handleInitiatePayment = (simulateFailure = false, simulateWebhookDelay = false) => {
    setPaymentState('PROCESSING');
    setFailureReason('');

    setTimeout(() => {
      if (simulateFailure) {
        setPaymentState('FAILED');
        setFailureReason('Bank server timeout or payment declined. Nothing was uploaded — your edits are still saved locally.');
      } else if (simulateWebhookDelay) {
        setWebhookTimer(6);
        setPaymentState('PENDING_WEBHOOK');
      } else {
        executeUploadAndEnqueue();
      }
    }, 500);
  };

  const isBusy =
    paymentState === 'PROCESSING' ||
    paymentState === 'PENDING_WEBHOOK' ||
    paymentState === 'UPLOADING_QUEUE';

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-fade-in">
      <div className="max-w-md w-full bg-white border border-slate-200 rounded-lg p-5 sm:p-6 relative overflow-hidden shadow-2xl max-h-[92vh] overflow-y-auto">
        <button
          onClick={onClose}
          disabled={isBusy}
          className="absolute top-4 right-4 text-slate-400 hover:text-slate-900 p-1 rounded-md hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-30"
        >
          <X className="w-5 h-5" />
        </button>

        {/* State 1: IDLE */}
        {paymentState === 'IDLE' && (
          <div className="space-y-4">
            <div>
              <span className="text-[10px] font-mono font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded border border-slate-200 uppercase tracking-wide">
                Secure Checkout • Kiosk {selectedKiosk?.kioskId || 'EX-01'}
              </span>
              <h3 className="text-xl font-black text-slate-950 mt-1">Ecopy Payment</h3>
              <p className="text-xs text-slate-500 truncate">
                Document: <span className="text-slate-900 font-semibold">{fileData?.name}</span>
              </p>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between">
              <div>
                <p className="text-[11px] text-slate-500 font-medium">Total Amount</p>
                <p className="text-2xl font-black text-slate-950 font-mono">₹{totalAmount.toFixed(2)}</p>
              </div>
              <div className="text-right text-[11px] text-slate-600 font-medium space-y-0.5">
                <p>{config?.pagesToPrint} Page(s) • {config?.isColor ? 'Color' : 'B&W'}</p>
                <p>{config?.copies} Copy • {config?.isDuplex ? 'Duplex' : 'Single Sided'}</p>
                {editedConfig?.watermarkText && <p className="text-[10px] font-mono text-slate-500">Watermark Added</p>}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-800">Select Payment Method</label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'upi', label: 'UPI App', icon: Smartphone },
                  { id: 'qr', label: 'QR Code', icon: QrCode },
                  { id: 'card', label: 'Card', icon: CreditCard }
                ].map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setPaymentMethod(id)}
                    className={`p-2.5 rounded-md border text-xs font-bold flex flex-col items-center gap-1 transition-all cursor-pointer ${
                      paymentMethod === id
                        ? 'bg-black text-white border-black shadow-sm'
                        : 'bg-white border-slate-200 text-slate-600 hover:border-slate-400'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {paymentMethod === 'upi' && (
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-700">UPI ID / Virtual Payment Address</label>
                <input
                  type="text"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 focus:border-black rounded-md px-3 py-2 text-xs text-slate-900 outline-none font-mono"
                  placeholder="e.g. mobile@upi"
                />
              </div>
            )}

            {paymentMethod === 'qr' && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-center space-y-1.5">
                <div className="w-28 h-28 mx-auto bg-white p-2 rounded-md border border-slate-200 flex items-center justify-center">
                  <div className="w-full h-full border border-slate-400 border-dashed rounded flex flex-col items-center justify-center font-mono font-bold text-slate-900 text-[10px]">
                    <QrCode className="w-8 h-8 mb-0.5 text-slate-900" />
                    <span>SCAN TO PAY</span>
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 font-medium">Scan using PhonePe, Google Pay, Paytm, or BHIM</p>
              </div>
            )}

            {paymentMethod === 'card' && (
              <div className="space-y-2">
                <input
                  type="text"
                  placeholder="Card Number (4000 1234 5678 9010)"
                  className="w-full bg-slate-50 border border-slate-300 focus:border-black rounded-md px-3 py-2 text-xs text-slate-900 outline-none font-mono"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="MM/YY"
                    className="w-full bg-slate-50 border border-slate-300 focus:border-black rounded-md px-3 py-2 text-xs text-slate-900 outline-none font-mono"
                  />
                  <input
                    type="text"
                    placeholder="CVV"
                    className="w-full bg-slate-50 border border-slate-300 focus:border-black rounded-md px-3 py-2 text-xs text-slate-900 outline-none font-mono"
                  />
                </div>
              </div>
            )}

            <div className="space-y-2 pt-2">
              <button
                type="button"
                onClick={() => handleInitiatePayment(false, false)}
                className="w-full py-3 rounded-md bg-black hover:bg-slate-800 text-white font-black text-xs tracking-wider shadow-sm transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>PAY ₹{totalAmount.toFixed(2)} & SEND TO QUEUE</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => handleInitiatePayment(true, false)}
                  className="w-1/2 py-1.5 rounded-md bg-slate-100 border border-slate-200 text-slate-600 text-[10px] font-semibold hover:bg-slate-200 transition-colors cursor-pointer"
                >
                  Test Payment Failure
                </button>
                <button
                  type="button"
                  onClick={() => handleInitiatePayment(false, true)}
                  className="w-1/2 py-1.5 rounded-md bg-slate-100 border border-slate-200 text-slate-600 text-[10px] font-semibold hover:bg-slate-200 transition-colors cursor-pointer"
                >
                  Test Webhook Delay
                </button>
              </div>
            </div>

            <div className="flex items-center justify-center gap-1.5 text-[10px] text-slate-500 pt-1">
              <ShieldCheck className="w-3.5 h-3.5 text-black" />
              <span>File uploads strictly after payment • FIFO print queue</span>
            </div>
          </div>
        )}

        {/* State 2: Processing / Uploading to Storage & Queue */}
        {(paymentState === 'PROCESSING' || paymentState === 'UPLOADING_QUEUE') && (
          <div className="py-8 text-center space-y-3">
            <div className="w-10 h-10 mx-auto rounded-full border-4 border-slate-200 border-t-black animate-spin"></div>
            <h4 className="text-sm font-bold text-slate-900">
              {paymentState === 'UPLOADING_QUEUE'
                ? 'Payment Confirmed! Uploading & Queuing Job...'
                : 'Verifying Secure Payment...'}
            </h4>
            <p className="text-xs text-slate-500 max-w-xs mx-auto">
              {paymentState === 'UPLOADING_QUEUE'
                ? 'Uploading your final edited file to cloud storage and adding it to the kiosk print queue.'
                : 'Please wait while your transaction is confirmed.'}
            </p>
          </div>
        )}

        {/* State 3: Pending Webhook */}
        {paymentState === 'PENDING_WEBHOOK' && (
          <div className="py-6 text-center space-y-3">
            <div className="w-10 h-10 mx-auto rounded-md bg-slate-100 border border-slate-200 text-slate-800 flex items-center justify-center animate-pulse">
              <Clock className="w-5 h-5" />
            </div>
            <h4 className="text-sm font-bold text-slate-900">Awaiting Gateway Confirmation...</h4>
            <p className="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
              Verifying payment with banking webhook. Nothing is uploaded until confirmed.
            </p>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-md max-w-xs mx-auto">
              <p className="text-[10px] font-mono text-slate-500">Confirming in</p>
              <p className="text-xl font-black text-slate-900 font-mono mt-0.5">{webhookTimer}s</p>
            </div>
          </div>
        )}

        {/* State 4: Failed */}
        {paymentState === 'FAILED' && (
          <div className="py-4 text-center space-y-3">
            <div className="w-10 h-10 mx-auto rounded-md bg-red-50 border border-red-200 text-red-600 flex items-center justify-center">
              <AlertCircle className="w-5 h-5" />
            </div>
            <h4 className="text-sm font-bold text-red-600">Checkout Could Not Complete</h4>
            <p className="text-xs text-slate-600 max-w-xs mx-auto leading-relaxed">{failureReason}</p>
            <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-md text-left text-xs text-slate-600">
              <span className="text-slate-900 font-bold">✓ Local File Preserved:</span> Your document and edits remain safely in your browser.
            </div>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="w-1/2 py-2 rounded-md border border-slate-300 text-slate-700 hover:bg-slate-100 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => setPaymentState('IDLE')}
                className="w-1/2 py-2 rounded-md bg-black hover:bg-slate-800 text-white font-bold text-xs shadow-sm transition-all flex items-center justify-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Retry
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
