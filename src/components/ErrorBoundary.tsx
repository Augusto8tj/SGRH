import React from 'react';
import { AlertTriangle, ExternalLink, RefreshCw } from 'lucide-react';
import {
  extrairMensagemErroAmigavel,
  FIRESTORE_PRICING_URL,
  FIRESTORE_UPGRADE_URL,
  isFirestoreQuotaError,
} from '../lib/firebase.ts';

interface State {
  hasError: boolean;
  message: string;
  isQuotaError: boolean;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '', isQuotaError: false };
  }

  static getDerivedStateFromError(error: Error): State {
    const quota = isFirestoreQuotaError(error);
    const readable = extrairMensagemErroAmigavel(error, 'Erro inesperado na aplicação.');
    return { hasError: true, message: readable, isQuotaError: quota };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-slate-200 rounded-xl p-8">
            <div className="flex items-center gap-3 text-red-700 mb-3">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h1 className="text-lg font-semibold text-slate-900">
                {this.state.isQuotaError
                  ? 'Cota diária gratuita do Firestore atingida'
                  : 'Não foi possível concluir a operação'}
              </h1>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed mb-6 break-words">
              {this.state.message}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              {this.state.isQuotaError && (
                <a
                  href={FIRESTORE_UPGRADE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-amber-600 hover:bg-amber-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  <ExternalLink className="w-4 h-4" />
                  Fazer upgrade no Firebase
                </a>
              )}
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
              >
                <RefreshCw className="w-4 h-4" />
                Recarregar sistema
              </button>
            </div>
            {this.state.isQuotaError && (
              <p className="mt-4 text-xs text-slate-500">
                Consulte os limites do plano gratuito em{' '}
                <a
                  href={FIRESTORE_PRICING_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline hover:text-slate-700"
                >
                  Preços do Cloud Firestore
                </a>
                .
              </p>
            )}
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
