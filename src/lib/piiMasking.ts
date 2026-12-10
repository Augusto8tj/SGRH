// =============================================================================
// ESCUDO LGPD REVERSÍVEL (LEI Nº 13.709/2018) — FRONTEND E BACKEND
// Mascaramento de 11 categorias de dados pessoais + detector de gatilhos sensíveis
// =============================================================================

export type CategoriaPiiLgpd =
  | 'CPF'
  | 'CNPJ'
  | 'EMAIL'
  | 'TELEFONE'
  | 'RG'
  | 'CNS_SUS'
  | 'PIS_PASEP_NIS'
  | 'DADOS_BANCARIOS'
  | 'ENDERECO'
  | 'CEP'
  | 'SIGILOSO_MANUAL';

export type NivelRiscoLgpd = 'BAIXO' | 'MEDIO' | 'ALTO';

export interface AlertaSensivelLgpd {
  codigo:
    | 'SAUDE_CID'
    | 'CONTRACHEQUE_FISCAL'
    | 'PAD_SINDICANCIA'
    | 'SEGREDO_JUSTICA'
    | 'MENORES_ECA';
  titulo: string;
  fundamentacao: string;
  descricao: string;
  nivel: 'ALTO' | 'MEDIO';
}

export interface ResultadoSensibilidadeLgpd {
  risco: NivelRiscoLgpd;
  bloquearNuvem: boolean;
  alertas: AlertaSensivelLgpd[];
}

export interface ResultadoMascaraReversivel {
  masked: string;
  restore: (aiResponse: string) => string;
  count: number;
  categories: CategoriaPiiLgpd[];
  tokens: Array<{ token: string; category: CategoriaPiiLgpd }>;
}

export interface ResultadoAnaliseLgpd extends ResultadoMascaraReversivel {
  sensibilidade: ResultadoSensibilidadeLgpd;
  bloqueado: boolean;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Detecta gatilhos de dados sensíveis de RH que exigem bloqueio ou cautela reforçada
 * antes de qualquer envio a modelos de IA externos.
 */
export function detectSensitiveTriggersLGPD(text: string): ResultadoSensibilidadeLgpd {
  if (!text || !text.trim()) {
    return { risco: 'BAIXO', bloquearNuvem: false, alertas: [] };
  }

  const norm = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  const alertas: AlertaSensivelLgpd[] = [];

  // 1. Laudos médicos / CID / Licença saúde (LGPD art. 5º, II)
  const temSaudeEspecifica =
    /\b(?:cid[\s:-]*[a-z]\d{2}(?:\.\d)?|laudo\s+medic[oa]|atestado\s+medic[oa]|pericia\s+medica|junta\s+medica|diagnostico\s+clinico|prontuario\s+medic[oa]|exame\s+toxicologic[oa]|doenca\s+grave|licenca\s+para\s+tratamento\s+de\s+saude)\b/i.test(
      norm
    );
  const temPerguntaGenericaSaude =
    /^(?:como|onde|qual|quais|posso|o\s+que)\b/i.test(norm.trim()) &&
    !/\bcid[\s:-]*[a-z]\d{2}\b/i.test(norm) &&
    text.length < 180;

  if (temSaudeEspecifica && !temPerguntaGenericaSaude) {
    alertas.push({
      codigo: 'SAUDE_CID',
      titulo: 'Dados de Saúde / Laudo Médico / CID',
      fundamentacao: 'LGPD art. 5º, II e art. 11',
      descricao:
        'Detectada referência a laudo médico, CID, perícia ou dado clínico sensível. Não envie informações médicas de servidores à IA em nuvem.',
      nivel: 'ALTO',
    });
  }

  // 2. Contracheque / holerite / sigilo bancário-fiscal
  const temFinanceiroSensivel =
    /\b(?:contracheque|holerite|folha\s+de\s+pagamento\s+individual|declaracao\s+de\s+imposto\s+de\s+renda|irpf|sigilo\s+bancario|sigilo\s+fiscal|extrato\s+bancario|pensao\s+alimenticia\s+descontada|margem\s+consignavel\s+de)\b/i.test(
      norm
    ) &&
    (/\b(?:r\$\s*\d|salario\s+bruto|liquido\s*:|desconto\s+de\s+r\$|agencia|conta\s+corrente|cpf)\b/i.test(
      norm
    ) ||
      text.length > 220);

  if (temFinanceiroSensivel) {
    alertas.push({
      codigo: 'CONTRACHEQUE_FISCAL',
      titulo: 'Contracheque / Sigilo Bancário ou Fiscal',
      fundamentacao: 'LC nº 105/2001 e LGPD art. 7º',
      descricao:
        'Detectados dados financeiros individuais (contracheque, holerite, IRPF ou sigilo bancário). Remova valores e dados bancários antes de enviar.',
      nivel: 'ALTO',
    });
  }

  // 3. PAD / Sindicância disciplinar
  const temPadSensivel =
    /\b(?:processo\s+administrativo\s+disciplinar|sindicancia\s+disciplinar|comissao\s+processante|portaria\s+de\s+pad|indiciado\s+no\s+pad|penalidade\s+disciplinar\s+aplicada\s+a)\b/i.test(
      norm
    ) && !/^(?:como|onde|qual|o\s+que)\b/i.test(norm.trim());

  if (temPadSensivel) {
    alertas.push({
      codigo: 'PAD_SINDICANCIA',
      titulo: 'PAD / Sindicância Disciplinar',
      fundamentacao: 'Estatuto dos Servidores e LAI art. 31',
      descricao:
        'Detectado conteúdo de Processo Administrativo Disciplinar ou Sindicância com possível identificação de servidor. Trate exclusivamente nos autos sigilosos.',
      nivel: 'ALTO',
    });
  }

  // 4. Segredo de Justiça (CPC art. 189)
  const temSegredoJustica =
    /\b(?:segredo\s+de\s+justica|tramita\s+em\s+sigilo\s+judicial|autos\s+sob\s+segredo|art\.?\s*189\s+do\s+cpc)\b/i.test(
      norm
    );

  if (temSegredoJustica) {
    alertas.push({
      codigo: 'SEGREDO_JUSTICA',
      titulo: 'Segredo de Justiça',
      fundamentacao: 'CPC art. 189 e LGPD art. 4º',
      descricao:
        'Conteúdo marcado como Segredo de Justiça não pode ser submetido a provedores externos de IA.',
      nivel: 'ALTO',
    });
  }

  // 5. Menores / Dependentes (ECA / LGPD art. 14)
  const temMenorSensivel =
    /\b(?:filh[oa]\s+menor|dependente\s+menor|crianca\s+de\s+\d+\s+anos|adolescente\s+de\s+\d+\s+anos|certidao\s+de\s+nascimento\s+d[eo]\s+menor|guarda\s+de\s+menor)\b/i.test(
      norm
    );

  if (temMenorSensivel) {
    alertas.push({
      codigo: 'MENORES_ECA',
      titulo: 'Dados de Crianças ou Adolescentes',
      fundamentacao: 'ECA (Lei nº 8.069/1990) e LGPD art. 14',
      descricao:
        'Detectada referência a menor de idade ou dependente infantil. Remova dados identificáveis de crianças e adolescentes antes de consultar a IA.',
      nivel: 'ALTO',
    });
  }

  const temAlto = alertas.some((a) => a.nivel === 'ALTO');
  const risco: NivelRiscoLgpd = temAlto ? 'ALTO' : alertas.length > 0 ? 'MEDIO' : 'BAIXO';

  return {
    risco,
    bloquearNuvem: temAlto,
    alertas,
  };
}

/**
 * Mascaramento reversível das 11 categorias LGPD antes do envio à IA externa.
 * Permite restaurar localmente na resposta apenas os tokens seguros via `restore()`.
 */
export function maskPIIReversible(
  text: string,
  termosSigilososManuais: string[] = []
): ResultadoMascaraReversivel {
  if (!text) {
    return {
      masked: '',
      restore: (s: string) => s,
      count: 0,
      categories: [],
      tokens: [],
    };
  }

  let masked = text;
  const tokenToOriginal = new Map<string, string>();
  const originalToToken = new Map<string, string>();
  const categoryCounters: Record<CategoriaPiiLgpd, number> = {
    CPF: 0,
    CNPJ: 0,
    EMAIL: 0,
    TELEFONE: 0,
    RG: 0,
    CNS_SUS: 0,
    PIS_PASEP_NIS: 0,
    DADOS_BANCARIOS: 0,
    ENDERECO: 0,
    CEP: 0,
    SIGILOSO_MANUAL: 0,
  };
  const categoriesSet = new Set<CategoriaPiiLgpd>();
  const tokens: Array<{ token: string; category: CategoriaPiiLgpd }> = [];

  function registerReplacement(original: string, category: CategoriaPiiLgpd): string {
    const trimmed = original.trim();
    if (!trimmed) return original;
    const key = `${category}::${trimmed.toLowerCase()}`;
    const existing = originalToToken.get(key);
    if (existing) return existing;

    categoryCounters[category] += 1;
    const token = `[${category}_${categoryCounters[category]}]`;
    originalToToken.set(key, token);
    tokenToOriginal.set(token, original);
    categoriesSet.add(category);
    tokens.push({ token, category });
    return token;
  }

  function applyRegex(regex: RegExp, category: CategoriaPiiLgpd) {
    masked = masked.replace(regex, (match) => {
      // Evita re-mascarar tokens já criados
      if (/^\[[A-Z_]+_\d+\]$/.test(match)) return match;
      return registerReplacement(match, category);
    });
  }

  // 11. Termos sigilosos manuais (aplicar primeiro para prioridade máxima)
  const termosLimpos = termosSigilososManuais
    .map((t) => t.trim())
    .filter((t) => t.length >= 2)
    .sort((a, b) => b.length - a.length)
    .slice(0, 25);

  for (const termo of termosLimpos) {
    applyRegex(new RegExp(escapeRegExp(termo), 'gi'), 'SIGILOSO_MANUAL');
  }

  // 2. CNPJ (antes de CPF e números soltos para não fragmentar 14 dígitos)
  applyRegex(/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g, 'CNPJ');
  applyRegex(/\bCNPJ\s*[:#-]?\s*\d{14}\b/gi, 'CNPJ');

  // 6. CNS / Cartão SUS (15 dígitos iniciados em 1, 2, 7, 8 ou 9, ou rotulado)
  applyRegex(/\b(?:CNS|Cart[aã]o\s+SUS)\s*[:#-]?\s*\d{3}[\s.]?\d{4}[\s.]?\d{4}[\s.]?\d{4}\b/gi, 'CNS_SUS');
  applyRegex(/(?<!\d)[12789]\d{2}\s?\d{4}\s?\d{4}\s?\d{4}(?!\d)/g, 'CNS_SUS');

  // 7. PIS / PASEP / NIS / NIT / CadÚnico
  applyRegex(
    /\b(?:PIS|PASEP|NIS|NIT|Cad[UÚ]nico)\s*[:#-]?\s*\d{3}[.\s]?\d{5}[.\s]?\d{2}[-.\s]?\d\b/gi,
    'PIS_PASEP_NIS'
  );
  applyRegex(/\b\d{3}\.\d{5}\.\d{2}-\d\b/g, 'PIS_PASEP_NIS');

  // 8. Dados bancários (Agência, Conta, Chave PIX)
  applyRegex(
    /\b(?:Ag[eê]ncia|Ag\.?)\s*[:#-]?\s*\d{3,5}(?:-[\dXx])?(?:\s*[,;/|]\s*(?:Conta|C\/C|C\/P|CC|CP)\s*[:#-]?\s*\d{4,12}(?:-[\dXx])?)?/gi,
    'DADOS_BANCARIOS'
  );
  applyRegex(
    /\b(?:Conta\s*(?:Corrente|Poupan[cç]a|Sal[aá]rio)?|C\/C|C\/P)\s*[:#-]?\s*\d{4,12}(?:-[\dXx])?\b/gi,
    'DADOS_BANCARIOS'
  );
  applyRegex(/\b(?:Chave\s+)?PIX\s*[:#-]?\s*[^\s,;]{5,80}/gi, 'DADOS_BANCARIOS');

  // 1. CPF (formatado e 11 dígitos)
  applyRegex(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, 'CPF');
  applyRegex(/(?<!\d)\d{11}(?!\d)/g, 'CPF');

  // 3. E-mail
  applyRegex(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, 'EMAIL');

  // 5. RG / Identidade
  applyRegex(
    /\b(?:RG|Identidade|Carteira\s+de\s+Identidade)\s*[:#-]?\s*\d{1,2}\.?\d{3}\.?\d{3}[-.]?[\dXx]\b/gi,
    'RG'
  );

  // 4. Telefone / Celular
  applyRegex(
    /(?:\+55\s?)?(?:\(\d{2}\)\s?|\b\d{2}\s)(?:9?\d{4})[-\s]?\d{4}\b/g,
    'TELEFONE'
  );

  // 10. CEP
  applyRegex(/\bCEP\s*[:#-]?\s*\d{5}-?\d{3}\b/gi, 'CEP');
  applyRegex(/\b\d{5}-\d{3}\b/g, 'CEP');

  // 9. Endereço residencial (logradouro + número)
  applyRegex(
    /\b(?:Rua|R\.|Avenida|Av\.|Travessa|Tv\.|Alameda|Estrada|Rodovia|Pra[cç]a|Loteamento)\s+[A-Za-zÀ-ÿ0-9.'ºª\s-]{3,55},\s*(?:n[º°.]?\s*)?\d{1,5}[A-Za-z]?(?:\s*[-,]\s*[A-Za-zÀ-ÿ0-9\s]{2,35})?/gi,
    'ENDERECO'
  );

  const restore = (aiResponse: string): string => {
    if (!aiResponse || tokenToOriginal.size === 0) return aiResponse;
    let restored = aiResponse;
    for (const [token, original] of tokenToOriginal.entries()) {
      restored = restored.split(token).join(original);
    }
    return restored;
  };

  return {
    masked,
    restore,
    count: tokens.length,
    categories: Array.from(categoriesSet),
    tokens,
  };
}

/**
 * Pipeline completo do Escudo LGPD: avalia gatilhos sensíveis e aplica mascaramento reversível.
 */
export function analyzeAndMaskLGPD(
  text: string,
  termosSigilososManuais: string[] = []
): ResultadoAnaliseLgpd {
  const sensibilidade = detectSensitiveTriggersLGPD(text);
  const mascara = maskPIIReversible(text, termosSigilososManuais);

  return {
    ...mascara,
    sensibilidade,
    bloqueado: sensibilidade.bloquearNuvem,
  };
}
