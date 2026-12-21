import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { Candidato } from '../types/database.ts';
import {
  formatarCPF,
  formatarDataBR,
  formatarDataExtensoPTBR,
  formatarMoedaBRL,
} from './domainRules.ts';
import {
  carregarParametrosEdital,
  obterTextoPublicidadeEfetivo,
} from './convocacaoEngine.ts';
import {
  aplicarRodapeInstitucional,
  criarCandidatoExemplo,
  desenharBlocoArt299,
  desenharBlocoLGPD,
  desenharCabecalhoInstitucional,
  desenharCartaoDadosCandidato,
  desenharDataEAssinaturaAutoridade,
  desenharDataEAssinaturaCandidato,
  desenharParagrafosJustificados,
  garantirEspacoPagina,
  montarQualificacaoCandidato,
  PMRC_COLORS,
  sanitizarNomeArquivo,
  type PmrcFormContext,
  type PmrcFormId,
  type PmrcGeneratedDoc,
} from './pmrcPdfPrimitives.ts';

function obterFinalY(doc: jsPDF, fallback: number): number {
  const last = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable;
  return last?.finalY ?? fallback;
}

function candidatoOuExemplo(ctx: PmrcFormContext): Candidato {
  return ctx.candidato ?? criarCandidatoExemplo();
}

function listaLoteOuExemplo(ctx: PmrcFormContext): Candidato[] {
  if (ctx.candidatosLote && ctx.candidatosLote.length > 0) return ctx.candidatosLote;
  return [candidatoOuExemplo(ctx)];
}

function nomeArquivoCandidato(cand: Candidato, sufixo: string): string {
  const cpfLimpo = formatarCPF(cand.cpf);
  return `${sanitizarNomeArquivo(cand.nome)}_${cpfLimpo}_${sufixo}.pdf`;
}

// Lista completa das 44 perguntas + item 31.1 do Questionário de Saúde Admissional PMRC
const PERGUNTAS_QUESTIONARIO_SAUDE: Array<{ num: string; texto: string; detalhe?: string }> = [
  { num: '01', texto: 'É portador de alguma deficiência física ou necessidade especial?' },
  { num: '02', texto: 'Já esteve internado(a) em hospital ou clínica nos últimos 5 (cinco) anos?', detalhe: 'Se sim, especificar motivo e período:' },
  { num: '03', texto: 'Já foi submetido(a) a alguma cirurgia de pequeno, médio ou grande porte?' },
  { num: '04', texto: 'Faz uso contínuo de algum medicamento ou tratamento médico atualmente?', detalhe: 'Se sim, especificar quais medicamentos:' },
  { num: '05', texto: 'Possui histórico de hipertensão arterial (pressão alta) ou hipotensão?' },
  { num: '06', texto: 'Possui ou já apresentou problemas cardíacos, sopro, arritmia ou dor torácica?' },
  { num: '07', texto: 'É portador(a) de diabetes mellitus (alteração da glicemia)?' },
  { num: '08', texto: 'Apresenta ou já apresentou crises de asma, bronquite, rinite ou falta de ar?' },
  { num: '09', texto: 'Possui ou já teve tuberculose, pneumonia grave ou doença pulmonar crônica?' },
  { num: '10', texto: 'Possui alergia a medicamentos, alimentos, látex ou agentes químicos?', detalhe: 'Se sim, especificar quais:' },
  { num: '11', texto: 'Apresenta crises convulsivas, epilepsia, desmaios ou tonturas frequentes?' },
  { num: '12', texto: 'Possui histórico de tratamento psiquiátrico, depressão, ansiedade ou distúrbio do sono?', detalhe: 'Se sim, especificar acompanhamento:' },
  { num: '13', texto: 'Possui dores crônicas na coluna (lombar, cervical, hérnia de disco) ou articulações?', detalhe: 'Se sim, especificar região e diagnóstico:' },
  { num: '14', texto: 'Já sofreu fraturas, luxações, entorses graves ou lesões ligamentares?' },
  { num: '15', texto: 'Apresenta ou já apresentou tendinite, bursite, LER/DORT ou síndrome do túnel do carpo?' },
  { num: '16', texto: 'Possui limitação de movimentos em braços, pernas, mãos ou coluna?' },
  { num: '17', texto: 'Possui alterações visuais (miopia, astigmatismo, glaucoma, catarata) ou usa óculos/lentes?', detalhe: 'Se sim, especificar:' },
  { num: '18', texto: 'Possui diminuição da audição, zumbido constante ou infecções frequentes de ouvido?' },
  { num: '19', texto: 'Apresenta alteração na voz, rouquidão persistente ou nódulos nas pregas vocais?' },
  { num: '20', texto: 'Possui gastrite, úlcera, refluxo, hepatite ou outra doença do aparelho digestivo?' },
  { num: '21', texto: 'Possui doença renal, cálculo renal (pedra nos rins) ou infecções urinárias recorrentes?', detalhe: 'Se sim, especificar:' },
  { num: '22', texto: 'Possui distúrbio da tireoide (hipotireoidismo ou hipertireoidismo)?' },
  { num: '23', texto: 'Apresenta anemia crônica, distúrbio de coagulação ou outra doença hematológica?' },
  { num: '24', texto: 'Possui doença dermatológica (dermatite, psoríase, micose crônica ou lesões de pele)?', detalhe: 'Se sim, especificar:' },
  { num: '25', texto: 'Possui varizes acentuadas, trombose ou insuficiência circulatória?' },
  { num: '26', texto: 'Possui hérnia umbilical, inguinal ou abdominal?', detalhe: 'Se sim, especificar:' },
  { num: '27', texto: 'Já teve diagnóstico de neoplasia (câncer) ou tumor benigno em acompanhamento?' },
  { num: '28', texto: 'É portador(a) de doença autoimune (lúpus, artrite reumatoide, fibromialgia, etc.)?' },
  { num: '29', texto: 'É tabagista (fumante) ou ex-tabagista?' },
  { num: '30', texto: 'Faz uso regular de bebidas alcoólicas?' },
  { num: '31', texto: 'Já sofreu acidente de trabalho ou doença ocupacional em vínculo anterior?' },
  { num: '31.1', texto: 'Em caso positivo no item 31, houve emissão de CAT ou afastamento pelo INSS?' },
  { num: '32', texto: 'Já esteve afastado(a) do trabalho por motivo de saúde por mais de 15 dias?', detalhe: 'Se sim, especificar causa e duração:' },
  { num: '33', texto: 'Já recebeu ou recebe benefício previdenciário (auxílio-doença, aposentadoria por invalidez)?' },
  { num: '34', texto: 'Já foi considerado(a) inapto(a) em exame médico admissional ou perícia oficial?' },
  { num: '35', texto: 'Pratica atividade física regularmente?' },
  { num: '36', texto: 'Possui cartão de vacinação atualizado (tétano, hepatite B, tríplice viral, COVID-19)?', detalhe: 'Observações vacinais:' },
  { num: '37', texto: 'Realizou exame preventivo/check-up médico geral nos últimos 12 meses?' },
  { num: '38', texto: 'Apresenta dores de cabeça intensas (enxaqueca) com frequência incapacitante?' },
  { num: '39', texto: 'Possui sensibilidade à exposição solar, poeira, ruído intenso ou produtos de limpeza?' },
  { num: '40', texto: 'Está gestante ou em período de amamentação (se aplicável)?' },
  { num: '41', texto: 'Possui histórico familiar de doenças cardíacas, hipertensão ou diabetes?' },
  { num: '42', texto: 'Apresenta cansaço excessivo, perda de peso inexplicada ou febre recorrente?' },
  { num: '43', texto: 'Sente-se plenamente apto(a) física e mentalmente para exercer as atribuições do cargo?' },
  { num: '44', texto: 'Existe alguma outra informação relevante sobre sua saúde a declarar ao médico examinador?' },
];

const CHECKLIST_EFETIVO_ITENS: Array<[string, string]> = [
  ['a)', 'Cópia da Certidão de Nascimento ou Casamento (com averbação, se houver)'],
  ['b)', 'Cópia do Título de Eleitor'],
  ['c)', 'Comprovantes de votação nas 2 (duas) últimas eleições ou Certidão de Quitação Eleitoral (TSE)'],
  ['d)', 'Cópia do Certificado de Reservista ou Dispensa de Incorporação (sexo masculino)'],
  ['e)', 'Cópia da Cédula de Identidade — RG ou RNE (frente e verso legível)'],
  ['f)', '02 (duas) fotos 3x4 coloridas e recentes'],
  ['g)', 'Cópia do Comprovante de Inscrição no PIS / PASEP / NIS'],
  ['h)', 'Cópia do Cadastro de Pessoa Física — CPF'],
  ['i)', 'Declaração de Acumulação ou Não Acumulação de Cargos Públicos (assinada)'],
  ['j)', 'Declaração de Carga Horária e Compatibilidade (caso acumule cargo lícito)'],
  ['k)', 'Comprovante de Residência atualizado e Declaração de Residência'],
  ['l)', 'Registro no Conselho de Classe e Certidão Negativa de Débitos / Quitação da Anuidade (quando exigido)'],
  ['m)', 'Comprovante de Escolaridade exigida pelo Cargo (Diploma/Certificado) + Histórico Escolar'],
  ['n)', 'Cópia do Cartão de Vacinação atualizado'],
  ['o)', 'Certidão de Nascimento, CPF e RG dos filhos dependentes (se houver)'],
  ['p)', 'Caderneta de Vacinação dos filhos menores de 14 anos (se houver)'],
  ['q)', 'Laudo de invalidez emitido pelo INSS para filho maior inválido (se houver)'],
  ['r)', 'Certidão Negativa Cível e Criminal da Comarca de residência (TJ-RJ)'],
  ['s)', 'Certidão Negativa de Antecedentes Criminais (Polícia Federal / Gov.br)'],
  ['t)', 'Declaração de Bens e Valores (assinada)'],
  ['u)', 'Cópia da última Declaração de Imposto de Renda Pessoa Física — IRPF (se declarante)'],
  ['v)', 'Declaração de Ciência e Concordância — Enfermidade Pré-Existente (Lei nº 264/2003)'],
  ['w)', 'Questionário de Saúde preenchido e assinado para Exames Admissionais'],
  ['x)', 'Declaração de Parentesco / Antinepotismo (quando aplicável / contratação)'],
  ['y)', 'Autodeclaração Étnico-Racial e Parecer da Comissão de Heteroidentificação (se cota racial)'],
  ['z)', 'Comprovante de Abertura de Conta Bancária (Banco do Brasil S/A)'],
  ['aa)', 'Exames Médicos Admissionais'],
];

const CHECKLIST_CONTRATADOS_ITENS: string[] = [
  'Cópia da Cédula de Identidade (RG ou RNE)',
  'Cópia do Cadastro de Pessoa Física (CPF)',
  'Cópia do Comprovante de Residência atualizado + Declaração de Residência',
  'Comprovante de Inscrição no PIS / PASEP / NIS   (   ) Não possuo inscrição',
  'Cópia do Título de Eleitor',
  'Cópia do Certificado de Reservista ou Dispensa (sexo masculino)',
  'Cópia da Certidão de Nascimento ou Casamento',
  'Declaração de Bens e Rendas / Valores (assinada)',
  '01 (uma) Foto 3x4 colorida e recente',
  'Comprovante de Formação / Escolaridade exigida pelo cargo + Histórico Escolar',
  'Registro no Conselho de Classe + Certidão de Quitação de Anuidade (quando exigido)',
  'Declaração de Não Acumulação de Cargos Públicos (assinada)',
  'Declaração de Parentesco / Antinepotismo (assinada)',
  'Certidão de Quitação Eleitoral expedida pelo TSE',
  'Declaração de Responsabilização para Entrega de Exames Médicos e ASO (15 dias)',
];

// =============================================================================
// DISPATCHER PRINCIPAL DOS 24 DOCUMENTOS DE CONCURSOS, CONTRATOS E CONVOCAÇÕES
// =============================================================================

export async function gerarPdfConcursoPmrc(
  formId: PmrcFormId,
  ctx: PmrcFormContext
): Promise<PmrcGeneratedDoc | null> {
  const c = candidatoOuExemplo(ctx);
  const { custom, configs } = ctx;
  const secretaria = custom.secretariaDestino || c.secretariaDestino || '_______________________________';
  const qualificacao = montarQualificacaoCandidato(c, custom.orgaoExpedidorRg, false);
  const dataIso = custom.dataEmissaoIso;

  const normalizarCargo = (s?: string) =>
    (s || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();

  const cargoEncontradoGlobal = (() => {
    const lista = ctx.cargos || [];
    if (c.cargoId) {
      const porId = lista.find((cg) => cg.id === c.cargoId);
      if (porId) return porId;
    }
    const alvo = normalizarCargo(c.cargoNome);
    if (!alvo) return undefined;
    return lista.find((cg) => normalizarCargo(cg.nome) === alvo);
  })();

  const salarioCargoTexto =
    custom.valorSalarioTexto?.trim() ||
    (cargoEncontradoGlobal?.salarioBase
      ? formatarMoedaBRL(cargoEncontradoGlobal.salarioBase)
      : 'A informar');

  switch (formId) {
    // -------------------------------------------------------------------------
    // 1. SOLICITAÇÃO DE ABERTURA DE CONTA (BANCO DO BRASIL S/A)
    // -------------------------------------------------------------------------
    case 'solicitacao_abertura_conta': {
      const doc = new jsPDF({ unit: 'mm', format: 'a4' });
      let y = await desenharCabecalhoInstitucional(doc, {
        titulo: 'Solicitação de Abertura de Conta Bancária',
        subtitulo: 'Ofício de Encaminhamento para Crédito de Proventos',
        etiquetaCodigo: 'DRH • BANCÁRIO',
        configs,
      });

      // Quadro destinatário banco
      doc.setFillColor(...PMRC_COLORS.surface);
      doc.setDrawColor(...PMRC_COLORS.border);
      doc.roundedRect(15, y, 180, 18, 1.8, 1.8, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(...PMRC_COLORS.navyDark);
      doc.text(`Ilmo(a). Sr(a). Gerente do ${custom.bancoNome}`, 20, y + 6.5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.8);
      doc.setTextColor(...PMRC_COLORS.slate);
      doc.text(custom.bancoEndereco, 20, y + 12.5);
      y += 26;

      const p1 =
        'Declaramos, para os devidos fins, que a pessoa abaixo identificada encontra-se em processo regular de contratação/admissão para ingresso nos quadros desta Prefeitura Municipal de Rio Claro/RJ. Assim, solicitamos a abertura de conta bancária nessa Instituição Financeira para depósito dos proventos mensais do(a) Sr.(ª):';
      const chInfo = cargoEncontradoGlobal?.cargaHorariaSemanal
        ? ` (carga horária semanal de ${cargoEncontradoGlobal.cargaHorariaSemanal}h)`
        : '';
      const p2 = `${qualificacao}, com vencimento-base mensal do cargo de ${salarioCargoTexto}${chInfo}, havendo entregue a documentação pertinente a fim de atuar na função supramencionada.`;

      y = desenharParagrafosJustificados(doc, y, [p1], { recuo: true, fontSize: 10.5, lineHeight: 5.8 });
      y += 2;
      y = desenharCartaoDadosCandidato(doc, y, c, custom);
      y += 2;

      // Quadro destaque: Salário / Vencimento-Base do Cargo
      doc.setFillColor(...PMRC_COLORS.navyLight);
      doc.setDrawColor(...PMRC_COLORS.navyBorder);
      doc.setLineWidth(0.35);
      doc.roundedRect(15, y, 180, 13, 1.8, 1.8, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(...PMRC_COLORS.navyDark);
      doc.text('REMUNERAÇÃO / VENCIMENTO-BASE DO CARGO:', 20, y + 5.2);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(...PMRC_COLORS.navy);
      doc.text(salarioCargoTexto, 190, y + 8.5, { align: 'right' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.2);
      doc.setTextColor(...PMRC_COLORS.slate);
      doc.text(
        `${c.cargoNome}${cargoEncontradoGlobal?.cargaHorariaSemanal ? ` • ${cargoEncontradoGlobal.cargaHorariaSemanal}h semanais` : ''}`,
        20,
        y + 10.2
      );
      y += 18;

      y = desenharParagrafosJustificados(doc, y, [p2], { recuo: true, fontSize: 10.2, lineHeight: 5.6 });
      y += 14;

      desenharDataEAssinaturaAutoridade(
        doc,
        y,
        custom.chefeRhNome,
        custom.chefeRhCargo,
        configs?.assinantes_oficiais?.assinanteDiretorMatricula,
        dataIso
      );
      aplicarRodapeInstitucional(doc, dataIso, 'Solicitação de Abertura de Conta');

      return {
        blob: doc.output('blob'),
        nomeArquivo: nomeArquivoCandidato(c, 'SolicitacaoAberturaConta'),
        titulo: 'Solicitação de Abertura de Conta Bancária',
        subtitulo: `${custom.bancoNome} — ${c.nome} (${salarioCargoTexto})`,
        textoSei: `SOLICITAÇÃO DE ABERTURA DE CONTA\n\nIlmo(a). Sr(a). Gerente do ${custom.bancoNome}\n${custom.bancoEndereco}\n\n${p1}\n\nCARGO: ${c.cargoNome}\nSALÁRIO / VENCIMENTO-BASE DO CARGO: ${salarioCargoTexto}\n\n${p2}\n\n${formatarDataExtensoPTBR(dataIso, 'Rio Claro, RJ')}\n\n${custom.chefeRhNome}\n${custom.chefeRhCargo}`,
        paginas: doc.getNumberOfPages(),
      };
    }

    // -------------------------------------------------------------------------
    // 1B. SOLICITAÇÃO DE ABERTURA DE CONTA-SALÁRIO — SERVIDOR (BANCO DO BRASIL)
    // -------------------------------------------------------------------------
    case 'solicitacao_abertura_conta_servidor': {
      const doc = new jsPDF({ unit: 'mm', format: 'a4' });
      const bancoNome = custom.bancoSalarioNome?.trim() || 'Banco do Brasil';
      const agencia = custom.bancoSalarioAgencia?.trim() || '';
      const salarioTexto = salarioCargoTexto;
      const enderecoInst =
        configs?.institucional_prefeitura?.enderecoInstitucional ||
        'Av. João Batista Portugal, 230 — Centro, Rio Claro - RJ, 27460-000';
      const assinanteNome = custom.assinanteContaNome?.trim() || custom.chefeRhNome;
      const assinanteCargo = custom.assinanteContaCargo?.trim() || custom.chefeRhCargo;
      const assinanteMat =
        custom.assinanteContaMatricula?.trim() ||
        configs?.assinantes_oficiais?.assinanteDiretorMatricula ||
        '';

      let y = await desenharCabecalhoInstitucional(doc, {
        titulo: 'Solicitação de Abertura de Conta-Salário',
        subtitulo: `${enderecoInst} • Encaminhamento Bancário — Servidor Público`,
        etiquetaCodigo: 'DRH • CONTA-SALÁRIO',
        departamentoLinha: 'Departamento de Recursos Humanos • Secretaria Municipal de Administração',
        configs,
      });

      // Data alinhada à direita e destinatário bancário
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(...PMRC_COLORS.slate);
      doc.text(formatarDataExtensoPTBR(dataIso, 'Rio Claro - RJ'), 195, y + 2, { align: 'right' });
      y += 8;

      doc.setFillColor(...PMRC_COLORS.surface);
      doc.setDrawColor(...PMRC_COLORS.border);
      doc.setLineWidth(0.3);
      const boxBankH = agencia ? 17 : 12;
      doc.roundedRect(15, y, 180, boxBankH, 1.8, 1.8, 'FD');
      doc.setFillColor(...PMRC_COLORS.navy);
      doc.rect(15, y, 2.2, boxBankH, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(...PMRC_COLORS.navyDark);
      doc.text(`Ilmo(a). Sr(a). Gerente do ${bancoNome}`, 21, y + 7.2);
      if (agencia) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.setTextColor(...PMRC_COLORS.slate);
        doc.text(`Agência: ${agencia}`, 21, y + 13);
      }
      y += boxBankH + 8;

      const p1 =
        'Declaramos, para os devidos fins, que a pessoa abaixo identificada é empregada/servidora desta Prefeitura Municipal de Rio Claro/RJ e solicitamos a abertura de conta-salário nessa instituição financeira para depósito de seus proventos.';

      y = desenharParagrafosJustificados(doc, y, [p1], {
        fontSize: 10.3,
        lineHeight: 5.6,
        gap: 5,
      });

      const rgTexto = c.rg?.trim() ? c.rg.trim() : '________________________';
      const orgaoRg = custom.orgaoExpedidorRg?.trim() || 'DETRAN-RJ';
      const nascTexto = formatarDataBR(c.dataNascimento) || '____/____/______';

      autoTable(doc, {
        startY: y,
        theme: 'grid',
        styles: {
          fontSize: 9.2,
          cellPadding: 3,
          textColor: PMRC_COLORS.ink,
          lineColor: PMRC_COLORS.border,
        },
        body: [
          [
            { content: 'Nome Completo', styles: { fontStyle: 'bold', fillColor: PMRC_COLORS.surface, cellWidth: 42 } },
            { content: c.nome.toUpperCase(), colSpan: 3, styles: { fontStyle: 'bold', fontSize: 10 } },
          ],
          [
            { content: 'CPF', styles: { fontStyle: 'bold', fillColor: PMRC_COLORS.surface } },
            { content: formatarCPF(c.cpf), styles: { fontStyle: 'bold' } },
            { content: 'Identidade (RG)', styles: { fontStyle: 'bold', fillColor: PMRC_COLORS.surface, cellWidth: 34 } },
            { content: `${rgTexto} (${orgaoRg})` },
          ],
          [
            { content: 'Endereço', styles: { fontStyle: 'bold', fillColor: PMRC_COLORS.surface } },
            { content: (c.endereco || '_____________________________________________').toUpperCase(), colSpan: 3 },
          ],
          [
            { content: 'Data de Nascimento', styles: { fontStyle: 'bold', fillColor: PMRC_COLORS.surface } },
            { content: nascTexto, styles: { fontStyle: 'bold' } },
            { content: 'Cargo / Função', styles: { fontStyle: 'bold', fillColor: PMRC_COLORS.surface } },
            { content: c.cargoNome.toUpperCase(), styles: { fontStyle: 'bold' } },
          ],
          [
            { content: 'Valor do Salário', styles: { fontStyle: 'bold', fillColor: PMRC_COLORS.navyLight, textColor: PMRC_COLORS.navyDark } },
            {
              content: salarioTexto,
              colSpan: 3,
              styles: { fontStyle: 'bold', fontSize: 10.5, fillColor: PMRC_COLORS.navyLight, textColor: PMRC_COLORS.navyDark },
            },
          ],
        ],
        margin: { left: 15, right: 15 },
      });

      y = obterFinalY(doc, y + 60) + 10;

      const p2 =
        'Responsabilizamo-nos por informar a essa instituição financeira a eventual rescisão ou desligamento da pessoa acima indicada dos nossos registros de empregados.';
      const p3 = 'Sem mais para o momento.';

      y = desenharParagrafosJustificados(doc, y, [p2, p3], {
        fontSize: 10.2,
        lineHeight: 5.5,
        gap: 4,
      });
      y += 14;

      desenharDataEAssinaturaAutoridade(
        doc,
        y,
        assinanteMat ? `${assinanteNome} — ${assinanteMat}` : assinanteNome,
        assinanteCargo,
        undefined,
        dataIso
      );
      aplicarRodapeInstitucional(doc, dataIso, 'Solicitação de Abertura de Conta-Salário — Servidor');

      return {
        blob: doc.output('blob'),
        nomeArquivo: nomeArquivoCandidato(c, 'SolicitacaoContaSalario_Servidor'),
        titulo: 'Solicitação de Abertura de Conta-Salário (Servidor)',
        subtitulo: `${bancoNome}${agencia ? ` • Ag. ${agencia}` : ''} — ${c.nome}`,
        textoSei: `SOLICITAÇÃO DE ABERTURA DE CONTA-SALÁRIO\n${enderecoInst}\n${formatarDataExtensoPTBR(dataIso, 'Rio Claro - RJ')}\n\nIlmo(a). Sr(a). Gerente do ${bancoNome}${agencia ? `\nAgência: ${agencia}` : ''}\n\n${p1}\n\nNome: ${c.nome.toUpperCase()}\nCPF: ${formatarCPF(c.cpf)}\nIdentidade: ${rgTexto} (${orgaoRg})\nEndereço: ${c.endereco || '—'}\nData de nascimento: ${nascTexto}\nCargo/Função: ${c.cargoNome.toUpperCase()}\nValor do Salário: ${salarioTexto}\n\n${p2}\n${p3}\n\n${assinanteNome}${assinanteMat ? ` — ${assinanteMat}` : ''}\n${assinanteCargo}`,
        paginas: doc.getNumberOfPages(),
      };
    }

    // -------------------------------------------------------------------------
    // 2. CARTA DE APRESENTAÇÃO — CONCURSO EFETIVO (CartaApresentacao1)
    // -------------------------------------------------------------------------
    case 'carta_apresentacao_efetivo': {
      const doc = new jsPDF({ unit: 'mm', format: 'a4' });
      let y = await desenharCabecalhoInstitucional(doc, {
        titulo: 'Carta de Apresentação',
        subtitulo: 'Provimento Efetivo — Concurso Público',
        etiquetaCodigo: 'DRH • EFETIVO',
        configs,
      });

      doc.setFillColor(...PMRC_COLORS.navyLight);
      doc.setDrawColor(...PMRC_COLORS.navyBorder);
      doc.roundedRect(15, y, 180, 12, 1.5, 1.5, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(...PMRC_COLORS.navyDark);
      doc.text(`Ao(À) Secretário(a) da ${secretaria}`, 20, y + 7.4);
      y += 20;

      const p1 = `Sirvo-me do presente para apresentar o(a) Sr.(ª) ${qualificacao}, havendo entregue a documentação exigida, a fim de atuar na função supramencionada junto a essa Secretaria Municipal.`;
      const p2 =
        'Solicitamos que sejam adotadas as providências administrativas cabíveis quanto à lotação, registro de efetivo exercício e comunicação tempestiva a esta Divisão de Recursos Humanos.';

      y = desenharCartaoDadosCandidato(doc, y, c, custom);
      y += 4;
      y = desenharParagrafosJustificados(doc, y, [p1, p2], { recuo: true, fontSize: 10.5, lineHeight: 5.8 });
      y += 14;

      desenharDataEAssinaturaAutoridade(
        doc,
        y,
        custom.chefeRhNome,
        custom.chefeRhCargo,
        configs?.assinantes_oficiais?.assinanteDiretorMatricula,
        dataIso
      );
      aplicarRodapeInstitucional(doc, dataIso, 'Carta de Apresentação — Efetivo');

      return {
        blob: doc.output('blob'),
        nomeArquivo: nomeArquivoCandidato(c, 'CartaApresentacao_Efetivo'),
        titulo: 'Carta de Apresentação — Efetivo',
        subtitulo: `${c.nome} → ${secretaria}`,
        textoSei: `CARTA DE APRESENTAÇÃO\n\nAo(À) Secretário(a) da ${secretaria}\n\n${p1}\n\n${p2}\n\n${formatarDataExtensoPTBR(dataIso, 'Rio Claro, RJ')}\n\n${custom.chefeRhNome}\n${custom.chefeRhCargo}`,
        paginas: doc.getNumberOfPages(),
      };
    }

    // -------------------------------------------------------------------------
    // 3. CARTA DE APRESENTAÇÃO — TEMPORÁRIA SEM PREJUÍZO (CartaApresentacao2)
    // -------------------------------------------------------------------------
    case 'carta_apresentacao_temporario_sp': {
      const doc = new jsPDF({ unit: 'mm', format: 'a4' });
      let y = await desenharCabecalhoInstitucional(doc, {
        titulo: 'Carta de Apresentação',
        subtitulo: 'Contratação Temporária — Sem Prejuízo à Classificação em Concurso Público',
        etiquetaCodigo: 'DRH • TEMP. S/P',
        configs,
      });

      doc.setFillColor(...PMRC_COLORS.navyLight);
      doc.setDrawColor(...PMRC_COLORS.navyBorder);
      doc.roundedRect(15, y, 180, 12, 1.5, 1.5, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(...PMRC_COLORS.navyDark);
      doc.text(`Ao(À) Secretário(a) da ${secretaria}`, 20, y + 7.4);
      y += 18;

      y = desenharCartaoDadosCandidato(doc, y, c, custom);
      y += 4;

      const p1 = `Sirvo-me do presente para apresentar o(a) Sr.(ª) ${qualificacao}, havendo entregue a documentação exigida, a fim de atuar na função supramencionada em regime de Contratação Temporária, para atendimento de necessidade excepcional em substituição de servidor(a) efetivo(a) afastado(a).`;
      const p2 =
        'Ressalta-se que o(a) candidato(a) foi formalmente cientificado(a) de que a presente contratação por tempo determinado não acarretará quaisquer prejuízos à sua ordem de classificação nem ao seu futuro chamamento para provimento em vaga efetiva do Concurso Público vigente.';

      y = desenharParagrafosJustificados(doc, y, [p1, p2], { recuo: true, fontSize: 10.3, lineHeight: 5.7 });
      y += 14;

      desenharDataEAssinaturaAutoridade(
        doc,
        y,
        custom.chefeRhNome,
        custom.chefeRhCargo,
        configs?.assinantes_oficiais?.assinanteDiretorMatricula,
        dataIso
      );
      aplicarRodapeInstitucional(doc, dataIso, 'Carta de Apresentação — Temporário s/ Prejuízo');

      return {
        blob: doc.output('blob'),
        nomeArquivo: nomeArquivoCandidato(c, 'CartaApresentacao_Temporario_SemPrejuizo'),
        titulo: 'Carta de Apresentação — Temporária (Sem Prejuízo)',
        subtitulo: `${c.nome} → ${secretaria}`,
        textoSei: `CARTA DE APRESENTAÇÃO (CONTRATAÇÃO TEMPORÁRIA SEM PREJUÍZO)\n\nAo(À) Secretário(a) da ${secretaria}\n\n${p1}\n\n${p2}\n\n${formatarDataExtensoPTBR(dataIso, 'Rio Claro, RJ')}\n\n${custom.chefeRhNome}\n${custom.chefeRhCargo}`,
        paginas: doc.getNumberOfPages(),
      };
    }

    // -------------------------------------------------------------------------
    // 4. CARTA DE APRESENTAÇÃO — TEMPORÁRIA PRAZO 15 DIAS EXAMES/ASO (CartaApresentacao3)
    // -------------------------------------------------------------------------
    case 'carta_apresentacao_temporario_15d': {
      const doc = new jsPDF({ unit: 'mm', format: 'a4' });
      let y = await desenharCabecalhoInstitucional(doc, {
        titulo: 'Carta de Apresentação',
        subtitulo: 'Contratação Temporária — Condicionada à Entrega de Exames e ASO (15 dias)',
        etiquetaCodigo: 'DRH • TEMP. 15D',
        configs,
      });

      doc.setFillColor(...PMRC_COLORS.navyLight);
      doc.setDrawColor(...PMRC_COLORS.navyBorder);
      doc.roundedRect(15, y, 180, 12, 1.5, 1.5, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(...PMRC_COLORS.navyDark);
      doc.text(`Ao(À) Secretário(a) da ${secretaria}`, 20, y + 7.4);
      y += 18;

      y = desenharCartaoDadosCandidato(doc, y, c, custom);
      y += 4;

      const p1 = `Sirvo-me do presente para apresentar o(a) Sr.(ª) ${qualificacao}, para atuar em regime de Contratação Temporária na função supramencionada.`;
      const p2 = `Esclarecemos que o(a) contratado(a) assinou Termo de Responsabilização cientificando-se do prazo improrrogável de 15 (quinze) dias corridos para apresentação de todos os exames médicos admissionais previstos na Portaria ${custom.portariaExames} e obtenção do Atestado de Saúde Ocupacional (ASO) com parecer APTO, sob pena de rescisão contratual unilateral imediata pela Administração Municipal.`;

      y = desenharParagrafosJustificados(doc, y, [p1, p2], { recuo: true, fontSize: 10.3, lineHeight: 5.7 });
      y += 14;

      desenharDataEAssinaturaAutoridade(
        doc,
        y,
        custom.chefeRhNome,
        custom.chefeRhCargo,
        configs?.assinantes_oficiais?.assinanteDiretorMatricula,
        dataIso
      );
      aplicarRodapeInstitucional(doc, dataIso, 'Carta de Apresentação — Temporário 15 Dias');

      return {
        blob: doc.output('blob'),
        nomeArquivo: nomeArquivoCandidato(c, 'CartaApresentacao_Temporario_15Dias'),
        titulo: 'Carta de Apresentação — Temporária (Prazo 15 dias)',
        subtitulo: `${c.nome} → ${secretaria}`,
        textoSei: `CARTA DE APRESENTAÇÃO (CONTRATAÇÃO TEMPORÁRIA — PRAZO 15 DIAS)\n\nAo(À) Secretário(a) da ${secretaria}\n\n${p1}\n\n${p2}\n\n${formatarDataExtensoPTBR(dataIso, 'Rio Claro, RJ')}\n\n${custom.chefeRhNome}\n${custom.chefeRhCargo}`,
        paginas: doc.getNumberOfPages(),
      };
    }

    // -------------------------------------------------------------------------
    // 5. CHECKLIST DE PROCESSO ADMISSIONAL — EFETIVO (a até z + Foto 3x4)
    // -------------------------------------------------------------------------
    case 'checklist_processo_admissional': {
      const doc = new jsPDF({ unit: 'mm', format: 'a4' });
      let y = await desenharCabecalhoInstitucional(doc, {
        titulo: 'Checklist de Processo Admissional',
        subtitulo: 'Conferência Documental Completa — Concurso Público / Efetivo',
        compacto: true,
        configs,
        exibirMolduraFoto: true,
        foto3x4DataUrl: custom.incluirFotoDrive ? ctx.fotoCandidatoDataUrl : null,
      });

      // Dados cadastrais compactos
      autoTable(doc, {
        startY: y,
        theme: 'grid',
        styles: { fontSize: 7.6, cellPadding: 1.5, textColor: PMRC_COLORS.ink, lineColor: PMRC_COLORS.border },
        headStyles: { fillColor: PMRC_COLORS.navy, textColor: 255, fontSize: 7.5 },
        body: [
          [
            { content: `Funcionário(a): ${c.nome.toUpperCase()}`, colSpan: 2, styles: { fontStyle: 'bold' } },
            `CPF: ${formatarCPF(c.cpf)}`,
          ],
          [
            `NIS / PIS-PASEP: ${custom.nisPisPasep || '___________________'}`,
            `Dt. Nasc.: ${formatarDataBR(c.dataNascimento) || '____/____/______'}`,
            `RG: ${c.rg || '______________'}`,
          ],
          [
            { content: `Cargo: ${c.cargoNome.toUpperCase()}`, styles: { fontStyle: 'bold' } },
            `Edital: ${c.editalCodigo || '—'}`,
            `Class.: ${c.posicaoAmpla ? `${c.posicaoAmpla}º AC` : '—'}${c.posicaoCotaRacial ? ` / ${c.posicaoCotaRacial}º Cota` : ''}${c.posicaoPcd ? ` / ${c.posicaoPcd}º PcD` : ''}`,
          ],
          [
            { content: `Secretaria: ${secretaria}`, colSpan: 2 },
            `Processo SEI: ${custom.seiNup || c.seiNup || '________________'}`,
          ],
        ],
        margin: { left: 15, right: 15 },
      });
      y = obterFinalY(doc, y + 25) + 3;

      // Bloco de 4 Verificações Internas Obrigatórias do DRH
      doc.setFillColor(...PMRC_COLORS.navyLight);
      doc.setDrawColor(...PMRC_COLORS.navyBorder);
      doc.roundedRect(15, y, 180, 15.5, 1.5, 1.5, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(...PMRC_COLORS.navyDark);
      doc.text('VERIFICAÇÕES INTERNAS OBRIGATÓRIAS (DRH / CONTROLE):', 18.5, y + 4.5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.4);
      doc.setTextColor(...PMRC_COLORS.ink);
      doc.text('(   ) Atestado de Saúde Ocupacional (ASO — Apto)', 18.5, y + 9.2);
      doc.text('(   ) Consulta Situação Cadastral na Receita Federal', 105, y + 9.2);
      doc.text('(   ) Consulta de Vínculos Públicos — TCE/RJ', 18.5, y + 13.5);
      doc.text('(   ) Declaração de Processo Administrativo Disciplinar (PAD)', 105, y + 13.5);
      y += 18.5;

      // Tabela alfabética a) até z)
      autoTable(doc, {
        startY: y,
        head: [['Item', 'Documentação Obrigatória do Candidato', 'OK', 'Pend.']],
        body: CHECKLIST_EFETIVO_ITENS.map(([letra, desc]) => [letra, desc, '[  ]', '[  ]']),
        theme: 'grid',
        styles: { fontSize: 7.2, cellPadding: 1.25, textColor: PMRC_COLORS.ink, lineColor: PMRC_COLORS.border },
        headStyles: { fillColor: PMRC_COLORS.navy, textColor: 255, fontSize: 7.5, fontStyle: 'bold' },
        alternateRowStyles: { fillColor: PMRC_COLORS.surface },
        columnStyles: {
          0: { cellWidth: 10, halign: 'center', fontStyle: 'bold' },
          2: { cellWidth: 12, halign: 'center' },
          3: { cellWidth: 12, halign: 'center' },
        },
        margin: { left: 15, right: 15 },
      });
      y = obterFinalY(doc, y + 150) + 3.5;

      // Bloco de dados bancários e contato no rodapé
      y = garantirEspacoPagina(doc, y, 24);
      autoTable(doc, {
        startY: y,
        theme: 'grid',
        styles: { fontSize: 7.4, cellPadding: 1.6, textColor: PMRC_COLORS.ink, lineColor: PMRC_COLORS.border },
        body: [
          [
            `Banco do Brasil S/A — Agência: ______________`,
            `Conta Corrente/Salário: ____________________`,
            `Data Conferência: ${formatarDataBR(dataIso)}`,
          ],
          [
            `E-mail: ${c.email || '___________________________'}`,
            `Telefone / Celular: ${c.telefone || '____________________'}`,
            `Conferido por: ___________________`,
          ],
        ],
        margin: { left: 15, right: 15 },
      });

      aplicarRodapeInstitucional(doc, dataIso, 'Checklist Processo Admissional (a–aa)');

      return {
        blob: doc.output('blob'),
        nomeArquivo: nomeArquivoCandidato(c, 'ChecklistProcessos'),
        titulo: 'Checklist de Processo Admissional (Efetivo)',
        subtitulo: `${c.nome} — ${c.cargoNome}`,
        textoSei: `CHECKLIST DE PROCESSO ADMISSIONAL\nCandidato: ${c.nome} | CPF: ${formatarCPF(c.cpf)} | Cargo: ${c.cargoNome} | Edital: ${c.editalCodigo}\n\nItens (a-aa):\n${CHECKLIST_EFETIVO_ITENS.map(([l, d]) => `${l} ${d}`).join('\n')}`,
        paginas: doc.getNumberOfPages(),
      };
    }

    // -------------------------------------------------------------------------
    // 6. RELAÇÃO DE DOCUMENTOS PARA ADMISSÃO DE CONTRATADOS (ChecklistContrato)
    // -------------------------------------------------------------------------
    case 'checklist_documentos_contratados': {
      const doc = new jsPDF({ unit: 'mm', format: 'a4' });
      let y = await desenharCabecalhoInstitucional(doc, {
        titulo: 'Relação de Documentos — Admissão de Contratados',
        subtitulo: 'Checklist de Conferência para Contratação Temporária / Comissionada',
        compacto: true,
        configs,
        exibirMolduraFoto: true,
        foto3x4DataUrl: custom.incluirFotoDrive ? ctx.fotoCandidatoDataUrl : null,
      });

      autoTable(doc, {
        startY: y,
        theme: 'grid',
        styles: { fontSize: 8, cellPadding: 1.8, textColor: PMRC_COLORS.ink, lineColor: PMRC_COLORS.border },
        body: [
          [
            { content: `Nome: ${c.nome.toUpperCase()}`, colSpan: 2, styles: { fontStyle: 'bold' } },
            `CPF: ${formatarCPF(c.cpf)}`,
          ],
          [
            { content: `Endereço: ${c.endereco || '_____________________________________________'}`, colSpan: 2 },
            `Telefone/Cel.: ${c.telefone || '________________'}`,
          ],
          [
            `Cargo/Função: ${c.cargoNome.toUpperCase()}`,
            `Local / Secretaria: ${secretaria}`,
            `E-mail: ${c.email || '________________'}`,
          ],
        ],
        margin: { left: 15, right: 15 },
      });
      y = obterFinalY(doc, y + 25) + 4;

      autoTable(doc, {
        startY: y,
        head: [['Nº', 'Documento Obrigatório para Contratação', 'Entregue', 'Obs.']],
        body: CHECKLIST_CONTRATADOS_ITENS.map((item, idx) => [
          String(idx + 1).padStart(2, '0'),
          item,
          '(   ) Sim   (   ) Não',
          '',
        ]),
        theme: 'grid',
        styles: { fontSize: 8, cellPadding: 2, textColor: PMRC_COLORS.ink, lineColor: PMRC_COLORS.border },
        headStyles: { fillColor: PMRC_COLORS.navy, textColor: 255, fontSize: 8.2 },
        alternateRowStyles: { fillColor: PMRC_COLORS.surface },
        columnStyles: {
          0: { cellWidth: 11, halign: 'center', fontStyle: 'bold' },
          2: { cellWidth: 32, halign: 'center' },
          3: { cellWidth: 26 },
        },
        margin: { left: 15, right: 15 },
      });
      y = obterFinalY(doc, y + 120) + 8;

      desenharDataEAssinaturaCandidato(doc, y, c, dataIso);
      aplicarRodapeInstitucional(doc, dataIso, 'Relação de Documentos — Contratados');

      return {
        blob: doc.output('blob'),
        nomeArquivo: nomeArquivoCandidato(c, 'ChecklistContrato'),
        titulo: 'Relação de Documentos para Admissão de Contratados',
        subtitulo: `${c.nome} — ${c.cargoNome}`,
        textoSei: `RELAÇÃO DE DOCUMENTOS — ADMISSÃO DE CONTRATADOS\nNome: ${c.nome} | CPF: ${formatarCPF(c.cpf)} | Cargo: ${c.cargoNome} | Secretaria: ${secretaria}\n\n${CHECKLIST_CONTRATADOS_ITENS.map((i, idx) => `${idx + 1}. ${i}`).join('\n')}`,
        paginas: doc.getNumberOfPages(),
      };
    }

    // -------------------------------------------------------------------------
    // 7. DECLARAÇÃO DE NÃO ACUMULAÇÃO DE CARGO (2 PÁGINAS C/ ANEXO CONSTITUCIONAL)
    // -------------------------------------------------------------------------
    case 'declaracao_nao_acumulacao': {
      const doc = new jsPDF({ unit: 'mm', format: 'a4' });
      let y = await desenharCabecalhoInstitucional(doc, {
        titulo: 'Declaração de Acumulação ou Não Acumulação de Cargo',
        subtitulo: 'Art. 37, incisos XVI, XVII e § 10 da Constituição Federal — Emenda Constitucional nº 41/2003',
        etiquetaCodigo: 'DRH • 2 PÁGS',
        compacto: true,
        configs,
      });

      y = desenharCartaoDadosCandidato(doc, y, c, custom);

      const intro = `DECLARO, para os devidos fins de ingresso no Serviço Público Municipal de Rio Claro/RJ e sob as penalidades previstas em Lei, que eu, ${qualificacao}, quanto ao exercício de outro cargo, emprego ou função pública na Administração Direta ou Indireta (União, Estados, Distrito Federal ou Municípios):`;
      y = desenharParagrafosJustificados(doc, y, [intro], { fontSize: 9.5, lineHeight: 4.8, gap: 3 });

      // 3 Opções estruturadas em cartões limpos
      const opcoes = [
        '(   )  NÃO ACUMULO nenhum outro cargo, emprego ou função pública em qualquer esfera de governo (Federal, Estadual, Distrital ou Municipal), na Administração Direta, Autárquica, Fundacional, Empresas Públicas ou Sociedades de Economia Mista.',
        '(   )  EXERÇO atualmente outro cargo/emprego/função pública NÃO acumulável e COMPROMETO-ME a protocolar pedido de vacância ou exoneração no órgão de origem antes da entrada em exercício neste Município, apresentando o comprovante ao DRH.',
        '(   )  ACUMULO licitamente (nos termos do Art. 37, XVI da CF/88) com o seguinte cargo/emprego/função pública, comprometendo-me a apresentar Declaração de Carga Horária para verificação de compatibilidade de horários:\n       Cargo/Função: ____________________________________________   Matrícula: __________________\n       Órgão/Entidade: __________________________________________   Admissão: ____/____/______\n       Carga Horária Semanal: _________ horas   |   Turno/Horário: ______________________________',
      ];

      for (const op of opcoes) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.8);
        const lines = doc.splitTextToSize(op, 172);
        const h = lines.length * 4.3 + 4.5;
        y = garantirEspacoPagina(doc, y, h + 3);
        doc.setFillColor(...PMRC_COLORS.surface);
        doc.setDrawColor(...PMRC_COLORS.border);
        doc.roundedRect(15, y, 180, h, 1.4, 1.4, 'FD');
        doc.setTextColor(...PMRC_COLORS.ink);
        doc.text(lines, 19, y + 4.6);
        y += h + 2.5;
      }

      const aposentadoria =
        'DECLARO ainda que (   ) NÃO PERCEBO  /  (   ) PERCEBO proventos de aposentadoria decorrentes dos artigos 40, 42 ou 142 da Constituição Federal (vedada a percepção simultânea com a remuneração de cargo, emprego ou função pública, ressalvados os cargos acumuláveis na forma da Constituição).';
      y = desenharParagrafosJustificados(doc, y + 1, [aposentadoria], { fontSize: 9, lineHeight: 4.6, gap: 3 });

      y = desenharBlocoArt299(doc, y, true);
      y = desenharBlocoLGPD(doc, y);
      desenharDataEAssinaturaCandidato(doc, y, c, dataIso);

      // PÁGINA 2 — ANEXO CONSTITUCIONAL COMPLETO
      doc.addPage();
      let y2 = await desenharCabecalhoInstitucional(doc, {
        titulo: 'Anexo à Declaração de Não Acumulação de Cargo',
        subtitulo: 'Fundamentação Constitucional — Constituição da República Federativa do Brasil de 1988',
        etiquetaCodigo: 'ANEXO LEGAL',
        compacto: true,
        configs,
      });

      const blocosLegais: Array<{ titulo: string; texto: string }> = [
        {
          titulo: 'CONSTITUIÇÃO FEDERAL — Art. 37, Inciso XVI',
          texto:
            'É vedada a acumulação remunerada de cargos públicos, exceto, quando houver compatibilidade de horários, observado em qualquer caso o disposto no inciso XI:\n  a) a de dois cargos de professor;\n  b) a de um cargo de professor com outro técnico ou científico;\n  c) a de dois cargos ou empregos privativos de profissionais de saúde, com profissões regulamentadas.',
        },
        {
          titulo: 'CONSTITUIÇÃO FEDERAL — Art. 37, Inciso XVII',
          texto:
            'A proibição de acumular estende-se a empregos e funções e abrange autarquias, fundações, empresas públicas, sociedades de economia mista, suas subsidiárias, e sociedades controladas, direta ou indiretamente, pelo poder público.',
        },
        {
          titulo: 'CONSTITUIÇÃO FEDERAL — Art. 37, § 10 (Redação dada pela EC nº 20/1998)',
          texto:
            'É vedada a percepção simultânea de proventos de aposentadoria decorrentes do art. 40 ou dos arts. 42 e 142 com a remuneração de cargo, emprego ou função pública, ressalvados os cargos acumuláveis na forma desta Constituição, os cargos eletivos e os cargos em comissão declarados em lei de livre nomeação e exoneração.',
        },
        {
          titulo: 'CONSTITUIÇÃO FEDERAL — Art. 37, Inciso XI (Teto Constitucional — EC nº 41/2003)',
          texto:
            'A remuneração e o subsídio dos ocupantes de cargos, funções e empregos públicos da administração direta, autárquica e fundacional, percebidos cumulativamente ou não, incluídas as vantagens pessoais ou de qualquer outra natureza, não poderão exceder o subsídio mensal, em espécie, dos Ministros do Supremo Tribunal Federal, aplicando-se como limite, nos Municípios, o subsídio do Prefeito.',
        },
        {
          titulo: 'EMENDA CONSTITUCIONAL Nº 20/1998 — Art. 11',
          texto:
            'A vedação prevista no art. 37, § 10, da Constituição Federal, não se aplica aos membros de poder e aos inativos, servidores e militares, que, até a publicação desta Emenda (16/12/1998), tenham ingressado novamente no serviço público por concurso público de provas ou de provas e títulos, e pelas demais formas previstas na Constituição Federal, sendo-lhes proibida a percepção de mais de uma aposentadoria pelo regime de previdência a que se refere o art. 40 da Constituição Federal.',
        },
        {
          titulo: 'REFERÊNCIA — Arts. 40, 42 e 142 da Constituição Federal',
          texto:
            '• Art. 40: Regime Próprio de Previdência Social dos servidores titulares de cargos efetivos da União, dos Estados, do Distrito Federal e dos Municípios.\n• Art. 42: Membros das Polícias Militares e Corpos de Bombeiros Militares (militares dos Estados, do Distrito Federal e dos Territórios).\n• Art. 142: Integrantes das Forças Armadas (Marinha, Exército e Aeronáutica).',
        },
      ];

      for (const bloco of blocosLegais) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.2);
        const lines = doc.splitTextToSize(bloco.texto, 172);
        const h = lines.length * 3.8 + 8.0;
        y2 = garantirEspacoPagina(doc, y2, h + 2.5);
        doc.setFillColor(...PMRC_COLORS.surface);
        doc.setDrawColor(...PMRC_COLORS.border);
        doc.roundedRect(15, y2, 180, h, 1.5, 1.5, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.1);
        doc.setTextColor(...PMRC_COLORS.navy);
        doc.text(bloco.titulo, 19, y2 + 4.7);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.1);
        doc.setTextColor(...PMRC_COLORS.ink);
        doc.text(lines, 19, y2 + 8.6);
        y2 += h + 2.2;
      }

      // Ciência do teor do Anexo + linha de assinatura do(a) candidato(a)
      const textoCienciaAnexo =
        'Declaro ter lido e tomado plena ciência do inteiro teor deste Anexo Constitucional, estando ciente das vedações, exceções e penalidades legais relativas à acumulação de cargos, empregos, funções públicas e proventos de aposentadoria.';
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(8.2);
      const linhasCiencia = doc.splitTextToSize(textoCienciaAnexo, 172);
      const alturaBlocoCiencia = linhasCiencia.length * 3.8 + 29;
      y2 = garantirEspacoPagina(doc, y2 + 1.5, alturaBlocoCiencia);

      doc.setFillColor(...PMRC_COLORS.surface);
      doc.setDrawColor(...PMRC_COLORS.navy);
      doc.setLineWidth(0.3);
      doc.roundedRect(15, y2, 180, alturaBlocoCiencia, 1.5, 1.5, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(...PMRC_COLORS.navy);
      doc.text('CIÊNCIA DO(A) CANDIDATO(A) QUANTO AO TEOR DO ANEXO', 19, y2 + 5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.1);
      doc.setTextColor(...PMRC_COLORS.ink);
      doc.text(linhasCiencia, 19, y2 + 9.4);

      const pageWidthAnexo = doc.internal.pageSize.getWidth();
      const dataYAnexo = y2 + 9.4 + linhasCiencia.length * 3.8 + 2.5;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(...PMRC_COLORS.slate);
      doc.text(formatarDataExtensoPTBR(dataIso, 'Rio Claro, RJ'), pageWidthAnexo / 2, dataYAnexo, {
        align: 'center',
      });

      const sigYAnexo = dataYAnexo + 9.5;
      doc.setDrawColor(...PMRC_COLORS.ink);
      doc.setLineWidth(0.35);
      doc.line(50, sigYAnexo, pageWidthAnexo - 50, sigYAnexo);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.6);
      doc.setTextColor(...PMRC_COLORS.ink);
      doc.text(c.nome.toUpperCase(), pageWidthAnexo / 2, sigYAnexo + 4.2, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.6);
      doc.setTextColor(...PMRC_COLORS.slate);
      doc.text(
        `Assinatura do(a) Candidato(a) — Ciência do Anexo   •   CPF: ${formatarCPF(c.cpf)}`,
        pageWidthAnexo / 2,
        sigYAnexo + 7.8,
        { align: 'center' }
      );

      aplicarRodapeInstitucional(doc, dataIso, 'Declaração de Não Acumulação de Cargo + Anexo CF/88');

      return {
        blob: doc.output('blob'),
        nomeArquivo: nomeArquivoCandidato(c, 'DeclaracaoAcumulacao'),
        titulo: 'Declaração de Não Acumulação de Cargo (2 Págs.)',
        subtitulo: `${c.nome} — com Anexo Constitucional CF/88`,
        textoSei: `DECLARAÇÃO DE NÃO ACUMULAÇÃO DE CARGO\n\n${intro}\n\n${opcoes.join('\n\n')}\n\n${aposentadoria}\n\n${formatarDataExtensoPTBR(dataIso, 'Rio Claro, RJ')}\n${c.nome} — CPF ${formatarCPF(c.cpf)}\n\nANEXO LEGAL — CIÊNCIA DO(A) CANDIDATO(A)\n${textoCienciaAnexo}\n____________________________________________\n${c.nome} — CPF ${formatarCPF(c.cpf)}`,
        paginas: doc.getNumberOfPages(),
      };
    }

    // -------------------------------------------------------------------------
    // 8. DECLARAÇÃO DE BENS E VALORES
    // -------------------------------------------------------------------------
    case 'declaracao_bens': {
      const doc = new jsPDF({ unit: 'mm', format: 'a4' });
      let y = await desenharCabecalhoInstitucional(doc, {
        titulo: 'Declaração de Bens e Valores',
        subtitulo: 'Art. 13 da Lei Federal nº 8.429/1992 (Lei de Improbidade Administrativa) e Art. 37 da CF/88',
        etiquetaCodigo: 'DRH • BENS',
        configs,
      });

      y = desenharCartaoDadosCandidato(doc, y, c, custom);
      const intro = `DECLARO, para fins de posse/exercício junto à Prefeitura Municipal de Rio Claro/RJ e em cumprimento ao disposto na legislação vigente, que eu, ${qualificacao}:`;
      y = desenharParagrafosJustificados(doc, y, [intro], { fontSize: 10, lineHeight: 5.2 });

      // Opções com linhas pautadas
      doc.setFillColor(...PMRC_COLORS.surface);
      doc.setDrawColor(...PMRC_COLORS.border);
      doc.roundedRect(15, y, 180, 11, 1.5, 1.5, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(...PMRC_COLORS.ink);
      doc.text('(   )  NÃO possuo bens, direitos ou valores patrimoniais em meu nome ou CPF.', 19, y + 6.8);
      y += 14.5;

      doc.setFillColor(...PMRC_COLORS.surface);
      doc.setDrawColor(...PMRC_COLORS.border);
      doc.roundedRect(15, y, 180, 62, 1.5, 1.5, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(...PMRC_COLORS.ink);
      doc.text('(   )  POSSUO os seguintes bens e valores em meu nome (ou conforme IRPF anexa):', 19, y + 6.5);
      doc.setDrawColor(...PMRC_COLORS.border);
      doc.setLineWidth(0.25);
      for (let i = 0; i < 7; i++) {
        const ly = y + 14.5 + i * 6.8;
        doc.line(19, ly, 190, ly);
      }
      y += 67;

      y = desenharBlocoArt299(doc, y, false);
      y = desenharBlocoLGPD(doc, y);
      desenharDataEAssinaturaCandidato(doc, y, c, dataIso);
      aplicarRodapeInstitucional(doc, dataIso, 'Declaração de Bens e Valores');

      return {
        blob: doc.output('blob'),
        nomeArquivo: nomeArquivoCandidato(c, 'DeclaracaoBens'),
        titulo: 'Declaração de Bens e Valores',
        subtitulo: c.nome,
        textoSei: `DECLARAÇÃO DE BENS E VALORES\n\n${intro}\n\n(  ) NÃO possuo bens ou propriedades em meu nome ou CPF.\n(  ) POSSUO os bens e valores declarados em relação anexa / IRPF.\n\n${formatarDataExtensoPTBR(dataIso, 'Rio Claro, RJ')}\n${c.nome} — CPF ${formatarCPF(c.cpf)}`,
        paginas: doc.getNumberOfPages(),
      };
    }

    // -------------------------------------------------------------------------
    // 9. DECLARAÇÃO DE PROCESSO ADMINISTRATIVO DISCIPLINAR (PAD / NÃO CONDENAÇÃO)
    // -------------------------------------------------------------------------
    case 'declaracao_pad_nao_condenacao': {
      const doc = new jsPDF({ unit: 'mm', format: 'a4' });
      let y = await desenharCabecalhoInstitucional(doc, {
        titulo: 'Declaração de Processo Administrativo Disciplinar',
        subtitulo: 'Idoneidade Funcional e Não Condenação em PAD',
        etiquetaCodigo: 'DRH • PAD',
        configs,
      });

      y = desenharCartaoDadosCandidato(doc, y, c, custom);
      const intro = `DECLARO, sob as penalidades previstas em Lei, que eu, ${qualificacao}, quanto à existência de Processo Administrativo Disciplinar (PAD) ou penalidade disciplinar aplicada no âmbito da Administração Pública Federal, Estadual, Distrital ou Municipal:`;
      y = desenharParagrafosJustificados(doc, y, [intro], { fontSize: 9.8, lineHeight: 5.1 });

      const opcoes = [
        '(   )  NÃO SOFRI penalidade disciplinar de suspensão, demissão, cassação de aposentadoria ou destituição de cargo em comissão no exercício de cargo, emprego ou função pública.',
        '(   )  ESTOU CUMPRINDO penalidade disciplinar decorrente de Processo Administrativo Disciplinar (PAD), conforme detalhamento abaixo:',
        '(   )  SOFRI penalidade em Processo Administrativo Disciplinar (PAD), conforme dados abaixo:\n       Data da Penalidade: ____/____/________     Cargo/Órgão: ___________________________________\n       Cumprimento / Situação: ___________________________   Motivo: _____________________________\n       Observações: ____________________________________________________________________________',
      ];

      for (const op of opcoes) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        const lines = doc.splitTextToSize(op, 172);
        const h = lines.length * 4.6 + 5;
        doc.setFillColor(...PMRC_COLORS.surface);
        doc.setDrawColor(...PMRC_COLORS.border);
        doc.roundedRect(15, y, 180, h, 1.5, 1.5, 'FD');
        doc.setTextColor(...PMRC_COLORS.ink);
        doc.text(lines, 19, y + 5.2);
        y += h + 3;
      }

      y = desenharBlocoArt299(doc, y + 2, true);
      y = desenharBlocoLGPD(doc, y);
      desenharDataEAssinaturaCandidato(doc, y, c, dataIso);
      aplicarRodapeInstitucional(doc, dataIso, 'Declaração de PAD / Não Condenação');

      return {
        blob: doc.output('blob'),
        nomeArquivo: nomeArquivoCandidato(c, 'DeclaracaoNaoCondenacao_PAD'),
        titulo: 'Declaração de Processo Administrativo Disciplinar (PAD)',
        subtitulo: c.nome,
        textoSei: `DECLARAÇÃO DE PROCESSO ADMINISTRATIVO DISCIPLINAR (PAD)\n\n${intro}\n\n${opcoes.join('\n\n')}\n\n${formatarDataExtensoPTBR(dataIso, 'Rio Claro, RJ')}\n${c.nome} — CPF ${formatarCPF(c.cpf)}`,
        paginas: doc.getNumberOfPages(),
      };
    }

    // -------------------------------------------------------------------------
    // 10. DECLARAÇÃO DE PARENTESCO (ANTINEPOTISMO)
    // -------------------------------------------------------------------------
    case 'declaracao_parentesco': {
      const doc = new jsPDF({ unit: 'mm', format: 'a4' });
      let y = await desenharCabecalhoInstitucional(doc, {
        titulo: 'Declaração de Parentesco (Antinepotismo)',
        subtitulo: 'Súmula Vinculante nº 13 do STF e Princípios da Moralidade e Impessoalidade',
        etiquetaCodigo: 'DRH • NEPOTISMO',
        configs,
      });

      y = desenharCartaoDadosCandidato(doc, y, c, custom);
      const p1 = `DECLARO, sob as penalidades contidas em Lei, que eu, ${qualificacao}, exercerei o cargo na condição de _______________________________ (Contratado / Comissionado), e que ___________________ (NÃO / SIM) sou cônjuge, companheiro(a) ou parente em linha reta, colateral ou por afinidade, até o terceiro grau, inclusive, da autoridade nomeante ou de servidor(a) da mesma pessoa jurídica investido(a) em cargo de direção, chefia ou assessoramento nos Poderes Legislativo, Executivo e da Administração Indireta do Município de Rio Claro/RJ.`;
      const p2 =
        'Caso positivo, informar nome, cargo/secretaria e grau de parentesco: ____________________________________________________________________________________________________________________________';

      y = desenharParagrafosJustificados(doc, y + 2, [p1, p2], { recuo: true, fontSize: 10.2, lineHeight: 5.6, gap: 5 });
      y += 4;
      y = desenharBlocoArt299(doc, y, false);
      y = desenharBlocoLGPD(doc, y);
      desenharDataEAssinaturaCandidato(doc, y + 2, c, dataIso);
      aplicarRodapeInstitucional(doc, dataIso, 'Declaração de Parentesco');

      return {
        blob: doc.output('blob'),
        nomeArquivo: nomeArquivoCandidato(c, 'DeclaracaoParentesco'),
        titulo: 'Declaração de Parentesco (Antinepotismo)',
        subtitulo: c.nome,
        textoSei: `DECLARAÇÃO DE PARENTESCO\n\n${p1}\n\n${p2}\n\n${formatarDataExtensoPTBR(dataIso, 'Rio Claro, RJ')}\n${c.nome} — CPF ${formatarCPF(c.cpf)}`,
        paginas: doc.getNumberOfPages(),
      };
    }

    // -------------------------------------------------------------------------
    // 11. DECLARAÇÃO DE RESIDÊNCIA
    // -------------------------------------------------------------------------
    case 'declaracao_residencia': {
      const doc = new jsPDF({ unit: 'mm', format: 'a4' });
      let y = await desenharCabecalhoInstitucional(doc, {
        titulo: 'Declaração de Residência',
        subtitulo: 'Lei Federal nº 7.115/1983 — Comprovação de Domicílio para Fins Funcionais',
        etiquetaCodigo: 'DRH • RESIDÊNCIA',
        configs,
      });

      y = desenharCartaoDadosCandidato(doc, y, c, custom);
      const p1 = `DECLARO, para os devidos fins de comprovação junto à Divisão de Recursos Humanos da Prefeitura Municipal de Rio Claro/RJ e sob as penas da Lei, que eu, ${qualificacao}, resido e sou domiciliado(a) no endereço abaixo especificado:`;
      y = desenharParagrafosJustificados(doc, y + 1, [p1], { recuo: true, fontSize: 10.2, lineHeight: 5.5 });

      // Caixa de endereço preenchida com cadastro + linhas complementares
      doc.setFillColor(...PMRC_COLORS.surface);
      doc.setDrawColor(...PMRC_COLORS.border);
      doc.roundedRect(15, y, 180, 32, 1.5, 1.5, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(...PMRC_COLORS.navy);
      doc.text('ENDEREÇO RESIDENCIAL COMPLETO:', 19, y + 5.5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(...PMRC_COLORS.ink);
      const endTexto = c.endereco?.trim()
        ? c.endereco.trim()
        : '___________________________________________________________________________';
      const endLines = doc.splitTextToSize(endTexto, 172);
      doc.text(endLines, 19, y + 12);
      doc.setDrawColor(...PMRC_COLORS.border);
      doc.line(19, y + 20, 190, y + 20);
      doc.line(19, y + 27, 190, y + 27);
      y += 37;

      const p2 =
        'Declaro estar ciente de que a declaração falsa sujeita o(a) declarante às sanções civis, administrativas e criminais previstas na legislação aplicável (Art. 2º da Lei nº 7.115/1983 e Art. 299 do Código Penal), comprometendo-me a informar prontamente ao DRH qualquer mudança futura de endereço ou telefone.';
      y = desenharParagrafosJustificados(doc, y, [p2], { recuo: true, fontSize: 9.8, lineHeight: 5.3 });

      y = desenharBlocoArt299(doc, y + 1, false);
      y = desenharBlocoLGPD(doc, y);
      desenharDataEAssinaturaCandidato(doc, y + 2, c, dataIso);
      aplicarRodapeInstitucional(doc, dataIso, 'Declaração de Residência');

      return {
        blob: doc.output('blob'),
        nomeArquivo: nomeArquivoCandidato(c, 'DeclaracaoResidencia'),
        titulo: 'Declaração de Residência',
        subtitulo: c.nome,
        textoSei: `DECLARAÇÃO DE RESIDÊNCIA\n\n${p1}\n\nEndereço: ${c.endereco || 'Não informado'}\n\n${p2}\n\n${formatarDataExtensoPTBR(dataIso, 'Rio Claro, RJ')}\n${c.nome} — CPF ${formatarCPF(c.cpf)}`,
        paginas: doc.getNumberOfPages(),
      };
    }

    // -------------------------------------------------------------------------
    // 12. DECLARAÇÃO DE CIÊNCIA E CONCORDÂNCIA (ENFERMIDADE PRÉ-EXISTENTE — LEI 264/2003)
    // -------------------------------------------------------------------------
    case 'declaracao_ciencia_enfermidade': {
      const doc = new jsPDF({ unit: 'mm', format: 'a4' });
      let y = await desenharCabecalhoInstitucional(doc, {
        titulo: 'Declaração de Ciência e Concordância',
        subtitulo: 'Enfermidade Pré-Existente — Estatuto dos Servidores (Lei Municipal nº 264/2003)',
        etiquetaCodigo: 'DRH • SAÚDE',
        configs,
      });

      y = desenharCartaoDadosCandidato(doc, y, c, custom);
      const p1 = `Eu, ${qualificacao}, DECLARO, sob as penas da Lei, que não possuo enfermidade pré-existente incapacitante para o exercício pleno das atribuições inerentes ao cargo para o qual fui convocado(a), nem condição de saúde omitida que acarrete de imediato licenças médicas prolongadas, redução de carga horária ou readaptação funcional, nos termos do Estatuto dos Servidores Públicos do Município de Rio Claro/RJ (Lei Municipal nº 264/2003).`;
      const p2 =
        'DECLARO ainda estar plenamente ciente de que a omissão de doença ou condição pré-existente durante a realização do exame médico admissional (ASO), uma vez constatada em perícia médica oficial da Administração Pública, poderá ensejar a instauração de procedimento administrativo competente para apuração de responsabilidade funcional e anulação do ato de investidura, assegurados o contraditório e a ampla defesa.';

      y = desenharParagrafosJustificados(doc, y + 2, [p1, p2], { recuo: true, fontSize: 10.1, lineHeight: 5.6, gap: 4.5 });
      y = desenharBlocoArt299(doc, y + 2, false);
      y = desenharBlocoLGPD(doc, y);
      desenharDataEAssinaturaCandidato(doc, y + 2, c, dataIso);
      aplicarRodapeInstitucional(doc, dataIso, 'Declaração de Ciência e Concordância — Lei 264/2003');

      return {
        blob: doc.output('blob'),
        nomeArquivo: nomeArquivoCandidato(c, 'DeclaracaoCienciaConcordancia'),
        titulo: 'Declaração de Ciência e Concordância (Enfermidade)',
        subtitulo: c.nome,
        textoSei: `DECLARAÇÃO DE CIÊNCIA E CONCORDÂNCIA\n\n${p1}\n\n${p2}\n\n${formatarDataExtensoPTBR(dataIso, 'Rio Claro, RJ')}\n${c.nome} — CPF ${formatarCPF(c.cpf)}`,
        paginas: doc.getNumberOfPages(),
      };
    }

    // -------------------------------------------------------------------------
    // 13. DECLARAÇÃO DE RESPONSABILIZAÇÃO DE EXAMES MÉDICOS (PORTARIA 041/2024 — 15 DIAS)
    // -------------------------------------------------------------------------
    case 'declaracao_responsabilizacao_exames': {
      const doc = new jsPDF({ unit: 'mm', format: 'a4' });
      let y = await desenharCabecalhoInstitucional(doc, {
        titulo: 'Declaração de Responsabilização — Exames Médicos',
        subtitulo: `Entrega de Exames Admissionais e ASO no Prazo de 15 Dias — Portaria ${custom.portariaExames}`,
        etiquetaCodigo: 'DRH • EXAMES 15D',
        configs,
      });

      y = desenharCartaoDadosCandidato(doc, y, c, custom);
      const p1 = `Eu, ${qualificacao}, DECLARO para os devidos fins que me responsabilizo integralmente pela realização e entrega de todos os exames médicos admissionais exigidos pela Portaria ${custom.portariaExames}, bem como pela apresentação do Atestado de Saúde Ocupacional (ASO) com parecer APTO junto à Divisão de Recursos Humanos da Prefeitura Municipal de Rio Claro/RJ, no prazo máximo e improrrogável de 15 (quinze) dias corridos a contar da presente data.`;
      const p2 =
        'Declaro estar plenamente ciente e de acordo que o descumprimento do prazo acima estipulado, ou a obtenção de parecer médico INAPTO, implicará na imediata rescisão unilateral do Contrato por Prazo Determinado pela Administração Municipal, sem que me caiba direito a qualquer indenização ou reclamação posterior.';

      y = desenharParagrafosJustificados(doc, y + 2, [p1, p2], { recuo: true, fontSize: 10.2, lineHeight: 5.6, gap: 4.5 });
      y = desenharBlocoLGPD(doc, y + 2);
      desenharDataEAssinaturaCandidato(doc, y + 4, c, dataIso);
      aplicarRodapeInstitucional(doc, dataIso, 'Responsabilização Exames Médicos — 15 dias');

      return {
        blob: doc.output('blob'),
        nomeArquivo: nomeArquivoCandidato(c, 'DeclaracaoResponsabilizacaoExamesMedicos'),
        titulo: 'Declaração de Responsabilização — Exames Médicos (15d)',
        subtitulo: c.nome,
        textoSei: `DECLARAÇÃO DE RESPONSABILIZAÇÃO DE ENTREGA DE EXAMES MÉDICOS\n\n${p1}\n\n${p2}\n\n${formatarDataExtensoPTBR(dataIso, 'Rio Claro, RJ')}\n${c.nome} — CPF ${formatarCPF(c.cpf)}`,
        paginas: doc.getNumberOfPages(),
      };
    }

    // -------------------------------------------------------------------------
    // 14. DECLARAÇÃO DE COMPARECIMENTO (COMPROVANTE INDIVIDUAL DRH)
    // -------------------------------------------------------------------------
    case 'declaracao_comparecimento': {
      const doc = new jsPDF({ unit: 'mm', format: 'a4' });
      let y = await desenharCabecalhoInstitucional(doc, {
        titulo: 'Declaração de Comparecimento',
        subtitulo: 'Comprovante Oficial de Atendimento — Divisão de Recursos Humanos',
        etiquetaCodigo: 'DRH • PRESENÇA',
        configs,
      });

      y += 4;
      y = desenharCartaoDadosCandidato(doc, y, c, custom);
      y += 6;

      const hora = custom.horarioComparecimento || '09:00';
      const dataComp = formatarDataBR(custom.dataComparecimentoIso || dataIso);
      const p1 = `Declaramos, para os devidos fins de comprovação junto a quem interessar possa, que o(a) Sr.(ª) ${qualificacao}, compareceu à Divisão de Recursos Humanos da Prefeitura Municipal de Rio Claro/RJ no dia ${dataComp}, às ${hora}h, para assinatura do Termo de Comparecimento, ciência das orientações admissionais e entrega de documentação pertinente ao cargo.`;
      const p2 = 'Por ser expressão da verdade, firmamos a presente declaração.';

      y = desenharParagrafosJustificados(doc, y, [p1, p2], { recuo: true, fontSize: 10.6, lineHeight: 6, gap: 5 });
      y += 16;

      desenharDataEAssinaturaAutoridade(
        doc,
        y,
        custom.chefeRhNome,
        custom.chefeRhCargo,
        configs?.assinantes_oficiais?.assinanteDiretorMatricula,
        dataIso
      );
      aplicarRodapeInstitucional(doc, dataIso, 'Declaração de Comparecimento');

      return {
        blob: doc.output('blob'),
        nomeArquivo: nomeArquivoCandidato(c, 'DeclaracaoComparecimento'),
        titulo: 'Declaração de Comparecimento',
        subtitulo: `${c.nome} — ${dataComp} às ${hora}h`,
        textoSei: `DECLARAÇÃO DE COMPARECIMENTO\n\n${p1}\n\n${p2}\n\n${formatarDataExtensoPTBR(dataIso, 'Rio Claro, RJ')}\n\n${custom.chefeRhNome}\n${custom.chefeRhCargo}`,
        paginas: doc.getNumberOfPages(),
      };
    }

    // -------------------------------------------------------------------------
    // 15. QUESTIONÁRIO DE SAÚDE PARA EXAMES ADMISSIONAIS (44 ITENS + 31.1 — 2 PÁGS)
    // -------------------------------------------------------------------------
    case 'questionario_saude_admissional': {
      const doc = new jsPDF({ unit: 'mm', format: 'a4' });
      let y = await desenharCabecalhoInstitucional(doc, {
        titulo: 'Questionário de Saúde — Exames Admissionais',
        subtitulo: 'Declaração Pessoal de Antecedentes Clínicos e Ocupacionais (Sigilo Médico / LGPD)',
        etiquetaCodigo: 'DRH • 44 ITENS',
        compacto: true,
        configs,
      });

      y = desenharCartaoDadosCandidato(doc, y, c, custom);

      const rows: Array<Array<string | { content: string; colSpan?: number; styles?: Record<string, unknown> }>> = [];
      for (const item of PERGUNTAS_QUESTIONARIO_SAUDE) {
        rows.push([item.num, item.texto, '(  ) Sim', '(  ) Não', '(  ) N/Sei']);
        if (item.detalhe) {
          rows.push([
            '',
            {
              content: `${item.detalhe} ___________________________________________________________`,
              colSpan: 4,
              styles: { fontSize: 7, textColor: PMRC_COLORS.slate, fillColor: [252, 253, 255], fontStyle: 'italic' },
            },
          ]);
        }
      }

      autoTable(doc, {
        startY: y,
        head: [['Nº', 'Pergunta Clínica / Ocupacional', 'Sim', 'Não', 'Não Sei']],
        body: rows,
        theme: 'grid',
        styles: { fontSize: 7.3, cellPadding: 1.25, textColor: PMRC_COLORS.ink, lineColor: PMRC_COLORS.border },
        headStyles: { fillColor: PMRC_COLORS.navy, textColor: 255, fontSize: 7.6, fontStyle: 'bold' },
        columnStyles: {
          0: { cellWidth: 10, halign: 'center', fontStyle: 'bold' },
          2: { cellWidth: 15, halign: 'center' },
          3: { cellWidth: 15, halign: 'center' },
          4: { cellWidth: 17, halign: 'center' },
        },
        margin: { left: 15, right: 15, bottom: 18 },
      });

      y = obterFinalY(doc, 220) + 4;
      y = desenharBlocoArt299(doc, y, false);
      y = desenharBlocoLGPD(doc, y);
      desenharDataEAssinaturaCandidato(doc, y, c, dataIso);
      aplicarRodapeInstitucional(doc, dataIso, 'Questionário de Saúde Admissional (44 itens)');

      return {
        blob: doc.output('blob'),
        nomeArquivo: nomeArquivoCandidato(c, 'QuestionarioSaude'),
        titulo: 'Questionário de Saúde para Exames Admissionais',
        subtitulo: `${c.nome} — 44 perguntas clínicas`,
        textoSei: `QUESTIONÁRIO DE SAÚDE ADMISSIONAL\nCandidato: ${c.nome} | CPF: ${formatarCPF(c.cpf)} | Cargo: ${c.cargoNome}\n\n${PERGUNTAS_QUESTIONARIO_SAUDE.map((q) => `${q.num}. ${q.texto} [ ] Sim [ ] Não [ ] Não sei`).join('\n')}`,
        paginas: doc.getNumberOfPages(),
      };
    }

    // -------------------------------------------------------------------------
    // 16. AUTODECLARAÇÃO DE COR/RAÇA — CANDIDATO (LEI 12.990/2014)
    // -------------------------------------------------------------------------
    case 'autodeclaracao_cor_raca': {
      const doc = new jsPDF({ unit: 'mm', format: 'a4' });
      let y = await desenharCabecalhoInstitucional(doc, {
        titulo: 'Autodeclaração de Cor / Raça',
        subtitulo: 'Reserva de Vagas — Lei Federal nº 12.990/2014 e Normas do Edital',
        etiquetaCodigo: 'COTA RACIAL',
        configs,
      });

      y = desenharCartaoDadosCandidato(doc, y, c, custom);
      const p1 = `Eu, ${qualificacao}, DECLARO, sob as penas da Lei e para os fins específicos de atendimento às normas de reserva de vagas aos candidatos negros previstas na Lei Federal nº 12.990/2014 e no Edital do certame, que me autodeclaro pessoa negra de cor/raça:`;
      y = desenharParagrafosJustificados(doc, y + 2, [p1], { recuo: true, fontSize: 10.2, lineHeight: 5.6 });

      doc.setFillColor(...PMRC_COLORS.surface);
      doc.setDrawColor(...PMRC_COLORS.navy);
      doc.setLineWidth(0.35);
      doc.roundedRect(35, y, 140, 14, 1.8, 1.8, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(...PMRC_COLORS.navyDark);
      doc.text('(   )  PRETO(A)                     (   )  PARDO(A)', 105, y + 8.6, { align: 'center' });
      y += 20;

      const p2 =
        'Declaro estar plenamente ciente de que esta autodeclaração será submetida ao procedimento complementar de heteroidentificação realizado pela Comissão Municipal designada, com avaliação exclusiva dos aspectos fenotípicos, e que a constatação de declaração falsa implicará na eliminação do concurso e anulação de eventual nomeação/posse, sem prejuízo das demais sanções legais cabíveis, assegurados o contraditório e a ampla defesa.';
      y = desenharParagrafosJustificados(doc, y, [p2], { recuo: true, fontSize: 9.8, lineHeight: 5.4 });

      y = desenharBlocoArt299(doc, y + 1, false);
      y = desenharBlocoLGPD(doc, y);
      desenharDataEAssinaturaCandidato(doc, y + 2, c, dataIso);
      aplicarRodapeInstitucional(doc, dataIso, 'Autodeclaração de Cor/Raça — Lei 12.990/2014');

      return {
        blob: doc.output('blob'),
        nomeArquivo: nomeArquivoCandidato(c, 'Autodeclaracao_CorRaca'),
        titulo: 'Autodeclaração de Cor/Raça — Candidato',
        subtitulo: c.nome,
        textoSei: `AUTODECLARAÇÃO DE COR/RAÇA (LEI Nº 12.990/2014)\n\n${p1}\n(  ) PRETO(A)   (  ) PARDO(A)\n\n${p2}\n\n${formatarDataExtensoPTBR(dataIso, 'Rio Claro, RJ')}\n${c.nome} — CPF ${formatarCPF(c.cpf)}`,
        paginas: doc.getNumberOfPages(),
      };
    }

    // -------------------------------------------------------------------------
    // 17. PARECER DA COMISSÃO DE VERIFICAÇÃO DE AFRO-DESCENDÊNCIA (PORTARIA 452/2019)
    // -------------------------------------------------------------------------
    case 'parecer_comissao_afro': {
      const doc = new jsPDF({ unit: 'mm', format: 'a4' });
      let y = await desenharCabecalhoInstitucional(doc, {
        titulo: 'Parecer da Comissão de Verificação de Afro-Descendência',
        subtitulo: `Procedimento de Heteroidentificação — ${custom.comissaoPortaria}`,
        etiquetaCodigo: 'COMISSÃO • COTA',
        configs,
      });

      y = desenharCartaoDadosCandidato(doc, y, c, custom);
      const p1 = `A Comissão Especial de Verificação de Afro-Descendência (Heteroidentificação), constituída pela ${custom.comissaoPortaria}, reunida nesta data para proceder à entrevista e avaliação presencial exclusivamente fenotípica do(a) candidato(a) acima identificado(a), concorrente às vagas reservadas à cota racial do Edital ${c.editalCodigo || 'vigente'}, DELIBERA e emite o seguinte parecer conclusivo:`;
      y = desenharParagrafosJustificados(doc, y + 2, [p1], { recuo: true, fontSize: 10, lineHeight: 5.5 });

      // Caixa de deliberação
      doc.setFillColor(...PMRC_COLORS.navyLight);
      doc.setDrawColor(...PMRC_COLORS.navy);
      doc.setLineWidth(0.35);
      doc.roundedRect(15, y, 180, 26, 1.8, 1.8, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(...PMRC_COLORS.navyDark);
      doc.text('(   )  SATISFAZ (DEFERIDO)', 22, y + 9);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.8);
      doc.setTextColor(...PMRC_COLORS.slate);
      doc.text('O(A) candidato(a) possui características fenotípicas compatíveis com a autodeclaração para cota racial.', 28, y + 13.5);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(...PMRC_COLORS.rose);
      doc.text('(   )  NÃO SATISFAZ (INDEFERIDO)', 22, y + 20.5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.8);
      doc.setTextColor(...PMRC_COLORS.slate);
      doc.text('Autodeclaração não confirmada (assegurado direito a recurso administrativo no prazo editalício).', 28, y + 24.5);
      y += 32;

      // Justificativa / Observações
      doc.setFillColor(...PMRC_COLORS.surface);
      doc.setDrawColor(...PMRC_COLORS.border);
      doc.roundedRect(15, y, 180, 26, 1.5, 1.5, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(...PMRC_COLORS.muted);
      doc.text('OBSERVAÇÕES / FUNDAMENTAÇÃO DA COMISSÃO:', 19, y + 5.5);
      doc.line(19, y + 12, 190, y + 12);
      doc.line(19, y + 18, 190, y + 18);
      doc.line(19, y + 23.5, 190, y + 23.5);
      y += 33;

      // Data
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(...PMRC_COLORS.ink);
      doc.text(formatarDataExtensoPTBR(dataIso, 'Rio Claro, RJ'), 105, y, { align: 'center' });
      y += 16;

      // 3 Assinaturas dos membros da comissão
      const membros = [custom.comissaoMembro1, custom.comissaoMembro2, custom.comissaoMembro3];
      const positions = [42, 105, 168];
      doc.setDrawColor(...PMRC_COLORS.ink);
      doc.setLineWidth(0.3);
      for (let i = 0; i < 3; i++) {
        const cx = positions[i];
        doc.line(cx - 25, y, cx + 25, y);
        const [nomeM, matM] = (membros[i] || `Membro ${i + 1}`).split('—').map((s) => s.trim());
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.8);
        doc.setTextColor(...PMRC_COLORS.ink);
        doc.text(doc.splitTextToSize(nomeM || '', 50), cx, y + 4.2, { align: 'center' });
        if (matM) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(7.2);
          doc.setTextColor(...PMRC_COLORS.muted);
          doc.text(matM, cx, y + 10.5, { align: 'center' });
        }
      }

      aplicarRodapeInstitucional(doc, dataIso, `Parecer Heteroidentificação — ${custom.comissaoPortaria}`);

      return {
        blob: doc.output('blob'),
        nomeArquivo: nomeArquivoCandidato(c, 'Parecer_ComissaoHeteroidentificacao'),
        titulo: 'Parecer da Comissão de Heteroidentificação',
        subtitulo: `${c.nome} — ${custom.comissaoPortaria}`,
        textoSei: `PARECER DA COMISSÃO DE VERIFICAÇÃO DE AFRO-DESCENDÊNCIA (${custom.comissaoPortaria})\n\nCandidato: ${c.nome} | CPF: ${formatarCPF(c.cpf)} | Cargo: ${c.cargoNome}\n\nResultado: (  ) SATISFAZ   (  ) NÃO SATISFAZ\n\nMembros: ${membros.join(' | ')}\n${formatarDataExtensoPTBR(dataIso, 'Rio Claro, RJ')}`,
        paginas: doc.getNumberOfPages(),
      };
    }

    // -------------------------------------------------------------------------
    // 18. TERMO DE CIÊNCIA E INTERESSE EM CONTRATAÇÃO TEMPORÁRIA
    // -------------------------------------------------------------------------
    case 'termo_ciencia_contratacao_temp': {
      const doc = new jsPDF({ unit: 'mm', format: 'a4' });
      let y = await desenharCabecalhoInstitucional(doc, {
        titulo: 'Termo de Ciência e Interesse em Contratação Temporária',
        subtitulo: 'Aproveitamento Temporário de Aprovado em Concurso Público — Sem Prejuízo à Vaga Efetiva',
        etiquetaCodigo: 'DRH • TERMO TEMP',
        configs,
      });

      y = desenharCartaoDadosCandidato(doc, y, c, custom);
      const p1 = `Eu, ${qualificacao}, DECLARO para os devidos fins que fui formalmente consultado(a) pela Divisão de Recursos Humanos da Prefeitura Municipal de Rio Claro/RJ acerca do interesse em firmar Contrato por Prazo Determinado (Contratação Temporária), em virtude da inexistência de candidatos aprovados em Processo Seletivo Simplificado vigente para a função, visando suprir demanda temporária da Secretaria Municipal de ${secretaria}.`;
      const p2 =
        'Declaro ainda ter sido cientificado(a) de que a aceitação ou recusa da presente proposta de contratação temporária NÃO acarreta qualquer prejuízo à minha classificação nem ao direito de futura convocação para o cargo efetivo do Concurso Público no qual fui aprovado(a).';

      y = desenharParagrafosJustificados(doc, y + 2, [p1, p2], { recuo: true, fontSize: 10.2, lineHeight: 5.6, gap: 4 });

      doc.setFillColor(...PMRC_COLORS.navyLight);
      doc.setDrawColor(...PMRC_COLORS.navy);
      doc.roundedRect(15, y + 2, 180, 18, 1.8, 1.8, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.8);
      doc.setTextColor(...PMRC_COLORS.navyDark);
      doc.text('MANIFESTAÇÃO EXPRESSA DO(A) CANDIDATO(A):', 20, y + 8);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(...PMRC_COLORS.ink);
      doc.text('(   )  DESEJO firmar a Contratação Temporária          (   )  NÃO DESEJO firmar o contrato', 20, y + 15);
      y += 26;

      y = desenharBlocoLGPD(doc, y);
      desenharDataEAssinaturaCandidato(doc, y + 4, c, dataIso);
      aplicarRodapeInstitucional(doc, dataIso, 'Termo de Ciência — Contratação Temporária');

      return {
        blob: doc.output('blob'),
        nomeArquivo: nomeArquivoCandidato(c, 'TermoCiencia_ContratacaoTemporaria'),
        titulo: 'Termo de Ciência — Contratação Temporária',
        subtitulo: c.nome,
        textoSei: `TERMO DE CIÊNCIA E INTERESSE EM CONTRATAÇÃO TEMPORÁRIA\n\n${p1}\n\n${p2}\n\nOpção: (  ) DESEJO   (  ) NÃO DESEJO\n\n${formatarDataExtensoPTBR(dataIso, 'Rio Claro, RJ')}\n${c.nome} — CPF ${formatarCPF(c.cpf)}`,
        paginas: doc.getNumberOfPages(),
      };
    }

    // -------------------------------------------------------------------------
    // 19. TERMO DE DESISTÊNCIA DEFINITIVA (COM 2 TESTEMUNHAS)
    // -------------------------------------------------------------------------
    case 'termo_desistencia_definitiva': {
      const doc = new jsPDF({ unit: 'mm', format: 'a4' });
      let y = await desenharCabecalhoInstitucional(doc, {
        titulo: 'Termo de Desistência Definitiva',
        subtitulo: 'Renúncia Expressa e Irretratável à Nomeação / Convocação',
        etiquetaCodigo: 'DRH • DESISTÊNCIA',
        configs,
      });

      y = desenharCartaoDadosCandidato(doc, y, c, custom);
      const p1 = `Eu, ${qualificacao}, DECLARO, por minha livre e espontânea vontade, em caráter irretratável e irrevogável, que DESISTO DEFINITIVAMENTE da nomeação e posse no cargo para o qual fui convocado(a) pela Prefeitura Municipal de Rio Claro/RJ, autorizando a Administração Pública a convocar imediatamente o(a) próximo(a) candidato(a) na ordem rigorosa de classificação do certame.`;
      const p2 =
        'Declaro estar plenamente ciente de que a assinatura do presente termo implica a minha exclusão definitiva do cadastro de aprovados para o referido cargo, nada mais tendo a reclamar em juízo ou fora dele.';

      y = desenharParagrafosJustificados(doc, y + 3, [p1, p2], { recuo: true, fontSize: 10.3, lineHeight: 5.7, gap: 4.5 });
      y = desenharBlocoLGPD(doc, y + 2);
      desenharDataEAssinaturaCandidato(doc, y + 4, c, dataIso, { incluirTestemunhas: true });
      aplicarRodapeInstitucional(doc, dataIso, 'Termo de Desistência Definitiva');

      return {
        blob: doc.output('blob'),
        nomeArquivo: nomeArquivoCandidato(c, 'TermoDesistencia'),
        titulo: 'Termo de Desistência Definitiva',
        subtitulo: c.nome,
        textoSei: `TERMO DE DESISTÊNCIA DEFINITIVA\n\n${p1}\n\n${p2}\n\n${formatarDataExtensoPTBR(dataIso, 'Rio Claro, RJ')}\n${c.nome} — CPF ${formatarCPF(c.cpf)}\nTestemunhas (2)`,
        paginas: doc.getNumberOfPages(),
      };
    }

    // -------------------------------------------------------------------------
    // 20. PUBLICIDADE DE CONVOCAÇÃO DO CONCURSO PÚBLICO (LOTE — DIÁRIO OFICIAL)
    // -------------------------------------------------------------------------
    case 'publicidade_convocacao_lote': {
      const lista = listaLoteOuExemplo(ctx);
      const editalRef = lista[0]?.editalCodigo || 'CONCURSO PÚBLICO 01/2023';
      const doc = new jsPDF({ unit: 'mm', format: 'a4' });
      let y = await desenharCabecalhoInstitucional(doc, {
        titulo: 'Publicidade de Convocação do Concurso Público',
        subtitulo: `${editalRef} • Publicação Oficial — Diário Oficial e Portal PMRC`,
        etiquetaCodigo: `LOTE • ${lista.length} CAND.`,
        configs,
      });

      const paramsEditalSalvo = carregarParametrosEdital(editalRef);
      const corpo = paramsEditalSalvo.textoPublicidadeOficial?.trim()
        ? obterTextoPublicidadeEfetivo(paramsEditalSalvo)
        : `O Prefeito Municipal de Rio Claro, RJ, no uso de suas atribuições legais, torna público que, nesta data, estão sendo convocados os candidatos listados a seguir para comparecerem ao Departamento de Recursos Humanos, na sede da Prefeitura Municipal de Rio Claro (Av. João Batista Portugal, nº 230 — Centro), conforme dispõe o Edital ${editalRef}, obedecendo estritamente a ordem de classificação final do Concurso Público homologado através do Decreto ${custom.decretoHomologacao}. As convocações estão sendo realizadas através de publicação no Diário Oficial do Município, no site oficial da Prefeitura e telegramas com aviso de recebimento, onde constam a data e o horário para comparecimento no prazo máximo de ${custom.prazoDiasTexto} dias, conforme Portaria ${custom.portariaPrazo}. O não comparecimento quando convocado implicará na exclusão e desclassificação do candidato, conforme Capítulo 14, Item 7.2 do Edital.`;

      y = desenharParagrafosJustificados(doc, y + 1, [corpo], { recuo: true, fontSize: 9.6, lineHeight: 5, gap: 4 });

      // Assinatura Prefeito centralizada
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(...PMRC_COLORS.ink);
      doc.text(custom.prefeitoNome, 105, y + 6, { align: 'center' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.6);
      doc.setTextColor(...PMRC_COLORS.slate);
      doc.text(`${custom.prefeitoCargo} — ${custom.prefeitoMatricula}`, 105, y + 10.5, { align: 'center' });
      doc.setFontSize(9);
      doc.setTextColor(...PMRC_COLORS.ink);
      doc.text(formatarDataExtensoPTBR(dataIso, 'Rio Claro, RJ'), 105, y + 17.5, { align: 'center' });
      y += 23;

      autoTable(doc, {
        startY: y,
        head: [['Nome do Candidato', 'Cargo / Função', 'A.C.', 'Cota', 'PcD', 'Comparecimento / Situação']],
        body: lista.map((item) => [
          item.nome.toUpperCase(),
          item.cargoNome.toUpperCase(),
          item.posicaoAmpla ? `${item.posicaoAmpla}º` : '—',
          item.posicaoCotaRacial ? `${item.posicaoCotaRacial}º` : '—',
          item.posicaoPcd ? `${item.posicaoPcd}º` : '—',
          item.eventoComparecimento || `${formatarDataBR(custom.dataComparecimentoIso)} às ${custom.horarioComparecimento}h`,
        ]),
        theme: 'grid',
        styles: { fontSize: 7.8, cellPadding: 2, textColor: PMRC_COLORS.ink, lineColor: PMRC_COLORS.border },
        headStyles: { fillColor: PMRC_COLORS.navy, textColor: 255, fontSize: 8, fontStyle: 'bold' },
        alternateRowStyles: { fillColor: PMRC_COLORS.surface },
        columnStyles: {
          2: { cellWidth: 12, halign: 'center' },
          3: { cellWidth: 12, halign: 'center' },
          4: { cellWidth: 12, halign: 'center' },
          5: { cellWidth: 40 },
        },
        margin: { left: 15, right: 15, bottom: 18 },
      });

      aplicarRodapeInstitucional(doc, dataIso, `Publicidade de Convocação (${lista.length} candidato(s))`);

      return {
        blob: doc.output('blob'),
        nomeArquivo: `Publicidade_Convocacao_${dataIso}_${lista.length}cand.pdf`,
        titulo: `Publicidade de Convocação (${lista.length} candidato(s))`,
        subtitulo: editalRef,
        textoSei: `PUBLICIDADE DE CONVOCAÇÃO — ${editalRef}\n\n${corpo}\n\n${custom.prefeitoNome} — ${custom.prefeitoCargo} (${custom.prefeitoMatricula})\n${formatarDataExtensoPTBR(dataIso, 'Rio Claro, RJ')}\n\nCANDIDATOS CONVOCADOS:\n${lista.map((i) => `- ${i.nome} | ${i.cargoNome} | AC: ${i.posicaoAmpla ?? '-'} | Cota: ${i.posicaoCotaRacial ?? '-'} | PcD: ${i.posicaoPcd ?? '-'} | ${i.eventoComparecimento || formatarDataBR(custom.dataComparecimentoIso)}`).join('\n')}`,
        paginas: doc.getNumberOfPages(),
      };
    }

    // -------------------------------------------------------------------------
    // 21. TERMO DE COMPARECIMENTO EM LOTE (LISTA DE PRESENÇA / RETIRADA DE PORTARIA)
    // -------------------------------------------------------------------------
    case 'termo_comparecimento_lote': {
      const lista = listaLoteOuExemplo(ctx);
      const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      let y = await desenharCabecalhoInstitucional(doc, {
        titulo: 'Termo de Comparecimento e Retirada de Portaria',
        subtitulo: `Lista Oficial de Presença de Convocados — Ciência e Recebimento de Cópia da Portaria ${custom.portariaComparecimento}`,
        etiquetaCodigo: `PAUTA • ${lista.length} CAND.`,
        compacto: true,
        configs,
      });

      const textoIntro = `Os candidatos abaixo relacionados compareceram à Divisão de Recursos Humanos da Prefeitura Municipal de Rio Claro/RJ atendendo à convocação oficial, declarando ciência das orientações admissionais, prazos de entrega de documentação e recebimento de cópia da Portaria ${custom.portariaComparecimento} para realização dos exames médicos admissionais.`;
      y = desenharParagrafosJustificados(doc, y, [textoIntro], { fontSize: 8.8, lineHeight: 4.5, gap: 3 });

      autoTable(doc, {
        startY: y,
        head: [['Nome do Candidato', 'Cargo', 'A.C.', 'Cota', 'PcD', 'Dt. Conv.', 'Assinatura / Data / Hora / Celular']],
        body: lista.map((item) => [
          `${item.nome.toUpperCase()}\nCPF: ${item.cpfMascarado}`,
          item.cargoNome.toUpperCase(),
          item.posicaoAmpla ? `${item.posicaoAmpla}º` : '—',
          item.posicaoCotaRacial ? `${item.posicaoCotaRacial}º` : '—',
          item.posicaoPcd ? `${item.posicaoPcd}º` : '—',
          formatarDataBR(custom.dataComparecimentoIso),
          'Ass.: _____________________________________\nData: ___/___/____  Hora: ____:____  Cel.: (   ) ___________',
        ]),
        theme: 'grid',
        styles: { fontSize: 7.8, cellPadding: 2.2, textColor: PMRC_COLORS.ink, lineColor: PMRC_COLORS.border, valign: 'middle' },
        headStyles: { fillColor: PMRC_COLORS.navy, textColor: 255, fontSize: 8, fontStyle: 'bold' },
        alternateRowStyles: { fillColor: PMRC_COLORS.surface },
        columnStyles: {
          0: { cellWidth: 62 },
          1: { cellWidth: 46 },
          2: { cellWidth: 12, halign: 'center' },
          3: { cellWidth: 12, halign: 'center' },
          4: { cellWidth: 12, halign: 'center' },
          5: { cellWidth: 22, halign: 'center' },
          6: { cellWidth: 101 },
        },
        margin: { left: 15, right: 15, bottom: 18 },
      });

      aplicarRodapeInstitucional(doc, dataIso, `Termo de Comparecimento em Lote (${lista.length} candidato(s))`);

      return {
        blob: doc.output('blob'),
        nomeArquivo: `Termo_Comparecimento_Lote_${dataIso}.pdf`,
        titulo: `Termo de Comparecimento em Lote (${lista.length} cand.)`,
        subtitulo: `Portaria ${custom.portariaComparecimento} — Paisagem`,
        textoSei: `TERMO DE COMPARECIMENTO E RETIRADA DE PORTARIA (${custom.portariaComparecimento})\n\n${textoIntro}\n\n${lista.map((i) => `- ${i.nome} (${i.cargoNome})`).join('\n')}`,
        paginas: doc.getNumberOfPages(),
      };
    }

    // -------------------------------------------------------------------------
    // 22. MEMORANDO PARA EDIÇÃO DE DECRETO (DESISTENTES E NÃO COMPARECIMENTOS)
    // -------------------------------------------------------------------------
    case 'memorando_edicao_decreto': {
      const lista = listaLoteOuExemplo(ctx);
      const numMemo = custom.numeroDocumento || '___';
      const doc = new jsPDF({ unit: 'mm', format: 'a4' });
      let y = await desenharCabecalhoInstitucional(doc, {
        titulo: `Memorando nº ${numMemo}/${custom.anoDocumento} — DRH/SMA`,
        subtitulo: 'Encaminhamento para Edição de Decreto — Desistentes e Não Comparecimentos',
        etiquetaCodigo: 'MEMO • DECRETO',
        configs,
      });

      // Bloco cabeçalho de memorando
      autoTable(doc, {
        startY: y,
        theme: 'grid',
        styles: { fontSize: 8.8, cellPadding: 2.2, textColor: PMRC_COLORS.ink, lineColor: PMRC_COLORS.border },
        body: [
          [{ content: 'DA: Divisão de Recursos Humanos (DRH)', styles: { fontStyle: 'bold' } }, `DATA: ${formatarDataBR(dataIso)}`],
          [{ content: 'PARA: Secretaria Municipal de Administração (SMA) / Gabinete', styles: { fontStyle: 'bold' } }, `SEI: ${custom.seiNup || 'A protocolar'}`],
          [{ content: 'ASSUNTO: Relação de candidatos desistentes e não comparecimentos — Recomendação de edição de Decreto de eliminação/desclassificação.', colSpan: 2 }],
        ],
        margin: { left: 15, right: 15 },
      });
      y = obterFinalY(doc, y + 25) + 6;

      const p1 = `Cumprimentando-o(a), encaminhamos a relação nominal dos candidatos convocados que formalizaram Termo de Desistência Definitiva ou deixaram de comparecer no prazo editalício regulamentar (${custom.prazoDiasTexto} dias — Portaria ${custom.portariaPrazo}), recomendando a edição do respectivo Decreto Municipal de eliminação/desclassificação para o regular prosseguimento da ordem classificatória do certame.`;
      y = desenharParagrafosJustificados(doc, y, [p1], { recuo: true, fontSize: 9.8, lineHeight: 5.3 });

      autoTable(doc, {
        startY: y + 1,
        head: [['Nome do Candidato', 'Cargo / Função', 'A.C.', 'Cota', 'PcD', 'Situação / Motivo']],
        body: lista.map((item) => {
          const baseSit =
            item.status === 'desistente'
              ? item.compareceu
                ? 'Desistente (após comparecimento)'
                : 'Desistente (Termo assinado)'
              : item.status === 'nao_compareceu' || item.naoCompareceu
                ? 'Não compareceu no prazo'
                : item.status === 'eliminado'
                  ? 'Eliminado'
                  : 'Pendente / Verificar';
          const partesSit = [baseSit];
          if (item.desistenciaData) {
            partesSit.push(`Data: ${formatarDataBR(item.desistenciaData)}`);
          }
          if (item.desistenciaMotivo?.trim()) {
            partesSit.push(`Motivo: ${item.desistenciaMotivo.trim()}`);
          }
          return [
            item.nome.toUpperCase(),
            item.cargoNome.toUpperCase(),
            item.posicaoAmpla ? `${item.posicaoAmpla}º` : '—',
            item.posicaoCotaRacial ? `${item.posicaoCotaRacial}º` : '—',
            item.posicaoPcd ? `${item.posicaoPcd}º` : '—',
            partesSit.join('\n'),
          ];
        }),
        theme: 'grid',
        styles: { fontSize: 7.8, cellPadding: 2, textColor: PMRC_COLORS.ink, lineColor: PMRC_COLORS.border },
        headStyles: { fillColor: PMRC_COLORS.navy, textColor: 255, fontSize: 8 },
        alternateRowStyles: { fillColor: PMRC_COLORS.surface },
        columnStyles: {
          2: { cellWidth: 11, halign: 'center' },
          3: { cellWidth: 11, halign: 'center' },
          4: { cellWidth: 11, halign: 'center' },
          5: { cellWidth: 50 },
        },
        margin: { left: 15, right: 15, bottom: 18 },
      });

      y = obterFinalY(doc, y + 60) + 10;
      desenharDataEAssinaturaAutoridade(
        doc,
        y,
        custom.chefeRhNome,
        custom.chefeRhCargo,
        configs?.assinantes_oficiais?.assinanteDiretorMatricula,
        dataIso
      );
      aplicarRodapeInstitucional(doc, dataIso, `Memorando Edição de Decreto (${lista.length} cand.)`);

      return {
        blob: doc.output('blob'),
        nomeArquivo: `Memorando_Decreto_${numMemo}_${custom.anoDocumento}.pdf`,
        titulo: `Memorando nº ${numMemo}/${custom.anoDocumento} — Edição de Decreto`,
        subtitulo: `${lista.length} candidato(s) desistente(s)/ausente(s)`,
        textoSei: `MEMORANDO Nº ${numMemo}/${custom.anoDocumento} — DRH/SMA\nProcesso SEI: ${custom.seiNup || 'A protocolar'}\nData: ${formatarDataBR(dataIso)}\n\n${p1}\n\n${lista.map((i) => `- ${i.nome} | ${i.cargoNome} | Situação: ${i.status}`).join('\n')}\n\n${custom.chefeRhNome}\n${custom.chefeRhCargo}`,
        paginas: doc.getNumberOfPages(),
      };
    }

    // -------------------------------------------------------------------------
    // 23. MEMORANDO DE PROCESSO DE CONTRATAÇÃO POR PRAZO DETERMINADO (ADMISSÃO / SUBSTITUIÇÃO)
    // -------------------------------------------------------------------------
    case 'memorando_contratacao_prazo_det': {
      const numMemo = custom.numeroDocumento || '___';
      const procAdm = custom.numeroProcessoAdm || c.processoSolicitacao || '________/____';
      const fls = custom.folhaProcessoAdm || '____';
      const doc = new jsPDF({ unit: 'mm', format: 'a4' });
      let y = await desenharCabecalhoInstitucional(doc, {
        titulo: `Memorando nº ${numMemo}/${custom.anoDocumento} — DRH/SMA`,
        subtitulo: 'Instrução de Processo de Contratação por Prazo Determinado (Admissão / Substituição)',
        etiquetaCodigo: 'MEMO • CONTRATO',
        configs,
      });

      autoTable(doc, {
        startY: y,
        theme: 'grid',
        styles: { fontSize: 8.8, cellPadding: 2.2, textColor: PMRC_COLORS.ink, lineColor: PMRC_COLORS.border },
        body: [
          [{ content: 'DA: Divisão de Recursos Humanos (DRH)', styles: { fontStyle: 'bold' } }, `DATA: ${formatarDataBR(dataIso)}`],
          [{ content: 'PARA: Secretaria Municipal de Administração (SMA)', styles: { fontStyle: 'bold' } }, `PROCESSO: ${procAdm} (fls. ${fls})`],
          [{ content: `SECRETARIA SOLICITANTE: ${secretaria}`, styles: { fontStyle: 'bold' } }, `SEI: ${custom.seiNup || c.seiNup || 'A protocolar'}`],
        ],
        margin: { left: 15, right: 15 },
      });
      y = obterFinalY(doc, y + 25) + 6;

      const p1 = `Cumprimentando-o(a), encaminhamos o presente processo administrativo nº ${procAdm} (fls. ${fls}) devidamente instruído com a documentação admissional do(a) candidato(a) abaixo qualificado(a), visando à formalização de Contrato por Prazo Determinado, pelo período inicial de ${custom.prazoContratoTexto}, junto à ${secretaria}.`;
      y = desenharParagrafosJustificados(doc, y, [p1], { recuo: true, fontSize: 10, lineHeight: 5.5 });
      y = desenharCartaoDadosCandidato(doc, y, c, custom);

      // Bloco de Substituição (Servidor substituído)
      doc.setFillColor(...PMRC_COLORS.surface);
      doc.setDrawColor(...PMRC_COLORS.navy);
      doc.setLineWidth(0.3);
      doc.roundedRect(15, y, 180, 28, 1.8, 1.8, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(...PMRC_COLORS.navyDark);
      doc.text('DADOS DA SUBSTITUIÇÃO / VINCULAÇÃO DA VAGA TEMPORÁRIA', 20, y + 6);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.8);
      doc.setTextColor(...PMRC_COLORS.ink);
      doc.text(`Servidor(a) Substituído(a): ${custom.substituidoNome || '___________________________________________________'}`, 20, y + 13);
      doc.text(`Matrícula: ${custom.substituidoMatricula || '__________________'}     Início do Afastamento: ${formatarDataBR(custom.substituidoInicioIso) || '____/____/______'}`, 20, y + 19);
      doc.text(`Motivo / Licença: ${custom.substituidoMotivo || '___________________________________________________________'}`, 20, y + 25);
      y += 35;

      const p2 = 'Sem mais para o momento, submetemos à superior consideração para autorização e lavratura do instrumento contratual.';
      y = desenharParagrafosJustificados(doc, y, [p2], { recuo: true, fontSize: 10, lineHeight: 5.5 });
      y += 8;

      desenharDataEAssinaturaAutoridade(
        doc,
        y,
        custom.chefeRhNome,
        custom.chefeRhCargo,
        configs?.assinantes_oficiais?.assinanteDiretorMatricula,
        dataIso
      );
      aplicarRodapeInstitucional(doc, dataIso, 'Memorando Contratação Prazo Determinado');

      return {
        blob: doc.output('blob'),
        nomeArquivo: nomeArquivoCandidato(c, `Memorando_Contrato_${numMemo}`),
        titulo: `Memorando nº ${numMemo}/${custom.anoDocumento} — Contratação Temporária`,
        subtitulo: `${c.nome} — ${secretaria}`,
        textoSei: `MEMORANDO Nº ${numMemo}/${custom.anoDocumento} — DRH/SMA\nProcesso: ${procAdm} (fls. ${fls}) | SEI: ${custom.seiNup || c.seiNup || '—'}\n\n${p1}\n\nCandidato: ${c.nome} | CPF: ${formatarCPF(c.cpf)} | Cargo: ${c.cargoNome}\nSubstituição: ${custom.substituidoNome || '—'} (Mat. ${custom.substituidoMatricula || '—'}) — ${custom.substituidoMotivo}\n\n${p2}\n\n${custom.chefeRhNome}\n${custom.chefeRhCargo}`,
        paginas: doc.getNumberOfPages(),
      };
    }

    // -------------------------------------------------------------------------
    // 24. TELEGRAMA PRÉ-PAGO CORREIOS (INDIVIDUAL OU LOTE — 1 PÁG POR CANDIDATO)
    // -------------------------------------------------------------------------
    case 'telegrama_correios_ps': {
      const lista = listaLoteOuExemplo(ctx);
      const doc = new jsPDF({ unit: 'mm', format: 'a4' });
      const textosSei: string[] = [];

      lista.forEach((cand, idx) => {
        if (idx > 0) doc.addPage();
        const dataComp = formatarDataBR(custom.dataComparecimentoIso || dataIso);
        const hora = custom.horarioComparecimento || '09:00';

        // Faixa estilo Correios modernizado (amarelo institucional + azul marinho)
        doc.setFillColor(250, 204, 21);
        doc.rect(15, 12, 180, 14, 'F');
        doc.setDrawColor(...PMRC_COLORS.navy);
        doc.setLineWidth(0.5);
        doc.rect(15, 12, 180, 14, 'S');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(13);
        doc.setTextColor(...PMRC_COLORS.navyDark);
        doc.text('CORREIOS  •  TELEGRAMA PRÉ-PAGO', 20, 20.8);
        doc.setFontSize(8.5);
        doc.text('ENVIO INSTITUCIONAL — PMRC/RJ', 190, 20.5, { align: 'right' });

        // Serviços Especiais
        doc.setFillColor(...PMRC_COLORS.surface);
        doc.setDrawColor(...PMRC_COLORS.border);
        doc.rect(15, 29, 180, 12, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(...PMRC_COLORS.navy);
        doc.text('SERVIÇOS ESPECIAIS:', 19, 34);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(...PMRC_COLORS.ink);
        doc.text('[ X ]  PEDIDO DE CONFIRMAÇÃO DE ENTREGA (AR)          [   ]  CÓPIA DO TELEGRAMA', 19, 38.8);

        // Remetente & Destinatário lado a lado
        doc.setDrawColor(...PMRC_COLORS.border);
        doc.rect(15, 44, 88, 42, 'S');
        doc.rect(107, 44, 88, 42, 'S');

        doc.setFillColor(...PMRC_COLORS.navy);
        doc.rect(15, 44, 88, 6.5, 'F');
        doc.rect(107, 44, 88, 6.5, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(255, 255, 255);
        doc.text('REMETENTE', 19, 48.5);
        doc.text('DESTINATÁRIO', 111, 48.5);

        // Dados Remetente
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.2);
        doc.setTextColor(...PMRC_COLORS.ink);
        doc.text('PREFEITURA MUNICIPAL DE RIO CLARO', 19, 55.5);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.8);
        doc.text('Divisão de Recursos Humanos — SMA', 19, 60.5);
        doc.text('Av. João Batista Portugal, nº 230 — Centro', 19, 65.5);
        doc.text('Rio Claro - RJ   |   CEP: 27460-000', 19, 70.5);
        doc.text('Tel.: (24) 3332-1292  |  WhatsApp: (24) 99983-9988', 19, 76);

        // Dados Destinatário
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.3);
        doc.text(doc.splitTextToSize(cand.nome.toUpperCase(), 80), 111, 55.5);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.8);
        const endDest = doc.splitTextToSize(cand.endereco || 'Endereço não cadastrado — preencher', 80);
        doc.text(endDest, 111, 64);
        doc.text(`Tel./Cel.: ${cand.telefone || 'Não informado'}`, 111, 79);

        // Caixa da Mensagem
        doc.setFillColor(...PMRC_COLORS.navy);
        doc.rect(15, 90, 180, 7, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(255, 255, 255);
        doc.text('TEXTO DA MENSAGEM OFICIAL DE CONVOCAÇÃO', 19, 94.8);

        doc.setDrawColor(...PMRC_COLORS.border);
        doc.rect(15, 97, 180, 96, 'S');

        const msg = `PREZADO(A) ${cand.nome.toUpperCase()},\n\nA PREFEITURA MUNICIPAL DE RIO CLARO/RJ, POR MEIO DA DIVISÃO DE RECURSOS HUMANOS, CONVOCA V. S.ª, APROVADO(A) PARA O CARGO DE ${cand.cargoNome.toUpperCase()} (${cand.editalCodigo || 'EDITAL VIGENTE'}), A COMPARECER À SEDE DA PREFEITURA (AV. JOÃO BATISTA PORTUGAL, Nº 230 — CENTRO — RIO CLARO/RJ) NO DIA ${cand.eventoComparecimento || `${dataComp} ÀS ${hora}H`}, MUNIDO(A) DE DOCUMENTO OFICIAL COM FOTO E CPF.\n\nO PRAZO MÁXIMO PARA COMPARECIMENTO E INÍCIO DOS TRÂMITES ADMISSIONAIS É DE ${custom.prazoDiasTexto.toUpperCase()} DIAS CORRIDOS, CONFORME PORTARIA ${custom.portariaPrazo.toUpperCase()}, SOB PENA DE ELIMINAÇÃO E DESCLASSIFICAÇÃO DO CERTAME.\n\nDÚVIDAS OU CONFIRMAÇÃO DE INTERESSE: TEL. (24) 3332-1292 OU WHATSAPP (24) 99983-9988.\n\nATENCIOSAMENTE,\nDIVISÃO DE RECURSOS HUMANOS — PREFEITURA MUNICIPAL DE RIO CLARO/RJ`;

        doc.setFont('courier', 'bold');
        doc.setFontSize(9.2);
        doc.setTextColor(...PMRC_COLORS.ink);
        const msgLines = doc.splitTextToSize(msg, 170);
        doc.text(msgLines, 20, 105);

        // Linha tracejada de corte + Recibo destacável
        doc.setDrawColor(...PMRC_COLORS.muted);
        doc.setLineDashPattern([2, 2], 0);
        doc.line(15, 204, 195, 204);
        doc.setLineDashPattern([], 0);

        doc.setFillColor(...PMRC_COLORS.surface);
        doc.setDrawColor(...PMRC_COLORS.navy);
        doc.roundedRect(15, 210, 180, 66, 1.8, 1.8, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9);
        doc.setTextColor(...PMRC_COLORS.navyDark);
        doc.text('RECIBO DE POSTAGEM / CONTROLE INTERNO DE TELEGRAMA — DRH/PMRC', 20, 217);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(...PMRC_COLORS.ink);
        doc.text(`Candidato(a): ${cand.nome.toUpperCase()}   |   CPF: ${formatarCPF(cand.cpf)}`, 20, 225);
        doc.text(`Cargo: ${cand.cargoNome.toUpperCase()}   |   Edital: ${cand.editalCodigo || '—'}`, 20, 231);
        doc.text(`Pleito / Processo SEI: ${custom.seiNup || cand.seiNup || cand.processoSolicitacao || '____________________'}`, 20, 237);
        doc.text(`Data Postagem: ____/____/______   Código Rastreamento Correios: __________________________`, 20, 246);
        doc.text(`Data Entrega AR: ____/____/______   Recebido por: ________________________________________`, 20, 254);
        doc.setFontSize(7.5);
        doc.setTextColor(...PMRC_COLORS.muted);
        doc.text(`Emissão: ${formatarDataExtensoPTBR(dataIso, 'Rio Claro, RJ')}`, 20, 267);

        textosSei.push(`TELEGRAMA CORREIOS — ${cand.nome}\n${msg}`);
      });

      aplicarRodapeInstitucional(doc, dataIso, `Telegrama Pré-Pago Correios (${lista.length} pág.)`);

      return {
        blob: doc.output('blob'),
        nomeArquivo:
          lista.length === 1
            ? nomeArquivoCandidato(lista[0], 'Telegrama_Correios')
            : `Telegramas_Correios_Lote_${dataIso}_${lista.length}cand.pdf`,
        titulo: `Telegrama Pré-Pago Correios (${lista.length} cand.)`,
        subtitulo: lista.length === 1 ? lista[0].nome : `${lista.length} páginas (1 por candidato)`,
        textoSei: textosSei.join('\n\n====================================\n\n'),
        paginas: doc.getNumberOfPages(),
      };
    }

    default:
      return null;
  }
}
