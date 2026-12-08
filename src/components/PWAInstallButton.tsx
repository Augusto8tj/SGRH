import React, { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';

interface PWAInstallButtonProps {
  compact?: boolean;
  fullWidth?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  fullWidth = false,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  // Oculta automaticamente quando já está rodando instalado em modo standalone
  if (isInstalled) {
    return null;
  }

  // Fluxo direto Chromium / Edge / Chrome (Desktop e Android)
  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        aria-label="Instalar aplicativo SGRH"
        className={`min-h-[40px] inline-flex items-center justify-center gap-2 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-900 font-medium transition-colors whitespace-nowrap shrink-0 ${
          fullWidth ? 'w-full px-3 py-2 text-xs' : compact ? 'px-2.5 sm:px-3 py-1.5 text-xs' : 'px-3.5 py-2 text-sm'
        }`}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span className={compact ? 'hidden sm:inline' : ''}>Instalar SGRH</span>
        {compact && <span className="sm:hidden">Instalar</span>}
      </button>
    );
  }

  // Fluxo iOS Safari (WebKit não dispara beforeinstallprompt)
  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          aria-label="Instalar SGRH no iPhone ou iPad"
          className={`min-h-[40px] inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-medium transition-colors whitespace-nowrap shrink-0 ${
            fullWidth ? 'w-full px-3 py-2 text-xs' : compact ? 'px-2.5 sm:px-3 py-1.5 text-xs' : 'px-3.5 py-2 text-sm'
          }`}
        >
          <Smartphone className="w-4 h-4 shrink-0 text-blue-900" />
          <span className={compact ? 'hidden sm:inline' : ''}>Instalar no iOS</span>
          {compact && <span className="sm:hidden">Instalar</span>}
        </button>

        {showGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
            <div className="w-full max-w-sm rounded-xl bg-white border border-slate-200 p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Instalar SGRH no iPhone / iPad
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Adicione o aplicativo à Tela de Início pelo Safari
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label="Fechar instruções"
                  className="p-1 text-slate-500 hover:bg-slate-100 rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <ol className="text-sm text-slate-700 space-y-2.5 list-decimal list-inside">
                <li>
                  Toque no botão{' '}
                  <strong className="inline-flex items-center gap-1 text-slate-900">
                    Compartilhar <Share className="w-3.5 h-3.5 inline" />
                  </strong>{' '}
                  na barra do Safari.
                </li>
                <li>
                  Role as opções e toque em{' '}
                  <strong className="text-slate-900">Adicionar à Tela de Início</strong>.
                </li>
                <li>
                  Toque em <strong className="text-slate-900">Adicionar</strong> para concluir a
                  instalação.
                </li>
              </ol>

              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full min-h-[40px] rounded-lg bg-blue-900 hover:bg-blue-800 py-2 text-sm font-medium text-white"
              >
                Entendi
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
