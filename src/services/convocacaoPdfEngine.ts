import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { Candidato } from '../types/database.ts';
import {
  formatarCPF,
  formatarDataBR,
  formatarDataExtensoPTBR,
  hojeISO,
  mascararCPF,
} from './domainRules.ts';
import { BRASAO_PMRC_URL, DADOS_INSTITUCIONAIS_PADRAO } from './templatesCatalog.ts';
import {
  gerarTextoTelegramaConvocacao,
  inferirListaOrigemCandidato,
  LABEL_LISTA_CONVOCACAO,
  SIGLA_LISTA_CONVOCACAO,
  type ItemLoteConvocacao,
  type ListaConvocacao,
  type ParametrosEditalConvocacao,
  type RadarPrazoCandidato,
} from './convocacaoEngine.ts';

let cachedBrasaoConvocacao: string | null = null;

async function carregarBrasaoDataUrl(): Promise<string | null> {
  if (cachedBrasaoConvocacao) return cachedBrasaoConvocacao;
  try {
    const res = await fetch(BRASAO_PMRC_URL);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        cachedBrasaoConvocacao = typeof reader.result === 'string' ? reader.result : null;
        resolve(cachedBrasaoConvocacao ?? '');
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

// =============================================================================
// 1. PDF OFICIAL: PUBLICIDADE DE CONVOCAÇÃO DO CONCURSO PÚBLICO
//    Reproduz fielmente o layout oficial anexado pela PMRC (Convocacao_TextoDoc)
// =============================================================================

export async function gerarPdfPublicidadeConvocacao(params: {
  itens: ItemLoteConvocacao[];
  editalParams: ParametrosEditalConvocacao;
  dataPublicacaoIso?: string;
}): Promise<{ blob: Blob; nomeArquivo: string }> {
  const { itens, editalParams } = params;
  const dataIso = params.dataPublicacaoIso || hojeISO();
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const brasao = await carregarBrasaoDataUrl();

  // Cabeçalho institucional fiel ao anexo (Brasão à esquerda + 4 linhas em negrito)
  if (brasao) {
    try {
      doc.addImage(brasao, 'PNG', 17, 17, 22, 27);
    } catch {
      // prossegue sem imagem caso bloqueado
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('MUNICÍPIO DE RIO CLARO', 42, 23);
  doc.text('ESTADO DO RIO DE JANEIRO', 42, 28.5);
  doc.text('Av. João Batista Portugal, nº 230', 42, 34);
  doc.text('CNPJ: 29.051.216/0001-68', 42, 39.5);

  // Títulos centralizados
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(editalParams.tituloPublicacao, pageWidth / 2, 56, { align: 'center' });
  doc.text('Publicidade de Convocação do Concurso Público', pageWidth / 2, 62, { align: 'center' });

  // Texto legal oficial (idêntico ao modelo PMRC com variáveis do edital)
  const corpoOficial =
    `      O Prefeito Municipal de Rio Claro, RJ, no uso de suas atribuições legais, torna público que, nesta data, estão sendo convocados os candidatos listados a seguir para comparecerem ao Departamento de Recursos Humanos, na sede da Prefeitura Municipal de Rio Claro, conforme dispõe o Edital ${editalParams.numeroEditalCurto}, obedecendo estritamente a ordem de classificação final do Concurso Público homologado através do Decreto ${editalParams.decretoHomologacao}. As convocações estão sendo realizadas através de publicação no Diário Oficial do Município, no site oficial da Prefeitura e também telegramas com aviso de recebimento, onde constam a data e o horário para comparecimento no prazo máximo de ${editalParams.prazoDiasTexto} dias, conforme Portaria ${editalParams.portariaPrazo}. O não comparecimento quando convocado implicará na exclusão e desclassificação do candidato, conforme ${editalParams.capituloItemDesclassificacao} do Edital.`;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  const linhasCorpo = doc.splitTextToSize(corpoOficial, pageWidth - 36);
  let y = 72;
  doc.text(linhasCorpo, 18, y, { maxWidth: pageWidth - 36, align: 'justify' });
  y += linhasCorpo.length * 4.9 + 10;

  // Assinatura do Prefeito centralizada
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(editalParams.prefeitoNome, pageWidth / 2, y, { align: 'center' });
  doc.text(editalParams.prefeitoCargo, pageWidth / 2, y + 5, { align: 'center' });
  doc.text(editalParams.prefeitoMatricula, pageWidth / 2, y + 10, { align: 'center' });

  y += 23;

  // Data por extenso centralizada (ex.: "Rio Claro, sexta-feira, 23 de outubro de 2026")
  const dataExtensoSemUf = formatarDataExtensoPTBR(dataIso, 'Rio Claro');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.text(dataExtensoSemUf, pageWidth / 2, y, { align: 'center' });
  y += 9;

  // Definição fiel das colunas da tabela de convocados
  const colNomeX = 16;
  const colNomeW = 48;
  const colCargoX = 65;
  const colCargoW = 48;
  const colAcX = 116;
  const colCotaX = 126.5;
  const colPcdX = 137;
  const boxW = 8.5;
  const boxH = 5.4;
  const colSitX = 148;
  const colSitW = 48;

  const desenharCabecalhoTabela = (topY: number): number => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(15, 23, 42);
    doc.text('NOME:', colNomeX, topY);
    doc.text('CARGO:', colCargoX, topY);

    doc.text('Class', colAcX + boxW / 2, topY, { align: 'center' });
    doc.text('A.C.:', colAcX + boxW / 2, topY + 3.8, { align: 'center' });

    doc.text('Class', colCotaX + boxW / 2, topY, { align: 'center' });
    doc.text('Cota:', colCotaX + boxW / 2, topY + 3.8, { align: 'center' });

    doc.text('Class', colPcdX + boxW / 2, topY, { align: 'center' });
    doc.text('PcD:', colPcdX + boxW / 2, topY + 3.8, { align: 'center' });

    doc.text('Situação', colSitX, topY);
    return topY + 9;
  };

  y = desenharCabecalhoTabela(y);

  for (const item of itens) {
    const nomeUpper = item.candidato.nome.toUpperCase();
    const cargoUpper = item.candidato.cargoNome.toUpperCase();
    const nomeLines = doc.splitTextToSize(nomeUpper, colNomeW);
    const cargoLines = doc.splitTextToSize(cargoUpper, colCargoW);
    const sitLines = doc.splitTextToSize(item.situacaoTexto, colSitW);

    const maxLines = Math.max(nomeLines.length, cargoLines.length, sitLines.length, 1);
    const rowHeight = Math.max(7.4, maxLines * 4.2 + 2.2);

    if (y + rowHeight > pageHeight - 24) {
      doc.addPage();
      y = desenharCabecalhoTabela(22);
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(nomeLines, colNomeX, y + 3.6);
    doc.text(cargoLines, colCargoX, y + 3.6);

    // Caixinhas oficiais de Classificação (A.C., Cota, PcD)
    doc.setDrawColor(71, 85, 105);
    doc.setLineWidth(0.28);
    doc.rect(colAcX, y, boxW, boxH);
    doc.rect(colCotaX, y, boxW, boxH);
    doc.rect(colPcdX, y, boxW, boxH);

    const valAc =
      item.listaUsada === 'ampla' && item.candidato.posicaoAmpla
        ? String(item.candidato.posicaoAmpla)
        : '';
    const valCota =
      item.listaUsada === 'cota_racial' && item.candidato.posicaoCotaRacial
        ? String(item.candidato.posicaoCotaRacial)
        : '';
    const valPcd =
      item.listaUsada === 'pcd' && item.candidato.posicaoPcd
        ? String(item.candidato.posicaoPcd)
        : '';

    doc.setFontSize(8.5);
    if (valAc) doc.text(valAc, colAcX + boxW / 2, y + 3.8, { align: 'center' });
    if (valCota) doc.text(valCota, colCotaX + boxW / 2, y + 3.8, { align: 'center' });
    if (valPcd) doc.text(valPcd, colPcdX + boxW / 2, y + 3.8, { align: 'center' });

    doc.text(sitLines, colSitX, y + 3.6);
    y += rowHeight;
  }

  // Rodapé oficial fiel: data à esquerda, Página X de Y à direita
  const totalPages = doc.getNumberOfPages();
  const dataRodape = formatarDataBR(dataIso);
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(dataRodape, 36, pageHeight - 16);
    doc.text(`Página ${p} de ${totalPages}`, pageWidth - 18, pageHeight - 16, { align: 'right' });
  }

  const slugEdital = editalParams.numeroEditalCurto.replace(/[^0-9a-zA-Z]/g, '_');
  return {
    blob: doc.output('blob'),
    nomeArquivo: `Publicidade_Convocacao_${slugEdital}_${dataIso}.pdf`,
  };
}

// =============================================================================
// 2. PDF OFICIAL: TELEGRAMA PRÉ-PAGO — CORREIOS (MODELO LEGADO PMRC)
//    Reproduz fielmente o formulário oficial dos Correios com Recibo destacável
// =============================================================================

function extrairPartesEndereco(enderecoBruto?: string): {
  logradouro: string;
  cidadeUf: string;
  cep: string;
} {
  const texto = (enderecoBruto || '').trim();
  if (!texto) {
    return { logradouro: '', cidadeUf: '', cep: '' };
  }

  // Extrai CEP (ex.: 24420-530 ou 24420530)
  let cep = '';
  let restante = texto;
  const cepMatch = texto.match(/(\d{5})\s*[-]?\s*(\d{3})/);
  if (cepMatch) {
    cep = `${cepMatch[1]}-${cepMatch[2]}`;
    restante = restante.replace(cepMatch[0], '').replace(/CEP\s*:?/i, '').trim();
  }

  // Tenta separar Cidade - UF no final (ex.: "SÃO GONÇALO - RJ" ou "RIO CLARO / RJ")
  let cidadeUf = '';
  const cidMatch = restante.match(/([A-ZÀ-Úa-zà-ú\s]{3,35}\s*[-/]\s*[A-Za-z]{2})\s*[,.]?\s*$/);
  if (cidMatch) {
    cidadeUf = cidMatch[1].replace(/\s*\/\s*/, ' - ').trim().toUpperCase();
    restante = restante
      .slice(0, restante.length - cidMatch[0].length)
      .replace(/[,;\-–\s]+$/, '')
      .trim();
  }

  return {
    logradouro: restante.toUpperCase(),
    cidadeUf,
    cep,
  };
}

function desenharEmblemaCorreios(doc: jsPDF, x: number, y: number, w: number, h: number) {
  // Retângulo oliva característico do formulário Pré-Pago
  doc.setFillColor(126, 124, 62);
  doc.rect(x, y, w, h, 'F');

  // Seta estilizada branca (duas setas opostas simplificadas)
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(255, 255, 255);
  doc.setLineWidth(0.7);
  // Seta superior direita
  doc.line(x + 2.2, y + h * 0.36, x + w - 2.6, y + h * 0.36);
  doc.triangle(
    x + w - 4.2,
    y + h * 0.2,
    x + w - 1.8,
    y + h * 0.36,
    x + w - 4.2,
    y + h * 0.52,
    'F'
  );
  // Seta inferior esquerda
  doc.line(x + 2.6, y + h * 0.68, x + w - 2.2, y + h * 0.68);
  doc.triangle(
    x + 4.2,
    y + h * 0.52,
    x + 1.8,
    y + h * 0.68,
    x + 4.2,
    y + h * 0.84,
    'F'
  );
}

function desenharCelulaComDivisores(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  qtdDivisoes: number,
  corBorda: [number, number, number]
) {
  doc.setDrawColor(...corBorda);
  doc.setLineWidth(0.25);
  doc.rect(x, y, w, h);
  const passo = w / qtdDivisoes;
  for (let i = 1; i < qtdDivisoes; i++) {
    const tx = x + i * passo;
    doc.line(tx, y + h - 2.2, tx, y + h);
  }
}

function desenharPaginaTelegrama(
  doc: jsPDF,
  item: ItemLoteConvocacao,
  editalParams: ParametrosEditalConvocacao,
  dataPublicacaoIso: string
) {
  const OLIVE: [number, number, number] = [132, 128, 68];
  const OLIVE_DARK: [number, number, number] = [104, 100, 48];
  const OLIVE_TINT: [number, number, number] = [240, 239, 224];
  const TEXT_DARK: [number, number, number] = [15, 23, 42];

  const left = 13;
  const right = 197;
  const totalW = right - left; // 184 mm

  // --- FAIXA SUPERIOR: LOGO CORREIOS + TELEGRAMA PRÉ-PAGO ---
  desenharEmblemaCorreios(doc, left, 14, 15, 11.5);

  doc.setDrawColor(...OLIVE);
  doc.setLineWidth(0.4);
  doc.rect(left + 15, 14, 44, 11.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17.5);
  doc.setTextColor(...OLIVE_DARK);
  doc.text('CORREIOS', left + 37, 22.3, { align: 'center' });

  doc.rect(left + 60, 14, 38, 11.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('TELEGRAMA', left + 79, 19.2, { align: 'center' });
  doc.text('PRÉ-PAGO', left + 79, 23.8, { align: 'center' });

  // --- BLOCO RESERVADO À ECT / SERVIÇOS ESPECIAIS / DATA ENTREGA ---
  const row1Y = 27.5;
  const row1H = 14;

  // Reservado à ECT
  const ectW = 97;
  doc.setFillColor(...OLIVE_TINT);
  doc.setDrawColor(...OLIVE);
  doc.setLineWidth(0.35);
  doc.rect(left, row1Y, ectW, 4.2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(...OLIVE_DARK);
  doc.text('RESERVADO À ECT', left + ectW / 2, row1Y + 3, { align: 'center' });

  doc.rect(left, row1Y + 4.2, ectW, row1H - 4.2);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.8);
  // Hora Aceitação | Data Aceitação | Código da Agência
  desenharCelulaComDivisores(doc, left, row1Y + 4.2, 22, row1H - 4.2, 4, OLIVE);
  doc.text('HORA  ACEITAÇÃO', left + 1.2, row1Y + 6.7);

  desenharCelulaComDivisores(doc, left + 22, row1Y + 4.2, 36, row1H - 4.2, 6, OLIVE);
  doc.text('DATA  ACEITAÇÃO', left + 23.2, row1Y + 6.7);

  desenharCelulaComDivisores(doc, left + 58, row1Y + 4.2, 39, row1H - 4.2, 8, OLIVE);
  doc.text('CÓDIGO DA AGÊNCIA', left + 59.2, row1Y + 6.7);

  // Serviços Especiais
  const servX = left + ectW + 1.5;
  const servW = 47;
  doc.setDrawColor(...OLIVE);
  doc.rect(servX, row1Y, servW, row1H);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.2);
  doc.setTextColor(...OLIVE_DARK);
  doc.text('SERVIÇOS ESPECIAIS', servX + 1.5, row1Y + 3);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.rect(servX + 2, row1Y + 4.6, 3.2, 3.2);
  doc.text('CÓPIA CONFIRMATÓRIA', servX + 6.5, row1Y + 7.1);

  doc.rect(servX + 2, row1Y + 9.4, 3.2, 3.2);
  doc.text('PEDIDO DE CONFIRMAÇÃO', servX + 6.5, row1Y + 11.9);
  // X marcado em PEDIDO DE CONFIRMAÇÃO (fiel ao legado)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...TEXT_DARK);
  doc.text('X', servX + 2.4, row1Y + 12.2);

  // Data Entrega (Pré-datado)
  const entX = servX + servW + 1.5;
  const entW = right - entX;
  doc.setDrawColor(...OLIVE);
  desenharCelulaComDivisores(doc, entX, row1Y, entW, row1H, 6, OLIVE);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.2);
  doc.setTextColor(...OLIVE_DARK);
  doc.text('DATA ENTREGA (PRÉ-DATADO)', entX + 1.5, row1Y + 3);

  // Faixa de aviso
  const avisoY = row1Y + row1H + 1.2;
  doc.setFillColor(...OLIVE_TINT);
  doc.setDrawColor(...OLIVE);
  doc.rect(left, avisoY, totalW, 4.4, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  doc.setTextColor(...OLIVE_DARK);
  doc.text(
    'AO OPTAR PELOS SERVIÇOS ESPECIAIS SERÃO COBRADAS AS TAXAS CORRESPONDENTES',
    left + totalW / 2,
    avisoY + 3.1,
    { align: 'center' }
  );

  // --- BLOCO REMETENTE ---
  const remY = avisoY + 5.6;
  const blocoH = 22.5;
  const stripW = 4.6;
  const fieldX = left + stripW;
  const fieldW = totalW - stripW;

  doc.setDrawColor(...OLIVE);
  doc.setLineWidth(0.35);
  doc.setFillColor(...OLIVE_TINT);
  doc.rect(left, remY, stripW, blocoH, 'FD');
  doc.rect(fieldX, remY, fieldW, blocoH);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.4);
  doc.setTextColor(...OLIVE_DARK);
  doc.text('REMETENTE', left + 3.3, remY + blocoH - 3.5, { angle: 90 });

  // Linhas internas do Remetente
  const rH = blocoH / 3;
  doc.line(fieldX, remY + rH, right, remY + rH);
  doc.line(fieldX, remY + rH * 2, right, remY + rH * 2);
  const foneSplitX = fieldX + 70;
  const cepSplitX = right - 44;
  doc.line(foneSplitX, remY + rH * 2, foneSplitX, remY + blocoH);
  doc.line(cepSplitX, remY + rH * 2, cepSplitX, remY + blocoH);

  // Rótulos Remetente
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.4);
  doc.setTextColor(...OLIVE_DARK);
  doc.text('NOME', fieldX + 1.2, remY + 2.2);
  doc.text('ENDEREÇO', fieldX + 1.2, remY + rH + 2.2);
  doc.text('CIDADE/UF', fieldX + 1.2, remY + rH * 2 + 2.2);
  doc.text('FONE / CX. POSTAL / E-MAIL', foneSplitX + 1.2, remY + rH * 2 + 2.2);
  doc.text('CEP', cepSplitX + 1.2, remY + rH * 2 + 2.2);

  // Divisores do CEP
  const cepDigits = editalParams.cepPrefeitura.replace(/\D/g, '').padEnd(8, '0');
  const cepBoxW = (right - cepSplitX - 4) / 8;
  for (let i = 0; i < 8; i++) {
    const cx = cepSplitX + 3 + i * cepBoxW;
    doc.setDrawColor(...OLIVE);
    doc.line(cx, remY + blocoH - 1.8, cx, remY + blocoH);
  }

  // Valores Remetente
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(...TEXT_DARK);
  doc.text('PREFEITURA MUNICIPAL DE RIO CLARO', fieldX + 1.5, remY + 5.8);
  doc.text(editalParams.enderecoPrefeituraCurto.toUpperCase(), fieldX + 1.5, remY + rH + 5.8);
  doc.text('RIO CLARO - RJ', fieldX + 1.5, remY + rH * 2 + 5.8);
  doc.setFontSize(9.5);
  doc.text(editalParams.telefoneFixoRh, foneSplitX + 6, remY + rH * 2 + 5.8);
  doc.setFontSize(10);
  doc.text(
    `${cepDigits.slice(0, 5)} - ${cepDigits.slice(5, 8)}`,
    cepSplitX + 6,
    remY + rH * 2 + 5.8
  );

  // --- BLOCO DESTINATÁRIO ---
  const destY = remY + blocoH + 1.2;
  doc.setDrawColor(...OLIVE);
  doc.setLineWidth(0.35);
  doc.setFillColor(...OLIVE_TINT);
  doc.rect(left, destY, stripW, blocoH, 'FD');
  doc.rect(fieldX, destY, fieldW, blocoH);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.2);
  doc.setTextColor(...OLIVE_DARK);
  doc.text('DESTINATÁRIO', left + 3.3, destY + blocoH - 2, { angle: 90 });

  doc.line(fieldX, destY + rH, right, destY + rH);
  doc.line(fieldX, destY + rH * 2, right, destY + rH * 2);
  doc.line(foneSplitX, destY + rH * 2, foneSplitX, destY + blocoH);
  doc.line(cepSplitX, destY + rH * 2, cepSplitX, destY + blocoH);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.4);
  doc.setTextColor(...OLIVE_DARK);
  doc.text('NOME', fieldX + 1.2, destY + 2.2);
  doc.text('ENDEREÇO', fieldX + 1.2, destY + rH + 2.2);
  doc.text('CIDADE/UF', fieldX + 1.2, destY + rH * 2 + 2.2);
  doc.text('FONE / CX. POSTAL / E-MAIL', foneSplitX + 1.2, destY + rH * 2 + 2.2);
  doc.text('CEP', cepSplitX + 1.2, destY + rH * 2 + 2.2);

  const endPartes = extrairPartesEndereco(item.candidato.endereco);
  const foneCand = (item.candidato.telefone || '').trim();

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(...TEXT_DARK);
  doc.text(item.candidato.nome.toUpperCase().slice(0, 62), fieldX + 1.5, destY + 5.8);
  doc.setFontSize(9.5);
  doc.text(
    (endPartes.logradouro || 'ENDEREÇO CONFORME CADASTRO DO CONCURSO').slice(0, 74),
    fieldX + 1.5,
    destY + rH + 5.8
  );
  doc.setFontSize(9);
  const cidadeLinha = endPartes.cidadeUf || 'RIO CLARO - RJ';
  doc.text(`${cidadeLinha}  ---TEL: / CEL:`, fieldX + 1.5, destY + rH * 2 + 5.8);
  if (foneCand) {
    doc.text(foneCand.slice(0, 22), foneSplitX + 2, destY + rH * 2 + 5.8);
  }
  if (endPartes.cep) {
    doc.setFontSize(9.8);
    doc.text(endPartes.cep, cepSplitX + 8, destY + rH * 2 + 5.8);
  }

  // --- BLOCO MENSAGEM (GRADE CLÁSSICA DE 24 LINHAS DOS CORREIOS) ---
  const msgY = destY + blocoH + 1.8;
  const totalLinhasGrade = 23;
  const linhaH = 5.4;
  const msgHeaderH = 4.6;
  const msgTotalH = msgHeaderH + totalLinhasGrade * linhaH;

  doc.setDrawColor(...OLIVE);
  doc.setLineWidth(0.35);
  doc.rect(left, msgY, totalW, msgTotalH);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(...OLIVE_DARK);
  doc.text('MENSAGEM', left + 1.8, msgY + 3.2);

  // Desenha as linhas horizontais + marcadores verticais de caracteres
  doc.setLineWidth(0.2);
  for (let row = 0; row < totalLinhasGrade; row++) {
    const ly = msgY + msgHeaderH + (row + 1) * linhaH;
    doc.setDrawColor(...OLIVE);
    doc.line(left, ly, right, ly);
    // Pequenos tracinhos de espaçamento (46 colunas)
    const colPasso = totalW / 46;
    for (let c = 1; c < 46; c++) {
      const cx = left + c * colPasso;
      doc.line(cx, ly - 1.3, cx, ly);
    }
  }

  // Escreve o texto oficial do telegrama dentro das linhas da grade
  const textoTelegrama = gerarTextoTelegramaConvocacao(item, editalParams);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.2);
  doc.setTextColor(...TEXT_DARK);
  const linhasMensagem = doc.splitTextToSize(textoTelegrama, totalW - 8);
  for (let idx = 0; idx < Math.min(linhasMensagem.length, totalLinhasGrade); idx++) {
    const ty = msgY + msgHeaderH + idx * linhaH + 4.1;
    doc.text(linhasMensagem[idx], left + 3.5, ty);
  }

  // --- LINHA TRACEJADA DE DESTAQUE DO RECIBO ---
  const cutY = msgY + msgTotalH + 3.2;
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.25);
  for (let x = left; x < right; x += 3.2) {
    doc.line(x, cutY, Math.min(x + 1.8, right), cutY);
  }

  // --- RECIBO DE TELEGRAMA (PARTE INFERIOR) ---
  const recY = cutY + 2.2;
  desenharEmblemaCorreios(doc, left, recY, 13, 9.5);
  doc.setDrawColor(...OLIVE);
  doc.setLineWidth(0.35);
  doc.rect(left + 13, recY, 32, 9.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(...OLIVE_DARK);
  doc.text('CORREIOS', left + 29, recY + 6.8, { align: 'center' });

  doc.rect(left + 46, recY, 59, 9.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('RECIBO DE TELEGRAMA', left + 75.5, recY + 6.4, { align: 'center' });

  // Data Entrega + Carimbo
  desenharCelulaComDivisores(doc, left + 106.5, recY, 37, 9.5, 6, OLIVE);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.8);
  doc.text('DATA ENTREGA', left + 108, recY + 2.6);

  doc.rect(left + 145, recY, right - (left + 145), 34.5);
  doc.text('CARIMBO', left + 145 + (right - (left + 145)) / 2, recY + 3, { align: 'center' });

  // Hora Aceitação | Data Aceitação | Serviços Especiais no Recibo
  const recRow2Y = recY + 10.8;
  desenharCelulaComDivisores(doc, left, recRow2Y, 24, 9.5, 4, OLIVE);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.6);
  doc.setTextColor(...OLIVE_DARK);
  doc.text('HORA ACEITAÇÃO', left + 1.2, recRow2Y + 2.5);

  desenharCelulaComDivisores(doc, left + 25.5, recRow2Y, 31, 9.5, 6, OLIVE);
  doc.text('DATA ACEITAÇÃO', left + 26.7, recRow2Y + 2.5);

  doc.rect(left + 58, recRow2Y, 85.5, 23.7);

  const recServY = recRow2Y + 10.7;
  doc.rect(left, recServY, 56.5, 13);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.8);
  doc.text('SERVIÇOS ESPECIAIS', left + 1.5, recServY + 2.8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.2);
  doc.rect(left + 2.2, recServY + 4.3, 3, 3);
  doc.text('CÓPIA CONFIRMATÓRIA', left + 6.5, recServY + 6.7);
  doc.rect(left + 2.2, recServY + 8.6, 3, 3);
  doc.text('PEDIDO DE CONFIRMAÇÃO', left + 6.5, recServY + 11);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...TEXT_DARK);
  doc.text('X', left + 2.6, recServY + 11.3);

  // Rodapé de controle do RH (substituindo o antigo "#########" por data limpa)
  const footY = recY + 38.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...TEXT_DARK);
  doc.text(`Data: ${formatarDataBR(dataPublicacaoIso)}`, left + 4, footY);
  doc.text(`Pleito:  ${item.candidato.editalCodigo.slice(0, 72)}`, left + 44, footY);
  doc.setFont('helvetica', 'normal');
  doc.text(item.candidato.nome.toUpperCase().slice(0, 48), left + 4, footY + 4.5);
  doc.text(`Cargo:  ${item.candidato.cargoNome.toUpperCase().slice(0, 46)}`, left + 98, footY + 4.5);
}

export function gerarPdfTelegramaCorreios(params: {
  itens: ItemLoteConvocacao[];
  editalParams: ParametrosEditalConvocacao;
  dataPublicacaoIso?: string;
}): { blob: Blob; nomeArquivo: string } {
  const { itens, editalParams } = params;
  const dataIso = params.dataPublicacaoIso || hojeISO();
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });

  itens.forEach((item, index) => {
    if (index > 0) doc.addPage();
    desenharPaginaTelegrama(doc, item, editalParams, dataIso);
  });

  const sufixo =
    itens.length === 1
      ? itens[0].candidato.nome
          .replace(/[^a-zA-Z0-9]+/g, '_')
          .slice(0, 32)
      : `Lote_${itens.length}_Candidatos`;

  return {
    blob: doc.output('blob'),
    nomeArquivo: `Telegrama_Convocacao_${sufixo}_${dataIso}.pdf`,
  };
}

// =============================================================================
// AUXILIAR DE CABEÇALHO E RODAPÉ INSTITUCIONAL PMRC PARA NOVOS ATOS DE CONVOCAÇÃO
// =============================================================================

async function desenharCabecalhoInstitucionalAto(
  doc: jsPDF,
  titulo: string,
  subtitulo: string
): Promise<number> {
  const pageWidth = doc.internal.pageSize.getWidth();
  const brasao = await carregarBrasaoDataUrl();

  if (brasao) {
    try {
      doc.addImage(brasao, 'PNG', 16, 12, 19, 23);
    } catch {
      // prossegue sem brasão
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('MUNICÍPIO DE RIO CLARO — ESTADO DO RIO DE JANEIRO', pageWidth / 2 + 6, 17, {
    align: 'center',
  });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  doc.text(DADOS_INSTITUCIONAIS_PADRAO.secretariaAdministracao, pageWidth / 2 + 6, 22, {
    align: 'center',
  });
  doc.setFontSize(8);
  doc.text(
    `CNPJ: ${DADOS_INSTITUCIONAIS_PADRAO.cnpj} · ${DADOS_INSTITUCIONAIS_PADRAO.enderecoInstitucional}`,
    pageWidth / 2 + 6,
    27,
    { align: 'center' }
  );

  doc.setDrawColor(30, 58, 138);
  doc.setLineWidth(0.55);
  doc.line(15, 37, pageWidth - 15, 37);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42);
  const titleLines = doc.splitTextToSize(titulo, pageWidth - 32);
  doc.text(titleLines, pageWidth / 2, 45, { align: 'center' });

  let y = 45 + titleLines.length * 5.2;
  if (subtitulo) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.text(subtitulo, pageWidth / 2, y + 1, { align: 'center' });
    y += 8;
  } else {
    y += 4;
  }
  return y;
}

function desenharRodapeAto(doc: jsPDF, dataIso: string) {
  const total = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const dataBr = formatarDataBR(dataIso);

  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.line(15, pageHeight - 15, pageWidth - 15, pageHeight - 15);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `SGRH-PMRC · Departamento de Recursos Humanos · Emitido em ${dataBr}`,
      15,
      pageHeight - 10
    );
    doc.text(`Página ${i} de ${total}`, pageWidth - 15, pageHeight - 10, { align: 'right' });
  }
}

// =============================================================================
// 3. RELATÓRIO / EDITAL DE DESCLASSIFICAÇÃO POR NÃO COMPARECIMENTO (PRAZO 10 DIAS)
// =============================================================================

export function gerarTextoRelatorioDesclassificacao(params: {
  itens: RadarPrazoCandidato[];
  editalParams: ParametrosEditalConvocacao;
  dataAtoIso?: string;
}): string {
  const { itens, editalParams } = params;
  const dataIso = params.dataAtoIso || hojeISO();
  const prazo = editalParams.prazoComparecimentoDias ?? 10;

  const linhas = itens.map((r, idx) => {
    const lista = inferirListaOrigemCandidato(r.candidato);
    const pos =
      lista === 'cota_racial'
        ? r.candidato.posicaoCotaRacial
        : lista === 'pcd'
          ? r.candidato.posicaoPcd
          : r.candidato.posicaoAmpla;
    return `${idx + 1}. ${r.candidato.nome.toUpperCase()} — CPF ${r.candidato.cpfMascarado || mascararCPF(r.candidato.cpf)} — Cargo: ${r.candidato.cargoNome} (${SIGLA_LISTA_CONVOCACAO[lista]} ${pos ?? '-'}º) — Convocado para: ${r.candidato.eventoComparecimento || '-'} — Prazo encerrado em: ${r.dataLimiteIso ? formatarDataBR(r.dataLimiteIso) : '-'}`;
  });

  return [
    `${editalParams.tituloPublicacao.toUpperCase()}`,
    `ATO / RELATÓRIO DE DESCLASSIFICAÇÃO POR NÃO COMPARECIMENTO`,
    '',
    `O Departamento de Recursos Humanos da Prefeitura Municipal de Rio Claro/RJ, no uso de suas atribuições legais e em cumprimento ao disposto no Edital ${editalParams.numeroEditalCurto} (homologado pelo Decreto ${editalParams.decretoHomologacao}), Portaria ${editalParams.portariaPrazo} e ${editalParams.capituloItemDesclassificacao}, torna pública a relação de candidatos convocados que NÃO COMPARECERAM no prazo máximo de ${prazo} (${editalParams.prazoDiasTexto}) dias contados da data de convocação, implicando em sua exclusão e desclassificação do certame, bem como na liberação da respectiva vaga para convocação do próximo candidato classificado:`,
    '',
    ...linhas,
    '',
    formatarDataExtensoPTBR(dataIso, 'Rio Claro, RJ'),
    '',
    `${editalParams.prefeitoNome} — ${editalParams.prefeitoCargo} (${editalParams.prefeitoMatricula})`,
    `${DADOS_INSTITUCIONAIS_PADRAO.assinanteDiretorNome} — ${DADOS_INSTITUCIONAIS_PADRAO.assinanteDiretorCargo}`,
  ].join('\n');
}

export async function gerarPdfRelatorioDesclassificacao(params: {
  itens: RadarPrazoCandidato[];
  editalParams: ParametrosEditalConvocacao;
  dataAtoIso?: string;
}): Promise<{ blob: Blob; nomeArquivo: string; conteudoTexto: string }> {
  const { itens, editalParams } = params;
  const dataIso = params.dataAtoIso || hojeISO();
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const prazo = editalParams.prazoComparecimentoDias ?? 10;

  let y = await desenharCabecalhoInstitucionalAto(
    doc,
    'RELATÓRIO DE DESCLASSIFICAÇÃO POR NÃO COMPARECIMENTO',
    `${editalParams.tituloPublicacao} · Edital ${editalParams.numeroEditalCurto} · Portaria ${editalParams.portariaPrazo}`
  );

  const textoLegal = `O Departamento de Recursos Humanos da Prefeitura Municipal de Rio Claro, Estado do Rio de Janeiro, no uso de suas atribuições legais, certifica e torna público que os candidatos abaixo relacionados, regularmente convocados nos termos do Edital ${editalParams.numeroEditalCurto} (Decreto de Homologação ${editalParams.decretoHomologacao}), não compareceram dentro do prazo máximo de ${prazo} dias previsto na Portaria ${editalParams.portariaPrazo}, implicando em exclusão e desclassificação nos termos do ${editalParams.capituloItemDesclassificacao}, com consequente liberação das vagas para convocação dos classificados subsequentes.`;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.8);
  doc.setTextColor(15, 23, 42);
  const linhasTexto = doc.splitTextToSize(textoLegal, pageWidth - 32);
  doc.text(linhasTexto, 16, y, { maxWidth: pageWidth - 32, align: 'justify' });
  y += linhasTexto.length * 4.7 + 6;

  autoTable(doc, {
    startY: y,
    head: [['Candidato / CPF (LGPD)', 'Cargo / Lista', 'Convocado para', 'Prazo Final', 'Atraso']],
    body: itens.map((r) => {
      const lista = inferirListaOrigemCandidato(r.candidato);
      const pos =
        lista === 'cota_racial'
          ? r.candidato.posicaoCotaRacial
          : lista === 'pcd'
            ? r.candidato.posicaoPcd
            : r.candidato.posicaoAmpla;
      return [
        `${r.candidato.nome.toUpperCase()}\nCPF: ${r.candidato.cpfMascarado || mascararCPF(r.candidato.cpf)}`,
        `${r.candidato.cargoNome}\n${SIGLA_LISTA_CONVOCACAO[lista]} (${pos ?? '-'}º)`,
        r.candidato.eventoComparecimento || '-',
        r.dataLimiteIso ? formatarDataBR(r.dataLimiteIso) : '-',
        r.diasVencidos > 0 ? `${r.diasVencidos} dia(s)` : 'Vencido',
      ];
    }),
    theme: 'grid',
    headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.2, textColor: [15, 23, 42] },
    margin: { left: 16, right: 16 },
  });

  const lastTable = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable;
  y = (lastTable?.finalY ?? y + 50) + 12;
  if (y > 245) {
    doc.addPage();
    y = 28;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(formatarDataExtensoPTBR(dataIso, 'Rio Claro, RJ'), pageWidth / 2, y, {
    align: 'center',
  });
  y += 18;

  doc.line(30, y, 95, y);
  doc.line(115, y, 180, y);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(DADOS_INSTITUCIONAIS_PADRAO.assinanteDiretorNome, 62.5, y + 4.5, { align: 'center' });
  doc.text(editalParams.prefeitoNome, 147.5, y + 4.5, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(DADOS_INSTITUCIONAIS_PADRAO.assinanteDiretorCargo, 62.5, y + 8.5, { align: 'center' });
  doc.text(`${editalParams.prefeitoCargo} · ${editalParams.prefeitoMatricula}`, 147.5, y + 8.5, {
    align: 'center',
  });

  desenharRodapeAto(doc, dataIso);
  const slugEdital = editalParams.numeroEditalCurto.replace(/[^0-9a-zA-Z]/g, '_');
  return {
    blob: doc.output('blob'),
    nomeArquivo: `Relatorio_Desclassificacao_${slugEdital}_${dataIso}.pdf`,
    conteudoTexto: gerarTextoRelatorioDesclassificacao(params),
  };
}

// =============================================================================
// 4. PAUTA DO DIA — LISTA DE ATENDIMENTO E ASSINATURA NO BALCÃO DO RH
// =============================================================================

export async function gerarPdfPautaDoDia(params: {
  dataIso: string;
  itens: Array<{ horaHHMM: string; candidato: Candidato }>;
}): Promise<{ blob: Blob; nomeArquivo: string; conteudoTexto: string }> {
  const { dataIso, itens } = params;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const dataBr = formatarDataBR(dataIso);

  const y = await desenharCabecalhoInstitucionalAto(
    doc,
    `PAUTA DE ATENDIMENTO DE CONVOCADOS — ${dataBr}`,
    `Departamento de Recursos Humanos · Total agendado no dia: ${itens.length} candidato(s)`
  );

  autoTable(doc, {
    startY: y + 2,
    head: [
      [
        'Hora',
        'Candidato',
        'CPF (LGPD)',
        'Cargo / Lista',
        'Secretaria / SEI',
        'Situação',
        'Assinatura do Candidato',
      ],
    ],
    body: itens.map(({ horaHHMM, candidato }) => {
      const lista = inferirListaOrigemCandidato(candidato);
      const pos =
        lista === 'cota_racial'
          ? candidato.posicaoCotaRacial
          : lista === 'pcd'
            ? candidato.posicaoPcd
            : candidato.posicaoAmpla;
      return [
        horaHHMM,
        candidato.nome.toUpperCase(),
        candidato.cpfMascarado || mascararCPF(candidato.cpf),
        `${candidato.cargoNome}\n${SIGLA_LISTA_CONVOCACAO[lista]} (${pos ?? '-'}º)`,
        `${candidato.secretariaDestino || '-'}\n${candidato.seiNup || candidato.processoSolicitacao || ''}`,
        candidato.compareceu ? 'Compareceu' : candidato.naoCompareceu ? 'Ausente' : '[  ] Pres.  [  ] Aus.',
        '',
      ];
    }),
    theme: 'grid',
    headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.2, textColor: [15, 23, 42], minCellHeight: 11 },
    columnStyles: {
      0: { cellWidth: 16, halign: 'center', fontStyle: 'bold' },
      2: { cellWidth: 28 },
      5: { cellWidth: 32, halign: 'center' },
      6: { cellWidth: 52 },
    },
    margin: { left: 14, right: 14 },
  });

  desenharRodapeAto(doc, dataIso);

  const conteudoTexto = [
    `PAUTA DE ATENDIMENTO DE CONVOCADOS — ${dataBr}`,
    `Prefeitura Municipal de Rio Claro/RJ — Departamento de Recursos Humanos`,
    '',
    ...itens.map(
      ({ horaHHMM, candidato }) =>
        `${horaHHMM} — ${candidato.nome.toUpperCase()} (${candidato.cargoNome}) · ${candidato.secretariaDestino || 'DRH'} · SEI: ${candidato.seiNup || '-'}`
    ),
  ].join('\n');

  return {
    blob: doc.output('blob'),
    nomeArquivo: `Pauta_Atendimento_Convocados_${dataIso}.pdf`,
    conteudoTexto,
  };
}

// =============================================================================
// 5. TERMO OFICIAL DE DESISTÊNCIA DEFINITIVA DE VAGA
// =============================================================================

export function gerarTextoTermoDesistencia(params: {
  candidato: Candidato;
  editalParams: ParametrosEditalConvocacao;
  motivo?: string;
  dataIso?: string;
}): string {
  const { candidato, editalParams, motivo } = params;
  const dataIso = params.dataIso || hojeISO();
  const lista = inferirListaOrigemCandidato(candidato);
  const pos =
    lista === 'cota_racial'
      ? candidato.posicaoCotaRacial
      : lista === 'pcd'
        ? candidato.posicaoPcd
        : candidato.posicaoAmpla;

  return [
    'TERMO DE DESISTÊNCIA DEFINITIVA DE VAGA EM CONCURSO PÚBLICO / PROCESSO SELETIVO',
    '',
    `Eu, ${candidato.nome.toUpperCase()}, inscrito(a) no CPF sob o nº ${formatarCPF(candidato.cpf)}${
      candidato.rg ? `, RG nº ${candidato.rg}` : ''
    }, aprovado(a) e classificado(a) em ${pos ?? '-'}º lugar na lista de ${LABEL_LISTA_CONVOCACAO[lista]} para o cargo de ${candidato.cargoNome.toUpperCase()}, regido pelo ${candidato.editalCodigo} (Edital ${editalParams.numeroEditalCurto}), convocado(a) para comparecimento em ${candidato.eventoComparecimento || 'convocação oficial'}, DECLARO, de livre e espontânea vontade, para todos os fins de direito, que DESISTO DEFINITIVAMENTE da nomeação, posse e exercício no referido cargo público junto à Prefeitura Municipal de Rio Claro/RJ.`,
    '',
    motivo?.trim() ? `Motivo declarado: ${motivo.trim()}` : '',
    'Declaro ainda estar plenamente ciente de que a presente desistência possui caráter irretratável e irrevogável, autorizando a Administração Pública Municipal a convocar imediatamente o(a) próximo(a) candidato(a) habilitado(a) na ordem de classificação vigente.',
    '',
    formatarDataExtensoPTBR(dataIso, 'Rio Claro, RJ'),
  ]
    .filter(Boolean)
    .join('\n');
}

export async function gerarPdfTermoDesistencia(params: {
  candidato: Candidato;
  editalParams: ParametrosEditalConvocacao;
  motivo?: string;
  dataIso?: string;
}): Promise<{ blob: Blob; nomeArquivo: string; conteudoTexto: string }> {
  const { candidato, editalParams } = params;
  const dataIso = params.dataIso || hojeISO();
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  let y = await desenharCabecalhoInstitucionalAto(
    doc,
    'TERMO DE DESISTÊNCIA DEFINITIVA DE VAGA',
    `${editalParams.tituloPublicacao} · Edital ${editalParams.numeroEditalCurto}`
  );

  const texto = gerarTextoTermoDesistencia(params);
  const paragrafos = texto.split('\n').slice(1); // pula título já impresso no cabeçalho
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);

  for (const p of paragrafos) {
    if (!p.trim()) {
      y += 4;
      continue;
    }
    const lines = doc.splitTextToSize(p.trim(), pageWidth - 32);
    doc.text(lines, 16, y, { maxWidth: pageWidth - 32, align: 'justify' });
    y += lines.length * 5.4 + 4;
  }

  y = Math.min(y + 20, 225);
  doc.line(42, y, pageWidth - 42, y);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(candidato.nome.toUpperCase(), pageWidth / 2, y + 5, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`CPF: ${formatarCPF(candidato.cpf)} · Candidato(a) Desistente`, pageWidth / 2, y + 9.5, {
    align: 'center',
  });

  const yDrh = y + 26;
  doc.line(42, yDrh, pageWidth - 42, yDrh);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    'Recebido e conferido pelo Departamento de Recursos Humanos — PMRC (Servidor / Matrícula)',
    pageWidth / 2,
    yDrh + 5,
    { align: 'center' }
  );

  desenharRodapeAto(doc, dataIso);
  const nomeLimpo = candidato.nome.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 32);
  return {
    blob: doc.output('blob'),
    nomeArquivo: `Termo_Desistencia_${nomeLimpo}_${dataIso}.pdf`,
    conteudoTexto: texto,
  };
}

// =============================================================================
// 6. REQUERIMENTO OFICIAL DE PEDIDO DE FINAL DE FILA (RECLASSIFICAÇÃO)
// =============================================================================

export function gerarTextoPedidoFinalDeFila(params: {
  candidato: Candidato;
  editalParams: ParametrosEditalConvocacao;
  novaPosicao: number;
  lista: ListaConvocacao;
  motivo?: string;
  dataIso?: string;
}): string {
  const { candidato, editalParams, novaPosicao, lista, motivo } = params;
  const dataIso = params.dataIso || hojeISO();
  const posAnterior =
    lista === 'cota_racial'
      ? candidato.posicaoCotaRacial
      : lista === 'pcd'
        ? candidato.posicaoPcd
        : candidato.posicaoAmpla;

  return [
    'REQUERIMENTO DE RECLASSIFICAÇÃO — PEDIDO DE FINAL DE FILA',
    '',
    `Ao Departamento de Recursos Humanos da Prefeitura Municipal de Rio Claro/RJ.`,
    '',
    `Eu, ${candidato.nome.toUpperCase()}, portador(a) do CPF nº ${formatarCPF(candidato.cpf)}${
      candidato.rg ? ` e RG nº ${candidato.rg}` : ''
    }, originalmente classificado(a) em ${posAnterior ?? '-'}º lugar na lista de ${LABEL_LISTA_CONVOCACAO[lista]} para o cargo de ${candidato.cargoNome.toUpperCase()} (${candidato.editalCodigo} — Edital ${editalParams.numeroEditalCurto}), tendo sido convocado(a) para comparecimento em ${candidato.eventoComparecimento || 'convocação vigente'}, venho REQUERER minha RECLASSIFICAÇÃO PARA O FINAL DA FILA de aprovados da respectiva lista, passando a ocupar a ${novaPosicao}ª colocação.`,
    '',
    motivo?.trim() ? `Justificativa apresentada: ${motivo.trim()}` : '',
    'Declaro ciência de que uma nova convocação dependerá exclusivamente do surgimento de novas vagas, da conveniência administrativa e da vigência do prazo de validade do referido certame, sem garantia de chamamento futuro, autorizando desde já a convocação imediata do(a) próximo(a) candidato(a) classificado(a).',
    '',
    formatarDataExtensoPTBR(dataIso, 'Rio Claro, RJ'),
  ]
    .filter(Boolean)
    .join('\n');
}

export async function gerarPdfPedidoFinalDeFila(params: {
  candidato: Candidato;
  editalParams: ParametrosEditalConvocacao;
  novaPosicao: number;
  lista: ListaConvocacao;
  motivo?: string;
  dataIso?: string;
}): Promise<{ blob: Blob; nomeArquivo: string; conteudoTexto: string }> {
  const { candidato, editalParams } = params;
  const dataIso = params.dataIso || hojeISO();
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  let y = await desenharCabecalhoInstitucionalAto(
    doc,
    'REQUERIMENTO DE RECLASSIFICAÇÃO (FINAL DE FILA)',
    `${editalParams.tituloPublicacao} · Edital ${editalParams.numeroEditalCurto}`
  );

  const texto = gerarTextoPedidoFinalDeFila(params);
  const paragrafos = texto.split('\n').slice(1);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);

  for (const p of paragrafos) {
    if (!p.trim()) {
      y += 4;
      continue;
    }
    const lines = doc.splitTextToSize(p.trim(), pageWidth - 32);
    doc.text(lines, 16, y, { maxWidth: pageWidth - 32, align: 'justify' });
    y += lines.length * 5.4 + 4;
  }

  y = Math.min(y + 18, 225);
  doc.line(42, y, pageWidth - 42, y);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(candidato.nome.toUpperCase(), pageWidth / 2, y + 5, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    `CPF: ${formatarCPF(candidato.cpf)} · Requerente (Nova posição: ${params.novaPosicao}º ${SIGLA_LISTA_CONVOCACAO[params.lista]})`,
    pageWidth / 2,
    y + 9.5,
    { align: 'center' }
  );

  const yDrh = y + 26;
  doc.line(42, yDrh, pageWidth - 42, yDrh);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    'Protocolado e deferido no Departamento de Recursos Humanos — PMRC',
    pageWidth / 2,
    yDrh + 5,
    { align: 'center' }
  );

  desenharRodapeAto(doc, dataIso);
  const nomeLimpo = candidato.nome.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 32);
  return {
    blob: doc.output('blob'),
    nomeArquivo: `Pedido_Final_de_Fila_${nomeLimpo}_${dataIso}.pdf`,
    conteudoTexto: texto,
  };
}
