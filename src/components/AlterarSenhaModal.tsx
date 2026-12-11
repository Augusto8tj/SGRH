import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, KeyRound, Loader2, X } from 'lucide-react';
import { alterarMinhaSenhaGas, extrairMensagemErroAmigavel } from '../services/gasApi.ts';

interface AlterarSenhaModalProps {
  aberto: boolean;
  obrigatorio?: boolean;
  matricula: string;
  onClose: () => void;
  onSuccess: () => void;
}

export function AlterarSenhaModal({
  aberto,
  obrigatorio = false,
  matricula,
  onClose,
  onSuccess,
}: AlterarSenhaModalProps) {
  const [senhaAtual, setSenhaAtual] = useState('');
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmarSenha, setConfirmarSenha] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  if (!aberto) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);

    if (!senhaAtual.trim()) {
      setErro('Informe sua senha atual.');
      return;
    }
    if (novaSenha.length < 6) {
      setErro('A nova senha deve ter pelo menos 6 caracteres.');
      return;
    }
    if (novaSenha === senhaAtual) {
      setErro('A nova senha deve ser diferente da senha atual/provisória.');
      return;
    }
    if (novaSenha !== confirmarSenha) {
      setErro('A confirmação da nova senha não confere.');
      return;
    }

    setSalvando(true);
    try {
      await alterarMinhaSenhaGas({ senhaAtual, novaSenha });
      setSenhaAtual('');
      setNovaSenha('');
      setConfirmarSenha('');
      onSuccess();
    } catch (err) {
      setErro(extrairMensagemErroAmigavel(err, 'Não foi possível alterar sua senha.'));
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50">
          <div className="flex items-center gap-2.5">
            <KeyRound className="w-5 h-5 text-blue-900" />
            <div>
              <h2 className="text-base font-bold text-slate-900">Alterar Minha Senha</h2>
              <p className="text-xs text-slate-500 font-mono">Matrícula: {matricula}</p>
            </div>
          </div>
          {!obrigatorio && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar"
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4">
          {obrigatorio && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <p>
                <strong>Senha provisória detectada:</strong> por segurança, defina agora uma senha
                pessoal exclusiva. Ela será protegida com hash criptográfico SHA-256 + salt na
                planilha.
              </p>
            </div>
          )}

          {erro && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              {erro}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Senha Atual {obrigatorio ? '(provisória)' : ''}
            </label>
            <input
              type="password"
              autoComplete="current-password"
              required
              value={senhaAtual}
              onChange={(e) => setSenhaAtual(e.target.value)}
              className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nova Senha Pessoal (mínimo 6 caracteres)
            </label>
            <input
              type="password"
              autoComplete="new-password"
              required
              minLength={6}
              value={novaSenha}
              onChange={(e) => setNovaSenha(e.target.value)}
              className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Confirmar Nova Senha
            </label>
            <input
              type="password"
              autoComplete="new-password"
              required
              minLength={6}
              value={confirmarSenha}
              onChange={(e) => setConfirmarSenha(e.target.value)}
              className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            {!obrigatorio && (
              <button
                type="button"
                onClick={onClose}
                className="min-h-[40px] px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Cancelar
              </button>
            )}
            <button
              type="submit"
              disabled={salvando}
              className="min-h-[40px] inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-60 rounded-lg"
            >
              {salvando ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              {salvando ? 'Salvando...' : 'Salvar Nova Senha'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
