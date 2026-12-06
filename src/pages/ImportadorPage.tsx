import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  FileSpreadsheet,
  KeyRound,
  Loader2,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import type { PerfilUsuario, UsuarioPerfil } from '../types/database.ts';
import {
  executarImportacaoEmLote,
  lerArquivoPlanilha,
  validarPreviaImportacao,
  type DestinoImportacao,
  type ResultadoPreviaImportacao,
} from '../services/spreadsheetImporter.ts';
import {
  DESTINO_ACCDB_META,
  detectarDestinoTabelaAccess,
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
    titulo: 'Candidatos de Concursos / PSS',
    descricao: 'Importação de planilhas de bancas organizadoras ou tabelas exportadas do Access.',
    colunasExemplo:
      'Nome, CPF, Cargo, Edital, Inscricao, Posicao, Class Cota Racial, Class PcD, Nota, Email, Telefone',
    roles: ['admin_rh', 'operador_concursos'],
  },
  {
    id: 'cargos_vagas',
    titulo: 'Quadro de Cargos e Vagas',
    descricao: 'Importação da Tabela de Cargos e Vagas (Total, Ocupados, Escolaridade).',
    colunasExemplo: 'Codigo, Cargo, Total, Ocupados, Escolaridade',
    roles: ['admin_rh', 'operador_concursos'],
  },
  {
    id: 'estagiarios',
    titulo: 'Estagiários (CIEE)',
    descricao: 'Importação em lote do cadastro de estagiários ativos com validação de CPF.',
    colunasExemplo: 'Nome, CPF, Secretaria, Curso, Instituicao, PcD, Regime, Meses Acumulados',
    roles: ['admin_rh', 'operador_estagios'],
  },
  {
    id: 'apenados',
    titulo: 'Serviços Comunitários (Apenados TJ-RJ)',
    descricao: 'Importação de prestadores com cálculo automático da data final prevista da pena.',
    colunasExemplo:
      'Nome, CPF, Processo, Vara, Secretaria, Local, Dt Inicio, Tempo da Pena, Carga Horaria, Horas Cumpridas',
    roles: ['admin_rh', 'operador_comunitario'],
  },
];

const DESTINOS_ACCDB_LISTA = Object.keys(DESTINO_ACCDB_META) as DestinoAccdb[];

export function ImportadorPage({ perfil, onNotify, onContextSummary }: ImportadorPageProps) {
  const [modoImportador, setModoImportador] = useState<'accdb' | 'planilha'>('accdb');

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
  // ESTADO: PLANILHA AVULSA (.xlsx / .csv / .json)
  // =========================================================================
  const destinosPlanilhaPermitidos = useMemo(
    () => DESTINOS_PLANILHA.filter((d) => d.roles.includes(perfil.perfil)),
    [perfil.perfil]
  );
  const [destinoPlanilha, setDestinoPlanilha] = useState<DestinoImportacao>(
    destinosPlanilhaPermitidos[0]?.id ?? 'candidatos'
  );
  const [editalPadraoPlanilha, setEditalPadraoPlanilha] = useState(
    'MUNICÍPIO DE RIO CLARO - CONCURSO PÚBLICO - 01/2023'
  );
  const [nomeArquivoPlanilha, setNomeArquivoPlanilha] = useState('');
  const [lendoPlanilha, setLendoPlanilha] = useState(false);
  const [importandoPlanilha, setImportandoPlanilha] = useState(false);
  const [previaPlanilha, setPreviaPlanilha] = useState<ResultadoPreviaImportacao | null>(null);
  const planilhaInputRef = useRef<HTMLInputElement | null>(null);

  const destinoPlanilhaAtual =
    destinosPlanilhaPermitidos.find((d) => d.id === destinoPlanilha) ??
    destinosPlanilhaPermitidos[0];

  useEffect(() => {
    if (modoImportador === 'accdb') {
      onContextSummary(
        `Migrador Direto de Access (.accdb/.mdb): ${
          tabelasAccdb.length > 0
            ? `${totaisAccdb.tabelasTotal} tabelas lidas (${totaisAccdb.tabelasMapeadas} mapeadas, ${totaisAccdb.validosUnicos} registros únicos prontos, ${totaisAccdb.duplicadosInternos} duplicatas eliminadas).`
            : 'Aguardando seleção do arquivo Sistema do RH_be.accdb.'
        }`
      );
    } else {
      onContextSummary(
        `Importador de Planilhas (.xlsx, .csv, .json). Destino: ${
          destinoPlanilhaAtual?.titulo || destinoPlanilha
        }.`
      );
    }
  }, [
    modoImportador,
    tabelasAccdb.length,
    totaisAccdb,
    destinoPlanilha,
    destinoPlanilhaAtual,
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
      setTabelasAccdb(parsed.tables);

      const autoMap: Record<string, DestinoAccdb> = {};
      for (const tbl of parsed.tables) {
        autoMap[tbl.name] = detectarDestinoTabelaAccess(tbl, perfil.perfil);
      }
      setMapaDestinos(autoMap);

      const qtdMapeadas = Object.values(autoMap).filter((v) => v !== 'ignorar').length;
      onNotify(
        'sucesso',
        `Banco Access lido em memória: ${parsed.totalTables} tabela(s) encontrada(s), ${qtdMapeadas} mapeada(s) automaticamente.`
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
    setEtapaMigracao('Preparando índices e verificando registros existentes...');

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
  // HANDLERS: PLANILHA AVULSA (.xlsx / .csv / .json)
  // =========================================================================

  async function handleSelecionarPlanilha(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setLendoPlanilha(true);
    setNomeArquivoPlanilha(file.name);
    try {
      const rows = await lerArquivoPlanilha(file);
      if (rows.length === 0) {
        onNotify('erro', 'O arquivo selecionado não contém linhas de dados.');
        setPreviaPlanilha(null);
        return;
      }
      const resultado = validarPreviaImportacao(rows, destinoPlanilha, editalPadraoPlanilha);
      setPreviaPlanilha(resultado);
      onNotify(
        'info',
        `Arquivo lido: ${resultado.validas} linha(s) válida(s) e ${resultado.invalidas} com pendência.`
      );
    } catch (err) {
      setPreviaPlanilha(null);
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao ler o arquivo selecionado.');
    } finally {
      setLendoPlanilha(false);
    }
  }

  async function handleConfirmarImportacaoPlanilha() {
    if (!previaPlanilha || previaPlanilha.validas === 0) return;
    setImportandoPlanilha(true);
    try {
      const { importados } = await executarImportacaoEmLote(previaPlanilha);
      onNotify(
        'sucesso',
        `Importação concluída: ${importados} registro(s) gravado(s) em "${destinoPlanilhaAtual?.titulo}".`
      );
      setPreviaPlanilha(null);
      setNomeArquivoPlanilha('');
      if (planilhaInputRef.current) planilhaInputRef.current.value = '';
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao importar registros em lote.');
    } finally {
      setImportandoPlanilha(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Cabeçalho + Seletor de Modo */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Importação e Migração do Access 2010</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Carregue diretamente o arquivo <span className="font-mono text-slate-700">Sistema do RH_be.accdb</span>{' '}
            sem duplicidades ou importe planilhas avulsas (.xlsx, .csv, .json).
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1 self-start">
          <button
            type="button"
            onClick={() => setModoImportador('accdb')}
            className={`px-3.5 py-2 text-sm font-medium rounded-md inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
              modoImportador === 'accdb'
                ? 'bg-blue-900 text-white'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <Database className="w-4 h-4" />
            Migrador Direto (.accdb)
          </button>
          <button
            type="button"
            onClick={() => setModoImportador('planilha')}
            className={`px-3.5 py-2 text-sm font-medium rounded-md inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
              modoImportador === 'planilha'
                ? 'bg-blue-900 text-white'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4" />
            Planilhas (.xlsx / .csv)
          </button>
        </div>
      </div>

      {/* =================================================================== */}
      {/* ABA 1: MIGRADOR DIRETO DE MICROSOFT ACCESS (.accdb / .mdb)          */}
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
                    Leitura 100% em memória (até 200 MB, com envio automático em partes de 4 MB).
                    Descarta automaticamente tabelas de senha, temporárias e duplicatas por chave
                    natural (CPF, Código ou Processo).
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
                Os dados são extraídos com validação de CPF e mascaramento LGPD automático. Contratos
                de estágio e frequências de apenados são vinculados aos registros-pai e recalculam
                automaticamente o teto de 24 meses e as horas cumpridas.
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
      {/* ABA 2: IMPORTADOR DE PLANILHA AVULSA (.xlsx / .csv / .json)         */}
      {/* =================================================================== */}
      {modoImportador === 'planilha' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="select-destino"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  1. Tabela de destino no SGRH
                </label>
                <select
                  id="select-destino"
                  value={destinoPlanilha}
                  onChange={(e) => {
                    setDestinoPlanilha(e.target.value as DestinoImportacao);
                    setPreviaPlanilha(null);
                    setNomeArquivoPlanilha('');
                    if (planilhaInputRef.current) planilhaInputRef.current.value = '';
                  }}
                  className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
                >
                  {destinosPlanilhaPermitidos.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.titulo}
                    </option>
                  ))}
                </select>
                {destinoPlanilhaAtual && (
                  <p className="text-xs text-slate-500 mt-1.5">{destinoPlanilhaAtual.descricao}</p>
                )}
              </div>

              {destinoPlanilha === 'candidatos' && (
                <div>
                  <label
                    htmlFor="input-edital-padrao"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Edital padrão (usado se a planilha não tiver coluna &ldquo;Edital&rdquo;)
                  </label>
                  <input
                    id="input-edital-padrao"
                    type="text"
                    value={editalPadraoPlanilha}
                    onChange={(e) => setEditalPadraoPlanilha(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              )}
            </div>

            {destinoPlanilhaAtual && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs text-slate-600">
                <span className="font-semibold text-slate-800">
                  Colunas reconhecidas automaticamente:{' '}
                </span>
                <span className="font-mono">{destinoPlanilhaAtual.colunasExemplo}</span>
              </div>
            )}

            <div className="pt-2">
              <p className="text-xs font-semibold text-slate-700 mb-2">
                2. Selecionar arquivo Excel (.xlsx/.xls), CSV ou JSON
              </p>
              <div className="border-2 border-dashed border-slate-300 hover:border-blue-900/50 rounded-xl p-6 flex flex-col sm:flex-row items-center justify-between gap-4 bg-slate-50/50 transition-colors">
                <div className="flex items-center gap-3.5">
                  <FileSpreadsheet className="w-8 h-8 text-blue-900 shrink-0" />
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {nomeArquivoPlanilha || 'Nenhum arquivo selecionado'}
                    </p>
                    <p className="text-xs text-slate-500">
                      CPFs inválidos ou com dígitos repetidos são bloqueados na prévia antes de
                      gravar.
                    </p>
                  </div>
                </div>

                <label className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg cursor-pointer whitespace-nowrap shrink-0">
                  {lendoPlanilha ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Upload className="w-4 h-4" />
                  )}
                  <span>{lendoPlanilha ? 'Lendo...' : 'Escolher arquivo'}</span>
                  <input
                    ref={planilhaInputRef}
                    type="file"
                    accept=".xlsx,.xls,.csv,.json"
                    onChange={handleSelecionarPlanilha}
                    className="hidden"
                  />
                </label>
              </div>
            </div>
          </div>

          {previaPlanilha && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <h3 className="text-base font-bold text-slate-900">
                    Prévia de Validação ({previaPlanilha.totalLinhas} linhas)
                  </h3>
                  <p className="text-xs text-slate-600 tabular-nums">
                    <span className="font-semibold text-emerald-700">
                      {previaPlanilha.validas} válidas
                    </span>{' '}
                    ·{' '}
                    <span className="font-semibold text-red-700">
                      {previaPlanilha.invalidas} com erro (ignoradas)
                    </span>{' '}
                    · Colunas detectadas: {previaPlanilha.colunasDetectadas.join(', ')}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={importandoPlanilha || previaPlanilha.validas === 0}
                  onClick={() => void handleConfirmarImportacaoPlanilha()}
                  className="min-h-[42px] inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0"
                >
                  {importandoPlanilha ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  {importandoPlanilha
                    ? 'Importando lote...'
                    : `Confirmar Importação (${previaPlanilha.validas} registros)`}
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                      <th className="py-2.5 px-4">Linha</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4">Resumo Mapeado</th>
                      <th className="py-2.5 px-4">Motivo / Observação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {previaPlanilha.linhas.slice(0, 60).map((item) => (
                      <tr key={item.linha} className={item.valido ? '' : 'bg-red-50/40'}>
                        <td className="py-2.5 px-4 font-mono text-xs text-slate-500 tabular-nums">
                          #{item.linha}
                        </td>
                        <td className="py-2.5 px-4 text-xs font-semibold">
                          {item.valido ? (
                            <span className="text-emerald-700 inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Válida
                            </span>
                          ) : (
                            <span className="text-red-700 inline-flex items-center gap-1">
                              <AlertTriangle className="w-3.5 h-3.5" /> Inválida
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-slate-800">
                          {String(item.dadosMapeados.nome || '-')}
                          {item.dadosMapeados.cpfMascarado
                            ? ` · CPF ${String(item.dadosMapeados.cpfMascarado)}`
                            : ''}
                          {item.dadosMapeados.cargoNome
                            ? ` · ${String(item.dadosMapeados.cargoNome)}`
                            : ''}
                          {item.dadosMapeados.secretaria
                            ? ` · ${String(item.dadosMapeados.secretaria)}`
                            : ''}
                          {item.dadosMapeados.processoJudicial
                            ? ` · Proc. ${String(item.dadosMapeados.processoJudicial)}`
                            : ''}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-red-700">
                          {item.erro || 'Pronto para gravar'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {previaPlanilha.linhas.length > 60 && (
                  <p className="p-3 text-xs text-slate-500 text-center border-t border-slate-200">
                    Exibindo as primeiras 60 linhas de {previaPlanilha.linhas.length}. Todas as{' '}
                    {previaPlanilha.validas} linhas válidas serão gravadas ao confirmar.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
