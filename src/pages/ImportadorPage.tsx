import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Database,
  Download,
  FileSpreadsheet,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { SGRH_ACCESS_2010_VBA_EXTRATOR } from '../codeSnippets.ts';
import { DatabaseSanitizerPanel } from '../components/DatabaseSanitizerPanel.tsx';
import { formatarMoedaBRL } from '../services/domainRules.ts';
import type { PerfilUsuario, UsuarioPerfil } from '../types/database.ts';
import {
  analisarSincronizacaoPlanilha,
  detectarDestinoPlanilhaAutomatico,
  executarSincronizacaoPlanilha,
  lerArquivoPlanilha,
  type AcaoLinhaSync,
  type DestinoImportacao,
  type ModoSincronizacaoPlanilha,
  type ResultadoExecucaoImportacao,
  type ResultadoPreviaImportacao,
} from '../services/spreadsheetImporter.ts';
import {
  DESTINO_ACCDB_META,
  detectarDestinoTabelaAccess,
  enriquecerTabelasAccessRelacional,
  enviarArquivoAccdbParaLeitura,
  executarMigracaoCompletaAccdb,
  mapearTabelaAccdb,
  type AccdbRawTable,
  type DestinoAccdb,
  type ModoDuplicados,
  type ResultadoMigracaoAccdb,
} from '../services/accdbMigrator.ts';

interface ImportadorPageProps {
  perfil: UsuarioPerfil;
  onNotify: (tipo: 'sucesso' | 'erro' | 'info', texto: string) => void;
  onContextSummary: (summary: string) => void;
}

interface DestinoMeta {
  id: DestinoImportacao;
  titulo: string;
  descricao: string;
  colunasExemplo: string;
  roles: PerfilUsuario[];
}

const DESTINOS_PLANILHA: DestinoMeta[] = [
  {
    id: 'candidatos',
    titulo: 'Candidatos de Concursos / PSS (incl. Convocações e Links de Fotos)',
    descricao:
      'Compatível com BaseConcurso, 01_Candidatos_Completo.xlsx ou planilha enxuta de fotos (CPF + cli_ima + Foto Doc F + Foto Doc V). Reconcilia sem duplicar.',
    colunasExemplo:
      'Nome, CPF, Cargo, Edital, PosicaoAmpla, PosicaoCotaRacial, PosicaoPcd, Convocado, StatusConsolidado, SecretariaDestino, ProcessoSolicitacao, cli_ima, Foto Doc F, Foto Doc V',
    roles: ['admin_rh', 'operador_concursos'],
  },
  {
    id: 'solicitacoes',
    titulo: 'Processos / Pleitos de Secretarias',
    descricao:
      'Compatível com 02_Processos_Secretarias_Completo.xlsx (VBA Access). Agrupa todos os cargos de cada processo e sincroniza vagas solicitadas e atendidas.',
    colunasExemplo:
      'ProtocoloProcesso, Secretaria, DataSolicitacao, Memo, Edital, CargoSolicitado, QuantidadeSolicitada, QuantidadeAtendidaEstimada',
    roles: ['admin_rh', 'operador_concursos'],
  },
  {
    id: 'cargos_vagas',
    titulo: 'Quadro de Cargos e Vagas',
    descricao:
      'Compatível com 03_Cargos_Vagas.xlsx ou planilhas de cargos/salários. Atualiza totais, vagas ocupadas, carga horária, escolaridade e salário base sem duplicar cargos.',
    colunasExemplo: 'Codigo, Cargo, TotalVagas, VagasOcupadas, CargaHoraria, Escolaridade, SalarioBase',
    roles: ['admin_rh', 'operador_concursos'],
  },
  {
    id: 'estagiarios',
    titulo: 'Estagiários (CIEE)',
    descricao:
      'Compatível com 06_Estagiarios_Completo.xlsx (VBA Access v3.1). Sincroniza por CPF aproveitando todas as colunas do Access, incluindo Matrícula (Folha / DP), DataNascimento, RG, Sexo, PcD, TutorNome, Regime, Inscrição CIEE, Conta Bancária, Última Folha de Ponto e fotoEstagiario.',
    colunasExemplo:
      'Codigo, Nome, CPF, RG, DataNascimento, Sexo, PcD, Email, Telefone, Endereco, Curso, Instituicao, Nivel, Periodo, Turno, Secretaria, Setor, TutorNome, Regime, Status, MatriculaFolha, InscricaoCiee, ContaBanco, UltimaFolhaPonto, fotoEstagiario, SEI, Observacoes',
    roles: ['admin_rh', 'operador_estagios'],
  },
  {
    id: 'contratos_estagio',
    titulo: 'Contratos de Estágio / TCE (CIEE / Access)',
    descricao:
      'Importa ou completa números de contrato (TCE/Termo), vigência, bolsa e transporte vinculando automaticamente ao estagiário por CPF, Código legado, Inscrição CIEE ou Nome — sem duplicar contratos existentes.',
    colunasExemplo:
      'NumeroContrato, CPF, CodigoEstagiario, Nome, DataInicio, DataFinal, TipoContrato, ValorBolsa, ValorTransporte, TaxaCiee, SEI',
    roles: ['admin_rh', 'operador_estagios'],
  },
  {
    id: 'tutores',
    titulo: 'Tutores / Supervisores de Estágio (CIEE)',
    descricao:
      'Compatível com Tutor.csv / Tutores_Estagio.xlsx (Access legado). Consolida duplicatas por CPF ou nome e importa Formação, Registro no Conselho, E-mail, Celular, Local, Secretaria e Atividades 1/2/3.',
    colunasExemplo:
      'Código, Nome, Formação, Registro, Email, Celular, Cargo, Local, Secretaria, Atividades1, Atividades2, Atividades3, CPF-tutor',
    roles: ['admin_rh', 'operador_estagios'],
  },
  {
    id: 'apenados',
    titulo: 'Serviços Comunitários — Apenados (TJ-RJ)',
    descricao:
      'Compatível com 04_Apenados_Servico_Comunitario.xlsx (VBA Access v3.1). Sincroniza por CPF/Processo PJ/Processo PMRC, aceitando registros legados sem CPF.',
    colunasExemplo:
      'CodigoLegado, processoPMRC, processoPJ, Nome, CPF, RG, dtNascimento, Pena, LocalPrestacao, ChefiaImediata, DtInicio, TempoDaPena, DtFinal, Status, OficioTJ, OficioPMRC',
    roles: ['admin_rh', 'operador_comunitario'],
  },
  {
    id: 'apenados_documentos',
    titulo: 'Serviços Comunitários — Documentos / Ofícios (Documentos1)',
    descricao:
      'Compatível com 05_Apenados_Documentos.xlsx (VBA Access v3.1). Importa o histórico de ofícios, despachos, memorandos e cartas vinculando automaticamente ao apenado pelo processo.',
    colunasExemplo:
      'CodigoDocumento, Numeracao, TipoDocumento, NumDocumento, DataDocumento, Processo, ProcessoPJ, ApenadoNome, ApenadoCPF, Destinatario, Tratamento, Texto',
    roles: ['admin_rh', 'operador_comunitario'],
  },
];

const DESTINOS_ACCDB_LISTA = Object.keys(DESTINO_ACCDB_META) as DestinoAccdb[];

type FiltroPreviaPlanilha = 'todos' | AcaoLinhaSync;

export function ImportadorPage({ perfil, onNotify, onContextSummary }: ImportadorPageProps) {
  const [modoImportador, setModoImportador] = useState<'planilha' | 'vba' | 'accdb' | 'higienizacao'>(
    'planilha'
  );
  const [vbaCopiado, setVbaCopiado] = useState(false);

  // =========================================================================
  // ESTADO: MIGRADOR DIRETO DE ACCESS (.accdb / .mdb)
  // =========================================================================
  const [accdbNomeArquivo, setAccdbNomeArquivo] = useState('');
  const [accdbSenha, setAccdbSenha] = useState('');
  const [accdbEditalPadrao, setAccdbEditalPadrao] = useState(
    'MUNICÍPIO DE RIO CLARO - CONCURSO PÚBLICO - 01/2023'
  );
  const [modoDuplicados, setModoDuplicados] = useState<ModoDuplicados>('atualizar');
  const [lendoAccdb, setLendoAccdb] = useState(false);
  const [progressoLeituraAccdb, setProgressoLeituraAccdb] = useState('');
  const [percentualLeituraAccdb, setPercentualLeituraAccdb] = useState(0);
  const [tabelasAccdb, setTabelasAccdb] = useState<AccdbRawTable[]>([]);
  const [mapaDestinos, setMapaDestinos] = useState<Record<string, DestinoAccdb>>({});
  const [tabelaExpandida, setTabelaExpandida] = useState<string | null>(null);
  const [migrandoAccdb, setMigrandoAccdb] = useState(false);
  const [etapaMigracao, setEtapaMigracao] = useState('');
  const [resultadoMigracao, setResultadoMigracao] = useState<ResultadoMigracaoAccdb | null>(null);
  const accdbInputRef = useRef<HTMLInputElement | null>(null);

  const destinosAccdbPermitidos = useMemo(
    () =>
      DESTINOS_ACCDB_LISTA.filter((d) => DESTINO_ACCDB_META[d].roles.includes(perfil.perfil)),
    [perfil.perfil]
  );

  const previasAccdb = useMemo(() => {
    return tabelasAccdb.map((t) =>
      mapearTabelaAccdb(t, mapaDestinos[t.name] ?? 'ignorar', accdbEditalPadrao)
    );
  }, [tabelasAccdb, mapaDestinos, accdbEditalPadrao]);

  const totaisAccdb = useMemo(() => {
    const mapeadas = previasAccdb.filter((p) => p.destino !== 'ignorar');
    return {
      tabelasTotal: previasAccdb.length,
      tabelasMapeadas: mapeadas.length,
      validosUnicos: mapeadas.reduce((acc, p) => acc + p.validosUnicos, 0),
      duplicadosInternos: mapeadas.reduce((acc, p) => acc + p.duplicadosInternos, 0),
      invalidos: mapeadas.reduce((acc, p) => acc + p.invalidos, 0),
    };
  }, [previasAccdb]);

  // =========================================================================
  // ESTADO: IMPORTADOR INTELIGENTE DE PLANILHAS (.xlsx / .csv / .json)
  // =========================================================================
  const destinosPlanilhaPermitidos = useMemo(
    () => DESTINOS_PLANILHA.filter((d) => d.roles.includes(perfil.perfil)),
    [perfil.perfil]
  );
  const [destinoPlanilha, setDestinoPlanilha] = useState<DestinoImportacao>(
    destinosPlanilhaPermitidos[0]?.id ?? 'candidatos'
  );
  const [modoSyncPlanilha, setModoSyncPlanilha] = useState<ModoSincronizacaoPlanilha>(
    'completar_e_corrigir'
  );
  const [editalPadraoPlanilha, setEditalPadraoPlanilha] = useState(
    'MUNICÍPIO DE RIO CLARO - CONCURSO PÚBLICO - 01/2023'
  );
  const [nomeArquivoPlanilha, setNomeArquivoPlanilha] = useState('');
  const [rowsPlanilhaBrutas, setRowsPlanilhaBrutas] = useState<Record<string, unknown>[]>([]);
  const [lendoPlanilha, setLendoPlanilha] = useState(false);
  const [importandoPlanilha, setImportandoPlanilha] = useState(false);
  const [etapaSyncPlanilha, setEtapaSyncPlanilha] = useState('');
  const [previaPlanilha, setPreviaPlanilha] = useState<ResultadoPreviaImportacao | null>(null);
  const [filtroPrevia, setFiltroPrevia] = useState<FiltroPreviaPlanilha>('todos');
  const [removerDuplicatasAntigas, setRemoverDuplicatasAntigas] = useState(true);
  const [bloquearAnterioresImportacao, setBloquearAnterioresImportacao] = useState(true);
  const [anoMinimoImportacao, setAnoMinimoImportacao] = useState(2019);
  const [resultadoSyncPlanilha, setResultadoSyncPlanilha] =
    useState<ResultadoExecucaoImportacao | null>(null);
  const planilhaInputRef = useRef<HTMLInputElement | null>(null);

  const ehAdmin = perfil.perfil === 'admin_rh';

  const destinoPlanilhaAtual =
    destinosPlanilhaPermitidos.find((d) => d.id === destinoPlanilha) ??
    destinosPlanilhaPermitidos[0];

  const linhasFiltradasPrevia = useMemo(() => {
    if (!previaPlanilha) return [];
    if (filtroPrevia === 'todos') return previaPlanilha.linhas;
    return previaPlanilha.linhas.filter((l) => l.acao === filtroPrevia);
  }, [previaPlanilha, filtroPrevia]);

  useEffect(() => {
    if (modoImportador === 'higienizacao') {
      onContextSummary(
        'Higienização do Banco de Candidatos: diagnóstico de editais antigos, backup em Excel e exclusão segura em lote.'
      );
    } else if (modoImportador === 'vba') {
      onContextSummary(
        'Extrator VBA Access 2010 (v3.1): gera as 6 planilhas completas (.xlsx) com fotos de candidatos, processos, cargos, Serviço Comunitário (Apenados + Documentos1) e Estagiários.'
      );
    } else if (modoImportador === 'accdb') {
      onContextSummary(
        `Migrador Direto de Access (.accdb/.mdb): ${
          tabelasAccdb.length > 0
            ? `${totaisAccdb.tabelasTotal} tabelas lidas (${totaisAccdb.tabelasMapeadas} mapeadas, ${totaisAccdb.validosUnicos} registros únicos prontos, ${totaisAccdb.duplicadosInternos} duplicatas eliminadas).`
            : 'Aguardando seleção do arquivo Sistema do RH_be.accdb.'
        }`
      );
    } else {
      onContextSummary(
        `Importador Inteligente de Planilhas (.xlsx, .csv, .json). Destino: ${
          destinoPlanilhaAtual?.titulo || destinoPlanilha
        }${
          previaPlanilha
            ? ` · Prévia: ${previaPlanilha.novos} novos, ${previaPlanilha.atualizar} a completar/corrigir, ${previaPlanilha.identicos} idênticos.`
            : '.'
        }`
      );
    }
  }, [
    modoImportador,
    tabelasAccdb.length,
    totaisAccdb,
    destinoPlanilha,
    destinoPlanilhaAtual,
    previaPlanilha,
    onContextSummary,
  ]);

  // =========================================================================
  // HANDLERS: MIGRADOR DIRETO DE ACCESS (.accdb / .mdb)
  // =========================================================================

  async function handleSelecionarAccdb(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setLendoAccdb(true);
    setProgressoLeituraAccdb('Preparando arquivo Access para envio...');
    setPercentualLeituraAccdb(0);
    setAccdbNomeArquivo(file.name);
    setResultadoMigracao(null);
    setTabelaExpandida(null);

    try {
      const parsed = await enviarArquivoAccdbParaLeitura(file, accdbSenha, (mensagem, pct) => {
        setProgressoLeituraAccdb(mensagem);
        if (typeof pct === 'number') {
          setPercentualLeituraAccdb(Math.max(0, Math.min(100, Math.round(pct))));
        }
      });

      // Cruzamento relacional automático (BaseConcurso + Documentos + TextoDocAdmissao; Solicitacoes + DetalhesSolicitacao)
      const enriquecidas = enriquecerTabelasAccessRelacional(parsed.tables);
      setTabelasAccdb(enriquecidas);

      const autoMap: Record<string, DestinoAccdb> = {};
      for (const tbl of enriquecidas) {
        autoMap[tbl.name] = detectarDestinoTabelaAccess(tbl, perfil.perfil);
      }
      setMapaDestinos(autoMap);

      const qtdMapeadas = Object.values(autoMap).filter((v) => v !== 'ignorar').length;
      onNotify(
        'sucesso',
        `Banco Access lido e cruzado automaticamente: ${parsed.totalTables} tabela(s), ${qtdMapeadas} mapeada(s) (cópias *2/*3 e base total descartadas).`
      );
    } catch (err) {
      setTabelasAccdb([]);
      setMapaDestinos({});
      onNotify(
        'erro',
        err instanceof Error ? err.message : 'Erro ao ler o arquivo Access (.accdb).'
      );
    } finally {
      setLendoAccdb(false);
      setProgressoLeituraAccdb('');
      setPercentualLeituraAccdb(0);
      if (accdbInputRef.current) accdbInputRef.current.value = '';
    }
  }

  async function handleExecutarMigracaoAccdb() {
    if (totaisAccdb.validosUnicos === 0) return;
    setMigrandoAccdb(true);
    setResultadoMigracao(null);
    setEtapaMigracao('Preparando índices e reconciliando registros existentes...');

    try {
      const resultado = await executarMigracaoCompletaAccdb({
        previas: previasAccdb,
        modoDuplicados,
        onProgress: (etapa) => setEtapaMigracao(etapa),
      });
      setResultadoMigracao(resultado);
      onNotify(
        'sucesso',
        `Migração concluída: ${resultado.totalNovos} novo(s), ${resultado.totalAtualizados} atualizado(s) e ${resultado.totalPulados} pulado(s).`
      );
    } catch (err) {
      onNotify(
        'erro',
        err instanceof Error ? err.message : 'Erro durante a migração do banco Access.'
      );
    } finally {
      setMigrandoAccdb(false);
      setEtapaMigracao('');
    }
  }

  // =========================================================================
  // HANDLERS: IMPORTADOR INTELIGENTE DE PLANILHAS (.xlsx / .csv / .json)
  // =========================================================================

  async function rodarAnalisePlanilha(
    rows: Record<string, unknown>[],
    destino: DestinoImportacao,
    modo: ModoSincronizacaoPlanilha,
    editalPadrao: string,
    anoMinimoFiltro: number | null = bloquearAnterioresImportacao ? anoMinimoImportacao : null
  ) {
    setLendoPlanilha(true);
    setResultadoSyncPlanilha(null);
    try {
      const resultado = await analisarSincronizacaoPlanilha({
        rows,
        destino,
        modo,
        editalPadrao,
        anoMinimoEdital: destino === 'candidatos' ? anoMinimoFiltro : null,
      });
      setPreviaPlanilha(resultado);
      setFiltroPrevia('todos');
      const desc = resultado.descartadosAnoAnterior ?? 0;
      onNotify(
        'info',
        `Prévia reconciliada com o banco: ${resultado.novos} novo(s), ${resultado.atualizar} a completar/corrigir e ${resultado.identicos} idêntico(s)${
          desc > 0 ? ` (${desc} antigo(s) bloqueado(s) pelo filtro de ano)` : ''
        }.`
      );
    } catch (err) {
      setPreviaPlanilha(null);
      onNotify(
        'erro',
        err instanceof Error ? err.message : 'Erro ao comparar a planilha com os dados atuais.'
      );
    } finally {
      setLendoPlanilha(false);
    }
  }

  async function handleSelecionarPlanilha(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setLendoPlanilha(true);
    setNomeArquivoPlanilha(file.name);
    setResultadoSyncPlanilha(null);
    try {
      const rows = await lerArquivoPlanilha(file);
      if (rows.length === 0) {
        onNotify('erro', 'O arquivo selecionado não contém linhas de dados.');
        setRowsPlanilhaBrutas([]);
        setPreviaPlanilha(null);
        return;
      }
      setRowsPlanilhaBrutas(rows);

      // Detecção automática do destino pela assinatura do arquivo (01/02/03 do VBA ou colunas)
      const colunas = Object.keys(rows[0] || {});
      const permitidosIds = destinosPlanilhaPermitidos.map((d) => d.id);
      const destinoDetectado = detectarDestinoPlanilhaAutomatico(file.name, colunas, permitidosIds);
      const destinoEfetivo = destinoDetectado ?? destinoPlanilha;
      if (destinoDetectado && destinoDetectado !== destinoPlanilha) {
        setDestinoPlanilha(destinoDetectado);
        const meta = DESTINOS_PLANILHA.find((d) => d.id === destinoDetectado);
        onNotify(
          'info',
          `Destino ajustado automaticamente para "${meta?.titulo || destinoDetectado}" conforme as colunas do arquivo.`
        );
      }

      await rodarAnalisePlanilha(rows, destinoEfetivo, modoSyncPlanilha, editalPadraoPlanilha);
    } catch (err) {
      setPreviaPlanilha(null);
      setRowsPlanilhaBrutas([]);
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao ler o arquivo selecionado.');
    } finally {
      setLendoPlanilha(false);
    }
  }

  async function handleConfirmarImportacaoPlanilha() {
    if (!previaPlanilha) return;
    const totalAlteraveis = previaPlanilha.novos + previaPlanilha.atualizar;
    const vaiLimparDuplicatas =
      ehAdmin && removerDuplicatasAntigas && previaPlanilha.duplicatasNoBanco > 0;
    if (totalAlteraveis === 0 && !vaiLimparDuplicatas) return;

    setImportandoPlanilha(true);
    setEtapaSyncPlanilha('Aplicando sincronização inteligente no banco...');
    try {
      const res = await executarSincronizacaoPlanilha({
        previa: previaPlanilha,
        removerDuplicatasAntigas: vaiLimparDuplicatas,
        podeRemoverDuplicatas: ehAdmin,
        onProgress: (msg) => setEtapaSyncPlanilha(msg),
      });
      setResultadoSyncPlanilha(res);
      onNotify(
        'sucesso',
        `Sincronização concluída: ${res.novos} novo(s), ${res.atualizados} completado(s)/corrigido(s)${
          res.duplicatasRemovidas > 0 ? ` e ${res.duplicatasRemovidas} duplicata(s) removida(s)` : ''
        }.`
      );
      setPreviaPlanilha(null);
      setRowsPlanilhaBrutas([]);
      setNomeArquivoPlanilha('');
      if (planilhaInputRef.current) planilhaInputRef.current.value = '';
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao sincronizar registros em lote.');
    } finally {
      setImportandoPlanilha(false);
      setEtapaSyncPlanilha('');
    }
  }

  const totalAcoesPlanilha = previaPlanilha ? previaPlanilha.novos + previaPlanilha.atualizar : 0;

  return (
    <div className="space-y-6">
      {/* Cabeçalho + Seletor de Modo */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Importador Inteligente e Migração Access</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Sincronize planilhas consolidadas do Access 2010 (.xlsx) completando dados faltantes e
            corrigindo status sem duplicar registros, ou importe diretamente o arquivo{' '}
            <span className="font-mono text-slate-700">.accdb</span>.
          </p>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto rounded-lg border border-slate-200 bg-white p-1 self-start max-w-full">
          <button
            type="button"
            onClick={() => setModoImportador('planilha')}
            className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
              modoImportador === 'planilha'
                ? 'bg-blue-900 text-white'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4 shrink-0" />
            Planilhas (.xlsx / .csv)
          </button>
          <button
            type="button"
            onClick={() => setModoImportador('vba')}
            className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
              modoImportador === 'vba'
                ? 'bg-blue-900 text-white'
                : 'text-blue-900 hover:bg-blue-50'
            }`}
          >
            <Code2 className="w-4 h-4 shrink-0" />
            Extrator VBA Access (v3.1)
          </button>
          <button
            type="button"
            onClick={() => setModoImportador('accdb')}
            className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
              modoImportador === 'accdb'
                ? 'bg-blue-900 text-white'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <Database className="w-4 h-4 shrink-0" />
            Migrador (.accdb)
          </button>
          {(perfil.perfil === 'admin_rh' || perfil.perfil === 'operador_concursos') && (
            <button
              type="button"
              onClick={() => setModoImportador('higienizacao')}
              className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                modoImportador === 'higienizacao'
                  ? 'bg-red-700 text-white'
                  : 'text-amber-800 hover:text-red-800 hover:bg-amber-50'
              }`}
            >
              <ShieldAlert className="w-4 h-4 shrink-0" />
              Higienização do Banco
            </button>
          )}
        </div>
      </div>

      {/* =================================================================== */}
      {/* ABA 1: IMPORTADOR INTELIGENTE DE PLANILHAS (.xlsx / .csv / .json)   */}
      {/* =================================================================== */}
      {modoImportador === 'planilha' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div>
                <label
                  htmlFor="select-destino"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  1. Destino no SGRH (auto-detectado ao escolher o arquivo)
                </label>
                <select
                  id="select-destino"
                  value={destinoPlanilha}
                  onChange={(e) => {
                    const novoDest = e.target.value as DestinoImportacao;
                    setDestinoPlanilha(novoDest);
                    if (rowsPlanilhaBrutas.length > 0) {
                      void rodarAnalisePlanilha(
                        rowsPlanilhaBrutas,
                        novoDest,
                        modoSyncPlanilha,
                        editalPadraoPlanilha
                      );
                    }
                  }}
                  className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
                >
                  {destinosPlanilhaPermitidos.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.titulo}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="select-modo-sync"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  2. Modo de reconciliação com dados já cadastrados
                </label>
                <select
                  id="select-modo-sync"
                  value={modoSyncPlanilha}
                  onChange={(e) => {
                    const novoModo = e.target.value as ModoSincronizacaoPlanilha;
                    setModoSyncPlanilha(novoModo);
                    if (rowsPlanilhaBrutas.length > 0) {
                      void rodarAnalisePlanilha(
                        rowsPlanilhaBrutas,
                        destinoPlanilha,
                        novoModo,
                        editalPadraoPlanilha
                      );
                    }
                  }}
                  className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
                >
                  <option value="completar_e_corrigir">
                    Completar vazios e corrigir status (Recomendado)
                  </option>
                  <option value="sobrescrever_tudo">
                    Sobrescrever existentes pela planilha
                  </option>
                  <option value="apenas_novos">
                    Apenas inserir novos (pular já existentes)
                  </option>
                </select>
              </div>

              {destinoPlanilha === 'candidatos' ? (
                <div>
                  <label
                    htmlFor="input-edital-padrao"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Edital padrão (se ausente na planilha)
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="input-edital-padrao"
                      type="text"
                      value={editalPadraoPlanilha}
                      onChange={(e) => setEditalPadraoPlanilha(e.target.value)}
                      className="flex-1 min-h-[42px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                    {rowsPlanilhaBrutas.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          void rodarAnalisePlanilha(
                            rowsPlanilhaBrutas,
                            destinoPlanilha,
                            modoSyncPlanilha,
                            editalPadraoPlanilha
                          )
                        }
                        aria-label="Reanalisar planilha"
                        className="min-h-[42px] px-3 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50"
                      >
                        <RefreshCw className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex items-end">
                  <p className="text-xs text-slate-500 pb-1.5">
                    {destinoPlanilhaAtual?.descricao}
                  </p>
                </div>
              )}
            </div>

            {destinoPlanilha === 'candidatos' && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-amber-50/70 border border-amber-200 rounded-lg px-4 py-3 text-xs">
                <label className="inline-flex items-center gap-2 font-semibold text-amber-950 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={bloquearAnterioresImportacao}
                    onChange={(e) => {
                      const ativo = e.target.checked;
                      setBloquearAnterioresImportacao(ativo);
                      if (rowsPlanilhaBrutas.length > 0) {
                        void rodarAnalisePlanilha(
                          rowsPlanilhaBrutas,
                          destinoPlanilha,
                          modoSyncPlanilha,
                          editalPadraoPlanilha,
                          ativo ? anoMinimoImportacao : null
                        );
                      }
                    }}
                    className="rounded border-amber-400"
                  />
                  <span>
                    Filtro preventivo de higienização: bloquear candidatos anteriores ao ano
                  </span>
                </label>

                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={2000}
                    max={2035}
                    disabled={!bloquearAnterioresImportacao}
                    value={anoMinimoImportacao}
                    onChange={(e) => {
                      const novoAno = Math.max(2000, Math.min(2035, Number(e.target.value) || 2019));
                      setAnoMinimoImportacao(novoAno);
                      if (rowsPlanilhaBrutas.length > 0 && bloquearAnterioresImportacao) {
                        void rodarAnalisePlanilha(
                          rowsPlanilhaBrutas,
                          destinoPlanilha,
                          modoSyncPlanilha,
                          editalPadraoPlanilha,
                          novoAno
                        );
                      }
                    }}
                    className="w-20 min-h-[34px] px-2 text-xs font-bold text-slate-900 border border-amber-300 rounded-md bg-white disabled:opacity-50 tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => setModoImportador('higienizacao')}
                    className="text-xs font-semibold text-red-800 hover:underline whitespace-nowrap"
                  >
                    Limpar antigos já no banco →
                  </button>
                </div>
              </div>
            )}

            {destinoPlanilhaAtual && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs text-slate-600 space-y-1">
                <p className="text-slate-700">{destinoPlanilhaAtual.descricao}</p>
                <p>
                  <span className="font-semibold text-slate-800">Colunas reconhecidas: </span>
                  <span className="font-mono">{destinoPlanilhaAtual.colunasExemplo}</span>
                </p>
              </div>
            )}

            <div className="border-2 border-dashed border-slate-300 hover:border-blue-900/50 rounded-xl p-6 flex flex-col sm:flex-row items-center justify-between gap-4 bg-slate-50/50 transition-colors">
              <div className="flex items-start gap-3.5">
                <FileSpreadsheet className="w-8 h-8 text-blue-900 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {nomeArquivoPlanilha ||
                      'Selecione qualquer planilha do Extrator VBA v3.1 (01_Candidatos a 06_Estagiarios)'}
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    O importador detecta o destino automaticamente (Candidatos + Fotos, Processos,
                    Cargos, Serviço Comunitário — Apenados e Documentos1, ou Estagiários) e mostra
                    exatamente o que será completado ou corrigido antes de gravar.{' '}
                    <button
                      type="button"
                      onClick={() => setModoImportador('vba')}
                      className="text-blue-900 font-semibold hover:underline"
                    >
                      Copiar novo VBA Access 2010 v3.1 →
                    </button>
                  </p>
                </div>
              </div>

              <label
                className={`min-h-[42px] inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg whitespace-nowrap shrink-0 ${
                  lendoPlanilha ? 'opacity-70 cursor-wait pointer-events-none' : 'cursor-pointer'
                }`}
              >
                {lendoPlanilha ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Upload className="w-4 h-4" />
                )}
                <span>{lendoPlanilha ? 'Comparando com o banco...' : 'Escolher arquivo'}</span>
                <input
                  ref={planilhaInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv,.json"
                  disabled={lendoPlanilha}
                  onChange={handleSelecionarPlanilha}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {/* Confirmação após Sincronização */}
          {resultadoSyncPlanilha && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-5 space-y-2">
              <div className="flex items-center gap-2 text-emerald-900 font-bold text-sm">
                <CheckCircle2 className="w-5 h-5 text-emerald-700" />
                Sincronização inteligente concluída e auditada
              </div>
              <p className="text-sm text-emerald-900 tabular-nums">
                <strong>{resultadoSyncPlanilha.novos}</strong> novo(s) inserido(s) ·{' '}
                <strong>{resultadoSyncPlanilha.atualizados}</strong> existente(s) completado(s)/corrigido(s) ·{' '}
                <strong>{resultadoSyncPlanilha.identicos}</strong> já estavam atualizados
                {resultadoSyncPlanilha.itensProcessoGravados > 0
                  ? ` · ${resultadoSyncPlanilha.itensProcessoGravados} item(ns) de cargo sincronizados`
                  : ''}
                {resultadoSyncPlanilha.duplicatasRemovidas > 0
                  ? ` · ${resultadoSyncPlanilha.duplicatasRemovidas} duplicata(s) antiga(s) removida(s)`
                  : ''}
                .
              </p>
            </div>
          )}

          {/* Prévia Inteligente de Reconciliação ("O que vai mudar") */}
          {previaPlanilha && (
            <div className="space-y-4">
              {/* KPIs da Prévia */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs font-medium text-slate-500">A completar / corrigir</p>
                  <p className="text-2xl font-bold text-blue-900 mt-1">
                    {previaPlanilha.atualizar}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">já existem e serão enriquecidos</p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs font-medium text-slate-500">Novos registros</p>
                  <p className="text-2xl font-bold text-emerald-700 mt-1">
                    {previaPlanilha.novos}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">inéditos para inserção</p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs font-medium text-slate-500">Já idênticos</p>
                  <p className="text-2xl font-bold text-slate-700 mt-1">
                    {previaPlanilha.identicos}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">nenhuma alteração necessária</p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs font-medium text-slate-500">Ignorados / erro</p>
                  <p className="text-2xl font-bold text-amber-700 mt-1">
                    {previaPlanilha.invalidas}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {previaPlanilha.duplicadasNoArquivo > 0
                      ? `+ ${previaPlanilha.duplicadasNoArquivo} repetido(s) no arquivo`
                      : 'ex.: CPF inválido ou ausente'}
                  </p>
                </div>
              </div>

              {/* Alertas Inteligentes (Filtro de Ano + Mudanças de Status + Duplicatas Antigas no Banco) */}
              {(previaPlanilha.mudancasStatusConvocacao > 0 ||
                previaPlanilha.duplicatasNoBanco > 0 ||
                (previaPlanilha.descartadosAnoAnterior ?? 0) > 0) && (
                <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-4 space-y-2.5 text-xs text-blue-950">
                  {(previaPlanilha.descartadosAnoAnterior ?? 0) > 0 && (
                    <p className="flex items-center gap-2 font-semibold text-amber-900 tabular-nums">
                      <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
                      <span>
                        <strong>{previaPlanilha.descartadosAnoAnterior} linha(s)</strong> de
                        concursos anteriores a {anoMinimoImportacao} foram bloqueadas
                        automaticamente pelo filtro preventivo e não serão gravadas no banco.
                      </span>
                    </p>
                  )}

                  {previaPlanilha.mudancasStatusConvocacao > 0 && (
                    <p className="flex items-center gap-2 font-medium tabular-nums">
                      <ShieldCheck className="w-4 h-4 text-blue-900 shrink-0" />
                      <span>
                        <strong>{previaPlanilha.mudancasStatusConvocacao} candidato(s)</strong>{' '}
                        terão o status de convocação atualizado/corrigido automaticamente (ex.: de
                        Aguardando para Convocado, Compareceu, Empossado ou Desistente).
                      </span>
                    </p>
                  )}

                  {previaPlanilha.duplicatasNoBanco > 0 && (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-blue-200/80">
                      <p className="flex items-center gap-2 text-amber-900 font-medium tabular-nums">
                        <Trash2 className="w-4 h-4 text-amber-700 shrink-0" />
                        <span>
                          Detectados{' '}
                          <strong>{previaPlanilha.duplicatasNoBanco} registro(s) duplicado(s)</strong>{' '}
                          de importações anteriores no banco.
                        </span>
                      </p>
                      {ehAdmin && (
                        <label className="inline-flex items-center gap-2 font-semibold text-slate-800 cursor-pointer select-none whitespace-nowrap">
                          <input
                            type="checkbox"
                            checked={removerDuplicatasAntigas}
                            onChange={(e) => setRemoverDuplicatasAntigas(e.target.checked)}
                            className="rounded border-slate-300"
                          />
                          Remover duplicatas antigas após consolidar
                        </label>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Tabela de Prévia com Diff Campo a Campo */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <h3 className="text-base font-bold text-slate-900">
                      Prévia do que será gravado ({previaPlanilha.validas} válidos de{' '}
                      {previaPlanilha.totalLinhas} linhas)
                    </h3>
                    {previaPlanilha.colunasDetectadas.length > 0 && (
                      <p className="text-[11px] text-slate-500">
                        <span className="font-semibold text-slate-700">
                          Colunas lidas ({previaPlanilha.colunasDetectadas.length}):
                        </span>{' '}
                        <span className="font-mono">
                          {previaPlanilha.colunasDetectadas.join(', ')}
                        </span>
                      </p>
                    )}
                    <div className="inline-flex flex-wrap rounded-lg bg-slate-100 p-0.5 mt-1">
                      {(
                        [
                          { id: 'todos', label: `Todos (${previaPlanilha.linhas.length})` },
                          { id: 'atualizar', label: `Completar/Corrigir (${previaPlanilha.atualizar})` },
                          { id: 'novo', label: `Novos (${previaPlanilha.novos})` },
                          { id: 'identico', label: `Idênticos (${previaPlanilha.identicos})` },
                          { id: 'invalido', label: `Erros (${previaPlanilha.invalidas})` },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setFiltroPrevia(opt.id)}
                          className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                            filtroPrevia === opt.id
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={
                      importandoPlanilha ||
                      (totalAcoesPlanilha === 0 &&
                        !(ehAdmin && removerDuplicatasAntigas && previaPlanilha.duplicatasNoBanco > 0))
                    }
                    onClick={() => void handleConfirmarImportacaoPlanilha()}
                    className="min-h-[42px] inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0"
                  >
                    {importandoPlanilha ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4" />
                    )}
                    {importandoPlanilha
                      ? 'Sincronizando...'
                      : `Aplicar Sincronização (${totalAcoesPlanilha} alterações)`}
                  </button>
                </div>

                {importandoPlanilha && etapaSyncPlanilha && (
                  <div className="px-5 py-3 bg-blue-50 border-b border-blue-200 text-xs font-medium text-blue-950 flex items-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-blue-900 shrink-0" />
                    <span>{etapaSyncPlanilha}</span>
                  </div>
                )}

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                        <th className="py-2.5 px-4">Linha</th>
                        <th className="py-2.5 px-4">Ação</th>
                        <th className="py-2.5 px-4">Registro</th>
                        <th className="py-2.5 px-4">O que muda / Detalhe</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {linhasFiltradasPrevia.slice(0, 80).map((item) => (
                        <tr
                          key={`${item.linha}-${item.chaveNatural || item.erro}`}
                          className={
                            item.acao === 'invalido'
                              ? 'bg-red-50/40'
                              : item.acao === 'atualizar'
                                ? 'bg-blue-50/25'
                                : ''
                          }
                        >
                          <td className="py-2.5 px-4 font-mono text-xs text-slate-500 tabular-nums">
                            #{item.linha}
                          </td>
                          <td className="py-2.5 px-4 text-xs font-semibold whitespace-nowrap">
                            {item.acao === 'atualizar' ? (
                              <span className="text-blue-900">Completar / Corrigir</span>
                            ) : item.acao === 'novo' ? (
                              <span className="text-emerald-700">Novo</span>
                            ) : item.acao === 'identico' ? (
                              <span className="text-slate-500">Idêntico</span>
                            ) : (
                              <span className="text-red-700 inline-flex items-center gap-1">
                                <AlertTriangle className="w-3.5 h-3.5" /> Inválida
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-xs text-slate-800">
                            <p className="font-semibold text-slate-900">
                              {String(item.dadosMapeados.nome || '-')}
                            </p>
                            <p className="text-slate-500 tabular-nums">
                              {item.dadosMapeados.cpfMascarado
                                ? `CPF ${String(item.dadosMapeados.cpfMascarado)}`
                                : ''}
                              {item.dadosMapeados.cargoNome
                                ? ` · ${String(item.dadosMapeados.cargoNome)}`
                                : ''}
                              {item.dadosMapeados.secretaria
                                ? ` · ${String(item.dadosMapeados.secretaria)}`
                                : ''}
                              {item.dadosMapeados.secretariaDestino
                                ? ` · ${String(item.dadosMapeados.secretariaDestino)}`
                                : ''}
                              {item.dadosMapeados.processoJudicial
                                ? ` · Proc. ${String(item.dadosMapeados.processoJudicial)}`
                                : ''}
                              {previaPlanilha.destino === 'cargos_vagas' &&
                              typeof item.dadosMapeados.salarioBase === 'number' &&
                              item.dadosMapeados.salarioBase > 0
                                ? `Salário: ${formatarMoedaBRL(item.dadosMapeados.salarioBase)}`
                                : ''}
                              {previaPlanilha.destino === 'cargos_vagas' &&
                              typeof item.dadosMapeados.cargaHorariaSemanal === 'number'
                                ? `${typeof item.dadosMapeados.salarioBase === 'number' && item.dadosMapeados.salarioBase > 0 ? ' · ' : ''}${item.dadosMapeados.cargaHorariaSemanal}h/sem`
                                : ''}
                            </p>
                          </td>
                          <td className="py-2.5 px-4 text-xs">
                            {item.acao === 'invalido' ? (
                              <span className="text-red-700">{item.erro}</span>
                            ) : item.acao === 'atualizar' ? (
                              <div className="space-y-0.5 text-slate-700">
                                {item.alteracoes.slice(0, 4).map((diff) => (
                                  <p key={`${diff.campo}-${diff.depois}`} className="flex items-center gap-1 flex-wrap">
                                    <span className="font-semibold text-slate-800">{diff.campo}:</span>
                                    <span className="text-slate-400">{diff.antes}</span>
                                    <ArrowRight className="w-3 h-3 text-blue-900 shrink-0" />
                                    <span className="font-medium text-blue-950">{diff.depois}</span>
                                  </p>
                                ))}
                                {item.alteracoes.length > 4 && (
                                  <p className="text-slate-500">
                                    +{item.alteracoes.length - 4} campo(s) adicional(is)
                                  </p>
                                )}
                                {item.duplicatasParaLimparIds &&
                                  item.duplicatasParaLimparIds.length > 0 && (
                                    <p className="text-amber-800 font-medium">
                                      +{item.duplicatasParaLimparIds.length} duplicata(s) antiga(s)
                                      no banco
                                    </p>
                                  )}
                              </div>
                            ) : item.acao === 'novo' ? (
                              <span className="text-emerald-800">
                                Será inserido
                                {item.dadosMapeados.status
                                  ? ` (${String(item.dadosMapeados.status)})`
                                  : ''}
                              </span>
                            ) : (
                              <span className="text-slate-500">
                                Já atualizado no SGRH
                                {item.duplicatasParaLimparIds &&
                                item.duplicatasParaLimparIds.length > 0
                                  ? ` · ${item.duplicatasParaLimparIds.length} duplicata(s) antiga(s)`
                                  : ''}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {linhasFiltradasPrevia.length > 80 && (
                    <p className="p-3 text-xs text-slate-500 text-center border-t border-slate-200">
                      Exibindo as primeiras 80 linhas de {linhasFiltradasPrevia.length} neste filtro.
                      Todas as {totalAcoesPlanilha} alterações serão aplicadas ao confirmar.
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* ABA 1B: EXTRATOR VBA ACCESS 2010 (v3.1 — 6 PLANILHAS COMPLETAS)     */}
      {/* =================================================================== */}
      {modoImportador === 'vba' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
              <div className="space-y-1">
                <h3 className="text-base font-bold text-slate-900">
                  Extrator VBA Completo para Microsoft Access 2010 (v3.1)
                </h3>
                <p className="text-xs text-slate-600 max-w-3xl">
                  Atualizado com base no esquema real do <span className="font-mono">Sistema do RH_be.accdb</span>.
                  Corrige a extração das fotos de candidatos (cruzando <span className="font-mono">BaseConcurso</span> +{' '}
                  <span className="font-mono">CaminhoFotos</span> para exportar <span className="font-mono">FOTO</span>,{' '}
                  <span className="font-mono">cli_ima</span>, <span className="font-mono">Foto Doc F</span>,{' '}
                  <span className="font-mono">Foto Doc V</span> e <span className="font-mono">Inscricao</span> como texto) e
                  inclui a extração integral do módulo de <strong>Serviço Comunitário</strong> (
                  <span className="font-mono">Apenados</span> + <span className="font-mono">Documentos1</span>) e{' '}
                  <strong>Estagiários</strong>.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(SGRH_ACCESS_2010_VBA_EXTRATOR);
                      setVbaCopiado(true);
                      onNotify('sucesso', 'Código VBA v3.1 copiado! Cole em um Módulo no Access 2010 (Alt+F11).');
                      setTimeout(() => setVbaCopiado(false), 3000);
                    } catch {
                      onNotify('erro', 'Não foi possível copiar automaticamente. Selecione o código abaixo e pressione Ctrl+C.');
                    }
                  }}
                  className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg whitespace-nowrap"
                >
                  {vbaCopiado ? <CheckCircle2 className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  {vbaCopiado ? 'VBA Copiado!' : 'Copiar Código VBA'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const blob = new Blob([SGRH_ACCESS_2010_VBA_EXTRATOR], {
                      type: 'text/plain;charset=utf-8',
                    });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = 'ModExtratorSGRH_v3.bas';
                    document.body.appendChild(a);
                    a.click();
                    a.remove();
                    URL.revokeObjectURL(url);
                    onNotify('sucesso', 'Arquivo ModExtratorSGRH_v3.bas baixado.');
                  }}
                  className="min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg whitespace-nowrap"
                >
                  <Download className="w-4 h-4" />
                  Baixar .bas
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              {[
                {
                  arquivo: '01_Candidatos_Completo.xlsx',
                  detalhe:
                    'BaseConcurso + CaminhoFotos + Documentos + TextoDocAdmissao (incl. FOTO, cli_ima, Foto Doc F, Foto Doc V, Inscricao, NomeMae, ContaBanco, CID).',
                },
                {
                  arquivo: '02_Processos_Secretarias_Completo.xlsx',
                  detalhe: 'Solicitacoes + DetalhesSolicitacao (protocolos, memos, editais e vagas por cargo).',
                },
                {
                  arquivo: '03_Cargos_Vagas.xlsx',
                  detalhe: 'TabelaCargosVagas (totais, ocupadas, carga horária, escolaridade).',
                },
                {
                  arquivo: '04_Apenados_Servico_Comunitario.xlsx',
                  detalhe:
                    'Tabela Apenados completa (processoPMRC, processoPJ, dtNascimento, Pena, LocalPrestacao, ChefiaImediata, OficioTJ, OficioPMRC, Status e flags).',
                },
                {
                  arquivo: '05_Apenados_Documentos.xlsx',
                  detalhe:
                    'Tabela Documentos1 cruzada com Apenados (todos os ofícios, despachos, memorandos, destinatários e textos históricos).',
                },
                {
                  arquivo: '06_Estagiarios_Completo.xlsx',
                  detalhe: 'Tabela Estagiarios completa (incl. fotoEstagiario, Inscrição CIEE, ContaBanco, Período e Turno).',
                },
              ].map((item) => (
                <div key={item.arquivo} className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1">
                  <p className="font-mono font-semibold text-blue-950 break-all">{item.arquivo}</p>
                  <p className="text-slate-600 leading-relaxed">{item.detalhe}</p>
                </div>
              ))}
            </div>

            <div className="bg-blue-50/70 border border-blue-200 rounded-lg p-4 text-xs text-blue-950 space-y-1.5">
              <p className="font-bold">Passo a passo rápido no Access 2010:</p>
              <ol className="list-decimal list-inside space-y-1">
                <li>
                  Abra o banco do RH no Access 2010 e pressione <span className="font-mono font-semibold">Alt + F11</span>.
                </li>
                <li>
                  Clique em <strong>Inserir → Módulo</strong> (ou <strong>Arquivo → Importar Arquivo</strong> com o{' '}
                  <span className="font-mono">.bas</span>) e cole o código abaixo.
                </li>
                <li>
                  Posicione o cursor em <span className="font-mono font-semibold">ExportarTudoParaSGRH</span> e pressione{' '}
                  <span className="font-mono font-semibold">F5</span>. Os 6 arquivos serão salvos em{' '}
                  <span className="font-mono">Área de Trabalho\SGRH_Exportacao_Access\</span>.
                </li>
                <li>
                  Volte para a aba <strong>Planilhas (.xlsx / .csv)</strong> acima e importe primeiro{' '}
                  <span className="font-mono">01_Candidatos_Completo.xlsx</span>, depois{' '}
                  <span className="font-mono">04_Apenados_Servico_Comunitario.xlsx</span> e por último{' '}
                  <span className="font-mono">05_Apenados_Documentos.xlsx</span> (modo <strong>Completar vazios e corrigir status</strong>).
                </li>
              </ol>
            </div>

            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-900 text-slate-200 text-xs font-mono flex items-center justify-between">
                <span>ModExtratorSGRH_v3.bas — VBA Microsoft Access 2010</span>
                <span className="text-slate-400">
                  {SGRH_ACCESS_2010_VBA_EXTRATOR.split('\n').length} linhas
                </span>
              </div>
              <pre className="p-4 bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto max-h-[460px] overflow-y-auto leading-relaxed">
                {SGRH_ACCESS_2010_VBA_EXTRATOR}
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* ABA 2: MIGRADOR DIRETO DE MICROSOFT ACCESS (.accdb / .mdb)          */}
      {/* =================================================================== */}
      {modoImportador === 'accdb' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label
                  htmlFor="accdb-modo-dup"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Tratamento de registros já existentes
                </label>
                <select
                  id="accdb-modo-dup"
                  value={modoDuplicados}
                  onChange={(e) => setModoDuplicados(e.target.value as ModoDuplicados)}
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
                >
                  <option value="atualizar">Atualizar existentes e inserir novos (Upsert)</option>
                  <option value="pular">Apenas inserir novos (pular existentes)</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="accdb-edital"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Edital padrão (se ausente na tabela)
                </label>
                <input
                  id="accdb-edital"
                  type="text"
                  value={accdbEditalPadrao}
                  onChange={(e) => setAccdbEditalPadrao(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label
                  htmlFor="accdb-senha"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Senha do arquivo Access (opcional)
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="accdb-senha"
                    type="password"
                    autoComplete="off"
                    value={accdbSenha}
                    onChange={(e) => setAccdbSenha(e.target.value)}
                    placeholder="Deixe vazio se não tiver senha"
                    className="w-full min-h-[40px] pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </div>

            <div className="border-2 border-dashed border-slate-300 hover:border-blue-900/50 rounded-xl p-6 flex flex-col sm:flex-row items-center justify-between gap-4 bg-slate-50/50 transition-colors">
              <div className="flex items-start gap-3.5">
                <Database className="w-8 h-8 text-blue-900 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {accdbNomeArquivo || 'Selecione o arquivo Sistema do RH_be.accdb'}
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Leitura em memória (até 200 MB em partes de 4 MB). Cruza automaticamente{' '}
                    <span className="font-mono">BaseConcurso + Documentos + TextoDocAdmissao</span>{' '}
                    e <span className="font-mono">Solicitacoes + DetalhesSolicitacao</span>,
                    descartando cópias <span className="font-mono">*2/*3</span> e{' '}
                    <span className="font-mono">BaseConcursoTotal</span>.
                  </p>
                </div>
              </div>

              <label
                className={`min-h-[42px] inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg whitespace-nowrap shrink-0 ${
                  lendoAccdb ? 'opacity-70 cursor-wait pointer-events-none' : 'cursor-pointer'
                }`}
              >
                {lendoAccdb ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Upload className="w-4 h-4" />
                )}
                <span>{lendoAccdb ? 'Processando Access...' : 'Selecionar .accdb / .mdb'}</span>
                <input
                  ref={accdbInputRef}
                  type="file"
                  accept=".accdb,.mdb"
                  disabled={lendoAccdb}
                  onChange={handleSelecionarAccdb}
                  className="hidden"
                />
              </label>
            </div>

            {lendoAccdb && (
              <div className="bg-blue-50/70 border border-blue-200 rounded-lg p-4 space-y-2">
                <div className="flex items-center justify-between gap-3 text-xs font-medium text-blue-950">
                  <span className="inline-flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-900 shrink-0" />
                    {progressoLeituraAccdb || 'Lendo banco Access...'}
                  </span>
                  <span className="font-mono tabular-nums text-blue-900 font-semibold">
                    {percentualLeituraAccdb}%
                  </span>
                </div>
                <div className="w-full h-2 bg-blue-100 rounded-sm overflow-hidden">
                  <div
                    className="h-full bg-blue-900 transition-all duration-200"
                    style={{ width: `${Math.max(4, percentualLeituraAccdb)}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex items-start gap-2.5 text-xs text-slate-500">
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <span>
                Os dados são reconciliados por chave natural (CPF + Edital + Cargo) mesmo para
                registros importados anteriormente, com mascaramento LGPD automático.
              </span>
            </div>
          </div>

          {/* Resultado da Migração Concluída */}
          {resultadoMigracao && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-emerald-900 font-bold text-sm">
                <CheckCircle2 className="w-5 h-5 text-emerald-700" />
                Migração do Access concluída e auditada
              </div>
              <p className="text-sm text-emerald-900 tabular-nums">
                <strong>{resultadoMigracao.totalNovos}</strong> inserido(s) ·{' '}
                <strong>{resultadoMigracao.totalAtualizados}</strong> atualizado(s) ·{' '}
                <strong>{resultadoMigracao.totalPulados}</strong> pulado(s) ·{' '}
                <strong>{resultadoMigracao.totalOrfaosOuErros}</strong> ignorado(s) por erro/sem vínculo.
              </p>
              <div className="overflow-x-auto bg-white border border-emerald-200 rounded-lg">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-2 px-3">Tabela Access</th>
                      <th className="py-2 px-3">Destino SGRH</th>
                      <th className="py-2 px-3 text-right">Novos</th>
                      <th className="py-2 px-3 text-right">Atualizados</th>
                      <th className="py-2 px-3 text-right">Pulados</th>
                      <th className="py-2 px-3 text-right">Erros / Órfãos</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 tabular-nums">
                    {resultadoMigracao.porTabela.map((r) => (
                      <tr key={r.tableName}>
                        <td className="py-2 px-3 font-mono font-medium text-slate-900">
                          {r.tableName}
                        </td>
                        <td className="py-2 px-3 text-slate-700">
                          {DESTINO_ACCDB_META[r.destino].label}
                        </td>
                        <td className="py-2 px-3 text-right font-semibold text-emerald-700">
                          {r.novos}
                        </td>
                        <td className="py-2 px-3 text-right font-semibold text-blue-900">
                          {r.atualizados}
                        </td>
                        <td className="py-2 px-3 text-right text-slate-600">{r.pulados}</td>
                        <td className="py-2 px-3 text-right text-amber-700">{r.orfaosOuErros}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Prévia Interativa das Tabelas Encontradas no .accdb */}
          {tabelasAccdb.length > 0 && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs font-medium text-slate-500">Tabelas no .accdb</p>
                  <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                    {totaisAccdb.tabelasMapeadas} / {totaisAccdb.tabelasTotal}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">mapeadas para migração</p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs font-medium text-slate-500">Registros Únicos Prontos</p>
                  <p className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
                    {totaisAccdb.validosUnicos}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">validados para gravação</p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs font-medium text-slate-500">Duplicatas Removidas</p>
                  <p className="text-2xl font-bold text-blue-900 mt-1 tabular-nums">
                    {totaisAccdb.duplicadosInternos}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">redundâncias limpas no arquivo</p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs font-medium text-slate-500">Linhas com Pendência</p>
                  <p className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">
                    {totaisAccdb.invalidos}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">ex.: CPF inválido ou vazio</p>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      Mapa de Tabelas Detectadas no Access
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Revise ou ajuste o destino de qualquer tabela antes de iniciar a migração.
                      Tabelas marcadas como &ldquo;Ignorar&rdquo; não serão gravadas.
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={migrandoAccdb || totaisAccdb.validosUnicos === 0}
                    onClick={() => void handleExecutarMigracaoAccdb()}
                    className="min-h-[42px] inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0"
                  >
                    {migrandoAccdb ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4" />
                    )}
                    {migrandoAccdb
                      ? 'Migrando...'
                      : `Confirmar Migração (${totaisAccdb.validosUnicos} registros)`}
                  </button>
                </div>

                {migrandoAccdb && etapaMigracao && (
                  <div className="px-5 py-3 bg-blue-50 border-b border-blue-200 text-xs font-medium text-blue-950 flex items-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-blue-900 shrink-0" />
                    <span>{etapaMigracao}</span>
                  </div>
                )}

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                        <th className="py-3 px-4">Tabela no Access</th>
                        <th className="py-3 px-4 text-right">Linhas</th>
                        <th className="py-3 px-4">Destino no SGRH</th>
                        <th className="py-3 px-4 text-right">Únicos / Dupl. / Erros</th>
                        <th className="py-3 px-4 text-right">Detalhes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {tabelasAccdb.map((tbl, idx) => {
                        const prev = previasAccdb[idx];
                        const destinoAtual = mapaDestinos[tbl.name] ?? 'ignorar';
                        const expandida = tabelaExpandida === tbl.name;
                        return (
                          <React.Fragment key={tbl.name}>
                            <tr className={destinoAtual === 'ignorar' ? 'bg-slate-50/50 text-slate-500' : ''}>
                              <td className="py-3 px-4">
                                <p className="font-mono font-semibold text-slate-900 text-xs">
                                  {tbl.name}
                                </p>
                                <p className="text-xs text-slate-500 mt-0.5 truncate max-w-xs">
                                  {tbl.readError
                                    ? `Erro de leitura: ${tbl.readError}`
                                    : `${tbl.columns.length} colunas: ${tbl.columns.slice(0, 5).join(', ')}${
                                        tbl.columns.length > 5 ? '...' : ''
                                      }`}
                                </p>
                              </td>
                              <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                                {tbl.rowCount}
                                {tbl.truncated ? '+' : ''}
                              </td>
                              <td className="py-3 px-4">
                                <select
                                  aria-label={`Destino para tabela ${tbl.name}`}
                                  disabled={Boolean(tbl.readError) || tbl.rowCount === 0}
                                  value={destinoAtual}
                                  onChange={(e) =>
                                    setMapaDestinos((old) => ({
                                      ...old,
                                      [tbl.name]: e.target.value as DestinoAccdb,
                                    }))
                                  }
                                  className="min-h-[36px] px-2.5 py-1 text-xs border border-slate-300 rounded-md bg-white text-slate-900 disabled:bg-slate-100"
                                >
                                  {destinosAccdbPermitidos.map((d) => (
                                    <option key={d} value={d}>
                                      {DESTINO_ACCDB_META[d].label}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="py-3 px-4 text-right text-xs tabular-nums whitespace-nowrap">
                                {destinoAtual === 'ignorar' ? (
                                  <span className="text-slate-400">Ignorada</span>
                                ) : (
                                  <>
                                    <span className="font-semibold text-emerald-700">
                                      {prev.validosUnicos}
                                    </span>{' '}
                                    ·{' '}
                                    <span className="text-blue-900">{prev.duplicadosInternos}</span> ·{' '}
                                    <span className={prev.invalidos > 0 ? 'text-red-700 font-semibold' : 'text-slate-500'}>
                                      {prev.invalidos}
                                    </span>
                                  </>
                                )}
                              </td>
                              <td className="py-3 px-4 text-right">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setTabelaExpandida(expandida ? null : tbl.name)
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 border border-slate-200 rounded"
                                >
                                  {expandida ? (
                                    <>
                                      Ocultar <ChevronUp className="w-3.5 h-3.5" />
                                    </>
                                  ) : (
                                    <>
                                      Colunas <ChevronDown className="w-3.5 h-3.5" />
                                    </>
                                  )}
                                </button>
                              </td>
                            </tr>
                            {expandida && (
                              <tr className="bg-slate-50">
                                <td colSpan={5} className="p-4 text-xs space-y-2">
                                  <p className="text-slate-700">
                                    <strong>Todas as colunas ({tbl.columns.length}):</strong>{' '}
                                    <span className="font-mono">{tbl.columns.join(', ')}</span>
                                  </p>
                                  {prev.errosAmostra.length > 0 && (
                                    <div className="bg-red-50 border border-red-200 rounded-lg p-3 space-y-1 text-red-900">
                                      <p className="font-semibold flex items-center gap-1.5">
                                        <AlertTriangle className="w-3.5 h-3.5" />
                                        Amostra de linhas ignoradas por validação ({prev.invalidos} total):
                                      </p>
                                      {prev.errosAmostra.slice(0, 8).map((er) => (
                                        <p key={`${er.linha}-${er.motivo}`} className="font-mono">
                                          Linha #{er.linha}: {er.motivo}
                                        </p>
                                      ))}
                                    </div>
                                  )}
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* ABA 3: HIGIENIZAÇÃO DO BANCO DE CANDIDATOS (EXPURGO PRÉ-2019)       */}
      {/* =================================================================== */}
      {modoImportador === 'higienizacao' && (
        <DatabaseSanitizerPanel perfil={perfil} onNotify={onNotify} />
      )}
    </div>
  );
}
