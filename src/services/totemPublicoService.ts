import type { Candidato, CargoVaga, StatusCandidato, TipoConvocacao } from '../types/database.ts';
import { getSessionToken } from './gasApi.ts';
import { listarCandidatos, listarCargosVagas, registrarAuditoriaLGPD } from './rhRepository.ts';

// =============================================================================
// SERVIÇO DO TOTEM PÚBLICO DE CONCURSOS & PROCESSOS SELETIVOS (SGRH-PMRC)
// Blindagem LGPD estrita: trafega exclusivamente dados públicos de transparência
// =============================================================================

export type GrupoSituacaoTotem = 'aguardando' | 'convocado' | 'empossado' | 'desistente';

export interface TotemCandidatoPublico {
  id: string;
  editalCodigo: string;
  cargoNome: string;
  nome: string;
  inscricao?: string;
  cpfParcial?: string; // Somente 3 dígitos centrais (***.XXX.***-**) se habilitado
  posicaoAmpla?: number;
  posicaoCotaRacial?: number;
  posicaoPcd?: number;
  notaFinal?: number;
  status: StatusCandidato;
  statusLabel: string;
  grupoSituacao: GrupoSituacaoTotem;
  convocado: boolean;
  tipoConvocacao: TipoConvocacao;
  numeracaoConvocacao?: string;
  eventoComparecimento?: string;
  secretariaDestino?: string;
  portariaNomeacaoNumero?: string;
  portariaNomeacaoData?: string;
  desistenciaDecretoNumero?: string;
  desistenciaDecretoData?: string;
  desistenciaDecretoDiarioOficial?: string;
  filaFrenteAmpla?: number;
  filaFrenteCota?: number;
  filaFrentePcd?: number;
}

export interface TotemCargoResumo {
  cargoNome: string;
  vagasPrevistas: number;
  vagasOcupadasCadastro: number;
  totalAprovados: number;
  totalEmpossados: number;
  totalConvocadosAndamento: number;
  totalDesistentes: number;
  totalAguardando: number;
  ultimoChamadoAmpla: number;
  ultimoChamadoCota: number;
  ultimoChamadoPcd: number;
  saldoVagasEstimado: number;
  nivelEscolaridade?: string;
  regime?: string;
}

export interface TotemEditalResumo {
  editalCodigo: string;
  tipoLabel: 'Concurso Público' | 'Processo Seletivo';
  totalCargos: number;
  totalAprovados: number;
  totalVagasPrevistas: number;
  totalEmpossados: number;
  totalConvocadosAndamento: number;
  totalDesistentes: number;
  totalAguardando: number;
  cargos: TotemCargoResumo[];
}

export interface TotemConfigPublica {
  tituloOrgao: string;
  subtituloPainel: string;
  orientacaoAtendimento: string;
  exibirCpfParcial: boolean;
  tempoInatividadeSeg: number;
  editaisOcultos: string[];
}

export interface TotemPublicoSnapshot {
  versao: string;
  atualizadoEm: string;
  publicadoPor?: string;
  origem: 'servidor' | 'planilha_live';
  config: TotemConfigPublica;
  resumoGeral: {
    totalEditais: number;
    totalCargos: number;
    totalAprovados: number;
    totalVagasPrevistas: number;
    totalEmpossados: number;
    totalConvocadosAndamento: number;
    totalDesistentes: number;
    totalAguardando: number;
  };
  editais: TotemEditalResumo[];
  candidatos: TotemCandidatoPublico[];
}

export const TOTEM_CONFIG_PADRAO: TotemConfigPublica = {
  tituloOrgao: 'Prefeitura Municipal de Rio Claro — RJ',
  subtituloPainel: 'Consulta Pública de Concursos e Processos Seletivos',
  orientacaoAtendimento:
    'Dúvidas sobre documentação ou prazos de comparecimento? Procure o Departamento de Recursos Humanos (DRH) — Av. João Batista Portugal, nº 230, Centro.',
  exibirCpfParcial: true,
  tempoInatividadeSeg: 90,
  editaisOcultos: [],
};

const STORAGE_TOTEM_CONFIG_KEY = 'sgrh_totem_config_local_v1';

const STATUS_PUBLICO_LABELS: Record<StatusCandidato, string> = {
  habilitado: 'Aguardando Convocação',
  convocado: 'Convocado',
  compareceu: 'Compareceu ao DRH',
  nao_compareceu: 'Não Compareceu',
  desistente: 'Desistente',
  documentacao_pendente: 'Documentação em Análise',
  apto_posse: 'Apto para Posse',
  empossado: 'Empossado / Contratado',
  reclassificado: 'Reclassificado (Final de Fila)',
  eliminado: 'Eliminado / Fora da Fila',
};

export function lerConfigTotemLocal(): TotemConfigPublica {
  if (typeof window === 'undefined') return { ...TOTEM_CONFIG_PADRAO };
  try {
    const raw = window.localStorage.getItem(STORAGE_TOTEM_CONFIG_KEY);
    if (!raw) return { ...TOTEM_CONFIG_PADRAO };
    const parsed = JSON.parse(raw) as Partial<TotemConfigPublica>;
    return {
      tituloOrgao: parsed.tituloOrgao?.trim() || TOTEM_CONFIG_PADRAO.tituloOrgao,
      subtituloPainel: parsed.subtituloPainel?.trim() || TOTEM_CONFIG_PADRAO.subtituloPainel,
      orientacaoAtendimento:
        parsed.orientacaoAtendimento?.trim() || TOTEM_CONFIG_PADRAO.orientacaoAtendimento,
      exibirCpfParcial:
        typeof parsed.exibirCpfParcial === 'boolean'
          ? parsed.exibirCpfParcial
          : TOTEM_CONFIG_PADRAO.exibirCpfParcial,
      tempoInatividadeSeg:
        typeof parsed.tempoInatividadeSeg === 'number' &&
        parsed.tempoInatividadeSeg >= 30 &&
        parsed.tempoInatividadeSeg <= 300
          ? Math.round(parsed.tempoInatividadeSeg)
          : TOTEM_CONFIG_PADRAO.tempoInatividadeSeg,
      editaisOcultos: Array.isArray(parsed.editaisOcultos)
        ? parsed.editaisOcultos.filter((x): x is string => typeof x === 'string')
        : [],
    };
  } catch {
    return { ...TOTEM_CONFIG_PADRAO };
  }
}

export function salvarConfigTotemLocal(cfg: TotemConfigPublica): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_TOTEM_CONFIG_KEY, JSON.stringify(cfg));
  } catch {
    // ignora quota
  }
}

export function normalizarChaveTexto(texto: string): string {
  return (texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function mascararCpfUltraSeguro(cpfOuMascarado?: string): string | undefined {
  const digits = (cpfOuMascarado || '').replace(/\D/g, '');
  if (digits.length === 11) {
    return `***.${digits.slice(3, 6)}.***-**`;
  }
  const match = (cpfOuMascarado || '').match(/(\d{3})\.(\d{3})/);
  if (match) {
    return `***.${match[1]}.***-**`;
  }
  return undefined;
}

export function inferirTipoEdital(editalCodigo: string): 'Concurso Público' | 'Processo Seletivo' {
  const norm = normalizarChaveTexto(editalCodigo);
  if (
    norm.includes('pss') ||
    norm.includes('processo seletivo') ||
    norm.includes('seletivo') ||
    /\bps\b/.test(norm) ||
    norm.startsWith('ps ') ||
    norm.startsWith('ps-') ||
    norm.startsWith('ps/')
  ) {
    return 'Processo Seletivo';
  }
  return 'Concurso Público';
}

export function classificarGrupoTotem(c: Pick<Candidato, 'status' | 'convocado' | 'naoCompareceu'>): GrupoSituacaoTotem {
  if (c.status === 'empossado') return 'empossado';
  if (
    c.status === 'desistente' ||
    c.status === 'nao_compareceu' ||
    c.status === 'eliminado' ||
    c.naoCompareceu
  ) {
    return 'desistente';
  }
  if (
    c.convocado ||
    c.status === 'convocado' ||
    c.status === 'compareceu' ||
    c.status === 'documentacao_pendente' ||
    c.status === 'apto_posse'
  ) {
    return 'convocado';
  }
  return 'aguardando';
}

function numPositivo(v: unknown): number | undefined {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : undefined;
}

/**
 * Monta o snapshot público sanitizado (LGPD) a partir dos registros do SGRH.
 * Remove rigorosamente CPF completo, RG, telefone, e-mail, endereço, CID, fotos e observações.
 */
export function construirSnapshotPublicoTotem(params: {
  candidatos: Candidato[];
  cargos: CargoVaga[];
  config?: Partial<TotemConfigPublica>;
  publicadoPor?: string;
}): TotemPublicoSnapshot {
  const cfg: TotemConfigPublica = {
    ...TOTEM_CONFIG_PADRAO,
    ...(params.config || {}),
    editaisOcultos: Array.isArray(params.config?.editaisOcultos)
      ? params.config.editaisOcultos
      : [],
  };

  const ocultosSet = new Set(cfg.editaisOcultos.map((e) => normalizarChaveTexto(e)));

  // Mapa de cargos cadastrados por nome normalizado e id
  const cargoById = new Map<string, CargoVaga>();
  const cargoByNorm = new Map<string, CargoVaga>();
  for (const cg of params.cargos) {
    if (cg.id) cargoById.set(cg.id, cg);
    if (cg.nome) cargoByNorm.set(normalizarChaveTexto(cg.nome), cg);
  }

  // Filtra editais ocultos e sanitiza estritamente cada candidato
  const candidatosPublicos: TotemCandidatoPublico[] = [];
  const porEditalCargo = new Map<string, TotemCandidatoPublico[]>();

  for (const c of params.candidatos) {
    const edital = (c.editalCodigo || '').trim();
    const cargo = (c.cargoNome || '').trim();
    const nome = (c.nome || '').trim();
    if (!edital || !cargo || !nome) continue;
    if (ocultosSet.has(normalizarChaveTexto(edital))) continue;

    const grupoSituacao = classificarGrupoTotem(c);
    const item: TotemCandidatoPublico = {
      id: c.id || `${edital}_${cargo}_${nome}`.slice(0, 64),
      editalCodigo: edital,
      cargoNome: cargo,
      nome,
      inscricao: c.inscricao?.trim() || undefined,
      cpfParcial: cfg.exibirCpfParcial
        ? mascararCpfUltraSeguro(c.cpf || c.cpfMascarado)
        : undefined,
      posicaoAmpla: numPositivo(c.posicaoAmpla),
      posicaoCotaRacial: numPositivo(c.posicaoCotaRacial),
      posicaoPcd: numPositivo(c.posicaoPcd),
      notaFinal:
        typeof c.notaFinal === 'number' && Number.isFinite(c.notaFinal)
          ? Number(c.notaFinal.toFixed(2))
          : undefined,
      status: c.status || 'habilitado',
      statusLabel: STATUS_PUBLICO_LABELS[c.status || 'habilitado'] || 'Aguardando Convocação',
      grupoSituacao,
      convocado: Boolean(c.convocado || grupoSituacao === 'convocado' || grupoSituacao === 'empossado'),
      tipoConvocacao: c.tipoConvocacao || 'nao_convocado',
      numeracaoConvocacao: c.numeracaoConvocacao?.trim() || undefined,
      eventoComparecimento: c.eventoComparecimento?.trim() || undefined,
      secretariaDestino: c.secretariaDestino?.trim() || undefined,
      portariaNomeacaoNumero: c.portariaNomeacaoNumero?.trim() || undefined,
      portariaNomeacaoData: c.portariaNomeacaoData?.trim() || undefined,
      desistenciaDecretoNumero: c.desistenciaDecretoNumero?.trim() || undefined,
      desistenciaDecretoData: c.desistenciaDecretoData?.trim() || undefined,
      desistenciaDecretoDiarioOficial: c.desistenciaDecretoDiarioOficial?.trim() || undefined,
    };

    candidatosPublicos.push(item);
    const chaveEC = `${edital}|||${cargo}`;
    const lista = porEditalCargo.get(chaveEC) || [];
    lista.push(item);
    porEditalCargo.set(chaveEC, lista);
  }

  // Calcula quantos candidatos aguardam à frente de cada candidato por lista dentro de cada Edital+Cargo
  for (const lista of porEditalCargo.values()) {
    const aguardandoAmpla = lista
      .filter((x) => x.grupoSituacao === 'aguardando' && x.posicaoAmpla)
      .sort((a, b) => (a.posicaoAmpla || 999999) - (b.posicaoAmpla || 999999));
    const aguardandoCota = lista
      .filter((x) => x.grupoSituacao === 'aguardando' && x.posicaoCotaRacial)
      .sort((a, b) => (a.posicaoCotaRacial || 999999) - (b.posicaoCotaRacial || 999999));
    const aguardandoPcd = lista
      .filter((x) => x.grupoSituacao === 'aguardando' && x.posicaoPcd)
      .sort((a, b) => (a.posicaoPcd || 999999) - (b.posicaoPcd || 999999));

    aguardandoAmpla.forEach((cand, idx) => {
      cand.filaFrenteAmpla = idx;
    });
    aguardandoCota.forEach((cand, idx) => {
      cand.filaFrenteCota = idx;
    });
    aguardandoPcd.forEach((cand, idx) => {
      cand.filaFrentePcd = idx;
    });
  }

  // Agrupa por edital e cargo para construir o painel de vagas e último chamado
  const editaisMap = new Map<string, Map<string, TotemCandidatoPublico[]>>();
  for (const cand of candidatosPublicos) {
    let cargosDoEdital = editaisMap.get(cand.editalCodigo);
    if (!cargosDoEdital) {
      cargosDoEdital = new Map<string, TotemCandidatoPublico[]>();
      editaisMap.set(cand.editalCodigo, cargosDoEdital);
    }
    const list = cargosDoEdital.get(cand.cargoNome) || [];
    list.push(cand);
    cargosDoEdital.set(cand.cargoNome, list);
  }

  const editais: TotemEditalResumo[] = [];
  for (const [editalCodigo, cargosMap] of editaisMap.entries()) {
    const cargosResumo: TotemCargoResumo[] = [];

    for (const [cargoNome, lista] of cargosMap.entries()) {
      const refCargo =
        cargoByNorm.get(normalizarChaveTexto(cargoNome)) ||
        (() => {
          const cid = params.candidatos.find(
            (x) => x.editalCodigo === editalCodigo && x.cargoNome === cargoNome && x.cargoId
          )?.cargoId;
          return cid ? cargoById.get(cid) : undefined;
        })();

      let totalEmpossados = 0;
      let totalConvocadosAndamento = 0;
      let totalDesistentes = 0;
      let totalAguardando = 0;
      let ultimoChamadoAmpla = 0;
      let ultimoChamadoCota = 0;
      let ultimoChamadoPcd = 0;

      for (const item of lista) {
        if (item.grupoSituacao === 'empossado') totalEmpossados += 1;
        else if (item.grupoSituacao === 'convocado') totalConvocadosAndamento += 1;
        else if (item.grupoSituacao === 'desistente') totalDesistentes += 1;
        else totalAguardando += 1;

        const jaFoiChamado = item.convocado || item.grupoSituacao !== 'aguardando';
        if (jaFoiChamado) {
          if (item.posicaoAmpla && item.posicaoAmpla > ultimoChamadoAmpla) {
            ultimoChamadoAmpla = item.posicaoAmpla;
          }
          if (item.posicaoCotaRacial && item.posicaoCotaRacial > ultimoChamadoCota) {
            ultimoChamadoCota = item.posicaoCotaRacial;
          }
          if (item.posicaoPcd && item.posicaoPcd > ultimoChamadoPcd) {
            ultimoChamadoPcd = item.posicaoPcd;
          }
        }
      }

      const vagasPrevistas = Math.max(0, Number(refCargo?.totalVagas || 0));
      const vagasOcupadasCadastro = Math.max(0, Number(refCargo?.vagasOcupadas || 0));
      const saldoVagasEstimado =
        vagasPrevistas > 0
          ? Math.max(0, vagasPrevistas - Math.max(vagasOcupadasCadastro, totalEmpossados))
          : 0;

      cargosResumo.push({
        cargoNome,
        vagasPrevistas,
        vagasOcupadasCadastro,
        totalAprovados: lista.length,
        totalEmpossados,
        totalConvocadosAndamento,
        totalDesistentes,
        totalAguardando,
        ultimoChamadoAmpla,
        ultimoChamadoCota,
        ultimoChamadoPcd,
        saldoVagasEstimado,
        nivelEscolaridade: refCargo?.nivelEscolaridade,
        regime: refCargo?.regime,
      });
    }

    cargosResumo.sort((a, b) => a.cargoNome.localeCompare(b.cargoNome, 'pt-BR'));

    editais.push({
      editalCodigo,
      tipoLabel: inferirTipoEdital(editalCodigo),
      totalCargos: cargosResumo.length,
      totalAprovados: cargosResumo.reduce((acc, c) => acc + c.totalAprovados, 0),
      totalVagasPrevistas: cargosResumo.reduce((acc, c) => acc + c.vagasPrevistas, 0),
      totalEmpossados: cargosResumo.reduce((acc, c) => acc + c.totalEmpossados, 0),
      totalConvocadosAndamento: cargosResumo.reduce((acc, c) => acc + c.totalConvocadosAndamento, 0),
      totalDesistentes: cargosResumo.reduce((acc, c) => acc + c.totalDesistentes, 0),
      totalAguardando: cargosResumo.reduce((acc, c) => acc + c.totalAguardando, 0),
      cargos: cargosResumo,
    });
  }

  // Editais mais recentes primeiro (ordenação reversa natural)
  editais.sort((a, b) => b.editalCodigo.localeCompare(a.editalCodigo, 'pt-BR', { numeric: true }));

  // Ordena candidatos por edital, cargo e classificação
  candidatosPublicos.sort((a, b) => {
    const edCmp = a.editalCodigo.localeCompare(b.editalCodigo, 'pt-BR');
    if (edCmp !== 0) return edCmp;
    const cgCmp = a.cargoNome.localeCompare(b.cargoNome, 'pt-BR');
    if (cgCmp !== 0) return cgCmp;
    const posA = a.posicaoAmpla ?? a.posicaoCotaRacial ?? a.posicaoPcd ?? 999999;
    const posB = b.posicaoAmpla ?? b.posicaoCotaRacial ?? b.posicaoPcd ?? 999999;
    if (posA !== posB) return posA - posB;
    return a.nome.localeCompare(b.nome, 'pt-BR');
  });

  return {
    versao: '1.0',
    atualizadoEm: new Date().toISOString(),
    publicadoPor: params.publicadoPor,
    origem: 'servidor',
    config: cfg,
    resumoGeral: {
      totalEditais: editais.length,
      totalCargos: editais.reduce((acc, e) => acc + e.totalCargos, 0),
      totalAprovados: candidatosPublicos.length,
      totalVagasPrevistas: editais.reduce((acc, e) => acc + e.totalVagasPrevistas, 0),
      totalEmpossados: editais.reduce((acc, e) => acc + e.totalEmpossados, 0),
      totalConvocadosAndamento: editais.reduce((acc, e) => acc + e.totalConvocadosAndamento, 0),
      totalDesistentes: editais.reduce((acc, e) => acc + e.totalDesistentes, 0),
      totalAguardando: editais.reduce((acc, e) => acc + e.totalAguardando, 0),
    },
    editais,
    candidatos: candidatosPublicos,
  };
}

/**
 * Busca a base completa de concursos + cargos e publica o espelho LGPD no servidor
 * para consulta imediata na rota pública /totem.
 */
export async function publicarTotemConcursosNoServidor(params: {
  config: TotemConfigPublica;
  nomeOperador: string;
}): Promise<{
  ok: boolean;
  atualizadoEm: string;
  totalEditais: number;
  totalCandidatos: number;
}> {
  const token = getSessionToken();
  if (!token) {
    throw new Error('Sessão expirada. Faça login novamente para publicar no Totem Público.');
  }

  salvarConfigTotemLocal(params.config);

  const [candidatos, cargos] = await Promise.all([
    listarCandidatos(25000, true),
    listarCargosVagas(500, true),
  ]);

  const snapshot = construirSnapshotPublicoTotem({
    candidatos,
    cargos,
    config: params.config,
    publicadoPor: params.nomeOperador,
  });

  const resp = await fetch('/api/totem/publicar', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ snapshot }),
  });

  const data = (await resp.json().catch(() => ({}))) as {
    success?: boolean;
    error?: string;
    atualizadoEm?: string;
    totalEditais?: number;
    totalCandidatos?: number;
  };

  if (!resp.ok || data.success === false) {
    throw new Error(data.error || `Falha ao publicar painel do totem (HTTP ${resp.status}).`);
  }

  void registrarAuditoriaLGPD({
    acao: 'atualizar',
    entidade: 'totem_publico_concursos',
    entidadeId: 'totem_v1',
    resumo: `Painel público do Totem atualizado (${snapshot.resumoGeral.totalEditais} editais, ${snapshot.resumoGeral.totalAprovados} candidatos sanitizados LGPD).`,
  }).catch(() => undefined);

  return {
    ok: true,
    atualizadoEm: data.atualizadoEm || snapshot.atualizadoEm,
    totalEditais: data.totalEditais ?? snapshot.resumoGeral.totalEditais,
    totalCandidatos: data.totalCandidatos ?? snapshot.resumoGeral.totalAprovados,
  };
}

/**
 * Busca somente-leitura (SEM autenticação) usada exclusivamente pela tela pública /totem.
 */
export async function buscarDadosPublicosTotem(): Promise<{
  publicado: boolean;
  snapshot: TotemPublicoSnapshot | null;
  erro?: string;
}> {
  try {
    const resp = await fetch('/api/public/totem-concursos', {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    const data = (await resp.json().catch(() => ({}))) as {
      success?: boolean;
      publicado?: boolean;
      snapshot?: TotemPublicoSnapshot | null;
      error?: string;
    };
    if (!resp.ok) {
      return {
        publicado: false,
        snapshot: null,
        erro: data.error || `Servidor respondeu HTTP ${resp.status}.`,
      };
    }
    return {
      publicado: Boolean(data.publicado && data.snapshot),
      snapshot: data.snapshot ?? null,
    };
  } catch {
    return {
      publicado: false,
      snapshot: null,
      erro: 'Não foi possível conectar ao servidor de consulta pública no momento.',
    };
  }
}

export function obterUrlPublicaTotem(): string {
  if (typeof window === 'undefined') return '/totem';
  return `${window.location.origin}/totem`;
}
