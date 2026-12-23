import React, { useEffect, useState } from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  Code2,
  Edit3,
  FileText,
  KeyRound,
  Loader2,
  Palette,
  Plus,
  RefreshCw,
  Save,
  Shield,
  Trash2,
  UserPlus,
  X,
  XCircle,
} from 'lucide-react';
import {
  SECRETARIAS_PMRC_PADRAO,
  type AuditLog,
  type ConfiguracaoRH,
  type FeriadoMunicipal,
  type ModeloDocumento,
  type NivelUsuarioGas,
  type PerfilUsuario,
  type TipoFeriado,
  type UsuarioPerfil,
} from '../types/database.ts';
import {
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
  adminExcluirUsuarioGas,
  adminRedefinirSenhaGas,
  adminSalvarUsuarioGas,
  extrairMensagemErroAmigavel,
  inferirNivelGasDePerfil,
  inferirPerfilSgrhDeNivel,
} from '../services/gasApi.ts';
import { formatarDataBR, PARAMETROS_ESTAGIO_PADRAO } from '../services/domainRules.ts';
import { DADOS_INSTITUCIONAIS_PADRAO } from '../services/templatesCatalog.ts';
import { SGRH_THEMES, useSgrhTheme } from '../contexts/ThemeContext.tsx';
import { AppsScriptConfigPanel } from '../components/AppsScriptConfigPanel.tsx';
import { ConfigCargosVagasTab } from '../components/ConfigCargosVagasTab.tsx';
import { ConfigHigienizacaoNomesTab } from '../components/ConfigHigienizacaoNomesTab.tsx';
import { ConfigModelosIAPanel } from '../components/ConfigModelosIAPanel.tsx';
import type { CentralDocumentosIntent } from '../services/pmrcPdfPrimitives.ts';

export type ConfiguracoesSubtab =
  | 'parametros'
  | 'modelos_ia'
  | 'cargos'
  | 'higienizacao'
  | 'apps_script'
  | 'calendario'
  | 'modelos'
  | 'usuarios'
  | 'auditoria';

interface ConfiguracoesPageProps {
  perfil: UsuarioPerfil;
  initialSubtab?: ConfiguracoesSubtab | null;
  onSubtabConsumed?: () => void;
  onAbrirCentralDocumentos?: (intent: CentralDocumentosIntent) => void;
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

const NIVEIS_OPCOES: Array<{ value: NivelUsuarioGas; label: string }> = [
  { value: 'ADMIN', label: 'ADMIN (Administrador Geral)' },
  { value: 'RH', label: 'RH (Operador Técnico)' },
  { value: 'PADRAO', label: 'PADRAO (Consulta / Secretaria)' },
];

const TIPO_FERIADO_LABELS: Record<TipoFeriado, string> = {
  nacional: 'Nacional',
  estadual_rj: 'Estadual (RJ)',
  municipal_rc: 'Municipal (Rio Claro)',
  ponto_facultativo: 'Ponto Facultativo',
  movel: 'Móvel (Páscoa)',
};

interface FormUsuarioState {
  id: string;
  matricula: string;
  nome: string;
  nivel: NivelUsuarioGas;
  perfil: PerfilUsuario;
  secretaria: string;
  departamento: string;
  cargo: string;
  funcaoGratificada: string;
  email: string;
  ativo: boolean;
  senhaProvisoria: string;
}

const FORM_USUARIO_VAZIO: FormUsuarioState = {
  id: '',
  matricula: '',
  nome: '',
  nivel: 'RH',
  perfil: 'operador_concursos',
  secretaria: 'SMA',
  departamento: 'Departamento de Recursos Humanos',
  cargo: '',
  funcaoGratificada: '',
  email: '',
  ativo: true,
  senhaProvisoria: '',
};

export function ConfiguracoesPage({
  perfil,
  initialSubtab = null,
  onSubtabConsumed,
  onAbrirCentralDocumentos,
  onNotify,
  onContextSummary,
}: ConfiguracoesPageProps) {
  const isAdmin = perfil.perfil === 'admin_rh' || perfil.nivel === 'ADMIN';
  const { theme, setTheme } = useSgrhTheme();
  const [subtab, setSubtab] = useState<ConfiguracoesSubtab>(initialSubtab || 'parametros');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (initialSubtab) {
      setSubtab(initialSubtab);
      onSubtabConsumed?.();
    }
  }, [initialSubtab, onSubtabConsumed]);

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
  const [atualizandoLogs, setAtualizandoLogs] = useState(false);

  // Modais de Gestão de Usuários (sem window.alert/confirm/prompt)
  const [modalUsuarioAberto, setModalUsuarioAberto] = useState(false);
  const [formUsuario, setFormUsuario] = useState<FormUsuarioState>(FORM_USUARIO_VAZIO);
  const [salvandoUsuario, setSalvandoUsuario] = useState(false);

  const [usuarioResetAlvo, setUsuarioResetAlvo] = useState<UsuarioPerfil | null>(null);
  const [novaSenhaProvisoriaInput, setNovaSenhaProvisoriaInput] = useState('123456');
  const [redefinindoSenha, setRedefinindoSenha] = useState(false);

  const [usuarioExcluirAlvo, setUsuarioExcluirAlvo] = useState<UsuarioPerfil | null>(null);
  const [excluindoUsuario, setExcluindoUsuario] = useState(false);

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
        const [uList, aList] = await Promise.all([listarUsuarios(), listarAuditLogs(120)]);
        setUsuarios(uList);
        setAuditLogs(aList);
      }

      onContextSummary(
        `Configurações, Planilha Google e LGPD: ${ferList.length} feriados para ${anoFeriado}, ${modList.length} modelos versionados${
          isAdmin ? ', painel administrativo de usuários e Apps Script ativo' : ''
        }.`
      );
    } catch (err) {
      onNotify('erro', extrairMensagemErroAmigavel(err, 'Erro ao carregar configurações.'));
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

  async function recarregarUsuariosELogs() {
    if (!isAdmin) return;
    setAtualizandoLogs(true);
    try {
      const [uList, aList] = await Promise.all([listarUsuarios(), listarAuditLogs(120)]);
      setUsuarios(uList);
      setAuditLogs(aList);
    } catch (err) {
      onNotify('erro', extrairMensagemErroAmigavel(err, 'Erro ao atualizar usuários/logs.'));
    } finally {
      setAtualizandoLogs(false);
    }
  }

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
      onNotify('erro', extrairMensagemErroAmigavel(err, 'Erro ao salvar parâmetros.'));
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
      onNotify('erro', extrairMensagemErroAmigavel(err, 'Erro ao sincronizar feriados.'));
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
      onNotify('erro', extrairMensagemErroAmigavel(err, 'Erro ao salvar feriado.'));
    }
  }

  async function handleExcluirFeriado(id?: string) {
    if (!isAdmin || !id) return;
    try {
      await excluirFeriado(id);
      setFeriados((prev) => prev.filter((f) => f.id !== id));
      onNotify('sucesso', 'Data removida do calendário.');
    } catch (err) {
      onNotify('erro', extrairMensagemErroAmigavel(err, 'Erro ao remover data.'));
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
      onNotify('sucesso', 'Modelo atualizado e nova versão gravada.');
    } catch (err) {
      onNotify('erro', extrairMensagemErroAmigavel(err, 'Erro ao salvar modelo.'));
    } finally {
      setSalvandoModelo(false);
    }
  }

  // ---- GESTÃO DE USUÁRIOS (GAS) ----
  function abrirModalNovoUsuario() {
    setFormUsuario({ ...FORM_USUARIO_VAZIO, senhaProvisoria: '123456' });
    setModalUsuarioAberto(true);
  }

  function abrirModalEditarUsuario(u: UsuarioPerfil) {
    setFormUsuario({
      id: u.id || u.uid,
      matricula: u.matricula || u.uid,
      nome: u.nome,
      nivel: u.nivel || inferirNivelGasDePerfil(u.perfil),
      perfil: u.perfil,
      secretaria: u.secretaria || 'SMA',
      departamento: u.departamento || '',
      cargo: u.cargo || '',
      funcaoGratificada: u.funcaoGratificada || '',
      email: u.email || '',
      ativo: u.ativo,
      senhaProvisoria: '',
    });
    setModalUsuarioAberto(true);
  }

  async function handleSalvarUsuarioForm(e: React.FormEvent) {
    e.preventDefault();
    if (!isAdmin) return;
    if (!formUsuario.matricula.trim() || !formUsuario.nome.trim()) {
      onNotify('erro', 'Informe a matrícula e o nome completo do servidor.');
      return;
    }
    if (!formUsuario.id && formUsuario.senhaProvisoria.trim().length < 6) {
      onNotify('erro', 'Para novo usuário, defina uma senha provisória com pelo menos 6 caracteres.');
      return;
    }

    setSalvandoUsuario(true);
    try {
      await adminSalvarUsuarioGas({
        id: formUsuario.id || undefined,
        matricula: formUsuario.matricula.trim(),
        nome: formUsuario.nome.trim(),
        nivel: formUsuario.nivel,
        perfil: formUsuario.perfil,
        secretaria: formUsuario.secretaria,
        departamento: formUsuario.departamento.trim(),
        cargo: formUsuario.cargo.trim(),
        funcaoGratificada: formUsuario.funcaoGratificada.trim(),
        email: formUsuario.email.trim(),
        ativo: formUsuario.ativo,
        senhaProvisoria: formUsuario.senhaProvisoria.trim() || undefined,
      });
      setModalUsuarioAberto(false);
      await recarregarUsuariosELogs();
      onNotify(
        'sucesso',
        formUsuario.id
          ? `Cadastro de ${formUsuario.nome} atualizado na planilha.`
          : `Servidor ${formUsuario.nome} cadastrado com sucesso.`
      );
    } catch (err) {
      onNotify('erro', extrairMensagemErroAmigavel(err, 'Erro ao salvar servidor usuário.'));
    } finally {
      setSalvandoUsuario(false);
    }
  }

  async function handleAlternarStatusUsuario(u: UsuarioPerfil, novoAtivo: boolean) {
    if (!isAdmin || !u.id) return;
    try {
      await adminSalvarUsuarioGas({
        id: u.id,
        matricula: u.matricula || u.id,
        nome: u.nome,
        nivel: u.nivel || inferirNivelGasDePerfil(u.perfil),
        perfil: u.perfil,
        secretaria: u.secretaria || '',
        departamento: u.departamento || '',
        cargo: u.cargo || '',
        funcaoGratificada: u.funcaoGratificada || '',
        email: u.email || '',
        ativo: novoAtivo,
      });
      await recarregarUsuariosELogs();
      onNotify(
        'sucesso',
        novoAtivo ? `Acesso de ${u.nome} aprovado/ativado.` : `Acesso de ${u.nome} bloqueado.`
      );
    } catch (err) {
      onNotify('erro', extrairMensagemErroAmigavel(err, 'Erro ao atualizar status do usuário.'));
    }
  }

  async function handleConfirmarRedefinirSenha(e: React.FormEvent) {
    e.preventDefault();
    if (!usuarioResetAlvo?.id) return;
    if (novaSenhaProvisoriaInput.trim().length < 6) {
      onNotify('erro', 'A senha provisória deve ter ao menos 6 caracteres.');
      return;
    }
    setRedefinindoSenha(true);
    try {
      await adminRedefinirSenhaGas(usuarioResetAlvo.id, novaSenhaProvisoriaInput.trim());
      setUsuarioResetAlvo(null);
      await recarregarUsuariosELogs();
      onNotify(
        'sucesso',
        `Senha provisória de ${usuarioResetAlvo.nome} redefinida. O servidor será orientado a trocar no próximo login.`
      );
    } catch (err) {
      onNotify('erro', extrairMensagemErroAmigavel(err, 'Erro ao redefinir senha.'));
    } finally {
      setRedefinindoSenha(false);
    }
  }

  async function handleConfirmarExcluirUsuario() {
    if (!usuarioExcluirAlvo?.id) return;
    setExcluindoUsuario(true);
    try {
      await adminExcluirUsuarioGas(usuarioExcluirAlvo.id);
      const nomeRemovido = usuarioExcluirAlvo.nome;
      setUsuarioExcluirAlvo(null);
      await recarregarUsuariosELogs();
      onNotify('sucesso', `Cadastro de ${nomeRemovido} removido da planilha.`);
    } catch (err) {
      onNotify('erro', extrairMensagemErroAmigavel(err, 'Erro ao remover usuário.'));
    } finally {
      setExcluindoUsuario(false);
    }
  }

  const pendentesCount = usuarios.filter((u) => !u.ativo).length;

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
          <h2 className="text-xl font-bold text-slate-900">
            Configurações, Planilha Google e LGPD
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Parâmetros institucionais, tabela oficial de Cargos & Vagas, higienização/unificação de nomes, código do Apps Script (<code className="font-mono">code.gs</code>),
            calendário de Rio Claro/RJ, modelos, gestão de usuários e auditoria.
          </p>
        </div>

        <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-white p-1 self-start gap-0.5">
          {(
            [
              { id: 'parametros', label: 'Parâmetros', adminOnly: false },
              { id: 'modelos_ia', label: 'IA & Ollama', adminOnly: false },
              { id: 'cargos', label: 'Cargos & Vagas', adminOnly: false },
              { id: 'higienizacao', label: 'Higienização / Nomes', adminOnly: false },
              { id: 'apps_script', label: 'Planilha & code.gs', adminOnly: false },
              { id: 'calendario', label: 'Calendário', adminOnly: false },
              { id: 'modelos', label: 'Modelos', adminOnly: false },
              {
                id: 'usuarios',
                label: pendentesCount > 0 ? `Usuários (${pendentesCount})` : 'Usuários',
                adminOnly: true,
              },
              { id: 'auditoria', label: 'Logs e LGPD', adminOnly: true },
            ] as const
          )
            .filter((t) => !t.adminOnly || isAdmin)
            .map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubtab(t.id)}
                className={`px-3 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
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

      {/* ABA MODELOS DE IA & LOCAL OLLAMA */}
      {subtab === 'modelos_ia' && <ConfigModelosIAPanel perfil={perfil} onNotify={onNotify} />}

      {/* ABA CARGOS & VAGAS (ABSORVIDA DA ANTIGA TELA CARGOS E PLEITOS) */}
      {subtab === 'cargos' && <ConfigCargosVagasTab perfil={perfil} onNotify={onNotify} />}

      {/* ABA HIGIENIZAÇÃO / UNIFICAÇÃO DE NOMES EM LOTE */}
      {subtab === 'higienizacao' && (
        <ConfigHigienizacaoNomesTab perfil={perfil} onNotify={onNotify} />
      )}

      {/* ABA 1: PARÂMETROS & ASSINANTES */}
      {subtab === 'parametros' && (
        <div className="space-y-6">
          {/* Preferência Pessoal de Cor, Fundo e Tipografia */}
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
                <h3 className="text-sm font-bold text-slate-900">
                  Dados Institucionais (Cabeçalho PDF & SEI)
                </h3>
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
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Endereço institucional
                  </label>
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
                <h3 className="text-sm font-bold text-slate-900">
                  Parâmetros Financeiros de Estágios (CIEE)
                </h3>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Bolsa-auxílio (R$)
                    </label>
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
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Auxílio-transporte (R$)
                    </label>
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
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Taxa Adm. CIEE (R$)
                    </label>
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
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Teto Legal CNPJ (meses)
                    </label>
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
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Diretor(a) de RH
                  </label>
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
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Cargo do Diretor(a)
                  </label>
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
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Secretário(a) de Administração
                  </label>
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
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Cargo do Secretário(a)
                  </label>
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

      {/* ABA 2: PLANILHA GOOGLE & APPS SCRIPT (code.gs) */}
      {subtab === 'apps_script' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-start gap-2.5 border-b border-slate-100 pb-4">
            <Code2 className="w-5 h-5 text-blue-900 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Configuração da Planilha Google &amp; Apps Script (code.gs)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Copie o código completo para a planilha <span className="font-mono">SGRH-Banco_de_dados</span>,
                teste a conexão do Web App e configure a pasta raiz de dossiês no Google Drive
                (compatível com Docs PMRC e SGEP).
              </p>
            </div>
          </div>

          <AppsScriptConfigPanel isAdmin={isAdmin} isAuthenticated={true} onNotify={onNotify} />
        </div>
      )}

      {/* ABA 3: CALENDÁRIO DINÂMICO DE FERIADOS */}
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

            <div className="flex flex-wrap items-center gap-2.5">
              {onAbrirCentralDocumentos && (
                <button
                  type="button"
                  onClick={() =>
                    onAbrirCentralDocumentos({
                      formId: 'calendario_feriados_anual',
                      categoria: 'institucional_calendario',
                      anoCalendario: anoFeriado,
                      origemLabel: `Calendário do Sistema (${anoFeriado})`,
                    })
                  }
                  className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg whitespace-nowrap"
                >
                  <FileText className="w-4 h-4" />
                  Abrir Calendário {anoFeriado} na Central de Documentos
                </button>
              )}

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
          </div>

          <div className="bg-blue-50/70 border border-blue-200 rounded-xl px-4 py-3 text-xs text-blue-950 flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong>Vinculado à Central de Documentos:</strong> feriados e pontos facultativos
              cadastrados aqui alimentam automaticamente o <strong>Calendário Oficial Anual (PDF)</strong>{' '}
              e as Folhas de Frequência de Estágios.
            </span>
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
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nome / Decreto
                </label>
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
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Classificação
                </label>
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

      {/* ABA 4: MODELOS DE DOCUMENTOS */}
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
                  Inicialize a base institucional no Painel Executivo para carregar os modelos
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
                      Slug de Integração (Docs PMRC)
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

      {/* ABA 5: GESTÃO DE USUÁRIOS (ADMIN — MATRÍCULA & SENHA) */}
      {subtab === 'usuarios' && isAdmin && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Shield className="w-5 h-5 text-blue-900 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Gestão de Servidores Usuários (Matrícula &amp; Senha · Planilha Google)
                </h3>
                <p className="text-xs text-slate-500">
                  Cadastre servidores da equipe de RH, aprove ou recuse pedidos de primeiro acesso e
                  redefina senhas provisórias sem depender de conta Google.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void recarregarUsuariosELogs()}
                disabled={atualizandoLogs}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${atualizandoLogs ? 'animate-spin' : ''}`} />
                Atualizar
              </button>
              <button
                type="button"
                onClick={abrirModalNovoUsuario}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Novo Servidor Usuário
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                  <th className="py-3 px-4">Matrícula / Servidor</th>
                  <th className="py-3 px-4">Nível &amp; Perfil SGRH</th>
                  <th className="py-3 px-4">Secretaria / Lotação</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {usuarios.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-500">
                      Nenhum usuário retornado pela aba Usuarios.
                    </td>
                  </tr>
                ) : (
                  usuarios.map((u) => {
                    const proprioUsuario =
                      u.id === perfil.id || u.matricula === perfil.matricula;
                    const bloqueadoTentativas = Boolean(
                      u.bloqueadoAte && new Date(u.bloqueadoAte).getTime() > Date.now()
                    );
                    return (
                      <tr key={u.id} className={!u.ativo ? 'bg-amber-50/40' : undefined}>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-bold text-blue-900 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-100">
                              {u.matricula || u.id}
                            </span>
                            <p className="font-semibold text-slate-900">{u.nome}</p>
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {u.cargo || 'Cargo não informado'}
                            {u.funcaoGratificada ? ` · FG: ${u.funcaoGratificada}` : ''}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <span className="font-semibold text-slate-900">
                            {u.nivel || inferirNivelGasDePerfil(u.perfil)}
                          </span>
                          <p className="text-slate-500">
                            {PERFIS_OPCOES.find((p) => p.value === u.perfil)?.label || u.perfil}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-700">
                          <p className="font-semibold">{u.secretaria || '-'}</p>
                          <p className="text-slate-500">{u.departamento || '-'}</p>
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <div className="flex flex-col gap-1 items-start">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 font-semibold rounded border ${
                                u.ativo
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : 'bg-amber-50 text-amber-900 border-amber-200'
                              }`}
                            >
                              {u.ativo ? 'Ativo' : 'Pendente / Inativo'}
                            </span>
                            {bloqueadoTentativas && (
                              <span className="text-[11px] font-medium text-red-700">
                                Bloqueio temporário (5 falhas)
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1.5 flex-wrap">
                            {!u.ativo ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void handleAlternarStatusUsuario(u, true)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Aprovar
                                </button>
                                {!proprioUsuario && (
                                  <button
                                    type="button"
                                    onClick={() => setUsuarioExcluirAlvo(u)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-md"
                                  >
                                    <XCircle className="w-3.5 h-3.5" />
                                    Recusar
                                  </button>
                                )}
                              </>
                            ) : (
                              !proprioUsuario && (
                                <button
                                  type="button"
                                  onClick={() => void handleAlternarStatusUsuario(u, false)}
                                  className="px-2.5 py-1.5 text-xs font-medium text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-md"
                                >
                                  Desativar
                                </button>
                              )
                            )}

                            <button
                              type="button"
                              onClick={() => abrirModalEditarUsuario(u)}
                              title="Editar servidor"
                              className="p-1.5 text-slate-600 hover:text-blue-900 hover:bg-blue-50 rounded-md border border-slate-200"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setUsuarioResetAlvo(u);
                                setNovaSenhaProvisoriaInput('123456');
                              }}
                              title="Redefinir senha provisória"
                              className="p-1.5 text-slate-600 hover:text-amber-800 hover:bg-amber-50 rounded-md border border-slate-200"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                            </button>

                            {!proprioUsuario && u.ativo && (
                              <button
                                type="button"
                                onClick={() => setUsuarioExcluirAlvo(u)}
                                title="Excluir usuário"
                                className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md border border-slate-200"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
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

      {/* ABA 6: AUDITORIA & LOGS (ADMIN) */}
      {subtab === 'auditoria' && isAdmin && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Trilha de Auditoria LGPD · Aba Logs ({auditLogs.length} eventos recentes)
              </h3>
              <p className="text-xs text-slate-500">
                Registros gravados na aba <code className="font-mono">Logs</code> da Planilha
                Google (acessos, trocas de senha, convocações, PDFs/ZIPs e alterações).
              </p>
            </div>
            <button
              type="button"
              onClick={() => void recarregarUsuariosELogs()}
              disabled={atualizandoLogs}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${atualizandoLogs ? 'animate-spin' : ''}`} />
              Atualizar Logs
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                  <th className="py-3 px-4">Usuário / Matrícula</th>
                  <th className="py-3 px-4">Ação</th>
                  <th className="py-3 px-4">Referência</th>
                  <th className="py-3 px-4">Detalhes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-slate-500">
                      Nenhum evento registrado ainda na aba Logs.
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

      {/* MODAL: CRIAR / EDITAR SERVIDOR USUÁRIO */}
      {modalUsuarioAberto && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-2xl w-full max-h-[92vh] overflow-y-auto">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-blue-900" />
                <h3 className="text-sm font-bold text-slate-900">
                  {formUsuario.id ? 'Editar Servidor Usuário' : 'Cadastrar Novo Servidor Usuário'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalUsuarioAberto(false)}
                className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSalvarUsuarioForm} className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Matrícula *
                  </label>
                  <input
                    required
                    type="text"
                    value={formUsuario.matricula}
                    onChange={(e) =>
                      setFormUsuario({ ...formUsuario, matricula: e.target.value })
                    }
                    placeholder="Ex.: 12345"
                    className="w-full min-h-[38px] px-3 py-1.5 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nome Completo *
                  </label>
                  <input
                    required
                    type="text"
                    value={formUsuario.nome}
                    onChange={(e) => setFormUsuario({ ...formUsuario, nome: e.target.value })}
                    className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nível (Compatível Docs PMRC)
                  </label>
                  <select
                    value={formUsuario.nivel}
                    onChange={(e) => {
                      const novoNivel = e.target.value as NivelUsuarioGas;
                      setFormUsuario({
                        ...formUsuario,
                        nivel: novoNivel,
                        perfil: inferirPerfilSgrhDeNivel(novoNivel),
                      });
                    }}
                    className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {NIVEIS_OPCOES.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Perfil Funcional no SGRH
                  </label>
                  <select
                    value={formUsuario.perfil}
                    onChange={(e) => {
                      const novoPerfil = e.target.value as PerfilUsuario;
                      setFormUsuario({
                        ...formUsuario,
                        perfil: novoPerfil,
                        nivel: inferirNivelGasDePerfil(novoPerfil),
                      });
                    }}
                    className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {PERFIS_OPCOES.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Secretaria (Sigla Padronizada PMRC)
                  </label>
                  <select
                    value={formUsuario.secretaria}
                    onChange={(e) =>
                      setFormUsuario({ ...formUsuario, secretaria: e.target.value })
                    }
                    className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {SECRETARIAS_PMRC_PADRAO.map((sec) => (
                      <option key={sec.sigla} value={sec.sigla}>
                        {sec.sigla} — {sec.nome}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Departamento / Setor
                  </label>
                  <input
                    type="text"
                    value={formUsuario.departamento}
                    onChange={(e) =>
                      setFormUsuario({ ...formUsuario, departamento: e.target.value })
                    }
                    className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Cargo</label>
                  <input
                    type="text"
                    value={formUsuario.cargo}
                    onChange={(e) => setFormUsuario({ ...formUsuario, cargo: e.target.value })}
                    className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Função Gratificada
                  </label>
                  <input
                    type="text"
                    value={formUsuario.funcaoGratificada}
                    onChange={(e) =>
                      setFormUsuario({ ...formUsuario, funcaoGratificada: e.target.value })
                    }
                    className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">E-mail</label>
                  <input
                    type="email"
                    value={formUsuario.email}
                    onChange={(e) => setFormUsuario({ ...formUsuario, email: e.target.value })}
                    placeholder="servidor@rioclaro.rj.gov.br"
                    className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center pt-1">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {formUsuario.id
                      ? 'Nova Senha Provisória (opcional)'
                      : 'Senha Provisória Inicial *'}
                  </label>
                  <input
                    type="text"
                    value={formUsuario.senhaProvisoria}
                    onChange={(e) =>
                      setFormUsuario({ ...formUsuario, senhaProvisoria: e.target.value })
                    }
                    placeholder={
                      formUsuario.id ? 'Deixe vazio para manter a atual' : 'Mínimo 6 caracteres'
                    }
                    className="w-full min-h-[38px] px-3 py-1.5 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <label className="inline-flex items-center gap-2 text-sm text-slate-800 pt-4 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formUsuario.ativo}
                    onChange={(e) => setFormUsuario({ ...formUsuario, ativo: e.target.checked })}
                    className="w-4 h-4 rounded border-slate-300 text-blue-900"
                  />
                  Usuário ativo para acesso imediato
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalUsuarioAberto(false)}
                  className="min-h-[38px] px-4 py-1.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvandoUsuario}
                  className="min-h-[38px] inline-flex items-center gap-2 px-4 py-1.5 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-60"
                >
                  {salvandoUsuario ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  Salvar Servidor
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: REDEFINIR SENHA PROVISÓRIA */}
      {usuarioResetAlvo && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-amber-700" />
                <h3 className="text-sm font-bold text-slate-900">Redefinir Senha Provisória</h3>
              </div>
              <button
                type="button"
                onClick={() => setUsuarioResetAlvo(null)}
                className="p-1 text-slate-500 hover:bg-slate-100 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Servidor: <strong>{usuarioResetAlvo.nome}</strong> (Mat.{' '}
              <span className="font-mono">{usuarioResetAlvo.matricula}</span>). A conta também será
              desbloqueada caso esteja suspensa por tentativas incorretas.
            </p>
            <form onSubmit={handleConfirmarRedefinirSenha} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nova senha provisória (mínimo 6 caracteres)
                </label>
                <input
                  required
                  minLength={6}
                  type="text"
                  value={novaSenhaProvisoriaInput}
                  onChange={(e) => setNovaSenhaProvisoriaInput(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setUsuarioResetAlvo(null)}
                  className="min-h-[38px] px-4 py-1.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={redefinindoSenha}
                  className="min-h-[38px] inline-flex items-center gap-2 px-4 py-1.5 text-sm font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg disabled:opacity-60"
                >
                  {redefinindoSenha && <Loader2 className="w-4 h-4 animate-spin" />}
                  Confirmar Redefinição
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CONFIRMAR EXCLUSÃO / RECUSA DE USUÁRIO */}
      {usuarioExcluirAlvo && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-md w-full p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">
              {usuarioExcluirAlvo.ativo ? 'Remover Usuário do SGRH?' : 'Recusar Solicitação de Acesso?'}
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              O registro de <strong>{usuarioExcluirAlvo.nome}</strong> (Mat.{' '}
              <span className="font-mono">{usuarioExcluirAlvo.matricula}</span>) será excluído da
              aba <code className="font-mono">Usuarios</code> na planilha.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setUsuarioExcluirAlvo(null)}
                className="min-h-[38px] px-4 py-1.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={excluindoUsuario}
                onClick={() => void handleConfirmarExcluirUsuario()}
                className="min-h-[38px] inline-flex items-center gap-2 px-4 py-1.5 text-sm font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-60"
              >
                {excluindoUsuario && <Loader2 className="w-4 h-4 animate-spin" />}
                Confirmar Exclusão
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
