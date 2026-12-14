import { jsPDF } from 'jspdf';
import type { FeriadoMunicipal, TipoFeriado } from '../types/database.ts';
import { gerarFeriadosDoAno } from './domainRules.ts';
import {
  carregarBrasaoPmrc,
  type PmrcFormContext,
  type PmrcGeneratedDoc,
} from './pmrcPdfPrimitives.ts';

const MESES_NOMES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
] as const;

const MESES_ABREV = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
] as const;

const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sab'] as const;

// Paleta fiel ao Calendário Oficial PMRC (Anexo Calendario_2027.pdf)
const CAL_CORES = {
  feriadoBg: [0, 32, 194] as [number, number, number],
  feriadoInk: [255, 255, 255] as [number, number, number],
  facultativoBg: [245, 130, 32] as [number, number, number],
  facultativoInk: [0, 0, 0] as [number, number, number],
  domingoBg: [153, 204, 255] as [number, number, number],
  eventosHeaderBg: [217, 217, 217] as [number, number, number],
  preto: [0, 0, 0] as [number, number, number],
  branco: [255, 255, 255] as [number, number, number],
};

interface FeriadoItemNormalizado {
  data: string; // YYYY-MM-DD
  mes: number; // 1..12
  dia: number; // 1..31
  nome: string;
  tipo: TipoFeriado;
  observacao?: string;
}

function normStr(s?: string): string {
  return (s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function ehDomingoDePascoa(item: FeriadoItemNormalizado): boolean {
  const n = normStr(item.nome);
  if (n.includes('pascoa')) {
    const dt = new Date(`${item.data}T12:00:00`);
    return dt.getDay() === 0;
  }
  return false;
}

function obterSiglaELeiFeriado(item: FeriadoItemNormalizado): {
  nomeLimpo: string;
  sigla: 'FN' | 'FE' | 'FM';
  lei: string;
} {
  const n = normStr(item.nome);
  const obs = (item.observacao || '').trim();

  // Remove sufixos redundantes para evitar duplicação com a sigla
  let nomeLimpo = item.nome
    .replace(/\s*\((FN|FE|FM|Estadual RJ|Terça-feira|Paixão de Cristo|Padroeira de Rio Claro)\)\s*/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Padronização fiel às nomenclaturas oficiais do Calendário PMRC
  if (n.includes('confraterniza')) {
    return {
      nomeLimpo: 'Confraternização Universal',
      sigla: 'FN',
      lei: obs || 'LEI Nº 662, DE 6 DE ABRIL DE 1949',
    };
  }
  if (n.includes('carnaval') && item.tipo !== 'ponto_facultativo') {
    return {
      nomeLimpo: 'Carnaval',
      sigla: 'FE',
      lei: obs || 'LEI 5423, DE 14 DE MAIO DE 2008',
    };
  }
  if (n.includes('sexta-feira santa') || n.includes('paixao de cristo')) {
    return {
      nomeLimpo: 'Sexta-feira Santa',
      sigla: 'FN',
      lei: obs || 'Lei n.º 9.093, de 12 de setembro de 1995',
    };
  }
  if (n.includes('tiradentes')) {
    return {
      nomeLimpo: 'Tiradentes',
      sigla: 'FN',
      lei: obs || 'LEI Nº 662, DE 6 DE ABRIL DE 1949',
    };
  }
  if (n.includes('sao jorge')) {
    return {
      nomeLimpo: 'São Jorge',
      sigla: 'FE',
      lei: obs || 'Lei Estadual 5.198/2008, 05 DE MARÇO DE 2008',
    };
  }
  if (n.includes('trabalh')) {
    return {
      nomeLimpo: 'Dia do Trabalho',
      sigla: 'FN',
      lei: obs || 'LEI Nº 662, DE 6 DE ABRIL DE 1949',
    };
  }
  if (n.includes('emancipa') || n.includes('aniversario de rio claro')) {
    return {
      nomeLimpo: 'Aniversário de Rio Claro',
      sigla: 'FM',
      lei: obs,
    };
  }
  if (n.includes('corpus christi')) {
    return {
      nomeLimpo: 'Corpus Christi',
      sigla: 'FN',
      lei: obs,
    };
  }
  if (n.includes('independ')) {
    return {
      nomeLimpo: 'Independência',
      sigla: 'FN',
      lei: obs || 'LEI Nº 662, DE 6 DE ABRIL DE 1949',
    };
  }
  if (n.includes('piedade') || n.includes('padroeira')) {
    return {
      nomeLimpo: 'Nossa Senhora da Piedade',
      sigla: 'FM',
      lei: obs,
    };
  }
  if (n.includes('aparecida')) {
    return {
      nomeLimpo: 'Nossa Senhora Aparecida',
      sigla: 'FN',
      lei: obs || 'LEI Nº 6.802, DE 30/06/1980',
    };
  }
  if (n.includes('finados')) {
    return {
      nomeLimpo: 'Finados',
      sigla: 'FN',
      lei: obs || 'LEI Nº 662, DE 6 DE ABRIL DE 1949',
    };
  }
  if (n.includes('proclama')) {
    return {
      nomeLimpo: 'Proclamação da República',
      sigla: 'FN',
      lei: obs || 'LEI Nº 662, DE 6 DE ABRIL DE 1949',
    };
  }
  if (n.includes('consciencia negra') || n.includes('zumbi')) {
    return {
      nomeLimpo: 'Consciência Negra',
      sigla: 'FE',
      lei: obs || 'LEI Nº 4007, DE 11 DE NOVEMBRO DE 2002.',
    };
  }
  if (n === 'natal' || n.startsWith('natal ')) {
    return {
      nomeLimpo: 'Natal',
      sigla: 'FN',
      lei: obs || 'LEI Nº 662, DE 6 DE ABRIL DE 1949',
    };
  }

  const sigla: 'FN' | 'FE' | 'FM' =
    item.tipo === 'municipal_rc' ? 'FM' : item.tipo === 'estadual_rj' ? 'FE' : 'FN';
  return { nomeLimpo, sigla, lei: obs };
}

function normalizarListaFeriadosParaAno(
  ano: number,
  feriadosSistema?: FeriadoMunicipal[]
): { itens: FeriadoItemNormalizado[]; origemSistema: boolean } {
  const ativosSistema = (feriadosSistema || []).filter(
    (f) => f && f.ativo !== false && Number(f.ano) === ano && /^\d{4}-\d{2}-\d{2}$/.test(f.data)
  );
  const origemSistema = ativosSistema.length > 0;
  const fonte = origemSistema ? ativosSistema : gerarFeriadosDoAno(ano);

  const porData = new Map<string, FeriadoItemNormalizado>();
  for (const f of fonte) {
    const [, mesStr, diaStr] = f.data.split('-');
    const mes = Number(mesStr);
    const dia = Number(diaStr);
    if (!mes || !dia) continue;
    const item: FeriadoItemNormalizado = {
      data: f.data,
      mes,
      dia,
      nome: f.nome || 'Feriado',
      tipo: f.tipo || 'nacional',
      observacao: f.observacao,
    };
    if (ehDomingoDePascoa(item)) continue;
    if (!porData.has(item.data)) {
      porData.set(item.data, item);
    }
  }

  const itens = Array.from(porData.values()).sort((a, b) => a.data.localeCompare(b.data));
  return { itens, origemSistema };
}

function formatarListaDiasPTBR(dias: number[]): string {
  const unicos = Array.from(new Set(dias)).sort((a, b) => a - b);
  if (unicos.length === 0) return '';
  if (unicos.length === 1) return String(unicos[0]);
  if (unicos.length === 2) return `${unicos[0]} e ${unicos[1]}`;
  return `${unicos.slice(0, -1).join(', ')} e ${unicos[unicos.length - 1]}`;
}

function montarLinhasPontosFacultativos(
  facultativos: FeriadoItemNormalizado[]
): Array<{ mesAbrev: string; texto: string }> {
  const porMes = new Map<number, FeriadoItemNormalizado[]>();
  for (const f of facultativos) {
    const arr = porMes.get(f.mes) ?? [];
    arr.push(f);
    porMes.set(f.mes, arr);
  }

  const linhas: Array<{ mesAbrev: string; texto: string }> = [];
  const mesesOrdenados = Array.from(porMes.keys()).sort((a, b) => a - b);

  for (const mes of mesesOrdenados) {
    const lista = porMes.get(mes)!;
    const mesAbrev = MESES_ABREV[mes - 1];

    // Separa pontos facultativos padronizados (Carnaval Seg/Qua, Dia do Servidor, ou texto "Ponto Facultativo")
    // de pontos facultativos customizados com decreto/descrição própria
    const padraoDias: number[] = [];
    const customizados: FeriadoItemNormalizado[] = [];

    for (const item of lista) {
      const n = normStr(item.nome);
      const ehPadrao =
        n === 'ponto facultativo' ||
        n.includes('segunda-feira de carnaval') ||
        n.includes('quarta-feira de cinzas') ||
        n.includes('servidor publico');
      if (ehPadrao) {
        padraoDias.push(item.dia);
      } else {
        customizados.push(item);
      }
    }

    if (padraoDias.length > 0) {
      linhas.push({
        mesAbrev,
        texto: `${formatarListaDiasPTBR(padraoDias)} - Ponto Facultativo`,
      });
    }
    for (const c of customizados) {
      const desc = c.nome.replace(/^ponto facultativo\s*[-–:]?\s*/i, '').trim();
      linhas.push({
        mesAbrev,
        texto: desc ? `${c.dia} - ${desc}` : `${c.dia} - Ponto Facultativo`,
      });
    }
  }

  return linhas;
}

export function obterTextoEventosPadraoCalendario(ano: number): string {
  return `* Os principais eventos municipais e as festas tradicionais (Carnaval, Paixão de Cristo, Aniversário de Rio Claro, Festa da Paz, Festival Sertanejo de Macundu, Festa da Padroeira, Festa da União em Passa Três) para o ano de ${ano}, terão datas confirmadas e divulgadas no Boletim Oficial próximos ao período tradicional.`;
}

export async function gerarPdfCalendarioAnualPmrc(
  ctx: PmrcFormContext
): Promise<PmrcGeneratedDoc> {
  const { custom, configs, visualOverrides: ov } = ctx;
  const ano =
    custom.anoCalendario >= 2020 && custom.anoCalendario <= 2050
      ? Math.trunc(custom.anoCalendario)
      : new Date().getFullYear();

  const { itens, origemSistema } = normalizarListaFeriadosParaAno(ano, ctx.feriadosCalendario);
  const feriadosOficiais = itens.filter((i) => i.tipo !== 'ponto_facultativo');
  const pontosFacultativos = itens.filter((i) => i.tipo === 'ponto_facultativo');

  const mapaTipoPorData = new Map<string, 'feriado' | 'facultativo'>();
  for (const f of feriadosOficiais) mapaTipoPorData.set(f.data, 'feriado');
  for (const pf of pontosFacultativos) {
    if (!mapaTipoPorData.has(pf.data)) mapaTipoPorData.set(pf.data, 'facultativo');
  }

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth(); // 297
  const pageH = doc.internal.pageSize.getHeight(); // 210

  // ---------------------------------------------------------------------------
  // 1. CABEÇALHO INSTITUCIONAL (FORA DA MOLDURA PRINCIPAL — IDÊNTICO AO ANEXO)
  // ---------------------------------------------------------------------------
  const brasao = await carregarBrasaoPmrc();
  const mostrarBrasao = ov?.ocultarBrasao !== true;
  if (brasao && mostrarBrasao) {
    try {
      doc.addImage(brasao, 'PNG', 12.5, 7.5, 19.5, 22);
    } catch {
      // ignora erro de imagem
    }
  }

  const inst = configs?.institucional_prefeitura;
  const enderecoCab =
    inst?.enderecoInstitucional?.split('—')[0]?.trim() || 'Av. João Batista Portugal, nº 230';
  const cnpjCab = inst?.cnpj?.trim() || '29.051.216/0001-68';
  const setorCab =
    custom.calendarioSetorCabecalho?.trim() ||
    'Divisão de Treinamento e Desenvolvimento de Recursos Humanos';

  const cabX = mostrarBrasao ? 36 : 12;
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...CAL_CORES.preto);
  doc.setFontSize(8.8);
  doc.text('ESTADO DO RIO DE JANEIRO', cabX, 11.2);
  doc.text(
    (inst?.orgaoNome?.trim() || 'PREFEITURA MUNICIPAL DE RIO CLARO').toUpperCase(),
    cabX,
    14.8
  );
  doc.setFontSize(8.4);
  doc.text(enderecoCab, cabX, 18.4);
  doc.text(`CNPJ: ${cnpjCab}`, cabX, 22.0);
  doc.text('Secretaria de Administração', cabX, 25.6);
  doc.text(setorCab, cabX, 29.2);

  // ---------------------------------------------------------------------------
  // 2. MOLDURA EXTERNA PRETA + TÍTULO PRINCIPAL
  // ---------------------------------------------------------------------------
  const frameX = 8.5;
  const frameY = 33.0;
  const frameW = pageW - 17; // 280
  const frameH = pageH - frameY - 9.5; // 167.5

  doc.setDrawColor(...CAL_CORES.preto);
  doc.setLineWidth(0.65);
  doc.rect(frameX, frameY, frameW, frameH);

  const tituloPrincipal =
    ov?.tituloCustom?.trim() || `CALENDÁRIO DE FERIADOS E PONTOS FACULTATIVOS – ANO ${ano}`;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15.2);
  doc.setTextColor(...CAL_CORES.preto);
  doc.text(tituloPrincipal, pageW / 2, frameY + 6.8, { align: 'center' });

  // ---------------------------------------------------------------------------
  // 3. GRADE ANUAL DOS 12 MESES (2 LINHAS × 6 COLUNAS)
  // ---------------------------------------------------------------------------
  const gridPadX = 3.5;
  const gridTotalW = frameW - gridPadX * 2; // 273
  const monthGapX = 4.2;
  const monthW = (gridTotalW - monthGapX * 5) / 6; // ~42.0mm
  const cellW = monthW / 7; // ~6.0mm
  const headerMonthH = 4.8;
  const weekdayH = 4.4;
  const dayH = 4.3;

  const row1Y = frameY + 9.4;
  const row2Y = row1Y + headerMonthH + weekdayH + dayH * 6 + 5.2;

  for (let mesIdx = 0; mesIdx < 12; mesIdx++) {
    const row = mesIdx < 6 ? 0 : 1;
    const col = mesIdx % 6;
    const mx = frameX + gridPadX + col * (monthW + monthGapX);
    const my = row === 0 ? row1Y : row2Y;

    // Cabeçalho do mês
    doc.setLineWidth(0.32);
    doc.setDrawColor(...CAL_CORES.preto);
    doc.setFillColor(...CAL_CORES.branco);
    doc.rect(mx, my, monthW, headerMonthH, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.4);
    doc.setTextColor(...CAL_CORES.preto);
    doc.text(MESES_NOMES[mesIdx], mx + monthW / 2, my + 3.4, { align: 'center' });

    // Linha dos dias da semana
    const wy = my + headerMonthH;
    for (let d = 0; d < 7; d++) {
      const cx = mx + d * cellW;
      doc.setFillColor(...CAL_CORES.branco);
      doc.setDrawColor(...CAL_CORES.preto);
      doc.setLineWidth(0.28);
      doc.rect(cx, wy, cellW, weekdayH, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.2);
      doc.setTextColor(...CAL_CORES.preto);
      doc.text(DIAS_SEMANA[d], cx + cellW / 2, wy + 3.0, { align: 'center' });
    }

    // Dias do mês
    const primeiroDiaSemana = new Date(ano, mesIdx, 1).getDay(); // 0=Dom..6=Sab
    const totalDiasMes = new Date(ano, mesIdx + 1, 0).getDate();
    const startDaysY = wy + weekdayH;

    for (let dia = 1; dia <= totalDiasMes; dia++) {
      const slot = primeiroDiaSemana + (dia - 1);
      const semanaIdx = Math.floor(slot / 7);
      const dow = slot % 7;
      const cx = mx + dow * cellW;
      const cy = startDaysY + semanaIdx * dayH;

      const iso = `${ano}-${String(mesIdx + 1).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
      const marcacao = mapaTipoPorData.get(iso);

      let fillRgb = CAL_CORES.branco;
      let textRgb = CAL_CORES.preto;
      if (marcacao === 'feriado') {
        fillRgb = CAL_CORES.feriadoBg;
        textRgb = CAL_CORES.feriadoInk;
      } else if (marcacao === 'facultativo') {
        fillRgb = CAL_CORES.facultativoBg;
        textRgb = CAL_CORES.facultativoInk;
      } else if (dow === 0) {
        fillRgb = CAL_CORES.domingoBg;
        textRgb = CAL_CORES.preto;
      }

      doc.setFillColor(...fillRgb);
      doc.setDrawColor(...CAL_CORES.preto);
      doc.setLineWidth(0.22);
      doc.rect(cx, cy, cellW, dayH, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.4);
      doc.setTextColor(...textRgb);
      doc.text(String(dia), cx + cellW / 2, cy + 3.05, { align: 'center' });
    }
  }

  // ---------------------------------------------------------------------------
  // 4. BLOCO INFERIOR EM 3 COLUNAS: FERIADOS | PONTOS FACULTATIVOS | EVENTOS
  // ---------------------------------------------------------------------------
  const bottomTopY = row2Y + headerMonthH + weekdayH + dayH * 6 + 4.0;
  const bottomMaxY = frameY + frameH - 1.5;
  const availableH = bottomMaxY - bottomTopY; // ~74mm

  const col1X = frameX;
  const col1W = 94.5;
  const col2X = col1X + col1W + 10.5;
  const col2W = 72.0;
  const col3X = col2X + col2W + 10.5;
  const col3W = frameX + frameW - col3X; // ~92.5mm

  const tblHeaderH = 4.6;

  // --- COLUNA 1: FERIADOS (NACIONAIS, ESTADUAIS e MUNICIPAIS) ---
  doc.setFillColor(...CAL_CORES.feriadoBg);
  doc.setDrawColor(...CAL_CORES.preto);
  doc.setLineWidth(0.32);
  doc.rect(col1X, bottomTopY, col1W, tblHeaderH, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  doc.setTextColor(...CAL_CORES.feriadoInk);
  doc.text('FERIADOS (NACIONAIS, ESTADUAIS e MUNICIPAIS)', col1X + col1W / 2, bottomTopY + 3.2, {
    align: 'center',
  });

  const qtdFeriados = Math.max(1, feriadosOficiais.length);
  const rowH = Math.min(4.25, Math.max(2.9, (availableH - tblHeaderH) / qtdFeriados));
  const ferFontSize = rowH < 3.4 ? 5.2 : rowH < 3.8 ? 5.6 : 5.95;

  const colMesW = 8.5;
  const colDiaW = 7.5;
  const colDescW = col1W - colMesW - colDiaW;

  // Agrupa por mês para desenhar célula de mês mesclada verticalmente (igual ao anexo)
  const gruposMesFeriados: Array<{ mes: number; itens: FeriadoItemNormalizado[] }> = [];
  for (const f of feriadosOficiais) {
    const ultimo = gruposMesFeriados[gruposMesFeriados.length - 1];
    if (ultimo && ultimo.mes === f.mes) {
      ultimo.itens.push(f);
    } else {
      gruposMesFeriados.push({ mes: f.mes, itens: [f] });
    }
  }

  let cursorY = bottomTopY + tblHeaderH;
  if (gruposMesFeriados.length === 0) {
    doc.setFillColor(...CAL_CORES.branco);
    doc.rect(col1X, cursorY, col1W, 6, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(...CAL_CORES.preto);
    doc.text('Nenhum feriado registrado para este ano.', col1X + col1W / 2, cursorY + 4, {
      align: 'center',
    });
  } else {
    for (const grp of gruposMesFeriados) {
      const grpH = grp.itens.length * rowH;

      // Célula mesclada do mês abreviado
      doc.setFillColor(...CAL_CORES.branco);
      doc.setDrawColor(...CAL_CORES.preto);
      doc.setLineWidth(0.24);
      doc.rect(col1X, cursorY, colMesW, grpH, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(Math.min(6.8, ferFontSize + 0.7));
      doc.setTextColor(...CAL_CORES.preto);
      doc.text(MESES_ABREV[grp.mes - 1], col1X + colMesW / 2, cursorY + grpH / 2 + 1.0, {
        align: 'center',
      });

      // Linhas individuais de cada feriado no mês
      for (let i = 0; i < grp.itens.length; i++) {
        const f = grp.itens[i];
        const ry = cursorY + i * rowH;
        const { nomeLimpo, sigla, lei } = obterSiglaELeiFeriado(f);
        const descCompleta = lei ? `${nomeLimpo} (${sigla}) - ${lei}` : `${nomeLimpo} (${sigla})`;

        // Dia
        doc.setFillColor(...CAL_CORES.branco);
        doc.rect(col1X + colMesW, ry, colDiaW, rowH, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(Math.min(6.7, ferFontSize + 0.5));
        doc.setTextColor(...CAL_CORES.preto);
        doc.text(String(f.dia), col1X + colMesW + colDiaW / 2, ry + rowH / 2 + 1.0, {
          align: 'center',
        });

        // Descrição + fundamentação legal
        doc.setFillColor(...CAL_CORES.branco);
        doc.rect(col1X + colMesW + colDiaW, ry, colDescW, rowH, 'FD');
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(ferFontSize);
        doc.setTextColor(...CAL_CORES.preto);

        // Ajusta horizontalmente se a linha for muito longa
        let textoAjustado = descCompleta;
        const maxDescW = colDescW - 2.0;
        while (doc.getTextWidth(textoAjustado) > maxDescW && textoAjustado.length > 10) {
          textoAjustado = `${textoAjustado.slice(0, -2)}…`;
        }
        doc.text(textoAjustado, col1X + colMesW + colDiaW + 1.1, ry + rowH / 2 + 0.95);
      }

      cursorY += grpH;
    }
  }

  // --- COLUNA 2: PONTOS FACULTATIVOS ---
  doc.setFillColor(...CAL_CORES.facultativoBg);
  doc.setDrawColor(...CAL_CORES.preto);
  doc.setLineWidth(0.32);
  doc.rect(col2X, bottomTopY, col2W, tblHeaderH, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  doc.setTextColor(...CAL_CORES.facultativoInk);
  doc.text('PONTOS FACULTATIVOS', col2X + col2W / 2, bottomTopY + 3.2, { align: 'center' });

  const linhasFacultativos = montarLinhasPontosFacultativos(pontosFacultativos);
  const pfRowH = Math.min(
    4.6,
    Math.max(3.1, (availableH - tblHeaderH) / Math.max(linhasFacultativos.length, 2))
  );
  const pfMesW = 9.0;
  let pfY = bottomTopY + tblHeaderH;

  if (linhasFacultativos.length === 0) {
    doc.setFillColor(...CAL_CORES.branco);
    doc.setLineWidth(0.24);
    doc.rect(col2X, pfY, col2W, 5.2, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.2);
    doc.setTextColor(...CAL_CORES.preto);
    doc.text('Sem pontos facultativos definidos até o momento.', col2X + 1.8, pfY + 3.4);
  } else {
    for (const linha of linhasFacultativos) {
      doc.setFillColor(...CAL_CORES.branco);
      doc.setDrawColor(...CAL_CORES.preto);
      doc.setLineWidth(0.24);
      doc.rect(col2X, pfY, pfMesW, pfRowH, 'FD');
      doc.rect(col2X + pfMesW, pfY, col2W - pfMesW, pfRowH, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.4);
      doc.setTextColor(...CAL_CORES.preto);
      doc.text(linha.mesAbrev, col2X + pfMesW / 2, pfY + pfRowH / 2 + 1.0, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.2);
      let txt = linha.texto;
      const maxPfW = col2W - pfMesW - 2.4;
      while (doc.getTextWidth(txt) > maxPfW && txt.length > 8) {
        txt = `${txt.slice(0, -2)}…`;
      }
      doc.text(txt, col2X + pfMesW + 1.4, pfY + pfRowH / 2 + 1.0);
      pfY += pfRowH;
    }
  }

  // --- COLUNA 3: PRINCIPAIS EVENTOS MUNICIPAIS * ---
  doc.setFillColor(...CAL_CORES.eventosHeaderBg);
  doc.setDrawColor(...CAL_CORES.preto);
  doc.setLineWidth(0.32);
  doc.rect(col3X, bottomTopY, col3W, tblHeaderH, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  doc.setTextColor(...CAL_CORES.preto);
  doc.text('PRINCIPAIS EVENTOS MUNICIPAIS *', col3X + col3W / 2, bottomTopY + 3.2, {
    align: 'center',
  });

  const textoEventos =
    custom.calendarioEventosTexto?.trim() || obterTextoEventosPadraoCalendario(ano);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  const linhasEv = doc.splitTextToSize(textoEventos, col3W - 3.6);
  const boxEvH = Math.min(availableH - tblHeaderH, Math.max(19, linhasEv.length * 3.35 + 3.2));

  doc.setFillColor(...CAL_CORES.branco);
  doc.setDrawColor(...CAL_CORES.preto);
  doc.setLineWidth(0.24);
  doc.rect(col3X, bottomTopY + tblHeaderH, col3W, boxEvH, 'FD');
  doc.setTextColor(...CAL_CORES.preto);
  doc.text(linhasEv, col3X + 1.8, bottomTopY + tblHeaderH + 3.6, {
    lineHeightFactor: 1.32,
  });

  // Texto estruturado para SEI / Docs PMRC
  const resumoFeriadosSei = feriadosOficiais
    .map((f) => {
      const { nomeLimpo, sigla, lei } = obterSiglaELeiFeriado(f);
      return `• ${String(f.dia).padStart(2, '0')}/${String(f.mes).padStart(2, '0')}/${ano} — ${nomeLimpo} (${sigla})${lei ? ` - ${lei}` : ''}`;
    })
    .join('\n');
  const resumoFacultativosSei = pontosFacultativos
    .map(
      (f) =>
        `• ${String(f.dia).padStart(2, '0')}/${String(f.mes).padStart(2, '0')}/${ano} — ${f.nome}`
    )
    .join('\n');

  const textoSei = [
    `CALENDÁRIO DE FERIADOS E PONTOS FACULTATIVOS – ANO ${ano}`,
    `${inst?.orgaoNome?.trim() || 'Prefeitura Municipal de Rio Claro'} · Secretaria de Administração`,
    '',
    'FERIADOS (NACIONAIS, ESTADUAIS E MUNICIPAIS):',
    resumoFeriadosSei || '(Nenhum feriado registrado)',
    '',
    'PONTOS FACULTATIVOS:',
    resumoFacultativosSei || '(Nenhum ponto facultativo registrado)',
    '',
    'PRINCIPAIS EVENTOS MUNICIPAIS:',
    textoEventos,
  ].join('\n');

  return {
    blob: doc.output('blob'),
    nomeArquivo: `Calendario_Feriados_Pontos_Facultativos_${ano}_PMRC.pdf`,
    titulo: `Calendário de Feriados e Pontos Facultativos — ${ano}`,
    subtitulo: `${feriadosOficiais.length} feriado(s) · ${pontosFacultativos.length} ponto(s) facultativo(s) · ${origemSistema ? 'Sincronizado com o Calendário do Sistema' : 'Cálculo dinâmico anual (Gauss + Rio Claro)'}`,
    textoSei,
    paginas: doc.getNumberOfPages(),
  };
}
