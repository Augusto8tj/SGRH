import React, { useEffect, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Loader2,
  Mail,
  MapPin,
  Phone,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  User,
  UserCheck,
  X,
  ZoomIn,
} from 'lucide-react';
import type { Candidato, StatusCandidato } from '../types/database.ts';
import { formatarCPF, formatarDataBR } from '../services/domainRules.ts';
import { useDrivePhotos } from '../contexts/DrivePhotosContext.tsx';
import {
  extrairNomeArquivoLimpo,
  type DriveFotoEntry,
  type FotosCandidatoDriveResolvidas,
} from '../services/drivePhotosService.ts';
import { GoogleMarkIcon } from './CandidatePhotoComponents.tsx';

type TipoFoto = 'retrato' | 'frente' | 'verso';

const STATUS_LABELS: Record<StatusCandidato, string> = {
  habilitado: 'Aguardando convocação',
  convocado: 'Convocado',
  compareceu: 'Compareceu',
  nao_compareceu: 'Não compareceu',
  desistente: 'Desistente',
  documentacao_pendente: 'Documentação pendente',
  apto_posse: 'Apto para posse',
  empossado: 'Empossado',
  reclassificado: 'Reclassificado (Final de fila)',
  eliminado: 'Eliminado',
};

function iniciaisNome(nome: string): string {
  const partes = (nome || '').trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return '?';
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return `${partes[0][0]}${partes[partes.length - 1][0]}`.toUpperCase();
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

export interface OpcaoFiltroContagem {
  valor: string;
  total: number;
}

export interface CandidateDossierNavigatorModalProps {
  aberto: boolean;
  lista: Candidato[];
  indiceAtual: number;
  tituloLista: string;
  revelarCpfIds: Record<string, boolean>;
  exportandoZipId: string | null;
  // Filtros integrados dentro do Navegador (Edital -> Cargo -> Nome)
  editalFiltro: string;
  editaisDisponiveis: OpcaoFiltroContagem[];
  totalCandidatosGeral: number;
  cargoFiltro: string;
  cargosDisponiveis: OpcaoFiltroContagem[];
  totalCandidatosNoEdital: number;
  busca: string;
  temFiltrosAtivos: boolean;
  onChangeEdital: (edital: string) => void;
  onChangeCargo: (cargo: string) => void;
  onChangeBusca: (busca: string) => void;
  onLimparFiltros: () => void;
  onChangeIndice: (novoIndice: number) => void;
  onClose: () => void;
  onAlternarCpf: (candidato: Candidato) => void;
  onEditar: (candidato: Candidato) => void;
  onCopiarWhatsApp: (candidato: Candidato) => void;
  onBaixarPacote8Pdfs: (candidato: Candidato) => void;
  onAbrirDocsPmrc: (candidato: Candidato) => void;
  onAbrirPosse: (candidato: Candidato) => void;
}

export function CandidateDossierNavigatorModal({
  aberto,
  lista,
  indiceAtual,
  tituloLista,
  revelarCpfIds,
  exportandoZipId,
  editalFiltro,
  editaisDisponiveis,
  totalCandidatosGeral,
  cargoFiltro,
  cargosDisponiveis,
  totalCandidatosNoEdital,
  busca,
  temFiltrosAtivos,
  onChangeEdital,
  onChangeCargo,
  onChangeBusca,
  onLimparFiltros,
  onChangeIndice,
  onClose,
  onAlternarCpf,
  onEditar,
  onCopiarWhatsApp,
  onBaixarPacote8Pdfs,
  onAbrirDocsPmrc,
  onAbrirPosse,
}: CandidateDossierNavigatorModalProps) {
  const {
    conectado,
    conectando,
    pastaNome,
    pastaUrl,
    conectarDrive,
    obterFotosEmCache,
    buscarFotosCandidato,
    precarregarVizinhos,
  } = useDrivePhotos();
  const [fotoAmpliada, setFotoAmpliada] = useState<TipoFoto | null>(null);
  const [saltoInput, setSaltoInput] = useState('1');
  const [resolvidas, setResolvidas] = useState<FotosCandidatoDriveResolvidas | null>(null);
  const [buscandoFotos, setBuscandoFotos] = useState(false);

  const indiceSeguro = lista.length > 0 ? Math.max(0, Math.min(indiceAtual, lista.length - 1)) : 0;
  const candidato = aberto && lista.length > 0 ? lista[indiceSeguro] : null;

  // Busca direta sob demanda no Google Drive apenas para o candidato exibido agora
  useEffect(() => {
    let ativo = true;
    if (!aberto || !candidato || !conectado) {
      setResolvidas(null);
      setBuscandoFotos(false);
      return;
    }

    const cached = obterFotosEmCache(candidato);
    if (cached) {
      setResolvidas(cached);
      setBuscandoFotos(false);
      return;
    }

    setResolvidas(null);
    setBuscandoFotos(true);
    void buscarFotosCandidato(candidato).then((res) => {
      if (!ativo) return;
      setResolvidas(res);
      setBuscandoFotos(false);
    });

    return () => {
      ativo = false;
    };
  }, [aberto, candidato, conectado, obterFotosEmCache, buscarFotosCandidato]);

  // Pré-carrega de forma leve apenas o próximo (+1) e anterior (-1) ao navegar pelas fichas
  useEffect(() => {
    if (!aberto || !conectado || lista.length <= 1) return;
    const vizinhos: Candidato[] = [];
    if (indiceSeguro + 1 < lista.length) vizinhos.push(lista[indiceSeguro + 1]);
    if (indiceSeguro - 1 >= 0) vizinhos.push(lista[indiceSeguro - 1]);
    return precarregarVizinhos(vizinhos);
  }, [aberto, conectado, indiceSeguro, lista, precarregarVizinhos]);

  const retratoState = useDriveFotoUrl(resolvidas?.retrato);
  const frenteState = useDriveFotoUrl(resolvidas?.docFrente);
  const versoState = useDriveFotoUrl(resolvidas?.docVerso);
  const urlRetrato = retratoState.url;
  const urlFrente = frenteState.url;
  const urlVerso = versoState.url;

  useEffect(() => {
    setFotoAmpliada(null);
    setSaltoInput(lista.length > 0 ? String(indiceSeguro + 1) : '0');
  }, [indiceSeguro, lista.length, candidato?.id]);

  // Navegação por teclado (← Anterior, → Próximo, Esc Fechar zoom ou ficha)
  useEffect(() => {
    if (!aberto) return;

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (fotoAmpliada) {
          setFotoAmpliada(null);
        } else {
          onClose();
        }
        return;
      }

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') {
        return;
      }

      if (fotoAmpliada) {
        const ordem: TipoFoto[] = ['retrato', 'frente', 'verso'];
        const idx = ordem.indexOf(fotoAmpliada);
        if (e.key === 'ArrowLeft' && idx > 0) {
          e.preventDefault();
          setFotoAmpliada(ordem[idx - 1]);
        } else if (e.key === 'ArrowRight' && idx < ordem.length - 1) {
          e.preventDefault();
          setFotoAmpliada(ordem[idx + 1]);
        }
        return;
      }

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (indiceSeguro > 0) onChangeIndice(indiceSeguro - 1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (indiceSeguro < lista.length - 1) onChangeIndice(indiceSeguro + 1);
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [aberto, fotoAmpliada, indiceSeguro, lista.length, onChangeIndice, onClose]);

  if (!aberto) return null;

  const temAnterior = lista.length > 0 && indiceSeguro > 0;
  const temProximo = lista.length > 0 && indiceSeguro < lista.length - 1;
  const cpfVisivel = Boolean(candidato?.id && revelarCpfIds[candidato.id]);

  function handleSaltarParaIndice(e: React.FormEvent) {
    e.preventDefault();
    if (lista.length === 0) return;
    const num = Number.parseInt(saltoInput, 10);
    if (!Number.isFinite(num)) return;
    const clamped = Math.max(1, Math.min(lista.length, num));
    onChangeIndice(clamped - 1);
  }

  const statusColor = !candidato
    ? 'text-slate-700'
    : candidato.status === 'empossado'
      ? 'text-emerald-800'
      : candidato.naoCompareceu ||
          candidato.status === 'desistente' ||
          candidato.status === 'eliminado'
        ? 'text-rose-700'
        : candidato.convocado
          ? 'text-blue-900'
          : 'text-slate-700';

  const etapasPresenca = candidato
    ? [
        candidato.convocado ? 'Convocado' : 'Não convocado',
        candidato.compareceu ? 'Compareceu' : null,
        candidato.naoCompareceu ? 'Não compareceu' : null,
        candidato.documentacaoOk ? 'Documentação OK' : null,
        candidato.exameMedicoOk ? 'Exame médico OK' : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : '';

  const fotosSlots: Array<{
    tipo: TipoFoto;
    titulo: string;
    url: string | null;
    carregando: boolean;
    entry?: DriveFotoEntry;
    linkLegado?: string;
  }> = [
    {
      tipo: 'retrato',
      titulo: 'Foto 3x4',
      url: urlRetrato,
      carregando: buscandoFotos || retratoState.carregando,
      entry: resolvidas?.retrato,
      linkLegado: candidato?.fotoArquivo,
    },
    {
      tipo: 'frente',
      titulo: 'Doc. Frente',
      url: urlFrente,
      carregando: buscandoFotos || frenteState.carregando,
      entry: resolvidas?.docFrente,
      linkLegado: candidato?.fotoDocFrente,
    },
    {
      tipo: 'verso',
      titulo: 'Doc. Verso',
      url: urlVerso,
      carregando: buscandoFotos || versoState.carregando,
      entry: resolvidas?.docVerso,
      linkLegado: candidato?.fotoDocVerso,
    },
  ];

  const slotAmpliado = fotoAmpliada ? fotosSlots.find((s) => s.tipo === fotoAmpliada) : null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/65 flex items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white sm:border border-slate-200 rounded-none sm:rounded-xl shadow-2xl max-w-5xl w-full h-[100dvh] sm:h-auto sm:max-h-[94vh] overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabeçalho com navegação estilo Access (◀ Anterior / Contador / Próximo ▶) */}
        <div className="px-4 sm:px-5 py-3 border-b border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex items-start justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <p className="text-[11px] sm:text-xs text-slate-500 truncate">
                Navegador de Fichas · {tituloLista}
              </p>
              <h2 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                {candidato ? candidato.nome : 'Nenhum candidato no filtro atual'}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar ficha"
              className="sm:hidden min-w-[40px] min-h-[40px] inline-flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded-lg shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-2">
            <button
              type="button"
              disabled={!temAnterior}
              onClick={() => temAnterior && onChangeIndice(indiceSeguro - 1)}
              className="min-h-[42px] sm:min-h-[38px] px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg inline-flex items-center gap-1 whitespace-nowrap"
            >
              <ChevronLeft className="w-4 h-4" />
              Anterior
            </button>

            <form
              onSubmit={handleSaltarParaIndice}
              className="inline-flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2 sm:px-2.5 py-1 text-xs text-slate-600 tabular-nums"
            >
              <span className="hidden sm:inline">Ficha</span>
              <input
                type="number"
                min={lista.length > 0 ? 1 : 0}
                max={lista.length}
                disabled={lista.length === 0}
                value={saltoInput}
                onChange={(e) => setSaltoInput(e.target.value)}
                onBlur={() => {
                  if (lista.length === 0) return;
                  const num = Number.parseInt(saltoInput, 10);
                  if (Number.isFinite(num) && num >= 1 && num <= lista.length) {
                    if (num - 1 !== indiceSeguro) onChangeIndice(num - 1);
                  } else {
                    setSaltoInput(String(indiceSeguro + 1));
                  }
                }}
                aria-label="Número da ficha"
                className="w-12 sm:w-14 text-center font-mono font-semibold text-slate-900 bg-slate-50 border border-slate-200 rounded px-1 py-0.5 focus:outline-none focus:border-blue-900 disabled:opacity-50"
              />
              <span>/ {lista.length.toLocaleString('pt-BR')}</span>
            </form>

            <button
              type="button"
              disabled={!temProximo}
              onClick={() => temProximo && onChangeIndice(indiceSeguro + 1)}
              className="min-h-[42px] sm:min-h-[38px] px-3 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg inline-flex items-center gap-1 whitespace-nowrap"
            >
              Próximo
              <ChevronRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar ficha"
              className="hidden sm:inline-flex p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded-lg ml-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Barra de Filtros Rápidos dentro do Navegador (Edital, Cargo e Nome) */}
        <div className="px-5 py-2.5 border-b border-slate-200 bg-white">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
            <div className="md:col-span-4">
              <select
                aria-label="Filtrar por edital"
                value={editalFiltro}
                onChange={(e) => onChangeEdital(e.target.value)}
                className="w-full min-h-[38px] px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
              >
                <option value="">Todos os editais ({totalCandidatosGeral})</option>
                {editaisDisponiveis.map((ed) => (
                  <option key={ed.valor} value={ed.valor}>
                    {ed.valor} ({ed.total})
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-4">
              <select
                aria-label="Filtrar por cargo"
                value={cargoFiltro}
                onChange={(e) => onChangeCargo(e.target.value)}
                className="w-full min-h-[38px] px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
              >
                <option value="">Todos os cargos ({totalCandidatosNoEdital})</option>
                {cargosDisponiveis.map((cg) => (
                  <option key={cg.valor} value={cg.valor}>
                    {cg.valor} ({cg.total})
                  </option>
                ))}
              </select>
            </div>

            <div className={temFiltrosAtivos ? 'md:col-span-3' : 'md:col-span-4'}>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={busca}
                  onChange={(e) => onChangeBusca(e.target.value)}
                  placeholder="Filtrar por nome, CPF ou inscrição..."
                  className="w-full min-h-[38px] pl-8 pr-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                />
              </div>
            </div>

            {temFiltrosAtivos && (
              <div className="md:col-span-1 flex justify-end">
                <button
                  type="button"
                  onClick={onLimparFiltros}
                  title="Limpar filtros"
                  className="min-h-[38px] w-full px-2.5 py-1.5 text-xs font-medium text-blue-900 bg-blue-50 hover:bg-blue-100 rounded-lg inline-flex items-center justify-center gap-1 whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span className="md:hidden lg:inline">Limpar</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Corpo da Ficha */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6">
          {!candidato ? (
            <div className="py-16 text-center space-y-3">
              <Search className="w-9 h-9 text-slate-300 mx-auto" />
              <p className="text-sm font-semibold text-slate-800">
                Nenhum candidato corresponde aos filtros selecionados
              </p>
              <p className="text-xs text-slate-500">
                Ajuste o edital, o cargo ou o nome pesquisado na barra acima.
              </p>
              {temFiltrosAtivos && (
                <button
                  type="button"
                  onClick={onLimparFiltros}
                  className="min-h-[38px] px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg inline-flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Limpar filtros
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Coluna Esquerda: As 3 Fotos Compactas (Faixa de 3 fotos no celular; 3x4 + 2 miniaturas no desktop) */}
              <div className="lg:col-span-4 space-y-3">
                {/* Faixa horizontal compacta das 3 fotos em telas pequenas (< lg) */}
                <div className="grid grid-cols-3 gap-2 lg:hidden">
                  {fotosSlots.map((slot) => (
                    <div key={slot.tipo}>
                      <p className="text-[11px] font-semibold text-slate-700 mb-1 truncate">
                        {slot.titulo}
                      </p>
                      <button
                        type="button"
                        disabled={!slot.url}
                        onClick={() => slot.url && setFotoAmpliada(slot.tipo)}
                        className={`group relative w-full h-24 bg-slate-100 border border-slate-200 rounded-lg overflow-hidden flex items-center justify-center p-1 transition-colors ${
                          slot.url ? 'cursor-zoom-in active:border-blue-600' : 'cursor-default'
                        }`}
                      >
                        {slot.url ? (
                          <img
                            src={slot.url}
                            alt={`${candidato.nome} — ${slot.titulo}`}
                            className="w-full h-full object-contain rounded bg-white"
                          />
                        ) : slot.carregando ? (
                          <Loader2 className="w-4 h-4 animate-spin text-blue-900" />
                        ) : slot.tipo === 'retrato' ? (
                          <div className="w-9 h-9 rounded-full bg-slate-200 text-slate-600 font-bold text-xs flex items-center justify-center">
                            {iniciaisNome(candidato.nome)}
                          </div>
                        ) : (
                          <ImageIcon className="w-4 h-4 text-slate-300" />
                        )}
                      </button>
                    </div>
                  ))}
                </div>

                {/* Layout Desktop das 3 fotos (lg+) */}
                <div className="hidden lg:block space-y-3">
                  {/* Foto 3x4 Principal Compacta */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-semibold text-slate-700">Foto 3x4</span>
                      {urlRetrato && (
                        <span className="text-[11px] text-blue-900 font-medium">
                          Clique para ampliar
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={!urlRetrato}
                      onClick={() => urlRetrato && setFotoAmpliada('retrato')}
                      className={`group relative w-full h-44 bg-slate-100 border border-slate-200 rounded-lg overflow-hidden flex items-center justify-center p-2 transition-colors ${
                        urlRetrato
                          ? 'cursor-zoom-in hover:border-blue-600'
                          : 'cursor-default'
                      }`}
                    >
                      {urlRetrato ? (
                        <>
                          <img
                            src={urlRetrato}
                            alt={`${candidato.nome} — Foto 3x4`}
                            className="w-full h-full object-contain rounded bg-white"
                          />
                          <span className="absolute inset-0 bg-slate-900/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                            <span className="px-2.5 py-1 rounded-md bg-white/95 text-slate-900 text-xs font-semibold inline-flex items-center gap-1 shadow-xs">
                              <ZoomIn className="w-3.5 h-3.5 text-blue-900" />
                              Ampliar
                            </span>
                          </span>
                        </>
                      ) : buscandoFotos || retratoState.carregando ? (
                        <div className="text-center space-y-2 px-3">
                          <Loader2 className="w-6 h-6 animate-spin text-blue-900 mx-auto" />
                          <p className="text-[11px] text-slate-500">
                            Buscando no Google Drive...
                          </p>
                        </div>
                      ) : (
                        <div className="text-center space-y-1.5 px-3">
                          <div className="w-12 h-12 rounded-full bg-slate-200 text-slate-600 font-bold text-base flex items-center justify-center mx-auto">
                            {iniciaisNome(candidato.nome)}
                          </div>
                          <p className="text-[11px] text-slate-500">
                            {conectado
                              ? 'Foto 3x4 não localizada'
                              : 'Google Drive desconectado'}
                          </p>
                        </div>
                      )}
                    </button>
                    {(resolvidas?.retrato || candidato.fotoArquivo) && (
                      <p
                        className="text-[10px] font-mono text-slate-400 truncate mt-1"
                        title={resolvidas?.retrato?.fileName || candidato.fotoArquivo}
                      >
                        {resolvidas?.retrato
                          ? resolvidas.retrato.fileName
                          : `Ref.: ${extrairNomeArquivoLimpo(candidato.fotoArquivo)}`}
                      </p>
                    )}
                  </div>

                  {/* Doc. Frente e Doc. Verso lado a lado em miniaturas clicáveis */}
                  <div className="grid grid-cols-2 gap-2.5">
                    {fotosSlots.slice(1).map((slot) => (
                      <div key={slot.tipo}>
                        <p className="text-xs font-semibold text-slate-700 mb-1">{slot.titulo}</p>
                        <button
                          type="button"
                          disabled={!slot.url}
                          onClick={() => slot.url && setFotoAmpliada(slot.tipo)}
                          className={`group relative w-full h-28 bg-slate-100 border border-slate-200 rounded-lg overflow-hidden flex items-center justify-center p-1.5 transition-colors ${
                            slot.url
                              ? 'cursor-zoom-in hover:border-blue-600'
                              : 'cursor-default'
                          }`}
                        >
                          {slot.url ? (
                            <>
                              <img
                                src={slot.url}
                                alt={`${candidato.nome} — ${slot.titulo}`}
                                className="w-full h-full object-contain rounded bg-white"
                              />
                              <span className="absolute inset-0 bg-slate-900/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                <ZoomIn className="w-4 h-4 text-white" />
                              </span>
                            </>
                          ) : slot.carregando ? (
                            <Loader2 className="w-4 h-4 animate-spin text-blue-900" />
                          ) : (
                            <div className="text-center space-y-1 px-1">
                              <ImageIcon className="w-5 h-5 text-slate-300 mx-auto" />
                              <p className="text-[10px] text-slate-400 leading-tight">
                                {conectado ? 'Não localizada' : 'Sem Drive'}
                              </p>
                            </div>
                          )}
                        </button>
                        {(slot.entry || slot.linkLegado) && (
                          <p
                            className="text-[10px] font-mono text-slate-400 truncate mt-1"
                            title={slot.entry?.fileName || slot.linkLegado}
                          >
                            {slot.entry
                              ? slot.entry.fileName
                              : `Ref.: ${extrairNomeArquivoLimpo(slot.linkLegado)}`}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Conexão sob demanda com o Google Drive */}
                {!conectado ? (
                  <div className="border-t border-slate-200 pt-3 space-y-2">
                    <p className="text-[11px] text-slate-600 leading-relaxed flex items-center gap-1.5">
                      <Cloud className="w-3.5 h-3.5 text-blue-900 shrink-0" />
                      <span>Busca direta sob demanda na pasta do Google Drive</span>
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={conectando}
                        onClick={() => void conectarDrive()}
                        className="min-h-[34px] flex-1 px-2.5 py-1 text-[11px] font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 shadow-2xs rounded-md inline-flex items-center justify-center gap-1.5"
                      >
                        {conectando ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-900" />
                        ) : (
                          <GoogleMarkIcon className="w-3.5 h-3.5" />
                        )}
                        Conectar Google Drive
                      </button>
                      <a
                        href={pastaUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Abrir pasta no Google Drive"
                        className="min-h-[34px] px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md inline-flex items-center gap-1"
                      >
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-400 flex items-center gap-1.5 pt-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    <span className="truncate">
                      Drive "{pastaNome}" · Setas ← e → navegam fichas
                    </span>
                  </p>
                )}
              </div>

              {/* Coluna Direita: Ficha Completa de Consulta */}
              <div className="lg:col-span-8 space-y-6">
                {/* Bloco 1: Cargo, Edital e Classificação nas 3 Listas */}
                <div className="space-y-4">
                  <div>
                    <p className="text-xs font-medium text-slate-500">{candidato.editalCodigo}</p>
                    <h3 className="text-xl font-bold text-slate-900 mt-0.5">{candidato.cargoNome}</h3>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 mt-1.5 font-mono tabular-nums">
                      <span>Inscrição: {candidato.inscricao || 'Não informada'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1.5">
                        CPF: {cpfVisivel ? formatarCPF(candidato.cpf) : candidato.cpfMascarado}
                        <button
                          type="button"
                          onClick={() => onAlternarCpf(candidato)}
                          title={cpfVisivel ? 'Ocultar CPF' : 'Revelar CPF (auditoria LGPD)'}
                          className="text-slate-400 hover:text-blue-900"
                        >
                          {cpfVisivel ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </span>
                      {candidato.rg && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>RG: {candidato.rg}</span>
                        </>
                      )}
                      {candidato.dataNascimento && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Nasc.: {formatarDataBR(candidato.dataNascimento)}</span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Classificação nas 3 Listas + Nota */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-200">
                    <div>
                      <p className="text-[11px] font-medium text-slate-500">Ampla Concorrência</p>
                      <p className="text-xl font-bold font-mono text-slate-900 tabular-nums mt-0.5">
                        {candidato.posicaoAmpla ? `${candidato.posicaoAmpla}º` : '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-medium text-slate-500">Cota Racial</p>
                      <p className="text-xl font-bold font-mono text-blue-900 tabular-nums mt-0.5">
                        {candidato.posicaoCotaRacial ? `${candidato.posicaoCotaRacial}º` : '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-medium text-slate-500">Lista PcD</p>
                      <p className="text-xl font-bold font-mono text-blue-900 tabular-nums mt-0.5">
                        {candidato.posicaoPcd ? `${candidato.posicaoPcd}º` : '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-medium text-slate-500">Nota Final</p>
                      <p className="text-xl font-bold font-mono text-slate-900 tabular-nums mt-0.5">
                        {candidato.notaFinal !== undefined && candidato.notaFinal !== null
                          ? candidato.notaFinal.toFixed(2).replace('.', ',')
                          : '—'}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Bloco 2: Situação, Convocação, Processo e Secretaria */}
                <div className="pt-5 border-t border-slate-200 space-y-3">
                  <h4 className="text-xs font-semibold text-slate-500">
                    Situação e histórico de convocação
                  </h4>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
                    <div>
                      <p className="text-xs text-slate-500">Situação atual</p>
                      <p className={`font-semibold mt-0.5 ${statusColor}`}>
                        {STATUS_LABELS[candidato.status] || candidato.status}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">{etapasPresenca}</p>
                    </div>

                    <div>
                      <p className="text-xs text-slate-500">Secretaria de destino / lotação</p>
                      <p className="font-medium text-slate-900 mt-0.5">
                        {candidato.secretariaDestino || 'Não atribuída'}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-slate-500">Processo / Solicitação / SEI</p>
                      <p className="font-mono text-xs text-slate-900 mt-0.5 tabular-nums">
                        {[
                          candidato.processoSolicitacao
                            ? `Proc. ${candidato.processoSolicitacao}`
                            : null,
                          candidato.seiNup && candidato.seiNup !== candidato.processoSolicitacao
                            ? `SEI ${candidato.seiNup}`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'Sem processo vinculado'}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-slate-500">Numeração / Evento de comparecimento</p>
                      <p className="text-xs font-medium text-slate-900 mt-0.5">
                        {[candidato.numeracaoConvocacao, candidato.eventoComparecimento]
                          .filter(Boolean)
                          .join(' · ') || 'Sem registro de convocação'}
                      </p>
                    </div>
                  </div>

                  {(candidato.desistenciaDecretoNumero ||
                    candidato.desistenciaMemorandoNumero ||
                    candidato.desistenciaProcessoNumero ||
                    candidato.desistenciaMotivo ||
                    candidato.portariaNomeacaoNumero ||
                    candidato.processoAdmissao ||
                    candidato.outrosDocumentosRef) && (
                    <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                        Decretos, Portarias e Documentos Relacionados
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2 text-xs">
                        {(candidato.desistenciaDecretoNumero || candidato.desistenciaDecretoData) && (
                          <div>
                            <p className="text-[11px] text-slate-500">Decreto de Desistência</p>
                            <p className="font-mono font-semibold text-amber-900 mt-0.5">
                              {candidato.desistenciaDecretoNumero || '—'}
                              {candidato.desistenciaDecretoData
                                ? ` · ${formatarDataBR(candidato.desistenciaDecretoData)}`
                                : ''}
                              {candidato.desistenciaDecretoDiarioOficial
                                ? ` (${candidato.desistenciaDecretoDiarioOficial})`
                                : ''}
                            </p>
                          </div>
                        )}
                        {(candidato.desistenciaMemorandoNumero ||
                          candidato.desistenciaProcessoNumero) && (
                          <div>
                            <p className="text-[11px] text-slate-500">
                              Memorando / Processo de Desistência
                            </p>
                            <p className="font-mono text-slate-800 mt-0.5">
                              {[
                                candidato.desistenciaMemorandoNumero,
                                candidato.desistenciaProcessoNumero
                                  ? `Proc. ${candidato.desistenciaProcessoNumero}`
                                  : null,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          </div>
                        )}
                        {(candidato.portariaNomeacaoNumero || candidato.portariaNomeacaoData) && (
                          <div>
                            <p className="text-[11px] text-slate-500">
                              Portaria / Decreto de Nomeação
                            </p>
                            <p className="font-mono font-semibold text-emerald-900 mt-0.5">
                              {candidato.portariaNomeacaoNumero || '—'}
                              {candidato.portariaNomeacaoData
                                ? ` · ${formatarDataBR(candidato.portariaNomeacaoData)}`
                                : ''}
                            </p>
                          </div>
                        )}
                        {candidato.processoAdmissao && (
                          <div>
                            <p className="text-[11px] text-slate-500">Processo de Admissão</p>
                            <p className="font-mono text-slate-800 mt-0.5">
                              {candidato.processoAdmissao}
                            </p>
                          </div>
                        )}
                        {candidato.desistenciaMotivo && (
                          <div className="sm:col-span-2">
                            <p className="text-[11px] text-slate-500">Motivo da Desistência</p>
                            <p className="text-slate-800 mt-0.5">{candidato.desistenciaMotivo}</p>
                          </div>
                        )}
                        {candidato.outrosDocumentosRef && (
                          <div className="sm:col-span-2">
                            <p className="text-[11px] text-slate-500">
                              Outros Documentos Relacionados
                            </p>
                            <p className="text-slate-800 mt-0.5">{candidato.outrosDocumentosRef}</p>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Bloco 3: Contato, Endereço e Observações */}
                <div className="pt-5 border-t border-slate-200 space-y-3">
                  <h4 className="text-xs font-semibold text-slate-500">Contato e endereço</h4>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
                    <div className="flex items-start gap-2">
                      <Phone className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <p className="text-xs text-slate-500">Telefone / WhatsApp</p>
                        <p className="font-mono text-xs text-slate-900 tabular-nums mt-0.5">
                          {candidato.telefone || 'Não informado'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start gap-2">
                      <Mail className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <p className="text-xs text-slate-500">E-mail</p>
                        <p className="text-xs text-slate-900 truncate mt-0.5">
                          {candidato.email || 'Não informado'}
                        </p>
                      </div>
                    </div>

                    <div className="sm:col-span-2 flex items-start gap-2">
                      <MapPin className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <p className="text-xs text-slate-500">Endereço residencial</p>
                        <p className="text-xs text-slate-900 mt-0.5 leading-relaxed">
                          {candidato.endereco || 'Não informado'}
                        </p>
                      </div>
                    </div>
                  </div>

                  {candidato.observacoes && (
                    <div className="pt-2">
                      <p className="text-xs text-slate-500">Observações e histórico legado</p>
                      <p className="text-xs text-slate-700 mt-1 whitespace-pre-line leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-3">
                        {candidato.observacoes}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Rodapé de Ações Rápidas */}
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {candidato && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onEditar(candidato);
                  }}
                  className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Editar cadastro
                </button>

                <button
                  type="button"
                  onClick={() => onCopiarWhatsApp(candidato)}
                  className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Copy className="w-3.5 h-3.5" />
                  WhatsApp
                </button>

                <button
                  type="button"
                  onClick={() => onBaixarPacote8Pdfs(candidato)}
                  disabled={exportandoZipId === candidato.id}
                  className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-blue-900 bg-blue-50 hover:bg-blue-100 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  {exportandoZipId === candidato.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  8 PDFs (.zip)
                </button>

                <button
                  type="button"
                  onClick={() => onAbrirDocsPmrc(candidato)}
                  className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" />
                  Docs PMRC
                </button>

                {candidato.status !== 'empossado' && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onAbrirPosse(candidato);
                    }}
                    className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    Posse / SGEP
                  </button>
                )}
              </>
            )}
          </div>

          <div className="flex items-center gap-2">
            {!conectado && (
              <button
                type="button"
                disabled={conectando}
                onClick={() => void conectarDrive()}
                className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-blue-900 hover:bg-blue-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Camera className="w-3.5 h-3.5" />
                Conectar Google Drive
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-200/80 hover:bg-slate-200 rounded-lg whitespace-nowrap"
            >
              Fechar
            </button>
          </div>
        </div>
      </div>

      {/* Lightbox de Ampliação em 1 Clique sobre o Navegador */}
      {fotoAmpliada && candidato && slotAmpliado && (
        <div
          className="fixed inset-0 z-[60] bg-slate-950/85 flex flex-col items-center justify-center p-4"
          onClick={(e) => {
            e.stopPropagation();
            setFotoAmpliada(null);
          }}
        >
          <div
            className="max-w-4xl w-full flex flex-col gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-white">
              <div className="min-w-0">
                <p className="text-sm font-semibold truncate">{candidato.nome}</p>
                <p className="text-xs text-slate-300 truncate">
                  {slotAmpliado.titulo}
                  {slotAmpliado.entry ? ` · ${pastaNome} / ${slotAmpliado.entry.fileName}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {fotosSlots.map((s) => (
                  <button
                    key={s.tipo}
                    type="button"
                    disabled={!s.url}
                    onClick={() => s.url && setFotoAmpliada(s.tipo)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      fotoAmpliada === s.tipo
                        ? 'bg-white text-slate-900'
                        : 'bg-white/10 text-white hover:bg-white/20 disabled:opacity-35 disabled:cursor-not-allowed'
                    }`}
                  >
                    {s.titulo}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setFotoAmpliada(null)}
                  aria-label="Fechar ampliação"
                  className="p-2 ml-1 text-white/80 hover:text-white hover:bg-white/15 rounded-lg"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="bg-slate-900/70 border border-white/15 rounded-xl p-3 flex items-center justify-center min-h-[320px] max-h-[80vh]">
              {slotAmpliado.url ? (
                <img
                  src={slotAmpliado.url}
                  alt={`${candidato.nome} — ${slotAmpliado.titulo} ampliada`}
                  className="max-h-[75vh] max-w-full object-contain rounded-lg bg-white"
                />
              ) : (
                <div className="text-center text-slate-300 space-y-2 py-12">
                  <User className="w-8 h-8 mx-auto text-slate-400" />
                  <p className="text-xs">Imagem não disponível para ampliação.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
