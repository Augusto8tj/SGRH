import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Download,
  Copy,
  UserCheck,
  Eye,
  EyeOff,
  X,
  Loader2,
  CheckCircle2,
  Send,
} from 'lucide-react';
import type {
  Candidato,
  CargoVaga,
  ConfiguracaoRH,
  ServidorAdmissao,
  StatusCandidato,
} from '../types/database.ts';
import {
  empossarCandidatoComPonteSGEP,
  listarCandidatos,
  listarCargosVagas,
  listarConfiguracoesRH,
  listarServidoresAdmissoes,
  registrarAuditoriaLGPD,
  salvarCandidato,
} from '../services/rhRepository.ts';
import {
  classificarCandidatosPorLista,
  formatarCPF,
  formatarDataBR,
  formatarDataExtensoPTBR,
  hojeISO,
  validarCPF,
  validarExclusividadePresenca,
} from '../services/domainRules.ts';
import {
  baixarBlob,
  copiarTextoPlano,
  gerarPdfAdmissional,
  gerarPdfTextoOficial,
  gerarZipPacoteAdmissional,
  interpolarTemplate,
} from '../services/documentEngine.ts';
import {
  CATALOGO_MODELOS_PADRAO,
  OITO_DOCUMENTOS_ADMISSIONAIS,
  type DocumentoAdmissionalSpec,
} from '../services/templatesCatalog.ts';
import { DocsPmrcBridgeModal } from '../components/DocsPmrcBridgeModal.tsx';
import {
  inferirCategoriaPmrcPorTipo,
  type PmrcBridgeDraftInput,
} from '../services/docsPmrcBridge.ts';

interface ConcursosPageProps {
  onNotify: (tipo: 'sucesso' | 'erro' | 'info', texto: string) => void;
  onContextSummary: (summary: string) => void;
}

const STATUS_LABELS: Record<StatusCandidato, string> = {
  habilitado: 'Habilitado',
  convocado: 'Convocado',
  compareceu: 'Compareceu',
  nao_compareceu: 'Não compareceu',
  desistente: 'Desistente',
  documentacao_pendente: 'Doc. pendente',
  apto_posse: 'Apto p/ posse',
  empossado: 'Empossado',
  reclassificado: 'Reclassificado',
  eliminado: 'Eliminado',
};

const EMPTY_FORM = {
  editalCodigo: 'MUNICÍPIO DE RIO CLARO - CONCURSO PÚBLICO - 01/2023',
  inscricao: '',
  nome: '',
  cpf: '',
  rg: '',
  dataNascimento: '',
  sexo: '',
  email: '',
  telefone: '',
  endereco: '',
  cargoId: '',
  cargoNome: '',
  posicaoAmpla: '',
  posicaoCotaRacial: '',
  posicaoPcd: '',
  notaFinal: '',
  status: 'habilitado' as StatusCandidato,
  convocado: false,
  compareceu: false,
  naoCompareceu: false,
  documentacaoOk: false,
  exameMedicoOk: false,
  tipoConvocacao: 'nao_convocado' as Candidato['tipoConvocacao'],
  processoSolicitacao: '',
  seiNup: '',
  secretariaDestino: '',
  numeracaoConvocacao: '',
  eventoComparecimento: '',
  observacoes: '',
};

export function ConcursosPage({ onNotify, onContextSummary }: ConcursosPageProps) {
  const [loading, setLoading] = useState(true);
  const [candidatos, setCandidatos] = useState<Candidato[]>([]);
  const [cargos, setCargos] = useState<CargoVaga[]>([]);
  const [admissoes, setAdmissoes] = useState<ServidorAdmissao[]>([]);
  const [configs, setConfigs] = useState<Record<string, ConfiguracaoRH>>({});

  const [aba, setAba] = useState<'ampla' | 'cota_racial' | 'pcd' | 'sgep'>('ampla');
  const [busca, setBusca] = useState('');
  const [revelarCpfIds, setRevelarCpfIds] = useState<Record<string, boolean>>({});
  const [exportandoZipId, setExportandoZipId] = useState<string | null>(null);
  const [candPickerPmrc, setCandPickerPmrc] = useState<Candidato | null>(null);
  const [preparandoPmrcKey, setPreparandoPmrcKey] = useState<string | null>(null);
  const [pmrcDraft, setPmrcDraft] = useState<PmrcBridgeDraftInput | null>(null);

  // Drawer de Cadastro/Edição
  const [modalAberto, setModalAberto] = useState(false);
  const [editId, setEditId] = useState<string | undefined>(undefined);
  const [form, setForm] = useState(EMPTY_FORM);
  const [salvando, setSalvando] = useState(false);

  // Modal de Posse + Ponte SGEP
  const [candidatoPosse, setCandidatoPosse] = useState<Candidato | null>(null);
  const [posseForm, setPosseForm] = useState({
    matricula: '',
    regimeJuridico: 'estatutario' as 'estatutario' | 'temporario' | 'comissionado',
    dataNomeacao: hojeISO(),
    dataPosse: hojeISO(),
    dataExercicio: hojeISO(),
    secretaria: '',
    seiNup: '',
  });
  const [salvandoPosse, setSalvandoPosse] = useState(false);

  async function carregar() {
    setLoading(true);
    try {
      const [cands, crgs, adms, cfgs] = await Promise.all([
        listarCandidatos(400),
        listarCargosVagas(300),
        listarServidoresAdmissoes(200),
        listarConfiguracoesRH(),
      ]);
      setCandidatos(cands);
      setCargos(crgs);
      setAdmissoes(adms);
      setConfigs(cfgs);
      onContextSummary(
        `Tela Concursos e Candidatos com ${cands.length} candidatos (${cands.filter((c) => c.convocado).length} convocados) e ${adms.length} servidores na ponte SGEP.`
      );
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao carregar candidatos.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void carregar();
  }, []);

  const listaFiltrada = useMemo(() => {
    if (aba === 'sgep') return [];
    const ordenada = classificarCandidatosPorLista(candidatos, aba);
    const q = busca.trim().toLowerCase();
    if (!q) return ordenada;
    return ordenada.filter(
      (c) =>
        c.nome.toLowerCase().includes(q) ||
        c.cargoNome.toLowerCase().includes(q) ||
        c.editalCodigo.toLowerCase().includes(q) ||
        c.cpf.includes(q.replace(/\D/g, ''))
    );
  }, [candidatos, aba, busca]);

  function abrirNovo() {
    setEditId(undefined);
    setForm(EMPTY_FORM);
    setModalAberto(true);
  }

  function abrirEdicao(c: Candidato) {
    setEditId(c.id);
    setForm({
      editalCodigo: c.editalCodigo,
      inscricao: c.inscricao ?? '',
      nome: c.nome,
      cpf: formatarCPF(c.cpf),
      rg: c.rg ?? '',
      dataNascimento: c.dataNascimento ?? '',
      sexo: c.sexo ?? '',
      email: c.email ?? '',
      telefone: c.telefone ?? '',
      endereco: c.endereco ?? '',
      cargoId: c.cargoId ?? '',
      cargoNome: c.cargoNome,
      posicaoAmpla: c.posicaoAmpla ? String(c.posicaoAmpla) : '',
      posicaoCotaRacial: c.posicaoCotaRacial ? String(c.posicaoCotaRacial) : '',
      posicaoPcd: c.posicaoPcd ? String(c.posicaoPcd) : '',
      notaFinal: c.notaFinal ? String(c.notaFinal) : '',
      status: c.status,
      convocado: c.convocado,
      compareceu: c.compareceu,
      naoCompareceu: c.naoCompareceu,
      documentacaoOk: c.documentacaoOk,
      exameMedicoOk: Boolean(c.exameMedicoOk),
      tipoConvocacao: c.tipoConvocacao,
      processoSolicitacao: c.processoSolicitacao ?? '',
      seiNup: c.seiNup ?? '',
      secretariaDestino: c.secretariaDestino ?? '',
      numeracaoConvocacao: c.numeracaoConvocacao ?? '',
      eventoComparecimento: c.eventoComparecimento ?? '',
      observacoes: c.observacoes ?? '',
    });
    setModalAberto(true);
  }

  // Regra legada Seleção111_AfterUpdate: exclusividade mútua com resolução imediata
  function handleTogglePresenca(campo: 'naoCompareceu' | 'compareceu' | 'documentacaoOk', valor: boolean) {
    setForm((prev) => {
      const next = { ...prev, [campo]: valor };
      if (campo === 'naoCompareceu' && valor) {
        next.compareceu = false;
        next.documentacaoOk = false;
        next.status = 'nao_compareceu';
      } else if ((campo === 'compareceu' || campo === 'documentacaoOk') && valor) {
        next.naoCompareceu = false;
        if (next.status === 'nao_compareceu') next.status = 'compareceu';
      }
      return next;
    });
  }

  async function handleSalvar(e: React.FormEvent) {
    e.preventDefault();
    if (!validarCPF(form.cpf)) {
      onNotify('erro', 'CPF inválido. Informe um CPF válido de 11 dígitos.');
      return;
    }
    const check = validarExclusividadePresenca({
      naoCompareceu: form.naoCompareceu,
      compareceu: form.compareceu,
      documentacaoOk: form.documentacaoOk,
    });
    if (!check.valido) {
      onNotify('erro', check.erro || 'Conflito nas marcações de presença.');
      return;
    }

    setSalvando(true);
    try {
      await salvarCandidato(
        {
          editalCodigo: form.editalCodigo,
          inscricao: form.inscricao || undefined,
          nome: form.nome,
          cpf: form.cpf,
          rg: form.rg || undefined,
          dataNascimento: form.dataNascimento || undefined,
          sexo: form.sexo || undefined,
          email: form.email || undefined,
          telefone: form.telefone || undefined,
          endereco: form.endereco || undefined,
          cargoId: form.cargoId || undefined,
          cargoNome: form.cargoNome,
          posicaoAmpla: form.posicaoAmpla ? Number(form.posicaoAmpla) : undefined,
          posicaoCotaRacial: form.posicaoCotaRacial ? Number(form.posicaoCotaRacial) : undefined,
          posicaoPcd: form.posicaoPcd ? Number(form.posicaoPcd) : undefined,
          notaFinal: form.notaFinal ? Number(form.notaFinal.replace(',', '.')) : undefined,
          status: form.status,
          convocado: form.convocado,
          compareceu: form.compareceu,
          naoCompareceu: form.naoCompareceu,
          documentacaoOk: form.documentacaoOk,
          exameMedicoOk: form.exameMedicoOk,
          tipoConvocacao: form.tipoConvocacao,
          processoSolicitacao: form.processoSolicitacao || undefined,
          seiNup: form.seiNup || undefined,
          secretariaDestino: form.secretariaDestino || undefined,
          numeracaoConvocacao: form.numeracaoConvocacao || undefined,
          eventoComparecimento: form.eventoComparecimento || undefined,
          observacoes: form.observacoes || undefined,
        },
        editId
      );
      setModalAberto(false);
      onNotify('sucesso', `Candidato ${form.nome} salvo com sucesso.`);
      await carregar();
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao salvar candidato.');
    } finally {
      setSalvando(false);
    }
  }

  async function handleAlternarCpf(c: Candidato) {
    if (!c.id) return;
    const novoEstado = !revelarCpfIds[c.id];
    setRevelarCpfIds((prev) => ({ ...prev, [c.id!]: novoEstado }));
    if (novoEstado) {
      await registrarAuditoriaLGPD({
        acao: 'revelar_cpf',
        entidade: 'candidatos',
        entidadeId: c.id,
        resumo: `CPF revelado temporariamente na tela para o candidato ${c.nome}`,
      });
    }
  }

  async function handleCopiarWhatsApp(c: Candidato) {
    const templatePadrao =
      CATALOGO_MODELOS_PADRAO.find((t) => t.codigo === 'whatsapp_convocacao')?.corpoTemplate ?? '';
    const msg = interpolarTemplate(templatePadrao, {
      CANDIDATO_NOME: c.nome,
      CARGO_NOME: c.cargoNome,
      EDITAL_CODIGO: c.editalCodigo,
      EVENTO_COMPARECIMENTO: c.eventoComparecimento || 'Conforme convocação oficial',
      DATA_EXTENSO: formatarDataExtensoPTBR(),
    });
    const ok = await copiarTextoPlano(msg);
    onNotify(
      ok ? 'sucesso' : 'erro',
      ok
        ? `Mensagem de WhatsApp de ${c.nome} copiada! Cole diretamente no WhatsApp.`
        : 'Não foi possível copiar para a área de transferência.'
    );
  }

  async function handleBaixarPacote8Pdfs(c: Candidato) {
    if (!c.id) return;
    setExportandoZipId(c.id);
    try {
      const { blob, nomeArquivo, quantidade } = await gerarZipPacoteAdmissional(c, {
        orgaoNome: configs.institucional_prefeitura?.orgaoNome,
        cnpj: configs.institucional_prefeitura?.cnpj,
        enderecoInstitucional: configs.institucional_prefeitura?.enderecoInstitucional,
        comissaoHeteroidentificacao: configs.comissao_heteroidentificacao?.textoConteudo,
        assinanteDiretorNome: configs.assinantes_oficiais?.assinanteDiretorNome,
        assinanteDiretorCargo: configs.assinantes_oficiais?.assinanteDiretorCargo,
      });
      baixarBlob(blob, nomeArquivo);
      await registrarAuditoriaLGPD({
        acao: 'exportar_zip',
        entidade: 'candidatos',
        entidadeId: c.id,
        resumo: `Exportado pacote admissional com ${quantidade} PDFs para ${c.nome}`,
      });
      onNotify('sucesso', `Pacote admissional (${quantidade} PDFs em .zip) gerado para ${c.nome}.`);
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao gerar pacote de PDFs.');
    } finally {
      setExportandoZipId(null);
    }
  }

  async function handleEnviarDocAdmissionalDocsPmrc(
    c: Candidato,
    spec: DocumentoAdmissionalSpec
  ) {
    const key = `${c.id}-${spec.codigoArquivo}`;
    setPreparandoPmrcKey(key);
    try {
      const pdfBlob = await gerarPdfAdmissional(spec, c, {
        orgaoNome: configs.institucional_prefeitura?.orgaoNome,
        cnpj: configs.institucional_prefeitura?.cnpj,
        enderecoInstitucional: configs.institucional_prefeitura?.enderecoInstitucional,
        comissaoHeteroidentificacao: configs.comissao_heteroidentificacao?.textoConteudo,
        assinanteDiretorNome: configs.assinantes_oficiais?.assinanteDiretorNome,
        assinanteDiretorCargo: configs.assinantes_oficiais?.assinanteDiretorCargo,
      });
      const inferido = inferirCategoriaPmrcPorTipo(spec.titulo);
      const nomeLimpo = c.nome.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 40);
      setCandPickerPmrc(null);
      setPmrcDraft({
        idExterno: `SGRH-ADM-${c.id || Date.now()}-${spec.codigoArquivo}`,
        numeroExterno: c.numeracaoConvocacao || '',
        titulo: `${spec.titulo} — ${c.nome}`,
        assunto: `${spec.titulo} (${c.cargoNome} — ${c.editalCodigo})`,
        processoSei: c.seiNup || c.processoSolicitacao || '',
        secretaria: c.secretariaDestino || 'Secretaria Municipal de Administração',
        categoriaOrigem: inferido.categoriaOrigem,
        tipoDocumentoSugerido: inferido.tipoDocumentoSugerido,
        servidorAlvo: {
          nome: c.nome,
          matricula: '',
          cargo: c.cargoNome,
        },
        dataDocumento: hojeISO(),
        conteudoTexto: [
          spec.titulo,
          spec.subtitulo,
          `Candidato(a): ${c.nome} | Cargo: ${c.cargoNome} | Edital: ${c.editalCodigo}`,
          ...spec.paragrafos,
        ].join('\n\n'),
        dadosEstruturados: {
          tipoMovimentacao: spec.titulo,
          lotacao: c.secretariaDestino || 'Secretaria Municipal de Administração',
          vinculo: 'Candidato em Processo Admissional',
          baseLegal: spec.subtitulo,
        },
        pdfNomeArquivo: `${nomeLimpo}_${spec.codigoArquivo}.pdf`,
        pdfBlob,
      });
    } catch (err) {
      onNotify(
        'erro',
        err instanceof Error ? err.message : 'Erro ao preparar documento admissional para o Docs PMRC.'
      );
    } finally {
      setPreparandoPmrcKey(null);
    }
  }

  async function handleEnviarTermoPosseDocsPmrc(adm: ServidorAdmissao) {
    const key = `posse-${adm.id || adm.nome}`;
    setPreparandoPmrcKey(key);
    try {
      const corpo = [
        `TERMO DE POSSE E ENTRADA EM EXERCÍCIO`,
        '',
        `Aos ${formatarDataExtensoPTBR(adm.dataPosse)}, na Divisão de Recursos Humanos da Prefeitura Municipal de Rio Claro/RJ, compareceu ${adm.nome.toUpperCase()} (CPF ${adm.cpfMascarado}), aprovado(a) no ${adm.editalCodigo || 'Concurso Público vigente'}, para tomar posse no cargo público de ${adm.cargoNome}, sob o regime jurídico ${adm.regimeJuridico}, matrícula nº ${adm.matricula || 'a atribuir'}, com lotação na ${adm.secretaria}.`,
        '',
        `Data de Posse: ${formatarDataBR(adm.dataPosse)}`,
        `Data de Entrada em Exercício: ${formatarDataBR(adm.dataExercicio)}`,
        adm.estagioProbatorioFimPrevisto
          ? `Término previsto do Estágio Probatório (+36 meses, Art. 41 CF/88): ${formatarDataBR(adm.estagioProbatorioFimPrevisto)}`
          : '',
        adm.seiNup ? `Processo SEI: ${adm.seiNup}` : '',
        '',
        `O(A) empossado(a) prestou o compromisso legal de bem e fielmente desempenhar as atribuições do cargo, nos termos do Estatuto dos Servidores Públicos Municipais de Rio Claro/RJ.`,
      ]
        .filter(Boolean)
        .join('\n');

      const pdfBlob = await gerarPdfTextoOficial({
        titulo: 'TERMO DE POSSE E ENTRADA EM EXERCÍCIO',
        subtitulo: `${adm.cargoNome} • ${adm.secretaria}`,
        corpo,
        config: {
          orgaoNome: configs.institucional_prefeitura?.orgaoNome,
          cnpj: configs.institucional_prefeitura?.cnpj,
          enderecoInstitucional: configs.institucional_prefeitura?.enderecoInstitucional,
        },
      });
      const nomeLimpo = adm.nome.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 40);
      setPmrcDraft({
        idExterno: `SGRH-POSSE-${adm.id || Date.now()}`,
        numeroExterno: adm.matricula || '',
        titulo: `Termo de Posse e Entrada em Exercício — ${adm.nome}`,
        assunto: `Posse e Exercício no cargo de ${adm.cargoNome} (${adm.secretaria})`,
        processoSei: adm.seiNup || '',
        secretaria: adm.secretaria,
        categoriaOrigem: 'TERMO_POSSE_EXERCICIO',
        tipoDocumentoSugerido: 'TERMO',
        servidorAlvo: {
          nome: adm.nome,
          matricula: adm.matricula || '',
          cargo: adm.cargoNome,
        },
        dataDocumento: adm.dataPosse || hojeISO(),
        conteudoTexto: corpo,
        dadosEstruturados: {
          tipoMovimentacao: 'Termo de Posse e Entrada em Exercício',
          vigenciaInicio: formatarDataBR(adm.dataExercicio),
          vigenciaFim: adm.estagioProbatorioFimPrevisto
            ? formatarDataBR(adm.estagioProbatorioFimPrevisto)
            : '',
          lotacao: adm.secretaria,
          vinculo:
            adm.regimeJuridico === 'estatutario'
              ? 'Estatutário Efetivo'
              : adm.regimeJuridico === 'comissionado'
                ? 'Cargo em Comissão'
                : 'Contrato Temporário',
          baseLegal: 'Art. 41 da CF/88 e Estatuto dos Servidores Públicos Municipais',
        },
        pdfNomeArquivo: `Termo_Posse_Exercicio_${nomeLimpo}.pdf`,
        pdfBlob,
      });
    } catch (err) {
      onNotify(
        'erro',
        err instanceof Error ? err.message : 'Erro ao gerar Termo de Posse para o Docs PMRC.'
      );
    } finally {
      setPreparandoPmrcKey(null);
    }
  }

  function abrirModalPosse(c: Candidato) {
    setCandidatoPosse(c);
    setPosseForm({
      matricula: '',
      regimeJuridico: 'estatutario',
      dataNomeacao: hojeISO(),
      dataPosse: hojeISO(),
      dataExercicio: hojeISO(),
      secretaria: c.secretariaDestino || 'Secretaria Municipal de Educação',
      seiNup: c.seiNup || c.processoSolicitacao || '',
    });
  }

  async function handleConfirmarPosse(e: React.FormEvent) {
    e.preventDefault();
    if (!candidatoPosse) return;
    setSalvandoPosse(true);
    try {
      await empossarCandidatoComPonteSGEP({
        candidato: candidatoPosse,
        matricula: posseForm.matricula || undefined,
        regimeJuridico: posseForm.regimeJuridico,
        dataNomeacao: posseForm.dataNomeacao || undefined,
        dataPosse: posseForm.dataPosse,
        dataExercicio: posseForm.dataExercicio,
        secretaria: posseForm.secretaria,
        seiNup: posseForm.seiNup || undefined,
      });
      setCandidatoPosse(null);
      onNotify(
        'sucesso',
        `Posse de ${candidatoPosse.nome} registrada e enviada à Ponte do Estágio Probatório (SGEP).`
      );
      await carregar();
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao registrar posse.');
    } finally {
      setSalvandoPosse(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Barra de Controles e Abas */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {(
            [
              ['ampla', `Ampla (${candidatos.length})`],
              [
                'cota_racial',
                `Cota Racial (${candidatos.filter((c) => (c.posicaoCotaRacial ?? 0) > 0).length})`,
              ],
              ['pcd', `PcD (${candidatos.filter((c) => (c.posicaoPcd ?? 0) > 0).length})`],
              ['sgep', `Ponte SGEP (${admissoes.length})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setAba(id)}
              className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                aba === id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          {aba !== 'sgep' && (
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar nome, cargo, edital ou CPF..."
                className="w-full sm:w-64 min-h-[40px] pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
              />
            </div>
          )}
          <button
            type="button"
            onClick={abrirNovo}
            className="min-h-[40px] px-4 py-2 bg-blue-900 hover:bg-blue-800 text-white text-sm font-medium rounded-lg inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors"
          >
            <Plus className="w-4 h-4" />
            Novo candidato
          </button>
        </div>
      </div>

      {/* Conteúdo Principal */}
      {aba === 'sgep' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              Servidores Empossados — Ponte de Estágio Probatório (SGEP)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Registros gerados na posse já com o marco legal de +36 meses (Art. 41 CF/88) prontos
              para sincronização com o sistema SGEP.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Servidor</th>
                  <th className="py-3 px-4">Cargo / Secretaria</th>
                  <th className="py-3 px-4">Matrícula · Regime</th>
                  <th className="py-3 px-4">Exercício</th>
                  <th className="py-3 px-4">Término Probatório (+36m)</th>
                  <th className="py-3 px-4">Situação SGEP</th>
                  <th className="py-3 px-4 text-right">Docs PMRC</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {admissoes.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500">
                      Nenhuma posse registrada ainda. Use o botão "Posse / SGEP" em um candidato
                      aprovado para criar o vínculo automaticamente.
                    </td>
                  </tr>
                ) : (
                  admissoes.map((adm) => {
                    const keyPosse = `posse-${adm.id || adm.nome}`;
                    return (
                      <tr key={adm.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <p className="font-medium text-slate-900">{adm.nome}</p>
                          <p className="text-xs font-mono text-slate-500 tabular-nums">
                            {adm.cpfMascarado} {adm.seiNup ? `· SEI ${adm.seiNup}` : ''}
                          </p>
                        </td>
                        <td className="py-3 px-4">
                          <p className="text-slate-900">{adm.cargoNome}</p>
                          <p className="text-xs text-slate-500">{adm.secretaria}</p>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-700 font-mono tabular-nums">
                          {adm.matricula || 'A gerar'} · {adm.regimeJuridico}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-slate-700 tabular-nums">
                          {formatarDataBR(adm.dataExercicio)}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs font-medium text-blue-900 tabular-nums">
                          {adm.estagioProbatorioFimPrevisto
                            ? formatarDataBR(adm.estagioProbatorioFimPrevisto)
                            : 'Não aplicável'}
                        </td>
                        <td className="py-3 px-4 text-xs font-medium text-emerald-700">
                          {adm.estagioProbatorioStatus === 'pendente_integracao'
                            ? 'Pronto para SGEP'
                            : adm.estagioProbatorioStatus}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            disabled={preparandoPmrcKey === keyPosse}
                            onClick={() => void handleEnviarTermoPosseDocsPmrc(adm)}
                            className="px-2.5 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-50 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            {preparandoPmrcKey === keyPosse ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Send className="w-3.5 h-3.5" />
                            )}
                            Termo Posse
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4 w-16">Pos.</th>
                  <th className="py-3 px-4">Candidato / CPF (LGPD)</th>
                  <th className="py-3 px-4">Cargo / Edital</th>
                  <th className="py-3 px-4">Situação / Presença</th>
                  <th className="py-3 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-500">
                      Carregando candidatos...
                    </td>
                  </tr>
                ) : listaFiltrada.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-500">
                      Nenhum candidato encontrado nesta lista. Cadastre manualmente ou utilize o
                      Importador de Planilhas.
                    </td>
                  </tr>
                ) : (
                  listaFiltrada.map((c) => {
                    const pos =
                      aba === 'cota_racial'
                        ? c.posicaoCotaRacial
                        : aba === 'pcd'
                          ? c.posicaoPcd
                          : c.posicaoAmpla;
                    const cpfVisivel = Boolean(c.id && revelarCpfIds[c.id]);

                    return (
                      <tr key={c.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono font-semibold text-slate-700 tabular-nums">
                          {pos ? `${pos}º` : '—'}
                        </td>
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => abrirEdicao(c)}
                            className="font-medium text-slate-900 hover:text-blue-900 text-left"
                          >
                            {c.nome}
                          </button>
                          <div className="flex items-center gap-2 text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                            <span>{cpfVisivel ? formatarCPF(c.cpf) : c.cpfMascarado}</span>
                            <button
                              type="button"
                              onClick={() => handleAlternarCpf(c)}
                              title={cpfVisivel ? 'Ocultar CPF' : 'Revelar CPF (auditoria LGPD)'}
                              className="text-slate-400 hover:text-slate-700"
                            >
                              {cpfVisivel ? (
                                <EyeOff className="w-3.5 h-3.5" />
                              ) : (
                                <Eye className="w-3.5 h-3.5" />
                              )}
                            </button>
                            {c.seiNup && <span>· SEI {c.seiNup}</span>}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <p className="text-slate-900">{c.cargoNome}</p>
                          <p className="text-xs text-slate-500 truncate max-w-xs">
                            {c.editalCodigo}
                          </p>
                        </td>
                        <td className="py-3 px-4">
                          <p
                            className={`text-xs font-semibold ${
                              c.status === 'empossado'
                                ? 'text-emerald-700'
                                : c.naoCompareceu || c.status === 'eliminado'
                                  ? 'text-red-700'
                                  : c.convocado
                                    ? 'text-blue-900'
                                    : 'text-slate-700'
                            }`}
                          >
                            {STATUS_LABELS[c.status]}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {[
                              c.convocado ? 'Convocado' : null,
                              c.compareceu ? 'Compareceu' : null,
                              c.naoCompareceu ? 'Faltoso' : null,
                              c.documentacaoOk ? 'Doc. OK' : null,
                            ]
                              .filter(Boolean)
                              .join(' · ') || 'Aguardando convocação'}
                          </p>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() => handleCopiarWhatsApp(c)}
                              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <Copy className="w-3.5 h-3.5" />
                              WhatsApp
                            </button>
                            <button
                              type="button"
                              onClick={() => handleBaixarPacote8Pdfs(c)}
                              disabled={exportandoZipId === c.id}
                              className="px-2.5 py-1.5 text-xs font-medium text-blue-900 hover:bg-blue-100 bg-blue-50 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              {exportandoZipId === c.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Download className="w-3.5 h-3.5" />
                              )}
                              8 PDFs (.zip)
                            </button>
                            <button
                              type="button"
                              onClick={() => setCandPickerPmrc(c)}
                              className="px-2.5 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <Send className="w-3.5 h-3.5" />
                              Docs PMRC
                            </button>
                            {c.status !== 'empossado' && (
                              <button
                                type="button"
                                onClick={() => abrirModalPosse(c)}
                                className="px-2.5 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100 bg-emerald-50 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                              >
                                <UserCheck className="w-3.5 h-3.5" />
                                Posse / SGEP
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal de Cadastro / Edição de Candidato */}
      {modalAberto && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl max-w-3xl w-full max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white">
              <h2 className="text-base font-semibold text-slate-900">
                {editId ? 'Editar Candidato' : 'Cadastrar Candidato'}
              </h2>
              <button
                type="button"
                onClick={() => setModalAberto(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSalvar} className="p-6 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nome completo *
                  </label>
                  <input
                    required
                    value={form.nome}
                    onChange={(e) => setForm({ ...form, nome: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">CPF *</label>
                  <input
                    required
                    value={form.cpf}
                    onChange={(e) => setForm({ ...form, cpf: e.target.value })}
                    placeholder="000.000.000-00"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">RG</label>
                  <input
                    value={form.rg}
                    onChange={(e) => setForm({ ...form, rg: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Edital / Processo Seletivo *
                  </label>
                  <input
                    required
                    value={form.editalCodigo}
                    onChange={(e) => setForm({ ...form, editalCodigo: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Cargo *</label>
                  <input
                    required
                    list="lista-cargos-pmrc"
                    value={form.cargoNome}
                    onChange={(e) => {
                      const nome = e.target.value;
                      const match = cargos.find((cg) => cg.nome === nome);
                      setForm({ ...form, cargoNome: nome, cargoId: match?.id || '' });
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                  <datalist id="lista-cargos-pmrc">
                    {cargos.map((cg) => (
                      <option key={cg.id} value={cg.nome} />
                    ))}
                  </datalist>
                </div>
                <div className="grid grid-cols-3 gap-2 sm:col-span-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Pos. Ampla
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={form.posicaoAmpla}
                      onChange={(e) => setForm({ ...form, posicaoAmpla: e.target.value })}
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Pos. Cota Racial
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={form.posicaoCotaRacial}
                      onChange={(e) => setForm({ ...form, posicaoCotaRacial: e.target.value })}
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Pos. PcD
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={form.posicaoPcd}
                      onChange={(e) => setForm({ ...form, posicaoPcd: e.target.value })}
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Telefone</label>
                  <input
                    value={form.telefone}
                    onChange={(e) => setForm({ ...form, telefone: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Processo SEI (NUP)
                  </label>
                  <input
                    value={form.seiNup}
                    onChange={(e) => setForm({ ...form, seiNup: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Endereço</label>
                  <input
                    value={form.endereco}
                    onChange={(e) => setForm({ ...form, endereco: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Situação</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as StatusCandidato })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {Object.entries(STATUS_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Evento de comparecimento
                  </label>
                  <input
                    value={form.eventoComparecimento}
                    onChange={(e) => setForm({ ...form, eventoComparecimento: e.target.value })}
                    placeholder="Ex: Evento 07/02 às 09h"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {/* Trava de Exclusividade Mútua (Regra Seleção111_AfterUpdate) */}
              <div className="border-t border-slate-200 pt-4">
                <p className="text-xs font-semibold text-slate-700 mb-3">
                  Controle de Presença e Documentação (Exclusividade mútua automática)
                </p>
                <div className="flex flex-wrap gap-5 text-sm">
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={form.convocado}
                      onChange={(e) => setForm({ ...form, convocado: e.target.checked })}
                    />
                    Convocado
                  </label>
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={form.compareceu}
                      onChange={(e) => handleTogglePresenca('compareceu', e.target.checked)}
                    />
                    Compareceu
                  </label>
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={form.documentacaoOk}
                      onChange={(e) => handleTogglePresenca('documentacaoOk', e.target.checked)}
                    />
                    Documentação OK
                  </label>
                  <label className="inline-flex items-center gap-2 text-red-700 font-medium">
                    <input
                      type="checkbox"
                      checked={form.naoCompareceu}
                      onChange={(e) => handleTogglePresenca('naoCompareceu', e.target.checked)}
                    />
                    Não compareceu
                  </label>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalAberto(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvando}
                  className="px-5 py-2 bg-blue-900 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg inline-flex items-center gap-2"
                >
                  {salvando && <Loader2 className="w-4 h-4 animate-spin" />}
                  Salvar candidato
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Registro de Posse & Ponte SGEP */}
      {candidatoPosse && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Registrar Posse e Ponte SGEP
                </h2>
                <p className="text-xs text-slate-500">
                  {candidatoPosse.nome} · {candidatoPosse.cargoNome}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCandidatoPosse(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmarPosse} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Matrícula</label>
                  <input
                    value={posseForm.matricula}
                    onChange={(e) => setPosseForm({ ...posseForm, matricula: e.target.value })}
                    placeholder="Ex: 10452"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Regime Jurídico *
                  </label>
                  <select
                    value={posseForm.regimeJuridico}
                    onChange={(e) =>
                      setPosseForm({
                        ...posseForm,
                        regimeJuridico: e.target.value as 'estatutario' | 'temporario' | 'comissionado',
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="estatutario">Estatutário (Estágio Probatório 36m)</option>
                    <option value="temporario">Temporário</option>
                    <option value="comissionado">Comissionado</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Data de Posse *
                  </label>
                  <input
                    required
                    type="date"
                    value={posseForm.dataPosse}
                    onChange={(e) => setPosseForm({ ...posseForm, dataPosse: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Efetivo Exercício *
                  </label>
                  <input
                    required
                    type="date"
                    value={posseForm.dataExercicio}
                    onChange={(e) => setPosseForm({ ...posseForm, dataExercicio: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Secretaria de Lotação *
                  </label>
                  <input
                    required
                    value={posseForm.secretaria}
                    onChange={(e) => setPosseForm({ ...posseForm, secretaria: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Processo SEI (NUP)
                  </label>
                  <input
                    value={posseForm.seiNup}
                    onChange={(e) => setPosseForm({ ...posseForm, seiNup: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setCandidatoPosse(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvandoPosse}
                  className="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg inline-flex items-center gap-2"
                >
                  {salvandoPosse ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  Confirmar posse e enviar ao SGEP
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Seletor de Documento Admissional para Docs PMRC */}
      {candPickerPmrc && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-xl w-full max-h-[85vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Enviar Documento Admissional ao Docs PMRC
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Candidato: <strong className="text-slate-700">{candPickerPmrc.nome}</strong> ·{' '}
                  {candPickerPmrc.cargoNome}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCandPickerPmrc(null)}
                className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto divide-y divide-slate-100">
              {OITO_DOCUMENTOS_ADMISSIONAIS.map((spec) => {
                const key = `${candPickerPmrc.id}-${spec.codigoArquivo}`;
                return (
                  <div
                    key={spec.codigoArquivo}
                    className="py-3 px-2 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{spec.titulo}</p>
                      <p className="text-xs text-slate-500 truncate">{spec.subtitulo}</p>
                    </div>
                    <button
                      type="button"
                      disabled={preparandoPmrcKey === key}
                      onClick={() => void handleEnviarDocAdmissionalDocsPmrc(candPickerPmrc, spec)}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-50 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      {preparandoPmrcKey === key ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                      Preparar PDF
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <DocsPmrcBridgeModal
        aberto={Boolean(pmrcDraft)}
        draft={pmrcDraft}
        onClose={() => setPmrcDraft(null)}
        onNotify={onNotify}
      />
    </div>
  );
}
