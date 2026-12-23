import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileJson,
  FileText,
  FolderPlus,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  ConfiguracaoRH,
  ContratoEstagio,
  Estagiario,
  FolhaEstagio,
  FormulaFolhaEstagio,
  LancamentoFolhaEstagio,
  NivelEstagio,
  RegimeRemuneracaoEstagio,
  StatusEstagiario,
  TipoContratoEstagio,
  TutorEstagio,
  UsuarioPerfil,
} from '../types/database.ts';
import {
  aplicarSaneamentoEstagiosEmLote,
  criarOuAbrirFolhaEstagio,
  excluirContratoEstagioERecalcular,
  finalizarFolhaEstagio,
  listarConfiguracoesRH,
  listarContratosEstagiario,
  listarEstagiarios,
  listarFolhasEstagio,
  listarLancamentosFolha,
  listarTodosContratosEstagio,
  listarTutores,
  registrarAuditoriaLGPD,
  salvarContratoEstagioERecalcular,
  atualizarFotoEstagiario,
  salvarEstagiario,
  salvarLancamentoFolhaEstagio,
  salvarTutor,
  salvarTutoresEmLote,
  vincularEstagiariosEmLote,
  vincularTutorAEstagiario,
} from '../services/rhRepository.ts';
import {
  normalizarStatusEstagiario,
  normalizarTextoEstagio,
  reconciliarBaseEstagios,
  resolverSecretariaCanonica,
  SECRETARIAS_CANONICAS_PMRC,
} from '../services/estagiosNormalizer.ts';
import type { ResultadoPreviaImportacaoTutoresLocal } from '../services/spreadsheetImporter.ts';
import {
  calcularLancamentoEstagio,
  calcularMesesAcumuladosContratos,
  calcularPrazoEfetivoContrato,
  calcularPrazoMesesContrato,
  calcularTotaisFolhaEstagio,
  formatarCPF,
  formatarDataBR,
  formatarDataExtensoPTBR,
  formatarMoedaBRL,
  hojeISO,
  mascararCPF,
  nomeMesPTBR,
  PARAMETROS_ESTAGIO_PADRAO,
  verificarTeto24Meses,
} from '../services/domainRules.ts';
import {
  baixarBlob,
  gerarPdfTextoOficial,
  gerarZipPacoteTransparencia,
  interpolarTemplate,
} from '../services/documentEngine.ts';
import {
  CATALOGO_MODELOS_PADRAO,
  DADOS_INSTITUCIONAIS_PADRAO,
} from '../services/templatesCatalog.ts';
import { gerarDocumentoPmrc } from '../services/pmrcFormsCatalog.ts';
import { criarCamposPadraoPmrc, type CentralDocumentosIntent } from '../services/pmrcPdfPrimitives.ts';
import { DocsPmrcBridgeModal } from '../components/DocsPmrcBridgeModal.tsx';
import { EstagioFrequenciaFolhaWorkspace } from '../components/EstagioFrequenciaFolhaWorkspace.tsx';
import { EstagioMemorandoModal } from '../components/EstagioMemorandoModal.tsx';
import {
  CandidatePhotoAvatar,
  PastaFotosBar,
} from '../components/CandidatePhotoComponents.tsx';
import {
  EstagiarioDetailCard,
  EstagiarioFotoFormField,
  EstagiarioPhotoLightbox,
  estagiarioToFotoRef,
} from '../components/EstagiarioDetailCard.tsx';
import { EstagioTutoresWorkspace } from '../components/EstagioTutoresWorkspace.tsx';
import { EstagioRelatoriosPanel } from '../components/EstagioRelatoriosPanel.tsx';
import {
  AutocompleteCombobox,
  type AutocompleteOption,
} from '../components/AutocompleteCombobox.tsx';
import { type PmrcBridgeDraftInput } from '../services/docsPmrcBridge.ts';

interface EstagiosPageProps {
  perfil: UsuarioPerfil;
  onAbrirCentralDocumentos?: (intent: CentralDocumentosIntent) => void;
  onNotify: (tipo: 'sucesso' | 'erro' | 'info', texto: string) => void;
  onContextSummary: (summary: string) => void;
}

const NIVEL_LABELS: Record<NivelEstagio, string> = {
  medio: 'Ensino Médio',
  tecnico: 'Técnico',
  superior: 'Superior',
  pos_graduacao: 'Pós-Graduação',
};

const STATUS_EST_LABELS: Record<StatusEstagiario, string> = {
  ativo: 'Ativo',
  desligado: 'Desligado',
  suspenso: 'Suspenso',
};

const FORMULA_LABELS: Record<FormulaFolhaEstagio, string> = {
  reformulada_recesso: 'Reformulada oficial (Bolsa + Transp. proporcionais + Recesso remunerado)',
  proporcional_total: 'Legada A — Proporcional total ((Bolsa + Transp.) / 30 × dias efetivos)',
  bolsa_proporcional_transporte_integral:
    'Legada B — Bolsa proporcional + Transporte integral quando houver falta',
};

const EMPTY_ESTAGIARIO = {
  nome: '',
  cpf: '',
  rg: '',
  dataNascimento: '',
  sexo: '',
  pcd: false,
  email: '',
  telefone: '',
  endereco: '',
  curso: '',
  instituicaoEnsino: '',
  nivel: 'superior' as NivelEstagio,
  periodo: '',
  turno: '',
  secretaria: '',
  setor: '',
  tutorId: '',
  tutorNomeLivre: '',
  tipoRemuneracao: 'remunerado' as RegimeRemuneracaoEstagio,
  status: 'ativo' as StatusEstagiario,
  mesesAcumuladosCnpj: 0,
  ultimaFolhaPonto: '',
  seiNup: '',
  matriculaFolha: '',
  inscricaoCiee: '',
  contaBanco: '',
  fotoEstagiario: '',
  observacoes: '',
};

const EMPTY_TUTOR = {
  codigoLegado: '',
  nome: '',
  cpf: '',
  matricula: '',
  cargo: '',
  formacao: '',
  registroConselho: '',
  secretaria: '',
  setor: '',
  email: '',
  telefone: '',
  atividades1: '',
  atividades2: '',
  atividades3: '',
  observacoes: '',
  ativo: true,
};

export function EstagiosPage({
  perfil,
  onAbrirCentralDocumentos,
  onNotify,
  onContextSummary,
}: EstagiosPageProps) {
  const [subtab, setSubtab] = useState<'folha' | 'estagiarios' | 'tutores' | 'relatorios'>('folha');
  const [loading, setLoading] = useState(true);

  const [estagiariosRaw, setEstagiariosRaw] = useState<Estagiario[]>([]);
  const [tutoresRaw, setTutoresRaw] = useState<TutorEstagio[]>([]);
  const [contratosRaw, setContratosRaw] = useState<ContratoEstagio[]>([]);
  const [folhas, setFolhas] = useState<FolhaEstagio[]>([]);
  const [configs, setConfigs] = useState<Record<string, ConfiguracaoRH>>({});
  const [sincronizandoTeto, setSincronizandoTeto] = useState(false);

  // Filtros e Seleção — Estagiários & Tutores
  const [busca, setBusca] = useState('');
  const [filtroStatus, setFiltroStatus] = useState<'todos' | StatusEstagiario>('todos');
  const [filtroSecretaria, setFiltroSecretaria] = useState('TODAS');
  const [filtroRegime, setFiltroRegime] = useState<'todos' | RegimeRemuneracaoEstagio>('todos');
  const [filtroAlerta, setFiltroAlerta] = useState<'todos' | 'teto_alerta' | 'sem_tutor' | 'sem_foto'>('todos');
  const [cpfsRevelados, setCpfsRevelados] = useState<Record<string, boolean>>({});
  const [estagiarioSelecionadoId, setEstagiarioSelecionadoId] = useState<string | null>(null);
  const [estagiarioFotoLightbox, setEstagiarioFotoLightbox] = useState<Estagiario | null>(null);
  const [tutorSelecionadoId, setTutorSelecionadoId] = useState<string | null>(null);

  // Modal Estagiário
  const [modalEstAberto, setModalEstAberto] = useState(false);
  const [editEstId, setEditEstId] = useState<string | undefined>(undefined);
  const [formEst, setFormEst] = useState(EMPTY_ESTAGIARIO);
  const [salvandoEst, setSalvandoEst] = useState(false);

  // Modal Contratos
  const [estContratosAlvo, setEstContratosAlvo] = useState<Estagiario | null>(null);
  const [contratosLista, setContratosLista] = useState<ContratoEstagio[]>([]);
  const [loadingContratos, setLoadingContratos] = useState(false);
  const [salvandoContrato, setSalvandoContrato] = useState(false);
  const [editContratoId, setEditContratoId] = useState<string | undefined>(undefined);
  const [confirmExcluirContratoId, setConfirmExcluirContratoId] = useState<string | null>(null);
  const [excluindoContratoId, setExcluindoContratoId] = useState<string | null>(null);
  const [formContrato, setFormContrato] = useState({
    numeroContrato: '',
    tipoContrato: 'inicial' as TipoContratoEstagio,
    dataInicio: hojeISO(),
    dataFinal: hojeISO(),
    cargaHorariaDiaria: 6,
    valorBolsa: Number(PARAMETROS_ESTAGIO_PADRAO.valorBolsa),
    valorTransporte: Number(PARAMETROS_ESTAGIO_PADRAO.valorTransporte),
    valorTaxaCiee: Number(PARAMETROS_ESTAGIO_PADRAO.valorTaxaCiee),
    regime: 'remunerado' as RegimeRemuneracaoEstagio,
    ativo: true,
    seiNup: '',
  });

  // Folha de Pagamento
  const [folhaSelecionadaId, setFolhaSelecionadaId] = useState<string>('');
  const [lancamentos, setLancamentos] = useState<LancamentoFolhaEstagio[]>([]);
  const [loadingLancamentos, setLoadingLancamentos] = useState(false);
  const [modalNovaFolhaAberto, setModalNovaFolhaAberto] = useState(false);
  const [criandoFolha, setCriandoFolha] = useState(false);
  const [formNovaFolha, setFormNovaFolha] = useState({
    ano: new Date().getFullYear(),
    mes: new Date().getMonth() + 1,
    formulaRegra: 'reformulada_recesso' as FormulaFolhaEstagio,
    seiNup: '',
  });
  const [modalMemorandoAberto, setModalMemorandoAberto] = useState(false);
  const [exportandoZip, setExportandoZip] = useState(false);
  const [preparandoPmrcKey, setPreparandoPmrcKey] = useState<string | null>(null);
  const [pmrcDraft, setPmrcDraft] = useState<PmrcBridgeDraftInput | null>(null);

  // Modal Lançamento
  const [modalLancAberto, setModalLancAberto] = useState(false);
  const [salvandoLanc, setSalvandoLanc] = useState(false);
  const [formLanc, setFormLanc] = useState({
    lancamentoId: '' as string | undefined,
    estagiarioId: '',
    numeroContrato: '',
    diasTrabalhados: 30,
    faltas: 0,
    diasRecessoRemunerado: 0,
    valorBolsaBase: Number(PARAMETROS_ESTAGIO_PADRAO.valorBolsa),
    valorTransporteBase: Number(PARAMETROS_ESTAGIO_PADRAO.valorTransporte),
    foraDaFolha: false,
    conferido: true,
    justificativa: '',
  });

  // Modal Tutor
  const [modalTutorAberto, setModalTutorAberto] = useState(false);
  const [editTutorId, setEditTutorId] = useState<string | undefined>(undefined);
  const [formTutor, setFormTutor] = useState(EMPTY_TUTOR);
  const [salvandoTutor, setSalvandoTutor] = useState(false);

  const paramEstagio = configs.parametros_estagio;
  const tetoMesesCnpj = paramEstagio?.tetoMesesCnpj ?? PARAMETROS_ESTAGIO_PADRAO.tetoMesesCnpj;
  const bolsaPadrao = paramEstagio?.valorBolsa ?? PARAMETROS_ESTAGIO_PADRAO.valorBolsa;
  const transportePadrao = paramEstagio?.valorTransporte ?? PARAMETROS_ESTAGIO_PADRAO.valorTransporte;
  const taxaCieePadrao = paramEstagio?.valorTaxaCiee ?? PARAMETROS_ESTAGIO_PADRAO.valorTaxaCiee;

  const reconciliacao = useMemo(
    () =>
      reconciliarBaseEstagios({
        estagiariosRaw,
        tutoresRaw,
        contratosRaw,
        tetoMesesCnpj,
      }),
    [estagiariosRaw, tutoresRaw, contratosRaw, tetoMesesCnpj]
  );

  const estagiarios = reconciliacao.estagiarios;
  const tutores = reconciliacao.tutores;
  const todosContratos = reconciliacao.contratos;

  async function carregarTudo(forceRefresh = false) {
    setLoading(true);
    try {
      const [estList, tutList, ctrList, folList, cfgMap] = await Promise.all([
        listarEstagiarios(5000, forceRefresh),
        listarTutores(1000, forceRefresh),
        listarTodosContratosEstagio(forceRefresh),
        listarFolhasEstagio(120, forceRefresh),
        listarConfiguracoesRH(forceRefresh),
      ]);
      const tetoCfg =
        cfgMap.parametros_estagio?.tetoMesesCnpj ?? PARAMETROS_ESTAGIO_PADRAO.tetoMesesCnpj;
      const rec = reconciliarBaseEstagios({
        estagiariosRaw: estList,
        tutoresRaw: tutList,
        contratosRaw: ctrList,
        tetoMesesCnpj: tetoCfg,
      });

      setEstagiariosRaw(estList);
      setTutoresRaw(tutList);
      setContratosRaw(ctrList);
      setFolhas(folList);
      setConfigs(cfgMap);

      const firstFolhaId = folhaSelecionadaId || folList[0]?.id || '';
      if (firstFolhaId && firstFolhaId !== folhaSelecionadaId) {
        setFolhaSelecionadaId(firstFolhaId);
      }

      const ativos = rec.estagiarios.filter((e) => e.status === 'ativo').length;
      const alertas = rec.estagiarios.filter((e) => {
        const check = verificarTeto24Meses(e.mesesAcumuladosCnpj, e.pcd, tetoCfg);
        return e.status === 'ativo' && (check.nivel === 'atencao' || check.nivel === 'excedido');
      }).length;
      onContextSummary(
        `Módulo Estágios (CIEE): ${rec.estagiarios.length} estagiários (${ativos} ativos), ${alertas} em atenção/excedido no teto de ${tetoCfg} meses, ${rec.tutores.length} tutores e ${folList.length} folhas mensais.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao carregar módulo de estágios.';
      onNotify('erro', msg);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void carregarTudo();
  }, []);

  useEffect(() => {
    if (!folhaSelecionadaId) {
      setLancamentos([]);
      return;
    }
    setLoadingLancamentos(true);
    listarLancamentosFolha(folhaSelecionadaId)
      .then((list) => setLancamentos(list))
      .catch((err) => {
        const msg = err instanceof Error ? err.message : 'Erro ao carregar lançamentos da folha.';
        onNotify('erro', msg);
      })
      .finally(() => setLoadingLancamentos(false));
  }, [folhaSelecionadaId]);

  const folhaAtual = useMemo(
    () => folhas.find((f) => f.id === folhaSelecionadaId) ?? null,
    [folhas, folhaSelecionadaId]
  );

  const totaisFolhaAtual = useMemo(() => calcularTotaisFolhaEstagio(lancamentos), [lancamentos]);

  const secretariasEstagioDisponiveis = useMemo(() => {
    const set = new Set<string>();
    estagiarios.forEach((e) => {
      if (e.secretaria?.trim()) set.add(e.secretaria.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [estagiarios]);

  // Opções inteligentes para os combos com autocompletar de Secretaria e Setor no editor do estagiário
  const opcoesSecretariaCombo = useMemo<AutocompleteOption[]>(() => {
    const contagem = new Map<string, number>();
    const nomes = new Map<string, string>();

    for (const sec of SECRETARIAS_CANONICAS_PMRC) {
      nomes.set(normalizarTextoEstagio(sec), sec);
    }
    for (const e of estagiarios) {
      const s = (e.secretaria || '').trim();
      if (!s || normalizarTextoEstagio(s) === 'nao informada') continue;
      const k = normalizarTextoEstagio(s);
      if (!nomes.has(k)) nomes.set(k, s);
      contagem.set(k, (contagem.get(k) || 0) + 1);
    }
    for (const t of tutores) {
      const s = (t.secretaria || '').trim();
      if (!s || normalizarTextoEstagio(s) === 'nao informada') continue;
      const k = normalizarTextoEstagio(s);
      if (!nomes.has(k)) nomes.set(k, s);
    }

    return Array.from(nomes.entries())
      .map(([k, label]) => {
        const qtd = contagem.get(k) || 0;
        return {
          value: label,
          sublabel: qtd > 0 ? `${qtd} estagiário(s) cadastrado(s)` : 'Secretaria oficial PMRC',
        };
      })
      .sort((a, b) => a.value.localeCompare(b.value, 'pt-BR'));
  }, [estagiarios, tutores]);

  const opcoesSetorCombo = useMemo<AutocompleteOption[]>(() => {
    const secSelecionadaNorm = normalizarTextoEstagio(formEst.secretaria);
    const setoresMap = new Map<
      string,
      { label: string; secretarias: Set<string>; qtd: number }
    >();

    const registrar = (setorRaw?: string, secRaw?: string, contarEstagiario = false) => {
      const setor = (setorRaw || '').replace(/\s+/g, ' ').trim();
      if (!setor) return;
      const k = normalizarTextoEstagio(setor);
      const sec = (secRaw || '').replace(/\s+/g, ' ').trim();
      const atual = setoresMap.get(k);
      if (atual) {
        if (sec && normalizarTextoEstagio(sec) !== 'nao informada') atual.secretarias.add(sec);
        if (contarEstagiario) atual.qtd++;
      } else {
        const secs = new Set<string>();
        if (sec && normalizarTextoEstagio(sec) !== 'nao informada') secs.add(sec);
        setoresMap.set(k, {
          label: setor,
          secretarias: secs,
          qtd: contarEstagiario ? 1 : 0,
        });
      }
    };

    for (const e of estagiarios) registrar(e.setor, e.secretaria, true);
    for (const t of tutores) registrar(t.setor, t.secretaria, false);

    return Array.from(setoresMap.values()).map((item) => {
      const listaSecs = Array.from(item.secretarias);
      const pertenceASecAtual =
        Boolean(secSelecionadaNorm) &&
        listaSecs.some((s) => normalizarTextoEstagio(s) === secSelecionadaNorm);
      const secPrincipal = listaSecs[0] || '';
      return {
        value: item.label,
        sublabel:
          secPrincipal && item.qtd > 0
            ? `${secPrincipal} · ${item.qtd} estagiário(s)`
            : secPrincipal || (item.qtd > 0 ? `${item.qtd} estagiário(s)` : undefined),
        badge: pertenceASecAtual ? 'desta secretaria' : undefined,
        prioritario: pertenceASecAtual,
        meta: secPrincipal,
      };
    });
  }, [estagiarios, tutores, formEst.secretaria]);

  const opcoesInstituicaoCombo = useMemo<AutocompleteOption[]>(() => {
    const mapa = new Map<string, { label: string; qtd: number }>();
    for (const e of estagiarios) {
      const val = (e.instituicaoEnsino || '').replace(/\s+/g, ' ').trim();
      if (!val) continue;
      const k = normalizarTextoEstagio(val);
      const atual = mapa.get(k);
      if (atual) atual.qtd++;
      else mapa.set(k, { label: val, qtd: 1 });
    }
    return Array.from(mapa.values())
      .map((item) => ({
        value: item.label,
        sublabel: `${item.qtd} estagiário(s) cadastrado(s)`,
      }))
      .sort((a, b) => a.value.localeCompare(b.value, 'pt-BR'));
  }, [estagiarios]);

  const opcoesCursoCombo = useMemo<AutocompleteOption[]>(() => {
    const mapa = new Map<
      string,
      { label: string; qtd: number; niveis: Map<NivelEstagio, number> }
    >();
    for (const e of estagiarios) {
      const val = (e.curso || '').replace(/\s+/g, ' ').trim();
      if (!val) continue;
      const k = normalizarTextoEstagio(val);
      const atual = mapa.get(k);
      if (atual) {
        atual.qtd++;
        atual.niveis.set(e.nivel, (atual.niveis.get(e.nivel) || 0) + 1);
      } else {
        const niveis = new Map<NivelEstagio, number>();
        niveis.set(e.nivel, 1);
        mapa.set(k, { label: val, qtd: 1, niveis });
      }
    }
    for (const t of tutores) {
      const val = (t.formacao || '').replace(/\s+/g, ' ').trim();
      if (!val) continue;
      const k = normalizarTextoEstagio(val);
      if (!mapa.has(k)) {
        mapa.set(k, { label: val, qtd: 0, niveis: new Map() });
      }
    }
    return Array.from(mapa.values())
      .map((item) => {
        let nivelPredom: NivelEstagio | undefined;
        let maxN = 0;
        for (const [niv, cnt] of item.niveis.entries()) {
          if (cnt > maxN) {
            maxN = cnt;
            nivelPredom = niv;
          }
        }
        const subPartes: string[] = [];
        if (nivelPredom) subPartes.push(NIVEL_LABELS[nivelPredom]);
        if (item.qtd > 0) subPartes.push(`${item.qtd} estagiário(s)`);
        return {
          value: item.label,
          sublabel: subPartes.length > 0 ? subPartes.join(' · ') : 'Formação de tutor',
          meta: nivelPredom,
        };
      })
      .sort((a, b) => a.value.localeCompare(b.value, 'pt-BR'));
  }, [estagiarios, tutores]);

  const opcoesPeriodoCombo = useMemo<AutocompleteOption[]>(() => {
    const padroes = [
      '1º Período',
      '2º Período',
      '3º Período',
      '4º Período',
      '5º Período',
      '6º Período',
      '7º Período',
      '8º Período',
      '9º Período',
      '10º Período',
      '1º Ano',
      '2º Ano',
      '3º Ano',
      'Módulo I',
      'Módulo II',
      'Módulo III',
      'Módulo IV',
      'Concluído',
    ];
    const mapa = new Map<string, { label: string; qtd: number }>();
    for (const p of padroes) {
      mapa.set(normalizarTextoEstagio(p), { label: p, qtd: 0 });
    }
    for (const e of estagiarios) {
      const val = (e.periodo || '').replace(/\s+/g, ' ').trim();
      if (!val) continue;
      const k = normalizarTextoEstagio(val);
      const atual = mapa.get(k);
      if (atual) atual.qtd++;
      else mapa.set(k, { label: val, qtd: 1 });
    }
    return Array.from(mapa.values()).map((item) => ({
      value: item.label,
      sublabel: item.qtd > 0 ? `${item.qtd} estagiário(s)` : undefined,
      prioritario: item.qtd > 0,
    }));
  }, [estagiarios]);

  const opcoesTurnoCombo = useMemo<AutocompleteOption[]>(() => {
    const padroes = ['Manhã', 'Tarde', 'Noite', 'Integral', 'EAD / Flexível', 'Manhã / Tarde'];
    const mapa = new Map<string, { label: string; qtd: number }>();
    for (const t of padroes) {
      mapa.set(normalizarTextoEstagio(t), { label: t, qtd: 0 });
    }
    for (const e of estagiarios) {
      const val = (e.turno || '').replace(/\s+/g, ' ').trim();
      if (!val) continue;
      const k = normalizarTextoEstagio(val);
      const atual = mapa.get(k);
      if (atual) atual.qtd++;
      else mapa.set(k, { label: val, qtd: 1 });
    }
    return Array.from(mapa.values()).map((item) => ({
      value: item.label,
      sublabel: item.qtd > 0 ? `${item.qtd} estagiário(s)` : undefined,
    }));
  }, [estagiarios]);

  const opcoesTutorCombo = useMemo<AutocompleteOption[]>(() => {
    const secNorm = normalizarTextoEstagio(formEst.secretaria);
    return tutores
      .filter((t) => Boolean(t.id && t.nome?.trim()))
      .map((t) => {
        const mesmaSec =
          Boolean(secNorm) && normalizarTextoEstagio(t.secretaria || '') === secNorm;
        const sub = [t.secretaria, t.setor, t.cargo].filter(Boolean).join(' · ');
        return {
          value: t.nome.trim(),
          sublabel: sub || 'Tutor cadastrado',
          badge: mesmaSec ? 'desta secretaria' : undefined,
          prioritario: mesmaSec,
          meta: t.id,
        };
      });
  }, [tutores, formEst.secretaria]);

  const opcoesSetorTutorCombo = useMemo<AutocompleteOption[]>(() => {
    const secSelecionadaNorm = normalizarTextoEstagio(formTutor.secretaria);
    const setoresMap = new Map<string, { label: string; secretarias: Set<string>; qtd: number }>();
    const registrar = (setorRaw?: string, secRaw?: string) => {
      const setor = (setorRaw || '').replace(/\s+/g, ' ').trim();
      if (!setor) return;
      const k = normalizarTextoEstagio(setor);
      const sec = (secRaw || '').replace(/\s+/g, ' ').trim();
      const atual = setoresMap.get(k);
      if (atual) {
        if (sec && normalizarTextoEstagio(sec) !== 'nao informada') atual.secretarias.add(sec);
        atual.qtd++;
      } else {
        const secs = new Set<string>();
        if (sec && normalizarTextoEstagio(sec) !== 'nao informada') secs.add(sec);
        setoresMap.set(k, { label: setor, secretarias: secs, qtd: 1 });
      }
    };
    for (const t of tutores) registrar(t.setor, t.secretaria);
    for (const e of estagiarios) registrar(e.setor, e.secretaria);

    return Array.from(setoresMap.values()).map((item) => {
      const listaSecs = Array.from(item.secretarias);
      const pertenceASecAtual =
        Boolean(secSelecionadaNorm) &&
        listaSecs.some((s) => normalizarTextoEstagio(s) === secSelecionadaNorm);
      const secPrincipal = listaSecs[0] || '';
      return {
        value: item.label,
        sublabel: secPrincipal || undefined,
        badge: pertenceASecAtual ? 'desta secretaria' : undefined,
        prioritario: pertenceASecAtual,
        meta: secPrincipal,
      };
    });
  }, [estagiarios, tutores, formTutor.secretaria]);

  const opcoesCargoTutorCombo = useMemo<AutocompleteOption[]>(() => {
    const mapa = new Map<string, { label: string; qtd: number }>();
    for (const t of tutores) {
      const val = (t.cargo || '').replace(/\s+/g, ' ').trim();
      if (!val) continue;
      const k = normalizarTextoEstagio(val);
      const atual = mapa.get(k);
      if (atual) atual.qtd++;
      else mapa.set(k, { label: val, qtd: 1 });
    }
    return Array.from(mapa.values())
      .map((item) => ({
        value: item.label,
        sublabel: `${item.qtd} tutor(es)`,
      }))
      .sort((a, b) => a.value.localeCompare(b.value, 'pt-BR'));
  }, [tutores]);

  const opcoesFormacaoTutorCombo = useMemo<AutocompleteOption[]>(() => {
    const mapa = new Map<string, { label: string; qtdTutores: number }>();
    for (const t of tutores) {
      const val = (t.formacao || '').replace(/\s+/g, ' ').trim();
      if (!val) continue;
      const k = normalizarTextoEstagio(val);
      const atual = mapa.get(k);
      if (atual) atual.qtdTutores++;
      else mapa.set(k, { label: val, qtdTutores: 1 });
    }
    for (const e of estagiarios) {
      const val = (e.curso || '').replace(/\s+/g, ' ').trim();
      if (!val) continue;
      const k = normalizarTextoEstagio(val);
      if (!mapa.has(k)) mapa.set(k, { label: val, qtdTutores: 0 });
    }
    return Array.from(mapa.values())
      .map((item) => ({
        value: item.label,
        sublabel:
          item.qtdTutores > 0 ? `${item.qtdTutores} tutor(es)` : 'Curso registrado em estágios',
      }))
      .sort((a, b) => a.value.localeCompare(b.value, 'pt-BR'));
  }, [tutores, estagiarios]);

  const contratosPorEstagiario = reconciliacao.contratosPorEstagiario;

  async function handleAplicarSaneamentoEstagios() {
    setSincronizandoTeto(true);
    try {
      const res = await aplicarSaneamentoEstagiosEmLote(reconciliacao);
      const total =
        res.estagiariosAtualizados + res.tutoresAtualizados + res.contratosAtualizados;
      onNotify(
        'sucesso',
        total > 0
          ? `Saneamento gravado na planilha Google Sheets: ${res.estagiariosAtualizados} estagiário(s), ${res.tutoresAtualizados} tutor(es) e ${res.contratosAtualizados} contrato(s) atualizados.`
          : 'Todos os cadastros de estagiários, tutores e contratos já estão padronizados na planilha.'
      );
      await carregarTudo(true);
    } catch (err) {
      onNotify(
        'erro',
        err instanceof Error ? err.message : 'Erro ao gravar saneamento na planilha.'
      );
    } finally {
      setSincronizandoTeto(false);
    }
  }

  const estagiariosFiltrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return estagiarios.filter((e) => {
      if (filtroStatus !== 'todos' && e.status !== filtroStatus) return false;
      if (filtroSecretaria !== 'TODAS' && e.secretaria !== filtroSecretaria) return false;
      if (filtroRegime !== 'todos' && e.tipoRemuneracao !== filtroRegime) return false;
      if (filtroAlerta === 'teto_alerta') {
        const t = verificarTeto24Meses(e.mesesAcumuladosCnpj, e.pcd, tetoMesesCnpj);
        if (t.nivel !== 'atencao' && t.nivel !== 'excedido') return false;
      } else if (filtroAlerta === 'sem_tutor') {
        if ((e.tutorId && e.tutorId.trim()) || (e.tutorNome && e.tutorNome.trim())) return false;
      } else if (filtroAlerta === 'sem_foto') {
        if (e.fotoEstagiario) return false;
      }
      if (!q) return true;
      return (
        e.nome.toLowerCase().includes(q) ||
        (e.cpf || '').includes(q.replace(/\D/g, '') || '___') ||
        (e.matriculaFolha || '').toLowerCase().includes(q) ||
        (e.inscricaoCiee || '').toLowerCase().includes(q) ||
        e.secretaria.toLowerCase().includes(q) ||
        (e.setor || '').toLowerCase().includes(q) ||
        (e.curso || '').toLowerCase().includes(q) ||
        (e.instituicaoEnsino || '').toLowerCase().includes(q) ||
        (e.tutorNome || '').toLowerCase().includes(q)
      );
    });
  }, [estagiarios, busca, filtroStatus, filtroSecretaria, filtroRegime, filtroAlerta, tetoMesesCnpj]);

  useEffect(() => {
    if (estagiariosFiltrados.length === 0) {
      if (estagiarioSelecionadoId !== null) setEstagiarioSelecionadoId(null);
      return;
    }
    const aindaExiste = estagiariosFiltrados.some((e) => e.id === estagiarioSelecionadoId);
    if (!aindaExiste && estagiariosFiltrados[0]?.id) {
      setEstagiarioSelecionadoId(estagiariosFiltrados[0].id);
    }
  }, [estagiariosFiltrados, estagiarioSelecionadoId]);

  const indiceEstagiarioSelecionado = useMemo(() => {
    if (estagiariosFiltrados.length === 0) return -1;
    const idx = estagiariosFiltrados.findIndex((e) => e.id === estagiarioSelecionadoId);
    return idx >= 0 ? idx : 0;
  }, [estagiariosFiltrados, estagiarioSelecionadoId]);

  const estagiarioSelecionado =
    indiceEstagiarioSelecionado >= 0
      ? estagiariosFiltrados[indiceEstagiarioSelecionado]
      : null;

  const kpisEstagiarios = useMemo(() => {
    const ativos = estagiarios.filter((e) => e.status === 'ativo');
    const remunerados = ativos.filter((e) => e.tipoRemuneracao === 'remunerado').length;
    const obrigatorios = ativos.length - remunerados;
    const alertasTeto = ativos.filter((e) => {
      const t = verificarTeto24Meses(e.mesesAcumuladosCnpj, e.pcd, tetoMesesCnpj);
      return t.nivel === 'atencao' || t.nivel === 'excedido';
    }).length;
    const semTutor = ativos.filter((e) => !e.tutorId && !e.tutorNome).length;
    const comFoto = ativos.filter((e) => Boolean(e.fotoEstagiario)).length;
    return {
      ativos: ativos.length,
      total: estagiarios.length,
      remunerados,
      obrigatorios,
      alertasTeto,
      semTutor,
      comFoto,
    };
  }, [estagiarios, tetoMesesCnpj]);

  async function alternarRevelarCpf(est: Estagiario) {
    if (!est.id) return;
    const vaiRevelar = !cpfsRevelados[est.id];
    setCpfsRevelados((prev) => ({ ...prev, [est.id!]: vaiRevelar }));
    if (vaiRevelar) {
      await registrarAuditoriaLGPD({
        acao: 'revelar_cpf',
        entidade: 'estagiarios',
        entidadeId: est.id,
        resumo: `Visualização completa do CPF do estagiário ${est.nome}.`,
      });
    }
  }

  function abrirModalNovoEstagiario() {
    setEditEstId(undefined);
    setFormEst(EMPTY_ESTAGIARIO);
    setModalEstAberto(true);
  }

  function abrirModalEditarEstagiario(est: Estagiario) {
    setEditEstId(est.id);
    setFormEst({
      nome: est.nome,
      cpf: formatarCPF(est.cpf),
      rg: est.rg || '',
      dataNascimento: est.dataNascimento || '',
      sexo: est.sexo || '',
      pcd: est.pcd,
      email: est.email || '',
      telefone: est.telefone || '',
      endereco: est.endereco || '',
      curso: est.curso || '',
      instituicaoEnsino: est.instituicaoEnsino || '',
      nivel: est.nivel,
      periodo: est.periodo || '',
      turno: est.turno || '',
      secretaria: est.secretaria,
      setor: est.setor || '',
      tutorId: est.tutorId || '',
      tutorNomeLivre: est.tutorId ? '' : est.tutorNome || '',
      tipoRemuneracao: est.tipoRemuneracao,
      status: est.status,
      mesesAcumuladosCnpj: est.mesesAcumuladosCnpj,
      ultimaFolhaPonto: est.ultimaFolhaPonto || '',
      seiNup: est.seiNup || '',
      matriculaFolha: est.matriculaFolha || '',
      inscricaoCiee: est.inscricaoCiee || '',
      contaBanco: est.contaBanco || '',
      fotoEstagiario: est.fotoEstagiario || '',
      observacoes: est.observacoes || '',
    });
    setModalEstAberto(true);
  }

  async function handleSalvarEstagiario(e: React.FormEvent) {
    e.preventDefault();
    setSalvandoEst(true);
    try {
      const tutorObj = tutores.find((t) => t.id === formEst.tutorId);
      const idSalvo = await salvarEstagiario(
        {
          nome: formEst.nome,
          cpf: formEst.cpf,
          rg: formEst.rg || undefined,
          dataNascimento: formEst.dataNascimento || undefined,
          sexo: formEst.sexo || undefined,
          pcd: formEst.pcd,
          email: formEst.email || undefined,
          telefone: formEst.telefone || undefined,
          endereco: formEst.endereco || undefined,
          curso: formEst.curso || undefined,
          instituicaoEnsino: formEst.instituicaoEnsino || undefined,
          nivel: formEst.nivel,
          periodo: formEst.periodo || undefined,
          turno: formEst.turno || undefined,
          secretaria:
            resolverSecretariaCanonica({
              secretariaRaw: formEst.secretaria,
              setorRaw: formEst.setor,
              tutorSecretaria: tutorObj?.secretaria,
            }).secretariaEfetiva || formEst.secretaria,
          setor: formEst.setor || undefined,
          tutorId: tutorObj?.id,
          tutorNome: tutorObj?.nome || formEst.tutorNomeLivre.trim() || undefined,
          tipoRemuneracao: formEst.tipoRemuneracao,
          status: normalizarStatusEstagiario(formEst.status),
          mesesAcumuladosCnpj: Number(formEst.mesesAcumuladosCnpj) || 0,
          ultimaFolhaPonto: formEst.ultimaFolhaPonto || undefined,
          seiNup: formEst.seiNup || undefined,
          matriculaFolha: formEst.matriculaFolha || undefined,
          inscricaoCiee: formEst.inscricaoCiee || undefined,
          contaBanco: formEst.contaBanco || undefined,
          fotoEstagiario: formEst.fotoEstagiario || undefined,
          observacoes: formEst.observacoes || undefined,
        },
        editEstId
      );
      setModalEstAberto(false);
      setEstagiarioSelecionadoId(idSalvo);
      onNotify(
        'sucesso',
        editEstId ? 'Estagiário atualizado com sucesso.' : 'Estagiário cadastrado com sucesso.'
      );
      await carregarTudo();
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao salvar estagiário.');
    } finally {
      setSalvandoEst(false);
    }
  }

  function resetFormularioContrato(est: Estagiario) {
    const hoje = hojeISO();
    const fimUmAno = `${Number(hoje.slice(0, 4)) + 1}${hoje.slice(4)}`;
    setEditContratoId(undefined);
    setConfirmExcluirContratoId(null);
    setFormContrato({
      numeroContrato: '',
      tipoContrato: 'inicial',
      dataInicio: hoje,
      dataFinal: fimUmAno,
      cargaHorariaDiaria: 6,
      valorBolsa: bolsaPadrao,
      valorTransporte: transportePadrao,
      valorTaxaCiee: taxaCieePadrao,
      regime: est.tipoRemuneracao,
      ativo: true,
      seiNup: est.seiNup || '',
    });
  }

  async function abrirModalContratos(est: Estagiario) {
    if (!est.id) return;
    setEstContratosAlvo(est);
    setLoadingContratos(true);
    resetFormularioContrato(est);
    try {
      const lista = await listarContratosEstagiario(est.id);
      const listaRec = lista.map((c) => ({ ...c, prazoMeses: calcularPrazoEfetivoContrato(c) }));
      setContratosLista(listaRec);
      if (listaRec.length > 0) {
        setEstContratosAlvo({
          ...est,
          mesesAcumuladosCnpj: calcularMesesAcumuladosContratos(listaRec, est.mesesAcumuladosCnpj),
        });
      }
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao listar contratos.');
    } finally {
      setLoadingContratos(false);
    }
  }

  function iniciarEdicaoContrato(c: ContratoEstagio) {
    setEditContratoId(c.id);
    setConfirmExcluirContratoId(null);
    setFormContrato({
      numeroContrato: c.numeroContrato,
      tipoContrato: c.tipoContrato,
      dataInicio: c.dataInicio,
      dataFinal: c.dataFinal,
      cargaHorariaDiaria: c.cargaHorariaDiaria || 6,
      valorBolsa: c.valorBolsa ?? bolsaPadrao,
      valorTransporte: c.valorTransporte ?? transportePadrao,
      valorTaxaCiee: c.valorTaxaCiee ?? taxaCieePadrao,
      regime: c.regime || estContratosAlvo?.tipoRemuneracao || 'remunerado',
      ativo: c.ativo,
      seiNup: c.seiNup || '',
    });
  }

  async function handleAdicionarContrato(e: React.FormEvent) {
    e.preventDefault();
    if (!estContratosAlvo?.id) return;
    setSalvandoContrato(true);
    try {
      const eraEdicao = Boolean(editContratoId);
      const { mesesAcumulados } = await salvarContratoEstagioERecalcular(
        estContratosAlvo.id,
        {
          numeroContrato: formContrato.numeroContrato,
          tipoContrato: formContrato.tipoContrato,
          dataInicio: formContrato.dataInicio,
          dataFinal: formContrato.dataFinal,
          cargaHorariaDiaria: Number(formContrato.cargaHorariaDiaria) || 6,
          valorBolsa: Number(formContrato.valorBolsa) || 0,
          valorTransporte: Number(formContrato.valorTransporte) || 0,
          valorTaxaCiee: Number(formContrato.valorTaxaCiee) || 0,
          regime: formContrato.regime,
          ativo: formContrato.ativo,
          seiNup: formContrato.seiNup || undefined,
        },
        editContratoId
      );
      const lista = await listarContratosEstagiario(estContratosAlvo.id);
      setContratosLista(lista.map((c) => ({ ...c, prazoMeses: calcularPrazoEfetivoContrato(c) })));
      setEstContratosAlvo({ ...estContratosAlvo, mesesAcumuladosCnpj: mesesAcumulados });
      resetFormularioContrato(estContratosAlvo);
      onNotify(
        'sucesso',
        `${eraEdicao ? 'Contrato atualizado' : 'Contrato registrado'}. Teto 24M recalculado para ${mesesAcumulados.toFixed(1)} meses no CNPJ.`
      );
      await carregarTudo(true);
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao salvar contrato.');
    } finally {
      setSalvandoContrato(false);
    }
  }

  async function handleExcluirContrato(contratoId: string) {
    if (!estContratosAlvo?.id) return;
    setExcluindoContratoId(contratoId);
    try {
      const { mesesAcumulados } = await excluirContratoEstagioERecalcular(
        estContratosAlvo.id,
        contratoId
      );
      const lista = await listarContratosEstagiario(estContratosAlvo.id);
      setContratosLista(lista.map((c) => ({ ...c, prazoMeses: calcularPrazoEfetivoContrato(c) })));
      setEstContratosAlvo({ ...estContratosAlvo, mesesAcumuladosCnpj: mesesAcumulados });
      if (editContratoId === contratoId) {
        resetFormularioContrato(estContratosAlvo);
      }
      setConfirmExcluirContratoId(null);
      onNotify(
        'sucesso',
        `Contrato excluído. Tempo acumulado recalculado para ${mesesAcumulados.toFixed(1)} meses no CNPJ.`
      );
      await carregarTudo(true);
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao excluir contrato.');
    } finally {
      setExcluindoContratoId(null);
    }
  }

  async function handleCartaApresentacaoPdf(est: Estagiario) {
    try {
      const contratos = est.id ? await listarContratosEstagiario(est.id) : [];
      const ativo = contratos.find((c) => c.ativo) || contratos[0];
      const tpl = CATALOGO_MODELOS_PADRAO.find((m) => m.codigo === 'carta_apresentacao_estagiario');
      const assinantes = configs.assinantes_oficiais;
      const corpo = interpolarTemplate(tpl?.corpoTemplate || '', {
        SEI_NUP: est.seiNup || ativo?.seiNup || 'A informar no SEI',
        SECRETARIA: est.secretaria,
        SETOR: est.setor || 'Setor Administrativo',
        ESTAGIARIO_NOME: est.nome,
        ESTAGIARIO_CPF_MASCARADO: est.cpfMascarado || mascararCPF(est.cpf),
        CURSO: est.curso || 'Não informado',
        INSTITUICAO_ENSINO: est.instituicaoEnsino || 'Instituição de Ensino',
        NUMERO_CONTRATO: ativo?.numeroContrato || 'Pendente de registro',
        DATA_INICIO: ativo ? formatarDataBR(ativo.dataInicio) : '__/__/____',
        DATA_FINAL: ativo ? formatarDataBR(ativo.dataFinal) : '__/__/____',
        TUTOR_NOME: est.tutorNome || 'A definir pela Secretaria',
        DATA_EXTENSO: formatarDataExtensoPTBR(),
        ASSINANTE_DIRETOR_NOME:
          assinantes?.assinanteDiretorNome || DADOS_INSTITUCIONAIS_PADRAO.assinanteDiretorNome,
        ASSINANTE_DIRETOR_CARGO:
          assinantes?.assinanteDiretorCargo || DADOS_INSTITUCIONAIS_PADRAO.assinanteDiretorCargo,
      });

      const blob = await gerarPdfTextoOficial({
        titulo: 'CARTA DE APRESENTAÇÃO DE ESTAGIÁRIO',
        subtitulo: `Termo de Compromisso CIEE • ${est.secretaria}`,
        corpo,
        config: {
          orgaoNome: configs.institucional_prefeitura?.orgaoNome,
          cnpj: configs.institucional_prefeitura?.cnpj,
          enderecoInstitucional: configs.institucional_prefeitura?.enderecoInstitucional,
        },
      });
      baixarBlob(blob, `Carta_Apresentacao_${est.nome.replace(/\s+/g, '_')}.pdf`);
      await registrarAuditoriaLGPD({
        acao: 'exportar_pdf',
        entidade: 'estagiarios',
        entidadeId: est.id,
        resumo: `Gerada Carta de Apresentação (PDF) para ${est.nome}.`,
      });
      onNotify('sucesso', `Carta de Apresentação de ${est.nome} baixada em PDF.`);
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao gerar Carta de Apresentação.');
    }
  }

  async function handleCartaApresentacaoDocsPmrc(est: Estagiario) {
    const key = `carta-${est.id || est.nome}`;
    setPreparandoPmrcKey(key);
    try {
      const contratos = est.id ? await listarContratosEstagiario(est.id) : [];
      const ativo = contratos.find((c) => c.ativo) || contratos[0];
      const tpl = CATALOGO_MODELOS_PADRAO.find((m) => m.codigo === 'estagio_carta_apresentacao');
      const assinantes = configs.assinantes_oficiais;
      const corpo = interpolarTemplate(tpl?.corpoTemplate || '', {
        SECRETARIA: est.secretaria,
        ESTAGIARIO_NOME: est.nome,
        ESTAGIARIO_CPF_MASCARADO: est.cpfMascarado || mascararCPF(est.cpf),
        CURSO: est.curso || 'Não informado',
        INSTITUICAO_ENSINO: est.instituicaoEnsino || 'Instituição de Ensino',
        NUMERO_CONTRATO: ativo?.numeroContrato || 'Pendente de registro',
        DATA_INICIO: ativo ? formatarDataBR(ativo.dataInicio) : '__/__/____',
        DATA_FINAL: ativo ? formatarDataBR(ativo.dataFinal) : '__/__/____',
        TUTOR_NOME: est.tutorNome || 'A definir pela Secretaria',
        DATA_EXTENSO: formatarDataExtensoPTBR(),
        ASSINANTE_DIRETOR_NOME:
          assinantes?.assinanteDiretorNome || DADOS_INSTITUCIONAIS_PADRAO.assinanteDiretorNome,
        ASSINANTE_DIRETOR_CARGO:
          assinantes?.assinanteDiretorCargo || DADOS_INSTITUCIONAIS_PADRAO.assinanteDiretorCargo,
      });

      const blob = await gerarPdfTextoOficial({
        titulo: 'CARTA DE APRESENTAÇÃO DE ESTAGIÁRIO',
        subtitulo: `Termo de Compromisso CIEE • ${est.secretaria}`,
        corpo,
        config: {
          orgaoNome: configs.institucional_prefeitura?.orgaoNome,
          cnpj: configs.institucional_prefeitura?.cnpj,
          enderecoInstitucional: configs.institucional_prefeitura?.enderecoInstitucional,
        },
      });

      setPmrcDraft({
        idExterno: `SGRH-EST-CARTA-${est.id || Date.now()}`,
        numeroExterno: ativo?.numeroContrato || '',
        titulo: `Carta de Apresentação de Estagiário — ${est.nome}`,
        assunto: `Apresentação de Estagiário CIEE (${est.secretaria})`,
        processoSei: ativo?.seiNup || est.seiNup || '',
        secretaria: est.secretaria,
        categoriaOrigem: 'DECLARACAO_FUNCIONAL',
        tipoDocumentoSugerido: 'DECLARACAO',
        servidorAlvo: {
          nome: est.nome,
          matricula: est.matriculaFolha || ativo?.numeroContrato || '',
          cargo: `Estagiário — ${est.curso || NIVEL_LABELS[est.nivel]}`,
        },
        dataDocumento: hojeISO(),
        conteudoTexto: corpo,
        dadosEstruturados: {
          tipoMovimentacao: 'Carta de Apresentação de Estagiário',
          vigenciaInicio: ativo ? formatarDataBR(ativo.dataInicio) : '',
          vigenciaFim: ativo ? formatarDataBR(ativo.dataFinal) : '',
          lotacao: est.secretaria,
          vinculo:
            est.tipoRemuneracao === 'remunerado'
              ? 'Estagiário Remunerado (CIEE)'
              : 'Estágio Obrigatório Não Remunerado',
          baseLegal: 'Lei Federal nº 11.788/2008 (Lei do Estágio)',
        },
        pdfNomeArquivo: `Carta_Apresentacao_${est.nome.replace(/\s+/g, '_')}.pdf`,
        pdfBlob: blob,
      });
    } catch (err) {
      onNotify(
        'erro',
        err instanceof Error ? err.message : 'Erro ao preparar Carta de Apresentação para o Docs PMRC.'
      );
    } finally {
      setPreparandoPmrcKey(null);
    }
  }

  async function handleCriarNovaFolha(e: React.FormEvent) {
    e.preventDefault();
    setCriandoFolha(true);
    try {
      const id = await criarOuAbrirFolhaEstagio({
        ano: Number(formNovaFolha.ano),
        mes: Number(formNovaFolha.mes),
        formulaRegra: formNovaFolha.formulaRegra,
        valorBolsaPadrao: bolsaPadrao,
        valorTransportePadrao: transportePadrao,
        valorTaxaCieePadrao: taxaCieePadrao,
        seiNup: formNovaFolha.seiNup || undefined,
      });
      setModalNovaFolhaAberto(false);
      await carregarTudo();
      setFolhaSelecionadaId(id);
      onNotify('sucesso', 'Competência da folha aberta com sucesso.');
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao abrir competência.');
    } finally {
      setCriandoFolha(false);
    }
  }

  function abrirModalNovoLancamento(lanc?: LancamentoFolhaEstagio, estagiarioAlvo?: Estagiario) {
    if (!folhaAtual) return;
    if (lanc) {
      setFormLanc({
        lancamentoId: lanc.id,
        estagiarioId: lanc.estagiarioId,
        numeroContrato: lanc.numeroContrato || '',
        diasTrabalhados: lanc.diasTrabalhados,
        faltas: lanc.faltas,
        diasRecessoRemunerado: lanc.diasRecessoRemunerado,
        valorBolsaBase: lanc.valorBolsaBase,
        valorTransporteBase: lanc.valorTransporteBase,
        foraDaFolha: lanc.foraDaFolha,
        conferido: lanc.conferido,
        justificativa: lanc.justificativa || '',
      });
    } else {
      const primeiroAtivo =
        estagiarioAlvo ||
        estagiarios.find((e) => e.status === 'ativo' && e.tipoRemuneracao === 'remunerado');
      setFormLanc({
        lancamentoId: undefined,
        estagiarioId: primeiroAtivo?.id || '',
        numeroContrato: '',
        diasTrabalhados: 30,
        faltas: 0,
        diasRecessoRemunerado: 0,
        valorBolsaBase: folhaAtual.valorBolsaPadrao,
        valorTransporteBase: folhaAtual.valorTransportePadrao,
        foraDaFolha: false,
        conferido: true,
        justificativa: '',
      });
    }
    setModalLancAberto(true);
  }

  const previaLancamento = useMemo(() => {
    if (!folhaAtual) return null;
    return calcularLancamentoEstagio({
      diasTrabalhados: Number(formLanc.diasTrabalhados) || 0,
      faltas: Number(formLanc.faltas) || 0,
      diasRecessoRemunerado: Number(formLanc.diasRecessoRemunerado) || 0,
      valorBolsaBase: Number(formLanc.valorBolsaBase) || 0,
      valorTransporteBase: Number(formLanc.valorTransporteBase) || 0,
      taxaCiee: folhaAtual.valorTaxaCieePadrao,
      formula: folhaAtual.formulaRegra,
      foraDaFolha: formLanc.foraDaFolha,
    });
  }, [folhaAtual, formLanc]);

  async function handleSalvarLancamento(e: React.FormEvent) {
    e.preventDefault();
    if (!folhaAtual) return;
    const est = estagiarios.find((item) => item.id === formLanc.estagiarioId);
    if (!est || !est.id) {
      onNotify('erro', 'Selecione um estagiário válido.');
      return;
    }
    setSalvandoLanc(true);
    try {
      await salvarLancamentoFolhaEstagio({
        folha: folhaAtual,
        lancamentoId: formLanc.lancamentoId,
        estagiarioId: est.id,
        estagiarioNome: est.nome,
        estagiarioCpfMascarado: est.cpfMascarado || mascararCPF(est.cpf),
        numeroContrato: formLanc.numeroContrato || undefined,
        secretaria: est.secretaria,
        diasTrabalhados: Number(formLanc.diasTrabalhados) || 0,
        faltas: Number(formLanc.faltas) || 0,
        diasRecessoRemunerado: Number(formLanc.diasRecessoRemunerado) || 0,
        valorBolsaBase: Number(formLanc.valorBolsaBase) || 0,
        valorTransporteBase: Number(formLanc.valorTransporteBase) || 0,
        foraDaFolha: formLanc.foraDaFolha,
        conferido: formLanc.conferido,
        justificativa: formLanc.justificativa || undefined,
      });
      setModalLancAberto(false);
      const [novosLancs, novasFolhas] = await Promise.all([
        listarLancamentosFolha(folhaAtual.id!),
        listarFolhasEstagio(),
      ]);
      setLancamentos(novosLancs);
      setFolhas(novasFolhas);
      onNotify('sucesso', `Lançamento de ${est.nome} gravado e totais da folha recalculados.`);
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao salvar lançamento.');
    } finally {
      setSalvandoLanc(false);
    }
  }

  async function recarregarFolhaAtual() {
    if (!folhaSelecionadaId) {
      await carregarTudo();
      return;
    }
    const [novosLancs, novasFolhas] = await Promise.all([
      listarLancamentosFolha(folhaSelecionadaId, true),
      listarFolhasEstagio(48, true),
    ]);
    setLancamentos(novosLancs);
    setFolhas(novasFolhas);
  }

  async function handleFinalizarFolha(seiNupInformado?: string) {
    if (!folhaAtual?.id) return;
    try {
      await finalizarFolhaEstagio(
        folhaAtual.id,
        seiNupInformado !== undefined ? seiNupInformado : folhaAtual.seiNup
      );
      await recarregarFolhaAtual();
      onNotify('sucesso', `Folha ${folhaAtual.competencia} finalizada e travada para edição.`);
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao finalizar folha.');
    }
  }

  async function handleExportarTransparenciaZip() {
    if (!folhaAtual) return;
    setExportandoZip(true);
    try {
      const ativos = estagiarios.filter((e) => e.status === 'ativo');
      const { blob, nomeArquivo } = await gerarZipPacoteTransparencia({
        folha: {
          ...folhaAtual,
          totalEstagiarios: totaisFolhaAtual.totalEstagiarios,
          totalLiquido: totaisFolhaAtual.totalLiquido,
          totalTaxaCiee: totaisFolhaAtual.totalTaxaCiee,
        },
        lancamentos,
        estagiariosAtivos: ativos,
        config: {
          orgaoNome: configs.institucional_prefeitura?.orgaoNome,
          cnpj: configs.institucional_prefeitura?.cnpj,
          enderecoInstitucional: configs.institucional_prefeitura?.enderecoInstitucional,
        },
      });
      baixarBlob(blob, nomeArquivo);
      await registrarAuditoriaLGPD({
        acao: 'exportar_zip',
        entidade: 'folhas_estagio',
        entidadeId: folhaAtual.id,
        resumo: `Exportado pacote de 4 PDFs do Portal da Transparência (${folhaAtual.competencia}).`,
      });
      onNotify('sucesso', `Pacote de 4 PDFs da competência ${folhaAtual.competencia} baixado (.zip).`);
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao gerar pacote de transparência.');
    } finally {
      setExportandoZip(false);
    }
  }



  async function handleFichaCadastralPdf(est: Estagiario) {
    try {
      const ctrs = est.id ? contratosPorEstagiario.get(est.id) || [] : [];
      const teto = verificarTeto24Meses(est.mesesAcumuladosCnpj, est.pcd, tetoMesesCnpj);
      const blocoContratos =
        ctrs.length > 0
          ? ctrs
              .map(
                (c, i) =>
                  `${i + 1}. Contrato ${c.numeroContrato} (${c.tipoContrato}) — Vigência: ${formatarDataBR(
                    c.dataInicio
                  )} a ${formatarDataBR(c.dataFinal)} (${calcularPrazoEfetivoContrato(c).toFixed(1)} meses) · ${
                    c.ativo ? 'Ativo' : 'Encerrado'
                  } · Bolsa ${formatarMoedaBRL(c.valorBolsa)} · VT ${formatarMoedaBRL(
                    c.valorTransporte
                  )}`
              )
              .join('\n')
          : 'Nenhum contrato (TCE / Aditivo) registrado até o momento.';

      const corpo = [
        `DADOS PESSOAIS E CONTATO`,
        `Nome Completo: ${est.nome}`,
        `CPF: ${formatarCPF(est.cpf)} | RG: ${est.rg || 'Não informado'} | Sexo: ${est.sexo || 'N/I'}`,
        `Data de Nascimento: ${est.dataNascimento ? formatarDataBR(est.dataNascimento) : 'Não informada'} | PcD (Art. 11, Lei 11.788/08): ${est.pcd ? 'SIM' : 'NÃO'}`,
        `Telefone: ${est.telefone || 'Não informado'} | E-mail: ${est.email || 'Não informado'}`,
        `Endereço: ${est.endereco || 'Não informado'}`,
        ``,
        `FORMAÇÃO ACADÊMICA`,
        `Instituição de Ensino / Polo: ${est.instituicaoEnsino || 'Não informada'}`,
        `Curso: ${est.curso || 'Não informado'} | Nível: ${NIVEL_LABELS[est.nivel]}`,
        `Período: ${est.periodo || 'N/I'} | Turno: ${est.turno || 'N/I'}`,
        ``,
        `LOTAÇÃO, SUPERVISÃO E DADOS CIEE`,
        `Secretaria: ${est.secretaria} | Setor / Unidade: ${est.setor || 'Não informado'}`,
        `Tutor / Supervisor: ${est.tutorNome || 'Sem tutor vinculado'}`,
        `Regime: ${est.tipoRemuneracao === 'remunerado' ? 'Remunerado (CIEE)' : 'Obrigatório / Não Remunerado'} | Situação: ${STATUS_EST_LABELS[est.status]}`,
        `Matrícula (Folha / DP): ${est.matriculaFolha || 'Não informada'} | Inscrição CIEE: ${est.inscricaoCiee || 'Não informada'}`,
        `Conta Bancária: ${est.contaBanco || 'Não informada'} | Processo SEI / NUP: ${est.seiNup || 'Não informado'}`,
        `Última Folha de Ponto: ${est.ultimaFolhaPonto ? formatarDataBR(est.ultimaFolhaPonto) : 'N/I'}`,
        `Tempo Acumulado no CNPJ: ${est.mesesAcumuladosCnpj.toFixed(1)} meses (${teto.mensagem})`,
        ``,
        `HISTÓRICO DE CONTRATOS / TERMOS DE COMPROMISSO DE ESTÁGIO`,
        blocoContratos,
        est.observacoes ? `\nOBSERVAÇÕES\n${est.observacoes}` : '',
        ``,
        `Rio Claro – RJ, ${formatarDataExtensoPTBR()}.`,
        `${configs.institucional_prefeitura?.assinanteDiretorNome || DADOS_INSTITUCIONAIS_PADRAO.assinanteDiretorNome}`,
        `${configs.institucional_prefeitura?.assinanteDiretorCargo || DADOS_INSTITUCIONAIS_PADRAO.assinanteDiretorCargo}`,
      ]
        .filter((l) => l !== undefined)
        .join('\n');

      const blob = await gerarPdfTextoOficial({
        titulo: 'FICHA CADASTRAL DE ESTAGIÁRIO (CIEE)',
        subtitulo: `${est.secretaria} · ${STATUS_EST_LABELS[est.status]}`,
        corpo,
        config: {
          orgaoNome: configs.institucional_prefeitura?.orgaoNome,
          cnpj: configs.institucional_prefeitura?.cnpj,
          enderecoInstitucional: configs.institucional_prefeitura?.enderecoInstitucional,
        },
      });
      baixarBlob(blob, `Ficha_Estagiario_${est.nome.replace(/\s+/g, '_')}.pdf`);
      onNotify('sucesso', `Ficha cadastral de ${est.nome} gerada em PDF.`);
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao gerar ficha PDF.');
    }
  }

  async function handleDeclaracaoEstagioPdf(est: Estagiario) {
    try {
      const ctrs = est.id ? contratosPorEstagiario.get(est.id) || [] : [];
      const ativo = ctrs.find((c) => c.ativo) || ctrs[0];
      const periodoTexto = ativo
        ? `no período de ${formatarDataBR(ativo.dataInicio)} a ${formatarDataBR(ativo.dataFinal)}, com carga horária de ${ativo.cargaHorariaDiaria || 6} horas diárias`
        : `com ${est.mesesAcumuladosCnpj.toFixed(1)} mês(es) acumulados nesta Prefeitura`;

      const corpo = [
        `DECLARAÇÃO DE VÍNCULO / REALIZAÇÃO DE ESTÁGIO`,
        ``,
        `Declaramos, para os devidos fins de comprovação junto à Instituição de Ensino ${est.instituicaoEnsino || '(Instituição de Ensino)'} e ao Centro de Integração Empresa-Escola (CIEE), que ${est.nome}, portador(a) do CPF nº ${formatarCPF(est.cpf)}${est.rg ? ` e RG nº ${est.rg}` : ''}, regularmente matriculado(a) no curso de ${est.curso || '(Curso)'} (${NIVEL_LABELS[est.nivel]}), ${est.status === 'ativo' ? 'encontra-se realizando' : 'realizou'} estágio ${est.tipoRemuneracao === 'remunerado' ? 'não obrigatório remunerado' : 'curricular obrigatório não remunerado'} nesta Prefeitura Municipal de Rio Claro – RJ, lotado(a) na ${est.secretaria}${est.setor ? ` (${est.setor})` : ''}, ${periodoTexto}, sob a supervisão do(a) tutor(a) ${est.tutorNome || 'designado pela chefia da unidade'}.`,
        ``,
        `O estágio é regido pela Lei Federal nº 11.788, de 25 de setembro de 2008, não gerando vínculo empregatício de qualquer natureza com a Administração Pública Municipal.`,
        ``,
        `Rio Claro – RJ, ${formatarDataExtensoPTBR()}.`,
        ``,
        `______________________________________________________`,
        `${configs.institucional_prefeitura?.assinanteDiretorNome || DADOS_INSTITUCIONAIS_PADRAO.assinanteDiretorNome}`,
        `${configs.institucional_prefeitura?.assinanteDiretorCargo || DADOS_INSTITUCIONAIS_PADRAO.assinanteDiretorCargo}`,
      ].join('\n');

      const blob = await gerarPdfTextoOficial({
        titulo: 'DECLARAÇÃO DE ESTÁGIO',
        subtitulo: `Lei Federal nº 11.788/2008 · ${est.secretaria}`,
        corpo,
        config: {
          orgaoNome: configs.institucional_prefeitura?.orgaoNome,
          cnpj: configs.institucional_prefeitura?.cnpj,
          enderecoInstitucional: configs.institucional_prefeitura?.enderecoInstitucional,
        },
      });
      baixarBlob(blob, `Declaracao_Estagio_${est.nome.replace(/\s+/g, '_')}.pdf`);
      onNotify('sucesso', `Declaração de estágio de ${est.nome} gerada em PDF.`);
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao gerar declaração PDF.');
    }
  }

  async function handleFolhaPontoIndividualPdf(est: Estagiario) {
    try {
      const custom = criarCamposPadraoPmrc(configs);
      const hoje = new Date();
      custom.mesCompetencia = folhaAtual?.mes || hoje.getMonth() + 1;
      custom.anoCompetencia = folhaAtual?.ano || hoje.getFullYear();
      const gerado = await gerarDocumentoPmrc('folha_frequencia_estagiario', {
        estagiario: est,
        estagiarios: [est],
        contratosEstagiario: est.id ? contratosPorEstagiario.get(est.id) || [] : [],
        tutores,
        configs,
        custom,
      });
      baixarBlob(gerado.blob, gerado.nomeArquivo);
      onNotify('sucesso', `Folha de ponto de ${est.nome} gerada em PDF.`);
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao gerar folha de ponto PDF.');
    }
  }

  async function handleCopiarTexto(valor: string, rotulo: string) {
    try {
      await navigator.clipboard.writeText(valor);
      onNotify('sucesso', `${rotulo} copiado.`);
    } catch {
      onNotify('erro', `Não foi possível copiar ${rotulo.toLowerCase()}.`);
    }
  }

  async function handleVincularEstagiarioAoTutor(
    estagiarioId: string,
    tutor: TutorEstagio | null
  ) {
    try {
      await vincularTutorAEstagiario(
        estagiarioId,
        tutor ? { id: tutor.id, nome: tutor.nome } : null
      );
      onNotify(
        'sucesso',
        tutor
          ? `Estagiário vinculado ao tutor ${tutor.nome}.`
          : 'Vínculo de tutor removido do estagiário.'
      );
      await carregarTudo();
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao atualizar vínculo do tutor.');
    }
  }

  async function handleImportarTutoresDosEstagiarios(
    candidatos: Array<{ nome: string; secretaria: string; setor?: string; estagiarioIds: string[] }>
  ) {
    try {
      const salvos = await salvarTutoresEmLote(
        candidatos.map((item) => ({
          dados: {
            nome: item.nome,
            secretaria: item.secretaria,
            setor: item.setor,
            ativo: true,
          },
        }))
      );
      const vinculos: Array<{ estagiarioId: string; tutorId: string; tutorNome: string }> = [];
      candidatos.forEach((item, idx) => {
        const salvo = salvos[idx];
        if (!salvo) return;
        for (const estId of item.estagiarioIds) {
          vinculos.push({ estagiarioId: estId, tutorId: salvo.id, tutorNome: item.nome });
        }
      });
      const vinculados = await vincularEstagiariosEmLote(vinculos);
      onNotify(
        'sucesso',
        `${salvos.length} tutor(es) importado(s) e ${vinculados} vínculo(s) de estagiários atualizados.`
      );
      await carregarTudo(true);
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao importar tutores.');
    }
  }

  async function handleSincronizarTutoresLote(
    previa: ResultadoPreviaImportacaoTutoresLocal,
    chavesSelecionadas: Set<string>,
    vincularEstagiarios: boolean
  ) {
    try {
      const alvos = previa.itens.filter(
        (item) => chavesSelecionadas.has(item.chave) && item.acao !== 'identico'
      );
      if (alvos.length === 0) return;

      const salvos = await salvarTutoresEmLote(
        alvos.map((item) => ({
          id: item.docIdDestino,
          merge: item.acao === 'enriquecer',
          dados: item.dados,
        }))
      );

      let vinculados = 0;
      if (vincularEstagiarios) {
        const vinculos: Array<{ estagiarioId: string; tutorId: string; tutorNome: string }> = [];
        const vistos = new Set<string>();
        for (const item of previa.itens) {
          if (item.estagiariosParaVincular.length === 0) continue;
          // Vincula estagiários tanto para tutores recém-gravados quanto para já existentes na base
          const alvoGravado = chavesSelecionadas.has(item.chave) || item.acao === 'identico';
          if (!alvoGravado) continue;
          for (const est of item.estagiariosParaVincular) {
            if (vistos.has(est.id)) continue;
            vistos.add(est.id);
            vinculos.push({
              estagiarioId: est.id,
              tutorId: item.docIdDestino,
              tutorNome: item.dados.nome,
            });
          }
        }
        vinculados = await vincularEstagiariosEmLote(vinculos);
      }

      const novosQtd = alvos.filter((i) => i.acao === 'novo').length;
      const enriquecidosQtd = alvos.filter((i) => i.acao === 'enriquecer').length;
      onNotify(
        'sucesso',
        `Sincronização concluída: ${novosQtd} novo(s), ${enriquecidosQtd} completado(s)${
          vinculados > 0 ? ` e ${vinculados} estagiário(s) vinculado(s) automaticamente` : ''
        } (${salvos.length} gravado(s)).`
      );
      await carregarTudo(true);
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao sincronizar tutores em lote.');
    }
  }

  async function handleSalvarTutor(e: React.FormEvent) {
    e.preventDefault();
    setSalvandoTutor(true);
    try {
      const idSalvo = await salvarTutor(
        {
          codigoLegado: formTutor.codigoLegado || undefined,
          nome: formTutor.nome,
          cpf: formTutor.cpf || undefined,
          matricula: formTutor.matricula || undefined,
          cargo: formTutor.cargo || undefined,
          formacao: formTutor.formacao || undefined,
          registroConselho: formTutor.registroConselho || undefined,
          secretaria: formTutor.secretaria,
          setor: formTutor.setor || undefined,
          email: formTutor.email || undefined,
          telefone: formTutor.telefone || undefined,
          atividades1: formTutor.atividades1 || undefined,
          atividades2: formTutor.atividades2 || undefined,
          atividades3: formTutor.atividades3 || undefined,
          observacoes: formTutor.observacoes || undefined,
          ativo: formTutor.ativo,
        },
        editTutorId
      );
      setModalTutorAberto(false);
      setTutorSelecionadoId(idSalvo);
      onNotify('sucesso', editTutorId ? 'Tutor atualizado.' : 'Tutor cadastrado com sucesso.');
      await carregarTudo(true);
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao salvar tutor.');
    } finally {
      setSalvandoTutor(false);
    }
  }

  async function handleFotoEstagiarioAtualizada(est: Estagiario, novoNomeArquivo: string) {
    if (!est.id) return;
    const valorLimpo = novoNomeArquivo.trim();
    await atualizarFotoEstagiario(est.id, valorLimpo, est.nome);
    setEstagiariosRaw((prev) =>
      prev.map((item) =>
        item.id === est.id ? { ...item, fotoEstagiario: valorLimpo || undefined } : item
      )
    );
    setEstagiarioFotoLightbox((prev) =>
      prev && prev.id === est.id ? { ...prev, fotoEstagiario: valorLimpo || undefined } : prev
    );
  }

  const folhaTravada = folhaAtual?.status === 'finalizada' && perfil.perfil !== 'admin_rh';
  const prazoPrevistoNovoContrato = calcularPrazoMesesContrato(
    formContrato.dataInicio,
    formContrato.dataFinal
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-slate-500 gap-2.5">
        <Loader2 className="w-5 h-5 animate-spin text-blue-900" />
        <span className="text-sm">Carregando módulo de estágios e folha CIEE...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Cabeçalho e Sub-abas */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            Estágios (CIEE) · Frequência & Folha de Pagamento
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Controle de frequência mensal, lançamento em lote para a folha, Memorando de Pagamento
            oficial e teto legal de {tetoMesesCnpj} meses (Lei 11.788/2008).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-white p-1">
            {(
              [
                { id: 'folha', label: `Frequência & Folha (${folhas.length})` },
                { id: 'estagiarios', label: `Estagiários (${estagiarios.length})` },
                { id: 'tutores', label: `Tutores (${tutores.length})` },
                { id: 'relatorios', label: 'Relatórios' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                data-tip={`tab-estagios-${t.id}`}
                onClick={() => setSubtab(t.id)}
                className={`px-3.5 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  subtab === t.id
                    ? 'bg-blue-900 text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          {onAbrirCentralDocumentos && (
            <button
              type="button"
              onClick={() =>
                onAbrirCentralDocumentos({
                  formId: subtab === 'folha' ? 'memorando_fopag_estagiarios' : undefined,
                  categoria: 'estagios_relatorios',
                  competencia: folhaAtual?.competencia,
                  origemLabel: 'Módulo de Estágios (CIEE)',
                })
              }
              className="min-h-[42px] px-3.5 py-2 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <FileText className="w-4 h-4" />
              Central de Documentos
            </button>
          )}
        </div>
      </div>

      {/* ABA 1: ESTAGIÁRIOS & CONTRATOS (MESTRE-DETALHE + FOTOS DO DRIVE) */}
      {subtab === 'estagiarios' && (
        <div className="space-y-4">
          <PastaFotosBar compact />

          {reconciliacao.resumoAuditoria.totalCorrecoesEmLote > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs text-amber-950">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">
                    Auditoria automática: {reconciliacao.resumoAuditoria.totalCorrecoesEmLote}{' '}
                    registro(s) padronizados em tela (aguardando gravação na planilha)
                  </p>
                  <p className="text-amber-900/90 mt-0.5">
                    {reconciliacao.resumoAuditoria.secretariasFalsaAdm > 0
                      ? `${reconciliacao.resumoAuditoria.secretariasFalsaAdm} lotação(ões) indevida(s) em "Administração" corrigida(s) pelo setor/tutor · `
                      : ''}
                    {reconciliacao.resumoAuditoria.vinculosTutorCorrigiveis > 0
                      ? `${reconciliacao.resumoAuditoria.vinculosTutorCorrigiveis} vínculo(s) Estagiário ↔ Tutor recuperado(s) · `
                      : ''}
                    {reconciliacao.resumoAuditoria.teto24mDivergentes > 0 ||
                    reconciliacao.resumoAuditoria.contratosPrazoDivergente > 0
                      ? `${reconciliacao.resumoAuditoria.teto24mDivergentes} teto(s) 24M e ${reconciliacao.resumoAuditoria.contratosPrazoDivergente} contrato(s) recalculados`
                      : 'Padronização de secretarias, status e vínculos concluída em tempo real.'}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setSubtab('relatorios')}
                  className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-amber-950 bg-white hover:bg-amber-100 border border-amber-300 rounded-lg whitespace-nowrap"
                >
                  Ver Diagnóstico Completo
                </button>
                <button
                  type="button"
                  disabled={sincronizandoTeto}
                  onClick={() => void handleAplicarSaneamentoEstagios()}
                  className="min-h-[36px] px-3.5 py-1.5 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  {sincronizandoTeto ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  {sincronizandoTeto ? 'Gravando...' : 'Gravar Correções na Planilha'}
                </button>
              </div>
            </div>
          )}

          {/* KPIs do Cadastro de Estagiários */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Estagiários Ativos
              </p>
              <p className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
                {kpisEstagiarios.ativos}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                {kpisEstagiarios.total} cadastrados no total
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Regime (Ativos)
              </p>
              <p className="text-2xl font-bold text-blue-900 tabular-nums mt-1">
                {kpisEstagiarios.remunerados}{' '}
                <span className="text-sm font-normal text-slate-500">
                  / {kpisEstagiarios.obrigatorios} obrig.
                </span>
              </p>
              <p className="text-xs text-slate-500 mt-0.5">Remunerados CIEE vs Obrigatórios</p>
            </div>

            <button
              type="button"
              onClick={() => {
                if (filtroAlerta === 'teto_alerta') {
                  setFiltroAlerta('todos');
                } else {
                  setFiltroStatus('ativo');
                  setFiltroAlerta('teto_alerta');
                }
              }}
              title={
                filtroAlerta === 'teto_alerta'
                  ? 'Clique para remover o filtro de teto 24m'
                  : 'Clique para filtrar estagiários ativos próximos ou acima do teto de 24 meses'
              }
              className={`text-left rounded-xl p-4 border transition-all cursor-pointer ${
                filtroAlerta === 'teto_alerta'
                  ? 'bg-amber-50/70 border-amber-400 ring-2 ring-amber-500/20'
                  : 'bg-white border-slate-200 hover:border-amber-300 hover:bg-amber-50/20'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Alerta Teto 24m
                </p>
                <span
                  className={`text-[10px] font-semibold ${
                    filtroAlerta === 'teto_alerta' ? 'text-amber-800' : 'text-slate-400'
                  }`}
                >
                  {filtroAlerta === 'teto_alerta' ? 'Filtro ativo' : 'Filtrar'}
                </span>
              </div>
              <p
                className={`text-2xl font-bold tabular-nums mt-1 ${
                  kpisEstagiarios.alertasTeto > 0 ? 'text-amber-700' : 'text-emerald-700'
                }`}
              >
                {kpisEstagiarios.alertasTeto}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                {filtroAlerta === 'teto_alerta'
                  ? 'Exibindo ativos ≥ 20m · clique para limpar'
                  : 'Ativos ≥ 20 meses no CNPJ · clique para filtrar'}
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                if (filtroAlerta === 'sem_tutor') {
                  setFiltroAlerta('todos');
                } else {
                  setFiltroStatus('ativo');
                  setFiltroAlerta('sem_tutor');
                }
              }}
              title={
                filtroAlerta === 'sem_tutor'
                  ? 'Clique para limpar o filtro de estagiários sem tutor'
                  : 'Clique para filtrar todos os estagiários ativos sem tutor vinculado'
              }
              className={`text-left rounded-xl p-4 border transition-all cursor-pointer ${
                filtroAlerta === 'sem_tutor'
                  ? 'bg-rose-50/75 border-rose-400 ring-2 ring-rose-500/25'
                  : 'bg-white border-slate-200 hover:border-rose-300 hover:bg-rose-50/25'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Sem Tutor / Com Foto
                </p>
                <span
                  className={`text-[10px] font-semibold ${
                    filtroAlerta === 'sem_tutor' ? 'text-rose-800' : 'text-rose-600'
                  }`}
                >
                  {filtroAlerta === 'sem_tutor' ? 'Filtro ativo' : 'Filtrar sem tutor'}
                </span>
              </div>
              <p className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
                <span className={kpisEstagiarios.semTutor > 0 ? 'text-rose-700' : 'text-emerald-700'}>
                  {kpisEstagiarios.semTutor}
                </span>
                <span className="text-sm font-normal text-slate-400"> · </span>
                <span className="text-base font-semibold text-blue-900">
                  {kpisEstagiarios.comFoto} fotos
                </span>
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                {filtroAlerta === 'sem_tutor'
                  ? 'Mostrando somente ativos sem tutor · clique para limpar'
                  : 'Ativos sem tutor · clique para filtrar'}
              </p>
            </button>
          </div>

          {/* Barra de filtros */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="flex flex-1 flex-wrap items-center gap-2.5">
              <div className="relative flex-1 min-w-[220px] max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Nome, CPF, CIEE, curso, secretaria ou tutor..."
                  className="w-full min-h-[38px] pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-blue-900"
                />
              </div>
              <select
                value={filtroStatus}
                onChange={(e) => setFiltroStatus(e.target.value as 'todos' | StatusEstagiario)}
                aria-label="Filtrar por situação"
                className="min-h-[38px] px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-700"
              >
                <option value="todos">Todas situações</option>
                <option value="ativo">Ativos</option>
                <option value="desligado">Desligados</option>
                <option value="suspenso">Suspensos</option>
              </select>
              <select
                value={filtroSecretaria}
                onChange={(e) => setFiltroSecretaria(e.target.value)}
                aria-label="Filtrar por secretaria"
                className="min-h-[38px] px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-700 max-w-[210px]"
              >
                <option value="TODAS">Todas secretarias</option>
                {secretariasEstagioDisponiveis.map((sec) => (
                  <option key={sec} value={sec}>
                    {sec}
                  </option>
                ))}
              </select>
              <select
                value={filtroRegime}
                onChange={(e) =>
                  setFiltroRegime(e.target.value as 'todos' | RegimeRemuneracaoEstagio)
                }
                aria-label="Filtrar por regime"
                className="min-h-[38px] px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-700"
              >
                <option value="todos">Todos regimes</option>
                <option value="remunerado">Remunerado (CIEE)</option>
                <option value="nao_remunerado">Obrigatório</option>
              </select>
              <select
                value={filtroAlerta}
                onChange={(e) =>
                  setFiltroAlerta(
                    e.target.value as 'todos' | 'teto_alerta' | 'sem_tutor' | 'sem_foto'
                  )
                }
                aria-label="Filtrar por pendência"
                className="min-h-[38px] px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-700"
              >
                <option value="todos">Sem filtro de alerta</option>
                <option value="teto_alerta">Alerta teto 24m</option>
                <option value="sem_tutor">Sem tutor vinculado</option>
                <option value="sem_foto">Sem foto vinculada</option>
              </select>
            </div>

            <button
              type="button"
              onClick={abrirModalNovoEstagiario}
              className="min-h-[38px] inline-flex items-center gap-2 px-4 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Novo Estagiário
            </button>
          </div>

          {/* Layout Mestre-Detalhe: Tabela com Fotos + Card Dossiê do Estagiário */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs text-slate-600">
                <span className="font-semibold text-slate-700">
                  Lista de Estagiários ({estagiariosFiltrados.length})
                </span>
                <span className="text-[11px] text-slate-500">
                  Clique em um estagiário para abrir a ficha completa
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] uppercase tracking-wider font-semibold text-slate-500">
                      <th className="py-2.5 px-4">Estagiário / Curso</th>
                      <th className="py-2.5 px-3">Lotação / Tutor</th>
                      <th className="py-2.5 px-3">Teto 24m</th>
                      <th className="py-2.5 px-3 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {estagiariosFiltrados.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-12 text-center text-slate-500 text-xs">
                          Nenhum estagiário encontrado com os filtros atuais.
                        </td>
                      </tr>
                    ) : (
                      estagiariosFiltrados.map((est) => {
                        const teto = verificarTeto24Meses(
                          est.mesesAcumuladosCnpj,
                          est.pcd,
                          tetoMesesCnpj
                        );
                        const selecionado = estagiarioSelecionado?.id === est.id;
                        return (
                          <tr
                            key={est.id}
                            onClick={() => est.id && setEstagiarioSelecionadoId(est.id)}
                            className={`cursor-pointer transition-colors ${
                              selecionado ? 'bg-blue-50/70' : 'hover:bg-slate-50/80'
                            }`}
                          >
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-3 min-w-0">
                                <div onClick={(ev) => ev.stopPropagation()}>
                                  <CandidatePhotoAvatar
                                    candidato={estagiarioToFotoRef(est)}
                                    size="md"
                                    onOpenViewer={() => setEstagiarioFotoLightbox(est)}
                                  />
                                </div>
                                <div className="min-w-0">
                                  <p className="font-semibold text-slate-900 truncate">
                                    {est.nome}
                                  </p>
                                  <p className="text-xs text-slate-500 truncate mt-0.5">
                                    {est.curso || NIVEL_LABELS[est.nivel]}
                                    {est.matriculaFolha ? ` · Mat. ${est.matriculaFolha}` : ''}
                                    {est.inscricaoCiee ? ` · CIEE ${est.inscricaoCiee}` : ''}
                                    {est.pcd ? ' · PcD' : ''}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-3">
                              <p className="text-xs font-medium text-slate-900 truncate max-w-[180px]">
                                {est.secretaria}
                              </p>
                              <p className="text-[11px] text-slate-500 truncate max-w-[180px] mt-0.5">
                                {est.tutorNome || 'Sem tutor'} ·{' '}
                                {est.tipoRemuneracao === 'remunerado' ? 'Remun.' : 'Obrig.'}
                              </p>
                            </td>
                            <td className="py-3 px-3 tabular-nums whitespace-nowrap">
                              <p
                                className={`text-xs font-semibold ${
                                  teto.nivel === 'excedido'
                                    ? 'text-rose-700'
                                    : teto.nivel === 'atencao'
                                      ? 'text-amber-700'
                                      : teto.nivel === 'isento_pcd'
                                        ? 'text-blue-900'
                                        : 'text-emerald-700'
                                }`}
                              >
                                {est.mesesAcumuladosCnpj.toFixed(1)}m
                              </p>
                              <p className="text-[11px] text-slate-500">
                                {teto.nivel === 'isento_pcd' ? 'Isento PcD' : `de ${tetoMesesCnpj}m`}
                                {est.id && (contratosPorEstagiario.get(est.id)?.length || 0) > 0
                                  ? ` · ${contratosPorEstagiario.get(est.id)!.length} ctr.`
                                  : ''}
                              </p>
                            </td>
                            <td className="py-3 px-3 text-right whitespace-nowrap">
                              <span
                                className={`text-xs font-semibold ${
                                  est.status === 'ativo'
                                    ? 'text-emerald-700'
                                    : est.status === 'suspenso'
                                      ? 'text-amber-700'
                                      : 'text-slate-500'
                                }`}
                              >
                                {STATUS_EST_LABELS[est.status]}
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Card Dossiê Completo do Estagiário Selecionado */}
            <div className="xl:col-span-5 xl:sticky xl:top-4">
              {estagiarioSelecionado ? (
                <EstagiarioDetailCard
                  estagiario={estagiarioSelecionado}
                  contratos={
                    estagiarioSelecionado.id
                      ? contratosPorEstagiario.get(estagiarioSelecionado.id) || []
                      : []
                  }
                  tutorVinculado={
                    (estagiarioSelecionado.id
                      ? reconciliacao.vinculoPorEstagiarioId.get(estagiarioSelecionado.id)?.tutor
                      : null) || null
                  }
                  cpfVisivel={Boolean(
                    estagiarioSelecionado.id && cpfsRevelados[estagiarioSelecionado.id]
                  )}
                  indiceAtual={indiceEstagiarioSelecionado}
                  totalLista={estagiariosFiltrados.length}
                  onAnterior={() => {
                    if (indiceEstagiarioSelecionado > 0) {
                      const prev = estagiariosFiltrados[indiceEstagiarioSelecionado - 1];
                      if (prev?.id) setEstagiarioSelecionadoId(prev.id);
                    }
                  }}
                  onProximo={() => {
                    if (indiceEstagiarioSelecionado < estagiariosFiltrados.length - 1) {
                      const next = estagiariosFiltrados[indiceEstagiarioSelecionado + 1];
                      if (next?.id) setEstagiarioSelecionadoId(next.id);
                    }
                  }}
                  onAlternarCpf={(est) => void alternarRevelarCpf(est)}
                  onAbrirFotoLightbox={(est) => setEstagiarioFotoLightbox(est)}
                  onEditar={abrirModalEditarEstagiario}
                  onGerenciarContratos={(est) => void abrirModalContratos(est)}
                  onGerarFichaPdf={(est) => void handleFichaCadastralPdf(est)}
                  onGerarCartaPdf={(est) => void handleCartaApresentacaoPdf(est)}
                  onGerarDeclaracaoPdf={(est) => void handleDeclaracaoEstagioPdf(est)}
                  onEnviarDocsPmrc={(est) => void handleCartaApresentacaoDocsPmrc(est)}
                  onAbrirFolhaPontoPdf={(est) => void handleFolhaPontoIndividualPdf(est)}
                  onCopiarTexto={(val, rotulo) => void handleCopiarTexto(val, rotulo)}
                  onAbrirTutor={(tid) => {
                    setTutorSelecionadoId(tid);
                    setSubtab('tutores');
                  }}
                  onAbrirCentralDocumentos={onAbrirCentralDocumentos}
                />
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-500">
                  Selecione um estagiário na lista ao lado para visualizar a ficha completa, foto do
                  Google Drive, dados bancários e contratos.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ABA 2: FREQUÊNCIA & FOLHA DE PAGAMENTO + MEMORANDO */}
      {subtab === 'folha' && (
        loadingLancamentos && lancamentos.length === 0 && Boolean(folhaAtual) ? (
          <div className="bg-white border border-slate-200 rounded-xl py-14 flex items-center justify-center gap-2 text-slate-500 text-sm">
            <Loader2 className="w-4 h-4 animate-spin text-blue-900" />
            Carregando frequências e lançamentos da competência...
          </div>
        ) : (
          <EstagioFrequenciaFolhaWorkspace
            folhas={folhas}
            folhaAtual={folhaAtual}
            folhaSelecionadaId={folhaSelecionadaId}
            onSelectFolhaId={setFolhaSelecionadaId}
            lancamentos={lancamentos}
            estagiarios={estagiarios}
            tutores={tutores}
            contratoAtivoPorEstagiario={reconciliacao.contratoAtivoPorEstagiario}
            configs={configs}
            isAdmin={perfil.perfil === 'admin_rh'}
            onAbrirNovaFolha={() => setModalNovaFolhaAberto(true)}
            onAbrirModalDetalhes={(lanc, est) => abrirModalNovoLancamento(lanc, est)}
            onAbrirMemorando={() => setModalMemorandoAberto(true)}
            onFinalizarFolha={handleFinalizarFolha}
            onExportarZipTransparencia={handleExportarTransparenciaZip}
            exportandoZip={exportandoZip}
            onRecarregarFolha={recarregarFolhaAtual}
            onNotify={onNotify}
          />
        )
      )}

      {/* ABA 3: TUTORES (CAPACIDADE ART. 9º + IMPORTAÇÃO + CARD DETALHADO) */}
      {subtab === 'tutores' && (
        <EstagioTutoresWorkspace
          tutores={tutores}
          estagiarios={estagiarios}
          reconciliacao={reconciliacao}
          tutorSelecionadoId={tutorSelecionadoId}
          onSelectTutor={setTutorSelecionadoId}
          onAbrirNovoTutor={() => {
            setEditTutorId(undefined);
            setFormTutor(EMPTY_TUTOR);
            setModalTutorAberto(true);
          }}
          onAbrirEditarTutor={(t) => {
            setEditTutorId(t.id);
            setFormTutor({
              codigoLegado: t.codigoLegado || '',
              nome: t.nome,
              cpf: t.cpf ? formatarCPF(t.cpf) : '',
              matricula: t.matricula || '',
              cargo: t.cargo || '',
              formacao: t.formacao || '',
              registroConselho: t.registroConselho || '',
              secretaria: t.secretaria,
              setor: t.setor || '',
              email: t.email || '',
              telefone: t.telefone || '',
              atividades1: t.atividades1 || '',
              atividades2: t.atividades2 || '',
              atividades3: t.atividades3 || '',
              observacoes: t.observacoes || '',
              ativo: t.ativo,
            });
            setModalTutorAberto(true);
          }}
          onVincularEstagiario={handleVincularEstagiarioAoTutor}
          onImportarTutoresDosEstagiarios={handleImportarTutoresDosEstagiarios}
          onSincronizarTutoresLote={handleSincronizarTutoresLote}
          onIrParaEstagiario={(estId) => {
            setFiltroStatus('todos');
            setFiltroSecretaria('TODAS');
            setFiltroRegime('todos');
            setFiltroAlerta('todos');
            setBusca('');
            setEstagiarioSelecionadoId(estId);
            setSubtab('estagiarios');
          }}
          onNotify={onNotify}
        />
      )}

      {/* ABA 4: RELATÓRIOS, INDICADORES & AUDITORIA */}
      {subtab === 'relatorios' && (
        <EstagioRelatoriosPanel
          estagiarios={estagiarios}
          tutores={tutores}
          contratos={todosContratos}
          reconciliacao={reconciliacao}
          tetoMesesCnpj={tetoMesesCnpj}
          saneandoBase={sincronizandoTeto}
          onAplicarSaneamentoEstagios={handleAplicarSaneamentoEstagios}
          folhaAtual={folhaAtual}
          lancamentos={lancamentos}
          competencia={folhaAtual?.competencia || `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`}
          exportandoZip={exportandoZip}
          onExportarTransparenciaZip={handleExportarTransparenciaZip}
          onIrParaEstagiario={(estId) => {
            setFiltroStatus('todos');
            setFiltroSecretaria('TODAS');
            setFiltroRegime('todos');
            setFiltroAlerta('todos');
            setBusca('');
            setEstagiarioSelecionadoId(estId);
            setSubtab('estagiarios');
          }}
          onAbrirCentralDocumentos={onAbrirCentralDocumentos}
          onNotify={onNotify}
        />
      )}

      {/* MODAL: NOVO / EDITAR ESTAGIÁRIO (COMPLETO COM FOTO DRIVE, CIEE E DADOS BANCÁRIOS) */}
      {modalEstAberto && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[92vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {editEstId ? 'Editar Estagiário' : 'Cadastrar Estagiário'}
                </h3>
                <p className="text-xs text-slate-500">
                  Cadastro completo compatível com CIEE, Folha Bancária e pasta de fotos do Google
                  Drive.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalEstAberto(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSalvarEstagiario} className="overflow-y-auto p-6 space-y-5">
              {/* Bloco 1: Identificação e Foto */}
              <div className="space-y-3">
                <h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  1. Identificação & Foto no Google Drive
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Nome completo *
                    </label>
                    <input
                      required
                      type="text"
                      value={formEst.nome}
                      onChange={(e) => setFormEst({ ...formEst, nome: e.target.value })}
                      className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Sexo</label>
                    <select
                      value={formEst.sexo}
                      onChange={(e) => setFormEst({ ...formEst, sexo: e.target.value })}
                      className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">Não informado</option>
                      <option value="Feminino">Feminino</option>
                      <option value="Masculino">Masculino</option>
                      <option value="Outro">Outro</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">CPF *</label>
                    <input
                      required
                      type="text"
                      value={formEst.cpf}
                      onChange={(e) => setFormEst({ ...formEst, cpf: e.target.value })}
                      placeholder="000.000.000-00"
                      className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">RG</label>
                    <input
                      type="text"
                      value={formEst.rg}
                      onChange={(e) => setFormEst({ ...formEst, rg: e.target.value })}
                      className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Data de Nascimento
                    </label>
                    <input
                      type="date"
                      value={formEst.dataNascimento}
                      onChange={(e) => setFormEst({ ...formEst, dataNascimento: e.target.value })}
                      className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <EstagiarioFotoFormField
                    estagiarioId={editEstId}
                    nome={formEst.nome}
                    cpf={formEst.cpf}
                    rg={formEst.rg}
                    inscricaoCiee={formEst.inscricaoCiee}
                    value={formEst.fotoEstagiario}
                    onChange={(novoValor) => setFormEst({ ...formEst, fotoEstagiario: novoValor })}
                    onDriveSync={async (novoNomeArquivo) => {
                      if (!editEstId) return;
                      const alvo = estagiarios.find((item) => item.id === editEstId);
                      if (alvo) {
                        await handleFotoEstagiarioAtualizada(alvo, novoNomeArquivo);
                      }
                    }}
                    onNotify={onNotify}
                  />
                </div>
              </div>

              {/* Bloco 2: Contato & Endereço */}
              <div className="space-y-3 pt-3 border-t border-slate-100">
                <h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  2. Contato & Endereço
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Telefone / WhatsApp
                    </label>
                    <input
                      type="text"
                      value={formEst.telefone}
                      onChange={(e) => setFormEst({ ...formEst, telefone: e.target.value })}
                      placeholder="(24) 99999-0000"
                      className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">E-mail</label>
                    <input
                      type="email"
                      value={formEst.email}
                      onChange={(e) => setFormEst({ ...formEst, email: e.target.value })}
                      className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Endereço completo
                    </label>
                    <input
                      type="text"
                      value={formEst.endereco}
                      onChange={(e) => setFormEst({ ...formEst, endereco: e.target.value })}
                      placeholder="Rua, nº, bairro, cidade/UF, CEP"
                      className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              </div>

              {/* Bloco 3: Formação Acadêmica */}
              <div className="space-y-3 pt-3 border-t border-slate-100">
                <h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  3. Formação Acadêmica
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="est-combo-instituicao"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Instituição de Ensino / Polo
                    </label>
                    <AutocompleteCombobox
                      id="est-combo-instituicao"
                      ariaLabel="Instituição de Ensino ou Polo"
                      value={formEst.instituicaoEnsino}
                      onChange={(novoValor) =>
                        setFormEst({ ...formEst, instituicaoEnsino: novoValor })
                      }
                      options={opcoesInstituicaoCombo}
                      placeholder="Digite ou selecione a instituição / polo..."
                      emptyMessage="Nenhuma instituição cadastrada com esse termo."
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Nível</label>
                    <select
                      value={formEst.nivel}
                      onChange={(e) =>
                        setFormEst({ ...formEst, nivel: e.target.value as NivelEstagio })
                      }
                      className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="medio">Ensino Médio</option>
                      <option value="tecnico">Técnico</option>
                      <option value="superior">Superior</option>
                      <option value="pos_graduacao">Pós-Graduação</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="est-combo-curso"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Curso
                    </label>
                    <AutocompleteCombobox
                      id="est-combo-curso"
                      ariaLabel="Curso"
                      value={formEst.curso}
                      onChange={(novoValor, opt) =>
                        setFormEst((prev) => ({
                          ...prev,
                          curso: novoValor,
                          nivel:
                            !prev.curso.trim() && opt?.meta
                              ? (opt.meta as NivelEstagio)
                              : prev.nivel,
                        }))
                      }
                      options={opcoesCursoCombo}
                      placeholder="Digite ou selecione o curso..."
                      emptyMessage="Nenhum curso cadastrado com esse termo."
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="est-combo-periodo"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Período
                    </label>
                    <AutocompleteCombobox
                      id="est-combo-periodo"
                      ariaLabel="Período"
                      value={formEst.periodo}
                      onChange={(novoValor) => setFormEst({ ...formEst, periodo: novoValor })}
                      options={opcoesPeriodoCombo}
                      placeholder="Ex.: 5º Período"
                      emptyMessage="Nenhum período correspondente."
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="est-combo-turno"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Turno
                    </label>
                    <AutocompleteCombobox
                      id="est-combo-turno"
                      ariaLabel="Turno"
                      value={formEst.turno}
                      onChange={(novoValor) => setFormEst({ ...formEst, turno: novoValor })}
                      options={opcoesTurnoCombo}
                      placeholder="Manhã / Tarde / Noite"
                      emptyMessage="Nenhum turno correspondente."
                    />
                  </div>
                </div>
              </div>

              {/* Bloco 4: Lotação, Tutoria, CIEE & Dados Bancários */}
              <div className="space-y-3 pt-3 border-t border-slate-100">
                <h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  4. Lotação, Supervisão & Dados CIEE / Bancários
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="est-combo-secretaria"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Secretaria de lotação *
                    </label>
                    <AutocompleteCombobox
                      id="est-combo-secretaria"
                      required
                      ariaLabel="Secretaria de lotação"
                      value={formEst.secretaria}
                      onChange={(novoValor) => setFormEst({ ...formEst, secretaria: novoValor })}
                      options={opcoesSecretariaCombo}
                      placeholder="Digite ou selecione a secretaria..."
                      emptyMessage="Nenhuma secretaria correspondente."
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="est-combo-setor"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Setor / Local de Estágio
                    </label>
                    <AutocompleteCombobox
                      id="est-combo-setor"
                      ariaLabel="Setor ou local de estágio"
                      value={formEst.setor}
                      onChange={(novoValor, opt) =>
                        setFormEst((prev) => ({
                          ...prev,
                          setor: novoValor,
                          secretaria:
                            !prev.secretaria.trim() && opt?.meta ? opt.meta : prev.secretaria,
                        }))
                      }
                      options={opcoesSetorCombo}
                      placeholder="Digite ou selecione o setor / unidade..."
                      emptyMessage="Nenhum setor cadastrado com esse termo."
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="est-combo-tutor"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Tutor / Supervisor cadastrado
                    </label>
                    <AutocompleteCombobox
                      id="est-combo-tutor"
                      ariaLabel="Tutor ou supervisor cadastrado"
                      value={
                        tutores.find((t) => t.id === formEst.tutorId)?.nome ||
                        formEst.tutorNomeLivre
                      }
                      onChange={(novoValor, opt) => {
                        const tutorEscolhido = opt?.meta
                          ? tutores.find((t) => t.id === opt.meta)
                          : tutores.find(
                              (t) =>
                                normalizarTextoEstagio(t.nome) ===
                                normalizarTextoEstagio(novoValor)
                            );
                        setFormEst((prev) => ({
                          ...prev,
                          tutorId: tutorEscolhido?.id || '',
                          tutorNomeLivre: tutorEscolhido ? '' : novoValor,
                          secretaria:
                            !prev.secretaria.trim() && tutorEscolhido?.secretaria
                              ? tutorEscolhido.secretaria
                              : prev.secretaria,
                          setor:
                            !prev.setor.trim() && tutorEscolhido?.setor
                              ? tutorEscolhido.setor
                              : prev.setor,
                        }));
                      }}
                      options={opcoesTutorCombo}
                      placeholder="Digite ou selecione o tutor / supervisor..."
                      emptyMessage="Nenhum tutor cadastrado com esse nome."
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Regime de Remuneração
                    </label>
                    <select
                      value={formEst.tipoRemuneracao}
                      onChange={(e) =>
                        setFormEst({
                          ...formEst,
                          tipoRemuneracao: e.target.value as RegimeRemuneracaoEstagio,
                        })
                      }
                      className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="remunerado">Remunerado (Bolsa + Auxílio-Transporte)</option>
                      <option value="nao_remunerado">Não remunerado (Estágio obrigatório)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Situação</label>
                    <select
                      value={formEst.status}
                      onChange={(e) =>
                        setFormEst({ ...formEst, status: e.target.value as StatusEstagiario })
                      }
                      className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="ativo">Ativo</option>
                      <option value="desligado">Desligado</option>
                      <option value="suspenso">Suspenso</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Matrícula (Folha / DP)
                    </label>
                    <input
                      type="text"
                      value={formEst.matriculaFolha}
                      onChange={(e) => setFormEst({ ...formEst, matriculaFolha: e.target.value })}
                      placeholder="Ex.: 12345 ou 001234-1"
                      className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Inscrição CIEE
                    </label>
                    <input
                      type="text"
                      value={formEst.inscricaoCiee}
                      onChange={(e) => setFormEst({ ...formEst, inscricaoCiee: e.target.value })}
                      className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Conta Bancária (Banco / Ag. / Conta)
                    </label>
                    <input
                      type="text"
                      value={formEst.contaBanco}
                      onChange={(e) => setFormEst({ ...formEst, contaBanco: e.target.value })}
                      placeholder="Ex.: Banco do Brasil Ag 0000 C/C 00000-0"
                      className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Processo SEI / NUP
                    </label>
                    <input
                      type="text"
                      value={formEst.seiNup}
                      onChange={(e) => setFormEst({ ...formEst, seiNup: e.target.value })}
                      className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Meses acumulados no CNPJ
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min={0}
                      value={formEst.mesesAcumuladosCnpj}
                      onChange={(e) =>
                        setFormEst({ ...formEst, mesesAcumuladosCnpj: Number(e.target.value) })
                      }
                      className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg tabular-nums"
                    />
                    {editEstId && (contratosPorEstagiario.get(editEstId)?.length || 0) > 0 && (
                      <p className="text-[11px] text-blue-900 mt-1">
                        Calculado automaticamente pela soma dos{' '}
                        {contratosPorEstagiario.get(editEstId)!.length} contrato(s) anotado(s).
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Última Folha de Ponto recebida
                    </label>
                    <input
                      type="date"
                      value={formEst.ultimaFolhaPonto}
                      onChange={(e) =>
                        setFormEst({ ...formEst, ultimaFolhaPonto: e.target.value })
                      }
                      className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Observações gerais
                    </label>
                    <textarea
                      rows={2}
                      value={formEst.observacoes}
                      onChange={(e) => setFormEst({ ...formEst, observacoes: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              </div>

              <label className="flex items-center gap-2.5 pt-1 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formEst.pcd}
                  onChange={(e) => setFormEst({ ...formEst, pcd: e.target.checked })}
                  className="w-4 h-4 rounded border-slate-300 text-blue-900"
                />
                Estagiário PcD (exceção legal ao limite de 24 meses no mesmo CNPJ — Art. 11, Lei
                11.788/2008)
              </label>

              <div className="pt-4 border-t border-slate-200 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setModalEstAberto(false)}
                  className="min-h-[40px] px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvandoEst}
                  className="min-h-[40px] px-5 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-50 rounded-lg"
                >
                  {salvandoEst ? 'Salvando...' : 'Salvar Estagiário'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CONTRATOS DO ESTAGIÁRIO & TETO 24M */}
      {estContratosAlvo && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Contratos e Aditivos — {estContratosAlvo.nome}
                </h3>
                <p className="text-xs text-slate-500">{estContratosAlvo.secretaria}</p>
              </div>
              <button
                type="button"
                onClick={() => setEstContratosAlvo(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto p-6 space-y-6">
              {(() => {
                const mesesTotaisModal = calcularMesesAcumuladosContratos(
                  contratosLista,
                  estContratosAlvo.mesesAcumuladosCnpj
                );
                const alerta = verificarTeto24Meses(
                  mesesTotaisModal,
                  estContratosAlvo.pcd,
                  tetoMesesCnpj
                );
                const cor =
                  alerta.nivel === 'excedido'
                    ? 'bg-red-50 border-red-200 text-red-900'
                    : alerta.nivel === 'atencao'
                      ? 'bg-amber-50 border-amber-200 text-amber-900'
                      : 'bg-blue-50 border-blue-200 text-blue-950';
                return (
                  <div className={`border rounded-lg p-3.5 text-sm flex items-start gap-2.5 ${cor}`}>
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <p>{alerta.mensagem}</p>
                      {contratosLista.length > 0 && (
                        <p className="text-xs opacity-85 mt-0.5">
                          Somatório exato de {contratosLista.length} contrato(s) anotado(s):{' '}
                          <strong className="tabular-nums">{mesesTotaisModal.toFixed(1)} meses</strong>{' '}
                          (cálculo por meses civis exatos de início a término).
                        </p>
                      )}
                    </div>
                  </div>
                );
              })()}

              <form onSubmit={handleAdicionarContrato} className="border border-slate-200 rounded-lg p-4 space-y-3 bg-slate-50/50">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-700">
                    {editContratoId
                      ? 'Editando Contrato / Termo Aditivo'
                      : 'Adicionar Contrato ou Termo Aditivo'}
                  </p>
                  {editContratoId && (
                    <button
                      type="button"
                      onClick={() => resetFormularioContrato(estContratosAlvo)}
                      className="text-xs font-medium text-slate-600 hover:text-slate-900 underline"
                    >
                      Cancelar edição
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">Nº Contrato CIEE *</label>
                    <input
                      required
                      type="text"
                      value={formContrato.numeroContrato}
                      onChange={(e) =>
                        setFormContrato({ ...formContrato, numeroContrato: e.target.value })
                      }
                      placeholder="Ex.: TCE-2026/014"
                      className="w-full min-h-[38px] px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">Tipo</label>
                    <select
                      value={formContrato.tipoContrato}
                      onChange={(e) =>
                        setFormContrato({
                          ...formContrato,
                          tipoContrato: e.target.value as TipoContratoEstagio,
                        })
                      }
                      className="w-full min-h-[38px] px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg"
                    >
                      <option value="inicial">Inicial</option>
                      <option value="aditivo">Aditivo</option>
                      <option value="renovacao">Renovação</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">SEI / NUP</label>
                    <input
                      type="text"
                      value={formContrato.seiNup}
                      onChange={(e) => setFormContrato({ ...formContrato, seiNup: e.target.value })}
                      className="w-full min-h-[38px] px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">Início *</label>
                    <input
                      required
                      type="date"
                      value={formContrato.dataInicio}
                      onChange={(e) => setFormContrato({ ...formContrato, dataInicio: e.target.value })}
                      className="w-full min-h-[38px] px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">Término *</label>
                    <input
                      required
                      type="date"
                      value={formContrato.dataFinal}
                      onChange={(e) => setFormContrato({ ...formContrato, dataFinal: e.target.value })}
                      className="w-full min-h-[38px] px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">Prazo calculado</label>
                    <div className="min-h-[38px] px-3 py-2 text-sm font-semibold text-blue-900 bg-white border border-slate-200 rounded-lg tabular-nums">
                      {prazoPrevistoNovoContrato.toFixed(2)} meses
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">Bolsa (R$)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={formContrato.valorBolsa}
                      onChange={(e) =>
                        setFormContrato({ ...formContrato, valorBolsa: Number(e.target.value) })
                      }
                      className="w-full min-h-[38px] px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">Transporte (R$)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={formContrato.valorTransporte}
                      onChange={(e) =>
                        setFormContrato({ ...formContrato, valorTransporte: Number(e.target.value) })
                      }
                      className="w-full min-h-[38px] px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">Taxa CIEE (R$)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={formContrato.valorTaxaCiee}
                      onChange={(e) =>
                        setFormContrato({ ...formContrato, valorTaxaCiee: Number(e.target.value) })
                      }
                      className="w-full min-h-[38px] px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg tabular-nums"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formContrato.ativo}
                      onChange={(e) =>
                        setFormContrato({ ...formContrato, ativo: e.target.checked })
                      }
                      className="rounded border-slate-300 text-blue-900"
                    />
                    Contrato vigente / ativo
                  </label>
                  <button
                    type="submit"
                    disabled={salvandoContrato}
                    className="min-h-[38px] px-4 py-1.5 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-50 rounded-lg"
                  >
                    {salvandoContrato
                      ? 'Salvando...'
                      : editContratoId
                        ? 'Atualizar Contrato e Recalcular Teto'
                        : 'Registrar Contrato e Recalcular Teto'}
                  </button>
                </div>
              </form>

              <div>
                <h4 className="text-xs font-semibold text-slate-500 mb-2">
                  Histórico de Contratos ({contratosLista.length})
                </h4>
                {loadingContratos ? (
                  <p className="text-sm text-slate-500">Carregando contratos...</p>
                ) : contratosLista.length === 0 ? (
                  <p className="text-sm text-slate-500">Nenhum contrato registrado para este estagiário.</p>
                ) : (
                  <div className="border border-slate-200 rounded-lg overflow-hidden">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                        <tr>
                          <th className="py-2.5 px-3">Nº Contrato</th>
                          <th className="py-2.5 px-3">Vigência</th>
                          <th className="py-2.5 px-3 text-right">Prazo</th>
                          <th className="py-2.5 px-3 text-right">Bolsa + Transp.</th>
                          <th className="py-2.5 px-3 text-right">Ações</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {contratosLista.map((c) => {
                          const prazoEfetivo = calcularPrazoEfetivoContrato(c);
                          const confirmando = confirmExcluirContratoId === c.id;
                          return (
                            <tr key={c.id} className={editContratoId === c.id ? 'bg-blue-50/50' : ''}>
                              <td className="py-2.5 px-3 font-medium text-slate-900">
                                {c.numeroContrato}{' '}
                                <span className="text-xs text-slate-500">({c.tipoContrato})</span>
                                <span
                                  className={`ml-1.5 text-[10px] font-semibold ${
                                    c.ativo ? 'text-emerald-700' : 'text-slate-400'
                                  }`}
                                >
                                  {c.ativo ? 'Ativo' : 'Encerrado'}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-slate-700 tabular-nums whitespace-nowrap">
                                {formatarDataBR(c.dataInicio)} → {formatarDataBR(c.dataFinal)}
                              </td>
                              <td className="py-2.5 px-3 text-right font-semibold tabular-nums whitespace-nowrap">
                                {prazoEfetivo.toFixed(1)}m
                              </td>
                              <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                                {formatarMoedaBRL(c.valorBolsa + c.valorTransporte)}
                              </td>
                              <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                {confirmando && c.id ? (
                                  <span className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      disabled={excluindoContratoId === c.id}
                                      onClick={() => void handleExcluirContrato(c.id!)}
                                      className="px-2 py-1 text-[11px] font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded"
                                    >
                                      {excluindoContratoId === c.id ? '...' : 'Confirmar'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmExcluirContratoId(null)}
                                      className="px-2 py-1 text-[11px] font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded"
                                    >
                                      Não
                                    </button>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => iniciarEdicaoContrato(c)}
                                      title="Editar contrato"
                                      className="p-1.5 text-slate-500 hover:text-blue-900 hover:bg-slate-100 rounded"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                    {c.id && (
                                      <button
                                        type="button"
                                        onClick={() => setConfirmExcluirContratoId(c.id!)}
                                        title="Excluir contrato e recalcular teto"
                                        className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot className="bg-slate-50 border-t border-slate-200 text-xs font-semibold text-slate-800">
                        <tr>
                          <td colSpan={2} className="py-2.5 px-3">
                            Total Acumulado no CNPJ ({contratosLista.length} contrato
                            {contratosLista.length > 1 ? 's' : ''})
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-blue-900">
                            {calcularMesesAcumuladosContratos(contratosLista, 0).toFixed(1)}m /{' '}
                            {tetoMesesCnpj}m
                          </td>
                          <td colSpan={2} className="py-2.5 px-3 text-right text-slate-500 font-normal">
                            {estContratosAlvo.pcd ? 'Isento de limite (PcD)' : 'Lei 11.788/2008'}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: ABRIR NOVA COMPETÊNCIA DE FOLHA */}
      {modalNovaFolhaAberto && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Abrir Competência da Folha de Estágios</h3>
              <button
                type="button"
                onClick={() => setModalNovaFolhaAberto(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCriarNovaFolha} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Ano *</label>
                  <input
                    required
                    type="number"
                    min={2020}
                    max={2040}
                    value={formNovaFolha.ano}
                    onChange={(e) => setFormNovaFolha({ ...formNovaFolha, ano: Number(e.target.value) })}
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Mês *</label>
                  <select
                    value={formNovaFolha.mes}
                    onChange={(e) => setFormNovaFolha({ ...formNovaFolha, mes: Number(e.target.value) })}
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                      <option key={m} value={m}>
                        {String(m).padStart(2, '0')} — {nomeMesPTBR(m)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Fórmula de cálculo</label>
                <select
                  value={formNovaFolha.formulaRegra}
                  onChange={(e) =>
                    setFormNovaFolha({
                      ...formNovaFolha,
                      formulaRegra: e.target.value as FormulaFolhaEstagio,
                    })
                  }
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="reformulada_recesso">
                    Reformulada Oficial (Bolsa + Transp. proporcionais + Recesso remunerado)
                  </option>
                  <option value="proporcional_total">
                    Legada A — Proporcional total ((Bolsa + Transp.) / 30 × dias efetivos)
                  </option>
                  <option value="bolsa_proporcional_transporte_integral">
                    Legada B — Bolsa proporcional + Transporte integral
                  </option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Processo SEI da Folha</label>
                <input
                  type="text"
                  value={formNovaFolha.seiNup}
                  onChange={(e) => setFormNovaFolha({ ...formNovaFolha, seiNup: e.target.value })}
                  placeholder="Opcional"
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>

              <p className="text-xs text-slate-500">
                Valores padrão atuais: Bolsa {formatarMoedaBRL(bolsaPadrao)} · Transporte{' '}
                {formatarMoedaBRL(transportePadrao)} · Taxa CIEE {formatarMoedaBRL(taxaCieePadrao)}.
              </p>

              <div className="pt-2 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setModalNovaFolhaAberto(false)}
                  className="min-h-[40px] px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={criandoFolha}
                  className="min-h-[40px] px-5 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
                >
                  {criandoFolha ? 'Abrindo...' : 'Abrir Folha'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: LANÇAMENTO NA FOLHA */}
      {modalLancAberto && folhaAtual && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-xl p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Lançamento na Folha {folhaAtual.competencia}
              </h3>
              <button
                type="button"
                onClick={() => setModalLancAberto(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSalvarLancamento} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Estagiário *</label>
                <select
                  required
                  value={formLanc.estagiarioId}
                  onChange={(e) => setFormLanc({ ...formLanc, estagiarioId: e.target.value })}
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Selecione...</option>
                  {estagiarios.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.nome} — {e.secretaria} ({STATUS_EST_LABELS[e.status]})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Dias trabalhados</label>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    value={formLanc.diasTrabalhados}
                    onChange={(e) =>
                      setFormLanc({ ...formLanc, diasTrabalhados: Number(e.target.value) })
                    }
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Faltas</label>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    value={formLanc.faltas}
                    onChange={(e) => setFormLanc({ ...formLanc, faltas: Number(e.target.value) })}
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Dias recesso</label>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    value={formLanc.diasRecessoRemunerado}
                    onChange={(e) =>
                      setFormLanc({ ...formLanc, diasRecessoRemunerado: Number(e.target.value) })
                    }
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Bolsa base (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={formLanc.valorBolsaBase}
                    onChange={(e) =>
                      setFormLanc({ ...formLanc, valorBolsaBase: Number(e.target.value) })
                    }
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Transporte base (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={formLanc.valorTransporteBase}
                    onChange={(e) =>
                      setFormLanc({ ...formLanc, valorTransporteBase: Number(e.target.value) })
                    }
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Nº Contrato</label>
                  <input
                    type="text"
                    value={formLanc.numeroContrato}
                    onChange={(e) => setFormLanc({ ...formLanc, numeroContrato: e.target.value })}
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-5 pt-1">
                <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formLanc.foraDaFolha}
                    onChange={(e) => setFormLanc({ ...formLanc, foraDaFolha: e.target.checked })}
                    className="w-4 h-4 rounded border-slate-300 text-blue-900"
                  />
                  Marcar &ldquo;Fora da Folha&rdquo; (zera pagamento e taxa CIEE)
                </label>
                <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formLanc.conferido}
                    onChange={(e) => setFormLanc({ ...formLanc, conferido: e.target.checked })}
                    className="w-4 h-4 rounded border-slate-300 text-blue-900"
                  />
                  Frequência conferida
                </label>
              </div>

              {previaLancamento && (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
                  <div>
                    <p className="text-slate-500">Bolsa calculada</p>
                    <p className="font-semibold text-slate-900 mt-0.5">
                      {formatarMoedaBRL(previaLancamento.valorBolsaCalculado)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Transporte</p>
                    <p className="font-semibold text-slate-900 mt-0.5">
                      {formatarMoedaBRL(previaLancamento.valorTransporteCalculado)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Recesso (Art. 13)</p>
                    <p className="font-semibold text-slate-900 mt-0.5">
                      {formatarMoedaBRL(previaLancamento.valorRecessoCalculado)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Total Líquido</p>
                    <p className="font-bold text-blue-900 mt-0.5">
                      {formatarMoedaBRL(previaLancamento.valorLiquido)}
                    </p>
                  </div>
                </div>
              )}

              <div className="pt-2 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setModalLancAberto(false)}
                  className="min-h-[40px] px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvandoLanc}
                  className="min-h-[40px] px-5 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
                >
                  {salvandoLanc ? 'Salvando...' : 'Gravar Lançamento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: NOVO / EDITAR TUTOR (COMPLETO) */}
      {modalTutorAberto && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-xl max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {editTutorId ? 'Editar Tutor / Supervisor' : 'Cadastrar Tutor de Estágio'}
                </h3>
                <p className="text-xs text-slate-500">
                  Limite legal: até 10 estagiários simultâneos (Art. 9º, III, Lei 11.788/2008).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalTutorAberto(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSalvarTutor} className="overflow-y-auto p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-9">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nome completo *
                  </label>
                  <input
                    required
                    type="text"
                    value={formTutor.nome}
                    onChange={(e) => setFormTutor({ ...formTutor, nome: e.target.value })}
                    className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Cód. Access
                  </label>
                  <input
                    type="text"
                    value={formTutor.codigoLegado}
                    onChange={(e) => setFormTutor({ ...formTutor, codigoLegado: e.target.value })}
                    placeholder="Opcional"
                    className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    CPF do Supervisor (CIEE)
                  </label>
                  <input
                    type="text"
                    value={formTutor.cpf}
                    onChange={(e) => setFormTutor({ ...formTutor, cpf: e.target.value })}
                    placeholder="000.000.000-00"
                    className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Matrícula</label>
                  <input
                    type="text"
                    value={formTutor.matricula}
                    onChange={(e) => setFormTutor({ ...formTutor, matricula: e.target.value })}
                    className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label
                    htmlFor="tutor-combo-secretaria"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Secretaria *
                  </label>
                  <AutocompleteCombobox
                    id="tutor-combo-secretaria"
                    required
                    ariaLabel="Secretaria do tutor"
                    value={formTutor.secretaria}
                    onChange={(novoValor) =>
                      setFormTutor({ ...formTutor, secretaria: novoValor })
                    }
                    options={opcoesSecretariaCombo}
                    placeholder="Digite ou selecione a secretaria..."
                    emptyMessage="Nenhuma secretaria correspondente."
                  />
                </div>
                <div>
                  <label
                    htmlFor="tutor-combo-setor"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Local / Setor / Unidade
                  </label>
                  <AutocompleteCombobox
                    id="tutor-combo-setor"
                    ariaLabel="Local, setor ou unidade do tutor"
                    value={formTutor.setor}
                    onChange={(novoValor, opt) =>
                      setFormTutor((prev) => ({
                        ...prev,
                        setor: novoValor,
                        secretaria:
                          !prev.secretaria.trim() && opt?.meta ? opt.meta : prev.secretaria,
                      }))
                    }
                    options={opcoesSetorTutorCombo}
                    placeholder="Digite ou selecione o setor / unidade..."
                    emptyMessage="Nenhum setor cadastrado com esse termo."
                  />
                </div>
                <div>
                  <label
                    htmlFor="tutor-combo-cargo"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Cargo
                  </label>
                  <AutocompleteCombobox
                    id="tutor-combo-cargo"
                    ariaLabel="Cargo do tutor"
                    value={formTutor.cargo}
                    onChange={(novoValor) => setFormTutor({ ...formTutor, cargo: novoValor })}
                    options={opcoesCargoTutorCombo}
                    placeholder="Digite ou selecione o cargo..."
                    emptyMessage="Nenhum cargo cadastrado com esse termo."
                  />
                </div>
                <div>
                  <label
                    htmlFor="tutor-combo-formacao"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Formação Acadêmica
                  </label>
                  <AutocompleteCombobox
                    id="tutor-combo-formacao"
                    ariaLabel="Formação acadêmica do tutor"
                    value={formTutor.formacao}
                    onChange={(novoValor) => setFormTutor({ ...formTutor, formacao: novoValor })}
                    options={opcoesFormacaoTutorCombo}
                    placeholder="Ex.: Administração, Enfermagem, Direito"
                    emptyMessage="Nenhuma formação cadastrada com esse termo."
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Registro no Conselho
                  </label>
                  <input
                    type="text"
                    value={formTutor.registroConselho}
                    onChange={(e) =>
                      setFormTutor({ ...formTutor, registroConselho: e.target.value })
                    }
                    placeholder="Ex.: CRA-RJ 00000 / COREN-RJ"
                    className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Celular / Telefone</label>
                  <input
                    type="text"
                    value={formTutor.telefone}
                    onChange={(e) => setFormTutor({ ...formTutor, telefone: e.target.value })}
                    className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">E-mail</label>
                  <input
                    type="text"
                    value={formTutor.email}
                    onChange={(e) => setFormTutor({ ...formTutor, email: e.target.value })}
                    className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2 pt-2 border-t border-slate-200 space-y-2.5">
                  <p className="text-xs font-semibold text-slate-800">
                    Atividades Padrão do Estágio (preenchidas automaticamente no formulário CIEE)
                  </p>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Atividade 1
                    </label>
                    <input
                      type="text"
                      value={formTutor.atividades1}
                      onChange={(e) => setFormTutor({ ...formTutor, atividades1: e.target.value })}
                      placeholder="Ex.: Expedir documentos administrativos..."
                      className="w-full min-h-[36px] px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Atividade 2
                    </label>
                    <input
                      type="text"
                      value={formTutor.atividades2}
                      onChange={(e) => setFormTutor({ ...formTutor, atividades2: e.target.value })}
                      placeholder="Ex.: Arquivamento e controle de processos..."
                      className="w-full min-h-[36px] px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Atividade 3
                    </label>
                    <input
                      type="text"
                      value={formTutor.atividades3}
                      onChange={(e) => setFormTutor({ ...formTutor, atividades3: e.target.value })}
                      placeholder="Ex.: Protocolação, numeração e atuação em processos..."
                      className="w-full min-h-[36px] px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Observações
                  </label>
                  <textarea
                    rows={2}
                    value={formTutor.observacoes}
                    onChange={(e) => setFormTutor({ ...formTutor, observacoes: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formTutor.ativo}
                  onChange={(e) => setFormTutor({ ...formTutor, ativo: e.target.checked })}
                  className="w-4 h-4 rounded border-slate-300 text-blue-900"
                />
                Tutor ativo (apto a supervisionar estagiários)
              </label>

              <div className="pt-3 border-t border-slate-200 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setModalTutorAberto(false)}
                  className="min-h-[40px] px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvandoTutor}
                  className="min-h-[40px] px-5 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
                >
                  {salvandoTutor ? 'Salvando...' : 'Salvar Tutor'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <EstagiarioPhotoLightbox
        estagiario={estagiarioFotoLightbox}
        onClose={() => setEstagiarioFotoLightbox(null)}
        onFotoAtualizada={handleFotoEstagiarioAtualizada}
        onNotify={onNotify}
      />

      <EstagioMemorandoModal
        aberto={modalMemorandoAberto}
        folha={folhaAtual}
        lancamentos={lancamentos}
        estagiarios={estagiarios}
        tutores={tutores}
        configs={configs}
        perfil={perfil}
        onClose={() => setModalMemorandoAberto(false)}
        onNotify={onNotify}
        onFolhaAtualizada={recarregarFolhaAtual}
        onEnviarDocsPmrc={(draft) => setPmrcDraft(draft)}
        onExportarZipTransparencia={handleExportarTransparenciaZip}
        onAbrirCentralDocumentos={onAbrirCentralDocumentos}
        exportandoZip={exportandoZip}
      />

      <DocsPmrcBridgeModal
        aberto={Boolean(pmrcDraft)}
        draft={pmrcDraft}
        onClose={() => setPmrcDraft(null)}
        onNotify={onNotify}
      />
    </div>
  );
}
