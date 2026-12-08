import {
  collection,
  deleteDoc,
  doc,
  documentId,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type QueryConstraint,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import type {
  AcaoAuditLog,
  Apenado,
  AuditLog,
  Candidato,
  CargoVaga,
  ChaveConfiguracaoRH,
  ConfiguracaoRH,
  ContratoEstagio,
  DocumentoApenado,
  DocumentoRH,
  Estagiario,
  FeriadoMunicipal,
  FolhaEstagio,
  FrequenciaApenado,
  ItemSolicitacao,
  LancamentoFolhaEstagio,
  ModeloDocumento,
  OportunidadeEstagio,
  PerfilUsuario,
  ServidorAdmissao,
  SolicitacaoPleito,
  TutorEstagio,
  UsuarioPerfil,
} from '../types/database.ts';
import {
  arredondar2,
  calcularDataFinalPena,
  calcularFimEstagioProbatorio,
  calcularLancamentoEstagio,
  calcularPrazoMesesContrato,
  calcularTotaisFolhaEstagio,
  ehConvocacaoTemporaria,
  ehTipoDocumentoConvocacao,
  gerarFeriadosDoAno,
  hojeISO,
  limparDocumento,
  mascararCPF,
  PARAMETROS_ESTAGIO_PADRAO,
  validarCPF,
  validarExclusividadePresenca,
} from './domainRules.ts';
import { CATALOGO_MODELOS_PADRAO, DADOS_INSTITUCIONAIS_PADRAO } from './templatesCatalog.ts';

const BOOTSTRAP_ADMIN_EMAIL = 'augustojunior8@gmail.com';

export function gerarIdSeguro(prefixo = 'doc'): string {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : Math.random().toString(36).slice(2, 14);
  return `${prefixo}_${Date.now().toString(36)}_${rand}`;
}

function exigirUsuarioAutenticado() {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Usuário não autenticado. Faça login com sua conta Google institucional.');
  }
  return user;
}

function limparUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined && v !== '') {
      out[k] = v;
    }
  }
  return out;
}

// =============================================================================
// 1. AUDITORIA LGPD (Append-only)
// =============================================================================

export async function registrarAuditoriaLGPD(params: {
  acao: AcaoAuditLog;
  entidade: string;
  entidadeId?: string;
  resumo: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const logId = gerarIdSeguro('aud');
  const path = `audit_logs/${logId}`;
  try {
    await setDoc(
      doc(db, 'audit_logs', logId),
      limparUndefined({
        usuarioUid: user.uid,
        usuarioEmail: (user.email || 'sem-email').slice(0, 180),
        acao: params.acao,
        entidade: params.entidade.slice(0, 80),
        entidadeId: params.entidadeId?.slice(0, 128),
        resumo: params.resumo.slice(0, 500),
        createdAt: serverTimestamp(),
      })
    );
  } catch (error) {
    // Auditoria não deve silenciar problemas graves de permissão, mas loga estruturado
    console.warn('[Auditoria LGPD] falha ao gravar log:', path, error);
  }
}

export async function listarAuditLogs(max = 100): Promise<AuditLog[]> {
  const path = 'audit_logs';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(max));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as AuditLog) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// =============================================================================
// 2. USUÁRIOS & RBAC
// =============================================================================

export async function garantirPerfilUsuario(): Promise<UsuarioPerfil> {
  const user = exigirUsuarioAutenticado();
  const path = `usuarios/${user.uid}`;
  try {
    const ref = doc(db, 'usuarios', user.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return { id: snap.id, ...(snap.data() as UsuarioPerfil) };
    }

    const isBootstrap = (user.email || '').toLowerCase() === BOOTSTRAP_ADMIN_EMAIL;
    const novoPerfil = {
      uid: user.uid,
      nome: (user.displayName || user.email?.split('@')[0] || 'Servidor PMRC').slice(0, 160),
      email: (user.email || '').slice(0, 180),
      perfil: (isBootstrap ? 'admin_rh' : 'consulta_secretaria') as PerfilUsuario,
      secretaria: isBootstrap ? 'Secretaria Municipal de Administração — DRH' : 'Aguardando vinculação',
      ativo: isBootstrap,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, novoPerfil);
    const criado = await getDoc(ref);
    return { id: criado.id, ...(criado.data() as UsuarioPerfil) };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listarUsuarios(max = 100): Promise<UsuarioPerfil[]> {
  const path = 'usuarios';
  try {
    const q = query(collection(db, path), limit(max));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as UsuarioPerfil) }))
      .sort((a, b) => a.nome.localeCompare(b.nome));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function atualizarPerfilUsuarioAdmin(
  userId: string,
  dados: Partial<Pick<UsuarioPerfil, 'nome' | 'perfil' | 'secretaria' | 'ativo'>>
): Promise<void> {
  const path = `usuarios/${userId}`;
  try {
    await updateDoc(
      doc(db, 'usuarios', userId),
      limparUndefined({
        ...dados,
        updatedAt: serverTimestamp(),
      })
    );
    await registrarAuditoriaLGPD({
      acao: 'atualizar',
      entidade: 'usuarios',
      entidadeId: userId,
      resumo: `Atualizado perfil RBAC (${dados.perfil ?? 'mantido'}, ativo=${String(dados.ativo ?? 'mantido')})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// =============================================================================
// 3. CARGOS E VAGAS + SOLICITAÇÕES DE SECRETARIAS
// =============================================================================

export async function listarCargosVagas(max = 300): Promise<CargoVaga[]> {
  const path = 'cargos_vagas';
  try {
    const q = query(collection(db, path), limit(max));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as CargoVaga) }))
      .sort((a, b) => a.nome.localeCompare(b.nome));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function salvarCargoVaga(
  dados: Omit<CargoVaga, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  cargoId?: string
): Promise<string> {
  const user = exigirUsuarioAutenticado();
  const id = cargoId || gerarIdSeguro('cargo');
  const path = `cargos_vagas/${id}`;
  try {
    const payloadBase = limparUndefined({
      codigo: dados.codigo.trim().slice(0, 40),
      nome: dados.nome.trim().slice(0, 180),
      totalVagas: Math.max(0, Math.round(dados.totalVagas)),
      vagasOcupadas: Math.max(0, Math.round(dados.vagasOcupadas)),
      nivelEscolaridade: dados.nivelEscolaridade?.trim().slice(0, 80),
      regime: dados.regime,
      cargaHorariaSemanal: dados.cargaHorariaSemanal ? Math.round(dados.cargaHorariaSemanal) : undefined,
      salarioBase: dados.salarioBase !== undefined ? arredondar2(dados.salarioBase) : undefined,
      exigeConselho: dados.exigeConselho,
      ativo: dados.ativo,
    });

    if (cargoId) {
      await updateDoc(doc(db, 'cargos_vagas', id), {
        ...payloadBase,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'cargos_vagas', id), {
        ...payloadBase,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await registrarAuditoriaLGPD({
      acao: cargoId ? 'atualizar' : 'criar',
      entidade: 'cargos_vagas',
      entidadeId: id,
      resumo: `${cargoId ? 'Atualizado' : 'Cadastrado'} cargo ${dados.nome} (${dados.totalVagas} vagas)`,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, cargoId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function listarSolicitacoes(secretariaFiltro?: string, max = 150): Promise<SolicitacaoPleito[]> {
  const path = 'solicitacoes';
  try {
    const constraints: QueryConstraint[] = [];
    if (secretariaFiltro) {
      constraints.push(where('secretaria', '==', secretariaFiltro));
    }
    constraints.push(limit(max));
    const snap = await getDocs(query(collection(db, path), ...constraints));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as SolicitacaoPleito) }))
      .sort((a, b) => b.dataSolicitacao.localeCompare(a.dataSolicitacao));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listarItensSolicitacao(solicitacaoId: string): Promise<ItemSolicitacao[]> {
  const path = `solicitacoes/${solicitacaoId}/itens`;
  try {
    const snap = await getDocs(query(collection(db, path), limit(100)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as ItemSolicitacao) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function salvarSolicitacaoComItens(params: {
  solicitacaoId?: string;
  cabecalho: Omit<SolicitacaoPleito, 'id' | 'totalSolicitado' | 'createdBy' | 'createdAt' | 'updatedAt'>;
  itens: Array<Omit<ItemSolicitacao, 'id' | 'solicitacaoId' | 'createdBy' | 'createdAt' | 'updatedAt'>>;
}): Promise<string> {
  const user = exigirUsuarioAutenticado();
  const id = params.solicitacaoId || gerarIdSeguro('sol');
  const path = `solicitacoes/${id}`;
  const totalSolicitado = params.itens.reduce((acc, item) => acc + Math.max(0, item.quantidadeSolicitada), 0);

  try {
    const payloadCabecalho = limparUndefined({
      protocolo: params.cabecalho.protocolo.trim().slice(0, 60),
      seiNup: params.cabecalho.seiNup?.trim().slice(0, 60),
      secretaria: params.cabecalho.secretaria.trim().slice(0, 160),
      solicitante: params.cabecalho.solicitante?.trim().slice(0, 160),
      justificativa: params.cabecalho.justificativa?.trim().slice(0, 2000),
      dataSolicitacao: params.cabecalho.dataSolicitacao,
      status: params.cabecalho.status,
      totalSolicitado,
    });

    if (params.solicitacaoId) {
      await updateDoc(doc(db, 'solicitacoes', id), {
        ...payloadCabecalho,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'solicitacoes', id), {
        ...payloadCabecalho,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const item of params.itens) {
      const itemId = gerarIdSeguro('item');
      await setDoc(
        doc(db, 'solicitacoes', id, 'itens', itemId),
        limparUndefined({
          solicitacaoId: id,
          cargoId: item.cargoId,
          cargoNome: item.cargoNome.trim().slice(0, 180),
          quantidadeSolicitada: Math.max(1, Math.round(item.quantidadeSolicitada)),
          quantidadeAtendida: Math.max(0, Math.round(item.quantidadeAtendida)),
          tipoProvimento: item.tipoProvimento,
          observacao: item.observacao?.trim().slice(0, 500),
          createdBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    }

    await registrarAuditoriaLGPD({
      acao: params.solicitacaoId ? 'atualizar' : 'criar',
      entidade: 'solicitacoes',
      entidadeId: id,
      resumo: `Pleito ${params.cabecalho.protocolo} (${params.cabecalho.secretaria}) — ${totalSolicitado} vaga(s)`,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// =============================================================================
// 4. CANDIDATOS, CONVOCAÇÃO AUTOMÁTICA & PONTE SGEP (ESTÁGIO PROBATÓRIO)
// =============================================================================

export async function listarCandidatos(max = 8000): Promise<Candidato[]> {
  const path = 'candidatos';
  const PAGE_SIZE = 2000;
  try {
    const colRef = collection(db, path);
    const todos: Candidato[] = [];
    let cursor: QueryDocumentSnapshot<DocumentData> | null = null;

    while (todos.length < max) {
      const restante = Math.min(PAGE_SIZE, max - todos.length);
      const snap: QuerySnapshot<DocumentData> = cursor
        ? await getDocs(
            query(colRef, orderBy(documentId()), startAfter(cursor), limit(restante))
          )
        : await getDocs(query(colRef, orderBy(documentId()), limit(restante)));

      if (snap.empty) break;
      for (const d of snap.docs) {
        todos.push({ id: d.id, ...(d.data() as Candidato) });
      }
      if (snap.docs.length < restante) break;
      cursor = snap.docs[snap.docs.length - 1];
    }

    return todos.sort((a, b) => (a.posicaoAmpla ?? 999999) - (b.posicaoAmpla ?? 999999));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function salvarCandidato(
  dados: Omit<Candidato, 'id' | 'cpfMascarado' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  candidatoId?: string
): Promise<string> {
  const user = exigirUsuarioAutenticado();
  const cpfLimpo = limparDocumento(dados.cpf);
  if (!validarCPF(cpfLimpo)) {
    throw new Error('CPF inválido. Verifique os 11 dígitos informados.');
  }

  const checkPresenca = validarExclusividadePresenca({
    naoCompareceu: dados.naoCompareceu,
    compareceu: dados.compareceu,
    documentacaoOk: dados.documentacaoOk,
  });
  if (!checkPresenca.valido) {
    throw new Error(checkPresenca.erro);
  }

  const id = candidatoId || gerarIdSeguro('cand');
  const path = `candidatos/${id}`;

  try {
    const payload = limparUndefined({
      editalCodigo: dados.editalCodigo.trim().slice(0, 160),
      inscricao: dados.inscricao?.trim().slice(0, 40),
      nome: dados.nome.trim().slice(0, 180),
      cpf: cpfLimpo,
      cpfMascarado: mascararCPF(cpfLimpo),
      rg: dados.rg?.trim().slice(0, 30),
      dataNascimento: dados.dataNascimento?.trim().slice(0, 10),
      sexo: dados.sexo?.trim().slice(0, 20),
      email: dados.email?.trim().slice(0, 180),
      telefone: dados.telefone?.trim().slice(0, 40),
      endereco: dados.endereco?.trim().slice(0, 300),
      cargoId: dados.cargoId?.trim().slice(0, 128),
      cargoNome: dados.cargoNome.trim().slice(0, 180),
      posicaoAmpla: dados.posicaoAmpla,
      posicaoCotaRacial: dados.posicaoCotaRacial,
      posicaoPcd: dados.posicaoPcd,
      notaFinal: dados.notaFinal,
      status: dados.status,
      convocado: dados.convocado,
      compareceu: dados.compareceu,
      naoCompareceu: dados.naoCompareceu,
      documentacaoOk: dados.documentacaoOk,
      exameMedicoOk: dados.exameMedicoOk,
      tipoConvocacao: dados.tipoConvocacao,
      processoSolicitacao: dados.processoSolicitacao?.trim().slice(0, 80),
      seiNup: dados.seiNup?.trim().slice(0, 60),
      secretariaDestino: dados.secretariaDestino?.trim().slice(0, 160),
      numeracaoConvocacao: dados.numeracaoConvocacao?.trim().slice(0, 60),
      eventoComparecimento: dados.eventoComparecimento?.trim().slice(0, 120),
      observacoes: dados.observacoes?.trim().slice(0, 2000),
    });

    if (candidatoId) {
      await updateDoc(doc(db, 'candidatos', id), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'candidatos', id), {
        ...payload,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await registrarAuditoriaLGPD({
      acao: candidatoId ? 'atualizar' : 'criar',
      entidade: 'candidatos',
      entidadeId: id,
      resumo: `${candidatoId ? 'Atualizado' : 'Cadastrado'} candidato ${dados.nome} (${dados.cargoNome})`,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, candidatoId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

/**
 * Fluxo corrigido da macro legada de Convocação:
 * Cria o expediente em `documentos_rh` e, se o tipo for Convocação, vincula automaticamente
 * processo, secretaria, numeração e evento no candidato.
 */
export async function emitirDocumentoComVinculoCandidato(params: {
  documento: Omit<DocumentoRH, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>;
  candidato?: Candidato;
}): Promise<string> {
  const user = exigirUsuarioAutenticado();
  const docId = gerarIdSeguro('docrh');
  const path = `documentos_rh/${docId}`;

  try {
    const batch = writeBatch(db);
    batch.set(
      doc(db, 'documentos_rh', docId),
      limparUndefined({
        ...params.documento,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    if (params.candidato?.id && ehTipoDocumentoConvocacao(params.documento.tipoDocumento)) {
      const temporaria = ehConvocacaoTemporaria(params.documento.tipoDocumento);
      batch.update(
        doc(db, 'candidatos', params.candidato.id),
        limparUndefined({
          convocado: true,
          status: 'convocado',
          tipoConvocacao: temporaria ? 'temporaria' : 'efetiva',
          processoSolicitacao: params.documento.processoSolicitacao || params.documento.seiNup,
          seiNup: params.documento.seiNup,
          secretariaDestino: params.documento.secretaria,
          numeracaoConvocacao: params.documento.numero
            ? `${params.documento.numero}/${params.documento.ano}`
            : undefined,
          eventoComparecimento: params.documento.eventoComparecimento,
          updatedAt: serverTimestamp(),
        })
      );
    }

    await batch.commit();
    await registrarAuditoriaLGPD({
      acao: 'criar',
      entidade: 'documentos_rh',
      entidadeId: docId,
      resumo: `Emitido ${params.documento.tipoDocumento} (${params.documento.assunto})`,
    });
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listarDocumentosRH(max = 200): Promise<DocumentoRH[]> {
  const path = 'documentos_rh';
  try {
    const snap = await getDocs(query(collection(db, path), limit(max)));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as DocumentoRH) }))
      .sort((a, b) => b.dataEmissao.localeCompare(a.dataEmissao));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Ponte nativa para o futuro Sistema de Estágio Probatório (SGEP):
 * Empossa o candidato, incrementa vaga ocupada no cargo e gera registro em `servidores_admissoes`
 * já com o marco legal de +36 meses.
 */
export async function empossarCandidatoComPonteSGEP(params: {
  candidato: Candidato;
  matricula?: string;
  regimeJuridico: 'estatutario' | 'temporario' | 'comissionado';
  dataNomeacao?: string;
  dataPosse: string;
  dataExercicio: string;
  secretaria: string;
  seiNup?: string;
}): Promise<string> {
  const user = exigirUsuarioAutenticado();
  if (!params.candidato.id) {
    throw new Error('Candidato inválido para posse.');
  }

  const admissaoId = gerarIdSeguro('adm');
  const path = `servidores_admissoes/${admissaoId}`;
  const fimProbatorio =
    params.regimeJuridico === 'estatutario'
      ? calcularFimEstagioProbatorio(params.dataExercicio)
      : undefined;

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'candidatos', params.candidato.id), {
      status: 'empossado',
      compareceu: true,
      naoCompareceu: false,
      documentacaoOk: true,
      updatedAt: serverTimestamp(),
    });

    if (params.candidato.cargoId) {
      batch.update(doc(db, 'cargos_vagas', params.candidato.cargoId), {
        vagasOcupadas: increment(1),
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(
      doc(db, 'servidores_admissoes', admissaoId),
      limparUndefined({
        candidatoId: params.candidato.id,
        nome: params.candidato.nome,
        cpf: params.candidato.cpf,
        cpfMascarado: params.candidato.cpfMascarado,
        matricula: params.matricula?.trim().slice(0, 40),
        cargoId: params.candidato.cargoId,
        cargoNome: params.candidato.cargoNome,
        secretaria: params.secretaria.trim().slice(0, 160),
        editalCodigo: params.candidato.editalCodigo,
        regimeJuridico: params.regimeJuridico,
        dataNomeacao: params.dataNomeacao,
        dataPosse: params.dataPosse,
        dataExercicio: params.dataExercicio,
        estagioProbatorioFimPrevisto: fimProbatorio,
        estagioProbatorioStatus:
          params.regimeJuridico === 'estatutario' ? 'pendente_integracao' : 'nao_aplicavel',
        seiNup: params.seiNup?.trim().slice(0, 60) || params.candidato.seiNup,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    await batch.commit();
    await registrarAuditoriaLGPD({
      acao: 'integrar_sgep',
      entidade: 'servidores_admissoes',
      entidadeId: admissaoId,
      resumo: `Posse registrada para ${params.candidato.nome} (${params.candidato.cargoNome}) — ponte SGEP criada`,
    });
    return admissaoId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listarServidoresAdmissoes(max = 200): Promise<ServidorAdmissao[]> {
  const path = 'servidores_admissoes';
  try {
    const snap = await getDocs(query(collection(db, path), limit(max)));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as ServidorAdmissao) }))
      .sort((a, b) => b.dataExercicio.localeCompare(a.dataExercicio));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// =============================================================================
// 5. ESTÁGIOS (CIEE): ESTAGIÁRIOS, CONTRATOS, TUTORES, OPORTUNIDADES E FOLHA
// =============================================================================

export async function listarEstagiarios(max = 300): Promise<Estagiario[]> {
  const path = 'estagiarios';
  try {
    const snap = await getDocs(query(collection(db, path), limit(max)));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Estagiario) }))
      .sort((a, b) => a.nome.localeCompare(b.nome));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function salvarEstagiario(
  dados: Omit<Estagiario, 'id' | 'cpfMascarado' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  estagiarioId?: string
): Promise<string> {
  const user = exigirUsuarioAutenticado();
  const cpfLimpo = limparDocumento(dados.cpf);
  if (!validarCPF(cpfLimpo)) {
    throw new Error('CPF do estagiário inválido.');
  }
  const id = estagiarioId || gerarIdSeguro('est');
  const path = `estagiarios/${id}`;

  try {
    const payload = limparUndefined({
      nome: dados.nome.trim().slice(0, 180),
      cpf: cpfLimpo,
      cpfMascarado: mascararCPF(cpfLimpo),
      rg: dados.rg?.trim().slice(0, 30),
      dataNascimento: dados.dataNascimento?.trim().slice(0, 10),
      pcd: Boolean(dados.pcd),
      email: dados.email?.trim().slice(0, 180),
      telefone: dados.telefone?.trim().slice(0, 40),
      endereco: dados.endereco?.trim().slice(0, 300),
      curso: dados.curso?.trim().slice(0, 160),
      instituicaoEnsino: dados.instituicaoEnsino?.trim().slice(0, 180),
      nivel: dados.nivel,
      secretaria: dados.secretaria.trim().slice(0, 160),
      setor: dados.setor?.trim().slice(0, 160),
      tutorId: dados.tutorId?.trim().slice(0, 128),
      tutorNome: dados.tutorNome?.trim().slice(0, 160),
      tipoRemuneracao: dados.tipoRemuneracao,
      status: dados.status,
      mesesAcumuladosCnpj: arredondar2(Math.max(0, dados.mesesAcumuladosCnpj)),
      ultimaFolhaPonto: dados.ultimaFolhaPonto?.trim().slice(0, 10),
      seiNup: dados.seiNup?.trim().slice(0, 60),
      observacoes: dados.observacoes?.trim().slice(0, 2000),
    });

    if (estagiarioId) {
      await updateDoc(doc(db, 'estagiarios', id), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'estagiarios', id), {
        ...payload,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await registrarAuditoriaLGPD({
      acao: estagiarioId ? 'atualizar' : 'criar',
      entidade: 'estagiarios',
      entidadeId: id,
      resumo: `${estagiarioId ? 'Atualizado' : 'Cadastrado'} estagiário ${dados.nome} (${dados.secretaria})`,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, estagiarioId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function listarContratosEstagiario(estagiarioId: string): Promise<ContratoEstagio[]> {
  const path = `estagiarios/${estagiarioId}/contratos`;
  try {
    const snap = await getDocs(query(collection(db, path), limit(50)));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as ContratoEstagio) }))
      .sort((a, b) => b.dataFinal.localeCompare(a.dataFinal));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function salvarContratoEstagioERecalcular(
  estagiarioId: string,
  dados: Omit<ContratoEstagio, 'id' | 'estagiarioId' | 'prazoMeses' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  contratoId?: string
): Promise<{ contratoId: string; mesesAcumulados: number }> {
  const user = exigirUsuarioAutenticado();
  const id = contratoId || gerarIdSeguro('ctr');
  const path = `estagiarios/${estagiarioId}/contratos/${id}`;
  const prazoMeses = calcularPrazoMesesContrato(dados.dataInicio, dados.dataFinal);

  try {
    const payload = limparUndefined({
      estagiarioId,
      numeroContrato: dados.numeroContrato.trim().slice(0, 60),
      tipoContrato: dados.tipoContrato,
      dataInicio: dados.dataInicio,
      dataFinal: dados.dataFinal,
      prazoMeses,
      cargaHorariaDiaria: dados.cargaHorariaDiaria,
      valorBolsa: arredondar2(dados.valorBolsa),
      valorTransporte: arredondar2(dados.valorTransporte),
      valorTaxaCiee: arredondar2(dados.valorTaxaCiee),
      regime: dados.regime,
      ativo: dados.ativo,
      seiNup: dados.seiNup?.trim().slice(0, 60),
    });

    if (contratoId) {
      await updateDoc(doc(db, 'estagiarios', estagiarioId, 'contratos', id), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'estagiarios', estagiarioId, 'contratos', id), {
        ...payload,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // Recalcula soma de meses no CNPJ (regra legada Texto49 = Sum(PrazoAutomatico))
    const todosContratos = await listarContratosEstagiario(estagiarioId);
    const mesesAcumulados = arredondar2(
      todosContratos.reduce((acc, c) => acc + (c.prazoMeses || 0), 0)
    );
    await updateDoc(doc(db, 'estagiarios', estagiarioId), {
      mesesAcumuladosCnpj: mesesAcumulados,
      updatedAt: serverTimestamp(),
    });

    await registrarAuditoriaLGPD({
      acao: contratoId ? 'atualizar' : 'criar',
      entidade: 'contratos_estagio',
      entidadeId: id,
      resumo: `Contrato ${dados.numeroContrato} (${prazoMeses}m) — acumulado CNPJ: ${mesesAcumulados}m`,
    });
    return { contratoId: id, mesesAcumulados };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listarTutores(max = 150): Promise<TutorEstagio[]> {
  const path = 'tutores';
  try {
    const snap = await getDocs(query(collection(db, path), limit(max)));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as TutorEstagio) }))
      .sort((a, b) => a.nome.localeCompare(b.nome));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function salvarTutor(
  dados: Omit<TutorEstagio, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  tutorId?: string
): Promise<string> {
  const user = exigirUsuarioAutenticado();
  const id = tutorId || gerarIdSeguro('tut');
  const path = `tutores/${id}`;
  try {
    const payload = limparUndefined({
      nome: dados.nome.trim().slice(0, 160),
      matricula: dados.matricula?.trim().slice(0, 40),
      cargo: dados.cargo?.trim().slice(0, 140),
      formacao: dados.formacao?.trim().slice(0, 140),
      registroConselho: dados.registroConselho?.trim().slice(0, 60),
      secretaria: dados.secretaria.trim().slice(0, 160),
      email: dados.email?.trim().slice(0, 180),
      telefone: dados.telefone?.trim().slice(0, 40),
      ativo: dados.ativo,
    });
    if (tutorId) {
      await updateDoc(doc(db, 'tutores', id), { ...payload, updatedAt: serverTimestamp() });
    } else {
      await setDoc(doc(db, 'tutores', id), {
        ...payload,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listarOportunidadesEstagio(max = 100): Promise<OportunidadeEstagio[]> {
  const path = 'oportunidades_estagio';
  try {
    const snap = await getDocs(query(collection(db, path), limit(max)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as OportunidadeEstagio) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listarFolhasEstagio(max = 48): Promise<FolhaEstagio[]> {
  const path = 'folhas_estagio';
  try {
    const snap = await getDocs(query(collection(db, path), limit(max)));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as FolhaEstagio) }))
      .sort((a, b) => b.competencia.localeCompare(a.competencia));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function criarOuAbrirFolhaEstagio(params: {
  ano: number;
  mes: number;
  formulaRegra?: FolhaEstagio['formulaRegra'];
  valorBolsaPadrao?: number;
  valorTransportePadrao?: number;
  valorTaxaCieePadrao?: number;
  seiNup?: string;
}): Promise<string> {
  const user = exigirUsuarioAutenticado();
  const competencia = `${params.ano}-${String(params.mes).padStart(2, '0')}`;
  const folhaId = `folha_${params.ano}_${String(params.mes).padStart(2, '0')}`;
  const path = `folhas_estagio/${folhaId}`;

  try {
    const existingSnap = await getDoc(doc(db, 'folhas_estagio', folhaId));
    if (existingSnap.exists()) return folhaId;

    await setDoc(
      doc(db, 'folhas_estagio', folhaId),
      limparUndefined({
        competencia,
        ano: params.ano,
        mes: params.mes,
        status: 'aberta',
        formulaRegra: params.formulaRegra || 'reformulada_recesso',
        valorBolsaPadrao: params.valorBolsaPadrao ?? PARAMETROS_ESTAGIO_PADRAO.valorBolsa,
        valorTransportePadrao:
          params.valorTransportePadrao ?? PARAMETROS_ESTAGIO_PADRAO.valorTransporte,
        valorTaxaCieePadrao: params.valorTaxaCieePadrao ?? PARAMETROS_ESTAGIO_PADRAO.valorTaxaCiee,
        totalEstagiarios: 0,
        totalLiquido: 0,
        totalTaxaCiee: 0,
        seiNup: params.seiNup?.trim().slice(0, 60),
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    await registrarAuditoriaLGPD({
      acao: 'criar',
      entidade: 'folhas_estagio',
      entidadeId: folhaId,
      resumo: `Aberta folha de estágio competência ${competencia}`,
    });
    return folhaId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listarLancamentosFolha(folhaId: string): Promise<LancamentoFolhaEstagio[]> {
  const path = `folhas_estagio/${folhaId}/lancamentos`;
  try {
    const snap = await getDocs(query(collection(db, path), limit(400)));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as LancamentoFolhaEstagio) }))
      .sort((a, b) => a.estagiarioNome.localeCompare(b.estagiarioNome));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function salvarLancamentoFolhaEstagio(params: {
  folha: FolhaEstagio;
  lancamentoId?: string;
  estagiarioId: string;
  estagiarioNome: string;
  estagiarioCpfMascarado: string;
  contratoId?: string;
  numeroContrato?: string;
  secretaria: string;
  diasTrabalhados: number;
  faltas: number;
  diasRecessoRemunerado: number;
  valorBolsaBase: number;
  valorTransporteBase: number;
  foraDaFolha: boolean;
  conferido: boolean;
  justificativa?: string;
}): Promise<string> {
  const user = exigirUsuarioAutenticado();
  if (!params.folha.id) throw new Error('Folha inválida.');
  const lancId = params.lancamentoId || `lanc_${params.estagiarioId}`;
  const path = `folhas_estagio/${params.folha.id}/lancamentos/${lancId}`;

  const calc = calcularLancamentoEstagio({
    diasTrabalhados: params.diasTrabalhados,
    faltas: params.faltas,
    diasRecessoRemunerado: params.diasRecessoRemunerado,
    valorBolsaBase: params.valorBolsaBase,
    valorTransporteBase: params.valorTransporteBase,
    taxaCiee: params.folha.valorTaxaCieePadrao,
    formula: params.folha.formulaRegra,
    foraDaFolha: params.foraDaFolha,
  });

  try {
    const ref = doc(db, 'folhas_estagio', params.folha.id, 'lancamentos', lancId);
    const snap = await getDoc(ref);
    const payload = limparUndefined({
      folhaId: params.folha.id,
      estagiarioId: params.estagiarioId,
      estagiarioNome: params.estagiarioNome.trim().slice(0, 180),
      estagiarioCpfMascarado: params.estagiarioCpfMascarado,
      contratoId: params.contratoId,
      numeroContrato: params.numeroContrato,
      secretaria: params.secretaria.trim().slice(0, 160),
      diasTrabalhados: Math.round(params.diasTrabalhados),
      faltas: Math.round(params.faltas),
      diasRecessoRemunerado: Math.round(params.diasRecessoRemunerado),
      valorBolsaBase: arredondar2(params.valorBolsaBase),
      valorTransporteBase: arredondar2(params.valorTransporteBase),
      valorBolsaCalculado: calc.valorBolsaCalculado,
      valorTransporteCalculado: calc.valorTransporteCalculado,
      valorRecessoCalculado: calc.valorRecessoCalculado,
      valorLiquido: calc.valorLiquido,
      taxaCiee: calc.taxaCieeAplicada,
      foraDaFolha: params.foraDaFolha,
      conferido: params.conferido,
      justificativa: params.justificativa?.trim().slice(0, 600),
    });

    if (snap.exists()) {
      await updateDoc(ref, { ...payload, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, {
        ...payload,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const todos = await listarLancamentosFolha(params.folha.id);
    const totais = calcularTotaisFolhaEstagio(todos);
    await updateDoc(doc(db, 'folhas_estagio', params.folha.id), {
      totalEstagiarios: totais.totalEstagiarios,
      totalLiquido: totais.totalLiquido,
      totalTaxaCiee: totais.totalTaxaCiee,
      updatedAt: serverTimestamp(),
    });

    return lancId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function finalizarFolhaEstagio(folhaId: string, seiNup?: string): Promise<void> {
  const path = `folhas_estagio/${folhaId}`;
  try {
    await updateDoc(
      doc(db, 'folhas_estagio', folhaId),
      limparUndefined({
        status: 'finalizada',
        seiNup: seiNup?.trim().slice(0, 60),
        updatedAt: serverTimestamp(),
      })
    );
    await registrarAuditoriaLGPD({
      acao: 'finalizar_folha',
      entidade: 'folhas_estagio',
      entidadeId: folhaId,
      resumo: `Folha de estágio ${folhaId} finalizada e travada para transparência.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// =============================================================================
// 6. SERVIÇOS COMUNITÁRIOS (APENADOS / TJ-RJ)
// =============================================================================

export async function listarApenados(max = 250): Promise<Apenado[]> {
  const path = 'apenados';
  try {
    const snap = await getDocs(query(collection(db, path), limit(max)));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Apenado) }))
      .sort((a, b) => a.nome.localeCompare(b.nome));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function salvarApenado(
  dados: Omit<Apenado, 'id' | 'cpfMascarado' | 'dataFinalPrevista' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  apenadoId?: string
): Promise<string> {
  const user = exigirUsuarioAutenticado();
  const cpfLimpo = limparDocumento(dados.cpf);
  if (!validarCPF(cpfLimpo)) {
    throw new Error('CPF do apenado inválido.');
  }

  const id = apenadoId || gerarIdSeguro('apen');
  const path = `apenados/${id}`;
  const dataFinalPrevista = calcularDataFinalPena(dados.dataInicio, dados.tempoPenaDias);

  try {
    const payload = limparUndefined({
      nome: dados.nome.trim().slice(0, 180),
      cpf: cpfLimpo,
      cpfMascarado: mascararCPF(cpfLimpo),
      rg: dados.rg?.trim().slice(0, 30),
      processoJudicial: dados.processoJudicial.trim().slice(0, 80),
      varaComarca: dados.varaComarca?.trim().slice(0, 160),
      seiNup: dados.seiNup?.trim().slice(0, 60),
      secretariaLotacao: dados.secretariaLotacao?.trim().slice(0, 160),
      localLotacao: dados.localLotacao?.trim().slice(0, 180),
      responsavelLocal: dados.responsavelLocal?.trim().slice(0, 160),
      dataInicio: dados.dataInicio,
      tempoPenaDias: Math.max(0, Math.round(dados.tempoPenaDias)),
      dataFinalPrevista,
      cargaHorariaTotalPena: arredondar2(Math.max(0, dados.cargaHorariaTotalPena)),
      horasCumpridasTotal: arredondar2(Math.max(0, dados.horasCumpridasTotal)),
      status: dados.status,
      telefone: dados.telefone?.trim().slice(0, 40),
      endereco: dados.endereco?.trim().slice(0, 300),
      observacoes: dados.observacoes?.trim().slice(0, 2000),
    });

    if (apenadoId) {
      await updateDoc(doc(db, 'apenados', id), { ...payload, updatedAt: serverTimestamp() });
    } else {
      await setDoc(doc(db, 'apenados', id), {
        ...payload,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await registrarAuditoriaLGPD({
      acao: apenadoId ? 'atualizar' : 'criar',
      entidade: 'apenados',
      entidadeId: id,
      resumo: `${apenadoId ? 'Atualizado' : 'Cadastrado'} apenado ${dados.nome} (Proc. ${dados.processoJudicial})`,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listarFrequenciasApenado(apenadoId: string): Promise<FrequenciaApenado[]> {
  const path = `apenados/${apenadoId}/frequencias`;
  try {
    const snap = await getDocs(query(collection(db, path), limit(120)));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as FrequenciaApenado) }))
      .sort((a, b) => b.competencia.localeCompare(a.competencia));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function registrarFrequenciaApenadoERecalcular(
  apenado: Apenado,
  dados: Omit<FrequenciaApenado, 'id' | 'apenadoId' | 'createdBy' | 'createdAt' | 'updatedAt'>
): Promise<number> {
  const user = exigirUsuarioAutenticado();
  if (!apenado.id) throw new Error('Apenado inválido.');
  // Regra legada FrequenciaEntrada_Apenados: bloqueia frequência sem CPF válido
  if (!validarCPF(apenado.cpf)) {
    throw new Error('O campo CPF do apenado é obrigatório e deve ser válido antes de lançar frequência.');
  }

  const freqId = `freq_${dados.ano}_${String(dados.mes).padStart(2, '0')}`;
  const path = `apenados/${apenado.id}/frequencias/${freqId}`;

  try {
    const ref = doc(db, 'apenados', apenado.id, 'frequencias', freqId);
    const snap = await getDoc(ref);
    const payload = limparUndefined({
      apenadoId: apenado.id,
      competencia: dados.competencia,
      ano: dados.ano,
      mes: dados.mes,
      horasTrabalhadas: arredondar2(Math.max(0, dados.horasTrabalhadas)),
      faltas: Math.max(0, Math.round(dados.faltas)),
      conferido: dados.conferido,
      observacoes: dados.observacoes?.trim().slice(0, 600),
    });

    if (snap.exists()) {
      await updateDoc(ref, { ...payload, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, {
        ...payload,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const todas = await listarFrequenciasApenado(apenado.id);
    const totalHoras = arredondar2(todas.reduce((acc, f) => acc + (f.horasTrabalhadas || 0), 0));
    await updateDoc(doc(db, 'apenados', apenado.id), {
      horasCumpridasTotal: totalHoras,
      updatedAt: serverTimestamp(),
    });
    return totalHoras;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listarDocumentosApenado(apenadoId: string): Promise<DocumentoApenado[]> {
  const path = `apenados/${apenadoId}/documentos`;
  try {
    const snap = await getDocs(query(collection(db, path), limit(100)));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as DocumentoApenado) }))
      .sort((a, b) => b.dataEmissao.localeCompare(a.dataEmissao));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function salvarDocumentoApenado(
  apenadoId: string,
  dados: Omit<DocumentoApenado, 'id' | 'apenadoId' | 'createdBy' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const user = exigirUsuarioAutenticado();
  const docId = gerarIdSeguro('docap');
  const path = `apenados/${apenadoId}/documentos/${docId}`;
  try {
    await setDoc(
      doc(db, 'apenados', apenadoId, 'documentos', docId),
      limparUndefined({
        ...dados,
        apenadoId,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await registrarAuditoriaLGPD({
      acao: 'criar',
      entidade: 'documentos_apenados',
      entidadeId: docId,
      resumo: `Gerado expediente ${dados.tipoDocumento} para apenado ${apenadoId}`,
    });
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

// =============================================================================
// 7. CONFIGURAÇÕES, MODELOS, FERIADOS & SEED SEGURO SOB DEMANDA
// =============================================================================

export async function listarConfiguracoesRH(): Promise<Record<string, ConfiguracaoRH>> {
  const path = 'configuracoes_rh';
  try {
    const snap = await getDocs(query(collection(db, path), limit(20)));
    const map: Record<string, ConfiguracaoRH> = {};
    for (const d of snap.docs) {
      map[d.id] = { id: d.id, ...(d.data() as ConfiguracaoRH) };
    }
    return map;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function salvarConfiguracaoRH(
  chave: ChaveConfiguracaoRH,
  dados: Partial<Omit<ConfiguracaoRH, 'id' | 'chave' | 'updatedBy' | 'createdAt' | 'updatedAt'>> & {
    titulo: string;
  }
): Promise<void> {
  const user = exigirUsuarioAutenticado();
  const path = `configuracoes_rh/${chave}`;
  try {
    const ref = doc(db, 'configuracoes_rh', chave);
    const snap = await getDoc(ref);
    const payload = limparUndefined({
      chave,
      ...dados,
      updatedBy: user.uid,
    });
    if (snap.exists()) {
      await updateDoc(ref, { ...payload, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listarFeriadosAno(ano: number): Promise<FeriadoMunicipal[]> {
  const path = 'feriados';
  try {
    const q = query(collection(db, path), where('ano', '==', ano), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as FeriadoMunicipal) }))
      .sort((a, b) => a.data.localeCompare(b.data));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function sincronizarFeriadosAno(ano: number): Promise<number> {
  const user = exigirUsuarioAutenticado();
  const feriados = gerarFeriadosDoAno(ano);
  const path = 'feriados';
  try {
    const batch = writeBatch(db);
    for (const f of feriados) {
      batch.set(
        doc(db, 'feriados', f.id),
        limparUndefined({
          data: f.data,
          ano: f.ano,
          nome: f.nome,
          tipo: f.tipo,
          ativo: f.ativo,
          observacao: f.observacao,
          updatedBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    }
    await batch.commit();
    return feriados.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function salvarFeriadoCustomizado(
  dados: Omit<FeriadoMunicipal, 'id' | 'updatedBy' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  const user = exigirUsuarioAutenticado();
  const id = dados.data;
  const path = `feriados/${id}`;
  try {
    const ref = doc(db, 'feriados', id);
    const snap = await getDoc(ref);
    const payload = limparUndefined({
      ...dados,
      updatedBy: user.uid,
    });
    if (snap.exists()) {
      await updateDoc(ref, { ...payload, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function excluirFeriado(feriadoId: string): Promise<void> {
  const path = `feriados/${feriadoId}`;
  try {
    await deleteDoc(doc(db, 'feriados', feriadoId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listarModelosDocumentos(): Promise<ModeloDocumento[]> {
  const path = 'document_templates';
  try {
    const snap = await getDocs(query(collection(db, path), limit(100)));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as ModeloDocumento) }))
      .sort((a, b) => a.titulo.localeCompare(b.titulo));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function salvarModeloDocumento(
  dados: Omit<ModeloDocumento, 'id' | 'updatedBy' | 'createdAt' | 'updatedAt'>,
  templateId?: string
): Promise<string> {
  const user = exigirUsuarioAutenticado();
  const id = templateId || dados.codigo;
  const path = `document_templates/${id}`;
  try {
    const ref = doc(db, 'document_templates', id);
    const snap = await getDoc(ref);
    const payload = limparUndefined({
      ...dados,
      updatedBy: user.uid,
    });
    if (snap.exists()) {
      await updateDoc(ref, { ...payload, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Bootstrap explícito e idempotente acionado pelo Administrador de RH:
 * Carrega os parâmetros institucionais da PMRC (CNPJ, taxas CIEE, assinantes, lembretes),
 * o calendário do ano corrente e os 10 modelos oficiais de documentos.
 */
export async function inicializarBaseInstitucional(anoAtual = new Date().getFullYear()): Promise<{
  jaInicializado: boolean;
  itensCriados: number;
}> {
  const user = exigirUsuarioAutenticado();
  const sentinelRef = doc(db, 'configuracoes_rh', 'institucional_prefeitura');
  const sentinelSnap = await getDoc(sentinelRef);
  if (sentinelSnap.exists()) {
    return { jaInicializado: true, itensCriados: 0 };
  }

  let itensCriados = 0;
  try {
    const batch = writeBatch(db);

    batch.set(doc(db, 'configuracoes_rh', 'institucional_prefeitura'), {
      chave: 'institucional_prefeitura',
      titulo: 'Dados Institucionais — Prefeitura de Rio Claro/RJ',
      orgaoNome: DADOS_INSTITUCIONAIS_PADRAO.orgaoNome,
      cnpj: DADOS_INSTITUCIONAIS_PADRAO.cnpj,
      enderecoInstitucional: DADOS_INSTITUCIONAIS_PADRAO.enderecoInstitucional,
      updatedBy: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    itensCriados++;

    batch.set(doc(db, 'configuracoes_rh', 'parametros_estagio'), {
      chave: 'parametros_estagio',
      titulo: 'Parâmetros Financeiros de Estágios (CIEE)',
      valorBolsa: PARAMETROS_ESTAGIO_PADRAO.valorBolsa,
      valorTransporte: PARAMETROS_ESTAGIO_PADRAO.valorTransporte,
      valorTaxaCiee: PARAMETROS_ESTAGIO_PADRAO.valorTaxaCiee,
      prazoPadraoMeses: PARAMETROS_ESTAGIO_PADRAO.prazoPadraoMeses,
      tetoMesesCnpj: PARAMETROS_ESTAGIO_PADRAO.tetoMesesCnpj,
      updatedBy: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    itensCriados++;

    batch.set(doc(db, 'configuracoes_rh', 'assinantes_oficiais'), {
      chave: 'assinantes_oficiais',
      titulo: 'Assinantes Oficiais do DRH / Administração',
      assinanteDiretorNome: DADOS_INSTITUCIONAIS_PADRAO.assinanteDiretorNome,
      assinanteDiretorCargo: DADOS_INSTITUCIONAIS_PADRAO.assinanteDiretorCargo,
      assinanteDiretorMatricula: DADOS_INSTITUCIONAIS_PADRAO.assinanteDiretorMatricula,
      assinanteSecretarioNome: DADOS_INSTITUCIONAIS_PADRAO.assinanteSecretarioNome,
      assinanteSecretarioCargo: DADOS_INSTITUCIONAIS_PADRAO.assinanteSecretarioCargo,
      updatedBy: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    itensCriados++;

    batch.set(doc(db, 'configuracoes_rh', 'comissao_heteroidentificacao'), {
      chave: 'comissao_heteroidentificacao',
      titulo: 'Comissão de Heteroidentificação (Cota Racial)',
      textoConteudo: DADOS_INSTITUCIONAIS_PADRAO.comissaoHeteroidentificacao,
      updatedBy: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    itensCriados++;

    batch.set(doc(db, 'configuracoes_rh', 'lembretes_mural'), {
      chave: 'lembretes_mural',
      titulo: 'Mural de Lembretes da Equipe de RH',
      textoConteudo: `• Conferir contratos de estágio próximos do vencimento e teto legal de 24 meses.\n• Fechar a Folha de Estágios e exportar o pacote de 4 PDFs para o Portal da Transparência.\n• Remeter frequências mensais dos prestadores de serviços comunitários ao TJ-RJ via SEI.\n• Atualizado em ${hojeISO()}.`,
      updatedBy: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    itensCriados++;

    for (const tpl of CATALOGO_MODELOS_PADRAO) {
      batch.set(doc(db, 'document_templates', tpl.id), {
        codigo: tpl.codigo,
        titulo: tpl.titulo,
        modulo: tpl.modulo,
        formato: tpl.formato,
        versao: tpl.versao,
        corpoTemplate: tpl.corpoTemplate,
        cabecalhoBrasao: tpl.cabecalhoBrasao,
        ativo: true,
        externalGeneratorSlug: tpl.externalGeneratorSlug,
        updatedBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      itensCriados++;
    }

    await batch.commit();
    const feriadosCriados = await sincronizarFeriadosAno(anoAtual);
    itensCriados += feriadosCriados;

    await registrarAuditoriaLGPD({
      acao: 'criar',
      entidade: 'configuracoes_rh',
      resumo: `Base institucional PMRC inicializada (${itensCriados} itens: parâmetros, modelos e calendário ${anoAtual}).`,
    });

    return { jaInicializado: false, itensCriados };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'configuracoes_rh');
  }
}
