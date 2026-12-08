import React, { useState } from 'react';
import { ShieldCheck, Lock, LogIn, FileCheck2, Users, Scale } from 'lucide-react';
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
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-3 px-5 py-3 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
          >
            <LogIn className="w-4 h-4 shrink-0" />
            {loading ? 'Conectando...' : 'Entrar com conta Google'}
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
