import JSZip from 'jszip';
import { formatarCPF } from './domainRules.ts';
import { gerarPdfConcursoPmrc } from './pmrcPdfConcursos.ts';
import { gerarPdfEstagioOuApenadoPmrc } from './pmrcPdfEstagiosApenados.ts';
import { gerarPdfCalendarioAnualPmrc } from './pmrcPdfCalendario.ts';
import {
  aplicarSubstituicoesEmTexto,
  executarComOverridesVisuais,
  sanitizarNomeArquivo,
  temVisualOverridesAtivos,
  type PmrcFormCategory,
  type PmrcFormContext,
  type PmrcFormId,
  type PmrcGeneratedDoc,
  type PmrcTargetMode,
} from './pmrcPdfPrimitives.ts';

export interface PmrcFormSpec {
  id: PmrcFormId;
  categoria: PmrcFormCategory;
  titulo: string;
  tituloCurto: string;
  descricao: string;
  targetMode: PmrcTargetMode;
  orientacao: 'retrato' | 'paisagem';
  paginasEstimadas: string;
  tags: string[];
  camposRelevantes: Array<
    | 'banco'
    | 'conta_salario'
    | 'secretaria'
    | 'comparecimento'
    | 'substituicao'
    | 'memorando'
    | 'edital_decreto'
    | 'comissao_afro'
    | 'foto_3x4'
    | 'competencia_estagio'
    | 'filtros_estagio'
    | 'lgpd_mascara'
    | 'fopag_layout'
    | 'estagio_carta'
    | 'ciee_vaga'
    | 'calendario_anual'
  >;
}

export const CATEGORIAS_PMRC_DOCS: Array<{
  id: PmrcFormCategory | 'todos';
  label: string;
  descricao: string;
}> = [
  { id: 'todos', label: 'Todos (41)', descricao: 'Catálogo completo de formulários e relatórios PMRC' },
  {
    id: 'cartas_checklists',
    label: 'Cartas & Checklists (7)',
    descricao: 'Cartas de apresentação, abertura de conta Banco do Brasil S/A e checklists com Foto 3x4',
  },
  {
    id: 'declaracoes_termos',
    label: 'Declarações & Saúde (13)',
    descricao: 'Acumulação (2 págs), Bens, PAD, Parentesco, Questionário de Saúde (44 itens), Cota e Termos',
  },
  {
    id: 'convocacao_memorandos',
    label: 'Convocações & Memorandos (5)',
    descricao: 'Publicidade oficial, lista de presença em lote, Decreto, Contratação e Telegrama Correios',
  },
  {
    id: 'estagios_relatorios',
    label: 'Estágios & Relatórios (8)',
    descricao: 'Formulário CIEE, Carta de Apresentação, Conta-Salário BB, Folha de Ponto, Memorando FoPag e Relações',
  },
  {
    id: 'apenados_expedientes',
    label: 'Serviços Comunitários (7)',
    descricao: 'Relatório de Frequência do Apenado, Ofícios ao TJ-RJ, memorandos, despachos, termo e notificação',
  },
  {
    id: 'institucional_calendario',
    label: 'Calendário & Institucional (1)',
    descricao: 'Calendário Anual Oficial de Feriados e Pontos Facultativos vinculado ao Calendário do Sistema',
  },
];

export const CATALOGO_FORMULARIOS_PMRC: PmrcFormSpec[] = [
  // A. CARTAS & CHECKLISTS ADMISSIONAIS
  {
    id: 'solicitacao_abertura_conta',
    categoria: 'cartas_checklists',
    titulo: 'Solicitação de Abertura de Conta (Banco do Brasil S/A)',
    tituloCurto: 'Abertura de Conta BB',
    descricao: 'Ofício bancário oficial solicitando abertura de conta no Banco do Brasil S/A para depósito de proventos do ingressante, com valor do salário-base do cargo.',
    targetMode: 'candidato_unico',
    orientacao: 'retrato',
    paginasEstimadas: '1 pág',
    tags: ['Bancário', 'Banco do Brasil', 'Individual'],
    camposRelevantes: ['banco'],
  },
  {
    id: 'solicitacao_abertura_conta_servidor',
    categoria: 'cartas_checklists',
    titulo: 'Solicitação de Abertura de Conta-Salário — Servidor (Banco do Brasil)',
    tituloCurto: 'Conta-Salário Servidor (BB)',
    descricao: 'Declaração oficial ao Gerente do Banco do Brasil para abertura de conta-salário do servidor com dados cadastrais e vencimento.',
    targetMode: 'candidato_unico',
    orientacao: 'retrato',
    paginasEstimadas: '1 pág',
    tags: ['Bancário', 'Banco do Brasil', 'Servidor'],
    camposRelevantes: ['conta_salario'],
  },
  {
    id: 'carta_apresentacao_efetivo',
    categoria: 'cartas_checklists',
    titulo: 'Carta de Apresentação — Concurso Efetivo',
    tituloCurto: 'Apresentação Efetivo',
    descricao: 'Apresenta candidato aprovado em concurso público ao Secretário da pasta de lotação.',
    targetMode: 'candidato_unico',
    orientacao: 'retrato',
    paginasEstimadas: '1 pág',
    tags: ['Efetivo', 'Individual'],
    camposRelevantes: ['secretaria'],
  },
  {
    id: 'carta_apresentacao_temporario_sp',
    categoria: 'cartas_checklists',
    titulo: 'Carta de Apresentação — Temporária (Sem Prejuízo ao Concurso)',
    tituloCurto: 'Apresentação Temp. s/ Prejuízo',
    descricao: 'Apresentação para substituição temporária assegurando a ordem na lista do concurso efetivo.',
    targetMode: 'candidato_unico',
    orientacao: 'retrato',
    paginasEstimadas: '1 pág',
    tags: ['Temporário', 'Sem Prejuízo'],
    camposRelevantes: ['secretaria'],
  },
  {
    id: 'carta_apresentacao_temporario_15d',
    categoria: 'cartas_checklists',
    titulo: 'Carta de Apresentação — Temporária (Prazo 15 dias Exames/ASO)',
    tituloCurto: 'Apresentação Temp. 15d ASO',
    descricao: 'Apresentação temporária com cláusula de entrega obrigatória de exames e ASO em 15 dias.',
    targetMode: 'candidato_unico',
    orientacao: 'retrato',
    paginasEstimadas: '1 pág',
    tags: ['Temporário', '15 dias ASO'],
    camposRelevantes: ['secretaria', 'edital_decreto'],
  },
  {
    id: 'checklist_processo_admissional',
    categoria: 'cartas_checklists',
    titulo: 'Checklist de Processo Admissional — Concurso / Efetivo (a–aa)',
    tituloCurto: 'Checklist Efetivo (a–aa)',
    descricao: 'Checklist completo alfabético (27 itens, incl. Exames Médicos Admissionais), 4 verificações internas DRH/TCE e quadro Foto 3x4.',
    targetMode: 'candidato_unico',
    orientacao: 'retrato',
    paginasEstimadas: '1-2 págs',
    tags: ['Foto 3x4', 'a–aa', 'Exames Médicos', 'Efetivo'],
    camposRelevantes: ['secretaria', 'foto_3x4'],
  },
  {
    id: 'checklist_documentos_contratados',
    categoria: 'cartas_checklists',
    titulo: 'Relação de Documentos para Admissão de Contratados',
    tituloCurto: 'Checklist Contratados',
    descricao: 'Relação de conferência documental (15 itens) com quadro Foto 3x4 e assinatura do contratado.',
    targetMode: 'candidato_unico',
    orientacao: 'retrato',
    paginasEstimadas: '1 pág',
    tags: ['Foto 3x4', 'Temporário'],
    camposRelevantes: ['secretaria', 'foto_3x4'],
  },

  // B. DECLARAÇÕES, SAÚDE & TERMOS DO CANDIDATO
  {
    id: 'declaracao_nao_acumulacao',
    categoria: 'declaracoes_termos',
    titulo: 'Declaração de Não Acumulação de Cargo (com Anexo CF/88)',
    tituloCurto: 'Não Acumulação (2 págs)',
    descricao: 'Declaração oficial completa em 2 páginas com transcrição integral do Art. 37 XVI/XVII/§10 e EC 41/2003.',
    targetMode: 'candidato_unico',
    orientacao: 'retrato',
    paginasEstimadas: '2 págs',
    tags: ['2 págs', 'Art. 299', 'LGPD'],
    camposRelevantes: [],
  },
  {
    id: 'declaracao_bens',
    categoria: 'declaracoes_termos',
    titulo: 'Declaração de Bens e Valores',
    tituloCurto: 'Declaração de Bens',
    descricao: 'Formulário pautado de declaração patrimonial (Lei nº 8.429/1992), Art. 299 CP e autorização LGPD.',
    targetMode: 'candidato_unico',
    orientacao: 'retrato',
    paginasEstimadas: '1 pág',
    tags: ['Art. 299', 'LGPD'],
    camposRelevantes: [],
  },
  {
    id: 'declaracao_pad_nao_condenacao',
    categoria: 'declaracoes_termos',
    titulo: 'Declaração de Processo Administrativo Disciplinar (PAD)',
    tituloCurto: 'Declaração PAD / Idoneidade',
    descricao: 'Declaração de não condenação e inexistência de penalidade disciplinar em serviço público.',
    targetMode: 'candidato_unico',
    orientacao: 'retrato',
    paginasEstimadas: '1 pág',
    tags: ['Art. 299', 'LGPD'],
    camposRelevantes: [],
  },
  {
    id: 'declaracao_parentesco',
    categoria: 'declaracoes_termos',
    titulo: 'Declaração de Parentesco (Antinepotismo)',
    tituloCurto: 'Declaração de Parentesco',
    descricao: 'Declaração exigida para contratados e comissionados conforme Súmula Vinculante 13 do STF.',
    targetMode: 'candidato_unico',
    orientacao: 'retrato',
    paginasEstimadas: '1 pág',
    tags: ['Antinepotismo', 'LGPD'],
    camposRelevantes: [],
  },
  {
    id: 'declaracao_residencia',
    categoria: 'declaracoes_termos',
    titulo: 'Declaração de Residência',
    tituloCurto: 'Declaração de Residência',
    descricao: 'Comprovação de endereço preenchida automaticamente pelo cadastro com Art. 299 CP e LGPD.',
    targetMode: 'candidato_unico',
    orientacao: 'retrato',
    paginasEstimadas: '1 pág',
    tags: ['Art. 299', 'LGPD'],
    camposRelevantes: [],
  },
  {
    id: 'declaracao_ciencia_enfermidade',
    categoria: 'declaracoes_termos',
    titulo: 'Declaração de Ciência e Concordância (Enfermidade Pré-Existente)',
    tituloCurto: 'Ciência Enfermidade (Lei 264)',
    descricao: 'Declaração estatutária (Lei Municipal nº 264/2003) sobre enfermidade pré-existente e ASO.',
    targetMode: 'candidato_unico',
    orientacao: 'retrato',
    paginasEstimadas: '1 pág',
    tags: ['Lei 264/2003', 'LGPD'],
    camposRelevantes: [],
  },
  {
    id: 'declaracao_responsabilizacao_exames',
    categoria: 'declaracoes_termos',
    titulo: 'Declaração de Responsabilização — Exames Médicos (15 dias)',
    tituloCurto: 'Responsab. Exames (15d)',
    descricao: 'Compromisso de entrega de exames da Portaria 041/2024 e ASO em 15 dias sob pena de rescisão.',
    targetMode: 'candidato_unico',
    orientacao: 'retrato',
    paginasEstimadas: '1 pág',
    tags: ['Portaria 041/24', 'Temporário'],
    camposRelevantes: ['edital_decreto'],
  },
  {
    id: 'declaracao_comparecimento',
    categoria: 'declaracoes_termos',
    titulo: 'Declaração de Comparecimento (Comprovante Individual DRH)',
    tituloCurto: 'Comprovante Comparecimento',
    descricao: 'Atestado de presença assinado pelo DRH informando data e horário de comparecimento do candidato.',
    targetMode: 'candidato_unico',
    orientacao: 'retrato',
    paginasEstimadas: '1 pág',
    tags: ['DRH', 'Presença'],
    camposRelevantes: ['comparecimento'],
  },
  {
    id: 'questionario_saude_admissional',
    categoria: 'declaracoes_termos',
    titulo: 'Questionário de Saúde para Exames Admissionais (44 Itens)',
    tituloCurto: 'Questionário de Saúde (44)',
    descricao: 'Formulário médico completo com 44 perguntas + item 31.1, campos de especificação, Art. 299 e LGPD.',
    targetMode: 'candidato_unico',
    orientacao: 'retrato',
    paginasEstimadas: '2 págs',
    tags: ['44 itens', '2 págs', 'LGPD'],
    camposRelevantes: [],
  },
  {
    id: 'autodeclaracao_cor_raca',
    categoria: 'declaracoes_termos',
    titulo: 'Autodeclaração de Cor / Raça — Candidato (Lei nº 12.990/2014)',
    tituloCurto: 'Autodeclaração Cor/Raça',
    descricao: 'Autodeclaração de candidato preto/pardo para procedimento complementar de heteroidentificação.',
    targetMode: 'candidato_unico',
    orientacao: 'retrato',
    paginasEstimadas: '1 pág',
    tags: ['Cota Racial', 'LGPD'],
    camposRelevantes: [],
  },
  {
    id: 'parecer_comissao_afro',
    categoria: 'declaracoes_termos',
    titulo: 'Parecer da Comissão de Verificação de Afro-Descendência',
    tituloCurto: 'Parecer Heteroidentificação',
    descricao: 'Parecer colegiado (Portaria nº 452/2019) com resultado fenotípico e 3 assinaturas da comissão.',
    targetMode: 'candidato_unico',
    orientacao: 'retrato',
    paginasEstimadas: '1 pág',
    tags: ['Comissão', 'Cota Racial'],
    camposRelevantes: ['comissao_afro'],
  },
  {
    id: 'termo_ciencia_contratacao_temp',
    categoria: 'declaracoes_termos',
    titulo: 'Termo de Ciência e Interesse em Contratação Temporária',
    tituloCurto: 'Ciência Interesse Temp.',
    descricao: 'Manifestação expressa de desejo/recusa de contrato temporário sem prejuízo ao concurso efetivo.',
    targetMode: 'candidato_unico',
    orientacao: 'retrato',
    paginasEstimadas: '1 pág',
    tags: ['Temporário', 'LGPD'],
    camposRelevantes: ['secretaria'],
  },
  {
    id: 'termo_desistencia_definitiva',
    categoria: 'declaracoes_termos',
    titulo: 'Termo de Desistência Definitiva (com 2 Testemunhas)',
    tituloCurto: 'Termo de Desistência',
    descricao: 'Renúncia formal e irretratável à vaga com campos para candidato e duas testemunhas.',
    targetMode: 'candidato_unico',
    orientacao: 'retrato',
    paginasEstimadas: '1 pág',
    tags: ['Desistência', 'Testemunhas'],
    camposRelevantes: [],
  },

  // C. CONVOCAÇÃO, LOTE & MEMORANDOS
  {
    id: 'publicidade_convocacao_lote',
    categoria: 'convocacao_memorandos',
    titulo: 'Publicidade de Convocação do Concurso Público (Diário Oficial)',
    tituloCurto: 'Publicidade Convocação (Lote)',
    descricao: 'Ato oficial assinado pelo Prefeito com tabela de todos os convocados selecionados para publicação.',
    targetMode: 'candidatos_lote',
    orientacao: 'retrato',
    paginasEstimadas: '1+ págs',
    tags: ['Lote', 'Diário Oficial'],
    camposRelevantes: ['edital_decreto', 'comparecimento'],
  },
  {
    id: 'termo_comparecimento_lote',
    categoria: 'convocacao_memorandos',
    titulo: 'Termo de Comparecimento e Retirada de Portaria (Lista em Lote)',
    tituloCurto: 'Lista Presença / Portaria',
    descricao: 'Lista paisagem de assinatura de comparecimento e retirada de cópia da Portaria 802/2024.',
    targetMode: 'candidatos_lote',
    orientacao: 'paisagem',
    paginasEstimadas: '1+ págs',
    tags: ['Lote', 'Paisagem'],
    camposRelevantes: ['edital_decreto', 'comparecimento'],
  },
  {
    id: 'memorando_edicao_decreto',
    categoria: 'convocacao_memorandos',
    titulo: 'Memorando para Edição de Decreto (Desistentes / Não Comparecimentos)',
    tituloCurto: 'Memorando Edição Decreto',
    descricao: 'Memorando DRH→SMA consolidando tabela de desistentes e ausentes para decreto de eliminação.',
    targetMode: 'candidatos_lote',
    orientacao: 'retrato',
    paginasEstimadas: '1+ págs',
    tags: ['Lote', 'Memorando'],
    camposRelevantes: ['memorando', 'edital_decreto'],
  },
  {
    id: 'memorando_contratacao_prazo_det',
    categoria: 'convocacao_memorandos',
    titulo: 'Memorando de Processo de Contratação por Prazo Determinado',
    tituloCurto: 'Memo Admissão / Substituição',
    descricao: 'Memorando DRH→SMA com processo/fls, prazo inicial e bloco completo de servidor substituído.',
    targetMode: 'candidato_unico',
    orientacao: 'retrato',
    paginasEstimadas: '1 pág',
    tags: ['Memorando', 'Substituição'],
    camposRelevantes: ['memorando', 'secretaria', 'substituicao'],
  },
  {
    id: 'telegrama_correios_ps',
    categoria: 'convocacao_memorandos',
    titulo: 'Telegrama Pré-Pago Correios c/ Recibo (Individual ou Lote)',
    tituloCurto: 'Telegrama Correios (AR)',
    descricao: 'Layout oficial Correios com Pedido de Confirmação (AR), texto de convocação e recibo destacável.',
    targetMode: 'candidatos_lote',
    orientacao: 'retrato',
    paginasEstimadas: '1 pág/cand',
    tags: ['Lote', 'Correios AR'],
    camposRelevantes: ['comparecimento', 'edital_decreto'],
  },

  // D. ESTÁGIOS (CIEE) & RELATÓRIOS GERENCIAIS
  {
    id: 'ciee_abertura_vaga_estagio',
    categoria: 'estagios_relatorios',
    titulo: 'Formulário CIEE — Abertura de Vaga / Marcação de Contrato',
    tituloCurto: 'CIEE Abertura de Vaga',
    descricao: 'Formulário oficial CIEE completo (Dados da Empresa, Oportunidade, Supervisor/Tutor e Estudante) pronto para protocolo.',
    targetMode: 'estagiario_unico',
    orientacao: 'retrato',
    paginasEstimadas: '1 pág',
    tags: ['CIEE', 'Admissão', 'Estágio'],
    camposRelevantes: ['ciee_vaga', 'estagio_carta'],
  },
  {
    id: 'carta_apresentacao_estagiario',
    categoria: 'estagios_relatorios',
    titulo: 'Carta de Apresentação de Estagiário (Secretaria / Setor)',
    tituloCurto: 'Carta Apresentação Estágio',
    descricao: 'Apresenta o estagiário ao Secretário Municipal informando curso, tutor, vigência do contrato, setor e carga horária legal.',
    targetMode: 'estagiario_unico',
    orientacao: 'retrato',
    paginasEstimadas: '1 pág',
    tags: ['Estágio', 'Apresentação', 'Lei 11.788'],
    camposRelevantes: ['estagio_carta'],
  },
  {
    id: 'solicitacao_abertura_conta_estagiario',
    categoria: 'estagios_relatorios',
    titulo: 'Solicitação de Abertura de Conta-Salário — Estagiário (Banco do Brasil)',
    tituloCurto: 'Conta-Salário Estagiário (BB)',
    descricao: 'Ofício bancário oficial ao Gerente do Banco do Brasil (Ag. 2539-9) para abertura de conta-salário de bolsa-auxílio.',
    targetMode: 'estagiario_unico',
    orientacao: 'retrato',
    paginasEstimadas: '1 pág',
    tags: ['Bancário', 'Banco do Brasil', 'Estágio'],
    camposRelevantes: ['conta_salario'],
  },
  {
    id: 'folha_frequencia_estagiario',
    categoria: 'estagios_relatorios',
    titulo: 'Folha de Frequência Mensal do Estágio (Auto-Calendário)',
    tituloCurto: 'Folha Frequência Estágio',
    descricao: 'Calendário automático do mês destacando sábados, domingos e feriados de Rio Claro (1 ou lote).',
    targetMode: 'estagiario_unico',
    orientacao: 'retrato',
    paginasEstimadas: '1 pág/est',
    tags: ['Calendário', 'Individual/Lote'],
    camposRelevantes: ['competencia_estagio', 'filtros_estagio'],
  },
  {
    id: 'memorando_fopag_estagiarios',
    categoria: 'estagios_relatorios',
    titulo: 'Memorando da Folha de Pagamento de Estagiários (FoPag + CIEE)',
    tituloCurto: 'Memorando FoPag + CIEE',
    descricao: 'Memorando oficial DRH→DP em fichas analíticas (padrão PMRC) ou tabela paisagem com status colorido e totalizador CIEE.',
    targetMode: 'estagiarios_relatorio',
    orientacao: 'retrato',
    paginasEstimadas: '1+ págs',
    tags: ['FoPag', 'CIEE', 'Financeiro'],
    camposRelevantes: ['memorando', 'competencia_estagio', 'fopag_layout', 'lgpd_mascara'],
  },
  {
    id: 'relacao_estagiarios_secretaria',
    categoria: 'estagios_relatorios',
    titulo: 'Relação de Estagiários por Secretaria — Ativos Completo',
    tituloCurto: 'Relação por Secretaria',
    descricao: 'Relatório agrupado por Secretaria com subtotais, total geral e CPF mascarado LGPD.',
    targetMode: 'estagiarios_relatorio',
    orientacao: 'paisagem',
    paginasEstimadas: '1+ págs',
    tags: ['Paisagem', 'LGPD', 'Transparência'],
    camposRelevantes: ['competencia_estagio', 'filtros_estagio', 'lgpd_mascara'],
  },
  {
    id: 'relacao_estagiarios_fora_fopag',
    categoria: 'estagios_relatorios',
    titulo: 'Relação por Secretaria — Ativos Fora da Folha de Pagamento',
    tituloCurto: 'Ativos Fora da FoPag',
    descricao: 'Auditoria de estagiários ativos sem remuneração lançada na competência selecionada.',
    targetMode: 'estagiarios_relatorio',
    orientacao: 'paisagem',
    paginasEstimadas: '1+ págs',
    tags: ['Paisagem', 'Auditoria'],
    camposRelevantes: ['competencia_estagio', 'filtros_estagio', 'lgpd_mascara'],
  },
  {
    id: 'relacao_estagiarios_supervisor',
    categoria: 'estagios_relatorios',
    titulo: 'Relação de Estagiários por Supervisor / Tutor',
    tituloCurto: 'Relação por Supervisor',
    descricao: 'Distribuição por supervisor com alerta automático caso exceda o limite legal de 10 estagiários.',
    targetMode: 'estagiarios_relatorio',
    orientacao: 'paisagem',
    paginasEstimadas: '1+ págs',
    tags: ['Paisagem', 'Lei 11.788'],
    camposRelevantes: ['competencia_estagio', 'filtros_estagio', 'lgpd_mascara'],
  },

  // E. SERVIÇOS COMUNITÁRIOS (APENADOS / TJ-RJ)
  {
    id: 'apenado_relatorio_frequencia',
    categoria: 'apenados_expedientes',
    titulo: 'Serviços Comunitários — Relatório de Frequência do Apenado',
    tituloCurto: 'Relatório Frequência Apenado',
    descricao: 'Extrato analítico mensal por ano/mês com soma de horas cumpridas, dias trabalhados, pena, processo TJ-RJ e totalizador oficial.',
    targetMode: 'apenado_unico',
    orientacao: 'retrato',
    paginasEstimadas: '1+ págs',
    tags: ['TJ-RJ', 'Frequência', 'Relatório'],
    camposRelevantes: ['lgpd_mascara'],
  },
  {
    id: 'apenado_oficio',
    categoria: 'apenados_expedientes',
    titulo: 'Serviços Comunitários — Ofício ao Juízo (TJ-RJ)',
    tituloCurto: 'Ofício ao Juízo (TJ-RJ)',
    descricao: 'Ofício institucional reportando cumprimento de carga horária e situação ao Juiz de Direito.',
    targetMode: 'apenado_unico',
    orientacao: 'retrato',
    paginasEstimadas: '1 pág',
    tags: ['TJ-RJ', 'Ofício'],
    camposRelevantes: ['memorando'],
  },
  {
    id: 'apenado_oficio_frequencia',
    categoria: 'apenados_expedientes',
    titulo: 'Serviços Comunitários — Ofício de Remessa de Frequência',
    tituloCurto: 'Ofício Remessa Frequência',
    descricao: 'Ofício de envio mensal das folhas de frequência assinadas ao Tribunal de Justiça.',
    targetMode: 'apenado_unico',
    orientacao: 'retrato',
    paginasEstimadas: '1 pág',
    tags: ['TJ-RJ', 'Frequência'],
    camposRelevantes: ['memorando'],
  },
  {
    id: 'apenado_memorando',
    categoria: 'apenados_expedientes',
    titulo: 'Serviços Comunitários — Memorando de Encaminhamento',
    tituloCurto: 'Memo Encaminhamento PSC',
    descricao: 'Encaminhamento do prestador à Secretaria/Setor municipal com carga horária e prazo.',
    targetMode: 'apenado_unico',
    orientacao: 'retrato',
    paginasEstimadas: '1 pág',
    tags: ['PSC', 'Memorando'],
    camposRelevantes: ['memorando'],
  },
  {
    id: 'apenado_despacho',
    categoria: 'apenados_expedientes',
    titulo: 'Serviços Comunitários — Despacho em Processo / SEI',
    tituloCurto: 'Despacho PSC',
    descricao: 'Despacho técnico DRH para instrução de processo administrativo ou judicial.',
    targetMode: 'apenado_unico',
    orientacao: 'retrato',
    paginasEstimadas: '1 pág',
    tags: ['PSC', 'SEI'],
    camposRelevantes: ['memorando'],
  },
  {
    id: 'apenado_termo_compromisso',
    categoria: 'apenados_expedientes',
    titulo: 'Serviços Comunitários — Termo de Compromisso do Prestador',
    tituloCurto: 'Termo Compromisso PSC',
    descricao: 'Termo de ciência e compromisso assinado pelo prestador e pela chefia do DRH.',
    targetMode: 'apenado_unico',
    orientacao: 'retrato',
    paginasEstimadas: '1 pág',
    tags: ['PSC', 'Assinatura'],
    camposRelevantes: [],
  },
  {
    id: 'apenado_telegrama',
    categoria: 'apenados_expedientes',
    titulo: 'Serviços Comunitários — Notificação / Telegrama de Comparecimento',
    tituloCurto: 'Notificação PSC',
    descricao: 'Notificação formal de comparecimento urgente ao DRH sob comunicação ao Juízo.',
    targetMode: 'apenado_unico',
    orientacao: 'retrato',
    paginasEstimadas: '1 pág',
    tags: ['PSC', 'Notificação'],
    camposRelevantes: [],
  },
  // F. INSTITUCIONAL & CALENDÁRIO ANUAL
  {
    id: 'calendario_feriados_anual',
    categoria: 'institucional_calendario',
    titulo: 'Calendário de Feriados e Pontos Facultativos (Anual)',
    tituloCurto: 'Calendário Anual PMRC',
    descricao:
      'Calendário oficial anual em paisagem vinculado ao Calendário do Sistema (feriados nacionais, estaduais RJ, municipais de Rio Claro e pontos facultativos), atualizado dinamicamente por ano.',
    targetMode: 'calendario_anual',
    orientacao: 'paisagem',
    paginasEstimadas: '1 pág',
    tags: ['Calendário', 'Feriados', 'Pontos Facultativos', 'Anual'],
    camposRelevantes: ['calendario_anual'],
  },
];

export async function gerarDocumentoPmrc(
  formId: PmrcFormId,
  ctx: PmrcFormContext
): Promise<PmrcGeneratedDoc> {
  const res = await executarComOverridesVisuais(
    ctx.visualOverrides,
    ctx.fotoCandidatoDataUrl,
    async () => {
      if (formId === 'calendario_feriados_anual') {
        return gerarPdfCalendarioAnualPmrc(ctx);
      }

      const resConcurso = await gerarPdfConcursoPmrc(formId, ctx);
      if (resConcurso) return resConcurso;

      const resEstagioApenado = await gerarPdfEstagioOuApenadoPmrc(formId, ctx);
      if (resEstagioApenado) return resEstagioApenado;

      throw new Error(`Formulário "${formId}" não encontrado no motor de documentos PMRC.`);
    }
  );

  const ov = ctx.visualOverrides;
  if (!temVisualOverridesAtivos(ov) || !ov) return res;

  const tituloFinal = ov.tituloCustom?.trim() || aplicarSubstituicoesEmTexto(res.titulo, ov.substituicoesTexto);
  const subtituloFinal =
    ov.subtituloCustom?.trim() || aplicarSubstituicoesEmTexto(res.subtitulo, ov.substituicoesTexto);
  let textoSeiFinal = aplicarSubstituicoesEmTexto(res.textoSei, ov.substituicoesTexto);
  if (ov.notaAdicionalCorpo?.trim()) {
    const tituloAd = ov.notaAdicionalTitulo?.trim() || 'OBSERVAÇÕES E CLÁUSULAS COMPLEMENTARES';
    textoSeiFinal = `${textoSeiFinal}\n\n${tituloAd.toUpperCase()}\n${ov.notaAdicionalCorpo.trim()}`;
  }
  const nomeArquivoFinal = ov.tituloCustom?.trim()
    ? `${sanitizarNomeArquivo(ov.tituloCustom.trim())}.pdf`
    : res.nomeArquivo;

  return {
    ...res,
    titulo: tituloFinal,
    subtitulo: subtituloFinal,
    textoSei: textoSeiFinal,
    nomeArquivo: nomeArquivoFinal,
    paginas: ov.notaAdicionalCorpo?.trim() ? res.paginas + 1 : res.paginas,
  };
}

// =============================================================================
// PACOTES ZIP EM 1 CLIQUE (KITS OPERACIONAIS COMPLETOS)
// =============================================================================

export type PmrcZipKitId =
  | 'kit_posse_efetivo'
  | 'kit_contratacao_temporaria'
  | 'kit_convocacao_lote'
  | 'kit_ingresso_estagiario'
  | 'kit_transparencia_estagios'
  | 'kit_servicos_comunitarios';

export interface PmrcZipKitSpec {
  id: PmrcZipKitId;
  titulo: string;
  descricao: string;
  itens: PmrcFormId[];
}

export const KITS_ZIP_PMRC: PmrcZipKitSpec[] = [
  {
    id: 'kit_posse_efetivo',
    titulo: 'Kit Posse Efetivo (11 PDFs)',
    descricao: 'Checklist a-z, Acumulação 2p, Bens, PAD, Residência, Enfermidade, Saúde 44, Conta Banco do Brasil S/A, Carta Efetivo (+ Cota se aplicável).',
    itens: [
      'checklist_processo_admissional',
      'declaracao_nao_acumulacao',
      'declaracao_bens',
      'declaracao_pad_nao_condenacao',
      'declaracao_residencia',
      'declaracao_ciencia_enfermidade',
      'questionario_saude_admissional',
      'solicitacao_abertura_conta_servidor',
      'solicitacao_abertura_conta',
      'carta_apresentacao_efetivo',
      'declaracao_comparecimento',
    ],
  },
  {
    id: 'kit_contratacao_temporaria',
    titulo: 'Kit Contrato Temporário (10 PDFs)',
    descricao: 'Checklist Contratados, Acumulação, Bens, Parentesco, Residência, Exames 15d, Termo Ciência, Conta Banco do Brasil S/A e Carta 15d.',
    itens: [
      'checklist_documentos_contratados',
      'declaracao_nao_acumulacao',
      'declaracao_bens',
      'declaracao_parentesco',
      'declaracao_residencia',
      'declaracao_responsabilizacao_exames',
      'termo_ciencia_contratacao_temp',
      'solicitacao_abertura_conta_servidor',
      'solicitacao_abertura_conta',
      'carta_apresentacao_temporario_15d',
    ],
  },
  {
    id: 'kit_convocacao_lote',
    titulo: 'Kit Convocação em Lote (3 PDFs)',
    descricao: 'Publicidade de Convocação (Diário Oficial) + Lista de Comparecimento/Portaria + Telegramas Pré-Pagos Correios.',
    itens: [
      'publicidade_convocacao_lote',
      'termo_comparecimento_lote',
      'telegrama_correios_ps',
    ],
  },
  {
    id: 'kit_ingresso_estagiario',
    titulo: 'Kit Ingresso de Estagiário (4 PDFs)',
    descricao: 'Formulário CIEE Abertura de Vaga + Carta de Apresentação + Conta-Salário Banco do Brasil + Folha de Frequência Mensal.',
    itens: [
      'ciee_abertura_vaga_estagio',
      'carta_apresentacao_estagiario',
      'solicitacao_abertura_conta_estagiario',
      'folha_frequencia_estagiario',
    ],
  },
  {
    id: 'kit_transparencia_estagios',
    titulo: 'Kit Estágios & Transparência (4 PDFs)',
    descricao: 'Memorando FoPag + Relação por Secretaria (Ativos LGPD) + Ativos Fora da FoPag + Relação por Supervisor.',
    itens: [
      'memorando_fopag_estagiarios',
      'relacao_estagiarios_secretaria',
      'relacao_estagiarios_fora_fopag',
      'relacao_estagiarios_supervisor',
    ],
  },
  {
    id: 'kit_servicos_comunitarios',
    titulo: 'Kit Serviços Comunitários · TJ-RJ (7 PDFs)',
    descricao: 'Relatório de Frequência do Apenado + Ofício ao Juízo + Ofício Remessa Frequência + Memorando + Despacho + Termo + Notificação.',
    itens: [
      'apenado_relatorio_frequencia',
      'apenado_oficio',
      'apenado_oficio_frequencia',
      'apenado_memorando',
      'apenado_despacho',
      'apenado_termo_compromisso',
      'apenado_telegrama',
    ],
  },
];

export async function gerarPacoteZipPmrc(
  kitId: PmrcZipKitId,
  ctx: PmrcFormContext
): Promise<{ blob: Blob; nomeArquivo: string; quantidade: number }> {
  const kit = KITS_ZIP_PMRC.find((k) => k.id === kitId);
  if (!kit) throw new Error('Kit de documentos não encontrado.');

  const itens = [...kit.itens];
  // Se Kit Posse Efetivo e o candidato concorreu por Cota Racial, inclui Autodeclaração + Parecer automaticamente!
  if (kitId === 'kit_posse_efetivo' && ctx.candidato?.posicaoCotaRacial) {
    itens.push('autodeclaracao_cor_raca', 'parecer_comissao_afro');
  }

  const zip = new JSZip();
  const pastaNome =
    kitId === 'kit_posse_efetivo' || kitId === 'kit_contratacao_temporaria'
      ? `${sanitizarNomeArquivo(ctx.candidato?.nome || 'Candidato')}_${formatarCPF(ctx.candidato?.cpf || '00000000000')}`
      : kitId === 'kit_ingresso_estagiario'
        ? `Ingresso_Estagiario_${sanitizarNomeArquivo(ctx.estagiario?.nome || 'Estagiario')}`
        : kitId === 'kit_servicos_comunitarios'
          ? `Servicos_Comunitarios_${sanitizarNomeArquivo(ctx.apenado?.nome || 'Prestador')}`
          : `${kitId}_${ctx.custom.dataEmissaoIso}`;

  const pasta = zip.folder(pastaNome);

  for (let i = 0; i < itens.length; i++) {
    const docGerado = await gerarDocumentoPmrc(itens[i], ctx);
    const prefix = String(i + 1).padStart(2, '0');
    pasta?.file(`${prefix}_${docGerado.nomeArquivo}`, docGerado.blob);
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  return {
    blob,
    nomeArquivo: `${pastaNome}_${kitId}.zip`,
    quantidade: itens.length,
  };
}
