import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PDFDocument } from 'pdf-lib';
import {
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  FileArchive,
  FilePlus2,
  FileText,
  FolderOpen,
  Link2,
  Loader2,
  PenLine,
  Printer,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Square,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  Apenado,
  Candidato,
  CargoVaga,
  ConfiguracaoRH,
  ContratoEstagio,
  Estagiario,
  FeriadoMunicipal,
  FolhaEstagio,
  FrequenciaApenado,
  LancamentoFolhaEstagio,
  ModeloDocumento,
  ModuloRH,
  SolicitacaoPleito,
  TutorEstagio,
} from '../types/database.ts';
import {
  emitirDocumentoComVinculoCandidato,
  excluirModeloDocumento,
  listarApenados,
  listarCandidatos,
  listarCargosVagas,
  listarContratosEstagiario,
  listarEstagiarios,
  listarFeriadosAno,
  listarFolhasEstagio,
  listarFrequenciasApenado,
  listarLancamentosFolha,
  listarModelosDocumentos,
  listarSolicitacoes,
  listarTodosContratosEstagio,
  listarTutores,
  obterCandidatosCacheCompletoLocal,
  registrarAuditoriaLGPD,
  registrarDocumentacaoCentralCandidato,
  salvarModeloDocumento,
} from '../services/rhRepository.ts';
import { getCurrentUser } from '../services/gasApi.ts';
import { baixarBlob, copiarHtmlParaSEI } from '../services/documentEngine.ts';
import {
  CATALOGO_FORMULARIOS_PMRC,
  CATEGORIAS_PMRC_DOCS,
  gerarDocumentoPmrc,
  gerarPacoteZipPmrc,
  KITS_ZIP_PMRC,
  type PmrcZipKitId,
} from '../services/pmrcFormsCatalog.ts';
import { carregarParametrosEdital } from '../services/convocacaoEngine.ts';
import {
  converterObjectUrlParaDataUrl,
  criarCamposPadraoPmrc,
  criarVisualOverridesPadrao,
  sanitizarNomeArquivo,
  temVisualOverridesAtivos,
  type CentralDocumentosIntent,
  type PmrcFormCategory,
  type PmrcFormContext,
  type PmrcFormCustomFields,
  type PmrcFormId,
  type PmrcGeneratedDoc,
  type PmrcVisualOverrides,
} from '../services/pmrcPdfPrimitives.ts';
import {
  clonarDocumentoOficialParaBlocos,
  criarBlueprintInicialPmrc,
  gerarPdfFormularioPersonalizado,
  interpretarTemplateAvancado,
  serializarTemplateAvancado,
  type PmrcCustomFormBlueprint,
  type PmrcSavedTemplatePayload,
  type PmrcStarterId,
} from '../services/pmrcCustomFormEngine.ts';
import {
  exportarPacoteOfflinePmrcJson,
  inferirCategoriaPmrcPorTipo,
  montarPayloadInicialPmrc,
  obterRegistroEnvioDocsPmrc,
  type PmrcBridgeDraftInput,
} from '../services/docsPmrcBridge.ts';
import { useDrivePhotos } from '../contexts/DrivePhotosContext.tsx';
import { PdfOnScreenViewer, PdfPreviewModal } from './PdfOnScreenViewer.tsx';
import { HelpTooltip } from './HelpTooltip.tsx';
import { DocumentSmartSelector } from './DocumentSmartSelector.tsx';
import {
  DocumentAdvancedEditor,
  type AdvancedEditorMode,
  type QuickRecordOption,
} from './DocumentAdvancedEditor.tsx';
import { formatarMoedaBRL } from '../services/domainRules.ts';
import { obterTextoEventosPadraoCalendario } from '../services/pmrcPdfCalendario.ts';
import { normalizarStatusEstagiario, reconciliarBaseEstagios } from '../services/estagiosNormalizer.ts';

interface DocumentStudioPanelProps {
  candidatosIniciais: Candidato[];
  configs: Record<string, ConfiguracaoRH>;
  onNotify: (tipo: 'sucesso' | 'erro' | 'info', texto: string) => void;
  onDocumentoRegistrado: () => Promise<void>;
  onAbrirDocsPmrc: (draft: PmrcBridgeDraftInput) => void;
  envioVersao?: number;
  initialIntent?: CentralDocumentosIntent | null;
  onIntentConsumed?: () => void;
}

const STORAGE_KEY_DOCS_CONVOCADOS = 'sgrh_central_docs_produzidos_v1';

const STATUS_CANDIDATO_ROTULO: Record<string, string> = {
  habilitado: 'Habilitado',
  convocado: 'Convocado',
  compareceu: 'Compareceu',
  nao_compareceu: 'Não compareceu',
  desistente: 'Desistente',
  documentacao_pendente: 'Doc. pendente',
  apto_posse: 'Apto para posse',
  empossado: 'Empossado',
  reclassificado: 'Reclassificado',
  eliminado: 'Eliminado',
};

function lerMapaDocsProduzidosLocal(): Record<string, PmrcFormId[]> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_DOCS_CONVOCADOS);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, PmrcFormId[]> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (Array.isArray(v)) {
        out[k] = v.filter((item): item is PmrcFormId => typeof item === 'string');
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function DocumentStudioPanel({
  candidatosIniciais,
  configs,
  onNotify,
  onDocumentoRegistrado,
  onAbrirDocsPmrc,
  envioVersao = 0,
  initialIntent = null,
  onIntentConsumed,
}: DocumentStudioPanelProps) {
  const { buscarFotosCandidato, obterUrlFoto, conectado: driveConectado } = useDrivePhotos();

  // Catálogo e seleção de modelo
  const [categoria, setCategoria] = useState<
    PmrcFormCategory | 'todos' | 'documentos_convocados' | 'meus_formularios'
  >('todos');
  const [buscaModelo, setBuscaModelo] = useState('');
  const [formId, setFormId] = useState<PmrcFormId>('checklist_processo_admissional');
  const [origemBanner, setOrigemBanner] = useState<string | null>(null);

  // Editor Avançado (Personalização sem perda do Oficial + Construtor de Novos Formulários)
  const [editorAberto, setEditorAberto] = useState(false);
  const [editorMode, setEditorMode] = useState<AdvancedEditorMode>('oficial');
  const [visualOverrides, setVisualOverrides] = useState<PmrcVisualOverrides>(() =>
    criarVisualOverridesPadrao()
  );
  const [usandoFormularioBlocos, setUsandoFormularioBlocos] = useState(false);
  const [blueprintAtivo, setBlueprintAtivo] = useState<PmrcCustomFormBlueprint>(() =>
    criarBlueprintInicialPmrc('oficio')
  );
  const [textoOriginalOficial, setTextoOriginalOficial] = useState('');
  const [modelosSalvos, setModelosSalvos] = useState<ModeloDocumento[]>([]);
  const [modeloSalvoAtivoId, setModeloSalvoAtivoId] = useState<string | null>(null);
  const [salvandoModelo, setSalvandoModelo] = useState(false);
  const [confirmExcluirSalvoId, setConfirmExcluirSalvoId] = useState<string | null>(null);

  // Refs para preservar seleções de deep-link durante carregamentos assíncronos
  const pendingEstagiarioIdRef = useRef<string | null>(null);
  const pendingApenadoIdRef = useRef<string | null>(null);
  const pendingCompetenciaRef = useRef<string | null>(null);

  // Registros do sistema (carregados sob demanda conforme categoria)
  const [candidatos, setCandidatos] = useState<Candidato[]>(candidatosIniciais);
  const [solicitacoes, setSolicitacoes] = useState<SolicitacaoPleito[]>([]);
  const [cargos, setCargos] = useState<CargoVaga[]>([]);
  const [carregandoTodosCandidatos, setCarregandoTodosCandidatos] = useState(false);
  const [baseCompletaCarregada, setBaseCompletaCarregada] = useState(false);
  const [candidatoId, setCandidatoId] = useState<string>(candidatosIniciais[0]?.id || '');
  const [loteCandidatoIds, setLoteCandidatoIds] = useState<string[]>(
    candidatosIniciais.slice(0, 5).map((c) => c.id || '').filter(Boolean)
  );
  const [fotoCandDataUrl, setFotoCandDataUrl] = useState<string | null>(null);

  const [estagiarios, setEstagiarios] = useState<Estagiario[]>([]);
  const [tutores, setTutores] = useState<TutorEstagio[]>([]);
  const [folhas, setFolhas] = useState<FolhaEstagio[]>([]);
  const [lancamentosFolha, setLancamentosFolha] = useState<LancamentoFolhaEstagio[]>([]);
  const [estagiarioId, setEstagiarioId] = useState<string>('');
  const [contratosEstagiario, setContratosEstagiario] = useState<ContratoEstagio[]>([]);
  const [todosContratosEstagio, setTodosContratosEstagio] = useState<ContratoEstagio[]>([]);
  const [estagiosCarregados, setEstagiosCarregados] = useState(false);

  const [apenados, setApenados] = useState<Apenado[]>([]);
  const [apenadoId, setApenadoId] = useState<string>('');
  const [frequenciasApenado, setFrequenciasApenado] = useState<FrequenciaApenado[]>([]);
  const [apenadosCarregados, setApenadosCarregados] = useState(false);

  const [feriadosCalendario, setFeriadosCalendario] = useState<FeriadoMunicipal[]>([]);

  // Campos personalizáveis
  const [custom, setCustom] = useState<PmrcFormCustomFields>(() => criarCamposPadraoPmrc(configs));
  const [mostrarCamposAvancados, setMostrarCamposAvancados] = useState(false);

  // Estado do PDF gerado e pré-visualizado na tela
  const [docAtual, setDocAtual] = useState<PmrcGeneratedDoc | null>(null);
  const [gerandoPdf, setGerandoPdf] = useState(false);
  const [modalExpandido, setModalExpandido] = useState(false);
  const [salvandoCentral, setSalvandoCentral] = useState(false);
  const [exportandoJson, setExportandoJson] = useState(false);
  const [gerandoKitId, setGerandoKitId] = useState<PmrcZipKitId | null>(null);

  // Rastreamento de documentos selecionados/impressos por candidato ("Documentos Convocados" → Doc OK)
  const [docsMarcadosPorCand, setDocsMarcadosPorCand] = useState<Record<string, PmrcFormId[]>>(() =>
    lerMapaDocsProduzidosLocal()
  );
  const [docsImpressosPorCand, setDocsImpressosPorCand] = useState<Record<string, PmrcFormId[]>>({});
  const [autoMarcarAoClicar, setAutoMarcarAoClicar] = useState(true);
  const [salvandoDocOk, setSalvandoDocOk] = useState(false);
  const [imprimindoLoteDocs, setImprimindoLoteDocs] = useState(false);

  // Carrega tabela de cargos, pleitos/memorandos e modelos personalizados salvos pela equipe
  useEffect(() => {
    void Promise.all([
      listarCargosVagas(250),
      listarSolicitacoes(undefined, 250),
      listarModelosDocumentos(),
    ])
      .then(([cgs, sols, mods]) => {
        setCargos(cgs);
        setSolicitacoes(sols);
        setModelosSalvos(mods.filter((m) => m.ativo !== false));
      })
      .catch(() => {
        // silencioso
      });
  }, []);

  async function handleCarregarBaseCompletaCandidatos() {
    if (carregandoTodosCandidatos || baseCompletaCarregada) return;
    setCarregandoTodosCandidatos(true);
    try {
      const todos = await listarCandidatos(8000);
      if (todos.length > 0) {
        setCandidatos(todos);
        setBaseCompletaCarregada(true);
        onNotify('info', `Base completa carregada no compositor (${todos.length} candidatos).`);
      }
    } catch {
      onNotify('erro', 'Não foi possível carregar a lista completa de candidatos.');
    } finally {
      setCarregandoTodosCandidatos(false);
    }
  }

  // Aplica intenção de deep-link vinda de outras páginas do sistema
  useEffect(() => {
    if (!initialIntent) return;

    if (initialIntent.formId) {
      const spec = CATALOGO_FORMULARIOS_PMRC.find((m) => m.id === initialIntent.formId);
      setFormId(initialIntent.formId);
      setCategoria(initialIntent.categoria ?? spec?.categoria ?? 'todos');
      setBuscaModelo('');
    } else if (initialIntent.categoria) {
      setCategoria(initialIntent.categoria);
      setBuscaModelo('');
      if (initialIntent.categoria !== 'todos') {
        const primeiro = CATALOGO_FORMULARIOS_PMRC.find(
          (m) => m.categoria === initialIntent.categoria
        );
        if (primeiro) setFormId(primeiro.id);
      }
    }

    if (initialIntent.loteCandidatoIds && initialIntent.loteCandidatoIds.length > 0) {
      setLoteCandidatoIds(initialIntent.loteCandidatoIds);
      const idsAtuais = new Set(candidatos.map((c) => c.id).filter(Boolean));
      const faltaCarregar = initialIntent.loteCandidatoIds.some((id) => !idsAtuais.has(id));
      if (faltaCarregar) {
        void handleCarregarBaseCompletaCandidatos();
      }
    } else if (initialIntent.candidatoId) {
      setCandidatoId(initialIntent.candidatoId);
      setLoteCandidatoIds((prev) =>
        prev.includes(initialIntent.candidatoId!) ? prev : [initialIntent.candidatoId!, ...prev]
      );
    }

    if (initialIntent.estagiarioId) {
      pendingEstagiarioIdRef.current = initialIntent.estagiarioId;
      setEstagiarioId(initialIntent.estagiarioId);
    }

    if (initialIntent.apenadoId) {
      pendingApenadoIdRef.current = initialIntent.apenadoId;
      setApenadoId(initialIntent.apenadoId);
    }

    if (initialIntent.competencia && /^\d{4}-\d{2}$/.test(initialIntent.competencia)) {
      pendingCompetenciaRef.current = initialIntent.competencia;
      const [anoStr, mesStr] = initialIntent.competencia.split('-');
      const anoNum = Number(anoStr);
      const mesNum = Number(mesStr);
      if (anoNum >= 2020 && mesNum >= 1 && mesNum <= 12) {
        setCustom((prev) => ({ ...prev, anoCompetencia: anoNum, mesCompetencia: mesNum }));
      }
    }

    if (initialIntent.anoCalendario && initialIntent.anoCalendario >= 2020) {
      setCustom((prev) => ({
        ...prev,
        anoCalendario: initialIntent.anoCalendario!,
        calendarioEventosTexto: '',
      }));
    }

    if (
      initialIntent.seiNup ||
      initialIntent.secretaria ||
      initialIntent.numeroDocumento ||
      initialIntent.anoDocumento ||
      initialIntent.dataEmissaoIso ||
      initialIntent.dataComparecimentoIso ||
      initialIntent.editalCodigo ||
      initialIntent.chefeRhNome ||
      initialIntent.chefeRhCargo ||
      initialIntent.chefeRhMatricula !== undefined ||
      initialIntent.mascararCpfLgpd !== undefined ||
      initialIntent.layoutMemoFopag ||
      initialIntent.memoFopagDe !== undefined ||
      initialIntent.memoFopagPara !== undefined ||
      initialIntent.memoFopagAssunto !== undefined ||
      initialIntent.memoFopagIntroducao !== undefined
    ) {
      const paramsEd = initialIntent.editalCodigo
        ? carregarParametrosEdital(initialIntent.editalCodigo)
        : null;
      setCustom((prev) => ({
        ...prev,
        seiNup: initialIntent.seiNup ?? prev.seiNup,
        secretariaDestino: initialIntent.secretaria ?? prev.secretariaDestino,
        filtroSecretariaEstagio:
          initialIntent.categoria === 'estagios_relatorios' && initialIntent.secretaria
            ? initialIntent.secretaria
            : prev.filtroSecretariaEstagio,
        numeroDocumento: initialIntent.numeroDocumento ?? prev.numeroDocumento,
        anoDocumento: initialIntent.anoDocumento ?? prev.anoDocumento,
        dataEmissaoIso: initialIntent.dataEmissaoIso ?? prev.dataEmissaoIso,
        dataComparecimentoIso:
          initialIntent.dataComparecimentoIso ?? prev.dataComparecimentoIso,
        chefeRhNome: initialIntent.chefeRhNome ?? prev.chefeRhNome,
        chefeRhCargo: initialIntent.chefeRhCargo ?? prev.chefeRhCargo,
        chefeRhMatricula: initialIntent.chefeRhMatricula ?? prev.chefeRhMatricula,
        mascararCpfLgpd: initialIntent.mascararCpfLgpd ?? prev.mascararCpfLgpd,
        layoutMemoFopag: initialIntent.layoutMemoFopag ?? prev.layoutMemoFopag,
        memoFopagDe: initialIntent.memoFopagDe ?? prev.memoFopagDe,
        memoFopagPara: initialIntent.memoFopagPara ?? prev.memoFopagPara,
        memoFopagAssunto: initialIntent.memoFopagAssunto ?? prev.memoFopagAssunto,
        memoFopagIntroducao: initialIntent.memoFopagIntroducao ?? prev.memoFopagIntroducao,
        ...(paramsEd
          ? {
              decretoHomologacao: paramsEd.decretoHomologacao,
              portariaPrazo: paramsEd.portariaPrazo,
              prazoDiasTexto: paramsEd.prazoDiasTexto,
              prefeitoNome: paramsEd.prefeitoNome,
              prefeitoCargo: paramsEd.prefeitoCargo,
              prefeitoMatricula: paramsEd.prefeitoMatricula,
            }
          : {}),
      }));
    }

    if (initialIntent.origemLabel) {
      setOrigemBanner(initialIntent.origemLabel);
    }

    onIntentConsumed?.();
  }, [initialIntent]);

  // Sincroniza candidatos iniciais + reaproveita cache local completo se já existir
  useEffect(() => {
    setCandidatos(candidatosIniciais);
    if (!candidatoId && candidatosIniciais[0]?.id) {
      setCandidatoId(candidatosIniciais[0].id);
    }
    if (loteCandidatoIds.length === 0 && candidatosIniciais.length > 0) {
      setLoteCandidatoIds(
        candidatosIniciais
          .slice(0, 6)
          .map((c) => c.id || '')
          .filter(Boolean)
      );
    }
    void obterCandidatosCacheCompletoLocal().then((full) => {
      if (full && full.length > candidatosIniciais.length) {
        setCandidatos(full);
        setBaseCompletaCarregada(true);
      }
    });
  }, [candidatosIniciais]);

  // Se um lote salvo (rascunho) contiver candidatos ainda não efetivados ausentes na carga inicial, busca a base completa automaticamente
  useEffect(() => {
    if (baseCompletaCarregada || carregandoTodosCandidatos || loteCandidatoIds.length === 0) return;
    const idsPresentes = new Set(candidatos.map((c) => c.id).filter(Boolean));
    const faltaAlgum = loteCandidatoIds.some((id) => !idsPresentes.has(id));
    if (faltaAlgum) {
      void handleCarregarBaseCompletaCandidatos();
    }
  }, [loteCandidatoIds, candidatos, baseCompletaCarregada, carregandoTodosCandidatos]);

  // Atualiza assinantes padrão quando configs carregam
  useEffect(() => {
    const padrao = criarCamposPadraoPmrc(configs);
    setCustom((prev) => ({
      ...prev,
      chefeRhNome: prev.chefeRhNome || padrao.chefeRhNome,
      chefeRhCargo: prev.chefeRhCargo || padrao.chefeRhCargo,
      secretarioAdmNome: prev.secretarioAdmNome || padrao.secretarioAdmNome,
      secretarioAdmCargo: prev.secretarioAdmCargo || padrao.secretarioAdmCargo,
      valorTaxaCieeUnitario: padrao.valorTaxaCieeUnitario,
    }));
  }, [configs]);

  const specAtual = useMemo(
    () => CATALOGO_FORMULARIOS_PMRC.find((f) => f.id === formId) ?? CATALOGO_FORMULARIOS_PMRC[0],
    [formId]
  );

  // Spec efetivo para o Seletor Adaptativo (respeita targetMode do formulário criado em blocos)
  const specParaSeletor = useMemo(() => {
    if (!usandoFormularioBlocos) return specAtual;
    return {
      ...specAtual,
      titulo: blueprintAtivo.nomeModelo || 'Formulário Personalizado',
      tituloCurto: blueprintAtivo.nomeModelo || 'Personalizado',
      targetMode: blueprintAtivo.targetMode,
    };
  }, [usandoFormularioBlocos, specAtual, blueprintAtivo.nomeModelo, blueprintAtivo.targetMode]);

  // Carrega Estágios ou Apenados sob demanda quando o usuário abre essas categorias ou blocos vinculados
  useEffect(() => {
    const targetEfetivo = usandoFormularioBlocos ? blueprintAtivo.targetMode : specAtual.targetMode;
    const precisaEstagios =
      targetEfetivo === 'estagiario_unico' ||
      targetEfetivo === 'estagiarios_relatorio' ||
      categoria === 'estagios_relatorios';

    if (precisaEstagios && !estagiosCarregados) {
      setEstagiosCarregados(true);
      void Promise.all([
        listarEstagiarios(5000),
        listarTutores(1000),
        listarFolhasEstagio(120),
        listarTodosContratosEstagio(),
      ])
        .then(([estsRaw, tutsRaw, fls, todosCtrsRaw]) => {
          const rec = reconciliarBaseEstagios({
            estagiariosRaw: estsRaw,
            tutoresRaw: tutsRaw,
            contratosRaw: todosCtrsRaw,
          });
          const ests = rec.estagiarios;
          setEstagiarios(ests);
          setTutores(rec.tutores);
          setTodosContratosEstagio(rec.contratos);
          setFolhas(fls);
          const alvoPending = pendingEstagiarioIdRef.current;
          pendingEstagiarioIdRef.current = null;
          if (alvoPending && ests.some((e) => e.id === alvoPending)) {
            setEstagiarioId(alvoPending);
          } else {
            setEstagiarioId((atual) => {
              if (atual && ests.some((e) => e.id === atual)) return atual;
              const primeiroAtivo =
                ests.find((e) => normalizarStatusEstagiario(e.status) === 'ativo') ?? ests[0];
              return primeiroAtivo?.id || '';
            });
          }
          const compPending = pendingCompetenciaRef.current;
          pendingCompetenciaRef.current = null;
          if (!compPending && fls[0]) {
            setCustom((prev) => ({
              ...prev,
              mesCompetencia: fls[0].mes,
              anoCompetencia: fls[0].ano,
            }));
          }
        })
        .catch(() => {
          // silencioso se módulo vazio
        });
    }

    const precisaApenados =
      targetEfetivo === 'apenado_unico' || categoria === 'apenados_expedientes';
    if (precisaApenados && !apenadosCarregados) {
      setApenadosCarregados(true);
      void listarApenados(250)
        .then((aps) => {
          setApenados(aps);
          const alvoPending = pendingApenadoIdRef.current;
          pendingApenadoIdRef.current = null;
          if (alvoPending && aps.some((a) => a.id === alvoPending)) {
            setApenadoId(alvoPending);
          } else {
            setApenadoId((atual) => (atual && aps.some((a) => a.id === atual) ? atual : aps[0]?.id || ''));
          }
        })
        .catch(() => {
          // silencioso
        });
    }
  }, [
    specAtual.targetMode,
    usandoFormularioBlocos,
    blueprintAtivo.targetMode,
    categoria,
    estagiosCarregados,
    apenadosCarregados,
  ]);

  // Carrega feriados e pontos facultativos do Calendário do Sistema para o ano selecionado
  useEffect(() => {
    const precisaCalendario =
      formId === 'calendario_feriados_anual' || specAtual.targetMode === 'calendario_anual';
    if (!precisaCalendario) return;
    let cancelled = false;
    void listarFeriadosAno(custom.anoCalendario, true)
      .then((lista) => {
        if (!cancelled) setFeriadosCalendario(lista);
      })
      .catch(() => {
        if (!cancelled) setFeriadosCalendario([]);
      });
    return () => {
      cancelled = true;
    };
  }, [formId, specAtual.targetMode, custom.anoCalendario]);

  // Garante estagiário selecionado ao mudar para formulários estritamente individuais (CIEE / Carta / Conta-Salário)
  useEffect(() => {
    if (
      specAtual.targetMode === 'estagiario_unico' &&
      formId !== 'folha_frequencia_estagiario' &&
      !estagiarioId &&
      estagiarios.length > 0
    ) {
      const primeiroAtivo = estagiarios.find((e) => e.status === 'ativo') ?? estagiarios[0];
      if (primeiroAtivo?.id) setEstagiarioId(primeiroAtivo.id);
    }
  }, [formId, specAtual.targetMode, estagiarioId, estagiarios]);

  // Carrega contratos do estagiário selecionado (para Folha de Frequência, Carta de Apresentação e CIEE)
  useEffect(() => {
    if (!estagiarioId || specAtual.targetMode !== 'estagiario_unico') {
      setContratosEstagiario([]);
      return;
    }
    void listarContratosEstagiario(estagiarioId)
      .then(setContratosEstagiario)
      .catch(() => setContratosEstagiario([]));
  }, [estagiarioId, specAtual.targetMode]);

  // Carrega frequências mensais do apenado selecionado (para Relatório de Frequência e Kit Serviços Comunitários)
  useEffect(() => {
    if (!apenadoId || specAtual.targetMode !== 'apenado_unico') {
      setFrequenciasApenado([]);
      return;
    }
    void listarFrequenciasApenado(apenadoId)
      .then(setFrequenciasApenado)
      .catch(() => setFrequenciasApenado([]));
  }, [apenadoId, specAtual.targetMode]);

  // Carrega lançamentos da(s) Folha(s) de Estágio para a competência selecionada (suporta Todos os meses = 0 e Todos os anos = 0)
  const folhasFiltradasCompetencia = useMemo(() => {
    return folhas.filter((f) => {
      if (custom.anoCompetencia > 0 && f.ano !== custom.anoCompetencia) return false;
      if (custom.mesCompetencia > 0 && f.mes !== custom.mesCompetencia) return false;
      return true;
    });
  }, [folhas, custom.anoCompetencia, custom.mesCompetencia]);

  const folhaSelecionada = useMemo(
    () => folhasFiltradasCompetencia[0] ?? null,
    [folhasFiltradasCompetencia]
  );

  const idsFolhasKey = useMemo(
    () => folhasFiltradasCompetencia.map((f) => f.id || '').filter(Boolean).join('|'),
    [folhasFiltradasCompetencia]
  );

  useEffect(() => {
    const ids = idsFolhasKey ? idsFolhasKey.split('|') : [];
    if (ids.length === 0) {
      setLancamentosFolha([]);
      return;
    }
    let cancelado = false;
    Promise.all(ids.map((id) => listarLancamentosFolha(id).catch(() => [])))
      .then((listas) => {
        if (!cancelado) setLancamentosFolha(listas.flat());
      })
      .catch(() => {
        if (!cancelado) setLancamentosFolha([]);
      });
    return () => {
      cancelado = true;
    };
  }, [idsFolhasKey]);

  // Candidato ativo e foto 3x4 do Google Drive (para checklists)
  const candidatoSelecionado = useMemo(
    () => candidatos.find((c) => c.id === candidatoId) ?? candidatos[0] ?? null,
    [candidatos, candidatoId]
  );

  const candidatosDoLote = useMemo(
    () => candidatos.filter((c) => c.id && loteCandidatoIds.includes(c.id)),
    [candidatos, loteCandidatoIds]
  );

  useEffect(() => {
    let cancelled = false;
    const precisaFoto =
      (specAtual.camposRelevantes.includes('foto_3x4') ||
        visualOverrides.foto3x4Modo === 'forcar' ||
        (usandoFormularioBlocos && blueprintAtivo.cabecalho.exibirFoto3x4)) &&
      custom.incluirFotoDrive &&
      driveConectado &&
      candidatoSelecionado;

    if (!precisaFoto) {
      setFotoCandDataUrl(null);
      return;
    }

    void buscarFotosCandidato(candidatoSelecionado)
      .then((res) => (res?.retrato ? obterUrlFoto(res.retrato) : null))
      .then((objUrl) => (objUrl ? converterObjectUrlParaDataUrl(objUrl) : null))
      .then((dataUrl) => {
        if (!cancelled) setFotoCandDataUrl(dataUrl);
      })
      .catch(() => {
        if (!cancelled) setFotoCandDataUrl(null);
      });

    return () => {
      cancelled = true;
    };
  }, [
    candidatoSelecionado?.id,
    specAtual.id,
    visualOverrides.foto3x4Modo,
    usandoFormularioBlocos,
    blueprintAtivo.cabecalho.exibirFoto3x4,
    custom.incluirFotoDrive,
    driveConectado,
  ]);

  // Sincroniza mapa local de documentos marcados por candidato no localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_DOCS_CONVOCADOS, JSON.stringify(docsMarcadosPorCand));
    } catch {
      // storage indisponível
    }
  }, [docsMarcadosPorCand]);

  // Hidrata documentos previamente salvos no cadastro do candidato apenas na primeira carga local daquele candidato
  useEffect(() => {
    const cid = candidatoSelecionado?.id;
    const salvos = candidatoSelecionado?.documentosProduzidos;
    if (!cid || !Array.isArray(salvos) || salvos.length === 0) return;
    setDocsMarcadosPorCand((prev) => {
      if (cid in prev) return prev;
      return { ...prev, [cid]: Array.from(new Set(salvos)) as PmrcFormId[] };
    });
  }, [candidatoSelecionado?.id, candidatoSelecionado?.documentosProduzidos]);

  const docsMarcadosCandidatoAtual = useMemo<PmrcFormId[]>(() => {
    const cid = candidatoSelecionado?.id;
    if (!cid) return [];
    if (cid in docsMarcadosPorCand) {
      return docsMarcadosPorCand[cid];
    }
    return (candidatoSelecionado?.documentosProduzidos ?? []) as PmrcFormId[];
  }, [candidatoSelecionado?.id, candidatoSelecionado?.documentosProduzidos, docsMarcadosPorCand]);

  const docsImpressosCandidatoAtual = useMemo<Set<PmrcFormId>>(() => {
    const cid = candidatoSelecionado?.id;
    if (!cid) return new Set();
    return new Set(docsImpressosPorCand[cid] ?? []);
  }, [candidatoSelecionado?.id, docsImpressosPorCand]);

  function marcarDocumentoCandidato(alvoFormId: PmrcFormId, comoImpresso = false) {
    const cid = candidatoSelecionado?.id;
    if (!cid) return;
    const salvosFallback = (candidatoSelecionado?.documentosProduzidos ?? []) as PmrcFormId[];
    setDocsMarcadosPorCand((prev) => {
      const lista = cid in prev ? prev[cid] : salvosFallback;
      if (lista.includes(alvoFormId)) return cid in prev ? prev : { ...prev, [cid]: lista };
      return { ...prev, [cid]: [...lista, alvoFormId] };
    });
    if (comoImpresso) {
      setDocsImpressosPorCand((prev) => {
        const lista = prev[cid] ?? [];
        if (lista.includes(alvoFormId)) return prev;
        return { ...prev, [cid]: [...lista, alvoFormId] };
      });
    }
  }

  function alternarDocumentoCandidato(alvoFormId: PmrcFormId) {
    const cid = candidatoSelecionado?.id;
    if (!cid) {
      onNotify('info', 'Selecione um candidato abaixo para registrar os documentos produzidos.');
      return;
    }
    const salvosFallback = (candidatoSelecionado?.documentosProduzidos ?? []) as PmrcFormId[];
    setDocsMarcadosPorCand((prev) => {
      const lista = cid in prev ? prev[cid] : salvosFallback;
      const existe = lista.includes(alvoFormId);
      return {
        ...prev,
        [cid]: existe ? lista.filter((id) => id !== alvoFormId) : [...lista, alvoFormId],
      };
    });
  }

  function limparDocumentosCandidatoAtual() {
    const cid = candidatoSelecionado?.id;
    if (!cid) return;
    setDocsMarcadosPorCand((prev) => ({ ...prev, [cid]: [] }));
    setDocsImpressosPorCand((prev) => ({ ...prev, [cid]: [] }));
    onNotify('info', 'Lista de documentos selecionados limpa.');
  }

  function handleRegistrarAcaoImpressaoOuDownload(tipoAcao: 'impressao' | 'download') {
    if (usandoFormularioBlocos || !candidatoSelecionado?.id) return;
    const ehDocConvocado =
      specAtual.targetMode === 'candidato_unico' || specAtual.targetMode === 'candidatos_lote';
    if (!ehDocConvocado) return;
    marcarDocumentoCandidato(formId, true);
    onNotify(
      'info',
      `"${specAtual.tituloCurto}" marcado na conferência de ${candidatoSelecionado.nome} (${
        tipoAcao === 'impressao' ? 'enviado para impressão' : 'PDF baixado'
      }).`
    );
  }

  async function handleConfirmarDocOkCandidato(marcarAptoPosse: boolean) {
    if (!candidatoSelecionado?.id) {
      onNotify('erro', 'Selecione um candidato no passo 1 antes de confirmar a documentação.');
      return;
    }
    if (docsMarcadosCandidatoAtual.length === 0) {
      onNotify(
        'info',
        'Marque ou clique ao menos um documento produzido para registrar a conferência.'
      );
      return;
    }

    setSalvandoDocOk(true);
    try {
      const titulos = docsMarcadosCandidatoAtual.map((id) => {
        const spec = CATALOGO_FORMULARIOS_PMRC.find((m) => m.id === id);
        return spec?.tituloCurto || id;
      });

      const patch = await registrarDocumentacaoCentralCandidato({
        candidato: candidatoSelecionado,
        documentosIds: docsMarcadosCandidatoAtual,
        documentosTitulos: titulos,
        marcarAptoPosse,
      });

      setCandidatos((prev) =>
        prev.map((c) => (c.id === candidatoSelecionado.id ? { ...c, ...patch } : c))
      );

      onNotify(
        'sucesso',
        marcarAptoPosse
          ? `Doc OK registrado para ${candidatoSelecionado.nome}! Cadastro atualizado para Apto para posse (${docsMarcadosCandidatoAtual.length} documento(s)).`
          : `Lista de ${docsMarcadosCandidatoAtual.length} documento(s) salva no cadastro de ${candidatoSelecionado.nome}.`
      );
      await onDocumentoRegistrado();
    } catch (err) {
      onNotify(
        'erro',
        err instanceof Error ? err.message : 'Não foi possível atualizar o status do candidato.'
      );
    } finally {
      setSalvandoDocOk(false);
    }
  }

  function imprimirBlobPdf(blob: Blob, nomeArquivoFallback: string) {
    const url = URL.createObjectURL(blob);
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '1px';
    iframe.style.height = '1px';
    iframe.style.opacity = '0';
    iframe.style.border = '0';
    iframe.src = url;

    let imprimiu = false;
    const disparar = () => {
      if (imprimiu) return;
      imprimiu = true;
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch {
        baixarBlob(blob, nomeArquivoFallback);
      }
      window.setTimeout(() => {
        if (iframe.parentNode) document.body.removeChild(iframe);
        try {
          URL.revokeObjectURL(url);
        } catch {
          // ignora
        }
      }, 60_000);
    };

    iframe.onload = disparar;
    document.body.appendChild(iframe);
    window.setTimeout(() => {
      if (!imprimiu) disparar();
    }, 1800);
  }

  async function handleImprimirSelecionadosEmLote() {
    if (!candidatoSelecionado?.id) {
      onNotify('erro', 'Selecione um candidato no passo 1 antes de imprimir os documentos.');
      return;
    }
    if (docsMarcadosCandidatoAtual.length === 0) {
      onNotify('info', 'Marque ao menos um documento na lista para imprimir em lote.');
      return;
    }

    setImprimindoLoteDocs(true);
    try {
      // Se algum documento marcado no lote usa foto 3x4 (ex.: Checklists) e ela ainda não foi
      // baixada porque o modelo atualmente aberto na prévia não usa foto, busca sob demanda no Drive.
      let fotoParaLote = fotoCandDataUrl;
      const lotePrecisaFoto = docsMarcadosCandidatoAtual.some((idDoc) => {
        const spec = CATALOGO_FORMULARIOS_PMRC.find((m) => m.id === idDoc);
        return Boolean(
          spec?.camposRelevantes.includes('foto_3x4') ||
            visualOverrides.foto3x4Modo === 'forcar'
        );
      });
      if (lotePrecisaFoto && !fotoParaLote && custom.incluirFotoDrive && driveConectado) {
        try {
          const resFoto = await buscarFotosCandidato(candidatoSelecionado);
          const objUrl = resFoto?.retrato ? await obterUrlFoto(resFoto.retrato) : null;
          const dataUrl = objUrl ? await converterObjectUrlParaDataUrl(objUrl) : null;
          if (dataUrl) {
            fotoParaLote = dataUrl;
            setFotoCandDataUrl(dataUrl);
          }
        } catch {
          // prossegue sem travar a impressão do lote se a foto não existir no Drive
        }
      }

      const ctxLote: PmrcFormContext = {
        ...contextoAtual,
        fotoCandidatoDataUrl: fotoParaLote,
        candidatosLote:
          (contextoAtual.candidatosLote?.length ?? 0) > 0
            ? contextoAtual.candidatosLote
            : [candidatoSelecionado],
      };

      const pdfUnificado = await PDFDocument.create();
      let totalGerados = 0;

      for (const idDoc of docsMarcadosCandidatoAtual) {
        const gerado = await gerarDocumentoPmrc(idDoc, ctxLote);
        const bytes = await gerado.blob.arrayBuffer();
        const docOrigem = await PDFDocument.load(bytes);
        const paginas = await pdfUnificado.copyPages(docOrigem, docOrigem.getPageIndices());
        paginas.forEach((pagina) => pdfUnificado.addPage(pagina));
        totalGerados++;
      }

      const bytesFinais = await pdfUnificado.save();
      const totalPaginas = pdfUnificado.getPageCount();
      const blobUnificado = new Blob([new Uint8Array(bytesFinais)], { type: 'application/pdf' });
      const nomeFallback = `Lote_${sanitizarNomeArquivo(candidatoSelecionado.nome)}_${totalGerados}docs.pdf`;

      imprimirBlobPdf(blobUnificado, nomeFallback);

      const cid = candidatoSelecionado.id;
      setDocsImpressosPorCand((prev) => ({
        ...prev,
        [cid]: Array.from(new Set([...(prev[cid] ?? []), ...docsMarcadosCandidatoAtual])),
      }));

      onNotify(
        'sucesso',
        `Lote com ${totalGerados} documento(s) (${totalPaginas} ${
          totalPaginas === 1 ? 'página' : 'páginas'
        }) de ${candidatoSelecionado.nome} enviado para impressão.`
      );
    } catch (err) {
      onNotify(
        'erro',
        err instanceof Error ? err.message : 'Não foi possível unificar os documentos para impressão.'
      );
    } finally {
      setImprimindoLoteDocs(false);
    }
  }

  // Modelos filtrados pela categoria e busca
  const qtdDocumentosConvocados = useMemo(
    () =>
      CATALOGO_FORMULARIOS_PMRC.filter(
        (m) => m.targetMode === 'candidato_unico' || m.targetMode === 'candidatos_lote'
      ).length,
    []
  );

  const modelosFiltrados = useMemo(() => {
    if (categoria === 'meus_formularios') return [];
    const termo = buscaModelo.trim().toLowerCase();
    return CATALOGO_FORMULARIOS_PMRC.filter((m) => {
      if (categoria === 'documentos_convocados') {
        if (m.targetMode !== 'candidato_unico' && m.targetMode !== 'candidatos_lote') {
          return false;
        }
      } else if (categoria !== 'todos' && m.categoria !== categoria) {
        return false;
      }
      if (!termo) return true;
      return (
        m.titulo.toLowerCase().includes(termo) ||
        m.descricao.toLowerCase().includes(termo) ||
        m.tags.some((t) => t.toLowerCase().includes(termo))
      );
    });
  }, [categoria, buscaModelo]);

  const modelosSalvosFiltrados = useMemo(() => {
    const termo = buscaModelo.trim().toLowerCase();
    if (!termo) return modelosSalvos;
    return modelosSalvos.filter(
      (m) =>
        m.titulo.toLowerCase().includes(termo) ||
        m.codigo.toLowerCase().includes(termo) ||
        m.modulo.toLowerCase().includes(termo)
    );
  }, [modelosSalvos, buscaModelo]);

  // Salário automático do cargo do candidato (sugestão para Abertura de Conta / Conta-Salário Servidor)
  const salarioSugeridoCandidato = useMemo(() => {
    if (!candidatoSelecionado) return '';
    const normCargo = (s?: string) =>
      (s || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();
    const alvoNome = normCargo(candidatoSelecionado.cargoNome);
    const cg = cargos.find(
      (item) =>
        (candidatoSelecionado.cargoId && item.id === candidatoSelecionado.cargoId) ||
        normCargo(item.nome) === alvoNome
    );
    return cg?.salarioBase ? formatarMoedaBRL(cg.salarioBase) : '';
  }, [candidatoSelecionado, cargos]);

  // Contexto completo passado ao gerador vetorial (incluindo visualOverrides sem perda)
  const contextoAtual = useMemo<PmrcFormContext>(() => {
    const estSel = estagiarioId ? estagiarios.find((e) => e.id === estagiarioId) ?? null : null;
    const apSel = apenadoId ? apenados.find((a) => a.id === apenadoId) ?? null : apenados[0] ?? null;
    const contratosEfetivos =
      estSel && contratosEstagiario.length > 0
        ? contratosEstagiario
        : estSel && todosContratosEstagio.length > 0
          ? todosContratosEstagio.filter((c) => c.estagiarioId === estSel.id)
          : todosContratosEstagio;
    return {
      candidato: candidatoSelecionado,
      candidatosLote: candidatosDoLote,
      cargos,
      fotoCandidatoDataUrl: fotoCandDataUrl,
      estagiario: estSel,
      contratosEstagiario: contratosEfetivos,
      estagiarios,
      tutores,
      folhaEstagio: folhaSelecionada,
      lancamentosFolha,
      apenado: apSel,
      frequenciasApenado,
      feriadosCalendario,
      configs,
      custom,
      visualOverrides,
    };
  }, [
    candidatoSelecionado,
    candidatosDoLote,
    cargos,
    fotoCandDataUrl,
    estagiarioId,
    estagiarios,
    contratosEstagiario,
    todosContratosEstagio,
    tutores,
    folhaSelecionada,
    lancamentosFolha,
    apenadoId,
    apenados,
    frequenciasApenado,
    feriadosCalendario,
    configs,
    custom,
    visualOverrides,
  ]);

  // Gera e atualiza o PDF em tempo real no Visualizador na Tela (Oficial ou Formulário por Blocos)
  useEffect(() => {
    let cancelled = false;
    setGerandoPdf(true);
    const timer = setTimeout(() => {
      const promessa = usandoFormularioBlocos
        ? gerarPdfFormularioPersonalizado(blueprintAtivo, contextoAtual)
        : gerarDocumentoPmrc(formId, contextoAtual);

      void promessa
        .then((res) => {
          if (cancelled) return;
          setDocAtual(res);
          if (!usandoFormularioBlocos && !temVisualOverridesAtivos(visualOverrides)) {
            setTextoOriginalOficial(res.textoSei);
          }
        })
        .catch((err) => {
          if (!cancelled) {
            onNotify('erro', err instanceof Error ? err.message : 'Erro ao gerar PDF.');
          }
        })
        .finally(() => {
          if (!cancelled) setGerandoPdf(false);
        });
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [formId, contextoAtual, usandoFormularioBlocos, blueprintAtivo]);

  // Seleciona um formulário oficial do catálogo (preservando design puro)
  function handleSelecionarFormularioOficial(novoFormId: PmrcFormId, registrarNaConferencia = false) {
    setUsandoFormularioBlocos(false);
    setModeloSalvoAtivoId(null);
    setTextoOriginalOficial('');
    setVisualOverrides(criarVisualOverridesPadrao());
    setFormId(novoFormId);
    if (registrarNaConferencia && autoMarcarAoClicar && candidatoSelecionado?.id) {
      const specAlvo = CATALOGO_FORMULARIOS_PMRC.find((m) => m.id === novoFormId);
      if (
        specAlvo &&
        (specAlvo.targetMode === 'candidato_unico' || specAlvo.targetMode === 'candidatos_lote')
      ) {
        marcarDocumentoCandidato(novoFormId, false);
      }
    }
  }

  // Abre o Editor Avançado no modo apropriado
  function handleAbrirEditorOficial() {
    if (docAtual && !usandoFormularioBlocos && !textoOriginalOficial) {
      setTextoOriginalOficial(docAtual.textoSei);
    }
    setEditorMode(usandoFormularioBlocos ? 'blocos' : 'oficial');
    setEditorAberto(true);
  }

  function handleEditarFormularioOficial(novoFormId: PmrcFormId) {
    if (novoFormId !== formId || usandoFormularioBlocos) {
      handleSelecionarFormularioOficial(novoFormId);
    } else if (docAtual && !textoOriginalOficial) {
      setTextoOriginalOficial(docAtual.textoSei);
    }
    setEditorMode('oficial');
    setEditorAberto(true);
  }

  function handleCriarNovoFormulario() {
    const moduloPadrao: ModuloRH =
      specAtual.categoria === 'estagios_relatorios'
        ? 'estagios'
        : specAtual.categoria === 'apenados_expedientes'
          ? 'apenados'
          : 'concursos';
    setModeloSalvoAtivoId(null);
    setBlueprintAtivo(criarBlueprintInicialPmrc('oficio', moduloPadrao, specAtual.targetMode));
    setUsandoFormularioBlocos(true);
    setEditorMode('blocos');
    setEditorAberto(true);
  }

  function handleAlterarModoEditor(proximoModo: AdvancedEditorMode) {
    setEditorMode(proximoModo);
    if (proximoModo === 'blocos') {
      setUsandoFormularioBlocos(true);
    } else {
      setUsandoFormularioBlocos(false);
    }
  }

  function handleClonarOficialParaBlocos() {
    if (!docAtual) return;
    const moduloMap: Record<PmrcFormCategory, ModuloRH> = {
      cartas_checklists: 'concursos',
      declaracoes_termos: 'concursos',
      convocacao_memorandos: 'concursos',
      estagios_relatorios: 'estagios',
      apenados_expedientes: 'apenados',
      institucional_calendario: 'geral',
    };
    const clonado = clonarDocumentoOficialParaBlocos({
      docAtual,
      tituloModelo: specAtual.tituloCurto,
      descricao: specAtual.descricao,
      modulo: moduloMap[specAtual.categoria],
      targetMode: specAtual.targetMode,
      orientacao: specAtual.orientacao,
      exibirFoto3x4: specAtual.camposRelevantes.includes('foto_3x4'),
      overrides: visualOverrides,
    });
    setModeloSalvoAtivoId(null);
    setBlueprintAtivo(clonado);
    setUsandoFormularioBlocos(true);
    setEditorMode('blocos');
    onNotify(
      'info',
      'Documento clonado para blocos editáveis PMRC. O formulário oficial original permanece intacto.'
    );
  }

  function handleAplicarStarter(starterId: PmrcStarterId) {
    setBlueprintAtivo(
      criarBlueprintInicialPmrc(starterId, blueprintAtivo.modulo, blueprintAtivo.targetMode)
    );
    setUsandoFormularioBlocos(true);
  }

  function handleAbrirModeloSalvo(modelo: ModeloDocumento, abrirNoEditor = false) {
    const parsed = interpretarTemplateAvancado(modelo);
    if (!parsed) {
      onNotify('erro', `Não foi possível interpretar o modelo "${modelo.titulo}".`);
      return;
    }

    setModeloSalvoAtivoId(modelo.id || modelo.codigo);

    if (parsed.modo === 'variante_oficial') {
      setUsandoFormularioBlocos(false);
      setTextoOriginalOficial('');
      setFormId(parsed.baseFormId);
      setVisualOverrides({ ...criarVisualOverridesPadrao(), ...parsed.overrides });
      setEditorMode('oficial');
      if (abrirNoEditor) setEditorAberto(true);
      onNotify('info', `Variante oficial "${modelo.titulo}" carregada mantendo o layout original.`);
    } else {
      setBlueprintAtivo(parsed);
      setUsandoFormularioBlocos(true);
      setEditorMode('blocos');
      if (abrirNoEditor) setEditorAberto(true);
      onNotify('info', `Formulário personalizado "${modelo.titulo}" carregado.`);
    }
  }

  function handleImportarTemplateJson(payload: PmrcSavedTemplatePayload) {
    setModeloSalvoAtivoId(null);
    if (payload.modo === 'variante_oficial') {
      setUsandoFormularioBlocos(false);
      setTextoOriginalOficial('');
      setFormId(payload.baseFormId);
      setVisualOverrides({ ...criarVisualOverridesPadrao(), ...payload.overrides });
      setEditorMode('oficial');
      onNotify('sucesso', `Variante "${payload.nomeModelo}" importada com sucesso.`);
    } else {
      setBlueprintAtivo(payload);
      setUsandoFormularioBlocos(true);
      setEditorMode('blocos');
      onNotify('sucesso', `Formulário "${payload.nomeModelo}" importado com sucesso.`);
    }
  }

  // Opções para o Seletor Rápido de Registro Ativo dentro do Editor Avançado
  const quickRecordProps = useMemo((): {
    rotulo?: string;
    opcoes?: QuickRecordOption[];
    ativoId?: string;
    onTrocar?: (id: string) => void;
  } => {
    const modoAlvo = usandoFormularioBlocos ? blueprintAtivo.targetMode : specAtual.targetMode;
    if (modoAlvo === 'candidato_unico') {
      return {
        rotulo: 'Candidato',
        opcoes: candidatos
          .filter((c) => Boolean(c.id))
          .slice(0, 120)
          .map((c) => ({
            id: c.id!,
            label: `${c.nome}${c.cargoNome ? ` — ${c.cargoNome}` : ''}`,
          })),
        ativoId: candidatoId,
        onTrocar: setCandidatoId,
      };
    }
    if (modoAlvo === 'estagiario_unico') {
      return {
        rotulo: 'Estagiário',
        opcoes: estagiarios
          .filter((e) => Boolean(e.id))
          .slice(0, 120)
          .map((e) => ({
            id: e.id!,
            label: `${e.nome}${e.secretaria ? ` — ${e.secretaria}` : ''}`,
          })),
        ativoId: estagiarioId,
        onTrocar: setEstagiarioId,
      };
    }
    if (modoAlvo === 'apenado_unico') {
      return {
        rotulo: 'Prestador',
        opcoes: apenados
          .filter((a) => Boolean(a.id))
          .slice(0, 120)
          .map((a) => ({
            id: a.id!,
            label: `${a.nome}${a.processoJudicial ? ` (${a.processoJudicial})` : ''}`,
          })),
        ativoId: apenadoId,
        onTrocar: setApenadoId,
      };
    }
    return {};
  }, [
    usandoFormularioBlocos,
    blueprintAtivo.targetMode,
    specAtual.targetMode,
    candidatos,
    candidatoId,
    estagiarios,
    estagiarioId,
    apenados,
    apenadoId,
  ]);

  async function handleSalvarVarianteOficial(meta: {
    nome: string;
    descricao: string;
    modulo: ModuloRH;
  }) {
    setSalvandoModelo(true);
    try {
      const codigo = `VAR_${sanitizarNomeArquivo(meta.nome).toUpperCase().slice(0, 32)}_${Date.now().toString(36).slice(-4)}`;
      const payload = serializarTemplateAvancado({
        versao: 2,
        modo: 'variante_oficial',
        nomeModelo: meta.nome,
        descricao: meta.descricao,
        modulo: meta.modulo,
        baseFormId: formId,
        overrides: visualOverrides,
      });
      const id = await salvarModeloDocumento({
        codigo,
        titulo: meta.nome,
        modulo: meta.modulo,
        formato: 'pdf_oficial',
        versao: 1,
        corpoTemplate: payload,
        cabecalhoBrasao: !visualOverrides.ocultarBrasao,
        ativo: true,
      });
      setModeloSalvoAtivoId(id);
      const lista = await listarModelosDocumentos(true);
      setModelosSalvos(lista.filter((m) => m.ativo !== false));
      onNotify(
        'sucesso',
        `Variante "${meta.nome}" salva em Meus Formulários (pronta para reutilização).`
      );
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao salvar variante oficial.');
    } finally {
      setSalvandoModelo(false);
    }
  }

  async function handleSalvarFormularioBlocos(meta: {
    nome: string;
    descricao: string;
    modulo: ModuloRH;
    atualizarId?: string;
  }) {
    setSalvandoModelo(true);
    try {
      const existente = meta.atualizarId
        ? modelosSalvos.find((m) => m.id === meta.atualizarId || m.codigo === meta.atualizarId)
        : undefined;
      const codigo =
        existente?.codigo ||
        `FORM_${sanitizarNomeArquivo(meta.nome).toUpperCase().slice(0, 32)}_${Date.now().toString(36).slice(-4)}`;
      const bpAtualizado: PmrcCustomFormBlueprint = {
        ...blueprintAtivo,
        nomeModelo: meta.nome,
        descricao: meta.descricao,
        modulo: meta.modulo,
      };
      setBlueprintAtivo(bpAtualizado);
      const id = await salvarModeloDocumento(
        {
          codigo,
          titulo: meta.nome,
          modulo: meta.modulo,
          formato: 'pdf_oficial',
          versao: existente ? (existente.versao || 1) + 1 : 1,
          corpoTemplate: serializarTemplateAvancado(bpAtualizado),
          cabecalhoBrasao: bpAtualizado.cabecalho.exibirBrasao,
          ativo: true,
        },
        meta.atualizarId
      );
      setModeloSalvoAtivoId(id);
      const lista = await listarModelosDocumentos(true);
      setModelosSalvos(lista.filter((m) => m.ativo !== false));
      onNotify(
        'sucesso',
        meta.atualizarId
          ? `Formulário "${meta.nome}" atualizado com sucesso.`
          : `Novo formulário "${meta.nome}" salvo em Meus Formulários.`
      );
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao salvar formulário.');
    } finally {
      setSalvandoModelo(false);
    }
  }

  async function handleExcluirModeloSalvo(modelo: ModeloDocumento) {
    if (!modelo.id) return;
    try {
      await excluirModeloDocumento(modelo.id);
      if (modeloSalvoAtivoId === modelo.id) setModeloSalvoAtivoId(null);
      setModelosSalvos((prev) => prev.filter((m) => m.id !== modelo.id));
      onNotify('sucesso', `Formulário "${modelo.titulo}" removido.`);
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao excluir formulário salvo.');
    }
  }

  async function handleCopiarSeiAtual() {
    if (!docAtual) return;
    const ok = await copiarHtmlParaSEI(docAtual.titulo, docAtual.textoSei, custom.seiNup || undefined);
    onNotify(
      ok ? 'sucesso' : 'erro',
      ok
        ? 'HTML limpo copiado! Cole diretamente no editor do SEI.'
        : 'Não foi possível copiar para a área de transferência.'
    );
  }

  async function handleSalvarNaCentral() {
    if (!docAtual) return;
    setSalvandoCentral(true);
    try {
      const moduloMap: Record<PmrcFormCategory, ModuloRH> = {
        cartas_checklists: 'concursos',
        declaracoes_termos: 'concursos',
        convocacao_memorandos: 'concursos',
        estagios_relatorios: 'estagios',
        apenados_expedientes: 'apenados',
        institucional_calendario: 'geral',
      };
      const moduloFinal = usandoFormularioBlocos
        ? blueprintAtivo.modulo
        : moduloMap[specAtual.categoria];
      const tipoFinal = usandoFormularioBlocos
        ? blueprintAtivo.nomeModelo || docAtual.titulo
        : specAtual.tituloCurto;
      const targetFinal = usandoFormularioBlocos ? blueprintAtivo.targetMode : specAtual.targetMode;

      await emitirDocumentoComVinculoCandidato({
        documento: {
          modulo: moduloFinal,
          tipoDocumento: tipoFinal,
          numero: custom.numeroDocumento || undefined,
          ano: custom.anoDocumento,
          seiNup: custom.seiNup || candidatoSelecionado?.seiNup || undefined,
          secretaria:
            custom.secretariaDestino ||
            candidatoSelecionado?.secretariaDestino ||
            custom.filtroSecretariaEstagio ||
            undefined,
          assunto: `${docAtual.titulo} — ${docAtual.subtitulo}`,
          textoHtml: docAtual.textoSei,
          candidatoId: targetFinal === 'candidato_unico' ? candidatoSelecionado?.id : undefined,
          candidatoNome: targetFinal === 'candidato_unico' ? candidatoSelecionado?.nome : undefined,
          editalCodigo:
            targetFinal === 'candidato_unico' ? candidatoSelecionado?.editalCodigo : undefined,
          dataEmissao: custom.dataEmissaoIso,
          status: 'emitido',
        },
        candidato: targetFinal === 'candidato_unico' ? candidatoSelecionado ?? undefined : undefined,
      });
      if (!usandoFormularioBlocos && candidatoSelecionado?.id && targetFinal === 'candidato_unico') {
        marcarDocumentoCandidato(formId, true);
      }
      onNotify('sucesso', `Documento "${tipoFinal}" registrado no histórico da Central.`);
      await onDocumentoRegistrado();
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao registrar na Central.');
    } finally {
      setSalvandoCentral(false);
    }
  }

  const idExternoAtual = useMemo(() => {
    const target = usandoFormularioBlocos ? blueprintAtivo.targetMode : specAtual.targetMode;
    let alvoId = 'GERAL';
    if (target === 'candidato_unico' && candidatoSelecionado?.id) {
      alvoId = candidatoSelecionado.id.slice(0, 18);
    } else if (target === 'estagiario_unico' && estagiarioId) {
      alvoId = estagiarioId.slice(0, 18);
    } else if (target === 'apenado_unico' && apenadoId) {
      alvoId = apenadoId.slice(0, 18);
    } else if (target === 'candidatos_lote') {
      alvoId = `LOTE${candidatosDoLote.length}`;
    } else if (target === 'estagiarios_relatorio') {
      const anoSlug = custom.anoCompetencia > 0 ? String(custom.anoCompetencia) : 'TODOS';
      const mesSlug = custom.mesCompetencia > 0 ? String(custom.mesCompetencia).padStart(2, '0') : 'ALL';
      alvoId = `${anoSlug}${mesSlug}`;
    } else if (target === 'calendario_anual') {
      alvoId = `ANO${custom.anoCalendario}`;
    }
    const baseSlug = usandoFormularioBlocos
      ? `CUSTOM-${sanitizarNomeArquivo(blueprintAtivo.nomeModelo || 'FORM').slice(0, 22)}`
      : formId;
    const numSlug = custom.numeroDocumento ? `-${custom.numeroDocumento.replace(/[^a-zA-Z0-9]/g, '')}` : '';
    return `SGRH-${baseSlug}-${alvoId}${numSlug}-${custom.dataEmissaoIso}`.slice(0, 110);
  }, [
    usandoFormularioBlocos,
    blueprintAtivo.targetMode,
    blueprintAtivo.nomeModelo,
    specAtual.targetMode,
    candidatoSelecionado?.id,
    estagiarioId,
    apenadoId,
    candidatosDoLote.length,
    custom.anoCompetencia,
    custom.mesCompetencia,
    custom.numeroDocumento,
    custom.dataEmissaoIso,
    formId,
  ]);

  const protocoloDocsPmrcAtual = useMemo(() => {
    void envioVersao;
    return obterRegistroEnvioDocsPmrc(idExternoAtual)?.protocolo ?? null;
  }, [idExternoAtual, envioVersao]);

  function montarDraftAtualDocsPmrc(): PmrcBridgeDraftInput | null {
    if (!docAtual) return null;
    const target = usandoFormularioBlocos ? blueprintAtivo.targetMode : specAtual.targetMode;
    const inferido = inferirCategoriaPmrcPorTipo(
      usandoFormularioBlocos ? `${docAtual.titulo} ${blueprintAtivo.nomeModelo}` : docAtual.titulo
    );
    const estSel = estagiarioId ? estagiarios.find((e) => e.id === estagiarioId) ?? null : null;
    const apSel = apenadoId ? apenados.find((a) => a.id === apenadoId) ?? null : null;
    const nomeAlvo =
      target === 'estagiario_unico'
        ? estSel?.nome || ''
        : target === 'apenado_unico'
          ? apSel?.nome || ''
          : candidatoSelecionado?.nome || '';
    const cargoAlvo =
      target === 'estagiario_unico'
        ? estSel?.curso || 'Estagiário'
        : target === 'apenado_unico'
          ? 'Prestador de Serviços à Comunidade'
          : candidatoSelecionado?.cargoNome || '';
    const secretariaAlvo =
      custom.secretariaDestino ||
      estSel?.secretaria ||
      apSel?.secretariaLotacao ||
      candidatoSelecionado?.secretariaDestino ||
      custom.filtroSecretariaEstagio ||
      'Secretaria Municipal de Administração';

    return {
      idExterno: idExternoAtual,
      numeroExterno: custom.numeroDocumento
        ? `${custom.numeroDocumento}/${custom.anoDocumento}`
        : String(custom.anoDocumento),
      titulo: docAtual.titulo,
      assunto: `${docAtual.titulo} — ${docAtual.subtitulo}`,
      processoSei: custom.seiNup || candidatoSelecionado?.seiNup || '',
      secretaria: secretariaAlvo,
      categoriaOrigem: inferido.categoriaOrigem,
      tipoDocumentoSugerido: inferido.tipoDocumentoSugerido,
      servidorAlvo: {
        nome: nomeAlvo,
        matricula: target === 'estagiario_unico' ? estSel?.matriculaFolha || '' : '',
        cargo: cargoAlvo,
      },
      dataDocumento: custom.dataEmissaoIso,
      conteudoTexto: docAtual.textoSei,
      dadosEstruturados: {
        tipoMovimentacao: usandoFormularioBlocos
          ? blueprintAtivo.nomeModelo
          : specAtual.tituloCurto,
        lotacao: secretariaAlvo,
        vinculo:
          target === 'estagiario_unico' || target === 'estagiarios_relatorio'
            ? 'Estagiário (Lei 11.788/2008)'
            : target === 'apenado_unico'
              ? 'Prestação de Serviços à Comunidade (TJ-RJ)'
              : 'Servidor / Candidato PMRC',
      },
      pdfNomeArquivo: docAtual.nomeArquivo,
      pdfBlob: docAtual.blob,
    };
  }

  function handleEnviarAtualDocsPmrc() {
    const draft = montarDraftAtualDocsPmrc();
    if (draft) onAbrirDocsPmrc(draft);
  }

  async function handleExportarAtualPacoteJson() {
    const draft = montarDraftAtualDocsPmrc();
    if (!draft) return;
    setExportandoJson(true);
    try {
      const res = await exportarPacoteOfflinePmrcJson(montarPayloadInicialPmrc(draft), draft.pdfBlob);
      onNotify(
        'sucesso',
        `Pacote offline ${res.nomeArquivo} baixado (${
          res.incluiuPdfBase64 ? 'com PDF embutido' : 'metadados + texto'
        }).`
      );
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao exportar .pmrc.json.');
    } finally {
      setExportandoJson(false);
    }
  }

  async function handleBaixarKitZip(kitId: PmrcZipKitId) {
    setGerandoKitId(kitId);
    try {
      // Se for Kit de Estágios e ainda não carregou estágios, carrega antes de empacotar!
      let ctxUso = contextoAtual;
      if (
        (kitId === 'kit_transparencia_estagios' || kitId === 'kit_ingresso_estagiario') &&
        !estagiosCarregados
      ) {
        const [ests, tuts, fls] = await Promise.all([
          listarEstagiarios(5000),
          listarTutores(1000),
          listarFolhasEstagio(120),
        ]);
        setEstagiarios(ests);
        setTutores(tuts);
        setFolhas(fls);
        setEstagiosCarregados(true);
        const flsMatch = fls.filter((f) => {
          if (custom.anoCompetencia > 0 && f.ano !== custom.anoCompetencia) return false;
          if (custom.mesCompetencia > 0 && f.mes !== custom.mesCompetencia) return false;
          return true;
        });
        const fl = flsMatch[0] ?? fls[0] ?? null;
        const lancs =
          flsMatch.length > 1
            ? (
                await Promise.all(
                  flsMatch
                    .map((f) => f.id)
                    .filter((id): id is string => Boolean(id))
                    .map((id) => listarLancamentosFolha(id).catch(() => []))
                )
              ).flat()
            : fl?.id
              ? await listarLancamentosFolha(fl.id)
              : [];
        setLancamentosFolha(lancs);
        const estAlvo =
          (estagiarioId ? ests.find((e) => e.id === estagiarioId) : null) ??
          ests.find((e) => e.status === 'ativo') ??
          ests[0] ??
          null;
        const contratosAlvo = estAlvo?.id
          ? await listarContratosEstagiario(estAlvo.id).catch(() => [])
          : [];
        ctxUso = {
          ...contextoAtual,
          estagiario: estAlvo,
          contratosEstagiario: contratosAlvo,
          estagiarios: ests,
          tutores: tuts,
          folhaEstagio: fl,
          lancamentosFolha: lancs,
        };
      } else if (kitId === 'kit_ingresso_estagiario' && !ctxUso.estagiario && estagiarios.length > 0) {
        const estAlvo = estagiarios.find((e) => e.status === 'ativo') ?? estagiarios[0];
        const contratosAlvo = estAlvo?.id
          ? await listarContratosEstagiario(estAlvo.id).catch(() => [])
          : [];
        ctxUso = {
          ...ctxUso,
          estagiario: estAlvo,
          contratosEstagiario: contratosAlvo,
        };
      } else if (kitId === 'kit_servicos_comunitarios') {
        let listaAps = apenados;
        if (!apenadosCarregados) {
          listaAps = await listarApenados(250);
          setApenados(listaAps);
          setApenadosCarregados(true);
        }
        const apAlvo =
          (apenadoId ? listaAps.find((a) => a.id === apenadoId) : null) ?? listaAps[0] ?? null;
        if (apAlvo?.id && !apenadoId) setApenadoId(apAlvo.id);
        const freqsAlvo = apAlvo?.id
          ? await listarFrequenciasApenado(apAlvo.id).catch(() => [])
          : [];
        setFrequenciasApenado(freqsAlvo);
        ctxUso = {
          ...ctxUso,
          apenado: apAlvo,
          frequenciasApenado: freqsAlvo,
        };
      }

      const res = await gerarPacoteZipPmrc(kitId, ctxUso);
      baixarBlob(res.blob, res.nomeArquivo);
      await registrarAuditoriaLGPD({
        acao: 'exportar_zip',
        entidade: 'documentos_rh',
        resumo: `Exportado pacote ${kitId} (${res.quantidade} PDFs)`,
      });
      onNotify('sucesso', `Pacote ZIP gerado com ${res.quantidade} PDFs oficiais!`);
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao gerar pacote ZIP.');
    } finally {
      setGerandoKitId(null);
    }
  }

  return (
    <div className="space-y-4">
      {origemBanner && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-blue-950 min-w-0">
            <Link2 className="w-3.5 h-3.5 text-blue-800 shrink-0" />
            <span className="truncate">
              <strong>Atalho contextual:</strong> {origemBanner} — formulário e registro já pré-selecionados.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setOrigemBanner(null)}
            className="p-1 text-blue-700 hover:bg-blue-100 rounded-md shrink-0"
            aria-label="Fechar aviso de contexto"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Faixa de Categorias + Editor Avançado + Pacotes ZIP em 1 Clique */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {CATEGORIAS_PMRC_DOCS.map((cat, idx) => {
              const active = categoria === cat.id;
              return (
                <React.Fragment key={cat.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setCategoria(cat.id);
                      setEditorAberto(false);
                      if (cat.id !== 'todos') {
                        const primeiro = CATALOGO_FORMULARIOS_PMRC.find(
                          (m) => m.categoria === cat.id
                        );
                        if (primeiro) handleSelecionarFormularioOficial(primeiro.id);
                      }
                    }}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-blue-900 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {cat.label}
                  </button>
                  {idx === 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setCategoria('documentos_convocados');
                        setEditorAberto(false);
                        const atualEhConvocado =
                          specAtual.targetMode === 'candidato_unico' ||
                          specAtual.targetMode === 'candidatos_lote';
                        if (!atualEhConvocado) {
                          const primeiro = CATALOGO_FORMULARIOS_PMRC.find(
                            (m) =>
                              m.targetMode === 'candidato_unico' ||
                              m.targetMode === 'candidatos_lote'
                          );
                          if (primeiro) handleSelecionarFormularioOficial(primeiro.id);
                        }
                      }}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                        categoria === 'documentos_convocados'
                          ? 'bg-blue-900 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      Documentos Convocados ({qtdDocumentosConvocados})
                    </button>
                  )}
                </React.Fragment>
              );
            })}
            <button
              type="button"
              onClick={() => {
                setCategoria('meus_formularios');
                setEditorAberto(false);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                categoria === 'meus_formularios'
                  ? 'bg-blue-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Meus Formulários ({modelosSalvos.length})
            </button>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleAbrirEditorOficial}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                editorAberto && editorMode === 'oficial'
                  ? 'bg-blue-900 text-white border-blue-900'
                  : 'bg-white text-blue-950 border-blue-300 hover:bg-blue-50'
              }`}
            >
              <PenLine className="w-3.5 h-3.5" />
              Editor Avançado
            </button>
            <button
              type="button"
              onClick={handleCriarNovoFormulario}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                editorAberto && editorMode === 'blocos'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800'
              }`}
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              Novo Formulário
            </button>
          </div>
        </div>

        {/* Barra de Pacotes ZIP 1-Clique */}
        <div
          data-tip="btn-kits-zip"
          className="flex flex-col lg:flex-row lg:items-center justify-between gap-2"
        >
          <span className="text-xs font-semibold text-slate-600 uppercase tracking-wide flex items-center gap-1.5 shrink-0">
            <FileArchive className="w-3.5 h-3.5 text-blue-900" />
            Pacotes ZIP (1 clique):
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {KITS_ZIP_PMRC.map((kit) => (
              <button
                key={kit.id}
                type="button"
                disabled={gerandoKitId !== null}
                onClick={() => void handleBaixarKitZip(kit.id)}
                title={kit.descricao}
                className="px-2.5 py-1.5 text-xs font-medium text-blue-950 bg-blue-50 hover:bg-blue-100 border border-blue-200 disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                {gerandoKitId === kit.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileArchive className="w-3.5 h-3.5 text-blue-800" />
                )}
                {kit.titulo}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Layout Split-Screen: Esquerda (Catálogo/Seletor/Campos OU Editor Avançado) | Direita (Visualizador PDF Live) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* COLUNA ESQUERDA — CONTROLE E SELEÇÃO OU EDITOR AVANÇADO */}
        <div className={editorAberto ? 'xl:col-span-6 space-y-3' : 'xl:col-span-5 space-y-4'}>
          {editorAberto ? (
            <DocumentAdvancedEditor
              mode={editorMode}
              onChangeMode={handleAlterarModoEditor}
              onClose={() => setEditorAberto(false)}
              formIdOficial={formId}
              tituloFormularioOficial={specAtual.titulo}
              textoOriginalOficial={textoOriginalOficial || docAtual?.textoSei || ''}
              overrides={visualOverrides}
              onChangeOverrides={setVisualOverrides}
              onResetOverrides={() => {
                setVisualOverrides(criarVisualOverridesPadrao());
                onNotify('info', 'Layout e conteúdo originais do formulário oficial restaurados.');
              }}
              onClonarOficialParaBlocos={handleClonarOficialParaBlocos}
              onSalvarVarianteOficial={handleSalvarVarianteOficial}
              blueprint={blueprintAtivo}
              onChangeBlueprint={setBlueprintAtivo}
              onAplicarStarter={handleAplicarStarter}
              onSalvarFormularioBlocos={handleSalvarFormularioBlocos}
              onImportarTemplateJson={handleImportarTemplateJson}
              modeloSalvoAtivoId={modeloSalvoAtivoId}
              modelosSalvos={modelosSalvos}
              onAbrirModeloSalvo={(m) => handleAbrirModeloSalvo(m, true)}
              onExcluirModeloSalvo={handleExcluirModeloSalvo}
              salvandoModelo={salvandoModelo}
              registroAtivoRotulo={quickRecordProps.rotulo}
              opcoesRegistro={quickRecordProps.opcoes}
              registroAtivoId={quickRecordProps.ativoId}
              onTrocarRegistro={quickRecordProps.onTrocar}
            />
          ) : (
            <>
          {/* 1. Seletor Adaptativo Inteligente (Candidato / Convocação / Lote / Estagiário / Apenado) — com Accordion */}
          <DocumentSmartSelector
            specAtual={specParaSeletor}
            candidatos={candidatos}
            solicitacoes={solicitacoes}
            candidatoId={candidatoId}
            onSelectCandidato={setCandidatoId}
            loteCandidatoIds={loteCandidatoIds}
            onChangeLoteCandidatoIds={setLoteCandidatoIds}
            estagiarios={estagiarios}
            tutores={tutores}
            folhas={folhas}
            estagiarioId={estagiarioId}
            onSelectEstagiario={setEstagiarioId}
            apenados={apenados}
            apenadoId={apenadoId}
            onSelectApenado={setApenadoId}
            feriadosCalendario={feriadosCalendario}
            custom={custom}
            onUpdateCustom={(patch) => setCustom((prev) => ({ ...prev, ...patch }))}
            onNotify={onNotify}
            onCarregarBaseCompletaCandidatos={() => void handleCarregarBaseCompletaCandidatos()}
            carregandoTodosCandidatos={carregandoTodosCandidatos}
            baseCompletaCarregada={baseCompletaCarregada}
            stepNumber={1}
            collapsible
          />

          {/* 2. Catálogo de Modelos (Oficiais ou Meus Formulários Salvos) */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800 tracking-wide">
                  {categoria === 'meus_formularios'
                    ? `2. Meus Formulários Salvos (${modelosSalvosFiltrados.length})`
                    : categoria === 'documentos_convocados'
                      ? `2. Modelo Oficial — Convocados (${modelosFiltrados.length})`
                      : `2. Modelo Oficial (${modelosFiltrados.length})`}
                </span>
                <div className="relative w-44 sm:w-48">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    data-tip="filtro-docs-busca"
                    value={buscaModelo}
                    onChange={(e) => setBuscaModelo(e.target.value)}
                    placeholder="Filtrar formulário..."
                    className="w-full pl-8 pr-2.5 py-1 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-1 focus:ring-blue-900"
                  />
                </div>
              </div>
              {categoria === 'documentos_convocados' && candidatoSelecionado && (
                <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200/70 text-[11px] text-slate-600">
                  <span className="truncate">
                    Clique nos documentos para visualizar e incluir na conferência de{' '}
                    <strong className="text-slate-900">{candidatoSelecionado.nome}</strong>
                  </span>
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 cursor-pointer shrink-0 select-none">
                    <input
                      type="checkbox"
                      checked={autoMarcarAoClicar}
                      onChange={(e) => setAutoMarcarAoClicar(e.target.checked)}
                      className="rounded border-slate-300 text-blue-900 focus:ring-blue-900"
                    />
                    Auto-marcar
                  </label>
                </div>
              )}
            </div>
            <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
              {categoria === 'meus_formularios' ? (
                <>
                  {modelosSalvosFiltrados.map((m) => {
                    const parsed = interpretarTemplateAvancado(m);
                    const selected = modeloSalvoAtivoId === (m.id || m.codigo);
                    return (
                      <div
                        key={m.id || m.codigo}
                        className={`px-3.5 py-2.5 transition-colors flex items-center justify-between gap-2 ${
                          selected ? 'bg-blue-50/90' : 'hover:bg-slate-50'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleAbrirModeloSalvo(m, false)}
                          className="text-left min-w-0 flex-1"
                        >
                          <p
                            className={`text-xs font-semibold truncate ${
                              selected ? 'text-blue-950' : 'text-slate-900'
                            }`}
                          >
                            {m.titulo}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate mt-0.5">
                            {parsed?.modo === 'variante_oficial'
                              ? 'Variante Oficial (design preservado)'
                              : 'Formulário Estruturado PMRC'}{' '}
                            · {m.modulo} · v{m.versao || 1}
                          </p>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleAbrirModeloSalvo(m, true)}
                            className="px-2 py-1 text-[11px] font-medium text-blue-900 hover:bg-blue-100 rounded"
                            title="Abrir no Editor Avançado"
                          >
                            Editar
                          </button>
                          {m.id &&
                            (confirmExcluirSalvoId === m.id ? (
                              <button
                                type="button"
                                onClick={() => {
                                  void handleExcluirModeloSalvo(m);
                                  setConfirmExcluirSalvoId(null);
                                }}
                                className="px-2 py-1 text-[10px] font-semibold bg-rose-600 text-white rounded"
                              >
                                Confirmar
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmExcluirSalvoId(m.id!)}
                                className="p-1 text-slate-400 hover:text-rose-600 rounded"
                                title="Excluir formulário"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ))}
                        </div>
                      </div>
                    );
                  })}
                  {modelosSalvosFiltrados.length === 0 && (
                    <div className="p-5 text-center space-y-2">
                      <p className="text-xs text-slate-500">
                        Nenhum formulário personalizado salvo ainda.
                      </p>
                      <button
                        type="button"
                        onClick={handleCriarNovoFormulario}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg inline-flex items-center gap-1.5"
                      >
                        <FilePlus2 className="w-3.5 h-3.5" />
                        Criar Primeiro Formulário
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <>
                  {modelosFiltrados.map((m) => {
                    const selected = !usandoFormularioBlocos && m.id === formId;
                    const ehDocConvocado =
                      m.targetMode === 'candidato_unico' || m.targetMode === 'candidatos_lote';
                    const marcado =
                      ehDocConvocado &&
                      Boolean(candidatoSelecionado?.id) &&
                      docsMarcadosCandidatoAtual.includes(m.id);
                    const impresso =
                      marcado && docsImpressosCandidatoAtual.has(m.id);
                    return (
                      <div
                        key={m.id}
                        className={`px-3.5 py-2.5 transition-colors flex items-center justify-between gap-2 ${
                          selected
                            ? 'bg-blue-50/90'
                            : marcado
                              ? 'bg-emerald-50/35 hover:bg-emerald-50/60'
                              : 'hover:bg-slate-50'
                        }`}
                      >
                        {ehDocConvocado && candidatoSelecionado?.id && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              alternarDocumentoCandidato(m.id);
                            }}
                            aria-label={
                              marcado
                                ? `Remover ${m.tituloCurto} da conferência de ${candidatoSelecionado.nome}`
                                : `Marcar ${m.tituloCurto} na conferência de ${candidatoSelecionado.nome}`
                            }
                            title={
                              marcado
                                ? 'Marcado na conferência do candidato (clique para desmarcar)'
                                : 'Marcar na conferência documental do candidato'
                            }
                            className={`p-1 rounded transition-colors shrink-0 ${
                              marcado
                                ? 'text-emerald-700 hover:text-emerald-800 hover:bg-emerald-100/70'
                                : 'text-slate-300 hover:text-blue-900 hover:bg-slate-100'
                            }`}
                          >
                            {marcado ? (
                              <CheckSquare className="w-4 h-4" />
                            ) : (
                              <Square className="w-4 h-4" />
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            handleSelecionarFormularioOficial(
                              m.id,
                              categoria === 'documentos_convocados'
                            )
                          }
                          className="text-left min-w-0 flex-1"
                        >
                          <p
                            className={`text-xs font-semibold truncate ${
                              selected
                                ? 'text-blue-950'
                                : marcado
                                  ? 'text-emerald-950'
                                  : 'text-slate-900'
                            }`}
                          >
                            {m.titulo}
                          </p>
                          <p className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">
                            {impresso ? (
                              <span className="font-medium text-emerald-700">Impresso / Emitido · </span>
                            ) : marcado ? (
                              <span className="font-medium text-emerald-700">Selecionado p/ Doc OK · </span>
                            ) : null}
                            {m.descricao}
                          </p>
                        </button>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[11px] font-mono tabular-nums text-slate-400">
                            {m.paginasEstimadas}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleEditarFormularioOficial(m.id)}
                            title="Abrir este documento no Editor Avançado para alterar textos, cabeçalho ou clonar em blocos"
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-blue-900 bg-white border border-blue-200 hover:bg-blue-100 rounded-md transition-colors whitespace-nowrap"
                          >
                            <PenLine className="w-3 h-3" />
                            <span>Editar</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  {modelosFiltrados.length === 0 && (
                    <p className="p-4 text-xs text-center text-slate-500">
                      Nenhum modelo encontrado para "{buscaModelo}".
                    </p>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Painel de Conferência Documental & Confirmação Doc OK (Apto para Posse) */}
          {candidatoSelecionado &&
            (categoria === 'documentos_convocados' || docsMarcadosCandidatoAtual.length > 0) && (
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <UserCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span className="text-xs font-semibold text-slate-900 truncate">
                      Conferência Documental — Doc OK
                    </span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 text-xs tabular-nums">
                    <span className="font-semibold text-slate-700">
                      {docsMarcadosCandidatoAtual.length}{' '}
                      {docsMarcadosCandidatoAtual.length === 1 ? 'documento' : 'documentos'}
                    </span>
                    {docsMarcadosCandidatoAtual.length > 0 && (
                      <button
                        type="button"
                        onClick={limparDocumentosCandidatoAtual}
                        className="text-[11px] font-medium text-slate-500 hover:text-rose-700 transition-colors"
                      >
                        Limpar
                      </button>
                    )}
                  </div>
                </div>

                {/* Identificação do candidato e situação cadastral atual */}
                <div className="px-4 py-2.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 truncate">
                      {candidatoSelecionado.nome}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate mt-0.5 tabular-nums">
                      CPF {candidatoSelecionado.cpfMascarado}
                      <span aria-hidden="true"> · </span>
                      {candidatoSelecionado.cargoNome}
                      <span aria-hidden="true"> · </span>
                      {STATUS_CANDIDATO_ROTULO[candidatoSelecionado.status] || candidatoSelecionado.status}
                    </p>
                  </div>
                  {(candidatoSelecionado.documentacaoOk ||
                    candidatoSelecionado.status === 'apto_posse' ||
                    candidatoSelecionado.status === 'empossado') && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 shrink-0">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {candidatoSelecionado.status === 'empossado'
                        ? 'Empossado · Doc OK'
                        : 'Doc OK · Apto p/ posse'}
                    </span>
                  )}
                </div>

                {/* Lista dos documentos escolhidos / impressos */}
                <div className="px-4 py-3">
                  {docsMarcadosCandidatoAtual.length === 0 ? (
                    <p className="text-xs text-slate-500 leading-relaxed">
                      Clique nos modelos em <strong>2. Modelo Oficial</strong> ou ao imprimir/baixar o
                      PDF para alistar automaticamente os documentos produzidos para este candidato e
                      confirmar <strong>Doc OK</strong> no cadastro.
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-100 max-h-40 overflow-y-auto -mx-1 px-1">
                      {docsMarcadosCandidatoAtual.map((idDoc) => {
                        const spec = CATALOGO_FORMULARIOS_PMRC.find((m) => m.id === idDoc);
                        const foiImpresso = docsImpressosCandidatoAtual.has(idDoc);
                        const ehAtivo = !usandoFormularioBlocos && formId === idDoc;
                        return (
                          <li
                            key={idDoc}
                            className="py-1.5 flex items-center justify-between gap-2 text-xs"
                          >
                            <button
                              type="button"
                              onClick={() => handleSelecionarFormularioOficial(idDoc, false)}
                              className="min-w-0 flex-1 text-left flex items-center gap-2 group"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              <span
                                className={`truncate ${
                                  ehAtivo
                                    ? 'font-semibold text-blue-950'
                                    : 'text-slate-800 group-hover:text-blue-900'
                                }`}
                              >
                                {spec?.tituloCurto || idDoc}
                              </span>
                            </button>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-[11px] text-slate-400 inline-flex items-center gap-1">
                                {foiImpresso && <Printer className="w-3 h-3 text-emerald-600" />}
                                {foiImpresso ? 'Impresso' : 'Selecionado'}
                              </span>
                              <button
                                type="button"
                                onClick={() => alternarDocumentoCandidato(idDoc)}
                                aria-label={`Remover ${spec?.tituloCurto || idDoc}`}
                                className="p-0.5 text-slate-400 hover:text-rose-600 rounded transition-colors"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>

                {/* Barra de ação final: imprimir selecionados em lote + gravar no cadastro / Apto para Posse */}
                <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={
                      imprimindoLoteDocs ||
                      salvandoDocOk ||
                      docsMarcadosCandidatoAtual.length === 0
                    }
                    onClick={() => void handleImprimirSelecionadosEmLote()}
                    title="Unifica todos os documentos marcados acima em um único PDF e abre a janela de impressão"
                    className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-45 rounded-lg inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    {imprimindoLoteDocs ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Printer className="w-3.5 h-3.5" />
                    )}
                    {imprimindoLoteDocs
                      ? 'Preparando lote...'
                      : `Imprimir Selecionados (${docsMarcadosCandidatoAtual.length})`}
                  </button>

                  <div className="flex flex-wrap items-center gap-2">
                    {candidatoSelecionado.status !== 'apto_posse' &&
                      candidatoSelecionado.status !== 'empossado' && (
                        <button
                          type="button"
                          disabled={
                            salvandoDocOk ||
                            imprimindoLoteDocs ||
                            docsMarcadosCandidatoAtual.length === 0
                          }
                          onClick={() => void handleConfirmarDocOkCandidato(false)}
                          title="Salva a lista de documentos já produzidos no cadastro sem alterar ainda o status para Apto para Posse"
                          className="px-3 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 disabled:opacity-45 rounded-lg transition-colors whitespace-nowrap"
                        >
                          Salvar lista parcial
                        </button>
                      )}

                    <button
                      type="button"
                      disabled={
                        salvandoDocOk ||
                        imprimindoLoteDocs ||
                        docsMarcadosCandidatoAtual.length === 0
                      }
                      onClick={() => void handleConfirmarDocOkCandidato(true)}
                      className="px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-45 rounded-lg inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      {salvandoDocOk ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      )}
                      {candidatoSelecionado.status === 'apto_posse' ||
                      candidatoSelecionado.status === 'empossado'
                        ? 'Atualizar Doc OK no Cadastro'
                        : 'Confirmar Doc OK — Apto para Posse'}
                    </button>
                  </div>
                </div>
              </div>
            )}

          {/* 3. Personalizar Campos Específicos do Documento + Atalho Editor Avançado */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => setMostrarCamposAvancados((v) => !v)}
              className="w-full px-4 py-3 bg-slate-50 hover:bg-slate-100/80 flex items-center justify-between text-left"
            >
              <span className="text-xs font-semibold text-slate-800 uppercase tracking-wide flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5 text-blue-900" />
                3. Personalizar Campos, Conteúdo &amp; Assinaturas
              </span>
              {mostrarCamposAvancados ? (
                <ChevronUp className="w-4 h-4 text-slate-500" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-500" />
              )}
            </button>

            <div className="p-4 space-y-3 border-t border-slate-100">
              {/* Faixa contextual de acesso ao Editor Avançado (sem perder o estilo atual) */}
              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900">
                    {usandoFormularioBlocos
                      ? `Formulário personalizado: ${blueprintAtivo.nomeModelo}`
                      : temVisualOverridesAtivos(visualOverrides)
                        ? 'Personalização ativa no formulário oficial'
                        : 'Editar conteúdo, estilo ou criar novo formulário'}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {usandoFormularioBlocos
                      ? 'Edite blocos, tabelas, variáveis vivas e salve na biblioteca da equipe.'
                      : 'Corrija trechos, cabeçalho, cores e cláusulas preservando 100% do layout atual.'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {!usandoFormularioBlocos && temVisualOverridesAtivos(visualOverrides) && (
                    <button
                      type="button"
                      onClick={() => {
                        setVisualOverrides(criarVisualOverridesPadrao());
                        onNotify('info', 'Padrão oficial restaurado.');
                      }}
                      className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Restaurar
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleAbrirEditorOficial}
                    className="px-2.5 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <PenLine className="w-3.5 h-3.5" />
                    Abrir Editor Avançado
                  </button>
                </div>
              </div>

              {/* Campos rápidos sempre visíveis conforme tipo do formulário */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Data de emissão
                  </label>
                  <input
                    type="date"
                    value={custom.dataEmissaoIso}
                    onChange={(e) => setCustom((p) => ({ ...p, dataEmissaoIso: e.target.value }))}
                    className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="flex items-center gap-1 text-[11px] font-medium text-slate-600 mb-1">
                    <span>Processo SEI (NUP)</span>
                    <HelpTooltip
                      title="Número Único de Protocolo (SEI)"
                      text="Informe o número do processo administrativo no SEI. Ele é inserido automaticamente no cabeçalho do PDF, no HTML SEI e no envio ao Docs PMRC."
                    />
                  </label>
                  <input
                    data-tip="campo-processo-sei"
                    value={custom.seiNup}
                    onChange={(e) => setCustom((p) => ({ ...p, seiNup: e.target.value }))}
                    placeholder="Ex: SEI-010001/..."
                    className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {specAtual.camposRelevantes.includes('secretaria') && (
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Secretaria Municipal de destino
                  </label>
                  <input
                    value={custom.secretariaDestino}
                    onChange={(e) => setCustom((p) => ({ ...p, secretariaDestino: e.target.value }))}
                    placeholder={candidatoSelecionado?.secretariaDestino || 'Ex: Secretaria Municipal de Educação'}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              )}

              {specAtual.camposRelevantes.includes('memorando') && (
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Nº Memorando / Ofício
                    </label>
                    <input
                      value={custom.numeroDocumento}
                      onChange={(e) => setCustom((p) => ({ ...p, numeroDocumento: e.target.value }))}
                      placeholder="Ex: 042"
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">Ano</label>
                    <input
                      type="number"
                      value={custom.anoDocumento}
                      onChange={(e) => setCustom((p) => ({ ...p, anoDocumento: Number(e.target.value) }))}
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              )}

              {specAtual.camposRelevantes.includes('comparecimento') && (
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Data comparecimento
                    </label>
                    <input
                      type="date"
                      value={custom.dataComparecimentoIso}
                      onChange={(e) =>
                        setCustom((p) => ({ ...p, dataComparecimentoIso: e.target.value }))
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Horário
                    </label>
                    <input
                      value={custom.horarioComparecimento}
                      onChange={(e) =>
                        setCustom((p) => ({ ...p, horarioComparecimento: e.target.value }))
                      }
                      placeholder="09:00"
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              )}

              {specAtual.camposRelevantes.includes('substituicao') && (
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <p className="text-[11px] font-semibold text-blue-900">
                    Dados do Processo e Substituição
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      value={custom.numeroProcessoAdm}
                      onChange={(e) => setCustom((p) => ({ ...p, numeroProcessoAdm: e.target.value }))}
                      placeholder="Nº Processo"
                      className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                    <input
                      value={custom.folhaProcessoAdm}
                      onChange={(e) => setCustom((p) => ({ ...p, folhaProcessoAdm: e.target.value }))}
                      placeholder="Fls."
                      className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                    <input
                      value={custom.prazoContratoTexto}
                      onChange={(e) => setCustom((p) => ({ ...p, prazoContratoTexto: e.target.value }))}
                      placeholder="Prazo (06 meses)"
                      className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      value={custom.substituidoNome}
                      onChange={(e) => setCustom((p) => ({ ...p, substituidoNome: e.target.value }))}
                      placeholder="Servidor(a) substituído(a)"
                      className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                    <input
                      value={custom.substituidoMatricula}
                      onChange={(e) =>
                        setCustom((p) => ({ ...p, substituidoMatricula: e.target.value }))
                      }
                      placeholder="Matrícula substituído"
                      className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                  <input
                    value={custom.substituidoMotivo}
                    onChange={(e) => setCustom((p) => ({ ...p, substituidoMotivo: e.target.value }))}
                    placeholder="Motivo / Licença"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              )}

              {specAtual.camposRelevantes.includes('comissao_afro') && (
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <p className="text-[11px] font-semibold text-blue-900">
                    Comissão de Heteroidentificação
                  </p>
                  <input
                    value={custom.comissaoPortaria}
                    onChange={(e) => setCustom((p) => ({ ...p, comissaoPortaria: e.target.value }))}
                    placeholder="Portaria nº 452/2019"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                  <input
                    value={custom.comissaoMembro1}
                    onChange={(e) => setCustom((p) => ({ ...p, comissaoMembro1: e.target.value }))}
                    placeholder="Membro 1 — Matrícula"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                  <input
                    value={custom.comissaoMembro2}
                    onChange={(e) => setCustom((p) => ({ ...p, comissaoMembro2: e.target.value }))}
                    placeholder="Membro 2 — Matrícula"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                  <input
                    value={custom.comissaoMembro3}
                    onChange={(e) => setCustom((p) => ({ ...p, comissaoMembro3: e.target.value }))}
                    placeholder="Membro 3 — Matrícula"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              )}

              {specAtual.camposRelevantes.includes('fopag_layout') && (
                <div className="space-y-2.5 pt-2 border-t border-slate-100">
                  <p className="text-[11px] font-semibold text-blue-900">
                    Layout e Textos do Memorando FoPag Estagiários
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setCustom((p) => ({ ...p, layoutMemoFopag: 'cartoes_oficiais' }))}
                      className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border text-left transition-colors ${
                        custom.layoutMemoFopag === 'cartoes_oficiais'
                          ? 'bg-blue-900 text-white border-blue-900'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      Cartões Oficiais (Retrato)
                    </button>
                    <button
                      type="button"
                      onClick={() => setCustom((p) => ({ ...p, layoutMemoFopag: 'tabela_paisagem' }))}
                      className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border text-left transition-colors ${
                        custom.layoutMemoFopag === 'tabela_paisagem'
                          ? 'bg-blue-900 text-white border-blue-900'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      Tabela Resumo (Paisagem)
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">
                        De (Remetente)
                      </label>
                      <input
                        value={custom.memoFopagDe}
                        onChange={(e) => setCustom((p) => ({ ...p, memoFopagDe: e.target.value }))}
                        placeholder="Departamento de Recursos Humanos"
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">
                        Para (Destinatário)
                      </label>
                      <input
                        value={custom.memoFopagPara}
                        onChange={(e) => setCustom((p) => ({ ...p, memoFopagPara: e.target.value }))}
                        placeholder="Departamento Pessoal"
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">
                      Assunto (vazio = automático da competência)
                    </label>
                    <input
                      value={custom.memoFopagAssunto}
                      onChange={(e) =>
                        setCustom((p) => ({ ...p, memoFopagAssunto: e.target.value }))
                      }
                      placeholder="Folha de Pagamento dos Estagiários..."
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">
                      Texto introdutório (vazio = padrão PMRC)
                    </label>
                    <textarea
                      rows={2}
                      value={custom.memoFopagIntroducao}
                      onChange={(e) =>
                        setCustom((p) => ({ ...p, memoFopagIntroducao: e.target.value }))
                      }
                      placeholder="Encaminho para o pagamento a frequência dos estagiários recebidos neste departamento na data presente."
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg resize-y"
                    />
                  </div>

                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-semibold text-slate-700 inline-flex items-center gap-1">
                        <UserCheck className="w-3 h-3 text-blue-900" />
                        Assinante do Memorando
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            const u = getCurrentUser();
                            if (!u?.nome?.trim()) return;
                            const padrao = criarCamposPadraoPmrc(configs);
                            const cargoLogado =
                              u.funcaoGratificada?.trim() ||
                              u.cargo?.trim() ||
                              (u.departamento?.trim()
                                ? `Responsável — ${u.departamento.trim()}`
                                : padrao.chefeRhCargo);
                            setCustom((p) => ({
                              ...p,
                              chefeRhNome: u.nome.trim(),
                              chefeRhCargo: cargoLogado,
                              chefeRhMatricula: u.matricula?.trim() || '',
                            }));
                          }}
                          className="px-2 py-0.5 text-[10px] font-semibold text-blue-900 bg-white hover:bg-blue-50 border border-blue-200 rounded"
                        >
                          Usar meus dados
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const padrao = criarCamposPadraoPmrc(configs);
                            setCustom((p) => ({
                              ...p,
                              chefeRhNome: padrao.chefeRhNome,
                              chefeRhCargo: padrao.chefeRhCargo,
                              chefeRhMatricula: padrao.chefeRhMatricula,
                            }));
                          }}
                          className="px-2 py-0.5 text-[10px] font-medium text-slate-600 bg-white hover:bg-slate-100 border border-slate-300 rounded"
                        >
                          Chefe DRH
                        </button>
                      </div>
                    </div>
                    <input
                      value={custom.chefeRhNome}
                      onChange={(e) => setCustom((p) => ({ ...p, chefeRhNome: e.target.value }))}
                      placeholder="Nome do assinante"
                      className="w-full px-2.5 py-1 text-xs bg-white border border-slate-300 rounded"
                    />
                    <div className="grid grid-cols-3 gap-1.5">
                      <input
                        value={custom.chefeRhCargo}
                        onChange={(e) => setCustom((p) => ({ ...p, chefeRhCargo: e.target.value }))}
                        placeholder="Cargo / Função"
                        className="col-span-2 px-2 py-1 text-xs bg-white border border-slate-300 rounded"
                      />
                      <input
                        value={custom.chefeRhMatricula}
                        onChange={(e) =>
                          setCustom((p) => ({ ...p, chefeRhMatricula: e.target.value }))
                        }
                        placeholder="Matrícula"
                        className="px-2 py-1 text-xs bg-white border border-slate-300 rounded font-mono"
                      />
                    </div>
                  </div>
                </div>
              )}

              {specAtual.camposRelevantes.includes('banco') && (
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <p className="text-[11px] font-semibold text-blue-900">
                    Dados Bancários &amp; Salário do Cargo
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">
                        Instituição Bancária
                      </label>
                      <input
                        value={custom.bancoNome}
                        onChange={(e) => setCustom((p) => ({ ...p, bancoNome: e.target.value }))}
                        placeholder="Banco do Brasil S/A"
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">
                        Salário do Cargo (vazio = automático)
                      </label>
                      <input
                        value={custom.valorSalarioTexto}
                        onChange={(e) =>
                          setCustom((p) => ({ ...p, valorSalarioTexto: e.target.value }))
                        }
                        placeholder={salarioSugeridoCandidato || 'Ex: R$ 3.709,31'}
                        className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">
                      Endereço da Agência
                    </label>
                    <input
                      value={custom.bancoEndereco}
                      onChange={(e) => setCustom((p) => ({ ...p, bancoEndereco: e.target.value }))}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              )}

              {specAtual.camposRelevantes.includes('conta_salario') && (
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <p className="text-[11px] font-semibold text-blue-900">
                    Dados da Solicitação de Conta-Salário
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Instituição Bancária</label>
                      <input
                        value={custom.bancoSalarioNome}
                        onChange={(e) => setCustom((p) => ({ ...p, bancoSalarioNome: e.target.value }))}
                        placeholder="Banco do Brasil"
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Agência</label>
                      <input
                        value={custom.bancoSalarioAgencia}
                        onChange={(e) => setCustom((p) => ({ ...p, bancoSalarioAgencia: e.target.value }))}
                        placeholder="2539-9"
                        className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">
                        {formId === 'solicitacao_abertura_conta_estagiario'
                          ? 'Valor Bolsa + VT (deixe vazio p/ automático)'
                          : 'Valor do Salário (deixe vazio p/ automático)'}
                      </label>
                      <input
                        value={custom.valorSalarioTexto}
                        onChange={(e) => setCustom((p) => ({ ...p, valorSalarioTexto: e.target.value }))}
                        placeholder={
                          formId === 'solicitacao_abertura_conta_estagiario'
                            ? formatarMoedaBRL((custom.cieeValorBolsa || 729.45) + (custom.cieeValorTransporte || 81.05))
                            : salarioSugeridoCandidato || 'Ex: R$ 3.709,31'
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Órgão Emissor RG</label>
                      <input
                        value={custom.orgaoExpedidorRg}
                        onChange={(e) => setCustom((p) => ({ ...p, orgaoExpedidorRg: e.target.value }))}
                        placeholder="DETRAN-RJ"
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Assinante (DRH)</label>
                      <input
                        value={custom.assinanteContaNome}
                        onChange={(e) => setCustom((p) => ({ ...p, assinanteContaNome: e.target.value }))}
                        placeholder="Letícia Germano Santos"
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Matrícula</label>
                      <input
                        value={custom.assinanteContaMatricula}
                        onChange={(e) => setCustom((p) => ({ ...p, assinanteContaMatricula: e.target.value }))}
                        placeholder="Mat. 21/791"
                        className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                </div>
              )}

              {specAtual.camposRelevantes.includes('estagio_carta') && (
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <p className="text-[11px] font-semibold text-blue-900">
                    Lotação, Vigência &amp; Carga Horária do Estágio
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Local / Setor (opcional)</label>
                      <input
                        value={custom.estagioLocalSetor}
                        onChange={(e) => setCustom((p) => ({ ...p, estagioLocalSetor: e.target.value }))}
                        placeholder="Usa o setor cadastrado"
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Carga Horária Semanal (h)</label>
                      <input
                        type="number"
                        min={10}
                        max={30}
                        value={custom.estagioCargaHorariaSemanal}
                        onChange={(e) =>
                          setCustom((p) => ({ ...p, estagioCargaHorariaSemanal: Number(e.target.value) || 20 }))
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">
                        Início do Contrato (override)
                      </label>
                      <input
                        type="date"
                        value={custom.estagioDataInicioIso}
                        onChange={(e) => setCustom((p) => ({ ...p, estagioDataInicioIso: e.target.value }))}
                        className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">
                        Término Previsto (override)
                      </label>
                      <input
                        type="date"
                        value={custom.estagioDataFimIso}
                        onChange={(e) => setCustom((p) => ({ ...p, estagioDataFimIso: e.target.value }))}
                        className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                </div>
              )}

              {specAtual.camposRelevantes.includes('ciee_vaga') && (
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <p className="text-[11px] font-semibold text-blue-900">
                    Parâmetros do Formulário CIEE (Abertura / Marcação)
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Nº Convênio</label>
                      <input
                        value={custom.cieeNumeroConvenio}
                        onChange={(e) => setCustom((p) => ({ ...p, cieeNumeroConvenio: e.target.value }))}
                        placeholder="Opcional"
                        className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Duração</label>
                      <select
                        value={custom.cieeDuracaoMeses}
                        onChange={(e) =>
                          setCustom((p) => ({ ...p, cieeDuracaoMeses: e.target.value as '6' | '12' }))
                        }
                        className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="12">12 meses</option>
                        <option value="6">6 meses</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Horário</label>
                      <select
                        value={custom.cieeTipoHorario}
                        onChange={(e) =>
                          setCustom((p) => ({ ...p, cieeTipoHorario: e.target.value as 'fixo' | 'flexivel' }))
                        }
                        className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="flexivel">Flexível (8h–17h)</option>
                        <option value="fixo">Fixo</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Bolsa-Auxílio (R$)</label>
                      <input
                        type="number"
                        step="0.01"
                        value={custom.cieeValorBolsa}
                        onChange={(e) =>
                          setCustom((p) => ({ ...p, cieeValorBolsa: Number(e.target.value) || 0 }))
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Auxílio-Transporte (R$)</label>
                      <input
                        type="number"
                        step="0.01"
                        value={custom.cieeValorTransporte}
                        onChange={(e) =>
                          setCustom((p) => ({ ...p, cieeValorTransporte: Number(e.target.value) || 0 }))
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">CPF Supervisor (imprescindível)</label>
                      <input
                        value={custom.cieeSupervisorCpf}
                        onChange={(e) => setCustom((p) => ({ ...p, cieeSupervisorCpf: e.target.value }))}
                        placeholder="000.000.000-00"
                        className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Previsão de Formatura</label>
                      <input
                        value={custom.cieePrevisaoFormatura}
                        onChange={(e) => setCustom((p) => ({ ...p, cieePrevisaoFormatura: e.target.value }))}
                        placeholder="Ex: 12/2028"
                        className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">
                      Atividades a desenvolver (mínimo 3 linhas)
                    </label>
                    <textarea
                      rows={3}
                      value={custom.cieeAtividades}
                      onChange={(e) => setCustom((p) => ({ ...p, cieeAtividades: e.target.value }))}
                      className="w-full p-2 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              )}

              {specAtual.camposRelevantes.includes('calendario_anual') && (
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <p className="text-[11px] font-semibold text-blue-900">
                    Personalização do Calendário Anual ({custom.anoCalendario})
                  </p>
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">
                      Divisão / Setor no cabeçalho
                    </label>
                    <input
                      value={custom.calendarioSetorCabecalho}
                      onChange={(e) =>
                        setCustom((p) => ({ ...p, calendarioSetorCabecalho: e.target.value }))
                      }
                      placeholder="Divisão de Treinamento e Desenvolvimento de Recursos Humanos"
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">
                      Texto do quadro &ldquo;Principais Eventos Municipais *&rdquo; (deixe vazio p/ texto padrão de {custom.anoCalendario})
                    </label>
                    <textarea
                      rows={4}
                      value={custom.calendarioEventosTexto}
                      onChange={(e) =>
                        setCustom((p) => ({ ...p, calendarioEventosTexto: e.target.value }))
                      }
                      placeholder={obterTextoEventosPadraoCalendario(custom.anoCalendario)}
                      className="w-full p-2 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              )}

              {/* Campos expandidos opcionais (Assinantes, Portarias, Banco, RG/NIS) */}
              {mostrarCamposAvancados && (
                <div className="space-y-2.5 pt-3 border-t border-slate-200">
                  <p className="text-[11px] font-semibold text-slate-700 uppercase">
                    Assinantes, Portarias &amp; Dados Complementares
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Órgão Exp. RG</label>
                      <input
                        value={custom.orgaoExpedidorRg}
                        onChange={(e) => setCustom((p) => ({ ...p, orgaoExpedidorRg: e.target.value }))}
                        className="w-full px-2 py-1 text-xs border border-slate-300 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">NIS / PIS-PASEP</label>
                      <input
                        value={custom.nisPisPasep}
                        onChange={(e) => setCustom((p) => ({ ...p, nisPisPasep: e.target.value }))}
                        className="w-full px-2 py-1 text-xs border border-slate-300 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Chefe DRH</label>
                      <input
                        value={custom.chefeRhNome}
                        onChange={(e) => setCustom((p) => ({ ...p, chefeRhNome: e.target.value }))}
                        className="w-full px-2 py-1 text-xs border border-slate-300 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Prefeito Municipal</label>
                      <input
                        value={custom.prefeitoNome}
                        onChange={(e) => setCustom((p) => ({ ...p, prefeitoNome: e.target.value }))}
                        className="w-full px-2 py-1 text-xs border border-slate-300 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Decreto Homolog.</label>
                      <input
                        value={custom.decretoHomologacao}
                        onChange={(e) =>
                          setCustom((p) => ({ ...p, decretoHomologacao: e.target.value }))
                        }
                        className="w-full px-2 py-1 text-xs border border-slate-300 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Portaria Prazo</label>
                      <input
                        value={custom.portariaPrazo}
                        onChange={(e) => setCustom((p) => ({ ...p, portariaPrazo: e.target.value }))}
                        className="w-full px-2 py-1 text-xs border border-slate-300 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Banco (Abertura)</label>
                      <input
                        value={custom.bancoNome}
                        onChange={(e) => setCustom((p) => ({ ...p, bancoNome: e.target.value }))}
                        className="w-full px-2 py-1 text-xs border border-slate-300 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Portaria Exames</label>
                      <input
                        value={custom.portariaExames}
                        onChange={(e) => setCustom((p) => ({ ...p, portariaExames: e.target.value }))}
                        className="w-full px-2 py-1 text-xs border border-slate-300 rounded"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
            </>
          )}
        </div>

        {/* COLUNA DIREITA — VISUALIZADOR DE PDF LIVE NA TELA */}
        <div className={editorAberto ? 'xl:col-span-6 xl:sticky xl:top-4' : 'xl:col-span-7 xl:sticky xl:top-4'}>
          <PdfOnScreenViewer
            blob={docAtual?.blob ?? null}
            nomeArquivo={docAtual?.nomeArquivo ?? 'documento_pmrc.pdf'}
            titulo={docAtual?.titulo ?? specAtual.titulo}
            subtitulo={docAtual?.subtitulo ?? specAtual.descricao}
            loading={gerandoPdf}
            onCopiarSei={() => void handleCopiarSeiAtual()}
            onImprimir={() => handleRegistrarAcaoImpressaoOuDownload('impressao')}
            onBaixarPdf={() => handleRegistrarAcaoImpressaoOuDownload('download')}
            onSalvarCentral={() => void handleSalvarNaCentral()}
            salvandoCentral={salvandoCentral}
            onEnviarDocsPmrc={handleEnviarAtualDocsPmrc}
            onExportarPacoteJson={() => void handleExportarAtualPacoteJson()}
            exportandoPacoteJson={exportandoJson}
            protocoloDocsPmrc={protocoloDocsPmrcAtual}
            onToggleExpand={() => setModalExpandido(true)}
            expanded={false}
          />
          {docAtual && (
            <div className="mt-2 px-1 flex items-center justify-between text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1">
                <FileText className="w-3.5 h-3.5 text-blue-900" />
                Arquivo: <span className="font-mono text-slate-700">{docAtual.nomeArquivo}</span>
              </span>
              <span>Atualização instantânea na tela conforme seleção</span>
            </div>
          )}
        </div>
      </div>

      {/* Modal Fullscreen do Visualizador */}
      <PdfPreviewModal
        aberto={modalExpandido}
        blob={docAtual?.blob ?? null}
        nomeArquivo={docAtual?.nomeArquivo ?? 'documento_pmrc.pdf'}
        titulo={docAtual?.titulo ?? specAtual.titulo}
        subtitulo={docAtual?.subtitulo}
        onCopiarSei={() => void handleCopiarSeiAtual()}
        onImprimir={() => handleRegistrarAcaoImpressaoOuDownload('impressao')}
        onBaixarPdf={() => handleRegistrarAcaoImpressaoOuDownload('download')}
        onEnviarDocsPmrc={handleEnviarAtualDocsPmrc}
        onExportarPacoteJson={() => void handleExportarAtualPacoteJson()}
        protocoloDocsPmrc={protocoloDocsPmrcAtual}
        onClose={() => setModalExpandido(false)}
      />
    </div>
  );
}
