import React, { useState } from 'react';
import { ShieldCheck, Lock, FileCheck2, Users, Scale } from 'lucide-react';
import { loginWithGoogle } from '../lib/firebase.ts';
import { BRASAO_PMRC_URL } from '../services/templatesCatalog.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';

export function LoginScreen() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [brasaoError, setBrasaoError] = useState(false);

  async function handleLogin() {
    setError(null);
    setLoading(true);
    try {
      await loginWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Não foi possível concluir o login.';
      setError(
        msg.includes('popup-closed-by-user')
          ? 'Janela de autenticação fechada antes de concluir o acesso.'
          : 'Erro ao autenticar com a conta Google. Tente novamente.'
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--sgrh-canvas)] flex flex-col lg:flex-row">
      {/* Painel Institucional Esquerdo (compacto no celular para deixar o login visível de imediato) */}
      <div className="lg:w-1/2 bg-blue-950 text-white px-6 py-7 sm:p-10 lg:p-16 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-3.5 lg:gap-4 lg:mb-10">
            {!brasaoError ? (
              <img
                src={BRASAO_PMRC_URL}
                alt="Brasão oficial da Prefeitura Municipal de Rio Claro/RJ"
                referrerPolicy="no-referrer"
                onError={() => setBrasaoError(true)}
                className="w-12 h-14 lg:w-16 lg:h-20 object-contain bg-white/95 rounded-lg p-1.5 shrink-0"
              />
            ) : (
              <div className="w-12 h-14 lg:w-16 lg:h-20 rounded-lg bg-blue-900 border border-blue-700 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-7 h-7 lg:w-8 lg:h-8 text-blue-200" />
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-medium text-blue-200 truncate">
                Prefeitura Municipal de Rio Claro / RJ
              </p>
              <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold tracking-tight text-white">
                Sistema de Gerenciamento do RH
              </h1>
            </div>
          </div>

          <p className="hidden lg:block text-base text-blue-100 leading-relaxed max-w-xl mb-10">
            Plataforma integrada da Secretaria Municipal de Administração e Divisão de Recursos
            Humanos para gestão de concursos, quadro de vagas, estágios, serviços comunitários e
            documentos oficiais preparados para o SEI e para o SGEP.
          </p>

          <div className="hidden lg:block space-y-5 max-w-xl border-t border-blue-800/80 pt-8">
            <div className="flex items-start gap-3.5">
              <Users className="w-5 h-5 text-blue-300 mt-0.5 shrink-0" />
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Concursos, Vagas e Ponte de Estágio Probatório (SGEP)
                </h2>
                <p className="text-sm text-blue-200/90 mt-0.5">
                  Controle de pleitos por secretaria, 3 listas classificatórias, pacote admissional
                  de 8 PDFs em um clique e registro automático de posse.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3.5">
              <FileCheck2 className="w-5 h-5 text-blue-300 mt-0.5 shrink-0" />
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Estágios (CIEE) e Portal da Transparência
                </h2>
                <p className="text-sm text-blue-200/90 mt-0.5">
                  Alerta legal de 24 meses por CNPJ, folha reformulada com recesso remunerado e
                  exportação direta dos 4 relatórios de transparência.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3.5">
              <Scale className="w-5 h-5 text-blue-300 mt-0.5 shrink-0" />
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Serviços Comunitários (TJ-RJ) e Conformidade LGPD
                </h2>
                <p className="text-sm text-blue-200/90 mt-0.5">
                  Apuração de horas cumpridas, geração dos 8 expedientes oficiais prontos para o SEI
                  e trilha imutável de auditoria em dados pessoais.
                </p>
              </div>
            </div>
          </div>
        </div>

        <p className="hidden lg:block text-xs text-blue-300/90 mt-10">
          Secretaria Municipal de Administração · CNPJ 29.051.216/0001-68 · Rio Claro, RJ
        </p>
      </div>

      {/* Painel de Acesso Direito */}
      <div className="flex-1 lg:w-1/2 flex items-center justify-center p-5 sm:p-10 lg:p-12">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
          <div className="flex items-center gap-2 text-blue-900 mb-2">
            <Lock className="w-5 h-5" />
            <span className="text-sm font-semibold">Acesso restrito a servidores autorizados</span>
          </div>
          <h2 className="text-2xl font-bold text-slate-900 mb-2">Entrar no SGRH-PMRC</h2>
          <p className="text-sm text-slate-600 leading-relaxed mb-8">
            Utilize sua conta Google vinculada ao Departamento de Recursos Humanos ou à sua
            Secretaria. As permissões seguem o perfil RBAC definido pela administração.
          </p>

          {error && (
            <div className="mb-5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
              {error}
            </div>
          )}

          <button
            type="button"
            onClick={handleLogin}
            disabled={loading}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-3 px-5 py-3 text-sm font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 shadow-xs disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
          >
            <svg
              aria-hidden="true"
              className="w-5 h-5 shrink-0"
              viewBox="0 0 48 48"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path
                fill="#EA4335"
                d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
              />
              <path
                fill="#4285F4"
                d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
              />
              <path
                fill="#FBBC05"
                d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
              />
              <path
                fill="#34A853"
                d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
              />
              <path fill="none" d="M0 0h48v48H0z" />
            </svg>
            {loading ? 'Conectando...' : 'Entrar com Google'}
          </button>

          <div className="mt-3 flex justify-center">
            <PWAInstallButton />
          </div>

          <div className="mt-6 pt-6 border-t border-slate-200 text-xs text-slate-500 space-y-1.5">
            <p>
              Autenticação unificada no projeto <span className="font-mono text-slate-700">sgep-web4</span>{' '}
              (compatível com o futuro módulo de Estágio Probatório).
            </p>
            <p>
              Todas as consultas e exportações de CPF são protegidas conforme a Lei nº 13.709/2018
              (LGPD).
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
