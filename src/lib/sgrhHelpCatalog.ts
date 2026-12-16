import type { NavSectionId } from '../components/SidebarLayout.tsx';
import type { UsuarioPerfil } from '../types/database.ts';

// =============================================================================
// CATÁLOGO OFICIAL DE DICAS & ALVOS VISUAIS DO SGRH (PMRC — RIO CLARO/RJ)
// Compartilhado entre o Guia Visual Interativo (balões piscando) e o Backend IA
// =============================================================================

export interface DicaSgrhItem {
  id: string;
  modulo: NavSectionId | 'global';
  titulo: string;
  texto: string;
  perfilMinimo?: 'todos' | 'rh' | 'admin';
}

export const DICAS_SGRH: DicaSgrhItem[] = [
  // Navegação principal (Sidebar)
  {
    id: 'nav-dashboard',
    modulo: 'global',
    titulo: 'Painel Executivo',
    texto: 'Veja indicadores consolidados de concursos, vagas, estágios, apenados e alertas do mês.',
  },
  {
    id: 'nav-convocacoes',
    modulo: 'global',
    titulo: 'Convocações e Processos / Pleitos',
    texto: 'Gerencie processos/pleitos das secretarias, sugestão IA de lotes por edital, alternância Ampla/Cota/PcD, desconvocações, Receita/TCE e lotes oficiais.',
  },
  {
    id: 'nav-concursos',
    modulo: 'global',
    titulo: 'Concursos e Posse',
    texto: 'Consulte e edite candidatos por edital (incluindo data de nascimento), fotos 3x4 do Drive, consultas Receita/TCE e registro de posse (ponte SGEP).',
  },
  {
    id: 'nav-documentos',
    modulo: 'global',
    titulo: 'Central de Documentos',
    texto: 'Gere 35 formulários oficiais (Banco do Brasil S/A, Publicidade por lote/dia, Declarações), kits ZIP, HTML para SEI e envie ao Docs PMRC.',
  },
  {
    id: 'nav-estagios',
    modulo: 'global',
    titulo: 'Estágios (CIEE)',
    texto: 'Controle de frequência diária, folha em lote, Memorando de Pagamento, filtro clicável Sem Tutor, contratos/TCE, teto 24m/PcD e Transparência.',
  },
  {
    id: 'nav-apenados',
    modulo: 'global',
    titulo: 'Serviços Comunitários (TJ-RJ)',
    texto: 'Cadastre prestadores do TJ-RJ, lance frequência mensal com validação de CPF e acompanhe saldo de horas.',
  },
  {
    id: 'nav-importador',
    modulo: 'global',
    titulo: 'Importar Planilhas / Access',
    texto: 'Importe planilhas Excel/CSV ou bancos Microsoft Access (.accdb/.mdb), incluindo estagiários completos e contratos/TCE sem duplicação.',
  },
  {
    id: 'nav-configuracoes',
    modulo: 'global',
    titulo: 'Configurações, Higienização e LGPD',
    texto: 'Gerencie usuários RBAC, Higienização/Unificação de Nomes em lote, Cargos & Vagas, feriados municipais, assinantes, temas e auditoria LGPD.',
  },

  // Cabeçalho global
  {
    id: 'btn-guia-ajuda',
    modulo: 'global',
    titulo: 'Guia Completo & Manual A4',
    texto: 'Abra o Guia de Orientações passo a passo, FAQ pesquisável, chat IA e impressão do Manual A4.',
  },
  {
    id: 'btn-ajuda-ia-flutuante',
    modulo: 'global',
    titulo: 'Ajuda IA Unificada (Texto, Print & Guia Visual)',
    texto: 'Abra o botão flutuante Ajuda IA para tirar dúvidas, colar prints (Ctrl+V), capturar a tela, diagnosticar campos ou ativar balões piscando.',
  },
  {
    id: 'btn-sair-sistema',
    modulo: 'global',
    titulo: 'Sair com Segurança',
    texto: 'Encerra sua sessão autenticada e limpa o cache local ao finalizar o expediente.',
  },

  // Central de Documentos & Estúdio PMRC
  {
    id: 'tab-docs-estudio',
    modulo: 'documentos',
    titulo: 'Estúdio & Visualizador (35 Modelos)',
    texto: 'Escolha entre 35 formulários e relatórios oficiais com pré-visualização instantânea do PDF na tela.',
  },
  {
    id: 'tab-docs-expedientes',
    modulo: 'documentos',
    titulo: 'Expedientes Salvos',
    texto: 'Consulte o histórico de ofícios, portarias e convocações registrados e acompanhe protocolos do Docs PMRC.',
  },
  {
    id: 'btn-expediente-livre',
    modulo: 'documentos',
    titulo: 'Emitir Expediente Livre',
    texto: 'Crie Portarias, Certidões (CTS), Declarações, Despachos, Termos de Posse ou Convocações sob medida.',
  },
  {
    id: 'filtro-docs-busca',
    modulo: 'documentos',
    titulo: 'Buscar Formulário ou Expediente',
    texto: 'Filtre rapidamente por nome do formulário, assunto, número, candidato ou processo SEI.',
  },
  {
    id: 'btn-kits-zip',
    modulo: 'documentos',
    titulo: 'Pacotes ZIP em 1 Clique',
    texto: 'Baixe kits completos (Admissional, Contratação, Heteroidentificação ou Transparência Estágios) em um único ZIP.',
  },
  {
    id: 'btn-baixar-pdf',
    modulo: 'documentos',
    titulo: 'Baixar PDF Oficial',
    texto: 'Faz o download do PDF oficial em alta resolução com Brasão da Prefeitura Municipal de Rio Claro/RJ.',
  },
  {
    id: 'btn-copiar-sei',
    modulo: 'documentos',
    titulo: 'Copiar HTML Limpo para o SEI',
    texto: 'Copia o texto formatado em HTML limpo pronto para colar diretamente no editor do SEI.',
  },
  {
    id: 'btn-registrar-central',
    modulo: 'documentos',
    titulo: 'Registrar na Central',
    texto: 'Salva o documento emitido no histórico do sistema e vincula automaticamente ao candidato quando aplicável.',
  },
  {
    id: 'btn-enviar-docs-pmrc',
    modulo: 'documentos',
    titulo: 'Enviar ao Docs PMRC (PMRC-BRIDGE v1)',
    texto: 'Envia o documento + PDF (até 8 MB) ao sistema central Docs PMRC com protocolo oficial e hash SHA-256.',
  },
  {
    id: 'btn-exportar-pmrc-json',
    modulo: 'documentos',
    titulo: 'Exportar Pacote Offline (.pmrc.json)',
    texto: 'Baixa o pacote portátil PMRC_BRIDGE_V1 para importação manual no Docs PMRC caso a chave online não esteja ativa.',
  },
  {
    id: 'campo-processo-sei',
    modulo: 'documentos',
    titulo: 'Processo SEI (NUP)',
    texto: 'Informe o número único de protocolo (NUP) do SEI para constar no cabeçalho do PDF e nos metadados do Docs PMRC.',
  },

  // Modal Docs PMRC
  {
    id: 'modal-pmrc-categoria',
    modulo: 'documentos',
    titulo: 'Categoria de Origem PMRC-BRIDGE',
    texto: 'Selecione entre Portaria de Pessoal, CTS, Declaração Funcional, Concessão de Benefício ou Termo de Posse.',
  },
  {
    id: 'modal-pmrc-enviar',
    modulo: 'documentos',
    titulo: 'Confirmar Envio ao Docs PMRC',
    texto: 'Executa a transmissão segura servidor-para-servidor e retorna o protocolo oficial e integridade SHA-256.',
  },

  // Estágios (CIEE) — Frequência, Lançamento em Lote e Memorando de Pagamento
  {
    id: 'tab-estagios-folha',
    modulo: 'estagios',
    titulo: 'Aba Frequência & Folha',
    texto: 'Painel guiado em 3 passos para receber folhas de ponto, lançar dias/faltas/recesso em lote e emitir o Memorando de Pagamento.',
  },
  {
    id: 'tab-estagios-estagiarios',
    modulo: 'estagios',
    titulo: 'Aba Estagiários & Contratos',
    texto: 'Gerencie cadastros, contratos, alertas do teto legal de 24 meses no CNPJ (exceção PcD) e Carta de Apresentação.',
  },
  {
    id: 'tab-estagios-tutores',
    modulo: 'estagios',
    titulo: 'Aba Tutores / Supervisores',
    texto: 'Cadastre e mantenha os supervisores de estágio vinculados a cada Secretaria (Art. 9º, III, Lei 11.788/2008).',
  },
  {
    id: 'btn-estagios-nova-competencia',
    modulo: 'estagios',
    titulo: 'Abrir Nova Competência',
    texto: 'Cria a competência mensal (Ano/Mês), escolhe a regra de cálculo e informa o Processo SEI (NUP).',
  },
  {
    id: 'btn-estagios-folhas-branco',
    modulo: 'estagios',
    titulo: 'Imprimir Folhas em Branco (PDF)',
    texto: 'Gera em 1 clique o PDF das folhas de frequência mensais com feriados de Rio Claro para assinatura nas Secretarias.',
  },
  {
    id: 'btn-estagios-carregar-ativos',
    modulo: 'estagios',
    titulo: 'Carregar Ativos (30d)',
    texto: 'Preenche automaticamente todos os estagiários ativos remunerados ainda não lançados com 30 dias integrais.',
  },
  {
    id: 'btn-estagios-receber-ponto',
    modulo: 'estagios',
    titulo: 'Receber Ponto (Visíveis)',
    texto: 'Marca todas as linhas filtradas como folha de ponto assinada recebida na data de hoje.',
  },
  {
    id: 'btn-estagios-conferir-visiveis',
    modulo: 'estagios',
    titulo: 'Conferir Visíveis',
    texto: 'Marca em lote todos os lançamentos ativos visíveis como conferidos e prontos para o Memorando de Pagamento.',
  },
  {
    id: 'btn-estagios-salvar-lote',
    modulo: 'estagios',
    titulo: 'Salvar Alterações em Lote',
    texto: 'Grava todas as edições de frequência e folha de uma só vez no banco e recalcula os totais do empenho.',
  },
  {
    id: 'btn-estagios-memorando',
    modulo: 'estagios',
    titulo: 'Estúdio do Memorando de Pagamento',
    texto: 'Abre a pré-visualização ao vivo do Memorando oficial em PDF (A4 paisagem), cópia SEI, Central de Documentos e envio ao Docs PMRC.',
  },
  {
    id: 'btn-estagios-finalizar-folha',
    modulo: 'estagios',
    titulo: 'Finalizar e Travar Folha',
    texto: 'Fecha a competência para auditoria e transparência (Admin RH pode reabrir se precisar de ajuste posterior).',
  },
  {
    id: 'btn-estagios-zip-transparencia',
    modulo: 'estagios',
    titulo: 'Pacote 4 PDFs Transparência (.zip)',
    texto: 'Baixa em ZIP os 4 relatórios oficiais da competência (Memorando FoPag, Relação por Secretaria LGPD, Fora da FoPag e Supervisor).',
  },

  // Convocações & Pleitos (Etapa 1)
  {
    id: 'conv-edital',
    modulo: 'convocacoes',
    titulo: 'Edital / Concurso',
    texto: 'Escolha o edital vigente para isolar os lotes, regras de alternância e texto de publicidade exclusivos desse concurso.',
  },
  {
    id: 'conv-cargo',
    modulo: 'convocacoes',
    titulo: 'Cargo do Edital',
    texto: 'Selecione o cargo do edital para ver o carrossel de vagas, a próxima lista (Ampla/Cota/PcD) e os candidatos disponíveis.',
  },
  {
    id: 'conv-processo-principal',
    modulo: 'convocacoes',
    titulo: 'Processo / Pleito para o Lote',
    texto: 'Escolha o processo da secretaria para preencher Edital, Cargo, Secretaria e SEI automaticamente e montar o lote em 1 clique.',
  },
];

export const DICAS_SGRH_MAP: Record<string, DicaSgrhItem> = Object.fromEntries(
  DICAS_SGRH.map((item) => [item.id, item])
);

export const DICAS_SGRH_VALID_IDS = new Set<string>(DICAS_SGRH.map((item) => item.id));

export interface PassoGuiadoIA {
  alvo: string;
  titulo: string;
  texto: string;
}

export interface ContextoTelaAnonimizado {
  modulo: NavSectionId;
  telaTitulo: string;
  abaAtiva?: string;
  resumoTela: string;
  perfilUsuario: string;
  secretariaUsuario?: string;
  camposVaziosObrigatorios: string[];
  camposInvalidos: string[];
  filtrosAtivos: string[];
  alvosVisiveis: string[];
}

/**
 * Escaneia o DOM em busca dos IDs/data-tip de DICAS_SGRH realmente visíveis na viewport atual.
 * 100% livre de dados pessoais.
 */
export function scanVisibleUiTargets(): string[] {
  if (typeof document === 'undefined') return [];
  const encontrados = new Set<string>();

  const elements = document.querySelectorAll<HTMLElement>('[data-tip], [id]');
  for (const el of Array.from(elements)) {
    const tipId = el.getAttribute('data-tip') || el.id;
    if (!tipId || !DICAS_SGRH_VALID_IDS.has(tipId)) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      encontrados.add(tipId);
    }
  }
  return Array.from(encontrados);
}

/**
 * Coleta metadados estruturados e 100% anonimizados da tela atual (sem ler valores de CPF,
 * saúde, salários ou nomes digitados nos inputs).
 */
export function coletarContextoTelaAnonimizado(params: {
  activeSection: NavSectionId;
  screenTitle: string;
  screenSummary: string;
  perfil: UsuarioPerfil;
}): ContextoTelaAnonimizado {
  const alvosVisiveis = scanVisibleUiTargets();
  const camposVaziosObrigatorios: string[] = [];
  const camposInvalidos: string[] = [];
  const filtrosAtivos: string[] = [];
  let abaAtiva: string | undefined;

  if (typeof document !== 'undefined') {
    // Detecta abas ativas via aria-selected ou botões estilizados ativos dentro de <main>
    const mainEl = document.querySelector('main');
    if (mainEl) {
      const tabSelecionada = mainEl.querySelector<HTMLElement>(
        '[role="tab"][aria-selected="true"], button[aria-pressed="true"]'
      );
      if (tabSelecionada?.textContent) {
        abaAtiva = tabSelecionada.textContent.trim().slice(0, 60);
      }

      // Inspeciona apenas RÓTULOS de campos obrigatórios vazios ou inválidos (NUNCA o valor digitado!)
      const inputs = mainEl.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
        'input, select, textarea'
      );
      for (const field of Array.from(inputs).slice(0, 60)) {
        const rect = field.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;

        const labelText = obterRotuloSeguroCampo(field);
        if (!labelText) continue;

        if (field.required && !field.value.trim()) {
          if (camposVaziosObrigatorios.length < 8) {
            camposVaziosObrigatorios.push(labelText);
          }
        } else if (typeof field.checkValidity === 'function' && !field.checkValidity()) {
          if (camposInvalidos.length < 6) {
            camposInvalidos.push(labelText);
          }
        }

        // Indica apenas que existe filtro preenchido (sem enviar o valor pesquisado por LGPD)
        const isSearchLike =
          field.type === 'search' ||
          labelText.toLowerCase().includes('buscar') ||
          labelText.toLowerCase().includes('filtrar');
        if (isSearchLike && field.value.trim().length > 0 && filtrosAtivos.length < 5) {
          filtrosAtivos.push(`${labelText} (ativo)`);
        }
      }
    }
  }

  return {
    modulo: params.activeSection,
    telaTitulo: params.screenTitle,
    abaAtiva,
    resumoTela: params.screenSummary.slice(0, 400),
    perfilUsuario: params.perfil.perfil,
    secretariaUsuario: params.perfil.secretaria || undefined,
    camposVaziosObrigatorios,
    camposInvalidos,
    filtrosAtivos,
    alvosVisiveis,
  };
}

function obterRotuloSeguroCampo(
  field: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
): string {
  const aria = field.getAttribute('aria-label');
  if (aria) return aria.trim().slice(0, 48);

  if (field.id) {
    const labelFor = document.querySelector(`label[for="${CSS.escape(field.id)}"]`);
    if (labelFor?.textContent) return labelFor.textContent.replace(/\*/g, '').trim().slice(0, 48);
  }

  const parentLabel = field.closest('div')?.querySelector('label');
  if (parentLabel?.textContent) {
    return parentLabel.textContent.replace(/\*/g, '').trim().slice(0, 48);
  }

  const placeholder = field.getAttribute('placeholder');
  if (placeholder) return placeholder.trim().slice(0, 48);

  return '';
}

/**
 * Extrai e remove o bloco oculto [[GUIA_BALOES]]...[[/GUIA_BALOES]] da resposta da IA,
 * validando cada passo contra o catálogo DICAS_SGRH (máximo 5 passos).
 */
export function extractGuidedSteps(rawText: string): {
  textoLimpo: string;
  passosGuiados: PassoGuiadoIA[];
} {
  if (!rawText) {
    return { textoLimpo: '', passosGuiados: [] };
  }

  const regex = /\[\[GUIA_BALOES\]\]([\s\S]*?)\[\[\/GUIA_BALOES\]\]/i;
  const match = rawText.match(regex);
  const textoLimpo = rawText.replace(regex, '').trim();

  if (!match || !match[1]) {
    return { textoLimpo, passosGuiados: [] };
  }

  try {
    const jsonRaw = match[1]
      .trim()
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```$/i, '')
      .trim();
    const parsed = JSON.parse(jsonRaw) as unknown;
    if (!Array.isArray(parsed)) {
      return { textoLimpo, passosGuiados: [] };
    }

    const vistos = new Set<string>();
    const passosGuiados: PassoGuiadoIA[] = [];

    for (const item of parsed) {
      if (passosGuiados.length >= 5) break;
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const alvo = typeof obj.alvo === 'string' ? obj.alvo.trim() : '';
      if (!alvo || !DICAS_SGRH_VALID_IDS.has(alvo) || vistos.has(alvo)) continue;

      const meta = DICAS_SGRH_MAP[alvo];
      const titulo =
        typeof obj.titulo === 'string' && obj.titulo.trim()
          ? obj.titulo.trim().slice(0, 60)
          : meta.titulo;
      const texto =
        typeof obj.texto === 'string' && obj.texto.trim()
          ? obj.texto.trim().slice(0, 200)
          : meta.texto;

      vistos.add(alvo);
      passosGuiados.push({ alvo, titulo, texto });
    }

    return { textoLimpo, passosGuiados };
  } catch {
    return { textoLimpo, passosGuiados: [] };
  }
}
