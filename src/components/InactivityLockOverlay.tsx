import React, { useState } from 'react';
import { Lock, LogOut, Loader2, ShieldCheck, Unlock } from 'lucide-react';
import type { UsuarioPerfil } from '../types/database.ts';
import { extrairMensagemErroAmigavel, verificarSenhaDesbloqueio } from '../services/gasApi.ts';

interface InactivityLockOverlayProps {
  perfil: UsuarioPerfil;
  onUnlock: () => void;
  onTrocarServidor: () => void;
}

/**
 * Tela de bloqueio por inatividade para computadores compartilhados:
 * Mantém todas as telas e formulários abertos montados por baixo (sem perda de digitação)
 * e exige a senha do servidor atual ou troca segura de servidor.
 */
export function InactivityLockOverlay({
  perfil,
  onUnlock,
  onTrocarServidor,
}: InactivityLockOverlayProps) {
  const [senha, setSenha] = useState('');
  const [verificando, setVerificando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function handleDesbloquear(e: React.FormEvent) {
    e.preventDefault();
    if (!senha.trim()) {
      setErro('Digite sua senha para desbloquear a estação.');
      return;
    }
    setVerificando(true);
    setErro(null);
    try {
      const ok = await verificarSenhaDesbloqueio(senha);
      if (ok) {
        setSenha('');
        onUnlock();
      } else {
        setErro('Senha incorreta.');
      }
    } catch (err) {
      setErro(extrairMensagemErroAmigavel(err, 'Senha incorreta ou sessão expirada.'));
    } finally {
      setVerificando(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[70] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden">
        <div className="bg-blue-950 text-white px-6 py-5 flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-blue-900 border border-blue-700 flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5 text-blue-200" />
          </div>
          <div className="min-w-0">
            <p className="text-xs text-blue-200 font-medium">
              Proteção de Estação Compartilhada · SGRH
            </p>
            <h2 className="text-base font-bold truncate">Sessão Bloqueada por Inatividade</h2>
          </div>
        </div>

        <form onSubmit={(e) => void handleDesbloquear(e)} className="p-6 space-y-4">
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex items-center gap-3">
            <ShieldCheck className="w-5 h-5 text-blue-900 shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 truncate">{perfil.nome}</p>
              <p className="text-xs text-slate-600 font-mono truncate">
                Matrícula {perfil.matricula} · {perfil.secretaria || 'DRH'}
              </p>
            </div>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed">
            Seus formulários abertos continuam preservados em segundo plano. Informe sua senha para
            retomar o trabalho ou clique em <strong>Trocar Servidor</strong> para encerrar e limpar
            o cache local.
          </p>

          {erro && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              {erro}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Sua Senha</label>
            <input
              type="password"
              autoFocus
              autoComplete="current-password"
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              placeholder="Digite sua senha para desbloquear"
              className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            <button
              type="submit"
              disabled={verificando}
              className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-60 rounded-lg"
            >
              {verificando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Unlock className="w-4 h-4" />}
              {verificando ? 'Verificando...' : 'Desbloquear Sessão'}
            </button>
            <button
              type="button"
              onClick={onTrocarServidor}
              className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg whitespace-nowrap"
            >
              <LogOut className="w-4 h-4" />
              Trocar Servidor
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
