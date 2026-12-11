import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileJson,
  FileText,
  Loader2,
  Plus,
  Search,
  Send,
  X,
} from 'lucide-react';
import type {
  Apenado,
  ConfiguracaoRH,
  DocumentoApenado,
  FrequenciaApenado,
  StatusApenado,
  TipoDocumentoApenado,
} from '../types/database.ts';
import {
  listarApenados,
  listarConfiguracoesRH,
  listarDocumentosApenado,
  listarFrequenciasApenado,
  registrarAuditoriaLGPD,
  registrarFrequenciaApenadoERecalcular,
  salvarApenado,
  salvarDocumentoApenado,
} from '../services/rhRepository.ts';
import {
  calcularDataFinalPena,
  calcularProgressoPena,
  formatarCPF,
  formatarDataBR,
  formatarDataExtensoPTBR,
  hojeISO,
  mascararCPF,
  nomeMesPTBR,
} from '../services/domainRules.ts';
import {
  baixarBlob,
  copiarHtmlParaSEI,
  gerarPdfTextoOficial,
  interpolarTemplate,
} from '../services/documentEngine.ts';
import {
  CATALOGO_MODELOS_PADRAO,
  DADOS_INSTITUCIONAIS_PADRAO,
} from '../services/templatesCatalog.ts';
import { DocsPmrcBridgeModal } from '../components/DocsPmrcBridgeModal.tsx';
import {
  exportarPacoteOfflinePmrcJson,
  inferirCategoriaPmrcPorTipo,
  montarPayloadInicialPmrc,
  type PmrcBridgeDraftInput,
} from '../services/docsPmrcBridge.ts';
import type { CentralDocumentosIntent } from '../services/pmrcPdfPrimitives.ts';

interface ApenadosPageProps {
  onAbrirCentralDocumentos?: (intent: CentralDocumentosIntent) => void;
  onNotify: (tipo: 'sucesso' | 'erro' | 'info', texto: string) => void;
  onContextSummary: (summary: string) => void;
}

const STATUS_APENADO_LABELS: Record<StatusApenado, string> = {
  ativo: 'Em cumprimento',
  concluido: 'Pena concluída',
  devolvido_tj: 'Devolvido ao TJ-RJ',
  suspenso: 'Suspenso',
};

const TIPOS_EXPEDIENTE_APENADO: Array<{
  tipo: TipoDocumentoApenado;
  label: string;
  templateCodigo?: string;
}> = [
  { tipo: 'despacho', label: 'Despacho em Processo', templateCodigo: 'apenado_despacho' },
  { tipo: 'telegrama', label: 'Telegrama / Notificação', templateCodigo: 'apenado_telegrama' },
  { tipo: 'memorando', label: 'Memorando de Encaminhamento', templateCodigo: 'apenado_memorando' },
  { tipo: 'oficio', label: 'Ofício ao Juízo (TJ-RJ)', templateCodigo: 'apenado_oficio' },
  {
    tipo: 'oficio_frequencia',
    label: 'Ofício de Remessa de Frequência',
    templateCodigo: 'apenado_oficio_frequencia',
  },
  {
    tipo: 'termo_compromisso',
    label: 'Termo de Compromisso',
    templateCodigo: 'apenado_termo_compromisso',
  },
  { tipo: 'folha_frequencia', label: 'Folha de Frequência Mensal (Modelo)' },
  { tipo: 'capa_envelope', label: 'Capa de Envelope / Etiqueta TJ-RJ' },
];

const EMPTY_APENADO = {
  codigoLegado: '',
  nome: '',
  cpf: '',
  rg: '',
  dataNascimento: '',
  processoJudicial: '',
  processoPMRC: '',
  oficioTJ: '',
  oficioPMRC: '',
  varaComarca: 'Comarca de Rio Claro / TJ-RJ',
  seiNup: '',
  secretariaLotacao: '',
  localLotacao: '',
  responsavelLocal: '',
  penaDescricao: '',
  dataInicio: hojeISO(),
  tempoPenaDias: 180,
  cargaHorariaTotalPena: 120,
  horasCumpridasTotal: 0,
  recebidaFrequencia: false,
  enviadaCarta: false,
  enviadaApresentacao: false,
  status: 'ativo' as StatusApenado,
  telefone: '',
  endereco: '',
  observacoes: '',
};

export function ApenadosPage({
  onAbrirCentralDocumentos,
  onNotify,
  onContextSummary,
}: ApenadosPageProps) {
  const [loading, setLoading] = useState(true);
  const [apenados, setApenados] = useState<Apenado[]>([]);
  const [configs, setConfigs] = useState<Record<string, ConfiguracaoRH>>({});

  const [busca, setBusca] = useState('');
  const [filtroStatus, setFiltroStatus] = useState<'todos' | StatusApenado>('todos');
  const [cpfsRevelados, setCpfsRevelados] = useState<Record<string, boolean>>({});

  // Modal Cadastro/Edição
  const [modalFormAberto, setModalFormAberto] = useState(false);
  const [editId, setEditId] = useState<string | undefined>(undefined);
  const [formApenado, setFormApenado] = useState(EMPTY_APENADO);
  const [salvandoApenado, setSalvandoApenado] = useState(false);

  // Modal Frequência
  const [freqAlvo, setFreqAlvo] = useState<Apenado | null>(null);
  const [frequencias, setFrequencias] = useState<FrequenciaApenado[]>([]);
  const [loadingFreq, setLoadingFreq] = useState(false);
  const [salvandoFreq, setSalvandoFreq] = useState(false);
  const [formFreq, setFormFreq] = useState({
    ano: new Date().getFullYear(),
    mes: new Date().getMonth() + 1,
    horasTrabalhadas: 28,
    diasTrabalhados: 4,
    faltas: 0,
    conferido: true,
    observacoes: '',
  });

  // Modal Expedientes (8 tipos)
  const [docAlvo, setDocAlvo] = useState<Apenado | null>(null);
  const [docsHistorico, setDocsHistorico] = useState<DocumentoApenado[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [salvandoDoc, setSalvandoDoc] = useState(false);
  const [formDoc, setFormDoc] = useState({
    tipoDocumento: 'oficio' as TipoDocumentoApenado,
    numero: '',
    ano: new Date().getFullYear(),
    seiNup: '',
    destinatario: '',
    assunto: '',
    textoCorpo: '',
  });
  const [preparandoPmrc, setPreparandoPmrc] = useState(false);
  const [pmrcDraft, setPmrcDraft] = useState<PmrcBridgeDraftInput | null>(null);

  async function carregarTudo() {
    setLoading(true);
    try {
      const [lista, cfgMap] = await Promise.all([listarApenados(), listarConfiguracoesRH()]);
      setApenados(lista);
      setConfigs(cfgMap);
      const ativos = lista.filter((a) => a.status === 'ativo').length;
      const vencidos = lista.filter(
        (a) => a.status === 'ativo' && calcularProgressoPena(a).vencido
      ).length;
      onContextSummary(
        `Módulo Serviços Comunitários (TJ-RJ): ${lista.length} apenados (${ativos} em cumprimento, ${vencidos} com prazo vencido e horas pendentes).`
      );
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao carregar serviços comunitários.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void carregarTudo();
  }, []);

  const apenadosFiltrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return apenados.filter((a) => {
      if (filtroStatus !== 'todos' && a.status !== filtroStatus) return false;
      if (!q) return true;
      return (
        a.nome.toLowerCase().includes(q) ||
        a.processoJudicial.toLowerCase().includes(q) ||
        (a.processoPMRC || '').toLowerCase().includes(q) ||
        (a.oficioTJ || '').toLowerCase().includes(q) ||
        (a.oficioPMRC || '').toLowerCase().includes(q) ||
        (a.localLotacao || '').toLowerCase().includes(q) ||
        (a.secretariaLotacao || '').toLowerCase().includes(q)
      );
    });
  }, [apenados, busca, filtroStatus]);

  async function alternarRevelarCpf(ap: Apenado) {
    if (!ap.id) return;
    const vaiRevelar = !cpfsRevelados[ap.id];
    setCpfsRevelados((prev) => ({ ...prev, [ap.id!]: vaiRevelar }));
    if (vaiRevelar) {
      await registrarAuditoriaLGPD({
        acao: 'revelar_cpf',
        entidade: 'apenados',
        entidadeId: ap.id,
        resumo: `Visualização completa do CPF do prestador ${ap.nome} (Proc. ${ap.processoJudicial}).`,
      });
    }
  }

  function abrirModalNovo() {
    setEditId(undefined);
    setFormApenado(EMPTY_APENADO);
    setModalFormAberto(true);
  }

  function abrirModalEditar(ap: Apenado) {
    setEditId(ap.id);
    setFormApenado({
      codigoLegado: ap.codigoLegado || '',
      nome: ap.nome,
      cpf: ap.cpf ? formatarCPF(ap.cpf) : '',
      rg: ap.rg || '',
      dataNascimento: ap.dataNascimento || '',
      processoJudicial: ap.processoJudicial,
      processoPMRC: ap.processoPMRC || '',
      oficioTJ: ap.oficioTJ || '',
      oficioPMRC: ap.oficioPMRC || '',
      varaComarca: ap.varaComarca || 'Comarca de Rio Claro / TJ-RJ',
      seiNup: ap.seiNup || '',
      secretariaLotacao: ap.secretariaLotacao || '',
      localLotacao: ap.localLotacao || '',
      responsavelLocal: ap.responsavelLocal || '',
      penaDescricao: ap.penaDescricao || '',
      dataInicio: ap.dataInicio,
      tempoPenaDias: ap.tempoPenaDias,
      cargaHorariaTotalPena: ap.cargaHorariaTotalPena,
      horasCumpridasTotal: ap.horasCumpridasTotal,
      recebidaFrequencia: Boolean(ap.recebidaFrequencia),
      enviadaCarta: Boolean(ap.enviadaCarta),
      enviadaApresentacao: Boolean(ap.enviadaApresentacao),
      status: ap.status,
      telefone: ap.telefone || '',
      endereco: ap.endereco || '',
      observacoes: ap.observacoes || '',
    });
    setModalFormAberto(true);
  }

  async function handleSalvarApenado(e: React.FormEvent) {
    e.preventDefault();
    setSalvandoApenado(true);
    try {
      await salvarApenado(
        {
          codigoLegado: formApenado.codigoLegado || undefined,
          nome: formApenado.nome,
          cpf: formApenado.cpf,
          rg: formApenado.rg || undefined,
          dataNascimento: formApenado.dataNascimento || undefined,
          processoJudicial: formApenado.processoJudicial,
          processoPMRC: formApenado.processoPMRC || undefined,
          oficioTJ: formApenado.oficioTJ || undefined,
          oficioPMRC: formApenado.oficioPMRC || undefined,
          varaComarca: formApenado.varaComarca || undefined,
          seiNup: formApenado.seiNup || undefined,
          secretariaLotacao: formApenado.secretariaLotacao || undefined,
          localLotacao: formApenado.localLotacao || undefined,
          responsavelLocal: formApenado.responsavelLocal || undefined,
          penaDescricao: formApenado.penaDescricao || undefined,
          dataInicio: formApenado.dataInicio,
          tempoPenaDias: Number(formApenado.tempoPenaDias) || 0,
          cargaHorariaTotalPena: Number(formApenado.cargaHorariaTotalPena) || 0,
          horasCumpridasTotal: Number(formApenado.horasCumpridasTotal) || 0,
          recebidaFrequencia: formApenado.recebidaFrequencia,
          enviadaCarta: formApenado.enviadaCarta,
          enviadaApresentacao: formApenado.enviadaApresentacao,
          status: formApenado.status,
          telefone: formApenado.telefone || undefined,
          endereco: formApenado.endereco || undefined,
          observacoes: formApenado.observacoes || undefined,
        },
        editId
      );
      setModalFormAberto(false);
      onNotify(
        'sucesso',
        editId ? 'Cadastro atualizado com sucesso.' : 'Prestador cadastrado com sucesso.'
      );
      await carregarTudo();
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao salvar cadastro.');
    } finally {
      setSalvandoApenado(false);
    }
  }

  async function abrirModalFrequencia(ap: Apenado) {
    if (!ap.id) return;
    setFreqAlvo(ap);
    setLoadingFreq(true);
    try {
      const list = await listarFrequenciasApenado(ap.id);
      setFrequencias(list);
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao carregar frequências.');
    } finally {
      setLoadingFreq(false);
    }
  }

  async function handleRegistrarFrequencia(e: React.FormEvent) {
    e.preventDefault();
    if (!freqAlvo?.id) return;
    setSalvandoFreq(true);
    try {
      const competencia = `${formFreq.ano}-${String(formFreq.mes).padStart(2, '0')}`;
      const totalHoras = await registrarFrequenciaApenadoERecalcular(freqAlvo, {
        competencia,
        ano: Number(formFreq.ano),
        mes: Number(formFreq.mes),
        horasTrabalhadas: Number(formFreq.horasTrabalhadas) || 0,
        diasTrabalhados: Number(formFreq.diasTrabalhados) || undefined,
        faltas: Number(formFreq.faltas) || 0,
        conferido: formFreq.conferido,
        observacoes: formFreq.observacoes || undefined,
      });
      const list = await listarFrequenciasApenado(freqAlvo.id);
      setFrequencias(list);
      setFreqAlvo({ ...freqAlvo, horasCumpridasTotal: totalHoras });
      onNotify('sucesso', `Frequência ${competencia} gravada. Total acumulado: ${totalHoras}h.`);
      await carregarTudo();
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao lançar frequência.');
    } finally {
      setSalvandoFreq(false);
    }
  }

  function montarTextoExpediente(
    ap: Apenado,
    tipo: TipoDocumentoApenado,
    numero: string,
    ano: number,
    seiNup: string
  ): { assunto: string; texto: string; destinatario: string } {
    const meta = TIPOS_EXPEDIENTE_APENADO.find((t) => t.tipo === tipo)!;
    const assinantes = configs.assinantes_oficiais;
    const vars = {
      NUMERO_DOCUMENTO: numero || '___',
      ANO: String(ano),
      SEI_NUP: seiNup || ap.seiNup || 'A informar no SEI',
      PROCESSO_JUDICIAL: ap.processoJudicial,
      VARA_COMARCA: ap.varaComarca || 'Comarca de Rio Claro / TJ-RJ',
      APENADO_NOME: ap.nome,
      APENADO_CPF_MASCARADO: ap.cpfMascarado || mascararCPF(ap.cpf),
      APENADO_CPF_FORMATADO: formatarCPF(ap.cpf),
      APENADO_ENDERECO: ap.endereco || 'Endereço não informado',
      SECRETARIA_LOTACAO: ap.secretariaLotacao || 'A definir',
      LOCAL_LOTACAO: ap.localLotacao || 'Unidade Municipal',
      RESPONSAVEL_LOCAL: ap.responsavelLocal || 'Chefia Imediata',
      DATA_INICIO: formatarDataBR(ap.dataInicio),
      DATA_FINAL: formatarDataBR(ap.dataFinalPrevista),
      HORAS_CUMPRIDAS: String(ap.horasCumpridasTotal),
      CARGA_TOTAL: String(ap.cargaHorariaTotalPena),
      STATUS_APENADO: STATUS_APENADO_LABELS[ap.status],
      DATA_EXTENSO: formatarDataExtensoPTBR(),
      ASSINANTE_DIRETOR_NOME:
        assinantes?.assinanteDiretorNome || DADOS_INSTITUCIONAIS_PADRAO.assinanteDiretorNome,
      ASSINANTE_DIRETOR_CARGO:
        assinantes?.assinanteDiretorCargo || DADOS_INSTITUCIONAIS_PADRAO.assinanteDiretorCargo,
      ASSINANTE_DIRETOR_MATRICULA:
        assinantes?.assinanteDiretorMatricula ||
        DADOS_INSTITUCIONAIS_PADRAO.assinanteDiretorMatricula,
      ASSINANTE_SECRETARIO_NOME:
        assinantes?.assinanteSecretarioNome || DADOS_INSTITUCIONAIS_PADRAO.assinanteSecretarioNome,
      ASSINANTE_SECRETARIO_CARGO:
        assinantes?.assinanteSecretarioCargo || DADOS_INSTITUCIONAIS_PADRAO.assinanteSecretarioCargo,
    };

    if (meta.templateCodigo) {
      const tpl = CATALOGO_MODELOS_PADRAO.find((m) => m.codigo === meta.templateCodigo);
      return {
        assunto: `${meta.label} — ${ap.nome} (Proc. ${ap.processoJudicial})`,
        destinatario:
          tipo === 'memorando'
            ? `${ap.secretariaLotacao || 'Secretaria'} — ${ap.localLotacao || ''}`
            : tipo === 'telegrama' || tipo === 'termo_compromisso'
              ? ap.nome
              : ap.varaComarca || 'Juízo da Comarca de Rio Claro / TJ-RJ',
        texto: interpolarTemplate(tpl?.corpoTemplate || '', vars),
      };
    }

    if (tipo === 'folha_frequencia') {
      return {
        assunto: `Folha de Frequência Mensal — ${ap.nome}`,
        destinatario: `${ap.localLotacao || 'Unidade de Lotação'} (${ap.secretariaLotacao || 'PMRC'})`,
        texto: `FOLHA DE CONTROLE DE FREQUÊNCIA — PRESTAÇÃO DE SERVIÇOS À COMUNIDADE\n\nPrestador(a): ${ap.nome} | CPF: ${vars.APENADO_CPF_MASCARADO}\nProcesso Judicial: ${ap.processoJudicial} (${vars.VARA_COMARCA})\nLocal de Lotação: ${vars.LOCAL_LOTACAO} — ${vars.SECRETARIA_LOTACAO}\nResponsável pelo Acompanhamento: ${vars.RESPONSAVEL_LOCAL}\nCarga Horária Total da Pena: ${ap.cargaHorariaTotalPena}h | Horas já cumpridas: ${ap.horasCumpridasTotal}h\n\nInstruções à Chefia Imediata:\nRegistrar diariamente a data, horário de entrada, horário de saída, total de horas cumpridas e assinatura do prestador e do responsável.\nEncaminhar esta folha assinada e carimbada à Divisão de Recursos Humanos até o 2º dia útil do mês subsequente.\n\n${vars.DATA_EXTENSO}`,
      };
    }

    // capa_envelope
    return {
      assunto: `Capa de Envelope — Remessa Judicial (${ap.processoJudicial})`,
      destinatario: vars.VARA_COMARCA,
      texto: `DESTINATÁRIO:\nAO JUÍZO DE DIREITO DA ${vars.VARA_COMARCA.toUpperCase()}\nReferência: Processo Judicial nº ${ap.processoJudicial}\nAssunto: Prestação de Serviços à Comunidade — ${ap.nome}\nProcesso SEI: ${vars.SEI_NUP}\n\nREMETENTE:\n${DADOS_INSTITUCIONAIS_PADRAO.orgaoNome.toUpperCase()}\n${DADOS_INSTITUCIONAIS_PADRAO.secretariaAdministracao}\n${DADOS_INSTITUCIONAIS_PADRAO.enderecoInstitucional}`,
    };
  }

  async function abrirModalExpedientes(ap: Apenado) {
    if (!ap.id) return;
    setDocAlvo(ap);
    const anoAtual = new Date().getFullYear();
    const inicial = montarTextoExpediente(ap, 'oficio', '', anoAtual, ap.seiNup || '');
    setFormDoc({
      tipoDocumento: 'oficio',
      numero: '',
      ano: anoAtual,
      seiNup: ap.seiNup || '',
      destinatario: inicial.destinatario,
      assunto: inicial.assunto,
      textoCorpo: inicial.texto,
    });
    setLoadingDocs(true);
    try {
      const list = await listarDocumentosApenado(ap.id);
      setDocsHistorico(list);
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao listar expedientes.');
    } finally {
      setLoadingDocs(false);
    }
  }

  function trocarTipoExpediente(novoTipo: TipoDocumentoApenado) {
    if (!docAlvo) return;
    const montado = montarTextoExpediente(
      docAlvo,
      novoTipo,
      formDoc.numero,
      formDoc.ano,
      formDoc.seiNup
    );
    setFormDoc((prev) => ({
      ...prev,
      tipoDocumento: novoTipo,
      destinatario: montado.destinatario,
      assunto: montado.assunto,
      textoCorpo: montado.texto,
    }));
  }

  async function handleSalvarExpediente(e: React.FormEvent) {
    e.preventDefault();
    if (!docAlvo?.id) return;
    setSalvandoDoc(true);
    try {
      await salvarDocumentoApenado(docAlvo.id, {
        tipoDocumento: formDoc.tipoDocumento,
        numero: formDoc.numero || undefined,
        ano: Number(formDoc.ano),
        seiNup: formDoc.seiNup || undefined,
        destinatario: formDoc.destinatario || undefined,
        assunto: formDoc.assunto,
        textoHtml: formDoc.textoCorpo,
        dataEmissao: hojeISO(),
      });
      const list = await listarDocumentosApenado(docAlvo.id);
      setDocsHistorico(list);
      onNotify('sucesso', 'Expediente salvo no histórico do prestador.');
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao salvar expediente.');
    } finally {
      setSalvandoDoc(false);
    }
  }

  async function handleCopiarSei() {
    const ok = await copiarHtmlParaSEI(formDoc.assunto, formDoc.textoCorpo, formDoc.seiNup);
    onNotify(
      ok ? 'sucesso' : 'erro',
      ok
        ? 'HTML limpo copiado! Cole diretamente no editor do SEI.'
        : 'Não foi possível copiar para a área de transferência.'
    );
  }

  async function gerarDraftPmrcExpediente(): Promise<PmrcBridgeDraftInput | null> {
    if (!docAlvo) return null;
    const labelTipo =
      TIPOS_EXPEDIENTE_APENADO.find((t) => t.tipo === formDoc.tipoDocumento)?.label ||
      'Expediente Oficial';
    const blob = await gerarPdfTextoOficial({
      titulo: labelTipo.toUpperCase(),
      subtitulo: `Processo Judicial ${docAlvo.processoJudicial} • SEI: ${formDoc.seiNup || 'N/I'}`,
      corpo: formDoc.textoCorpo,
      config: {
        orgaoNome: configs.institucional_prefeitura?.orgaoNome,
        cnpj: configs.institucional_prefeitura?.cnpj,
        enderecoInstitucional: configs.institucional_prefeitura?.enderecoInstitucional,
      },
    });
    const nomeArquivo = `${formDoc.tipoDocumento}_${docAlvo.nome.replace(/\s+/g, '_')}.pdf`;
    const inferido = inferirCategoriaPmrcPorTipo(labelTipo);
    return {
      idExterno: `SGRH-APENADO-${docAlvo.id || 'REG'}-${formDoc.tipoDocumento}-${Date.now()}`,
      numeroExterno: formDoc.numero ? `${formDoc.numero}/${formDoc.ano}` : String(formDoc.ano),
      titulo: `${labelTipo.toUpperCase()}${formDoc.numero ? ` Nº ${formDoc.numero}/${formDoc.ano}` : ''}`,
      assunto: formDoc.assunto || `${labelTipo} — ${docAlvo.nome}`,
      processoSei: formDoc.seiNup || docAlvo.seiNup || '',
      secretaria: docAlvo.secretariaLotacao || 'Secretaria Municipal de Administração',
      categoriaOrigem: inferido.categoriaOrigem,
      tipoDocumentoSugerido: inferido.tipoDocumentoSugerido,
      servidorAlvo: {
        nome: docAlvo.nome,
        matricula: '',
        cargo: `Prestador de Serviços Comunitários (Proc. ${docAlvo.processoJudicial})`,
      },
      dataDocumento: hojeISO(),
      conteudoTexto: formDoc.textoCorpo,
      dadosEstruturados: {
        tipoMovimentacao: labelTipo,
        vigenciaInicio: formatarDataBR(docAlvo.dataInicio),
        vigenciaFim: formatarDataBR(docAlvo.dataFinalPrevista),
        lotacao: docAlvo.localLotacao || docAlvo.secretariaLotacao || 'PMRC',
        vinculo: 'Serviços Comunitários (TJ-RJ)',
        baseLegal: `Processo Judicial ${docAlvo.processoJudicial} (${docAlvo.varaComarca || 'TJ-RJ'})`,
      },
      pdfNomeArquivo: nomeArquivo,
      pdfBlob: blob,
    };
  }

  async function handleIntegrarDocsPmrcExpediente(somenteExportarJson = false) {
    setPreparandoPmrc(true);
    try {
      const draft = await gerarDraftPmrcExpediente();
      if (!draft) return;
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
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao preparar envio ao Docs PMRC.');
    } finally {
      setPreparandoPmrc(false);
    }
  }

  async function handleBaixarPdfExpediente() {
    if (!docAlvo) return;
    try {
      const labelTipo =
        TIPOS_EXPEDIENTE_APENADO.find((t) => t.tipo === formDoc.tipoDocumento)?.label ||
        'Expediente Oficial';
      const blob = await gerarPdfTextoOficial({
        titulo: labelTipo.toUpperCase(),
        subtitulo: `Processo Judicial ${docAlvo.processoJudicial} • SEI: ${formDoc.seiNup || 'N/I'}`,
        corpo: formDoc.textoCorpo,
        config: {
          orgaoNome: configs.institucional_prefeitura?.orgaoNome,
          cnpj: configs.institucional_prefeitura?.cnpj,
          enderecoInstitucional: configs.institucional_prefeitura?.enderecoInstitucional,
        },
      });
      baixarBlob(
        blob,
        `${formDoc.tipoDocumento}_${docAlvo.nome.replace(/\s+/g, '_')}.pdf`
      );
      await registrarAuditoriaLGPD({
        acao: 'exportar_pdf',
        entidade: 'documentos_apenados',
        entidadeId: docAlvo.id,
        resumo: `Exportado PDF (${labelTipo}) para ${docAlvo.nome}.`,
      });
      onNotify('sucesso', 'PDF oficial com Brasão gerado e baixado.');
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao gerar PDF.');
    }
  }

  const dataFinalPrevistaForm = calcularDataFinalPena(
    formApenado.dataInicio,
    Number(formApenado.tempoPenaDias) || 0
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-slate-500 gap-2.5">
        <Loader2 className="w-5 h-5 animate-spin text-blue-900" />
        <span className="text-sm">Carregando controle de serviços comunitários (TJ-RJ)...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            Serviços Comunitários — Apenados (TJ-RJ)
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Cálculo automático da data final da pena, controle mensal de horas e emissão dos 8
            expedientes oficiais para o SEI e o Juízo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {onAbrirCentralDocumentos && (
            <button
              type="button"
              onClick={() =>
                onAbrirCentralDocumentos({
                  categoria: 'apenados_expedientes',
                  origemLabel: 'Serviços Comunitários (TJ-RJ)',
                })
              }
              className="min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 text-sm font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg whitespace-nowrap"
            >
              <FileText className="w-4 h-4" />
              Central de Documentos
            </button>
          )}
          <button
            type="button"
            onClick={abrirModalNovo}
            className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Novo Prestador
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por nome, processo judicial ou lotação..."
              className="w-full min-h-[40px] pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
            />
          </div>
          <select
            value={filtroStatus}
            onChange={(e) => setFiltroStatus(e.target.value as 'todos' | StatusApenado)}
            aria-label="Filtrar por situação"
            className="min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-700"
          >
            <option value="todos">Todas as situações</option>
            <option value="ativo">Em cumprimento</option>
            <option value="concluido">Pena concluída</option>
            <option value="devolvido_tj">Devolvido ao TJ-RJ</option>
            <option value="suspenso">Suspenso</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                <th className="py-3 px-4">Prestador / Processo TJ-RJ</th>
                <th className="py-3 px-4">CPF (LGPD)</th>
                <th className="py-3 px-4">Lotação / Vigência</th>
                <th className="py-3 px-4">Progresso de Horas</th>
                <th className="py-3 px-4">Situação</th>
                <th className="py-3 px-4 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {apenadosFiltrados.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-500">
                    Nenhum prestador encontrado. Cadastre um novo registro ou importe via planilha.
                  </td>
                </tr>
              ) : (
                apenadosFiltrados.map((ap) => {
                  const prog = calcularProgressoPena(ap);
                  const revelado = Boolean(ap.id && cpfsRevelados[ap.id]);
                  return (
                    <tr key={ap.id} className="hover:bg-slate-50/70">
                      <td className="py-3.5 px-4">
                        <p className="font-semibold text-slate-900">{ap.nome}</p>
                        <p className="text-xs font-mono text-slate-500 mt-0.5">
                          Proc. {ap.processoJudicial}
                          {ap.processoPMRC && ap.processoPMRC !== ap.processoJudicial
                            ? ` · PMRC ${ap.processoPMRC}`
                            : ''}
                          {ap.seiNup ? ` · SEI ${ap.seiNup}` : ''}
                        </p>
                      </td>
                      <td className="py-3.5 px-4">
                        {ap.cpf ? (
                          <div className="inline-flex items-center gap-2 font-mono text-xs text-slate-700 tabular-nums">
                            <span>
                              {revelado ? formatarCPF(ap.cpf) : ap.cpfMascarado || mascararCPF(ap.cpf)}
                            </span>
                            <button
                              type="button"
                              onClick={() => void alternarRevelarCpf(ap)}
                              aria-label={revelado ? 'Ocultar CPF' : 'Revelar CPF completo'}
                              className="p-1 text-slate-400 hover:text-blue-900 rounded"
                            >
                              {revelado ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">Não informado</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="text-slate-900">{ap.localLotacao || 'Lotação a definir'}</p>
                        <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                          {formatarDataBR(ap.dataInicio)} → {formatarDataBR(ap.dataFinalPrevista)} (
                          {ap.tempoPenaDias}d)
                        </p>
                      </td>
                      <td className="py-3.5 px-4 min-w-[170px]">
                        <div className="flex items-center justify-between text-xs tabular-nums mb-1">
                          <span className="font-semibold text-slate-900">
                            {prog.cumpridas}h / {prog.total}h
                          </span>
                          <span className={prog.vencido ? 'text-red-700 font-semibold' : 'text-slate-500'}>
                            {prog.percentual}%
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                          <div
                            className={`h-full ${
                              prog.vencido
                                ? 'bg-red-600'
                                : prog.concluidoPorHoras
                                  ? 'bg-emerald-600'
                                  : 'bg-blue-900'
                            }`}
                            style={{ width: `${prog.percentual}%` }}
                          />
                        </div>
                        {prog.vencido && (
                          <p className="text-xs text-red-700 mt-1 inline-flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" /> Prazo vencido (faltam {prog.saldoHoras}h)
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`text-xs font-semibold ${
                            ap.status === 'concluido'
                              ? 'text-emerald-700'
                              : ap.status === 'devolvido_tj'
                                ? 'text-red-700'
                                : ap.status === 'suspenso'
                                  ? 'text-amber-700'
                                  : 'text-blue-900'
                          }`}
                        >
                          {STATUS_APENADO_LABELS[ap.status]}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void abrirModalFrequencia(ap)}
                            className="px-2.5 py-1.5 text-xs font-medium text-blue-900 hover:bg-blue-50 border border-slate-200 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <Clock className="w-3.5 h-3.5" />
                            Frequência
                          </button>
                          <button
                            type="button"
                            onClick={() => void abrirModalExpedientes(ap)}
                            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 border border-slate-200 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            Expedientes
                          </button>
                          {onAbrirCentralDocumentos && ap.id && (
                            <button
                              type="button"
                              onClick={() =>
                                onAbrirCentralDocumentos({
                                  formId: 'apenado_relatorio_frequencia',
                                  categoria: 'apenados_expedientes',
                                  apenadoId: ap.id,
                                  seiNup: ap.seiNup,
                                  secretaria: ap.secretariaLotacao,
                                  origemLabel: `Prestador PSC: ${ap.nome}`,
                                })
                              }
                              title="Abrir Relatório de Frequência e Kit Serviços Comunitários na Central de Documentos com este prestador selecionado"
                              className="px-2.5 py-1.5 text-xs font-medium text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              Central Docs
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => abrirModalEditar(ap)}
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

      {/* MODAL: NOVO / EDITAR APENADO */}
      {modalFormAberto && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editId ? 'Editar Prestador de Serviços Comunitários' : 'Cadastrar Prestador (TJ-RJ)'}
              </h3>
              <button
                type="button"
                onClick={() => setModalFormAberto(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSalvarApenado} className="overflow-y-auto p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Nome completo *</label>
                  <input
                    required
                    type="text"
                    value={formApenado.nome}
                    onChange={(e) => setFormApenado({ ...formApenado, nome: e.target.value })}
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    CPF (opcional p/ legado)
                  </label>
                  <input
                    type="text"
                    value={formApenado.cpf}
                    onChange={(e) => setFormApenado({ ...formApenado, cpf: e.target.value })}
                    placeholder="000.000.000-00"
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Data de nascimento</label>
                  <input
                    type="date"
                    value={formApenado.dataNascimento}
                    onChange={(e) => setFormApenado({ ...formApenado, dataNascimento: e.target.value })}
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Processo Judicial (TJ) *</label>
                  <input
                    required
                    type="text"
                    value={formApenado.processoJudicial}
                    onChange={(e) =>
                      setFormApenado({ ...formApenado, processoJudicial: e.target.value })
                    }
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Processo PMRC</label>
                  <input
                    type="text"
                    value={formApenado.processoPMRC}
                    onChange={(e) => setFormApenado({ ...formApenado, processoPMRC: e.target.value })}
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Ofício TJ</label>
                  <input
                    type="text"
                    value={formApenado.oficioTJ}
                    onChange={(e) => setFormApenado({ ...formApenado, oficioTJ: e.target.value })}
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Ofício PMRC</label>
                  <input
                    type="text"
                    value={formApenado.oficioPMRC}
                    onChange={(e) => setFormApenado({ ...formApenado, oficioPMRC: e.target.value })}
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Vara / Comarca</label>
                  <input
                    type="text"
                    value={formApenado.varaComarca}
                    onChange={(e) => setFormApenado({ ...formApenado, varaComarca: e.target.value })}
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Processo SEI</label>
                  <input
                    type="text"
                    value={formApenado.seiNup}
                    onChange={(e) => setFormApenado({ ...formApenado, seiNup: e.target.value })}
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Secretaria de Lotação</label>
                  <input
                    type="text"
                    value={formApenado.secretariaLotacao}
                    onChange={(e) =>
                      setFormApenado({ ...formApenado, secretariaLotacao: e.target.value })
                    }
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Local / Unidade</label>
                  <input
                    type="text"
                    value={formApenado.localLotacao}
                    onChange={(e) => setFormApenado({ ...formApenado, localLotacao: e.target.value })}
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Responsável no local</label>
                  <input
                    type="text"
                    value={formApenado.responsavelLocal}
                    onChange={(e) =>
                      setFormApenado({ ...formApenado, responsavelLocal: e.target.value })
                    }
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Situação</label>
                  <select
                    value={formApenado.status}
                    onChange={(e) =>
                      setFormApenado({ ...formApenado, status: e.target.value as StatusApenado })
                    }
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="ativo">Em cumprimento</option>
                    <option value="concluido">Pena concluída</option>
                    <option value="devolvido_tj">Devolvido ao TJ-RJ</option>
                    <option value="suspenso">Suspenso</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Data de início *</label>
                  <input
                    required
                    type="date"
                    value={formApenado.dataInicio}
                    onChange={(e) => setFormApenado({ ...formApenado, dataInicio: e.target.value })}
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Tempo da pena (dias corridos)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={formApenado.tempoPenaDias}
                    onChange={(e) =>
                      setFormApenado({ ...formApenado, tempoPenaDias: Number(e.target.value) })
                    }
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Previsão de término (automática)
                  </label>
                  <div className="min-h-[40px] px-3 py-2 text-sm font-semibold text-blue-900 bg-slate-50 border border-slate-200 rounded-lg tabular-nums">
                    {formatarDataBR(dataFinalPrevistaForm)}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Carga horária total da pena (h)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={formApenado.cargaHorariaTotalPena}
                    onChange={(e) =>
                      setFormApenado({
                        ...formApenado,
                        cargaHorariaTotalPena: Number(e.target.value),
                      })
                    }
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Endereço residencial</label>
                  <input
                    type="text"
                    value={formApenado.endereco}
                    onChange={(e) => setFormApenado({ ...formApenado, endereco: e.target.value })}
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Descrição da pena / sentença (Access: campo pena)
                  </label>
                  <textarea
                    rows={2}
                    value={formApenado.penaDescricao}
                    onChange={(e) => setFormApenado({ ...formApenado, penaDescricao: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2 flex flex-wrap gap-4 pt-1 text-xs text-slate-700">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formApenado.recebidaFrequencia}
                      onChange={(e) =>
                        setFormApenado({ ...formApenado, recebidaFrequencia: e.target.checked })
                      }
                      className="rounded border-slate-300"
                    />
                    Recebida frequência
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formApenado.enviadaCarta}
                      onChange={(e) =>
                        setFormApenado({ ...formApenado, enviadaCarta: e.target.checked })
                      }
                      className="rounded border-slate-300"
                    />
                    Enviada carta
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formApenado.enviadaApresentacao}
                      onChange={(e) =>
                        setFormApenado({ ...formApenado, enviadaApresentacao: e.target.checked })
                      }
                      className="rounded border-slate-300"
                    />
                    Enviada apresentação
                  </label>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Observações</label>
                  <textarea
                    rows={2}
                    value={formApenado.observacoes}
                    onChange={(e) => setFormApenado({ ...formApenado, observacoes: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setModalFormAberto(false)}
                  className="min-h-[40px] px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvandoApenado}
                  className="min-h-[40px] px-5 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
                >
                  {salvandoApenado ? 'Salvando...' : 'Salvar Cadastro'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: FREQUÊNCIA & HORAS */}
      {freqAlvo && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Controle de Frequência — {freqAlvo.nome}
                </h3>
                <p className="text-xs text-slate-500 tabular-nums">
                  Acumulado: {freqAlvo.horasCumpridasTotal}h / {freqAlvo.cargaHorariaTotalPena}h ·
                  Proc. {freqAlvo.processoJudicial}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFreqAlvo(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto p-6 space-y-5">
              <form
                onSubmit={handleRegistrarFrequencia}
                className="border border-slate-200 rounded-lg p-4 bg-slate-50/60 space-y-3"
              >
                <p className="text-xs font-semibold text-slate-700">Lançar / Atualizar Frequência Mensal</p>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">Ano</label>
                    <input
                      type="number"
                      min={2015}
                      max={2040}
                      value={formFreq.ano}
                      onChange={(e) => setFormFreq({ ...formFreq, ano: Number(e.target.value) })}
                      className="w-full min-h-[38px] px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">Mês</label>
                    <select
                      value={formFreq.mes}
                      onChange={(e) => setFormFreq({ ...formFreq, mes: Number(e.target.value) })}
                      className="w-full min-h-[38px] px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg"
                    >
                      {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                        <option key={m} value={m}>
                          {String(m).padStart(2, '0')} — {nomeMesPTBR(m)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">Horas cumpridas</label>
                    <input
                      type="number"
                      step="0.5"
                      min={0}
                      value={formFreq.horasTrabalhadas}
                      onChange={(e) =>
                        setFormFreq({ ...formFreq, horasTrabalhadas: Number(e.target.value) })
                      }
                      className="w-full min-h-[38px] px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">Dias trab.</label>
                    <input
                      type="number"
                      min={0}
                      max={31}
                      value={formFreq.diasTrabalhados}
                      onChange={(e) =>
                        setFormFreq({ ...formFreq, diasTrabalhados: Number(e.target.value) })
                      }
                      className="w-full min-h-[38px] px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">Faltas</label>
                    <input
                      type="number"
                      min={0}
                      value={formFreq.faltas}
                      onChange={(e) => setFormFreq({ ...formFreq, faltas: Number(e.target.value) })}
                      className="w-full min-h-[38px] px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg tabular-nums"
                    />
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <input
                    type="text"
                    value={formFreq.observacoes}
                    onChange={(e) => setFormFreq({ ...formFreq, observacoes: e.target.value })}
                    placeholder="Observações (ex.: folha recebida via SEI...)"
                    className="flex-1 min-h-[38px] px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg"
                  />
                  <button
                    type="submit"
                    disabled={salvandoFreq}
                    className="min-h-[38px] px-4 py-1.5 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg whitespace-nowrap"
                  >
                    {salvandoFreq ? 'Gravando...' : 'Gravar Frequência'}
                  </button>
                </div>
              </form>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <h4 className="text-xs font-semibold text-slate-500">Histórico de Competências</h4>
                  {onAbrirCentralDocumentos && freqAlvo.id && (
                    <button
                      type="button"
                      onClick={() => {
                        const alvo = freqAlvo;
                        setFreqAlvo(null);
                        onAbrirCentralDocumentos({
                          formId: 'apenado_relatorio_frequencia',
                          categoria: 'apenados_expedientes',
                          apenadoId: alvo.id,
                          seiNup: alvo.seiNup,
                          secretaria: alvo.secretariaLotacao,
                          origemLabel: `Frequência PSC: ${alvo.nome}`,
                        });
                      }}
                      className="px-3 py-1.5 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      Emitir Relatório de Frequência (PDF)
                    </button>
                  )}
                </div>
                {loadingFreq ? (
                  <p className="text-sm text-slate-500">Carregando...</p>
                ) : frequencias.length === 0 ? (
                  <p className="text-sm text-slate-500">Nenhuma frequência lançada ainda.</p>
                ) : (
                  <div className="border border-slate-200 rounded-lg overflow-hidden">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                        <tr>
                          <th className="py-2.5 px-3">Competência</th>
                          <th className="py-2.5 px-3 text-right">Horas</th>
                          <th className="py-2.5 px-3 text-right">Dias</th>
                          <th className="py-2.5 px-3 text-right">Faltas</th>
                          <th className="py-2.5 px-3">Observações</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {frequencias.map((f) => (
                          <tr key={f.id}>
                            <td className="py-2.5 px-3 font-medium text-slate-900 tabular-nums">
                              {f.competencia}
                            </td>
                            <td className="py-2.5 px-3 text-right font-semibold text-blue-900 tabular-nums">
                              {f.horasTrabalhadas}h
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums text-slate-600">
                              {f.diasTrabalhados ?? '—'}
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums text-slate-600">
                              {f.faltas}
                            </td>
                            <td className="py-2.5 px-3 text-xs text-slate-600">
                              {f.observacoes || '-'}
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

      {/* MODAL: EXPEDIENTES OFICIAIS (8 TIPOS) */}
      {docAlvo && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl max-h-[92vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Expedientes Oficiais (8 Tipos) — {docAlvo.nome}
                </h3>
                <p className="text-xs text-slate-500">
                  Prontos para colar no SEI (HTML limpo) ou baixar em PDF com o Brasão de Rio Claro/RJ.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDocAlvo(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto p-6 space-y-6">
              <form onSubmit={handleSalvarExpediente} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Tipo de Expediente
                    </label>
                    <select
                      value={formDoc.tipoDocumento}
                      onChange={(e) => trocarTipoExpediente(e.target.value as TipoDocumentoApenado)}
                      className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      {TIPOS_EXPEDIENTE_APENADO.map((t) => (
                        <option key={t.tipo} value={t.tipo}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Número</label>
                    <input
                      type="text"
                      value={formDoc.numero}
                      onChange={(e) => setFormDoc({ ...formDoc, numero: e.target.value })}
                      placeholder="Ex.: 045"
                      className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">SEI / NUP</label>
                    <input
                      type="text"
                      value={formDoc.seiNup}
                      onChange={(e) => setFormDoc({ ...formDoc, seiNup: e.target.value })}
                      className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Assunto</label>
                  <input
                    required
                    type="text"
                    value={formDoc.assunto}
                    onChange={(e) => setFormDoc({ ...formDoc, assunto: e.target.value })}
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Texto do Expediente (editável antes da emissão)
                  </label>
                  <textarea
                    rows={10}
                    value={formDoc.textoCorpo}
                    onChange={(e) => setFormDoc({ ...formDoc, textoCorpo: e.target.value })}
                    className="w-full p-3 text-sm font-mono leading-relaxed border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopiarSei()}
                      className="min-h-[40px] inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg whitespace-nowrap"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Copiar HTML SEI
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleBaixarPdfExpediente()}
                      className="min-h-[40px] inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Baixar PDF
                    </button>
                    <button
                      type="button"
                      disabled={preparandoPmrc}
                      onClick={() => void handleIntegrarDocsPmrcExpediente(false)}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-50 rounded-lg whitespace-nowrap"
                    >
                      {preparandoPmrc ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                      Enviar ao Docs PMRC
                    </button>
                    <button
                      type="button"
                      disabled={preparandoPmrc}
                      onClick={() => void handleIntegrarDocsPmrcExpediente(true)}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 disabled:opacity-50 rounded-lg whitespace-nowrap"
                    >
                      <FileJson className="w-3.5 h-3.5" />
                      Exportar (.pmrc.json)
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={salvandoDoc}
                    className="min-h-[40px] px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap"
                  >
                    {salvandoDoc ? 'Registrando...' : 'Salvar no Histórico'}
                  </button>
                </div>
              </form>

              <div>
                <h4 className="text-xs font-semibold text-slate-500 mb-2">
                  Expedientes Registrados ({docsHistorico.length})
                </h4>
                {loadingDocs ? (
                  <p className="text-sm text-slate-500">Carregando histórico...</p>
                ) : docsHistorico.length === 0 ? (
                  <p className="text-sm text-slate-500">Nenhum expediente emitido ainda para este prestador.</p>
                ) : (
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                    {docsHistorico.map((d) => (
                      <div key={d.id} className="p-3 flex items-center justify-between gap-4 text-sm">
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 truncate">{d.assunto}</p>
                          <p className="text-xs text-slate-500">
                            {formatarDataBR(d.dataEmissao)} · {d.tipoDocumento}
                            {d.seiNup ? ` · SEI ${d.seiNup}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setFormDoc({
                              tipoDocumento: d.tipoDocumento,
                              numero: d.numero || '',
                              ano: d.ano,
                              seiNup: d.seiNup || '',
                              destinatario: d.destinatario || '',
                              assunto: d.assunto,
                              textoCorpo: d.textoHtml || '',
                            })
                          }
                          className="px-2.5 py-1 text-xs font-medium text-blue-900 hover:bg-blue-50 border border-slate-200 rounded shrink-0"
                        >
                          Carregar
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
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
