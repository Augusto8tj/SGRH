import * as XLSX from 'xlsx';
import { doc, writeBatch } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import type { Candidato } from '../types/database.ts';
import { baixarBlob } from './documentEngine.ts';
import { salvarCacheLocal } from './localDbCache.ts';
import {
  gerarIndiceConcursosDeLista,
  invalidateRepoCache,
  listarCandidatos,
  registrarAuditoriaLGPD,
  salvarIndiceConcursos,
} from './rhRepository.ts';

export type OrigemAnoCandidato = 'edital' | 'evento' | 'processo' | 'nao_identificado';

export interface DiagnosticoAnoCandidato {
  anoEdital: number | null;
  anoEvento: number | null;
  anoProcesso: number | null;
  anoEfetivo: number | null;
  origem: OrigemAnoCandidato;
  ehAnteriorAoCorte: boolean;
  ehInfiltradoNoEdital: boolean;
  motivoInfiltracao?: string;
}

export interface GrupoEditalHigienizacao {
  editalCodigo: string;
  anoEdital: number | null;
  total: number;
  aguardando: number;
  convocados: number;
  empossados: number;
  desistentesOuAusentes: number;
  ehAnteriorAoCorte: boolean;
  semAnoIdentificado: boolean;
  infiltradosCount: number;
  ids: string[];
  idsSemEmpossados: string[];
}

export interface RegistroInfiltradoHigienizacao {
  candidato: Candidato;
  diagnostico: DiagnosticoAnoCandidato;
}

export interface DiagnosticoHigienizacaoBanco {
  anoCorte: number;
  totalCandidatos: number;
  candidatos: Candidato[];
  gruposPorEdital: GrupoEditalHigienizacao[];
  editaisAnterioresCount: number;
  registrosAnterioresCount: number;
  registrosSemAnoCount: number;
  infiltradosEmEditaisRecentes: RegistroInfiltradoHigienizacao[];
  analisadoEm: string;
}

export interface ResultadoExclusaoHigienizacao {
  excluidos: number;
  restantes: number;
  editaisAfetados: number;
}

const CANDIDATOS_FULL_IDB_KEY = 'candidatos_full_v1';

/**
 * Extrai o ano (4 dígitos entre 1990 e 2099) de um código de edital/concurso.
 * Exemplos: "01/2014" -> 2014, "CONCURSO PÚBLICO - 01/2023" -> 2023, "PSS 2018" -> 2018.
 */
export function extrairAnoDeTexto(texto?: string | null): number | null {
  if (!texto) return null;
  const limpo = String(texto).trim();
  if (!limpo) return null;

  // 1. Prioriza formato clássico de edital/processo/data BR: "/2014", "/2023", "- 2018"
  const barras = Array.from(limpo.matchAll(/(?:\/|-|\s|^)(199\d|20[0-4]\d)(?!\d)/g))
    .map((m) => Number(m[1]))
    .filter((y) => y >= 1990 && y <= 2049);

  if (barras.length > 0) {
    // Em códigos como "01/2014 - retificação 2015", o primeiro ano após "/" costuma ser o ano do edital
    return barras[0];
  }

  // 2. Fallback: qualquer ano isolado de 4 dígitos
  const isolado = limpo.match(/\b(199\d|20[0-4]\d)\b/);
  if (isolado) {
    return Number(isolado[1]);
  }
  return null;
}

/**
 * Extrai ano de uma data/evento de comparecimento (dd/mm/yyyy ou yyyy-mm-dd).
 */
export function extrairAnoDeEvento(evento?: string | null): number | null {
  if (!evento) return null;
  const limpo = String(evento).trim();
  if (!limpo) return null;

  const br = limpo.match(/\b\d{1,2}\/\d{1,2}\/(199\d|20[0-4]\d)\b/);
  if (br) return Number(br[1]);

  const iso = limpo.match(/\b(199\d|20[0-4]\d)-\d{2}-\d{2}\b/);
  if (iso) return Number(iso[1]);

  return extrairAnoDeTexto(limpo);
}

/**
 * Extrai ano de numeração de convocação ou processo (ex.: "12/2016", "PROC 045/2018").
 * Ignora números longos de NUP/SEI com 17+ dígitos que contenham sequências acidentais.
 */
export function extrairAnoDeProcessoOuNumeracao(
  numeracao?: string | null,
  processo?: string | null
): number | null {
  const deNum = numeracao ? extrairAnoDeTexto(numeracao) : null;
  if (deNum) return deNum;

  if (processo) {
    const m = String(processo).match(/(?:\/|-)(199\d|20[0-4]\d)(?!\d)/);
    if (m) return Number(m[1]);
  }
  return null;
}

/**
 * Diagnostica o ano real de um candidato (a partir do Edital, Evento de Comparecimento
 * e Processo/Numeração) e detecta se é anterior ao ano de corte ou se está "infiltrado"
 * em um edital mais recente (ex.: importado sob edital 2023 com evento de 2016).
 */
export function diagnosticarAnoCandidato(
  c: Pick<
    Candidato,
    'editalCodigo' | 'eventoComparecimento' | 'numeracaoConvocacao' | 'processoSolicitacao'
  >,
  anoCorte = 2019
): DiagnosticoAnoCandidato {
  const anoEdital = extrairAnoDeTexto(c.editalCodigo);
  const anoEvento = extrairAnoDeEvento(c.eventoComparecimento);
  const anoProcesso = extrairAnoDeProcessoOuNumeracao(
    c.numeracaoConvocacao,
    c.processoSolicitacao
  );

  let anoEfetivo: number | null = null;
  let origem: OrigemAnoCandidato = 'nao_identificado';

  if (anoEdital !== null) {
    anoEfetivo = anoEdital;
    origem = 'edital';
  } else if (anoEvento !== null) {
    anoEfetivo = anoEvento;
    origem = 'evento';
  } else if (anoProcesso !== null) {
    anoEfetivo = anoProcesso;
    origem = 'processo';
  }

  const ehAnteriorAoCorte = anoEfetivo !== null && anoEfetivo < anoCorte;

  // Detecta infiltrado: edital parece recente (>= anoCorte), mas evento ou numeração é claramente anterior ao ano do edital ou ao corte
  let ehInfiltradoNoEdital = false;
  let motivoInfiltracao: string | undefined;

  if (anoEdital !== null && anoEdital >= anoCorte) {
    if (anoEvento !== null && anoEvento < anoEdital && anoEvento < anoCorte) {
      ehInfiltradoNoEdital = true;
      motivoInfiltracao = `Evento de comparecimento em ${anoEvento} dentro do edital ${anoEdital}`;
    } else if (anoEvento !== null && anoEvento < anoEdital) {
      ehInfiltradoNoEdital = true;
      motivoInfiltracao = `Comparecimento em ${anoEvento}, anterior ao próprio edital (${anoEdital})`;
    } else if (anoProcesso !== null && anoProcesso < anoEdital && anoProcesso < anoCorte) {
      ehInfiltradoNoEdital = true;
      motivoInfiltracao = `Convocação/processo de ${anoProcesso} dentro do edital ${anoEdital}`;
    }
  } else if (anoEdital === null && (anoEvento !== null || anoProcesso !== null)) {
    const anoPista = anoEvento ?? anoProcesso;
    if (anoPista !== null && anoPista < anoCorte) {
      motivoInfiltracao = `Edital sem ano, com histórico de ${anoPista}`;
    }
  }

  return {
    anoEdital,
    anoEvento,
    anoProcesso,
    anoEfetivo,
    origem,
    ehAnteriorAoCorte,
    ehInfiltradoNoEdital,
    motivoInfiltracao,
  };
}

/**
 * Validação rigorosa usada na tela de Convocações:
 * Verifica se o candidato pertence legitimamente ao edital/pleito escolhido
 * e não contém dados de concursos anteriores ao corte ou anteriores ao próprio edital.
 */
export function validarCandidatoNoPleitoEstrito(params: {
  candidato: Candidato;
  editalSelecionado: string;
  anoCorte: number;
  exigirAnoCorte: boolean;
  modoEstrito: boolean;
}): { aceito: boolean; motivo?: string } {
  const { candidato, editalSelecionado, anoCorte, exigirAnoCorte, modoEstrito } = params;
  const edAlvo = editalSelecionado.trim();
  const edCand = (candidato.editalCodigo || 'Sem Edital').trim();

  if (edAlvo && edCand !== edAlvo) {
    return {
      aceito: false,
      motivo: `Pertence a outro edital (${edCand})`,
    };
  }

  const diag = diagnosticarAnoCandidato(candidato, anoCorte);

  if (exigirAnoCorte && diag.ehAnteriorAoCorte) {
    return {
      aceito: false,
      motivo: `Registro anterior a ${anoCorte} (ano detectado: ${diag.anoEfetivo})`,
    };
  }

  if (modoEstrito) {
    if (diag.ehInfiltradoNoEdital) {
      return {
        aceito: false,
        motivo: diag.motivoInfiltracao || 'Data de convocação incompatível com o edital',
      };
    }

    const anoEditalAlvo = extrairAnoDeTexto(edAlvo);
    if (anoEditalAlvo !== null) {
      if (diag.anoEvento !== null && diag.anoEvento < anoEditalAlvo) {
        return {
          aceito: false,
          motivo: `Data de comparecimento (${diag.anoEvento}) anterior ao ano do edital (${anoEditalAlvo})`,
        };
      }
      if (diag.anoProcesso !== null && diag.anoProcesso < anoEditalAlvo - 1) {
        return {
          aceito: false,
          motivo: `Processo/convocação (${diag.anoProcesso}) anterior ao edital (${anoEditalAlvo})`,
        };
      }
    }
  }

  return { aceito: true };
}

/**
 * Executa o diagnóstico completo da base de candidatos para higienização.
 * Reaproveita cache local IndexedDB quando sincronizado (0 leituras extras)
 * ou recarrega paginado por documentId() quando forceRefresh=true.
 */
export async function diagnosticarHigienizacaoCandidatos(
  anoCorte = 2019,
  forceRefresh = false
): Promise<DiagnosticoHigienizacaoBanco> {
  const candidatos = await listarCandidatos(15000, forceRefresh);

  const gruposMap = new Map<
    string,
    {
      editalCodigo: string;
      anoEdital: number | null;
      total: number;
      aguardando: number;
      convocados: number;
      empossados: number;
      desistentesOuAusentes: number;
      infiltradosCount: number;
      ids: string[];
      idsSemEmpossados: string[];
    }
  >();

  const infiltradosEmEditaisRecentes: RegistroInfiltradoHigienizacao[] = [];
  let registrosAnterioresCount = 0;
  let registrosSemAnoCount = 0;

  for (const c of candidatos) {
    const editalCodigo = (c.editalCodigo || 'Sem edital informado').trim();
    const diag = diagnosticarAnoCandidato(c, anoCorte);

    if (diag.ehAnteriorAoCorte) registrosAnterioresCount += 1;
    if (diag.anoEfetivo === null) registrosSemAnoCount += 1;
    if (diag.ehInfiltradoNoEdital) {
      infiltradosEmEditaisRecentes.push({ candidato: c, diagnostico: diag });
    }

    let grupo = gruposMap.get(editalCodigo);
    if (!grupo) {
      grupo = {
        editalCodigo,
        anoEdital: diag.anoEdital,
        total: 0,
        aguardando: 0,
        convocados: 0,
        empossados: 0,
        desistentesOuAusentes: 0,
        infiltradosCount: 0,
        ids: [],
        idsSemEmpossados: [],
      };
      gruposMap.set(editalCodigo, grupo);
    }

    grupo.total += 1;
    if (c.id) {
      grupo.ids.push(c.id);
      if (c.status !== 'empossado') {
        grupo.idsSemEmpossados.push(c.id);
      }
    }
    if (diag.ehInfiltradoNoEdital) {
      grupo.infiltradosCount += 1;
    }

    const ehEmpossado = c.status === 'empossado';
    const ehDesistente =
      c.status === 'desistente' ||
      c.status === 'nao_compareceu' ||
      c.status === 'eliminado' ||
      Boolean(c.naoCompareceu);
    const ehConvocado =
      !ehEmpossado &&
      !ehDesistente &&
      (Boolean(c.convocado) ||
        c.status === 'convocado' ||
        c.status === 'compareceu' ||
        c.status === 'documentacao_pendente' ||
        c.status === 'apto_posse');

    if (ehEmpossado) grupo.empossados += 1;
    else if (ehDesistente) grupo.desistentesOuAusentes += 1;
    else if (ehConvocado) grupo.convocados += 1;
    else grupo.aguardando += 1;
  }

  const gruposPorEdital: GrupoEditalHigienizacao[] = Array.from(gruposMap.values())
    .map((g) => ({
      ...g,
      ehAnteriorAoCorte: g.anoEdital !== null && g.anoEdital < anoCorte,
      semAnoIdentificado: g.anoEdital === null,
    }))
    .sort((a, b) => {
      // Ordena primeiro os anteriores ao corte (mais antigos no topo), depois sem ano, depois vigentes
      if (a.ehAnteriorAoCorte !== b.ehAnteriorAoCorte) return a.ehAnteriorAoCorte ? -1 : 1;
      if (a.semAnoIdentificado !== b.semAnoIdentificado) return a.semAnoIdentificado ? -1 : 1;
      const anoA = a.anoEdital ?? 9999;
      const anoB = b.anoEdital ?? 9999;
      if (anoA !== anoB) return anoA - anoB;
      return a.editalCodigo.localeCompare(b.editalCodigo, 'pt-BR', { numeric: true });
    });

  const editaisAnterioresCount = gruposPorEdital.filter((g) => g.ehAnteriorAoCorte).length;

  return {
    anoCorte,
    totalCandidatos: candidatos.length,
    candidatos,
    gruposPorEdital,
    editaisAnterioresCount,
    registrosAnterioresCount,
    registrosSemAnoCount,
    infiltradosEmEditaisRecentes,
    analisadoEm: new Date().toISOString(),
  };
}

/**
 * Exclui em lotes atômicos (writeBatch de 400) os candidatos selecionados na higienização,
 * registra auditoria LGPD, atualiza o snapshot local do IndexedDB e reconstrói o índice remoto
 * (1 documento) para manter Dashboard, Concursos e Convocações imediatamente consistentes.
 */
export async function excluirCandidatosHigienizacao(params: {
  idsParaExcluir: string[];
  candidatosBaseAtual: Candidato[];
  resumoEditais: string;
  onProgress?: (mensagem: string, concluido: number, total: number) => void;
}): Promise<ResultadoExclusaoHigienizacao> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Usuário não autenticado. Faça login com sua conta Google institucional.');
  }

  const idsUnicos = Array.from(new Set(params.idsParaExcluir.filter(Boolean)));
  if (idsUnicos.length === 0) {
    return { excluidos: 0, restantes: params.candidatosBaseAtual.length, editaisAfetados: 0 };
  }

  const CHUNK_SIZE = 400;
  let concluidos = 0;

  try {
    for (let i = 0; i < idsUnicos.length; i += CHUNK_SIZE) {
      const slice = idsUnicos.slice(i, i + CHUNK_SIZE);
      const loteNum = Math.floor(i / CHUNK_SIZE) + 1;
      const totalLotes = Math.ceil(idsUnicos.length / CHUNK_SIZE);

      params.onProgress?.(
        `Excluindo lote ${loteNum} de ${totalLotes} (${concluidos}/${idsUnicos.length} registros)...`,
        concluidos,
        idsUnicos.length
      );

      const batch = writeBatch(db);
      for (const id of slice) {
        batch.delete(doc(db, 'candidatos', id));
      }
      await batch.commit();
      concluidos += slice.length;
    }

    params.onProgress?.(
      'Atualizando índice de concursos e cache local...',
      idsUnicos.length,
      idsUnicos.length
    );

    const setExcluidos = new Set(idsUnicos);
    const editaisAfetadosSet = new Set<string>();
    const restantes: Candidato[] = [];

    for (const c of params.candidatosBaseAtual) {
      if (c.id && setExcluidos.has(c.id)) {
        editaisAfetadosSet.add((c.editalCodigo || 'Sem edital').trim());
      } else {
        restantes.push(c);
      }
    }

    // Limpa caches em memória/IndexedDB e grava imediatamente o snapshot limpo + novo índice remoto
    invalidateRepoCache(
      'candidatos',
      'candidatos_cargo',
      'candidatos_convocados',
      'dashboard_counts',
      'indice_concursos_v1'
    );

    const novaVersao = `v_${Date.now().toString(36)}`;
    const novoIndice = gerarIndiceConcursosDeLista(restantes, novaVersao);
    await salvarIndiceConcursos(novoIndice);
    await salvarCacheLocal(CANDIDATOS_FULL_IDB_KEY, restantes, novaVersao);

    await registrarAuditoriaLGPD({
      acao: 'excluir',
      entidade: 'candidatos',
      resumo: `Higienização do banco: ${idsUnicos.length} candidato(s) removido(s) (${params.resumoEditais})`.slice(
        0,
        500
      ),
    });

    return {
      excluidos: idsUnicos.length,
      restantes: restantes.length,
      editaisAfetados: editaisAfetadosSet.size,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'candidatos');
  }
}

/**
 * Gera e baixa backup em Excel (.xlsx) dos candidatos selecionados antes da exclusão.
 */
export function baixarBackupCandidatosXlsx(candidatos: Candidato[], anoCorte: number): void {
  const linhas = candidatos.map((c) => ({
    ID: c.id || '',
    Edital: c.editalCodigo || '',
    Cargo: c.cargoNome || '',
    Nome: c.nome || '',
    CPF: c.cpf || '',
    Inscricao: c.inscricao || '',
    PosicaoAmpla: c.posicaoAmpla ?? '',
    PosicaoCotaRacial: c.posicaoCotaRacial ?? '',
    PosicaoPcd: c.posicaoPcd ?? '',
    NotaFinal: c.notaFinal ?? '',
    Status: c.status || '',
    Convocado: c.convocado ? 'Sim' : 'Não',
    Compareceu: c.compareceu ? 'Sim' : 'Não',
    NaoCompareceu: c.naoCompareceu ? 'Sim' : 'Não',
    DocumentacaoOk: c.documentacaoOk ? 'Sim' : 'Não',
    SecretariaDestino: c.secretariaDestino || '',
    ProcessoSolicitacao: c.processoSolicitacao || '',
    SEI: c.seiNup || '',
    NumeracaoConvocacao: c.numeracaoConvocacao || '',
    EventoComparecimento: c.eventoComparecimento || '',
    Telefone: c.telefone || '',
    Email: c.email || '',
    Endereco: c.endereco || '',
    Observacoes: c.observacoes || '',
  }));

  const ws = XLSX.utils.json_to_sheet(linhas);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Backup_Higienizacao');
  const buf = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([buf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const dataStamp = new Date().toISOString().slice(0, 10);
  baixarBlob(blob, `backup_candidatos_higienizacao_pre_${anoCorte}_${dataStamp}.xlsx`);
}
