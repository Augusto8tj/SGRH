import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { Apenado, ContratoEstagio, Estagiario, TutorEstagio } from '../types/database.ts';
import {
  formatarCPF,
  formatarDataBR,
  formatarDataExtensoPTBR,
  formatarMoedaBRL,
  gerarFeriadosDoAno,
  mascararCPF,
  nomeMesPTBR,
} from './domainRules.ts';
import {
  aplicarRodapeInstitucional,
  carregarBrasaoPmrc,
  desenharCabecalhoInstitucional,
  desenharDataEAssinaturaAutoridade,
  desenharParagrafosJustificados,
  garantirEspacoPagina,
  PMRC_COLORS,
  sanitizarNomeArquivo,
  type PmrcFormContext,
  type PmrcFormId,
  type PmrcGeneratedDoc,
} from './pmrcPdfPrimitives.ts';
import {
  canonicalizarNomeSecretaria,
  normalizarRegimeEstagio,
  normalizarStatusEstagiario,
  normalizarTextoEstagio,
  reconciliarBaseEstagios,
  resolverVinculoTutor,
} from './estagiosNormalizer.ts';

function formatarDataComDiaSemana(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return formatarDataExtensoPTBR(iso, 'Rio Claro');
  const d = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return formatarDataExtensoPTBR(iso, 'Rio Claro');
  const formatado = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(d);
  return `Rio Claro, ${formatado}`;
}

function normalizarSecretariaDestinatario(sec: string): string {
  const limpo = sec.trim();
  if (!limpo) return 'Secretaria Municipal de Administração';
  if (/^secretaria\b/i.test(limpo)) return limpo;
  return `Secretaria Municipal de ${limpo}`;
}

function truncarTexto(texto: string | undefined, max: number): string {
  const limpo = (texto || '').trim();
  if (!limpo) return '';
  return limpo.length > max ? `${limpo.slice(0, max - 1)}…` : limpo;
}

function obterFinalY(doc: jsPDF, fallback: number): number {
  const last = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable;
  return last?.finalY ?? fallback;
}

const DIAS_SEMANA_CURTO = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

function estagiarioExemplo(): Estagiario {
  return {
    id: 'est_exemplo',
    nome: 'ESTAGIÁRIO(A) MODELO — SELECIONE UM REGISTRO',
    cpf: '00000000000',
    cpfMascarado: '***.000.000-**',
    pcd: false,
    curso: 'Administração',
    instituicaoEnsino: 'Instituição de Ensino Superior',
    nivel: 'superior',
    secretaria: 'Secretaria Municipal de Administração',
    setor: 'Divisão de Recursos Humanos',
    tutorNome: 'Supervisor(a) do Setor',
    tipoRemuneracao: 'remunerado',
    status: 'ativo',
    mesesAcumuladosCnpj: 6,
    createdBy: 'sistema',
    createdAt: null as unknown as Estagiario['createdAt'],
    updatedAt: null as unknown as Estagiario['updatedAt'],
  };
}

function apenadoExemplo(): Apenado {
  return {
    id: 'apen_exemplo',
    nome: 'PRESTADOR(A) MODELO — SELECIONE UM REGISTRO',
    cpf: '00000000000',
    cpfMascarado: '***.000.000-**',
    processoJudicial: '0000000-00.2025.8.19.0047',
    varaComarca: 'Vara Única da Comarca de Rio Claro/RJ',
    secretariaLotacao: 'Secretaria Municipal de Administração',
    localLotacao: 'Sede da Prefeitura Municipal',
    responsavelLocal: 'Chefia do Setor',
    dataInicio: '2026-01-10',
    tempoPenaDias: 180,
    dataFinalPrevista: '2026-07-09',
    cargaHorariaTotalPena: 180,
    horasCumpridasTotal: 60,
    status: 'ativo',
    endereco: 'Rio Claro/RJ',
    createdBy: 'sistema',
    createdAt: null as unknown as Apenado['createdAt'],
    updatedAt: null as unknown as Apenado['updatedAt'],
  };
}

function cpfEstagiario(est: Estagiario, mascarar: boolean): string {
  return mascarar ? est.cpfMascarado || mascararCPF(est.cpf) : formatarCPF(est.cpf);
}

function normTextoComparacao(valor?: string): string {
  return normalizarTextoEstagio(valor);
}

function statusEstagiarioNorm(est: Estagiario): 'ativo' | 'desligado' | 'suspenso' {
  return normalizarStatusEstagiario(est.status);
}

function chaveSecretariaCanon(valor?: string): string {
  return normalizarTextoEstagio(canonicalizarNomeSecretaria(valor) || valor || '');
}

// =============================================================================
// GERADOR DOS 5 DOCUMENTOS DE ESTÁGIOS + 6 EXPEDIENTES DE APENADOS (TJ-RJ)
// =============================================================================

export async function gerarPdfEstagioOuApenadoPmrc(
  formId: PmrcFormId,
  ctx: PmrcFormContext
): Promise<PmrcGeneratedDoc | null> {
  const { custom, configs } = ctx;
  const dataIso = custom.dataEmissaoIso;
  const todosMeses = custom.mesCompetencia === 0;
  const todosAnos = custom.anoCompetencia === 0;
  const mes = Math.max(1, Math.min(12, custom.mesCompetencia || new Date().getMonth() + 1));
  const ano = custom.anoCompetencia > 0 ? custom.anoCompetencia : new Date().getFullYear();
  const mesNome = nomeMesPTBR(mes);
  const mesNomeCap = mesNome.charAt(0).toUpperCase() + mesNome.slice(1);
  const competenciaLabel =
    todosMeses && todosAnos
      ? 'Todos os meses / Todos os anos'
      : todosMeses
        ? `Todos os meses / ${ano}`
        : todosAnos
          ? `${mesNomeCap} / Todos os anos`
          : `${mesNomeCap} / ${ano}`;
  const competenciaCodigo =
    todosMeses && todosAnos
      ? 'TODOS_MESES_ANOS'
      : todosMeses
        ? `${ano}-TODOS`
        : todosAnos
          ? `TODOS-${String(mes).padStart(2, '0')}`
          : `${ano}-${String(mes).padStart(2, '0')}`;

  switch (formId) {
    // -------------------------------------------------------------------------
    // 25A. FORMULÁRIO CIEE — ABERTURA DE VAGA / MARCAÇÃO DE CONTRATO (1 PÁG.)
    // -------------------------------------------------------------------------
    case 'ciee_abertura_vaga_estagio': {
      const est = ctx.estagiario ?? estagiarioExemplo();
      const contratoAtivo =
        ctx.contratosEstagiario?.find((ct) => ct.ativo) ?? ctx.contratosEstagiario?.[0];
      const normNomeTutor = (v?: string) =>
        (v || '')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .replace(/\s+/g, ' ')
          .trim();
      const tutor = (ctx.tutores || []).find(
        (t) =>
          (est.tutorId && t.id === est.tutorId) ||
          (est.tutorNome && normNomeTutor(t.nome) === normNomeTutor(est.tutorNome))
      );
      const atividadesTutor = [tutor?.atividades1, tutor?.atividades2, tutor?.atividades3]
        .map((a) => (a || '').trim())
        .filter(Boolean);
      const atividadesPadraoGenericas =
        'Expedir documentos administrativos.\nArquivamento de documentos, processos administrativos e processos do TCE-RJ.\nProtocolação, numeração e atuação em processos.';
      const atividadesResolvidas =
        custom.cieeAtividades?.trim() &&
        custom.cieeAtividades.trim() !== atividadesPadraoGenericas
          ? custom.cieeAtividades.trim()
          : atividadesTutor.length > 0
            ? atividadesTutor.map((a, i) => `${i + 1}. ${a}`).join('\n')
            : custom.cieeAtividades?.trim() ||
              '1. Expedir documentos administrativos.\n2. Arquivamento e organização de processos.\n3. Protocolação, numeração e apoio técnico ao setor.';
      const cpfSupervisorResolvido =
        custom.cieeSupervisorCpf?.trim() ||
        (tutor?.cpf ? formatarCPF(tutor.cpf) : '') ||
        '___________________';

      const inst = configs?.institucional_prefeitura;
      const cnpj = inst?.cnpj || '29.051.216/0001-68';
      const razaoSocial = inst?.orgaoNome || 'Prefeitura Municipal de Rio Claro';
      const localEstagio =
        custom.estagioLocalSetor?.trim() ||
        [est.setor, est.secretaria].filter(Boolean).join(' — ') ||
        'Sede da Prefeitura Municipal de Rio Claro';
      const dataInicio =
        custom.estagioDataInicioIso || contratoAtivo?.dataInicio || '';
      const ehMedio = est.nivel === 'medio' || est.nivel === 'tecnico';
      const valorBolsa =
        custom.cieeValorBolsa > 0
          ? custom.cieeValorBolsa
          : (configs?.parametros_estagio?.valorBolsa ?? (ehMedio ? 648.4 : 729.45));
      const valorVt =
        custom.cieeValorTransporte >= 0
          ? custom.cieeValorTransporte
          : (configs?.parametros_estagio?.valorTransporte ?? 81.05);

      const doc = new jsPDF({ unit: 'mm', format: 'a4' });
      const brasao = await carregarBrasaoPmrc();

      // Barra superior institucional
      doc.setFillColor(...PMRC_COLORS.navy);
      doc.rect(0, 0, 210, 2.8, 'F');

      // Cabeçalho estilo CIEE + PMRC
      if (brasao) {
        try {
          doc.addImage(brasao, 'PNG', 12, 6, 13, 16);
        } catch {
          // ignora se indisponível
        }
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(...PMRC_COLORS.navyDark);
      doc.text('CENTRO DE INTEGRAÇÃO EMPRESA-ESCOLA — CIEE', 28, 11.5);
      doc.setFontSize(9);
      doc.setTextColor(...PMRC_COLORS.navy);
      doc.text('ABERTURA DE VAGA / MARCAÇÃO DE CONTRATO DE ESTÁGIO', 28, 16.8);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.4);
      doc.setTextColor(...PMRC_COLORS.muted);
      doc.text('Lei Federal nº 11.788/2008 • Sistema SGRH — Prefeitura Municipal de Rio Claro/RJ', 28, 21);

      // Bloco CNPJ e Convênio à direita
      doc.setFillColor(...PMRC_COLORS.surface);
      doc.setDrawColor(...PMRC_COLORS.navy);
      doc.setLineWidth(0.35);
      doc.roundedRect(146, 6, 52, 16, 1.2, 1.2, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.3);
      doc.setTextColor(...PMRC_COLORS.navyDark);
      doc.text(`CNPJ: ${cnpj}`, 148.5, 11.5);
      doc.setDrawColor(...PMRC_COLORS.border);
      doc.setLineWidth(0.2);
      doc.line(146, 14, 198, 14);
      doc.text(`Nº CONVÊNIO: ${custom.cieeNumeroConvenio || '____________'}`, 148.5, 19);

      let y = 25;

      const desenharFaixaSecao = (titulo: string) => {
        doc.setFillColor(...PMRC_COLORS.navy);
        doc.rect(12, y, 186, 5.2, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(255, 255, 255);
        doc.text(titulo, 105, y + 3.6, { align: 'center' });
        y += 5.2;
      };

      // 1. DADOS DA EMPRESA
      desenharFaixaSecao('Dados da Empresa (Unidade Concedente)');
      autoTable(doc, {
        startY: y,
        theme: 'grid',
        styles: { fontSize: 7.4, cellPadding: 1.3, textColor: PMRC_COLORS.ink, lineColor: PMRC_COLORS.border },
        body: [
          [
            { content: `Razão Social: ${razaoSocial}`, colSpan: 3, styles: { fontStyle: 'bold' } },
          ],
          [
            { content: 'Endereço: Av. João Batista Portugal, nº 230', colSpan: 2 },
            'Bairro: Centro',
          ],
          [
            'CEP: 27460-000',
            'Cidade: Rio Claro - RJ',
            'Ponto de Referência: Sede PMRC',
          ],
          [
            { content: `Responsável pela solicitação: ${custom.cieeResponsavelVaga || custom.chefeRhNome}`, colSpan: 2 },
            'Setor: Recursos Humanos',
          ],
          [
            `Telefone(s): ${custom.cieeResponsavelTelefone || '(24) 99983-9988'}`,
            { content: `E-mail: ${custom.cieeResponsavelEmail || 'rh.pmrc@rioclaro.rj.gov.br'}`, colSpan: 2 },
          ],
        ],
        margin: { left: 12, right: 12 },
      });
      y = obterFinalY(doc, y + 28) + 2;

      // 2. DADOS DA OPORTUNIDADE
      desenharFaixaSecao('Dados da Oportunidade');
      const duracaoStr =
        custom.cieeDuracaoMeses === '6'
          ? '( X ) 6 meses   (   ) 12 meses'
          : '(   ) 6 meses   ( X ) 12 meses';
      const horarioStr =
        custom.cieeTipoHorario === 'fixo'
          ? `( X ) Fixo (${custom.cieeHorarioInicio}h às ${custom.cieeHorarioFim}h)   (   ) Flexível`
          : `(   ) Fixo   ( X ) Flexível (${custom.cieeHorarioInicio}h às ${custom.cieeHorarioFim}h)`;
      const escolaridadeStr = ehMedio
        ? '( X ) Ensino Médio / Técnico   (   ) Ensino Superior'
        : '(   ) Ensino Médio   ( X ) Ensino Superior';

      autoTable(doc, {
        startY: y,
        theme: 'grid',
        styles: { fontSize: 7.3, cellPadding: 1.25, textColor: PMRC_COLORS.ink, lineColor: PMRC_COLORS.border },
        body: [
          [
            `Nº de vagas: ( ${custom.cieeNumeroVagas || 1} )`,
            { content: 'Sexo:  (   ) Masculino   (   ) Feminino   ( X ) Ambos', colSpan: 2 },
          ],
          [
            { content: `Curso solicitado (1ª opção): ${est.curso || '________________'}`, styles: { fontStyle: 'bold' } },
            `Escolaridade: ${escolaridadeStr}`,
            `Período/Ano: ${est.periodo || '______'}`,
          ],
          [
            {
              content: `Atividades a serem desenvolvidas (mínimo 3 atividades):\n${atividadesResolvidas}`,
              colSpan: 3,
            },
          ],
          [
            {
              content: `Requisitos desejáveis: ${custom.cieeRequisitos?.trim() || 'Conhecimentos básicos de informática, redação oficial e organização documental.'}`,
              colSpan: 3,
            },
          ],
          [
            `Duração do Estágio: ${duracaoStr}`,
            `Horário: ${horarioStr}`,
            `Carga Diária: ${custom.estagioCargaHorariaDiaria || '4 Horas'} • Dias úteis: ${custom.cieeDiasUteis || '5 Dias'}`,
          ],
          [
            { content: `Endereço / Local do Estágio: ${localEstagio}`, colSpan: 3 },
          ],
          [
            { content: `Valor da Bolsa-Auxílio: ${formatarMoedaBRL(valorBolsa)}`, styles: { fontStyle: 'bold', fillColor: PMRC_COLORS.navyLight } },
            { content: `Auxílio-Transporte: ${formatarMoedaBRL(valorVt)}   (   ) dia   ( X ) mês`, styles: { fontStyle: 'bold', fillColor: PMRC_COLORS.navyLight } },
            { content: `Total Mensal: ${formatarMoedaBRL(valorBolsa + valorVt)}`, styles: { fontStyle: 'bold', fillColor: PMRC_COLORS.navyLight, textColor: PMRC_COLORS.navyDark } },
          ],
          [
            {
              content: `Contato com a empresa: ( X ) comparecer diretamente / (   ) enviar currículo • Procurar: ${custom.cieeResponsavelVaga.split(' ')[0] || 'RH'} • Tel.: ${custom.cieeResponsavelTelefone || '(24) 99983-9988'}`,
              colSpan: 2,
            },
            `Obs.: ${custom.cieeObservacoes?.trim() || '—'}`,
          ],
        ],
        margin: { left: 12, right: 12 },
      });
      y = obterFinalY(doc, y + 66) + 2;

      // 3. DADOS DO SUPERVISOR DE ESTÁGIO (TUTOR)
      desenharFaixaSecao('Dados do Supervisor de Estágio (Tutor)');
      autoTable(doc, {
        startY: y,
        theme: 'grid',
        styles: { fontSize: 7.3, cellPadding: 1.25, textColor: PMRC_COLORS.ink, lineColor: PMRC_COLORS.border },
        body: [
          [
            { content: `Nome: ${tutor?.nome || est.tutorNome || '__________________________________'}`, colSpan: 2, styles: { fontStyle: 'bold' } },
            `Telefone / Celular: ${tutor?.telefone || '____________________'}`,
          ],
          [
            `Cargo: ${tutor?.cargo || '______________________'}`,
            { content: `CPF (imprescindível): ${cpfSupervisorResolvido}`, styles: { textColor: PMRC_COLORS.navyDark, fontStyle: 'bold' } },
            `Matrícula: ${tutor?.matricula || '______________'}`,
          ],
          [
            `Formação Acadêmica: ${tutor?.formacao || '______________________'}`,
            `Nº Registro Conselho (CR): ${tutor?.registroConselho || '______________'}`,
            `E-mail: ${tutor?.email || '______________________'}`,
          ],
        ],
        margin: { left: 12, right: 12 },
      });
      y = obterFinalY(doc, y + 24) + 2;

      // 4. DADOS DO ESTUDANTE (EM CASO DE APROVAÇÃO)
      desenharFaixaSecao('Dados do Estudante (em caso de aprovação)');
      autoTable(doc, {
        startY: y,
        theme: 'grid',
        styles: { fontSize: 7.3, cellPadding: 1.25, textColor: PMRC_COLORS.ink, lineColor: PMRC_COLORS.border },
        body: [
          [
            { content: `Nome: ${est.nome}`, colSpan: 2, styles: { fontStyle: 'bold' } },
            { content: `Inscrição CIEE: ${est.inscricaoCiee || '______________'}`, styles: { fontStyle: 'bold', fillColor: PMRC_COLORS.amberBg } },
          ],
          [
            `CPF: ${formatarCPF(est.cpf)}`,
            `RG: ${est.rg || '__________________'}`,
            `Data de Nascimento: ${formatarDataBR(est.dataNascimento) || '____/____/______'}`,
          ],
          [
            { content: `Endereço: ${est.endereco || '_____________________________________________'}`, colSpan: 2 },
            `Cidade / CEP: Rio Claro-RJ • 27460-000`,
          ],
          [
            `Telefone(s): ${est.telefone || '__________________'}`,
            { content: `E-mail: ${est.email || '_____________________________'}`, colSpan: 2 },
          ],
          [
            `Instituição de Ensino: ${est.instituicaoEnsino || '__________________'}`,
            `Período/Ano: ${est.periodo || '______'}`,
            `Turno: ${est.turno || '__________'}`,
          ],
          [
            { content: `Curso: ${est.curso || '______________________'}`, colSpan: 2, styles: { fontStyle: 'bold' } },
            `Previsão de Formatura: ${custom.cieePrevisaoFormatura || '____/______'}`,
          ],
        ],
        margin: { left: 12, right: 12 },
      });
      y = obterFinalY(doc, y + 40) + 2;

      // 5. INFORMAÇÕES COMPLEMENTARES & ASSINATURA
      desenharFaixaSecao('Informações Complementares');
      doc.setFillColor(...PMRC_COLORS.surface);
      doc.setDrawColor(...PMRC_COLORS.border);
      doc.rect(12, y, 186, 10.5, 'FD');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.1);
      doc.setTextColor(...PMRC_COLORS.ink);
      const avisoCiee = doc.splitTextToSize(
        'O estudante aprovado deverá comparecer a uma unidade de atendimento do CIEE com RG e CPF (original e cópia) e Declaração da Instituição de Ensino original e atualizada, constando matrícula, curso, turno e período.',
        180
      );
      doc.text(avisoCiee, 15, y + 4.1);
      y += 12;

      autoTable(doc, {
        startY: y,
        theme: 'grid',
        head: [['CARIMBO E ASSINATURA DA CONCEDENTE DE ESTÁGIO', 'DATA DA APROVAÇÃO', 'DATA DE INÍCIO DO ESTÁGIO']],
        body: [[
          `${custom.prefeitoNome} — ${custom.prefeitoCargo}`,
          formatarDataBR(dataIso),
          dataInicio ? formatarDataBR(dataInicio) : '____/____/______',
        ]],
        headStyles: { fillColor: [226, 232, 240], textColor: PMRC_COLORS.navyDark, fontSize: 6.9, halign: 'center', fontStyle: 'bold' },
        bodyStyles: { fontSize: 8.4, fontStyle: 'bold', halign: 'center', cellPadding: 3.5, textColor: PMRC_COLORS.ink },
        columnStyles: {
          0: { cellWidth: 102 },
          1: { cellWidth: 42 },
          2: { cellWidth: 42 },
        },
        margin: { left: 12, right: 12 },
      });
      y = obterFinalY(doc, y + 18) + 4;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.8);
      doc.setTextColor(...PMRC_COLORS.rose);
      doc.text('* TODOS OS ITENS SÃO DE PREENCHIMENTO OBRIGATÓRIO! *', 105, y, { align: 'center' });

      aplicarRodapeInstitucional(doc, dataIso, `CIEE — Abertura de Vaga / Marcação de Contrato (${est.nome})`);

      return {
        blob: doc.output('blob'),
        nomeArquivo: `CIEE_AberturaVaga_${sanitizarNomeArquivo(est.nome)}_${dataIso}.pdf`,
        titulo: 'Formulário CIEE — Abertura de Vaga / Marcação de Contrato',
        subtitulo: `${est.nome} • ${est.curso || 'Estágio'} (${est.secretaria})`,
        textoSei: `FORMULÁRIO CIEE — ABERTURA DE VAGA / MARCAÇÃO DE CONTRATO\nConcedente: ${razaoSocial} (CNPJ ${cnpj})\nEstudante: ${est.nome} | CPF: ${formatarCPF(est.cpf)} | CIEE: ${est.inscricaoCiee || '—'}\nCurso: ${est.curso} (${est.instituicaoEnsino || '—'}) | Local: ${localEstagio}\nSupervisor: ${tutor?.nome || est.tutorNome || '—'}\nBolsa-Auxílio: ${formatarMoedaBRL(valorBolsa)} + VT ${formatarMoedaBRL(valorVt)} | Início: ${dataInicio ? formatarDataBR(dataInicio) : 'A definir'}`,
        paginas: doc.getNumberOfPages(),
      };
    }

    // -------------------------------------------------------------------------
    // 25B. CARTA DE APRESENTAÇÃO DE ESTAGIÁRIO (AO SECRETÁRIO MUNICIPAL)
    // -------------------------------------------------------------------------
    case 'carta_apresentacao_estagiario': {
      const est = ctx.estagiario ?? estagiarioExemplo();
      const contratoAtivo =
        ctx.contratosEstagiario?.find((ct) => ct.ativo) ?? ctx.contratosEstagiario?.[0];
      const secDestino = normalizarSecretariaDestinatario(
        custom.secretariaDestino || est.secretaria
      );
      const localSetor = custom.estagioLocalSetor?.trim() || est.setor || est.secretaria || 'Recursos Humanos';
      const tutorNome = est.tutorNome?.trim() || '_______________________________';
      const rgTexto = est.rg?.trim() || formatarCPF(est.cpf);
      const cpfTexto = formatarCPF(est.cpf);
      const inicioIso = custom.estagioDataInicioIso || contratoAtivo?.dataInicio || '';
      const fimIso = custom.estagioDataFimIso || contratoAtivo?.dataFinal || '';
      const inicioTxt = inicioIso ? formatarDataBR(inicioIso) : '____/____/______';
      const fimTxt = fimIso ? formatarDataBR(fimIso) : '____/____/______';
      const cargaSemanal = custom.estagioCargaHorariaSemanal || 20;
      const cargaDiaria = custom.estagioCargaHorariaDiaria || '4 Horas';

      const doc = new jsPDF({ unit: 'mm', format: 'a4' });
      let y = await desenharCabecalhoInstitucional(doc, {
        titulo: 'Carta de Apresentação',
        subtitulo: 'Encaminhamento de Estagiário(a) — Lei Federal nº 11.788/2008',
        etiquetaCodigo: 'DRH • ESTÁGIO',
        departamentoLinha: 'Secretaria Municipal de Administração • Departamento de Recursos Humanos',
        configs,
      });

      // Destinatário
      doc.setFillColor(...PMRC_COLORS.navyLight);
      doc.setDrawColor(...PMRC_COLORS.navyBorder);
      doc.setLineWidth(0.3);
      doc.roundedRect(15, y, 180, 14, 1.8, 1.8, 'FD');
      doc.setFillColor(...PMRC_COLORS.navy);
      doc.rect(15, y, 2.2, 14, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(...PMRC_COLORS.navyDark);
      doc.text(`Ao(À) Secretário(a) da ${secDestino}`, 22, y + 8.6);
      y += 20;

      // Cartão compacto de referência do estagiário
      autoTable(doc, {
        startY: y,
        theme: 'grid',
        styles: { fontSize: 8.4, cellPadding: 2.1, textColor: PMRC_COLORS.ink, lineColor: PMRC_COLORS.border },
        body: [
          [
            { content: `Estagiário(a): ${est.nome.toUpperCase()}`, colSpan: 2, styles: { fontStyle: 'bold', fillColor: PMRC_COLORS.surface } },
            { content: `Inscrição CIEE: ${est.inscricaoCiee || '—'}`, styles: { fontStyle: 'bold', fillColor: PMRC_COLORS.amberBg } },
          ],
          [
            `Identidade (RG): ${rgTexto}`,
            `CPF: ${cpfTexto}`,
            `Curso: ${est.curso || '—'}`,
          ],
          [
            `Supervisor / Tutor: ${tutorNome}`,
            `Vigência: ${inicioTxt} a ${fimTxt}`,
            `Local / Setor: ${localSetor}`,
          ],
        ],
        margin: { left: 15, right: 15 },
      });
      y = obterFinalY(doc, y + 26) + 8;

      const p1 = `Sirvo-me do presente para apresentar o(a) Sr.(ª) ${est.nome}, Número de Identidade: ${rgTexto}, CPF: ${cpfTexto}, estagiário(a) no curso de ${est.curso || '________________'}, sendo o(a) Tutor(a) o(a) Sr.(ª) ${tutorNome}, tendo o presente contrato iniciado em ${inicioTxt}, com término previsto para ${fimTxt}, para atuar no local: ${localSetor}, na sua Secretaria.`;
      const p2 = `Informo que, por força de lei (Art. 10 da Lei Federal nº 11.788/2008), a carga horária do estágio não pode ser superior a 6 (seis) horas diárias e 30 (trinta) horas semanais, ficando definido que o(a) estagiário(a) deverá cumprir ${cargaSemanal} (${cargaSemanal}) horas semanais (${cargaDiaria} diárias).`;
      const p3 =
        'Solicitamos a gentileza do acompanhamento regular das atividades previstas no Termo de Compromisso de Estágio e o encaminhamento tempestivo da Folha de Frequência mensal a esta Divisão de Recursos Humanos.';

      y = desenharParagrafosJustificados(doc, y, [p1, p2, p3], {
        recuo: true,
        fontSize: 10.6,
        lineHeight: 6,
        gap: 5,
      });
      y += 14;

      // Data com dia da semana (fiel ao modelo oficial PMRC) + assinatura
      const dataDiaSemana = formatarDataComDiaSemana(dataIso);
      y = garantirEspacoPagina(doc, y, 34);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.8);
      doc.setTextColor(...PMRC_COLORS.ink);
      doc.text(dataDiaSemana, 105, y + 4, { align: 'center' });

      const sigY = y + 22;
      doc.setDrawColor(...PMRC_COLORS.ink);
      doc.setLineWidth(0.35);
      doc.line(52, sigY, 158, sigY);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.text(custom.chefeRhNome, 105, sigY + 5, { align: 'center' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(...PMRC_COLORS.slate);
      doc.text(custom.chefeRhCargo, 105, sigY + 9.4, { align: 'center' });

      aplicarRodapeInstitucional(doc, dataIso, `Carta de Apresentação — Estagiário (${est.nome})`);

      return {
        blob: doc.output('blob'),
        nomeArquivo: `CartaApresentacao_Estagiario_${sanitizarNomeArquivo(est.nome)}_${dataIso}.pdf`,
        titulo: 'Carta de Apresentação de Estagiário',
        subtitulo: `${est.nome} → ${secDestino}`,
        textoSei: `CARTA DE APRESENTAÇÃO DE ESTAGIÁRIO\n\nAo(À) Secretário(a) da ${secDestino}\n\n${p1}\n\n${p2}\n\n${p3}\n\n${dataDiaSemana}\n\n${custom.chefeRhNome}\n${custom.chefeRhCargo}`,
        paginas: doc.getNumberOfPages(),
      };
    }

    // -------------------------------------------------------------------------
    // 25C. SOLICITAÇÃO DE ABERTURA DE CONTA-SALÁRIO — ESTAGIÁRIO (BANCO DO BRASIL)
    // -------------------------------------------------------------------------
    case 'solicitacao_abertura_conta_estagiario': {
      const est = ctx.estagiario ?? estagiarioExemplo();
      const bancoNome = custom.bancoSalarioNome?.trim() || 'Banco do Brasil';
      const agencia = custom.bancoSalarioAgencia?.trim() || '2539-9';
      const ehMedio = est.nivel === 'medio' || est.nivel === 'tecnico';
      const valorBolsa =
        custom.cieeValorBolsa > 0
          ? custom.cieeValorBolsa
          : (configs?.parametros_estagio?.valorBolsa ?? (ehMedio ? 648.4 : 729.45));
      const valorVt =
        custom.cieeValorTransporte >= 0
          ? custom.cieeValorTransporte
          : (configs?.parametros_estagio?.valorTransporte ?? 81.05);
      const valorTotalTexto =
        custom.valorSalarioTexto?.trim() || formatarMoedaBRL(valorBolsa + valorVt);
      const enderecoInst =
        configs?.institucional_prefeitura?.enderecoInstitucional ||
        'Av. João Batista Portugal, 230 — Centro, Rio Claro - RJ, 27460-000';
      const assinanteNome = custom.assinanteContaNome?.trim() || custom.chefeRhNome;
      const assinanteCargo = custom.assinanteContaCargo?.trim() || custom.chefeRhCargo;
      const assinanteMat = custom.assinanteContaMatricula?.trim() || '';
      const rgTexto = est.rg?.trim() || formatarCPF(est.cpf);
      const orgaoRg = custom.orgaoExpedidorRg?.trim() || 'DETRAN-RJ';
      const nascTexto = formatarDataBR(est.dataNascimento) || '____/____/______';
      const cargoFuncao = `Estagiário(a) – ${est.curso || 'Nível Superior/Médio'}`;

      const doc = new jsPDF({ unit: 'mm', format: 'a4' });
      let y = await desenharCabecalhoInstitucional(doc, {
        titulo: 'Solicitação de Abertura de Conta-Salário',
        subtitulo: `${enderecoInst} • Bolsa-Auxílio de Estágio`,
        etiquetaCodigo: 'DRH • ESTÁGIO BB',
        departamentoLinha: 'Departamento de Recursos Humanos • Secretaria Municipal de Administração',
        configs,
      });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(...PMRC_COLORS.slate);
      doc.text(formatarDataExtensoPTBR(dataIso, 'Rio Claro - RJ'), 195, y + 2, { align: 'right' });
      y += 8;

      doc.setFillColor(...PMRC_COLORS.surface);
      doc.setDrawColor(...PMRC_COLORS.border);
      doc.setLineWidth(0.3);
      doc.roundedRect(15, y, 180, 17, 1.8, 1.8, 'FD');
      doc.setFillColor(...PMRC_COLORS.navy);
      doc.rect(15, y, 2.2, 17, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(...PMRC_COLORS.navyDark);
      doc.text(`Ilmo(a). Sr(a). Gerente do ${bancoNome}`, 21, y + 7);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(...PMRC_COLORS.slate);
      doc.text(`Agência: ${agencia}`, 21, y + 13);
      y += 24;

      const p1 =
        'Declaramos, para os devidos fins, que a pessoa abaixo identificada encontra-se regularmente vinculada como estagiário(a) desta Prefeitura Municipal de Rio Claro/RJ e solicitamos a abertura de conta-salário nessa instituição financeira para depósito de seus proventos (bolsa-auxílio e auxílio-transporte).';

      y = desenharParagrafosJustificados(doc, y, [p1], {
        fontSize: 10.3,
        lineHeight: 5.6,
        gap: 5,
      });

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
            { content: est.nome, colSpan: 3, styles: { fontStyle: 'bold', fontSize: 10 } },
          ],
          [
            { content: 'CPF', styles: { fontStyle: 'bold', fillColor: PMRC_COLORS.surface } },
            { content: formatarCPF(est.cpf), styles: { fontStyle: 'bold' } },
            { content: 'Identidade / Órgão', styles: { fontStyle: 'bold', fillColor: PMRC_COLORS.surface, cellWidth: 36 } },
            { content: `${rgTexto} • ${orgaoRg}` },
          ],
          [
            { content: 'Endereço', styles: { fontStyle: 'bold', fillColor: PMRC_COLORS.surface } },
            { content: est.endereco || 'Rio Claro - RJ', colSpan: 3 },
          ],
          [
            { content: 'Data de Nascimento', styles: { fontStyle: 'bold', fillColor: PMRC_COLORS.surface } },
            { content: nascTexto, styles: { fontStyle: 'bold' } },
            { content: 'Cargo / Função', styles: { fontStyle: 'bold', fillColor: PMRC_COLORS.surface } },
            { content: cargoFuncao, styles: { fontStyle: 'bold' } },
          ],
          [
            { content: 'Valor (Bolsa + VT)', styles: { fontStyle: 'bold', fillColor: PMRC_COLORS.navyLight, textColor: PMRC_COLORS.navyDark } },
            {
              content: valorTotalTexto,
              colSpan: 3,
              styles: { fontStyle: 'bold', fontSize: 10.5, fillColor: PMRC_COLORS.navyLight, textColor: PMRC_COLORS.navyDark },
            },
          ],
        ],
        margin: { left: 15, right: 15 },
      });

      y = obterFinalY(doc, y + 60) + 10;

      const p2 =
        'Responsabilizamo-nos por informar a essa instituição financeira a eventual rescisão da pessoa acima indicada dos nossos registros de estagiários.';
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
      aplicarRodapeInstitucional(doc, dataIso, `Solicitação de Conta-Salário — Estagiário (${est.nome})`);

      return {
        blob: doc.output('blob'),
        nomeArquivo: `SolicitacaoContaSalario_Estagiario_${sanitizarNomeArquivo(est.nome)}_${dataIso}.pdf`,
        titulo: 'Solicitação de Abertura de Conta-Salário (Estagiário)',
        subtitulo: `${bancoNome} Ag. ${agencia} — ${est.nome}`,
        textoSei: `SOLICITAÇÃO DE ABERTURA DE CONTA-SALÁRIO (ESTAGIÁRIO)\n${enderecoInst}\n${formatarDataExtensoPTBR(dataIso, 'Rio Claro - RJ')}\n\nIlmo(a). Sr(a). Gerente do ${bancoNome}\nAgência: ${agencia}\n\n${p1}\n\nNome: ${est.nome}\nCPF: ${formatarCPF(est.cpf)}\nIdentidade: ${rgTexto} | Órgão emissor: ${orgaoRg}\nEndereço: ${est.endereco || 'Rio Claro - RJ'}\nData de nascimento: ${nascTexto}\nCargo/Função: ${cargoFuncao}\nValor do Salário (Bolsa + VT): ${valorTotalTexto}\n\n${p2}\n${p3}\n\n${assinanteNome}\n${assinanteCargo}`,
        paginas: doc.getNumberOfPages(),
      };
    }

    // -------------------------------------------------------------------------
    // -------------------------------------------------------------------------
    // 25. FOLHA DE FREQUÊNCIA MENSAL DO ESTÁGIO (AVULSA 1 PÁG., INDIVIDUAL OU LOTE)
    // -------------------------------------------------------------------------
    case 'folha_frequencia_estagiario': {
      const ehAvulsa = Boolean(custom.folhaFrequenciaAvulsa);
      const mesEfetivo = mes >= 1 && mes <= 12 ? mes : new Date().getMonth() + 1;
      const anoEfetivo = ano >= 2000 && ano <= 2100 ? ano : new Date().getFullYear();
      const compLabelEfetivo = `${nomeMesPTBR(mesEfetivo).toUpperCase()}/${anoEfetivo}`;
      const compCodigoEfetivo = `${String(mesEfetivo).padStart(2, '0')}_${anoEfetivo}`;

      const rec = ehAvulsa
        ? null
        : reconciliarBaseEstagios({
            estagiariosRaw: ctx.estagiarios || (ctx.estagiario ? [ctx.estagiario] : []),
            tutoresRaw: ctx.tutores || [],
            contratosRaw: ctx.contratosEstagiario || [],
          });
      const filtroSecCanon = chaveSecretariaCanon(custom.filtroSecretariaEstagio);
      const estSelReconciliado =
        !ehAvulsa && ctx.estagiario && rec
          ? rec.estagiarios.find((e) => e.id && e.id === ctx.estagiario?.id) ?? ctx.estagiario
          : null;
      const listaEstagiarios: Estagiario[] = ehAvulsa || !rec
        ? []
        : estSelReconciliado
          ? [estSelReconciliado]
          : rec.estagiarios
              .filter((e) => statusEstagiarioNorm(e) === 'ativo')
              .filter((e) =>
                filtroSecCanon ? chaveSecretariaCanon(e.secretaria) === filtroSecCanon : true
              )
              .slice(0, 40);

      const alvos: Array<Estagiario | null> = ehAvulsa
        ? [null]
        : listaEstagiarios.length > 0
          ? listaEstagiarios
          : [estagiarioExemplo()];

      const doc = new jsPDF({ unit: 'mm', format: 'a4' });
      const feriadosMap = new Map(gerarFeriadosDoAno(anoEfetivo).map((f) => [f.data, f.nome]));
      const diasNoMes = new Date(anoEfetivo, mesEfetivo, 0).getDate();

      for (let idx = 0; idx < alvos.length; idx++) {
        const est = alvos[idx];
        if (idx > 0) doc.addPage();

        const contratosEst =
          est && est.id && rec ? rec.contratosPorEstagiario.get(est.id) ?? [] : [];
        const contratoAtivo = est
          ? (est.id && rec ? rec.contratoAtivoPorEstagiario.get(est.id) : undefined) ??
            contratosEst.find((ct) => ct.ativo) ??
            contratosEst[0] ??
            (ctx.estagiario?.id === est.id
              ? ctx.contratosEstagiario?.find((ct) => ct.ativo) ?? ctx.contratosEstagiario?.[0]
              : undefined)
          : undefined;

        let y = await desenharCabecalhoInstitucional(doc, {
          titulo: 'Folha de Frequência de Estágio',
          subtitulo: `Competência: ${compLabelEfetivo} • Lei Federal nº 11.788/2008`,
          etiquetaCodigo: `${String(mesEfetivo).padStart(2, '0')}/${anoEfetivo}`,
          compacto: true,
          configs,
        });

        const cabecalhoLinhas = est
          ? [
              [
                {
                  content: `Estagiário(a): ${est.nome.toUpperCase()}`,
                  colSpan: 2,
                  styles: { fontStyle: 'bold' as const },
                },
                `CPF: ${cpfEstagiario(est, false)}`,
              ],
              [
                `Curso: ${est.curso || '_______________________'}`,
                `Nível: ${est.nivel.toUpperCase()}`,
                `Regime: ${est.tipoRemuneracao === 'remunerado' ? 'Remunerado' : 'Obrigatório'}`,
              ],
              [
                `Secretaria: ${est.secretaria}`,
                `Lotação / Setor: ${est.setor || '____________________'}`,
                `Supervisor(a): ${est.tutorNome || '____________________'}`,
              ],
              [
                `Contrato CIEE: ${contratoAtivo?.numeroContrato || '________________'}`,
                `Início: ${contratoAtivo?.dataInicio ? formatarDataBR(contratoAtivo.dataInicio) : '____/____/______'}`,
                `Término: ${contratoAtivo?.dataFinal ? formatarDataBR(contratoAtivo.dataFinal) : '____/____/______'}`,
              ],
            ]
          : [
              [
                {
                  content: 'Estagiário(a):',
                  colSpan: 2,
                  styles: { fontStyle: 'bold' as const },
                },
                'CPF:',
              ],
              [
                'Curso:',
                'Nível:  (  ) Médio    (  ) Superior',
                'Regime:  (  ) Remunerado   (  ) Obrigatório',
              ],
              ['Secretaria:', 'Lotação / Setor:', 'Supervisor(a):'],
              ['Contrato CIEE / Matrícula:', 'Início: ____/____/______', 'Término: ____/____/______'],
            ];

        autoTable(doc, {
          startY: y,
          theme: 'grid',
          styles: {
            fontSize: 7.5,
            cellPadding: est ? 1.4 : 1.75,
            textColor: PMRC_COLORS.ink,
            lineColor: PMRC_COLORS.border,
          },
          body: cabecalhoLinhas,
          margin: { left: 15, right: 15 },
        });
        y = obterFinalY(doc, y + 24) + 2.5;

        const linhasDias: Array<
          Array<string | { content: string; colSpan?: number; styles?: Record<string, unknown> }>
        > = [];
        for (let dia = 1; dia <= diasNoMes; dia++) {
          const iso = `${anoEfetivo}-${String(mesEfetivo).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
          const dow = new Date(`${iso}T12:00:00`).getDay();
          const diaSemana = DIAS_SEMANA_CURTO[dow];
          const ehFimDeSemana = dow === 0 || dow === 6;
          const feriadoNome = feriadosMap.get(iso);

          if (ehFimDeSemana) {
            linhasDias.push([
              {
                content: String(dia).padStart(2, '0'),
                styles: { fillColor: [241, 245, 249], textColor: PMRC_COLORS.muted, fontStyle: 'bold' },
              },
              { content: diaSemana, styles: { fillColor: [241, 245, 249], textColor: PMRC_COLORS.muted } },
              {
                content: dow === 0 ? 'DOMINGO' : 'SÁBADO',
                colSpan: 6,
                styles: {
                  fillColor: [241, 245, 249],
                  textColor: PMRC_COLORS.muted,
                  halign: 'center',
                  fontStyle: 'italic',
                },
              },
            ]);
          } else if (feriadoNome) {
            linhasDias.push([
              {
                content: String(dia).padStart(2, '0'),
                styles: { fillColor: PMRC_COLORS.amberBg, textColor: PMRC_COLORS.amberInk, fontStyle: 'bold' },
              },
              { content: diaSemana, styles: { fillColor: PMRC_COLORS.amberBg, textColor: PMRC_COLORS.amberInk } },
              {
                content: `FERIADO / PONTO FACULTATIVO — ${feriadoNome.toUpperCase()}`,
                colSpan: 6,
                styles: {
                  fillColor: PMRC_COLORS.amberBg,
                  textColor: PMRC_COLORS.amberInk,
                  halign: 'center',
                  fontStyle: 'bold',
                  fontSize: 6.6,
                },
              },
            ]);
          } else {
            linhasDias.push([String(dia).padStart(2, '0'), diaSemana, '', '', '', '', '', '']);
          }
        }

        autoTable(doc, {
          startY: y,
          head: [
            [
              { content: 'Dia', rowSpan: 2, styles: { valign: 'middle' } },
              { content: 'Sem.', rowSpan: 2, styles: { valign: 'middle' } },
              { content: 'Manhã', colSpan: 2, styles: { halign: 'center' } },
              { content: 'Tarde', colSpan: 2, styles: { halign: 'center' } },
              { content: 'Assinatura / Rubrica', colSpan: 2, styles: { halign: 'center' } },
            ],
            ['Entrada', 'Saída', 'Entrada', 'Saída', 'Estagiário(a)', 'Chefia / Supervisor'],
          ],
          body: linhasDias,
          theme: 'grid',
          styles: {
            fontSize: 6.7,
            cellPadding: 0.95,
            textColor: PMRC_COLORS.ink,
            lineColor: PMRC_COLORS.border,
            halign: 'center',
          },
          headStyles: {
            fillColor: PMRC_COLORS.navy,
            textColor: 255,
            fontSize: 7,
            fontStyle: 'bold',
            cellPadding: 1.1,
          },
          columnStyles: {
            0: { cellWidth: 10 },
            1: { cellWidth: 12 },
            2: { cellWidth: 19 },
            3: { cellWidth: 19 },
            4: { cellWidth: 19 },
            5: { cellWidth: 19 },
            6: { cellWidth: 41 },
            7: { cellWidth: 41 },
          },
          margin: { left: 15, right: 15 },
        });

        const endY = obterFinalY(doc, 250) + 5;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(...PMRC_COLORS.slate);
        doc.text(
          'Total de Faltas: ______   Dias de Recesso: ______   Observações: _____________________________________________________',
          15,
          endY
        );

        const sigY = Math.min(endY + 14, 275);
        doc.setDrawColor(...PMRC_COLORS.ink);
        doc.setLineWidth(0.3);
        doc.line(20, sigY, 92, sigY);
        doc.line(118, sigY, 190, sigY);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.8);
        doc.setTextColor(...PMRC_COLORS.ink);
        doc.text(est ? est.nome.toUpperCase() : 'Assinatura do(a) Estagiário(a)', 56, sigY + 4, {
          align: 'center',
        });
        doc.text('Responsável do Setor / Supervisor', 154, sigY + 4, { align: 'center' });
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(...PMRC_COLORS.muted);
        doc.text(est ? 'Estagiário(a)' : 'Nome legível / Assinatura', 56, sigY + 7.5, {
          align: 'center',
        });
        doc.text(
          est
            ? `Carimbo e Assinatura • ${formatarDataBR(dataIso)}`
            : 'Carimbo e Assinatura • ____/____/______',
          154,
          sigY + 7.5,
          { align: 'center' }
        );
      }

      aplicarRodapeInstitucional(doc, dataIso, `Folha de Frequência Estágio — ${compLabelEfetivo}`);

      const primeiroEst = alvos[0];
      return {
        blob: doc.output('blob'),
        nomeArquivo: ehAvulsa
          ? `FolhaFrequencia_Avulsa_${compCodigoEfetivo}.pdf`
          : alvos.length === 1 && primeiroEst
            ? `FolhaFrequencia_${sanitizarNomeArquivo(primeiroEst.nome)}_${compCodigoEfetivo}.pdf`
            : `FolhasFrequencia_Lote_${compCodigoEfetivo}_${alvos.length}est.pdf`,
        titulo: ehAvulsa
          ? `Folha de Frequência Avulsa em Branco — ${compLabelEfetivo}`
          : alvos.length === 1 && primeiroEst
            ? `Folha de Frequência — ${primeiroEst.nome}`
            : `Folhas de Frequência em Lote (${alvos.length} estagiários)`,
        subtitulo: ehAvulsa
          ? `Modelo 1 página sem dados pessoais • Competência ${compLabelEfetivo}`
          : `Competência ${compLabelEfetivo}`,
        textoSei: ehAvulsa
          ? `FOLHA DE FREQUÊNCIA AVULSA EM BRANCO — ${compLabelEfetivo}\nModelo genérico de 1 página sem dados pessoais para preenchimento e assinatura.`
          : `FOLHA DE FREQUÊNCIA DO ESTÁGIO — ${compLabelEfetivo}\nEstagiário(s): ${alvos
              .filter((a): a is Estagiario => Boolean(a))
              .map((a) => `${a.nome} (${a.secretaria})`)
              .join(', ')}`,
        paginas: doc.getNumberOfPages(),
      };
    }

    // -------------------------------------------------------------------------
    // 26. MEMORANDO DE FOLHA DE PAGAMENTO DOS ESTAGIÁRIOS (FoPag + TOTALIZADOR CIEE)
    //     Suporta: 'cartoes_oficiais' (A4 Retrato padrão PMRC) e 'tabela_paisagem'
    // -------------------------------------------------------------------------
    case 'memorando_fopag_estagiarios': {
      const numMemo = custom.numeroDocumento || '___';
      const folha = ctx.folhaEstagio;
      const recFopag = reconciliarBaseEstagios({
        estagiariosRaw: ctx.estagiarios || [],
        tutoresRaw: ctx.tutores || [],
        contratosRaw: ctx.contratosEstagiario || [],
      });
      const estMap = new Map(recFopag.estagiarios.map((e) => [e.id, e]));
      const contratosList = recFopag.contratos;
      const contratoById = new Map(contratosList.map((c) => [c.id, c]));
      const contratoAtivoByEst = recFopag.contratoAtivoPorEstagiario;
      const filtroSecFopag = chaveSecretariaCanon(custom.filtroSecretariaEstagio);
      const lancs = (ctx.lancamentosFolha || [])
        .filter((l) => !l.foraDaFolha)
        .filter((l) => {
          if (!filtroSecFopag) return true;
          const est = l.estagiarioId ? estMap.get(l.estagiarioId) : undefined;
          return (
            chaveSecretariaCanon(l.secretaria) === filtroSecFopag ||
            (est ? chaveSecretariaCanon(est.secretaria) === filtroSecFopag : false)
          );
        });
      const taxaUnit = folha?.valorTaxaCieePadrao ?? custom.valorTaxaCieeUnitario ?? 61.57;

      const totalQt = lancs.length;
      const totalBolsaVt = lancs.reduce((acc, l) => acc + (l.valorLiquido || 0), 0);
      const totalCiee = lancs.reduce((acc, l) => acc + (l.taxaCiee || 0), 0);
      const custoGlobal = totalBolsaVt + totalCiee;

      const memoDe = custom.memoFopagDe?.trim() || 'Departamento de Recursos Humanos';
      const memoPara = custom.memoFopagPara?.trim() || 'Departamento Pessoal';
      const memoAssunto =
        custom.memoFopagAssunto?.trim() ||
        `Folha de Pagamento dos Estagiários de ${mesNome}/${ano}`;
      const memoIntroRetrato =
        custom.memoFopagIntroducao?.trim() ||
        'Encaminho para o pagamento a frequência dos estagiários recebidos neste departamento na data presente.';
      const memoMatriculaAssinante =
        custom.chefeRhMatricula?.trim() || undefined;

      if (custom.layoutMemoFopag !== 'tabela_paisagem') {
        // LAYOUT OFICIAL PMRC — CARTÕES ANALÍTICOS EM A4 RETRATO (3 LINHAS POR ESTAGIÁRIO)
        const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
        const brasao = await carregarBrasaoPmrc();
        const inst = configs?.institucional_prefeitura;
        const orgaoNome = (inst?.orgaoNome || 'PREFEITURA MUNICIPAL DE RIO CLARO').toUpperCase();
        const cnpj = inst?.cnpj || '29.051.216/0001-68';
        const seiRef = custom.seiNup || folha?.seiNup || '';
        const dataDiaSemana = formatarDataComDiaSemana(dataIso);

        // Barra superior institucional
        doc.setFillColor(...PMRC_COLORS.navy);
        doc.rect(0, 0, 210, 2.8, 'F');

        if (brasao) {
          try {
            doc.addImage(brasao, 'PNG', 12, 7, 17, 21);
          } catch {
            // ignora se indisponível
          }
        }

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10.5);
        doc.setTextColor(...PMRC_COLORS.ink);
        doc.text(orgaoNome, 33, 12.5);
        doc.setFontSize(9);
        doc.setTextColor(...PMRC_COLORS.navy);
        doc.text('ESTADO DO RIO DE JANEIRO', 33, 17.2);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.2);
        doc.setTextColor(...PMRC_COLORS.slate);
        doc.text('Av. João Batista Portugal, nº 230 — Centro — Rio Claro/RJ', 33, 21.6);
        doc.text(`CNPJ: ${cnpj}`, 33, 25.8);

        // Linha divisória
        doc.setDrawColor(...PMRC_COLORS.navy);
        doc.setLineWidth(0.5);
        doc.line(12, 30.5, 198, 30.5);

        // Bloco de metadados do Memorando
        let y = 36;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.2);
        doc.setTextColor(...PMRC_COLORS.navyDark);
        doc.text(`Memo nº: ${numMemo}/${custom.anoDocumento}`, 12, y);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.8);
        doc.setTextColor(...PMRC_COLORS.ink);
        doc.text(dataDiaSemana, 198, y, { align: 'right' });
        y += 5.5;

        doc.setFontSize(8.6);
        doc.text(`De: ${memoDe}`, 12, y);
        if (seiRef) {
          doc.setTextColor(...PMRC_COLORS.slate);
          doc.text(`Processo SEI: ${seiRef}`, 198, y, { align: 'right' });
          doc.setTextColor(...PMRC_COLORS.ink);
        }
        y += 4.5;
        doc.text(`Para: ${memoPara}`, 12, y);
        y += 6;

        // Faixa Assunto
        doc.setFillColor(...PMRC_COLORS.navyLight);
        doc.setDrawColor(...PMRC_COLORS.navyBorder);
        doc.setLineWidth(0.25);
        doc.roundedRect(12, y - 3.8, 186, 6.4, 1, 1, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.6);
        doc.setTextColor(...PMRC_COLORS.navyDark);
        doc.text(`Assunto: ${memoAssunto}`, 15, y + 0.4, { maxWidth: 180 });
        y += 6.5;

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.4);
        doc.setTextColor(...PMRC_COLORS.ink);
        const linhasIntro = doc.splitTextToSize(`        ${memoIntroRetrato}`, 186) as string[];
        doc.text(linhasIntro, 12, y);
        y += Math.max(6.5, linhasIntro.length * 4.2 + 2.5);

        const desenharCabecalhoColunas = (yTop: number): number => {
          doc.setFillColor(241, 245, 249);
          doc.setDrawColor(...PMRC_COLORS.border);
          doc.setLineWidth(0.2);
          doc.rect(12, yTop, 186, 5.4, 'FD');
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(7.2);
          doc.setTextColor(...PMRC_COLORS.slate);
          doc.text('Matrícula', 14, yTop + 3.7);
          doc.text('Nome', 32, yTop + 3.7);
          doc.text('CPF', 82, yTop + 3.7);
          doc.text('Secretaria', 108, yTop + 3.7);
          doc.text('LocalEstágio', 136, yTop + 3.7);
          doc.text('Curso', 166, yTop + 3.7);
          return yTop + 6.8;
        };

        y = desenharCabecalhoColunas(y);

        const ordenados = lancs
          .slice()
          .sort((a, b) => a.estagiarioNome.localeCompare(b.estagiarioNome));

        const cardH = 19.6;

        if (ordenados.length === 0) {
          doc.setFillColor(...PMRC_COLORS.surface);
          doc.setDrawColor(...PMRC_COLORS.border);
          doc.roundedRect(12, y, 186, 14, 1.4, 1.4, 'FD');
          doc.setFont('helvetica', 'italic');
          doc.setFontSize(8.5);
          doc.setTextColor(...PMRC_COLORS.muted);
          doc.text(
            'Nenhum lançamento remunerado encontrado na folha desta competência.',
            105,
            y + 8.5,
            { align: 'center' }
          );
          y += 18;
        } else {
          for (let idx = 0; idx < ordenados.length; idx++) {
            const l = ordenados[idx];
            if (y + cardH > 276) {
              doc.addPage();
              doc.setFillColor(...PMRC_COLORS.navy);
              doc.rect(0, 0, 210, 2.2, 'F');
              y = desenharCabecalhoColunas(12);
            }

            const est = estMap.get(l.estagiarioId);
            const ctr =
              (l.contratoId ? contratoById.get(l.contratoId) : undefined) ||
              contratoAtivoByEst.get(l.estagiarioId);
            const matTxt =
              est?.matriculaFolha?.trim() ||
              est?.inscricaoCiee?.trim() ||
              l.numeroContrato?.trim() ||
              String(idx + 1).padStart(4, '0');
            const cpfTxt = custom.mascararCpfLgpd
              ? l.estagiarioCpfMascarado
              : est
                ? formatarCPF(est.cpf)
                : l.estagiarioCpfMascarado;
            const statusAtivo = est?.status !== 'desligado';
            const contaBanco = est?.contaBanco?.trim() || 'A informar';
            const inicioTxt = ctr?.dataInicio ? formatarDataBR(ctr.dataInicio) : '—';
            const fimTxt = ctr?.dataFinal ? formatarDataBR(ctr.dataFinal) : '—';

            // Linha 1 do cartão: Matrícula | Nome | CPF | Secretaria | LocalEstágio | Curso
            doc.setDrawColor(...PMRC_COLORS.border);
            doc.setLineWidth(0.2);

            // Caixa Matrícula em destaque âmbar suave (fiel ao original)
            doc.setFillColor(...PMRC_COLORS.amberBg);
            doc.rect(12, y, 18, 5.4, 'FD');
            doc.setFont('helvetica', 'bolditalic');
            doc.setFontSize(7.4);
            doc.setTextColor(...PMRC_COLORS.amberInk);
            doc.text(truncarTexto(matTxt, 10), 13.5, y + 3.8);

            // Nome
            doc.setFillColor(255, 255, 255);
            doc.rect(30.6, y, 50, 5.4, 'FD');
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(7.4);
            doc.setTextColor(...PMRC_COLORS.ink);
            doc.text(truncarTexto(l.estagiarioNome, 29), 32, y + 3.8);

            // CPF
            doc.setFillColor(250, 252, 255);
            doc.rect(81.2, y, 25.5, 5.4, 'FD');
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(7.3);
            doc.setTextColor(...PMRC_COLORS.ink);
            doc.text(cpfTxt, 82.4, y + 3.8);

            // Secretaria
            doc.setFillColor(250, 252, 255);
            doc.rect(107.3, y, 27.5, 5.4, 'FD');
            doc.setTextColor(...PMRC_COLORS.ink);
            doc.text(truncarTexto(l.secretaria, 16), 108.5, y + 3.8);

            // LocalEstágio
            doc.setFillColor(250, 252, 255);
            doc.rect(135.4, y, 29.5, 5.4, 'FD');
            doc.setTextColor(...PMRC_COLORS.ink);
            doc.text(truncarTexto(est?.setor || l.secretaria, 17), 136.6, y + 3.8);

            // Curso
            doc.setFillColor(250, 252, 255);
            doc.rect(165.5, y, 32.5, 5.4, 'FD');
            doc.setTextColor(...PMRC_COLORS.ink);
            doc.text(truncarTexto(est?.curso || '—', 19), 166.7, y + 3.8);

            // Linha 2 do cartão: ContaBanco | Início C. | Fim C. | Status Hoje
            const y2 = y + 6.1;
            doc.setFillColor(248, 250, 252);
            doc.rect(12, y2, 186, 5.4, 'FD');

            doc.setFont('helvetica', 'normal');
            doc.setFontSize(7.1);
            doc.setTextColor(...PMRC_COLORS.muted);
            doc.text('ContaBanco:', 13.5, y2 + 3.7);
            doc.setFillColor(255, 255, 255);
            doc.rect(31.5, y2 + 0.4, 52, 4.6, 'FD');
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(7.2);
            doc.setTextColor(...PMRC_COLORS.ink);
            doc.text(truncarTexto(contaBanco, 30), 32.8, y2 + 3.7);

            doc.setTextColor(...PMRC_COLORS.muted);
            doc.text('Início C.', 85.2, y2 + 3.7);
            doc.setFillColor(255, 255, 255);
            doc.rect(97.5, y2 + 0.4, 19, 4.6, 'FD');
            doc.setTextColor(...PMRC_COLORS.ink);
            doc.text(inicioTxt, 99, y2 + 3.7);

            doc.setTextColor(...PMRC_COLORS.muted);
            doc.text('Fim C.', 118.5, y2 + 3.7);
            doc.setFillColor(255, 255, 255);
            doc.rect(128.5, y2 + 0.4, 19, 4.6, 'FD');
            doc.setTextColor(...PMRC_COLORS.ink);
            doc.text(fimTxt, 130, y2 + 3.7);

            doc.setTextColor(...PMRC_COLORS.muted);
            doc.text('Status Hoje:', 149.8, y2 + 3.7);
            doc.setFillColor(255, 255, 255);
            doc.rect(167.5, y2 + 0.4, 29.5, 4.6, 'FD');
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(7.4);
            doc.setTextColor(...(statusAtivo ? PMRC_COLORS.emerald : PMRC_COLORS.rose));
            doc.text(statusAtivo ? 'Ativo' : 'Inativo', 170, y2 + 3.7);

            // Linha 3 do cartão: Ano | Folha | Obs | Freq. | Falta | Bolsa+VT
            const y3 = y + 12.2;
            doc.setFillColor(255, 255, 255);
            doc.rect(12, y3, 186, 5.4, 'FD');

            doc.setFont('helvetica', 'normal');
            doc.setFontSize(7.1);
            doc.setTextColor(...PMRC_COLORS.muted);
            doc.text('Ano', 13.5, y3 + 3.7);
            doc.setTextColor(...PMRC_COLORS.ink);
            doc.setFont('helvetica', 'bold');
            doc.text(String(ano), 21, y3 + 3.7);

            doc.setFont('helvetica', 'normal');
            doc.setTextColor(...PMRC_COLORS.muted);
            doc.text('Folha', 32, y3 + 3.7);
            doc.setTextColor(...PMRC_COLORS.ink);
            doc.text(mesNome, 41.5, y3 + 3.7);

            doc.setTextColor(...PMRC_COLORS.muted);
            doc.text('Obs:', 60, y3 + 3.7);
            doc.setTextColor(...PMRC_COLORS.ink);
            doc.text(truncarTexto(l.justificativa || '', 26), 67.5, y3 + 3.7);

            doc.setTextColor(...PMRC_COLORS.muted);
            doc.text('Freq.', 112, y3 + 3.7);
            doc.setFillColor(248, 250, 252);
            doc.rect(120, y3 + 0.5, 10, 4.4, 'FD');
            doc.setTextColor(...PMRC_COLORS.ink);
            doc.setFont('helvetica', 'bold');
            doc.text(String(l.diasTrabalhados), 125, y3 + 3.7, { align: 'center' });

            doc.setFont('helvetica', 'normal');
            doc.setTextColor(...PMRC_COLORS.muted);
            doc.text('Falta', 132.5, y3 + 3.7);
            doc.setFillColor(248, 250, 252);
            doc.rect(140.5, y3 + 0.5, 9, 4.4, 'FD');
            doc.setTextColor(...(l.faltas > 0 ? PMRC_COLORS.rose : PMRC_COLORS.ink));
            doc.setFont('helvetica', 'bold');
            doc.text(String(l.faltas), 145, y3 + 3.7, { align: 'center' });

            doc.setFont('helvetica', 'normal');
            doc.setTextColor(...PMRC_COLORS.muted);
            doc.text('Bolsa+VT', 153.5, y3 + 3.7);
            doc.setFillColor(...PMRC_COLORS.navyLight);
            doc.rect(168, y3 + 0.5, 29, 4.4, 'FD');
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(7.5);
            doc.setTextColor(...PMRC_COLORS.navyDark);
            doc.text(formatarMoedaBRL(l.valorLiquido), 195.2, y3 + 3.7, { align: 'right' });

            // Linha separadora inferior forte do cartão
            doc.setDrawColor(148, 163, 184);
            doc.setLineWidth(0.32);
            doc.line(12, y + 18.4, 198, y + 18.4);

            y += cardH;
          }
        }

        // Quadro Totalizador Final (fiel à pág. 11 do Memorando FoPag oficial)
        y = garantirEspacoPagina(doc, y + 4, 48, 18);
        autoTable(doc, {
          startY: y,
          head: [['Qt Estagiário F. Pag', 'Valor CIEE', 'Total CIEE', 'Total Bolsa + VT', 'Total Geral']],
          body: [[
            String(totalQt),
            formatarMoedaBRL(taxaUnit),
            formatarMoedaBRL(totalCiee),
            formatarMoedaBRL(totalBolsaVt),
            formatarMoedaBRL(custoGlobal),
          ]],
          theme: 'grid',
          headStyles: { fillColor: PMRC_COLORS.navyDark, textColor: 255, fontSize: 7.8, halign: 'center' },
          bodyStyles: {
            fontSize: 9.2,
            fontStyle: 'bold',
            halign: 'center',
            fillColor: PMRC_COLORS.navyLight,
            textColor: PMRC_COLORS.navyDark,
          },
          margin: { left: 12, right: 12 },
        });

        y = obterFinalY(doc, y + 20) + 6;
        desenharDataEAssinaturaAutoridade(
          doc,
          y,
          custom.chefeRhNome,
          custom.chefeRhCargo,
          memoMatriculaAssinante,
          dataIso
        );
        aplicarRodapeInstitucional(doc, dataIso, `Memo nº ${numMemo}/${custom.anoDocumento} — FoPag Estagiários (${competenciaLabel})`);

        return {
          blob: doc.output('blob'),
          nomeArquivo: `Memorando_FoPag_Estagiarios_${competenciaCodigo}.pdf`,
          titulo: `Memorando FoPag Estagiários — Cartões Oficiais (${competenciaLabel})`,
          subtitulo: `${totalQt} estagiário(s) • Total Bolsa ${formatarMoedaBRL(totalBolsaVt)} • CIEE ${formatarMoedaBRL(totalCiee)}`,
          textoSei: `MEMORANDO Nº ${numMemo}/${custom.anoDocumento} — ${memoAssunto.toUpperCase()}\nDe: ${memoDe} | Para: ${memoPara}\n\n${memoIntroRetrato}\n\nQt. Estagiários F. Pag: ${totalQt}\nValor Unit. CIEE: ${formatarMoedaBRL(taxaUnit)}\nTotal Taxa CIEE: ${formatarMoedaBRL(totalCiee)}\nTotal Bolsa + VT: ${formatarMoedaBRL(totalBolsaVt)}\nTotal Geral: ${formatarMoedaBRL(custoGlobal)}\n\n${custom.chefeRhNome}\n${custom.chefeRhCargo}${memoMatriculaAssinante ? ` — Mat. ${memoMatriculaAssinante}` : ''}`,
          paginas: doc.getNumberOfPages(),
        };
      }

      // LAYOUT ALTERNATIVO — TABELA RESUMO PAISAGEM
      const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      let y = await desenharCabecalhoInstitucional(doc, {
        titulo: `Memorando nº ${numMemo}/${custom.anoDocumento} — ${memoAssunto}`,
        subtitulo: `Competência: ${competenciaLabel} • Encaminhamento ${memoDe} → ${memoPara}`,
        etiquetaCodigo: `FOPAG • ${competenciaCodigo}`,
        compacto: true,
        configs,
      });

      const introCorpoPaisagem =
        custom.memoFopagIntroducao?.trim() ||
        `Encaminhamos para conferência, empenho e pagamento a Folha de Pagamento dos Estagiários referente à competência ${competenciaLabel}, contemplando ${totalQt} estagiário(s) remunerado(s), conforme discriminação analítica abaixo:`;
      const intro = `De: ${memoDe}   |   Para: ${memoPara}   |   Processo SEI: ${custom.seiNup || folha?.seiNup || 'A informar'}\n${introCorpoPaisagem}`;
      y = desenharParagrafosJustificados(doc, y, [intro], { fontSize: 8.6, lineHeight: 4.5, gap: 3 });

      const linhas =
        lancs.length > 0
          ? lancs
              .slice()
              .sort((a, b) => a.secretaria.localeCompare(b.secretaria) || a.estagiarioNome.localeCompare(b.estagiarioNome))
              .map((l, idx) => {
                const est = estMap.get(l.estagiarioId);
                const statusTxt = est?.status === 'desligado' ? 'INATIVO' : 'ATIVO';
                const matLinha =
                  est?.matriculaFolha?.trim() || est?.inscricaoCiee?.trim() || '—';
                return [
                  String(idx + 1).padStart(2, '0'),
                  matLinha,
                  l.estagiarioNome.toUpperCase(),
                  custom.mascararCpfLgpd ? l.estagiarioCpfMascarado : est ? formatarCPF(est.cpf) : l.estagiarioCpfMascarado,
                  l.secretaria,
                  est?.setor || '—',
                  est?.curso || '—',
                  l.numeroContrato || '—',
                  statusTxt,
                  String(l.diasTrabalhados),
                  String(l.faltas),
                  String(l.diasRecessoRemunerado),
                  formatarMoedaBRL(l.valorLiquido),
                  formatarMoedaBRL(l.taxaCiee),
                ];
              })
          : [['—', '—', 'Nenhum lançamento remunerado encontrado na competência selecionada.', '—', '—', '—', '—', '—', '—', '0', '0', '0', 'R$ 0,00', 'R$ 0,00']];

      autoTable(doc, {
        startY: y,
        head: [['#', 'Matrícula', 'Estagiário(a)', 'CPF', 'Secretaria', 'Lotação', 'Curso', 'Contrato', 'Status', 'Dias', 'Faltas', 'Rec.', 'Bolsa + VT', 'Taxa CIEE']],
        body: linhas,
        theme: 'grid',
        styles: { fontSize: 6.7, cellPadding: 1.3, textColor: PMRC_COLORS.ink, lineColor: PMRC_COLORS.border },
        headStyles: { fillColor: PMRC_COLORS.navy, textColor: 255, fontSize: 7.0, fontStyle: 'bold' },
        alternateRowStyles: { fillColor: PMRC_COLORS.surface },
        didParseCell: (hookData) => {
          if (hookData.section === 'body' && hookData.column.index === 8) {
            const val = String(hookData.cell.raw || '');
            if (val === 'ATIVO') {
              hookData.cell.styles.textColor = PMRC_COLORS.emerald;
              hookData.cell.styles.fontStyle = 'bold';
            } else if (val === 'INATIVO') {
              hookData.cell.styles.textColor = PMRC_COLORS.rose;
              hookData.cell.styles.fontStyle = 'bold';
            }
          }
        },
        columnStyles: {
          0: { cellWidth: 7, halign: 'center' },
          1: { cellWidth: 16, halign: 'center', fontStyle: 'bold' },
          3: { cellWidth: 24 },
          8: { cellWidth: 14, halign: 'center' },
          9: { cellWidth: 9, halign: 'center' },
          10: { cellWidth: 10, halign: 'center' },
          11: { cellWidth: 9, halign: 'center' },
          12: { cellWidth: 21, halign: 'right', fontStyle: 'bold' },
          13: { cellWidth: 19, halign: 'right' },
        },
        margin: { left: 14, right: 14, bottom: 18 },
      });

      y = garantirEspacoPagina(doc, obterFinalY(doc, 140) + 6, 42);

      // Quadro Totalizador CIEE
      autoTable(doc, {
        startY: y,
        head: [['Qt. Estagiários na Folha', 'Valor Unit. CIEE', 'Total Taxa CIEE', 'Total Bolsa + Aux. Transporte', 'Total Geral do Empenho']],
        body: [[
          String(totalQt),
          formatarMoedaBRL(taxaUnit),
          formatarMoedaBRL(totalCiee),
          formatarMoedaBRL(totalBolsaVt),
          formatarMoedaBRL(custoGlobal),
        ]],
        theme: 'grid',
        headStyles: { fillColor: PMRC_COLORS.navyDark, textColor: 255, fontSize: 8, halign: 'center' },
        bodyStyles: { fontSize: 9.5, fontStyle: 'bold', halign: 'center', fillColor: PMRC_COLORS.navyLight, textColor: PMRC_COLORS.navyDark },
        margin: { left: 14, right: 14 },
      });

      y = obterFinalY(doc, y + 20) + 6;
      desenharDataEAssinaturaAutoridade(
        doc,
        y,
        custom.chefeRhNome,
        custom.chefeRhCargo,
        memoMatriculaAssinante,
        dataIso
      );
      aplicarRodapeInstitucional(doc, dataIso, `Memorando FoPag Estagiários — ${competenciaLabel}`);

      return {
        blob: doc.output('blob'),
        nomeArquivo: `Memorando_FoPag_Estagiarios_${competenciaCodigo}.pdf`,
        titulo: `Memorando FoPag Estagiários (${competenciaLabel})`,
        subtitulo: `${totalQt} estagiário(s) • Total ${formatarMoedaBRL(custoGlobal)}`,
        textoSei: `MEMORANDO Nº ${numMemo}/${custom.anoDocumento} — ${memoAssunto.toUpperCase()}\nDe: ${memoDe} | Para: ${memoPara}\n\n${introCorpoPaisagem}\n\nQt. Estagiários: ${totalQt}\nTotal Bolsa + VT: ${formatarMoedaBRL(totalBolsaVt)}\nTotal Taxa CIEE: ${formatarMoedaBRL(totalCiee)}\nTotal Geral: ${formatarMoedaBRL(custoGlobal)}\n\n${custom.chefeRhNome}\n${custom.chefeRhCargo}${memoMatriculaAssinante ? ` — Mat. ${memoMatriculaAssinante}` : ''}`,
        paginas: doc.getNumberOfPages(),
      };
    }

    // -------------------------------------------------------------------------
    // 27. RELAÇÃO DE ESTAGIÁRIOS POR SECRETARIA — ATIVOS COMPLETO (LGPD)
    // -------------------------------------------------------------------------
    case 'relacao_estagiarios_secretaria': {
      const rec = reconciliarBaseEstagios({
        estagiariosRaw: ctx.estagiarios || [],
        tutoresRaw: ctx.tutores || [],
        contratosRaw: ctx.contratosEstagiario || [],
      });
      const filtroStatus = custom.filtroStatusEstagio || 'ativo';
      const filtroSecNorm = chaveSecretariaCanon(custom.filtroSecretariaEstagio);
      const labelStatus =
        filtroStatus === 'todos'
          ? 'Todos os Status'
          : filtroStatus === 'desligado'
            ? 'Desligados'
            : filtroStatus === 'suspenso'
              ? 'Suspensos'
              : 'Ativos';

      const filtrados = rec.estagiarios
        .filter((e) => (filtroStatus === 'todos' ? true : statusEstagiarioNorm(e) === filtroStatus))
        .filter((e) =>
          filtroSecNorm ? chaveSecretariaCanon(e.secretaria) === filtroSecNorm : true
        )
        .sort(
          (a, b) =>
            (a.secretaria || '').localeCompare(b.secretaria || '', 'pt-BR') ||
            (a.nome || '').localeCompare(b.nome || '', 'pt-BR')
        );

      const grupos = new Map<string, { rotulo: string; itens: Estagiario[] }>();
      for (const e of filtrados) {
        const rotulo = canonicalizarNomeSecretaria(e.secretaria) || (e.secretaria || '').replace(/\s+/g, ' ').trim() || 'Sem Secretaria';
        const chave = normTextoComparacao(rotulo) || '__sem_secretaria__';
        const atual = grupos.get(chave) ?? { rotulo, itens: [] };
        atual.itens.push(e);
        grupos.set(chave, atual);
      }

      const mostrarColunaStatus = filtroStatus !== 'ativo';
      const totalCols = mostrarColunaStatus ? 9 : 8;

      const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      let y = await desenharCabecalhoInstitucional(doc, {
        titulo: `Relação de Estagiários por Secretaria — ${labelStatus}`,
        subtitulo: `Competência de Referência: ${competenciaLabel} • ${custom.mascararCpfLgpd ? 'CPFs mascarados conforme LGPD (Portal da Transparência)' : 'Uso Interno DRH'}`,
        etiquetaCodigo: `${filtrados.length} ${labelStatus.toUpperCase()}`,
        compacto: true,
        configs,
      });

      const bodyRows: Array<Array<string | { content: string; colSpan?: number; styles?: Record<string, unknown> }>> = [];
      if (grupos.size === 0) {
        bodyRows.push([
          {
            content: 'Nenhum estagiário encontrado para os filtros selecionados.',
            colSpan: totalCols,
            styles: { halign: 'center' },
          },
        ]);
      } else {
        for (const grupo of grupos.values()) {
          bodyRows.push([
            {
              content: `SECRETARIA: ${grupo.rotulo.toUpperCase()}  (${grupo.itens.length} estagiário(s))`,
              colSpan: totalCols,
              styles: { fillColor: PMRC_COLORS.navyLight, textColor: PMRC_COLORS.navyDark, fontStyle: 'bold', fontSize: 7.8 },
            },
          ]);
          for (const e of grupo.itens) {
            const tutorRes = resolverVinculoTutor(e, rec.indiceTutores);
            const st = statusEstagiarioNorm(e);
            const regime = normalizarRegimeEstagio(e.tipoRemuneracao);
            const row = [
              (e.nome || '').toUpperCase(),
              cpfEstagiario(e, custom.mascararCpfLgpd),
              e.curso || '—',
              (e.nivel || '').toUpperCase(),
              e.setor || '—',
              tutorRes.chaveGrupo === '__sem_supervisor__' ? '—' : tutorRes.nomeExibicao,
              regime === 'remunerado' ? 'Remunerado' : 'Obrigatório',
              `${e.mesesAcumuladosCnpj}m`,
            ];
            if (mostrarColunaStatus) {
              row.push(st === 'desligado' ? 'Desligado' : st === 'suspenso' ? 'Suspenso' : 'Ativo');
            }
            bodyRows.push(row);
          }
          bodyRows.push([
            {
              content: `Subtotal ${grupo.rotulo}: ${grupo.itens.length} estagiário(s)`,
              colSpan: totalCols,
              styles: { fillColor: PMRC_COLORS.surface, textColor: PMRC_COLORS.slate, fontStyle: 'bold', halign: 'right', fontSize: 7.3 },
            },
          ]);
        }
        bodyRows.push([
          {
            content: `TOTAL GERAL DE ESTAGIÁRIOS (${labelStatus.toUpperCase()}): ${filtrados.length}  (${grupos.size} Secretaria(s))`,
            colSpan: totalCols,
            styles: { fillColor: PMRC_COLORS.navy, textColor: 255, fontStyle: 'bold', halign: 'right', fontSize: 8.2 },
          },
        ]);
      }

      const headSec = mostrarColunaStatus
        ? [['Estagiário(a)', 'CPF', 'Curso', 'Nível', 'Local / Setor', 'Supervisor / Tutor', 'Regime', 'CNPJ', 'Status']]
        : [['Estagiário(a)', 'CPF', 'Curso', 'Nível', 'Local / Setor', 'Supervisor / Tutor', 'Regime', 'CNPJ']];

      autoTable(doc, {
        startY: y,
        head: headSec,
        body: bodyRows,
        theme: 'grid',
        styles: { fontSize: 7.4, cellPadding: 1.6, textColor: PMRC_COLORS.ink, lineColor: PMRC_COLORS.border },
        headStyles: { fillColor: PMRC_COLORS.navy, textColor: 255, fontSize: 7.6, fontStyle: 'bold' },
        columnStyles: {
          1: { cellWidth: 28 },
          3: { cellWidth: 18, halign: 'center' },
          6: { cellWidth: 24, halign: 'center' },
          7: { cellWidth: 14, halign: 'center' },
          ...(mostrarColunaStatus ? { 8: { cellWidth: 20, halign: 'center' } } : {}),
        },
        margin: { left: 14, right: 14, bottom: 18 },
      });

      aplicarRodapeInstitucional(doc, dataIso, `Relação Estagiários por Secretaria — ${labelStatus} (${filtrados.length})`);

      return {
        blob: doc.output('blob'),
        nomeArquivo: `Relacao_Estagiarios_Secretaria_${labelStatus.replace(/\s+/g, '_')}_${competenciaCodigo}.pdf`,
        titulo: `Relação por Secretaria — ${labelStatus} (${filtrados.length})`,
        subtitulo: competenciaLabel,
        textoSei: `RELAÇÃO DE ESTAGIÁRIOS POR SECRETARIA — ${labelStatus.toUpperCase()} (${competenciaLabel})\nTotal: ${filtrados.length} estagiário(s) em ${grupos.size} secretaria(s).`,
        paginas: doc.getNumberOfPages(),
      };
    }

    // -------------------------------------------------------------------------
    // 28. RELAÇÃO POR SECRETARIA — ATIVOS FORA DA FOLHA DE PAGAMENTO
    // -------------------------------------------------------------------------
    case 'relacao_estagiarios_fora_fopag': {
      const rec = reconciliarBaseEstagios({
        estagiariosRaw: ctx.estagiarios || [],
        tutoresRaw: ctx.tutores || [],
        contratosRaw: ctx.contratosEstagiario || [],
      });
      const filtroSecNorm = chaveSecretariaCanon(custom.filtroSecretariaEstagio);
      const idsNaFolha = new Set(
        (ctx.lancamentosFolha || []).filter((l) => !l.foraDaFolha).map((l) => l.estagiarioId)
      );
      const fora = rec.estagiarios
        .filter((e) => statusEstagiarioNorm(e) === 'ativo' && (!e.id || !idsNaFolha.has(e.id)))
        .filter((e) =>
          filtroSecNorm ? chaveSecretariaCanon(e.secretaria) === filtroSecNorm : true
        )
        .sort(
          (a, b) =>
            (a.secretaria || '').localeCompare(b.secretaria || '', 'pt-BR') ||
            (a.nome || '').localeCompare(b.nome || '', 'pt-BR')
        );

      const grupos = new Map<string, { rotulo: string; itens: Estagiario[] }>();
      for (const e of fora) {
        const rotulo = canonicalizarNomeSecretaria(e.secretaria) || (e.secretaria || '').replace(/\s+/g, ' ').trim() || 'Sem Secretaria';
        const chave = normTextoComparacao(rotulo) || '__sem_secretaria__';
        const atual = grupos.get(chave) ?? { rotulo, itens: [] };
        atual.itens.push(e);
        grupos.set(chave, atual);
      }

      const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      const y = await desenharCabecalhoInstitucional(doc, {
        titulo: 'Relação por Secretaria — Ativos Fora da Folha de Pagamento',
        subtitulo: `Competência: ${competenciaLabel} • Estagiários ativos sem remuneração lançada na FoPag`,
        etiquetaCodigo: `${fora.length} FORA FOPAG`,
        compacto: true,
        configs,
      });

      const bodyRows: Array<Array<string | { content: string; colSpan?: number; styles?: Record<string, unknown> }>> = [];
      if (grupos.size === 0) {
        bodyRows.push([{ content: 'Todos os estagiários ativos constam na folha desta competência.', colSpan: 7, styles: { halign: 'center' } }]);
      } else {
        for (const grupo of grupos.values()) {
          bodyRows.push([
            {
              content: `SECRETARIA: ${grupo.rotulo.toUpperCase()}  (${grupo.itens.length} fora da folha)`,
              colSpan: 7,
              styles: { fillColor: PMRC_COLORS.amberBg, textColor: PMRC_COLORS.amberInk, fontStyle: 'bold', fontSize: 7.8 },
            },
          ]);
          for (const e of grupo.itens) {
            const tutorRes = resolverVinculoTutor(e, rec.indiceTutores);
            const regime = normalizarRegimeEstagio(e.tipoRemuneracao);
            bodyRows.push([
              (e.nome || '').toUpperCase(),
              cpfEstagiario(e, custom.mascararCpfLgpd),
              e.curso || '—',
              e.setor || '—',
              tutorRes.chaveGrupo === '__sem_supervisor__' ? '—' : tutorRes.nomeExibicao,
              regime === 'remunerado' ? 'Remunerado (Verificar)' : 'Obrigatório (Não Remun.)',
              e.observacoes?.slice(0, 60) || 'Sem lançamento na competência',
            ]);
          }
          bodyRows.push([
            {
              content: `Subtotal ${grupo.rotulo}: ${grupo.itens.length} estagiário(s)`,
              colSpan: 7,
              styles: { fillColor: PMRC_COLORS.surface, textColor: PMRC_COLORS.slate, fontStyle: 'bold', halign: 'right', fontSize: 7.3 },
            },
          ]);
        }
        bodyRows.push([
          {
            content: `TOTAL GERAL FORA DA FOLHA (${competenciaLabel}): ${fora.length}`,
            colSpan: 7,
            styles: { fillColor: PMRC_COLORS.navy, textColor: 255, fontStyle: 'bold', halign: 'right', fontSize: 8.2 },
          },
        ]);
      }

      autoTable(doc, {
        startY: y,
        head: [['Estagiário(a)', 'CPF', 'Curso', 'Local / Setor', 'Supervisor / Tutor', 'Regime', 'Motivo / Observação']],
        body: bodyRows,
        theme: 'grid',
        styles: { fontSize: 7.4, cellPadding: 1.6, textColor: PMRC_COLORS.ink, lineColor: PMRC_COLORS.border },
        headStyles: { fillColor: PMRC_COLORS.navy, textColor: 255, fontSize: 7.6, fontStyle: 'bold' },
        columnStyles: {
          1: { cellWidth: 28 },
          5: { cellWidth: 36, halign: 'center' },
        },
        margin: { left: 14, right: 14, bottom: 18 },
      });

      aplicarRodapeInstitucional(doc, dataIso, `Estagiários Ativos Fora da FoPag — ${competenciaLabel}`);

      return {
        blob: doc.output('blob'),
        nomeArquivo: `Relacao_Estagiarios_Ativos_Fora_FoPag_${competenciaCodigo}.pdf`,
        titulo: `Ativos Fora da FoPag (${fora.length})`,
        subtitulo: competenciaLabel,
        textoSei: `RELAÇÃO POR SECRETARIA — ATIVOS FORA DA FOPAG (${competenciaLabel})\nTotal: ${fora.length} estagiário(s).`,
        paginas: doc.getNumberOfPages(),
      };
    }

    // -------------------------------------------------------------------------
    // 29. RELAÇÃO DE ESTAGIÁRIOS POR SUPERVISOR / TUTOR
    // -------------------------------------------------------------------------
    case 'relacao_estagiarios_supervisor': {
      const rec = reconciliarBaseEstagios({
        estagiariosRaw: ctx.estagiarios || [],
        tutoresRaw: ctx.tutores || [],
        contratosRaw: ctx.contratosEstagiario || [],
      });
      const filtroStatus = custom.filtroStatusEstagio || 'ativo';
      const filtroSupNorm = normTextoComparacao(custom.filtroSupervisorEstagio);
      const filtroSecNorm = chaveSecretariaCanon(custom.filtroSecretariaEstagio);
      const tutorAlvoFiltro = filtroSupNorm
        ? rec.indiceTutores.porId.get(custom.filtroSupervisorEstagio) ??
          rec.indiceTutores.porNomeExato.get(filtroSupNorm) ??
          rec.tutores.find((t) => normTextoComparacao(t.nome) === filtroSupNorm) ??
          null
        : null;

      const labelStatus =
        filtroStatus === 'todos'
          ? 'Todos os Status'
          : filtroStatus === 'desligado'
            ? 'Desligados'
            : filtroStatus === 'suspenso'
              ? 'Suspensos'
              : 'Ativos';

      const itensResolvidos = rec.estagiarios
        .filter((e) => (filtroStatus === 'todos' ? true : statusEstagiarioNorm(e) === filtroStatus))
        .map((est) => ({ est, res: resolverVinculoTutor(est, rec.indiceTutores) }))
        .filter(({ est, res }) => {
          if (filtroSupNorm) {
            const bateId = Boolean(
              tutorAlvoFiltro?.id &&
                (res.tutorIdCanonico === tutorAlvoFiltro.id ||
                  res.tutor?.id === tutorAlvoFiltro.id ||
                  est.tutorId === tutorAlvoFiltro.id)
            );
            const bateNome =
              normTextoComparacao(res.nomeExibicao) === filtroSupNorm ||
              normTextoComparacao(est.tutorNome) === filtroSupNorm;
            if (!bateId && !bateNome) return false;
          }
          if (filtroSecNorm) {
            const bateSec =
              chaveSecretariaCanon(est.secretaria) === filtroSecNorm ||
              (res.tutor?.secretaria ? chaveSecretariaCanon(res.tutor.secretaria) === filtroSecNorm : false);
            if (!bateSec) return false;
          }
          return true;
        });

      const gruposMap = new Map<
        string,
        { chave: string; nomeExibicao: string; tutor: TutorEstagio | null; estagiarios: Estagiario[] }
      >();
      for (const { est, res } of itensResolvidos) {
        const atual = gruposMap.get(res.chaveGrupo) ?? {
          chave: res.chaveGrupo,
          nomeExibicao: res.nomeExibicao,
          tutor: res.tutor,
          estagiarios: [],
        };
        atual.estagiarios.push(est);
        gruposMap.set(res.chaveGrupo, atual);
      }

      const gruposOrdenados = Array.from(gruposMap.values())
        .map((g) => ({
          ...g,
          estagiarios: [...g.estagiarios].sort((a, b) =>
            (a.nome || '').localeCompare(b.nome || '', 'pt-BR')
          ),
        }))
        .sort((a, b) => {
          if (a.chave === '__sem_supervisor__') return 1;
          if (b.chave === '__sem_supervisor__') return -1;
          return a.nomeExibicao.localeCompare(b.nomeExibicao, 'pt-BR');
        });

      const mostrarColunaStatus = filtroStatus !== 'ativo';
      const totalCols = mostrarColunaStatus ? 8 : 7;

      const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      const y = await desenharCabecalhoInstitucional(doc, {
        titulo: 'Relação de Estagiários por Supervisor / Tutor',
        subtitulo: `Competência: ${competenciaLabel} • Filtro: ${labelStatus} • Controle de Supervisão Técnica (Art. 9º, III da Lei nº 11.788/2008 — Máx. 10 ativos por supervisor)`,
        etiquetaCodigo: `${gruposOrdenados.length} SUPERVISOR(ES)`,
        compacto: true,
        configs,
      });

      const bodyRows: Array<Array<string | { content: string; colSpan?: number; styles?: Record<string, unknown> }>> = [];
      if (gruposOrdenados.length === 0) {
        bodyRows.push([
          {
            content: 'Nenhum estagiário encontrado para o supervisor e filtros selecionados.',
            colSpan: totalCols,
            styles: { halign: 'center' },
          },
        ]);
      } else {
        for (const grupo of gruposOrdenados) {
          const ativosNoGrupo = grupo.estagiarios.filter((e) => statusEstagiarioNorm(e) === 'ativo').length;
          const acimaLimite = grupo.chave !== '__sem_supervisor__' && ativosNoGrupo > 10;
          const alertaLimite = acimaLimite ? '  [ATENÇÃO: ACIMA DO LIMITE DE 10 ATIVOS!]' : '';
          const resumoStatusGrupo =
            filtroStatus === 'todos' ? ` (${ativosNoGrupo} ativo(s))` : '';
          const cargoTutor = grupo.tutor?.cargo ? ` · ${grupo.tutor.cargo}` : '';
          bodyRows.push([
            {
              content: `SUPERVISOR(A): ${grupo.nomeExibicao.toUpperCase()}${cargoTutor}  —  ${grupo.estagiarios.length} estagiário(s)${resumoStatusGrupo}${alertaLimite}`,
              colSpan: totalCols,
              styles: {
                fillColor: acimaLimite ? [254, 226, 226] : PMRC_COLORS.navyLight,
                textColor: acimaLimite ? PMRC_COLORS.rose : PMRC_COLORS.navyDark,
                fontStyle: 'bold',
                fontSize: 7.8,
              },
            },
          ]);
          for (const e of grupo.estagiarios) {
            const st = statusEstagiarioNorm(e);
            const row = [
              (e.nome || '').toUpperCase(),
              cpfEstagiario(e, custom.mascararCpfLgpd),
              e.secretaria || '—',
              e.setor || '—',
              e.curso || '—',
              e.tipoRemuneracao === 'remunerado' ? 'Remunerado' : 'Obrigatório',
              `${e.mesesAcumuladosCnpj}m`,
            ];
            if (mostrarColunaStatus) {
              row.push(st === 'desligado' ? 'Desligado' : st === 'suspenso' ? 'Suspenso' : 'Ativo');
            }
            bodyRows.push(row);
          }
        }
        bodyRows.push([
          {
            content: `TOTAL GERAL (${labelStatus.toUpperCase()}): ${itensResolvidos.length} estagiário(s) distribuído(s) entre ${gruposOrdenados.length} supervisor(es)`,
            colSpan: totalCols,
            styles: { fillColor: PMRC_COLORS.navy, textColor: 255, fontStyle: 'bold', halign: 'right', fontSize: 8.2 },
          },
        ]);
      }

      const headSup = mostrarColunaStatus
        ? [['Estagiário(a)', 'CPF', 'Secretaria', 'Lotação / Setor', 'Curso', 'Regime', 'CNPJ', 'Status']]
        : [['Estagiário(a)', 'CPF', 'Secretaria', 'Lotação / Setor', 'Curso', 'Regime', 'CNPJ']];

      autoTable(doc, {
        startY: y,
        head: headSup,
        body: bodyRows,
        theme: 'grid',
        styles: { fontSize: 7.4, cellPadding: 1.6, textColor: PMRC_COLORS.ink, lineColor: PMRC_COLORS.border },
        headStyles: { fillColor: PMRC_COLORS.navy, textColor: 255, fontSize: 7.6, fontStyle: 'bold' },
        columnStyles: {
          1: { cellWidth: 28 },
          5: { cellWidth: 25, halign: 'center' },
          6: { cellWidth: 14, halign: 'center' },
          ...(mostrarColunaStatus ? { 7: { cellWidth: 20, halign: 'center' } } : {}),
        },
        margin: { left: 14, right: 14, bottom: 18 },
      });

      aplicarRodapeInstitucional(doc, dataIso, `Relação Estagiários por Supervisor (${labelStatus}) — ${competenciaLabel}`);

      return {
        blob: doc.output('blob'),
        nomeArquivo: `Relacao_Estagiarios_Supervisor_${competenciaCodigo}.pdf`,
        titulo: `Relação por Supervisor (${itensResolvidos.length} est.)`,
        subtitulo:
          (custom.filtroSupervisorEstagio || `Todos os ${gruposOrdenados.length} supervisores`) +
          (filtroStatus !== 'ativo' ? ` · ${labelStatus}` : ''),
        textoSei: `RELAÇÃO DE ESTAGIÁRIOS POR SUPERVISOR (${competenciaLabel} · ${labelStatus})\nTotal: ${itensResolvidos.length} estagiário(s) em ${gruposOrdenados.length} supervisor(es).`,
        paginas: doc.getNumberOfPages(),
      };
    }

    // -------------------------------------------------------------------------
    // 29B. RELATÓRIO DE FREQUÊNCIA — APENADO (SERVIÇOS COMUNITÁRIOS / TJ-RJ)
    //      Modelo institucional baseado no Relatório Frequencia_Consulta_Apenados
    // -------------------------------------------------------------------------
    case 'apenado_relatorio_frequencia': {
      const ap = ctx.apenado ?? apenadoExemplo();
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const brasao = await carregarBrasaoPmrc();

      const freqsRaw = (ctx.frequenciasApenado || []).filter(
        (f) => !ap.id || !f.apenadoId || f.apenadoId === ap.id
      );

      // Agrupa por ano + mês em ordem cronológica crescente
      const agrupadoMap = new Map<
        string,
        {
          ano: number;
          mes: number;
          horas: number;
          diasExplicitos: number;
          qtdRegistros: number;
          faltas: number;
          obs: string[];
        }
      >();

      for (const f of freqsRaw) {
        const anoF = Number(f.ano) || Number((f.competencia || '').slice(0, 4)) || new Date().getFullYear();
        const mesF = Number(f.mes) || Number((f.competencia || '').slice(5, 7)) || 1;
        const key = `${anoF}-${String(mesF).padStart(2, '0')}`;
        const atual = agrupadoMap.get(key) || {
          ano: anoF,
          mes: mesF,
          horas: 0,
          diasExplicitos: 0,
          qtdRegistros: 0,
          faltas: 0,
          obs: [],
        };
        atual.horas += Number(f.horasTrabalhadas) || 0;
        if (typeof f.diasTrabalhados === 'number' && f.diasTrabalhados > 0) {
          atual.diasExplicitos += Math.round(f.diasTrabalhados);
        }
        atual.qtdRegistros += 1;
        atual.faltas += Number(f.faltas) || 0;
        if (f.observacoes?.trim()) atual.obs.push(f.observacoes.trim());
        agrupadoMap.set(key, atual);
      }

      const linhasFreq = Array.from(agrupadoMap.values()).sort((a, b) =>
        a.ano !== b.ano ? a.ano - b.ano : a.mes - b.mes
      );

      const somaHorasTabela = linhasFreq.reduce((acc, item) => acc + item.horas, 0);
      const totalHorasFinal =
        linhasFreq.length > 0 ? Math.round(somaHorasTabela * 100) / 100 : ap.horasCumpridasTotal || 0;
      const penaHoras = ap.cargaHorariaTotalPena || 0;

      // Extrai referência de horas por dia/semana da descrição da pena (ex: "07 horas semanais")
      const matchHorasRef = (ap.penaDescricao || '').match(
        /(\d+(?:[.,]\d+)?)\s*horas?\s*(?:semanais|por\s*dia|di[áa]rias)/i
      );
      const horasBaseDia = matchHorasRef ? Number(matchHorasRef[1].replace(',', '.')) : 7;

      const cpfTexto = custom.mascararCpfLgpd
        ? ap.cpfMascarado || mascararCPF(ap.cpf)
        : ap.cpf
          ? formatarCPF(ap.cpf)
          : 'Não informado';
      const localTexto =
        [ap.secretariaLotacao, ap.localLotacao].filter(Boolean).join(' - ') ||
        'Local de lotação a definir';
      const penaTexto =
        ap.penaDescricao?.trim() ||
        `${penaHoras} horas${ap.dataInicio ? ` - Início: ${formatarDataBR(ap.dataInicio)}` : ''}`;
      const dtInicioTxt = ap.dataInicio ? formatarDataBR(ap.dataInicio) : '—';
      const dtFimTxt = ap.dataFinalPrevista ? formatarDataBR(ap.dataFinalPrevista) : '—';
      const dataDiaSemana = formatarDataComDiaSemana(dataIso);

      const formatarHorasNum = (v: number) =>
        Number.isInteger(v) ? String(v) : v.toFixed(1).replace('.', ',');

      // Barra superior institucional
      doc.setFillColor(...PMRC_COLORS.navy);
      doc.rect(0, 0, 210, 2.8, 'F');

      // Cartão de cabeçalho (estilo Relatório de Frequência - Apenado PMRC)
      doc.setFillColor(236, 240, 246);
      doc.setDrawColor(...PMRC_COLORS.border);
      doc.setLineWidth(0.3);
      doc.roundedRect(10, 7, 190, 62, 1.8, 1.8, 'FD');

      if (brasao) {
        try {
          doc.addImage(brasao, 'PNG', 14, 10, 11, 13.5);
        } catch {
          // ignora se indisponível
        }
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14.5);
      doc.setTextColor(...PMRC_COLORS.ink);
      doc.text('Relatório de Frequência - Apenado', brasao ? 28 : 14, 16.5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.6);
      doc.setTextColor(...PMRC_COLORS.slate);
      doc.text(
        'Prefeitura Municipal de Rio Claro / RJ · Departamento de Recursos Humanos · Serviços Comunitários (TJ-RJ)',
        brasao ? 28 : 14,
        21.5
      );

      const desenharCampoBox = (
        label: string,
        valor: string,
        x: number,
        yTop: number,
        w: number,
        opts?: {
          bold?: boolean;
          align?: 'left' | 'center' | 'right';
          textColor?: [number, number, number];
        }
      ) => {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.4);
        doc.setTextColor(...PMRC_COLORS.slate);
        doc.text(label, x, yTop);

        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(180, 190, 204);
        doc.setLineWidth(0.22);
        doc.rect(x, yTop + 1.2, w, 5.8, 'FD');

        doc.setFont('helvetica', opts?.bold ? 'bold' : 'normal');
        doc.setFontSize(8.4);
        doc.setTextColor(...(opts?.textColor || PMRC_COLORS.ink));
        const maxChars = Math.max(8, Math.floor(w / 1.85));
        const txt = valor.length > maxChars ? `${valor.slice(0, maxChars - 1)}…` : valor;
        const tx =
          opts?.align === 'center'
            ? x + w / 2
            : opts?.align === 'right'
              ? x + w - 1.8
              : x + 2;
        doc.text(txt, tx, yTop + 5.1, opts?.align ? { align: opts.align } : undefined);
      };

      // Linha 1: Prestador + CPF
      desenharCampoBox('Prestador de Serviço Comunitário', ap.nome, 14, 27, 126, { bold: true });
      desenharCampoBox('CPF', cpfTexto, 143, 27, 53);

      // Linha 2: Pena + Processo Tribunal de Justiça
      desenharCampoBox('Pena', penaTexto, 14, 37.5, 114);
      desenharCampoBox(
        'Processo Tribunal de Justiça',
        ap.processoJudicial || 'Não informado',
        131,
        37.5,
        65,
        { bold: true }
      );

      // Linha 3: Local Prestação de Serviço Comunitário
      desenharCampoBox('Local Prestação de Serviço Comunitário', localTexto, 14, 48, 182);

      // Linha 4: Datas + Qt H pena + Qt H cumprida + Data por extenso
      const concluiuHoras = penaHoras > 0 && totalHorasFinal >= penaHoras;
      desenharCampoBox('Dt Prevista Início', dtInicioTxt, 14, 58.5, 26, { align: 'center' });
      desenharCampoBox('Dt Prevista fim', dtFimTxt, 42.5, 58.5, 26, { align: 'center' });
      desenharCampoBox('Qt H pena', formatarHorasNum(penaHoras), 71, 58.5, 18, {
        align: 'center',
        bold: true,
      });
      desenharCampoBox('Qt H cumprida', formatarHorasNum(totalHorasFinal), 91.5, 58.5, 20, {
        align: 'center',
        bold: true,
        textColor: concluiuHoras ? PMRC_COLORS.emerald : PMRC_COLORS.rose,
      });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(...PMRC_COLORS.ink);
      doc.text(dataDiaSemana, 196, 63.7, { align: 'right' });

      // Tabela mensal de frequências
      const bodyRows =
        linhasFreq.length > 0
          ? linhasFreq.map((item) => {
              const diasCalc =
                item.diasExplicitos > 0
                  ? String(item.diasExplicitos)
                  : item.qtdRegistros > 1
                    ? String(item.qtdRegistros)
                    : item.horas > 0 && horasBaseDia > 0
                      ? String(Math.max(1, Math.round(item.horas / horasBaseDia)))
                      : '—';
              const obsPartes = [...item.obs];
              if (item.faltas > 0) obsPartes.push(`${item.faltas} falta(s)`);
              return [
                String(item.ano),
                nomeMesPTBR(item.mes).toLowerCase(),
                formatarHorasNum(item.horas),
                diasCalc,
                obsPartes.join(' · '),
              ];
            })
          : [
              [
                '—',
                'Sem lançamentos mensais detalhados',
                formatarHorasNum(totalHorasFinal),
                '—',
                'Total acumulado importado do cadastro geral do prestador.',
              ],
            ];

      autoTable(doc, {
        startY: 73,
        margin: { left: 10, right: 10, bottom: 22 },
        head: [['Ano', 'Mês Trabalhado', 'Soma Horas no mês', 'Qt. dias trabalhados', 'Observações']],
        body: bodyRows,
        theme: 'plain',
        styles: {
          font: 'helvetica',
          fontSize: 8.4,
          cellPadding: { top: 1.7, bottom: 1.7, left: 2.2, right: 2.2 },
          textColor: PMRC_COLORS.ink,
          lineWidth: 0,
        },
        headStyles: {
          fillColor: [255, 255, 255],
          textColor: PMRC_COLORS.slate,
          fontStyle: 'bold',
          fontSize: 8.2,
          lineColor: PMRC_COLORS.border,
          lineWidth: { bottom: 0.35 },
        },
        alternateRowStyles: {
          fillColor: [244, 246, 250],
        },
        columnStyles: {
          0: { cellWidth: 16, halign: 'left' },
          1: { cellWidth: 34, halign: 'left' },
          2: { cellWidth: 32, halign: 'right', fontStyle: 'bold' },
          3: { cellWidth: 34, halign: 'right' },
          4: { cellWidth: 74, halign: 'left', textColor: PMRC_COLORS.slate },
        },
      });

      const finalY =
        (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 95;

      // Quadro resumo de total de horas ao final da tabela
      let yTotal = finalY + 5;
      if (yTotal > 266) {
        doc.addPage();
        yTotal = 18;
      }
      doc.setDrawColor(...PMRC_COLORS.navy);
      doc.setLineWidth(0.35);
      doc.line(10, yTotal, 200, yTotal);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.8);
      doc.setTextColor(...PMRC_COLORS.slate);
      doc.text('Total Horas', 70, yTotal + 6.2, { align: 'right' });

      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.3);
      doc.rect(73, yTotal + 1.8, 22, 6.2, 'FD');
      doc.setTextColor(...PMRC_COLORS.ink);
      doc.text(formatarHorasNum(totalHorasFinal), 84, yTotal + 6.1, { align: 'center' });

      const saldoHoras = Math.max(0, penaHoras - totalHorasFinal);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(...(concluiuHoras ? PMRC_COLORS.emerald : PMRC_COLORS.slate));
      doc.text(
        concluiuHoras
          ? `Carga horária integralmente cumprida (${formatarHorasNum(totalHorasFinal)}h / ${formatarHorasNum(penaHoras)}h).`
          : `Saldo restante para conclusão: ${formatarHorasNum(saldoHoras)}h (de ${formatarHorasNum(penaHoras)}h fixadas).`,
        100,
        yTotal + 6.1
      );

      // Rodapé institucional em todas as páginas (sem overflow "###")
      const totalPaginas = doc.getNumberOfPages();
      const emitidoEm = formatarDataBR(dataIso);
      for (let p = 1; p <= totalPaginas; p++) {
        doc.setPage(p);
        doc.setDrawColor(...PMRC_COLORS.border);
        doc.setLineWidth(0.25);
        doc.line(10, 283, 200, 283);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.4);
        doc.setTextColor(...PMRC_COLORS.muted);
        doc.text(`Emitido em ${emitidoEm} · SGRH — PMRC`, 10, 288);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(...PMRC_COLORS.ink);
        doc.text(`Total Horas: ${formatarHorasNum(totalHorasFinal)}`, 105, 288, { align: 'center' });
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(...PMRC_COLORS.muted);
        doc.text(`Página ${p} de ${totalPaginas}`, 200, 288, { align: 'right' });
      }

      const linhasTextoSei = linhasFreq
        .map(
          (item) =>
            `${item.ano}/${String(item.mes).padStart(2, '0')} (${nomeMesPTBR(item.mes)}): ${formatarHorasNum(item.horas)}h${
              item.obs.length ? ` — ${item.obs.join('; ')}` : ''
            }`
        )
        .join('\n');

      return {
        blob: doc.output('blob'),
        nomeArquivo: `Relatorio_Frequencia_Apenado_${sanitizarNomeArquivo(ap.nome)}_${dataIso}.pdf`,
        titulo: 'Relatório de Frequência - Apenado',
        subtitulo: `${ap.nome} — Proc. ${ap.processoJudicial} (${formatarHorasNum(totalHorasFinal)}h / ${formatarHorasNum(penaHoras)}h)`,
        textoSei: `RELATÓRIO DE FREQUÊNCIA — APENADO (SERVIÇOS COMUNITÁRIOS)\n\nPrestador: ${ap.nome}\nCPF: ${cpfTexto}\nProcesso TJ-RJ: ${ap.processoJudicial}\nPena: ${penaTexto}\nLocal: ${localTexto}\nInício: ${dtInicioTxt} | Fim Previsto: ${dtFimTxt}\nCarga Horária da Pena: ${formatarHorasNum(penaHoras)}h | Cumprida: ${formatarHorasNum(totalHorasFinal)}h\n\nFREQUÊNCIAS MENSAIS:\n${linhasTextoSei || 'Sem lançamentos mensais detalhados.'}\n\n${dataDiaSemana}`,
        paginas: totalPaginas,
      };
    }

    // -------------------------------------------------------------------------
    // 30–35. EXPEDIENTES DE SERVIÇOS COMUNITÁRIOS (APENADOS / TJ-RJ)
    // -------------------------------------------------------------------------
    case 'apenado_oficio':
    case 'apenado_oficio_frequencia':
    case 'apenado_memorando':
    case 'apenado_despacho':
    case 'apenado_termo_compromisso':
    case 'apenado_telegrama': {
      const ap = ctx.apenado ?? apenadoExemplo();
      const numDoc = custom.numeroDocumento || '___';
      const seiRef = custom.seiNup || ap.seiNup || 'A informar';
      const doc = new jsPDF({ unit: 'mm', format: 'a4' });

      const mapaTitulos: Record<string, { titulo: string; sub: string; codigo: string; paragrafos: string[]; assinante: 'secretario' | 'diretor' | 'termo' }> = {
        apenado_oficio: {
          titulo: `Ofício nº ${numDoc}/${custom.anoDocumento} — DRH/SMA`,
          sub: `Ref.: Processo Judicial nº ${ap.processoJudicial} • SEI: ${seiRef}`,
          codigo: 'PSC • OFÍCIO TJ',
          paragrafos: [
            `Excelentíssimo(a) Sr.(a) Juiz(a) de Direito da ${ap.varaComarca || 'Vara Competente'},`,
            `Cumprimentando-o(a), informamos a Vossa Excelência a situação atual do cumprimento da pena de Prestação de Serviços à Comunidade referente ao(à) prestador(a) ${ap.nome.toUpperCase()}, CPF ${ap.cpfMascarado}, lotado(a) em ${ap.localLotacao || 'setor municipal'} (${ap.secretariaLotacao || 'PMRC'}):`,
            `• Data de início: ${formatarDataBR(ap.dataInicio)}   |   Previsão de término: ${formatarDataBR(ap.dataFinalPrevista)}\n• Carga horária cumprida: ${ap.horasCumpridasTotal}h de ${ap.cargaHorariaTotalPena}h fixadas\n• Situação cadastral: ${ap.status.toUpperCase()}`,
            'Permanecemos à inteira disposição desse r. Juízo para quaisquer esclarecimentos adicionais. Respeitosamente,',
          ],
          assinante: 'secretario',
        },
        apenado_oficio_frequencia: {
          titulo: `Ofício de Remessa de Frequência nº ${numDoc}/${custom.anoDocumento}`,
          sub: `Processo Judicial nº ${ap.processoJudicial} • ${ap.varaComarca || 'TJ-RJ'}`,
          codigo: 'PSC • FREQUÊNCIA',
          paragrafos: [
            `Excelentíssimo(a) Sr.(a) Juiz(a) de Direito da ${ap.varaComarca || 'Vara Competente'},`,
            `Encaminhamos a esse r. Juízo a(s) folha(s) de frequência devidamente assinadas do(a) prestador(a) de serviços à comunidade ${ap.nome.toUpperCase()}, CPF ${ap.cpfMascarado}, lotado(a) em ${ap.localLotacao || 'setor municipal'} (${ap.secretariaLotacao || 'PMRC'}), totalizando até a presente data ${ap.horasCumpridasTotal} horas cumpridas de um total de ${ap.cargaHorariaTotalPena} horas determinadas.`,
            'Sem mais para o momento, renovamos protestos de elevada estima e consideração.',
          ],
          assinante: 'diretor',
        },
        apenado_memorando: {
          titulo: `Memorando nº ${numDoc}/${custom.anoDocumento} — DRH/SMA`,
          sub: `Encaminhamento para Prestação de Serviços à Comunidade • SEI: ${seiRef}`,
          codigo: 'PSC • MEMORANDO',
          paragrafos: [
            `Para: ${ap.secretariaLotacao || 'Secretaria Municipal'} — ${ap.localLotacao || 'Setor'} (A/C ${ap.responsavelLocal || 'Chefia do Setor'})`,
            `Encaminhamos o(a) Sr.(a) ${ap.nome.toUpperCase()}, CPF ${ap.cpfMascarado}, para cumprimento de Prestação de Serviços à Comunidade conforme determinação judicial nos autos do Processo nº ${ap.processoJudicial} (${ap.varaComarca || 'TJ-RJ'}), com carga horária total de ${ap.cargaHorariaTotalPena} horas, início em ${formatarDataBR(ap.dataInicio)} e término previsto em ${formatarDataBR(ap.dataFinalPrevista)}.`,
            'Solicitamos o preenchimento rigoroso da Folha de Frequência mensal e sua devolução à Divisão de Recursos Humanos até o 2º dia útil do mês subsequente para remessa formal ao Tribunal de Justiça.',
          ],
          assinante: 'diretor',
        },
        apenado_despacho: {
          titulo: 'Despacho Administrativo — Serviços Comunitários',
          sub: `Processo Judicial nº ${ap.processoJudicial} • SEI: ${seiRef}`,
          codigo: 'PSC • DESPACHO',
          paragrafos: [
            `Em atenção ao expediente recebido do Tribunal de Justiça do Estado do Rio de Janeiro (${ap.varaComarca || 'Vara Competente'}), foi realizada pesquisa nos registros funcionais e controle de frequência referentes ao(à) prestador(a) de serviços à comunidade ${ap.nome.toUpperCase()}, CPF ${ap.cpfMascarado}, lotado(a) em ${ap.localLotacao || 'setor municipal'} (${ap.secretariaLotacao || 'PMRC'}).`,
            `Cumprimento apurado até a presente data: ${ap.horasCumpridasTotal}h de ${ap.cargaHorariaTotalPena}h determinadas (início em ${formatarDataBR(ap.dataInicio)}, término previsto em ${formatarDataBR(ap.dataFinalPrevista)}).`,
            'Encaminhe-se o presente expediente para ciência e demais providências cabíveis.',
          ],
          assinante: 'diretor',
        },
        apenado_termo_compromisso: {
          titulo: 'Termo de Compromisso — Prestação de Serviços à Comunidade',
          sub: `Processo Judicial nº ${ap.processoJudicial} • ${ap.varaComarca || 'TJ-RJ'}`,
          codigo: 'PSC • TERMO',
          paragrafos: [
            `Eu, ${ap.nome.toUpperCase()}, inscrito(a) no CPF sob o nº ${formatarCPF(ap.cpf)}, residente em ${ap.endereco || 'Rio Claro/RJ'}, assumo perante a Prefeitura Municipal de Rio Claro/RJ o compromisso formal de cumprir a medida judicial de Prestação de Serviços à Comunidade determinada nos autos do Processo nº ${ap.processoJudicial} (${ap.varaComarca || 'TJ-RJ'}), no local ${ap.localLotacao || 'designado'} (${ap.secretariaLotacao || 'PMRC'}), com carga horária total de ${ap.cargaHorariaTotalPena} horas, a partir de ${formatarDataBR(ap.dataInicio)}.`,
            'Declaro estar plenamente ciente de que a assiduidade, pontualidade e disciplina serão reportadas mensalmente ao Juízo competente, podendo o descumprimento injustificado ensejar a comunicação imediata ao Tribunal de Justiça e revogação do benefício.',
          ],
          assinante: 'termo',
        },
        apenado_telegrama: {
          titulo: 'Notificação / Telegrama de Comparecimento (PSC)',
          sub: `Processo Judicial nº ${ap.processoJudicial} • ${ap.varaComarca || 'TJ-RJ'}`,
          codigo: 'PSC • NOTIFICAÇÃO',
          paragrafos: [
            `Destinatário: ${ap.nome.toUpperCase()}\nEndereço: ${ap.endereco || 'Rio Claro/RJ'}   |   Telefone: ${ap.telefone || 'Não informado'}`,
            `Comunicamos a V. S.ª que deverá comparecer com urgência à Divisão de Recursos Humanos da Prefeitura Municipal de Rio Claro/RJ (Av. João Batista Portugal, nº 230 — Centro), munido(a) de documento oficial com foto e CPF, para tratar de assunto de seu interesse referente ao cumprimento de Prestação de Serviços à Comunidade (Processo nº ${ap.processoJudicial} — ${ap.varaComarca || 'TJ-RJ'}).`,
            'O não comparecimento no prazo de 05 (cinco) dias úteis será comunicado imediatamente ao Juízo competente.',
          ],
          assinante: 'diretor',
        },
      };

      const spec = mapaTitulos[formId];
      let y = await desenharCabecalhoInstitucional(doc, {
        titulo: spec.titulo,
        subtitulo: spec.sub,
        etiquetaCodigo: spec.codigo,
        configs,
      });

      y = desenharParagrafosJustificados(doc, y + 4, spec.paragrafos, { recuo: true, fontSize: 10.2, lineHeight: 5.7, gap: 4.5 });
      y += 10;

      if (spec.assinante === 'termo') {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        doc.text(formatarDataExtensoPTBR(dataIso, 'Rio Claro, RJ'), 105, y, { align: 'center' });
        const sY = y + 18;
        doc.line(20, sY, 95, sY);
        doc.line(115, sY, 190, sY);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.text(ap.nome.toUpperCase(), 57.5, sY + 4.5, { align: 'center' });
        doc.text(custom.chefeRhNome, 152.5, sY + 4.5, { align: 'center' });
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.8);
        doc.text(`CPF: ${formatarCPF(ap.cpf)}`, 57.5, sY + 8.5, { align: 'center' });
        doc.text(custom.chefeRhCargo, 152.5, sY + 8.5, { align: 'center' });
      } else if (spec.assinante === 'secretario') {
        desenharDataEAssinaturaAutoridade(
          doc,
          y,
          custom.secretarioAdmNome,
          custom.secretarioAdmCargo,
          undefined,
          dataIso
        );
      } else {
        desenharDataEAssinaturaAutoridade(
          doc,
          y,
          custom.chefeRhNome,
          custom.chefeRhCargo,
          configs?.assinantes_oficiais?.assinanteDiretorMatricula,
          dataIso
        );
      }

      aplicarRodapeInstitucional(doc, dataIso, `${spec.titulo} — ${ap.nome}`);

      return {
        blob: doc.output('blob'),
        nomeArquivo: `${sanitizarNomeArquivo(formId)}_${sanitizarNomeArquivo(ap.nome)}_${dataIso}.pdf`,
        titulo: spec.titulo,
        subtitulo: `${ap.nome} — Proc. ${ap.processoJudicial}`,
        textoSei: `${spec.titulo}\n${spec.sub}\n\n${spec.paragrafos.join('\n\n')}\n\n${formatarDataExtensoPTBR(dataIso, 'Rio Claro, RJ')}`,
        paginas: doc.getNumberOfPages(),
      };
    }

    default:
      return null;
  }
}
