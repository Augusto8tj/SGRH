import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  FileDown,
  FileJson,
  FileText,
  FolderArchive,
  Hourglass,
  Loader2,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserMinus,
  UserX,
  X,
} from 'lucide-react';
import type {
  Candidato,
  CargoVaga,
  FormaDesistencia,
  ItemSolicitacao,
  LoteDesistencia,
  MomentoDesistencia,
  StatusCandidato,
} from '../types/database.ts';
import {
  FORMA_DESISTENCIA_LABELS,
  MOMENTO_DESISTENCIA_LABELS,
  MOTIVOS_DESISTENCIA_RAPIDOS,
  registrarDesistenciaEstruturada,
} from '../services/desistenciasEngine.ts';
import { formatarDataBR, hojeISO } from '../services/domainRules.ts';
import {
  baixarBlob,
  copiarHtmlParaSEI,
  gerarPdfAdmissional,
  gerarPdfTextoOficial,
  gerarZipPacoteAdmissional,
} from '../services/documentEngine.ts';
import { OITO_DOCUMENTOS_ADMISSIONAIS } from '../services/templatesCatalog.ts';
import {
  empossarCandidatoComPonteSGEP,
  registrarAuditoriaLGPD,
} from '../services/rhRepository.ts';
import {
  analisarEstoqueCargosEdital,
  calcularPrazo10DiasCandidato,
  calcularValidadeEdital,
  carregarParametrosEdital,
  efetivarDesclassificacaoEmLote,
  extrairDataHoraDeEventoTexto,
  inferirListaOrigemCandidato,
  registrarDesconvocacaoCandidato,
  registrarFinalDeFilaCandidato,
  registrarRetornoConvocacao,
  salvarParametrosEdital,
  SIGLA_LISTA_CONVOCACAO,
  type ParametrosEditalConvocacao,
  type RadarPrazoCandidato,
  type SolicitacaoComItens,
} from '../services/convocacaoEngine.ts';
import {
  gerarPdfPautaDoDia,
  gerarPdfPedidoFinalDeFila,
  gerarPdfRelatorioDesclassificacao,
  gerarPdfTermoDesistencia,
  gerarTextoRelatorioDesclassificacao,
} from '../services/convocacaoPdfEngine.ts';
import {
  exportarPacoteOfflinePmrcJson,
  montarPayloadInicialPmrc,
  type PmrcBridgeDraftInput,
} from '../services/docsPmrcBridge.ts';
import { ConsultasOficiaisAdmissaoModal } from './ConsultasOficiaisAdmissaoModal.tsx';

const STATUS_LABELS_CURTO: Record<StatusCandidato, string> = {
  habilitado: 'Aguardando',
  convocado: 'Convocado',
  compareceu: 'Compareceu',
  nao_compareceu: 'Não compareceu',
  desistente: 'Desistente',
  documentacao_pendente: 'Doc. pendente',
  apto_posse: 'Apto posse',
  empossado: 'Empossado',
  reclassificado: 'Final de fila',
  eliminado: 'Eliminado',
};

function localizarVinculoProcesso(
  cand: Candidato,
  solicitacoes: SolicitacaoComItens[]
): { solicitacao: SolicitacaoComItens; item: ItemSolicitacao } | undefined {
  const procRef = (cand.seiNup || cand.processoSolicitacao || '').trim().toLowerCase();
  const secRef = (cand.secretariaDestino || '').trim().toLowerCase();
  const cargoRef = cand.cargoNome.trim().toLowerCase();

  for (const sol of solicitacoes) {
    const matchProc =
      procRef &&
      ((sol.seiNup || '').trim().toLowerCase() === procRef ||
        sol.protocolo.trim().toLowerCase() === procRef);
    const matchSec = secRef && sol.secretaria.trim().toLowerCase() === secRef;
    if (!matchProc && !matchSec) continue;

    const item = sol.itens.find(
      (it) => it.cargoNome.trim().toLowerCase() === cargoRef && it.quantidadeAtendida > 0
    );
    if (item) {
      return { solicitacao: sol, item };
    }
  }
  return undefined;
}

// =============================================================================
// INCREMENTO 3: PAUTA DO DIA (BALCÃO DE ATENDIMENTO) + ADMISSÃO / POSSE / ATOS
// =============================================================================

interface PautaDoDiaPanelProps {
  candidatos: Candidato[];
  solicitacoes: SolicitacaoComItens[];
  onReload: () => Promise<void>;
  onOpenDocsPmrc: (draft: PmrcBridgeDraftInput) => void;
  onLoteDesistenciaAtualizado?: (lote: LoteDesistencia) => void;
  onConvocarSubstituto: (params: {
    editalCodigo: string;
    cargoNome: string;
    solicitacaoId?: string;
    itemSolicitacaoId?: string;
    desistenteOrigem?: Candidato;
  }) => void;
  onNotify: (tipo: 'sucesso' | 'erro' | 'info', texto: string) => void;
}

export function PautaDoDiaPanel({
  candidatos,
  solicitacoes,
  onReload,
  onOpenDocsPmrc,
  onLoteDesistenciaAtualizado,
  onConvocarSubstituto,
  onNotify,
}: PautaDoDiaPanelProps) {
  // Agrupa todos os convocados por data extraída de eventoComparecimento
  const agendamentosPorData = useMemo(() => {
    const mapa = new Map<string, Array<{ horaHHMM: string; candidato: Candidato }>>();
    for (const c of candidatos) {
      if (!c.eventoComparecimento) continue;
      const parsed = extrairDataHoraDeEventoTexto(c.eventoComparecimento);
      if (!parsed) continue;
      const arr = mapa.get(parsed.dataIso) ?? [];
      arr.push({ horaHHMM: parsed.horaHHMM, candidato: c });
      mapa.set(parsed.dataIso, arr);
    }
    for (const [k, arr] of mapa.entries()) {
      arr.sort((a, b) => a.horaHHMM.localeCompare(b.horaHHMM) || a.candidato.nome.localeCompare(b.candidato.nome));
      mapa.set(k, arr);
    }
    return mapa;
  }, [candidatos]);

  const datasComAgenda = useMemo(
    () => Array.from(agendamentosPorData.keys()).sort((a, b) => a.localeCompare(b)),
    [agendamentosPorData]
  );

  const dataInicialSugerida = useMemo(() => {
    const hoje = hojeISO();
    if (agendamentosPorData.has(hoje)) return hoje;
    const futura = datasComAgenda.find((d) => d >= hoje);
    if (futura) return futura;
    return datasComAgenda[datasComAgenda.length - 1] || hoje;
  }, [agendamentosPorData, datasComAgenda]);

  const [dataSelecionada, setDataSelecionada] = useState(dataInicialSugerida);
  const [busca, setBusca] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [gerandoPauta, setGerandoPauta] = useState(false);

  // Modais do Balcão
  const [candDocsModal, setCandDocsModal] = useState<Candidato | null>(null);
  const [candConsultasModal, setCandConsultasModal] = useState<Candidato | null>(null);
  const [gerandoDocAdm, setGerandoDocAdm] = useState<string | null>(null);

  const [candPosseModal, setCandPosseModal] = useState<Candidato | null>(null);
  const [posseMatricula, setPosseMatricula] = useState('');
  const [posseRegime, setPosseRegime] = useState<'estatutario' | 'temporario' | 'comissionado'>('estatutario');
  const [posseDataNomeacao, setPosseDataNomeacao] = useState(() => hojeISO());
  const [posseDataPosse, setPosseDataPosse] = useState(() => hojeISO());
  const [posseDataExercicio, setPosseDataExercicio] = useState(() => hojeISO());
  const [posseSecretaria, setPosseSecretaria] = useState('');
  const [posseSei, setPosseSei] = useState('');
  const [salvandoPosse, setSalvandoPosse] = useState(false);

  const [atoModal, setAtoModal] = useState<{
    tipo: 'desistencia' | 'final_fila' | 'desconvocacao';
    candidato: Candidato;
  } | null>(null);
  const [atoMotivo, setAtoMotivo] = useState('');
  const [atoDevolverVaga, setAtoDevolverVaga] = useState(true);
  const [atoIncluirLoteDia, setAtoIncluirLoteDia] = useState(true);
  const [atoMomentoDesist, setAtoMomentoDesist] = useState<MomentoDesistencia>('convocacao');
  const [atoFormaDesist, setAtoFormaDesist] = useState<FormaDesistencia>('balcao_termo');
  const [processandoAto, setProcessandoAto] = useState(false);
  const [atoConcluidoDoc, setAtoConcluidoDoc] = useState<{
    titulo: string;
    nomeArquivo: string;
    blob: Blob;
    draftPmrc: PmrcBridgeDraftInput;
    substitutoTarget?: {
      editalCodigo: string;
      cargoNome: string;
      solicitacaoId?: string;
      itemSolicitacaoId?: string;
      desistenteOrigem?: Candidato;
    };
  } | null>(null);

  const itensDoDia = useMemo(() => {
    const base = agendamentosPorData.get(dataSelecionada) ?? [];
    const termo = busca.trim().toLowerCase();
    if (!termo) return base;
    return base.filter(
      ({ candidato }) =>
        candidato.nome.toLowerCase().includes(termo) ||
        candidato.cargoNome.toLowerCase().includes(termo) ||
        (candidato.secretariaDestino || '').toLowerCase().includes(termo) ||
        (candidato.seiNup || '').toLowerCase().includes(termo)
    );
  }, [agendamentosPorData, dataSelecionada, busca]);

  const resumoDia = useMemo(() => {
    const todos = agendamentosPorData.get(dataSelecionada) ?? [];
    let aguardando = 0;
    let compareceram = 0;
    let empossados = 0;
    for (const { candidato } of todos) {
      if (candidato.status === 'convocado' || candidato.status === 'documentacao_pendente') aguardando++;
      else if (candidato.status === 'compareceu' || candidato.status === 'apto_posse') compareceram++;
      else if (candidato.status === 'empossado') empossados++;
    }
    return { total: todos.length, aguardando, compareceram, empossados };
  }, [agendamentosPorData, dataSelecionada]);

  async function handleExportarPauta(acao: 'pdf' | 'docs_pmrc' | 'json') {
    if (itensDoDia.length === 0) return;
    setGerandoPauta(true);
    try {
      const { blob, nomeArquivo, conteudoTexto } = await gerarPdfPautaDoDia({
        dataIso: dataSelecionada,
        itens: itensDoDia,
      });
      const draft: PmrcBridgeDraftInput = {
        idExterno: `SGRH-PAUTA-${dataSelecionada}`,
        numeroExterno: dataSelecionada,
        titulo: `Pauta de Atendimento de Convocados — ${formatarDataBR(dataSelecionada)}`,
        assunto: `Lista de presença e atendimento (${itensDoDia.length} convocado(s))`,
        processoSei: itensDoDia.find((i) => i.candidato.seiNup)?.candidato.seiNup || '',
        secretaria: 'Secretaria Municipal de Administração',
        categoriaOrigem: 'DECLARACAO_FUNCIONAL',
        tipoDocumentoSugerido: 'PAUTA_ATENDIMENTO',
        servidorAlvo: {
          nome: `${itensDoDia.length} candidato(s) agendados`,
          matricula: '',
          cargo: itensDoDia[0]?.candidato.cargoNome || '',
        },
        dataDocumento: dataSelecionada,
        conteudoTexto,
        dadosEstruturados: {
          tipoMovimentacao: 'Pauta de Atendimento de Convocação',
          vigenciaInicio: formatarDataBR(dataSelecionada),
          lotacao: 'Departamento de Recursos Humanos (DRH)',
          quantidadeConvocados: itensDoDia.length,
        },
        pdfNomeArquivo: nomeArquivo,
        pdfBlob: blob,
      };

      if (acao === 'pdf') {
        baixarBlob(blob, nomeArquivo);
        await registrarAuditoriaLGPD({
          acao: 'exportar_pdf',
          entidade: 'convocacoes',
          resumo: `PDF Pauta do Dia gerado (${formatarDataBR(dataSelecionada)} — ${itensDoDia.length} candidato(s))`,
        });
        onNotify('sucesso', `Pauta do dia baixada: ${nomeArquivo}`);
      } else if (acao === 'json') {
        const res = await exportarPacoteOfflinePmrcJson(montarPayloadInicialPmrc(draft), blob);
        onNotify('sucesso', `Pacote offline ${res.nomeArquivo} baixado (PMRC_BRIDGE_V1).`);
      } else {
        onOpenDocsPmrc(draft);
      }
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao gerar a Pauta do Dia.');
    } finally {
      setGerandoPauta(false);
    }
  }

  async function handleCheckinRapido(
    cand: Candidato,
    novoStatus: 'compareceu' | 'apto_posse' | 'documentacao_pendente'
  ) {
    if (!cand.id) return;
    setBusyId(cand.id);
    try {
      await registrarRetornoConvocacao({
        candidato: cand,
        novoStatus,
        observacaoAdicional: 'Check-in registrado pelo Balcão / Pauta do Dia',
      });
      onNotify('sucesso', `${cand.nome}: ${STATUS_LABELS_CURTO[novoStatus]}.`);
      await onReload();
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao atualizar presença.');
    } finally {
      setBusyId(null);
    }
  }

  function abrirModalPosse(cand: Candidato) {
    setCandPosseModal(cand);
    setPosseMatricula('');
    setPosseRegime(cand.tipoConvocacao === 'temporaria' ? 'temporario' : 'estatutario');
    setPosseDataNomeacao(hojeISO());
    setPosseDataPosse(hojeISO());
    setPosseDataExercicio(hojeISO());
    setPosseSecretaria(cand.secretariaDestino || 'Secretaria Municipal de Administração');
    setPosseSei(cand.seiNup || cand.processoSolicitacao || '');
  }

  async function handleConfirmarPosse(e: React.FormEvent) {
    e.preventDefault();
    if (!candPosseModal) return;
    setSalvandoPosse(true);
    try {
      const admissaoId = await empossarCandidatoComPonteSGEP({
        candidato: candPosseModal,
        matricula: posseMatricula || undefined,
        regimeJuridico: posseRegime,
        dataNomeacao: posseDataNomeacao || undefined,
        dataPosse: posseDataPosse,
        dataExercicio: posseDataExercicio,
        secretaria: posseSecretaria.trim() || 'Secretaria Municipal de Administração',
        seiNup: posseSei || undefined,
      });

      const corpoTermo = [
        `TERMO DE POSSE E ENTRADA EM EXERCÍCIO`,
        '',
        `Servidor(a): ${candPosseModal.nome.toUpperCase()}`,
        `CPF: ${candPosseModal.cpfMascarado} · Matrícula: ${posseMatricula || 'Em emissão'}`,
        `Cargo: ${candPosseModal.cargoNome} (${candPosseModal.editalCodigo})`,
        `Lotação: ${posseSecretaria}`,
        `Regime Jurídico: ${posseRegime.toUpperCase()}`,
        `Data de Posse: ${formatarDataBR(posseDataPosse)} · Início de Exercício: ${formatarDataBR(posseDataExercicio)}`,
        posseSei ? `Processo SEI: ${posseSei}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      const pdfBlob = await gerarPdfTextoOficial({
        titulo: 'TERMO DE POSSE E ENTRADA EM EXERCÍCIO',
        subtitulo: `${candPosseModal.cargoNome} · ${posseSecretaria}`,
        corpo: corpoTermo,
      });
      const nomeArq = `Termo_Posse_${candPosseModal.nome.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 30)}_${posseDataPosse}.pdf`;

      const draft: PmrcBridgeDraftInput = {
        idExterno: `SGRH-POSSE-${admissaoId}`,
        numeroExterno: posseMatricula || admissaoId,
        titulo: `Termo de Posse e Exercício — ${candPosseModal.nome}`,
        assunto: `Posse no cargo de ${candPosseModal.cargoNome} (${posseSecretaria})`,
        processoSei: posseSei,
        secretaria: posseSecretaria,
        categoriaOrigem: 'TERMO_POSSE_EXERCICIO',
        tipoDocumentoSugerido: 'TERMO_POSSE',
        servidorAlvo: {
          nome: candPosseModal.nome,
          matricula: posseMatricula,
          cargo: candPosseModal.cargoNome,
        },
        dataDocumento: posseDataPosse,
        conteudoTexto: corpoTermo,
        dadosEstruturados: {
          tipoMovimentacao: 'Posse e Entrada em Exercício (Ponte SGEP)',
          vigenciaInicio: formatarDataBR(posseDataExercicio),
          lotacao: posseSecretaria,
          vinculo: posseRegime === 'estatutario' ? 'Estatutário Efetivo' : posseRegime,
          baseLegal: `Estatuto dos Servidores Públicos Municipais / ${candPosseModal.editalCodigo}`,
        },
        pdfNomeArquivo: nomeArq,
        pdfBlob,
      };

      onNotify(
        'sucesso',
        `Posse registrada para ${candPosseModal.nome} com ponte SGEP criada! Você pode enviar o Termo de Posse ao Docs PMRC agora.`
      );
      setCandPosseModal(null);
      await onReload();
      onOpenDocsPmrc(draft);
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao registrar posse.');
    } finally {
      setSalvandoPosse(false);
    }
  }

  async function handleConfirmarAtoBalcao(e: React.FormEvent) {
    e.preventDefault();
    if (!atoModal) return;
    setProcessandoAto(true);
    try {
      const { tipo, candidato } = atoModal;
      const edParams = carregarParametrosEdital(candidato.editalCodigo);
      const vinculo = atoDevolverVaga ? localizarVinculoProcesso(candidato, solicitacoes) : undefined;
      const dataIso = hojeISO();

      if (tipo === 'desconvocacao') {
        const motivoLimpo = atoMotivo.trim();
        if (!motivoLimpo) {
          onNotify('erro', 'Informe as observações / motivo da desconvocação para registrar no histórico.');
          setProcessandoAto(false);
          return;
        }
        const { vagaDevolvida } = await registrarDesconvocacaoCandidato({
          candidato,
          motivoObservacao: motivoLimpo,
          devolverVagaSolicitacao: vinculo,
        });
        onNotify(
          'sucesso',
          `${candidato.nome} desconvocado(a): convocação arquivada no histórico e candidato retornou para "Apto para Convocação"${
            vagaDevolvida && vinculo ? ` (1 vaga devolvida ao proc. ${vinculo.solicitacao.protocolo})` : ''
          }.`
        );
      } else if (tipo === 'desistencia') {
        const motivoEfetivo =
          atoMotivo.trim() || 'Desistência voluntária formalizada no balcão DRH';
        const momentoEfetivo: MomentoDesistencia =
          atoMomentoDesist ||
          (candidato.compareceu ? 'apos_comparecimento' : 'convocacao');
        const { loteVinculado } = await registrarDesistenciaEstruturada({
          candidato,
          dataDesistencia: dataIso,
          momento: momentoEfetivo,
          forma: atoFormaDesist,
          motivo: motivoEfetivo,
          termoAssinado: true,
          devolverVagaSolicitacao: vinculo,
          incluirNoLoteDoDia: atoIncluirLoteDia,
        });
        if (loteVinculado) {
          onLoteDesistenciaAtualizado?.(loteVinculado);
        }
        const { blob, nomeArquivo, conteudoTexto } = await gerarPdfTermoDesistencia({
          candidato,
          editalParams: edParams,
          motivo: motivoEfetivo,
          dataIso,
        });
        baixarBlob(blob, nomeArquivo);

        const draft: PmrcBridgeDraftInput = {
          idExterno: `SGRH-DESIST-${candidato.id || Date.now()}-${dataIso}`,
          numeroExterno: dataIso,
          titulo: `Termo de Desistência Definitiva — ${candidato.nome}`,
          assunto: `Desistência de vaga (${candidato.cargoNome}) — ${edParams.numeroEditalCurto}`,
          processoSei: candidato.seiNup || candidato.processoSolicitacao || '',
          secretaria: candidato.secretariaDestino || 'Secretaria Municipal de Administração',
          categoriaOrigem: 'DECLARACAO_FUNCIONAL',
          tipoDocumentoSugerido: 'TERMO_DESISTENCIA',
          servidorAlvo: {
            nome: candidato.nome,
            matricula: '',
            cargo: candidato.cargoNome,
          },
          dataDocumento: dataIso,
          conteudoTexto,
          dadosEstruturados: {
            tipoMovimentacao: 'Desistência Definitiva de Vaga',
            vigenciaInicio: formatarDataBR(dataIso),
            lotacao: candidato.secretariaDestino || 'Departamento de Recursos Humanos',
            baseLegal: `Edital ${edParams.numeroEditalCurto}`,
          },
          pdfNomeArquivo: nomeArquivo,
          pdfBlob: blob,
        };

        setAtoConcluidoDoc({
          titulo: loteVinculado
            ? `Termo de Desistência registrado e incluído no ${loteVinculado.titulo}`
            : 'Termo de Desistência registrado e baixado',
          nomeArquivo,
          blob,
          draftPmrc: draft,
          substitutoTarget: {
            editalCodigo: candidato.editalCodigo,
            cargoNome: candidato.cargoNome,
            solicitacaoId: vinculo?.solicitacao.id,
            itemSolicitacaoId: vinculo?.item.id,
            desistenteOrigem: candidato,
          },
        });
        onNotify(
          'sucesso',
          `Desistência registrada para ${candidato.nome}${
            loteVinculado ? ` e adicionada ao ${loteVinculado.titulo}` : ''
          } com PDF baixado.`
        );
      } else {
        const candidatosMesmoCargo = candidatos.filter(
          (c) => c.editalCodigo === candidato.editalCodigo && c.cargoNome === candidato.cargoNome
        );
        const { novaPosicao, lista } = await registrarFinalDeFilaCandidato({
          candidato,
          todosCandidatosCargo: candidatosMesmoCargo,
          observacaoAdicional: atoMotivo.trim() || 'Pedido de final de fila protocolado no DRH',
          devolverVagaSolicitacao: vinculo,
        });
        const { blob, nomeArquivo, conteudoTexto } = await gerarPdfPedidoFinalDeFila({
          candidato,
          editalParams: edParams,
          novaPosicao,
          lista,
          motivo: atoMotivo,
          dataIso,
        });
        baixarBlob(blob, nomeArquivo);

        const draft: PmrcBridgeDraftInput = {
          idExterno: `SGRH-FINALFILA-${candidato.id || Date.now()}-${dataIso}`,
          numeroExterno: dataIso,
          titulo: `Requerimento de Final de Fila — ${candidato.nome}`,
          assunto: `Reclassificação para final de fila (${novaPosicao}º ${SIGLA_LISTA_CONVOCACAO[lista]}) — ${candidato.cargoNome}`,
          processoSei: candidato.seiNup || candidato.processoSolicitacao || '',
          secretaria: candidato.secretariaDestino || 'Secretaria Municipal de Administração',
          categoriaOrigem: 'DECLARACAO_FUNCIONAL',
          tipoDocumentoSugerido: 'REQUERIMENTO_FINAL_FILA',
          servidorAlvo: {
            nome: candidato.nome,
            matricula: '',
            cargo: candidato.cargoNome,
          },
          dataDocumento: dataIso,
          conteudoTexto,
          dadosEstruturados: {
            tipoMovimentacao: 'Reclassificação — Pedido de Final de Fila',
            vigenciaInicio: formatarDataBR(dataIso),
            novaClassificacao: `${novaPosicao}º (${SIGLA_LISTA_CONVOCACAO[lista]})`,
            lotacao: candidato.secretariaDestino || 'Departamento de Recursos Humanos',
            baseLegal: `Edital ${edParams.numeroEditalCurto}`,
          },
          pdfNomeArquivo: nomeArquivo,
          pdfBlob: blob,
        };

        setAtoConcluidoDoc({
          titulo: `Final de Fila registrado (reclassificado para ${novaPosicao}º)`,
          nomeArquivo,
          blob,
          draftPmrc: draft,
          substitutoTarget: {
            editalCodigo: candidato.editalCodigo,
            cargoNome: candidato.cargoNome,
            solicitacaoId: vinculo?.solicitacao.id,
            itemSolicitacaoId: vinculo?.item.id,
          },
        });
        onNotify(
          'sucesso',
          `${candidato.nome} movido para o final da fila (${novaPosicao}º ${SIGLA_LISTA_CONVOCACAO[lista]}) e PDF baixado.`
        );
      }

      setAtoModal(null);
      setAtoMotivo('');
      await onReload();
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao processar o ato no balcão.');
    } finally {
      setProcessandoAto(false);
    }
  }

  async function handleBaixarZip8Docs(cand: Candidato) {
    setGerandoDocAdm('zip');
    try {
      const { blob, nomeArquivo, quantidade } = await gerarZipPacoteAdmissional(cand);
      baixarBlob(blob, nomeArquivo);
      await registrarAuditoriaLGPD({
        acao: 'exportar_zip',
        entidade: 'candidatos',
        entidadeId: cand.id,
        resumo: `Pacote admissional (${quantidade} PDFs) gerado pelo Balcão para ${cand.nome}`,
      });
      onNotify('sucesso', `Pacote ZIP com ${quantidade} documentos baixado.`);
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao gerar pacote admissional.');
    } finally {
      setGerandoDocAdm(null);
    }
  }

  async function handleDocAdmissionalIndividual(
    cand: Candidato,
    specIdx: number,
    modo: 'pdf' | 'docs_pmrc' | 'json'
  ) {
    const spec = OITO_DOCUMENTOS_ADMISSIONAIS[specIdx];
    if (!spec) return;
    setGerandoDocAdm(`${spec.codigoArquivo}_${modo}`);
    try {
      const blob = await gerarPdfAdmissional(spec, cand);
      const nomeLimpo = cand.nome.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 28);
      const nomeArquivo = `${nomeLimpo}_${spec.codigoArquivo}.pdf`;
      const draft: PmrcBridgeDraftInput = {
        idExterno: `SGRH-ADM-${cand.id || Date.now()}-${spec.codigoArquivo}`,
        numeroExterno: hojeISO(),
        titulo: `${spec.titulo} — ${cand.nome}`,
        assunto: `${spec.titulo} (${cand.cargoNome})`,
        processoSei: cand.seiNup || cand.processoSolicitacao || '',
        secretaria: cand.secretariaDestino || 'Secretaria Municipal de Administração',
        categoriaOrigem: 'DECLARACAO_FUNCIONAL',
        tipoDocumentoSugerido: spec.codigoArquivo.toUpperCase(),
        servidorAlvo: {
          nome: cand.nome,
          matricula: '',
          cargo: cand.cargoNome,
        },
        dataDocumento: hojeISO(),
        conteudoTexto: `${spec.titulo}\nCandidato: ${cand.nome}\nCargo: ${cand.cargoNome}\nEdital: ${cand.editalCodigo}\n\n${spec.paragrafos.join('\n\n')}`,
        dadosEstruturados: {
          tipoMovimentacao: spec.titulo,
          lotacao: cand.secretariaDestino || 'Departamento de Recursos Humanos',
          baseLegal: cand.editalCodigo,
        },
        pdfNomeArquivo: nomeArquivo,
        pdfBlob: blob,
      };

      if (modo === 'pdf') {
        baixarBlob(blob, nomeArquivo);
        onNotify('sucesso', `PDF baixado: ${nomeArquivo}`);
      } else if (modo === 'json') {
        const res = await exportarPacoteOfflinePmrcJson(montarPayloadInicialPmrc(draft), blob);
        onNotify('sucesso', `Pacote offline ${res.nomeArquivo} baixado.`);
      } else {
        setCandDocsModal(null);
        onOpenDocsPmrc(draft);
      }
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao gerar documento admissional.');
    } finally {
      setGerandoDocAdm(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* KPIs do Dia */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Agendados em {formatarDataBR(dataSelecionada)}</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{resumoDia.total}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Aguardando chegada</p>
          <p className="text-2xl font-bold text-blue-900 mt-1">{resumoDia.aguardando}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Compareceram / Aptos</p>
          <p className="text-2xl font-bold text-emerald-700 mt-1">{resumoDia.compareceram}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Empossados</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{resumoDia.empossados}</p>
        </div>
      </div>

      {/* Banner pós-ato (Termo de Desistência / Final de Fila) com Docs PMRC + Substituto */}
      {atoConcluidoDoc && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <p className="text-sm font-bold text-emerald-950">{atoConcluidoDoc.titulo}</p>
            <p className="text-xs text-emerald-800 mt-0.5">
              Arquivo gerado: <span className="font-mono">{atoConcluidoDoc.nomeArquivo}</span>.
              Envie ao Docs PMRC ou avance para convocar o substituto.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onOpenDocsPmrc(atoConcluidoDoc.draftPmrc)}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              Enviar ao Docs PMRC
            </button>
            <button
              type="button"
              onClick={async () => {
                const res = await exportarPacoteOfflinePmrcJson(
                  montarPayloadInicialPmrc(atoConcluidoDoc.draftPmrc),
                  atoConcluidoDoc.blob
                );
                onNotify('sucesso', `Pacote offline ${res.nomeArquivo} baixado.`);
              }}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
            >
              <FileJson className="w-3.5 h-3.5" />
              Exportar (.pmrc.json)
            </button>
            {atoConcluidoDoc.substitutoTarget && (
              <button
                type="button"
                onClick={() => {
                  const target = atoConcluidoDoc.substitutoTarget!;
                  setAtoConcluidoDoc(null);
                  onConvocarSubstituto(target);
                }}
                className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-900 bg-white border border-emerald-300 hover:bg-emerald-100 rounded-lg whitespace-nowrap"
              >
                <span>Chamar substituto</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setAtoConcluidoDoc(null)}
              aria-label="Fechar aviso"
              className="p-1.5 text-emerald-800 hover:text-emerald-950"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Barra da Pauta do Dia */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <label htmlFor="pauta-data" className="text-xs font-semibold text-slate-700 whitespace-nowrap">
                Data do Balcão:
              </label>
              <input
                id="pauta-data"
                type="date"
                value={dataSelecionada}
                onChange={(e) => setDataSelecionada(e.target.value)}
                className="min-h-[40px] px-3 text-sm border border-slate-300 rounded-lg bg-white tabular-nums"
              />
            </div>

            {datasComAgenda.length > 0 && (
              <select
                aria-label="Atalho para dias com convocados agendados"
                value={datasComAgenda.includes(dataSelecionada) ? dataSelecionada : ''}
                onChange={(e) => e.target.value && setDataSelecionada(e.target.value)}
                className="min-h-[40px] px-3 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 tabular-nums"
              >
                <option value="">Dias com pauta ({datasComAgenda.length})...</option>
                {datasComAgenda.map((d) => (
                  <option key={d} value={d}>
                    {formatarDataBR(d)} — {(agendamentosPorData.get(d) ?? []).length} agendado(s)
                  </option>
                ))}
              </select>
            )}

            <div className="relative min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Filtrar na pauta..."
                className="w-full min-h-[40px] pl-9 pr-3 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={itensDoDia.length === 0 || gerandoPauta}
              onClick={() => void handleExportarPauta('pdf')}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg whitespace-nowrap"
            >
              {gerandoPauta ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4 text-blue-900" />}
              <span>Imprimir Pauta (PDF)</span>
            </button>
            <button
              type="button"
              disabled={itensDoDia.length === 0 || gerandoPauta}
              onClick={() => void handleExportarPauta('docs_pmrc')}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-50 rounded-lg whitespace-nowrap"
            >
              <Send className="w-4 h-4" />
              <span>Enviar ao Docs PMRC</span>
            </button>
            <button
              type="button"
              disabled={itensDoDia.length === 0 || gerandoPauta}
              onClick={() => void handleExportarPauta('json')}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg whitespace-nowrap"
            >
              <FileJson className="w-4 h-4 text-slate-600" />
              <span>.pmrc.json</span>
            </button>
          </div>
        </div>

        {/* Tabela Cronológica do Balcão */}
        <div className="overflow-x-auto border-t border-slate-200 -mx-5 px-5 pt-4">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                <th className="py-2.5 px-3">Hora</th>
                <th className="py-2.5 px-3">Candidato / Cargo</th>
                <th className="py-2.5 px-3">Secretaria / SEI</th>
                <th className="py-2.5 px-3">Situação</th>
                <th className="py-2.5 px-3 text-right">Ações do Balcão (Admissão &amp; Posse)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {itensDoDia.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-sm text-slate-500">
                    Nenhum candidato agendado para <strong>{formatarDataBR(dataSelecionada)}</strong>.
                    {datasComAgenda.length > 0
                      ? ' Use o seletor "Dias com pauta" acima para abrir um dia com atendimento marcado.'
                      : ' Efetive uma convocação na aba Nova Convocação para preencher a pauta do balcão.'}
                  </td>
                </tr>
              ) : (
                itensDoDia.map(({ horaHHMM, candidato }) => {
                  const busy = busyId === candidato.id;
                  const lista = inferirListaOrigemCandidato(candidato);
                  return (
                    <tr key={candidato.id || candidato.cpf} className="hover:bg-slate-50/70 align-middle">
                      <td className="py-3 px-3 font-mono font-bold text-blue-900 tabular-nums whitespace-nowrap">
                        {horaHHMM}
                      </td>
                      <td className="py-3 px-3">
                        <p className="font-semibold text-slate-900 text-xs sm:text-sm">
                          {candidato.nome}
                        </p>
                        <p className="text-xs text-slate-500 tabular-nums">
                          {candidato.cargoNome} · {SIGLA_LISTA_CONVOCACAO[lista]} · CPF{' '}
                          {candidato.cpfMascarado}
                        </p>
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-700">
                        <p className="font-medium text-slate-900">
                          {candidato.secretariaDestino || 'Não vinculada'}
                        </p>
                        <p className="text-slate-500 font-mono">
                          {candidato.seiNup || candidato.processoSolicitacao || '-'}
                        </p>
                      </td>
                      <td className="py-3 px-3 text-xs font-semibold">
                        <span
                          className={
                            candidato.status === 'empossado' || candidato.status === 'apto_posse'
                              ? 'text-emerald-700'
                              : candidato.status === 'nao_compareceu' || candidato.status === 'desistente'
                                ? 'text-red-700'
                                : candidato.status === 'reclassificado'
                                  ? 'text-amber-800'
                                  : 'text-blue-900'
                          }
                        >
                          {STATUS_LABELS_CURTO[candidato.status] || candidato.status}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          {candidato.status !== 'empossado' && (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleCheckinRapido(candidato, 'compareceu')}
                                className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded whitespace-nowrap disabled:opacity-50"
                              >
                                <UserCheck className="w-3.5 h-3.5" />
                                Compareceu
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleCheckinRapido(candidato, 'apto_posse')}
                                className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-900 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded whitespace-nowrap disabled:opacity-50"
                              >
                                <ClipboardCheck className="w-3.5 h-3.5" />
                                Doc. OK
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => setCandConsultasModal(candidato)}
                            title="Consultar CPF na Receita Federal e Vínculos no TCE-RJ com cópia rápida"
                            className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-blue-900 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded whitespace-nowrap"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                            Receita / TCE
                          </button>
                          <button
                            type="button"
                            onClick={() => setCandDocsModal(candidato)}
                            className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded whitespace-nowrap"
                          >
                            <FolderArchive className="w-3.5 h-3.5 text-blue-900" />
                            8 Docs Adm.
                          </button>
                          {candidato.status !== 'empossado' && (
                            <>
                              <button
                                type="button"
                                onClick={() => abrirModalPosse(candidato)}
                                className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded whitespace-nowrap"
                              >
                                <Award className="w-3.5 h-3.5" />
                                Posse (SGEP)
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setAtoMotivo('');
                                  setAtoDevolverVaga(true);
                                  setAtoModal({ tipo: 'final_fila', candidato });
                                }}
                                className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded whitespace-nowrap"
                              >
                                <UserMinus className="w-3.5 h-3.5" />
                                Final de Fila
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setAtoMotivo('');
                                  setAtoDevolverVaga(true);
                                  setAtoModal({ tipo: 'desconvocacao', candidato });
                                }}
                                title="Arquivar convocação vigente no histórico e retornar candidato a Apto para Convocação"
                                className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-indigo-900 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 rounded whitespace-nowrap"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                Desconvocar
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const jaComp =
                                    candidato.compareceu ||
                                    candidato.status === 'compareceu' ||
                                    candidato.status === 'documentacao_pendente' ||
                                    candidato.status === 'apto_posse';
                                  setAtoMotivo(candidato.desistenciaMotivo || '');
                                  setAtoDevolverVaga(true);
                                  setAtoIncluirLoteDia(true);
                                  setAtoMomentoDesist(jaComp ? 'apos_comparecimento' : 'convocacao');
                                  setAtoFormaDesist(jaComp ? 'apos_retirada_portaria' : 'balcao_termo');
                                  setAtoModal({ tipo: 'desistencia', candidato });
                                }}
                                className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-800 bg-red-50 border border-red-200 hover:bg-red-100 rounded whitespace-nowrap"
                              >
                                <UserX className="w-3.5 h-3.5" />
                                Desistência
                              </button>
                            </>
                          )}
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

      {/* Modal 1: Pacote de 8 Documentos Admissionais + Docs PMRC */}
      {candDocsModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Documentos Admissionais — {candDocsModal.nome}
                </h3>
                <p className="text-xs text-slate-500">
                  {candDocsModal.cargoNome} · Baixe o pacote completo (.zip) ou emita e envie
                  individualmente ao Docs PMRC.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCandDocsModal(null)}
                aria-label="Fechar modal"
                className="p-1.5 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-3">
              <div className="flex justify-between items-center pb-3 border-b border-slate-200">
                <span className="text-xs font-medium text-slate-600">
                  Todos os {OITO_DOCUMENTOS_ADMISSIONAIS.length} PDFs oficiais em uma pasta compactada:
                </span>
                <button
                  type="button"
                  disabled={gerandoDocAdm !== null}
                  onClick={() => void handleBaixarZip8Docs(candDocsModal)}
                  className="min-h-[38px] inline-flex items-center gap-2 px-4 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50 whitespace-nowrap"
                >
                  {gerandoDocAdm === 'zip' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <FolderArchive className="w-4 h-4" />
                  )}
                  Baixar Pacote Completo (.zip)
                </button>
              </div>
              <div className="divide-y divide-slate-200">
                {OITO_DOCUMENTOS_ADMISSIONAIS.map((spec, idx) => (
                  <div
                    key={spec.codigoArquivo}
                    className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div>
                      <p className="text-xs font-semibold text-slate-900">
                        {idx + 1}. {spec.titulo}
                      </p>
                      <p className="text-[11px] text-slate-500">{spec.subtitulo}</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={gerandoDocAdm !== null}
                        onClick={() => void handleDocAdmissionalIndividual(candDocsModal, idx, 'pdf')}
                        className="min-h-[32px] px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded whitespace-nowrap"
                      >
                        PDF
                      </button>
                      <button
                        type="button"
                        disabled={gerandoDocAdm !== null}
                        onClick={() =>
                          void handleDocAdmissionalIndividual(candDocsModal, idx, 'docs_pmrc')
                        }
                        className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded whitespace-nowrap"
                      >
                        <Send className="w-3 h-3" />
                        Docs PMRC
                      </button>
                      <button
                        type="button"
                        disabled={gerandoDocAdm !== null}
                        onClick={() => void handleDocAdmissionalIndividual(candDocsModal, idx, 'json')}
                        className="min-h-[32px] px-2 py-1 text-xs font-medium text-slate-600 bg-white border border-slate-300 hover:bg-slate-50 rounded whitespace-nowrap"
                      >
                        .pmrc.json
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal 2: Ponte Direta de Posse & Exercício (SGEP + Termo de Posse Docs PMRC) */}
      {candPosseModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleConfirmarPosse(e)}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Registrar Posse e Ponte SGEP
                </h3>
                <p className="text-xs text-slate-500">
                  {candPosseModal.nome} · {candPosseModal.cargoNome}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCandPosseModal(null)}
                aria-label="Fechar"
                className="p-1.5 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Matrícula</label>
                <input
                  type="text"
                  placeholder="Ex: 41/2026"
                  value={posseMatricula}
                  onChange={(e) => setPosseMatricula(e.target.value)}
                  className="w-full min-h-[38px] px-3 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Regime</label>
                <select
                  value={posseRegime}
                  onChange={(e) =>
                    setPosseRegime(e.target.value as 'estatutario' | 'temporario' | 'comissionado')
                  }
                  className="w-full min-h-[38px] px-3 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="estatutario">Estatutário (Estágio Probatório +36m)</option>
                  <option value="temporario">Temporário (PSS)</option>
                  <option value="comissionado">Comissionado</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Data Nomeação
                </label>
                <input
                  type="date"
                  value={posseDataNomeacao}
                  onChange={(e) => setPosseDataNomeacao(e.target.value)}
                  className="w-full min-h-[38px] px-3 text-sm border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Data Posse *
                </label>
                <input
                  type="date"
                  required
                  value={posseDataPosse}
                  onChange={(e) => setPosseDataPosse(e.target.value)}
                  className="w-full min-h-[38px] px-3 text-sm border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Início de Exercício *
                </label>
                <input
                  type="date"
                  required
                  value={posseDataExercicio}
                  onChange={(e) => setPosseDataExercicio(e.target.value)}
                  className="w-full min-h-[38px] px-3 text-sm border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Processo SEI</label>
                <input
                  type="text"
                  value={posseSei}
                  onChange={(e) => setPosseSei(e.target.value)}
                  className="w-full min-h-[38px] px-3 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Secretaria de Lotação *
                </label>
                <input
                  type="text"
                  required
                  value={posseSecretaria}
                  onChange={(e) => setPosseSecretaria(e.target.value)}
                  className="w-full min-h-[38px] px-3 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setCandConsultasModal(candPosseModal)}
                className="min-h-[36px] inline-flex items-center gap-1.5 px-3 text-xs font-semibold text-blue-900 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Consultar Receita / TCE-RJ
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCandPosseModal(null)}
                  className="min-h-[38px] px-4 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvandoPosse}
                  className="min-h-[38px] inline-flex items-center gap-2 px-4 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-50"
                >
                  {salvandoPosse && <Loader2 className="w-4 h-4 animate-spin" />}
                  Efetivar Posse e Gerar Termo
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Modal 3: Termo de Desistência, Pedido de Final de Fila ou Desconvocação */}
      {atoModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleConfirmarAtoBalcao(e)}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden"
          >
            <div
              className={`px-5 py-4 border-b border-slate-200 flex items-center justify-between ${
                atoModal.tipo === 'desconvocacao' ? 'bg-indigo-50/60' : ''
              }`}
            >
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {atoModal.tipo === 'desconvocacao'
                    ? 'Desconvocar Candidato'
                    : atoModal.tipo === 'desistencia'
                      ? 'Emitir Termo de Desistência Definitiva'
                      : 'Registrar Pedido de Final de Fila'}
                </h3>
                <p className="text-xs text-slate-500">
                  {atoModal.candidato.nome} · {atoModal.candidato.cargoNome}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAtoModal(null)}
                aria-label="Fechar"
                className="p-1.5 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              {atoModal.tipo === 'desconvocacao' && (
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
                  <p className="font-semibold text-slate-800">
                    Convocação vigente que será arquivada no histórico:
                  </p>
                  <p className="text-slate-600">
                    <strong className="text-slate-800">Evento:</strong>{' '}
                    {atoModal.candidato.eventoComparecimento || 'Não informado'}
                    {atoModal.candidato.numeracaoConvocacao
                      ? ` · Publ. ${atoModal.candidato.numeracaoConvocacao}`
                      : ''}
                  </p>
                  <p className="text-slate-600">
                    <strong className="text-slate-800">Destino / Processo:</strong>{' '}
                    {atoModal.candidato.secretariaDestino || 'Não informado'}
                    {atoModal.candidato.seiNup || atoModal.candidato.processoSolicitacao
                      ? ` · ${atoModal.candidato.seiNup || atoModal.candidato.processoSolicitacao}`
                      : ''}
                  </p>
                </div>
              )}

              <p
                className={`text-xs leading-relaxed ${
                  atoModal.tipo === 'desconvocacao'
                    ? 'text-indigo-950 bg-indigo-50/70 border border-indigo-200/80 rounded-lg px-3 py-2'
                    : 'text-slate-600'
                }`}
              >
                {atoModal.tipo === 'desconvocacao'
                  ? 'A convocação vigente será arquivada no Histórico de Convocações e o candidato voltará automaticamente ao status Apto para Convocação na sua classificação original.'
                  : atoModal.tipo === 'desistencia'
                    ? 'O candidato será marcado como Desistente, o PDF oficial do Termo de Desistência será gerado para assinatura e poderá ser enviado ao Docs PMRC.'
                    : 'O candidato será reclassificado (status Reclassificado) para a última posição disponível de sua lista, liberando a vaga atual e gerando o Requerimento de Final de Fila em PDF.'}
              </p>

              {atoModal.tipo === 'desistencia' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Momento da desistência
                    </label>
                    <select
                      value={atoMomentoDesist}
                      onChange={(e) => setAtoMomentoDesist(e.target.value as MomentoDesistencia)}
                      className="w-full min-h-[36px] px-2.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      {(Object.keys(MOMENTO_DESISTENCIA_LABELS) as MomentoDesistencia[]).map((k) => (
                        <option key={k} value={k}>
                          {MOMENTO_DESISTENCIA_LABELS[k]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Forma de registro
                    </label>
                    <select
                      value={atoFormaDesist}
                      onChange={(e) => setAtoFormaDesist(e.target.value as FormaDesistencia)}
                      className="w-full min-h-[36px] px-2.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      {(Object.keys(FORMA_DESISTENCIA_LABELS) as FormaDesistencia[]).map((k) => (
                        <option key={k} value={k}>
                          {FORMA_DESISTENCIA_LABELS[k]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  {atoModal.tipo === 'desconvocacao'
                    ? 'Observações / Motivo da desconvocação *'
                    : atoModal.tipo === 'desistencia'
                      ? 'Motivo da desistência (gravado nas Observações e no Memorando)'
                      : 'Motivo / Justificativa declarada (opcional)'}
                </label>
                {atoModal.tipo === 'desconvocacao' && (
                  <div className="flex flex-wrap gap-1.5 pb-1">
                    {[
                      'Revogação da solicitação pela secretaria',
                      'Erro de lotação / secretaria',
                      'Reagendamento administrativo da convocação',
                      'Determinação administrativa / judicial',
                    ].map((sug) => (
                      <button
                        key={sug}
                        type="button"
                        onClick={() =>
                          setAtoMotivo((prev) =>
                            prev.trim() ? `${prev.trim()} — ${sug}` : sug
                          )
                        }
                        className="text-[11px] font-medium px-2 py-0.5 rounded bg-slate-100 hover:bg-indigo-100 text-slate-700 hover:text-indigo-900 border border-slate-200 transition-colors"
                      >
                        + {sug}
                      </button>
                    ))}
                  </div>
                )}
                {atoModal.tipo === 'desistencia' && (
                  <div className="flex flex-wrap gap-1.5 pb-1">
                    {MOTIVOS_DESISTENCIA_RAPIDOS.slice(0, 5).map((sug) => (
                      <button
                        key={sug}
                        type="button"
                        onClick={() => setAtoMotivo(sug)}
                        className="text-[11px] font-medium px-2 py-0.5 rounded bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-900 border border-slate-200 transition-colors text-left"
                      >
                        {sug}
                      </button>
                    ))}
                  </div>
                )}
                <textarea
                  rows={3}
                  required={atoModal.tipo === 'desconvocacao'}
                  value={atoMotivo}
                  onChange={(e) => setAtoMotivo(e.target.value)}
                  placeholder={
                    atoModal.tipo === 'desconvocacao'
                      ? 'Descreva o fato ou justificativa da desconvocação para registro no histórico...'
                      : atoModal.tipo === 'desistencia'
                        ? 'Ex: Assumiu outro vínculo público ou incompatibilidade de horário...'
                        : 'Ex: Solicita final de fila por motivo pessoal/acadêmico...'
                  }
                  className={`w-full p-3 text-sm border rounded-lg ${
                    atoModal.tipo === 'desconvocacao'
                      ? 'border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-900/20 focus:border-indigo-700'
                      : 'border-slate-300'
                  }`}
                />
              </div>
              <div className="space-y-2">
                {atoModal.tipo === 'desistencia' && (
                  <label className="flex items-start gap-2 text-xs text-slate-800 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={atoIncluirLoteDia}
                      onChange={(e) => setAtoIncluirLoteDia(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-blue-900"
                    />
                    <span>
                      Incluir automaticamente no <strong>Lote de Desistentes de hoje</strong> deste edital (para Memorando e Decreto)
                    </span>
                  </label>
                )}
                <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={atoDevolverVaga}
                    onChange={(e) => setAtoDevolverVaga(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300"
                  />
                  <span>
                    Devolver automaticamente 1 vaga ao processo da secretaria vinculado (se houver)
                  </span>
                </label>
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAtoModal(null)}
                className="min-h-[38px] px-4 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={
                  processandoAto || (atoModal.tipo === 'desconvocacao' && !atoMotivo.trim())
                }
                className={`min-h-[38px] inline-flex items-center gap-2 px-4 text-sm font-semibold text-white rounded-lg disabled:opacity-50 ${
                  atoModal.tipo === 'desconvocacao'
                    ? 'bg-indigo-700 hover:bg-indigo-800'
                    : atoModal.tipo === 'desistencia'
                      ? 'bg-red-700 hover:bg-red-800'
                      : 'bg-amber-700 hover:bg-amber-800'
                }`}
              >
                {processandoAto && <Loader2 className="w-4 h-4 animate-spin" />}
                {atoModal.tipo === 'desconvocacao'
                  ? 'Confirmar Desconvocação'
                  : atoModal.tipo === 'desistencia'
                    ? 'Confirmar Desistência e Baixar PDF'
                    : 'Confirmar Final de Fila e Baixar PDF'}
              </button>
            </div>
          </form>
        </div>
      )}
      <ConsultasOficiaisAdmissaoModal
        candidato={candConsultasModal}
        onClose={() => setCandConsultasModal(null)}
        onNotify={onNotify}
        onSaved={onReload}
      />
    </div>
  );
}

// =============================================================================
// INCREMENTOS 1 & 5: RADAR DO PRAZO DE 10 DIAS + VALIDADE DO EDITAL & ESTOQUE
// =============================================================================

interface RadarPrazosValidadePanelProps {
  candidatos: Candidato[];
  cargos: CargoVaga[];
  solicitacoes: SolicitacaoComItens[];
  editalSelecionado: string;
  editaisDisponiveis: Array<{ codigo: string; total: number; aguardando: number }>;
  onSelectEdital: (codigo: string) => void;
  onParamsEditalAlterados: (editalCodigo: string, novos: ParametrosEditalConvocacao) => void;
  onReload: () => Promise<void>;
  onOpenDocsPmrc: (draft: PmrcBridgeDraftInput) => void;
  onIrParaCargo: (editalCodigo: string, cargoNome: string) => void;
  onNotify: (tipo: 'sucesso' | 'erro' | 'info', texto: string) => void;
}

export function RadarPrazosValidadePanel({
  candidatos,
  cargos,
  solicitacoes,
  editalSelecionado,
  editaisDisponiveis,
  onSelectEdital,
  onParamsEditalAlterados,
  onReload,
  onOpenDocsPmrc,
  onIrParaCargo,
  onNotify,
}: RadarPrazosValidadePanelProps) {
  const [filtroRadar, setFiltroRadar] = useState<'todos' | 'vencido' | 'atencao_3d' | 'no_prazo'>('todos');
  const [selecionadosIds, setSelecionadosIds] = useState<string[]>([]);
  const [processandoDesc, setProcessandoDesc] = useState(false);

  const editalAtual = editalSelecionado || editaisDisponiveis[0]?.codigo || '';
  const [paramsValidade, setParamsValidade] = useState<ParametrosEditalConvocacao>(() =>
    carregarParametrosEdital(editalAtual)
  );

  // Sincroniza quando troca de edital
  React.useEffect(() => {
    if (editalAtual) {
      setParamsValidade(carregarParametrosEdital(editalAtual));
    }
  }, [editalAtual]);

  function atualizarParamValidade(patch: Partial<ParametrosEditalConvocacao>) {
    const atualizado = { ...paramsValidade, ...patch };
    setParamsValidade(atualizado);
    if (editalAtual) {
      salvarParametrosEdital(editalAtual, atualizado);
      onParamsEditalAlterados(editalAtual, atualizado);
    }
  }

  // --- RADAR DE 10 DIAS ---
  const listaRadar = useMemo(() => {
    const prazoPadrao = paramsValidade.prazoComparecimentoDias ?? 10;
    const aguardando = candidatos.filter(
      (c) =>
        (c.status === 'convocado' || c.status === 'documentacao_pendente') &&
        !c.compareceu &&
        !c.naoCompareceu
    );
    const calculados = aguardando.map((c) => {
      const pEd = carregarParametrosEdital(c.editalCodigo);
      return calcularPrazo10DiasCandidato(c, pEd.prazoComparecimentoDias ?? prazoPadrao);
    });
    const ordem = { vencido: 0, atencao_3d: 1, no_prazo: 2, sem_data: 3 };
    return calculados.sort(
      (a, b) =>
        ordem[a.situacao] - ordem[b.situacao] ||
        (a.diasRestantes ?? 9999) - (b.diasRestantes ?? 9999)
    );
  }, [candidatos, paramsValidade.prazoComparecimentoDias]);

  const contadoresRadar = useMemo(() => {
    let vencidos = 0;
    let atencao = 0;
    let noPrazo = 0;
    let semData = 0;
    for (const r of listaRadar) {
      if (r.situacao === 'vencido') vencidos++;
      else if (r.situacao === 'atencao_3d') atencao++;
      else if (r.situacao === 'no_prazo') noPrazo++;
      else semData++;
    }
    return { vencidos, atencao, noPrazo, semData };
  }, [listaRadar]);

  const radarFiltrado = useMemo(() => {
    if (filtroRadar === 'todos') return listaRadar;
    return listaRadar.filter((r) => r.situacao === filtroRadar);
  }, [listaRadar, filtroRadar]);

  const itensSelecionadosRadar = useMemo(() => {
    const set = new Set(selecionadosIds);
    return listaRadar.filter((r) => r.candidato.id && set.has(r.candidato.id));
  }, [listaRadar, selecionadosIds]);

  function toggleSelecao(id: string) {
    setSelecionadosIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function selecionarTodosVencidos() {
    const ids = listaRadar
      .filter((r) => r.situacao === 'vencido' && r.candidato.id)
      .map((r) => r.candidato.id!);
    setSelecionadosIds(ids);
    if (ids.length === 0) {
      onNotify('info', 'Nenhum candidato com prazo de 10 dias vencido no momento.');
    }
  }

  async function handleExportarDesclassificacao(modo: 'pdf' | 'sei' | 'docs_pmrc' | 'json') {
    const alvo =
      itensSelecionadosRadar.length > 0
        ? itensSelecionadosRadar
        : listaRadar.filter((r) => r.situacao === 'vencido');

    if (alvo.length === 0) {
      onNotify('info', 'Selecione ao menos um candidato (ou aguarde prazos vencidos) para emitir o relatório.');
      return;
    }

    setProcessandoDesc(true);
    try {
      const edRef = carregarParametrosEdital(alvo[0].candidato.editalCodigo);
      const dataIso = hojeISO();

      if (modo === 'sei') {
        const texto = gerarTextoRelatorioDesclassificacao({
          itens: alvo,
          editalParams: edRef,
          dataAtoIso: dataIso,
        });
        const ok = await copiarHtmlParaSEI(
          `Relatório de Desclassificação por Não Comparecimento — ${edRef.numeroEditalCurto}`,
          texto,
          alvo[0].candidato.seiNup
        );
        onNotify(
          ok ? 'sucesso' : 'erro',
          ok
            ? 'HTML limpo do Relatório de Desclassificação copiado para colar no SEI.'
            : 'Não foi possível copiar automaticamente.'
        );
        return;
      }

      const { blob, nomeArquivo, conteudoTexto } = await gerarPdfRelatorioDesclassificacao({
        itens: alvo,
        editalParams: edRef,
        dataAtoIso: dataIso,
      });

      const draft: PmrcBridgeDraftInput = {
        idExterno: `SGRH-DESCLASS-${Date.now()}`,
        numeroExterno: dataIso,
        titulo: `Relatório de Desclassificação por Não Comparecimento — ${edRef.tituloPublicacao}`,
        assunto: `Desclassificação de ${alvo.length} candidato(s) por decurso do prazo legal (${edRef.numeroEditalCurto})`,
        processoSei: alvo.find((a) => a.candidato.seiNup)?.candidato.seiNup || '',
        secretaria:
          alvo.find((a) => a.candidato.secretariaDestino)?.candidato.secretariaDestino ||
          'Secretaria Municipal de Administração',
        categoriaOrigem: 'PORTARIA_PESSOAL',
        tipoDocumentoSugerido: 'ATO_DESCLASSIFICACAO',
        servidorAlvo: {
          nome:
            alvo.length === 1
              ? alvo[0].candidato.nome
              : `${alvo[0].candidato.nome} (+${alvo.length - 1} candidato(s))`,
          matricula: '',
          cargo: alvo[0].candidato.cargoNome,
        },
        dataDocumento: dataIso,
        conteudoTexto,
        dadosEstruturados: {
          tipoMovimentacao: 'Desclassificação por Não Comparecimento (Prazo 10 dias)',
          vigenciaInicio: formatarDataBR(dataIso),
          lotacao: 'Departamento de Recursos Humanos (DRH)',
          baseLegal: `Edital ${edRef.numeroEditalCurto} / Portaria ${edRef.portariaPrazo} / ${edRef.capituloItemDesclassificacao}`,
          quantidadeDesclassificados: alvo.length,
        },
        pdfNomeArquivo: nomeArquivo,
        pdfBlob: blob,
      };

      if (modo === 'pdf') {
        baixarBlob(blob, nomeArquivo);
        await registrarAuditoriaLGPD({
          acao: 'exportar_pdf',
          entidade: 'convocacoes',
          resumo: `Relatório de Desclassificação em PDF gerado (${alvo.length} candidato(s))`,
        });
        onNotify('sucesso', `PDF de Desclassificação baixado: ${nomeArquivo}`);
      } else if (modo === 'json') {
        const res = await exportarPacoteOfflinePmrcJson(montarPayloadInicialPmrc(draft), blob);
        onNotify('sucesso', `Pacote offline ${res.nomeArquivo} baixado (PMRC_BRIDGE_V1).`);
      } else {
        onOpenDocsPmrc(draft);
      }
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao gerar Relatório de Desclassificação.');
    } finally {
      setProcessandoDesc(false);
    }
  }

  async function handleEfetivarDesclassificacaoSelecionados() {
    const alvo =
      itensSelecionadosRadar.length > 0
        ? itensSelecionadosRadar
        : listaRadar.filter((r) => r.situacao === 'vencido');
    if (alvo.length === 0) {
      onNotify('info', 'Selecione os candidatos vencidos que deseja desclassificar.');
      return;
    }

    setProcessandoDesc(true);
    try {
      const edRef = carregarParametrosEdital(alvo[0].candidato.editalCodigo);
      const res = await efetivarDesclassificacaoEmLote({
        itens: alvo.map((r) => ({
          candidato: r.candidato,
          radar: r,
          vinculoProcesso: localizarVinculoProcesso(r.candidato, solicitacoes),
        })),
        editalParams: edRef,
      });
      setSelecionadosIds([]);
      onNotify(
        'sucesso',
        `Desclassificação efetivada: ${res.totalDesclassificados} candidato(s) marcado(s) como Não Compareceu e ${res.vagasDevolvidas} vaga(s) devolvida(s) aos processos.`
      );
      await onReload();
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao efetivar desclassificação.');
    } finally {
      setProcessandoDesc(false);
    }
  }

  // --- VALIDADE DO EDITAL & ESGOTAMENTO DE ESTOQUE ---
  const diagnosticoValidade = useMemo(
    () => calcularValidadeEdital(paramsValidade),
    [paramsValidade]
  );

  const estoqueCargos = useMemo(
    () =>
      analisarEstoqueCargosEdital({
        editalCodigo: editalAtual,
        candidatos,
        solicitacoes,
        cargos,
      }),
    [editalAtual, candidatos, solicitacoes, cargos]
  );

  const resumoEstoque = useMemo(() => {
    let esgotados = 0;
    let criticos = 0;
    let saudaveis = 0;
    for (const e of estoqueCargos) {
      if (e.nivelAlerta === 'esgotado') esgotados++;
      else if (e.nivelAlerta === 'critico_baixo') criticos++;
      else saudaveis++;
    }
    return { esgotados, criticos, saudaveis };
  }, [estoqueCargos]);

  return (
    <div className="space-y-6">
      {/* ================================================================= */}
      {/* SEÇÃO 1: RADAR AUTOMÁTICO DO PRAZO DE 10 DIAS                     */}
      {/* ================================================================= */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
              <Hourglass className="w-4 h-4 text-blue-900" />
              Radar Automático do Prazo Legal de Comparecimento (10 dias)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Acompanha automaticamente o prazo a partir da data agendada de cada convocado e gera
              o Relatório de Desclassificação com devolução automática de vagas.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={selecionarTodosVencidos}
              className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-red-800 bg-red-50 border border-red-200 hover:bg-red-100 rounded-lg whitespace-nowrap"
            >
              Selecionar vencidos ({contadoresRadar.vencidos})
            </button>
            <button
              type="button"
              disabled={processandoDesc}
              onClick={() => void handleExportarDesclassificacao('pdf')}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5 text-blue-900" />
              PDF Desclassificação
            </button>
            <button
              type="button"
              disabled={processandoDesc}
              onClick={() => void handleExportarDesclassificacao('sei')}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5" />
              Copiar HTML SEI
            </button>
            <button
              type="button"
              disabled={processandoDesc}
              onClick={() => void handleExportarDesclassificacao('docs_pmrc')}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              Enviar ao Docs PMRC
            </button>
            <button
              type="button"
              disabled={processandoDesc}
              onClick={() => void handleExportarDesclassificacao('json')}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
            >
              <FileJson className="w-3.5 h-3.5" />
              .pmrc.json
            </button>
            <button
              type="button"
              disabled={processandoDesc}
              onClick={() => void handleEfetivarDesclassificacaoSelecionados()}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-50 whitespace-nowrap"
            >
              {processandoDesc ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ShieldAlert className="w-3.5 h-3.5" />
              )}
              Efetivar Desclassificação + Devolver Vagas
            </button>
          </div>
        </div>

        {/* Contadores + Filtro */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-3 border-t border-slate-200 tabular-nums">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
            <span>
              Vencidos (&gt;10d):{' '}
              <strong className="text-red-700">{contadoresRadar.vencidos}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Vencem em até 3 dias:{' '}
              <strong className="text-amber-700">{contadoresRadar.atencao}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              No prazo: <strong className="text-emerald-700">{contadoresRadar.noPrazo}</strong>
            </span>
            {contadoresRadar.semData > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  Sem data extraível:{' '}
                  <strong className="text-slate-800">{contadoresRadar.semData}</strong>
                </span>
              </>
            )}
          </div>

          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 self-start">
            {(
              [
                { id: 'todos', label: `Todos (${listaRadar.length})` },
                { id: 'vencido', label: `Vencidos (${contadoresRadar.vencidos})` },
                { id: 'atencao_3d', label: `Até 3 dias (${contadoresRadar.atencao})` },
                { id: 'no_prazo', label: `No prazo (${contadoresRadar.noPrazo})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFiltroRadar(opt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  filtroRadar === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto border-t border-slate-200 -mx-5 px-5 pt-3">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                <th className="py-2 px-3 w-10">Sel.</th>
                <th className="py-2 px-3">Candidato / Cargo</th>
                <th className="py-2 px-3">Convocado para</th>
                <th className="py-2 px-3">Prazo Final</th>
                <th className="py-2 px-3">Situação do Prazo</th>
                <th className="py-2 px-3">Processo / Secretaria</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 tabular-nums">
              {radarFiltrado.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-sm text-slate-500">
                    Nenhum candidato convocado aguardando retorno neste filtro.
                  </td>
                </tr>
              ) : (
                radarFiltrado.slice(0, 80).map((r) => {
                  const cid = r.candidato.id || r.candidato.cpf;
                  const marcado = Boolean(r.candidato.id && selecionadosIds.includes(r.candidato.id));
                  return (
                    <tr
                      key={cid}
                      className={`hover:bg-slate-50/70 ${
                        r.situacao === 'vencido' ? 'bg-red-50/30' : ''
                      }`}
                    >
                      <td className="py-2.5 px-3">
                        <input
                          type="checkbox"
                          aria-label={`Selecionar ${r.candidato.nome}`}
                          checked={marcado}
                          onChange={() => r.candidato.id && toggleSelecao(r.candidato.id)}
                          className="rounded border-slate-300"
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <p className="font-semibold text-slate-900 text-xs sm:text-sm">
                          {r.candidato.nome}
                        </p>
                        <p className="text-xs text-slate-500">
                          {r.candidato.cargoNome} ·{' '}
                          {SIGLA_LISTA_CONVOCACAO[inferirListaOrigemCandidato(r.candidato)]}
                        </p>
                      </td>
                      <td className="py-2.5 px-3 text-xs text-slate-700">
                        {r.candidato.eventoComparecimento || 'Sem evento'}
                      </td>
                      <td className="py-2.5 px-3 text-xs font-mono text-slate-800">
                        {r.dataLimiteIso ? formatarDataBR(r.dataLimiteIso) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-xs font-semibold">
                        {r.situacao === 'vencido' && (
                          <span className="text-red-700">
                            Vencido há {r.diasVencidos} dia(s)
                          </span>
                        )}
                        {r.situacao === 'atencao_3d' && (
                          <span className="text-amber-700">
                            {r.diasRestantes === 0
                              ? 'Vence hoje'
                              : `Vence em ${r.diasRestantes} dia(s)`}
                          </span>
                        )}
                        {r.situacao === 'no_prazo' && (
                          <span className="text-emerald-700">
                            Restam {r.diasRestantes} dia(s)
                          </span>
                        )}
                        {r.situacao === 'sem_data' && (
                          <span className="text-slate-500">Data não identificada</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-slate-600">
                        <p>{r.candidato.secretariaDestino || 'Não vinculada'}</p>
                        <p className="font-mono text-slate-400">
                          {r.candidato.seiNup || r.candidato.processoSolicitacao || '-'}
                        </p>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ================================================================= */}
      {/* SEÇÃO 2: VALIDADE DO EDITAL & ALERTA DE ESGOTAMENTO DE LISTA      */}
      {/* ================================================================= */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-blue-900" />
              Validade do Edital &amp; Alerta de Esgotamento de Lista
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Controle de homologação, prorrogação constitucional (CF art. 37, III) e cargos com
              reserva baixa ou esgotada.
            </p>
          </div>

          <select
            aria-label="Selecionar edital para painel de validade e estoque"
            value={editalAtual}
            onChange={(e) => onSelectEdital(e.target.value)}
            className="min-h-[40px] px-3 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 max-w-md"
          >
            {editaisDisponiveis.map((ed) => (
              <option key={ed.codigo} value={ed.codigo}>
                {ed.codigo} ({ed.aguardando} aguardando)
              </option>
            ))}
          </select>
        </div>

        {/* Parâmetros editáveis de validade do edital */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-3 border-t border-slate-200 items-end">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Data Homologação
            </label>
            <input
              type="date"
              value={paramsValidade.dataHomologacaoIso || ''}
              onChange={(e) => atualizarParamValidade({ dataHomologacaoIso: e.target.value })}
              className="w-full min-h-[38px] px-2.5 text-sm border border-slate-300 rounded-lg tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Prazo Inicial (anos)
            </label>
            <select
              value={paramsValidade.prazoValidadeAnos ?? 2}
              onChange={(e) => atualizarParamValidade({ prazoValidadeAnos: Number(e.target.value) })}
              className="w-full min-h-[38px] px-2.5 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value={1}>1 ano (prorrogável +1)</option>
              <option value={2}>2 anos (prorrogável +2)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Decreto Prorrogação
            </label>
            <input
              type="text"
              placeholder="Ex: Decreto Nº 4120/2025"
              value={paramsValidade.decretoProrrogacao || ''}
              onChange={(e) => atualizarParamValidade({ decretoProrrogacao: e.target.value })}
              className="w-full min-h-[38px] px-2.5 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="pb-2">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={Boolean(paramsValidade.prorrogado)}
                onChange={(e) => atualizarParamValidade({ prorrogado: e.target.checked })}
                className="rounded border-slate-300"
              />
              Edital já prorrogado
            </label>
          </div>
          <div className="tabular-nums text-xs">
            <p className="text-slate-500 font-medium">Vencimento final:</p>
            <p
              className={`text-sm font-bold mt-0.5 ${
                diagnosticoValidade.situacao === 'vencido' ||
                diagnosticoValidade.situacao === 'critico_30d'
                  ? 'text-red-700'
                  : diagnosticoValidade.situacao === 'atencao_90d'
                    ? 'text-amber-700'
                    : 'text-emerald-700'
              }`}
            >
              {diagnosticoValidade.dataVencimentoFinalIso
                ? formatarDataBR(diagnosticoValidade.dataVencimentoFinalIso)
                : 'Não informado'}
            </p>
          </div>
        </div>

        {/* Diagnóstico textual limpo */}
        <div
          className={`rounded-lg border px-4 py-3 text-xs flex items-center justify-between gap-3 ${
            diagnosticoValidade.situacao === 'vencido' ||
            diagnosticoValidade.situacao === 'critico_30d'
              ? 'bg-red-50 border-red-200 text-red-900'
              : diagnosticoValidade.situacao === 'atencao_90d'
                ? 'bg-amber-50 border-amber-200 text-amber-950'
                : 'bg-slate-50 border-slate-200 text-slate-700'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {diagnosticoValidade.situacao === 'vigente' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>
              <strong>{editalAtual || 'Edital'}:</strong> {diagnosticoValidade.resumoTexto}
            </span>
          </span>
          <span className="tabular-nums whitespace-nowrap text-slate-600">
            Cargos esgotados: <strong className="text-red-700">{resumoEstoque.esgotados}</strong> ·
            Críticos: <strong className="text-amber-700">{resumoEstoque.criticos}</strong> ·
            Saudáveis: <strong className="text-emerald-700">{resumoEstoque.saudaveis}</strong>
          </span>
        </div>

        {/* Tabela de Estoque por Cargo */}
        <div className="overflow-x-auto border-t border-slate-200 -mx-5 px-5 pt-3">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                <th className="py-2 px-3">Cargo do Edital</th>
                <th className="py-2 px-3 text-right">Total</th>
                <th className="py-2 px-3 text-right">Disp. (A.C. / Cota / PcD)</th>
                <th className="py-2 px-3 text-right">Pedidos Secretarias</th>
                <th className="py-2 px-3 text-right">Quadro Livre</th>
                <th className="py-2 px-3">Situação da Lista</th>
                <th className="py-2 px-3 text-right">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 tabular-nums">
              {estoqueCargos.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-sm text-slate-500">
                    Nenhum cargo encontrado para este edital.
                  </td>
                </tr>
              ) : (
                estoqueCargos.map((est) => (
                  <tr key={est.cargoNome} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3 font-medium text-slate-900 text-xs sm:text-sm">
                      {est.cargoNome}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs text-slate-600">
                      {est.totalInscritos}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs">
                      <strong className="text-slate-900">{est.disponiveisTotal}</strong>{' '}
                      <span className="text-slate-500">
                        ({est.disponiveisAmpla} / {est.disponiveisCota} / {est.disponiveisPcd})
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs font-semibold text-blue-900">
                      {est.vagasPendentesProcessos}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs text-slate-600">
                      {est.vagasLivresQuadro !== null ? est.vagasLivresQuadro : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-xs font-semibold">
                      {est.nivelAlerta === 'esgotado' && (
                        <span className="text-red-700">Lista esgotada — avaliar novo edital/PSS</span>
                      )}
                      {est.nivelAlerta === 'critico_baixo' && (
                        <span className="text-amber-700">Estoque baixo ({est.disponiveisTotal} restante(s))</span>
                      )}
                      {est.nivelAlerta === 'saudavel' && (
                        <span className="text-emerald-700">Reserva ativa</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => onIrParaCargo(editalAtual, est.cargoNome)}
                        className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-900 bg-white border border-slate-300 hover:bg-blue-50 rounded whitespace-nowrap"
                      >
                        <span>Convocar</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
