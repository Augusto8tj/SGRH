import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileJson,
  FileText,
  FolderPlus,
  Loader2,
  Lock,
  Plus,
  Search,
  Send,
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
  criarOuAbrirFolhaEstagio,
  finalizarFolhaEstagio,
  listarConfiguracoesRH,
  listarContratosEstagiario,
  listarEstagiarios,
  listarFolhasEstagio,
  listarLancamentosFolha,
  listarTutores,
  registrarAuditoriaLGPD,
  salvarContratoEstagioERecalcular,
  salvarEstagiario,
  salvarLancamentoFolhaEstagio,
  salvarTutor,
} from '../services/rhRepository.ts';
import {
  calcularLancamentoEstagio,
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
import { DocsPmrcBridgeModal } from '../components/DocsPmrcBridgeModal.tsx';
import {
  exportarPacoteOfflinePmrcJson,
  montarPayloadInicialPmrc,
  type PmrcBridgeDraftInput,
} from '../services/docsPmrcBridge.ts';

interface EstagiosPageProps {
  perfil: UsuarioPerfil;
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
  pcd: false,
  email: '',
  telefone: '',
  endereco: '',
  curso: '',
  instituicaoEnsino: '',
  nivel: 'superior' as NivelEstagio,
  secretaria: '',
  setor: '',
  tutorId: '',
  tipoRemuneracao: 'remunerado' as RegimeRemuneracaoEstagio,
  status: 'ativo' as StatusEstagiario,
  mesesAcumuladosCnpj: 0,
  seiNup: '',
  observacoes: '',
};

const EMPTY_TUTOR = {
  nome: '',
  matricula: '',
  cargo: '',
  formacao: '',
  registroConselho: '',
  secretaria: '',
  email: '',
  telefone: '',
  ativo: true,
};

export function EstagiosPage({ perfil, onNotify, onContextSummary }: EstagiosPageProps) {
  const [subtab, setSubtab] = useState<'estagiarios' | 'folha' | 'tutores'>('estagiarios');
  const [loading, setLoading] = useState(true);

  const [estagiarios, setEstagiarios] = useState<Estagiario[]>([]);
  const [tutores, setTutores] = useState<TutorEstagio[]>([]);
  const [folhas, setFolhas] = useState<FolhaEstagio[]>([]);
  const [configs, setConfigs] = useState<Record<string, ConfiguracaoRH>>({});

  // Filtros Estagiários
  const [busca, setBusca] = useState('');
  const [filtroStatus, setFiltroStatus] = useState<'todos' | StatusEstagiario>('todos');
  const [cpfsRevelados, setCpfsRevelados] = useState<Record<string, boolean>>({});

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
  const [confirmandoFinalizar, setConfirmandoFinalizar] = useState(false);
  const [finalizandoFolha, setFinalizandoFolha] = useState(false);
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

  async function carregarTudo() {
    setLoading(true);
    try {
      const [estList, tutList, folList, cfgMap] = await Promise.all([
        listarEstagiarios(),
        listarTutores(),
        listarFolhasEstagio(),
        listarConfiguracoesRH(),
      ]);
      setEstagiarios(estList);
      setTutores(tutList);
      setFolhas(folList);
      setConfigs(cfgMap);

      const firstFolhaId = folhaSelecionadaId || folList[0]?.id || '';
      if (firstFolhaId && firstFolhaId !== folhaSelecionadaId) {
        setFolhaSelecionadaId(firstFolhaId);
      }

      const ativos = estList.filter((e) => e.status === 'ativo').length;
      const alertas = estList.filter((e) => {
        const check = verificarTeto24Meses(e.mesesAcumuladosCnpj, e.pcd);
        return e.status === 'ativo' && (check.nivel === 'atencao' || check.nivel === 'excedido');
      }).length;
      onContextSummary(
        `Módulo Estágios (CIEE): ${estList.length} estagiários (${ativos} ativos), ${alertas} em atenção/excedido no teto de 24 meses, ${tutList.length} tutores e ${folList.length} folhas mensais.`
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

  const estagiariosFiltrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return estagiarios.filter((e) => {
      if (filtroStatus !== 'todos' && e.status !== filtroStatus) return false;
      if (!q) return true;
      return (
        e.nome.toLowerCase().includes(q) ||
        e.secretaria.toLowerCase().includes(q) ||
        (e.curso || '').toLowerCase().includes(q) ||
        (e.tutorNome || '').toLowerCase().includes(q)
      );
    });
  }, [estagiarios, busca, filtroStatus]);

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
      pcd: est.pcd,
      email: est.email || '',
      telefone: est.telefone || '',
      endereco: est.endereco || '',
      curso: est.curso || '',
      instituicaoEnsino: est.instituicaoEnsino || '',
      nivel: est.nivel,
      secretaria: est.secretaria,
      setor: est.setor || '',
      tutorId: est.tutorId || '',
      tipoRemuneracao: est.tipoRemuneracao,
      status: est.status,
      mesesAcumuladosCnpj: est.mesesAcumuladosCnpj,
      seiNup: est.seiNup || '',
      observacoes: est.observacoes || '',
    });
    setModalEstAberto(true);
  }

  async function handleSalvarEstagiario(e: React.FormEvent) {
    e.preventDefault();
    setSalvandoEst(true);
    try {
      const tutorObj = tutores.find((t) => t.id === formEst.tutorId);
      await salvarEstagiario(
        {
          nome: formEst.nome,
          cpf: formEst.cpf,
          rg: formEst.rg || undefined,
          dataNascimento: formEst.dataNascimento || undefined,
          pcd: formEst.pcd,
          email: formEst.email || undefined,
          telefone: formEst.telefone || undefined,
          endereco: formEst.endereco || undefined,
          curso: formEst.curso || undefined,
          instituicaoEnsino: formEst.instituicaoEnsino || undefined,
          nivel: formEst.nivel,
          secretaria: formEst.secretaria,
          setor: formEst.setor || undefined,
          tutorId: tutorObj?.id,
          tutorNome: tutorObj?.nome,
          tipoRemuneracao: formEst.tipoRemuneracao,
          status: formEst.status,
          mesesAcumuladosCnpj: Number(formEst.mesesAcumuladosCnpj) || 0,
          seiNup: formEst.seiNup || undefined,
          observacoes: formEst.observacoes || undefined,
        },
        editEstId
      );
      setModalEstAberto(false);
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

  async function abrirModalContratos(est: Estagiario) {
    if (!est.id) return;
    setEstContratosAlvo(est);
    setLoadingContratos(true);
    const hoje = hojeISO();
    const fimUmAno = `${Number(hoje.slice(0, 4)) + 1}${hoje.slice(4)}`;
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
    try {
      const lista = await listarContratosEstagiario(est.id);
      setContratosLista(lista);
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao listar contratos.');
    } finally {
      setLoadingContratos(false);
    }
  }

  async function handleAdicionarContrato(e: React.FormEvent) {
    e.preventDefault();
    if (!estContratosAlvo?.id) return;
    setSalvandoContrato(true);
    try {
      const { mesesAcumulados } = await salvarContratoEstagioERecalcular(estContratosAlvo.id, {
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
      });
      const lista = await listarContratosEstagiario(estContratosAlvo.id);
      setContratosLista(lista);
      setEstContratosAlvo({ ...estContratosAlvo, mesesAcumuladosCnpj: mesesAcumulados });
      setFormContrato((prev) => ({ ...prev, numeroContrato: '' }));
      onNotify(
        'sucesso',
        `Contrato registrado. Tempo acumulado atualizado para ${mesesAcumulados} meses no CNPJ.`
      );
      await carregarTudo();
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao salvar contrato.');
    } finally {
      setSalvandoContrato(false);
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
          matricula: ativo?.numeroContrato || '',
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

  function abrirModalNovoLancamento(lanc?: LancamentoFolhaEstagio) {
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
      const primeiroAtivo = estagiarios.find(
        (e) => e.status === 'ativo' && e.tipoRemuneracao === 'remunerado'
      );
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

  async function handleFinalizarFolha() {
    if (!folhaAtual?.id) return;
    setFinalizandoFolha(true);
    try {
      await finalizarFolhaEstagio(folhaAtual.id, folhaAtual.seiNup);
      setConfirmandoFinalizar(false);
      await carregarTudo();
      onNotify('sucesso', `Folha ${folhaAtual.competencia} finalizada e travada para edição.`);
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao finalizar folha.');
    } finally {
      setFinalizandoFolha(false);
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

  async function handleFolhaEstagioDocsPmrc(somenteExportarJson = false) {
    if (!folhaAtual) return;
    setPreparandoPmrcKey('folha');
    try {
      const compExtenso = `${nomeMesPTBR(folhaAtual.mes)} de ${folhaAtual.ano}`;
      const custoGlobal = totaisFolhaAtual.totalLiquido + totaisFolhaAtual.totalTaxaCiee;
      const corpo = [
        `MEMORANDO — FOLHA DE PAGAMENTO DE ESTAGIÁRIOS (${folhaAtual.competencia})`,
        '',
        `Encaminhamos a Folha de Pagamento de Estagiários referente à competência ${compExtenso}, contemplando ${totaisFolhaAtual.totalEstagiarios} estagiário(s) incluído(s) em folha (${totaisFolhaAtual.totalForaDaFolha} marcado(s) fora da folha).`,
        '',
        `Total Líquido (Bolsa + Transporte + Recesso): ${formatarMoedaBRL(totaisFolhaAtual.totalLiquido)}`,
        `Taxa Administrativa CIEE: ${formatarMoedaBRL(totaisFolhaAtual.totalTaxaCiee)}`,
        `Valor Global do Empenho: ${formatarMoedaBRL(custoGlobal)}`,
        `Regra aplicada: ${FORMULA_LABELS[folhaAtual.formulaRegra]}`,
        folhaAtual.seiNup ? `Processo SEI: ${folhaAtual.seiNup}` : '',
        '',
        formatarDataExtensoPTBR(),
      ]
        .filter(Boolean)
        .join('\n');

      const blob = await gerarPdfTextoOficial({
        titulo: `MEMORANDO — FOLHA DE ESTAGIÁRIOS (${folhaAtual.competencia})`,
        subtitulo: `Competência: ${compExtenso} • SEI: ${folhaAtual.seiNup || 'A informar'}`,
        corpo,
        config: {
          orgaoNome: configs.institucional_prefeitura?.orgaoNome,
          cnpj: configs.institucional_prefeitura?.cnpj,
          enderecoInstitucional: configs.institucional_prefeitura?.enderecoInstitucional,
        },
      });

      const draft: PmrcBridgeDraftInput = {
        idExterno: `SGRH-FOPAG-EST-${folhaAtual.id || folhaAtual.competencia}`,
        numeroExterno: folhaAtual.competencia,
        titulo: `Memorando Folha de Pagamento de Estagiários — ${folhaAtual.competencia}`,
        assunto: `Folha de Pagamento de Estagiários CIEE (${compExtenso})`,
        processoSei: folhaAtual.seiNup || '',
        secretaria: 'Secretaria Municipal de Administração',
        categoriaOrigem: 'CONCESSAO_BENEFICIO_RH',
        tipoDocumentoSugerido: 'MEMORANDO',
        servidorAlvo: {
          nome: `${totaisFolhaAtual.totalEstagiarios} Estagiário(s) na competência ${folhaAtual.competencia}`,
          matricula: '',
          cargo: 'Estagiários (CIEE)',
        },
        dataDocumento: hojeISO(),
        conteudoTexto: corpo,
        dadosEstruturados: {
          tipoMovimentacao: 'Fechamento de Folha de Pagamento de Estagiários',
          vigenciaInicio: `01/${String(folhaAtual.mes).padStart(2, '0')}/${folhaAtual.ano}`,
          vigenciaFim: '',
          lotacao: 'Prefeitura Municipal de Rio Claro (Multissecretarias)',
          vinculo: 'Estagiário CIEE (Lei 11.788/2008)',
          baseLegal: 'Lei Federal nº 11.788/2008 e Contrato Administrativo CIEE',
          totalEstagiarios: totaisFolhaAtual.totalEstagiarios,
          totalLiquido: totaisFolhaAtual.totalLiquido,
          totalTaxaCiee: totaisFolhaAtual.totalTaxaCiee,
        },
        pdfNomeArquivo: `Memorando_FoPag_Estagiarios_${folhaAtual.competencia}.pdf`,
        pdfBlob: blob,
      };

      if (somenteExportarJson) {
        const res = await exportarPacoteOfflinePmrcJson(
          montarPayloadInicialPmrc(draft),
          draft.pdfBlob
        );
        onNotify('sucesso', `Pacote offline ${res.nomeArquivo} baixado (PMRC_BRIDGE_V1).`);
      } else {
        setPmrcDraft(draft);
      }
    } catch (err) {
      onNotify(
        'erro',
        err instanceof Error ? err.message : 'Erro ao preparar Memorando da Folha para o Docs PMRC.'
      );
    } finally {
      setPreparandoPmrcKey(null);
    }
  }

  async function handleSalvarTutor(e: React.FormEvent) {
    e.preventDefault();
    setSalvandoTutor(true);
    try {
      await salvarTutor(
        {
          nome: formTutor.nome,
          matricula: formTutor.matricula || undefined,
          cargo: formTutor.cargo || undefined,
          formacao: formTutor.formacao || undefined,
          registroConselho: formTutor.registroConselho || undefined,
          secretaria: formTutor.secretaria,
          email: formTutor.email || undefined,
          telefone: formTutor.telefone || undefined,
          ativo: formTutor.ativo,
        },
        editTutorId
      );
      setModalTutorAberto(false);
      onNotify('sucesso', editTutorId ? 'Tutor atualizado.' : 'Tutor cadastrado com sucesso.');
      await carregarTudo();
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao salvar tutor.');
    } finally {
      setSalvandoTutor(false);
    }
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
          <h2 className="text-xl font-bold text-slate-900">Estágios (CIEE) e Folha de Pagamento</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Controle legal do teto de {tetoMesesCnpj} meses por CNPJ (Lei 11.788/2008), recesso
            remunerado e pacote de 4 PDFs do Portal da Transparência.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1 self-start">
          {(
            [
              { id: 'estagiarios', label: `Estagiários (${estagiarios.length})` },
              { id: 'folha', label: `Folha Mensal (${folhas.length})` },
              { id: 'tutores', label: `Tutores (${tutores.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubtab(t.id)}
              className={`px-3.5 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                subtab === t.id
                  ? 'bg-blue-900 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* ABA 1: ESTAGIÁRIOS & CONTRATOS */}
      {subtab === 'estagiarios' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-1 flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Buscar por nome, secretaria, curso ou tutor..."
                  className="w-full min-h-[40px] pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                />
              </div>
              <select
                value={filtroStatus}
                onChange={(e) => setFiltroStatus(e.target.value as 'todos' | StatusEstagiario)}
                aria-label="Filtrar por situação"
                className="min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-700"
              >
                <option value="todos">Todas as situações</option>
                <option value="ativo">Ativos</option>
                <option value="desligado">Desligados</option>
                <option value="suspenso">Suspensos</option>
              </select>
            </div>

            <button
              type="button"
              onClick={abrirModalNovoEstagiario}
              className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Novo Estagiário
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                  <th className="py-3 px-4">Estagiário / Curso</th>
                  <th className="py-3 px-4">CPF (LGPD)</th>
                  <th className="py-3 px-4">Secretaria / Tutor</th>
                  <th className="py-3 px-4">Teto 24m CNPJ</th>
                  <th className="py-3 px-4">Situação</th>
                  <th className="py-3 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {estagiariosFiltrados.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-slate-500">
                      Nenhum estagiário encontrado. Clique em &ldquo;Novo Estagiário&rdquo; ou use o
                      Importador de Planilhas.
                    </td>
                  </tr>
                ) : (
                  estagiariosFiltrados.map((est) => {
                    const teto = verificarTeto24Meses(
                      est.mesesAcumuladosCnpj,
                      est.pcd,
                      tetoMesesCnpj
                    );
                    const revelado = Boolean(est.id && cpfsRevelados[est.id]);
                    return (
                      <tr key={est.id} className="hover:bg-slate-50/70">
                        <td className="py-3.5 px-4">
                          <p className="font-semibold text-slate-900">{est.nome}</p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {NIVEL_LABELS[est.nivel]}
                            {est.curso ? ` · ${est.curso}` : ''}
                            {est.pcd ? ' · PcD' : ''}
                          </p>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="inline-flex items-center gap-2 font-mono text-xs text-slate-700 tabular-nums">
                            <span>
                              {revelado
                                ? formatarCPF(est.cpf)
                                : est.cpfMascarado || mascararCPF(est.cpf)}
                            </span>
                            <button
                              type="button"
                              onClick={() => void alternarRevelarCpf(est)}
                              aria-label={revelado ? 'Ocultar CPF' : 'Revelar CPF completo'}
                              className="p-1 text-slate-400 hover:text-blue-900 rounded"
                            >
                              {revelado ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <p className="text-slate-900">{est.secretaria}</p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {est.tutorNome ? `Tutor: ${est.tutorNome}` : 'Sem tutor vinculado'} ·{' '}
                            {est.tipoRemuneracao === 'remunerado' ? 'Remunerado' : 'Obrigatório'}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 tabular-nums">
                          <p
                            className={`text-xs font-semibold ${
                              teto.nivel === 'excedido'
                                ? 'text-red-700'
                                : teto.nivel === 'atencao'
                                  ? 'text-amber-700'
                                  : teto.nivel === 'isento_pcd'
                                    ? 'text-blue-900'
                                    : 'text-emerald-700'
                            }`}
                          >
                            {est.mesesAcumuladosCnpj}m / {teto.nivel === 'isento_pcd' ? 'Isento PcD' : `${tetoMesesCnpj}m`}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {teto.nivel === 'excedido'
                              ? 'Limite excedido'
                              : teto.nivel === 'atencao'
                                ? `Restam ${teto.mesesRestantes}m`
                                : teto.nivel === 'isento_pcd'
                                  ? 'Art. 11 Lei 11.788'
                                  : 'Regular'}
                          </p>
                        </td>
                        <td className="py-3.5 px-4">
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
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void abrirModalContratos(est)}
                              className="px-2.5 py-1.5 text-xs font-medium text-blue-900 hover:bg-blue-50 border border-slate-200 rounded-md whitespace-nowrap"
                            >
                              Contratos
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleCartaApresentacaoPdf(est)}
                              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 border border-slate-200 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              Carta PDF
                            </button>
                            <button
                              type="button"
                              disabled={preparandoPmrcKey === `carta-${est.id || est.nome}`}
                              onClick={() => void handleCartaApresentacaoDocsPmrc(est)}
                              className="px-2.5 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-50 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              {preparandoPmrcKey === `carta-${est.id || est.nome}` ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Send className="w-3.5 h-3.5" />
                              )}
                              Docs PMRC
                            </button>
                            <button
                              type="button"
                              onClick={() => abrirModalEditarEstagiario(est)}
                              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 border border-slate-200 rounded-md whitespace-nowrap"
                            >
                              Editar
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ABA 2: FOLHA DE PAGAMENTO & PORTAL DA TRANSPARÊNCIA */}
      {subtab === 'folha' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <label className="text-sm font-medium text-slate-700" htmlFor="select-folha">
                Competência:
              </label>
              <select
                id="select-folha"
                value={folhaSelecionadaId}
                onChange={(e) => {
                  setFolhaSelecionadaId(e.target.value);
                  setConfirmandoFinalizar(false);
                }}
                className="min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 font-medium"
              >
                {folhas.length === 0 && <option value="">Nenhuma folha aberta</option>}
                {folhas.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.competencia} ({nomeMesPTBR(f.mes)}/{f.ano}) —{' '}
                    {f.status === 'finalizada' ? 'Finalizada' : 'Aberta'}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setModalNovaFolhaAberto(true)}
                className="min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg whitespace-nowrap"
              >
                <FolderPlus className="w-4 h-4" />
                Abrir Competência
              </button>
            </div>

            {folhaAtual && (
              <div className="flex flex-wrap items-center gap-2.5">
                {!folhaTravada && (
                  <button
                    type="button"
                    onClick={() => abrirModalNovoLancamento()}
                    className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4" />
                    Lançar Estagiário
                  </button>
                )}

                {folhaAtual.status !== 'finalizada' && !confirmandoFinalizar && (
                  <button
                    type="button"
                    onClick={() => setConfirmandoFinalizar(true)}
                    className="min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg whitespace-nowrap"
                  >
                    <Lock className="w-4 h-4" />
                    Finalizar Folha
                  </button>
                )}

                {confirmandoFinalizar && (
                  <div className="inline-flex items-center gap-2 bg-amber-50 border border-amber-300 rounded-lg px-3 py-1.5">
                    <span className="text-xs font-medium text-amber-900">Travar folha?</span>
                    <button
                      type="button"
                      disabled={finalizandoFolha}
                      onClick={() => void handleFinalizarFolha()}
                      className="px-2.5 py-1 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded"
                    >
                      {finalizandoFolha ? 'Gravando...' : 'Confirmar'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmandoFinalizar(false)}
                      className="px-2 py-1 text-xs text-slate-600 hover:text-slate-900"
                    >
                      Cancelar
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  disabled={exportandoZip}
                  onClick={() => void handleExportarTransparenciaZip()}
                  className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg whitespace-nowrap"
                >
                  {exportandoZip ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  Exportar 4 PDFs Transparência (.zip)
                </button>

                <button
                  type="button"
                  disabled={preparandoPmrcKey === 'folha'}
                  onClick={() => void handleFolhaEstagioDocsPmrc(false)}
                  className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-50 rounded-lg whitespace-nowrap"
                >
                  {preparandoPmrcKey === 'folha' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  Enviar ao Docs PMRC
                </button>

                <button
                  type="button"
                  disabled={preparandoPmrcKey === 'folha'}
                  onClick={() => void handleFolhaEstagioDocsPmrc(true)}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 disabled:opacity-50 rounded-lg whitespace-nowrap"
                >
                  <FileJson className="w-4 h-4 text-slate-600" />
                  Exportar (.pmrc.json)
                </button>
              </div>
            )}
          </div>

          {folhaAtual ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs font-medium text-slate-500">Estagiários na Folha</p>
                  <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                    {totaisFolhaAtual.totalEstagiarios}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    {totaisFolhaAtual.totalForaDaFolha} marcado(s) fora da folha
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs font-medium text-slate-500">Total Líquido (Bolsa + Transp. + Recesso)</p>
                  <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                    {formatarMoedaBRL(totaisFolhaAtual.totalLiquido)}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Regra: {folhaAtual.formulaRegra === 'reformulada_recesso' ? 'Reformulada c/ Recesso' : 'Legada'}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs font-medium text-slate-500">Taxa Administrativa CIEE</p>
                  <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                    {formatarMoedaBRL(totaisFolhaAtual.totalTaxaCiee)}
                  </p>
                  <p className="text-xs text-slate-500 mt-1 tabular-nums">
                    Unitário: {formatarMoedaBRL(folhaAtual.valorTaxaCieePadrao)}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs font-medium text-slate-500">Custo Total do Empenho</p>
                  <p className="text-2xl font-bold text-blue-900 mt-1 tabular-nums">
                    {formatarMoedaBRL(totaisFolhaAtual.custoTotalMunicipio)}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Status:{' '}
                    <span
                      className={
                        folhaAtual.status === 'finalizada'
                          ? 'text-emerald-700 font-semibold'
                          : 'text-amber-700 font-semibold'
                      }
                    >
                      {folhaAtual.status === 'finalizada' ? 'Finalizada (Travada)' : 'Aberta'}
                    </span>
                  </p>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                  <p className="text-sm font-semibold text-slate-900">
                    Lançamentos da Competência {folhaAtual.competencia}
                  </p>
                  <p className="text-xs text-slate-500">
                    {FORMULA_LABELS[folhaAtual.formulaRegra]}
                  </p>
                </div>
                <div className="overflow-x-auto">
                  {loadingLancamentos ? (
                    <div className="py-12 flex items-center justify-center gap-2 text-slate-500 text-sm">
                      <Loader2 className="w-4 h-4 animate-spin text-blue-900" />
                      Carregando lançamentos...
                    </div>
                  ) : (
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                          <th className="py-3 px-4">Estagiário / Secretaria</th>
                          <th className="py-3 px-4">CPF (LGPD)</th>
                          <th className="py-3 px-4 text-right">Dias / Faltas / Recesso</th>
                          <th className="py-3 px-4 text-right">Líquido</th>
                          <th className="py-3 px-4 text-right">Taxa CIEE</th>
                          <th className="py-3 px-4">Situação</th>
                          <th className="py-3 px-4 text-right">Ação</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 text-sm">
                        {lancamentos.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="py-10 text-center text-slate-500">
                              Nenhum lançamento nesta competência. Clique em &ldquo;Lançar
                              Estagiário&rdquo; para iniciar o fechamento mensal.
                            </td>
                          </tr>
                        ) : (
                          lancamentos.map((l) => (
                            <tr key={l.id} className="hover:bg-slate-50/70">
                              <td className="py-3 px-4">
                                <p className="font-semibold text-slate-900">{l.estagiarioNome}</p>
                                <p className="text-xs text-slate-500">
                                  {l.secretaria}
                                  {l.numeroContrato ? ` · Contrato ${l.numeroContrato}` : ''}
                                </p>
                              </td>
                              <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums">
                                {l.estagiarioCpfMascarado}
                              </td>
                              <td className="py-3 px-4 text-right tabular-nums text-xs text-slate-700">
                                {l.diasTrabalhados}d · {l.faltas}f · {l.diasRecessoRemunerado}r
                              </td>
                              <td className="py-3 px-4 text-right font-semibold text-slate-900 tabular-nums">
                                {formatarMoedaBRL(l.valorLiquido)}
                              </td>
                              <td className="py-3 px-4 text-right text-slate-700 tabular-nums">
                                {formatarMoedaBRL(l.taxaCiee)}
                              </td>
                              <td className="py-3 px-4 text-xs">
                                {l.foraDaFolha ? (
                                  <span className="text-amber-700 font-medium">Fora da Folha</span>
                                ) : l.conferido ? (
                                  <span className="text-emerald-700 font-medium inline-flex items-center gap-1">
                                    <CheckCircle2 className="w-3.5 h-3.5" /> Conferido
                                  </span>
                                ) : (
                                  <span className="text-slate-500">Pendente conferência</span>
                                )}
                              </td>
                              <td className="py-3 px-4 text-right">
                                <button
                                  type="button"
                                  disabled={folhaTravada}
                                  onClick={() => abrirModalNovoLancamento(l)}
                                  className="px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 border border-slate-200 rounded-md"
                                >
                                  Editar
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
              <p className="text-sm text-slate-600 mb-4">
                Nenhuma competência de folha de estágio cadastrada ainda.
              </p>
              <button
                type="button"
                onClick={() => setModalNovaFolhaAberto(true)}
                className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
              >
                <FolderPlus className="w-4 h-4" />
                Abrir Primeira Competência
              </button>
            </div>
          )}
        </div>
      )}

      {/* ABA 3: TUTORES */}
      {subtab === 'tutores' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Supervisores / Tutores de Estágio</h3>
              <p className="text-xs text-slate-500">
                Servidores com formação ou experiência na área do curso (Art. 9º, III, Lei 11.788/2008).
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditTutorId(undefined);
                setFormTutor(EMPTY_TUTOR);
                setModalTutorAberto(true);
              }}
              className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg whitespace-nowrap"
            >
              <UserPlus className="w-4 h-4" />
              Novo Tutor
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                  <th className="py-3 px-4">Nome / Matrícula</th>
                  <th className="py-3 px-4">Secretaria / Cargo</th>
                  <th className="py-3 px-4">Formação / Conselho</th>
                  <th className="py-3 px-4">Contato</th>
                  <th className="py-3 px-4 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {tutores.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-500">
                      Nenhum tutor cadastrado ainda.
                    </td>
                  </tr>
                ) : (
                  tutores.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50/70">
                      <td className="py-3.5 px-4">
                        <p className="font-semibold text-slate-900">{t.nome}</p>
                        <p className="text-xs text-slate-500">
                          {t.matricula ? `Matrícula ${t.matricula}` : 'Sem matrícula'} ·{' '}
                          {t.ativo ? 'Ativo' : 'Inativo'}
                        </p>
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="text-slate-900">{t.secretaria}</p>
                        <p className="text-xs text-slate-500">{t.cargo || '-'}</p>
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="text-slate-800">{t.formacao || '-'}</p>
                        <p className="text-xs text-slate-500">{t.registroConselho || '-'}</p>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600">
                        <p>{t.email || '-'}</p>
                        <p>{t.telefone || ''}</p>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setEditTutorId(t.id);
                            setFormTutor({
                              nome: t.nome,
                              matricula: t.matricula || '',
                              cargo: t.cargo || '',
                              formacao: t.formacao || '',
                              registroConselho: t.registroConselho || '',
                              secretaria: t.secretaria,
                              email: t.email || '',
                              telefone: t.telefone || '',
                              ativo: t.ativo,
                            });
                            setModalTutorAberto(true);
                          }}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 border border-slate-200 rounded-md"
                        >
                          Editar
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL: NOVO / EDITAR ESTAGIÁRIO */}
      {modalEstAberto && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editEstId ? 'Editar Estagiário' : 'Cadastrar Estagiário'}
              </h3>
              <button
                type="button"
                onClick={() => setModalEstAberto(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSalvarEstagiario} className="overflow-y-auto p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Nome completo *</label>
                  <input
                    required
                    type="text"
                    value={formEst.nome}
                    onChange={(e) => setFormEst({ ...formEst, nome: e.target.value })}
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">CPF *</label>
                  <input
                    required
                    type="text"
                    value={formEst.cpf}
                    onChange={(e) => setFormEst({ ...formEst, cpf: e.target.value })}
                    placeholder="000.000.000-00"
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">RG</label>
                  <input
                    type="text"
                    value={formEst.rg}
                    onChange={(e) => setFormEst({ ...formEst, rg: e.target.value })}
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Secretaria de lotação *</label>
                  <input
                    required
                    type="text"
                    value={formEst.secretaria}
                    onChange={(e) => setFormEst({ ...formEst, secretaria: e.target.value })}
                    placeholder="Ex.: Secretaria Municipal de Educação"
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Setor / Unidade</label>
                  <input
                    type="text"
                    value={formEst.setor}
                    onChange={(e) => setFormEst({ ...formEst, setor: e.target.value })}
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Curso</label>
                  <input
                    type="text"
                    value={formEst.curso}
                    onChange={(e) => setFormEst({ ...formEst, curso: e.target.value })}
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Instituição de Ensino</label>
                  <input
                    type="text"
                    value={formEst.instituicaoEnsino}
                    onChange={(e) => setFormEst({ ...formEst, instituicaoEnsino: e.target.value })}
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Nível</label>
                  <select
                    value={formEst.nivel}
                    onChange={(e) => setFormEst({ ...formEst, nivel: e.target.value as NivelEstagio })}
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="medio">Ensino Médio</option>
                    <option value="tecnico">Técnico</option>
                    <option value="superior">Superior</option>
                    <option value="pos_graduacao">Pós-Graduação</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Regime de Remuneração</label>
                  <select
                    value={formEst.tipoRemuneracao}
                    onChange={(e) =>
                      setFormEst({
                        ...formEst,
                        tipoRemuneracao: e.target.value as RegimeRemuneracaoEstagio,
                      })
                    }
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="remunerado">Remunerado (Bolsa + Auxílio-Transporte)</option>
                    <option value="nao_remunerado">Não remunerado (Estágio obrigatório)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Tutor / Supervisor</label>
                  <select
                    value={formEst.tutorId}
                    onChange={(e) => setFormEst({ ...formEst, tutorId: e.target.value })}
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">Sem tutor vinculado</option>
                    {tutores.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.nome} ({t.secretaria})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Situação</label>
                  <select
                    value={formEst.status}
                    onChange={(e) =>
                      setFormEst({ ...formEst, status: e.target.value as StatusEstagiario })
                    }
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="ativo">Ativo</option>
                    <option value="desligado">Desligado</option>
                    <option value="suspenso">Suspenso</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Processo SEI</label>
                  <input
                    type="text"
                    value={formEst.seiNup}
                    onChange={(e) => setFormEst({ ...formEst, seiNup: e.target.value })}
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Meses acumulados no CNPJ (recalculado pelos contratos)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    value={formEst.mesesAcumuladosCnpj}
                    onChange={(e) =>
                      setFormEst({ ...formEst, mesesAcumuladosCnpj: Number(e.target.value) })
                    }
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2.5 pt-1 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formEst.pcd}
                  onChange={(e) => setFormEst({ ...formEst, pcd: e.target.checked })}
                  className="w-4 h-4 rounded border-slate-300 text-blue-900"
                />
                Estagiário PcD (exceção legal ao limite de 24 meses no mesmo CNPJ — Art. 11, Lei 11.788/2008)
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
                const alerta = verificarTeto24Meses(
                  estContratosAlvo.mesesAcumuladosCnpj,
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
                    <span>{alerta.mensagem}</span>
                  </div>
                );
              })()}

              <form onSubmit={handleAdicionarContrato} className="border border-slate-200 rounded-lg p-4 space-y-3 bg-slate-50/50">
                <p className="text-xs font-semibold text-slate-700">Adicionar Contrato ou Termo Aditivo</p>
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
                      {prazoPrevistoNovoContrato} meses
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
                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    disabled={salvandoContrato}
                    className="min-h-[38px] px-4 py-1.5 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-50 rounded-lg"
                  >
                    {salvandoContrato ? 'Registrando...' : 'Registrar Contrato e Recalcular Teto'}
                  </button>
                </div>
              </form>

              <div>
                <h4 className="text-xs font-semibold text-slate-500 mb-2">Histórico de Contratos</h4>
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
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {contratosLista.map((c) => (
                          <tr key={c.id}>
                            <td className="py-2.5 px-3 font-medium text-slate-900">
                              {c.numeroContrato} <span className="text-xs text-slate-500">({c.tipoContrato})</span>
                            </td>
                            <td className="py-2.5 px-3 text-slate-700 tabular-nums">
                              {formatarDataBR(c.dataInicio)} → {formatarDataBR(c.dataFinal)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-semibold tabular-nums">
                              {c.prazoMeses}m
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums">
                              {formatarMoedaBRL(c.valorBolsa + c.valorTransporte)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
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

      {/* MODAL: NOVO / EDITAR TUTOR */}
      {modalTutorAberto && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editTutorId ? 'Editar Tutor' : 'Cadastrar Tutor de Estágio'}
              </h3>
              <button
                type="button"
                onClick={() => setModalTutorAberto(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSalvarTutor} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Nome completo *</label>
                <input
                  required
                  type="text"
                  value={formTutor.nome}
                  onChange={(e) => setFormTutor({ ...formTutor, nome: e.target.value })}
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Secretaria *</label>
                  <input
                    required
                    type="text"
                    value={formTutor.secretaria}
                    onChange={(e) => setFormTutor({ ...formTutor, secretaria: e.target.value })}
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Matrícula</label>
                  <input
                    type="text"
                    value={formTutor.matricula}
                    onChange={(e) => setFormTutor({ ...formTutor, matricula: e.target.value })}
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Cargo</label>
                  <input
                    type="text"
                    value={formTutor.cargo}
                    onChange={(e) => setFormTutor({ ...formTutor, cargo: e.target.value })}
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Formação / Conselho</label>
                  <input
                    type="text"
                    value={formTutor.formacao}
                    onChange={(e) => setFormTutor({ ...formTutor, formacao: e.target.value })}
                    placeholder="Ex.: Administração / CRA-RJ"
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">E-mail</label>
                  <input
                    type="email"
                    value={formTutor.email}
                    onChange={(e) => setFormTutor({ ...formTutor, email: e.target.value })}
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Telefone</label>
                  <input
                    type="text"
                    value={formTutor.telefone}
                    onChange={(e) => setFormTutor({ ...formTutor, telefone: e.target.value })}
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="pt-3 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setModalTutorAberto(false)}
                  className="min-h-[40px] px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg"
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

      <DocsPmrcBridgeModal
        aberto={Boolean(pmrcDraft)}
        draft={pmrcDraft}
        onClose={() => setPmrcDraft(null)}
        onNotify={onNotify}
      />
    </div>
  );
}
