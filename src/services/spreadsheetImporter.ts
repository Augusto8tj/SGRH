import * as XLSX from 'xlsx';
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import {
  calcularDataFinalPena,
  hojeISO,
  limparDocumento,
  mascararCPF,
  validarCPF,
} from './domainRules.ts';
import { gerarIdSeguro, registrarAuditoriaLGPD } from './rhRepository.ts';

export type DestinoImportacao = 'candidatos' | 'cargos_vagas' | 'estagiarios' | 'apenados';

export interface LinhaValidadaImportacao {
  linha: number;
  valido: boolean;
  erro?: string;
  dadosMapeados: Record<string, unknown>;
}

export interface ResultadoPreviaImportacao {
  destino: DestinoImportacao;
  colunasDetectadas: string[];
  totalLinhas: number;
  validas: number;
  invalidas: number;
  linhas: LinhaValidadaImportacao[];
}

function normalizarChave(chave: string): string {
  return chave
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

function pegarCampo(rowNorm: Record<string, unknown>, aliases: string[]): string {
  for (const alias of aliases) {
    const val = rowNorm[alias];
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return String(val).trim();
    }
  }
  return '';
}

function pegarNumero(rowNorm: Record<string, unknown>, aliases: string[], padrao = 0): number {
  const raw = pegarCampo(rowNorm, aliases).replace(/\./g, '').replace(',', '.');
  const num = Number(raw);
  return Number.isFinite(num) ? num : padrao;
}

function normalizarDataISO(valor: string): string {
  if (!valor) return hojeISO();
  if (/^\d{4}-\d{2}-\d{2}$/.test(valor)) return valor;
  const br = valor.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (br) {
    return `${br[3]}-${br[2].padStart(2, '0')}-${br[1].padStart(2, '0')}`;
  }
  // Número serial do Excel
  const serial = Number(valor);
  if (Number.isFinite(serial) && serial > 20000 && serial < 70000) {
    const date = new Date(Math.round((serial - 25569) * 86400 * 1000));
    if (!Number.isNaN(date.getTime())) {
      return date.toISOString().slice(0, 10);
    }
  }
  return hojeISO();
}

export async function lerArquivoPlanilha(file: File): Promise<Record<string, unknown>[]> {
  const nome = file.name.toLowerCase();
  if (nome.endsWith('.json')) {
    const text = await file.text();
    const parsed = JSON.parse(text) as unknown;
    if (!Array.isArray(parsed)) {
      throw new Error('O arquivo JSON deve conter uma lista (array) de registros.');
    }
    return parsed.filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null);
  }

  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheet = workbook.SheetNames[0];
  if (!firstSheet) {
    throw new Error('A planilha selecionada não possui abas com dados.');
  }
  const sheet = workbook.Sheets[firstSheet];
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
}

export function validarPreviaImportacao(
  rows: Record<string, unknown>[],
  destino: DestinoImportacao,
  editalPadrao = 'CONCURSO PÚBLICO — PMRC'
): ResultadoPreviaImportacao {
  const colunasDetectadas = rows.length > 0 ? Object.keys(rows[0]) : [];
  const linhas: LinhaValidadaImportacao[] = [];

  rows.forEach((row, index) => {
    const norm: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(row)) {
      norm[normalizarChave(k)] = v;
    }

    if (destino === 'candidatos') {
      const nome = pegarCampo(norm, ['nome', 'candidato', 'nome_completo']);
      const cpfRaw = pegarCampo(norm, ['cpf', 'cpf_candidato', 'documento']);
      const cpf = limparDocumento(cpfRaw).padStart(11, '0');
      const cargoNome = pegarCampo(norm, ['cargo', 'cargo_nome', 'funcao']);
      const editalCodigo = pegarCampo(norm, ['edital', 'edital_codigo', 'concurso']) || editalPadrao;

      if (!nome || nome.length < 2) {
        linhas.push({ linha: index + 2, valido: false, erro: 'Nome ausente', dadosMapeados: {} });
        return;
      }
      if (!validarCPF(cpf)) {
        linhas.push({
          linha: index + 2,
          valido: false,
          erro: `CPF inválido (${cpfRaw || 'vazio'})`,
          dadosMapeados: { nome },
        });
        return;
      }
      if (!cargoNome) {
        linhas.push({ linha: index + 2, valido: false, erro: 'Cargo ausente', dadosMapeados: { nome } });
        return;
      }

      const posAmpla = pegarNumero(norm, ['posicao', 'posicao_ampla', 'classificacao', 'class'], 0);
      const posCota = pegarNumero(norm, ['class_cota_racial', 'posicao_cota_racial', 'cota_racial', 'cota'], 0);
      const posPcd = pegarNumero(norm, ['class_pcd', 'posicao_pcd', 'pcd'], 0);

      linhas.push({
        linha: index + 2,
        valido: true,
        dadosMapeados: {
          editalCodigo: editalCodigo.slice(0, 160),
          inscricao: pegarCampo(norm, ['inscricao', 'num_inscricao']).slice(0, 40) || undefined,
          nome: nome.slice(0, 180),
          cpf,
          cpfMascarado: mascararCPF(cpf),
          email: pegarCampo(norm, ['email', 'e_mail']).slice(0, 180) || undefined,
          telefone: pegarCampo(norm, ['telefone', 'celular', 'whatsapp', 'fone']).slice(0, 40) || undefined,
          cargoNome: cargoNome.slice(0, 180),
          posicaoAmpla: posAmpla > 0 ? Math.round(posAmpla) : undefined,
          posicaoCotaRacial: posCota > 0 ? Math.round(posCota) : undefined,
          posicaoPcd: posPcd > 0 ? Math.round(posPcd) : undefined,
          notaFinal: pegarNumero(norm, ['nota', 'nota_final', 'pontuacao'], 0) || undefined,
          status: 'habilitado',
          convocado: false,
          compareceu: false,
          naoCompareceu: false,
          documentacaoOk: false,
          tipoConvocacao: 'nao_convocado',
        },
      });
      return;
    }

    if (destino === 'cargos_vagas') {
      const nome = pegarCampo(norm, ['cargo', 'nome', 'cargo_nome', 'denominacao']);
      const codigo = pegarCampo(norm, ['codigo', 'cod', 'lei']) || `CG-${index + 1}`;
      const totalVagas = Math.max(0, Math.round(pegarNumero(norm, ['total', 'total_vagas', 'vagas'], 0)));
      const vagasOcupadas = Math.max(0, Math.round(pegarNumero(norm, ['ocupados', 'vagas_ocupadas', 'ocupadas'], 0)));

      if (!nome || nome.length < 2) {
        linhas.push({ linha: index + 2, valido: false, erro: 'Nome do cargo ausente', dadosMapeados: {} });
        return;
      }

      linhas.push({
        linha: index + 2,
        valido: true,
        dadosMapeados: {
          codigo: codigo.slice(0, 40),
          nome: nome.slice(0, 180),
          totalVagas,
          vagasOcupadas,
          nivelEscolaridade: pegarCampo(norm, ['escolaridade', 'nivel', 'nivel_escolaridade']).slice(0, 80) || undefined,
          regime: 'estatutario',
          ativo: true,
        },
      });
      return;
    }

    if (destino === 'estagiarios') {
      const nome = pegarCampo(norm, ['nome', 'estagiario', 'nome_completo']);
      const cpfRaw = pegarCampo(norm, ['cpf', 'cpf_estagiario']);
      const cpf = limparDocumento(cpfRaw).padStart(11, '0');
      const secretaria = pegarCampo(norm, ['secretaria', 'lotacao', 'orgao']) || 'Administração';

      if (!nome || !validarCPF(cpf)) {
        linhas.push({
          linha: index + 2,
          valido: false,
          erro: !nome ? 'Nome ausente' : `CPF inválido (${cpfRaw || 'vazio'})`,
          dadosMapeados: { nome },
        });
        return;
      }

      linhas.push({
        linha: index + 2,
        valido: true,
        dadosMapeados: {
          nome: nome.slice(0, 180),
          cpf,
          cpfMascarado: mascararCPF(cpf),
          pcd: ['sim', 'true', '1', 's'].includes(pegarCampo(norm, ['pcd']).toLowerCase()),
          curso: pegarCampo(norm, ['curso', 'formacao']).slice(0, 160) || undefined,
          instituicaoEnsino: pegarCampo(norm, ['instituicao', 'instituicao_ensino', 'escola', 'faculdade']).slice(0, 180) || undefined,
          nivel: 'superior',
          secretaria: secretaria.slice(0, 160),
          tipoRemuneracao: pegarCampo(norm, ['tipo_remuneracao', 'regime']).toLowerCase().includes('nao')
            ? 'nao_remunerado'
            : 'remunerado',
          status: 'ativo',
          mesesAcumuladosCnpj: Math.max(0, pegarNumero(norm, ['meses', 'meses_acumulados', 'meses_acumulados_cnpj'], 0)),
        },
      });
      return;
    }

    // apenados
    const nome = pegarCampo(norm, ['nome', 'apenado', 'prestador']);
    const cpfRaw = pegarCampo(norm, ['cpf']);
    const cpf = limparDocumento(cpfRaw).padStart(11, '0');
    const processoJudicial = pegarCampo(norm, ['processo', 'processo_judicial', 'num_processo']);
    const dataInicio = normalizarDataISO(pegarCampo(norm, ['dt_inicio', 'data_inicio', 'inicio']));
    const tempoPenaDias = Math.max(0, Math.round(pegarNumero(norm, ['tempo_da_pena', 'tempo_pena_dias', 'dias_pena'], 180)));

    if (!nome || !validarCPF(cpf) || !processoJudicial) {
      linhas.push({
        linha: index + 2,
        valido: false,
        erro: !nome
          ? 'Nome ausente'
          : !processoJudicial
            ? 'Processo judicial ausente'
            : `CPF inválido (${cpfRaw || 'vazio'})`,
        dadosMapeados: { nome },
      });
      return;
    }

    linhas.push({
      linha: index + 2,
      valido: true,
      dadosMapeados: {
        nome: nome.slice(0, 180),
        cpf,
        cpfMascarado: mascararCPF(cpf),
        processoJudicial: processoJudicial.slice(0, 80),
        varaComarca: pegarCampo(norm, ['vara', 'comarca', 'vara_comarca']).slice(0, 160) || 'Comarca de Rio Claro / TJ-RJ',
        secretariaLotacao: pegarCampo(norm, ['secretaria', 'secretaria_lotacao']).slice(0, 160) || undefined,
        localLotacao: pegarCampo(norm, ['local', 'local_lotacao', 'lotacao']).slice(0, 180) || undefined,
        dataInicio,
        tempoPenaDias,
        dataFinalPrevista: calcularDataFinalPena(dataInicio, tempoPenaDias),
        cargaHorariaTotalPena: Math.max(0, pegarNumero(norm, ['carga_horaria', 'horas_pena', 'carga_horaria_total_pena'], 120)),
        horasCumpridasTotal: Math.max(0, pegarNumero(norm, ['horas_cumpridas', 'horas_cumpridas_total'], 0)),
        status: 'ativo',
      },
    });
  });

  const validas = linhas.filter((l) => l.valido).length;
  return {
    destino,
    colunasDetectadas,
    totalLinhas: rows.length,
    validas,
    invalidas: rows.length - validas,
    linhas,
  };
}

export async function executarImportacaoEmLote(
  previa: ResultadoPreviaImportacao
): Promise<{ importados: number }> {
  const user = auth.currentUser;
  if (!user) throw new Error('Faça login para importar registros.');

  const validos = previa.linhas.filter((l) => l.valido);
  if (validos.length === 0) return { importados: 0 };

  const CHUNK_SIZE = 250;
  let importados = 0;

  try {
    for (let i = 0; i < validos.length; i += CHUNK_SIZE) {
      const slice = validos.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const item of slice) {
        const docId = gerarIdSeguro(previa.destino.slice(0, 4));
        const limpo: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(item.dadosMapeados)) {
          if (v !== undefined && v !== '') limpo[k] = v;
        }
        batch.set(doc(db, previa.destino, docId), {
          ...limpo,
          createdBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        importados++;
      }
      await batch.commit();
    }

    await registrarAuditoriaLGPD({
      acao: 'importar_planilha',
      entidade: previa.destino,
      resumo: `Importação em lote: ${importados} registro(s) inseridos em ${previa.destino}.`,
    });
    return { importados };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, previa.destino);
  }
}
