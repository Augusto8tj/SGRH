import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  Delete,
  FileCheck2,
  Home,
  Keyboard,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  Smartphone,
  UserCheck,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { BRASAO_PMRC_URL } from '../services/templatesCatalog.ts';
import {
  buscarDadosPublicosTotem,
  normalizarChaveTexto,
  obterUrlPublicaTotem,
  TOTEM_CONFIG_PADRAO,
  type GrupoSituacaoTotem,
  type TotemCandidatoPublico,
  type TotemCargoResumo,
  type TotemEditalResumo,
  type TotemPublicoSnapshot,
} from '../services/totemPublicoService.ts';

interface TotemPublicoPageProps {
  /** Exibido somente quando aberto em modo prévia a partir do SGRH/Login (?preview=1). */
  isPreview?: boolean;
  onSairPreview?: () => void;
}

type AbaPrincipalTotem = 'buscar' | 'editais';
type FiltroListaFila = 'todas' | 'ampla' | 'cota' | 'pcd';
type FiltroGrupoFila = 'todos' | GrupoSituacaoTotem;

const TECLADO_LINHAS = [
  ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', 'Ç'],
  ['Z', 'X', 'C', 'V', 'B', 'N', 'M'],
];

const TIPO_CONVOCACAO_LABELS: Record<string, string> = {
  efetiva: 'Convocação Efetiva',
  temporaria: 'Contratação Temporária',
  nao_convocado: 'Não convocado',
};

function formatarDataHoraPtBr(iso?: string): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatarDataSimples(valor?: string): string {
  if (!valor) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(valor)) {
    const [ano, mes, dia] = valor.slice(0, 10).split('-');
    return `${dia}/${mes}/${ano}`;
  }
  return valor;
}

function estiloSituacao(grupo: GrupoSituacaoTotem): {
  bg: string;
  text: string;
  border: string;
  icon: React.ReactNode;
  explicacao: string;
} {
  switch (grupo) {
    case 'empossado':
      return {
        bg: 'bg-emerald-50',
        text: 'text-emerald-900',
        border: 'border-emerald-200',
        icon: <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />,
        explicacao: 'Candidato(a) já empossado(a) ou contratado(a) no cargo.',
      };
    case 'convocado':
      return {
        bg: 'bg-blue-50',
        text: 'text-blue-950',
        border: 'border-blue-200',
        icon: <UserCheck className="w-5 h-5 text-blue-800 shrink-0" />,
        explicacao:
          'Candidato(a) com chamamento em andamento. Verifique o prazo e compareça ao DRH com a documentação exigida.',
      };
    case 'desistente':
      return {
        bg: 'bg-slate-100',
        text: 'text-slate-700',
        border: 'border-slate-300',
        icon: <XCircle className="w-5 h-5 text-slate-600 shrink-0" />,
        explicacao:
          'Situação encerrada na fila deste edital (desistência formal, não comparecimento ou eliminação).',
      };
    default:
      return {
        bg: 'bg-amber-50',
        text: 'text-amber-950',
        border: 'border-amber-200',
        icon: <Clock className="w-5 h-5 text-amber-700 shrink-0" />,
        explicacao:
          'Candidato(a) habilitado(a) aguardando convocação conforme a ordem classificatória e necessidade da Administração.',
      };
  }
}

function textoPosicaoFrente(qtd?: number, listaLabel?: string): string | null {
  if (typeof qtd !== 'number' || qtd < 0) return null;
  if (qtd === 0) {
    return `Próximo(a) candidato(a) da fila (${listaLabel})`;
  }
  if (qtd === 1) {
    return `1 candidato aguardando à sua frente (${listaLabel})`;
  }
  return `${qtd} candidatos aguardando à sua frente (${listaLabel})`;
}

export function TotemPublicoPage({ isPreview = false, onSairPreview }: TotemPublicoPageProps) {
  const [snapshot, setSnapshot] = useState<TotemPublicoSnapshot | null>(null);
  const [publicado, setPublicado] = useState<boolean>(false);
  const [carregando, setCarregando] = useState<boolean>(true);
  const [atualizandoManual, setAtualizandoManual] = useState<boolean>(false);
  const [erroCarga, setErroCarga] = useState<string | null>(null);
  const [brasaoError, setBrasaoError] = useState<boolean>(false);

  // Relógio ao vivo
  const [agora, setAgora] = useState<Date>(() => new Date());

  // QR Code offline (PNG data URL gerado localmente)
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  // Navegação principal do totem
  const [aba, setAba] = useState<AbaPrincipalTotem>('buscar');
  const [termoBusca, setTermoBusca] = useState<string>('');
  const [editalFiltroBusca, setEditalFiltroBusca] = useState<string>('');
  const [tecladoVisivel, setTecladoVisivel] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    // Em telas verticais grandes (totem 49" / tablet) abre teclado touch automaticamente; em celular pequeno deixa recolhido
    return window.innerWidth >= 700;
  });

  // Navegação por Editais -> Cargos -> Fila
  const [editalSelecionadoCodigo, setEditalSelecionadoCodigo] = useState<string | null>(null);
  const [filtroCargoTexto, setFiltroCargoTexto] = useState<string>('');
  const [cargoSelecionadoNome, setCargoSelecionadoNome] = useState<string | null>(null);
  const [filtroGrupoFila, setFiltroGrupoFila] = useState<FiltroGrupoFila>('todos');
  const [filtroListaFila, setFiltroListaFila] = useState<FiltroListaFila>('todas');
  const [limiteFilaVisivel, setLimiteFilaVisivel] = useState<number>(60);

  // Modal de ficha pública do candidato
  const [candidatoModal, setCandidatoModal] = useState<TotemCandidatoPublico | null>(null);

  // Inatividade (auto-reset para privacidade do cidadão no totem)
  const ultimaInteracaoRef = useRef<number>(Date.now());
  const [avisoResetSegundos, setAvisoResetSegundos] = useState<number | null>(null);

  const config = snapshot?.config ?? TOTEM_CONFIG_PADRAO;
  const tempoInatividadeSeg = Math.max(30, Math.min(300, config.tempoInatividadeSeg || 90));

  const carregarDados = useCallback(async (silencioso = false) => {
    if (!silencioso) setCarregando(true);
    else setAtualizandoManual(true);
    try {
      const res = await buscarDadosPublicosTotem();
      if (res.erro) {
        setErroCarga(res.erro);
      } else {
        setErroCarga(null);
      }
      setPublicado(res.publicado);
      if (res.snapshot) {
        setSnapshot(res.snapshot);
      }
    } finally {
      setCarregando(false);
      setAtualizandoManual(false);
    }
  }, []);

  // Carga inicial + auto-atualização silenciosa a cada 5 minutos
  useEffect(() => {
    void carregarDados(false);
    const interval = window.setInterval(() => {
      void carregarDados(true);
    }, 5 * 60 * 1000);
    return () => window.clearInterval(interval);
  }, [carregarDados]);

  // Relógio ao vivo (15s)
  useEffect(() => {
    const id = window.setInterval(() => setAgora(new Date()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  // Geração local do QR Code apontando para a URL pública /totem
  useEffect(() => {
    const url = obterUrlPublicaTotem();
    let cancelado = false;
    QRCode.toDataURL(url, {
      width: 168,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0F172A',
        light: '#FFFFFF',
      },
    })
      .then((dataUrl) => {
        if (!cancelado) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (!cancelado) setQrDataUrl(null);
      });
    return () => {
      cancelado = true;
    };
  }, []);

  const possuiEstadoAtivo = Boolean(
    termoBusca.trim() ||
      editalFiltroBusca ||
      editalSelecionadoCodigo ||
      cargoSelecionadoNome ||
      candidatoModal ||
      aba !== 'buscar'
  );

  const resetarParaInicio = useCallback(() => {
    setAba('buscar');
    setTermoBusca('');
    setEditalFiltroBusca('');
    setEditalSelecionadoCodigo(null);
    setFiltroCargoTexto('');
    setCargoSelecionadoNome(null);
    setFiltroGrupoFila('todos');
    setFiltroListaFila('todas');
    setLimiteFilaVisivel(60);
    setCandidatoModal(null);
    setAvisoResetSegundos(null);
    ultimaInteracaoRef.current = Date.now();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Monitora inatividade quando houver busca/navegação aberta no totem
  useEffect(() => {
    const registrarToque = () => {
      ultimaInteracaoRef.current = Date.now();
      setAvisoResetSegundos(null);
    };
    const eventos: Array<keyof WindowEventMap> = [
      'pointerdown',
      'touchstart',
      'keydown',
      'click',
      'scroll',
    ];
    for (const ev of eventos) {
      window.addEventListener(ev, registrarToque, { passive: true });
    }

    const timer = window.setInterval(() => {
      if (!possuiEstadoAtivo) {
        setAvisoResetSegundos(null);
        return;
      }
      const decorridos = Math.floor((Date.now() - ultimaInteracaoRef.current) / 1000);
      const restante = tempoInatividadeSeg - decorridos;
      if (restante <= 0) {
        resetarParaInicio();
      } else if (restante <= 15) {
        setAvisoResetSegundos(restante);
      } else {
        setAvisoResetSegundos(null);
      }
    }, 1000);

    return () => {
      window.clearInterval(timer);
      for (const ev of eventos) {
        window.removeEventListener(ev, registrarToque);
      }
    };
  }, [possuiEstadoAtivo, resetarParaInicio, tempoInatividadeSeg]);

  // Esc fecha modal
  useEffect(() => {
    if (!candidatoModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCandidatoModal(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [candidatoModal]);

  // Busca por nome ou inscrição (sem acento, multi-termo)
  const resultadosBusca = useMemo(() => {
    if (!snapshot) return { itens: [] as TotemCandidatoPublico[], totalEncontrado: 0 };
    const termoNorm = normalizarChaveTexto(termoBusca);
    if (termoNorm.length < 2) {
      return { itens: [] as TotemCandidatoPublico[], totalEncontrado: 0 };
    }
    const tokens = termoNorm.split(' ').filter(Boolean);
    const filtrados: TotemCandidatoPublico[] = [];

    for (const cand of snapshot.candidatos) {
      if (editalFiltroBusca && cand.editalCodigo !== editalFiltroBusca) continue;
      const alvo = normalizarChaveTexto(
        `${cand.nome} ${cand.inscricao || ''} ${cand.cargoNome} ${cand.editalCodigo}`
      );
      if (tokens.every((tk) => alvo.includes(tk))) {
        filtrados.push(cand);
      }
    }

    return {
      itens: filtrados.slice(0, 60),
      totalEncontrado: filtrados.length,
    };
  }, [snapshot, termoBusca, editalFiltroBusca]);

  // Edital e cargo selecionados na aba "Editais e Vagas"
  const editalAtual: TotemEditalResumo | null = useMemo(() => {
    if (!snapshot || !editalSelecionadoCodigo) return null;
    return snapshot.editais.find((e) => e.editalCodigo === editalSelecionadoCodigo) ?? null;
  }, [snapshot, editalSelecionadoCodigo]);

  const cargosFiltradosEdital: TotemCargoResumo[] = useMemo(() => {
    if (!editalAtual) return [];
    const norm = normalizarChaveTexto(filtroCargoTexto);
    if (!norm) return editalAtual.cargos;
    return editalAtual.cargos.filter((c) => normalizarChaveTexto(c.cargoNome).includes(norm));
  }, [editalAtual, filtroCargoTexto]);

  const cargoAtual: TotemCargoResumo | null = useMemo(() => {
    if (!editalAtual || !cargoSelecionadoNome) return null;
    return editalAtual.cargos.find((c) => c.cargoNome === cargoSelecionadoNome) ?? null;
  }, [editalAtual, cargoSelecionadoNome]);

  const filaDoCargo = useMemo(() => {
    if (!snapshot || !editalAtual || !cargoAtual) return [];
    const lista = snapshot.candidatos.filter(
      (c) => c.editalCodigo === editalAtual.editalCodigo && c.cargoNome === cargoAtual.cargoNome
    );

    const porGrupo =
      filtroGrupoFila === 'todos'
        ? lista
        : lista.filter((c) => c.grupoSituacao === filtroGrupoFila);

    const porLista = porGrupo.filter((c) => {
      if (filtroListaFila === 'ampla') return Boolean(c.posicaoAmpla);
      if (filtroListaFila === 'cota') return Boolean(c.posicaoCotaRacial);
      if (filtroListaFila === 'pcd') return Boolean(c.posicaoPcd);
      return true;
    });

    return [...porLista].sort((a, b) => {
      const posA =
        filtroListaFila === 'cota'
          ? (a.posicaoCotaRacial ?? 999999)
          : filtroListaFila === 'pcd'
            ? (a.posicaoPcd ?? 999999)
            : (a.posicaoAmpla ?? a.posicaoCotaRacial ?? a.posicaoPcd ?? 999999);
      const posB =
        filtroListaFila === 'cota'
          ? (b.posicaoCotaRacial ?? 999999)
          : filtroListaFila === 'pcd'
            ? (b.posicaoPcd ?? 999999)
            : (b.posicaoAmpla ?? b.posicaoCotaRacial ?? b.posicaoPcd ?? 999999);
      if (posA !== posB) return posA - posB;
      return a.nome.localeCompare(b.nome, 'pt-BR');
    });
  }, [snapshot, editalAtual, cargoAtual, filtroGrupoFila, filtroListaFila]);

  function handleTeclaVirtual(tecla: string) {
    ultimaInteracaoRef.current = Date.now();
    if (tecla === 'BACKSPACE') {
      setTermoBusca((prev) => prev.slice(0, -1));
    } else if (tecla === 'SPACE') {
      setTermoBusca((prev) => (prev.endsWith(' ') || prev.length === 0 ? prev : `${prev} `));
    } else if (tecla === 'CLEAR') {
      setTermoBusca('');
    } else {
      setTermoBusca((prev) => (prev.length < 60 ? `${prev}${tecla}` : prev));
    }
  }

  const horaFormatada = agora.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const dataFormatada = agora.toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className="min-h-screen bg-[#F4F6FA] text-slate-900 flex flex-col selection:bg-blue-200">
      {/* Barra discreta somente quando aberto em prévia a partir do SGRH */}
      {isPreview && onSairPreview && (
        <div className="bg-slate-900 text-white px-4 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck className="w-4 h-4 text-blue-300 shrink-0" />
            <span className="truncate font-medium">
              Modo prévia do Totem Público 49&quot; (no totem físico esta barra não aparece)
            </span>
          </div>
          <button
            type="button"
            onClick={onSairPreview}
            className="min-h-[36px] px-3.5 py-1.5 bg-white text-slate-900 hover:bg-slate-100 font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Voltar ao SGRH
          </button>
        </div>
      )}

      {/* Cabeçalho Institucional (Masthead PMRC) */}
      <header className="bg-blue-950 text-white border-b border-blue-900">
        <div className="max-w-5xl mx-auto px-5 sm:px-8 py-5 sm:py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            {!brasaoError ? (
              <img
                src={BRASAO_PMRC_URL}
                alt="Brasão oficial da Prefeitura Municipal de Rio Claro"
                referrerPolicy="no-referrer"
                onError={() => setBrasaoError(true)}
                className="w-14 h-16 sm:w-16 sm:h-20 object-contain bg-white rounded-xl p-1.5 shrink-0"
              />
            ) : (
              <div className="w-14 h-16 sm:w-16 sm:h-20 rounded-xl bg-blue-900 border border-blue-700 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-8 h-8 text-blue-200" />
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-medium text-blue-200 tracking-wide uppercase">
                {config.tituloOrgao}
              </p>
              <h1 className="text-xl sm:text-3xl font-bold tracking-tight text-white leading-tight mt-0.5">
                {config.subtituloPainel}
              </h1>
              <p className="text-xs sm:text-sm text-blue-200/90 mt-1 capitalize">
                {dataFormatada}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
            <div className="text-left sm:text-right pr-2">
              <div className="text-2xl sm:text-3xl font-bold tracking-tight tabular-nums text-white">
                {horaFormatada}
              </div>
              <div className="text-[11px] sm:text-xs text-blue-200">
                Portal Público · DRH
              </div>
            </div>

            {possuiEstadoAtivo && (
              <button
                type="button"
                onClick={resetarParaInicio}
                aria-label="Voltar ao início"
                className="min-h-[52px] px-4 py-2.5 bg-blue-900 hover:bg-blue-800 active:scale-95 border border-blue-700 rounded-xl text-sm font-semibold text-white inline-flex items-center gap-2 transition-all touch-manipulation"
              >
                <Home className="w-5 h-5" />
                <span>Início</span>
              </button>
            )}

            <button
              type="button"
              disabled={atualizandoManual}
              onClick={() => void carregarDados(true)}
              aria-label="Atualizar dados do painel"
              className="min-h-[52px] min-w-[52px] px-3.5 py-2.5 bg-blue-900 hover:bg-blue-800 active:scale-95 disabled:opacity-60 border border-blue-700 rounded-xl text-sm font-semibold text-white inline-flex items-center justify-center gap-2 transition-all touch-manipulation"
            >
              <RefreshCw className={`w-5 h-5 ${atualizandoManual ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Atualizar</span>
            </button>
          </div>
        </div>
      </header>

      {/* Corpo Principal Vertical Touch */}
      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6">
        {carregando ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-4">
            <Loader2 className="w-10 h-10 text-blue-900 animate-spin mx-auto" />
            <p className="text-lg font-semibold text-slate-900">
              Carregando informações públicas de concursos e processos seletivos...
            </p>
            <p className="text-sm text-slate-500">
              Aguarde alguns instantes enquanto conectamos ao painel oficial do DRH.
            </p>
          </div>
        ) : !publicado || !snapshot ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 sm:p-12 text-center space-y-5">
            <div className="w-16 h-16 rounded-2xl bg-slate-100 text-blue-900 flex items-center justify-center mx-auto">
              <AlertCircle className="w-9 h-9" />
            </div>
            <div className="max-w-xl mx-auto space-y-2">
              <h2 className="text-xl sm:text-2xl font-bold text-slate-900">
                Painel de consulta pública em preparação
              </h2>
              <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                {erroCarga ||
                  'Os dados dos concursos e processos seletivos ainda não foram publicados neste terminal pelo Departamento de Recursos Humanos (DRH).'}
              </p>
              <p className="text-xs sm:text-sm text-slate-500 pt-1">
                Equipe do DRH: acesse <strong>Concursos → Totem Público</strong> no SGRH e clique em{' '}
                <strong>Publicar / Atualizar Totem</strong>.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void carregarDados(false)}
              className="min-h-[56px] px-7 py-3 bg-blue-900 hover:bg-blue-800 active:scale-95 text-white text-base font-semibold rounded-xl inline-flex items-center gap-2.5 transition-all touch-manipulation"
            >
              <RefreshCw className="w-5 h-5" />
              Verificar atualização agora
            </button>
          </div>
        ) : (
          <>
            {/* Faixa de Indicadores Oficiais */}
            <section
              aria-label="Resumo geral de concursos e vagas"
              className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4"
            >
              <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
                <p className="text-xs sm:text-sm font-medium text-slate-500">Editais publicados</p>
                <p className="text-2xl sm:text-3xl font-bold text-slate-950 tabular-nums mt-1">
                  {snapshot.resumoGeral.totalEditais}
                </p>
                <p className="text-xs text-slate-500 mt-1 tabular-nums">
                  {snapshot.resumoGeral.totalCargos} cargos acompanhados
                </p>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
                <p className="text-xs sm:text-sm font-medium text-slate-500">Vagas previstas</p>
                <p className="text-2xl sm:text-3xl font-bold text-slate-950 tabular-nums mt-1">
                  {snapshot.resumoGeral.totalVagasPrevistas > 0
                    ? snapshot.resumoGeral.totalVagasPrevistas
                    : '—'}
                </p>
                <p className="text-xs text-slate-500 mt-1 tabular-nums">
                  {snapshot.resumoGeral.totalAprovados.toLocaleString('pt-BR')} classificados
                </p>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
                <p className="text-xs sm:text-sm font-medium text-emerald-800">
                  Vagas preenchidas
                </p>
                <p className="text-2xl sm:text-3xl font-bold text-emerald-800 tabular-nums mt-1">
                  {snapshot.resumoGeral.totalEmpossados.toLocaleString('pt-BR')}
                </p>
                <p className="text-xs text-slate-500 mt-1">Empossados / contratados</p>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
                <p className="text-xs sm:text-sm font-medium text-blue-900">Em chamamento</p>
                <p className="text-2xl sm:text-3xl font-bold text-blue-900 tabular-nums mt-1">
                  {snapshot.resumoGeral.totalConvocadosAndamento.toLocaleString('pt-BR')}
                </p>
                <p className="text-xs text-slate-500 mt-1">Convocados em andamento</p>
              </div>
            </section>

            {/* Navegação Segmentada Touch (2 grandes botões) */}
            <nav
              aria-label="Modo de consulta"
              className="grid grid-cols-2 gap-3 bg-white border border-slate-200 rounded-2xl p-2"
            >
              <button
                type="button"
                onClick={() => {
                  setAba('buscar');
                }}
                className={`min-h-[64px] px-4 py-3 rounded-xl text-base sm:text-lg font-bold inline-flex items-center justify-center gap-2.5 transition-all touch-manipulation active:scale-[0.98] ${
                  aba === 'buscar'
                    ? 'bg-blue-950 text-white'
                    : 'bg-transparent text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Search className="w-6 h-6 shrink-0" />
                <span>Consultar pelo Nome</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setAba('editais');
                }}
                className={`min-h-[64px] px-4 py-3 rounded-xl text-base sm:text-lg font-bold inline-flex items-center justify-center gap-2.5 transition-all touch-manipulation active:scale-[0.98] ${
                  aba === 'editais'
                    ? 'bg-blue-950 text-white'
                    : 'bg-transparent text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Building2 className="w-6 h-6 shrink-0" />
                <span>Editais e Vagas</span>
              </button>
            </nav>

            {/* =================================================================
                ABA 1: CONSULTAR PELO NOME (COM TECLADO VIRTUAL TOUCH PT-BR)
            ================================================================= */}
            {aba === 'buscar' && (
              <section className="space-y-5">
                <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h2 className="text-lg sm:text-xl font-bold text-slate-950">
                        Digite seu nome completo ou número de inscrição
                      </h2>
                      <p className="text-sm text-slate-600 mt-0.5">
                        Toque no seu nome na lista abaixo para ver classificação, fila e chamamento.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTecladoVisivel((v) => !v)}
                      className={`min-h-[48px] px-4 py-2 rounded-xl border text-sm font-semibold inline-flex items-center justify-center gap-2 shrink-0 transition-colors touch-manipulation ${
                        tecladoVisivel
                          ? 'bg-blue-50 border-blue-300 text-blue-950'
                          : 'bg-slate-50 border-slate-300 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <Keyboard className="w-5 h-5" />
                      <span>{tecladoVisivel ? 'Ocultar teclado' : 'Teclado na tela'}</span>
                    </button>
                  </div>

                  {/* Campo de busca + Filtro opcional por edital */}
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                    <div className="lg:col-span-2 relative">
                      <Search className="w-6 h-6 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={termoBusca}
                        onChange={(e) => setTermoBusca(e.target.value)}
                        placeholder="Ex.: MARIA SILVA ou número de inscrição"
                        aria-label="Buscar candidato pelo nome ou inscrição"
                        autoComplete="off"
                        className="w-full min-h-[64px] pl-13 pr-24 py-3 text-lg sm:text-xl font-semibold text-slate-950 bg-slate-50 border-2 border-slate-300 focus:border-blue-900 focus:bg-white rounded-xl focus:outline-none transition-colors"
                      />
                      {termoBusca && (
                        <button
                          type="button"
                          onClick={() => setTermoBusca('')}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 min-h-[46px] px-3.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 text-sm font-semibold inline-flex items-center gap-1.5 touch-manipulation"
                        >
                          <X className="w-4 h-4" />
                          Limpar
                        </button>
                      )}
                    </div>

                    <div>
                      <select
                        value={editalFiltroBusca}
                        onChange={(e) => setEditalFiltroBusca(e.target.value)}
                        aria-label="Filtrar busca por edital"
                        className="w-full min-h-[64px] px-4 py-3 text-base font-medium text-slate-900 bg-slate-50 border-2 border-slate-300 focus:border-blue-900 focus:bg-white rounded-xl focus:outline-none"
                      >
                        <option value="">Todos os editais ({snapshot.editais.length})</option>
                        {snapshot.editais.map((ed) => (
                          <option key={ed.editalCodigo} value={ed.editalCodigo}>
                            {ed.editalCodigo}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Teclado Virtual Touch QWERTY PT-BR */}
                  {tecladoVisivel && (
                    <div
                      aria-label="Teclado virtual na tela"
                      className="pt-3 border-t border-slate-200 space-y-2 select-none"
                    >
                      {TECLADO_LINHAS.map((linha, idxLinha) => (
                        <div
                          key={idxLinha}
                          className="flex items-center justify-center gap-1.5 sm:gap-2"
                        >
                          {linha.map((letra) => (
                            <button
                              key={letra}
                              type="button"
                              onClick={() => handleTeclaVirtual(letra)}
                              className="flex-1 max-w-[82px] min-h-[54px] sm:min-h-[60px] rounded-xl bg-slate-100 hover:bg-slate-200 active:bg-blue-950 active:text-white border border-slate-300 text-lg sm:text-xl font-bold text-slate-900 transition-colors touch-manipulation"
                            >
                              {letra}
                            </button>
                          ))}
                          {idxLinha === 2 && (
                            <button
                              type="button"
                              onClick={() => handleTeclaVirtual('BACKSPACE')}
                              aria-label="Apagar última letra"
                              className="min-w-[92px] sm:min-w-[120px] min-h-[54px] sm:min-h-[60px] px-3 rounded-xl bg-slate-200 hover:bg-slate-300 active:bg-slate-800 active:text-white border border-slate-300 text-sm sm:text-base font-bold text-slate-900 inline-flex items-center justify-center gap-1.5 transition-colors touch-manipulation"
                            >
                              <Delete className="w-5 h-5" />
                              <span>Apagar</span>
                            </button>
                          )}
                        </div>
                      ))}

                      <div className="flex items-center justify-center gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() => handleTeclaVirtual('SPACE')}
                          className="flex-1 max-w-md min-h-[54px] sm:min-h-[58px] rounded-xl bg-slate-100 hover:bg-slate-200 active:bg-blue-950 active:text-white border border-slate-300 text-base font-bold text-slate-800 transition-colors touch-manipulation"
                        >
                          ESPAÇO
                        </button>
                        <button
                          type="button"
                          onClick={() => handleTeclaVirtual('CLEAR')}
                          className="min-w-[130px] sm:min-w-[160px] min-h-[54px] sm:min-h-[58px] px-4 rounded-xl bg-white hover:bg-slate-100 active:bg-slate-800 active:text-white border border-slate-300 text-sm sm:text-base font-semibold text-slate-700 transition-colors touch-manipulation"
                        >
                          Limpar tudo
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Resultados da Busca por Nome */}
                {termoBusca.trim().length < 2 ? (
                  <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <p className="text-base sm:text-lg font-bold text-slate-900">
                        Pronto para consultar
                      </p>
                      <p className="text-sm sm:text-base text-slate-600">
                        Digite pelo menos <strong>2 letras</strong> do seu nome acima, ou toque em{' '}
                        <strong>Editais e Vagas</strong> para ver o andamento completo de cada
                        concurso.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAba('editais')}
                      className="min-h-[54px] px-5 py-3 bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-950 font-bold rounded-xl inline-flex items-center gap-2 whitespace-nowrap shrink-0 touch-manipulation"
                    >
                      <span>Ver todos os editais</span>
                      <ChevronRight className="w-5 h-5" />
                    </button>
                  </div>
                ) : resultadosBusca.totalEncontrado === 0 ? (
                  <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-3">
                    <p className="text-lg font-bold text-slate-900">
                      Nenhum candidato encontrado para &ldquo;{termoBusca.trim()}&rdquo;
                    </p>
                    <p className="text-sm sm:text-base text-slate-600 max-w-lg mx-auto">
                      Verifique a grafia do nome, tente pesquisar apenas pelo primeiro nome e último
                      sobrenome, ou altere o filtro de edital.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                      <p className="text-sm sm:text-base font-semibold text-slate-700 tabular-nums">
                        {resultadosBusca.totalEncontrado === 1
                          ? '1 candidato encontrado'
                          : `${resultadosBusca.totalEncontrado.toLocaleString('pt-BR')} candidatos encontrados`}
                        {resultadosBusca.totalEncontrado > 60 &&
                          ' (exibindo os 60 primeiros — digite o sobrenome para refinar)'}
                      </p>
                    </div>

                    <div className="space-y-2.5">
                      {resultadosBusca.itens.map((cand) => {
                        const st = estiloSituacao(cand.grupoSituacao);
                        return (
                          <button
                            key={cand.id}
                            type="button"
                            onClick={() => setCandidatoModal(cand)}
                            className="w-full text-left bg-white hover:bg-blue-50/40 active:scale-[0.99] border border-slate-200 hover:border-blue-300 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all touch-manipulation"
                          >
                            <div className="min-w-0 space-y-1">
                              <p className="text-lg sm:text-xl font-bold text-slate-950 leading-snug">
                                {cand.nome}
                              </p>
                              <p className="text-sm sm:text-base font-medium text-slate-700">
                                {cand.cargoNome}
                              </p>
                              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-sm text-slate-500 tabular-nums">
                                <span className="font-semibold text-blue-900">
                                  {cand.editalCodigo}
                                </span>
                                {cand.posicaoAmpla && <span>Ampla: {cand.posicaoAmpla}º</span>}
                                {cand.posicaoCotaRacial && (
                                  <span>Cota Racial: {cand.posicaoCotaRacial}º</span>
                                )}
                                {cand.posicaoPcd && <span>PcD: {cand.posicaoPcd}º</span>}
                                {cand.cpfParcial && <span>CPF: {cand.cpfParcial}</span>}
                              </div>
                            </div>

                            <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                              <div
                                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-sm font-bold ${st.bg} ${st.text} ${st.border}`}
                              >
                                {st.icon}
                                <span>{cand.statusLabel}</span>
                              </div>
                              <ChevronRight className="w-6 h-6 text-slate-400 shrink-0" />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* =================================================================
                ABA 2: EDITAIS, VAGAS PREENCHIDAS E FILA POR CARGO
            ================================================================= */}
            {aba === 'editais' && (
              <section className="space-y-5">
                {/* Nível 1: Lista de Editais */}
                {!editalAtual && (
                  <div className="space-y-4">
                    <div className="px-1">
                      <h2 className="text-lg sm:text-xl font-bold text-slate-950">
                        Selecione um Edital para consultar cargos, vagas e chamamentos
                      </h2>
                      <p className="text-sm text-slate-600 mt-0.5">
                        Toque em qualquer cartão para abrir a relação completa de cargos e a fila
                        oficial.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 gap-4">
                      {snapshot.editais.map((ed) => {
                        const baseVagas = ed.totalVagasPrevistas > 0 ? ed.totalVagasPrevistas : 0;
                        const pctPreenchido =
                          baseVagas > 0
                            ? Math.min(100, Math.round((ed.totalEmpossados / baseVagas) * 100))
                            : ed.totalAprovados > 0
                              ? Math.min(
                                  100,
                                  Math.round(
                                    ((ed.totalEmpossados + ed.totalConvocadosAndamento) /
                                      ed.totalAprovados) *
                                      100
                                  )
                                )
                              : 0;

                        return (
                          <button
                            key={ed.editalCodigo}
                            type="button"
                            onClick={() => {
                              setEditalSelecionadoCodigo(ed.editalCodigo);
                              setCargoSelecionadoNome(null);
                              setFiltroCargoTexto('');
                            }}
                            className="w-full text-left bg-white hover:bg-blue-50/30 active:scale-[0.99] border border-slate-200 hover:border-blue-300 rounded-2xl p-5 sm:p-6 space-y-4 transition-all touch-manipulation"
                          >
                            <div className="flex items-start justify-between gap-4">
                              <div className="min-w-0">
                                <p className="text-xs sm:text-sm font-semibold uppercase tracking-wide text-blue-900">
                                  {ed.tipoLabel}
                                </p>
                                <h3 className="text-xl sm:text-2xl font-bold text-slate-950 mt-0.5">
                                  {ed.editalCodigo}
                                </h3>
                                <p className="text-sm text-slate-600 mt-1 tabular-nums">
                                  {ed.totalCargos}{' '}
                                  {ed.totalCargos === 1 ? 'cargo cadastrado' : 'cargos cadastrados'}{' '}
                                  · {ed.totalAprovados.toLocaleString('pt-BR')} classificados
                                </p>
                              </div>
                              <div className="min-h-[48px] px-4 py-2 rounded-xl bg-blue-950 text-white text-sm font-bold inline-flex items-center gap-1.5 shrink-0">
                                <span>Abrir cargos</span>
                                <ChevronRight className="w-5 h-5" />
                              </div>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                                <p className="text-xs text-slate-500">Vagas previstas</p>
                                <p className="text-xl font-bold text-slate-950 tabular-nums mt-0.5">
                                  {ed.totalVagasPrevistas > 0 ? ed.totalVagasPrevistas : '—'}
                                </p>
                              </div>
                              <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3">
                                <p className="text-xs text-emerald-800">Preenchidas</p>
                                <p className="text-xl font-bold text-emerald-900 tabular-nums mt-0.5">
                                  {ed.totalEmpossados}
                                </p>
                              </div>
                              <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-3">
                                <p className="text-xs text-blue-900">Convocados</p>
                                <p className="text-xl font-bold text-blue-950 tabular-nums mt-0.5">
                                  {ed.totalConvocadosAndamento}
                                </p>
                              </div>
                              <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3">
                                <p className="text-xs text-amber-900">Aguardando</p>
                                <p className="text-xl font-bold text-amber-950 tabular-nums mt-0.5">
                                  {ed.totalAguardando}
                                </p>
                              </div>
                            </div>

                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between text-xs sm:text-sm font-medium text-slate-600 tabular-nums">
                                <span>
                                  {baseVagas > 0
                                    ? 'Preenchimento das vagas previstas'
                                    : 'Andamento de chamamentos'}
                                </span>
                                <span className="font-bold text-slate-900">{pctPreenchido}%</span>
                              </div>
                              <div className="h-2.5 w-full bg-slate-200 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-blue-900 rounded-full transition-all"
                                  style={{ width: `${pctPreenchido}%` }}
                                />
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Nível 2: Cargos do Edital selecionado */}
                {editalAtual && !cargoAtual && (
                  <div className="space-y-4">
                    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-center gap-3 min-w-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditalSelecionadoCodigo(null);
                            setFiltroCargoTexto('');
                          }}
                          className="min-h-[52px] px-4 py-2.5 bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-900 font-bold rounded-xl inline-flex items-center gap-2 shrink-0 touch-manipulation"
                        >
                          <ArrowLeft className="w-5 h-5" />
                          <span>Editais</span>
                        </button>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold uppercase text-blue-900">
                            {editalAtual.tipoLabel}
                          </p>
                          <h2 className="text-lg sm:text-2xl font-bold text-slate-950 truncate">
                            {editalAtual.editalCodigo}
                          </h2>
                        </div>
                      </div>

                      <div className="relative sm:w-80">
                        <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={filtroCargoTexto}
                          onChange={(e) => setFiltroCargoTexto(e.target.value)}
                          placeholder="Filtrar cargo..."
                          aria-label="Filtrar cargos deste edital"
                          className="w-full min-h-[52px] pl-11 pr-10 py-2.5 text-base bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:border-blue-900"
                        />
                        {filtroCargoTexto && (
                          <button
                            type="button"
                            onClick={() => setFiltroCargoTexto('')}
                            aria-label="Limpar filtro de cargo"
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-900"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="space-y-3">
                      {cargosFiltradosEdital.map((cg) => (
                        <button
                          key={cg.cargoNome}
                          type="button"
                          onClick={() => {
                            setCargoSelecionadoNome(cg.cargoNome);
                            setFiltroGrupoFila('todos');
                            setFiltroListaFila('todas');
                            setLimiteFilaVisivel(60);
                          }}
                          className="w-full text-left bg-white hover:bg-blue-50/30 active:scale-[0.99] border border-slate-200 hover:border-blue-300 rounded-2xl p-5 space-y-3.5 transition-all touch-manipulation"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <h3 className="text-lg sm:text-xl font-bold text-slate-950 leading-snug">
                                {cg.cargoNome}
                              </h3>
                              <p className="text-xs sm:text-sm text-slate-500 mt-0.5 tabular-nums">
                                {cg.totalAprovados} classificados
                                {cg.nivelEscolaridade ? ` · ${cg.nivelEscolaridade}` : ''}
                                {cg.regime ? ` · ${cg.regime}` : ''}
                              </p>
                            </div>
                            <span className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 text-blue-950 text-sm font-bold inline-flex items-center gap-1 shrink-0">
                              Ver fila
                              <ChevronRight className="w-5 h-5" />
                            </span>
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-sm tabular-nums">
                            <div className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5">
                              <p className="text-xs text-slate-500">Vagas previstas</p>
                              <p className="text-lg font-bold text-slate-950">
                                {cg.vagasPrevistas > 0 ? cg.vagasPrevistas : '—'}
                              </p>
                            </div>
                            <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl px-3 py-2.5">
                              <p className="text-xs text-emerald-800">Preenchidas</p>
                              <p className="text-lg font-bold text-emerald-900">
                                {cg.totalEmpossados}
                              </p>
                            </div>
                            <div className="bg-blue-50/70 border border-blue-200 rounded-xl px-3 py-2.5">
                              <p className="text-xs text-blue-900">Convocados</p>
                              <p className="text-lg font-bold text-blue-950">
                                {cg.totalConvocadosAndamento}
                              </p>
                            </div>
                            <div className="bg-amber-50/70 border border-amber-200 rounded-xl px-3 py-2.5">
                              <p className="text-xs text-amber-900">Aguardando</p>
                              <p className="text-lg font-bold text-amber-950">
                                {cg.totalAguardando}
                              </p>
                            </div>
                            <div className="col-span-2 sm:col-span-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5">
                              <p className="text-xs text-slate-500">Último chamado</p>
                              <p className="text-sm font-bold text-slate-900 mt-0.5 leading-tight">
                                {cg.ultimoChamadoAmpla > 0
                                  ? `Ampla ${cg.ultimoChamadoAmpla}º`
                                  : 'Nenhum ainda'}
                                {cg.ultimoChamadoCota > 0 ? ` · Cota ${cg.ultimoChamadoCota}º` : ''}
                                {cg.ultimoChamadoPcd > 0 ? ` · PcD ${cg.ultimoChamadoPcd}º` : ''}
                              </p>
                            </div>
                          </div>
                        </button>
                      ))}

                      {cargosFiltradosEdital.length === 0 && (
                        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-slate-600">
                          Nenhum cargo corresponde ao filtro informado.
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Nível 3: Fila Oficial de Candidatos do Cargo */}
                {editalAtual && cargoAtual && (
                  <div className="space-y-4">
                    <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setCargoSelecionadoNome(null)}
                          className="min-h-[52px] px-4 py-2.5 bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-900 font-bold rounded-xl inline-flex items-center gap-2 shrink-0 touch-manipulation"
                        >
                          <ArrowLeft className="w-5 h-5" />
                          <span>Voltar aos cargos</span>
                        </button>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-blue-900">
                            {editalAtual.editalCodigo}
                          </p>
                          <h2 className="text-lg sm:text-2xl font-bold text-slate-950 leading-tight">
                            {cargoAtual.cargoNome}
                          </h2>
                        </div>
                      </div>

                      {/* Resumo do cargo */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm tabular-nums">
                        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                          <p className="text-xs text-slate-500">Vagas / Preenchidas</p>
                          <p className="text-lg font-bold text-slate-950">
                            {cargoAtual.vagasPrevistas > 0
                              ? `${cargoAtual.totalEmpossados} / ${cargoAtual.vagasPrevistas}`
                              : `${cargoAtual.totalEmpossados} empossados`}
                          </p>
                        </div>
                        <div className="bg-blue-50 border border-blue-200 rounded-xl p-3">
                          <p className="text-xs text-blue-900">Último chamado (Ampla)</p>
                          <p className="text-lg font-bold text-blue-950">
                            {cargoAtual.ultimoChamadoAmpla > 0
                              ? `${cargoAtual.ultimoChamadoAmpla}º colocado`
                              : 'Sem chamamento'}
                          </p>
                        </div>
                        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                          <p className="text-xs text-slate-500">Último (Cota / PcD)</p>
                          <p className="text-base font-bold text-slate-900 mt-0.5">
                            Cota: {cargoAtual.ultimoChamadoCota > 0 ? `${cargoAtual.ultimoChamadoCota}º` : '—'} · PcD:{' '}
                            {cargoAtual.ultimoChamadoPcd > 0 ? `${cargoAtual.ultimoChamadoPcd}º` : '—'}
                          </p>
                        </div>
                        <div className="bg-amber-50 border border-amber-200 rounded-xl p-3">
                          <p className="text-xs text-amber-900">Aguardando na fila</p>
                          <p className="text-lg font-bold text-amber-950">
                            {cargoAtual.totalAguardando}
                          </p>
                        </div>
                      </div>

                      {/* Filtros touch de situação e lista */}
                      <div className="space-y-2.5 pt-2 border-t border-slate-200">
                        <div className="flex flex-wrap gap-2">
                          {(
                            [
                              ['todos', `Todos (${cargoAtual.totalAprovados})`],
                              ['empossado', `Empossados (${cargoAtual.totalEmpossados})`],
                              ['convocado', `Convocados (${cargoAtual.totalConvocadosAndamento})`],
                              ['aguardando', `Aguardando (${cargoAtual.totalAguardando})`],
                              ['desistente', `Desistentes (${cargoAtual.totalDesistentes})`],
                            ] as const
                          ).map(([id, label]) => (
                            <button
                              key={id}
                              type="button"
                              onClick={() => {
                                setFiltroGrupoFila(id);
                                setLimiteFilaVisivel(60);
                              }}
                              className={`min-h-[46px] px-4 py-2 rounded-xl text-sm font-bold border transition-colors touch-manipulation tabular-nums ${
                                filtroGrupoFila === id
                                  ? 'bg-blue-950 text-white border-blue-950'
                                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                              }`}
                            >
                              {label}
                            </button>
                          ))}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-slate-500 mr-1">
                            Lista classificatória:
                          </span>
                          {(
                            [
                              ['todas', 'Todas as listas'],
                              ['ampla', 'Ampla Concorrência'],
                              ['cota', 'Cota Racial'],
                              ['pcd', 'PcD'],
                            ] as const
                          ).map(([id, label]) => (
                            <button
                              key={id}
                              type="button"
                              onClick={() => {
                                setFiltroListaFila(id);
                                setLimiteFilaVisivel(60);
                              }}
                              className={`min-h-[42px] px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold border transition-colors touch-manipulation ${
                                filtroListaFila === id
                                  ? 'bg-blue-100 text-blue-950 border-blue-300'
                                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Lista da Fila */}
                    <div className="space-y-2.5">
                      {filaDoCargo.slice(0, limiteFilaVisivel).map((cand) => {
                        const st = estiloSituacao(cand.grupoSituacao);
                        const posPrincipal =
                          filtroListaFila === 'cota'
                            ? cand.posicaoCotaRacial
                            : filtroListaFila === 'pcd'
                              ? cand.posicaoPcd
                              : cand.posicaoAmpla ?? cand.posicaoCotaRacial ?? cand.posicaoPcd;

                        return (
                          <button
                            key={cand.id}
                            type="button"
                            onClick={() => setCandidatoModal(cand)}
                            className="w-full text-left bg-white hover:bg-blue-50/40 active:scale-[0.99] border border-slate-200 hover:border-blue-300 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all touch-manipulation"
                          >
                            <div className="flex items-start gap-3.5 min-w-0">
                              <div className="min-w-[56px] min-h-[56px] px-2 rounded-xl bg-slate-100 border border-slate-200 flex flex-col items-center justify-center shrink-0 tabular-nums">
                                <span className="text-lg font-bold text-slate-950 leading-none">
                                  {posPrincipal ? `${posPrincipal}º` : '—'}
                                </span>
                                <span className="text-[10px] font-semibold uppercase text-slate-500 mt-1">
                                  {filtroListaFila === 'cota'
                                    ? 'Cota'
                                    : filtroListaFila === 'pcd'
                                      ? 'PcD'
                                      : 'Class.'}
                                </span>
                              </div>

                              <div className="min-w-0 space-y-1">
                                <p className="text-base sm:text-lg font-bold text-slate-950 leading-snug">
                                  {cand.nome}
                                </p>
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-slate-600 tabular-nums">
                                  {cand.posicaoAmpla && <span>Ampla: {cand.posicaoAmpla}º</span>}
                                  {cand.posicaoCotaRacial && (
                                    <span>Cota Racial: {cand.posicaoCotaRacial}º</span>
                                  )}
                                  {cand.posicaoPcd && <span>PcD: {cand.posicaoPcd}º</span>}
                                  {cand.numeracaoConvocacao && (
                                    <span className="font-semibold text-blue-900">
                                      Chamamento: {cand.numeracaoConvocacao}
                                    </span>
                                  )}
                                  {cand.portariaNomeacaoNumero && (
                                    <span className="font-semibold text-emerald-800">
                                      Portaria {cand.portariaNomeacaoNumero}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                              <div
                                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-sm font-bold ${st.bg} ${st.text} ${st.border}`}
                              >
                                {st.icon}
                                <span>{cand.statusLabel}</span>
                              </div>
                              <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
                            </div>
                          </button>
                        );
                      })}

                      {filaDoCargo.length === 0 && (
                        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-slate-600">
                          Nenhum candidato encontrado para esta combinação de filtros.
                        </div>
                      )}

                      {filaDoCargo.length > limiteFilaVisivel && (
                        <button
                          type="button"
                          onClick={() => setLimiteFilaVisivel((n) => n + 60)}
                          className="w-full min-h-[58px] bg-white hover:bg-slate-50 border-2 border-slate-300 text-blue-950 text-base font-bold rounded-2xl transition-colors touch-manipulation tabular-nums"
                        >
                          Carregar mais candidatos ({filaDoCargo.length - limiteFilaVisivel}{' '}
                          restantes)
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </main>

      {/* Banner calmo de auto-limpeza por inatividade (últimos 15s) */}
      {avisoResetSegundos !== null && (
        <div
          role="status"
          className="fixed bottom-4 inset-x-4 z-40 max-w-2xl mx-auto bg-slate-900 text-white border border-slate-700 rounded-2xl px-5 py-4 shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3">
            <Clock className="w-6 h-6 text-amber-300 shrink-0" />
            <p className="text-sm sm:text-base font-medium">
              Para sua privacidade, esta tela voltará ao início em{' '}
              <strong className="tabular-nums text-amber-300">{avisoResetSegundos}s</strong>.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              ultimaInteracaoRef.current = Date.now();
              setAvisoResetSegundos(null);
            }}
            className="min-h-[48px] px-5 py-2.5 bg-white text-slate-950 font-bold rounded-xl text-sm whitespace-nowrap touch-manipulation"
          >
            Continuar consultando
          </button>
        </div>
      )}

      {/* Rodapé Institucional com QR Code para consulta no celular */}
      <footer className="bg-white border-t border-slate-200 mt-auto">
        <div className="max-w-5xl mx-auto px-5 sm:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-5">
          <div className="space-y-1.5 text-center sm:text-left">
            <p className="text-sm sm:text-base font-semibold text-slate-900">
              {config.orientacaoAtendimento}
            </p>
            <p className="text-xs sm:text-sm text-slate-500 tabular-nums">
              {snapshot?.atualizadoEm
                ? `Base pública atualizada em ${formatarDataHoraPtBr(snapshot.atualizadoEm)}`
                : 'Consulta pública somente leitura'}{' '}
              · Proteção de dados em conformidade com a LGPD (Lei nº 13.709/2018).
            </p>
          </div>

          {qrDataUrl && (
            <div className="flex items-center gap-3.5 bg-slate-50 border border-slate-200 rounded-2xl p-3 shrink-0">
              <img
                src={qrDataUrl}
                alt="QR Code para abrir esta consulta pública no celular"
                className="w-20 h-20 rounded-lg bg-white p-1 border border-slate-200 shrink-0"
              />
              <div className="max-w-[165px] space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-bold text-blue-950">
                  <Smartphone className="w-4 h-4 shrink-0" />
                  <span>Leve no celular</span>
                </div>
                <p className="text-xs text-slate-600 leading-snug">
                  Aponte a câmera para consultar sua situação de casa.
                </p>
              </div>
            </div>
          )}
        </div>
      </footer>

      {/* =====================================================================
          MODAL: FICHA PÚBLICA DO CANDIDATO (ALTO CONTRASTE · ZERO DADOS PRIVADOS)
      ===================================================================== */}
      {candidatoModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="totem-modal-candidato-titulo"
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-[2px] flex items-center justify-center p-4 sm:p-6"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCandidatoModal(null);
          }}
        >
          {(() => {
            const st = estiloSituacao(candidatoModal.grupoSituacao);
            const posFrenteAmpla = textoPosicaoFrente(
              candidatoModal.filaFrenteAmpla,
              'Ampla Concorrência'
            );
            const posFrenteCota = textoPosicaoFrente(candidatoModal.filaFrenteCota, 'Cota Racial');
            const posFrentePcd = textoPosicaoFrente(candidatoModal.filaFrentePcd, 'PcD');
            const temFilaFrente = Boolean(posFrenteAmpla || posFrenteCota || posFrentePcd);

            return (
              <div className="w-full max-w-2xl max-h-[92vh] bg-white border border-slate-200 rounded-3xl shadow-2xl flex flex-col overflow-hidden">
                {/* Topo da Ficha */}
                <div className="bg-blue-950 text-white px-6 py-5 flex items-start justify-between gap-4">
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs sm:text-sm font-semibold text-blue-200 uppercase tracking-wide">
                      {candidatoModal.editalCodigo}
                    </p>
                    <h2
                      id="totem-modal-candidato-titulo"
                      className="text-xl sm:text-2xl font-bold text-white leading-tight"
                    >
                      {candidatoModal.nome}
                    </h2>
                    <p className="text-sm sm:text-base text-blue-100 font-medium">
                      {candidatoModal.cargoNome}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCandidatoModal(null)}
                    aria-label="Fechar ficha"
                    className="min-w-[48px] min-h-[48px] rounded-xl bg-blue-900 hover:bg-blue-800 text-white inline-flex items-center justify-center shrink-0 touch-manipulation"
                  >
                    <X className="w-6 h-6" />
                  </button>
                </div>

                {/* Conteúdo Rolável */}
                <div className="p-6 overflow-y-auto space-y-5">
                  {/* Situação Oficial */}
                  <div className={`rounded-2xl border p-4 sm:p-5 space-y-2 ${st.bg} ${st.border}`}>
                    <div className={`flex items-center gap-2.5 text-lg font-bold ${st.text}`}>
                      {st.icon}
                      <span>Situação: {candidatoModal.statusLabel}</span>
                    </div>
                    <p className={`text-sm sm:text-base leading-relaxed ${st.text}`}>
                      {st.explicacao}
                    </p>
                  </div>

                  {/* Posição na Fila Atual (quando aguardando) */}
                  {candidatoModal.grupoSituacao === 'aguardando' && temFilaFrente && (
                    <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-2">
                      <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                        <Users className="w-5 h-5 text-blue-900" />
                        <span>Posição atual na fila de espera</span>
                      </div>
                      <ul className="space-y-1.5 text-sm sm:text-base text-slate-800 font-medium tabular-nums">
                        {posFrenteAmpla && <li>• {posFrenteAmpla}</li>}
                        {posFrenteCota && <li>• {posFrenteCota}</li>}
                        {posFrentePcd && <li>• {posFrentePcd}</li>}
                      </ul>
                    </div>
                  )}

                  {/* Classificação e Identificação Pública */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 tabular-nums">
                    {candidatoModal.posicaoAmpla && (
                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                        <p className="text-xs font-medium text-slate-500">Ampla Concorrência</p>
                        <p className="text-xl font-bold text-slate-950 mt-0.5">
                          {candidatoModal.posicaoAmpla}º lugar
                        </p>
                      </div>
                    )}
                    {candidatoModal.posicaoCotaRacial && (
                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                        <p className="text-xs font-medium text-slate-500">Cota Racial</p>
                        <p className="text-xl font-bold text-slate-950 mt-0.5">
                          {candidatoModal.posicaoCotaRacial}º lugar
                        </p>
                      </div>
                    )}
                    {candidatoModal.posicaoPcd && (
                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                        <p className="text-xs font-medium text-slate-500">Pessoa com Deficiência</p>
                        <p className="text-xl font-bold text-slate-950 mt-0.5">
                          {candidatoModal.posicaoPcd}º lugar
                        </p>
                      </div>
                    )}
                    {typeof candidatoModal.notaFinal === 'number' && (
                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                        <p className="text-xs font-medium text-slate-500">Nota Final</p>
                        <p className="text-xl font-bold text-slate-950 mt-0.5">
                          {candidatoModal.notaFinal.toLocaleString('pt-BR', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </p>
                      </div>
                    )}
                    {candidatoModal.inscricao && (
                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                        <p className="text-xs font-medium text-slate-500">Inscrição</p>
                        <p className="text-lg font-bold text-slate-950 mt-0.5">
                          {candidatoModal.inscricao}
                        </p>
                      </div>
                    )}
                    {candidatoModal.cpfParcial && (
                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                        <p className="text-xs font-medium text-slate-500">CPF (protegido LGPD)</p>
                        <p className="text-lg font-bold text-slate-950 mt-0.5 font-mono">
                          {candidatoModal.cpfParcial}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Dados do Chamamento / Nomeação / Decreto */}
                  {(candidatoModal.convocado ||
                    candidatoModal.numeracaoConvocacao ||
                    candidatoModal.eventoComparecimento ||
                    candidatoModal.secretariaDestino ||
                    candidatoModal.portariaNomeacaoNumero ||
                    candidatoModal.desistenciaDecretoNumero) && (
                    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3">
                      <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                        <FileCheck2 className="w-5 h-5 text-blue-900" />
                        <span>Histórico Oficial de Chamamento</span>
                      </div>
                      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                        {candidatoModal.tipoConvocacao &&
                          candidatoModal.tipoConvocacao !== 'nao_convocado' && (
                            <div>
                              <dt className="text-xs text-slate-500">Modalidade</dt>
                              <dd className="font-semibold text-slate-900 mt-0.5">
                                {TIPO_CONVOCACAO_LABELS[candidatoModal.tipoConvocacao] ||
                                  candidatoModal.tipoConvocacao}
                              </dd>
                            </div>
                          )}
                        {candidatoModal.numeracaoConvocacao && (
                          <div>
                            <dt className="text-xs text-slate-500">Lote / Edital de Chamamento</dt>
                            <dd className="font-semibold text-slate-900 mt-0.5">
                              {candidatoModal.numeracaoConvocacao}
                            </dd>
                          </div>
                        )}
                        {candidatoModal.eventoComparecimento && (
                          <div className="sm:col-span-2">
                            <dt className="text-xs text-slate-500 flex items-center gap-1">
                              <Calendar className="w-3.5 h-3.5" />
                              Data / Evento de Comparecimento
                            </dt>
                            <dd className="font-semibold text-slate-900 mt-0.5">
                              {candidatoModal.eventoComparecimento}
                            </dd>
                          </div>
                        )}
                        {candidatoModal.secretariaDestino && (
                          <div>
                            <dt className="text-xs text-slate-500">Secretaria de Destino</dt>
                            <dd className="font-semibold text-slate-900 mt-0.5">
                              {candidatoModal.secretariaDestino}
                            </dd>
                          </div>
                        )}
                        {candidatoModal.portariaNomeacaoNumero && (
                          <div>
                            <dt className="text-xs text-slate-500">Portaria de Nomeação</dt>
                            <dd className="font-semibold text-emerald-900 mt-0.5">
                              Portaria nº {candidatoModal.portariaNomeacaoNumero}
                              {candidatoModal.portariaNomeacaoData
                                ? ` (${formatarDataSimples(candidatoModal.portariaNomeacaoData)})`
                                : ''}
                            </dd>
                          </div>
                        )}
                        {candidatoModal.desistenciaDecretoNumero && (
                          <div className="sm:col-span-2">
                            <dt className="text-xs text-slate-500">
                              Decreto de Desistência / Torna Sem Efeito
                            </dt>
                            <dd className="font-semibold text-slate-800 mt-0.5">
                              Decreto nº {candidatoModal.desistenciaDecretoNumero}
                              {candidatoModal.desistenciaDecretoData
                                ? ` (${formatarDataSimples(candidatoModal.desistenciaDecretoData)})`
                                : ''}
                              {candidatoModal.desistenciaDecretoDiarioOficial
                                ? ` · ${candidatoModal.desistenciaDecretoDiarioOficial}`
                                : ''}
                            </dd>
                          </div>
                        )}
                      </dl>
                    </div>
                  )}

                  <p className="text-xs text-slate-500 leading-relaxed">
                    Para proteção de dados pessoais (LGPD — Lei nº 13.709/2018), documentos
                    pessoais, contatos e endereço não são exibidos neste terminal público.
                  </p>
                </div>

                {/* Botão Grande Fechar */}
                <div className="px-6 py-4 bg-slate-50 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setCandidatoModal(null)}
                    className="w-full min-h-[58px] bg-blue-950 hover:bg-blue-900 active:scale-[0.99] text-white text-lg font-bold rounded-2xl transition-all touch-manipulation"
                  >
                    Fechar Ficha
                  </button>
                </div>
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
}
