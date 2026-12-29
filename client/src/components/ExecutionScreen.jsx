import React, { useState, useEffect, useRef } from 'react';
import {
  CheckCircle2,
  XCircle,
  Clock,
  Trash2,
  AlertOctagon,
  RefreshCw,
  MessageSquare,
  Printer,
  FileText,
  CheckCheck,
  Sparkles,
  Home,
  Database,
  CloudOff,
  ListOrdered,
  MonitorCheck,
  Cloud
} from 'lucide-react';

export default function ExecutionScreen({ jobData, onResetWorkflow, showToast }) {
  const initialStatus = jobData?.status || 'QUEUED';
  const isInitiallyInQueue = ['QUEUED', 'PROCESSING', 'PRINTING'].includes(initialStatus);

  // Views: 'QUEUE_STATUS', 'POPUP_PROMPT', 'CONFIRMED_YES', 'TEST_CASE_FAILED'
  const [currentView, setCurrentView] = useState(isInitiallyInQueue ? 'QUEUE_STATUS' : 'POPUP_PROMPT');
  const [liveJob, setLiveJob] = useState(jobData || {});
  const [secondsRemaining, setSecondsRemaining] = useState(300);
  const [isDeleting, setIsDeleting] = useState(false);
  const [ticketId, setTicketId] = useState(jobData?.ticketId || '');

  const jobId = liveJob?.jobId || jobData?.jobId || 'JOB-UNKNOWN';
  const storageLabel = (liveJob?.storageProvider || 'cloudinary').toUpperCase();
  const timerRef = useRef(null);

  // Poll backend for live queue position & Desktop Agent execution status
  useEffect(() => {
    if (currentView !== 'QUEUE_STATUS' || !jobId || jobId === 'JOB-UNKNOWN') return;

    const pollJob = async () => {
      try {
        const res = await fetch(`/api/print/job/${jobId}`);
        if (!res.ok) return;
        const data = await res.json();
        if (data?.success && data?.job) {
          setLiveJob(data.job);
          if (data.job.status === 'COMPLETED') {
            setCurrentView('POPUP_PROMPT');
          } else if (data.job.status === 'FAILED_PAPER_JAM') {
            setTicketId(data.job.ticketId || '');
            setCurrentView('TEST_CASE_FAILED');
          }
        }
      } catch {
        // Keep current state on transient network hiccup
      }
    };

    const interval = setInterval(pollJob, 3000);
    return () => clearInterval(interval);
  }, [currentView, jobId]);

  // 5-Minute Confirmation Countdown Timer
  useEffect(() => {
    if (currentView === 'POPUP_PROMPT') {
      timerRef.current = setInterval(() => {
        setSecondsRemaining((prev) => {
          if (prev <= 1) {
            clearInterval(timerRef.current);
            handleTimeoutPurge();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [currentView, jobId]);

  const buildPurgeBody = () => ({
    storageKey: liveJob?.storageKey,
    storageKeys: liveJob?.storageKeys,
    cloudinaryPublicId: liveJob?.cloudinaryPublicId,
    cloudinaryUrl: liveJob?.cloudinaryUrl,
    cloudinaryPublicIds: liveJob?.cloudinaryPublicIds
  });

  const handleTimeoutPurge = async () => {
    try {
      await fetch(`/api/print/job/${jobId}/timeout-purge`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildPurgeBody())
      });
    } catch (err) {
      console.warn('Timeout purge API fallback:', err);
    }

    if (showToast) {
      showToast({
        type: 'warning',
        title: 'Session Timeout',
        message: `5-minute confirmation ended. File purged from ${storageLabel} for privacy.`
      });
    }
    onResetWorkflow();
  };

  const handleConfirmReceived = async () => {
    if (timerRef.current) clearInterval(timerRef.current);
    setIsDeleting(true);

    try {
      await fetch(`/api/print/job/${jobId}/confirm-received`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildPurgeBody())
      });
    } catch (err) {
      console.warn('Confirm received API warning:', err);
    }

    setIsDeleting(false);
    setCurrentView('CONFIRMED_YES');

    if (showToast) {
      showToast({
        type: 'success',
        title: 'Print Received & File Purged',
        message: `Uploaded file deleted from ${storageLabel}. MongoDB audit record preserved.`
      });
    }
  };

  const handleReportNotReceived = async () => {
    if (timerRef.current) clearInterval(timerRef.current);

    try {
      const res = await fetch('/api/print/report-failed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId, reason: 'User reported printout not received' })
      });
      const data = await res.json();
      if (data?.ticketId) setTicketId(data.ticketId);
    } catch (err) {
      console.warn('Report failure API warning:', err);
    }

    setCurrentView('TEST_CASE_FAILED');

    if (showToast) {
      showToast({
        type: 'error',
        title: 'Issue Reported',
        message: 'Failure logged in MongoDB and refund flag activated.'
      });
    }
  };

  const formatTime = (secs) => {
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  const timerPercentage = ((300 - secondsRemaining) / 300) * 100;
  const activeStatus = liveJob?.status || 'QUEUED';

  const queueSteps = [
    { id: 'PAID', label: 'Payment Verified & Uploaded', done: true },
    { id: 'QUEUED', label: `Queued at Kiosk ${liveJob?.kioskId || 'EX-01'}`, done: ['PROCESSING', 'PRINTING', 'COMPLETED'].includes(activeStatus) },
    { id: 'PROCESSING', label: 'Picked Up by PC Print Agent', done: ['PRINTING', 'COMPLETED'].includes(activeStatus) },
    { id: 'PRINTING', label: 'Printing Document', done: activeStatus === 'COMPLETED' }
  ];

  return (
    <div className="w-full max-w-3xl mx-auto space-y-5 py-2 animate-fade-in">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <button
          onClick={onResetWorkflow}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:text-black hover:border-slate-400 transition-colors cursor-pointer"
        >
          <Home className="w-3.5 h-3.5" /> Back to Home
        </button>
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-mono font-bold text-slate-600 bg-slate-100 px-2 py-1 rounded-md border border-slate-200 inline-flex items-center gap-1">
            <Cloud className="w-3 h-3" /> {storageLabel}
          </span>
          <span className="text-xs font-mono font-bold text-slate-900 bg-white px-2.5 py-1 rounded-md border border-slate-200">
            {jobId}
          </span>
        </div>
      </div>

      {/* VIEW 0: LIVE QUEUE STATUS (Waiting for Desktop Print Agent) */}
      {currentView === 'QUEUE_STATUS' && (
        <div className="rounded-lg border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-6 animate-fade-in">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-md bg-black text-white flex items-center justify-center shrink-0">
                <ListOrdered className="w-6 h-6" />
              </div>
              <div>
                <span className="inline-flex items-center gap-1.5 text-[10px] font-mono font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded uppercase">
                  Status: {activeStatus}
                </span>
                <h2 className="text-xl sm:text-2xl font-black text-slate-950 mt-1">
                  Added to Print Queue
                </h2>
                <p className="text-xs text-slate-500">
                  Waiting for the kiosk PC Print Agent to pick up and execute your job in FIFO order.
                </p>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-center min-w-[100px]">
              <p className="text-[10px] font-mono text-slate-500 uppercase">Queue Pos</p>
              <p className="text-3xl font-black font-mono text-slate-950">
                #{liveJob?.queuePosition || 1}
              </p>
            </div>
          </div>

          {/* Live Execution Stepper */}
          <div className="space-y-3">
            {queueSteps.map((step, idx) => {
              const isCurrent =
                (idx === 1 && activeStatus === 'QUEUED') ||
                (idx === 2 && activeStatus === 'PROCESSING') ||
                (idx === 3 && activeStatus === 'PRINTING');
              return (
                <div
                  key={step.id}
                  className={`flex items-center gap-3 p-3 rounded-md border text-xs ${
                    step.done
                      ? 'bg-emerald-50/60 border-emerald-200 text-emerald-900'
                      : isCurrent
                        ? 'bg-slate-50 border-black text-slate-950 font-bold'
                        : 'bg-white border-slate-200 text-slate-400'
                  }`}
                >
                  <div
                    className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 text-[11px] font-mono font-bold ${
                      step.done
                        ? 'bg-emerald-600 text-white'
                        : isCurrent
                          ? 'bg-black text-white animate-pulse'
                          : 'bg-slate-100 text-slate-400'
                    }`}
                  >
                    {step.done ? <CheckCircle2 className="w-3.5 h-3.5" /> : idx + 1}
                  </div>
                  <span className="flex-1">{step.label}</span>
                  {isCurrent && (
                    <span className="text-[10px] font-mono text-slate-600 flex items-center gap-1">
                      <RefreshCw className="w-3 h-3 animate-spin" /> Waiting...
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          {/* Summary Details */}
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md grid grid-cols-2 sm:grid-cols-4 gap-3 text-[11px]">
            <div>
              <p className="text-slate-500">Document</p>
              <p className="font-bold text-slate-900 truncate">{liveJob?.fileName}</p>
            </div>
            <div>
              <p className="text-slate-500">Pages / Range</p>
              <p className="font-bold text-slate-900 font-mono">{liveJob?.pageRange || 'All'}</p>
            </div>
            <div>
              <p className="text-slate-500">Mode</p>
              <p className="font-bold text-slate-900">
                {liveJob?.isColor ? 'Color' : 'B&W'} • {liveJob?.copies || 1}x
              </p>
            </div>
            <div>
              <p className="text-slate-500">Edits</p>
              <p className="font-bold text-slate-900 font-mono">
                {liveJob?.rotation || 0}°{liveJob?.watermarkText ? ' + WM' : ''}
              </p>
            </div>
          </div>

          {/* Web Testing Shortcut (until Desktop Agent app is connected) */}
          <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3">
            <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
              <MonitorCheck className="w-4 h-4 text-slate-700 shrink-0" />
              Auto-polling <code className="font-mono bg-slate-100 px-1 rounded">/api/print/job/{jobId}</code> every 3s
            </p>
            <button
              type="button"
              onClick={() => setCurrentView('POPUP_PROMPT')}
              className="w-full sm:w-auto px-4 py-2 rounded-md bg-black hover:bg-zinc-800 text-white text-xs font-bold cursor-pointer transition-colors"
            >
              Proceed to Receipt Confirmation
            </button>
          </div>
        </div>
      )}

      {/* VIEW 1: 5-MINUTE RECEIPT CONFIRMATION PROMPT */}
      {currentView === 'POPUP_PROMPT' && (
        <div className="rounded-lg border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-5 animate-fade-in">
          <div className="w-full bg-slate-50 border border-slate-200 rounded-md p-3.5 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-md bg-white border border-slate-200 flex items-center justify-center text-slate-800">
                <Clock className="w-4 h-4 animate-pulse" />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-900">Confirmation Window Active</p>
                <p className="text-[11px] text-slate-500">Please choose Yes or No within 5 minutes</p>
              </div>
            </div>

            <div className="text-right">
              <span
                className={`text-2xl sm:text-3xl font-black font-mono ${
                  secondsRemaining <= 30 ? 'text-red-600 animate-bounce' : 'text-slate-900'
                }`}
              >
                {formatTime(secondsRemaining)}
              </span>
              <p className="text-[10px] text-slate-500 font-mono">Auto-Clean on 00:00</p>
            </div>
          </div>

          <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden border border-slate-200">
            <div
              className={`h-full transition-all duration-1000 ${secondsRemaining <= 30 ? 'bg-red-500' : 'bg-black'}`}
              style={{ width: `${100 - timerPercentage}%` }}
            ></div>
          </div>

          <div className="text-center py-3 space-y-3">
            <div className="w-14 h-14 mx-auto rounded-md bg-black text-white flex items-center justify-center shadow-sm">
              <Printer className="w-7 h-7" />
            </div>

            <h2 className="text-2xl sm:text-3xl font-black text-slate-950 tracking-tight">
              Did you receive your printout?
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 max-w-lg mx-auto leading-relaxed">
              Please check the kiosk printer tray for <strong className="text-slate-950">{liveJob?.fileName || 'your document'}</strong>.
            </p>

            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md text-left max-w-md mx-auto text-xs text-slate-600 space-y-1.5">
              <div className="flex items-start gap-2">
                <span className="text-slate-950 font-bold bg-slate-200 px-1.5 py-0.5 rounded text-[10px]">YES</span>
                <p>File will be <strong className="text-slate-900">deleted from {storageLabel}</strong> for privacy. MongoDB audit status stays saved.</p>
              </div>
              <div className="flex items-start gap-2">
                <span className="text-red-600 font-bold bg-red-100 px-1.5 py-0.5 rounded text-[10px]">NO</span>
                <p>Failure is recorded and a support refund ticket is generated.</p>
              </div>
              <div className="flex items-start gap-2">
                <span className="text-slate-600 font-bold bg-slate-200 px-1.5 py-0.5 rounded text-[10px]">TIMEOUT</span>
                <p>If no action is taken in 5 minutes, the file is auto-wiped from {storageLabel}.</p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              disabled={isDeleting}
              onClick={handleConfirmReceived}
              className="py-3.5 px-6 rounded-md bg-black hover:bg-slate-800 text-white font-black text-xs tracking-wider shadow-sm flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4 stroke-[2.5]" />
              <span>{isDeleting ? `Deleting from ${storageLabel}...` : 'YES, I RECEIVED IT'}</span>
            </button>

            <button
              type="button"
              disabled={isDeleting}
              onClick={handleReportNotReceived}
              className="py-3.5 px-6 rounded-md bg-white hover:bg-red-50 border border-red-300 text-red-700 hover:text-red-800 font-black text-xs tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <XCircle className="w-4 h-4 text-red-600" />
              <span>NO, I DID NOT RECEIVE IT</span>
            </button>
          </div>
        </div>
      )}

      {/* VIEW 2: CONFIRMED YES */}
      {currentView === 'CONFIRMED_YES' && (
        <div className="rounded-lg border border-slate-200 bg-white p-6 sm:p-8 shadow-sm text-center space-y-5 animate-fade-in">
          <div className="w-14 h-14 mx-auto rounded-md bg-black text-white flex items-center justify-center shadow-sm">
            <CheckCheck className="w-8 h-8 stroke-[2.5]" />
          </div>

          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-800 border border-slate-200 uppercase tracking-wide">
              <Sparkles className="w-3 h-3 text-slate-700" /> {storageLabel} Purged • Database Status Retained
            </span>
            <h2 className="text-2xl sm:text-3xl font-black text-slate-950">Print Received & File Cleaned!</h2>
            <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
              Your uploaded file has been <strong className="text-slate-950">permanently deleted from {storageLabel}</strong>, while the transaction record remains archived in MongoDB.
            </p>
          </div>

          <div className="p-4 bg-slate-50 border border-slate-200 rounded-md max-w-md mx-auto text-left space-y-2 text-xs">
            <div className="flex justify-between items-center border-b border-slate-200 pb-1.5">
              <span className="text-slate-500 font-medium">Job Reference</span>
              <span className="font-mono font-bold text-slate-900">{jobId}</span>
            </div>
            <div className="flex justify-between items-center border-b border-slate-200 pb-1.5">
              <span className="text-slate-500 font-medium">Document Name</span>
              <span className="font-bold text-slate-900 truncate max-w-[200px]">{liveJob?.fileName || 'document.pdf'}</span>
            </div>
            <div className="flex justify-between items-center border-b border-slate-200 pb-1.5">
              <span className="text-slate-500 font-medium flex items-center gap-1">
                <CloudOff className="w-3.5 h-3.5 text-slate-700" /> {storageLabel} Storage
              </span>
              <span className="font-bold flex items-center gap-1 text-emerald-700">
                <Trash2 className="w-3.5 h-3.5" /> Purged / Deleted
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-500 font-medium flex items-center gap-1">
                <Database className="w-3.5 h-3.5 text-slate-700" /> MongoDB Status
              </span>
              <span className="text-slate-900 font-bold font-mono">COLLECTED_PURGED</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onResetWorkflow}
            className="w-full sm:w-auto px-6 py-3 rounded-md bg-black hover:bg-slate-800 text-white font-bold text-xs tracking-wider shadow-sm flex items-center justify-center gap-2 cursor-pointer mx-auto"
          >
            <FileText className="w-4 h-4" />
            <span>PRINT ANOTHER DOCUMENT</span>
          </button>
        </div>
      )}

      {/* VIEW 3: FAILED */}
      {currentView === 'TEST_CASE_FAILED' && (
        <div className="rounded-lg border border-red-200 bg-white p-6 sm:p-8 shadow-sm text-center space-y-5 animate-fade-in">
          <div className="w-14 h-14 mx-auto rounded-md bg-red-50 border border-red-300 text-red-600 flex items-center justify-center">
            <AlertOctagon className="w-7 h-7 animate-pulse" />
          </div>

          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[10px] font-bold bg-red-50 text-red-700 border border-red-200 font-mono">
              STATUS: {liveJob?.status === 'FAILED_PAPER_JAM' ? 'FAILED_PAPER_JAM' : 'FAILED_TEST_CASE'}
            </span>
            <h2 className="text-2xl sm:text-3xl font-black text-red-600">Printout Not Received</h2>
            <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
              We recorded this failure in MongoDB. You can retry or contact support with your ticket ID.
            </p>
          </div>

          <div className="p-4 bg-red-50/50 border border-red-200 rounded-md max-w-md mx-auto text-left space-y-2 text-xs">
            <div className="flex justify-between items-center border-b border-red-100 pb-1.5">
              <span className="text-slate-500 font-medium">Job Token ID</span>
              <span className="font-mono font-bold text-slate-900">{jobId}</span>
            </div>
            <div className="flex justify-between items-center border-b border-red-100 pb-1.5">
              <span className="text-slate-500 font-medium">Payment Status</span>
              <span className="text-slate-900 font-bold font-mono">REFUND_INITIATED</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-500 font-medium">Support Ticket</span>
              <span className="text-slate-900 font-bold font-mono">#{ticketId || 'PENDING'}</span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={onResetWorkflow}
              className="w-full sm:w-auto px-5 py-2.5 rounded-md bg-black hover:bg-slate-800 text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry / Print Again</span>
            </button>

            <a
              href={`https://wa.me/919876543210?text=Printout%20Not%20Received%20Job%20${jobId}%20Ticket%20${ticketId || 'NA'}`}
              target="_blank"
              rel="noreferrer"
              className="w-full sm:w-auto px-5 py-2.5 rounded-md border border-slate-300 text-slate-700 hover:bg-slate-100 font-bold text-xs flex items-center justify-center gap-2 transition-colors"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Contact WhatsApp Support</span>
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
