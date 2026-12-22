import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  Archive,
  Building2,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type {
  ContratoEstagio,
  Estagiario,
  FolhaEstagio,
  LancamentoFolhaEstagio,
  TutorEstagio,
} from '../types/database.ts';
import {
  formatarDataBR,
  formatarDataExtensoPTBR,
  formatarMoedaBRL,
  verificarTeto24Meses,
} from '../services/domainRules.ts';
import { baixarBlob, gerarPdfTextoOficial } from '../services/documentEngine.ts';
import { LIMITE_LEGAL_ESTAGIARIOS_POR_TUTOR } from './EstagioTutoresWorkspace.tsx';
import { NIVEL_ESTAGIO_LABELS, STATUS_ESTAGIARIO_LABELS } from './EstagiarioDetailCard.tsx';
import type { CentralDocumentosIntent } from '../services/pmrcPdfPrimitives.ts';
import {
  criarIndiceTutores,
  normalizarRegimeEstagio,
  normalizarStatusEstagiario,
  resolverVinculoTutor,
  type DivergenciaEstagioItem,
  type ResultadoReconciliacaoEstagios,
} from '../services/estagiosNormalizer.ts';

function diasAteData(dataIso?: string): number | null {
  if (!dataIso || !/^\d{4}-\d{2}-\d{2}$/.test(dataIso)) return null;
  const alvo = new Date(`${dataIso}T12:00:00`);
  if (Number.isNaN(alvo.getTime())) return null;
  const hoje = new Date();
  hoje.setHours(12, 0, 0, 0);
  return Math.round((alvo.getTime() - hoje.getTime()) / (1000 * 60 * 60 * 24));
}

const TIPO_DIVERGENCIA_LABEL: Record<DivergenciaEstagioItem['tipo'], string> = {
  secretaria_falsa_adm: 'Lotação indevida em Administração',
  secretaria_padronizacao: 'Padronização de Secretaria',
  vinculo_tutor_quebrado: 'Vínculo Estagiário ↔ Tutor',
  teto_24m_divergente: 'Teto 24M divergente dos contratos',
  status_ou_regime_formato: 'Status / Regime / Nível fora do padrão',
  regime_diverge_contrato: 'Regime diverge do contrato ativo',
  contrato_vencido_em_ativo: 'Contrato vencido em estagiário ativo',
};

export interface EstagioRelatoriosPanelProps {
  estagiarios: Estagiario[];
  tutores: TutorEstagio[];
  contratos: ContratoEstagio[];
  reconciliacao?: ResultadoReconciliacaoEstagios;
  tetoMesesCnpj?: number;
  saneandoBase?: boolean;
  onAplicarSaneamentoEstagios?: () => Promise<void>;
  folhaAtual: FolhaEstagio | null;
  lancamentos: LancamentoFolhaEstagio[];
  competencia: string;
  exportandoZip: boolean;
  onExportarTransparenciaZip: () => Promise<void>;
  onIrParaEstagiario: (estagiarioId: string) => void;
  onAbrirCentralDocumentos?: (intent: CentralDocumentosIntent) => void;
  onNotify: (tipo: 'sucesso' | 'erro' | 'info', msg: string) => void;
}

export function EstagioRelatoriosPanel({
  estagiarios,
  tutores,
  contratos,
  reconciliacao,
  tetoMesesCnpj = 24,
  saneandoBase = false,
  onAplicarSaneamentoEstagios,
  folhaAtual,
  lancamentos,
  competencia,
  exportandoZip,
  onExportarTransparenciaZip,
  onIrParaEstagiario,
  onAbrirCentralDocumentos,
  onNotify,
}: EstagioRelatoriosPanelProps) {
  const [gerandoId, setGerandoId] = useState<string | null>(null);
  const [auditoriaExpandida, setAuditoriaExpandida] = useState(false);
  const [filtroTipoDivergencia, setFiltroTipoDivergencia] = useState<string>('todos');

  const limiteAtencaoTeto = Math.max(1, tetoMesesCnpj - 4);

  const indiceTutores = useMemo(
    () => reconciliacao?.indiceTutores ?? criarIndiceTutores(tutores),
    [reconciliacao, tutores]
  );

  const contratosPorEstagiario = useMemo(() => {
    if (reconciliacao?.contratosPorEstagiario) return reconciliacao.contratosPorEstagiario;
    const mapa = new Map<string, ContratoEstagio[]>();
    for (const c of contratos) {
      const lista = mapa.get(c.estagiarioId) || [];
      lista.push(c);
      mapa.set(c.estagiarioId, lista);
    }
    return mapa;
  }, [contratos, reconciliacao]);

  const estagiariosAtivos = useMemo(
    () => estagiarios.filter((e) => normalizarStatusEstagiario(e.status) === 'ativo'),
    [estagiarios]
  );

  // Quadro consolidado por Secretaria (já utilizando secretarias canônicas e vínculos reconciliados)
  const resumoPorSecretaria = useMemo(() => {
    const mapa = new Map<
      string,
      {
        secretaria: string;
        ativos: number;
        remunerados: number;
        obrigatorios: number;
        semTutor: number;
        custoMensalContratos: number;
      }
    >();

    for (const e of estagiariosAtivos) {
      const sec = e.secretaria || 'Não informada';
      const atual = mapa.get(sec) || {
        secretaria: sec,
        ativos: 0,
        remunerados: 0,
        obrigatorios: 0,
        semTutor: 0,
        custoMensalContratos: 0,
      };
      atual.ativos++;
      if (normalizarRegimeEstagio(e.tipoRemuneracao) === 'remunerado') atual.remunerados++;
      else atual.obrigatorios++;

      const vinculo =
        (e.id ? reconciliacao?.vinculoPorEstagiarioId.get(e.id) : undefined) ??
        resolverVinculoTutor(e, indiceTutores);
      if (!vinculo.tutor && vinculo.metodo === 'sem_tutor') atual.semTutor++;

      const ativo =
        (e.id ? reconciliacao?.contratoAtivoPorEstagiario.get(e.id) : undefined) ??
        (e.id ? (contratosPorEstagiario.get(e.id) || []).find((c) => c.ativo) : undefined);
      if (ativo && normalizarRegimeEstagio(ativo.regime) === 'remunerado') {
        atual.custoMensalContratos +=
          (ativo.valorBolsa || 0) + (ativo.valorTransporte || 0) + (ativo.valorTaxaCiee || 0);
      }
      mapa.set(sec, atual);
    }

    return Array.from(mapa.values()).sort((a, b) => b.ativos - a.ativos);
  }, [estagiariosAtivos, contratosPorEstagiario, reconciliacao, indiceTutores]);

  // Alertas de Teto Legal (ativos não-PcD em atenção ou excedido conforme parâmetro configurado)
  const alertasTeto = useMemo(() => {
    return estagiariosAtivos
      .filter((e) => {
        const t = verificarTeto24Meses(e.mesesAcumuladosCnpj, e.pcd, tetoMesesCnpj);
        return t.nivel === 'atencao' || t.nivel === 'excedido';
      })
      .sort((a, b) => b.mesesAcumuladosCnpj - a.mesesAcumuladosCnpj);
  }, [estagiariosAtivos, tetoMesesCnpj]);

  // Contratos ativos vencidos ou vencendo em até 60 dias
  const contratosVencendo = useMemo(() => {
    const estById = new Map(estagiarios.map((e) => [e.id, e]));
    return contratos
      .filter((c) => c.ativo)
      .map((c) => {
        const dias = diasAteData(c.dataFinal);
        const est = estById.get(c.estagiarioId);
        return { contrato: c, dias, estagiario: est };
      })
      .filter(
        (item) =>
          item.dias !== null &&
          item.dias <= 60 &&
          item.estagiario &&
          normalizarStatusEstagiario(item.estagiario.status) === 'ativo'
      )
      .sort((a, b) => (a.dias ?? 999) - (b.dias ?? 999));
  }, [contratos, estagiarios]);

  // Auditoria de pendências cadastrais entre ativos
  const pendenciasAuditoria = useMemo(() => {
    return estagiariosAtivos
      .map((e) => {
        const faltando: string[] = [];
        const vinculo =
          (e.id ? reconciliacao?.vinculoPorEstagiarioId.get(e.id) : undefined) ??
          resolverVinculoTutor(e, indiceTutores);
        const regime = normalizarRegimeEstagio(e.tipoRemuneracao);
        if (!vinculo.tutor) faltando.push('Tutor');
        if (regime === 'remunerado' && !e.contaBanco) faltando.push('Conta Bancária');
        if (regime === 'remunerado' && !e.inscricaoCiee) faltando.push('Inscrição CIEE');
        if (!e.fotoEstagiario) faltando.push('Foto Drive');
        if (!e.curso || !e.instituicaoEnsino) faltando.push('Curso/Instituição');
        const ctrs = e.id ? contratosPorEstagiario.get(e.id) || [] : [];
        if (ctrs.length === 0) faltando.push('Contrato TCE');
        return { estagiario: e, faltando };
      })
      .filter((p) => p.faltando.length > 0);
  }, [estagiariosAtivos, contratosPorEstagiario, reconciliacao, indiceTutores]);

  const divergenciasFiltradas = useMemo(() => {
    const todas = reconciliacao?.divergencias || [];
    if (filtroTipoDivergencia === 'todos') return todas;
    return todas.filter((d) => d.tipo === filtroTipoDivergencia);
  }, [reconciliacao, filtroTipoDivergencia]);

  function exportarAuditoriaVariaveisExcel() {
    const lista = reconciliacao?.divergencias || [];
    if (lista.length === 0) {
      onNotify('info', 'Nenhuma divergência de variáveis encontrada na auditoria.');
      return;
    }
    const linhas = lista.map((d) => ({
      Estagiario: d.nome,
      Tipo_Divergencia: TIPO_DIVERGENCIA_LABEL[d.tipo],
      Severidade: d.severidade.toUpperCase(),
      Valor_Atual_Planilha: d.antes,
      Valor_Canonico_Corrigido: d.depois,
      Descricao: d.descricao,
      Corrigivel_Em_Lote: d.corrigivelEmLote ? 'SIM' : 'REVISAO_MANUAL',
    }));
    const ws = XLSX.utils.json_to_sheet(linhas);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Auditoria_Variaveis');
    XLSX.writeFile(wb, `PMRC_Auditoria_Variaveis_Estagio_${new Date().toISOString().slice(0, 10)}.xlsx`);
    onNotify('sucesso', 'Diagnóstico completo de variáveis (.xlsx) exportado.');
  }

  // 1. Quadro Geral de Estagiários (PDF e Excel)
  async function exportarQuadroGeralPdf() {
    setGerandoId('geral_pdf');
    try {
      const secoes = resumoPorSecretaria.map((r) => {
        const lista = estagiariosAtivos
          .filter((e) => (e.secretaria || 'Não informada') === r.secretaria)
          .sort((a, b) => a.nome.localeCompare(b.nome));
        const linhas = lista.map(
          (e, i) =>
            `  ${i + 1}. ${e.nome}${e.matriculaFolha ? ` [Mat. ${e.matriculaFolha}]` : ''} (${e.cpfMascarado}) — ${e.curso || 'Curso N/I'} · ${
              e.tipoRemuneracao === 'remunerado' ? 'Remunerado' : 'Obrigatório'
            } · Tutor: ${e.tutorNome || 'Pendente'} · Acum.: ${e.mesesAcumuladosCnpj.toFixed(1)}m`
        );
        return [
          `SECRETARIA: ${r.secretaria.toUpperCase()} (${r.ativos} ativo(s) · ${r.remunerados} remun. / ${r.obrigatorios} obrig.)`,
          ...linhas,
        ].join('\n');
      });

      const blob = await gerarPdfTextoOficial({
        titulo: 'QUADRO GERAL DE ESTAGIÁRIOS ATIVOS POR SECRETARIA',
        subtitulo: `Emitido em ${formatarDataExtensoPTBR()} · Total: ${estagiariosAtivos.length} estagiário(s) ativo(s)`,
        corpo: secoes.join('\n\n') || 'Nenhum estagiário ativo cadastrado.',
      });
      baixarBlob(blob, `PMRC_Quadro_Geral_Estagiarios_${new Date().toISOString().slice(0, 10)}.pdf`);
      onNotify('sucesso', 'Quadro Geral de Estagiários (PDF) gerado.');
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao gerar PDF.');
    } finally {
      setGerandoId(null);
    }
  }

  function exportarQuadroGeralExcel() {
    const linhas = estagiarios.map((e) => {
      const teto = verificarTeto24Meses(e.mesesAcumuladosCnpj, e.pcd);
      const ctrs = e.id ? contratosPorEstagiario.get(e.id) || [] : [];
      const ativo = ctrs.find((c) => c.ativo);
      return {
        Nome: e.nome,
        CPF_Mascarado: e.cpfMascarado,
        RG: e.rg || '',
        Nascimento: e.dataNascimento ? formatarDataBR(e.dataNascimento) : '',
        Sexo: e.sexo || '',
        PcD: e.pcd ? 'SIM' : 'NAO',
        Status: STATUS_ESTAGIARIO_LABELS[e.status],
        Regime: e.tipoRemuneracao === 'remunerado' ? 'Remunerado (CIEE)' : 'Obrigatório',
        Secretaria: e.secretaria,
        Setor: e.setor || '',
        Tutor: e.tutorNome || '',
        Instituicao: e.instituicaoEnsino || '',
        Curso: e.curso || '',
        Nivel: NIVEL_ESTAGIO_LABELS[e.nivel],
        Periodo: e.periodo || '',
        Turno: e.turno || '',
        Matricula_Folha_DP: e.matriculaFolha || '',
        Inscricao_CIEE: e.inscricaoCiee || '',
        Conta_Bancaria: e.contaBanco || '',
        SEI_NUP: e.seiNup || '',
        Meses_CNPJ: e.mesesAcumuladosCnpj,
        Situacao_Teto_24m: teto.nivel.toUpperCase(),
        Contrato_Ativo: ativo?.numeroContrato || '',
        Vigencia_Final: ativo?.dataFinal ? formatarDataBR(ativo.dataFinal) : '',
        Ultima_Folha_Ponto: e.ultimaFolhaPonto ? formatarDataBR(e.ultimaFolhaPonto) : '',
        Telefone: e.telefone || '',
        Email: e.email || '',
        Foto_Drive: e.fotoEstagiario || '',
      };
    });
    const ws = XLSX.utils.json_to_sheet(linhas);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Estagiarios');
    XLSX.writeFile(wb, `PMRC_Estagiarios_Completo_${new Date().toISOString().slice(0, 10)}.xlsx`);
    onNotify('sucesso', 'Planilha completa de estagiários (.xlsx) baixada.');
  }

  // 2. Alertas de Teto 24 Meses e Contratos a Vencer (PDF + Excel)
  async function exportarAlertasPdf() {
    setGerandoId('alertas_pdf');
    try {
      const blocoTeto =
        alertasTeto.length > 0
          ? alertasTeto
              .map(
                (e, i) =>
                  `${i + 1}. ${e.nome} (${e.secretaria}) — ${e.mesesAcumuladosCnpj.toFixed(1)}/${tetoMesesCnpj.toFixed(1)} meses · ${
                    e.mesesAcumuladosCnpj >= tetoMesesCnpj
                      ? 'BLOQUEADO (TETO ATINGIDO)'
                      : `Restam ${(tetoMesesCnpj - e.mesesAcumuladosCnpj).toFixed(1)}m`
                  }`
              )
              .join('\n')
          : `Nenhum estagiário ativo acima de ${limiteAtencaoTeto} meses acumulados.`;

      const blocoVenc =
        contratosVencendo.length > 0
          ? contratosVencendo
              .map(
                (v, i) =>
                  `${i + 1}. ${v.estagiario?.nome || 'N/I'} (${v.estagiario?.secretaria || ''}) — Contrato ${
                    v.contrato.numeroContrato
                  } · Fim ${formatarDataBR(v.contrato.dataFinal)} (${
                    (v.dias ?? 0) < 0
                      ? `VENCIDO há ${Math.abs(v.dias ?? 0)}d`
                      : `vence em ${v.dias}d`
                  })`
              )
              .join('\n')
          : 'Nenhum contrato ativo vencendo nos próximos 60 dias.';

      const corpo = [
        `1. ALERTAS DE TETO LEGAL DE 24 MESES (ART. 11, LEI 11.788/2008)`,
        blocoTeto,
        ``,
        `2. CONTRATOS / TCEs VENCIDOS OU A VENCER EM ATÉ 60 DIAS`,
        blocoVenc,
      ].join('\n');

      const blob = await gerarPdfTextoOficial({
        titulo: 'ALERTAS DE TETO LEGAL (24 MESES) E VENCIMENTO DE CONTRATOS',
        subtitulo: `Emitido em ${formatarDataExtensoPTBR()} · Departamento de Recursos Humanos`,
        corpo,
      });
      baixarBlob(blob, `PMRC_Alertas_Estagio_24m_${new Date().toISOString().slice(0, 10)}.pdf`);
      onNotify('sucesso', 'Relatório de Alertas (PDF) gerado.');
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao gerar relatório de alertas.');
    } finally {
      setGerandoId(null);
    }
  }

  function exportarAlertasExcel() {
    const wb = XLSX.utils.book_new();
    const sheetTeto = XLSX.utils.json_to_sheet(
      alertasTeto.map((e) => ({
        Nome: e.nome,
        CPF_Mascarado: e.cpfMascarado,
        Secretaria: e.secretaria,
        Setor: e.setor || '',
        Tutor: e.tutorNome || '',
        Meses_Acumulados: e.mesesAcumuladosCnpj,
        Meses_Restantes: Math.max(0, Number((tetoMesesCnpj - e.mesesAcumuladosCnpj).toFixed(2))),
        Situacao:
          e.mesesAcumuladosCnpj >= tetoMesesCnpj
            ? 'TETO ATINGIDO'
            : `ATENCAO (>= ${limiteAtencaoTeto}m)`,
      }))
    );
    const sheetVenc = XLSX.utils.json_to_sheet(
      contratosVencendo.map((v) => ({
        Estagiario: v.estagiario?.nome || '',
        Secretaria: v.estagiario?.secretaria || '',
        Numero_Contrato: v.contrato.numeroContrato,
        Tipo: v.contrato.tipoContrato,
        Data_Inicio: formatarDataBR(v.contrato.dataInicio),
        Data_Final: formatarDataBR(v.contrato.dataFinal),
        Dias_Para_Vencer: v.dias ?? '',
        Situacao: (v.dias ?? 0) < 0 ? 'VENCIDO' : 'A VENCER',
      }))
    );
    XLSX.utils.book_append_sheet(wb, sheetTeto, 'Teto_24_Meses');
    XLSX.utils.book_append_sheet(wb, sheetVenc, 'Contratos_60_Dias');
    XLSX.writeFile(wb, `PMRC_Alertas_Estagio_${new Date().toISOString().slice(0, 10)}.xlsx`);
    onNotify('sucesso', 'Planilha de Alertas (.xlsx) exportada.');
  }

  // 3. Planilha Financeira / Bancária da Competência Atual
  function exportarFinanceiroBancarioExcel() {
    const estById = new Map(estagiarios.map((e) => [e.id, e]));
    const ativosNaFolha = lancamentos.filter((item) => !item.foraDaFolha);
    if (!folhaAtual || ativosNaFolha.length === 0) {
      onNotify(
        'info',
        `A competência ${competencia} ainda não possui lançamentos ativos na folha. Abra a aba "Frequência & Folha" primeiro.`
      );
      return;
    }

    const linhas = ativosNaFolha.map((item) => {
      const est = estById.get(item.estagiarioId);
      return {
        Competencia: competencia,
        Estagiario: item.estagiarioNome,
        CPF_Mascarado: item.estagiarioCpfMascarado,
        Matricula_Folha_DP: est?.matriculaFolha || '',
        Inscricao_CIEE: est?.inscricaoCiee || '',
        Conta_Bancaria: est?.contaBanco || '',
        Secretaria: item.secretaria,
        Dias_Trabalhados: item.diasTrabalhados,
        Faltas: item.faltas,
        Dias_Recesso: item.diasRecessoRemunerado,
        Bolsa_Auxilio: item.valorBolsaCalculado ?? item.valorBolsaBase,
        Auxilio_Transporte: item.valorTransporteCalculado ?? item.valorTransporteBase,
        Recesso_Remunerado: item.valorRecessoCalculado ?? 0,
        Valor_Liquido_Estagiario: item.valorLiquido,
        Taxa_Admin_CIEE: item.taxaCiee,
        Custo_Total_PMRC: Number((item.valorLiquido + item.taxaCiee).toFixed(2)),
        Ponto_Recebido: item.pontoRecebido ? 'SIM' : 'NAO',
        Conferido: item.conferido ? 'SIM' : 'NAO',
        Justificativa: item.justificativa || '',
      };
    });

    const ws = XLSX.utils.json_to_sheet(linhas);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, `Folha_${competencia}`);
    XLSX.writeFile(wb, `PMRC_Folha_Bancaria_Estagio_${competencia}.xlsx`);
    onNotify('sucesso', `Planilha bancária/financeira da competência ${competencia} exportada.`);
  }

  // 4. Auditoria de Pendências Cadastrais
  function exportarPendenciasExcel() {
    const linhas = pendenciasAuditoria.map((p) => ({
      Nome: p.estagiario.nome,
      CPF_Mascarado: p.estagiario.cpfMascarado,
      Secretaria: p.estagiario.secretaria,
      Regime: p.estagiario.tipoRemuneracao === 'remunerado' ? 'Remunerado' : 'Obrigatório',
      Quantidade_Pendencias: p.faltando.length,
      Campos_Pendentes: p.faltando.join(', '),
      Tutor_Atual: p.estagiario.tutorNome || '',
      Matricula_Folha_DP: p.estagiario.matriculaFolha || '',
      Inscricao_CIEE: p.estagiario.inscricaoCiee || '',
      Conta_Bancaria: p.estagiario.contaBanco || '',
      Foto_Drive: p.estagiario.fotoEstagiario || '',
    }));
    const ws = XLSX.utils.json_to_sheet(linhas);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Auditoria_Pendencias');
    XLSX.writeFile(wb, `PMRC_Auditoria_Estagiarios_${new Date().toISOString().slice(0, 10)}.xlsx`);
    onNotify('sucesso', 'Planilha de auditoria cadastral (.xlsx) exportada.');
  }

  // 5. Capacidade de Tutores (Excel rápido — usando vínculo canônico consolidado)
  function exportarTutoresCapacidadeExcel() {
    const contagem = new Map<string, number>();
    for (const e of estagiariosAtivos) {
      const vinculo =
        (e.id ? reconciliacao?.vinculoPorEstagiarioId.get(e.id) : undefined) ??
        resolverVinculoTutor(e, indiceTutores);
      const tid = vinculo.tutorIdCanonico || vinculo.tutor?.id;
      if (tid) contagem.set(tid, (contagem.get(tid) || 0) + 1);
    }
    const linhas = tutores.map((t) => {
      const qtd = t.id ? contagem.get(t.id) || 0 : 0;
      return {
        Tutor: t.nome,
        Codigo_Legado: t.codigoLegado || '',
        Matricula: t.matricula || '',
        Secretaria: t.secretaria,
        Setor: t.setor || '',
        Cargo: t.cargo || '',
        Formacao: t.formacao || '',
        Conselho: t.registroConselho || '',
        Ativo: t.ativo ? 'SIM' : 'NAO',
        Estagiarios_Ativos: qtd,
        Limite_Art9: LIMITE_LEGAL_ESTAGIARIOS_POR_TUTOR,
        Saldo_Vagas: Math.max(0, LIMITE_LEGAL_ESTAGIARIOS_POR_TUTOR - qtd),
        Status_Conformidade:
          qtd > LIMITE_LEGAL_ESTAGIARIOS_POR_TUTOR
            ? 'EXCEDIDO'
            : qtd >= 8
              ? 'ATENCAO'
              : 'REGULAR',
      };
    });
    const ws = XLSX.utils.json_to_sheet(linhas);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Capacidade_Tutores');
    XLSX.writeFile(wb, `PMRC_Capacidade_Tutores_${new Date().toISOString().slice(0, 10)}.xlsx`);
    onNotify('sucesso', 'Planilha de capacidade dos tutores (.xlsx) exportada.');
  }

  const resumoAud = reconciliacao?.resumoAuditoria;

  return (
    <div className="space-y-6">
      {/* Auditoria de Variáveis & Integridade (Access -> Planilha Google) */}
      {reconciliacao && resumoAud && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/80 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <ShieldCheck
                className={`w-5 h-5 shrink-0 mt-0.5 ${
                  resumoAud.totalCorrecoesEmLote > 0 ? 'text-amber-700' : 'text-emerald-700'
                }`}
              />
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Auditoria de Variáveis & Integridade (Estagiários · Tutores · Contratos)
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Validação única compartilhada por todos os formulários, relatórios e telas.
                  {resumoAud.totalCorrecoesEmLote > 0
                    ? ` ${resumoAud.totalCorrecoesEmLote} registro(s) já estão corrigidos em tela e prontos para gravação definitiva na planilha.`
                    : ' Todos os registros da planilha estão padronizados e coerentes.'}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {reconciliacao.divergencias.length > 0 && (
                <button
                  type="button"
                  onClick={exportarAuditoriaVariaveisExcel}
                  className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Exportar Diagnóstico
                </button>
              )}
              {onAplicarSaneamentoEstagios && resumoAud.totalCorrecoesEmLote > 0 && (
                <button
                  type="button"
                  disabled={saneandoBase}
                  onClick={() => void onAplicarSaneamentoEstagios()}
                  className="min-h-[36px] px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  {saneandoBase ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  {saneandoBase
                    ? 'Gravando na Planilha...'
                    : `Gravar ${resumoAud.totalCorrecoesEmLote} Correção(ões) na Planilha`}
                </button>
              )}
            </div>
          </div>

          <div className="p-5 space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="border border-slate-200 rounded-lg p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Falsa Lotação "Adm."
                </p>
                <p
                  className={`text-xl font-bold tabular-nums mt-1 ${
                    resumoAud.secretariasFalsaAdm > 0 ? 'text-rose-700' : 'text-emerald-700'
                  }`}
                >
                  {resumoAud.secretariasFalsaAdm}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  +{resumoAud.secretariasPadronizaveis} grafias padronizáveis
                </p>
              </div>
              <div className="border border-slate-200 rounded-lg p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Vínculos Tutor ↔ Estag.
                </p>
                <p
                  className={`text-xl font-bold tabular-nums mt-1 ${
                    resumoAud.vinculosTutorCorrigiveis > 0 ? 'text-amber-700' : 'text-emerald-700'
                  }`}
                >
                  {resumoAud.vinculosTutorCorrigiveis}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {resumoAud.tutoresDuplicados > 0
                    ? `${resumoAud.tutoresDuplicados} tutor(es) duplicado(s) consolidados`
                    : 'Recuperados por ID/nome/legado'}
                </p>
              </div>
              <div className="border border-slate-200 rounded-lg p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Teto {tetoMesesCnpj}M & Contratos
                </p>
                <p
                  className={`text-xl font-bold tabular-nums mt-1 ${
                    resumoAud.teto24mDivergentes + resumoAud.contratosPrazoDivergente > 0
                      ? 'text-amber-700'
                      : 'text-emerald-700'
                  }`}
                >
                  {resumoAud.teto24mDivergentes}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  +{resumoAud.contratosPrazoDivergente} prazo(s) de contrato recalculados
                </p>
              </div>
              <div className="border border-slate-200 rounded-lg p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Contratos Vencidos (Ativos)
                </p>
                <p
                  className={`text-xl font-bold tabular-nums mt-1 ${
                    resumoAud.contratosVencidosEmAtivos > 0 ? 'text-rose-700' : 'text-emerald-700'
                  }`}
                >
                  {resumoAud.contratosVencidosEmAtivos}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  +{resumoAud.statusOuRegimeInconsistente} status/regime padronizados
                </p>
              </div>
            </div>

            {reconciliacao.divergencias.length > 0 && (
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-3.5 py-2.5 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setAuditoriaExpandida((v) => !v)}
                    className="text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5"
                  >
                    {auditoriaExpandida ? (
                      <ChevronUp className="w-4 h-4 text-slate-500" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-500" />
                    )}
                    Inspecionar {reconciliacao.divergencias.length} item(ns) auditado(s)
                  </button>
                  {auditoriaExpandida && (
                    <select
                      value={filtroTipoDivergencia}
                      onChange={(e) => setFiltroTipoDivergencia(e.target.value)}
                      aria-label="Filtrar divergência por tipo"
                      className="text-xs border border-slate-300 rounded-md px-2 py-1 bg-white text-slate-700"
                    >
                      <option value="todos">Todos os tipos ({reconciliacao.divergencias.length})</option>
                      {(Object.keys(TIPO_DIVERGENCIA_LABEL) as DivergenciaEstagioItem['tipo'][]).map(
                        (k) => {
                          const qtd = reconciliacao.divergencias.filter((d) => d.tipo === k).length;
                          if (qtd === 0) return null;
                          return (
                            <option key={k} value={k}>
                              {TIPO_DIVERGENCIA_LABEL[k]} ({qtd})
                            </option>
                          );
                        }
                      )}
                    </select>
                  )}
                </div>

                {auditoriaExpandida && (
                  <div className="overflow-x-auto max-h-[300px] overflow-y-auto border-t border-slate-200">
                    <table className="w-full text-xs text-left">
                      <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                        <tr>
                          <th className="py-2 px-3 font-semibold">Estagiário</th>
                          <th className="py-2 px-3 font-semibold">Ocorrência</th>
                          <th className="py-2 px-3 font-semibold">Na Planilha</th>
                          <th className="py-2 px-3 font-semibold">Corrigido / Canônico</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {divergenciasFiltradas.slice(0, 120).map((d, i) => (
                          <tr key={`${d.estagiarioId}-${d.tipo}-${i}`} className="hover:bg-slate-50">
                            <td className="py-2 px-3 font-medium text-slate-900">
                              <button
                                type="button"
                                onClick={() => d.estagiarioId && onIrParaEstagiario(d.estagiarioId)}
                                className="text-left hover:text-blue-900 underline-offset-2 hover:underline"
                              >
                                {d.nome}
                              </button>
                            </td>
                            <td className="py-2 px-3 text-slate-700">
                              <span
                                className={`font-semibold ${
                                  d.severidade === 'alta'
                                    ? 'text-rose-700'
                                    : d.severidade === 'media'
                                      ? 'text-amber-700'
                                      : 'text-slate-600'
                                }`}
                              >
                                {TIPO_DIVERGENCIA_LABEL[d.tipo]}
                              </span>
                            </td>
                            <td className="py-2 px-3 text-slate-500">{d.antes || '—'}</td>
                            <td className="py-2 px-3 font-medium text-emerald-800">{d.depois}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Central de Relatórios e Exportações */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Central de Relatórios & Exportações (Estágios CIEE)
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Gere relatórios oficiais em PDF timbrado da Prefeitura ou planilhas Excel (.xlsx) para
              auditoria, financeiro e Portal da Transparência.
            </p>
          </div>
          {onAbrirCentralDocumentos && (
            <button
              type="button"
              onClick={() =>
                onAbrirCentralDocumentos({
                  categoria: 'estagios_relatorios',
                  competencia,
                  origemLabel: `Estágios · Relatórios (${competencia})`,
                })
              }
              className="min-h-[38px] px-3.5 py-2 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              <FileText className="w-3.5 h-3.5" />
              Abrir na Central de Documentos
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {onAbrirCentralDocumentos && (
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              Formulários e Relatórios Oficiais no Estúdio da Central de Documentos (competência{' '}
              <span className="font-mono">{competencia}</span>)
            </p>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'memorando_fopag_estagiarios', label: 'Memorando FoPag (Cartões PMRC)' },
                  { id: 'ciee_abertura_vaga_estagio', label: 'Abertura de Vaga CIEE' },
                  { id: 'carta_apresentacao_estagiario', label: 'Carta de Apresentação' },
                  { id: 'solicitacao_abertura_conta_estagiario', label: 'Abertura Conta BB (Estagiário)' },
                  { id: 'relacao_estagiarios_secretaria', label: 'Relação por Secretaria' },
                  { id: 'relacao_estagiarios_fora_fopag', label: 'Fora da Folha de Pagamento' },
                  { id: 'relacao_estagiarios_supervisor', label: 'Relação por Supervisor/Tutor' },
                ] as const
              ).map((doc) => (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() =>
                    onAbrirCentralDocumentos({
                      formId: doc.id,
                      categoria: 'estagios_relatorios',
                      competencia,
                      origemLabel: `Estágios · Relatórios (${competencia})`,
                    })
                  }
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-white hover:bg-blue-50 hover:text-blue-900 hover:border-blue-300 border border-slate-200 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                >
                  <FileText className="w-3.5 h-3.5 text-blue-900 shrink-0" />
                  {doc.label}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {/* Card 1 */}
          <div className="border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
                <Users className="w-4 h-4 text-blue-900 shrink-0" />
                Quadro Geral por Secretaria
              </div>
              <p className="text-xs text-slate-600">
                Relação completa de estagiários agrupados por secretaria, curso, tutor e meses
                acumulados no CNPJ.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={gerandoId === 'geral_pdf'}
                onClick={() => void exportarQuadroGeralPdf()}
                className="flex-1 min-h-[36px] px-3 py-1.5 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 rounded-lg inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                {gerandoId === 'geral_pdf' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileText className="w-3.5 h-3.5" />
                )}
                PDF Oficial
              </button>
              <button
                type="button"
                onClick={exportarQuadroGeralExcel}
                className="flex-1 min-h-[36px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Excel (.xlsx)
              </button>
            </div>
          </div>

          {/* Card 2 */}
          <div className="border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
                <CalendarClock className="w-4 h-4 text-amber-700 shrink-0" />
                Teto 24 Meses & Vencimentos
              </div>
              <p className="text-xs text-slate-600">
                {alertasTeto.length} alerta(s) de teto legal (≥ 20m) e {contratosVencendo.length}{' '}
                contrato(s) vencendo nos próximos 60 dias.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={gerandoId === 'alertas_pdf'}
                onClick={() => void exportarAlertasPdf()}
                className="flex-1 min-h-[36px] px-3 py-1.5 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 rounded-lg inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                {gerandoId === 'alertas_pdf' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileText className="w-3.5 h-3.5" />
                )}
                PDF Alertas
              </button>
              <button
                type="button"
                onClick={exportarAlertasExcel}
                className="flex-1 min-h-[36px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Excel (.xlsx)
              </button>
            </div>
          </div>

          {/* Card 3 */}
          <div className="border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
                <FileSpreadsheet className="w-4 h-4 text-emerald-700 shrink-0" />
                Financeiro & Bancário ({competencia})
              </div>
              <p className="text-xs text-slate-600">
                Planilha pronta para Tesouraria/CIEE com Conta Bancária, Inscrição CIEE, Bolsa, VT,
                Recesso e Taxa Administrativa.
              </p>
            </div>
            <button
              type="button"
              onClick={exportarFinanceiroBancarioExcel}
              className="w-full min-h-[36px] px-3 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Exportar Folha Bancária (.xlsx)
            </button>
          </div>

          {/* Card 4 */}
          <div className="border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
                <ClipboardCheck className="w-4 h-4 text-rose-700 shrink-0" />
                Auditoria de Pendências Cadastrais
              </div>
              <p className="text-xs text-slate-600">
                {pendenciasAuditoria.length} estagiário(s) ativo(s) com dados faltantes (Tutor,
                Conta Bancária, Inscrição CIEE, Foto ou Contrato TCE).
              </p>
            </div>
            <button
              type="button"
              onClick={exportarPendenciasExcel}
              className="w-full min-h-[36px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Exportar Pendências (.xlsx)
            </button>
          </div>

          {/* Card 5 */}
          <div className="border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
                <Building2 className="w-4 h-4 text-blue-900 shrink-0" />
                Capacidade de Tutores (Art. 9º, III)
              </div>
              <p className="text-xs text-slate-600">
                Conformidade do limite de 10 estagiários por supervisor, formação, conselho e saldo
                de vagas de tutoria.
              </p>
            </div>
            <button
              type="button"
              onClick={exportarTutoresCapacidadeExcel}
              className="w-full min-h-[36px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Exportar Tutores (.xlsx)
            </button>
          </div>

          {/* Card 6 */}
          <div className="border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
                <Archive className="w-4 h-4 text-blue-900 shrink-0" />
                Pacote Transparência (4 PDFs .zip)
              </div>
              <p className="text-xs text-slate-600">
                Gera o pacote oficial da competência {competencia} com CPF mascarado (LGPD) pronto
                para publicação no Portal da Transparência.
              </p>
            </div>
            <button
              type="button"
              disabled={exportandoZip}
              onClick={() => void onExportarTransparenciaZip()}
              className="w-full min-h-[36px] px-3 py-1.5 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 rounded-lg inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-60"
            >
              {exportandoZip ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Archive className="w-3.5 h-3.5" />
              )}
              Baixar Pacote .zip
            </button>
          </div>
        </div>
      </section>

      {/* Distribuição por Secretaria + Alertas Prioritários */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Tabela por Secretaria */}
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700">
              Distribuição de Estagiários Ativos por Secretaria
            </h4>
            <span className="text-xs text-slate-500 tabular-nums">
              {resumoPorSecretaria.length} secretaria(s)
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 uppercase tracking-wider">
                  <th className="py-2.5 px-4 font-semibold">Secretaria</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Ativos</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Remun.</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Obrig.</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Sem Tutor</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Custo Contratos</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {resumoPorSecretaria.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      Nenhum estagiário ativo cadastrado.
                    </td>
                  </tr>
                ) : (
                  resumoPorSecretaria.map((row) => (
                    <tr key={row.secretaria} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-medium text-slate-900">{row.secretaria}</td>
                      <td className="py-2.5 px-3 text-right font-semibold text-slate-900 tabular-nums">
                        {row.ativos}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-700 tabular-nums">
                        {row.remunerados}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-700 tabular-nums">
                        {row.obrigatorios}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right tabular-nums font-medium ${
                          row.semTutor > 0 ? 'text-amber-700' : 'text-slate-400'
                        }`}
                      >
                        {row.semTutor}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-slate-700 tabular-nums">
                        {row.custoMensalContratos > 0
                          ? formatarMoedaBRL(row.custoMensalContratos)
                          : '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Painel de Alertas (Teto 24m + Contratos a Vencer) */}
        <section className="xl:col-span-5 space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700 inline-flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
                Teto Legal {tetoMesesCnpj} Meses ({alertasTeto.length})
              </h4>
            </div>
            {alertasTeto.length === 0 ? (
              <div className="p-4 text-xs text-slate-500 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                Nenhum estagiário ativo com {limiteAtencaoTeto} ou mais meses acumulados.
              </div>
            ) : (
              <ul className="divide-y divide-slate-200 max-h-[240px] overflow-y-auto">
                {alertasTeto.map((e) => (
                  <li key={e.id} className="px-4 py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => e.id && onIrParaEstagiario(e.id)}
                        className="text-xs font-semibold text-slate-900 hover:text-blue-900 truncate block text-left"
                      >
                        {e.nome}
                      </button>
                      <p className="text-[11px] text-slate-500 truncate">{e.secretaria}</p>
                    </div>
                    <span
                      className={`text-xs font-mono font-bold tabular-nums shrink-0 ${
                        e.mesesAcumuladosCnpj >= tetoMesesCnpj ? 'text-rose-700' : 'text-amber-700'
                      }`}
                    >
                      {e.mesesAcumuladosCnpj.toFixed(1)}m
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700 inline-flex items-center gap-1.5">
                <CalendarClock className="w-3.5 h-3.5 text-blue-900" />
                Contratos a Vencer (≤ 60 dias · {contratosVencendo.length})
              </h4>
            </div>
            {contratosVencendo.length === 0 ? (
              <div className="p-4 text-xs text-slate-500 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                Nenhum contrato ativo vencendo nos próximos 60 dias.
              </div>
            ) : (
              <ul className="divide-y divide-slate-200 max-h-[240px] overflow-y-auto">
                {contratosVencendo.map((item) => (
                  <li
                    key={item.contrato.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() =>
                          item.estagiario?.id && onIrParaEstagiario(item.estagiario.id)
                        }
                        className="text-xs font-semibold text-slate-900 hover:text-blue-900 truncate block text-left"
                      >
                        {item.estagiario?.nome || 'Estagiário'}
                      </button>
                      <p className="text-[11px] text-slate-500 truncate">
                        {item.contrato.numeroContrato} · Fim {formatarDataBR(item.contrato.dataFinal)}
                      </p>
                    </div>
                    <span
                      className={`text-xs font-mono font-bold tabular-nums shrink-0 ${
                        (item.dias ?? 0) < 0 ? 'text-rose-700' : 'text-amber-700'
                      }`}
                    >
                      {(item.dias ?? 0) < 0
                        ? `-${Math.abs(item.dias ?? 0)}d`
                        : `${item.dias}d`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
