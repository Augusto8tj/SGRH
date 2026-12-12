import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import JSZip from 'jszip';
import type {
  Candidato,
  Estagiario,
  FolhaEstagio,
  LancamentoFolhaEstagio,
} from '../types/database.ts';
import {
  formatarCPF,
  formatarDataExtensoPTBR,
  formatarMoedaBRL,
  mascararCPF,
  nomeMesPTBR,
} from './domainRules.ts';
import {
  BRASAO_PMRC_URL,
  DADOS_INSTITUCIONAIS_PADRAO,
  OITO_DOCUMENTOS_ADMISSIONAIS,
  type DocumentoAdmissionalSpec,
} from './templatesCatalog.ts';

// =============================================================================
// 1. INTERPOLAÇÃO SEGURA & HTML LIMPO PARA EDITOR DO SEI
// =============================================================================

export function escaparHtml(texto: string): string {
  return texto
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function interpolarTemplate(
  template: string,
  variaveis: Record<string, string | number | undefined | null>
): string {
  return template.replace(/\{\{([A-Z0-9_]+)\}\}/g, (_match, chave: string) => {
    const val = variaveis[chave];
    if (val === undefined || val === null || val === '') return `[${chave}]`;
    return String(val);
  });
}

/**
 * Gera HTML estruturado, limpo e sem estilos inline conflitantes, ideal para colar
 * diretamente no editor rico do SEI (Sistema Eletrônico de Informações).
 */
export function gerarHtmlLimpoSEI(titulo: string, corpoTexto: string, seiNup?: string): string {
  const tituloSeguro = escaparHtml(titulo);
  const nupHtml = seiNup
    ? `<p><strong>Processo SEI:</strong> ${escaparHtml(seiNup)}</p>`
    : '';
  const paragrafos = corpoTexto
    .split(/\n{2,}/)
    .map((bloco) => bloco.trim())
    .filter(Boolean)
    .map((bloco) => `<p>${escaparHtml(bloco).replace(/\n/g, '<br/>')}</p>`)
    .join('\n');

  return [
    `<div>`,
    `  <p><strong>${escaparHtml(DADOS_INSTITUCIONAIS_PADRAO.orgaoNome.toUpperCase())}</strong></p>`,
    `  <p>${escaparHtml(DADOS_INSTITUCIONAIS_PADRAO.secretariaAdministracao)}</p>`,
    `  <h3>${tituloSeguro}</h3>`,
    `  ${nupHtml}`,
    `  ${paragrafos}`,
    `</div>`,
  ].join('\n');
}

export async function copiarTextoPlano(texto: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    return false;
  }
}

export async function copiarHtmlParaSEI(titulo: string, corpoTexto: string, seiNup?: string): Promise<boolean> {
  const html = gerarHtmlLimpoSEI(titulo, corpoTexto, seiNup);
  try {
    if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
      const blobHtml = new Blob([html], { type: 'text/html' });
      const blobText = new Blob([corpoTexto], { type: 'text/plain' });
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': blobHtml,
          'text/plain': blobText,
        }),
      ]);
      return true;
    }
    await navigator.clipboard.writeText(html);
    return true;
  } catch {
    return copiarTextoPlano(corpoTexto);
  }
}

// =============================================================================
// 2. CARREGAMENTO DO BRASÃO OFICIAL & CABEÇALHO PDF PMRC
// =============================================================================

let cachedBrasaoDataUrl: string | null = null;

async function carregarBrasaoDataUrl(): Promise<string | null> {
  if (cachedBrasaoDataUrl) return cachedBrasaoDataUrl;
  try {
    const res = await fetch(BRASAO_PMRC_URL);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        cachedBrasaoDataUrl = typeof reader.result === 'string' ? reader.result : null;
        resolve(cachedBrasaoDataUrl ?? '');
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export interface ConfigInstitucionalDoc {
  orgaoNome?: string;
  cnpj?: string;
  enderecoInstitucional?: string;
  assinanteDiretorNome?: string;
  assinanteDiretorCargo?: string;
  assinanteDiretorMatricula?: string;
  assinanteSecretarioNome?: string;
  assinanteSecretarioCargo?: string;
  comissaoHeteroidentificacao?: string;
}

async function aplicarCabecalhoPMRC(
  doc: jsPDF,
  titulo: string,
  subtitulo?: string,
  config?: ConfigInstitucionalDoc
): Promise<number> {
  const brasao = await carregarBrasaoDataUrl();
  const pageWidth = doc.internal.pageSize.getWidth();

  if (brasao) {
    try {
      doc.addImage(brasao, 'PNG', 16, 10, 18, 22);
    } catch {
      // prossegue sem imagem caso o ambiente bloqueie canvas
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(
    (config?.orgaoNome || DADOS_INSTITUCIONAIS_PADRAO.orgaoNome).toUpperCase(),
    pageWidth / 2 + 5,
    16,
    { align: 'center' }
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  doc.text(DADOS_INSTITUCIONAIS_PADRAO.secretariaAdministracao, pageWidth / 2 + 5, 21, {
    align: 'center',
  });
  doc.setFontSize(8);
  doc.text(
    `CNPJ: ${config?.cnpj || DADOS_INSTITUCIONAIS_PADRAO.cnpj} — ${
      config?.enderecoInstitucional || DADOS_INSTITUCIONAIS_PADRAO.enderecoInstitucional
    }`,
    pageWidth / 2 + 5,
    26,
    { align: 'center' }
  );

  doc.setDrawColor(30, 58, 138);
  doc.setLineWidth(0.6);
  doc.line(15, 34, pageWidth - 15, 34);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  const titleLines = doc.splitTextToSize(titulo, pageWidth - 32);
  doc.text(titleLines, pageWidth / 2, 42, { align: 'center' });

  let nextY = 42 + titleLines.length * 5.5;
  if (subtitulo) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9.5);
    doc.setTextColor(71, 85, 105);
    doc.text(subtitulo, pageWidth / 2, nextY + 1, { align: 'center' });
    nextY += 8;
  } else {
    nextY += 4;
  }

  return nextY;
}

function aplicarRodapePMRC(doc: jsPDF) {
  const pageCount = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.3);
    doc.line(15, pageHeight - 14, pageWidth - 15, pageHeight - 14);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `SGRH — Prefeitura Municipal de Rio Claro/RJ • Documento oficial gerado em ${formatarDataExtensoPTBR()}`,
      15,
      pageHeight - 9
    );
    doc.text(`Página ${i} de ${pageCount}`, pageWidth - 15, pageHeight - 9, { align: 'right' });
  }
}

export function baixarBlob(blob: Blob, nomeArquivo: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nomeArquivo;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// =============================================================================
// 3. GERADOR GENÉRICO DE PDF OFICIAL (Ofícios, Memorandos, Despachos, Termos)
// =============================================================================

export interface ParametrosPdfTextoOficial {
  titulo: string;
  subtitulo?: string;
  corpo: string;
  config?: ConfigInstitucionalDoc;
  orientacao?: 'portrait' | 'landscape';
  incluirAssinatura?: boolean;
  assinanteNome?: string;
  assinanteCargo?: string;
  assinanteMatricula?: string;
  dataExtenso?: string;
}

export async function gerarPdfTextoOficialComMetadados(
  params: ParametrosPdfTextoOficial
): Promise<{ blob: Blob; paginas: number }> {
  const doc = new jsPDF({
    orientation: params.orientacao ?? 'portrait',
    unit: 'mm',
    format: 'a4',
  });
  let y = await aplicarCabecalhoPMRC(doc, params.titulo, params.subtitulo, params.config);
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const maxWidth = pageWidth - 32;

  const paragrafos = params.corpo.split('\n');
  for (const linha of paragrafos) {
    const texto = linha.trim();
    if (!texto) {
      y += 3.8;
      continue;
    }

    const ehTituloSecao = texto.startsWith('## ') || (/^\*\*[^*]+\*\*$/.test(texto) && texto.length < 110);
    const limpo = texto.replace(/^##\s+/, '').replace(/^\*\*([^*]+)\*\*$/, '$1');

    if (ehTituloSecao) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(30, 58, 138);
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10.5);
      doc.setTextColor(15, 23, 42);
    }

    const wrapped = doc.splitTextToSize(limpo, maxWidth);
    const alturaBloco = wrapped.length * 5.2 + (ehTituloSecao ? 2.5 : 1.5);
    if (y + alturaBloco > pageHeight - 22) {
      doc.addPage();
      y = 20;
    }
    doc.text(wrapped, 16, y);
    y += alturaBloco;
  }

  if (params.incluirAssinatura) {
    const espacoNecessario = 38;
    if (y + espacoNecessario > pageHeight - 18) {
      doc.addPage();
      y = 24;
    } else {
      y += 8;
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(params.dataExtenso || formatarDataExtensoPTBR(), pageWidth - 16, y, {
      align: 'right',
    });

    const sigY = y + 20;
    doc.setDrawColor(100, 116, 139);
    doc.setLineWidth(0.35);
    doc.line(pageWidth / 2 - 42, sigY, pageWidth / 2 + 42, sigY);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(
      params.assinanteNome ||
        params.config?.assinanteDiretorNome ||
        DADOS_INSTITUCIONAIS_PADRAO.assinanteDiretorNome,
      pageWidth / 2,
      sigY + 5,
      { align: 'center' }
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    const cargoLinha = [
      params.assinanteCargo ||
        params.config?.assinanteDiretorCargo ||
        DADOS_INSTITUCIONAIS_PADRAO.assinanteDiretorCargo,
      params.assinanteMatricula ? `Mat. ${params.assinanteMatricula}` : '',
    ]
      .filter(Boolean)
      .join(' · ');
    doc.text(cargoLinha, pageWidth / 2, sigY + 9.5, { align: 'center' });
  }

  aplicarRodapePMRC(doc);
  return {
    blob: doc.output('blob'),
    paginas: doc.getNumberOfPages(),
  };
}

export async function gerarPdfTextoOficial(params: ParametrosPdfTextoOficial): Promise<Blob> {
  const res = await gerarPdfTextoOficialComMetadados(params);
  return res.blob;
}

// =============================================================================
// 4. PACOTE ADMISSIONAL DE 8 PDFs EM 1 CLIQUE (CriarDiretorioERelatorio -> .ZIP)
// =============================================================================

function variaveisCandidato(candidato: Candidato, config?: ConfigInstitucionalDoc) {
  return {
    CANDIDATO_NOME: candidato.nome,
    CANDIDATO_CPF_FORMATADO: formatarCPF(candidato.cpf),
    CANDIDATO_CPF_MASCARADO: candidato.cpfMascarado || mascararCPF(candidato.cpf),
    CANDIDATO_RG: candidato.rg || '____________________',
    CANDIDATO_ENDERECO: candidato.endereco || '________________________________________',
    CANDIDATO_TELEFONE: candidato.telefone || '____________________',
    CARGO_NOME: candidato.cargoNome,
    EDITAL_CODIGO: candidato.editalCodigo,
    SECRETARIA: candidato.secretariaDestino || 'A definir pela Administração',
    SEI_NUP: candidato.seiNup || candidato.processoSolicitacao || 'A protocolar no SEI',
    EVENTO_COMPARECIMENTO: candidato.eventoComparecimento || 'Conforme publicação oficial',
    DATA_EXTENSO: formatarDataExtensoPTBR(),
    COMISSAO_HETEROIDENTIFICACAO:
      config?.comissaoHeteroidentificacao ||
      DADOS_INSTITUCIONAIS_PADRAO.comissaoHeteroidentificacao,
    ASSINANTE_DIRETOR_NOME:
      config?.assinanteDiretorNome || DADOS_INSTITUCIONAIS_PADRAO.assinanteDiretorNome,
    ASSINANTE_DIRETOR_CARGO:
      config?.assinanteDiretorCargo || DADOS_INSTITUCIONAIS_PADRAO.assinanteDiretorCargo,
  };
}

export async function gerarPdfAdmissional(
  spec: DocumentoAdmissionalSpec,
  candidato: Candidato,
  config?: ConfigInstitucionalDoc
): Promise<Blob> {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const vars = variaveisCandidato(candidato, config);
  const subtitulo = interpolarTemplate(spec.subtitulo, vars);
  let y = await aplicarCabecalhoPMRC(doc, spec.titulo, subtitulo, config);
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);

  for (const p of spec.paragrafos) {
    const texto = interpolarTemplate(p, vars);
    const wrapped = doc.splitTextToSize(texto, pageWidth - 32);
    doc.text(wrapped, 16, y);
    y += wrapped.length * 5.4 + 4;
  }

  if (spec.itensChecklist && spec.itensChecklist.length > 0) {
    autoTable(doc, {
      startY: y,
      head: [['Item', 'Documento / Etapa Obrigatória', 'Status']],
      body: spec.itensChecklist.map((item, idx) => [String(idx + 1), item, '[  ] Conferido']),
      theme: 'grid',
      headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 9 },
      bodyStyles: { fontSize: 9, textColor: [15, 23, 42] },
      columnStyles: {
        0: { cellWidth: 14, halign: 'center' },
        2: { cellWidth: 32, halign: 'center' },
      },
      margin: { left: 16, right: 16 },
    });
    const lastTable = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable;
    y = (lastTable?.finalY ?? y + 60) + 10;
  }

  if (spec.exigeArt299) {
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(148, 163, 184);
    doc.roundedRect(16, y, pageWidth - 32, 16, 2, 2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(51, 65, 85);
    const aviso = doc.splitTextToSize(
      'AVISO LEGAL (Art. 299 do Código Penal Brasileiro): Declaro serem verdadeiras todas as informações acima prestadas, ciente de que a falsidade ideológica sujeita o declarante às sanções civis, administrativas e penais cabíveis.',
      pageWidth - 38
    );
    doc.text(aviso, 19, y + 5.5);
    y += 22;
  }

  if (spec.exigeBlocoLgpd) {
    doc.setFillColor(239, 246, 255);
    doc.setDrawColor(147, 197, 253);
    doc.roundedRect(16, y, pageWidth - 32, 15, 2, 2, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(30, 58, 138);
    const lgpd = doc.splitTextToSize(
      'AUTORIZAÇÃO LGPD (Lei nº 13.709/2018): Autorizo o tratamento dos meus dados pessoais pela Prefeitura Municipal de Rio Claro/RJ exclusivamente para fins de instrução do processo admissional, folha de pagamento, obrigações legais e controle funcional.',
      pageWidth - 38
    );
    doc.text(lgpd, 19, y + 5);
    y += 22;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(formatarDataExtensoPTBR(), pageWidth - 16, Math.min(y + 4, 248), { align: 'right' });

  const sigY = Math.min(y + 24, 266);
  doc.line(50, sigY, pageWidth - 50, sigY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(candidato.nome, pageWidth / 2, sigY + 5, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`CPF: ${formatarCPF(candidato.cpf)}`, pageWidth / 2, sigY + 10, { align: 'center' });

  aplicarRodapePMRC(doc);
  return doc.output('blob');
}

export async function gerarZipPacoteAdmissional(
  candidato: Candidato,
  config?: ConfigInstitucionalDoc
): Promise<{ blob: Blob; nomeArquivo: string; quantidade: number }> {
  const zip = new JSZip();
  const cpfFormatado = formatarCPF(candidato.cpf);
  const nomeLimpo = candidato.nome.replace(/[\\/:*?"<>|]/g, '').trim();
  const pasta = zip.folder(`${nomeLimpo}_${cpfFormatado}`);

  for (const spec of OITO_DOCUMENTOS_ADMISSIONAIS) {
    const pdfBlob = await gerarPdfAdmissional(spec, candidato, config);
    const fileName = `${nomeLimpo}_${cpfFormatado}_${spec.codigoArquivo}.pdf`;
    pasta?.file(fileName, pdfBlob);
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  return {
    blob,
    nomeArquivo: `${nomeLimpo}_${cpfFormatado}_PacoteAdmissional.zip`,
    quantidade: OITO_DOCUMENTOS_ADMISSIONAIS.length,
  };
}

// =============================================================================
// 5. PACOTE PORTAL DA TRANSPARÊNCIA (4 PDFs DO FECHAMENTO DE ESTÁGIOS)
// =============================================================================

export async function gerarZipPacoteTransparencia(params: {
  folha: FolhaEstagio;
  lancamentos: LancamentoFolhaEstagio[];
  estagiariosAtivos: Estagiario[];
  config?: ConfigInstitucionalDoc;
}): Promise<{ blob: Blob; nomeArquivo: string }> {
  const { folha, lancamentos, estagiariosAtivos, config } = params;
  const zip = new JSZip();
  const prefixo = `${folha.ano}_${String(folha.mes).padStart(2, '0')}`;
  const compExtenso = `${nomeMesPTBR(folha.mes)} de ${folha.ano}`;

  const naFolha = lancamentos.filter((l) => !l.foraDaFolha);
  const idsNaFolha = new Set(naFolha.map((l) => l.estagiarioId));
  const ativosFora = estagiariosAtivos.filter((e) => e.id && !idsNaFolha.has(e.id));

  // 1. Memorando FoPag Estagiarios
  const memoDoc = new jsPDF({ unit: 'mm', format: 'a4' });
  const memoY = await aplicarCabecalhoPMRC(
    memoDoc,
    `MEMORANDO — FOLHA DE PAGAMENTO DE ESTAGIÁRIOS (${folha.competencia})`,
    `Competência: ${compExtenso} • SEI: ${folha.seiNup || 'A informar'}`,
    config
  );
  memoDoc.setFont('helvetica', 'normal');
  memoDoc.setFontSize(10.5);
  const memoText = `Encaminhamos a Folha de Pagamento de Estagiários da competência ${compExtenso}, contemplando ${folha.totalEstagiarios} estagiário(s) remunerado(s) em folha, totalizando ${formatarMoedaBRL(folha.totalLiquido)} em bolsas/transporte e ${formatarMoedaBRL(folha.totalTaxaCiee)} em taxa administrativa CIEE (custo global: ${formatarMoedaBRL(folha.totalLiquido + folha.totalTaxaCiee)}).`;
  memoDoc.text(memoDoc.splitTextToSize(memoText, 178), 16, memoY + 2);
  autoTable(memoDoc, {
    startY: memoY + 26,
    head: [['Indicador Financeiro', 'Valor']],
    body: [
      ['Estagiários incluídos na folha', String(folha.totalEstagiarios)],
      ['Estagiários ativos fora da folha', String(ativosFora.length)],
      ['Total Líquido (Bolsa + Transporte + Recesso)', formatarMoedaBRL(folha.totalLiquido)],
      ['Taxa Administrativa CIEE', formatarMoedaBRL(folha.totalTaxaCiee)],
      ['Total Geral do Empenho', formatarMoedaBRL(folha.totalLiquido + folha.totalTaxaCiee)],
    ],
    theme: 'grid',
    headStyles: { fillColor: [30, 58, 138] },
    margin: { left: 16, right: 16 },
  });
  aplicarRodapePMRC(memoDoc);
  zip.file(`${prefixo}_01_Memorando_FoPag_Estagiarios.pdf`, memoDoc.output('blob'));

  // 2. Relação por Secretaria (Na Folha — CPF Mascarado LGPD)
  const relSecDoc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const secY = await aplicarCabecalhoPMRC(
    relSecDoc,
    `RELAÇÃO DE ESTAGIÁRIOS POR SECRETARIA — FOLHA ${folha.competencia}`,
    'Portal da Transparência (CPFs mascarados conforme LGPD)',
    config
  );
  autoTable(relSecDoc, {
    startY: secY,
    head: [['Secretaria', 'Estagiário', 'CPF (LGPD)', 'Contrato', 'Dias', 'Faltas', 'Recesso', 'Líquido', 'Taxa CIEE']],
    body: naFolha
      .sort((a, b) => a.secretaria.localeCompare(b.secretaria) || a.estagiarioNome.localeCompare(b.estagiarioNome))
      .map((l) => [
        l.secretaria,
        l.estagiarioNome,
        l.estagiarioCpfMascarado,
        l.numeroContrato || '-',
        String(l.diasTrabalhados),
        String(l.faltas),
        String(l.diasRecessoRemunerado),
        formatarMoedaBRL(l.valorLiquido),
        formatarMoedaBRL(l.taxaCiee),
      ]),
    theme: 'striped',
    headStyles: { fillColor: [30, 58, 138], fontSize: 8.5 },
    bodyStyles: { fontSize: 8 },
    margin: { left: 14, right: 14 },
  });
  aplicarRodapePMRC(relSecDoc);
  zip.file(`${prefixo}_02_Relacao_por_Secretaria.pdf`, relSecDoc.output('blob'));

  // 3. Relação por Secretaria — Ativos Fora da FoPag
  const foraDoc = new jsPDF({ unit: 'mm', format: 'a4' });
  const foraY = await aplicarCabecalhoPMRC(
    foraDoc,
    `RELAÇÃO POR SECRETARIA — ATIVOS FORA DA FOPAG (${folha.competencia})`,
    'Estagiários ativos sem lançamento remunerado na competência',
    config
  );
  autoTable(foraDoc, {
    startY: foraY,
    head: [['Secretaria', 'Estagiário', 'CPF (LGPD)', 'Regime', 'Curso']],
    body:
      ativosFora.length > 0
        ? ativosFora.map((e) => [
            e.secretaria,
            e.nome,
            e.cpfMascarado || mascararCPF(e.cpf),
            e.tipoRemuneracao === 'remunerado' ? 'Remunerado' : 'Não Remunerado',
            e.curso || '-',
          ])
        : [['-', 'Nenhum estagiário ativo fora da folha nesta competência.', '-', '-', '-']],
    theme: 'striped',
    headStyles: { fillColor: [30, 58, 138], fontSize: 8.5 },
    bodyStyles: { fontSize: 8 },
    margin: { left: 15, right: 15 },
  });
  aplicarRodapePMRC(foraDoc);
  zip.file(`${prefixo}_03_Relacao_por_Secretaria_Ativos_Fora_da_Fopag.pdf`, foraDoc.output('blob'));

  // 4. Relação por Secretaria — Todos os Ativos
  const ativosDoc = new jsPDF({ unit: 'mm', format: 'a4' });
  const ativosY = await aplicarCabecalhoPMRC(
    ativosDoc,
    `RELAÇÃO POR SECRETARIA — ESTAGIÁRIOS ATIVOS (${folha.competencia})`,
    'Quadro Geral de Estagiários Ativos — Portal da Transparência',
    config
  );
  autoTable(ativosDoc, {
    startY: ativosY,
    head: [['Secretaria', 'Estagiário', 'CPF (LGPD)', 'Nível', 'Regime', 'Meses CNPJ']],
    body: estagiariosAtivos
      .sort((a, b) => a.secretaria.localeCompare(b.secretaria) || a.nome.localeCompare(b.nome))
      .map((e) => [
        e.secretaria,
        e.nome,
        e.cpfMascarado || mascararCPF(e.cpf),
        e.nivel.toUpperCase(),
        e.tipoRemuneracao === 'remunerado' ? 'Remunerado' : 'Obrigatório',
        `${e.mesesAcumuladosCnpj}m`,
      ]),
    theme: 'striped',
    headStyles: { fillColor: [30, 58, 138], fontSize: 8.5 },
    bodyStyles: { fontSize: 8 },
    margin: { left: 15, right: 15 },
  });
  aplicarRodapePMRC(ativosDoc);
  zip.file(`${prefixo}_04_Relacao_por_Secretaria_Ativos.pdf`, ativosDoc.output('blob'));

  const blob = await zip.generateAsync({ type: 'blob' });
  return {
    blob,
    nomeArquivo: `${prefixo}_Transparencia_Estagios_PMRC.zip`,
  };
}
