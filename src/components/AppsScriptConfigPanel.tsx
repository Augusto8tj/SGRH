import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Database,
  FolderArchive,
  Image,
  Link2,
  Loader2,
  RefreshCw,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import { SGRH_GAS_CODE_GS } from '../codeSnippets.ts';
import {
  DEFAULT_GAS_WEBAPP_URL,
  extrairMensagemErroAmigavel,
  getGasWebAppUrl,
  resetGasWebAppUrlToDefault,
  salvarConfigDriveDossiesGas,
  salvarConfigDriveFotosGas,
  setGasWebAppUrl,
  testarConexaoGas,
  validarUrlGasWebApp,
  verificarPastaFotosDriveGas,
  type GasPingResult,
} from '../services/gasApi.ts';

interface AppsScriptConfigPanelProps {
  isAdmin?: boolean;
  isAuthenticated?: boolean;
  onUrlSaved?: (url: string) => void;
  onNotify?: (tipo: 'sucesso' | 'erro' | 'info', texto: string) => void;
}

export function AppsScriptConfigPanel({
  isAdmin = false,
  isAuthenticated = false,
  onUrlSaved,
  onNotify,
}: AppsScriptConfigPanelProps) {
  const [urlInput, setUrlInput] = useState<string>(() => getGasWebAppUrl());
  const [copiado, setCopiado] = useState(false);
  const [testando, setTestando] = useState(false);
  const [statusTeste, setStatusTeste] = useState<GasPingResult | null>(null);
  const [erroUrl, setErroUrl] = useState<string | null>(null);
  const [mostrarCodigo, setMostrarCodigo] = useState(false);

  // Configuração da pasta raiz de Dossiês no Google Drive (SERVER_DOSSIERS_FOLDER_ID)
  const [driveFolderInput, setDriveFolderInput] = useState('');
  const [salvandoDrive, setSalvandoDrive] = useState(false);
  const [driveFeedback, setDriveFeedback] = useState<string | null>(null);

  // Configuração da pasta de Fotos de Candidatos/Servidores (SERVER_PHOTOS_FOLDER_ID)
  const [photosFolderInput, setPhotosFolderInput] = useState(
    'https://drive.google.com/drive/folders/1EDL0aU0WbRnc5J1XQ655Tw3UMVOoYVnA'
  );
  const [salvandoPhotos, setSalvandoPhotos] = useState(false);
  const [testandoPhotos, setTestandoPhotos] = useState(false);
  const [photosFeedback, setPhotosFeedback] = useState<string | null>(null);
  const [photosErro, setPhotosErro] = useState(false);

  async function handleCopiarCodigo() {
    try {
      await navigator.clipboard.writeText(SGRH_GAS_CODE_GS);
      setCopiado(true);
      onNotify?.('sucesso', 'Código code.gs copiado! Cole no Editor do Apps Script da planilha SGRH-Banco_de_dados.');
      window.setTimeout(() => setCopiado(false), 3000);
    } catch {
      setMostrarCodigo(true);
      onNotify?.('info', 'Selecione e copie o código exibido abaixo (Ctrl+A, Ctrl+C).');
    }
  }

  function handleSalvarUrl() {
    setErroUrl(null);
    const check = validarUrlGasWebApp(urlInput);
    if (!check.valida) {
      setErroUrl(check.erro || 'URL inválida.');
      return;
    }
    const saved = setGasWebAppUrl(check.urlLimpa);
    setUrlInput(saved);
    onUrlSaved?.(saved);
    onNotify?.('sucesso', 'URL do Web App do Google Apps Script salva com sucesso.');
  }

  function handleRestaurarUrlPadrao() {
    setErroUrl(null);
    const padrao = resetGasWebAppUrlToDefault();
    setUrlInput(padrao);
    onUrlSaved?.(padrao);
    onNotify?.('sucesso', 'URL restaurada para a implantação estável oficial do SGRH.');
  }

  async function handleTestarConexao() {
    setErroUrl(null);
    setStatusTeste(null);
    const check = validarUrlGasWebApp(urlInput);
    if (!check.valida) {
      setErroUrl(check.erro || 'Informe uma URL válida antes de testar.');
      return;
    }
    setTestando(true);
    try {
      const saved = setGasWebAppUrl(check.urlLimpa);
      setUrlInput(saved);
      onUrlSaved?.(saved);
      const ping = await testarConexaoGas(saved);
      setStatusTeste(ping);
      onNotify?.(
        'sucesso',
        `Conexão ativa com a planilha "${ping.planilha || 'SGRH-Banco_de_dados'}" (${ping.versao || 'GAS'}).`
      );
    } catch (err) {
      const msg = extrairMensagemErroAmigavel(err, 'Falha ao testar conexão com o Web App.');
      setStatusTeste({ success: false, error: msg });
      onNotify?.('erro', msg);
    } finally {
      setTestando(false);
    }
  }

  async function handleSalvarDriveDossies(e: React.FormEvent) {
    e.preventDefault();
    if (!driveFolderInput.trim()) return;
    setSalvandoDrive(true);
    setDriveFeedback(null);
    try {
      const res = await salvarConfigDriveDossiesGas(driveFolderInput);
      setDriveFeedback(`Pasta vinculada com sucesso: "${res.folderName}" (ID: ${res.folderId})`);
      onNotify?.('sucesso', `Pasta de Dossiês do Google Drive configurada: ${res.folderName}`);
      setDriveFolderInput('');
    } catch (err) {
      const msg = extrairMensagemErroAmigavel(err, 'Erro ao configurar pasta do Google Drive.');
      setDriveFeedback(msg);
      onNotify?.('erro', msg);
    } finally {
      setSalvandoDrive(false);
    }
  }

  async function handleSalvarDriveFotos(e: React.FormEvent) {
    e.preventDefault();
    if (!photosFolderInput.trim()) return;
    setSalvandoPhotos(true);
    setPhotosFeedback(null);
    setPhotosErro(false);
    try {
      const res = await salvarConfigDriveFotosGas(photosFolderInput);
      const amostraTxt =
        res.amostraArquivos && res.amostraArquivos.length > 0
          ? ` · Amostra encontrada: ${res.amostraArquivos.join(', ')}`
          : '';
      setPhotosFeedback(
        `Pasta de fotos vinculada: "${res.folderName}" (+${res.subpastasEncontradas} subpasta(s)${amostraTxt}). Todos os servidores do RH já podem ver as fotos automaticamente.`
      );
      onNotify?.('sucesso', `Pasta de Fotos do Google Drive configurada: ${res.folderName}`);
    } catch (err) {
      const msg = extrairMensagemErroAmigavel(err, 'Erro ao configurar pasta de fotos do Google Drive.');
      setPhotosErro(true);
      setPhotosFeedback(msg);
      onNotify?.('erro', msg);
    } finally {
      setSalvandoPhotos(false);
    }
  }

  async function handleTestarDriveFotos() {
    setTestandoPhotos(true);
    setPhotosFeedback(null);
    setPhotosErro(false);
    try {
      const res = await verificarPastaFotosDriveGas(photosFolderInput.trim() || undefined, true);
      const amostraTxt =
        res.amostraArquivos && res.amostraArquivos.length > 0
          ? ` Imagens detectadas (amostra): ${res.amostraArquivos.join(', ')}.`
          : ' Nenhuma imagem visível na raiz/1ª subpasta (verifique se os arquivos estão dentro da pasta).';
      setPhotosFeedback(
        `Acesso OK à pasta "${res.folderName}" (+${res.subpastasEncontradas} subpasta(s)).${amostraTxt}`
      );
      onNotify?.('sucesso', `Leitura da pasta "${res.folderName}" validada com sucesso.`);
    } catch (err) {
      const msg = extrairMensagemErroAmigavel(
        err,
        'Falha ao acessar a pasta de fotos pelo Apps Script. Atualize o code.gs v2.2 e autorize o DriveApp.'
      );
      setPhotosErro(true);
      setPhotosFeedback(msg);
      onNotify?.('erro', msg);
    } finally {
      setTestandoPhotos(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Passo a passo rápido para SGRH-Banco_de_dados */}
      <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-4 sm:p-5 space-y-3">
        <div className="flex items-start gap-3">
          <Database className="w-5 h-5 text-blue-900 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-blue-950">
              Implantação na Planilha Google &ldquo;SGRH-Banco_de_dados&rdquo; (100% Gratuita)
            </h3>
            <p className="text-xs text-blue-900/90 leading-relaxed">
              Toda a persistência de dados, autenticação por Matrícula/Senha, controle de sessões e
              dossiês no Drive roda diretamente na sua planilha do Google Drive via Apps Script —
              sem custos de servidor ou cotas pagas do Firebase.
            </p>
          </div>
        </div>

        <ol className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs text-slate-800 pt-1">
          <li className="bg-white/90 border border-blue-100 rounded-lg p-2.5">
            <strong className="text-blue-950">1. Abrir Apps Script:</strong> Na planilha{' '}
            <span className="font-mono font-semibold">SGRH-Banco_de_dados</span>, acesse{' '}
            <strong>Extensões → Apps Script</strong>.
          </li>
          <li className="bg-white/90 border border-blue-100 rounded-lg p-2.5">
            <strong className="text-blue-950">2. Colar code.gs:</strong> Clique em{' '}
            <strong>Copiar code.gs</strong> abaixo, substitua todo o conteúdo do editor e salve
            (Ctrl+S).
          </li>
          <li className="bg-white/90 border border-blue-100 rounded-lg p-2.5">
            <strong className="text-blue-950">3. Criar Abas:</strong> Selecione a função{' '}
            <span className="font-mono font-semibold">inicializarEstruturaPlanilha</span> e clique
            em <strong>Executar</strong> (cria todas as abas e o login inicial{' '}
            <span className="font-mono">ADMIN / 123456</span>).
          </li>
          <li className="bg-white/90 border border-blue-100 rounded-lg p-2.5">
            <strong className="text-blue-950">4. Publicar Web App:</strong> Clique em{' '}
            <strong>Implantar → Nova implantação → App da Web</strong> (Executar como:{' '}
            <strong>Eu</strong> · Acesso: <strong>Qualquer pessoa</strong>) e cole a URL{' '}
            <span className="font-mono">/exec</span> abaixo.
          </li>
        </ol>
      </div>

      {/* Conexão com a URL do Web App */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Link2 className="w-4 h-4 text-blue-900" />
            <h4 className="text-sm font-bold text-slate-900">URL do Web App (Google Apps Script)</h4>
          </div>
          <span className="text-[11px] font-medium text-slate-500">
            {urlInput.trim() === DEFAULT_GAS_WEBAPP_URL
              ? 'Usando implantação estável oficial embutida no projeto'
              : 'URL personalizada ativa neste navegador'}
          </span>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="url"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="https://script.google.com/macros/s/AKfycb.../exec"
            className="flex-1 min-h-[42px] px-3 py-2 text-xs sm:text-sm font-mono border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
          />
          {urlInput.trim() !== DEFAULT_GAS_WEBAPP_URL && (
            <button
              type="button"
              onClick={handleRestaurarUrlPadrao}
              className="min-h-[42px] px-3.5 py-2 text-xs sm:text-sm font-medium text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg whitespace-nowrap shrink-0"
            >
              Restaurar Padrão
            </button>
          )}
          <button
            type="button"
            onClick={handleSalvarUrl}
            className="min-h-[42px] px-4 py-2 text-xs sm:text-sm font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg whitespace-nowrap shrink-0"
          >
            Salvar URL
          </button>
          <button
            type="button"
            disabled={testando}
            onClick={() => void handleTestarConexao()}
            className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-60 rounded-lg whitespace-nowrap shrink-0"
          >
            {testando ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
            Testar Conexão
          </button>
        </div>

        {erroUrl && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{erroUrl}</span>
          </div>
        )}

        {statusTeste && (
          <div
            className={`p-3 rounded-lg border text-xs flex items-start gap-2.5 ${
              statusTeste.success
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            {statusTeste.success ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
            )}
            <div className="space-y-0.5">
              {statusTeste.success ? (
                <>
                  <p className="font-semibold">
                    Conectado à planilha &ldquo;{statusTeste.planilha || 'SGRH-Banco_de_dados'}&rdquo;
                  </p>
                  <p className="text-[11px] opacity-90">
                    Versão {statusTeste.versao || '2.0-GAS'} · Fuso {statusTeste.timezone || 'America/Sao_Paulo'} ·
                    Dossiês Google Drive: {statusTeste.driveDossiesConfigurado ? 'Configurado' : 'Opcional (não vinculado)'}
                  </p>
                </>
              ) : (
                <p>{statusTeste.error || 'Falha na verificação de conexão.'}</p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Copiar código code.gs completo */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Code2 className="w-4 h-4 text-blue-900" />
            <div>
              <h4 className="text-sm font-bold text-slate-900">Código Completo do Apps Script (code.gs)</h4>
              <p className="text-xs text-slate-500">
                Inclui LockService, proteção de texto (@), particionamento 49.900 chars, SHA-256 com
                salt, sessões 12h, anti-força bruta e integração Google Drive Dossiês (SGEP / Docs PMRC).
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMostrarCodigo((v) => !v)}
              className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              {mostrarCodigo ? 'Ocultar código' : 'Visualizar código'}
            </button>
            <button
              type="button"
              onClick={() => void handleCopiarCodigo()}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
            >
              {copiado ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copiado ? 'Copiado!' : 'Copiar code.gs (1 clique)'}
            </button>
          </div>
        </div>

        {mostrarCodigo && (
          <textarea
            readOnly
            value={SGRH_GAS_CODE_GS}
            rows={14}
            onFocus={(e) => e.currentTarget.select()}
            className="w-full p-3 text-[11px] font-mono bg-slate-950 text-slate-100 rounded-lg border border-slate-800 leading-relaxed"
          />
        )}
      </div>

      {/* Configurações de Pastas no Google Drive (Admin autenticado) */}
      {isAdmin && isAuthenticated && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => void handleSalvarDriveFotos(e)}
            className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3"
          >
            <div className="flex items-start gap-2.5">
              <Image className="w-5 h-5 text-blue-900 shrink-0 mt-0.5" />
              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  Pasta de Fotos dos Candidatos e Servidores no Google Drive
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Define a Script Property <span className="font-mono">SERVER_PHOTOS_FOLDER_ID</span>{' '}
                  no Apps Script. O <span className="font-mono">code.gs</span> lê as imagens
                  diretamente pela conta proprietária da planilha, exibindo retratos e RG frente/verso
                  para toda a equipe do RH sem precisar de login Google individual.
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={photosFolderInput}
                onChange={(e) => setPhotosFolderInput(e.target.value)}
                placeholder="Cole o link da pasta de fotos no Drive (https://drive.google.com/drive/folders/...) ou o ID"
                className="flex-1 min-h-[40px] px-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg bg-white"
              />
              <button
                type="button"
                disabled={testandoPhotos || salvandoPhotos}
                onClick={() => void handleTestarDriveFotos()}
                className="min-h-[40px] inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg whitespace-nowrap"
              >
                {testandoPhotos ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <RefreshCw className="w-4 h-4" />
                )}
                Testar Pasta
              </button>
              <button
                type="submit"
                disabled={salvandoPhotos || testandoPhotos || !photosFolderInput.trim()}
                className="min-h-[40px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-50 rounded-lg whitespace-nowrap"
              >
                {salvandoPhotos ? <Loader2 className="w-4 h-4 animate-spin" /> : <Image className="w-4 h-4" />}
                Vincular Pasta de Fotos
              </button>
            </div>

            {photosFeedback && (
              <p
                className={`text-xs rounded-lg px-3 py-2 border ${
                  photosErro
                    ? 'text-rose-900 bg-rose-50 border-rose-200'
                    : 'text-emerald-900 bg-emerald-50 border-emerald-200'
                }`}
              >
                {photosFeedback}
              </p>
            )}
          </form>

          <form
            onSubmit={(e) => void handleSalvarDriveDossies(e)}
            className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3"
          >
            <div className="flex items-start gap-2.5">
              <FolderArchive className="w-5 h-5 text-blue-900 shrink-0 mt-0.5" />
              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  Pasta Raiz de Dossiês no Google Drive (Padrão SGEP e Docs PMRC)
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Define a Script Property <span className="font-mono">SERVER_DOSSIERS_FOLDER_ID</span>{' '}
                  no Apps Script. Os PDFs arquivados são compactados em <span className="font-mono">.zip</span>{' '}
                  na subpasta <span className="font-mono">{'{Nome} - {Matrícula}'}</span>.
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={driveFolderInput}
                onChange={(e) => setDriveFolderInput(e.target.value)}
                placeholder="Cole o link da pasta do Drive (https://drive.google.com/drive/folders/...) ou o ID"
                className="flex-1 min-h-[40px] px-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg bg-white"
              />
              <button
                type="submit"
                disabled={salvandoDrive || !driveFolderInput.trim()}
                className="min-h-[40px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-50 rounded-lg whitespace-nowrap"
              >
                {salvandoDrive ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                Vincular Pasta de Dossiês
              </button>
            </div>

            {driveFeedback && (
              <p className="text-xs text-blue-900 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2">
                {driveFeedback}
              </p>
            )}
          </form>
        </div>
      )}
    </div>
  );
}
