import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { Apenado, Estagiario } from '../types/database.ts';
import {
  formatarCPF,
  formatarDataBR,
  formatarDataExtensoPTBR,
  formatarMoedaBRL,
  gerarFeriadosDoAno,
  mascararCPF,
  nomeMesPTBR,
} from './domainRules.ts';
import {
  aplicarRodapeInstitucional,
  desenharCabecalhoInstitucional,
  desenharDataEAssinaturaAutoridade,
  desenharParagrafosJustificados,
  garantirEspacoPagina,
  PMRC_COLORS,
  sanitizarNomeArquivo,
  type PmrcFormContext,
  type PmrcFormId,
  type PmrcGeneratedDoc,
} from './pmrcPdfPrimitives.ts';

function obterFinalY(doc: jsPDF, fallback: number): number {
  const last = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable;
  return last?.finalY ?? fallback;
}

const DIAS_SEMANA_CURTO = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

function estagiarioExemplo(): Estagiario {
  return {
    id: 'est_exemplo',
    nome: 'ESTAGIÁRIO(A) MODELO — SELECIONE UM REGISTRO',
    cpf: '00000000000',
    cpfMascarado: '***.000.000-**',
    pcd: false,
    curso: 'Administração',
    instituicaoEnsino: 'Instituição de Ensino Superior',
    nivel: 'superior',
    secretaria: 'Secretaria Municipal de Administração',
    setor: 'Divisão de Recursos Humanos',
    tutorNome: 'Supervisor(a) do Setor',
    tipoRemuneracao: 'remunerado',
    status: 'ativo',
    mesesAcumuladosCnpj: 6,
    createdBy: 'sistema',
    createdAt: null as unknown as Estagiario['createdAt'],
    updatedAt: null as unknown as Estagiario['updatedAt'],
  };
}

function apenadoExemplo(): Apenado {
  return {
    id: 'apen_exemplo',
    nome: 'PRESTADOR(A) MODELO — SELECIONE UM REGISTRO',
    cpf: '00000000000',
    cpfMascarado: '***.000.000-**',
    processoJudicial: '0000000-00.2025.8.19.0047',
    varaComarca: 'Vara Única da Comarca de Rio Claro/RJ',
    secretariaLotacao: 'Secretaria Municipal de Administração',
    localLotacao: 'Sede da Prefeitura Municipal',
    responsavelLocal: 'Chefia do Setor',
    dataInicio: '2026-01-10',
    tempoPenaDias: 180,
    dataFinalPrevista: '2026-07-09',
    cargaHorariaTotalPena: 180,
    horasCumpridasTotal: 60,
    status: 'ativo',
    endereco: 'Rio Claro/RJ',
    createdBy: 'sistema',
    createdAt: null as unknown as Apenado['createdAt'],
    updatedAt: null as unknown as Apenado['updatedAt'],
  };
}

function cpfEstagiario(est: Estagiario, mascarar: boolean): string {
  return mascarar ? est.cpfMascarado || mascararCPF(est.cpf) : formatarCPF(est.cpf);
}

// =============================================================================
// GERADOR DOS 5 DOCUMENTOS DE ESTÁGIOS + 6 EXPEDIENTES DE APENADOS (TJ-RJ)
// =============================================================================

export async function gerarPdfEstagioOuApenadoPmrc(
  formId: PmrcFormId,
  ctx: PmrcFormContext
): Promise<PmrcGeneratedDoc | null> {
  const { custom, configs } = ctx;
  const dataIso = custom.dataEmissaoIso;
  const mes = Math.max(1, Math.min(12, custom.mesCompetencia || new Date().getMonth() + 1));
  const ano = custom.anoCompetencia || new Date().getFullYear();
  const mesNome = nomeMesPTBR(mes);
  const competenciaLabel = `${mesNome.charAt(0).toUpperCase() + mesNome.slice(1)} / ${ano}`;
  const competenciaCodigo = `${ano}-${String(mes).padStart(2, '0')}`;

  switch (formId) {
    // -------------------------------------------------------------------------
    // 25. FOLHA DE FREQUÊNCIA MENSAL DO ESTÁGIO (INDIVIDUAL OU LOTE SECRETARIA)
    // -------------------------------------------------------------------------
    case 'folha_frequencia_estagiario': {
      const listaEstagiarios: Estagiario[] = ctx.estagiario
        ? [ctx.estagiario]
        : (ctx.estagiarios || [])
            .filter((e) => e.status === 'ativo')
            .filter((e) =>
              custom.filtroSecretariaEstagio ? e.secretaria === custom.filtroSecretariaEstagio : true
            )
            .slice(0, 40);

      const alvos = listaEstagiarios.length > 0 ? listaEstagiarios : [estagiarioExemplo()];
      const doc = new jsPDF({ unit: 'mm', format: 'a4' });
      const feriadosMap = new Map(gerarFeriadosDoAno(ano).map((f) => [f.data, f.nome]));
      const diasNoMes = new Date(ano, mes, 0).getDate();

      for (let idx = 0; idx < alvos.length; idx++) {
        const est = alvos[idx];
        if (idx > 0) doc.addPage();

        const contratoAtivo =
          ctx.estagiario?.id === est.id
            ? ctx.contratosEstagiario?.find((ct) => ct.ativo) ?? ctx.contratosEstagiario?.[0]
            : undefined;

        let y = await desenharCabecalhoInstitucional(doc, {
          titulo: 'Folha de Frequência de Estágio',
          subtitulo: `Competência: ${competenciaLabel} • Lei Federal nº 11.788/2008`,
          etiquetaCodigo: `${String(mes).padStart(2, '0')}/${ano}`,
          compacto: true,
          configs,
        });

        autoTable(doc, {
          startY: y,
          theme: 'grid',
          styles: { fontSize: 7.5, cellPadding: 1.4, textColor: PMRC_COLORS.ink, lineColor: PMRC_COLORS.border },
          body: [
            [
              { content: `Estagiário(a): ${est.nome.toUpperCase()}`, colSpan: 2, styles: { fontStyle: 'bold' } },
              `CPF: ${cpfEstagiario(est, false)}`,
            ],
            [
              `Curso: ${est.curso || '_______________________'}`,
              `Nível: ${est.nivel.toUpperCase()}`,
              `Regime: ${est.tipoRemuneracao === 'remunerado' ? 'Remunerado' : 'Obrigatório'}`,
            ],
            [
              `Secretaria: ${est.secretaria}`,
              `Lotação / Setor: ${est.setor || '____________________'}`,
              `Supervisor(a): ${est.tutorNome || '____________________'}`,
            ],
            [
              `Contrato CIEE: ${contratoAtivo?.numeroContrato || '________________'}`,
              `Início: ${contratoAtivo?.dataInicio ? formatarDataBR(contratoAtivo.dataInicio) : '____/____/______'}`,
              `Término: ${contratoAtivo?.dataFinal ? formatarDataBR(contratoAtivo.dataFinal) : '____/____/______'}`,
            ],
          ],
          margin: { left: 15, right: 15 },
        });
        y = obterFinalY(doc, y + 24) + 2.5;

        const linhasDias: Array<Array<string | { content: string; colSpan?: number; styles?: Record<string, unknown> }>> = [];
        for (let dia = 1; dia <= diasNoMes; dia++) {
          const iso = `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
          const dow = new Date(`${iso}T12:00:00`).getDay();
          const diaSemana = DIAS_SEMANA_CURTO[dow];
          const ehFimDeSemana = dow === 0 || dow === 6;
          const feriadoNome = feriadosMap.get(iso);

          if (ehFimDeSemana) {
            linhasDias.push([
              { content: String(dia).padStart(2, '0'), styles: { fillColor: [241, 245, 249], textColor: PMRC_COLORS.muted, fontStyle: 'bold' } },
              { content: diaSemana, styles: { fillColor: [241, 245, 249], textColor: PMRC_COLORS.muted } },
              {
                content: dow === 0 ? 'DOMINGO' : 'SÁBADO',
                colSpan: 6,
                styles: { fillColor: [241, 245, 249], textColor: PMRC_COLORS.muted, halign: 'center', fontStyle: 'italic' },
              },
            ]);
          } else if (feriadoNome) {
            linhasDias.push([
              { content: String(dia).padStart(2, '0'), styles: { fillColor: PMRC_COLORS.amberBg, textColor: PMRC_COLORS.amberInk, fontStyle: 'bold' } },
              { content: diaSemana, styles: { fillColor: PMRC_COLORS.amberBg, textColor: PMRC_COLORS.amberInk } },
              {
                content: `FERIADO / PONTO FACULTATIVO — ${feriadoNome.toUpperCase()}`,
                colSpan: 6,
                styles: { fillColor: PMRC_COLORS.amberBg, textColor: PMRC_COLORS.amberInk, halign: 'center', fontStyle: 'bold', fontSize: 6.6 },
              },
            ]);
          } else {
            linhasDias.push([String(dia).padStart(2, '0'), diaSemana, '', '', '', '', '', '']);
          }
        }

        autoTable(doc, {
          startY: y,
          head: [
            [
              { content: 'Dia', rowSpan: 2, styles: { valign: 'middle' } },
              { content: 'Sem.', rowSpan: 2, styles: { valign: 'middle' } },
              { content: 'Manhã', colSpan: 2, styles: { halign: 'center' } },
              { content: 'Tarde', colSpan: 2, styles: { halign: 'center' } },
              { content: 'Assinatura / Rubrica', colSpan: 2, styles: { halign: 'center' } },
            ],
            ['Entrada', 'Saída', 'Entrada', 'Saída', 'Estagiário(a)', 'Chefia / Supervisor'],
          ],
          body: linhasDias,
          theme: 'grid',
          styles: { fontSize: 6.7, cellPadding: 0.95, textColor: PMRC_COLORS.ink, lineColor: PMRC_COLORS.border, halign: 'center' },
          headStyles: { fillColor: PMRC_COLORS.navy, textColor: 255, fontSize: 7, fontStyle: 'bold', cellPadding: 1.1 },
          columnStyles: {
            0: { cellWidth: 10 },
            1: { cellWidth: 12 },
            2: { cellWidth: 19 },
            3: { cellWidth: 19 },
            4: { cellWidth: 19 },
            5: { cellWidth: 19 },
            6: { cellWidth: 41 },
            7: { cellWidth: 41 },
          },
          margin: { left: 15, right: 15 },
        });

        const endY = obterFinalY(doc, 250) + 5;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(...PMRC_COLORS.slate);
        doc.text('Total de Faltas: ______   Dias de Recesso: ______   Observações: _____________________________________________________', 15, endY);

        const sigY = Math.min(endY + 14, 275);
        doc.setDrawColor(...PMRC_COLORS.ink);
        doc.setLineWidth(0.3);
        doc.line(20, sigY, 92, sigY);
        doc.line(118, sigY, 190, sigY);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.8);
        doc.setTextColor(...PMRC_COLORS.ink);
        doc.text(est.nome.toUpperCase(), 56, sigY + 4, { align: 'center' });
        doc.text('Responsável do Setor / Supervisor', 154, sigY + 4, { align: 'center' });
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(...PMRC_COLORS.muted);
        doc.text('Estagiário(a)', 56, sigY + 7.5, { align: 'center' });
        doc.text(`Carimbo e Assinatura • ${formatarDataBR(dataIso)}`, 154, sigY + 7.5, { align: 'center' });
      }

      aplicarRodapeInstitucional(doc, dataIso, `Folha de Frequência Estágio — ${competenciaLabel}`);

      return {
        blob: doc.output('blob'),
        nomeArquivo:
          alvos.length === 1
            ? `FolhaFrequencia_${sanitizarNomeArquivo(alvos[0].nome)}_${competenciaCodigo}.pdf`
            : `FolhasFrequencia_Lote_${competenciaCodigo}_${alvos.length}est.pdf`,
        titulo:
          alvos.length === 1
            ? `Folha de Frequência — ${alvos[0].nome}`
            : `Folhas de Frequência em Lote (${alvos.length} estagiários)`,
        subtitulo: `Competência ${competenciaLabel}`,
        textoSei: `FOLHA DE FREQUÊNCIA DO ESTÁGIO — ${competenciaLabel}\nEstagiário(s): ${alvos.map((a) => `${a.nome} (${a.secretaria})`).join(', ')}`,
        paginas: doc.getNumberOfPages(),
      };
    }

    // -------------------------------------------------------------------------
    // 26. MEMORANDO DE FOLHA DE PAGAMENTO DOS ESTAGIÁRIOS (FoPag + TOTALIZADOR CIEE)
    // -------------------------------------------------------------------------
    case 'memorando_fopag_estagiarios': {
      const numMemo = custom.numeroDocumento || '___';
      const folha = ctx.folhaEstagio;
      const estMap = new Map((ctx.estagiarios || []).map((e) => [e.id, e]));
      const lancs = (ctx.lancamentosFolha || []).filter((l) => !l.foraDaFolha);
      const taxaUnit = folha?.valorTaxaCieePadrao ?? custom.valorTaxaCieeUnitario ?? 61.57;

      const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      let y = await desenharCabecalhoInstitucional(doc, {
        titulo: `Memorando nº ${numMemo}/${custom.anoDocumento} — Folha de Pagamento de Estagiários`,
        subtitulo: `Competência: ${competenciaLabel} • Encaminhamento DRH → Departamento Pessoal / Fazenda`,
        etiquetaCodigo: `FOPAG • ${competenciaCodigo}`,
        compacto: true,
        configs,
      });

      const totalQt = lancs.length;
      const totalBolsaVt = lancs.reduce((acc, l) => acc + (l.valorLiquido || 0), 0);
      const totalCiee = lancs.reduce((acc, l) => acc + (l.taxaCiee || 0), 0);
      const custoGlobal = totalBolsaVt + totalCiee;

      const intro = `Da: Divisão de Recursos Humanos (DRH)   |   Para: Departamento Pessoal / Secretaria Municipal de Fazenda   |   Processo SEI: ${custom.seiNup || folha?.seiNup || 'A informar'}\nEncaminhamos para conferência, empenho e pagamento a Folha de Pagamento dos Estagiários referente à competência ${competenciaLabel}, contemplando ${totalQt} estagiário(s) remunerado(s), conforme discriminação analítica abaixo:`;
      y = desenharParagrafosJustificados(doc, y, [intro], { fontSize: 8.6, lineHeight: 4.5, gap: 3 });

      const linhas =
        lancs.length > 0
          ? lancs
              .slice()
              .sort((a, b) => a.secretaria.localeCompare(b.secretaria) || a.estagiarioNome.localeCompare(b.estagiarioNome))
              .map((l, idx) => {
                const est = estMap.get(l.estagiarioId);
                const statusTxt = est?.status === 'desligado' ? 'INATIVO' : 'ATIVO';
                return [
                  String(idx + 1).padStart(2, '0'),
                  l.estagiarioNome.toUpperCase(),
                  custom.mascararCpfLgpd ? l.estagiarioCpfMascarado : est ? formatarCPF(est.cpf) : l.estagiarioCpfMascarado,
                  l.secretaria,
                  est?.setor || '—',
                  est?.curso || '—',
                  l.numeroContrato || '—',
                  statusTxt,
                  String(l.diasTrabalhados),
                  String(l.faltas),
                  String(l.diasRecessoRemunerado),
                  formatarMoedaBRL(l.valorLiquido),
                  formatarMoedaBRL(l.taxaCiee),
                ];
              })
          : [['—', 'Nenhum lançamento remunerado encontrado na competência selecionada.', '—', '—', '—', '—', '—', '—', '0', '0', '0', 'R$ 0,00', 'R$ 0,00']];

      autoTable(doc, {
        startY: y,
        head: [['#', 'Estagiário(a)', 'CPF', 'Secretaria', 'Lotação', 'Curso', 'Contrato', 'Status', 'Dias', 'Faltas', 'Rec.', 'Bolsa + VT', 'Taxa CIEE']],
        body: linhas,
        theme: 'grid',
        styles: { fontSize: 6.9, cellPadding: 1.4, textColor: PMRC_COLORS.ink, lineColor: PMRC_COLORS.border },
        headStyles: { fillColor: PMRC_COLORS.navy, textColor: 255, fontSize: 7.2, fontStyle: 'bold' },
        alternateRowStyles: { fillColor: PMRC_COLORS.surface },
        didParseCell: (hookData) => {
          if (hookData.section === 'body' && hookData.column.index === 7) {
            const val = String(hookData.cell.raw || '');
            if (val === 'ATIVO') {
              hookData.cell.styles.textColor = PMRC_COLORS.emerald;
              hookData.cell.styles.fontStyle = 'bold';
            } else if (val === 'INATIVO') {
              hookData.cell.styles.textColor = PMRC_COLORS.rose;
              hookData.cell.styles.fontStyle = 'bold';
            }
          }
        },
        columnStyles: {
          0: { cellWidth: 8, halign: 'center' },
          2: { cellWidth: 25 },
          7: { cellWidth: 15, halign: 'center' },
          8: { cellWidth: 10, halign: 'center' },
          9: { cellWidth: 11, halign: 'center' },
          10: { cellWidth: 10, halign: 'center' },
          11: { cellWidth: 22, halign: 'right', fontStyle: 'bold' },
          12: { cellWidth: 20, halign: 'right' },
        },
        margin: { left: 14, right: 14, bottom: 18 },
      });

      y = garantirEspacoPagina(doc, obterFinalY(doc, 140) + 6, 42);

      // Quadro Totalizador CIEE
      autoTable(doc, {
        startY: y,
        head: [['Qt. Estagiários na Folha', 'Valor Unit. CIEE', 'Total Taxa CIEE', 'Total Bolsa + Aux. Transporte', 'Total Geral do Empenho']],
        body: [[
          String(totalQt),
          formatarMoedaBRL(taxaUnit),
          formatarMoedaBRL(totalCiee),
          formatarMoedaBRL(totalBolsaVt),
          formatarMoedaBRL(custoGlobal),
        ]],
        theme: 'grid',
        headStyles: { fillColor: PMRC_COLORS.navyDark, textColor: 255, fontSize: 8, halign: 'center' },
        bodyStyles: { fontSize: 9.5, fontStyle: 'bold', halign: 'center', fillColor: PMRC_COLORS.navyLight, textColor: PMRC_COLORS.navyDark },
        margin: { left: 14, right: 14 },
      });

      y = obterFinalY(doc, y + 20) + 6;
      desenharDataEAssinaturaAutoridade(
        doc,
        y,
        custom.chefeRhNome,
        custom.chefeRhCargo,
        configs?.assinantes_oficiais?.assinanteDiretorMatricula,
        dataIso
      );
      aplicarRodapeInstitucional(doc, dataIso, `Memorando FoPag Estagiários — ${competenciaLabel}`);

      return {
        blob: doc.output('blob'),
        nomeArquivo: `Memorando_FoPag_Estagiarios_${competenciaCodigo}.pdf`,
        titulo: `Memorando FoPag Estagiários (${competenciaLabel})`,
        subtitulo: `${totalQt} estagiário(s) • Total ${formatarMoedaBRL(custoGlobal)}`,
        textoSei: `MEMORANDO Nº ${numMemo}/${custom.anoDocumento} — FOLHA DE PAGAMENTO DE ESTAGIÁRIOS (${competenciaLabel})\nQt. Estagiários: ${totalQt}\nTotal Bolsa + VT: ${formatarMoedaBRL(totalBolsaVt)}\nTotal Taxa CIEE: ${formatarMoedaBRL(totalCiee)}\nTotal Geral: ${formatarMoedaBRL(custoGlobal)}`,
        paginas: doc.getNumberOfPages(),
      };
    }

    // -------------------------------------------------------------------------
    // 27. RELAÇÃO DE ESTAGIÁRIOS POR SECRETARIA — ATIVOS COMPLETO (LGPD)
    // -------------------------------------------------------------------------
    case 'relacao_estagiarios_secretaria': {
      const ativos = (ctx.estagiarios || [])
        .filter((e) => e.status === 'ativo')
        .filter((e) =>
          custom.filtroSecretariaEstagio ? e.secretaria === custom.filtroSecretariaEstagio : true
        )
        .sort((a, b) => a.secretaria.localeCompare(b.secretaria) || a.nome.localeCompare(b.nome));

      const grupos = new Map<string, Estagiario[]>();
      for (const e of ativos) {
        const sec = e.secretaria || 'Sem Secretaria';
        const list = grupos.get(sec) ?? [];
        list.push(e);
        grupos.set(sec, list);
      }

      const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      let y = await desenharCabecalhoInstitucional(doc, {
        titulo: 'Relação de Estagiários por Secretaria — Ativos Completo',
        subtitulo: `Competência de Referência: ${competenciaLabel} • ${custom.mascararCpfLgpd ? 'CPFs mascarados conforme LGPD (Portal da Transparência)' : 'Uso Interno DRH'}`,
        etiquetaCodigo: `${ativos.length} ATIVOS`,
        compacto: true,
        configs,
      });

      const bodyRows: Array<Array<string | { content: string; colSpan?: number; styles?: Record<string, unknown> }>> = [];
      if (grupos.size === 0) {
        bodyRows.push([{ content: 'Nenhum estagiário ativo encontrado para o filtro selecionado.', colSpan: 8, styles: { halign: 'center' } }]);
      } else {
        for (const [sec, lista] of grupos.entries()) {
          bodyRows.push([
            {
              content: `SECRETARIA: ${sec.toUpperCase()}  (${lista.length} estagiário(s))`,
              colSpan: 8,
              styles: { fillColor: PMRC_COLORS.navyLight, textColor: PMRC_COLORS.navyDark, fontStyle: 'bold', fontSize: 7.8 },
            },
          ]);
          for (const e of lista) {
            bodyRows.push([
              e.nome.toUpperCase(),
              cpfEstagiario(e, custom.mascararCpfLgpd),
              e.curso || '—',
              e.nivel.toUpperCase(),
              e.setor || '—',
              e.tutorNome || '—',
              e.tipoRemuneracao === 'remunerado' ? 'Remunerado' : 'Obrigatório',
              `${e.mesesAcumuladosCnpj}m`,
            ]);
          }
          bodyRows.push([
            {
              content: `Subtotal ${sec}: ${lista.length} estagiário(s)`,
              colSpan: 8,
              styles: { fillColor: PMRC_COLORS.surface, textColor: PMRC_COLORS.slate, fontStyle: 'bold', halign: 'right', fontSize: 7.3 },
            },
          ]);
        }
        bodyRows.push([
          {
            content: `TOTAL GERAL DE ESTAGIÁRIOS ATIVOS: ${ativos.length}  (${grupos.size} Secretaria(s))`,
            colSpan: 8,
            styles: { fillColor: PMRC_COLORS.navy, textColor: 255, fontStyle: 'bold', halign: 'right', fontSize: 8.2 },
          },
        ]);
      }

      autoTable(doc, {
        startY: y,
        head: [['Estagiário(a)', 'CPF', 'Curso', 'Nível', 'Local / Setor', 'Supervisor / Tutor', 'Regime', 'CNPJ']],
        body: bodyRows,
        theme: 'grid',
        styles: { fontSize: 7.4, cellPadding: 1.6, textColor: PMRC_COLORS.ink, lineColor: PMRC_COLORS.border },
        headStyles: { fillColor: PMRC_COLORS.navy, textColor: 255, fontSize: 7.6, fontStyle: 'bold' },
        columnStyles: {
          1: { cellWidth: 28 },
          3: { cellWidth: 18, halign: 'center' },
          6: { cellWidth: 24, halign: 'center' },
          7: { cellWidth: 14, halign: 'center' },
        },
        margin: { left: 14, right: 14, bottom: 18 },
      });

      aplicarRodapeInstitucional(doc, dataIso, `Relação Estagiários Ativos por Secretaria (${ativos.length})`);

      return {
        blob: doc.output('blob'),
        nomeArquivo: `Relacao_Estagiarios_Secretaria_Ativos_${competenciaCodigo}.pdf`,
        titulo: `Relação por Secretaria — Ativos (${ativos.length})`,
        subtitulo: competenciaLabel,
        textoSei: `RELAÇÃO DE ESTAGIÁRIOS ATIVOS POR SECRETARIA (${competenciaLabel})\nTotal: ${ativos.length} estagiário(s) em ${grupos.size} secretaria(s).`,
        paginas: doc.getNumberOfPages(),
      };
    }

    // -------------------------------------------------------------------------
    // 28. RELAÇÃO POR SECRETARIA — ATIVOS FORA DA FOLHA DE PAGAMENTO
    // -------------------------------------------------------------------------
    case 'relacao_estagiarios_fora_fopag': {
      const idsNaFolha = new Set(
        (ctx.lancamentosFolha || []).filter((l) => !l.foraDaFolha).map((l) => l.estagiarioId)
      );
      const fora = (ctx.estagiarios || [])
        .filter((e) => e.status === 'ativo' && (!e.id || !idsNaFolha.has(e.id)))
        .filter((e) =>
          custom.filtroSecretariaEstagio ? e.secretaria === custom.filtroSecretariaEstagio : true
        )
        .sort((a, b) => a.secretaria.localeCompare(b.secretaria) || a.nome.localeCompare(b.nome));

      const grupos = new Map<string, Estagiario[]>();
      for (const e of fora) {
        const sec = e.secretaria || 'Sem Secretaria';
        const list = grupos.get(sec) ?? [];
        list.push(e);
        grupos.set(sec, list);
      }

      const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      const y = await desenharCabecalhoInstitucional(doc, {
        titulo: 'Relação por Secretaria — Ativos Fora da Folha de Pagamento',
        subtitulo: `Competência: ${competenciaLabel} • Estagiários ativos sem remuneração lançada na FoPag`,
        etiquetaCodigo: `${fora.length} FORA FOPAG`,
        compacto: true,
        configs,
      });

      const bodyRows: Array<Array<string | { content: string; colSpan?: number; styles?: Record<string, unknown> }>> = [];
      if (grupos.size === 0) {
        bodyRows.push([{ content: 'Todos os estagiários ativos constam na folha desta competência.', colSpan: 7, styles: { halign: 'center' } }]);
      } else {
        for (const [sec, lista] of grupos.entries()) {
          bodyRows.push([
            {
              content: `SECRETARIA: ${sec.toUpperCase()}  (${lista.length} fora da folha)`,
              colSpan: 7,
              styles: { fillColor: PMRC_COLORS.amberBg, textColor: PMRC_COLORS.amberInk, fontStyle: 'bold', fontSize: 7.8 },
            },
          ]);
          for (const e of lista) {
            bodyRows.push([
              e.nome.toUpperCase(),
              cpfEstagiario(e, custom.mascararCpfLgpd),
              e.curso || '—',
              e.setor || '—',
              e.tutorNome || '—',
              e.tipoRemuneracao === 'remunerado' ? 'Remunerado (Verificar)' : 'Obrigatório (Não Remun.)',
              e.observacoes?.slice(0, 60) || 'Sem lançamento na competência',
            ]);
          }
          bodyRows.push([
            {
              content: `Subtotal ${sec}: ${lista.length} estagiário(s)`,
              colSpan: 7,
              styles: { fillColor: PMRC_COLORS.surface, textColor: PMRC_COLORS.slate, fontStyle: 'bold', halign: 'right', fontSize: 7.3 },
            },
          ]);
        }
        bodyRows.push([
          {
            content: `TOTAL GERAL FORA DA FOLHA (${competenciaLabel}): ${fora.length}`,
            colSpan: 7,
            styles: { fillColor: PMRC_COLORS.navy, textColor: 255, fontStyle: 'bold', halign: 'right', fontSize: 8.2 },
          },
        ]);
      }

      autoTable(doc, {
        startY: y,
        head: [['Estagiário(a)', 'CPF', 'Curso', 'Local / Setor', 'Supervisor / Tutor', 'Regime', 'Motivo / Observação']],
        body: bodyRows,
        theme: 'grid',
        styles: { fontSize: 7.4, cellPadding: 1.6, textColor: PMRC_COLORS.ink, lineColor: PMRC_COLORS.border },
        headStyles: { fillColor: PMRC_COLORS.navy, textColor: 255, fontSize: 7.6, fontStyle: 'bold' },
        columnStyles: {
          1: { cellWidth: 28 },
          5: { cellWidth: 36, halign: 'center' },
        },
        margin: { left: 14, right: 14, bottom: 18 },
      });

      aplicarRodapeInstitucional(doc, dataIso, `Estagiários Ativos Fora da FoPag — ${competenciaLabel}`);

      return {
        blob: doc.output('blob'),
        nomeArquivo: `Relacao_Estagiarios_Ativos_Fora_FoPag_${competenciaCodigo}.pdf`,
        titulo: `Ativos Fora da FoPag (${fora.length})`,
        subtitulo: competenciaLabel,
        textoSei: `RELAÇÃO POR SECRETARIA — ATIVOS FORA DA FOPAG (${competenciaLabel})\nTotal: ${fora.length} estagiário(s).`,
        paginas: doc.getNumberOfPages(),
      };
    }

    // -------------------------------------------------------------------------
    // 29. RELAÇÃO DE ESTAGIÁRIOS POR SUPERVISOR / TUTOR
    // -------------------------------------------------------------------------
    case 'relacao_estagiarios_supervisor': {
      const ativos = (ctx.estagiarios || [])
        .filter((e) => e.status === 'ativo')
        .filter((e) =>
          custom.filtroSupervisorEstagio
            ? (e.tutorNome || '').toLowerCase() === custom.filtroSupervisorEstagio.toLowerCase()
            : true
        )
        .filter((e) =>
          custom.filtroSecretariaEstagio ? e.secretaria === custom.filtroSecretariaEstagio : true
        )
        .sort((a, b) => (a.tutorNome || 'ZZZ').localeCompare(b.tutorNome || 'ZZZ') || a.nome.localeCompare(b.nome));

      const grupos = new Map<string, Estagiario[]>();
      for (const e of ativos) {
        const sup = e.tutorNome?.trim() || 'Supervisor não vinculado';
        const list = grupos.get(sup) ?? [];
        list.push(e);
        grupos.set(sup, list);
      }

      const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      const y = await desenharCabecalhoInstitucional(doc, {
        titulo: 'Relação de Estagiários por Supervisor / Tutor',
        subtitulo: `Competência: ${competenciaLabel} • Controle de Supervisão Técnica (Art. 9º, III da Lei nº 11.788/2008 — Máx. 10 por supervisor)`,
        etiquetaCodigo: `${grupos.size} SUPERVISOR(ES)`,
        compacto: true,
        configs,
      });

      const bodyRows: Array<Array<string | { content: string; colSpan?: number; styles?: Record<string, unknown> }>> = [];
      if (grupos.size === 0) {
        bodyRows.push([{ content: 'Nenhum estagiário ativo encontrado para o supervisor selecionado.', colSpan: 7, styles: { halign: 'center' } }]);
      } else {
        for (const [sup, lista] of grupos.entries()) {
          const alertaLimite = lista.length > 10 ? '  [ATENÇÃO: ACIMA DO LIMITE DE 10!]' : '';
          bodyRows.push([
            {
              content: `SUPERVISOR(A): ${sup.toUpperCase()}  —  ${lista.length} estagiário(s)${alertaLimite}`,
              colSpan: 7,
              styles: {
                fillColor: lista.length > 10 ? [254, 226, 226] : PMRC_COLORS.navyLight,
                textColor: lista.length > 10 ? PMRC_COLORS.rose : PMRC_COLORS.navyDark,
                fontStyle: 'bold',
                fontSize: 7.8,
              },
            },
          ]);
          for (const e of lista) {
            bodyRows.push([
              e.nome.toUpperCase(),
              cpfEstagiario(e, custom.mascararCpfLgpd),
              e.secretaria,
              e.setor || '—',
              e.curso || '—',
              e.tipoRemuneracao === 'remunerado' ? 'Remunerado' : 'Obrigatório',
              `${e.mesesAcumuladosCnpj}m`,
            ]);
          }
        }
        bodyRows.push([
          {
            content: `TOTAL GERAL: ${ativos.length} estagiário(s) distribuído(s) entre ${grupos.size} supervisor(es)`,
            colSpan: 7,
            styles: { fillColor: PMRC_COLORS.navy, textColor: 255, fontStyle: 'bold', halign: 'right', fontSize: 8.2 },
          },
        ]);
      }

      autoTable(doc, {
        startY: y,
        head: [['Estagiário(a)', 'CPF', 'Secretaria', 'Lotação / Setor', 'Curso', 'Regime', 'CNPJ']],
        body: bodyRows,
        theme: 'grid',
        styles: { fontSize: 7.4, cellPadding: 1.6, textColor: PMRC_COLORS.ink, lineColor: PMRC_COLORS.border },
        headStyles: { fillColor: PMRC_COLORS.navy, textColor: 255, fontSize: 7.6, fontStyle: 'bold' },
        columnStyles: {
          1: { cellWidth: 28 },
          5: { cellWidth: 25, halign: 'center' },
          6: { cellWidth: 14, halign: 'center' },
        },
        margin: { left: 14, right: 14, bottom: 18 },
      });

      aplicarRodapeInstitucional(doc, dataIso, `Relação Estagiários por Supervisor — ${competenciaLabel}`);

      return {
        blob: doc.output('blob'),
        nomeArquivo: `Relacao_Estagiarios_Supervisor_${competenciaCodigo}.pdf`,
        titulo: `Relação por Supervisor (${ativos.length} est.)`,
        subtitulo: custom.filtroSupervisorEstagio || `Todos os ${grupos.size} supervisores`,
        textoSei: `RELAÇÃO DE ESTAGIÁRIOS POR SUPERVISOR (${competenciaLabel})\nTotal: ${ativos.length} estagiário(s) em ${grupos.size} supervisor(es).`,
        paginas: doc.getNumberOfPages(),
      };
    }

    // -------------------------------------------------------------------------
    // 30–35. EXPEDIENTES DE SERVIÇOS COMUNITÁRIOS (APENADOS / TJ-RJ)
    // -------------------------------------------------------------------------
    case 'apenado_oficio':
    case 'apenado_oficio_frequencia':
    case 'apenado_memorando':
    case 'apenado_despacho':
    case 'apenado_termo_compromisso':
    case 'apenado_telegrama': {
      const ap = ctx.apenado ?? apenadoExemplo();
      const numDoc = custom.numeroDocumento || '___';
      const seiRef = custom.seiNup || ap.seiNup || 'A informar';
      const doc = new jsPDF({ unit: 'mm', format: 'a4' });

      const mapaTitulos: Record<string, { titulo: string; sub: string; codigo: string; paragrafos: string[]; assinante: 'secretario' | 'diretor' | 'termo' }> = {
        apenado_oficio: {
          titulo: `Ofício nº ${numDoc}/${custom.anoDocumento} — DRH/SMA`,
          sub: `Ref.: Processo Judicial nº ${ap.processoJudicial} • SEI: ${seiRef}`,
          codigo: 'PSC • OFÍCIO TJ',
          paragrafos: [
            `Excelentíssimo(a) Sr.(a) Juiz(a) de Direito da ${ap.varaComarca || 'Vara Competente'},`,
            `Cumprimentando-o(a), informamos a Vossa Excelência a situação atual do cumprimento da pena de Prestação de Serviços à Comunidade referente ao(à) prestador(a) ${ap.nome.toUpperCase()}, CPF ${ap.cpfMascarado}, lotado(a) em ${ap.localLotacao || 'setor municipal'} (${ap.secretariaLotacao || 'PMRC'}):`,
            `• Data de início: ${formatarDataBR(ap.dataInicio)}   |   Previsão de término: ${formatarDataBR(ap.dataFinalPrevista)}\n• Carga horária cumprida: ${ap.horasCumpridasTotal}h de ${ap.cargaHorariaTotalPena}h fixadas\n• Situação cadastral: ${ap.status.toUpperCase()}`,
            'Permanecemos à inteira disposição desse r. Juízo para quaisquer esclarecimentos adicionais. Respeitosamente,',
          ],
          assinante: 'secretario',
        },
        apenado_oficio_frequencia: {
          titulo: `Ofício de Remessa de Frequência nº ${numDoc}/${custom.anoDocumento}`,
          sub: `Processo Judicial nº ${ap.processoJudicial} • ${ap.varaComarca || 'TJ-RJ'}`,
          codigo: 'PSC • FREQUÊNCIA',
          paragrafos: [
            `Excelentíssimo(a) Sr.(a) Juiz(a) de Direito da ${ap.varaComarca || 'Vara Competente'},`,
            `Encaminhamos a esse r. Juízo a(s) folha(s) de frequência devidamente assinadas do(a) prestador(a) de serviços à comunidade ${ap.nome.toUpperCase()}, CPF ${ap.cpfMascarado}, lotado(a) em ${ap.localLotacao || 'setor municipal'} (${ap.secretariaLotacao || 'PMRC'}), totalizando até a presente data ${ap.horasCumpridasTotal} horas cumpridas de um total de ${ap.cargaHorariaTotalPena} horas determinadas.`,
            'Sem mais para o momento, renovamos protestos de elevada estima e consideração.',
          ],
          assinante: 'diretor',
        },
        apenado_memorando: {
          titulo: `Memorando nº ${numDoc}/${custom.anoDocumento} — DRH/SMA`,
          sub: `Encaminhamento para Prestação de Serviços à Comunidade • SEI: ${seiRef}`,
          codigo: 'PSC • MEMORANDO',
          paragrafos: [
            `Para: ${ap.secretariaLotacao || 'Secretaria Municipal'} — ${ap.localLotacao || 'Setor'} (A/C ${ap.responsavelLocal || 'Chefia do Setor'})`,
            `Encaminhamos o(a) Sr.(a) ${ap.nome.toUpperCase()}, CPF ${ap.cpfMascarado}, para cumprimento de Prestação de Serviços à Comunidade conforme determinação judicial nos autos do Processo nº ${ap.processoJudicial} (${ap.varaComarca || 'TJ-RJ'}), com carga horária total de ${ap.cargaHorariaTotalPena} horas, início em ${formatarDataBR(ap.dataInicio)} e término previsto em ${formatarDataBR(ap.dataFinalPrevista)}.`,
            'Solicitamos o preenchimento rigoroso da Folha de Frequência mensal e sua devolução à Divisão de Recursos Humanos até o 2º dia útil do mês subsequente para remessa formal ao Tribunal de Justiça.',
          ],
          assinante: 'diretor',
        },
        apenado_despacho: {
          titulo: 'Despacho Administrativo — Serviços Comunitários',
          sub: `Processo Judicial nº ${ap.processoJudicial} • SEI: ${seiRef}`,
          codigo: 'PSC • DESPACHO',
          paragrafos: [
            `Em atenção ao expediente recebido do Tribunal de Justiça do Estado do Rio de Janeiro (${ap.varaComarca || 'Vara Competente'}), foi realizada pesquisa nos registros funcionais e controle de frequência referentes ao(à) prestador(a) de serviços à comunidade ${ap.nome.toUpperCase()}, CPF ${ap.cpfMascarado}, lotado(a) em ${ap.localLotacao || 'setor municipal'} (${ap.secretariaLotacao || 'PMRC'}).`,
            `Cumprimento apurado até a presente data: ${ap.horasCumpridasTotal}h de ${ap.cargaHorariaTotalPena}h determinadas (início em ${formatarDataBR(ap.dataInicio)}, término previsto em ${formatarDataBR(ap.dataFinalPrevista)}).`,
            'Encaminhe-se o presente expediente para ciência e demais providências cabíveis.',
          ],
          assinante: 'diretor',
        },
        apenado_termo_compromisso: {
          titulo: 'Termo de Compromisso — Prestação de Serviços à Comunidade',
          sub: `Processo Judicial nº ${ap.processoJudicial} • ${ap.varaComarca || 'TJ-RJ'}`,
          codigo: 'PSC • TERMO',
          paragrafos: [
            `Eu, ${ap.nome.toUpperCase()}, inscrito(a) no CPF sob o nº ${formatarCPF(ap.cpf)}, residente em ${ap.endereco || 'Rio Claro/RJ'}, assumo perante a Prefeitura Municipal de Rio Claro/RJ o compromisso formal de cumprir a medida judicial de Prestação de Serviços à Comunidade determinada nos autos do Processo nº ${ap.processoJudicial} (${ap.varaComarca || 'TJ-RJ'}), no local ${ap.localLotacao || 'designado'} (${ap.secretariaLotacao || 'PMRC'}), com carga horária total de ${ap.cargaHorariaTotalPena} horas, a partir de ${formatarDataBR(ap.dataInicio)}.`,
            'Declaro estar plenamente ciente de que a assiduidade, pontualidade e disciplina serão reportadas mensalmente ao Juízo competente, podendo o descumprimento injustificado ensejar a comunicação imediata ao Tribunal de Justiça e revogação do benefício.',
          ],
          assinante: 'termo',
        },
        apenado_telegrama: {
          titulo: 'Notificação / Telegrama de Comparecimento (PSC)',
          sub: `Processo Judicial nº ${ap.processoJudicial} • ${ap.varaComarca || 'TJ-RJ'}`,
          codigo: 'PSC • NOTIFICAÇÃO',
          paragrafos: [
            `Destinatário: ${ap.nome.toUpperCase()}\nEndereço: ${ap.endereco || 'Rio Claro/RJ'}   |   Telefone: ${ap.telefone || 'Não informado'}`,
            `Comunicamos a V. S.ª que deverá comparecer com urgência à Divisão de Recursos Humanos da Prefeitura Municipal de Rio Claro/RJ (Av. João Batista Portugal, nº 230 — Centro), munido(a) de documento oficial com foto e CPF, para tratar de assunto de seu interesse referente ao cumprimento de Prestação de Serviços à Comunidade (Processo nº ${ap.processoJudicial} — ${ap.varaComarca || 'TJ-RJ'}).`,
            'O não comparecimento no prazo de 05 (cinco) dias úteis será comunicado imediatamente ao Juízo competente.',
          ],
          assinante: 'diretor',
        },
      };

      const spec = mapaTitulos[formId];
      let y = await desenharCabecalhoInstitucional(doc, {
        titulo: spec.titulo,
        subtitulo: spec.sub,
        etiquetaCodigo: spec.codigo,
        configs,
      });

      y = desenharParagrafosJustificados(doc, y + 4, spec.paragrafos, { recuo: true, fontSize: 10.2, lineHeight: 5.7, gap: 4.5 });
      y += 10;

      if (spec.assinante === 'termo') {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        doc.text(formatarDataExtensoPTBR(dataIso, 'Rio Claro, RJ'), 105, y, { align: 'center' });
        const sY = y + 18;
        doc.line(20, sY, 95, sY);
        doc.line(115, sY, 190, sY);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.text(ap.nome.toUpperCase(), 57.5, sY + 4.5, { align: 'center' });
        doc.text(custom.chefeRhNome, 152.5, sY + 4.5, { align: 'center' });
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.8);
        doc.text(`CPF: ${formatarCPF(ap.cpf)}`, 57.5, sY + 8.5, { align: 'center' });
        doc.text(custom.chefeRhCargo, 152.5, sY + 8.5, { align: 'center' });
      } else if (spec.assinante === 'secretario') {
        desenharDataEAssinaturaAutoridade(
          doc,
          y,
          custom.secretarioAdmNome,
          custom.secretarioAdmCargo,
          undefined,
          dataIso
        );
      } else {
        desenharDataEAssinaturaAutoridade(
          doc,
          y,
          custom.chefeRhNome,
          custom.chefeRhCargo,
          configs?.assinantes_oficiais?.assinanteDiretorMatricula,
          dataIso
        );
      }

      aplicarRodapeInstitucional(doc, dataIso, `${spec.titulo} — ${ap.nome}`);

      return {
        blob: doc.output('blob'),
        nomeArquivo: `${sanitizarNomeArquivo(formId)}_${sanitizarNomeArquivo(ap.nome)}_${dataIso}.pdf`,
        titulo: spec.titulo,
        subtitulo: `${ap.nome} — Proc. ${ap.processoJudicial}`,
        textoSei: `${spec.titulo}\n${spec.sub}\n\n${spec.paragrafos.join('\n\n')}\n\n${formatarDataExtensoPTBR(dataIso, 'Rio Claro, RJ')}`,
        paginas: doc.getNumberOfPages(),
      };
    }

    default:
      return null;
  }
}
