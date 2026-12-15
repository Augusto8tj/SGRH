import type {
  ContratoEstagio,
  Estagiario,
  NivelEstagio,
  RegimeRemuneracaoEstagio,
  StatusEstagiario,
  TutorEstagio,
} from '../types/database.ts';
import {
  calcularMesesAcumuladosContratos,
  calcularPrazoEfetivoContrato,
  PARAMETROS_ESTAGIO_PADRAO,
} from './domainRules.ts';

// =============================================================================
// MOTOR CANÔNICO DE NORMALIZAÇÃO, VÍNCULO E AUDITORIA — ESTÁGIOS (CIEE / PMRC)
// Fonte única de verdade para:
//  - Padronização de Secretarias (evita dezenas de estagiários presos em "Administração")
//  - Resolução robusta Tutor <-> Estagiário (ID, código legado, nome sem títulos/siglas,
//    duplicados consolidados e correspondência inequívoca)
//  - Normalização de Status, Regime, Nível e booleans vindos do Google Sheets / Access
//  - Reconciliação de Teto 24M por contrato anotado
//  - Diagnóstico completo de divergências + geração de patch para saneamento em lote
// =============================================================================

export function normalizarTextoEstagio(valor?: string | null): string {
  return String(valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizarBooleanPlanilha(valor: unknown, padrao = false): boolean {
  if (typeof valor === 'boolean') return valor;
  if (typeof valor === 'number') return valor !== 0;
  const s = normalizarTextoEstagio(String(valor ?? ''));
  if (!s) return padrao;
  if (['true', 'sim', 's', '1', 'ativo', 'ativa', 'yes', 'verdadeiro', 'x'].includes(s)) {
    return true;
  }
  if (['false', 'nao', 'n', '0', 'inativo', 'inativa', 'no', 'falso'].includes(s)) {
    return false;
  }
  return padrao;
}

export function normalizarStatusEstagiario(statusRaw?: unknown): StatusEstagiario {
  const s = normalizarTextoEstagio(String(statusRaw ?? ''));
  if (!s) return 'ativo';
  if (
    s.includes('deslig') ||
    s.includes('inativ') ||
    s.includes('encerr') ||
    s.includes('rescin') ||
    s.includes('cancel') ||
    s.includes('conclu') ||
    s.includes('finaliz') ||
    s.includes('baix')
  ) {
    return 'desligado';
  }
  if (s.includes('susp') || s.includes('tranc') || s.includes('afast') || s.includes('licen')) {
    return 'suspenso';
  }
  return 'ativo';
}

export function normalizarRegimeEstagio(regimeRaw?: unknown): RegimeRemuneracaoEstagio {
  const s = normalizarTextoEstagio(String(regimeRaw ?? ''));
  if (!s) return 'remunerado';
  if (
    s.includes('nao') ||
    s.includes('obrigat') ||
    s.includes('volunt') ||
    s.includes('sem bolsa') ||
    s.includes('gratuito') ||
    s === 'nr'
  ) {
    return 'nao_remunerado';
  }
  return 'remunerado';
}

export function normalizarNivelEstagio(nivelRaw?: unknown, cursoRaw?: string): NivelEstagio {
  const s = normalizarTextoEstagio(String(nivelRaw ?? ''));
  if (s.includes('pos') || s.includes('especializ') || s.includes('mestr') || s.includes('doutor')) {
    return 'pos_graduacao';
  }
  if (s.includes('tecnic') || s.includes('profissionaliz')) {
    return 'tecnico';
  }
  if (s.includes('medio') || s.includes('2o grau') || s.includes('segundo grau') || s.includes('eja')) {
    return 'medio';
  }
  if (s.includes('super') || s.includes('gradu') || s.includes('bacharel') || s.includes('licenc')) {
    return 'superior';
  }
  // Inferência auxiliar pelo nome do curso quando nível veio em branco/genérico
  const c = normalizarTextoEstagio(cursoRaw);
  if (c) {
    if (c.includes('ensino medio') || c === 'medio' || c.includes('formacao de professores')) {
      return 'medio';
    }
    if (c.startsWith('tecnico') || c.includes('tec. em') || c.includes('tec em')) {
      return 'tecnico';
    }
    if (c.includes('pos-grad') || c.includes('pos grad')) {
      return 'pos_graduacao';
    }
  }
  return 'superior';
}

// =============================================================================
// 1. PADRONIZAÇÃO E INFERÊNCIA DE SECRETARIAS (PMRC — RIO CLARO/RJ)
// =============================================================================

interface RegraSecretaria {
  canonica: string;
  aliases: string[];
  keywordsSetor: RegExp[];
}

const REGRAS_SECRETARIAS_PMRC: RegraSecretaria[] = [
  {
    canonica: 'Saúde',
    aliases: [
      'saude',
      'sms',
      'secretaria de saude',
      'secretaria municipal de saude',
      'sec saude',
      'sec. de saude',
      'fundo municipal de saude',
      'fms',
    ],
    keywordsSetor: [
      /\besf\b/,
      /\bubs\b/,
      /\bcaps\b/,
      /\bpsf\b/,
      /\bsamu\b/,
      /\bupa\b/,
      /\bhospital\b/,
      /\bpoliclinic/,
      /\bposto de saude\b/,
      /\bunidade basica\b/,
      /\bunidade de saude\b/,
      /\bfarmacia\b/,
      /\bvigilancia\b/,
      /\bodonto/,
      /\bfisioterap/,
      /\benfermag/,
      /\blaboratorio\b/,
      /\bclinica\b/,
      /\bmaternidade\b/,
      /\bpronto\s*(?:socorro|atendimento)\b/,
      /\bsaude\b/,
      /\bzoonoses\b/,
      /\bregulacao\b/,
      /\bvacin/,
      /\bsms\b/,
    ],
  },
  {
    canonica: 'Educação',
    aliases: [
      'educacao',
      'sme',
      'secretaria de educacao',
      'secretaria municipal de educacao',
      'sec educacao',
      'sec. de educacao',
      'educacao e cultura',
    ],
    keywordsSetor: [
      /\bescola\b/,
      /\bcreche\b/,
      /\bcmei\b/,
      /\bciep\b/,
      /\be\.?\s*m\.?\b/,
      /\bensin[oa]\b/,
      /\bpedagog/,
      /\bmerenda\b/,
      /\baluno/,
      /\beducacao\b/,
      /\bmagisterio\b/,
      /\bbiblioteca escolar\b/,
      /\bsme\b/,
      /\bpre[\s-]*escola\b/,
      /\bjardim de infancia\b/,
    ],
  },
  {
    canonica: 'Assistência Social',
    aliases: [
      'assistencia social',
      'smas',
      'secretaria de assistencia social',
      'secretaria municipal de assistencia social',
      'acao social',
      'desenvolvimento social',
      'assistencia e desenvolvimento social',
      'direitos humanos',
    ],
    keywordsSetor: [
      /\bcras\b/,
      /\bcreas\b/,
      /\bconselho tutelar\b/,
      /\bcadastro unico\b/,
      /\bcadunico\b/,
      /\bbolsa familia\b/,
      /\bassistencia social\b/,
      /\bservico social\b/,
      /\bacao social\b/,
      /\bprotecao social\b/,
      /\bcentro de referencia\b/,
      /\bsmas\b/,
      /\babrigo\b/,
      /\bidoso\b/,
    ],
  },
  {
    canonica: 'Fazenda',
    aliases: [
      'fazenda',
      'smf',
      'secretaria de fazenda',
      'secretaria municipal de fazenda',
      'financas',
      'secretaria de financas',
      'tributacao',
    ],
    keywordsSetor: [
      /\btesouraria\b/,
      /\btribut/,
      /\barrecadacao\b/,
      /\biptu\b/,
      /\biss\b/,
      /\bdivida ativa\b/,
      /\bfiscalizacao tribut/,
      /\bcontabilidade\b/,
      /\bfazenda\b/,
      /\bfinancas\b/,
      /\bempenho\b/,
      /\bsmf\b/,
    ],
  },
  {
    canonica: 'Obras e Serviços Públicos',
    aliases: [
      'obras',
      'obras e servicos publicos',
      'secretaria de obras',
      'secretaria municipal de obras',
      'secretaria municipal de obras e servicos publicos',
      'infraestrutura',
      'servicos publicos',
      'smosp',
      'smop',
    ],
    keywordsSetor: [
      /\bobras\b/,
      /\bengenharia\b/,
      /\barquitetura\b/,
      /\btopografia\b/,
      /\bservicos publicos\b/,
      /\bmanutencao urbana\b/,
      /\bgaragem municipal\b/,
      /\boficina municipal\b/,
      /\bparque de maquinas\b/,
      /\broads?\b/,
      /\bstrada/,
    ],
  },
  {
    canonica: 'Meio Ambiente',
    aliases: [
      'meio ambiente',
      'smma',
      'secretaria de meio ambiente',
      'secretaria municipal de meio ambiente',
      'ambiente',
      'desenvolvimento sustentavel',
    ],
    keywordsSetor: [
      /\bmeio ambiente\b/,
      /\bambiental\b/,
      /\bparque ecolog/,
      /\bhorto\b/,
      /\breflorest/,
      /\bsaneamento\b/,
      /\bsmma\b/,
    ],
  },
  {
    canonica: 'Desenvolvimento Econômico, Cultura, Turismo, Eventos, Esporte e Lazer',
    aliases: [
      'desenvolvimento economico',
      'cultura',
      'turismo',
      'esporte',
      'esportes',
      'esporte e lazer',
      'cultura e turismo',
      'desenvolvimento economico cultura turismo eventos esporte e lazer',
      'secretaria de desenvolvimento economico',
      'secretaria municipal de desenvolvimento economico',
      'secretaria de cultura',
      'secretaria de esporte',
      'secretaria de turismo',
      'smde',
    ],
    keywordsSetor: [
      /\bcultura\b/,
      /\bturismo\b/,
      /\besporte/,
      /\blazer\b/,
      /\beventos\b/,
      /\bginasio\b/,
      /\bquadra\b/,
      /\bteatro\b/,
      /\bmuseu\b/,
      /\bdesenvolvimento economico\b/,
      /\bsala do empreendedor\b/,
      /\bsine\b/,
    ],
  },
  {
    canonica: 'Agricultura e Pecuária',
    aliases: [
      'agricultura',
      'agricultura e pecuaria',
      'secretaria de agricultura',
      'secretaria municipal de agricultura',
      'desenvolvimento rural',
      'smap',
    ],
    keywordsSetor: [/\bagricult/, /\bpecuari/, /\brural\b/, /\bveterinari/, /\bagronom/],
  },
  {
    canonica: 'Ordem Pública e Defesa Civil',
    aliases: [
      'ordem publica',
      'defesa civil',
      'seguranca publica',
      'guarda municipal',
      'ordem publica e defesa civil',
      'secretaria de ordem publica',
      'secretaria municipal de ordem publica',
      'smopdc',
    ],
    keywordsSetor: [/\bdefesa civil\b/, /\bguarda municipal\b/, /\bordem publica\b/, /\btransito\b/, /\bseguranca publica\b/],
  },
  {
    canonica: 'Procuradoria Geral do Município',
    aliases: [
      'procuradoria',
      'pgm',
      'procuradoria geral',
      'procuradoria geral do municipio',
      'procuradoria juridica',
    ],
    keywordsSetor: [/\bprocuradoria\b/, /\bpgm\b/, /\bjuridico\b/, /\bassessoria juridica\b/],
  },
  {
    canonica: 'Controladoria Geral do Município',
    aliases: [
      'controladoria',
      'cgm',
      'controladoria geral',
      'controladoria geral do municipio',
      'controle interno',
    ],
    keywordsSetor: [/\bcontroladoria\b/, /\bcgm\b/, /\bcontrole interno\b/, /\bouvidoria\b/],
  },
  {
    canonica: 'Gabinete do Prefeito',
    aliases: [
      'gabinete',
      'gabinete do prefeito',
      'chefia de gabinete',
      'governo',
      'secretaria de governo',
      'comunicacao',
      'ascom',
    ],
    keywordsSetor: [/\bgabinete\b/, /\bprefeito\b/, /\bascom\b/, /\bcomunicacao social\b/, /\bimprensa\b/],
  },
  {
    canonica: 'Planejamento',
    aliases: [
      'planejamento',
      'smpl',
      'secretaria de planejamento',
      'secretaria municipal de planejamento',
      'planejamento e gestao',
    ],
    keywordsSetor: [/\bplanejamento\b/, /\bconvenios\b/, /\bprojetos especiais\b/, /\borcamento\b/],
  },
  {
    canonica: 'IPRC (Previdência)',
    aliases: ['iprc', 'previdencia', 'instituto de previdencia', 'instituto de previdencia de rio claro'],
    keywordsSetor: [/\biprc\b/, /\bprevidencia\b/],
  },
  {
    canonica: 'Administração',
    aliases: [
      'administracao',
      'sma',
      'secretaria de administracao',
      'secretaria municipal de administracao',
      'sec administracao',
      'sec. de administracao',
      'recursos humanos',
      'drh',
      'rh',
      'departamento pessoal',
      'dp',
    ],
    keywordsSetor: [
      /\brh\b/,
      /\bdrh\b/,
      /\brecursos humanos\b/,
      /\bdepartamento pessoal\b/,
      /\bprotocolo\b/,
      /\bpatrimonio\b/,
      /\balmoxarifado\b/,
      /\blicitac/,
      /\bcompras\b/,
      /\btecnologia da informacao\b/,
      /\binformatica\b/,
      /\bcpd\b/,
      /\barquivo publico\b/,
      /\badministracao\b/,
      /\bsma\b/,
      /\bprefeitura sede\b/,
    ],
  },
];

export const SECRETARIAS_CANONICAS_PMRC: string[] = REGRAS_SECRETARIAS_PMRC.map((r) => r.canonica);

// Palavras que confirmam que um setor realmente pertence à Secretaria de Administração
const SETOR_EXPLICITAMENTE_ADMINISTRACAO =
  /\b(drh|rh|recursos humanos|departamento pessoal|dp|protocolo|patrimonio|almoxarifado|licitac|compras|informatica|cpd|ti|tecnologia da informacao|arquivo|administracao|sma|sesmt|medicina do trabalho|atendimento ao servidor|folha de pagamento|treinamento)\b/;

export function canonicalizarNomeSecretaria(raw?: string | null): string {
  const limpo = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!limpo) return '';

  // Remove prefixos comuns como "PMRC - " ou "(SMA)" no final para testar correspondência
  const norm = normalizarTextoEstagio(limpo)
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s*[-–/]\s*pmrc\b/g, '')
    .replace(/\bpmrc\s*[-–/]\s*/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!norm || norm === 'nao informada' || norm === 'sem secretaria' || norm === 'n/i' || norm === '-') {
    return '';
  }

  for (const regra of REGRAS_SECRETARIAS_PMRC) {
    if (regra.aliases.includes(norm)) {
      return regra.canonica;
    }
  }

  // Correspondência parcial para nomes longos como "Secretaria Municipal de Saúde - Rio Claro"
  for (const regra of REGRAS_SECRETARIAS_PMRC) {
    for (const alias of regra.aliases) {
      if (alias.length >= 5 && (norm === alias || norm.startsWith(`${alias} `) || norm.includes(`de ${alias}`))) {
        return regra.canonica;
      }
    }
  }

  // Mantém o nome original limpo caso seja uma secretaria/órgão específico não listado acima
  return limpo;
}

export function inferirSecretariaPorSetor(setorRaw?: string | null): string {
  const norm = normalizarTextoEstagio(setorRaw);
  if (!norm) return '';

  // Primeiro checa correspondência direta caso o campo setor contenha o nome da própria secretaria
  const direta = canonicalizarNomeSecretaria(setorRaw);
  if (direta && REGRAS_SECRETARIAS_PMRC.some((r) => r.canonica === direta)) {
    return direta;
  }

  for (const regra of REGRAS_SECRETARIAS_PMRC) {
    if (regra.canonica === 'Administração') continue;
    if (regra.keywordsSetor.some((rx) => rx.test(norm))) {
      return regra.canonica;
    }
  }

  if (SETOR_EXPLICITAMENTE_ADMINISTRACAO.test(norm)) {
    return 'Administração';
  }

  return '';
}

export interface ResolucaoSecretaria {
  secretariaEfetiva: string;
  secretariaOriginal: string;
  alterada: boolean;
  origem: 'cadastro' | 'padronizada' | 'inferida_setor' | 'inferida_tutor' | 'nao_informada';
  motivo?: string;
}

/**
 * Resolve a secretaria efetiva de um estagiário ou tutor:
 *  1) Padroniza siglas e variações ("Secretaria Municipal de Saúde" -> "Saúde", "SMA" -> "Administração")
 *  2) Detecta o bug legado do importador Access que gravou "Administração" como fallback:
 *     - Se o cadastro está vazio ou marcado como "Administração", mas o SETOR não é de Administração
 *       e aponta claramente para outra secretaria (ex.: ESF, Escola, CRAS, Hospital, Obras...), corrige!
 *     - Se ainda assim estiver vazio ou marcado como "Administração" sem setor de Administração,
 *       e o TUTOR vinculado pertence a outra secretaria conhecida, adota a secretaria do tutor!
 */
export function resolverSecretariaCanonica(params: {
  secretariaRaw?: string | null;
  setorRaw?: string | null;
  tutorSecretaria?: string | null;
  tutorSetor?: string | null;
}): ResolucaoSecretaria {
  const originalLimpa = String(params.secretariaRaw || '').replace(/\s+/g, ' ').trim();
  const canonDireta = canonicalizarNomeSecretaria(originalLimpa);
  const setorNorm = normalizarTextoEstagio(params.setorRaw);
  const setorEhAdm = Boolean(setorNorm && SETOR_EXPLICITAMENTE_ADMINISTRACAO.test(setorNorm));

  const inferidaSetor = inferirSecretariaPorSetor(params.setorRaw);
  const tutorSecCanon =
    canonicalizarNomeSecretaria(params.tutorSecretaria) ||
    inferirSecretariaPorSetor(params.tutorSetor);

  // Caso 1: Secretaria ausente -> tenta setor -> tenta tutor -> Não informada
  if (!canonDireta) {
    if (inferidaSetor) {
      return {
        secretariaEfetiva: inferidaSetor,
        secretariaOriginal: originalLimpa,
        alterada: true,
        origem: 'inferida_setor',
        motivo: `Secretaria vazia; inferida pelo setor "${params.setorRaw}".`,
      };
    }
    if (tutorSecCanon) {
      return {
        secretariaEfetiva: tutorSecCanon,
        secretariaOriginal: originalLimpa,
        alterada: true,
        origem: 'inferida_tutor',
        motivo: `Secretaria vazia; herdada do tutor (${tutorSecCanon}).`,
      };
    }
    return {
      secretariaEfetiva: 'Não informada',
      secretariaOriginal: originalLimpa,
      alterada: Boolean(originalLimpa),
      origem: 'nao_informada',
    };
  }

  // Caso 2: Possível falso "Administração" herdado do fallback antigo do importador Access
  if (canonDireta === 'Administração' && !setorEhAdm) {
    if (inferidaSetor && inferidaSetor !== 'Administração') {
      return {
        secretariaEfetiva: inferidaSetor,
        secretariaOriginal: originalLimpa,
        alterada: true,
        origem: 'inferida_setor',
        motivo: `Lotado como "Administração", mas o setor "${params.setorRaw}" pertence a ${inferidaSetor}.`,
      };
    }
    if (tutorSecCanon && tutorSecCanon !== 'Administração') {
      return {
        secretariaEfetiva: tutorSecCanon,
        secretariaOriginal: originalLimpa,
        alterada: true,
        origem: 'inferida_tutor',
        motivo: `Lotado como "Administração", mas o tutor vinculado pertence a ${tutorSecCanon}.`,
      };
    }
  }

  // Caso 3: Apenas padronização de grafia (ex.: "Secretaria Municipal de Saúde" -> "Saúde")
  const mudouGrafia = normalizarTextoEstagio(originalLimpa) !== normalizarTextoEstagio(canonDireta);
  return {
    secretariaEfetiva: canonDireta,
    secretariaOriginal: originalLimpa,
    alterada: mudouGrafia,
    origem: mudouGrafia ? 'padronizada' : 'cadastro',
    motivo: mudouGrafia ? `Padronizada de "${originalLimpa}" para "${canonDireta}".` : undefined,
  };
}

// =============================================================================
// 2. RESOLUÇÃO CANÔNICA TUTOR <-> ESTAGIÁRIO
// =============================================================================

const STOPWORDS_NOME = new Set(['de', 'da', 'do', 'dos', 'das', 'e']);

export function limparNomePessoaParaMatch(raw?: string | null): string {
  const s = normalizarTextoEstagio(raw)
    // remove conteúdo entre parênteses no final ou meio: ex. "Maria Silva (SMS)"
    .replace(/\([^)]*\)/g, ' ')
    // remove sufixos após separador que parecem secretaria/setor/cargo: "Maria Silva - Saúde"
    .replace(/\s*[-–|\/]\s*(saude|educacao|administracao|fazenda|obras|assistencia|sms|sme|sma|smas|smf|cras|creas|esf|ubs|drh|rh).*$/i, '')
    // remove títulos acadêmicos/profissionais iniciais
    .replace(/^(dr\.?|dra\.?|prof\.?|profa\.?|enf\.?|enfa\.?|eng\.?|tec\.?|sr\.?|sra\.?|arq\.?|adv\.?)\s+/i, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return s;
}

function extrairTokensSignificativos(nomeLimpo: string): string[] {
  return nomeLimpo
    .split(' ')
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOPWORDS_NOME.has(t));
}

function extrairCodigosLegado(valor?: string | null): string[] {
  const s = String(valor || '').trim();
  if (!s) return [];
  const partes = s
    .split(/[,;|/\s]+/)
    .map((p) => p.replace(/^0+/, '') || p)
    .map((p) => normalizarTextoEstagio(p))
    .filter(Boolean);
  return Array.from(new Set(partes));
}

export interface IndiceTutoresEstagio {
  tutoresNormalizados: TutorEstagio[];
  porId: Map<string, TutorEstagio>;
  /** Mapeia ID de tutor duplicado -> ID do tutor canônico principal */
  aliasDuplicadoParaCanonicoId: Map<string, string>;
  porNomeExato: Map<string, TutorEstagio>;
  porNomeLimpo: Map<string, TutorEstagio>;
  porCpf: Map<string, TutorEstagio>;
  porCodigoLegado: Map<string, TutorEstagio>;
  duplicadosDetectados: Array<{ canonico: TutorEstagio; duplicados: TutorEstagio[] }>;
}

function pontuacaoCompletudeTutor(t: TutorEstagio): number {
  let score = 0;
  if (normalizarBooleanPlanilha(t.ativo, true)) score += 10;
  if (t.cpf && t.cpf.replace(/\D/g, '').length >= 10) score += 5;
  if (t.matricula?.trim()) score += 3;
  if (t.cargo?.trim()) score += 2;
  if (t.formacao?.trim()) score += 2;
  if (t.registroConselho?.trim()) score += 2;
  if (t.email?.trim()) score += 2;
  if (t.telefone?.trim()) score += 2;
  if (t.codigoLegado?.trim()) score += 2;
  if (t.atividades1?.trim()) score += 2;
  if (t.secretaria?.trim() && canonicalizarNomeSecretaria(t.secretaria) !== 'Administração') score += 2;
  return score;
}

export function criarIndiceTutores(tutoresRaw: TutorEstagio[]): IndiceTutoresEstagio {
  const tutoresNormalizados: TutorEstagio[] = tutoresRaw.map((t) => {
    const ativoNorm = normalizarBooleanPlanilha(t.ativo, true);
    const secRes = resolverSecretariaCanonica({
      secretariaRaw: t.secretaria,
      setorRaw: t.setor,
    });
    return {
      ...t,
      nome: String(t.nome || '').replace(/\s+/g, ' ').trim(),
      secretaria: secRes.secretariaEfetiva,
      ativo: ativoNorm,
    };
  });

  // Agrupa possíveis duplicados (mesmo CPF ou mesmo nome limpo) para eleger um canônico
  const grupos = new Map<string, TutorEstagio[]>();
  for (const t of tutoresNormalizados) {
    const cpfDig = String(t.cpf || '').replace(/\D/g, '');
    const nomeLimpo = limparNomePessoaParaMatch(t.nome);
    const chave = cpfDig.length >= 10 ? `cpf:${cpfDig.padStart(11, '0')}` : `nome:${nomeLimpo || t.id}`;
    const arr = grupos.get(chave) || [];
    arr.push(t);
    grupos.set(chave, arr);
  }

  const porId = new Map<string, TutorEstagio>();
  const aliasDuplicadoParaCanonicoId = new Map<string, string>();
  const porNomeExato = new Map<string, TutorEstagio>();
  const porNomeLimpo = new Map<string, TutorEstagio>();
  const porCpf = new Map<string, TutorEstagio>();
  const porCodigoLegado = new Map<string, TutorEstagio>();
  const duplicadosDetectados: Array<{ canonico: TutorEstagio; duplicados: TutorEstagio[] }> = [];

  for (const t of tutoresNormalizados) {
    if (t.id) porId.set(t.id, t);
  }

  for (const lista of grupos.values()) {
    const ordenados = [...lista].sort((a, b) => pontuacaoCompletudeTutor(b) - pontuacaoCompletudeTutor(a));
    const canonico = ordenados[0];
    if (ordenados.length > 1) {
      duplicadosDetectados.push({ canonico, duplicados: ordenados.slice(1) });
    }
    for (const dup of ordenados) {
      if (dup.id && canonico.id) {
        aliasDuplicadoParaCanonicoId.set(dup.id, canonico.id);
      }
      const kExato = normalizarTextoEstagio(dup.nome);
      if (kExato && !porNomeExato.has(kExato)) porNomeExato.set(kExato, canonico);

      const kLimpo = limparNomePessoaParaMatch(dup.nome);
      if (kLimpo && !porNomeLimpo.has(kLimpo)) porNomeLimpo.set(kLimpo, canonico);

      const cpfDig = String(dup.cpf || '').replace(/\D/g, '');
      if (cpfDig.length >= 10) {
        const cpf11 = cpfDig.padStart(11, '0').slice(0, 11);
        if (!porCpf.has(cpf11)) porCpf.set(cpf11, canonico);
      }

      for (const cod of extrairCodigosLegado(dup.codigoLegado)) {
        if (cod && !porCodigoLegado.has(cod)) porCodigoLegado.set(cod, canonico);
      }
    }
  }

  return {
    tutoresNormalizados,
    porId,
    aliasDuplicadoParaCanonicoId,
    porNomeExato,
    porNomeLimpo,
    porCpf,
    porCodigoLegado,
    duplicadosDetectados,
  };
}

export interface VinculoTutorResolvido {
  tutor: TutorEstagio | null;
  tutorIdCanonico: string | null;
  nomeExibicao: string;
  chaveGrupo: string;
  metodo:
    | 'id_exato'
    | 'id_duplicado_consolidado'
    | 'codigo_legado'
    | 'nome_exato'
    | 'nome_limpo'
    | 'cpf'
    | 'tokens_inequivocos'
    | 'texto_avulso'
    | 'sem_tutor';
  precisaSincronizarVinculo: boolean;
}

export function resolverVinculoTutor(
  est: Pick<Estagiario, 'tutorId' | 'tutorNome'>,
  indice: IndiceTutoresEstagio
): VinculoTutorResolvido {
  const rawId = String(est.tutorId || '').trim();
  const rawNome = String(est.tutorNome || '').replace(/\s+/g, ' ').trim();

  // 1) Correspondência por tutorId direto (incluindo consolidação de duplicado)
  if (rawId && indice.porId.has(rawId)) {
    const canonId = indice.aliasDuplicadoParaCanonicoId.get(rawId) || rawId;
    const tutor = indice.porId.get(canonId) || indice.porId.get(rawId)!;
    const mudouId = Boolean(tutor.id && tutor.id !== rawId);
    const mudouNome = normalizarTextoEstagio(rawNome) !== normalizarTextoEstagio(tutor.nome);
    return {
      tutor,
      tutorIdCanonico: tutor.id || null,
      nomeExibicao: tutor.nome,
      chaveGrupo: tutor.id || `nome:${limparNomePessoaParaMatch(tutor.nome)}`,
      metodo: mudouId ? 'id_duplicado_consolidado' : 'id_exato',
      precisaSincronizarVinculo: mudouId || mudouNome,
    };
  }

  // 2) Correspondência por código legado (ex.: tutorId = "12" ou "tut_12" ou tutorNome = "12")
  const candidatosCodigo: string[] = [];
  if (rawId) {
    candidatosCodigo.push(...extrairCodigosLegado(rawId.replace(/^tut_/i, '')));
  }
  if (rawNome && /^\d{1,6}$/.test(rawNome)) {
    candidatosCodigo.push(...extrairCodigosLegado(rawNome));
  }
  for (const cod of candidatosCodigo) {
    const tutor = indice.porCodigoLegado.get(cod);
    if (tutor) {
      return {
        tutor,
        tutorIdCanonico: tutor.id || null,
        nomeExibicao: tutor.nome,
        chaveGrupo: tutor.id || `nome:${limparNomePessoaParaMatch(tutor.nome)}`,
        metodo: 'codigo_legado',
        precisaSincronizarVinculo: true,
      };
    }
  }

  // 3) Correspondência por nome exato normalizado
  const nomeExatoNorm = normalizarTextoEstagio(rawNome);
  if (nomeExatoNorm) {
    const tutorExato = indice.porNomeExato.get(nomeExatoNorm);
    if (tutorExato) {
      return {
        tutor: tutorExato,
        tutorIdCanonico: tutorExato.id || null,
        nomeExibicao: tutorExato.nome,
        chaveGrupo: tutorExato.id || `nome:${limparNomePessoaParaMatch(tutorExato.nome)}`,
        metodo: 'nome_exato',
        precisaSincronizarVinculo: rawId !== (tutorExato.id || ''),
      };
    }
  }

  // 4) Correspondência por nome limpo (sem títulos Dr./Dra./Prof. nem parênteses/secretaria)
  const nomeLimpo = limparNomePessoaParaMatch(rawNome);
  if (nomeLimpo) {
    const tutorLimpo = indice.porNomeLimpo.get(nomeLimpo);
    if (tutorLimpo) {
      return {
        tutor: tutorLimpo,
        tutorIdCanonico: tutorLimpo.id || null,
        nomeExibicao: tutorLimpo.nome,
        chaveGrupo: tutorLimpo.id || `nome:${limparNomePessoaParaMatch(tutorLimpo.nome)}`,
        metodo: 'nome_limpo',
        precisaSincronizarVinculo: true,
      };
    }
  }

  // 5) Correspondência por CPF caso o campo tutorNome ou tutorId contenha um CPF
  const cpfMatch = `${rawId} ${rawNome}`.replace(/\D/g, '');
  if (cpfMatch.length === 11) {
    const tutorCpf = indice.porCpf.get(cpfMatch);
    if (tutorCpf) {
      return {
        tutor: tutorCpf,
        tutorIdCanonico: tutorCpf.id || null,
        nomeExibicao: tutorCpf.nome,
        chaveGrupo: tutorCpf.id || `nome:${limparNomePessoaParaMatch(tutorCpf.nome)}`,
        metodo: 'cpf',
        precisaSincronizarVinculo: true,
      };
    }
  }

  // 6) Correspondência inequívoca por tokens (ex.: "Maria Silva" <-> "Maria Aparecida da Silva")
  // Exige ao menos 2 tokens significativos e exatamente 1 tutor compatível (zero ambiguidade)
  const tokensEst = extrairTokensSignificativos(nomeLimpo);
  if (tokensEst.length >= 2) {
    const candidatos = new Map<string, TutorEstagio>();
    for (const [kTutor, tutor] of indice.porNomeLimpo.entries()) {
      const tokensTut = extrairTokensSignificativos(kTutor);
      if (tokensTut.length < 2) continue;
      // Primeiro nome precisa coincidir
      if (tokensEst[0] !== tokensTut[0]) continue;
      const menor = tokensEst.length <= tokensTut.length ? tokensEst : tokensTut;
      const maiorSet = new Set(tokensEst.length <= tokensTut.length ? tokensTut : tokensEst);
      const todosContidos = menor.every((tk) => maiorSet.has(tk));
      if (todosContidos) {
        candidatos.set(tutor.id || kTutor, tutor);
      }
    }
    if (candidatos.size === 1) {
      const tutorUnico = Array.from(candidatos.values())[0];
      return {
        tutor: tutorUnico,
        tutorIdCanonico: tutorUnico.id || null,
        nomeExibicao: tutorUnico.nome,
        chaveGrupo: tutorUnico.id || `nome:${limparNomePessoaParaMatch(tutorUnico.nome)}`,
        metodo: 'tokens_inequivocos',
        precisaSincronizarVinculo: true,
      };
    }
  }

  // 7) Texto avulso (nome digitado que ainda não existe na tabela de Tutores)
  if (rawNome) {
    return {
      tutor: null,
      tutorIdCanonico: null,
      nomeExibicao: rawNome,
      chaveGrupo: `nome:${nomeLimpo || nomeExatoNorm}`,
      metodo: 'texto_avulso',
      precisaSincronizarVinculo: false,
    };
  }

  return {
    tutor: null,
    tutorIdCanonico: null,
    nomeExibicao: 'Supervisor não vinculado',
    chaveGrupo: '__sem_supervisor__',
    metodo: 'sem_tutor',
    precisaSincronizarVinculo: false,
  };
}

// =============================================================================
// 3. RECONCILIAÇÃO COMPLETA DA BASE DE ESTÁGIOS + AUDITORIA DE DIVERGÊNCIAS
// =============================================================================

export interface DivergenciaEstagioItem {
  estagiarioId: string;
  nome: string;
  tipo:
    | 'secretaria_falsa_adm'
    | 'secretaria_padronizacao'
    | 'vinculo_tutor_quebrado'
    | 'teto_24m_divergente'
    | 'status_ou_regime_formato'
    | 'regime_diverge_contrato'
    | 'contrato_vencido_em_ativo';
  severidade: 'alta' | 'media' | 'info';
  descricao: string;
  antes: string;
  depois: string;
  corrigivelEmLote: boolean;
}

export interface PatchEstagiarioSaneamento {
  id: string;
  nome: string;
  campos: Partial<
    Pick<
      Estagiario,
      'secretaria' | 'tutorId' | 'tutorNome' | 'status' | 'tipoRemuneracao' | 'nivel' | 'mesesAcumuladosCnpj'
    >
  >;
  motivos: string[];
}

export interface PatchTutorSaneamento {
  id: string;
  nome: string;
  campos: Partial<Pick<TutorEstagio, 'secretaria' | 'ativo'>>;
  motivos: string[];
}

export interface PatchContratoSaneamento {
  id: string;
  estagiarioId: string;
  campos: Partial<Pick<ContratoEstagio, 'prazoMeses' | 'ativo' | 'regime'>>;
  motivos: string[];
}

export interface ResultadoReconciliacaoEstagios {
  estagiarios: Estagiario[];
  tutores: TutorEstagio[];
  contratos: ContratoEstagio[];
  indiceTutores: IndiceTutoresEstagio;
  contratosPorEstagiario: Map<string, ContratoEstagio[]>;
  contratoAtivoPorEstagiario: Map<string, ContratoEstagio>;
  estagiariosPorTutorId: Map<string, Estagiario[]>;
  vinculoPorEstagiarioId: Map<string, VinculoTutorResolvido>;
  divergencias: DivergenciaEstagioItem[];
  patchesEstagiarios: PatchEstagiarioSaneamento[];
  patchesTutores: PatchTutorSaneamento[];
  patchesContratos: PatchContratoSaneamento[];
  resumoAuditoria: {
    secretariasFalsaAdm: number;
    secretariasPadronizaveis: number;
    vinculosTutorCorrigiveis: number;
    teto24mDivergentes: number;
    contratosPrazoDivergente: number;
    statusOuRegimeInconsistente: number;
    contratosVencidosEmAtivos: number;
    tutoresDuplicados: number;
    tutoresSecretariaCorrigivel: number;
    totalCorrecoesEmLote: number;
  };
}

function contratoEstaVencido(c: ContratoEstagio): boolean {
  if (!c.dataFinal || !/^\d{4}-\d{2}-\d{2}$/.test(c.dataFinal)) return false;
  const hoje = new Date().toISOString().slice(0, 10);
  return c.dataFinal < hoje;
}

/**
 * Reconcilia estagiários, tutores e contratos em uma visão canônica consistente,
 * sem mutar os arrays originais e produzindo exatamente os patches necessários
 * para gravar o saneamento na Planilha Google.
 */
export function reconciliarBaseEstagios(params: {
  estagiariosRaw: Estagiario[];
  tutoresRaw: TutorEstagio[];
  contratosRaw: ContratoEstagio[];
  tetoMesesCnpj?: number;
}): ResultadoReconciliacaoEstagios {
  const { estagiariosRaw, tutoresRaw, contratosRaw } = params;
  const _teto = params.tetoMesesCnpj ?? PARAMETROS_ESTAGIO_PADRAO.tetoMesesCnpj;
  void _teto;

  const indiceTutores = criarIndiceTutores(tutoresRaw);
  const patchesTutores: PatchTutorSaneamento[] = [];
  let tutoresSecretariaCorrigivel = 0;

  // Avalia patches de Tutores
  for (let i = 0; i < tutoresRaw.length; i++) {
    const raw = tutoresRaw[i];
    const norm = indiceTutores.tutoresNormalizados[i];
    if (!raw.id) continue;
    const campos: PatchTutorSaneamento['campos'] = {};
    const motivos: string[] = [];

    const secOrig = String(raw.secretaria || '').replace(/\s+/g, ' ').trim();
    if (norm.secretaria && norm.secretaria !== secOrig) {
      campos.secretaria = norm.secretaria;
      motivos.push(`Secretaria: "${secOrig || 'vazia'}" → "${norm.secretaria}"`);
      tutoresSecretariaCorrigivel++;
    }
    if (typeof raw.ativo !== 'boolean') {
      campos.ativo = norm.ativo;
      motivos.push(`Ativo normalizado para ${norm.ativo ? 'SIM' : 'NÃO'}`);
    }
    if (Object.keys(campos).length > 0) {
      patchesTutores.push({ id: raw.id, nome: norm.nome, campos, motivos });
    }
  }

  // Normaliza Contratos
  const contratos: ContratoEstagio[] = [];
  const contratosPorEstagiario = new Map<string, ContratoEstagio[]>();
  const patchesContratos: PatchContratoSaneamento[] = [];
  let contratosPrazoDivergente = 0;

  for (const c of contratosRaw) {
    const ativoNorm = normalizarBooleanPlanilha(c.ativo, true);
    const regimeNorm = normalizarRegimeEstagio(c.regime);
    const prazoEfetivo = calcularPrazoEfetivoContrato(c);
    const rec: ContratoEstagio = {
      ...c,
      ativo: ativoNorm,
      regime: regimeNorm,
      prazoMeses: prazoEfetivo,
    };
    contratos.push(rec);

    if (c.estagiarioId) {
      const arr = contratosPorEstagiario.get(c.estagiarioId) || [];
      arr.push(rec);
      contratosPorEstagiario.set(c.estagiarioId, arr);
    }

    if (c.id) {
      const campos: PatchContratoSaneamento['campos'] = {};
      const motivos: string[] = [];
      if (Math.abs((Number(c.prazoMeses) || 0) - prazoEfetivo) >= 0.01) {
        campos.prazoMeses = prazoEfetivo;
        motivos.push(`Prazo: ${Number(c.prazoMeses || 0)}m → ${prazoEfetivo}m`);
        contratosPrazoDivergente++;
      }
      if (typeof c.ativo !== 'boolean') {
        campos.ativo = ativoNorm;
        motivos.push('Campo ativo normalizado');
      }
      if (String(c.regime || '') !== regimeNorm) {
        campos.regime = regimeNorm;
        motivos.push(`Regime contrato: "${c.regime || 'vazio'}" → "${regimeNorm}"`);
      }
      if (Object.keys(campos).length > 0) {
        patchesContratos.push({
          id: c.id,
          estagiarioId: c.estagiarioId,
          campos,
          motivos,
        });
      }
    }
  }

  // Ordena contratos de cada estagiário (ativo + mais recente primeiro) e elege contratoAtivo
  const contratoAtivoPorEstagiario = new Map<string, ContratoEstagio>();
  for (const [estId, lista] of contratosPorEstagiario.entries()) {
    lista.sort((a, b) => (b.dataFinal || '').localeCompare(a.dataFinal || ''));
    const ativo = lista.find((c) => c.ativo) || lista[0];
    if (ativo) contratoAtivoPorEstagiario.set(estId, ativo);
  }

  // Reconcilia Estagiários
  const estagiarios: Estagiario[] = [];
  const vinculoPorEstagiarioId = new Map<string, VinculoTutorResolvido>();
  const estagiariosPorTutorId = new Map<string, Estagiario[]>();
  for (const t of indiceTutores.tutoresNormalizados) {
    if (t.id) estagiariosPorTutorId.set(t.id, []);
  }

  const divergencias: DivergenciaEstagioItem[] = [];
  const patchesEstagiarios: PatchEstagiarioSaneamento[] = [];

  let secretariasFalsaAdm = 0;
  let secretariasPadronizaveis = 0;
  let vinculosTutorCorrigiveis = 0;
  let teto24mDivergentes = 0;
  let statusOuRegimeInconsistente = 0;
  let contratosVencidosEmAtivos = 0;

  for (const raw of estagiariosRaw) {
    const statusNorm = normalizarStatusEstagiario(raw.status);
    const regimeNorm = normalizarRegimeEstagio(raw.tipoRemuneracao);
    const nivelNorm = normalizarNivelEstagio(raw.nivel, raw.curso);
    const pcdNorm = normalizarBooleanPlanilha(raw.pcd, false);
    const ctrs = raw.id ? contratosPorEstagiario.get(raw.id) || [] : [];
    const contratoPrincipal = raw.id ? contratoAtivoPorEstagiario.get(raw.id) : undefined;

    const mesesCalc =
      ctrs.length > 0
        ? calcularMesesAcumuladosContratos(ctrs, Number(raw.mesesAcumuladosCnpj) || 0)
        : Math.max(0, Number(raw.mesesAcumuladosCnpj) || 0);

    // Resolve Tutor ANTES da Secretaria, para poder herdar a secretaria real do tutor caso estagiário tenha fallback "Administração"
    const vinculo = resolverVinculoTutor(raw, indiceTutores);

    const secRes = resolverSecretariaCanonica({
      secretariaRaw: raw.secretaria,
      setorRaw: raw.setor,
      tutorSecretaria: vinculo.tutor?.secretaria,
      tutorSetor: vinculo.tutor?.setor,
    });

    const tutorIdFinal = vinculo.tutorIdCanonico || (raw.tutorId?.trim() || undefined);
    const tutorNomeFinal =
      vinculo.tutor?.nome || (raw.tutorNome ? String(raw.tutorNome).replace(/\s+/g, ' ').trim() : undefined);

    const rec: Estagiario = {
      ...raw,
      nome: String(raw.nome || '').replace(/\s+/g, ' ').trim(),
      status: statusNorm,
      tipoRemuneracao: regimeNorm,
      nivel: nivelNorm,
      pcd: pcdNorm,
      secretaria: secRes.secretariaEfetiva,
      tutorId: tutorIdFinal,
      tutorNome: tutorNomeFinal,
      mesesAcumuladosCnpj: mesesCalc,
    };

    estagiarios.push(rec);

    if (rec.id) {
      vinculoPorEstagiarioId.set(rec.id, vinculo);
    }
    if (vinculo.tutorIdCanonico) {
      const listaTut = estagiariosPorTutorId.get(vinculo.tutorIdCanonico) || [];
      listaTut.push(rec);
      estagiariosPorTutorId.set(vinculo.tutorIdCanonico, listaTut);
    }

    // Coleta auditoria + patch para saneamento em lote
    const camposPatch: PatchEstagiarioSaneamento['campos'] = {};
    const motivosPatch: string[] = [];

    if (secRes.alterada && secRes.secretariaEfetiva !== 'Não informada') {
      const ehFalsaAdm =
        (secRes.origem === 'inferida_setor' || secRes.origem === 'inferida_tutor') &&
        (canonicalizarNomeSecretaria(raw.secretaria) === 'Administração' || !raw.secretaria?.trim());

      camposPatch.secretaria = secRes.secretariaEfetiva;
      motivosPatch.push(
        `Secretaria: "${raw.secretaria || 'vazia'}" → "${secRes.secretariaEfetiva}"`
      );

      if (ehFalsaAdm) {
        secretariasFalsaAdm++;
        divergencias.push({
          estagiarioId: rec.id || '',
          nome: rec.nome,
          tipo: 'secretaria_falsa_adm',
          severidade: 'alta',
          descricao: secRes.motivo || 'Lotado em Administração por fallback legado.',
          antes: raw.secretaria || '(vazia)',
          depois: secRes.secretariaEfetiva,
          corrigivelEmLote: Boolean(rec.id),
        });
      } else {
        secretariasPadronizaveis++;
        divergencias.push({
          estagiarioId: rec.id || '',
          nome: rec.nome,
          tipo: 'secretaria_padronizacao',
          severidade: 'info',
          descricao: secRes.motivo || 'Padronização de grafia da Secretaria.',
          antes: raw.secretaria || '(vazia)',
          depois: secRes.secretariaEfetiva,
          corrigivelEmLote: Boolean(rec.id),
        });
      }
    }

    if (vinculo.tutor && vinculo.precisaSincronizarVinculo) {
      camposPatch.tutorId = vinculo.tutor.id;
      camposPatch.tutorNome = vinculo.tutor.nome;
      motivosPatch.push(`Tutor vinculado: ${vinculo.tutor.nome} (${vinculo.metodo})`);
      vinculosTutorCorrigiveis++;
      divergencias.push({
        estagiarioId: rec.id || '',
        nome: rec.nome,
        tipo: 'vinculo_tutor_quebrado',
        severidade: 'alta',
        descricao:
          vinculo.metodo === 'id_duplicado_consolidado'
            ? 'Estagiário apontava para um registro duplicado do tutor.'
            : 'Estagiário tinha tutor só em texto/código legado sem tutorId válido.',
        antes: `${raw.tutorNome || raw.tutorId || '(sem vínculo)'}`,
        depois: `${vinculo.tutor.nome}`,
        corrigivelEmLote: Boolean(rec.id),
      });
    }

    if (ctrs.length > 0 && Math.abs((Number(raw.mesesAcumuladosCnpj) || 0) - mesesCalc) >= 0.01) {
      camposPatch.mesesAcumuladosCnpj = mesesCalc;
      motivosPatch.push(`Teto 24M: ${Number(raw.mesesAcumuladosCnpj || 0)}m → ${mesesCalc}m`);
      teto24mDivergentes++;
      divergencias.push({
        estagiarioId: rec.id || '',
        nome: rec.nome,
        tipo: 'teto_24m_divergente',
        severidade: 'media',
        descricao: `Soma dos ${ctrs.length} contrato(s) anotados diverge do campo mesesAcumuladosCnpj.`,
        antes: `${Number(raw.mesesAcumuladosCnpj || 0).toFixed(1)}m`,
        depois: `${mesesCalc.toFixed(1)}m`,
        corrigivelEmLote: Boolean(rec.id),
      });
    }

    if (String(raw.status || '') !== statusNorm) {
      camposPatch.status = statusNorm;
      motivosPatch.push(`Status: "${raw.status || 'vazio'}" → "${statusNorm}"`);
      statusOuRegimeInconsistente++;
      divergencias.push({
        estagiarioId: rec.id || '',
        nome: rec.nome,
        tipo: 'status_ou_regime_formato',
        severidade: 'media',
        descricao: 'Status gravado fora do padrão canônico (causava exclusão em filtros e relatórios).',
        antes: String(raw.status || '(vazio)'),
        depois: statusNorm,
        corrigivelEmLote: Boolean(rec.id),
      });
    }

    if (String(raw.tipoRemuneracao || '') !== regimeNorm) {
      camposPatch.tipoRemuneracao = regimeNorm;
      motivosPatch.push(`Regime: "${raw.tipoRemuneracao || 'vazio'}" → "${regimeNorm}"`);
      statusOuRegimeInconsistente++;
    }

    // Divergência informativa entre regime do cadastro e regime do contrato ativo
    if (contratoPrincipal && contratoPrincipal.ativo && contratoPrincipal.regime !== regimeNorm) {
      divergencias.push({
        estagiarioId: rec.id || '',
        nome: rec.nome,
        tipo: 'regime_diverge_contrato',
        severidade: 'media',
        descricao: `Cadastro está como "${regimeNorm === 'remunerado' ? 'Remunerado' : 'Obrigatório'}", mas o contrato ativo (${contratoPrincipal.numeroContrato}) está como "${contratoPrincipal.regime === 'remunerado' ? 'Remunerado' : 'Obrigatório'}".`,
        antes: regimeNorm,
        depois: contratoPrincipal.regime,
        corrigivelEmLote: false,
      });
    }

    // Alerta informativo: estagiário ativo cujo contrato mais recente já venceu
    if (statusNorm === 'ativo' && contratoPrincipal && contratoEstaVencido(contratoPrincipal)) {
      contratosVencidosEmAtivos++;
      divergencias.push({
        estagiarioId: rec.id || '',
        nome: rec.nome,
        tipo: 'contrato_vencido_em_ativo',
        severidade: 'media',
        descricao: `Estagiário está Ativo, mas o contrato ${contratoPrincipal.numeroContrato || 'atual'} venceu em ${contratoPrincipal.dataFinal}.`,
        antes: `Ativo (fim ${contratoPrincipal.dataFinal})`,
        depois: 'Renovar TCE ou marcar Desligado',
        corrigivelEmLote: false,
      });
    }

    if (rec.id && Object.keys(camposPatch).length > 0) {
      patchesEstagiarios.push({
        id: rec.id,
        nome: rec.nome,
        campos: camposPatch,
        motivos: motivosPatch,
      });
    }
  }

  // Ordena listas de estagiários por tutor (ativos primeiro, depois alfabético)
  for (const lista of estagiariosPorTutorId.values()) {
    lista.sort((a, b) => {
      if (a.status === 'ativo' && b.status !== 'ativo') return -1;
      if (a.status !== 'ativo' && b.status === 'ativo') return 1;
      return a.nome.localeCompare(b.nome, 'pt-BR');
    });
  }

  const totalCorrecoesEmLote =
    patchesEstagiarios.length + patchesTutores.length + patchesContratos.length;

  return {
    estagiarios,
    tutores: indiceTutores.tutoresNormalizados,
    contratos,
    indiceTutores,
    contratosPorEstagiario,
    contratoAtivoPorEstagiario,
    estagiariosPorTutorId,
    vinculoPorEstagiarioId,
    divergencias,
    patchesEstagiarios,
    patchesTutores,
    patchesContratos,
    resumoAuditoria: {
      secretariasFalsaAdm,
      secretariasPadronizaveis,
      vinculosTutorCorrigiveis,
      teto24mDivergentes,
      contratosPrazoDivergente,
      statusOuRegimeInconsistente,
      contratosVencidosEmAtivos,
      tutoresDuplicados: indiceTutores.duplicadosDetectados.length,
      tutoresSecretariaCorrigivel,
      totalCorrecoesEmLote,
    },
  };
}
