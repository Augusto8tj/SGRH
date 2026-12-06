import type { FormatoModeloDocumento, ModuloRH } from '../types/database.ts';

export const BRASAO_PMRC_URL = '/assets/aistudio/bras_o__1__4d2f0f03.png';

export const DADOS_INSTITUCIONAIS_PADRAO = {
  orgaoNome: 'Prefeitura Municipal de Rio Claro / RJ',
  secretariaAdministracao: 'Secretaria Municipal de Administração — Divisão de Recursos Humanos',
  cnpj: '29.051.216/0001-68',
  enderecoInstitucional: 'Avenida João Batista Portugal, nº 230 — Centro — Rio Claro/RJ — CEP 27460-000',
  assinanteDiretorNome: 'Diretor(a) de Recursos Humanos',
  assinanteDiretorCargo: 'Diretor da Divisão de Recursos Humanos',
  assinanteDiretorMatricula: 'Configurar em Parâmetros',
  assinanteSecretarioNome: 'Secretário(a) Municipal de Administração',
  assinanteSecretarioCargo: 'Secretário Municipal de Administração',
  comissaoHeteroidentificacao:
    'Comissão Municipal de Heteroidentificação (Portaria nº 452/2019 — editável nas Configurações)',
};

export interface TemplateSeedDefinition {
  id: string;
  codigo: string;
  titulo: string;
  modulo: ModuloRH;
  formato: FormatoModeloDocumento;
  versao: number;
  cabecalhoBrasao: boolean;
  externalGeneratorSlug: string;
  corpoTemplate: string;
}

/**
 * Catálogo oficial de modelos institucionais da PMRC (preservando os textos exatos
 * enviados pelo usuário com variáveis {{...}} e preparo para integração com o Gerador Oficial).
 */
export const CATALOGO_MODELOS_PADRAO: TemplateSeedDefinition[] = [
  {
    id: 'whatsapp_convocacao',
    codigo: 'whatsapp_convocacao',
    titulo: 'Mensagem WhatsApp — Convocação de Candidato',
    modulo: 'concursos',
    formato: 'whatsapp',
    versao: 1,
    cabecalhoBrasao: false,
    externalGeneratorSlug: 'pmrc-rh-whatsapp-convocacao',
    corpoTemplate: `Olá!

Somos a equipe do Departamento de Recursos Humanos da Prefeitura de Rio Claro-RJ, tudo bem?

Estamos entrando em contato para informar que você, *{{CANDIDATO_NOME}}*, foi convocado(a) para o cargo de *{{CARGO_NOME}}*, referente ao Edital *{{EDITAL_CODIGO}}*, e aguardamos seu comparecimento dia : *{{EVENTO_COMPARECIMENTO}}* .

A seguir relaciono os documentos necessários, *após exames médicos:*

- Cópia da Certidão de Nascimento ou Casamento;
- Cópia do Título de Eleitor;
- Cópia dos Comprovantes de votação nas 2 (duas) últimas eleições ou Certidão de Quitação expedida pelo TSE https://www.tse.jus.br/servicos-eleitorais/autoatendimento-eleitoral#/certidoes-eleitor;
- Cópia do Certificado de Reservista ou Dispensa da Incorporação (quando do sexo masculino);
- Cópia da Cédula de Identidade – RG ou RNE; 2 (duas) fotos 3x4 recente;
- Cópia da Inscrição no PIS/PASEP;
- Cópia do Cadastro de Pessoa Física – CPF;
- Cópia do Comp. de Residência;
- Cópia do Comp. de Escolaridade Requerida pelo Cargo ou diploma ou Certificado de Conclusão junto *Histórico escolar* exigido pelo cargo;
- Cópia do Comp. Reg. Conselho Categoria e Cert. negativa de débitos;
- Cópia do Cartão de Vacina;
- Cópia da Certidão de Nascimento dos Filhos (se houver), CPF e RG dos filhos;
- Caderneta de Vacina dos Filhos menores de 14 anos (se houver);
- Cert. Negativa (Civil e Criminal), emitida na jurisdição do Estado em questão, da sua comarca de residência http://www4.tjrj.jus.br/Portal-Extrajudicial/certidao/judicial/
- Cert. Negativa de Antecedentes. https://www.gov.br/pt-br/servicos/emitir-certidao-de-antecedentes-criminais
- Declaração de Imposto de Renda (caso tenha feito);

*Por gentileza, nos informe se há interesse na vaga ou não!*

{{DATA_EXTENSO}}`,
  },
  {
    id: 'convocacao_oficial_sei',
    codigo: 'convocacao_oficial_sei',
    titulo: 'Edital / Termo de Convocação (PDF & SEI)',
    modulo: 'concursos',
    formato: 'html_sei',
    versao: 1,
    cabecalhoBrasao: true,
    externalGeneratorSlug: 'pmrc-rh-convocacao-oficial',
    corpoTemplate: `CONVOCAÇÃO Nº {{NUMERO_DOCUMENTO}}/{{ANO}} — {{EDITAL_CODIGO}}
Processo Administrativo / SEI: {{SEI_NUP}}

A Secretaria Municipal de Administração, por intermédio da Divisão de Recursos Humanos da Prefeitura Municipal de Rio Claro/RJ, CONVOCA o(a) candidato(a) {{CANDIDATO_NOME}}, inscrito(a) no CPF nº {{CANDIDATO_CPF_MASCARADO}}, aprovado(a) para o cargo de {{CARGO_NOME}} (Secretaria de destino: {{SECRETARIA}}), a comparecer na Divisão de Recursos Humanos no evento {{EVENTO_COMPARECIMENTO}}, para início dos procedimentos de exame admissional e entrega de documentação obrigatória.

O não comparecimento no prazo estabelecido implicará na perda do direito à vaga, nos termos do Edital vigente.

{{DATA_EXTENSO}}

{{ASSINANTE_DIRETOR_NOME}}
{{ASSINANTE_DIRETOR_CARGO}}`,
  },
  {
    id: 'carta_apresentacao_estagiario',
    codigo: 'carta_apresentacao_estagiario',
    titulo: 'Carta de Apresentação de Estagiário (CIEE)',
    modulo: 'estagios',
    formato: 'pdf_oficial',
    versao: 1,
    cabecalhoBrasao: true,
    externalGeneratorSlug: 'pmrc-rh-carta-apresentacao-estagio',
    corpoTemplate: `CARTA DE APRESENTAÇÃO DE ESTAGIÁRIO
Processo SEI: {{SEI_NUP}}

Apresentamos à {{SECRETARIA}} (Setor: {{SETOR}}) o(a) estagiário(a) {{ESTAGIARIO_NOME}}, CPF {{ESTAGIARIO_CPF_MASCARADO}}, estudante do curso de {{CURSO}} ({{INSTITUICAO_ENSINO}}), vinculado(a) ao Termo de Compromisso de Estágio nº {{NUMERO_CONTRATO}}, com vigência de {{DATA_INICIO}} a {{DATA_FINAL}}, sob supervisão do(a) tutor(a) {{TUTOR_NOME}}.

Solicitamos o registro de frequência mensal e o encaminhamento tempestivo à Divisão de Recursos Humanos para fins de folha de pagamento e controle legal (Lei nº 11.788/2008).

{{DATA_EXTENSO}}

{{ASSINANTE_DIRETOR_NOME}}
{{ASSINANTE_DIRETOR_CARGO}}`,
  },
  {
    id: 'memorando_fopag_estagio',
    codigo: 'memorando_fopag_estagio',
    titulo: 'Memorando — Folha de Pagamento de Estagiários',
    modulo: 'estagios',
    formato: 'html_sei',
    versao: 1,
    cabecalhoBrasao: true,
    externalGeneratorSlug: 'pmrc-rh-memorando-fopag-estagio',
    corpoTemplate: `MEMORANDO — FOLHA DE PAGAMENTO DE ESTAGIÁRIOS ({{COMPETENCIA}})
Processo SEI: {{SEI_NUP}}

À Secretaria Municipal de Fazenda / Tesouraria,

Encaminhamos para providências de empenho e pagamento a Folha de Estagiários referente à competência {{COMPETENCIA_EXTENSO}}, composta por {{TOTAL_ESTAGIARIOS}} estagiário(s) ativo(s) em folha, totalizando o valor líquido de bolsas/auxílio-transporte de {{TOTAL_LIQUIDO}} e taxa administrativa CIEE de {{TOTAL_TAXA_CIEE}} (total geral: {{CUSTO_TOTAL}}).

Os relatórios analíticos por secretaria, ativos e ativos fora da folha seguem anexados para fins de conferência e publicação no Portal da Transparência.

{{DATA_EXTENSO}}

{{ASSINANTE_DIRETOR_NOME}}
{{ASSINANTE_DIRETOR_CARGO}}`,
  },
  {
    id: 'apenado_despacho',
    codigo: 'apenado_despacho',
    titulo: 'Serviços Comunitários — Despacho em Processo',
    modulo: 'apenados',
    formato: 'html_sei',
    versao: 1,
    cabecalhoBrasao: true,
    externalGeneratorSlug: 'pmrc-rh-apenado-despacho',
    corpoTemplate: `DESPACHO — Processo Judicial nº {{PROCESSO_JUDICIAL}} | SEI: {{SEI_NUP}}

Em atenção ao expediente recebido do Tribunal de Justiça do Estado do Rio de Janeiro ({{VARA_COMARCA}}), foi realizada pesquisa nos registros funcionais e controle de frequência referentes ao(à) prestador(a) de serviços à comunidade {{APENADO_NOME}}, CPF {{APENADO_CPF_MASCARADO}}, lotado(a) em {{LOCAL_LOTACAO}} ({{SECRETARIA_LOTACAO}}).

Cumprimento registrado até a presente data: {{HORAS_CUMPRIDAS}}h de {{CARGA_TOTAL}}h determinadas (início em {{DATA_INICIO}}, previsão de término em {{DATA_FINAL}}).

Encaminhe-se para ciência e demais providências cabíveis.

{{DATA_EXTENSO}}

{{ASSINANTE_DIRETOR_NOME}}
{{ASSINANTE_DIRETOR_CARGO}} — Matrícula {{ASSINANTE_DIRETOR_MATRICULA}}`,
  },
  {
    id: 'apenado_telegrama',
    codigo: 'apenado_telegrama',
    titulo: 'Serviços Comunitários — Telegrama / Notificação',
    modulo: 'apenados',
    formato: 'pdf_oficial',
    versao: 1,
    cabecalhoBrasao: true,
    externalGeneratorSlug: 'pmrc-rh-apenado-telegrama',
    corpoTemplate: `TELEGRAMA / NOTIFICAÇÃO DE COMPARECIMENTO
Destinatário: {{APENADO_NOME}}
Endereço: {{APENADO_ENDERECO}}

Comunicamos a V. S.ª que deverá comparecer com urgência à Divisão de Recursos Humanos da Prefeitura Municipal de Rio Claro/RJ (Av. João Batista Portugal, nº 230 — Centro), munido(a) de documento oficial com foto e CPF, para tratar de assunto referente ao cumprimento de prestação de serviços à comunidade (Processo nº {{PROCESSO_JUDICIAL}} — {{VARA_COMARCA}}).

O não comparecimento será comunicado imediatamente ao Juízo competente.

{{DATA_EXTENSO}}

{{ASSINANTE_DIRETOR_NOME}}
{{ASSINANTE_DIRETOR_CARGO}}`,
  },
  {
    id: 'apenado_memorando',
    codigo: 'apenado_memorando',
    titulo: 'Serviços Comunitários — Memorando de Encaminhamento',
    modulo: 'apenados',
    formato: 'html_sei',
    versao: 1,
    cabecalhoBrasao: true,
    externalGeneratorSlug: 'pmrc-rh-apenado-memorando',
    corpoTemplate: `MEMORANDO Nº {{NUMERO_DOCUMENTO}}/{{ANO}} — DRH/SMA
Processo SEI: {{SEI_NUP}}
Para: {{SECRETARIA_LOTACAO}} — {{LOCAL_LOTACAO}} (A/C {{RESPONSAVEL_LOCAL}})

Encaminhamos o(a) Sr.(a) {{APENADO_NOME}}, CPF {{APENADO_CPF_MASCARADO}}, para cumprimento de prestação de serviços à comunidade conforme determinação judicial no Processo nº {{PROCESSO_JUDICIAL}} ({{VARA_COMARCA}}), com carga horária total de {{CARGA_TOTAL}} horas, início em {{DATA_INICIO}} e término previsto para {{DATA_FINAL}}.

Solicitamos o preenchimento rigoroso da Folha de Frequência mensal e sua devolução à Divisão de Recursos Humanos até o 2º dia útil do mês subsequente para remessa ao Tribunal de Justiça.

{{DATA_EXTENSO}}

{{ASSINANTE_DIRETOR_NOME}}
{{ASSINANTE_DIRETOR_CARGO}}`,
  },
  {
    id: 'apenado_oficio',
    codigo: 'apenado_oficio',
    titulo: 'Serviços Comunitários — Ofício ao Juízo (TJ-RJ)',
    modulo: 'apenados',
    formato: 'html_sei',
    versao: 1,
    cabecalhoBrasao: true,
    externalGeneratorSlug: 'pmrc-rh-apenado-oficio-tj',
    corpoTemplate: `OFÍCIO Nº {{NUMERO_DOCUMENTO}}/{{ANO}} — DRH/SMA
Processo SEI: {{SEI_NUP}}
Ref.: Processo Judicial nº {{PROCESSO_JUDICIAL}}

Excelentíssimo(a) Sr.(a) Juiz(a) de Direito da {{VARA_COMARCA}},

Cumprimentando-o(a), informamos a Vossa Excelência a situação do cumprimento da pena de prestação de serviços à comunidade referente ao(à) apenado(a) {{APENADO_NOME}}, CPF {{APENADO_CPF_MASCARADO}}, lotado(a) em {{LOCAL_LOTACAO}} ({{SECRETARIA_LOTACAO}}):

- Data de início: {{DATA_INICIO}}
- Previsão de término: {{DATA_FINAL}}
- Carga horária cumprida: {{HORAS_CUMPRIDAS}}h / {{CARGA_TOTAL}}h
- Situação atual: {{STATUS_APENADO}}

Permanecemos à disposição para quaisquer esclarecimentos adicionais.

Respeitosamente,

{{DATA_EXTENSO}}

{{ASSINANTE_SECRETARIO_NOME}}
{{ASSINANTE_SECRETARIO_CARGO}}`,
  },
  {
    id: 'apenado_oficio_frequencia',
    codigo: 'apenado_oficio_frequencia',
    titulo: 'Serviços Comunitários — Ofício de Remessa de Frequência',
    modulo: 'apenados',
    formato: 'html_sei',
    versao: 1,
    cabecalhoBrasao: true,
    externalGeneratorSlug: 'pmrc-rh-apenado-oficio-frequencia',
    corpoTemplate: `OFÍCIO DE REMESSA DE FREQUÊNCIA Nº {{NUMERO_DOCUMENTO}}/{{ANO}} — DRH/SMA
Processo SEI: {{SEI_NUP}}
Ref.: Processo Judicial nº {{PROCESSO_JUDICIAL}} — {{VARA_COMARCA}}

Encaminhamos a esse r. Juízo a(s) folha(s) de frequência do(a) prestador(a) de serviços à comunidade {{APENADO_NOME}}, CPF {{APENADO_CPF_MASCARADO}}, totalizando até a presente competência {{HORAS_CUMPRIDAS}} horas cumpridas de um total de {{CARGA_TOTAL}} horas fixadas.

{{DATA_EXTENSO}}

{{ASSINANTE_DIRETOR_NOME}}
{{ASSINANTE_DIRETOR_CARGO}}`,
  },
  {
    id: 'apenado_termo_compromisso',
    codigo: 'apenado_termo_compromisso',
    titulo: 'Serviços Comunitários — Termo de Compromisso',
    modulo: 'apenados',
    formato: 'pdf_oficial',
    versao: 1,
    cabecalhoBrasao: true,
    externalGeneratorSlug: 'pmrc-rh-apenado-termo-compromisso',
    corpoTemplate: `TERMO DE COMPROMISSO DE PRESTAÇÃO DE SERVIÇOS À COMUNIDADE

Eu, {{APENADO_NOME}}, portador(a) do CPF {{APENADO_CPF_FORMATADO}}, residente em {{APENADO_ENDERECO}}, assumo perante a Prefeitura Municipal de Rio Claro/RJ o compromisso de cumprir a medida de Prestação de Serviços à Comunidade determinada nos autos do Processo nº {{PROCESSO_JUDICIAL}} ({{VARA_COMARCA}}), no local {{LOCAL_LOTACAO}} ({{SECRETARIA_LOTACAO}}), com carga horária total de {{CARGA_TOTAL}} horas, a partir de {{DATA_INICIO}}.

Declaro estar ciente de que a assiduidade, pontualidade e disciplina serão reportadas mensalmente ao Juízo competente, podendo o descumprimento ensejar a revogação do benefício.

{{DATA_EXTENSO}}

____________________________________________
{{APENADO_NOME}} — Prestador(a)

____________________________________________
{{ASSINANTE_DIRETOR_NOME}} — {{ASSINANTE_DIRETOR_CARGO}}`,
  },
];

export interface DocumentoAdmissionalSpec {
  codigoArquivo: string;
  titulo: string;
  subtitulo: string;
  paragrafos: string[];
  itensChecklist?: string[];
  exigeArt299?: boolean;
  exigeBlocoLgpd?: boolean;
}

/**
 * Os exatos 8 documentos oficiais do botão legado `CriarDiretorioERelatorio`
 * (reconstruídos a partir dos 8 PDFs oficiais anexados pelo usuário).
 */
export const OITO_DOCUMENTOS_ADMISSIONAIS: DocumentoAdmissionalSpec[] = [
  {
    codigoArquivo: 'DeclaraçãoAcumulação',
    titulo: 'DECLARAÇÃO DE ACUMULAÇÃO OU NÃO ACUMULAÇÃO DE CARGOS PÚBLICOS',
    subtitulo: 'Art. 37, incisos XVI e XVII da Constituição Federal',
    paragrafos: [
      'Eu, {{CANDIDATO_NOME}}, inscrito(a) no CPF sob o nº {{CANDIDATO_CPF_FORMATADO}}, RG nº {{CANDIDATO_RG}}, residente em {{CANDIDATO_ENDERECO}}, convocado(a) para o cargo de {{CARGO_NOME}} (Edital {{EDITAL_CODIGO}}), DECLARO para os devidos fins de posse e exercício junto à Prefeitura Municipal de Rio Claro/RJ que:',
      '(  ) NÃO exerço outro cargo, emprego ou função pública na Administração Pública Direta ou Indireta (União, Estados, Distrito Federal ou Municípios), nem percebo proventos de aposentadoria acumuláveis indevidamente.',
      '(  ) EXERÇO outro cargo/emprego/função pública legalmente acumulável (Art. 37, XVI, CF/88), comprometendo-me a comprovar compatibilidade de horários mediante declaração oficial do órgão de origem.',
    ],
    exigeArt299: true,
    exigeBlocoLgpd: true,
  },
  {
    codigoArquivo: 'DeclaraçãoResidencia2',
    titulo: 'DECLARAÇÃO DE RESIDÊNCIA',
    subtitulo: 'Lei Federal nº 7.115/1983',
    paragrafos: [
      'Eu, {{CANDIDATO_NOME}}, CPF nº {{CANDIDATO_CPF_FORMATADO}}, RG nº {{CANDIDATO_RG}}, convocado(a) para o cargo de {{CARGO_NOME}}, DECLARO, sob as penas da lei e para fins de comprovação junto à Divisão de Recursos Humanos da Prefeitura Municipal de Rio Claro/RJ, que resido e sou domiciliado(a) no endereço: {{CANDIDATO_ENDERECO}}.',
      'Comprometo-me a informar prontamente ao Departamento de Recursos Humanos qualquer alteração futura de endereço residencial ou telefone de contato ({{CANDIDATO_TELEFONE}}).',
    ],
    exigeArt299: true,
    exigeBlocoLgpd: true,
  },
  {
    codigoArquivo: 'DeclaraçãoNãoCondenação',
    titulo: 'DECLARAÇÃO DE IDONEIDADE E NÃO CONDENAÇÃO',
    subtitulo: 'Fins de Ingresso no Serviço Público Municipal',
    paragrafos: [
      'Eu, {{CANDIDATO_NOME}}, CPF nº {{CANDIDATO_CPF_FORMATADO}}, convocado(a) para o cargo de {{CARGO_NOME}} ({{EDITAL_CODIGO}}), DECLARO que não fui demitido(a) do serviço público por justa causa ou em decorrência de processo administrativo disciplinar nos últimos 5 (cinco) anos, não sofro impedimento legal para o exercício de cargo público e não possuo condenação criminal com trânsito em julgado que impeça a investidura.',
    ],
    exigeArt299: true,
    exigeBlocoLgpd: true,
  },
  {
    codigoArquivo: 'DeclaraçãoBens',
    titulo: 'DECLARAÇÃO DE BENS E VALORES',
    subtitulo: 'Lei nº 8.429/1992 (Lei de Improbidade Administrativa)',
    paragrafos: [
      'Eu, {{CANDIDATO_NOME}}, CPF nº {{CANDIDATO_CPF_FORMATADO}}, convocado(a) para o cargo de {{CARGO_NOME}}, DECLARO para os fins previstos no art. 13 da Lei nº 8.429/1992 que:',
      '(  ) NÃO possuo bens ou valores patrimoniais sujeitos à declaração.',
      '(  ) POSSUO os bens e valores descritos em cópia anexa da Declaração de Imposto de Renda Pessoa Física (IRPF) ou relação patrimonial abaixo discriminada.',
    ],
    exigeArt299: true,
    exigeBlocoLgpd: true,
  },
  {
    codigoArquivo: 'ChecklistProcessos',
    titulo: 'CHECKLIST DE INSTRUÇÃO DO PROCESSO ADMISSIONAL',
    subtitulo: 'Conferência Interna — Divisão de Recursos Humanos / SEI',
    paragrafos: [
      'Candidato(a): {{CANDIDATO_NOME}} | CPF: {{CANDIDATO_CPF_FORMATADO}} | Cargo: {{CARGO_NOME}} | Edital: {{EDITAL_CODIGO}} | Processo SEI: {{SEI_NUP}}',
    ],
    itensChecklist: [
      'Ato / Edital de Convocação publicado e anexado',
      'Certidão de Nascimento ou Casamento',
      'RG / RNE e CPF regularizado',
      'Título de Eleitor e Certidão de Quitação Eleitoral (TSE)',
      'Certificado de Reservista (quando aplicável)',
      'Inscrição no PIS/PASEP e Carteira de Vacinação',
      'Comprovante de Residência e Declaração de Residência',
      'Diploma / Escolaridade + Histórico Escolar e Registro no Conselho (se exigido)',
      'Certidões Negativas (Civil, Criminal e Antecedentes)',
      'ASO — Atestado de Saúde Ocupacional (Apto)',
      'Declarações assinadas (Acumulação, Bens e Não Condenação)',
    ],
    exigeArt299: false,
    exigeBlocoLgpd: false,
  },
  {
    codigoArquivo: 'Parecer AfroDescendente - candidato',
    titulo: 'AUTODECLARAÇÃO ÉTNICO-RACIAL — CANDIDATO(A)',
    subtitulo: 'Lei nº 12.990/2014 e Normas Municipais de Reserva de Vagas',
    paragrafos: [
      'Eu, {{CANDIDATO_NOME}}, CPF nº {{CANDIDATO_CPF_FORMATADO}}, inscrito(a) no Concurso Público {{EDITAL_CODIGO}} para o cargo de {{CARGO_NOME}}, DECLARO, sob as penas da lei, ser pessoa negra (preta ou parda), conforme classificação utilizada pelo IBGE, submetendo-me ao procedimento complementar de heteroidentificação promovido pela Prefeitura Municipal de Rio Claro/RJ.',
    ],
    exigeArt299: true,
    exigeBlocoLgpd: true,
  },
  {
    codigoArquivo: 'Parecer AfroDescendente',
    titulo: 'PARECER DA COMISSÃO DE HETEROIDENTIFICAÇÃO',
    subtitulo: 'Procedimento Complementar — {{COMISSAO_HETEROIDENTIFICACAO}}',
    paragrafos: [
      'Candidato(a) avaliado(a): {{CANDIDATO_NOME}} | CPF: {{CANDIDATO_CPF_FORMATADO}} | Cargo: {{CARGO_NOME}} | Edital: {{EDITAL_CODIGO}}.',
      'Após avaliação presencial/documental baseada exclusivamente nos aspectos fenotípicos, a Comissão Municipal de Heteroidentificação decide pelo seguinte resultado:',
      '(  ) DEFERIDO — Autodeclaração confirmada para ingresso na lista de Cota Racial.',
      '(  ) INDEFERIDO — Autodeclaração não confirmada (facultado recurso administrativo no prazo editalício).',
      'Membros da Comissão: {{COMISSAO_HETEROIDENTIFICACAO}}',
    ],
    exigeArt299: false,
    exigeBlocoLgpd: false,
  },
  {
    codigoArquivo: 'ChecklistContrato',
    titulo: 'CHECKLIST DE CONTRATAÇÃO / TERMO DE POSSE',
    subtitulo: 'Encerramento Admissional & Integração SGEP',
    paragrafos: [
      'Candidato(a): {{CANDIDATO_NOME}} | CPF: {{CANDIDATO_CPF_FORMATADO}} | Cargo: {{CARGO_NOME}} | Secretaria: {{SECRETARIA}} | Processo SEI: {{SEI_NUP}}',
    ],
    itensChecklist: [
      'Pasta admissional completa conferida pelo DRH',
      'Dados bancários cadastrados para folha de pagamento',
      'Cadastro no sistema de folha / eSocial concluído',
      'Termo de Posse ou Contrato Temporário assinado',
      'Portaria de Nomeação publicada',
      'Registro de data de efetivo exercício e encaminhamento à Secretaria',
      'Geração de matrícula e envio à ponte do SGEP (Estágio Probatório — 36 meses, se estatutário)',
    ],
    exigeArt299: false,
    exigeBlocoLgpd: false,
  },
];
