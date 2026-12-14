import type {
  Apenado,
  Candidato,
  CargoVaga,
  FormulaFolhaEstagio,
  ItemSolicitacao,
  LancamentoFolhaEstagio,
  StatusApenado,
  TipoFeriado,
} from '../types/database.ts';

export type FormulaCalculoEstagio = FormulaFolhaEstagio;

// =============================================================================
// 1. VALIDADORES E FORMATADORES LGPD (modValida corrigido — bloqueia dígitos repetidos)
// =============================================================================

export function limparDocumento(valor: string): string {
  return (valor || '').replace(/\D/g, '');
}

export function validarCPF(cpfInput: string): boolean {
  const cpf = limparDocumento(cpfInput);
  if (cpf.length !== 11) return false;
  // Corrige bug do legado (Estagiario omitia "00000000000" e dígitos repetidos)
  if (/^(\d)\1{10}$/.test(cpf)) return false;

  let soma = 0;
  for (let i = 0; i < 9; i++) {
    soma += Number(cpf.charAt(i)) * (10 - i);
  }
  let resto = (soma * 10) % 11;
  if (resto === 10 || resto === 11) resto = 0;
  if (resto !== Number(cpf.charAt(9))) return false;

  soma = 0;
  for (let i = 0; i < 10; i++) {
    soma += Number(cpf.charAt(i)) * (11 - i);
  }
  resto = (soma * 10) % 11;
  if (resto === 10 || resto === 11) resto = 0;
  return resto === Number(cpf.charAt(10));
}

export function validarCNPJ(cnpjInput: string): boolean {
  const cnpj = limparDocumento(cnpjInput);
  if (cnpj.length !== 14) return false;
  if (/^(\d)\1{13}$/.test(cnpj)) return false;

  const pesos1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const pesos2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];

  const calcDigito = (base: string, pesos: number[]) => {
    const soma = pesos.reduce((acc, p, idx) => acc + Number(base.charAt(idx)) * p, 0);
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };

  const d1 = calcDigito(cnpj.slice(0, 12), pesos1);
  if (d1 !== Number(cnpj.charAt(12))) return false;
  const d2 = calcDigito(cnpj.slice(0, 13), pesos2);
  return d2 === Number(cnpj.charAt(13));
}

export function formatarCPF(cpfInput: string): string {
  const digits = limparDocumento(cpfInput).padStart(11, '0').slice(0, 11);
  if (digits.length !== 11) return cpfInput;
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9, 11)}`;
}

/**
 * Mascaramento LGPD oficial preservado do módulo legado:
 * "***.456.789-**"
 */
export function mascararCPF(cpfInput: string): string {
  const digits = limparDocumento(cpfInput);
  if (digits.length !== 11) return '***.***.***-**';
  return `***.${digits.slice(3, 6)}.${digits.slice(6, 9)}-**`;
}

export function formatarMoedaBRL(valor: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(Number.isFinite(valor) ? valor : 0);
}

const DIAS_SEMANA_PT = [
  'domingo',
  'segunda-feira',
  'terça-feira',
  'quarta-feira',
  'quinta-feira',
  'sexta-feira',
  'sábado',
];

const MESES_PT = [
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
];

export function nomeMesPTBR(mes: number): string {
  return MESES_PT[Math.max(1, Math.min(12, mes)) - 1] ?? 'janeiro';
}

export function formatarDataBR(isoDate?: string): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || '';
  const [ano, mes, dia] = isoDate.split('-');
  return `${dia}/${mes}/${ano}`;
}

export function formatarDataExtensoPTBR(
  data: Date | string = new Date(),
  cidadeUf = 'Rio Claro, RJ'
): string {
  const d =
    typeof data === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data)
      ? new Date(`${data}T12:00:00`)
      : data instanceof Date
        ? data
        : new Date();
  const diaSemana = DIAS_SEMANA_PT[d.getDay()];
  const dia = String(d.getDate()).padStart(2, '0');
  const mes = MESES_PT[d.getMonth()];
  const ano = d.getFullYear();
  return `${cidadeUf}, ${diaSemana}, ${dia} de ${mes} de ${ano}`;
}

export function hojeISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// =============================================================================
// 2. CALENDÁRIO DINÂMICO ANUAL (Algoritmo de Gauss + Nacionais + RJ + Rio Claro)
//    Corrige o bug legado `Case "01=01"` -> `"01-01"`
// =============================================================================

export interface FeriadoGerado {
  id: string;
  data: string;
  ano: number;
  nome: string;
  tipo: TipoFeriado;
  ativo: boolean;
  observacao?: string;
}

export function calcularPascoaGauss(ano: number): Date {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(ano, mes - 1, dia, 12, 0, 0);
}

function addDaysISO(base: Date, days: number): string {
  const d = new Date(base.getTime());
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function gerarFeriadosDoAno(ano: number): FeriadoGerado[] {
  const pascoa = calcularPascoaGauss(ano);

  const lista: Array<{ data: string; nome: string; tipo: TipoFeriado; observacao?: string }> = [
    // Nacionais fixos
    {
      data: `${ano}-01-01`,
      nome: 'Confraternização Universal',
      tipo: 'nacional',
      observacao: 'LEI Nº 662, DE 6 DE ABRIL DE 1949',
    },
    {
      data: `${ano}-04-21`,
      nome: 'Tiradentes',
      tipo: 'nacional',
      observacao: 'LEI Nº 662, DE 6 DE ABRIL DE 1949',
    },
    {
      data: `${ano}-05-01`,
      nome: 'Dia do Trabalho',
      tipo: 'nacional',
      observacao: 'LEI Nº 662, DE 6 DE ABRIL DE 1949',
    },
    {
      data: `${ano}-09-07`,
      nome: 'Independência',
      tipo: 'nacional',
      observacao: 'LEI Nº 662, DE 6 DE ABRIL DE 1949',
    },
    {
      data: `${ano}-10-12`,
      nome: 'Nossa Senhora Aparecida',
      tipo: 'nacional',
      observacao: 'LEI Nº 6.802, DE 30/06/1980',
    },
    {
      data: `${ano}-11-02`,
      nome: 'Finados',
      tipo: 'nacional',
      observacao: 'LEI Nº 662, DE 6 DE ABRIL DE 1949',
    },
    {
      data: `${ano}-11-15`,
      nome: 'Proclamação da República',
      tipo: 'nacional',
      observacao: 'LEI Nº 662, DE 6 DE ABRIL DE 1949',
    },
    {
      data: `${ano}-11-20`,
      nome: 'Consciência Negra',
      tipo: 'estadual_rj',
      observacao: 'LEI Nº 4007, DE 11 DE NOVEMBRO DE 2002.',
    },
    {
      data: `${ano}-12-25`,
      nome: 'Natal',
      tipo: 'nacional',
      observacao: 'LEI Nº 662, DE 6 DE ABRIL DE 1949',
    },

    // Estaduais RJ
    {
      data: `${ano}-04-23`,
      nome: 'São Jorge',
      tipo: 'estadual_rj',
      observacao: 'Lei Estadual 5.198/2008, 05 DE MARÇO DE 2008',
    },
    {
      data: `${ano}-10-28`,
      nome: 'Ponto Facultativo (Dia do Servidor Público)',
      tipo: 'ponto_facultativo',
      observacao: 'Ponto Facultativo',
    },

    // Móveis (Páscoa de Gauss)
    {
      data: addDaysISO(pascoa, -48),
      nome: 'Segunda-feira de Carnaval',
      tipo: 'ponto_facultativo',
      observacao: 'Ponto Facultativo',
    },
    {
      data: addDaysISO(pascoa, -47),
      nome: 'Carnaval',
      tipo: 'estadual_rj',
      observacao: 'LEI 5423, DE 14 DE MAIO DE 2008',
    },
    {
      data: addDaysISO(pascoa, -46),
      nome: 'Quarta-feira de Cinzas',
      tipo: 'ponto_facultativo',
      observacao: 'Ponto Facultativo',
    },
    {
      data: addDaysISO(pascoa, -2),
      nome: 'Sexta-feira Santa',
      tipo: 'movel',
      observacao: 'Lei n.º 9.093, de 12 de setembro de 1995',
    },
    { data: addDaysISO(pascoa, 0), nome: 'Domingo de Páscoa', tipo: 'movel' },
    { data: addDaysISO(pascoa, 60), nome: 'Corpus Christi', tipo: 'movel' },

    // Municipais de Rio Claro/RJ (editáveis pelo Admin RH)
    {
      data: `${ano}-05-19`,
      nome: 'Aniversário de Rio Claro',
      tipo: 'municipal_rc',
    },
    {
      data: `${ano}-09-15`,
      nome: 'Nossa Senhora da Piedade',
      tipo: 'municipal_rc',
    },
  ];

  // Deduplica por data mantendo prioridade para feriados oficiais
  const porData = new Map<string, FeriadoGerado>();
  for (const item of lista) {
    if (!porData.has(item.data)) {
      porData.set(item.data, {
        id: item.data,
        data: item.data,
        ano,
        nome: item.nome,
        tipo: item.tipo,
        ativo: true,
        ...(item.observacao ? { observacao: item.observacao } : {}),
      });
    }
  }

  return Array.from(porData.values()).sort((a, b) => a.data.localeCompare(b.data));
}

export function ehDiaUtil(isoDate: string, feriadosAtivos: Set<string>): boolean {
  const d = new Date(`${isoDate}T12:00:00`);
  const dow = d.getDay();
  if (dow === 0 || dow === 6) return false;
  return !feriadosAtivos.has(isoDate);
}

export function contarDiasUteis(inicioISO: string, fimISO: string, feriadosAtivos: Set<string>): number {
  const start = new Date(`${inicioISO}T12:00:00`);
  const end = new Date(`${fimISO}T12:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) return 0;
  let count = 0;
  const cur = new Date(start.getTime());
  while (cur <= end) {
    const iso = addDaysISO(cur, 0);
    if (ehDiaUtil(iso, feriadosAtivos)) count++;
    cur.setDate(cur.getDate() + 1);
  }
  return count;
}

// =============================================================================
// 3. MOTOR DE ESTÁGIOS & FOLHA DE PAGAMENTO REFORMULADA (CIEE + Lei 11.788/2008)
// =============================================================================

export const PARAMETROS_ESTAGIO_PADRAO = {
  valorBolsa: 729.45,
  valorTransporte: 81.05,
  valorTaxaCiee: 61.57,
  prazoPadraoMeses: 12,
  tetoMesesCnpj: 24,
} as const;

export function arredondar2(valor: number): number {
  return Math.round((valor + Number.EPSILON) * 100) / 100;
}

export function truncar2Legado(valor: number): number {
  return Math.trunc(valor * 100) / 100;
}

/**
 * Calcula a duração de um contrato em meses de calendário (inclusivo da data inicial e final).
 * Exemplo: 01/01/2025 a 31/12/2025 = exatamente 12,00 meses; 10/03/2025 a 09/09/2025 = 6,00 meses.
 * Evita a distorção de dias/30 (que transformava 2 contratos de 1 ano em 24,33m e acusava falso excesso).
 */
export function calcularPrazoMesesContrato(dataInicioISO: string, dataFinalISO: string): number {
  const inicio = new Date(`${dataInicioISO}T12:00:00`);
  const fim = new Date(`${dataFinalISO}T12:00:00`);
  if (Number.isNaN(inicio.getTime()) || Number.isNaN(fim.getTime()) || fim < inicio) return 0;

  // Data exclusiva final = dia seguinte ao término
  const fimExclusivo = new Date(fim.getTime());
  fimExclusivo.setDate(fimExclusivo.getDate() + 1);

  let meses =
    (fimExclusivo.getFullYear() - inicio.getFullYear()) * 12 +
    (fimExclusivo.getMonth() - inicio.getMonth());
  let dias = fimExclusivo.getDate() - inicio.getDate();

  if (dias < 0) {
    meses -= 1;
    const diasMesAnterior = new Date(
      fimExclusivo.getFullYear(),
      fimExclusivo.getMonth(),
      0
    ).getDate();
    dias += diasMesAnterior;
  }

  return arredondar2(Math.max(0, meses + dias / 30));
}

export interface ContratoPrazoMinimo {
  dataInicio?: string;
  dataFinal?: string;
  prazoMeses?: number;
}

/**
 * Retorna a duração efetiva de um contrato individual, priorizando sempre o cálculo
 * exato entre dataInicio e dataFinal (com fallback para prazoMeses anotado se sem datas).
 */
export function calcularPrazoEfetivoContrato(contrato: ContratoPrazoMinimo): number {
  if (contrato.dataInicio && contrato.dataFinal) {
    const calculado = calcularPrazoMesesContrato(contrato.dataInicio, contrato.dataFinal);
    if (calculado > 0) return calculado;
  }
  const informado = Number(contrato.prazoMeses || 0);
  return Number.isFinite(informado) && informado > 0 ? arredondar2(informado) : 0;
}

/**
 * Soma o tempo de cada contrato anotado para o estagiário para o cômputo do Teto de 24 meses.
 * Se ainda não houver contratos individuais cadastrados, preserva o fallback (valor herdado).
 */
export function calcularMesesAcumuladosContratos(
  contratos: ContratoPrazoMinimo[],
  fallbackMeses = 0
): number {
  if (contratos && contratos.length > 0) {
    const soma = contratos.reduce((acc, c) => acc + calcularPrazoEfetivoContrato(c), 0);
    return arredondar2(Math.max(0, soma));
  }
  const fb = Number(fallbackMeses || 0);
  return Number.isFinite(fb) && fb > 0 ? arredondar2(fb) : 0;
}

export interface AlertaTeto24Meses {
  nivel: 'ok' | 'atencao' | 'excedido' | 'isento_pcd';
  mesesAcumulados: number;
  mesesRestantes: number;
  mensagem: string;
}

export function verificarTeto24Meses(
  mesesAcumulados: number,
  pcd: boolean,
  tetoMeses = 24
): AlertaTeto24Meses {
  const acumulado = arredondar2(Math.max(0, mesesAcumulados));
  if (pcd) {
    return {
      nivel: 'isento_pcd',
      mesesAcumulados: acumulado,
      mesesRestantes: 99,
      mensagem: `Estagiário PcD — exceção legal ao teto de ${tetoMeses} meses (Art. 11, Lei 11.788/2008).`,
    };
  }
  const restantes = arredondar2(Math.max(0, tetoMeses - acumulado));
  if (acumulado > tetoMeses) {
    return {
      nivel: 'excedido',
      mesesAcumulados: acumulado,
      mesesRestantes: 0,
      mensagem: `O tempo máximo de estágio ultrapassou ${tetoMeses} meses no CNPJ (${acumulado} meses) — verifique imediatamente!`,
    };
  }
  if (acumulado >= tetoMeses - 3) {
    return {
      nivel: 'atencao',
      mesesAcumulados: acumulado,
      mesesRestantes: restantes,
      mensagem: `Atenção: restam apenas ${restantes} meses para atingir o limite legal de ${tetoMeses} meses no CNPJ.`,
    };
  }
  return {
    nivel: 'ok',
    mesesAcumulados: acumulado,
    mesesRestantes: restantes,
    mensagem: `Regular (${acumulado}/${tetoMeses} meses utilizados no CNPJ).`,
  };
}

export interface EntradaCalculoEstagio {
  diasTrabalhados: number;
  faltas: number;
  diasRecessoRemunerado: number;
  valorBolsaBase: number;
  valorTransporteBase: number;
  taxaCiee: number;
  formula: FormulaCalculoEstagio;
  foraDaFolha?: boolean;
}

export interface ResultadoCalculoEstagio {
  diasEfetivos: number;
  valorBolsaCalculado: number;
  valorTransporteCalculado: number;
  valorRecessoCalculado: number;
  valorLiquido: number;
  taxaCieeAplicada: number;
}

/**
 * Motor unificado de cálculo da Folha de Estagiários:
 * - reformulada_recesso (padrão recomendado): bolsa + transporte proporcionais aos dias efetivos
 *   + recesso remunerado sobre a bolsa (Art. 13 Lei 11.788/2008, sem vale-transporte no recesso).
 * - proporcional_total (legado "Relação por secretaria"): ((bolsa + transporte) / 30) * (dias - faltas)
 * - bolsa_proporcional_transporte_integral (legado "FoPagEstagioMesAno a"):
 *   sem faltas: ((bolsa + transporte)/30) * dias; com faltas: ((bolsa/30)*(dias - faltas)) + transporte
 */
export function calcularLancamentoEstagio(
  entrada: EntradaCalculoEstagio
): ResultadoCalculoEstagio {
  if (entrada.foraDaFolha) {
    return {
      diasEfetivos: 0,
      valorBolsaCalculado: 0,
      valorTransporteCalculado: 0,
      valorRecessoCalculado: 0,
      valorLiquido: 0,
      taxaCieeAplicada: 0,
    };
  }

  const diasTrabalhados = Math.max(0, Math.min(30, entrada.diasTrabalhados));
  const faltas = Math.max(0, Math.min(diasTrabalhados, entrada.faltas));
  const diasRecesso = Math.max(0, Math.min(30, entrada.diasRecessoRemunerado));
  const diasEfetivos = Math.max(0, diasTrabalhados - faltas);

  let valorBolsaCalculado = 0;
  let valorTransporteCalculado = 0;
  let valorRecessoCalculado = 0;

  if (entrada.formula === 'proporcional_total') {
    valorBolsaCalculado = arredondar2((entrada.valorBolsaBase / 30) * diasEfetivos);
    valorTransporteCalculado = arredondar2((entrada.valorTransporteBase / 30) * diasEfetivos);
  } else if (entrada.formula === 'bolsa_proporcional_transporte_integral') {
    valorBolsaCalculado = arredondar2((entrada.valorBolsaBase / 30) * diasEfetivos);
    valorTransporteCalculado =
      faltas === 0
        ? arredondar2((entrada.valorTransporteBase / 30) * diasTrabalhados)
        : arredondar2(entrada.valorTransporteBase);
  } else {
    // Fórmula reformulada oficial com recesso remunerado
    const diasPresenca = Math.max(0, Math.min(30 - diasRecesso, diasEfetivos));
    valorBolsaCalculado = arredondar2((entrada.valorBolsaBase / 30) * diasPresenca);
    valorTransporteCalculado = arredondar2((entrada.valorTransporteBase / 30) * diasPresenca);
    valorRecessoCalculado = arredondar2((entrada.valorBolsaBase / 30) * diasRecesso);
  }

  const valorLiquido = arredondar2(
    valorBolsaCalculado + valorTransporteCalculado + valorRecessoCalculado
  );

  return {
    diasEfetivos,
    valorBolsaCalculado,
    valorTransporteCalculado,
    valorRecessoCalculado,
    valorLiquido,
    taxaCieeAplicada: valorLiquido > 0 ? arredondar2(entrada.taxaCiee) : 0,
  };
}

export function calcularTotaisFolhaEstagio(
  lancamentos: Pick<LancamentoFolhaEstagio, 'valorLiquido' | 'taxaCiee' | 'foraDaFolha'>[]
) {
  const ativosNaFolha = lancamentos.filter((l) => !l.foraDaFolha);
  const totalEstagiarios = ativosNaFolha.length;
  const somaLiquida = ativosNaFolha.reduce((acc, item) => acc + (item.valorLiquido || 0), 0);
  const somaCiee = ativosNaFolha.reduce((acc, item) => acc + (item.taxaCiee || 0), 0);

  return {
    totalEstagiarios,
    totalForaDaFolha: lancamentos.length - totalEstagiarios,
    totalLiquido: arredondar2(somaLiquida),
    totalLiquidoTruncadoLegado: truncar2Legado(somaLiquida),
    totalTaxaCiee: arredondar2(somaCiee),
    custoTotalMunicipio: arredondar2(somaLiquida + somaCiee),
  };
}

// =============================================================================
// 4. MOTOR DE CONCURSOS, VAGAS E PONTE SGEP (ESTÁGIO PROBATÓRIO)
// =============================================================================

export interface SaldoCargoCalculado {
  vagosAtuais: number;
  totalSolicitadoPendente: number;
  saldoFuturo: number;
  alertaDeficit: boolean;
}

export function calcularSaldoCargo(
  cargo: Pick<CargoVaga, 'totalVagas' | 'vagasOcupadas'>,
  itensPendentesDoCargo: Pick<ItemSolicitacao, 'quantidadeSolicitada' | 'quantidadeAtendida'>[]
): SaldoCargoCalculado {
  const vagosAtuais = Math.max(0, cargo.totalVagas - cargo.vagasOcupadas);
  const totalSolicitadoPendente = itensPendentesDoCargo.reduce(
    (acc, item) => acc + Math.max(0, item.quantidadeSolicitada - item.quantidadeAtendida),
    0
  );
  const saldoFuturo = vagosAtuais - totalSolicitadoPendente;
  return {
    vagosAtuais,
    totalSolicitadoPendente,
    saldoFuturo,
    alertaDeficit: saldoFuturo < 0,
  };
}

/**
 * Valida a regra legada `Seleção111_AfterUpdate`:
 * "Não compareceu" é mutuamente exclusivo com "Compareceu" e "Documentação".
 */
export function validarExclusividadePresenca(flags: {
  naoCompareceu: boolean;
  compareceu: boolean;
  documentacaoOk: boolean;
}): { valido: boolean; erro?: string } {
  if (flags.naoCompareceu && (flags.compareceu || flags.documentacaoOk)) {
    return {
      valido: false,
      erro: 'Não é possível marcar "Não compareceu" simultaneamente com "Compareceu" ou "Documentação".',
    };
  }
  return { valido: true };
}

export function ehTipoDocumentoConvocacao(tipoDocumento: string): boolean {
  const normalizado = tipoDocumento.trim().toLowerCase();
  return (
    normalizado === 'convocação' ||
    normalizado === 'convocacao' ||
    normalizado === 'convocação cp' ||
    normalizado === 'convocação cp - temporária' ||
    normalizado === 'convocação ps' ||
    normalizado === 'convocação pss' ||
    normalizado.startsWith('convoca')
  );
}

export function ehConvocacaoTemporaria(tipoDocumento: string): boolean {
  return tipoDocumento.trim().toLowerCase().includes('temp');
}

export function classificarCandidatosPorLista(
  candidatos: Candidato[],
  lista: 'ampla' | 'cota_racial' | 'pcd'
): Candidato[] {
  if (lista === 'cota_racial') {
    return candidatos
      .filter((c) => typeof c.posicaoCotaRacial === 'number' && c.posicaoCotaRacial > 0)
      .sort((a, b) => (a.posicaoCotaRacial ?? 999999) - (b.posicaoCotaRacial ?? 999999));
  }
  if (lista === 'pcd') {
    return candidatos
      .filter((c) => typeof c.posicaoPcd === 'number' && c.posicaoPcd > 0)
      .sort((a, b) => (a.posicaoPcd ?? 999999) - (b.posicaoPcd ?? 999999));
  }
  return [...candidatos].sort((a, b) => (a.posicaoAmpla ?? 999999) - (b.posicaoAmpla ?? 999999));
}

/**
 * Calcula a data prevista de término do Estágio Probatório (+36 meses / 3 anos do efetivo exercício)
 * conforme Art. 41 da CF/88, para a ponte de integração com o SGEP.
 */
export function calcularFimEstagioProbatorio(dataExercicioISO: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataExercicioISO)) return '';
  const d = new Date(`${dataExercicioISO}T12:00:00`);
  d.setFullYear(d.getFullYear() + 3);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// =============================================================================
// 5. MOTOR DE SERVIÇOS COMUNITÁRIOS (APENADOS / TJ-RJ)
// =============================================================================

/**
 * Regra legada: DtFinal = DtInicio + tempoDaPena (dias corridos)
 */
export function calcularDataFinalPena(dataInicioISO: string, tempoPenaDias: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataInicioISO)) return dataInicioISO;
  const base = new Date(`${dataInicioISO}T12:00:00`);
  return addDaysISO(base, Math.max(0, Math.round(tempoPenaDias)));
}

export function calcularProgressoPena(
  apenado: Pick<Apenado, 'cargaHorariaTotalPena' | 'horasCumpridasTotal' | 'dataFinalPrevista'> & {
    status?: StatusApenado;
  }
) {
  const total = Math.max(0, apenado.cargaHorariaTotalPena || 0);
  const cumpridas = Math.max(0, apenado.horasCumpridasTotal || 0);
  const concluidoPorStatus = apenado.status === 'concluido';
  const saldoHoras = concluidoPorStatus ? 0 : arredondar2(Math.max(0, total - cumpridas));
  const percentual = concluidoPorStatus
    ? 100
    : total > 0
      ? Math.min(100, Math.round((cumpridas / total) * 100))
      : 0;
  const emCumprimento = !apenado.status || apenado.status === 'ativo';
  const vencido = Boolean(
    emCumprimento && apenado.dataFinalPrevista && apenado.dataFinalPrevista < hojeISO() && saldoHoras > 0
  );

  return {
    total,
    cumpridas: concluidoPorStatus && total > 0 ? Math.max(cumpridas, total) : cumpridas,
    saldoHoras,
    percentual,
    concluidoPorHoras: concluidoPorStatus || (total > 0 && cumpridas >= total),
    vencido,
  };
}

export interface AnaliseObservacaoApenado {
  statusSugerido: StatusApenado;
  motivo: string;
  trechoDetectado: string;
}

function normalizarTextoAnalise(texto: string): string {
  return (texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Analisa o campo Observações (e opcionalmente descrição da pena) de um apenado
 * para detectar se já cumpriu a pena, foi devolvido ao TJ-RJ ou está suspenso.
 * Trata negações explícitas ("não cumpriu", "sem cumprimento", "descumpriu") antes de concluir.
 */
export function inferirSituacaoPorObservacoesApenado(
  observacoes?: string,
  penaDescricao?: string
): AnaliseObservacaoApenado | null {
  const textoBruto = [observacoes || '', penaDescricao || ''].filter((s) => s.trim()).join(' | ');
  const texto = normalizarTextoAnalise(textoBruto);
  if (!texto) return null;

  // 1. Negações / Descumprimento / Devolução ao TJ-RJ (avaliados ANTES de "cumpriu" para evitar falsos positivos)
  const padroesDevolvido: Array<{ rx: RegExp; motivo: string }> = [
    {
      rx: /\b(nao\s+cumpriu|nao\s+concluiu|nao\s+compareceu|nunca\s+compareceu|nao\s+se\s+apresentou|nao\s+iniciou|deixou\s+de\s+cumprir|sem\s+cumprimento)\b/,
      motivo: 'Observações indicam não comparecimento ou descumprimento',
    },
    {
      rx: /\b(descumpr\w*|devolvid\w*|devolucao|devolvendo|remetid\w*\s+ao\s+tj|retorn\w*\s+ao\s+tj|revogad\w*|revogacao|abandon\w*|desist\w*|evadiu|evasao|recusou|recusa|preso|recolhid\w*\s+ao\s+presidio|faleceu|obito|transferid\w*\s+para\s+outra\s+comarca)\b/,
      motivo: 'Observações indicam devolução ao TJ-RJ, revogação ou interrupção definitiva',
    },
  ];

  // 2. Cumprimento integral / Conclusão da pena
  const padroesConcluido: Array<{ rx: RegExp; motivo: string }> = [
    {
      rx: /\b(ja\s+cumpriu|cumpriu\s+(a\s+)?pena|cumpriu\s+integral\w*|cumpriu\s+total\w*|cumpriu\s+tod\w*|cumpriu\s+as\s+horas|cumpriu\s+em\s+\d|cumpriu\s+no\s+dia|cumpriu\s+no\s+mes|cumpriu\s+com\s+exito|cumpriu\s+corretamente|cumpriu\s+regularmente|cumpriu\s+prestacao|cumpriu\s+servicos?)\b/,
      motivo: 'Observações informam que o prestador já cumpriu a pena',
    },
    {
      rx: /\b(pena\s+cumprida|pena\s+concluida|pena\s+finalizada|pena\s+encerrada|pena\s+extinta|cumprimento\s+integral|cumprimento\s+total|cumprida\s+integral\w*|cumprido\s+integral\w*|certidao\s+de\s+cumprimento|termo\s+de\s+cumprimento|fim\s+da\s+pena|termino\s+da\s+pena)\b/,
      motivo: 'Observações registram pena cumprida / encerrada',
    },
    {
      rx: /\b(concluiu|concluid[oa]|terminou|finalizou|finalizad[oa]|encerrad[oa]|encerramento|quitou|quitad[oa]|extinta\s+a\s+punibilidade|extincao\s+da\s+pena|arquivad[oa]|baixa\s+no\s+processo|processo\s+baixado)\b/,
      motivo: 'Observações indicam conclusão, encerramento ou arquivamento da pena',
    },
    {
      rx: /(^|[.,;:\-\/]\s*)(cumpriu|cumprida|cumprido)($|\s*[.,;:\-\/!]|\s+em\b|\s+a\b|\s+o\b|\s+\d)/,
      motivo: 'Observações indicam cumprimento da pena',
    },
  ];

  // 3. Suspensão temporária
  const padroesSuspenso: Array<{ rx: RegExp; motivo: string }> = [
    {
      rx: /\b(suspens[oa]|suspensao|sobrestad[oa]|sobrestamento|paralisad[oa]|interrompid[oa]|aguardando\s+decisao|aguardando\s+juiz|licenca\s+medica|afastad[oa]\s+por\s+saude)\b/,
      motivo: 'Observações indicam suspensão ou sobrestamento da pena',
    },
  ];

  // Verifica negação explícita primeiro (ex: "não cumpriu a pena" -> devolvido_tj, nunca concluido)
  const negacao = padroesDevolvido[0].rx.exec(texto);
  if (negacao) {
    return {
      statusSugerido: 'devolvido_tj',
      motivo: padroesDevolvido[0].motivo,
      trechoDetectado: negacao[0],
    };
  }

  // Verifica cumprimento/conclusão (prioridade se houve ofício informando cumprimento e devolução do expediente concluído)
  for (const regra of padroesConcluido) {
    const match = regra.rx.exec(texto);
    if (match) {
      return {
        statusSugerido: 'concluido',
        motivo: regra.motivo,
        trechoDetectado: match[0].trim(),
      };
    }
  }

  // Verifica devolução ao TJ-RJ / revogação / abandono / óbito
  const devolv = padroesDevolvido[1].rx.exec(texto);
  if (devolv) {
    return {
      statusSugerido: 'devolvido_tj',
      motivo: padroesDevolvido[1].motivo,
      trechoDetectado: devolv[0],
    };
  }

  // Verifica suspensão
  for (const regra of padroesSuspenso) {
    const match = regra.rx.exec(texto);
    if (match) {
      return {
        statusSugerido: 'suspenso',
        motivo: regra.motivo,
        trechoDetectado: match[0],
      };
    }
  }

  return null;
}
