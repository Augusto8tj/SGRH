import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckSquare,
  ChevronDown,
  ChevronUp,
  FileArchive,
  FileText,
  Loader2,
  Search,
  SlidersHorizontal,
  Square,
  Users,
} from 'lucide-react';
import type {
  Apenado,
  Candidato,
  ConfiguracaoRH,
  ContratoEstagio,
  Estagiario,
  FolhaEstagio,
  LancamentoFolhaEstagio,
  ModuloRH,
  TutorEstagio,
} from '../types/database.ts';
import {
  emitirDocumentoComVinculoCandidato,
  listarApenados,
  listarContratosEstagiario,
  listarEstagiarios,
  listarFolhasEstagio,
  listarLancamentosFolha,
  listarTutores,
  obterCandidatosCacheCompletoLocal,
  registrarAuditoriaLGPD,
} from '../services/rhRepository.ts';
import { baixarBlob, copiarHtmlParaSEI } from '../services/documentEngine.ts';
import {
  CATALOGO_FORMULARIOS_PMRC,
  CATEGORIAS_PMRC_DOCS,
  gerarDocumentoPmrc,
  gerarPacoteZipPmrc,
  KITS_ZIP_PMRC,
  type PmrcZipKitId,
} from '../services/pmrcFormsCatalog.ts';
import {
  converterObjectUrlParaDataUrl,
  criarCamposPadraoPmrc,
  type PmrcFormCategory,
  type PmrcFormContext,
  type PmrcFormCustomFields,
  type PmrcFormId,
  type PmrcGeneratedDoc,
} from '../services/pmrcPdfPrimitives.ts';
import {
  exportarPacoteOfflinePmrcJson,
  inferirCategoriaPmrcPorTipo,
  montarPayloadInicialPmrc,
  obterRegistroEnvioDocsPmrc,
  type PmrcBridgeDraftInput,
} from '../services/docsPmrcBridge.ts';
import { useDrivePhotos } from '../contexts/DrivePhotosContext.tsx';
import { PdfOnScreenViewer, PdfPreviewModal } from './PdfOnScreenViewer.tsx';
import { HelpTooltip } from './HelpTooltip.tsx';
import { nomeMesPTBR } from '../services/domainRules.ts';

interface DocumentStudioPanelProps {
  candidatosIniciais: Candidato[];
  configs: Record<string, ConfiguracaoRH>;
  onNotify: (tipo: 'sucesso' | 'erro' | 'info', texto: string) => void;
  onDocumentoRegistrado: () => Promise<void>;
  onAbrirDocsPmrc: (draft: PmrcBridgeDraftInput) => void;
  envioVersao?: number;
}

export function DocumentStudioPanel({
  candidatosIniciais,
  configs,
  onNotify,
  onDocumentoRegistrado,
  onAbrirDocsPmrc,
  envioVersao = 0,
}: DocumentStudioPanelProps) {
  const { buscarFotosCandidato, obterUrlFoto, conectado: driveConectado } = useDrivePhotos();

  // Catálogo e seleção de modelo
  const [categoria, setCategoria] = useState<PmrcFormCategory | 'todos'>('todos');
  const [buscaModelo, setBuscaModelo] = useState('');
  const [formId, setFormId] = useState<PmrcFormId>('checklist_processo_admissional');

  // Registros do sistema (carregados sob demanda conforme categoria)
  const [candidatos, setCandidatos] = useState<Candidato[]>(candidatosIniciais);
  const [buscaCandidato, setBuscaCandidato] = useState('');
  const [candidatoId, setCandidatoId] = useState<string>(candidatosIniciais[0]?.id || '');
  const [loteCandidatoIds, setLoteCandidatoIds] = useState<string[]>(
    candidatosIniciais.slice(0, 5).map((c) => c.id || '').filter(Boolean)
  );
  const [fotoCandDataUrl, setFotoCandDataUrl] = useState<string | null>(null);

  const [estagiarios, setEstagiarios] = useState<Estagiario[]>([]);
  const [tutores, setTutores] = useState<TutorEstagio[]>([]);
  const [folhas, setFolhas] = useState<FolhaEstagio[]>([]);
  const [lancamentosFolha, setLancamentosFolha] = useState<LancamentoFolhaEstagio[]>([]);
  const [estagiarioId, setEstagiarioId] = useState<string>('');
  const [contratosEstagiario, setContratosEstagiario] = useState<ContratoEstagio[]>([]);
  const [estagiosCarregados, setEstagiosCarregados] = useState(false);

  const [apenados, setApenados] = useState<Apenado[]>([]);
  const [apenadoId, setApenadoId] = useState<string>('');
  const [apenadosCarregados, setApenadosCarregados] = useState(false);

  // Campos personalizáveis
  const [custom, setCustom] = useState<PmrcFormCustomFields>(() => criarCamposPadraoPmrc(configs));
  const [mostrarCamposAvancados, setMostrarCamposAvancados] = useState(false);

  // Estado do PDF gerado e pré-visualizado na tela
  const [docAtual, setDocAtual] = useState<PmrcGeneratedDoc | null>(null);
  const [gerandoPdf, setGerandoPdf] = useState(false);
  const [modalExpandido, setModalExpandido] = useState(false);
  const [salvandoCentral, setSalvandoCentral] = useState(false);
  const [exportandoJson, setExportandoJson] = useState(false);
  const [gerandoKitId, setGerandoKitId] = useState<PmrcZipKitId | null>(null);

  // Sincroniza candidatos iniciais + reaproveita cache local completo se já existir (0 leituras Firestore)
  useEffect(() => {
    setCandidatos(candidatosIniciais);
    if (!candidatoId && candidatosIniciais[0]?.id) {
      setCandidatoId(candidatosIniciais[0].id);
    }
    if (loteCandidatoIds.length === 0 && candidatosIniciais.length > 0) {
      setLoteCandidatoIds(
        candidatosIniciais
          .slice(0, 6)
          .map((c) => c.id || '')
          .filter(Boolean)
      );
    }
    void obterCandidatosCacheCompletoLocal().then((full) => {
      if (full && full.length > candidatosIniciais.length) {
        setCandidatos(full);
      }
    });
  }, [candidatosIniciais]);

  // Atualiza assinantes padrão quando configs carregam
  useEffect(() => {
    const padrao = criarCamposPadraoPmrc(configs);
    setCustom((prev) => ({
      ...prev,
      chefeRhNome: prev.chefeRhNome || padrao.chefeRhNome,
      chefeRhCargo: prev.chefeRhCargo || padrao.chefeRhCargo,
      secretarioAdmNome: prev.secretarioAdmNome || padrao.secretarioAdmNome,
      secretarioAdmCargo: prev.secretarioAdmCargo || padrao.secretarioAdmCargo,
      valorTaxaCieeUnitario: padrao.valorTaxaCieeUnitario,
    }));
  }, [configs]);

  const specAtual = useMemo(
    () => CATALOGO_FORMULARIOS_PMRC.find((f) => f.id === formId) ?? CATALOGO_FORMULARIOS_PMRC[0],
    [formId]
  );

  // Carrega Estágios ou Apenados sob demanda quando o usuário abre essas categorias
  useEffect(() => {
    const precisaEstagios =
      specAtual.targetMode === 'estagiario_unico' ||
      specAtual.targetMode === 'estagiarios_relatorio' ||
      categoria === 'estagios_relatorios';

    if (precisaEstagios && !estagiosCarregados) {
      setEstagiosCarregados(true);
      void Promise.all([listarEstagiarios(400), listarTutores(150), listarFolhasEstagio(36)])
        .then(([ests, tuts, fls]) => {
          setEstagiarios(ests);
          setTutores(tuts);
          setFolhas(fls);
          const primeiroAtivo = ests.find((e) => e.status === 'ativo') ?? ests[0];
          if (primeiroAtivo?.id) setEstagiarioId(primeiroAtivo.id);
          if (fls[0]) {
            setCustom((prev) => ({
              ...prev,
              mesCompetencia: fls[0].mes,
              anoCompetencia: fls[0].ano,
            }));
          }
        })
        .catch(() => {
          // silencioso se módulo vazio
        });
    }

    const precisaApenados =
      specAtual.targetMode === 'apenado_unico' || categoria === 'apenados_expedientes';
    if (precisaApenados && !apenadosCarregados) {
      setApenadosCarregados(true);
      void listarApenados(250)
        .then((aps) => {
          setApenados(aps);
          if (aps[0]?.id) setApenadoId(aps[0].id);
        })
        .catch(() => {
          // silencioso
        });
    }
  }, [specAtual.targetMode, categoria, estagiosCarregados, apenadosCarregados]);

  // Carrega contratos do estagiário selecionado (para Folha de Frequência)
  useEffect(() => {
    if (!estagiarioId || specAtual.targetMode !== 'estagiario_unico') {
      setContratosEstagiario([]);
      return;
    }
    void listarContratosEstagiario(estagiarioId)
      .then(setContratosEstagiario)
      .catch(() => setContratosEstagiario([]));
  }, [estagiarioId, specAtual.targetMode]);

  // Carrega lançamentos da Folha de Estágio para a competência selecionada
  const folhaSelecionada = useMemo(() => {
    const comp = `${custom.anoCompetencia}-${String(custom.mesCompetencia).padStart(2, '0')}`;
    return folhas.find((f) => f.competencia === comp) ?? null;
  }, [folhas, custom.anoCompetencia, custom.mesCompetencia]);

  useEffect(() => {
    if (!folhaSelecionada?.id) {
      setLancamentosFolha([]);
      return;
    }
    void listarLancamentosFolha(folhaSelecionada.id)
      .then(setLancamentosFolha)
      .catch(() => setLancamentosFolha([]));
  }, [folhaSelecionada?.id]);

  // Candidato ativo e foto 3x4 do Google Drive (para checklists)
  const candidatoSelecionado = useMemo(
    () => candidatos.find((c) => c.id === candidatoId) ?? candidatos[0] ?? null,
    [candidatos, candidatoId]
  );

  const candidatosDoLote = useMemo(
    () => candidatos.filter((c) => c.id && loteCandidatoIds.includes(c.id)),
    [candidatos, loteCandidatoIds]
  );

  useEffect(() => {
    let cancelled = false;
    const precisaFoto =
      specAtual.camposRelevantes.includes('foto_3x4') &&
      custom.incluirFotoDrive &&
      driveConectado &&
      candidatoSelecionado;

    if (!precisaFoto) {
      setFotoCandDataUrl(null);
      return;
    }

    void buscarFotosCandidato(candidatoSelecionado)
      .then((res) => (res?.retrato ? obterUrlFoto(res.retrato) : null))
      .then((objUrl) => (objUrl ? converterObjectUrlParaDataUrl(objUrl) : null))
      .then((dataUrl) => {
        if (!cancelled) setFotoCandDataUrl(dataUrl);
      })
      .catch(() => {
        if (!cancelled) setFotoCandDataUrl(null);
      });

    return () => {
      cancelled = true;
    };
  }, [candidatoSelecionado?.id, specAtual.id, custom.incluirFotoDrive, driveConectado]);

  // Modelos filtrados pela categoria e busca
  const modelosFiltrados = useMemo(() => {
    const termo = buscaModelo.trim().toLowerCase();
    return CATALOGO_FORMULARIOS_PMRC.filter((m) => {
      if (categoria !== 'todos' && m.categoria !== categoria) return false;
      if (!termo) return true;
      return (
        m.titulo.toLowerCase().includes(termo) ||
        m.descricao.toLowerCase().includes(termo) ||
        m.tags.some((t) => t.toLowerCase().includes(termo))
      );
    });
  }, [categoria, buscaModelo]);

  // Candidatos filtrados no seletor
  const candidatosFiltrados = useMemo(() => {
    const termo = buscaCandidato.trim().toLowerCase();
    if (!termo) return candidatos.slice(0, 80);
    return candidatos
      .filter(
        (c) =>
          c.nome.toLowerCase().includes(termo) ||
          c.cargoNome.toLowerCase().includes(termo) ||
          c.cpf.includes(termo.replace(/\D/g, '')) ||
          (c.editalCodigo || '').toLowerCase().includes(termo)
      )
      .slice(0, 80);
  }, [candidatos, buscaCandidato]);

  // Secretarias e Supervisores únicos para filtros de Estágios
  const secretariasEstagio = useMemo(
    () =>
      Array.from(new Set(estagiarios.map((e) => e.secretaria).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b)
      ),
    [estagiarios]
  );

  const supervisoresEstagio = useMemo(() => {
    const nomes = new Set<string>();
    estagiarios.forEach((e) => {
      if (e.tutorNome) nomes.add(e.tutorNome);
    });
    tutores.forEach((t) => {
      if (t.nome) nomes.add(t.nome);
    });
    return Array.from(nomes).sort((a, b) => a.localeCompare(b));
  }, [estagiarios, tutores]);

  // Contexto completo passado ao gerador vetorial
  const contextoAtual = useMemo<PmrcFormContext>(() => {
    const estSel = estagiarioId ? estagiarios.find((e) => e.id === estagiarioId) ?? null : null;
    const apSel = apenadoId ? apenados.find((a) => a.id === apenadoId) ?? null : apenados[0] ?? null;
    return {
      candidato: candidatoSelecionado,
      candidatosLote: candidatosDoLote,
      fotoCandidatoDataUrl: fotoCandDataUrl,
      estagiario: estSel,
      contratosEstagiario,
      estagiarios,
      tutores,
      folhaEstagio: folhaSelecionada,
      lancamentosFolha,
      apenado: apSel,
      configs,
      custom,
    };
  }, [
    candidatoSelecionado,
    candidatosDoLote,
    fotoCandDataUrl,
    estagiarioId,
    estagiarios,
    contratosEstagiario,
    tutores,
    folhaSelecionada,
    lancamentosFolha,
    apenadoId,
    apenados,
    configs,
    custom,
  ]);

  // Gera e atualiza o PDF em tempo real no Visualizador na Tela (debounce 220ms)
  useEffect(() => {
    let cancelled = false;
    setGerandoPdf(true);
    const timer = setTimeout(() => {
      void gerarDocumentoPmrc(formId, contextoAtual)
        .then((res) => {
          if (!cancelled) setDocAtual(res);
        })
        .catch((err) => {
          if (!cancelled) {
            onNotify('erro', err instanceof Error ? err.message : 'Erro ao gerar PDF.');
          }
        })
        .finally(() => {
          if (!cancelled) setGerandoPdf(false);
        });
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [formId, contextoAtual]);

  function toggleLoteCandidato(id: string) {
    setLoteCandidatoIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function handleCopiarSeiAtual() {
    if (!docAtual) return;
    const ok = await copiarHtmlParaSEI(docAtual.titulo, docAtual.textoSei, custom.seiNup || undefined);
    onNotify(
      ok ? 'sucesso' : 'erro',
      ok
        ? 'HTML limpo copiado! Cole diretamente no editor do SEI.'
        : 'Não foi possível copiar para a área de transferência.'
    );
  }

  async function handleSalvarNaCentral() {
    if (!docAtual) return;
    setSalvandoCentral(true);
    try {
      const moduloMap: Record<PmrcFormCategory, ModuloRH> = {
        cartas_checklists: 'concursos',
        declaracoes_termos: 'concursos',
        convocacao_memorandos: 'concursos',
        estagios_relatorios: 'estagios',
        apenados_expedientes: 'apenados',
      };
      await emitirDocumentoComVinculoCandidato({
        documento: {
          modulo: moduloMap[specAtual.categoria],
          tipoDocumento: specAtual.tituloCurto,
          numero: custom.numeroDocumento || undefined,
          ano: custom.anoDocumento,
          seiNup: custom.seiNup || candidatoSelecionado?.seiNup || undefined,
          secretaria:
            custom.secretariaDestino ||
            candidatoSelecionado?.secretariaDestino ||
            custom.filtroSecretariaEstagio ||
            undefined,
          assunto: `${docAtual.titulo} — ${docAtual.subtitulo}`,
          textoHtml: docAtual.textoSei,
          candidatoId:
            specAtual.targetMode === 'candidato_unico' ? candidatoSelecionado?.id : undefined,
          candidatoNome:
            specAtual.targetMode === 'candidato_unico' ? candidatoSelecionado?.nome : undefined,
          editalCodigo:
            specAtual.targetMode === 'candidato_unico'
              ? candidatoSelecionado?.editalCodigo
              : undefined,
          dataEmissao: custom.dataEmissaoIso,
          status: 'emitido',
        },
        candidato:
          specAtual.targetMode === 'candidato_unico' ? candidatoSelecionado ?? undefined : undefined,
      });
      onNotify('sucesso', `Documento "${specAtual.tituloCurto}" registrado no histórico da Central.`);
      await onDocumentoRegistrado();
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao registrar na Central.');
    } finally {
      setSalvandoCentral(false);
    }
  }

  const idExternoAtual = useMemo(() => {
    let alvoId = 'GERAL';
    if (specAtual.targetMode === 'candidato_unico' && candidatoSelecionado?.id) {
      alvoId = candidatoSelecionado.id.slice(0, 18);
    } else if (specAtual.targetMode === 'estagiario_unico' && estagiarioId) {
      alvoId = estagiarioId.slice(0, 18);
    } else if (specAtual.targetMode === 'apenado_unico' && apenadoId) {
      alvoId = apenadoId.slice(0, 18);
    } else if (specAtual.targetMode === 'candidatos_lote') {
      alvoId = `LOTE${candidatosDoLote.length}`;
    } else if (specAtual.targetMode === 'estagiarios_relatorio') {
      alvoId = `${custom.anoCompetencia}${String(custom.mesCompetencia).padStart(2, '0')}`;
    }
    const numSlug = custom.numeroDocumento ? `-${custom.numeroDocumento.replace(/[^a-zA-Z0-9]/g, '')}` : '';
    return `SGRH-${formId}-${alvoId}${numSlug}-${custom.dataEmissaoIso}`.slice(0, 110);
  }, [
    specAtual.targetMode,
    candidatoSelecionado?.id,
    estagiarioId,
    apenadoId,
    candidatosDoLote.length,
    custom.anoCompetencia,
    custom.mesCompetencia,
    custom.numeroDocumento,
    custom.dataEmissaoIso,
    formId,
  ]);

  const protocoloDocsPmrcAtual = useMemo(() => {
    void envioVersao;
    return obterRegistroEnvioDocsPmrc(idExternoAtual)?.protocolo ?? null;
  }, [idExternoAtual, envioVersao]);

  function montarDraftAtualDocsPmrc(): PmrcBridgeDraftInput | null {
    if (!docAtual) return null;
    const inferido = inferirCategoriaPmrcPorTipo(specAtual.titulo);
    const estSel = estagiarioId ? estagiarios.find((e) => e.id === estagiarioId) ?? null : null;
    const apSel = apenadoId ? apenados.find((a) => a.id === apenadoId) ?? null : null;
    const nomeAlvo =
      specAtual.targetMode === 'estagiario_unico'
        ? estSel?.nome || ''
        : specAtual.targetMode === 'apenado_unico'
          ? apSel?.nome || ''
          : candidatoSelecionado?.nome || '';
    const cargoAlvo =
      specAtual.targetMode === 'estagiario_unico'
        ? estSel?.curso || 'Estagiário'
        : specAtual.targetMode === 'apenado_unico'
          ? 'Prestador de Serviços à Comunidade'
          : candidatoSelecionado?.cargoNome || '';
    const secretariaAlvo =
      custom.secretariaDestino ||
      estSel?.secretaria ||
      apSel?.secretariaLotacao ||
      candidatoSelecionado?.secretariaDestino ||
      custom.filtroSecretariaEstagio ||
      'Secretaria Municipal de Administração';

    return {
      idExterno: idExternoAtual,
      numeroExterno: custom.numeroDocumento
        ? `${custom.numeroDocumento}/${custom.anoDocumento}`
        : String(custom.anoDocumento),
      titulo: docAtual.titulo,
      assunto: `${docAtual.titulo} — ${docAtual.subtitulo}`,
      processoSei: custom.seiNup || candidatoSelecionado?.seiNup || '',
      secretaria: secretariaAlvo,
      categoriaOrigem: inferido.categoriaOrigem,
      tipoDocumentoSugerido: inferido.tipoDocumentoSugerido,
      servidorAlvo: {
        nome: nomeAlvo,
        matricula: '',
        cargo: cargoAlvo,
      },
      dataDocumento: custom.dataEmissaoIso,
      conteudoTexto: docAtual.textoSei,
      dadosEstruturados: {
        tipoMovimentacao: specAtual.tituloCurto,
        lotacao: secretariaAlvo,
        vinculo:
          specAtual.categoria === 'estagios_relatorios'
            ? 'Estagiário (Lei 11.788/2008)'
            : specAtual.categoria === 'apenados_expedientes'
              ? 'Prestação de Serviços à Comunidade (TJ-RJ)'
              : 'Servidor / Candidato PMRC',
      },
      pdfNomeArquivo: docAtual.nomeArquivo,
      pdfBlob: docAtual.blob,
    };
  }

  function handleEnviarAtualDocsPmrc() {
    const draft = montarDraftAtualDocsPmrc();
    if (draft) onAbrirDocsPmrc(draft);
  }

  async function handleExportarAtualPacoteJson() {
    const draft = montarDraftAtualDocsPmrc();
    if (!draft) return;
    setExportandoJson(true);
    try {
      const res = await exportarPacoteOfflinePmrcJson(montarPayloadInicialPmrc(draft), draft.pdfBlob);
      onNotify(
        'sucesso',
        `Pacote offline ${res.nomeArquivo} baixado (${
          res.incluiuPdfBase64 ? 'com PDF embutido' : 'metadados + texto'
        }).`
      );
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao exportar .pmrc.json.');
    } finally {
      setExportandoJson(false);
    }
  }

  async function handleBaixarKitZip(kitId: PmrcZipKitId) {
    setGerandoKitId(kitId);
    try {
      // Se for Kit de Estágios e ainda não carregou estágios, carrega antes de empacotar!
      let ctxUso = contextoAtual;
      if (kitId === 'kit_transparencia_estagios' && !estagiosCarregados) {
        const [ests, tuts, fls] = await Promise.all([
          listarEstagiarios(400),
          listarTutores(150),
          listarFolhasEstagio(36),
        ]);
        setEstagiarios(ests);
        setTutores(tuts);
        setFolhas(fls);
        setEstagiosCarregados(true);
        const comp = `${custom.anoCompetencia}-${String(custom.mesCompetencia).padStart(2, '0')}`;
        const fl = fls.find((f) => f.competencia === comp) ?? fls[0] ?? null;
        const lancs = fl?.id ? await listarLancamentosFolha(fl.id) : [];
        setLancamentosFolha(lancs);
        ctxUso = {
          ...contextoAtual,
          estagiarios: ests,
          tutores: tuts,
          folhaEstagio: fl,
          lancamentosFolha: lancs,
        };
      }

      const res = await gerarPacoteZipPmrc(kitId, ctxUso);
      baixarBlob(res.blob, res.nomeArquivo);
      await registrarAuditoriaLGPD({
        acao: 'exportar_zip',
        entidade: 'documentos_rh',
        resumo: `Exportado pacote ${kitId} (${res.quantidade} PDFs)`,
      });
      onNotify('sucesso', `Pacote ZIP gerado com ${res.quantidade} PDFs oficiais!`);
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao gerar pacote ZIP.');
    } finally {
      setGerandoKitId(null);
    }
  }

  return (
    <div className="space-y-4">
      {/* Faixa de Categorias + Pacotes ZIP em 1 Clique */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-3">
        <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 pb-3">
          {CATEGORIAS_PMRC_DOCS.map((cat) => {
            const active = categoria === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setCategoria(cat.id);
                  if (cat.id !== 'todos') {
                    const primeiro = CATALOGO_FORMULARIOS_PMRC.find((m) => m.categoria === cat.id);
                    if (primeiro) setFormId(primeiro.id);
                  }
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        {/* Barra de Pacotes ZIP 1-Clique */}
        <div
          data-tip="btn-kits-zip"
          className="flex flex-col lg:flex-row lg:items-center justify-between gap-2"
        >
          <span className="text-xs font-semibold text-slate-600 uppercase tracking-wide flex items-center gap-1.5 shrink-0">
            <FileArchive className="w-3.5 h-3.5 text-blue-900" />
            Pacotes ZIP (1 clique):
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {KITS_ZIP_PMRC.map((kit) => (
              <button
                key={kit.id}
                type="button"
                disabled={gerandoKitId !== null}
                onClick={() => void handleBaixarKitZip(kit.id)}
                title={kit.descricao}
                className="px-2.5 py-1.5 text-xs font-medium text-blue-950 bg-blue-50 hover:bg-blue-100 border border-blue-200 disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                {gerandoKitId === kit.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileArchive className="w-3.5 h-3.5 text-blue-800" />
                )}
                {kit.titulo}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Layout Split-Screen: Esquerda (Catálogo + Dados + Campos) | Direita (Visualizador PDF Live) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* COLUNA ESQUERDA — CONTROLE E SELEÇÃO */}
        <div className="xl:col-span-5 space-y-4">
          {/* 1. Catálogo de Modelos */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800 uppercase tracking-wide">
                1. Modelo Oficial ({modelosFiltrados.length})
              </span>
              <div className="relative w-48">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  data-tip="filtro-docs-busca"
                  value={buscaModelo}
                  onChange={(e) => setBuscaModelo(e.target.value)}
                  placeholder="Filtrar formulário..."
                  className="w-full pl-8 pr-2.5 py-1 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-1 focus:ring-blue-900"
                />
              </div>
            </div>
            <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
              {modelosFiltrados.map((m) => {
                const selected = m.id === formId;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setFormId(m.id)}
                    className={`w-full text-left px-3.5 py-2.5 transition-colors flex items-start justify-between gap-2 ${
                      selected
                        ? 'bg-blue-50/90 border-l-4 border-l-blue-900'
                        : 'hover:bg-slate-50 border-l-4 border-l-transparent'
                    }`}
                  >
                    <div className="min-w-0">
                      <p
                        className={`text-xs font-semibold truncate ${
                          selected ? 'text-blue-950' : 'text-slate-900'
                        }`}
                      >
                        {m.titulo}
                      </p>
                      <p className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">
                        {m.descricao}
                      </p>
                    </div>
                    <span className="text-[10px] font-mono text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded shrink-0">
                      {m.paginasEstimadas}
                    </span>
                  </button>
                );
              })}
              {modelosFiltrados.length === 0 && (
                <p className="p-4 text-xs text-center text-slate-500">
                  Nenhum modelo encontrado para "{buscaModelo}".
                </p>
              )}
            </div>
          </div>

          {/* 2. Vínculo com Dados Reais (Candidato / Lote / Estagiário / Apenado) */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800 uppercase tracking-wide flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-blue-900" />
                2. Dados Preenchidos Automaticamente
              </span>
              <span className="text-[11px] font-mono text-slate-500">
                {specAtual.orientacao === 'paisagem' ? 'A4 Paisagem' : 'A4 Retrato'}
              </span>
            </div>

            {/* MODO CANDIDATO ÚNICO */}
            {specAtual.targetMode === 'candidato_unico' && (
              <div className="space-y-2.5">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={buscaCandidato}
                    onChange={(e) => setBuscaCandidato(e.target.value)}
                    placeholder="Buscar candidato por nome, CPF ou cargo..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <select
                  value={candidatoSelecionado?.id || ''}
                  onChange={(e) => setCandidatoId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-medium text-slate-800"
                >
                  {candidatosFiltrados.length === 0 && (
                    <option value="">Modelo em branco (nenhum candidato encontrado)</option>
                  )}
                  {candidatosFiltrados.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome} — {c.cargoNome} ({c.cpfMascarado})
                    </option>
                  ))}
                </select>
                {candidatoSelecionado && (
                  <div className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      <strong>Edital:</strong> {candidatoSelecionado.editalCodigo || '—'}
                      {candidatoSelecionado.posicaoAmpla ? ` • ${candidatoSelecionado.posicaoAmpla}º Geral` : ''}
                      {candidatoSelecionado.posicaoCotaRacial ? ` • ${candidatoSelecionado.posicaoCotaRacial}º Cota` : ''}
                    </span>
                    {specAtual.camposRelevantes.includes('foto_3x4') && (
                      <label className="inline-flex items-center gap-1.5 text-blue-900 font-medium cursor-pointer">
                        <input
                          type="checkbox"
                          checked={custom.incluirFotoDrive}
                          onChange={(e) =>
                            setCustom((prev) => ({ ...prev, incluirFotoDrive: e.target.checked }))
                          }
                          className="rounded border-slate-300"
                        />
                        Foto 3x4 do Drive
                      </label>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* MODO LOTE DE CANDIDATOS */}
            {specAtual.targetMode === 'candidatos_lote' && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="text-xs text-slate-600">
                    <strong>{candidatosDoLote.length}</strong> selecionado(s) para o lote
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setLoteCandidatoIds(
                          candidatos
                            .filter((c) => c.convocado || c.status === 'convocado')
                            .slice(0, 25)
                            .map((c) => c.id || '')
                            .filter(Boolean)
                        )
                      }
                      className="px-2 py-1 text-[11px] font-medium bg-blue-50 text-blue-900 hover:bg-blue-100 rounded"
                    >
                      Convocados
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setLoteCandidatoIds(
                          candidatos
                            .filter(
                              (c) =>
                                c.status === 'desistente' ||
                                c.status === 'nao_compareceu' ||
                                c.naoCompareceu
                            )
                            .slice(0, 25)
                            .map((c) => c.id || '')
                            .filter(Boolean)
                        )
                      }
                      className="px-2 py-1 text-[11px] font-medium bg-amber-50 text-amber-900 hover:bg-amber-100 rounded"
                    >
                      Desist./Ausentes
                    </button>
                    <button
                      type="button"
                      onClick={() => setLoteCandidatoIds([])}
                      className="px-2 py-1 text-[11px] font-medium bg-slate-100 text-slate-600 hover:bg-slate-200 rounded"
                    >
                      Limpar
                    </button>
                  </div>
                </div>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={buscaCandidato}
                    onChange={(e) => setBuscaCandidato(e.target.value)}
                    placeholder="Buscar para adicionar ao lote..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <div className="max-h-40 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {candidatosFiltrados.slice(0, 35).map((c) => {
                    const checked = Boolean(c.id && loteCandidatoIds.includes(c.id));
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => c.id && toggleLoteCandidato(c.id)}
                        className={`w-full px-2.5 py-1.5 text-left text-xs flex items-center gap-2 ${
                          checked ? 'bg-blue-50/70 text-blue-950' : 'hover:bg-slate-50 text-slate-700'
                        }`}
                      >
                        {checked ? (
                          <CheckSquare className="w-3.5 h-3.5 text-blue-900 shrink-0" />
                        ) : (
                          <Square className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        )}
                        <span className="font-medium truncate flex-1">{c.nome}</span>
                        <span className="text-[10px] text-slate-500 truncate max-w-[110px]">
                          {c.cargoNome}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* MODO ESTAGIÁRIO ÚNICO OU RELATÓRIO DE ESTÁGIOS */}
            {(specAtual.targetMode === 'estagiario_unico' ||
              specAtual.targetMode === 'estagiarios_relatorio') && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Mês competência
                    </label>
                    <select
                      value={custom.mesCompetencia}
                      onChange={(e) =>
                        setCustom((prev) => ({ ...prev, mesCompetencia: Number(e.target.value) }))
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      {Array.from({ length: 12 }, (_, idx) => (
                        <option key={idx + 1} value={idx + 1}>
                          {String(idx + 1).padStart(2, '0')} — {nomeMesPTBR(idx + 1)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">Ano</label>
                    <input
                      type="number"
                      value={custom.anoCompetencia}
                      onChange={(e) =>
                        setCustom((prev) => ({ ...prev, anoCompetencia: Number(e.target.value) }))
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                {specAtual.targetMode === 'estagiario_unico' && (
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Estagiário (ou gere em lote por Secretaria)
                    </label>
                    <select
                      value={estagiarioId}
                      onChange={(e) => setEstagiarioId(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">
                        ★ TODOS OS ATIVOS DA SECRETARIA EM LOTE (1 pág/estagiário)
                      </option>
                      {estagiarios.map((est) => (
                        <option key={est.id} value={est.id}>
                          {est.nome} — {est.secretaria} ({est.status})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {specAtual.camposRelevantes.includes('filtros_estagio') && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Filtrar Secretaria
                      </label>
                      <select
                        value={custom.filtroSecretariaEstagio}
                        onChange={(e) =>
                          setCustom((prev) => ({ ...prev, filtroSecretariaEstagio: e.target.value }))
                        }
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="">Todas as Secretarias ({secretariasEstagio.length})</option>
                        {secretariasEstagio.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                    {formId === 'relacao_estagiarios_supervisor' && (
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Filtrar Supervisor
                        </label>
                        <select
                          value={custom.filtroSupervisorEstagio}
                          onChange={(e) =>
                            setCustom((prev) => ({
                              ...prev,
                              filtroSupervisorEstagio: e.target.value,
                            }))
                          }
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="">Todos os Supervisores</option>
                          {supervisoresEstagio.map((sup) => (
                            <option key={sup} value={sup}>
                              {sup}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                )}

                {specAtual.camposRelevantes.includes('lgpd_mascara') && (
                  <div className="inline-flex items-center gap-1.5 pt-1">
                    <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={custom.mascararCpfLgpd}
                        onChange={(e) =>
                          setCustom((prev) => ({ ...prev, mascararCpfLgpd: e.target.checked }))
                        }
                        className="rounded border-slate-300"
                      />
                      Mascarar CPF no relatório (LGPD — Portal da Transparência)
                    </label>
                    <HelpTooltip
                      title="Mascaramento LGPD"
                      text="Oculta dígitos do CPF (***.XXX.XXX-**) para relatórios destinados a publicação externa ou Portal da Transparência, conforme Lei nº 13.709/2018."
                    />
                  </div>
                )}
              </div>
            )}

            {/* MODO APENADO / SERVIÇOS COMUNITÁRIOS */}
            {specAtual.targetMode === 'apenado_unico' && (
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Prestador de Serviços à Comunidade (TJ-RJ)
                </label>
                <select
                  value={apenadoId}
                  onChange={(e) => setApenadoId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {apenados.length === 0 && <option value="">Modelo exemplo (nenhum cadastrado)</option>}
                  {apenados.map((ap) => (
                    <option key={ap.id} value={ap.id}>
                      {ap.nome} — Proc. {ap.processoJudicial} ({ap.status})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* 3. Personalizar Campos Específicos do Documento */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => setMostrarCamposAvancados((v) => !v)}
              className="w-full px-4 py-3 bg-slate-50 hover:bg-slate-100/80 flex items-center justify-between text-left"
            >
              <span className="text-xs font-semibold text-slate-800 uppercase tracking-wide flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5 text-blue-900" />
                3. Personalizar Campos &amp; Assinaturas
              </span>
              {mostrarCamposAvancados ? (
                <ChevronUp className="w-4 h-4 text-slate-500" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-500" />
              )}
            </button>

            <div className="p-4 space-y-3 border-t border-slate-100">
              {/* Campos rápidos sempre visíveis conforme tipo do formulário */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Data de emissão
                  </label>
                  <input
                    type="date"
                    value={custom.dataEmissaoIso}
                    onChange={(e) => setCustom((p) => ({ ...p, dataEmissaoIso: e.target.value }))}
                    className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="flex items-center gap-1 text-[11px] font-medium text-slate-600 mb-1">
                    <span>Processo SEI (NUP)</span>
                    <HelpTooltip
                      title="Número Único de Protocolo (SEI)"
                      text="Informe o número do processo administrativo no SEI. Ele é inserido automaticamente no cabeçalho do PDF, no HTML SEI e no envio ao Docs PMRC."
                    />
                  </label>
                  <input
                    data-tip="campo-processo-sei"
                    value={custom.seiNup}
                    onChange={(e) => setCustom((p) => ({ ...p, seiNup: e.target.value }))}
                    placeholder="Ex: SEI-010001/..."
                    className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {specAtual.camposRelevantes.includes('secretaria') && (
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Secretaria Municipal de destino
                  </label>
                  <input
                    value={custom.secretariaDestino}
                    onChange={(e) => setCustom((p) => ({ ...p, secretariaDestino: e.target.value }))}
                    placeholder={candidatoSelecionado?.secretariaDestino || 'Ex: Secretaria Municipal de Educação'}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              )}

              {specAtual.camposRelevantes.includes('memorando') && (
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Nº Memorando / Ofício
                    </label>
                    <input
                      value={custom.numeroDocumento}
                      onChange={(e) => setCustom((p) => ({ ...p, numeroDocumento: e.target.value }))}
                      placeholder="Ex: 042"
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">Ano</label>
                    <input
                      type="number"
                      value={custom.anoDocumento}
                      onChange={(e) => setCustom((p) => ({ ...p, anoDocumento: Number(e.target.value) }))}
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              )}

              {specAtual.camposRelevantes.includes('comparecimento') && (
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Data comparecimento
                    </label>
                    <input
                      type="date"
                      value={custom.dataComparecimentoIso}
                      onChange={(e) =>
                        setCustom((p) => ({ ...p, dataComparecimentoIso: e.target.value }))
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Horário
                    </label>
                    <input
                      value={custom.horarioComparecimento}
                      onChange={(e) =>
                        setCustom((p) => ({ ...p, horarioComparecimento: e.target.value }))
                      }
                      placeholder="09:00"
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              )}

              {specAtual.camposRelevantes.includes('substituicao') && (
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <p className="text-[11px] font-semibold text-blue-900">
                    Dados do Processo e Substituição
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      value={custom.numeroProcessoAdm}
                      onChange={(e) => setCustom((p) => ({ ...p, numeroProcessoAdm: e.target.value }))}
                      placeholder="Nº Processo"
                      className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                    <input
                      value={custom.folhaProcessoAdm}
                      onChange={(e) => setCustom((p) => ({ ...p, folhaProcessoAdm: e.target.value }))}
                      placeholder="Fls."
                      className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                    <input
                      value={custom.prazoContratoTexto}
                      onChange={(e) => setCustom((p) => ({ ...p, prazoContratoTexto: e.target.value }))}
                      placeholder="Prazo (06 meses)"
                      className="px-2 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      value={custom.substituidoNome}
                      onChange={(e) => setCustom((p) => ({ ...p, substituidoNome: e.target.value }))}
                      placeholder="Servidor(a) substituído(a)"
                      className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                    <input
                      value={custom.substituidoMatricula}
                      onChange={(e) =>
                        setCustom((p) => ({ ...p, substituidoMatricula: e.target.value }))
                      }
                      placeholder="Matrícula substituído"
                      className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                  <input
                    value={custom.substituidoMotivo}
                    onChange={(e) => setCustom((p) => ({ ...p, substituidoMotivo: e.target.value }))}
                    placeholder="Motivo / Licença"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              )}

              {specAtual.camposRelevantes.includes('comissao_afro') && (
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <p className="text-[11px] font-semibold text-blue-900">
                    Comissão de Heteroidentificação
                  </p>
                  <input
                    value={custom.comissaoPortaria}
                    onChange={(e) => setCustom((p) => ({ ...p, comissaoPortaria: e.target.value }))}
                    placeholder="Portaria nº 452/2019"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                  <input
                    value={custom.comissaoMembro1}
                    onChange={(e) => setCustom((p) => ({ ...p, comissaoMembro1: e.target.value }))}
                    placeholder="Membro 1 — Matrícula"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                  <input
                    value={custom.comissaoMembro2}
                    onChange={(e) => setCustom((p) => ({ ...p, comissaoMembro2: e.target.value }))}
                    placeholder="Membro 2 — Matrícula"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                  <input
                    value={custom.comissaoMembro3}
                    onChange={(e) => setCustom((p) => ({ ...p, comissaoMembro3: e.target.value }))}
                    placeholder="Membro 3 — Matrícula"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              )}

              {/* Campos expandidos opcionais (Assinantes, Portarias, Banco, RG/NIS) */}
              {mostrarCamposAvancados && (
                <div className="space-y-2.5 pt-3 border-t border-slate-200">
                  <p className="text-[11px] font-semibold text-slate-700 uppercase">
                    Assinantes, Portarias &amp; Dados Complementares
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Órgão Exp. RG</label>
                      <input
                        value={custom.orgaoExpedidorRg}
                        onChange={(e) => setCustom((p) => ({ ...p, orgaoExpedidorRg: e.target.value }))}
                        className="w-full px-2 py-1 text-xs border border-slate-300 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">NIS / PIS-PASEP</label>
                      <input
                        value={custom.nisPisPasep}
                        onChange={(e) => setCustom((p) => ({ ...p, nisPisPasep: e.target.value }))}
                        className="w-full px-2 py-1 text-xs border border-slate-300 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Chefe DRH</label>
                      <input
                        value={custom.chefeRhNome}
                        onChange={(e) => setCustom((p) => ({ ...p, chefeRhNome: e.target.value }))}
                        className="w-full px-2 py-1 text-xs border border-slate-300 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Prefeito Municipal</label>
                      <input
                        value={custom.prefeitoNome}
                        onChange={(e) => setCustom((p) => ({ ...p, prefeitoNome: e.target.value }))}
                        className="w-full px-2 py-1 text-xs border border-slate-300 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Decreto Homolog.</label>
                      <input
                        value={custom.decretoHomologacao}
                        onChange={(e) =>
                          setCustom((p) => ({ ...p, decretoHomologacao: e.target.value }))
                        }
                        className="w-full px-2 py-1 text-xs border border-slate-300 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Portaria Prazo</label>
                      <input
                        value={custom.portariaPrazo}
                        onChange={(e) => setCustom((p) => ({ ...p, portariaPrazo: e.target.value }))}
                        className="w-full px-2 py-1 text-xs border border-slate-300 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Banco (Abertura)</label>
                      <input
                        value={custom.bancoNome}
                        onChange={(e) => setCustom((p) => ({ ...p, bancoNome: e.target.value }))}
                        className="w-full px-2 py-1 text-xs border border-slate-300 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Portaria Exames</label>
                      <input
                        value={custom.portariaExames}
                        onChange={(e) => setCustom((p) => ({ ...p, portariaExames: e.target.value }))}
                        className="w-full px-2 py-1 text-xs border border-slate-300 rounded"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* COLUNA DIREITA — VISUALIZADOR DE PDF LIVE NA TELA */}
        <div className="xl:col-span-7 xl:sticky xl:top-4">
          <PdfOnScreenViewer
            blob={docAtual?.blob ?? null}
            nomeArquivo={docAtual?.nomeArquivo ?? 'documento_pmrc.pdf'}
            titulo={docAtual?.titulo ?? specAtual.titulo}
            subtitulo={docAtual?.subtitulo ?? specAtual.descricao}
            loading={gerandoPdf}
            onCopiarSei={() => void handleCopiarSeiAtual()}
            onSalvarCentral={() => void handleSalvarNaCentral()}
            salvandoCentral={salvandoCentral}
            onEnviarDocsPmrc={handleEnviarAtualDocsPmrc}
            onExportarPacoteJson={() => void handleExportarAtualPacoteJson()}
            exportandoPacoteJson={exportandoJson}
            protocoloDocsPmrc={protocoloDocsPmrcAtual}
            onToggleExpand={() => setModalExpandido(true)}
            expanded={false}
          />
          {docAtual && (
            <div className="mt-2 px-1 flex items-center justify-between text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1">
                <FileText className="w-3.5 h-3.5 text-blue-900" />
                Arquivo: <span className="font-mono text-slate-700">{docAtual.nomeArquivo}</span>
              </span>
              <span>Atualização instantânea na tela conforme seleção</span>
            </div>
          )}
        </div>
      </div>

      {/* Modal Fullscreen do Visualizador */}
      <PdfPreviewModal
        aberto={modalExpandido}
        blob={docAtual?.blob ?? null}
        nomeArquivo={docAtual?.nomeArquivo ?? 'documento_pmrc.pdf'}
        titulo={docAtual?.titulo ?? specAtual.titulo}
        subtitulo={docAtual?.subtitulo}
        onCopiarSei={() => void handleCopiarSeiAtual()}
        onEnviarDocsPmrc={handleEnviarAtualDocsPmrc}
        onExportarPacoteJson={() => void handleExportarAtualPacoteJson()}
        protocoloDocsPmrc={protocoloDocsPmrcAtual}
        onClose={() => setModalExpandido(false)}
      />
    </div>
  );
}
