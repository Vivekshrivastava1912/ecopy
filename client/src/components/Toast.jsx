import React, { useEffect } from 'react';
import { AlertCircle, CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';

export default function Toast({ toast, onClose }) {
  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => {
      onClose();
    }, 5000);
    return () => clearTimeout(timer);
  }, [toast, onClose]);

  if (!toast) return null;

  const typeStyles = {
    error: 'bg-red-50 border-red-200 text-red-900',
    warning: 'bg-amber-50 border-amber-200 text-amber-900',
    success: 'bg-emerald-50 border-emerald-200 text-emerald-900',
    info: 'bg-slate-50 border-slate-200 text-slate-900'
  };

  const icons = {
    error: <AlertCircle className="w-5 h-5 text-red-600 shrink-0" />,
    warning: <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />,
    success: <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />,
    info: <Info className="w-5 h-5 text-slate-700 shrink-0" />
  };

  return (
    <div
      className={`fixed bottom-5 right-5 z-50 max-w-sm w-[calc(100%-2.5rem)] p-3.5 rounded-lg border shadow-lg flex items-start gap-2.5 animate-fade-in ${
        typeStyles[toast.type] || typeStyles.info
      }`}
    >
      {icons[toast.type] || icons.info}
      <div className="flex-1 text-xs">
        <h4 className="font-bold">{toast.title || toast.type}</h4>
        <p className="mt-0.5 text-[11px] opacity-90 leading-relaxed">{toast.message}</p>
      </div>
      <button
        type="button"
        onClick={onClose}
        className="text-slate-400 hover:text-slate-800 p-0.5 rounded transition-colors cursor-pointer"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
