import React from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export interface ToastMessage {
  id: string;
  tipo: 'sucesso' | 'erro' | 'info';
  texto: string;
}

export function ToastBanner({
  toast,
  onClose,
}: {
  toast: ToastMessage | null;
  onClose: () => void;
}) {
  if (!toast) return null;

  const styles = {
    sucesso: 'bg-emerald-50 border-emerald-200 text-emerald-900',
    erro: 'bg-red-50 border-red-200 text-red-900',
    info: 'bg-blue-50 border-blue-200 text-blue-950',
  }[toast.tipo];

  const Icon = toast.tipo === 'sucesso' ? CheckCircle2 : toast.tipo === 'erro' ? AlertCircle : Info;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-20 lg:bottom-5 right-4 sm:right-5 z-50 max-w-md w-[calc(100vw-2rem)] sm:w-[calc(100vw-2.5rem)] border rounded-xl px-4 py-3 shadow-sm flex items-start gap-3 ${styles}`}
    >
      <Icon className="w-5 h-5 shrink-0 mt-0.5" />
      <p className="text-sm leading-snug flex-1">{toast.texto}</p>
      <button
        type="button"
        onClick={onClose}
        aria-label="Fechar aviso"
        className="p-1 rounded hover:bg-black/5 transition-colors"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
