import React, { useEffect, useState } from 'react';
import {
  Calendar,
  Check,
  Loader2,
  Palette,
  Plus,
  RefreshCw,
  Save,
  Shield,
  Trash2,
} from 'lucide-react';
import type {
  AuditLog,
  ConfiguracaoRH,
  FeriadoMunicipal,
  ModeloDocumento,
  PerfilUsuario,
  TipoFeriado,
  UsuarioPerfil,
} from '../types/database.ts';
import {
  atualizarPerfilUsuarioAdmin,
  excluirFeriado,
  listarAuditLogs,
  listarConfiguracoesRH,
  listarFeriadosAno,
  listarModelosDocumentos,
  listarUsuarios,
  salvarConfiguracaoRH,
  salvarFeriadoCustomizado,
  salvarModeloDocumento,
  sincronizarFeriadosAno,
} from '../services/rhRepository.ts';
import {
  formatarDataBR,
  PARAMETROS_ESTAGIO_PADRAO,
} from '../services/domainRules.ts';
import { DADOS_INSTITUCIONAIS_PADRAO } from '../services/templatesCatalog.ts';
import { SGRH_THEMES, useSgrhTheme } from '../contexts/ThemeContext.tsx';

interface ConfiguracoesPageProps {
  perfil: UsuarioPerfil;
  onNotify: (tipo: 'sucesso' | 'erro' | 'info', texto: string) => void;
  onContextSummary: (summary: string) => void;
}

const PERFIS_OPCOES: Array<{ value: PerfilUsuario; label: string }> = [
  { value: 'admin_rh', label: 'Administrador RH' },
  { value: 'operador_concursos', label: 'Operador Concursos' },
  { value: 'operador_estagios', label: 'Operador Estágios' },
  { value: 'operador_comunitario', label: 'Operador Comunitário' },
  { value: 'consulta_secretaria', label: 'Consulta Secretaria' },
];

const TIPO_FERIADO_LABELS: Record<TipoFeriado, string> = {
  nacional: 'Nacional',
  estadual_rj: 'Estadual (RJ)',
  municipal_rc: 'Municipal (Rio Claro)',
  ponto_facultativo: 'Ponto Facultativo',
  movel: 'Móvel (Páscoa)',
};

export function ConfiguracoesPage({
  perfil,
  onNotify,
  onContextSummary,
}: ConfiguracoesPageProps) {
  const isAdmin = perfil.perfil === 'admin_rh';
  const { theme, setTheme } = useSgrhTheme();
  const [subtab, setSubtab] = useState<
    'parametros' | 'calendario' | 'modelos' | 'usuarios' | 'auditoria'
  >('parametros');
  const [loading, setLoading] = useState(true);

  // Parâmetros
  const [salvandoParam, setSalvandoParam] = useState(false);
  const [formInst, setFormInst] = useState({
    orgaoNome: DADOS_INSTITUCIONAIS_PADRAO.orgaoNome,
    cnpj: DADOS_INSTITUCIONAIS_PADRAO.cnpj,
    enderecoInstitucional: DADOS_INSTITUCIONAIS_PADRAO.enderecoInstitucional,
  });
  const [formEstagio, setFormEstagio] = useState({
    valorBolsa: Number(PARAMETROS_ESTAGIO_PADRAO.valorBolsa),
    valorTransporte: Number(PARAMETROS_ESTAGIO_PADRAO.valorTransporte),
    valorTaxaCiee: Number(PARAMETROS_ESTAGIO_PADRAO.valorTaxaCiee),
    prazoPadraoMeses: Number(PARAMETROS_ESTAGIO_PADRAO.prazoPadraoMeses),
    tetoMesesCnpj: Number(PARAMETROS_ESTAGIO_PADRAO.tetoMesesCnpj),
  });
  const [formAssinantes, setFormAssinantes] = useState({
    assinanteDiretorNome: DADOS_INSTITUCIONAIS_PADRAO.assinanteDiretorNome,
    assinanteDiretorCargo: DADOS_INSTITUCIONAIS_PADRAO.assinanteDiretorCargo,
    assinanteDiretorMatricula: DADOS_INSTITUCIONAIS_PADRAO.assinanteDiretorMatricula,
    assinanteSecretarioNome: DADOS_INSTITUCIONAIS_PADRAO.assinanteSecretarioNome,
    assinanteSecretarioCargo: DADOS_INSTITUCIONAIS_PADRAO.assinanteSecretarioCargo,
    comissaoHeteroidentificacao: DADOS_INSTITUCIONAIS_PADRAO.comissaoHeteroidentificacao,
  });

  // Calendário
  const [anoFeriado, setAnoFeriado] = useState(new Date().getFullYear());
  const [feriados, setFeriados] = useState<FeriadoMunicipal[]>([]);
  const [sincronizandoFeriados, setSincronizandoFeriados] = useState(false);
  const [novoFeriado, setNovoFeriado] = useState({
    data: `${new Date().getFullYear()}-05-19`,
    nome: '',
    tipo: 'municipal_rc' as TipoFeriado,
    observacao: '',
  });

  // Modelos
  const [modelos, setModelos] = useState<ModeloDocumento[]>([]);
  const [modeloSelecionado, setModeloSelecionado] = useState<ModeloDocumento | null>(null);
  const [salvandoModelo, setSalvandoModelo] = useState(false);

  // Usuários & Auditoria (Admin)
  const [usuarios, setUsuarios] = useState<UsuarioPerfil[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  async function carregarBase() {
    setLoading(true);
    try {
      const [cfgMap, ferList, modList] = await Promise.all([
        listarConfiguracoesRH(),
        listarFeriadosAno(anoFeriado),
        listarModelosDocumentos(),
      ]);

      aplicarConfigsNoForm(cfgMap);
      setFeriados(ferList);
      setModelos(modList);
      if (modList.length > 0 && !modeloSelecionado) {
        setModeloSelecionado(modList[0]);
      }

      if (isAdmin) {
        const [uList, aList] = await Promise.all([listarUsuarios(), listarAuditLogs(80)]);
        setUsuarios(uList);
        setAuditLogs(aList);
      }

      onContextSummary(
        `Configurações e LGPD: ${ferList.length} feriados carregados para ${anoFeriado}, ${modList.length} modelos de documentos versionados${
          isAdmin ? `, gestão RBAC ativa` : ''
        }.`
      );
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao carregar configurações.');
    } finally {
      setLoading(false);
    }
  }

  function aplicarConfigsNoForm(cfgMap: Record<string, ConfiguracaoRH>) {
    if (cfgMap.institucional_prefeitura) {
      setFormInst({
        orgaoNome:
          cfgMap.institucional_prefeitura.orgaoNome || DADOS_INSTITUCIONAIS_PADRAO.orgaoNome,
        cnpj: cfgMap.institucional_prefeitura.cnpj || DADOS_INSTITUCIONAIS_PADRAO.cnpj,
        enderecoInstitucional:
          cfgMap.institucional_prefeitura.enderecoInstitucional ||
          DADOS_INSTITUCIONAIS_PADRAO.enderecoInstitucional,
      });
    }
    if (cfgMap.parametros_estagio) {
      setFormEstagio({
        valorBolsa: cfgMap.parametros_estagio.valorBolsa ?? PARAMETROS_ESTAGIO_PADRAO.valorBolsa,
        valorTransporte:
          cfgMap.parametros_estagio.valorTransporte ?? PARAMETROS_ESTAGIO_PADRAO.valorTransporte,
        valorTaxaCiee:
          cfgMap.parametros_estagio.valorTaxaCiee ?? PARAMETROS_ESTAGIO_PADRAO.valorTaxaCiee,
        prazoPadraoMeses:
          cfgMap.parametros_estagio.prazoPadraoMeses ?? PARAMETROS_ESTAGIO_PADRAO.prazoPadraoMeses,
        tetoMesesCnpj:
          cfgMap.parametros_estagio.tetoMesesCnpj ?? PARAMETROS_ESTAGIO_PADRAO.tetoMesesCnpj,
      });
    }
    if (cfgMap.assinantes_oficiais || cfgMap.comissao_heteroidentificacao) {
      setFormAssinantes({
        assinanteDiretorNome:
          cfgMap.assinantes_oficiais?.assinanteDiretorNome ||
          DADOS_INSTITUCIONAIS_PADRAO.assinanteDiretorNome,
        assinanteDiretorCargo:
          cfgMap.assinantes_oficiais?.assinanteDiretorCargo ||
          DADOS_INSTITUCIONAIS_PADRAO.assinanteDiretorCargo,
        assinanteDiretorMatricula:
          cfgMap.assinantes_oficiais?.assinanteDiretorMatricula ||
          DADOS_INSTITUCIONAIS_PADRAO.assinanteDiretorMatricula,
        assinanteSecretarioNome:
          cfgMap.assinantes_oficiais?.assinanteSecretarioNome ||
          DADOS_INSTITUCIONAIS_PADRAO.assinanteSecretarioNome,
        assinanteSecretarioCargo:
          cfgMap.assinantes_oficiais?.assinanteSecretarioCargo ||
          DADOS_INSTITUCIONAIS_PADRAO.assinanteSecretarioCargo,
        comissaoHeteroidentificacao:
          cfgMap.comissao_heteroidentificacao?.textoConteudo ||
          DADOS_INSTITUCIONAIS_PADRAO.comissaoHeteroidentificacao,
      });
    }
  }

  useEffect(() => {
    void carregarBase();
  }, [anoFeriado]);

  async function handleSalvarParametros(e: React.FormEvent) {
    e.preventDefault();
    if (!isAdmin) return;
    setSalvandoParam(true);
    try {
      await Promise.all([
        salvarConfiguracaoRH('institucional_prefeitura', {
          titulo: 'Dados Institucionais — Prefeitura de Rio Claro/RJ',
          ...formInst,
        }),
        salvarConfiguracaoRH('parametros_estagio', {
          titulo: 'Parâmetros Financeiros de Estágios (CIEE)',
          ...formEstagio,
        }),
        salvarConfiguracaoRH('assinantes_oficiais', {
          titulo: 'Assinantes Oficiais do DRH / Administração',
          assinanteDiretorNome: formAssinantes.assinanteDiretorNome,
          assinanteDiretorCargo: formAssinantes.assinanteDiretorCargo,
          assinanteDiretorMatricula: formAssinantes.assinanteDiretorMatricula,
          assinanteSecretarioNome: formAssinantes.assinanteSecretarioNome,
          assinanteSecretarioCargo: formAssinantes.assinanteSecretarioCargo,
        }),
        salvarConfiguracaoRH('comissao_heteroidentificacao', {
          titulo: 'Comissão de Heteroidentificação (Cota Racial)',
          textoConteudo: formAssinantes.comissaoHeteroidentificacao,
        }),
      ]);
      onNotify('sucesso', 'Parâmetros institucionais, valores CIEE e assinantes atualizados.');
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao salvar parâmetros.');
    } finally {
      setSalvandoParam(false);
    }
  }

  async function handleSincronizarFeriados() {
    if (!isAdmin) return;
    setSincronizandoFeriados(true);
    try {
      const qtd = await sincronizarFeriadosAno(anoFeriado);
      const lista = await listarFeriadosAno(anoFeriado);
      setFeriados(lista);
      onNotify(
        'sucesso',
        `Calendário ${anoFeriado} sincronizado com ${qtd} feriados (Nacionais, RJ, Móveis de Gauss e Rio Claro).`
      );
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao sincronizar feriados.');
    } finally {
      setSincronizandoFeriados(false);
    }
  }

  async function handleAdicionarFeriado(e: React.FormEvent) {
    e.preventDefault();
    if (!isAdmin || !novoFeriado.nome.trim()) return;
    try {
      const anoData = Number(novoFeriado.data.slice(0, 4)) || anoFeriado;
      await salvarFeriadoCustomizado({
        data: novoFeriado.data,
        ano: anoData,
        nome: novoFeriado.nome.trim(),
        tipo: novoFeriado.tipo,
        ativo: true,
        observacao: novoFeriado.observacao.trim() || undefined,
      });
      setNovoFeriado((prev) => ({ ...prev, nome: '', observacao: '' }));
      const lista = await listarFeriadosAno(anoFeriado);
      setFeriados(lista);
      onNotify('sucesso', 'Feriado ou ponto facultativo registrado no calendário.');
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao salvar feriado.');
    }
  }

  async function handleExcluirFeriado(id?: string) {
    if (!isAdmin || !id) return;
    try {
      await excluirFeriado(id);
      setFeriados((prev) => prev.filter((f) => f.id !== id));
      onNotify('sucesso', 'Data removida do calendário.');
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao remover data.');
    }
  }

  async function handleSalvarModelo(e: React.FormEvent) {
    e.preventDefault();
    if (!isAdmin || !modeloSelecionado) return;
    setSalvandoModelo(true);
    try {
      await salvarModeloDocumento(
        {
          codigo: modeloSelecionado.codigo,
          titulo: modeloSelecionado.titulo,
          modulo: modeloSelecionado.modulo,
          formato: modeloSelecionado.formato,
          versao: (modeloSelecionado.versao || 1) + 1,
          corpoTemplate: modeloSelecionado.corpoTemplate,
          cabecalhoBrasao: modeloSelecionado.cabecalhoBrasao,
          ativo: modeloSelecionado.ativo,
          externalGeneratorSlug: modeloSelecionado.externalGeneratorSlug || undefined,
        },
        modeloSelecionado.id
      );
      const lista = await listarModelosDocumentos();
      setModelos(lista);
      const atualizado = lista.find((m) => m.id === modeloSelecionado.id) || null;
      setModeloSelecionado(atualizado);
      onNotify('sucesso', 'Modelo atualizado e nova versão gravada para o Gerador Oficial.');
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao salvar modelo.');
    } finally {
      setSalvandoModelo(false);
    }
  }

  async function handleAtualizarUsuario(
    u: UsuarioPerfil,
    changes: Partial<Pick<UsuarioPerfil, 'perfil' | 'secretaria' | 'ativo'>>
  ) {
    if (!isAdmin || !u.id) return;
    try {
      await atualizarPerfilUsuarioAdmin(u.id, changes);
      setUsuarios((prev) =>
        prev.map((item) => (item.id === u.id ? { ...item, ...changes } : item))
      );
      onNotify('sucesso', `Permissões de ${u.nome} atualizadas.`);
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao atualizar usuário.');
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-slate-500 gap-2.5">
        <Loader2 className="w-5 h-5 animate-spin text-blue-900" />
        <span className="text-sm">Carregando parâmetros institucionais e LGPD...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Configurações, Calendário e LGPD</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Parâmetros parametrizáveis (sem código fixo), calendário dinâmico de Rio Claro/RJ,
            catálogo de modelos e trilha de auditoria.
          </p>
        </div>

        <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-white p-1 self-start">
          {(
            [
              { id: 'parametros', label: 'Parâmetros', adminOnly: false },
              { id: 'calendario', label: 'Calendário', adminOnly: false },
              { id: 'modelos', label: 'Modelos', adminOnly: false },
              { id: 'usuarios', label: 'Usuários RBAC', adminOnly: true },
              { id: 'auditoria', label: 'Auditoria LGPD', adminOnly: true },
            ] as const
          )
            .filter((t) => !t.adminOnly || isAdmin)
            .map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubtab(t.id)}
                className={`px-3.5 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                  subtab === t.id
                    ? 'bg-blue-900 text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                {t.label}
              </button>
            ))}
        </div>
      </div>

      {/* ABA 1: PARÂMETROS & ASSINANTES */}
      {subtab === 'parametros' && (
        <div className="space-y-6">
          {/* Preferência Pessoal de Cor, Fundo e Tipografia (disponível para todos os perfis) */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <Palette className="w-5 h-5 text-blue-900 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Aparência, Cores de Fundo e Tipografia
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Cada opção altera a cor principal, o fundo das telas e a família tipográfica de
                    todo o SGRH. Sua escolha fica salva neste dispositivo.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {SGRH_THEMES.map((item) => {
                const ativo = theme === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setTheme(item.id);
                      onNotify('sucesso', `Aparência alterada para ${item.nome} (${item.fontLabel}).`);
                    }}
                    aria-pressed={ativo}
                    className={`text-left p-3.5 rounded-xl border transition-all flex flex-col justify-between gap-3 ${
                      ativo
                        ? 'border-blue-900 ring-2 ring-blue-900/20'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                    style={{ backgroundColor: item.canvasHex }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-6 h-6 rounded-md border border-black/10 shrink-0"
                          style={{ backgroundColor: item.primaryHex }}
                          title="Cor principal"
                        />
                        <span
                          className="w-3.5 h-6 rounded-md border border-black/10 shrink-0"
                          style={{ backgroundColor: item.accentHex }}
                          title="Cor de destaque"
                        />
                        <span
                          className="w-6 h-6 rounded-md border border-slate-300/80 shrink-0 bg-white flex items-center justify-center text-[11px] font-bold text-slate-800"
                          style={{ fontFamily: item.fontDisplayCss }}
                          title={`Fonte: ${item.fontLabel}`}
                        >
                          Aa
                        </span>
                      </div>
                      {ativo && (
                        <span className="w-5 h-5 rounded-full bg-blue-900 text-white inline-flex items-center justify-center shrink-0">
                          <Check className="w-3 h-3" />
                        </span>
                      )}
                    </div>
                    <div className="bg-white/90 rounded-lg p-2.5 border border-black/5 space-y-1">
                      <p
                        className="text-sm font-bold text-slate-900 leading-tight"
                        style={{ fontFamily: item.fontDisplayCss }}
                      >
                        {item.nome}
                      </p>
                      <p className="text-[11px] text-slate-600 leading-snug">{item.descricao}</p>
                      <p className="text-[10px] font-mono text-slate-500 pt-0.5 truncate">
                        Fonte: {item.fontLabel}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          <form onSubmit={handleSalvarParametros} className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <h3 className="text-sm font-bold text-slate-900">Dados Institucionais (Cabeçalho PDF & SEI)</h3>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Órgão</label>
                <input
                  disabled={!isAdmin}
                  type="text"
                  value={formInst.orgaoNome}
                  onChange={(e) => setFormInst({ ...formInst, orgaoNome: e.target.value })}
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">CNPJ</label>
                <input
                  disabled={!isAdmin}
                  type="text"
                  value={formInst.cnpj}
                  onChange={(e) => setFormInst({ ...formInst, cnpj: e.target.value })}
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Endereço institucional</label>
                <input
                  disabled={!isAdmin}
                  type="text"
                  value={formInst.enderecoInstitucional}
                  onChange={(e) =>
                    setFormInst({ ...formInst, enderecoInstitucional: e.target.value })
                  }
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                />
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <h3 className="text-sm font-bold text-slate-900">Parâmetros Financeiros de Estágios (CIEE)</h3>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Bolsa-auxílio (R$)</label>
                  <input
                    disabled={!isAdmin}
                    type="number"
                    step="0.01"
                    value={formEstagio.valorBolsa}
                    onChange={(e) =>
                      setFormEstagio({ ...formEstagio, valorBolsa: Number(e.target.value) })
                    }
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Auxílio-transporte (R$)</label>
                  <input
                    disabled={!isAdmin}
                    type="number"
                    step="0.01"
                    value={formEstagio.valorTransporte}
                    onChange={(e) =>
                      setFormEstagio({ ...formEstagio, valorTransporte: Number(e.target.value) })
                    }
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Taxa Adm. CIEE (R$)</label>
                  <input
                    disabled={!isAdmin}
                    type="number"
                    step="0.01"
                    value={formEstagio.valorTaxaCiee}
                    onChange={(e) =>
                      setFormEstagio({ ...formEstagio, valorTaxaCiee: Number(e.target.value) })
                    }
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Teto Legal CNPJ (meses)</label>
                  <input
                    disabled={!isAdmin}
                    type="number"
                    min={1}
                    max={48}
                    value={formEstagio.tetoMesesCnpj}
                    onChange={(e) =>
                      setFormEstagio({ ...formEstagio, tetoMesesCnpj: Number(e.target.value) })
                    }
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums disabled:bg-slate-50"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">
              Assinantes Oficiais e Comissão de Heteroidentificação
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Diretor(a) de RH</label>
                <input
                  disabled={!isAdmin}
                  type="text"
                  value={formAssinantes.assinanteDiretorNome}
                  onChange={(e) =>
                    setFormAssinantes({ ...formAssinantes, assinanteDiretorNome: e.target.value })
                  }
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Cargo do Diretor(a)</label>
                <input
                  disabled={!isAdmin}
                  type="text"
                  value={formAssinantes.assinanteDiretorCargo}
                  onChange={(e) =>
                    setFormAssinantes({ ...formAssinantes, assinanteDiretorCargo: e.target.value })
                  }
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Matrícula</label>
                <input
                  disabled={!isAdmin}
                  type="text"
                  value={formAssinantes.assinanteDiretorMatricula}
                  onChange={(e) =>
                    setFormAssinantes({
                      ...formAssinantes,
                      assinanteDiretorMatricula: e.target.value,
                    })
                  }
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Secretário(a) de Administração</label>
                <input
                  disabled={!isAdmin}
                  type="text"
                  value={formAssinantes.assinanteSecretarioNome}
                  onChange={(e) =>
                    setFormAssinantes({
                      ...formAssinantes,
                      assinanteSecretarioNome: e.target.value,
                    })
                  }
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Cargo do Secretário(a)</label>
                <input
                  disabled={!isAdmin}
                  type="text"
                  value={formAssinantes.assinanteSecretarioCargo}
                  onChange={(e) =>
                    setFormAssinantes({
                      ...formAssinantes,
                      assinanteSecretarioCargo: e.target.value,
                    })
                  }
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Comissão Municipal de Heteroidentificação (usada no Parecer de Cota Racial)
                </label>
                <input
                  disabled={!isAdmin}
                  type="text"
                  value={formAssinantes.comissaoHeteroidentificacao}
                  onChange={(e) =>
                    setFormAssinantes({
                      ...formAssinantes,
                      comissaoHeteroidentificacao: e.target.value,
                    })
                  }
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                />
              </div>
            </div>

            {isAdmin && (
              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={salvandoParam}
                  className="min-h-[40px] inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
                >
                  <Save className="w-4 h-4" />
                  {salvandoParam ? 'Salvando...' : 'Salvar Parâmetros'}
                </button>
              </div>
            )}
          </div>
        </form>
        </div>
      )}

      {/* ABA 2: CALENDÁRIO DINÂMICO DE FERIADOS */}
      {subtab === 'calendario' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Calendar className="w-5 h-5 text-blue-900" />
              <label htmlFor="ano-feriado" className="text-sm font-medium text-slate-700">
                Ano de referência:
              </label>
              <input
                id="ano-feriado"
                type="number"
                min={2020}
                max={2040}
                value={anoFeriado}
                onChange={(e) => setAnoFeriado(Number(e.target.value))}
                className="w-24 min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
              />
            </div>

            {isAdmin && (
              <button
                type="button"
                disabled={sincronizandoFeriados}
                onClick={() => void handleSincronizarFeriados()}
                className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg whitespace-nowrap"
              >
                <RefreshCw className={`w-4 h-4 ${sincronizandoFeriados ? 'animate-spin' : ''}`} />
                Gerar / Sincronizar Feriados de {anoFeriado}
              </button>
            )}
          </div>

          {isAdmin && (
            <form
              onSubmit={handleAdicionarFeriado}
              className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
            >
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Data</label>
                <input
                  required
                  type="date"
                  value={novoFeriado.data}
                  onChange={(e) => setNovoFeriado({ ...novoFeriado, data: e.target.value })}
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Nome / Decreto</label>
                <input
                  required
                  type="text"
                  value={novoFeriado.nome}
                  onChange={(e) => setNovoFeriado({ ...novoFeriado, nome: e.target.value })}
                  placeholder="Ex.: Ponto Facultativo Decreto nº..."
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Classificação</label>
                <select
                  value={novoFeriado.tipo}
                  onChange={(e) =>
                    setNovoFeriado({ ...novoFeriado, tipo: e.target.value as TipoFeriado })
                  }
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="municipal_rc">Municipal (Rio Claro)</option>
                  <option value="ponto_facultativo">Ponto Facultativo</option>
                  <option value="estadual_rj">Estadual (RJ)</option>
                  <option value="nacional">Nacional</option>
                </select>
              </div>
              <button
                type="submit"
                className="min-h-[40px] inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
              >
                <Plus className="w-4 h-4" />
                Adicionar Data
              </button>
            </form>
          )}

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                  <th className="py-3 px-4">Data</th>
                  <th className="py-3 px-4">Descrição</th>
                  <th className="py-3 px-4">Tipo</th>
                  {isAdmin && <th className="py-3 px-4 text-right">Ação</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {feriados.length === 0 ? (
                  <tr>
                    <td colSpan={isAdmin ? 4 : 3} className="py-10 text-center text-slate-500">
                      Nenhum feriado cadastrado para {anoFeriado}. Clique em &ldquo;Gerar /
                      Sincronizar Feriados&rdquo;.
                    </td>
                  </tr>
                ) : (
                  feriados.map((f) => (
                    <tr key={f.id}>
                      <td className="py-3 px-4 font-mono text-xs text-slate-700 tabular-nums">
                        {formatarDataBR(f.data)}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900">{f.nome}</td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        {TIPO_FERIADO_LABELS[f.tipo]}
                      </td>
                      {isAdmin && (
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => void handleExcluirFeriado(f.id)}
                            aria-label="Remover feriado"
                            className="p-1.5 text-slate-400 hover:text-red-700 rounded"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ABA 3: MODELOS DE DOCUMENTOS (PONTE GERADOR OFICIAL) */}
      {subtab === 'modelos' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70">
              <p className="text-xs font-semibold text-slate-600">
                Catálogo Versionado ({modelos.length})
              </p>
            </div>
            <div className="divide-y divide-slate-200 max-h-[540px] overflow-y-auto">
              {modelos.length === 0 ? (
                <p className="p-4 text-xs text-slate-500">
                  Inicialize a base institucional no Painel Executivo para carregar os 10 modelos
                  oficiais da PMRC.
                </p>
              ) : (
                modelos.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setModeloSelecionado(m)}
                    className={`w-full text-left p-3.5 transition-colors ${
                      modeloSelecionado?.id === m.id
                        ? 'bg-blue-50 text-blue-950'
                        : 'hover:bg-slate-50 text-slate-800'
                    }`}
                  >
                    <p className="text-sm font-semibold truncate">{m.titulo}</p>
                    <p className="text-xs text-slate-500 mt-0.5 font-mono">
                      v{m.versao} · {m.modulo} · {m.formato}
                    </p>
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5">
            {modeloSelecionado ? (
              <form onSubmit={handleSalvarModelo} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Título</label>
                    <input
                      disabled={!isAdmin}
                      type="text"
                      value={modeloSelecionado.titulo}
                      onChange={(e) =>
                        setModeloSelecionado({ ...modeloSelecionado, titulo: e.target.value })
                      }
                      className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Slug de Integração (Gerador Oficial PMRC)
                    </label>
                    <input
                      disabled={!isAdmin}
                      type="text"
                      value={modeloSelecionado.externalGeneratorSlug || ''}
                      onChange={(e) =>
                        setModeloSelecionado({
                          ...modeloSelecionado,
                          externalGeneratorSlug: e.target.value,
                        })
                      }
                      className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono disabled:bg-slate-50"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Corpo do Modelo (use variáveis entre chaves duplas, ex.: {'{{CANDIDATO_NOME}}'})
                  </label>
                  <textarea
                    disabled={!isAdmin}
                    rows={14}
                    value={modeloSelecionado.corpoTemplate}
                    onChange={(e) =>
                      setModeloSelecionado({ ...modeloSelecionado, corpoTemplate: e.target.value })
                    }
                    className="w-full p-3 text-sm font-mono leading-relaxed border border-slate-300 rounded-lg disabled:bg-slate-50"
                  />
                </div>

                {isAdmin && (
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={salvandoModelo}
                      className="min-h-[40px] inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
                    >
                      <Save className="w-4 h-4" />
                      {salvandoModelo ? 'Salvando...' : 'Salvar Nova Versão'}
                    </button>
                  </div>
                )}
              </form>
            ) : (
              <p className="text-sm text-slate-500">Selecione um modelo na lista à esquerda.</p>
            )}
          </div>
        </div>
      )}

      {/* ABA 4: USUÁRIOS RBAC (ADMIN) */}
      {subtab === 'usuarios' && isAdmin && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2.5">
            <Shield className="w-5 h-5 text-blue-900" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">Controle de Acesso por Perfil (RBAC)</h3>
              <p className="text-xs text-slate-500">
                Novas contas Google entram inativas por padrão até aprovação e vinculação de perfil
                pelo Administrador de RH.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                  <th className="py-3 px-4">Servidor / E-mail</th>
                  <th className="py-3 px-4">Perfil RBAC</th>
                  <th className="py-3 px-4">Secretaria</th>
                  <th className="py-3 px-4">Acesso</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {usuarios.map((u) => (
                  <tr key={u.id}>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900">{u.nome}</p>
                      <p className="text-xs text-slate-500 font-mono">{u.email}</p>
                    </td>
                    <td className="py-3 px-4">
                      <select
                        value={u.perfil}
                        onChange={(e) =>
                          void handleAtualizarUsuario(u, {
                            perfil: e.target.value as PerfilUsuario,
                          })
                        }
                        className="min-h-[36px] px-2.5 py-1 text-xs border border-slate-300 rounded-md bg-white"
                      >
                        {PERFIS_OPCOES.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700">{u.secretaria || '-'}</td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => void handleAtualizarUsuario(u, { ativo: !u.ativo })}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors ${
                          u.ativo
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                            : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                        }`}
                      >
                        {u.ativo ? 'Ativo (clique p/ bloquear)' : 'Pendente (clique p/ ativar)'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ABA 5: AUDITORIA LGPD (ADMIN) */}
      {subtab === 'auditoria' && isAdmin && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h3 className="text-sm font-bold text-slate-900">
              Trilha Imutável de Auditoria LGPD (Últimos {auditLogs.length} eventos)
            </h3>
            <p className="text-xs text-slate-500">
              Registros somente-leitura de visualizações de CPF, exportações de PDF/ZIP, posses SGEP
              e alterações sensíveis.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                  <th className="py-3 px-4">Usuário</th>
                  <th className="py-3 px-4">Ação</th>
                  <th className="py-3 px-4">Entidade</th>
                  <th className="py-3 px-4">Resumo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-slate-500">
                      Nenhum evento registrado ainda.
                    </td>
                  </tr>
                ) : (
                  auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-600">
                        {log.usuarioEmail}
                      </td>
                      <td className="py-2.5 px-4 text-xs font-semibold text-blue-900">
                        {log.acao}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-600">
                        {log.entidade}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-800">{log.resumo}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
