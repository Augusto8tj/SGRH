import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { ModeloDocumento, ModuloRH } from '../types/database.ts';
import {
  formatarCPF,
  formatarDataBR,
  formatarDataExtensoPTBR,
  mascararCPF,
} from './domainRules.ts';
import {
  aplicarRodapeInstitucional,
  desenharBlocoArt299,
  desenharBlocoLGPD,
  desenharCabecalhoInstitucional,
  executarComOverridesVisuais,
  garantirEspacoPagina,
  obterPaletaPmrc,
  PMRC_COLORS,
  sanitizarNomeArquivo,
  type PmrcBorderStyle,
  type PmrcFontFamily,
  type PmrcFormContext,
  type PmrcFormId,
  type PmrcGeneratedDoc,
  type PmrcHeaderStyle,
  type PmrcPaletteId,
  type PmrcTargetMode,
  type PmrcTextColorPreset,
  type PmrcVisualOverrides,
} from './pmrcPdfPrimitives.ts';

// =============================================================================
// 1. SCHEMA DE FORMULÁRIOS ESTRUTURADOS E VARIANTES OFICIAIS SALVAS
// =============================================================================

export type PmrcCustomBlockType =
  | 'secao'
  | 'paragrafo'
  | 'grade_campos'
  | 'tabela'
  | 'checklist'
  | 'quadro_aviso'
  | 'assinaturas'
  | 'quebra_pagina';

export interface PmrcBlockSecao {
  id: string;
  tipo: 'secao';
  titulo: string;
  estilo: 'faixa' | 'linha';
}

export interface PmrcBlockParagrafo {
  id: string;
  tipo: 'paragrafo';
  texto: string;
  alinhamento: 'justify' | 'left' | 'center' | 'right';
  negrito?: boolean;
  italico?: boolean;
  recuo?: boolean;
  tamanhoFonte?: number;
}

export interface PmrcBlockGradeCampos {
  id: string;
  tipo: 'grade_campos';
  titulo?: string;
  colunas: 1 | 2 | 3;
  campos: Array<{ rotulo: string; valor: string }>;
}

export interface PmrcBlockTabela {
  id: string;
  tipo: 'tabela';
  titulo?: string;
  tema: 'striped' | 'grid' | 'plain';
  cabecalhos: string[];
  linhas: string[][];
}

export interface PmrcBlockChecklist {
  id: string;
  tipo: 'checklist';
  titulo?: string;
  numeracao: 'alfabetica' | 'numerica' | 'caixa';
  itens: Array<{ texto: string; marcado?: boolean }>;
}

export interface PmrcBlockQuadroAviso {
  id: string;
  tipo: 'quadro_aviso';
  variante: 'informativo' | 'art299' | 'lgpd' | 'neutro';
  titulo?: string;
  texto: string;
}

export interface PmrcBlockAssinaturas {
  id: string;
  tipo: 'assinaturas';
  mostrarData: boolean;
  assinantes: Array<{ nome: string; cargo: string; detalhe?: string }>;
}

export interface PmrcBlockQuebraPagina {
  id: string;
  tipo: 'quebra_pagina';
}

export type PmrcCustomBlock =
  | PmrcBlockSecao
  | PmrcBlockParagrafo
  | PmrcBlockGradeCampos
  | PmrcBlockTabela
  | PmrcBlockChecklist
  | PmrcBlockQuadroAviso
  | PmrcBlockAssinaturas
  | PmrcBlockQuebraPagina;

export interface PmrcCustomFormBlueprint {
  versao: 2;
  modo: 'formulario_blocos';
  nomeModelo: string;
  descricao: string;
  modulo: ModuloRH;
  targetMode: PmrcTargetMode;
  orientacao: 'portrait' | 'landscape';
  cabecalho: {
    titulo: string;
    subtitulo: string;
    etiquetaCodigo: string;
    departamentoLinha: string;
    compacto: boolean;
    exibirBrasao: boolean;
    exibirBarraTopo: boolean;
    exibirFoto3x4: boolean;
  };
  estilo: {
    paletaCor: PmrcPaletteId;
    corPersonalizadaHex?: string;
    corTexto?: PmrcTextColorPreset;
    fonteFamilia: PmrcFontFamily;
    escalaFonte?: number;
    estiloCabecalho?: PmrcHeaderStyle;
    bordaPagina: boolean;
    bordaEstilo?: PmrcBorderStyle;
    marcaDagua: string;
    carimboControle?: string;
    rodapeNota: string;
  };
  blocos: PmrcCustomBlock[];
}

export interface PmrcSavedOfficialVariant {
  versao: 2;
  modo: 'variante_oficial';
  nomeModelo: string;
  descricao: string;
  modulo: ModuloRH;
  baseFormId: PmrcFormId;
  overrides: PmrcVisualOverrides;
}

export type PmrcSavedTemplatePayload = PmrcCustomFormBlueprint | PmrcSavedOfficialVariant;

export type PmrcStarterId =
  | 'oficio'
  | 'memorando'
  | 'declaracao_legal'
  | 'checklist_foto'
  | 'relatorio_tabela'
  | 'em_branco';

export const PREFIXO_TEMPLATE_V2 = '__PMRC_FORM_V2__:';

export function gerarIdBloco(prefix = 'blk'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

// =============================================================================
// 2. VARIÁVEIS DINÂMICAS VIVAS (AUTO-PREENCHIDAS PELO REGISTRO ATIVO)
// =============================================================================

export interface PmrcDynamicVarSpec {
  token: string;
  label: string;
  grupo: 'candidato' | 'estagio' | 'apenado' | 'expediente';
}

export const PMRC_VARIAVEIS_DINAMICAS: PmrcDynamicVarSpec[] = [
  // Candidato / Servidor
  { token: '{{candidato.nome}}', label: 'Nome do Candidato', grupo: 'candidato' },
  { token: '{{candidato.cpf}}', label: 'CPF Candidato', grupo: 'candidato' },
  { token: '{{candidato.cpf_lgpd}}', label: 'CPF Mascarado (LGPD)', grupo: 'candidato' },
  { token: '{{candidato.rg}}', label: 'RG Candidato', grupo: 'candidato' },
  { token: '{{candidato.cargo}}', label: 'Cargo / Função', grupo: 'candidato' },
  { token: '{{candidato.edital}}', label: 'Código do Edital', grupo: 'candidato' },
  { token: '{{candidato.classificacao}}', label: 'Classificação', grupo: 'candidato' },
  { token: '{{candidato.endereco}}', label: 'Endereço Completo', grupo: 'candidato' },
  { token: '{{candidato.telefone}}', label: 'Telefone', grupo: 'candidato' },
  { token: '{{candidato.email}}', label: 'E-mail', grupo: 'candidato' },
  // Estagiário & Tutor
  { token: '{{estagiario.nome}}', label: 'Nome Estagiário', grupo: 'estagio' },
  { token: '{{estagiario.cpf}}', label: 'CPF Estagiário', grupo: 'estagio' },
  { token: '{{estagiario.curso}}', label: 'Curso', grupo: 'estagio' },
  { token: '{{estagiario.instituicao}}', label: 'Instituição de Ensino', grupo: 'estagio' },
  { token: '{{estagiario.secretaria}}', label: 'Secretaria Lotação', grupo: 'estagio' },
  { token: '{{tutor.nome}}', label: 'Nome do Tutor', grupo: 'estagio' },
  { token: '{{tutor.cargo}}', label: 'Cargo do Tutor', grupo: 'estagio' },
  // Serviços Comunitários (Apenado)
  { token: '{{apenado.nome}}', label: 'Nome do Prestador', grupo: 'apenado' },
  { token: '{{apenado.cpf}}', label: 'CPF Prestador', grupo: 'apenado' },
  { token: '{{apenado.processo}}', label: 'Processo TJ-RJ', grupo: 'apenado' },
  { token: '{{apenado.vara}}', label: 'Vara / Juízo', grupo: 'apenado' },
  { token: '{{apenado.horas}}', label: 'Horas Cumpridas / Pena', grupo: 'apenado' },
  // Expediente & Autoridades
  { token: '{{sei.nup}}', label: 'Processo SEI (NUP)', grupo: 'expediente' },
  { token: '{{documento.numero}}', label: 'Nº Doc / Ano', grupo: 'expediente' },
  { token: '{{secretaria}}', label: 'Secretaria Destino', grupo: 'expediente' },
  { token: '{{data.extenso}}', label: 'Data por Extenso', grupo: 'expediente' },
  { token: '{{data.hoje}}', label: 'Data (DD/MM/AAAA)', grupo: 'expediente' },
  { token: '{{chefe_rh.nome}}', label: 'Chefe DRH', grupo: 'expediente' },
  { token: '{{chefe_rh.cargo}}', label: 'Cargo Chefe DRH', grupo: 'expediente' },
  { token: '{{secretario_adm.nome}}', label: 'Secretário(a) Adm.', grupo: 'expediente' },
  { token: '{{prefeito.nome}}', label: 'Prefeito Municipal', grupo: 'expediente' },
];

export function montarMapaVariaveisPmrc(ctx: PmrcFormContext): Record<string, string> {
  const c = ctx.candidato;
  const e = ctx.estagiario;
  const ap = ctx.apenado;
  const tutor = e
    ? ctx.tutores?.find((t) => t.id === e.tutorId || t.nome === e.tutorNome) ?? null
    : null;
  const custom = ctx.custom;

  const partesClass: string[] = [];
  if (c?.posicaoAmpla) partesClass.push(`${c.posicaoAmpla}º Geral`);
  if (c?.posicaoCotaRacial) partesClass.push(`${c.posicaoCotaRacial}º Cota Racial`);
  if (c?.posicaoPcd) partesClass.push(`${c.posicaoPcd}º PcD`);

  const secretariaAtiva =
    custom.secretariaDestino ||
    e?.secretaria ||
    ap?.secretariaLotacao ||
    c?.secretariaDestino ||
    custom.filtroSecretariaEstagio ||
    'Secretaria Municipal de Administração';

  const seiAtivo = custom.seiNup || c?.seiNup || ap?.seiNup || 'A informar';
  const numDoc = custom.numeroDocumento
    ? `${custom.numeroDocumento}/${custom.anoDocumento}`
    : `___/${custom.anoDocumento}`;

  return {
    '{{candidato.nome}}': c?.nome ? c.nome.toUpperCase() : '_______________________________',
    '{{candidato.cpf}}': c?.cpf ? formatarCPF(c.cpf) : '___.___.___-__',
    '{{candidato.cpf_lgpd}}': c?.cpf ? c.cpfMascarado || mascararCPF(c.cpf) : '***.***.***-**',
    '{{candidato.rg}}': c?.rg ? `${c.rg} (${custom.orgaoExpedidorRg || 'DETRAN-RJ'})` : '_______________',
    '{{candidato.cargo}}': c?.cargoNome ? c.cargoNome.toUpperCase() : '_______________________',
    '{{candidato.edital}}': c?.editalCodigo || 'Edital Vigente',
    '{{candidato.classificacao}}': partesClass.join(' | ') || 'Aprovado(a)',
    '{{candidato.endereco}}': c?.endereco || '________________________________________',
    '{{candidato.telefone}}': c?.telefone || '(__) _____-____',
    '{{candidato.email}}': c?.email || 'nao.informado@rioclaro.rj.gov.br',
    '{{estagiario.nome}}': e?.nome ? e.nome.toUpperCase() : '_______________________________',
    '{{estagiario.cpf}}': e?.cpf ? formatarCPF(e.cpf) : '___.___.___-__',
    '{{estagiario.curso}}': e?.curso || '_______________________',
    '{{estagiario.instituicao}}': e?.instituicaoEnsino || '_______________________',
    '{{estagiario.secretaria}}': e?.secretaria || secretariaAtiva,
    '{{tutor.nome}}': tutor?.nome || e?.tutorNome || '_______________________',
    '{{tutor.cargo}}': tutor?.cargo || 'Supervisor(a) de Estágio',
    '{{apenado.nome}}': ap?.nome ? ap.nome.toUpperCase() : '_______________________________',
    '{{apenado.cpf}}': ap?.cpf ? formatarCPF(ap.cpf) : '___.___.___-__',
    '{{apenado.processo}}': ap?.processoJudicial || '_______________________',
    '{{apenado.vara}}': ap?.varaComarca || 'Juízo da Comarca de Rio Claro/RJ',
    '{{apenado.horas}}': ap
      ? `${ap.horasCumpridasTotal ?? 0}h / ${ap.cargaHorariaTotalPena ?? 0}h`
      : '0h / 0h',
    '{{sei.nup}}': seiAtivo,
    '{{documento.numero}}': numDoc,
    '{{secretaria}}': secretariaAtiva,
    '{{data.extenso}}': formatarDataExtensoPTBR(custom.dataEmissaoIso, 'Rio Claro, RJ'),
    '{{data.hoje}}': formatarDataBR(custom.dataEmissaoIso),
    '{{chefe_rh.nome}}': custom.chefeRhNome || 'Augusto Lourenço da Silva Junior',
    '{{chefe_rh.cargo}}': custom.chefeRhCargo || 'Chefe da Divisão de Recursos Humanos',
    '{{secretario_adm.nome}}': custom.secretarioAdmNome || 'Secretário(a) Municipal de Administração',
    '{{prefeito.nome}}': custom.prefeitoNome || 'Prefeito Municipal',
  };
}

export function resolverVariaveisPmrc(texto: string, mapa: Record<string, string>): string {
  if (!texto || !texto.includes('{{')) return texto;
  let out = texto;
  for (const [token, valor] of Object.entries(mapa)) {
    if (out.includes(token)) {
      out = out.split(token).join(valor);
    }
  }
  return out;
}

// =============================================================================
// 3. SERIALIZAÇÃO PARA GOOGLE SHEETS (document_templates)
// =============================================================================

export function serializarTemplateAvancado(payload: PmrcSavedTemplatePayload): string {
  return `${PREFIXO_TEMPLATE_V2}${JSON.stringify(payload)}`;
}

export function interpretarTemplateAvancado(
  modelo: ModeloDocumento
): PmrcSavedTemplatePayload | null {
  const bruto = (modelo.corpoTemplate || '').trim();
  if (bruto.startsWith(PREFIXO_TEMPLATE_V2)) {
    try {
      const parsed = JSON.parse(bruto.slice(PREFIXO_TEMPLATE_V2.length)) as PmrcSavedTemplatePayload;
      if (parsed && parsed.versao === 2) {
        return parsed;
      }
    } catch {
      return null;
    }
  }

  // Fallback para modelos de texto legado já existentes na planilha
  if (bruto.length > 0) {
    return {
      versao: 2,
      modo: 'formulario_blocos',
      nomeModelo: modelo.titulo,
      descricao: `Modelo salvo (${modelo.codigo})`,
      modulo: modelo.modulo || 'geral',
      targetMode:
        modelo.modulo === 'estagios'
          ? 'estagiario_unico'
          : modelo.modulo === 'apenados'
            ? 'apenado_unico'
            : 'candidato_unico',
      orientacao: 'portrait',
      cabecalho: {
        titulo: modelo.titulo,
        subtitulo: `Documento Oficial — ${modelo.codigo}`,
        etiquetaCodigo: 'DRH • MODELO',
        departamentoLinha: 'Secretaria Municipal de Administração • Divisão de Recursos Humanos',
        compacto: false,
        exibirBrasao: modelo.cabecalhoBrasao !== false,
        exibirBarraTopo: true,
        exibirFoto3x4: false,
      },
      estilo: {
        paletaCor: 'navy',
        fonteFamilia: 'helvetica',
        bordaPagina: false,
        marcaDagua: '',
        rodapeNota: modelo.titulo,
      },
      blocos: bruto
        .split(/\n{2,}/)
        .filter((p) => p.trim())
        .map((p) => ({
          id: gerarIdBloco('par'),
          tipo: 'paragrafo' as const,
          texto: p.trim(),
          alinhamento: 'justify' as const,
          recuo: true,
        })),
    };
  }

  return null;
}

export function exportarTemplatePmrcJson(payload: PmrcSavedTemplatePayload): void {
  const nomeBase = sanitizarNomeArquivo(payload.nomeModelo || 'Formulario_PMRC') || 'Formulario_PMRC';
  const json = JSON.stringify(
    {
      sistema: 'SGRH-PMRC',
      exportadoEm: new Date().toISOString(),
      payload,
    },
    null,
    2
  );
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${nomeBase}.pmrc-template.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function parsearTemplatePmrcJson(conteudoJson: string): PmrcSavedTemplatePayload | null {
  try {
    const bruto = conteudoJson.trim();
    if (!bruto) return null;
    const semPrefixo = bruto.startsWith(PREFIXO_TEMPLATE_V2)
      ? bruto.slice(PREFIXO_TEMPLATE_V2.length)
      : bruto;
    const obj = JSON.parse(semPrefixo) as Record<string, unknown>;
    const candidato = (obj && typeof obj === 'object' && 'payload' in obj ? obj.payload : obj) as
      | PmrcSavedTemplatePayload
      | undefined;
    if (!candidato || candidato.versao !== 2) return null;
    if (candidato.modo === 'formulario_blocos' && Array.isArray(candidato.blocos)) {
      return candidato;
    }
    if (candidato.modo === 'variante_oficial' && typeof candidato.baseFormId === 'string') {
      return candidato;
    }
    return null;
  } catch {
    return null;
  }
}

// =============================================================================
// 4. MODELOS PRONTOS (STARTERS) & CLONAGEM ESTRUTURADA DE DOCUMENTO OFICIAL
// =============================================================================

export const PMRC_STARTERS_LISTA: Array<{
  id: PmrcStarterId;
  titulo: string;
  descricao: string;
}> = [
  {
    id: 'oficio',
    titulo: 'Ofício Institucional',
    descricao: 'Cabeçalho PMRC, destinatário em quadro, corpo formal e assinatura da chefia.',
  },
  {
    id: 'memorando',
    titulo: 'Memorando Interno DRH',
    descricao: 'Grade De/Para/SEI/Assunto, texto justificado e fechamento oficial.',
  },
  {
    id: 'declaracao_legal',
    titulo: 'Declaração (Art. 299 + LGPD)',
    descricao: 'Ficha de identificação, corpo declaratório, quadros Art. 299 e LGPD e assinatura.',
  },
  {
    id: 'checklist_foto',
    titulo: 'Checklist com Foto 3x4',
    descricao: 'Cabeçalho com moldura Foto 3x4 do Drive, grade cadastral e lista de conferência.',
  },
  {
    id: 'relatorio_tabela',
    titulo: 'Relatório com Tabela (Paisagem)',
    descricao: 'Layout paisagem, resumo executivo, tabela estilizada e assinatura.',
  },
  {
    id: 'em_branco',
    titulo: 'Formulário em Branco',
    descricao: 'Estrutura limpa pronta para montar bloco por bloco com identidade PMRC.',
  },
];

export function criarBlueprintInicialPmrc(
  starterId: PmrcStarterId,
  moduloPadrao: ModuloRH = 'concursos',
  targetModePadrao: PmrcTargetMode = 'candidato_unico'
): PmrcCustomFormBlueprint {
  const baseCabecalho = {
    departamentoLinha: 'Secretaria Municipal de Administração • Divisão de Recursos Humanos',
    compacto: false,
    exibirBrasao: true,
    exibirBarraTopo: true,
    exibirFoto3x4: false,
  };
  const baseEstilo: PmrcCustomFormBlueprint['estilo'] = {
    paletaCor: 'navy',
    corPersonalizadaHex: '#1E3A8A',
    corTexto: 'padrao',
    fonteFamilia: 'helvetica',
    escalaFonte: 1,
    estiloCabecalho: 'classico',
    bordaPagina: false,
    bordaEstilo: 'nenhuma',
    marcaDagua: '',
    carimboControle: '',
    rodapeNota: '',
  };

  switch (starterId) {
    case 'oficio':
      return {
        versao: 2,
        modo: 'formulario_blocos',
        nomeModelo: 'Ofício Institucional Personalizado',
        descricao: 'Ofício padrão PMRC com destinatário, referência SEI e assinatura oficial.',
        modulo: moduloPadrao,
        targetMode: targetModePadrao,
        orientacao: 'portrait',
        cabecalho: {
          ...baseCabecalho,
          titulo: 'OFÍCIO DRH Nº {{documento.numero}}',
          subtitulo: 'Processo SEI: {{sei.nup}}',
          etiquetaCodigo: 'DRH • OFÍCIO',
        },
        estilo: baseEstilo,
        blocos: [
          {
            id: gerarIdBloco('grd'),
            tipo: 'grade_campos',
            titulo: 'DESTINATÁRIO / REFERÊNCIA',
            colunas: 2,
            campos: [
              { rotulo: 'Destinatário / Órgão', valor: 'Ao(À) Sr(a). Secretário(a) da {{secretaria}}' },
              { rotulo: 'Processo Administrativo / SEI', valor: '{{sei.nup}}' },
              { rotulo: 'Interessado(a)', valor: '{{candidato.nome}}' },
              { rotulo: 'Cargo / Vínculo', valor: '{{candidato.cargo}}' },
            ],
          },
          {
            id: gerarIdBloco('par'),
            tipo: 'paragrafo',
            texto: 'Prezado(a) Senhor(a),',
            alinhamento: 'left',
            negrito: true,
          },
          {
            id: gerarIdBloco('par'),
            tipo: 'paragrafo',
            texto:
              'Cumprimentando-o(a), encaminhamos o presente expediente referente a {{candidato.nome}}, inscrito(a) no CPF sob o nº {{candidato.cpf}}, aprovado(a) para o cargo de {{candidato.cargo}} ({{candidato.edital}}), para ciência e providências administrativas cabíveis junto à {{secretaria}}.',
            alinhamento: 'justify',
            recuo: true,
          },
          {
            id: gerarIdBloco('par'),
            tipo: 'paragrafo',
            texto:
              'Colocamo-nos à disposição para quaisquer esclarecimentos adicionais que se fizerem necessários.',
            alinhamento: 'justify',
            recuo: true,
          },
          {
            id: gerarIdBloco('ass'),
            tipo: 'assinaturas',
            mostrarData: true,
            assinantes: [
              {
                nome: '{{chefe_rh.nome}}',
                cargo: '{{chefe_rh.cargo}}',
                detalhe: 'Prefeitura Municipal de Rio Claro/RJ',
              },
            ],
          },
        ],
      };

    case 'memorando':
      return {
        versao: 2,
        modo: 'formulario_blocos',
        nomeModelo: 'Memorando Interno DRH',
        descricao: 'Comunicação interna entre secretarias com quadro de protocolo SEI.',
        modulo: moduloPadrao,
        targetMode: targetModePadrao,
        orientacao: 'portrait',
        cabecalho: {
          ...baseCabecalho,
          titulo: 'MEMORANDO Nº {{documento.numero}}',
          subtitulo: 'Comunicação Interna — Divisão de Recursos Humanos',
          etiquetaCodigo: 'DRH • MEMORANDO',
        },
        estilo: baseEstilo,
        blocos: [
          {
            id: gerarIdBloco('grd'),
            tipo: 'grade_campos',
            colunas: 2,
            campos: [
              { rotulo: 'DE', valor: 'Divisão de Recursos Humanos (DRH / SMA)' },
              { rotulo: 'PARA', valor: '{{secretaria}}' },
              { rotulo: 'PROCESSO SEI / NUP', valor: '{{sei.nup}}' },
              { rotulo: 'DATA DE EMISSÃO', valor: '{{data.hoje}}' },
            ],
          },
          {
            id: gerarIdBloco('sec'),
            tipo: 'secao',
            titulo: 'ASSUNTO E ENCAMINHAMENTO',
            estilo: 'faixa',
          },
          {
            id: gerarIdBloco('par'),
            tipo: 'paragrafo',
            texto:
              'Solicitamos a análise e manifestação de Vossa Senhoria quanto ao expediente vinculado a {{candidato.nome}} (CPF {{candidato.cpf}}), referente ao cargo de {{candidato.cargo}}, conforme documentação constante nos autos do processo {{sei.nup}}.',
            alinhamento: 'justify',
            recuo: true,
          },
          {
            id: gerarIdBloco('av'),
            tipo: 'quadro_aviso',
            variante: 'informativo',
            titulo: 'OBSERVAÇÃO DE TRAMITAÇÃO',
            texto:
              'Após ciência e despacho, solicita-se o retorno dos autos à Divisão de Recursos Humanos para registro funcional e arquivamento.',
          },
          {
            id: gerarIdBloco('ass'),
            tipo: 'assinaturas',
            mostrarData: true,
            assinantes: [
              { nome: '{{chefe_rh.nome}}', cargo: '{{chefe_rh.cargo}}' },
            ],
          },
        ],
      };

    case 'declaracao_legal':
      return {
        versao: 2,
        modo: 'formulario_blocos',
        nomeModelo: 'Declaração Oficial (Art. 299 + LGPD)',
        descricao: 'Modelo formal com ficha cadastral, cláusula penal Art. 299 e autorização LGPD.',
        modulo: moduloPadrao,
        targetMode: targetModePadrao,
        orientacao: 'portrait',
        cabecalho: {
          ...baseCabecalho,
          titulo: 'DECLARAÇÃO OFICIAL',
          subtitulo: 'Processo Admissional / Registro Funcional — PMRC',
          etiquetaCodigo: 'DRH • DECLARAÇÃO',
        },
        estilo: baseEstilo,
        blocos: [
          {
            id: gerarIdBloco('grd'),
            tipo: 'grade_campos',
            titulo: 'IDENTIFICAÇÃO DO(A) DECLARANTE',
            colunas: 2,
            campos: [
              { rotulo: 'Nome Completo', valor: '{{candidato.nome}}' },
              { rotulo: 'CPF / RG', valor: '{{candidato.cpf}} • RG {{candidato.rg}}' },
              { rotulo: 'Cargo / Função', valor: '{{candidato.cargo}}' },
              { rotulo: 'Edital / Classificação', valor: '{{candidato.edital}} ({{candidato.classificacao}})' },
            ],
          },
          {
            id: gerarIdBloco('par'),
            tipo: 'paragrafo',
            texto:
              'Eu, {{candidato.nome}}, inscrito(a) no CPF sob o nº {{candidato.cpf}}, residente em {{candidato.endereco}}, DECLARO, para os devidos fins de direito junto à Prefeitura Municipal de Rio Claro/RJ, sob as penas da lei, que as informações prestadas neste instrumento são verdadeiras e refletem fielmente minha situação funcional e cadastral.',
            alinhamento: 'justify',
            recuo: true,
          },
          {
            id: gerarIdBloco('av1'),
            tipo: 'quadro_aviso',
            variante: 'art299',
            texto: '',
          },
          {
            id: gerarIdBloco('av2'),
            tipo: 'quadro_aviso',
            variante: 'lgpd',
            texto: '',
          },
          {
            id: gerarIdBloco('ass'),
            tipo: 'assinaturas',
            mostrarData: true,
            assinantes: [
              {
                nome: '{{candidato.nome}}',
                cargo: 'Declarante',
                detalhe: 'CPF: {{candidato.cpf}}',
              },
            ],
          },
        ],
      };

    case 'checklist_foto':
      return {
        versao: 2,
        modo: 'formulario_blocos',
        nomeModelo: 'Checklist / Ficha de Conferência (com Foto 3x4)',
        descricao: 'Formulário de conferência documental com moldura Foto 3x4 puxada do Drive.',
        modulo: moduloPadrao,
        targetMode: targetModePadrao,
        orientacao: 'portrait',
        cabecalho: {
          ...baseCabecalho,
          titulo: 'FICHA DE CONFERÊNCIA DOCUMENTAL',
          subtitulo: 'Divisão de Recursos Humanos — Processo {{sei.nup}}',
          etiquetaCodigo: 'DRH • CHECKLIST',
          compacto: true,
          exibirFoto3x4: true,
        },
        estilo: baseEstilo,
        blocos: [
          {
            id: gerarIdBloco('grd'),
            tipo: 'grade_campos',
            titulo: 'DADOS DO REGISTRO',
            colunas: 2,
            campos: [
              { rotulo: 'Nome Completo', valor: '{{candidato.nome}}' },
              { rotulo: 'CPF / RG', valor: '{{candidato.cpf}} • RG {{candidato.rg}}' },
              { rotulo: 'Cargo / Lotação', valor: '{{candidato.cargo}} — {{secretaria}}' },
              { rotulo: 'Contato', valor: '{{candidato.telefone}} • {{candidato.email}}' },
            ],
          },
          {
            id: gerarIdBloco('chk'),
            tipo: 'checklist',
            titulo: 'DOCUMENTAÇÃO EXIGIDA PARA CONFERÊNCIA',
            numeracao: 'alfabetica',
            itens: [
              { texto: 'Cópia legível do RG e CPF atualizado', marcado: false },
              { texto: 'Comprovante de residência emitido nos últimos 90 dias', marcado: false },
              { texto: 'Comprovante de escolaridade / habilitação legal', marcado: false },
              { texto: 'Certidões negativas e declarações oficiais assinadas', marcado: false },
              { texto: 'Dados bancários para crédito em folha de pagamento', marcado: false },
            ],
          },
          {
            id: gerarIdBloco('ass'),
            tipo: 'assinaturas',
            mostrarData: true,
            assinantes: [
              { nome: '{{candidato.nome}}', cargo: 'Interessado(a)', detalhe: 'CPF: {{candidato.cpf}}' },
              { nome: '{{chefe_rh.nome}}', cargo: 'Conferência DRH' },
            ],
          },
        ],
      };

    case 'relatorio_tabela':
      return {
        versao: 2,
        modo: 'formulario_blocos',
        nomeModelo: 'Relatório Institucional com Tabela',
        descricao: 'Relatório oficial em modo paisagem com tabela formatada e quadro de resumo.',
        modulo: moduloPadrao,
        targetMode: targetModePadrao,
        orientacao: 'landscape',
        cabecalho: {
          ...baseCabecalho,
          titulo: 'RELATÓRIO GERENCIAL DE RECURSOS HUMANOS',
          subtitulo: '{{secretaria}} • Processo SEI: {{sei.nup}}',
          etiquetaCodigo: 'DRH • RELATÓRIO',
          compacto: true,
        },
        estilo: baseEstilo,
        blocos: [
          {
            id: gerarIdBloco('par'),
            tipo: 'paragrafo',
            texto:
              'Apresenta-se abaixo o consolidado administrativo emitido pela Divisão de Recursos Humanos em {{data.hoje}}, referente à unidade {{secretaria}}, para fins de acompanhamento gerencial e instrução processual.',
            alinhamento: 'justify',
          },
          {
            id: gerarIdBloco('tbl'),
            tipo: 'tabela',
            titulo: 'QUADRO DEMONSTRATIVO',
            tema: 'striped',
            cabecalhos: ['Item', 'Descrição / Servidor', 'CPF (LGPD)', 'Lotação', 'Situação'],
            linhas: [
              ['01', '{{candidato.nome}}', '{{candidato.cpf_lgpd}}', '{{secretaria}}', 'Regular'],
              ['02', 'Inserir registro complementar...', '***.***.***-**', '{{secretaria}}', 'Em análise'],
            ],
          },
          {
            id: gerarIdBloco('ass'),
            tipo: 'assinaturas',
            mostrarData: true,
            assinantes: [
              { nome: '{{chefe_rh.nome}}', cargo: '{{chefe_rh.cargo}}' },
              { nome: '{{secretario_adm.nome}}', cargo: 'Secretário(a) Municipal de Administração' },
            ],
          },
        ],
      };

    case 'em_branco':
    default:
      return {
        versao: 2,
        modo: 'formulario_blocos',
        nomeModelo: 'Novo Formulário PMRC',
        descricao: 'Documento oficial personalizado criado no Editor Avançado SGRH-PMRC.',
        modulo: moduloPadrao,
        targetMode: targetModePadrao,
        orientacao: 'portrait',
        cabecalho: {
          ...baseCabecalho,
          titulo: 'DOCUMENTO OFICIAL — DRH',
          subtitulo: 'Prefeitura Municipal de Rio Claro/RJ',
          etiquetaCodigo: 'DRH • OFICIAL',
        },
        estilo: baseEstilo,
        blocos: [
          {
            id: gerarIdBloco('sec'),
            tipo: 'secao',
            titulo: '1. IDENTIFICAÇÃO E OBJETO',
            estilo: 'linha',
          },
          {
            id: gerarIdBloco('par'),
            tipo: 'paragrafo',
            texto:
              'Digite aqui o conteúdo do documento oficial. Você pode usar variáveis dinâmicas como {{candidato.nome}}, {{sei.nup}} e {{data.extenso}}, além de adicionar grades de campos, tabelas, checklists e quadros legais.',
            alinhamento: 'justify',
            recuo: true,
          },
          {
            id: gerarIdBloco('ass'),
            tipo: 'assinaturas',
            mostrarData: true,
            assinantes: [{ nome: '{{chefe_rh.nome}}', cargo: '{{chefe_rh.cargo}}' }],
          },
        ],
      };
  }
}

export function clonarDocumentoOficialParaBlocos(params: {
  docAtual: PmrcGeneratedDoc;
  tituloModelo: string;
  descricao: string;
  modulo: ModuloRH;
  targetMode: PmrcTargetMode;
  orientacao: 'retrato' | 'paisagem';
  exibirFoto3x4: boolean;
  overrides?: PmrcVisualOverrides;
}): PmrcCustomFormBlueprint {
  const { docAtual, overrides } = params;
  const blocos: PmrcCustomBlock[] = [];

  const blocosBrutos = (docAtual.textoSei || '')
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  for (const parte of blocosBrutos) {
    const linhas = parte
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    // Se todas as linhas tiverem "Rótulo: Valor" (entre 2 e 8 linhas), vira uma Grade de Campos elegante!
    const ehGrade =
      linhas.length >= 2 &&
      linhas.length <= 8 &&
      linhas.every((l) => /^[^:]{2,40}:\s+.+/.test(l));

    if (ehGrade) {
      blocos.push({
        id: gerarIdBloco('grd'),
        tipo: 'grade_campos',
        colunas: 2,
        campos: linhas.map((l) => {
          const idx = l.indexOf(':');
          return {
            rotulo: l.slice(0, idx).trim(),
            valor: l.slice(idx + 1).trim(),
          };
        }),
      });
      continue;
    }

    // Se for lista de itens com [ ] / ( ) / a) / -
    const ehChecklist =
      linhas.length >= 2 &&
      linhas.every((l) => /^(\[\s?[xX]?\s?\]|\(\s?[xX]?\s?\)|[a-z]\)|-\s+)/.test(l));

    if (ehChecklist) {
      blocos.push({
        id: gerarIdBloco('chk'),
        tipo: 'checklist',
        numeracao: 'caixa',
        itens: linhas.map((l) => ({
          texto: l.replace(/^(\[\s?[xX]?\s?\]|\(\s?[xX]?\s?\)|[a-z]\)|-\s+)/, '').trim(),
          marcado: /^(\[[xX]\]|\([xX]\))/.test(l),
        })),
      });
      continue;
    }

    // Linha única curta em caixa alta -> Faixa de seção
    if (linhas.length === 1 && linhas[0].length <= 85 && linhas[0] === linhas[0].toUpperCase()) {
      blocos.push({
        id: gerarIdBloco('sec'),
        tipo: 'secao',
        titulo: linhas[0],
        estilo: 'linha',
      });
      continue;
    }

    blocos.push({
      id: gerarIdBloco('par'),
      tipo: 'paragrafo',
      texto: parte,
      alinhamento: 'justify',
      recuo: parte.length > 90,
    });
  }

  if (blocos.length === 0) {
    blocos.push({
      id: gerarIdBloco('par'),
      tipo: 'paragrafo',
      texto: docAtual.textoSei || 'Conteúdo do documento oficial.',
      alinhamento: 'justify',
    });
  }

  blocos.push({
    id: gerarIdBloco('ass'),
    tipo: 'assinaturas',
    mostrarData: true,
    assinantes: [
      {
        nome: '{{chefe_rh.nome}}',
        cargo: '{{chefe_rh.cargo}}',
      },
    ],
  });

  return {
    versao: 2,
    modo: 'formulario_blocos',
    nomeModelo: `${params.tituloModelo} (Editável)`,
    descricao: params.descricao,
    modulo: params.modulo,
    targetMode: params.targetMode,
    orientacao: params.orientacao === 'paisagem' ? 'landscape' : 'portrait',
    cabecalho: {
      titulo: overrides?.tituloCustom?.trim() || docAtual.titulo,
      subtitulo: overrides?.subtituloCustom?.trim() || docAtual.subtitulo,
      etiquetaCodigo: overrides?.etiquetaCodigoCustom?.trim() || 'DRH • PERSONALIZADO',
      departamentoLinha:
        overrides?.departamentoLinhaCustom?.trim() ||
        'Secretaria Municipal de Administração • Divisão de Recursos Humanos',
      compacto: params.orientacao === 'paisagem' || params.exibirFoto3x4,
      exibirBrasao: !overrides?.ocultarBrasao,
      exibirBarraTopo: !overrides?.ocultarBarraTopo,
      exibirFoto3x4:
        overrides?.foto3x4Modo === 'forcar'
          ? true
          : overrides?.foto3x4Modo === 'ocultar'
            ? false
            : params.exibirFoto3x4,
    },
    estilo: {
      paletaCor: overrides?.paletaCor || 'navy',
      corPersonalizadaHex: overrides?.corPersonalizadaHex || '#1E3A8A',
      corTexto: overrides?.corTexto || 'padrao',
      fonteFamilia: overrides?.fonteFamilia || 'helvetica',
      escalaFonte: overrides?.escalaFonte || 1,
      estiloCabecalho: overrides?.estiloCabecalho || 'classico',
      bordaPagina: Boolean(overrides?.bordaPagina),
      bordaEstilo:
        overrides?.bordaEstilo || (overrides?.bordaPagina ? 'simples' : 'nenhuma'),
      marcaDagua: overrides?.marcaDagua || '',
      carimboControle: overrides?.carimboControle || '',
      rodapeNota: overrides?.rodapeNotaCustom || params.tituloModelo,
    },
    blocos,
  };
}

// =============================================================================
// 5. MOTOR DE RENDERIZAÇÃO VETORIAL (MESMO DESIGN INSTITUCIONAL PMRC)
// =============================================================================

function obterFinalY(doc: jsPDF, fallback: number): number {
  const last = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable;
  return last?.finalY ?? fallback;
}

export async function gerarPdfFormularioPersonalizado(
  blueprint: PmrcCustomFormBlueprint,
  ctx: PmrcFormContext
): Promise<PmrcGeneratedDoc> {
  const mapaVars = montarMapaVariaveisPmrc(ctx);
  const rv = (s?: string) => resolverVariaveisPmrc(s || '', mapaVars);

  const tituloResolvido = rv(blueprint.cabecalho.titulo).trim() || blueprint.nomeModelo || 'DOCUMENTO OFICIAL';
  const subtituloResolvido = rv(blueprint.cabecalho.subtitulo).trim();
  const etiquetaResolvida = rv(blueprint.cabecalho.etiquetaCodigo).trim();
  const deptoResolvido = rv(blueprint.cabecalho.departamentoLinha).trim();
  const rodapeResolvido = rv(blueprint.estilo.rodapeNota).trim() || tituloResolvido;

  const bordaEstiloResolvida: PmrcBorderStyle =
    blueprint.estilo.bordaEstilo || (blueprint.estilo.bordaPagina ? 'simples' : 'nenhuma');

  const overridesInternos: PmrcVisualOverrides = {
    paletaCor: blueprint.estilo.paletaCor,
    corPersonalizadaHex: blueprint.estilo.corPersonalizadaHex,
    corTexto: blueprint.estilo.corTexto || 'padrao',
    fonteFamilia: blueprint.estilo.fonteFamilia,
    escalaFonte: blueprint.estilo.escalaFonte || 1,
    estiloCabecalho: blueprint.estilo.estiloCabecalho || 'classico',
    ocultarBrasao: !blueprint.cabecalho.exibirBrasao,
    ocultarBarraTopo: !blueprint.cabecalho.exibirBarraTopo,
    foto3x4Modo: blueprint.cabecalho.exibirFoto3x4 ? 'forcar' : 'ocultar',
    bordaPagina: bordaEstiloResolvida !== 'nenhuma',
    bordaEstilo: bordaEstiloResolvida,
    marcaDagua: blueprint.estilo.marcaDagua,
    carimboControle: blueprint.estilo.carimboControle || '',
    rodapeNotaCustom: rodapeResolvido,
  };

  const paleta = obterPaletaPmrc(
    blueprint.estilo.paletaCor,
    blueprint.estilo.corPersonalizadaHex
  );
  const linhasTextoSei: string[] = [tituloResolvido.toUpperCase()];
  if (subtituloResolvido) linhasTextoSei.push(subtituloResolvido);
  linhasTextoSei.push('');

  const { blob, paginas } = await executarComOverridesVisuais(
    overridesInternos,
    ctx.fotoCandidatoDataUrl,
    async () => {
      const doc = new jsPDF({
        orientation: blueprint.orientacao,
        unit: 'mm',
        format: 'a4',
      });

      const pageWidth = doc.internal.pageSize.getWidth();
      const maxW = pageWidth - 30;

      let y = await desenharCabecalhoInstitucional(doc, {
        titulo: tituloResolvido,
        subtitulo: subtituloResolvido || undefined,
        etiquetaCodigo: etiquetaResolvida || undefined,
        departamentoLinha: deptoResolvido || undefined,
        compacto: blueprint.cabecalho.compacto,
        configs: ctx.configs,
        exibirMolduraFoto: blueprint.cabecalho.exibirFoto3x4,
        foto3x4DataUrl: ctx.fotoCandidatoDataUrl,
      });

      for (const bloco of blueprint.blocos) {
        switch (bloco.tipo) {
          case 'quebra_pagina': {
            doc.addPage();
            y = 20;
            break;
          }

          case 'secao': {
            const tituloSec = rv(bloco.titulo).trim();
            if (!tituloSec) break;
            y = garantirEspacoPagina(doc, y, 12);
            if (bloco.estilo === 'faixa') {
              doc.setFillColor(...PMRC_COLORS.navy);
              doc.roundedRect(15, y, maxW, 7.2, 1.2, 1.2, 'F');
              doc.setFont('helvetica', 'bold');
              doc.setFontSize(8.8);
              doc.setTextColor(...PMRC_COLORS.white);
              doc.text(tituloSec.toUpperCase(), 19, y + 4.9);
              y += 10.5;
            } else {
              doc.setFont('helvetica', 'bold');
              doc.setFontSize(9.8);
              doc.setTextColor(...PMRC_COLORS.navyDark);
              doc.text(tituloSec.toUpperCase(), 15, y + 4);
              doc.setDrawColor(...PMRC_COLORS.navy);
              doc.setLineWidth(0.45);
              doc.line(15, y + 5.6, pageWidth - 15, y + 5.6);
              y += 9.5;
            }
            linhasTextoSei.push(tituloSec.toUpperCase());
            break;
          }

          case 'paragrafo': {
            const texto = rv(bloco.texto);
            if (!texto.trim()) {
              y += 3.5;
              break;
            }
            const fontSize = bloco.tamanhoFonte ?? 10;
            const fontStyle =
              bloco.negrito && bloco.italico
                ? 'bolditalic'
                : bloco.negrito
                  ? 'bold'
                  : bloco.italico
                    ? 'italic'
                    : 'normal';
            const paragrafos = texto.split('\n');
            for (const par of paragrafos) {
              if (!par.trim()) {
                y += 3;
                continue;
              }
              const preparado = bloco.recuo ? `        ${par.trim()}` : par.trim();
              doc.setFont('helvetica', fontStyle);
              doc.setFontSize(fontSize);
              doc.setTextColor(...PMRC_COLORS.ink);
              const lines = doc.splitTextToSize(preparado, maxW) as string[];
              const lh = fontSize * 0.51;
              const needed = lines.length * lh + 2.8;
              y = garantirEspacoPagina(doc, y, needed);
              doc.setFont('helvetica', fontStyle);
              doc.setFontSize(fontSize);
              doc.setTextColor(...PMRC_COLORS.ink);
              const xPos =
                bloco.alinhamento === 'center'
                  ? pageWidth / 2
                  : bloco.alinhamento === 'right'
                    ? pageWidth - 15
                    : 15;
              doc.text(lines, xPos, y, {
                align: bloco.alinhamento,
                maxWidth: maxW,
              });
              y += needed;
            }
            linhasTextoSei.push(texto.trim(), '');
            break;
          }

          case 'grade_campos': {
            const campos = bloco.campos.filter((c) => c.rotulo.trim() || c.valor.trim());
            if (campos.length === 0) break;
            const cols = bloco.colunas;
            const rowsCount = Math.ceil(campos.length / cols);
            const tituloH = bloco.titulo?.trim() ? 6.8 : 0;
            const rowH = 11.2;
            const boxH = tituloH + rowsCount * rowH + 3.2;

            y = garantirEspacoPagina(doc, y, boxH + 4);

            doc.setFillColor(...PMRC_COLORS.surface);
            doc.setDrawColor(...PMRC_COLORS.border);
            doc.setLineWidth(0.3);
            doc.roundedRect(15, y, maxW, boxH, 1.8, 1.8, 'FD');

            // Filete lateral institucional (igual ao Cartão de Dados do Candidato)
            doc.setFillColor(...PMRC_COLORS.navy);
            doc.rect(15, y, 2, boxH, 'F');

            let innerY = y + 2;
            if (bloco.titulo?.trim()) {
              const tSec = rv(bloco.titulo).toUpperCase();
              doc.setFont('helvetica', 'bold');
              doc.setFontSize(7.6);
              doc.setTextColor(...PMRC_COLORS.navy);
              doc.text(tSec, 20, y + 5.2);
              doc.setDrawColor(...PMRC_COLORS.border);
              doc.setLineWidth(0.2);
              doc.line(18.5, y + 6.8, pageWidth - 17, y + 6.8);
              innerY = y + 8.5;
              linhasTextoSei.push(tSec);
            } else {
              innerY = y + 3.2;
            }

            const colW = (maxW - 8) / cols;
            campos.forEach((campo, idx) => {
              const rIdx = Math.floor(idx / cols);
              const cIdx = idx % cols;
              const cx = 20 + cIdx * colW;
              const cy = innerY + rIdx * rowH;

              const rot = rv(campo.rotulo).trim().toUpperCase();
              const val = rv(campo.valor).trim() || '—';

              doc.setFont('helvetica', 'bold');
              doc.setFontSize(6.8);
              doc.setTextColor(...PMRC_COLORS.muted);
              doc.text(doc.splitTextToSize(rot, colW - 4)[0] || rot, cx, cy + 2.6);

              doc.setFont('helvetica', 'bold');
              doc.setFontSize(8.6);
              doc.setTextColor(...PMRC_COLORS.ink);
              doc.text(doc.splitTextToSize(val, colW - 4)[0] || val, cx, cy + 7.2);

              linhasTextoSei.push(`${rv(campo.rotulo).trim()}: ${val}`);
            });

            linhasTextoSei.push('');
            y += boxH + 4.5;
            break;
          }

          case 'tabela': {
            const headers = bloco.cabecalhos.map((h) => rv(h).trim());
            const body = bloco.linhas.map((row) =>
              headers.map((_, colIdx) => rv(row[colIdx] || '').trim())
            );
            if (headers.length === 0) break;

            if (bloco.titulo?.trim()) {
              const tTab = rv(bloco.titulo).toUpperCase();
              y = garantirEspacoPagina(doc, y, 16);
              doc.setFont('helvetica', 'bold');
              doc.setFontSize(8.8);
              doc.setTextColor(...PMRC_COLORS.navyDark);
              doc.text(tTab, 15, y + 3.5);
              y += 5.8;
              linhasTextoSei.push(tTab);
            }

            autoTable(doc, {
              startY: y,
              head: [headers],
              body: body.length > 0 ? body : [headers.map(() => '—')],
              theme: bloco.tema,
              headStyles: {
                fillColor: [...paleta.primary],
                textColor: [255, 255, 255],
                fontStyle: 'bold',
                fontSize: 8.2,
              },
              bodyStyles: {
                fontSize: 8.2,
                textColor: [15, 23, 42],
              },
              alternateRowStyles: {
                fillColor: [248, 250, 252],
              },
              margin: { left: 15, right: 15 },
            });

            y = obterFinalY(doc, y + 20) + 5;
            linhasTextoSei.push(headers.join(' | '));
            body.forEach((r) => linhasTextoSei.push(r.join(' | ')));
            linhasTextoSei.push('');
            break;
          }

          case 'checklist': {
            const itens = bloco.itens.filter((i) => i.texto.trim());
            if (itens.length === 0) break;

            if (bloco.titulo?.trim()) {
              const tChk = rv(bloco.titulo).toUpperCase();
              y = garantirEspacoPagina(doc, y, 14);
              doc.setFillColor(...PMRC_COLORS.navyLight);
              doc.setDrawColor(...PMRC_COLORS.navyBorder);
              doc.setLineWidth(0.25);
              doc.roundedRect(15, y, maxW, 6.8, 1.2, 1.2, 'FD');
              doc.setFont('helvetica', 'bold');
              doc.setFontSize(8.3);
              doc.setTextColor(...PMRC_COLORS.navyDark);
              doc.text(tChk, 19, y + 4.6);
              y += 9.5;
              linhasTextoSei.push(tChk);
            }

            itens.forEach((item, idx) => {
              const textoItem = rv(item.texto).trim();
              const prefixo =
                bloco.numeracao === 'alfabetica'
                  ? `${String.fromCharCode(97 + (idx % 26))})`
                  : bloco.numeracao === 'numerica'
                    ? `${String(idx + 1).padStart(2, '0')}.`
                    : '';
              const textoComp = prefixo ? `${prefixo} ${textoItem}` : textoItem;

              doc.setFont('helvetica', 'normal');
              doc.setFontSize(8.8);
              const lines = doc.splitTextToSize(textoComp, maxW - 12) as string[];
              const rowHeight = Math.max(5.8, lines.length * 4.2 + 1.4);
              y = garantirEspacoPagina(doc, y, rowHeight + 1);

              // Caixinha vetorial de conferência
              doc.setDrawColor(...PMRC_COLORS.slate);
              doc.setLineWidth(0.3);
              doc.rect(16, y - 3, 3.6, 3.6, 'S');
              if (item.marcado) {
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(7.5);
                doc.setTextColor(...PMRC_COLORS.navy);
                doc.text('X', 17.8, y - 0.3, { align: 'center' });
              }

              doc.setFont('helvetica', 'normal');
              doc.setFontSize(8.8);
              doc.setTextColor(...PMRC_COLORS.ink);
              doc.text(lines, 22, y);

              y += rowHeight;
              linhasTextoSei.push(`[${item.marcado ? 'X' : ' '}] ${textoComp}`);
            });

            y += 3;
            linhasTextoSei.push('');
            break;
          }

          case 'quadro_aviso': {
            if (bloco.variante === 'art299' && !bloco.texto.trim()) {
              y = desenharBlocoArt299(doc, y, false);
              linhasTextoSei.push(
                'CÓDIGO PENAL — Art. 299 (Falsidade Ideológica): Declaro estar ciente das sanções penais aplicáveis.',
                ''
              );
              break;
            }
            if (bloco.variante === 'lgpd' && !bloco.texto.trim()) {
              y = desenharBlocoLGPD(doc, y);
              linhasTextoSei.push(
                '( ) AUTORIZO o tratamento de dados pessoais conforme a LGPD (Lei nº 13.709/2018).',
                ''
              );
              break;
            }

            const texto = rv(bloco.texto).trim();
            if (!texto) break;
            const tituloBox = rv(bloco.titulo).trim();

            doc.setFont('helvetica', 'normal');
            doc.setFontSize(8.4);
            const lines = doc.splitTextToSize(texto, maxW - 10) as string[];
            const headerH = tituloBox ? 5.5 : 0;
            const boxH = 5.5 + headerH + lines.length * 4 + 2;
            y = garantirEspacoPagina(doc, y, boxH + 4);

            if (bloco.variante === 'art299') {
              doc.setFillColor(...PMRC_COLORS.amberBg);
              doc.setDrawColor(...PMRC_COLORS.amberBorder);
            } else if (bloco.variante === 'neutro') {
              doc.setFillColor(...PMRC_COLORS.surface);
              doc.setDrawColor(...PMRC_COLORS.border);
            } else {
              doc.setFillColor(...PMRC_COLORS.navyLight);
              doc.setDrawColor(...PMRC_COLORS.navyBorder);
            }

            doc.setLineWidth(0.3);
            doc.roundedRect(15, y, maxW, boxH, 1.6, 1.6, 'FD');

            let innerY = y + 4.8;
            if (tituloBox) {
              doc.setFont('helvetica', 'bold');
              doc.setFontSize(8.2);
              doc.setTextColor(
                ...(bloco.variante === 'art299'
                  ? PMRC_COLORS.amberInk
                  : bloco.variante === 'neutro'
                    ? PMRC_COLORS.ink
                    : PMRC_COLORS.navyDark)
              );
              doc.text(tituloBox.toUpperCase(), 19.5, innerY);
              innerY += 4.8;
              linhasTextoSei.push(tituloBox.toUpperCase());
            }

            doc.setFont('helvetica', 'normal');
            doc.setFontSize(8.4);
            doc.setTextColor(
              ...(bloco.variante === 'art299'
                ? PMRC_COLORS.amberInk
                : bloco.variante === 'neutro'
                  ? PMRC_COLORS.slate
                  : PMRC_COLORS.navyDark)
            );
            doc.text(lines, 19.5, innerY);
            y += boxH + 4.5;
            linhasTextoSei.push(texto, '');
            break;
          }

          case 'assinaturas': {
            const assinantes = bloco.assinantes.filter((a) => a.nome.trim() || a.cargo.trim());
            const alturaNec = (bloco.mostrarData ? 12 : 0) + (assinantes.length > 0 ? 28 : 0);
            y = garantirEspacoPagina(doc, y, alturaNec + 4);

            if (bloco.mostrarData) {
              const dtTxt = formatarDataExtensoPTBR(ctx.custom.dataEmissaoIso, 'Rio Claro, RJ');
              doc.setFont('helvetica', 'normal');
              doc.setFontSize(9.5);
              doc.setTextColor(...PMRC_COLORS.ink);
              doc.text(dtTxt, pageWidth / 2, y + 4, { align: 'center' });
              y += 12;
              linhasTextoSei.push(dtTxt, '');
            }

            if (assinantes.length > 0) {
              const count = Math.min(3, assinantes.length);
              const sigY = y + 12;
              const gap = 10;
              const slotW =
                count === 1 ? Math.min(92, maxW * 0.6) : (maxW - gap * (count - 1)) / count;
              const startX =
                count === 1 ? (pageWidth - slotW) / 2 : 15;

              assinantes.slice(0, 3).forEach((ass, idx) => {
                const sx = startX + idx * (slotW + gap);
                const centerX = sx + slotW / 2;
                const nome = rv(ass.nome).trim();
                const cargo = rv(ass.cargo).trim();
                const detalhe = rv(ass.detalhe).trim();

                doc.setDrawColor(...PMRC_COLORS.ink);
                doc.setLineWidth(0.35);
                doc.line(sx, sigY, sx + slotW, sigY);

                doc.setFont('helvetica', 'bold');
                doc.setFontSize(9);
                doc.setTextColor(...PMRC_COLORS.ink);
                doc.text(doc.splitTextToSize(nome, slotW + 4)[0] || nome, centerX, sigY + 4.6, {
                  align: 'center',
                });

                if (cargo) {
                  doc.setFont('helvetica', 'normal');
                  doc.setFontSize(8.2);
                  doc.setTextColor(...PMRC_COLORS.slate);
                  doc.text(
                    doc.splitTextToSize(cargo, slotW + 4)[0] || cargo,
                    centerX,
                    sigY + 8.8,
                    { align: 'center' }
                  );
                }

                if (detalhe) {
                  doc.setFont('helvetica', 'normal');
                  doc.setFontSize(7.6);
                  doc.setTextColor(...PMRC_COLORS.muted);
                  doc.text(
                    doc.splitTextToSize(detalhe, slotW + 4)[0] || detalhe,
                    centerX,
                    sigY + 12.6,
                    { align: 'center' }
                  );
                }

                linhasTextoSei.push([nome, cargo, detalhe].filter(Boolean).join(' — '));
              });

              y = sigY + 18;
            }
            break;
          }
        }
      }

      aplicarRodapeInstitucional(doc, ctx.custom.dataEmissaoIso, rodapeResolvido);
      return {
        blob: doc.output('blob'),
        paginas: doc.getNumberOfPages(),
      };
    }
  );

  return {
    blob,
    nomeArquivo: `${sanitizarNomeArquivo(tituloResolvido) || 'Formulario_PMRC'}.pdf`,
    titulo: tituloResolvido,
    subtitulo: subtituloResolvido || blueprint.descricao || 'Formulário personalizado SGRH-PMRC',
    textoSei: linhasTextoSei.join('\n').trim(),
    paginas,
  };
}
