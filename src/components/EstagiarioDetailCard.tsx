import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Building2,
  Calendar,
  Camera,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Copy,
  CreditCard,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  GraduationCap,
  Landmark,
  Loader2,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  Send,
  ShieldCheck,
  UserCheck,
  X,
  ZoomIn,
} from 'lucide-react';
import type { ContratoEstagio, Estagiario, TutorEstagio } from '../types/database.ts';
import {
  calcularMesesAcumuladosContratos,
  calcularPrazoEfetivoContrato,
  formatarCPF,
  formatarDataBR,
  formatarMoedaBRL,
  verificarTeto24Meses,
} from '../services/domainRules.ts';
import { useDrivePhotos } from '../contexts/DrivePhotosContext.tsx';
import {
  extrairNomeArquivoLimpo,
  type CandidatoFotoRef,
  type DriveFotoEntry,
  type FotosCandidatoDriveResolvidas,
} from '../services/drivePhotosService.ts';
import { CandidatePhotoAvatar, GoogleMarkIcon } from './CandidatePhotoComponents.tsx';
import type { CentralDocumentosIntent } from '../services/pmrcPdfPrimitives.ts';

export const NIVEL_ESTAGIO_LABELS: Record<Estagiario['nivel'], string> = {
  medio: 'Ensino Médio',
  tecnico: 'Ensino Técnico',
  superior: 'Ensino Superior',
  pos_graduacao: 'Pós-Graduação',
};

export const STATUS_ESTAGIARIO_LABELS: Record<Estagiario['status'], string> = {
  ativo: 'Ativo',
  suspenso: 'Suspenso',
  desligado: 'Desligado',
};

export function estagiarioToFotoRef(e: Estagiario): CandidatoFotoRef {
  return {
    nome: e.nome,
    cpf: e.cpf,
    inscricao: e.inscricaoCiee || '',
    rg: e.rg,
    fotoArquivo: e.fotoEstagiario,
  };
}

function calcularIdade(dataIso?: string): number | null {
  if (!dataIso || !/^\d{4}-\d{2}-\d{2}$/.test(dataIso)) return null;
  const [y, m, d] = dataIso.split('-').map(Number);
  const hoje = new Date();
  let idade = hoje.getFullYear() - y;
  const mesAtual = hoje.getMonth() + 1;
  if (mesAtual < m || (mesAtual === m && hoje.getDate() < d)) idade--;
  return idade >= 0 && idade <= 120 ? idade : null;
}

function diasAteData(dataIso?: string): number | null {
  if (!dataIso || !/^\d{4}-\d{2}-\d{2}$/.test(dataIso)) return null;
  const alvo = new Date(`${dataIso}T12:00:00`);
  if (Number.isNaN(alvo.getTime())) return null;
  const hoje = new Date();
  hoje.setHours(12, 0, 0, 0);
  return Math.round((alvo.getTime() - hoje.getTime()) / (1000 * 60 * 60 * 24));
}

function useDriveFotoUrl(entry?: DriveFotoEntry): { url: string | null; carregando: boolean } {
  const { obterUrlFoto, obterUrlFotoEmCache } = useDrivePhotos();
  const [url, setUrl] = useState<string | null>(() => obterUrlFotoEmCache(entry));
  const [carregando, setCarregando] = useState(false);

  useEffect(() => {
    let ativo = true;
    if (!entry) {
      setUrl(null);
      setCarregando(false);
      return;
    }
    const cached = obterUrlFotoEmCache(entry);
    if (cached) {
      setUrl(cached);
      setCarregando(false);
      return;
    }
    setCarregando(true);
    void obterUrlFoto(entry).then((resolved) => {
      if (ativo) {
        setUrl(resolved);
        setCarregando(false);
      }
    });
    return () => {
      ativo = false;
    };
  }, [entry, obterUrlFoto, obterUrlFotoEmCache]);

  return { url, carregando };
}

// =============================================================================
// LIGHTBOX DE FOTO DO ESTAGIÁRIO (GOOGLE DRIVE SOB DEMANDA)
// =============================================================================

export function EstagiarioPhotoLightbox({
  estagiario,
  onClose,
}: {
  estagiario: Estagiario | null;
  onClose: () => void;
}) {
  const {
    conectado,
    conectando,
    pastaNome,
    pastaUrl,
    conectarDrive,
    buscarFotosCandidato,
    obterFotosEmCache,
  } = useDrivePhotos();

  const [resolvidas, setResolvidas] = useState<FotosCandidatoDriveResolvidas | null>(null);
  const [buscando, setBuscando] = useState(false);

  const fotoRef = useMemo(
    () => (estagiario ? estagiarioToFotoRef(estagiario) : null),
    [estagiario]
  );

  useEffect(() => {
    let ativo = true;
    if (!fotoRef || !conectado) {
      setResolvidas(null);
      setBuscando(false);
      return;
    }
    const cached = obterFotosEmCache(fotoRef);
    if (cached?.completo) {
      setResolvidas(cached);
      setBuscando(false);
      return;
    }
    if (cached) setResolvidas(cached);
    setBuscando(true);
    void buscarFotosCandidato(fotoRef).then((res) => {
      if (!ativo) return;
      setResolvidas(res);
      setBuscando(false);
    });
    return () => {
      ativo = false;
    };
  }, [fotoRef, conectado, obterFotosEmCache, buscarFotosCandidato]);

  async function handleRebuscar() {
    if (!fotoRef || !conectado) return;
    setBuscando(true);
    const res = await buscarFotosCandidato(fotoRef, true);
    setResolvidas(res);
    setBuscando(false);
  }

  const retratoState = useDriveFotoUrl(resolvidas?.retrato);

  if (!estagiario) return null;

  const arquivoLimpo = extrairNomeArquivoLimpo(estagiario.fotoEstagiario);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/65 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white border border-slate-200 rounded-xl shadow-2xl max-w-xl w-full overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-slate-900 truncate">{estagiario.nome}</h3>
            <p className="text-xs text-slate-500 truncate">
              {estagiario.secretaria}
              {estagiario.inscricaoCiee ? ` · CIEE ${estagiario.inscricaoCiee}` : ''} ·{' '}
              {estagiario.cpfMascarado}
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {conectado && (
              <button
                type="button"
                disabled={buscando}
                onClick={() => void handleRebuscar()}
                title="Atualizar busca no Google Drive"
                className="p-2 text-slate-500 hover:text-blue-900 hover:bg-slate-100 rounded-lg disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${buscando ? 'animate-spin' : ''}`} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar foto do estagiário"
              className="p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5 overflow-y-auto flex-1 flex flex-col items-center justify-center bg-slate-100 min-h-[320px]">
          {!conectado ? (
            <div className="max-w-md text-center space-y-3 bg-white border border-slate-200 rounded-xl p-6">
              <Cloud className="w-8 h-8 text-blue-900 mx-auto" />
              <p className="text-sm font-semibold text-slate-900">
                Conectar pasta de fotos no Google Drive
              </p>
              <p className="text-xs text-slate-600">
                As fotos dos estagiários são consultadas sob demanda na mesma pasta do RH no Google
                Drive utilizando o campo <span className="font-mono">fotoEstagiario</span>, CIEE,
                CPF ou Nome.
              </p>
              <button
                type="button"
                disabled={conectando}
                onClick={() => void conectarDrive()}
                className="min-h-[40px] px-4 py-2 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 shadow-xs rounded-lg inline-flex items-center gap-2"
              >
                {conectando ? (
                  <Loader2 className="w-4 h-4 animate-spin text-blue-900" />
                ) : (
                  <GoogleMarkIcon className="w-4 h-4" />
                )}
                Conectar Google Drive
              </button>
            </div>
          ) : buscando || retratoState.carregando ? (
            <div className="text-center space-y-2.5 bg-white border border-slate-200 rounded-xl px-8 py-7">
              <Loader2 className="w-7 h-7 animate-spin text-blue-900 mx-auto" />
              <p className="text-sm font-semibold text-slate-900">
                Buscando foto do estagiário no Google Drive...
              </p>
              <p className="text-xs text-slate-500">Pasta "{pastaNome}"</p>
            </div>
          ) : retratoState.url ? (
            <div className="w-full flex flex-col items-center gap-3">
              <img
                src={retratoState.url}
                alt={`Foto de ${estagiario.nome}`}
                referrerPolicy="no-referrer"
                className="max-h-[400px] max-w-full rounded-lg border border-slate-300 shadow-sm bg-white object-contain"
              />
              {resolvidas?.retrato && (
                <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] text-slate-600">
                  <span className="font-mono bg-white border border-slate-200 rounded-md px-2.5 py-1">
                    {pastaNome} / {resolvidas.retrato.fileName}
                  </span>
                  {resolvidas.retrato.webViewLink && (
                    <a
                      href={resolvidas.retrato.webViewLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-blue-900 hover:underline bg-white border border-slate-200 rounded-md px-2.5 py-1"
                    >
                      <ExternalLink className="w-3 h-3" />
                      Abrir no Drive
                    </a>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="max-w-md text-center space-y-2.5 bg-white border border-slate-200 rounded-xl p-6">
              <Camera className="w-7 h-7 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-slate-900">
                Foto não localizada na pasta "{pastaNome}"
              </p>
              {arquivoLimpo ? (
                <p className="text-xs text-slate-600">
                  Arquivo vinculado no cadastro:{' '}
                  <span className="font-mono font-semibold text-slate-900">{arquivoLimpo}</span>
                </p>
              ) : (
                <p className="text-xs text-slate-600">
                  Nenhum nome de arquivo informado em{' '}
                  <span className="font-mono">fotoEstagiario</span>. Você pode preencher esse campo
                  em <strong>Editar Cadastro</strong>.
                </p>
              )}
              {resolvidas?.erro ? (
                <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2.5">
                  {resolvidas.erro}
                </p>
              ) : (
                <div className="text-left bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-[11px] font-mono text-slate-700 space-y-1">
                  {(resolvidas?.chavesBuscadas ?? []).map((c) => (
                    <div key={c}>• {c}</div>
                  ))}
                </div>
              )}
              <div className="pt-1">
                <a
                  href={pastaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 text-xs font-medium text-blue-900 bg-blue-50 hover:bg-blue-100 rounded-lg inline-flex items-center gap-1.5"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  Conferir pasta no Drive
                </a>
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-slate-200 bg-white flex items-center justify-between text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
            Leitura sob demanda no Google Drive
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}

// =============================================================================
// CARD / DOSSIÊ COMPLETO DO ESTAGIÁRIO
// =============================================================================

export interface EstagiarioDetailCardProps {
  estagiario: Estagiario;
  contratos: ContratoEstagio[];
  tutorVinculado?: TutorEstagio | null;
  cpfVisivel: boolean;
  indiceAtual?: number;
  totalLista?: number;
  onAnterior?: () => void;
  onProximo?: () => void;
  onAlternarCpf: (estagiario: Estagiario) => void;
  onAbrirFotoLightbox: (estagiario: Estagiario) => void;
  onEditar: (estagiario: Estagiario) => void;
  onGerenciarContratos: (estagiario: Estagiario) => void;
  onGerarFichaPdf: (estagiario: Estagiario) => void;
  onGerarCartaPdf: (estagiario: Estagiario) => void;
  onGerarDeclaracaoPdf: (estagiario: Estagiario) => void;
  onEnviarDocsPmrc: (estagiario: Estagiario) => void;
  onAbrirFolhaPontoPdf: (estagiario: Estagiario) => void;
  onCopiarTexto: (valor: string, rotulo: string) => void;
  onAbrirTutor?: (tutorId: string) => void;
  onAbrirCentralDocumentos?: (intent: CentralDocumentosIntent) => void;
}

export function EstagiarioDetailCard({
  estagiario,
  contratos,
  tutorVinculado,
  cpfVisivel,
  indiceAtual,
  totalLista,
  onAnterior,
  onProximo,
  onAlternarCpf,
  onAbrirFotoLightbox,
  onEditar,
  onGerenciarContratos,
  onGerarFichaPdf,
  onGerarCartaPdf,
  onGerarDeclaracaoPdf,
  onEnviarDocsPmrc,
  onAbrirFolhaPontoPdf,
  onCopiarTexto,
  onAbrirTutor,
  onAbrirCentralDocumentos,
}: EstagiarioDetailCardProps) {
  const mesesEfetivos = useMemo(
    () => calcularMesesAcumuladosContratos(contratos, estagiario.mesesAcumuladosCnpj),
    [contratos, estagiario.mesesAcumuladosCnpj]
  );
  const teto = verificarTeto24Meses(mesesEfetivos, estagiario.pcd);
  const idade = calcularIdade(estagiario.dataNascimento);
  const fotoRef = useMemo(() => estagiarioToFotoRef(estagiario), [estagiario]);
  const fotoArquivoLimpo = extrairNomeArquivoLimpo(estagiario.fotoEstagiario);

  const percentualTeto = Math.min(100, (mesesEfetivos / 24) * 100);

  const contratoAtivo = useMemo(
    () => contratos.find((c) => c.ativo) || contratos[0] || null,
    [contratos]
  );
  const diasParaVencer = contratoAtivo ? diasAteData(contratoAtivo.dataFinal) : null;

  const statusTextClass =
    estagiario.status === 'ativo'
      ? 'text-emerald-700'
      : estagiario.status === 'suspenso'
        ? 'text-amber-700'
        : 'text-slate-500';

  const barraTetoClass = estagiario.pcd
    ? 'bg-blue-700'
    : teto.nivel === 'excedido'
      ? 'bg-rose-600'
      : teto.nivel === 'atencao'
        ? 'bg-amber-500'
        : 'bg-emerald-600';

  return (
    <aside className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
      {/* Barra superior com navegação entre fichas */}
      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
          Ficha do Estagiário
          {typeof indiceAtual === 'number' && typeof totalLista === 'number' && totalLista > 0 && (
            <span className="font-mono font-normal text-slate-500 ml-1.5 tabular-nums">
              {indiceAtual + 1} / {totalLista}
            </span>
          )}
        </span>
        {onAnterior && onProximo && typeof totalLista === 'number' && totalLista > 1 && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onAnterior}
              disabled={indiceAtual === 0}
              title="Estagiário anterior"
              className="p-1 text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 rounded disabled:opacity-30"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onProximo}
              disabled={indiceAtual === totalLista - 1}
              title="Próximo estagiário"
              className="p-1 text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 rounded disabled:opacity-30"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Cabeçalho com Foto 3x4 + Nome + Metadados limpos */}
      <div className="p-4 border-b border-slate-200 flex items-start gap-3.5">
        <div className="flex flex-col items-center gap-1 shrink-0">
          <CandidatePhotoAvatar
            candidato={fotoRef}
            size="lg"
            onOpenViewer={() => onAbrirFotoLightbox(estagiario)}
          />
          <button
            type="button"
            onClick={() => onAbrirFotoLightbox(estagiario)}
            className="text-[11px] font-medium text-blue-900 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
          >
            <ZoomIn className="w-3 h-3" />
            Foto
          </button>
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          <h3 className="text-base font-bold text-slate-900 leading-snug break-words">
            {estagiario.nome}
          </h3>
          <p className="text-xs text-slate-600">
            <span className={`font-semibold ${statusTextClass}`}>
              {STATUS_ESTAGIARIO_LABELS[estagiario.status]}
            </span>
            {' · '}
            <span>
              {estagiario.tipoRemuneracao === 'remunerado'
                ? 'Remunerado (CIEE)'
                : 'Obrigatório / Não Remunerado'}
            </span>
            {estagiario.pcd && (
              <>
                {' · '}
                <span className="font-semibold text-blue-900">PcD (Art. 11)</span>
              </>
            )}
          </p>
          <p className="text-xs text-slate-500">
            {estagiario.secretaria}
            {estagiario.setor ? ` · ${estagiario.setor}` : ''}
          </p>
          {fotoArquivoLimpo && (
            <p className="text-[11px] font-mono text-slate-400 truncate" title={estagiario.fotoEstagiario}>
              Foto Drive: {fotoArquivoLimpo}
            </p>
          )}
        </div>
      </div>

      {/* Ações rápidas principais */}
      <div className="px-4 py-3 bg-slate-50/70 border-b border-slate-200 flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => onEditar(estagiario)}
          className="min-h-[34px] px-2.5 py-1.5 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Edit3 className="w-3.5 h-3.5" />
          Editar
        </button>
        <button
          type="button"
          onClick={() => onGerenciarContratos(estagiario)}
          className="min-h-[34px] px-2.5 py-1.5 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Calendar className="w-3.5 h-3.5" />
          Contratos ({contratos.length})
        </button>
        <button
          type="button"
          onClick={() => onGerarFichaPdf(estagiario)}
          className="min-h-[34px] px-2.5 py-1.5 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <FileText className="w-3.5 h-3.5" />
          Ficha PDF
        </button>
        <button
          type="button"
          onClick={() => onGerarCartaPdf(estagiario)}
          className="min-h-[34px] px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <FileText className="w-3.5 h-3.5" />
          Carta PDF
        </button>
        <button
          type="button"
          onClick={() => onGerarDeclaracaoPdf(estagiario)}
          className="min-h-[34px] px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Award className="w-3.5 h-3.5" />
          Declaração PDF
        </button>
        <button
          type="button"
          onClick={() => onAbrirFolhaPontoPdf(estagiario)}
          className="min-h-[34px] px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <FileSpreadsheet className="w-3.5 h-3.5" />
          Ponto PDF
        </button>
        <button
          type="button"
          onClick={() => onEnviarDocsPmrc(estagiario)}
          className="min-h-[34px] px-2.5 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Send className="w-3.5 h-3.5" />
          Docs PMRC
        </button>
      </div>

      {/* Atalhos diretos para a Central de Documentos com este estagiário pré-selecionado */}
      {onAbrirCentralDocumentos && estagiario.id && (
        <div className="px-4 py-2.5 bg-blue-50/50 border-b border-slate-200 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-blue-950 uppercase tracking-wide">
              Emitir na Central de Documentos
            </span>
            <button
              type="button"
              onClick={() =>
                onAbrirCentralDocumentos({
                  categoria: 'estagios_relatorios',
                  estagiarioId: estagiario.id,
                  secretaria: estagiario.secretaria,
                  seiNup: estagiario.seiNup,
                  origemLabel: `Estagiário: ${estagiario.nome}`,
                })
              }
              className="text-[11px] font-semibold text-blue-900 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
            >
              Ver todos
              <ExternalLink className="w-3 h-3" />
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'ciee_abertura_vaga_estagio', label: 'Abertura Vaga CIEE' },
                { id: 'carta_apresentacao_estagiario', label: 'Carta Apresentação' },
                { id: 'solicitacao_abertura_conta_estagiario', label: 'Conta-Salário BB' },
                { id: 'folha_frequencia_estagiario', label: 'Folha Frequência' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() =>
                  onAbrirCentralDocumentos({
                    formId: item.id,
                    categoria: 'estagios_relatorios',
                    estagiarioId: estagiario.id,
                    secretaria: estagiario.secretaria,
                    seiNup: estagiario.seiNup,
                    origemLabel: `Estagiário: ${estagiario.nome}`,
                  })
                }
                className="px-2 py-1 text-[11px] font-medium text-blue-950 bg-white hover:bg-blue-100/70 border border-blue-200 rounded-md whitespace-nowrap shrink-0 transition-colors"
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Corpo rolável com todas as informações estruturadas */}
      <div className="p-4 space-y-4 text-xs">
        {/* Teto Legal 24 Meses */}
        <section className="space-y-1.5 pb-3 border-b border-slate-100">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-800">
              Teto Legal no CNPJ (Lei 11.788/2008)
            </span>
            <span
              className={`font-mono font-bold tabular-nums ${
                estagiario.pcd
                  ? 'text-blue-900'
                  : teto.nivel === 'excedido'
                    ? 'text-rose-700'
                    : teto.nivel === 'atencao'
                      ? 'text-amber-700'
                      : 'text-emerald-700'
              }`}
            >
              {mesesEfetivos.toFixed(1)} / 24,0 m
            </span>
          </div>
          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${barraTetoClass}`}
              style={{ width: `${Math.max(mesesEfetivos > 0 ? 4 : 0, percentualTeto)}%` }}
            />
          </div>
          <p className="text-[11px] text-slate-600">
            {teto.mensagem}
            {contratos.length > 0 && (
              <span className="text-slate-500">
                {' '}
                (soma exata de {contratos.length} contrato{contratos.length > 1 ? 's' : ''})
              </span>
            )}
          </p>
        </section>

        {/* Identificação & Contato */}
        <section className="space-y-2 pb-3 border-b border-slate-100">
          <h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            Identificação & Contato
          </h4>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2">
            <div>
              <dt className="text-[11px] text-slate-500">CPF</dt>
              <dd className="font-mono font-medium text-slate-900 tabular-nums flex items-center gap-1.5 mt-0.5">
                <span>{cpfVisivel ? formatarCPF(estagiario.cpf) : estagiario.cpfMascarado}</span>
                <button
                  type="button"
                  onClick={() => onAlternarCpf(estagiario)}
                  title={cpfVisivel ? 'Ocultar CPF' : 'Revelar CPF (auditoria LGPD)'}
                  className="text-slate-400 hover:text-slate-700"
                >
                  {cpfVisivel ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-slate-500">RG</dt>
              <dd className="font-mono text-slate-800 mt-0.5">{estagiario.rg || '—'}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-slate-500">Nascimento</dt>
              <dd className="text-slate-800 tabular-nums mt-0.5">
                {estagiario.dataNascimento ? formatarDataBR(estagiario.dataNascimento) : '—'}
                {idade !== null && <span className="text-slate-500"> ({idade} anos)</span>}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-slate-500">Sexo</dt>
              <dd className="text-slate-800 mt-0.5">{estagiario.sexo || '—'}</dd>
            </div>
          </dl>

          <div className="space-y-1.5 pt-1">
            {estagiario.telefone && (
              <div className="flex items-center justify-between gap-2 text-slate-700">
                <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                  <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="font-mono tabular-nums truncate">{estagiario.telefone}</span>
                </span>
                <button
                  type="button"
                  onClick={() => onCopiarTexto(estagiario.telefone || '', 'Telefone')}
                  className="text-slate-400 hover:text-blue-900 shrink-0"
                  title="Copiar telefone"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            {estagiario.email && (
              <div className="flex items-center justify-between gap-2 text-slate-700">
                <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                  <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="truncate">{estagiario.email}</span>
                </span>
                <button
                  type="button"
                  onClick={() => onCopiarTexto(estagiario.email || '', 'E-mail')}
                  className="text-slate-400 hover:text-blue-900 shrink-0"
                  title="Copiar e-mail"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            {estagiario.endereco && (
              <div className="flex items-start gap-1.5 text-slate-700">
                <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                <span className="leading-relaxed">{estagiario.endereco}</span>
              </div>
            )}
            {!estagiario.telefone && !estagiario.email && !estagiario.endereco && (
              <p className="text-[11px] text-slate-400 italic">
                Sem telefone, e-mail ou endereço cadastrado.
              </p>
            )}
          </div>
        </section>

        {/* Formação Acadêmica */}
        <section className="space-y-2 pb-3 border-b border-slate-100">
          <h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-500 inline-flex items-center gap-1.5">
            <GraduationCap className="w-3.5 h-3.5" />
            Formação Acadêmica
          </h4>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2">
            <div className="col-span-2">
              <dt className="text-[11px] text-slate-500">Instituição de Ensino / Polo</dt>
              <dd className="font-medium text-slate-900 mt-0.5">
                {estagiario.instituicaoEnsino || 'Não informada'}
              </dd>
            </div>
            <div className="col-span-2">
              <dt className="text-[11px] text-slate-500">Curso</dt>
              <dd className="font-medium text-slate-900 mt-0.5">
                {estagiario.curso || 'Não informado'}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-slate-500">Nível</dt>
              <dd className="text-slate-800 mt-0.5">{NIVEL_ESTAGIO_LABELS[estagiario.nivel]}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-slate-500">Período / Turno</dt>
              <dd className="text-slate-800 mt-0.5">
                {[estagiario.periodo, estagiario.turno].filter(Boolean).join(' · ') || '—'}
              </dd>
            </div>
          </dl>
        </section>

        {/* Lotação, Supervisão & Dados CIEE / Bancários */}
        <section className="space-y-2 pb-3 border-b border-slate-100">
          <h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-500 inline-flex items-center gap-1.5">
            <Building2 className="w-3.5 h-3.5" />
            Lotação, Tutoria & Dados CIEE
          </h4>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2">
            <div className="col-span-2">
              <dt className="text-[11px] text-slate-500">Secretaria / Setor</dt>
              <dd className="font-medium text-slate-900 mt-0.5">
                {estagiario.secretaria}
                {estagiario.setor ? ` · ${estagiario.setor}` : ''}
              </dd>
            </div>

            <div className="col-span-2">
              <dt className="text-[11px] text-slate-500">Tutor / Supervisor</dt>
              <dd className="mt-0.5">
                {estagiario.tutorNome || tutorVinculado ? (
                  <div className="space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-900 inline-flex items-center gap-1">
                        <UserCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                        {tutorVinculado?.nome || estagiario.tutorNome}
                      </span>
                      {tutorVinculado?.id && onAbrirTutor && (
                        <button
                          type="button"
                          onClick={() => onAbrirTutor(tutorVinculado.id!)}
                          className="text-[11px] font-medium text-blue-900 hover:underline whitespace-nowrap shrink-0"
                        >
                          Ver tutor →
                        </button>
                      )}
                    </div>
                    {tutorVinculado && (
                      <p className="text-[11px] text-slate-500">
                        {[
                          tutorVinculado.cargo,
                          tutorVinculado.matricula ? `Mat. ${tutorVinculado.matricula}` : null,
                          tutorVinculado.registroConselho,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    )}
                  </div>
                ) : (
                  <span className="text-amber-700 font-medium inline-flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    Sem tutor vinculado (Lei 11.788/2008, Art. 9º, III)
                  </span>
                )}
              </dd>
            </div>

            <div>
              <dt className="text-[11px] text-slate-500">Inscrição CIEE</dt>
              <dd className="font-mono text-slate-900 tabular-nums mt-0.5 flex items-center gap-1">
                <span className="truncate">{estagiario.inscricaoCiee || '—'}</span>
                {estagiario.inscricaoCiee && (
                  <button
                    type="button"
                    onClick={() => onCopiarTexto(estagiario.inscricaoCiee || '', 'Inscrição CIEE')}
                    className="text-slate-400 hover:text-blue-900 shrink-0"
                    title="Copiar inscrição CIEE"
                  >
                    <Copy className="w-3 h-3" />
                  </button>
                )}
              </dd>
            </div>

            <div>
              <dt className="text-[11px] text-slate-500">Processo SEI / NUP</dt>
              <dd className="font-mono text-slate-800 mt-0.5 truncate">
                {estagiario.seiNup || '—'}
              </dd>
            </div>

            <div>
              <dt className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                <CreditCard className="w-3 h-3" />
                Conta Bancária
              </dt>
              <dd className="font-mono text-slate-900 mt-0.5 flex items-center gap-1">
                <span className="truncate">{estagiario.contaBanco || '—'}</span>
                {estagiario.contaBanco && (
                  <button
                    type="button"
                    onClick={() => onCopiarTexto(estagiario.contaBanco || '', 'Conta Bancária')}
                    className="text-slate-400 hover:text-blue-900 shrink-0"
                    title="Copiar conta bancária"
                  >
                    <Copy className="w-3 h-3" />
                  </button>
                )}
              </dd>
            </div>

            <div>
              <dt className="text-[11px] text-slate-500">Última Folha de Ponto</dt>
              <dd className="text-slate-800 tabular-nums mt-0.5">
                {estagiario.ultimaFolhaPonto ? formatarDataBR(estagiario.ultimaFolhaPonto) : '—'}
              </dd>
            </div>
          </dl>
        </section>

        {/* Contratos Vinculados */}
        <section className="space-y-2 pb-3 border-b border-slate-100">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-500 inline-flex items-center gap-1.5">
              <Landmark className="w-3.5 h-3.5" />
              Contratos / TCEs ({contratos.length})
            </h4>
            <button
              type="button"
              onClick={() => onGerenciarContratos(estagiario)}
              className="text-[11px] font-semibold text-blue-900 hover:underline whitespace-nowrap"
            >
              + Novo / Gerenciar
            </button>
          </div>

          {contratos.length === 0 ? (
            <p className="text-[11px] text-slate-500">
              Nenhum contrato (TCE/Aditivo) lançado para este estagiário.
            </p>
          ) : (
            <div className="space-y-2">
              {diasParaVencer !== null && contratoAtivo?.ativo && diasParaVencer <= 60 && (
                <div
                  className={`p-2 rounded-lg border text-[11px] flex items-start gap-1.5 ${
                    diasParaVencer < 0
                      ? 'bg-rose-50 border-rose-200 text-rose-800'
                      : 'bg-amber-50 border-amber-200 text-amber-800'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>
                    {diasParaVencer < 0
                      ? `Contrato ${contratoAtivo.numeroContrato} vencido há ${Math.abs(diasParaVencer)} dia(s).`
                      : `Contrato ${contratoAtivo.numeroContrato} vence em ${diasParaVencer} dia(s) (${formatarDataBR(contratoAtivo.dataFinal)}).`}
                  </span>
                </div>
              )}

              {contratos.slice(0, 3).map((ctr) => (
                <div
                  key={ctr.id}
                  className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 truncate">
                      {ctr.numeroContrato}{' '}
                      <span className="font-normal text-slate-500 capitalize">
                        ({ctr.tipoContrato})
                      </span>
                    </span>
                    <span
                      className={`text-[11px] font-semibold shrink-0 ${
                        ctr.ativo ? 'text-emerald-700' : 'text-slate-500'
                      }`}
                    >
                      {ctr.ativo ? 'Ativo' : 'Encerrado'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 tabular-nums">
                    {formatarDataBR(ctr.dataInicio)} → {formatarDataBR(ctr.dataFinal)} ·{' '}
                    <strong>{calcularPrazoEfetivoContrato(ctr).toFixed(1)}m</strong>
                    {ctr.cargaHorariaDiaria ? ` · ${ctr.cargaHorariaDiaria}h/dia` : ''}
                  </p>
                  {ctr.regime === 'remunerado' && (
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      Bolsa {formatarMoedaBRL(ctr.valorBolsa)} · VT{' '}
                      {formatarMoedaBRL(ctr.valorTransporte)} · CIEE{' '}
                      {formatarMoedaBRL(ctr.valorTaxaCiee)}
                    </p>
                  )}
                </div>
              ))}

              {contratos.length > 3 && (
                <button
                  type="button"
                  onClick={() => onGerenciarContratos(estagiario)}
                  className="text-[11px] font-medium text-blue-900 hover:underline"
                >
                  Ver todos os {contratos.length} contratos →
                </button>
              )}
            </div>
          )}
        </section>

        {/* Observações */}
        {estagiario.observacoes && (
          <section className="space-y-1">
            <h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
              Observações
            </h4>
            <p className="text-xs text-slate-700 whitespace-pre-wrap leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-2.5">
              {estagiario.observacoes}
            </p>
          </section>
        )}
      </div>
    </aside>
  );
}
