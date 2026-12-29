import React, { useState, useEffect, useCallback } from 'react';
import Navbar from './components/Navbar';
import FileUploader from './components/FileUploader';
import DocumentEditor from './components/DocumentEditor';
import Configurator from './components/Configurator';
import PaymentModal from './components/PaymentModal';
import ExecutionScreen from './components/ExecutionScreen';
import PasswordPromptModal from './components/PasswordPromptModal';
import Footer from './components/Footer';
import Toast from './components/Toast';
import { Camera, Wand2, Sliders, CheckCheck, FileText, Sparkles, Shield, RotateCw } from 'lucide-react';

const FALLBACK_KIOSKS = [
  {
    kioskId: 'EX-01',
    name: 'Gyan Sagar Vidya Niketan School Kiosk',
    location: 'Annapurna Road, Indore',
    status: 'ONLINE',
    supportsColor: true,
    pricing: { bwPerPage: 2.0, colorPerPage: 10.0 }
  }
];

export default function App() {
  const [activeStep, setActiveStep] = useState('UPLOAD'); // 'UPLOAD', 'EDIT', 'CONFIG', 'EXECUTION'
  const [fileData, setFileData] = useState(null);
  const [editedConfig, setEditedConfig] = useState(null);
  const [kiosks, setKiosks] = useState(FALLBACK_KIOSKS);
  const [selectedKiosk, setSelectedKiosk] = useState(FALLBACK_KIOSKS[0]);
  const [printConfig, setPrintConfig] = useState({
    pagesToPrint: 1,
    pageRange: '1-1',
    isColor: false,
    isDuplex: false,
    copies: 1,
    totalPrice: 2.0,
    hasValidationError: false
  });

  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const [activeJobData, setActiveJobData] = useState(null);
  const [toast, setToast] = useState(null);

  const showToast = useCallback((toastObj) => {
    setToast(toastObj);
  }, []);

  // Load available kiosks from backend for queue routing
  useEffect(() => {
    fetch('/api/kiosks')
      .then((res) => res.json())
      .then((data) => {
        if (data?.success && Array.isArray(data.data) && data.data.length > 0) {
          setKiosks(data.data);
          const firstOnline = data.data.find((k) => k.status !== 'OFFLINE') || data.data[0];
          setSelectedKiosk(firstOnline);
        }
      })
      .catch(() => {
        // Keep fallback kiosk if backend is unreachable during dev
      });
  }, []);

  const cleanupPdfObjectUrl = (data) => {
    if (data?.pdfObjectUrl) {
      try {
        URL.revokeObjectURL(data.pdfObjectUrl);
      } catch {
        // ignore
      }
    }
  };

  const handleFileSelected = (fileObj) => {
    cleanupPdfObjectUrl(fileData);
    setFileData(fileObj);
    setEditedConfig(null);
    if (!fileObj.isEncrypted) {
      setActiveStep('EDIT');
    }
  };

  const handleClearFile = () => {
    cleanupPdfObjectUrl(fileData);
    setFileData(null);
    setEditedConfig(null);
  };

  const handlePasswordUnlockSuccess = () => {
    if (fileData) {
      setFileData({
        ...fileData,
        isUnlocked: true
      });
      setActiveStep('EDIT');
    }
  };

  const handleSaveEdit = (editedObj) => {
    setEditedConfig(editedObj);
    if (editedObj?.updatedFileData) {
      setFileData(editedObj.updatedFileData);
    }
    setActiveStep('CONFIG');
  };

  const handlePaymentSuccess = (savedJob) => {
    setIsPaymentModalOpen(false);
    setActiveJobData(savedJob);
    setActiveStep('EXECUTION');
  };

  const handleResetWorkflow = () => {
    cleanupPdfObjectUrl(fileData);
    setFileData(null);
    setEditedConfig(null);
    setActiveJobData(null);
    setActiveStep('UPLOAD');
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col font-sans">
      <Navbar />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
        {/* 4-Step Workflow Bar */}
        <div className="w-full max-w-3xl mx-auto bg-white p-2 rounded-lg border border-slate-200 flex items-center justify-between text-xs font-semibold overflow-x-auto shadow-sm">
          <button
            onClick={() => setActiveStep('UPLOAD')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md transition-all whitespace-nowrap cursor-pointer ${
              activeStep === 'UPLOAD'
                ? 'bg-black text-white font-bold'
                : 'text-slate-600 hover:text-black hover:bg-slate-100'
            }`}
          >
            <Camera className="w-3.5 h-3.5" />
            <span>1. Camera / Upload</span>
          </button>

          <div className="w-3 h-[1px] bg-slate-300 shrink-0"></div>

          <button
            disabled={!fileData}
            onClick={() => fileData && setActiveStep('EDIT')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md transition-all whitespace-nowrap ${
              activeStep === 'EDIT'
                ? 'bg-black text-white font-bold'
                : !fileData
                  ? 'text-slate-300 cursor-not-allowed'
                  : 'text-slate-600 hover:text-black hover:bg-slate-100 cursor-pointer'
            }`}
          >
            <Wand2 className="w-3.5 h-3.5" />
            <span>2. Edit & Watermark</span>
          </button>

          <div className="w-3 h-[1px] bg-slate-300 shrink-0"></div>

          <button
            disabled={!fileData}
            onClick={() => fileData && setActiveStep('CONFIG')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md transition-all whitespace-nowrap ${
              activeStep === 'CONFIG'
                ? 'bg-black text-white font-bold'
                : !fileData
                  ? 'text-slate-300 cursor-not-allowed'
                  : 'text-slate-600 hover:text-black hover:bg-slate-100 cursor-pointer'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>3. Pages & Pay</span>
          </button>

          <div className="w-3 h-[1px] bg-slate-300 shrink-0"></div>

          <div
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md transition-all whitespace-nowrap ${
              activeStep === 'EXECUTION' ? 'bg-black text-white font-bold' : 'text-slate-400'
            }`}
          >
            <CheckCheck className="w-3.5 h-3.5" />
            <span>4. Queue & Collect</span>
          </div>
        </div>

        {/* STEP 1: CAMERA OR STRICT PDF / IMAGE UPLOAD */}
        {activeStep === 'UPLOAD' && (
          <div className="space-y-6 animate-fade-in max-w-4xl mx-auto">
            <div className="text-center max-w-xl mx-auto space-y-2 pt-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-slate-100 text-slate-800 border border-slate-200">
                <Sparkles className="w-3 h-3 text-slate-700" /> Automated Self-Service Printing
              </span>
              <h1 className="text-2xl sm:text-4xl font-black text-slate-950 tracking-tight">
                Scan via Camera or Upload PDF / Image
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                Strictly supports camera photos, PDFs, and images (JPG, PNG, WEBP). Edit locally, pay securely, and your job enters the kiosk print queue.
              </p>
            </div>

            <FileUploader
              onFileSelected={handleFileSelected}
              fileData={fileData}
              onClearFile={handleClearFile}
              onPromptPassword={() => setIsPasswordModalOpen(true)}
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              <div className="p-3.5 rounded-lg bg-white border border-slate-200 space-y-1 shadow-sm text-left">
                <div className="w-7 h-7 rounded-md bg-slate-100 text-slate-900 flex items-center justify-center font-bold text-xs">
                  <FileText className="w-4 h-4" />
                </div>
                <h4 className="text-xs font-bold text-slate-900">Restricted Safe Formats</h4>
                <p className="text-[11px] text-slate-500 leading-snug">Only camera photos, .PDF, .JPG, .PNG & .WEBP are accepted.</p>
              </div>

              <div className="p-3.5 rounded-lg bg-white border border-slate-200 space-y-1 shadow-sm text-left">
                <div className="w-7 h-7 rounded-md bg-slate-100 text-slate-900 flex items-center justify-center font-bold text-xs">
                  <RotateCw className="w-4 h-4" />
                </div>
                <h4 className="text-xs font-bold text-slate-900">Rotate, B&W / Color & Watermark</h4>
                <p className="text-[11px] text-slate-500 leading-snug">Edit everything in your browser before paying.</p>
              </div>

              <div className="p-3.5 rounded-lg bg-white border border-slate-200 space-y-1 shadow-sm text-left">
                <div className="w-7 h-7 rounded-md bg-slate-100 text-slate-900 flex items-center justify-center font-bold text-xs">
                  <Shield className="w-4 h-4" />
                </div>
                <h4 className="text-xs font-bold text-slate-900">Post-Payment Upload & Auto-Purge</h4>
                <p className="text-[11px] text-slate-500 leading-snug">Uploaded only after payment and deleted from cloud storage on receipt.</p>
              </div>
            </div>
          </div>
        )}

        {/* STEP 2: LOCAL EDIT STUDIO */}
        {activeStep === 'EDIT' && fileData && (
          <DocumentEditor
            fileData={fileData}
            editedConfig={editedConfig}
            onSaveEdit={handleSaveEdit}
            onProceedNext={() => setActiveStep('CONFIG')}
          />
        )}

        {/* STEP 3: CONFIGURE PAGES, KIOSK & PAY */}
        {activeStep === 'CONFIG' && fileData && (
          <div className="space-y-5 animate-fade-in max-w-4xl mx-auto">
            <div className="bg-white p-3.5 rounded-lg border border-slate-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-sm">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-md bg-black text-white flex items-center justify-center font-bold font-mono text-[10px] px-1">
                  .{fileData.extension?.toUpperCase() || 'PDF'}
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-xs truncate max-w-xs">{fileData.name}</h3>
                  <p className="text-[11px] text-slate-500 font-mono">
                    {fileData.sizeMB} MB • {fileData.totalPages} Page(s) • {editedConfig?.rotation || 0}°
                    {editedConfig?.watermarkText ? ' • Watermarked' : ''}
                  </p>
                </div>
              </div>

              <button
                onClick={() => setActiveStep('EDIT')}
                className="px-3 py-1.5 rounded-md bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 text-xs font-semibold transition-colors cursor-pointer"
              >
                Edit Rotation & Mode
              </button>
            </div>

            <Configurator
              fileData={fileData}
              editedConfig={editedConfig}
              kiosks={kiosks}
              selectedKiosk={selectedKiosk}
              onSelectKiosk={setSelectedKiosk}
              onConfigChange={(cfg) => setPrintConfig(cfg)}
              onProceedToPayment={() => setIsPaymentModalOpen(true)}
            />
          </div>
        )}

        {/* STEP 4: LIVE QUEUE STATUS & 5-MINUTE RECEIPT CONFIRMATION */}
        {activeStep === 'EXECUTION' && (
          <div className="animate-fade-in">
            <ExecutionScreen
              jobData={activeJobData}
              onResetWorkflow={handleResetWorkflow}
              showToast={showToast}
            />
          </div>
        )}
      </main>

      <Footer />

      <PaymentModal
        isOpen={isPaymentModalOpen}
        onClose={() => setIsPaymentModalOpen(false)}
        config={printConfig}
        fileData={fileData}
        editedConfig={editedConfig}
        selectedKiosk={selectedKiosk}
        onPaymentSuccess={handlePaymentSuccess}
        showToast={showToast}
      />

      <PasswordPromptModal
        isOpen={isPasswordModalOpen}
        onClose={() => setIsPasswordModalOpen(false)}
        onUnlockSuccess={handlePasswordUnlockSuccess}
        fileName={fileData?.name || 'Protected_Doc.pdf'}
      />

      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
