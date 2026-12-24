// =============================================================================
// BACKEND COMPLETO EM GOOGLE APPS SCRIPT (code.gs) — SGRH-PMRC
// Prefeitura Municipal de Rio Claro – RJ · Planilha: SGRH-Banco_de_dados
// Arquitetura leve e gratuita compatível com Docs PMRC e SGEP
// =============================================================================

export const SGRH_GAS_CODE_GS = `/**
 * ============================================================================
 * SGRH-PMRC — BACKEND GOOGLE APPS SCRIPT (code.gs)
 * Prefeitura Municipal de Rio Claro – RJ · Secretaria Municipal de Administração
 * Planilha sugerida: "SGRH-Banco_de_dados"
 * Compatível com Docs PMRC (Banco Mestre) e SGEP (Dossiês Google Drive)
 * ============================================================================
 *
 * COMO IMPLANTAR:
 * 1. Abra a planilha "SGRH-Banco_de_dados" no Google Sheets.
 * 2. Vá em Extensões → Apps Script, apague o código padrão e cole TODO este script.
 * 3. Clique em Salvar (Ctrl+S), selecione a função "inicializarEstruturaPlanilha"
 *    no menu superior e clique em "Executar" (conceda as permissões solicitadas).
 * 4. Clique em "Implantar" → "Nova implantação" → Tipo: "App da Web".
 *    - Executar como: Eu (sua conta Google)
 *    - Quem pode acessar: Qualquer pessoa
 * 5. Copie a URL gerada (termina em /exec) e cole no SGRH ("Configurar Planilha").
 */

var TIMEZONE_SGRH = 'America/Sao_Paulo';
var MAX_CELL_CHARS = 49900;
var CHUNK_PREFIX = '[[PMRC_CHUNK_V1::';
var CHUNK_SUFFIX = ']]';
var SESSION_TTL_HOURS = 12;
var CACHE_SLIDING_SECONDS = 21600; // Máximo suportado pelo CacheService (6h), renovado via registro de 12h
var MAX_LOGIN_FAILURES = 5;
var LOCKOUT_MINUTES = 15;
var SCRIPT_PROP_DRIVE_FOLDER = 'SERVER_DOSSIERS_FOLDER_ID';
var SCRIPT_PROP_PHOTOS_FOLDER = 'SERVER_PHOTOS_FOLDER_ID';
var DEFAULT_PHOTOS_FOLDER_ID = '1EDL0aU0WbRnc5J1XQ655Tw3UMVOoYVnA';
var SCRIPT_PROP_SESSIONS = 'SGRH_ACTIVE_SESSIONS_V1';

var SECRETARIAS_PMRC = [
  'SMA', 'SMS', 'SME', 'SMF', 'SMAS', 'SMOSP',
  'SMMA', 'SMDEC', 'SMOP', 'IPRC', 'PGM', 'CGM', 'GP'
];

// Mapa oficial de coleções do SGRH → Abas da planilha e colunas visíveis
var COLECOES_SCHEMA = {
  cargos_vagas: {
    sheet: 'Cargos_Vagas',
    headers: ['ID', 'Codigo', 'Nome', 'Regime', 'TotalVagas', 'VagasOcupadas', 'Ativo', 'DadosJSON', 'AtualizadoEm'],
    project: function (id, r, now) {
      return [id, r.codigo || '', r.nome || '', r.regime || '', String(r.totalVagas ?? 0), String(r.vagasOcupadas ?? 0), r.ativo === false ? 'NAO' : 'SIM', '', now];
    }
  },
  solicitacoes: {
    sheet: 'Solicitacoes',
    headers: ['ID', 'Protocolo', 'SeiNup', 'Secretaria', 'DataSolicitacao', 'Status', 'TotalSolicitado', 'DadosJSON', 'AtualizadoEm'],
    project: function (id, r, now) {
      return [id, r.protocolo || '', r.seiNup || '', r.secretaria || '', r.dataSolicitacao || '', r.status || 'aberta', String(r.totalSolicitado ?? 0), '', now];
    }
  },
  solicitacoes_itens: {
    sheet: 'Solicitacoes_Itens',
    headers: ['ID', 'SolicitacaoID', 'CargoID', 'CargoNome', 'QtdSolicitada', 'QtdAtendida', 'TipoProvimento', 'DadosJSON', 'AtualizadoEm'],
    project: function (id, r, now) {
      return [id, r.solicitacaoId || '', r.cargoId || '', r.cargoNome || '', String(r.quantidadeSolicitada ?? 0), String(r.quantidadeAtendida ?? 0), r.tipoProvimento || '', '', now];
    }
  },
  candidatos: {
    sheet: 'Candidatos',
    headers: ['ID', 'EditalCodigo', 'Nome', 'CPF', 'CargoNome', 'Status', 'Convocado', 'SecretariaDestino', 'SeiNup', 'DadosJSON', 'AtualizadoEm', 'Inscricao', 'FotoArquivo', 'FotoDocFrente', 'FotoDocVerso'],
    project: function (id, r, now) {
      return [
        id,
        r.editalCodigo || '',
        r.nome || '',
        r.cpf || '',
        r.cargoNome || '',
        r.status || 'habilitado',
        r.convocado ? 'SIM' : 'NAO',
        r.secretariaDestino || '',
        r.seiNup || '',
        '',
        now,
        r.inscricao || '',
        r.fotoArquivo || '',
        r.fotoDocFrente || '',
        r.fotoDocVerso || ''
      ];
    }
  },
  documentos_rh: {
    sheet: 'Documentos_Emitidos',
    headers: ['ID', 'Modulo', 'TipoDocumento', 'Numero', 'Ano', 'SeiNup', 'Secretaria', 'Assunto', 'DataEmissao', 'Status', 'ProtocoloDocsPmrc', 'DadosJSON', 'AtualizadoEm'],
    project: function (id, r, now) {
      return [id, r.modulo || 'geral', r.tipoDocumento || '', r.numero || '', String(r.ano || ''), r.seiNup || '', r.secretaria || '', r.assunto || '', r.dataEmissao || '', r.status || 'emitido', r.externalDocId || '', '', now];
    }
  },
  servidores_admissoes: {
    sheet: 'Servidores_Admissoes',
    headers: ['ID', 'Nome', 'CPF', 'Matricula', 'CargoNome', 'Secretaria', 'RegimeJuridico', 'DataPosse', 'DataExercicio', 'StatusProbatorio', 'DadosJSON', 'AtualizadoEm'],
    project: function (id, r, now) {
      return [id, r.nome || '', r.cpf || '', r.matricula || '', r.cargoNome || '', r.secretaria || '', r.regimeJuridico || '', r.dataPosse || '', r.dataExercicio || '', r.estagioProbatorioStatus || '', '', now];
    }
  },
  tutores: {
    sheet: 'Tutores_Estagio',
    headers: ['ID', 'Nome', 'Matricula', 'Secretaria', 'Ativo', 'DadosJSON', 'AtualizadoEm'],
    project: function (id, r, now) {
      return [id, r.nome || '', r.matricula || '', r.secretaria || '', r.ativo === false ? 'NAO' : 'SIM', '', now];
    }
  },
  estagiarios: {
    sheet: 'Estagiarios',
    headers: [
      'ID', 'Nome', 'CPF', 'Secretaria', 'Nivel', 'Status', 'MesesAcumulados',
      'DadosJSON', 'AtualizadoEm', 'FotoEstagiario', 'InscricaoCiee',
      'MatriculaFolha', 'ContaBanco', 'Curso', 'InstituicaoEnsino',
      'SeiNup', 'TutorNome', 'Setor', 'TipoRemuneracao'
    ],
    project: function (id, r, now) {
      return [
        id,
        r.nome || '',
        r.cpf || '',
        r.secretaria || '',
        r.nivel || '',
        r.status || 'ativo',
        String(r.mesesAcumuladosCnpj ?? 0),
        '',
        now,
        r.fotoEstagiario || '',
        r.inscricaoCiee || '',
        r.matriculaFolha || '',
        r.contaBanco || '',
        r.curso || '',
        r.instituicaoEnsino || '',
        r.seiNup || '',
        r.tutorNome || '',
        r.setor || '',
        r.tipoRemuneracao || ''
      ];
    }
  },
  contratos_estagio: {
    sheet: 'Contratos_Estagio',
    headers: ['ID', 'EstagiarioID', 'NumeroContrato', 'TipoContrato', 'DataInicio', 'DataFinal', 'PrazoMeses', 'Ativo', 'DadosJSON', 'AtualizadoEm'],
    project: function (id, r, now) {
      return [id, r.estagiarioId || '', r.numeroContrato || '', r.tipoContrato || '', r.dataInicio || '', r.dataFinal || '', String(r.prazoMeses ?? 0), r.ativo === false ? 'NAO' : 'SIM', '', now];
    }
  },
  oportunidades_estagio: {
    sheet: 'Oportunidades_Estagio',
    headers: ['ID', 'CodigoCiee', 'Titulo', 'Secretaria', 'Vagas', 'Status', 'DadosJSON', 'AtualizadoEm'],
    project: function (id, r, now) {
      return [id, r.codigoCiee || '', r.titulo || '', r.secretaria || '', String(r.vagas ?? 0), r.status || 'aberta', '', now];
    }
  },
  folhas_estagio: {
    sheet: 'Folhas_Estagio',
    headers: ['ID', 'Competencia', 'Ano', 'Mes', 'Status', 'TotalEstagiarios', 'TotalLiquido', 'TotalTaxaCiee', 'SeiNup', 'DadosJSON', 'AtualizadoEm'],
    project: function (id, r, now) {
      return [id, r.competencia || '', String(r.ano || ''), String(r.mes || ''), r.status || 'aberta', String(r.totalEstagiarios ?? 0), String(r.totalLiquido ?? 0), String(r.totalTaxaCiee ?? 0), r.seiNup || '', '', now];
    }
  },
  folhas_estagio_lancamentos: {
    sheet: 'Folhas_Estagio_Lancamentos',
    headers: ['ID', 'FolhaID', 'EstagiarioID', 'EstagiarioNome', 'Secretaria', 'DiasTrabalhados', 'Faltas', 'ValorLiquido', 'Conferido', 'DadosJSON', 'AtualizadoEm'],
    project: function (id, r, now) {
      return [id, r.folhaId || '', r.estagiarioId || '', r.estagiarioNome || '', r.secretaria || '', String(r.diasTrabalhados ?? 0), String(r.faltas ?? 0), String(r.valorLiquido ?? 0), r.conferido ? 'SIM' : 'NAO', '', now];
    }
  },
  apenados: {
    sheet: 'Apenados',
    headers: ['ID', 'Nome', 'CPF', 'ProcessoJudicial', 'SecretariaLotacao', 'Status', 'HorasCumpridas', 'CargaHorariaTotal', 'DadosJSON', 'AtualizadoEm', 'ProcessoPMRC', 'OficioTJ', 'OficioPMRC', 'LocalLotacao'],
    project: function (id, r, now) {
      return [
        id,
        r.nome || '',
        r.cpf || '',
        r.processoJudicial || '',
        r.secretariaLotacao || '',
        r.status || 'ativo',
        String(r.horasCumpridasTotal ?? 0),
        String(r.cargaHorariaTotalPena ?? 0),
        '',
        now,
        r.processoPMRC || '',
        r.oficioTJ || '',
        r.oficioPMRC || '',
        r.localLotacao || ''
      ];
    }
  },
  apenados_frequencias: {
    sheet: 'Apenados_Frequencias',
    headers: ['ID', 'ApenadoID', 'Competencia', 'Ano', 'Mes', 'HorasTrabalhadas', 'Faltas', 'Conferido', 'DadosJSON', 'AtualizadoEm'],
    project: function (id, r, now) {
      return [id, r.apenadoId || '', r.competencia || '', String(r.ano || ''), String(r.mes || ''), String(r.horasTrabalhadas ?? 0), String(r.faltas ?? 0), r.conferido ? 'SIM' : 'NAO', '', now];
    }
  },
  apenados_documentos: {
    sheet: 'Apenados_Documentos',
    headers: ['ID', 'ApenadoID', 'TipoDocumento', 'Numero', 'Ano', 'SeiNup', 'Assunto', 'DataEmissao', 'DadosJSON', 'AtualizadoEm', 'ApenadoNome', 'ProcessoReferencia', 'Destinatario'],
    project: function (id, r, now) {
      return [
        id,
        r.apenadoId || '',
        r.tipoDocumento || '',
        r.numero || '',
        String(r.ano || ''),
        r.seiNup || '',
        r.assunto || '',
        r.dataEmissao || '',
        '',
        now,
        r.apenadoNome || '',
        r.processoReferencia || '',
        r.destinatario || ''
      ];
    }
  },
  document_templates: {
    sheet: 'Modelos_Documentos',
    headers: ['ID', 'Codigo', 'Titulo', 'Modulo', 'Formato', 'Versao', 'Ativo', 'DadosJSON', 'AtualizadoEm'],
    project: function (id, r, now) {
      return [id, r.codigo || id, r.titulo || '', r.modulo || 'geral', r.formato || 'pdf_oficial', String(r.versao ?? 1), r.ativo === false ? 'NAO' : 'SIM', '', now];
    }
  },
  feriados: {
    sheet: 'Feriados',
    headers: ['ID', 'Data', 'Ano', 'Nome', 'Tipo', 'Ativo', 'DadosJSON', 'AtualizadoEm'],
    project: function (id, r, now) {
      return [id, r.data || id, String(r.ano || ''), r.nome || '', r.tipo || 'municipal_rc', r.ativo === false ? 'NAO' : 'SIM', '', now];
    }
  }
};

var USUARIOS_HEADERS = [
  'ID', 'Nome', 'Matricula', 'Nivel', 'Secretaria', 'Departamento',
  'Cargo', 'FuncaoGratificada', 'Ativo', 'SenhaHash',
  'FalhasLogin', 'BloqueadoAte', 'PreferenciasJSON'
];

var DOC_PARTES_HEADERS = ['Chave', 'ParteIndex', 'TotalPartes', 'Conteudo', 'AtualizadoEm'];
var CONFIG_HEADERS = ['Chave', 'Valor', 'Titulo', 'AtualizadoPor', 'AtualizadoEm'];
var LOGS_HEADERS = ['DataHora', 'Usuario', 'Acao', 'Referencia', 'Detalhes'];

// ============================================================================
// 1. INICIALIZAÇÃO AUTOMÁTICA DA PLANILHA (RODAR 1 VEZ NO EDITOR APPS SCRIPT)
// ============================================================================

function inicializarEstruturaPlanilha() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Nenhuma planilha ativa encontrada. Abra "SGRH-Banco_de_dados" antes de executar.');

  ss.setSpreadsheetTimeZone(TIMEZONE_SGRH);

  // 1. Aba Usuarios
  var sheetUsers = garantirAbaComCabecalho_(ss, 'Usuarios', USUARIOS_HEADERS);
  if (sheetUsers.getLastRow() < 2) {
    var prefsAdmin = JSON.stringify({
      perfilSgrh: 'admin_rh',
      email: 'drh@rioclaro.rj.gov.br',
      tempoBloqueioMin: 15
    });
    // Senha inicial provisória "123456" — será convertida automaticamente para sha256$salt$hex no 1º login
    var linhaAdmin = [
      'usr_admin_drh',
      'Administrador DRH',
      'ADMIN',
      'ADMIN',
      'SMA',
      'Departamento de Recursos Humanos (DRH)',
      'Administrador do Sistema',
      '',
      'SIM',
      '123456',
      '0',
      '',
      prefsAdmin
    ];
    gravarLinhaTextoSeguro_(sheetUsers, 2, linhaAdmin);
  }

  // 2. Todas as abas de negócio do SGRH
  var chaves = Object.keys(COLECOES_SCHEMA);
  for (var i = 0; i < chaves.length; i++) {
    var def = COLECOES_SCHEMA[chaves[i]];
    garantirAbaComCabecalho_(ss, def.sheet, def.headers);
  }
  // Preenche automaticamente as colunas visíveis extras de Estagiarios já cadastrados (a partir de DadosJSON)
  reprojetarColunasExtrasAba_(ss, COLECOES_SCHEMA.estagiarios);

  // 3. Abas de infraestrutura (Particionamento, Configurações e Logs)
  garantirAbaComCabecalho_(ss, 'Documento_Partes', DOC_PARTES_HEADERS);
  var sheetCfg = garantirAbaComCabecalho_(ss, 'ConfigSistema', CONFIG_HEADERS);
  if (sheetCfg.getLastRow() < 2) {
    gravarLinhaTextoSeguro_(sheetCfg, 2, [
      'secretarias_pmrc',
      JSON.stringify(SECRETARIAS_PMRC),
      'Siglas Oficiais das Secretarias de Rio Claro - RJ',
      'SYSTEM',
      agoraFormatado_()
    ]);
  }
  garantirAbaComCabecalho_(ss, 'Logs', LOGS_HEADERS);

  // Remove "Página1" / "Sheet1" se estiver vazia e não for a única aba
  var padroes = ['Página1', 'Sheet1', 'Planilha1'];
  for (var p = 0; p < padroes.length; p++) {
    var oldSheet = ss.getSheetByName(padroes[p]);
    if (oldSheet && ss.getSheets().length > 1 && oldSheet.getLastRow() === 0) {
      ss.deleteSheet(oldSheet);
    }
  }

  // 4. Garante a pasta padrão de fotos configurada em ScriptProperties
  var scriptProps = PropertiesService.getScriptProperties();
  if (!scriptProps.getProperty(SCRIPT_PROP_PHOTOS_FOLDER) && DEFAULT_PHOTOS_FOLDER_ID) {
    scriptProps.setProperty(SCRIPT_PROP_PHOTOS_FOLDER, DEFAULT_PHOTOS_FOLDER_ID);
  }

  registrarLog_(ss, 'SYSTEM', 'INIT_PLANILHA', ss.getName(), 'Estrutura completa do SGRH-PMRC inicializada com sucesso.');
  return {
    success: true,
    planilha: ss.getName(),
    abasCriadas: ss.getSheets().length,
    pastaFotosPadrao: scriptProps.getProperty(SCRIPT_PROP_PHOTOS_FOLDER) || DEFAULT_PHOTOS_FOLDER_ID,
    mensagem: 'Estrutura inicializada! Login inicial: Matrícula ADMIN / Senha provisória 123456 (altere no 1º acesso).'
  };
}

function garantirAbaComCabecalho_(ss, nomeAba, headers) {
  var sheet = ss.getSheetByName(nomeAba);
  if (!sheet) {
    sheet = ss.insertSheet(nomeAba);
  }
  if (sheet.getLastRow() === 0) {
    if (sheet.getMaxColumns() < headers.length) {
      sheet.insertColumnsAfter(sheet.getMaxColumns(), headers.length - sheet.getMaxColumns());
    }
    var range = sheet.getRange(1, 1, 1, headers.length);
    range.setNumberFormat('@');
    range.setValues([headers]);
    range.setFontWeight('bold');
    range.setBackground('#1e3a8a');
    range.setFontColor('#ffffff');
    sheet.setFrozenRows(1);
    for (var c = 1; c <= headers.length; c++) {
      sheet.setColumnWidth(c, headers[c - 1] === 'DadosJSON' ? 280 : 155);
    }
  } else if (sheet.getLastColumn() < headers.length) {
    // Evolução segura sem deslocar DadosJSON: adiciona novas colunas ao final do cabeçalho
    if (sheet.getMaxColumns() < headers.length) {
      sheet.insertColumnsAfter(sheet.getMaxColumns(), headers.length - sheet.getMaxColumns());
    }
    var colInicio = sheet.getLastColumn() + 1;
    var novosHeaders = headers.slice(colInicio - 1);
    if (novosHeaders.length > 0) {
      var extraRange = sheet.getRange(1, colInicio, 1, novosHeaders.length);
      extraRange.setNumberFormat('@');
      extraRange.setValues([novosHeaders]);
      extraRange.setFontWeight('bold');
      extraRange.setBackground('#1e3a8a');
      extraRange.setFontColor('#ffffff');
      for (var ec = colInicio; ec <= headers.length; ec++) {
        sheet.setColumnWidth(ec, 155);
      }
    }
  }
  return sheet;
}

/**
 * Reprojeta apenas as colunas visíveis extras (após AtualizadoEm) de uma aba a partir do DadosJSON,
 * sem alterar ID, DadosJSON ou AtualizadoEm dos registros existentes.
 */
function reprojetarColunasExtrasAba_(ss, def) {
  if (!def || !def.headers || !def.project) return 0;
  var sheet = garantirAbaComCabecalho_(ss, def.sheet, def.headers);
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return 0;

  var jsonColIdx = def.headers.indexOf('DadosJSON');
  var atualizadoIdx = def.headers.indexOf('AtualizadoEm');
  var startExtraIdx = Math.max(jsonColIdx, atualizadoIdx) + 1;
  var extraCount = def.headers.length - startExtraIdx;
  if (jsonColIdx < 0 || extraCount <= 0) return 0;

  var mapaPartes = carregarMapaPartes_(ss);
  var numReadCols = Math.min(sheet.getLastColumn(), def.headers.length);
  if (numReadCols <= jsonColIdx) return 0;
  var values = sheet.getRange(2, 1, lastRow - 1, numReadCols).getValues();
  var extraRows = [];
  var atualizados = 0;

  for (var i = 0; i < values.length; i++) {
    var id = limparPrefixoFormula_(values[i][0]).trim();
    var rawJson = id ? remontarSeParticionado_(values[i][jsonColIdx], mapaPartes) : '';
    var obj = null;
    if (rawJson) {
      try { obj = JSON.parse(rawJson); } catch (e) { obj = null; }
    }
    if (obj && typeof obj === 'object') {
      var projected = def.project(id, obj, '');
      var sliceOut = [];
      for (var c = startExtraIdx; c < def.headers.length; c++) {
        sliceOut.push(textoSeguroCelula_(projected[c]));
      }
      extraRows.push(sliceOut);
      atualizados++;
    } else {
      var keepRow = [];
      for (var k = startExtraIdx; k < def.headers.length; k++) {
        keepRow.push(k < values[i].length ? textoSeguroCelula_(limparPrefixoFormula_(values[i][k])) : '');
      }
      extraRows.push(keepRow);
    }
  }

  if (extraRows.length > 0) {
    if (sheet.getMaxColumns() < def.headers.length) {
      sheet.insertColumnsAfter(sheet.getMaxColumns(), def.headers.length - sheet.getMaxColumns());
    }
    var targetRange = sheet.getRange(2, startExtraIdx + 1, extraRows.length, extraCount);
    targetRange.setNumberFormat('@');
    targetRange.setValues(extraRows);
  }
  return atualizados;
}

/**
 * Atalho executável no menu do Apps Script para criar e preencher as colunas separadas da aba Estagiarios.
 */
function atualizarColunasEstagiarios() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var qtd = reprojetarColunasExtrasAba_(ss, COLECOES_SCHEMA.estagiarios);
  registrarLog_(ss, 'SYSTEM', 'ATUALIZAR_COLUNAS_ESTAGIARIOS', 'Estagiarios', 'Colunas visíveis sincronizadas para ' + qtd + ' estagiário(s).');
  return { success: true, estagiariosAtualizados: qtd };
}

// ============================================================================
// 2. BLINDAGEM CONTRA BUGS DO GOOGLE SHEETS + PARTICIONAMENTO 49.900 CHARS
// ============================================================================

function agoraFormatado_() {
  return Utilities.formatDate(new Date(), TIMEZONE_SGRH, 'dd/MM/yyyy HH:mm:ss');
}

function agoraIso_() {
  return new Date().toISOString();
}

function textoSeguroCelula_(valor) {
  if (valor === null || valor === undefined) return '';
  var s = String(valor);
  // Neutraliza injeção de fórmula no Google Sheets mantendo o valor como texto puro
  if (s.length > 0 && /^[=+\\-@]/.test(s)) {
    return "'" + s;
  }
  return s;
}

function limparPrefixoFormula_(valor) {
  var s = valor === null || valor === undefined ? '' : String(valor);
  if (s.length > 1 && s.charAt(0) === "'" && /^[=+\\-@]/.test(s.charAt(1))) {
    return s.substring(1);
  }
  return s;
}

function gravarCelulaTextoSeguro(sheet, row, col, valor) {
  var cell = sheet.getRange(row, col);
  cell.setNumberFormat('@');
  cell.setValue(textoSeguroCelula_(valor));
}

function gravarLinhaTextoSeguro_(sheet, row, valores) {
  if (sheet.getMaxColumns() < valores.length) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), valores.length - sheet.getMaxColumns());
  }
  var range = sheet.getRange(row, 1, 1, valores.length);
  range.setNumberFormat('@');
  var seguros = [];
  for (var i = 0; i < valores.length; i++) {
    seguros.push(textoSeguroCelula_(valores[i]));
  }
  range.setValues([seguros]);
}

function gravarMatrizTextoSeguro_(sheet, startRow, matriz) {
  if (!matriz || matriz.length === 0) return;
  var cols = matriz[0].length;
  if (sheet.getMaxColumns() < cols) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), cols - sheet.getMaxColumns());
  }
  var seguras = [];
  for (var r = 0; r < matriz.length; r++) {
    var rowOut = [];
    for (var c = 0; c < cols; c++) {
      rowOut.push(textoSeguroCelula_(matriz[r][c]));
    }
    seguras.push(rowOut);
  }
  var range = sheet.getRange(startRow, 1, seguras.length, cols);
  range.setNumberFormat('@');
  range.setValues(seguras);
}

function empacotarComParticionamento_(ss, chaveBase, texto) {
  var str = texto === null || texto === undefined ? '' : String(texto);
  if (str.length <= MAX_CELL_CHARS) {
    return str;
  }
  var sheetPartes = garantirAbaComCabecalho_(ss, 'Documento_Partes', DOC_PARTES_HEADERS);
  removerPartesDaChave_(sheetPartes, chaveBase);

  var partes = [];
  for (var pos = 0; pos < str.length; pos += MAX_CELL_CHARS) {
    partes.push(str.substring(pos, pos + MAX_CELL_CHARS));
  }
  var now = agoraFormatado_();
  var rows = [];
  for (var i = 0; i < partes.length; i++) {
    rows.push([chaveBase, String(i + 1), String(partes.length), partes[i], now]);
  }
  var nextRow = Math.max(2, sheetPartes.getLastRow() + 1);
  gravarMatrizTextoSeguro_(sheetPartes, nextRow, rows);
  return CHUNK_PREFIX + chaveBase + '::' + partes.length + CHUNK_SUFFIX;
}

function removerPartesDaChave_(sheetPartes, chaveBase) {
  var lastRow = sheetPartes.getLastRow();
  if (lastRow < 2) return;
  var data = sheetPartes.getRange(2, 1, lastRow - 1, 1).getValues();
  for (var i = data.length - 1; i >= 0; i--) {
    if (String(data[i][0]) === String(chaveBase)) {
      sheetPartes.deleteRow(i + 2);
    }
  }
}

function carregarMapaPartes_(ss) {
  var mapa = {};
  var sheetPartes = ss.getSheetByName('Documento_Partes');
  if (!sheetPartes || sheetPartes.getLastRow() < 2) return mapa;
  var values = sheetPartes.getRange(2, 1, sheetPartes.getLastRow() - 1, 4).getValues();
  for (var i = 0; i < values.length; i++) {
    var chave = String(values[i][0] || '');
    var idx = Number(values[i][1] || 0);
    var conteudo = limparPrefixoFormula_(values[i][3]);
    if (!chave || idx < 1) continue;
    if (!mapa[chave]) mapa[chave] = [];
    mapa[chave][idx - 1] = conteudo;
  }
  return mapa;
}

function remontarSeParticionado_(valorCelula, mapaPartes) {
  var s = limparPrefixoFormula_(valorCelula);
  if (!s || s.indexOf(CHUNK_PREFIX) !== 0 || s.lastIndexOf(CHUNK_SUFFIX) !== s.length - CHUNK_SUFFIX.length) {
    return s;
  }
  var miolo = s.substring(CHUNK_PREFIX.length, s.length - CHUNK_SUFFIX.length);
  var sep = miolo.lastIndexOf('::');
  if (sep < 0) return s;
  var chave = miolo.substring(0, sep);
  var partes = mapaPartes[chave];
  if (!partes || partes.length === 0) return '';
  return partes.join('');
}

// ============================================================================
// 3. CRIPTOGRAFIA SHA-256 COM SALT + SESSÕES 12H + ANTI-FORÇA BRUTA
// ============================================================================

function bytesParaHex_(bytes) {
  var out = '';
  for (var i = 0; i < bytes.length; i++) {
    var b = bytes[i] < 0 ? bytes[i] + 256 : bytes[i];
    out += (b < 16 ? '0' : '') + b.toString(16);
  }
  return out;
}

function gerarHexAleatorio_(tamanho) {
  var base = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  var digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    base + ':' + Date.now() + ':' + Math.random()
  );
  return bytesParaHex_(digest).substring(0, tamanho || 32);
}

function gerarHashSenha_(senhaPura) {
  var salt = gerarHexAleatorio_(24);
  var digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    salt + ':' + String(senhaPura),
    Utilities.Charset.UTF_8
  );
  return 'sha256$' + salt + '$' + bytesParaHex_(digest);
}

function comparacaoTempoConstante_(a, b) {
  var sa = String(a || '');
  var sb = String(b || '');
  var diff = sa.length ^ sb.length;
  var len = Math.max(sa.length, sb.length);
  for (var i = 0; i < len; i++) {
    diff |= (sa.charCodeAt(i) || 0) ^ (sb.charCodeAt(i) || 0);
  }
  return diff === 0;
}

function verificarSenhaArmazenada_(senhaInformada, armazenado) {
  var hashStr = limparPrefixoFormula_(armazenado).trim();
  if (!hashStr) return { ok: false, migracaoNecessaria: false };

  if (hashStr.indexOf('sha256$') === 0) {
    var parts = hashStr.split('$');
    if (parts.length !== 3) return { ok: false, migracaoNecessaria: false };
    var salt = parts[1];
    var esperado = parts[2];
    var digest = Utilities.computeDigest(
      Utilities.DigestAlgorithm.SHA_256,
      salt + ':' + String(senhaInformada),
      Utilities.Charset.UTF_8
    );
    var calculado = bytesParaHex_(digest);
    return { ok: comparacaoTempoConstante_(calculado, esperado), migracaoNecessaria: false };
  }

  // Senha inicial em texto puro colocada pelo Admin na planilha: valida e sinaliza migração imediata
  var matchPuro = comparacaoTempoConstante_(String(senhaInformada), hashStr);
  return { ok: matchPuro, migracaoNecessaria: matchPuro };
}

function criarSessaoToken_(userObj) {
  var token = 'sess_' + gerarHexAleatorio_(40);
  var expMs = Date.now() + SESSION_TTL_HOURS * 60 * 60 * 1000;
  var perfilSgrh = (userObj.preferencias && userObj.preferencias.perfilSgrh) || userObj.perfil || '';
  var sessData = {
    id: userObj.id,
    matricula: userObj.matricula,
    nome: userObj.nome,
    nivel: userObj.nivel,
    perfil: perfilSgrh,
    secretaria: userObj.secretaria,
    exp: expMs
  };
  var payloadStr = JSON.stringify(sessData);

  try {
    CacheService.getScriptCache().put(token, payloadStr, CACHE_SLIDING_SECONDS);
  } catch (e) {
    // segue com persistência em ScriptProperties
  }

  // Registro secundário enxuto (mantém validade real de 12h mesmo se CacheService expirar após 6h)
  var props = PropertiesService.getScriptProperties();
  var regRaw = props.getProperty(SCRIPT_PROP_SESSIONS);
  var reg = {};
  if (regRaw) {
    try { reg = JSON.parse(regRaw) || {}; } catch (e) { reg = {}; }
  }
  var now = Date.now();
  var keys = Object.keys(reg);
  for (var i = 0; i < keys.length; i++) {
    if (!reg[keys[i]] || reg[keys[i]].exp < now) {
      delete reg[keys[i]];
    }
  }
  reg[token] = sessData;
  try {
    props.setProperty(SCRIPT_PROP_SESSIONS, JSON.stringify(reg));
  } catch (e) {
    // se exceder tamanho de property, mantém apenas as 30 sessões mais recentes
    var sorted = Object.keys(reg).sort(function (a, b) { return reg[b].exp - reg[a].exp; });
    var trimmed = {};
    for (var k = 0; k < Math.min(30, sorted.length); k++) {
      trimmed[sorted[k]] = reg[sorted[k]];
    }
    props.setProperty(SCRIPT_PROP_SESSIONS, JSON.stringify(trimmed));
  }

  return token;
}

function invalidarSessaoToken_(token) {
  if (!token) return;
  try {
    CacheService.getScriptCache().remove(token);
  } catch (e) {}
  var props = PropertiesService.getScriptProperties();
  var regRaw = props.getProperty(SCRIPT_PROP_SESSIONS);
  if (!regRaw) return;
  try {
    var reg = JSON.parse(regRaw) || {};
    if (reg[token]) {
      delete reg[token];
      props.setProperty(SCRIPT_PROP_SESSIONS, JSON.stringify(reg));
    }
  } catch (e) {}
}

function exigirSessao(req) {
  var token = String((req && req.token) || '').trim();
  if (!token || token.indexOf('sess_') !== 0) {
    throw criarErroSessao_('Sessão ausente ou inválida. Faça login com sua matrícula.');
  }

  var cache = CacheService.getScriptCache();
  var cached = cache.get(token);
  if (cached) {
    try {
      var sess = JSON.parse(cached);
      if (sess && sess.exp > Date.now()) {
        return sess;
      }
    } catch (e) {}
  }

  // Fallback para o registro de 12 horas em ScriptProperties (reidrata o CacheService)
  var props = PropertiesService.getScriptProperties();
  var regRaw = props.getProperty(SCRIPT_PROP_SESSIONS);
  if (regRaw) {
    try {
      var reg = JSON.parse(regRaw) || {};
      var found = reg[token];
      if (found && found.exp > Date.now()) {
        try {
          cache.put(token, JSON.stringify(found), CACHE_SLIDING_SECONDS);
        } catch (e) {}
        return found;
      }
    } catch (e) {}
  }

  throw criarErroSessao_('Sessão expirada (validade de 12 horas). Entre novamente no SGRH.');
}

function exigirAdmin(req) {
  var sess = exigirSessao(req);
  if (String(sess.nivel || '').toUpperCase() !== 'ADMIN') {
    throw new Error('Permissão insuficiente: esta ação é exclusiva para Administradores do RH.');
  }
  return sess;
}

var COLECOES_POR_PERFIL_RH = {
  operador_concursos: [
    'cargos_vagas', 'solicitacoes', 'solicitacoes_itens', 'candidatos',
    'servidores_admissoes', 'documentos_rh', 'document_templates',
    'configuracoes_rh', 'feriados'
  ],
  operador_estagios: [
    'tutores', 'estagiarios', 'contratos_estagio', 'oportunidades_estagio',
    'folhas_estagio', 'folhas_estagio_lancamentos', 'documentos_rh',
    'document_templates', 'configuracoes_rh', 'feriados'
  ],
  operador_comunitario: [
    'apenados', 'apenados_frequencias', 'apenados_documentos',
    'documentos_rh', 'document_templates', 'configuracoes_rh', 'feriados'
  ]
};

function exigirPermissaoEscrita_(sess, colecao) {
  var nivel = String((sess && sess.nivel) || 'PADRAO').toUpperCase();
  if (nivel === 'ADMIN') return;
  if (nivel !== 'RH') {
    throw new Error('Permissão insuficiente: seu perfil (Consulta Secretaria) possui acesso somente leitura.');
  }
  if (!colecao) return;
  var perfil = String((sess && sess.perfil) || '').trim();
  if (perfil && COLECOES_POR_PERFIL_RH[perfil]) {
    if (COLECOES_POR_PERFIL_RH[perfil].indexOf(colecao) === -1) {
      throw new Error('Permissão insuficiente: seu perfil não pode alterar registros da coleção "' + colecao + '".');
    }
  }
}

function criarErroSessao_(msg) {
  var err = new Error(msg);
  err.code = 'SESSION_EXPIRED';
  return err;
}

// ============================================================================
// 4. LEITURA & MANIPULAÇÃO DA ABA USUARIOS (SEM EXPOR SENHAHASH)
// ============================================================================

function normalizarMatricula_(m) {
  return String(m || '').trim().toUpperCase().replace(/\\s+/g, '');
}

function lerTodosUsuariosInterno_(ss) {
  var sheet = garantirAbaComCabecalho_(ss, 'Usuarios', USUARIOS_HEADERS);
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  var values = sheet.getRange(2, 1, lastRow - 1, USUARIOS_HEADERS.length).getValues();
  var lista = [];
  for (var i = 0; i < values.length; i++) {
    var row = values[i];
    var id = limparPrefixoFormula_(row[0]).trim();
    var mat = normalizarMatricula_(limparPrefixoFormula_(row[2]));
    if (!id && !mat) continue;
    var prefs = {};
    var prefsRaw = limparPrefixoFormula_(row[12]).trim();
    if (prefsRaw) {
      try { prefs = JSON.parse(prefsRaw) || {}; } catch (e) { prefs = {}; }
    }
    lista.push({
      rowIndex: i + 2,
      id: id || ('usr_' + mat.toLowerCase()),
      nome: limparPrefixoFormula_(row[1]).trim(),
      matricula: mat,
      nivel: String(limparPrefixoFormula_(row[3]) || 'PADRAO').trim().toUpperCase(),
      secretaria: limparPrefixoFormula_(row[4]).trim(),
      departamento: limparPrefixoFormula_(row[5]).trim(),
      cargo: limparPrefixoFormula_(row[6]).trim(),
      funcaoGratificada: limparPrefixoFormula_(row[7]).trim(),
      ativo: String(limparPrefixoFormula_(row[8]) || 'NAO').trim().toUpperCase() === 'SIM',
      senhaHash: limparPrefixoFormula_(row[9]).trim(),
      falhasLogin: Number(limparPrefixoFormula_(row[10]) || 0),
      bloqueadoAte: limparPrefixoFormula_(row[11]).trim(),
      preferencias: prefs
    });
  }
  return lista;
}

function sanitizarUsuarioSaida_(u) {
  var ehProvisoria = Boolean(
    (u.senhaHash && u.senhaHash.indexOf('sha256$') !== 0) ||
    (u.preferencias && u.preferencias.senhaProvisoria)
  );
  return {
    id: u.id,
    uid: u.id,
    nome: u.nome,
    matricula: u.matricula,
    nivel: u.nivel,
    secretaria: u.secretaria,
    departamento: u.departamento,
    cargo: u.cargo,
    funcaoGratificada: u.funcaoGratificada,
    ativo: u.ativo,
    falhasLogin: u.falhasLogin,
    bloqueadoAte: u.bloqueadoAte,
    senhaProvisoria: ehProvisoria,
    preferencias: u.preferencias || {},
    email: (u.preferencias && u.preferencias.email) || ''
  };
}

// ============================================================================
// 5. ROTAS HTTP: doGet (LEITURAS INSTANTÂNEAS SEM LOCK) & doPost (AÇÕES)
// ============================================================================

function respostaJson_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  try {
    var params = (e && e.parameter) || {};
    var action = String(params.action || 'PING').toUpperCase();
    var ss = SpreadsheetApp.getActiveSpreadsheet();

    if (action === 'PING') {
      var driveFolderId = PropertiesService.getScriptProperties().getProperty(SCRIPT_PROP_DRIVE_FOLDER) || '';
      var photosFolderId = PropertiesService.getScriptProperties().getProperty(SCRIPT_PROP_PHOTOS_FOLDER) || DEFAULT_PHOTOS_FOLDER_ID;
      return respostaJson_({
        success: true,
        sistema: 'SGRH-PMRC',
        versao: '2.4-GAS',
        planilha: ss.getName(),
        timezone: TIMEZONE_SGRH,
        driveDossiesConfigurado: Boolean(driveFolderId),
        driveDossiesFolderId: driveFolderId ? driveFolderId.substring(0, 6) + '...' : '',
        driveFotosConfigurado: Boolean(photosFolderId),
        driveFotosFolderId: photosFolderId ? photosFolderId.substring(0, 6) + '...' : ''
      });
    }

    if (action === 'PUBLIC_TOTEM_CONCURSOS') {
      var mapaPub = carregarMapaPartes_(ss);
      var candsRaw = lerColecaoInterna_(ss, 'candidatos', mapaPub);
      var cargosRaw = lerColecaoInterna_(ss, 'cargos_vagas', mapaPub);
      var cargoMap = {};
      for (var ci = 0; ci < cargosRaw.length; ci++) {
        var cg = cargosRaw[ci];
        if (cg && cg.nome) cargoMap[String(cg.nome).trim().toLowerCase()] = cg;
      }
      var editaisMap = {};
      var candsPub = [];
      for (var j = 0; j < candsRaw.length; j++) {
        var c = candsRaw[j];
        var ed = String((c && c.editalCodigo) || '').trim();
        var cgNome = String((c && c.cargoNome) || '').trim();
        var nm = String((c && c.nome) || '').trim();
        if (!ed || !cgNome || !nm) continue;
        var st = String(c.status || 'habilitado');
        var grupo = st === 'empossado'
          ? 'empossado'
          : (st === 'desistente' || st === 'nao_compareceu' || st === 'eliminado' || c.naoCompareceu)
            ? 'desistente'
            : (c.convocado || st === 'convocado' || st === 'compareceu' || st === 'documentacao_pendente' || st === 'apto_posse')
              ? 'convocado'
              : 'aguardando';
        var cpfDigits = String(c.cpf || c.cpfMascarado || '').replace(/\\D/g, '');
        var cpfParcial = cpfDigits.length === 11 ? '***.'.concat(cpfDigits.substring(3, 6), '.***-**') : undefined;
        var itemPub = {
          id: String(c.id || (ed + '_' + j)),
          editalCodigo: ed,
          cargoNome: cgNome,
          nome: nm,
          inscricao: c.inscricao ? String(c.inscricao).trim() : undefined,
          cpfParcial: cpfParcial,
          posicaoAmpla: Number(c.posicaoAmpla) > 0 ? Math.round(Number(c.posicaoAmpla)) : undefined,
          posicaoCotaRacial: Number(c.posicaoCotaRacial) > 0 ? Math.round(Number(c.posicaoCotaRacial)) : undefined,
          posicaoPcd: Number(c.posicaoPcd) > 0 ? Math.round(Number(c.posicaoPcd)) : undefined,
          status: st,
          statusLabel: st === 'empossado' ? 'Empossado / Contratado'
            : st === 'convocado' ? 'Convocado'
            : st === 'compareceu' ? 'Compareceu ao DRH'
            : st === 'apto_posse' ? 'Apto para Posse'
            : st === 'documentacao_pendente' ? 'Documentação em Análise'
            : st === 'desistente' ? 'Desistente'
            : st === 'nao_compareceu' ? 'Não Compareceu'
            : 'Aguardando Convocação',
          grupoSituacao: grupo,
          convocado: Boolean(c.convocado || grupo === 'convocado' || grupo === 'empossado'),
          tipoConvocacao: c.tipoConvocacao || 'nao_convocado',
          numeracaoConvocacao: c.numeracaoConvocacao ? String(c.numeracaoConvocacao).trim() : undefined,
          eventoComparecimento: c.eventoComparecimento ? String(c.eventoComparecimento).trim() : undefined,
          secretariaDestino: c.secretariaDestino ? String(c.secretariaDestino).trim() : undefined,
          portariaNomeacaoNumero: c.portariaNomeacaoNumero ? String(c.portariaNomeacaoNumero).trim() : undefined,
          portariaNomeacaoData: c.portariaNomeacaoData ? String(c.portariaNomeacaoData).trim() : undefined,
          desistenciaDecretoNumero: c.desistenciaDecretoNumero ? String(c.desistenciaDecretoNumero).trim() : undefined,
          desistenciaDecretoData: c.desistenciaDecretoData ? String(c.desistenciaDecretoData).trim() : undefined
        };
        candsPub.push(itemPub);
        if (!editaisMap[ed]) editaisMap[ed] = {};
        if (!editaisMap[ed][cgNome]) {
          var refCg = cargoMap[cgNome.toLowerCase()] || {};
          editaisMap[ed][cgNome] = {
            cargoNome: cgNome,
            vagasPrevistas: Number(refCg.totalVagas) || 0,
            vagasOcupadasCadastro: Number(refCg.vagasOcupadas) || 0,
            totalAprovados: 0,
            totalEmpossados: 0,
            totalConvocadosAndamento: 0,
            totalDesistentes: 0,
            totalAguardando: 0,
            ultimoChamadoAmpla: 0,
            ultimoChamadoCota: 0,
            ultimoChamadoPcd: 0,
            saldoVagasEstimado: 0
          };
        }
        var agg = editaisMap[ed][cgNome];
        agg.totalAprovados += 1;
        if (grupo === 'empossado') agg.totalEmpossados += 1;
        else if (grupo === 'convocado') agg.totalConvocadosAndamento += 1;
        else if (grupo === 'desistente') agg.totalDesistentes += 1;
        else agg.totalAguardando += 1;
        if (itemPub.convocado || grupo !== 'aguardando') {
          if (itemPub.posicaoAmpla && itemPub.posicaoAmpla > agg.ultimoChamadoAmpla) agg.ultimoChamadoAmpla = itemPub.posicaoAmpla;
          if (itemPub.posicaoCotaRacial && itemPub.posicaoCotaRacial > agg.ultimoChamadoCota) agg.ultimoChamadoCota = itemPub.posicaoCotaRacial;
          if (itemPub.posicaoPcd && itemPub.posicaoPcd > agg.ultimoChamadoPcd) agg.ultimoChamadoPcd = itemPub.posicaoPcd;
        }
      }
      var editaisList = [];
      var edKeys = Object.keys(editaisMap);
      for (var ek = 0; ek < edKeys.length; ek++) {
        var edKey = edKeys[ek];
        var cgKeys = Object.keys(editaisMap[edKey]);
        var cgArr = [];
        var sumAprov = 0, sumVagas = 0, sumEmp = 0, sumConv = 0, sumDes = 0, sumAg = 0;
        for (var ck = 0; ck < cgKeys.length; ck++) {
          var cr = editaisMap[edKey][cgKeys[ck]];
          cr.saldoVagasEstimado = cr.vagasPrevistas > 0 ? Math.max(0, cr.vagasPrevistas - Math.max(cr.vagasOcupadasCadastro, cr.totalEmpossados)) : 0;
          cgArr.push(cr);
          sumAprov += cr.totalAprovados;
          sumVagas += cr.vagasPrevistas;
          sumEmp += cr.totalEmpossados;
          sumConv += cr.totalConvocadosAndamento;
          sumDes += cr.totalDesistentes;
          sumAg += cr.totalAguardando;
        }
        editaisList.push({
          editalCodigo: edKey,
          tipoLabel: /pss|seletivo|^ps\\b/i.test(edKey) ? 'Processo Seletivo' : 'Concurso Público',
          totalCargos: cgArr.length,
          totalAprovados: sumAprov,
          totalVagasPrevistas: sumVagas,
          totalEmpossados: sumEmp,
          totalConvocadosAndamento: sumConv,
          totalDesistentes: sumDes,
          totalAguardando: sumAg,
          cargos: cgArr
        });
      }
      return respostaJson_({
        success: true,
        snapshot: {
          versao: '1.0',
          atualizadoEm: agoraIso_(),
          origem: 'planilha_live',
          editais: editaisList,
          candidatos: candsPub,
          resumoGeral: {
            totalEditais: editaisList.length,
            totalCargos: editaisList.reduce(function (a, b) { return a + b.totalCargos; }, 0),
            totalAprovados: candsPub.length,
            totalVagasPrevistas: editaisList.reduce(function (a, b) { return a + b.totalVagasPrevistas; }, 0),
            totalEmpossados: editaisList.reduce(function (a, b) { return a + b.totalEmpossados; }, 0),
            totalConvocadosAndamento: editaisList.reduce(function (a, b) { return a + b.totalConvocadosAndamento; }, 0),
            totalDesistentes: editaisList.reduce(function (a, b) { return a + b.totalDesistentes; }, 0),
            totalAguardando: editaisList.reduce(function (a, b) { return a + b.totalAguardando; }, 0)
          }
        }
      });
    }

    var sess = exigirSessao({ token: params.token });

    if (action === 'GET_ALL') {
      var mapaPartes = carregarMapaPartes_(ss);
      var collections = {};
      var nomes = Object.keys(COLECOES_SCHEMA);
      for (var i = 0; i < nomes.length; i++) {
        collections[nomes[i]] = lerColecaoInterna_(ss, nomes[i], mapaPartes);
      }
      collections.configuracoes_rh = lerConfigSistema_(ss, mapaPartes);
      if (String(sess.nivel || '').toUpperCase() === 'ADMIN') {
        collections.usuarios = lerTodosUsuariosInterno_(ss).map(sanitizarUsuarioSaida_);
        collections.audit_logs = lerLogs_(ss, 120);
      }
      return respostaJson_({
        success: true,
        syncedAt: agoraIso_(),
        collections: collections
      });
    }

    if (action === 'GET_COLLECTION') {
      var col = String(params.colecao || '');
      var mapa = carregarMapaPartes_(ss);
      if (col === 'configuracoes_rh') {
        return respostaJson_({ success: true, items: lerConfigSistema_(ss, mapa) });
      }
      if (col === 'usuarios') {
        exigirAdmin({ token: params.token });
        return respostaJson_({
          success: true,
          items: lerTodosUsuariosInterno_(ss).map(sanitizarUsuarioSaida_)
        });
      }
      if (col === 'audit_logs') {
        exigirAdmin({ token: params.token });
        return respostaJson_({ success: true, items: lerLogs_(ss, 150) });
      }
      if (!COLECOES_SCHEMA[col]) {
        return respostaJson_({ success: false, error: 'Coleção desconhecida: ' + col });
      }
      return respostaJson_({
        success: true,
        items: lerColecaoInterna_(ss, col, mapa)
      });
    }

    return respostaJson_({ success: false, error: 'Ação GET não suportada: ' + action });
  } catch (err) {
    return respostaJson_({
      success: false,
      code: err.code || 'ERROR',
      error: err.message || String(err)
    });
  }
}

function doPost(e) {
  var lock = null;
  try {
    var rawBody = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var req = JSON.parse(rawBody);
    var action = String(req.action || '').toUpperCase();
    var ss = SpreadsheetApp.getActiveSpreadsheet();

    // Ações sem lock global (instantâneas): LOGIN, LOGOUT, VALIDAR_SESSAO, LISTAR_PDFS_DOSSIE_DRIVE
    if (action === 'LOGIN') {
      return respostaJson_(acaoLogin_(ss, req));
    }
    if (action === 'LOGOUT') {
      return respostaJson_(acaoLogout_(ss, req));
    }
    if (action === 'VALIDAR_SESSAO') {
      var sessVal = exigirSessao(req);
      var usuariosVal = lerTodosUsuariosInterno_(ss);
      var found = null;
      for (var i = 0; i < usuariosVal.length; i++) {
        if (usuariosVal[i].id === sessVal.id) {
          found = usuariosVal[i];
          break;
        }
      }
      if (!found || !found.ativo) {
        invalidarSessaoToken_(req.token);
        throw criarErroSessao_('Usuário desativado ou não encontrado.');
      }
      return respostaJson_({ success: true, user: sanitizarUsuarioSaida_(found) });
    }
    if (action === 'LISTAR_PDFS_DOSSIE_DRIVE') {
      exigirSessao(req);
      return respostaJson_(acaoListarPdfsDrive_(req));
    }
    if (action === 'VERIFICAR_PASTA_FOTOS_DRIVE') {
      exigirSessao(req);
      return respostaJson_(acaoVerificarPastaFotosDrive_(req));
    }
    if (action === 'BUSCAR_FOTOS_CANDIDATOS_DRIVE') {
      exigirSessao(req);
      return respostaJson_(acaoBuscarFotosCandidatosDrive_(req));
    }
    if (action === 'BAIXAR_FOTO_DRIVE_BASE64') {
      exigirSessao(req);
      return respostaJson_(acaoBaixarFotoDriveBase64_(req));
    }

    // Todas as ações de escrita e administrativas usam LockService (25s)
    lock = LockService.getScriptLock();
    lock.waitLock(25000);

    if (action === 'SOLICITAR_ACESSO') {
      return respostaJson_(acaoSolicitarAcesso_(ss, req));
    }

    var sess = exigirSessao(req);

    if (action === 'ALTERAR_SENHA') {
      return respostaJson_(acaoAlterarSenha_(ss, sess, req));
    }
    if (action === 'SALVAR_PREFERENCIAS') {
      return respostaJson_(acaoSalvarPreferencias_(ss, sess, req));
    }
    if (action === 'UPSERT_RECORD') {
      return respostaJson_(acaoUpsertRegistro_(ss, sess, req));
    }
    if (action === 'BATCH_UPSERT') {
      return respostaJson_(acaoBatchUpsert_(ss, sess, req));
    }
    if (action === 'DELETE_RECORD') {
      return respostaJson_(acaoDeleteRegistro_(ss, sess, req));
    }
    if (action === 'BATCH_DELETE') {
      return respostaJson_(acaoBatchDelete_(ss, sess, req));
    }
    if (action === 'INCREMENT_FIELD') {
      return respostaJson_(acaoIncrementField_(ss, sess, req));
    }
    if (action === 'LOG_EVENT') {
      registrarLog_(
        ss,
        sess.nome + ' (' + sess.matricula + ')',
        String(req.acao || 'EVENTO').substring(0, 60),
        String(req.referencia || '').substring(0, 120),
        String(req.detalhes || '').substring(0, 500)
      );
      return respostaJson_({ success: true });
    }
    if (action === 'ARQUIVAR_PDF_DOSSIE_DRIVE') {
      exigirPermissaoEscrita_(sess, 'documentos_rh');
      return respostaJson_(acaoArquivarPdfDrive_(ss, sess, req));
    }
    if (action === 'ENVIAR_FOTO_DRIVE') {
      exigirPermissaoEscrita_(sess);
      return respostaJson_(acaoEnviarFotoDrive_(ss, sess, req));
    }
    if (action === 'EXCLUIR_FOTO_DRIVE') {
      exigirPermissaoEscrita_(sess);
      return respostaJson_(acaoExcluirFotoDrive_(ss, sess, req));
    }

    // Ações Exclusivas de Administrador
    if (action === 'ADMIN_LISTAR_USUARIOS') {
      exigirAdmin(req);
      var listaU = lerTodosUsuariosInterno_(ss).map(sanitizarUsuarioSaida_);
      return respostaJson_({ success: true, usuarios: listaU });
    }
    if (action === 'ADMIN_SALVAR_USUARIO') {
      var adminSess = exigirAdmin(req);
      return respostaJson_(acaoAdminSalvarUsuario_(ss, adminSess, req));
    }
    if (action === 'ADMIN_REDEFINIR_SENHA') {
      var adminSess2 = exigirAdmin(req);
      return respostaJson_(acaoAdminRedefinirSenha_(ss, adminSess2, req));
    }
    if (action === 'ADMIN_EXCLUIR_USUARIO') {
      var adminSess3 = exigirAdmin(req);
      return respostaJson_(acaoAdminExcluirUsuario_(ss, adminSess3, req));
    }
    if (action === 'ADMIN_LISTAR_LOGS') {
      exigirAdmin(req);
      var maxLogs = Math.min(400, Math.max(20, Number(req.max || 120)));
      return respostaJson_({ success: true, logs: lerLogs_(ss, maxLogs) });
    }
    if (action === 'SALVAR_CONFIG_DRIVE_DOSSIES') {
      var adminSess4 = exigirAdmin(req);
      return respostaJson_(acaoSalvarConfigDriveDossies_(ss, adminSess4, req));
    }
    if (action === 'SALVAR_CONFIG_DRIVE_FOTOS') {
      var adminSess5 = exigirAdmin(req);
      return respostaJson_(acaoSalvarConfigDriveFotos_(ss, adminSess5, req));
    }

    return respostaJson_({ success: false, error: 'Ação POST desconhecida: ' + action });
  } catch (err) {
    return respostaJson_({
      success: false,
      code: err.code || 'ERROR',
      error: err.message || String(err)
    });
  } finally {
    if (lock) {
      try { lock.releaseLock(); } catch (e) {}
    }
  }
}

// ============================================================================
// 6. IMPLEMENTAÇÃO DE AUTENTICAÇÃO, ANTI-FORÇA BRUTA E GESTÃO DE USUÁRIOS
// ============================================================================

function acaoLogin_(ss, req) {
  var matricula = normalizarMatricula_(req.matricula);
  var senha = String(req.senha || '');
  if (!matricula || !senha) {
    throw new Error('Informe sua Matrícula e sua Senha.');
  }

  var usuarios = lerTodosUsuariosInterno_(ss);
  var alvo = null;
  for (var i = 0; i < usuarios.length; i++) {
    if (usuarios[i].matricula === matricula) {
      alvo = usuarios[i];
      break;
    }
  }
  if (!alvo) {
    throw new Error('Matrícula ou senha incorreta.');
  }

  // Verifica bloqueio anti-força bruta (15 minutos após 5 erros consecutivos)
  if (alvo.bloqueadoAte) {
    var blockMs = Date.parse(alvo.bloqueadoAte);
    if (!isNaN(blockMs) && blockMs > Date.now()) {
      var minRest = Math.ceil((blockMs - Date.now()) / 60000);
      throw new Error('Conta temporariamente bloqueada por tentativas incorretas. Aguarde ' + minRest + ' minuto(s) ou contate o Administrador do RH.');
    }
  }

  if (!alvo.ativo) {
    throw new Error('Seu acesso está pendente de aprovação ou inativo. Solicite liberação ao Administrador do RH.');
  }

  var sheetUsers = ss.getSheetByName('Usuarios');
  var ver = verificarSenhaArmazenada_(senha, alvo.senhaHash);

  if (!ver.ok) {
    var novasFalhas = (alvo.falhasLogin || 0) + 1;
    var novoBloqueio = '';
    if (novasFalhas >= MAX_LOGIN_FAILURES) {
      novoBloqueio = new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000).toISOString();
    }
    gravarCelulaTextoSeguro(sheetUsers, alvo.rowIndex, 11, String(novasFalhas));
    gravarCelulaTextoSeguro(sheetUsers, alvo.rowIndex, 12, novoBloqueio);
    registrarLog_(ss, alvo.nome + ' (' + alvo.matricula + ')', 'LOGIN_FALHA', alvo.matricula, 'Tentativa incorreta #' + novasFalhas);
    if (novoBloqueio) {
      throw new Error('Limite de 5 tentativas incorretas atingido. Conta bloqueada por 15 minutos.');
    }
    throw new Error('Matrícula ou senha incorreta. (' + (MAX_LOGIN_FAILURES - novasFalhas) + ' tentativa(s) restante(s))');
  }

  // Login bem-sucedido: zera falhas e migra senha texto puro -> sha256$salt$hex se necessário
  var senhaProvisoria = Boolean(alvo.preferencias && alvo.preferencias.senhaProvisoria);
  if (ver.migracaoNecessaria) {
    var novoHash = gerarHashSenha_(senha);
    alvo.senhaHash = novoHash;
    alvo.preferencias = alvo.preferencias || {};
    alvo.preferencias.senhaProvisoria = true;
    senhaProvisoria = true;
    gravarCelulaTextoSeguro(sheetUsers, alvo.rowIndex, 10, novoHash);
    gravarCelulaTextoSeguro(sheetUsers, alvo.rowIndex, 13, JSON.stringify(alvo.preferencias));
  }
  if (alvo.falhasLogin > 0 || alvo.bloqueadoAte) {
    gravarCelulaTextoSeguro(sheetUsers, alvo.rowIndex, 11, '0');
    gravarCelulaTextoSeguro(sheetUsers, alvo.rowIndex, 12, '');
    alvo.falhasLogin = 0;
    alvo.bloqueadoAte = '';
  }

  var userSaida = sanitizarUsuarioSaida_(alvo);
  userSaida.senhaProvisoria = senhaProvisoria;
  var token = criarSessaoToken_(userSaida);
  registrarLog_(ss, alvo.nome + ' (' + alvo.matricula + ')', 'LOGIN', alvo.matricula, 'Sessão iniciada no SGRH.');

  return {
    success: true,
    token: token,
    user: userSaida,
    senhaProvisoria: senhaProvisoria
  };
}

function acaoLogout_(ss, req) {
  var token = String(req.token || '');
  if (token) {
    try {
      var sess = exigirSessao({ token: token });
      registrarLog_(ss, sess.nome + ' (' + sess.matricula + ')', 'LOGOUT', sess.matricula, 'Sessão encerrada pelo servidor.');
    } catch (e) {}
    invalidarSessaoToken_(token);
  }
  return { success: true };
}

function acaoSolicitarAcesso_(ss, req) {
  var tipo = String(req.tipo || 'AUTOCADASTRO').toUpperCase();
  var matricula = normalizarMatricula_(req.matricula);
  if (!matricula || matricula.length < 2) {
    throw new Error('Informe uma matrícula válida.');
  }
  var sheetUsers = garantirAbaComCabecalho_(ss, 'Usuarios', USUARIOS_HEADERS);
  var usuarios = lerTodosUsuariosInterno_(ss);
  var existente = null;
  for (var i = 0; i < usuarios.length; i++) {
    if (usuarios[i].matricula === matricula) {
      existente = usuarios[i];
      break;
    }
  }

  if (tipo === 'RESET_SENHA') {
    if (existente) {
      var prefs = existente.preferencias || {};
      prefs.solicitacaoResetSenha = true;
      prefs.solicitacaoEm = agoraFormatado_();
      prefs.motivoReset = String(req.motivo || 'Esqueci minha senha').substring(0, 200);
      gravarCelulaTextoSeguro(sheetUsers, existente.rowIndex, 13, JSON.stringify(prefs));
      registrarLog_(ss, existente.nome + ' (' + matricula + ')', 'SOLICITAR_RESET_SENHA', matricula, 'Pedido de redefinição de senha enviado ao Admin.');
    }
    return {
      success: true,
      message: 'Se a matrícula estiver cadastrada, o pedido de redefinição de senha foi registrado para aprovação do Administrador do RH.'
    };
  }

  // AUTOCADASTRO (entra com Ativo = NAO até aprovação do Admin)
  if (existente) {
    throw new Error('Esta matrícula já possui cadastro no SGRH. Use a opção "Esqueci minha senha" ou contate o Administrador do RH.');
  }
  var nome = String(req.nome || '').trim();
  if (nome.length < 3) {
    throw new Error('Informe seu nome completo.');
  }
  var senhaDesejada = String(req.senhaDesejada || '').trim();
  if (senhaDesejada.length < 6) {
    throw new Error('Defina uma senha inicial com pelo menos 6 caracteres.');
  }
  var novoId = 'usr_' + Date.now().toString(36) + '_' + gerarHexAleatorio_(6);
  var hash = gerarHashSenha_(senhaDesejada);
  var prefsNovo = {
    perfilSgrh: 'consulta_secretaria',
    email: String(req.email || '').trim().substring(0, 160),
    solicitacaoEm: agoraFormatado_(),
    motivoCadastro: String(req.motivo || '').trim().substring(0, 200)
  };
  var rowValues = [
    novoId,
    nome.substring(0, 160),
    matricula,
    'PADRAO',
    String(req.secretaria || 'SMA').trim().substring(0, 120),
    String(req.departamento || '').trim().substring(0, 120),
    String(req.cargo || '').trim().substring(0, 120),
    '',
    'NAO',
    hash,
    '0',
    '',
    JSON.stringify(prefsNovo)
  ];
  var nextRow = Math.max(2, sheetUsers.getLastRow() + 1);
  gravarLinhaTextoSeguro_(sheetUsers, nextRow, rowValues);
  registrarLog_(ss, nome + ' (' + matricula + ')', 'AUTOCADASTRO', matricula, 'Solicitação de primeiro acesso criada (Ativo = NAO).');
  return {
    success: true,
    message: 'Cadastro enviado com sucesso! Seu acesso ficará ativo assim que o Administrador do RH aprovar na aba Usuários.'
  };
}

function acaoAlterarSenha_(ss, sess, req) {
  var senhaAtual = String(req.senhaAtual || '');
  var novaSenha = String(req.novaSenha || '');
  if (novaSenha.length < 6) {
    throw new Error('A nova senha deve conter pelo menos 6 caracteres.');
  }
  var usuarios = lerTodosUsuariosInterno_(ss);
  var alvo = null;
  for (var i = 0; i < usuarios.length; i++) {
    if (usuarios[i].id === sess.id) {
      alvo = usuarios[i];
      break;
    }
  }
  if (!alvo) throw new Error('Usuário não encontrado.');

  var ver = verificarSenhaArmazenada_(senhaAtual, alvo.senhaHash);
  if (!ver.ok) {
    throw new Error('A senha atual informada está incorreta.');
  }

  var novoHash = gerarHashSenha_(novaSenha);
  var prefs = alvo.preferencias || {};
  prefs.senhaProvisoria = false;
  prefs.solicitacaoResetSenha = false;
  var sheetUsers = ss.getSheetByName('Usuarios');
  gravarCelulaTextoSeguro(sheetUsers, alvo.rowIndex, 10, novoHash);
  gravarCelulaTextoSeguro(sheetUsers, alvo.rowIndex, 13, JSON.stringify(prefs));
  registrarLog_(ss, alvo.nome + ' (' + alvo.matricula + ')', 'ALTERAR_SENHA', alvo.matricula, 'Senha pessoal atualizada com hash SHA-256.');
  return { success: true };
}

function acaoSalvarPreferencias_(ss, sess, req) {
  var usuarios = lerTodosUsuariosInterno_(ss);
  var alvo = null;
  for (var i = 0; i < usuarios.length; i++) {
    if (usuarios[i].id === sess.id) {
      alvo = usuarios[i];
      break;
    }
  }
  if (!alvo) throw new Error('Usuário não encontrado.');
  var prefs = alvo.preferencias || {};
  var novas = req.preferencias || {};
  var keys = Object.keys(novas);
  for (var k = 0; k < keys.length; k++) {
    var chave = keys[k];
    if (chave === 'perfilSgrh') continue; // perfil só pode ser alterado por Admin
    prefs[chave] = novas[chave];
  }
  var sheetUsers = ss.getSheetByName('Usuarios');
  gravarCelulaTextoSeguro(sheetUsers, alvo.rowIndex, 13, JSON.stringify(prefs));
  return { success: true, preferencias: prefs };
}

function acaoAdminSalvarUsuario_(ss, adminSess, req) {
  var u = req.usuario || {};
  var nome = String(u.nome || '').trim();
  var matricula = normalizarMatricula_(u.matricula);
  if (nome.length < 2 || !matricula) {
    throw new Error('Nome e Matrícula são obrigatórios.');
  }
  var nivel = String(u.nivel || 'PADRAO').toUpperCase();
  if (nivel !== 'ADMIN' && nivel !== 'RH' && nivel !== 'PADRAO') nivel = 'PADRAO';

  var sheetUsers = garantirAbaComCabecalho_(ss, 'Usuarios', USUARIOS_HEADERS);
  var usuarios = lerTodosUsuariosInterno_(ss);
  var alvo = null;
  for (var i = 0; i < usuarios.length; i++) {
    if ((u.id && usuarios[i].id === u.id) || usuarios[i].matricula === matricula) {
      alvo = usuarios[i];
      break;
    }
  }

  var ativoStr = u.ativo ? 'SIM' : 'NAO';
  if (alvo) {
    var prefs = alvo.preferencias || {};
    if (u.preferencias && typeof u.preferencias === 'object') {
      if (u.preferencias.perfilSgrh) prefs.perfilSgrh = u.preferencias.perfilSgrh;
      if (u.preferencias.email !== undefined) prefs.email = u.preferencias.email;
    }
    var hashFinal = alvo.senhaHash;
    if (u.senhaProvisoria && String(u.senhaProvisoria).trim().length >= 4) {
      hashFinal = gerarHashSenha_(String(u.senhaProvisoria).trim());
      prefs.senhaProvisoria = true;
      prefs.solicitacaoResetSenha = false;
    }
    var rowUpdate = [
      alvo.id,
      nome.substring(0, 160),
      matricula,
      nivel,
      String(u.secretaria || '').trim().substring(0, 120),
      String(u.departamento || '').trim().substring(0, 120),
      String(u.cargo || '').trim().substring(0, 120),
      String(u.funcaoGratificada || '').trim().substring(0, 120),
      ativoStr,
      hashFinal,
      '0',
      '',
      JSON.stringify(prefs)
    ];
    gravarLinhaTextoSeguro_(sheetUsers, alvo.rowIndex, rowUpdate);
    registrarLog_(ss, adminSess.nome + ' (' + adminSess.matricula + ')', 'ADMIN_ATUALIZAR_USUARIO', matricula, 'Atualizado nível=' + nivel + ', ativo=' + ativoStr);
    alvo.nome = rowUpdate[1];
    alvo.matricula = matricula;
    alvo.nivel = nivel;
    alvo.secretaria = rowUpdate[4];
    alvo.departamento = rowUpdate[5];
    alvo.cargo = rowUpdate[6];
    alvo.funcaoGratificada = rowUpdate[7];
    alvo.ativo = u.ativo;
    alvo.senhaHash = hashFinal;
    alvo.falhasLogin = 0;
    alvo.bloqueadoAte = '';
    alvo.preferencias = prefs;
    return { success: true, user: sanitizarUsuarioSaida_(alvo) };
  }

  var senhaInit = String(u.senhaProvisoria || '').trim();
  if (senhaInit.length < 4) {
    throw new Error('Informe uma senha provisória (mínimo 4 caracteres) para o novo servidor.');
  }
  var novoId = 'usr_' + Date.now().toString(36) + '_' + gerarHexAleatorio_(6);
  var hashNovo = gerarHashSenha_(senhaInit);
  var prefsNovo = {
    perfilSgrh: (u.preferencias && u.preferencias.perfilSgrh) || (nivel === 'ADMIN' ? 'admin_rh' : nivel === 'RH' ? 'operador_concursos' : 'consulta_secretaria'),
    email: (u.preferencias && u.preferencias.email) || '',
    senhaProvisoria: true
  };
  var rowNovo = [
    novoId,
    nome.substring(0, 160),
    matricula,
    nivel,
    String(u.secretaria || '').trim().substring(0, 120),
    String(u.departamento || '').trim().substring(0, 120),
    String(u.cargo || '').trim().substring(0, 120),
    String(u.funcaoGratificada || '').trim().substring(0, 120),
    ativoStr,
    hashNovo,
    '0',
    '',
    JSON.stringify(prefsNovo)
  ];
  var nextRow = Math.max(2, sheetUsers.getLastRow() + 1);
  gravarLinhaTextoSeguro_(sheetUsers, nextRow, rowNovo);
  registrarLog_(ss, adminSess.nome + ' (' + adminSess.matricula + ')', 'ADMIN_CRIAR_USUARIO', matricula, 'Criado usuário ' + nome + ' (' + nivel + ')');
  return {
    success: true,
    user: sanitizarUsuarioSaida_({
      id: novoId, nome: rowNovo[1], matricula: matricula, nivel: nivel,
      secretaria: rowNovo[4], departamento: rowNovo[5], cargo: rowNovo[6],
      funcaoGratificada: rowNovo[7], ativo: u.ativo, senhaHash: hashNovo,
      falhasLogin: 0, bloqueadoAte: '', preferencias: prefsNovo
    })
  };
}

function acaoAdminRedefinirSenha_(ss, adminSess, req) {
  var userId = String(req.userId || '').trim();
  var novaSenha = String(req.novaSenhaProvisoria || '').trim();
  if (!userId || novaSenha.length < 4) {
    throw new Error('Informe o usuário e uma senha provisória com ao menos 4 caracteres.');
  }
  var usuarios = lerTodosUsuariosInterno_(ss);
  var alvo = null;
  for (var i = 0; i < usuarios.length; i++) {
    if (usuarios[i].id === userId) { alvo = usuarios[i]; break; }
  }
  if (!alvo) throw new Error('Usuário não encontrado.');

  var hash = gerarHashSenha_(novaSenha);
  var prefs = alvo.preferencias || {};
  prefs.senhaProvisoria = true;
  prefs.solicitacaoResetSenha = false;
  var sheetUsers = ss.getSheetByName('Usuarios');
  gravarCelulaTextoSeguro(sheetUsers, alvo.rowIndex, 10, hash);
  gravarCelulaTextoSeguro(sheetUsers, alvo.rowIndex, 11, '0');
  gravarCelulaTextoSeguro(sheetUsers, alvo.rowIndex, 12, '');
  gravarCelulaTextoSeguro(sheetUsers, alvo.rowIndex, 13, JSON.stringify(prefs));
  registrarLog_(ss, adminSess.nome + ' (' + adminSess.matricula + ')', 'ADMIN_RESET_SENHA', alvo.matricula, 'Senha provisória redefinida pelo Admin.');
  return { success: true };
}

function acaoAdminExcluirUsuario_(ss, adminSess, req) {
  var userId = String(req.userId || '').trim();
  if (!userId) throw new Error('ID do usuário obrigatório.');
  if (userId === adminSess.id) {
    throw new Error('Não é permitido excluir o próprio usuário administrador logado.');
  }
  var usuarios = lerTodosUsuariosInterno_(ss);
  var alvo = null;
  for (var i = 0; i < usuarios.length; i++) {
    if (usuarios[i].id === userId) { alvo = usuarios[i]; break; }
  }
  if (!alvo) throw new Error('Usuário não encontrado.');
  ss.getSheetByName('Usuarios').deleteRow(alvo.rowIndex);
  registrarLog_(ss, adminSess.nome + ' (' + adminSess.matricula + ')', 'ADMIN_EXCLUIR_USUARIO', alvo.matricula, 'Usuário removido: ' + alvo.nome);
  return { success: true };
}

// ============================================================================
// 7. MOTOR GENÉRICO DE LEITURA, UPSERT, LOTE E EXCLUSÃO EM ABAS DE NEGÓCIO
// ============================================================================

function lerColecaoInterna_(ss, nomeColecao, mapaPartes) {
  var def = COLECOES_SCHEMA[nomeColecao];
  if (!def) return [];
  var sheet = ss.getSheetByName(def.sheet);
  if (!sheet || sheet.getLastRow() < 2) return [];
  var jsonColIdx = def.headers.indexOf('DadosJSON');
  var lastCol = sheet.getLastColumn();
  if (lastCol <= jsonColIdx) return [];
  var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, Math.min(lastCol, def.headers.length)).getValues();
  var items = [];
  for (var i = 0; i < values.length; i++) {
    var id = limparPrefixoFormula_(values[i][0]).trim();
    if (!id) continue;
    var rawJson = remontarSeParticionado_(values[i][jsonColIdx], mapaPartes);
    if (rawJson) {
      try {
        var obj = JSON.parse(rawJson);
        obj.id = obj.id || id;
        items.push(obj);
      } catch (e) {
        items.push({ id: id });
      }
    }
  }
  return items;
}

function lerConfigSistema_(ss, mapaPartes) {
  var sheet = ss.getSheetByName('ConfigSistema');
  if (!sheet || sheet.getLastRow() < 2) return [];
  var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, CONFIG_HEADERS.length).getValues();
  var out = [];
  for (var i = 0; i < values.length; i++) {
    var chave = limparPrefixoFormula_(values[i][0]).trim();
    if (!chave) continue;
    var valRaw = remontarSeParticionado_(values[i][1], mapaPartes);
    try {
      var parsed = JSON.parse(valRaw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        parsed.id = parsed.id || chave;
        parsed.chave = parsed.chave || chave;
        out.push(parsed);
        continue;
      }
    } catch (e) {}
    out.push({
      id: chave,
      chave: chave,
      titulo: limparPrefixoFormula_(values[i][2]),
      textoConteudo: valRaw,
      updatedBy: limparPrefixoFormula_(values[i][3]),
      updatedAt: limparPrefixoFormula_(values[i][4])
    });
  }
  return out;
}

function upsertConfigSistema_(ss, sess, chave, record, merge) {
  var sheet = garantirAbaComCabecalho_(ss, 'ConfigSistema', CONFIG_HEADERS);
  var mapaPartes = carregarMapaPartes_(ss);
  var lastRow = sheet.getLastRow();
  var foundRow = -1;
  var existingObj = {};
  if (lastRow >= 2) {
    var values = sheet.getRange(2, 1, lastRow - 1, 2).getValues();
    for (var i = 0; i < values.length; i++) {
      if (limparPrefixoFormula_(values[i][0]).trim() === chave) {
        foundRow = i + 2;
        var prevRaw = remontarSeParticionado_(values[i][1], mapaPartes);
        try { existingObj = JSON.parse(prevRaw) || {}; } catch (e) { existingObj = {}; }
        break;
      }
    }
  }
  var nowIso = agoraIso_();
  var finalObj = merge ? mesclarObjetos_(existingObj, record) : mesclarObjetos_({}, record);
  finalObj.id = chave;
  finalObj.chave = chave;
  finalObj.updatedBy = finalObj.updatedBy || sess.id;
  finalObj.createdAt = finalObj.createdAt || existingObj.createdAt || nowIso;
  finalObj.updatedAt = nowIso;

  var jsonStr = empacotarComParticionamento_(ss, 'cfg_' + chave, JSON.stringify(finalObj));
  var rowArr = [
    chave,
    jsonStr,
    String(finalObj.titulo || chave),
    sess.nome + ' (' + sess.matricula + ')',
    agoraFormatado_()
  ];
  var targetRow = foundRow > 0 ? foundRow : Math.max(2, lastRow + 1);
  gravarLinhaTextoSeguro_(sheet, targetRow, rowArr);
}

function mesclarObjetos_(base, patch) {
  var out = {};
  var kBase = Object.keys(base || {});
  for (var i = 0; i < kBase.length; i++) {
    out[kBase[i]] = base[kBase[i]];
  }
  var kPatch = Object.keys(patch || {});
  for (var j = 0; j < kPatch.length; j++) {
    var k = kPatch[j];
    if (patch[k] === '__DELETE_FIELD__' || patch[k] === undefined) {
      delete out[k];
    } else {
      out[k] = patch[k];
    }
  }
  return out;
}

function acaoUpsertRegistro_(ss, sess, req) {
  var colecao = String(req.colecao || '');
  var id = String(req.id || '').trim();
  var record = req.record || {};
  var merge = req.merge !== false;
  if (!id) throw new Error('ID do registro obrigatório.');
  exigirPermissaoEscrita_(sess, colecao);

  if (colecao === 'configuracoes_rh') {
    upsertConfigSistema_(ss, sess, id, record, merge);
    return { success: true, id: id };
  }
  var def = COLECOES_SCHEMA[colecao];
  if (!def) throw new Error('Coleção inválida: ' + colecao);

  aplicarLoteEmAba_(ss, sess, colecao, [{ id: id, record: record, merge: merge }]);
  return { success: true, id: id };
}

function acaoBatchUpsert_(ss, sess, req) {
  var ops = Array.isArray(req.operations) ? req.operations : [];
  if (ops.length === 0) return { success: true, count: 0 };

  for (var v = 0; v < ops.length; v++) {
    if (ops[v] && ops[v].colecao) {
      exigirPermissaoEscrita_(sess, String(ops[v].colecao));
    }
  }

  var porColecao = {};
  for (var i = 0; i < ops.length; i++) {
    var op = ops[i];
    if (!op || !op.colecao || !op.id) continue;
    if (op.colecao === 'configuracoes_rh') {
      upsertConfigSistema_(ss, sess, String(op.id), op.record || {}, op.merge !== false);
      continue;
    }
    if (!porColecao[op.colecao]) porColecao[op.colecao] = [];
    porColecao[op.colecao].push({
      id: String(op.id),
      record: op.record || {},
      merge: op.merge !== false
    });
  }

  var nomes = Object.keys(porColecao);
  for (var j = 0; j < nomes.length; j++) {
    aplicarLoteEmAba_(ss, sess, nomes[j], porColecao[nomes[j]]);
  }
  return { success: true, count: ops.length };
}

function aplicarLoteEmAba_(ss, sess, colecao, itens) {
  var def = COLECOES_SCHEMA[colecao];
  if (!def || !itens || itens.length === 0) return;

  var sheet = garantirAbaComCabecalho_(ss, def.sheet, def.headers);
  var jsonColIdx = def.headers.indexOf('DadosJSON');
  var lastRow = sheet.getLastRow();
  var mapaPartes = carregarMapaPartes_(ss);
  var indexById = {};
  var existingObjs = {};

  if (lastRow >= 2) {
    var curValues = sheet.getRange(2, 1, lastRow - 1, def.headers.length).getValues();
    for (var r = 0; r < curValues.length; r++) {
      var rid = limparPrefixoFormula_(curValues[r][0]).trim();
      if (rid) {
        indexById[rid] = r + 2;
        var jRaw = remontarSeParticionado_(curValues[r][jsonColIdx], mapaPartes);
        if (jRaw) {
          try { existingObjs[rid] = JSON.parse(jRaw) || {}; } catch (e) { existingObjs[rid] = {}; }
        }
      }
    }
  }

  var nowIso = agoraIso_();
  var nowBr = agoraFormatado_();
  var novasLinhas = [];

  for (var i = 0; i < itens.length; i++) {
    var it = itens[i];
    var prev = existingObjs[it.id] || {};
    var finalObj = it.merge ? mesclarObjetos_(prev, it.record) : mesclarObjetos_({}, it.record);
    finalObj.id = it.id;
    finalObj.createdBy = finalObj.createdBy || prev.createdBy || sess.id;
    finalObj.createdAt = finalObj.createdAt || prev.createdAt || nowIso;
    finalObj.updatedAt = nowIso;

    var rowArr = def.project(it.id, finalObj, nowBr);
    rowArr[jsonColIdx] = empacotarComParticionamento_(ss, colecao + '_' + it.id, JSON.stringify(finalObj));

    var existingRow = indexById[it.id];
    if (existingRow) {
      gravarLinhaTextoSeguro_(sheet, existingRow, rowArr);
      existingObjs[it.id] = finalObj;
    } else {
      novasLinhas.push(rowArr);
      existingObjs[it.id] = finalObj;
      indexById[it.id] = Math.max(2, lastRow + 1) + novasLinhas.length - 1;
    }
  }

  if (novasLinhas.length > 0) {
    var startRow = Math.max(2, sheet.getLastRow() + 1);
    gravarMatrizTextoSeguro_(sheet, startRow, novasLinhas);
  }
}

function acaoDeleteRegistro_(ss, sess, req) {
  return acaoBatchDelete_(ss, sess, { colecao: req.colecao, ids: [req.id] });
}

function acaoBatchDelete_(ss, sess, req) {
  var colecao = String(req.colecao || '');
  var ids = Array.isArray(req.ids) ? req.ids : [];
  var def = COLECOES_SCHEMA[colecao];
  if (!def) throw new Error('Coleção inválida para exclusão: ' + colecao);
  exigirPermissaoEscrita_(sess, colecao);

  var sheet = ss.getSheetByName(def.sheet);
  if (!sheet || sheet.getLastRow() < 2) return { success: true, deleted: 0 };

  var idSet = {};
  for (var i = 0; i < ids.length; i++) {
    if (ids[i]) idSet[String(ids[i])] = true;
  }

  var lastRow = sheet.getLastRow();
  var values = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  var sheetPartes = ss.getSheetByName('Documento_Partes');
  var deleted = 0;

  for (var r = values.length - 1; r >= 0; r--) {
    var rid = limparPrefixoFormula_(values[r][0]).trim();
    if (idSet[rid]) {
      sheet.deleteRow(r + 2);
      if (sheetPartes) {
        removerPartesDaChave_(sheetPartes, colecao + '_' + rid);
      }
      deleted++;
    }
  }
  return { success: true, deleted: deleted };
}

function acaoIncrementField_(ss, sess, req) {
  var colecao = String(req.colecao || '');
  var id = String(req.id || '').trim();
  var field = String(req.field || '').trim();
  var delta = Number(req.delta || 0);
  var def = COLECOES_SCHEMA[colecao];
  if (!def || !id || !field) throw new Error('Parâmetros inválidos para incremento.');
  exigirPermissaoEscrita_(sess, colecao);

  var mapa = carregarMapaPartes_(ss);
  var items = lerColecaoInterna_(ss, colecao, mapa);
  var alvo = null;
  for (var i = 0; i < items.length; i++) {
    if (items[i].id === id) { alvo = items[i]; break; }
  }
  if (!alvo) throw new Error('Registro não encontrado para incremento.');
  alvo[field] = Math.max(0, Number(alvo[field] || 0) + delta);
  aplicarLoteEmAba_(ss, sess, colecao, [{ id: id, record: alvo, merge: true }]);
  return { success: true, value: alvo[field] };
}

// ============================================================================
// 8. TRILHA DE AUDITORIA (LOGS)
// ============================================================================

function registrarLog_(ss, usuario, acao, referencia, detalhes) {
  try {
    var sheet = garantirAbaComCabecalho_(ss, 'Logs', LOGS_HEADERS);
    var nextRow = Math.max(2, sheet.getLastRow() + 1);
    gravarLinhaTextoSeguro_(sheet, nextRow, [
      agoraFormatado_(),
      String(usuario || 'SYSTEM').substring(0, 140),
      String(acao || '').substring(0, 60),
      String(referencia || '').substring(0, 120),
      String(detalhes || '').substring(0, 500)
    ]);
  } catch (e) {}
}

function lerLogs_(ss, maxRows) {
  var sheet = ss.getSheetByName('Logs');
  if (!sheet || sheet.getLastRow() < 2) return [];
  var lastRow = sheet.getLastRow();
  var count = Math.min(lastRow - 1, maxRows || 120);
  var startRow = lastRow - count + 1;
  var values = sheet.getRange(startRow, 1, count, LOGS_HEADERS.length).getValues();
  var out = [];
  for (var i = values.length - 1; i >= 0; i--) {
    out.push({
      id: 'log_' + (startRow + i),
      dataHora: limparPrefixoFormula_(values[i][0]),
      usuario: limparPrefixoFormula_(values[i][1]),
      acao: limparPrefixoFormula_(values[i][2]),
      referencia: limparPrefixoFormula_(values[i][3]),
      detalhes: limparPrefixoFormula_(values[i][4])
    });
  }
  return out;
}

// ============================================================================
// 9. GOOGLE DRIVE DOSSIÊS (COMPATÍVEL COM SGEP E DOCS PMRC)
// ============================================================================

function extrairIdPastaDrive_(input) {
  var s = String(input || '').trim();
  if (!s) return '';
  var m = s.match(/folders\\/([a-zA-Z0-9_-]{10,})/);
  if (m) return m[1];
  var m2 = s.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (m2) return m2[1];
  if (/^[a-zA-Z0-9_-]{10,}$/.test(s)) return s;
  return '';
}

function acaoSalvarConfigDriveDossies_(ss, adminSess, req) {
  var folderId = extrairIdPastaDrive_(req.folderId);
  if (!folderId) {
    throw new Error('Link ou ID da pasta do Google Drive inválido.');
  }
  var folder = DriveApp.getFolderById(folderId);
  PropertiesService.getScriptProperties().setProperty(SCRIPT_PROP_DRIVE_FOLDER, folderId);
  registrarLog_(ss, adminSess.nome + ' (' + adminSess.matricula + ')', 'CONFIG_DRIVE_DOSSIES', folderId, 'Pasta de dossiês vinculada: ' + folder.getName());
  return {
    success: true,
    folderId: folderId,
    folderName: folder.getName(),
    folderUrl: folder.getUrl()
  };
}

function obterOuCriarSubpastaServidor_(serverName, serverMatricula, criarSeAusente) {
  var rootId = PropertiesService.getScriptProperties().getProperty(SCRIPT_PROP_DRIVE_FOLDER);
  if (!rootId) {
    throw new Error('Pasta raiz de Dossiês no Google Drive (SERVER_DOSSIERS_FOLDER_ID) ainda não foi configurada pelo Administrador.');
  }
  var root = DriveApp.getFolderById(rootId);
  var nomeLimpo = String(serverName || 'Servidor').trim().replace(/[\\\\/:*?"<>|]/g, ' ').replace(/\\s+/g, ' ');
  var matLimpa = String(serverMatricula || 'SEM_MATRICULA').trim().replace(/[\\\\/:*?"<>|]/g, '');
  var nomeSubpasta = nomeLimpo + ' - ' + matLimpa;

  var it = root.getFoldersByName(nomeSubpasta);
  if (it.hasNext()) {
    return it.next();
  }
  if (!criarSeAusente) return null;
  return root.createFolder(nomeSubpasta);
}

function acaoArquivarPdfDrive_(ss, sess, req) {
  var serverName = String(req.serverName || '').trim();
  var serverMatricula = String(req.serverMatricula || '').trim();
  var fileName = String(req.fileName || 'documento_sgrh.pdf').trim();
  var pdfBase64 = String(req.pdfBase64 || '').trim();
  if (!serverName || !pdfBase64) {
    throw new Error('Informe serverName e pdfBase64 para arquivar no Google Drive.');
  }

  var pastaServidor = obterOuCriarSubpastaServidor_(serverName, serverMatricula, true);
  var bytes = Utilities.base64Decode(pdfBase64);
  var pdfName = fileName.toLowerCase().endsWith('.pdf') ? fileName : (fileName + '.pdf');
  var pdfBlob = Utilities.newBlob(bytes, 'application/pdf', pdfName);
  var zipName = pdfName.replace(/\\.pdf$/i, '') + '.zip';
  var zipBlob = Utilities.zip([pdfBlob], zipName);
  var arquivo = pastaServidor.createFile(zipBlob);

  registrarLog_(
    ss,
    sess.nome + ' (' + sess.matricula + ')',
    'ARQUIVAR_DRIVE_ZIP',
    serverMatricula || serverName,
    'Arquivado ' + zipName + ' na pasta "' + pastaServidor.getName() + '"'
  );

  return {
    success: true,
    zipName: zipName,
    fileUrl: arquivo.getUrl(),
    folderUrl: pastaServidor.getUrl()
  };
}

function acaoListarPdfsDrive_(req) {
  var pasta = obterOuCriarSubpastaServidor_(req.serverName, req.serverMatricula, false);
  if (!pasta) {
    return { success: true, folderUrl: '', files: [] };
  }
  var it = pasta.getFiles();
  var files = [];
  while (it.hasNext()) {
    var f = it.next();
    files.push({
      id: f.getId(),
      name: f.getName(),
      url: f.getUrl(),
      updatedAt: Utilities.formatDate(f.getLastUpdated(), TIMEZONE_SGRH, 'dd/MM/yyyy HH:mm'),
      sizeBytes: f.getSize()
    });
  }
  files.sort(function (a, b) { return b.updatedAt.localeCompare(a.updatedAt); });
  return {
    success: true,
    folderUrl: pasta.getUrl(),
    files: files
  };
}

// ============================================================================
// 10. PASTA DE FOTOS DE CANDIDATOS/SERVIDORES NO GOOGLE DRIVE (VIA DRIVEAPP)
// Permite que todos os servidores do RH vejam as fotos sem login Google individual.
// ============================================================================

var IMAGE_EXTS_SGRH_ = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  jfif: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp'
};

function obterPhotosRootFolderId_(overrideInput) {
  var custom = extrairIdPastaDrive_(overrideInput);
  if (custom) return custom;
  var saved = PropertiesService.getScriptProperties().getProperty(SCRIPT_PROP_PHOTOS_FOLDER);
  if (saved) return saved;
  return DEFAULT_PHOTOS_FOLDER_ID;
}

function obterExtensaoArquivo_(nome) {
  var s = String(nome || '').trim();
  var idx = s.lastIndexOf('.');
  if (idx <= 0) return '';
  return s.substring(idx + 1).toLowerCase();
}

function inferirMimeImagem_(file) {
  var mime = String(file.getMimeType() || '').toLowerCase();
  if (mime.indexOf('image/') === 0) return mime;
  var ext = obterExtensaoArquivo_(file.getName());
  return IMAGE_EXTS_SGRH_[ext] || '';
}

function ehImagemDrive_(file) {
  return Boolean(inferirMimeImagem_(file));
}

function listarArvorePastaFotos_(rootId, ignorarCache) {
  var cacheKey = 'sgrh_photo_tree_v2_' + rootId;
  var cache = CacheService.getScriptCache();
  if (!ignorarCache) {
    var cached = cache.get(cacheKey);
    if (cached) {
      try { return JSON.parse(cached); } catch (e) {}
    }
  }
  var root = DriveApp.getFolderById(rootId);
  var searchIds = [rootId];
  var visitadas = {};
  visitadas[rootId] = true;

  // Nível 1 e Nível 2 de subpastas (até 25 pastas no total)
  var nivel1 = [];
  var subIt = root.getFolders();
  while (subIt.hasNext() && searchIds.length < 25) {
    var sub = subIt.next();
    var sid = sub.getId();
    if (!sub.isTrashed() && !visitadas[sid]) {
      visitadas[sid] = true;
      searchIds.push(sid);
      nivel1.push(sub);
    }
  }
  for (var i = 0; i < nivel1.length && searchIds.length < 25; i++) {
    var sub2It = nivel1[i].getFolders();
    while (sub2It.hasNext() && searchIds.length < 25) {
      var sub2 = sub2It.next();
      var sid2 = sub2.getId();
      if (!sub2.isTrashed() && !visitadas[sid2]) {
        visitadas[sid2] = true;
        searchIds.push(sid2);
      }
    }
  }

  // Coleta até 3 nomes de imagens de amostra para diagnóstico rápido
  var amostra = [];
  try {
    var fIt = root.getFiles();
    while (fIt.hasNext() && amostra.length < 3) {
      var f = fIt.next();
      if (!f.isTrashed() && ehImagemDrive_(f)) {
        amostra.push(f.getName());
      }
    }
    if (amostra.length === 0 && nivel1.length > 0) {
      var fIt2 = nivel1[0].getFiles();
      while (fIt2.hasNext() && amostra.length < 3) {
        var f2 = fIt2.next();
        if (!f2.isTrashed() && ehImagemDrive_(f2)) {
          amostra.push(f2.getName());
        }
      }
    }
  } catch (e) {}

  var info = {
    folderId: rootId,
    folderName: root.getName(),
    folderUrl: root.getUrl(),
    searchFolderIds: searchIds,
    subpastasEncontradas: Math.max(0, searchIds.length - 1),
    amostraArquivos: amostra
  };
  try {
    cache.put(cacheKey, JSON.stringify(info), 600); // 10 minutos
  } catch (e) {}
  return info;
}

/**
 * Função auxiliar para rodar 1 vez diretamente no Editor do Apps Script (botão Executar)
 * para conceder permissão ao Google Drive (DriveApp) e testar a pasta de fotos.
 */
function testarPastaFotosDrive() {
  var rootId = obterPhotosRootFolderId_('');
  var info = listarArvorePastaFotos_(rootId, true);
  Logger.log('Pasta de fotos OK: ' + info.folderName + ' (' + info.folderId + ')');
  Logger.log('Subpastas encontradas: ' + info.subpastasEncontradas);
  Logger.log('Amostra de imagens: ' + JSON.stringify(info.amostraArquivos));
  return info;
}

function acaoSalvarConfigDriveFotos_(ss, adminSess, req) {
  var folderId = extrairIdPastaDrive_(req.folderId);
  if (!folderId) {
    throw new Error('Link ou ID da pasta de fotos do Google Drive inválido.');
  }
  var info = listarArvorePastaFotos_(folderId, true);
  PropertiesService.getScriptProperties().setProperty(SCRIPT_PROP_PHOTOS_FOLDER, folderId);
  registrarLog_(
    ss,
    adminSess.nome + ' (' + adminSess.matricula + ')',
    'CONFIG_DRIVE_FOTOS',
    folderId,
    'Pasta de fotos vinculada: ' + info.folderName + ' (+' + info.subpastasEncontradas + ' subpastas)'
  );
  return {
    success: true,
    folderId: info.folderId,
    folderName: info.folderName,
    folderUrl: info.folderUrl,
    subpastasEncontradas: info.subpastasEncontradas,
    amostraArquivos: info.amostraArquivos || []
  };
}

function acaoVerificarPastaFotosDrive_(req) {
  var rootId = obterPhotosRootFolderId_(req.folderId);
  var info = listarArvorePastaFotos_(rootId, Boolean(req.forceRefresh));
  return {
    success: true,
    folderId: info.folderId,
    folderName: info.folderName,
    folderUrl: info.folderUrl,
    subpastasEncontradas: info.subpastasEncontradas,
    amostraArquivos: info.amostraArquivos || []
  };
}

function escaparQueryDrive_(str) {
  return String(str || '').replace(/\\\\/g, '\\\\\\\\').replace(/'/g, "\\\\'");
}

function removerExtensaoFoto_(nomeArquivo) {
  var s = String(nomeArquivo || '');
  var idx = s.lastIndexOf('.');
  return idx > 0 ? s.substring(0, idx) : s;
}

function normalizarTokenFoto_(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\\u0300-\\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function classificarArquivoFoto_(nomeArquivo) {
  var stemNorm = normalizarTokenFoto_(removerExtensaoFoto_(nomeArquivo));
  if (
    /(?:^|_)(doc_?v|docv|rg_?v|verso|traseira|costas|back)(?:_|$)/.test(stemNorm) ||
    stemNorm.indexOf('doc_verso') !== -1 ||
    stemNorm.indexOf('foto_doc_v') !== -1 ||
    /(?:_|[0-9])v$/.test(stemNorm)
  ) {
    return 'docVerso';
  }
  if (
    /(?:^|_)(doc_?f|docf|rg_?f|frente|front)(?:_|$)/.test(stemNorm) ||
    stemNorm.indexOf('doc_frente') !== -1 ||
    stemNorm.indexOf('foto_doc_f') !== -1 ||
    /(?:_|[0-9])f$/.test(stemNorm)
  ) {
    return 'docFrente';
  }
  return 'retrato';
}

function serializarFotoDrive_(file) {
  return {
    id: file.getId(),
    key: file.getId(),
    fileName: file.getName(),
    mimeType: inferirMimeImagem_(file) || 'image/jpeg',
    size: String(file.getSize() || 0),
    webViewLink: file.getUrl()
  };
}

function executarBuscaDriveFotos_(parentFilter, termClauses, limite) {
  if (!termClauses || termClauses.length === 0) return [];
  var unique = [];
  var seen = {};
  for (var i = 0; i < termClauses.length; i++) {
    if (!seen[termClauses[i]]) {
      seen[termClauses[i]] = true;
      unique.push(termClauses[i]);
    }
  }
  // IMPORTANTE: DriveApp.searchFiles usa sintaxe Drive v2 — mimeType NÃO aceita "contains", apenas "!=" ou "="
  var driveQ =
    parentFilter +
    " and trashed = false and mimeType != 'application/vnd.google-apps.folder' and (" +
    unique.join(' or ') +
    ')';
  var it = DriveApp.searchFiles(driveQ);
  var out = [];
  var max = limite || 12;
  while (it.hasNext() && out.length < max) {
    var f = it.next();
    if (!f.isTrashed() && ehImagemDrive_(f)) {
      out.push(f);
    }
  }
  return out;
}

function acaoBuscarFotosCandidatosDrive_(req) {
  var rootId = obterPhotosRootFolderId_(req.folderId);
  var info = listarArvorePastaFotos_(rootId, false);
  var folderIds = info.searchFolderIds || [rootId];
  var queries = Array.isArray(req.queries) ? req.queries.slice(0, 10) : [];
  var incluirRetratoBase64 = Boolean(req.incluirRetratoBase64);
  var results = {};

  if (queries.length === 0) {
    return { success: true, folderId: info.folderId, results: results };
  }

  var parentClauses = [];
  for (var p = 0; p < folderIds.length; p++) {
    parentClauses.push("'" + escaparQueryDrive_(folderIds[p]) + "' in parents");
  }
  var parentFilter = parentClauses.length === 1 ? parentClauses[0] : '(' + parentClauses.join(' or ') + ')';

  var inlineBytesBudget = 3200000; // até ~3,2 MB de retratos embutidos por lote para resposta rápida

  for (var i = 0; i < queries.length; i++) {
    var q = queries[i] || {};
    var key = String(q.key || '');
    if (!key) continue;

    var tokens = Array.isArray(q.tokens) ? q.tokens.filter(Boolean).slice(0, 6) : [];
    var exactNames = Array.isArray(q.exactNames) ? q.exactNames.filter(Boolean).slice(0, 4) : [];
    var nomeTokens = Array.isArray(q.nomeTokens) ? q.nomeTokens.filter(Boolean).slice(0, 3) : [];
    var completo = Boolean(q.completo);

    var termClauses = [];
    for (var e = 0; e < exactNames.length; e++) {
      var ex = String(exactNames[e]).trim();
      if (!ex) continue;
      termClauses.push("title = '" + escaparQueryDrive_(ex) + "'");
      var stemEx = removerExtensaoFoto_(ex).trim();
      if (stemEx.length >= 3) {
        termClauses.push("title contains '" + escaparQueryDrive_(stemEx) + "'");
      }
    }
    for (var t = 0; t < tokens.length; t++) {
      var tk = String(tokens[t]).trim();
      if (tk.length >= 3) {
        termClauses.push("title contains '" + escaparQueryDrive_(tk) + "'");
      }
    }

    var encontrados = executarBuscaDriveFotos_(parentFilter, termClauses, 12);

    // Fallback por nome quando solicitado em ficha detalhada (completo = true) OU quando não havia chaves numéricas/arquivo
    if (encontrados.length === 0 && (completo || termClauses.length === 0) && nomeTokens.length >= 2) {
      var nameAnd = [];
      for (var n = 0; n < Math.min(nomeTokens.length, 2); n++) {
        nameAnd.push("title contains '" + escaparQueryDrive_(nomeTokens[n]) + "'");
      }
      encontrados = executarBuscaDriveFotos_(parentFilter, ['(' + nameAnd.join(' and ') + ')'], 8);
    }

    var resItem = { completo: completo };
    var retratoFileObj = null;

    for (var fIdx = 0; fIdx < encontrados.length; fIdx++) {
      var fObj = encontrados[fIdx];
      var fNameLower = String(fObj.getName() || '').toLowerCase();
      var fStemNorm = normalizarTokenFoto_(removerExtensaoFoto_(fObj.getName()));
      var itemSer = serializarFotoDrive_(fObj);

      if (
        q.fotoDocVersoName &&
        (fNameLower === String(q.fotoDocVersoName).toLowerCase() ||
          fStemNorm === normalizarTokenFoto_(removerExtensaoFoto_(q.fotoDocVersoName)))
      ) {
        resItem.docVerso = itemSer;
        continue;
      }
      if (
        q.fotoDocFrenteName &&
        (fNameLower === String(q.fotoDocFrenteName).toLowerCase() ||
          fStemNorm === normalizarTokenFoto_(removerExtensaoFoto_(q.fotoDocFrenteName)))
      ) {
        resItem.docFrente = itemSer;
        continue;
      }
      if (
        q.fotoArquivoName &&
        (fNameLower === String(q.fotoArquivoName).toLowerCase() ||
          fStemNorm === normalizarTokenFoto_(removerExtensaoFoto_(q.fotoArquivoName)))
      ) {
        resItem.retrato = itemSer;
        retratoFileObj = fObj;
        continue;
      }

      var tipo = classificarArquivoFoto_(fObj.getName());
      if (tipo === 'docVerso' && !resItem.docVerso) {
        resItem.docVerso = itemSer;
      } else if (tipo === 'docFrente' && !resItem.docFrente) {
        resItem.docFrente = itemSer;
      } else if (!resItem.retrato) {
        resItem.retrato = itemSer;
        retratoFileObj = fObj;
      }
    }

    // Retorna o retrato já em Base64 na mesma resposta (evita 6 chamadas extras ao Apps Script)
    if (incluirRetratoBase64 && retratoFileObj && inlineBytesBudget > 0) {
      try {
        var sz = retratoFileObj.getSize() || 0;
        if (sz > 0 && sz <= 1500000 && sz <= inlineBytesBudget) {
          var mimeInline = inferirMimeImagem_(retratoFileObj) || 'image/jpeg';
          var b64Inline = Utilities.base64Encode(retratoFileObj.getBlob().getBytes());
          resItem.retratoDataUrl = 'data:' + mimeInline + ';base64,' + b64Inline;
          inlineBytesBudget -= sz;
        }
      } catch (e) {}
    }

    results[key] = resItem;
  }

  return {
    success: true,
    folderId: info.folderId,
    results: results
  };
}

function acaoBaixarFotoDriveBase64_(req) {
  var fileId = String(req.fileId || '').trim();
  if (!fileId || !/^[a-zA-Z0-9_-]{10,}$/.test(fileId)) {
    throw new Error('ID de arquivo de foto inválido.');
  }
  var rootId = obterPhotosRootFolderId_(req.folderId);
  var info = listarArvorePastaFotos_(rootId, false);
  var allowedParents = {};
  for (var i = 0; i < info.searchFolderIds.length; i++) {
    allowedParents[info.searchFolderIds[i]] = true;
  }

  var file = DriveApp.getFileById(fileId);
  if (file.isTrashed()) {
    throw new Error('Arquivo de foto não está disponível.');
  }

  // Validação de escopo: garante que o arquivo pertence à pasta de fotos autorizada ou subpasta (nível 1/2)
  var autorizado = false;
  var pIt = file.getParents();
  while (pIt.hasNext()) {
    var parent = pIt.next();
    if (allowedParents[parent.getId()]) {
      autorizado = true;
      break;
    }
  }
  if (!autorizado) {
    throw new Error('Arquivo fora da pasta de fotos autorizada do SGRH.');
  }

  var mime = inferirMimeImagem_(file);
  if (!mime) {
    throw new Error('O arquivo solicitado não é uma imagem válida.');
  }
  if (file.getSize() > 6 * 1024 * 1024) {
    throw new Error('Imagem acima de 6 MB.');
  }

  var blob = file.getBlob();
  var b64 = Utilities.base64Encode(blob.getBytes());
  return {
    success: true,
    mimeType: mime,
    dataUrl: 'data:' + mime + ';base64,' + b64
  };
}

function sanitizarNomeArquivoFotoDrive_(nomeBruto, mimeType) {
  var limpo = String(nomeBruto || '')
    .replace(/[\\\\/:*?"<>|]/g, '_')
    .replace(/\\s+/g, ' ')
    .trim();
  if (!limpo) {
    limpo = 'foto_' + Date.now();
  }
  var extAtual = obterExtensaoArquivo_(limpo);
  if (!extAtual || !IMAGE_EXTS_SGRH_[extAtual]) {
    var extPadrao = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
    limpo = limpo.replace(/\\.+$/, '') + '.' + extPadrao;
  }
  return limpo.substring(0, 140);
}

function acaoEnviarFotoDrive_(ss, sess, req) {
  var imageBase64 = String(req.imageBase64 || '').trim();
  if (!imageBase64) {
    throw new Error('Imagem em Base64 não informada para envio ao Google Drive.');
  }
  var mimeType = String(req.mimeType || 'image/jpeg').toLowerCase().trim();
  if (
    mimeType !== 'image/jpeg' &&
    mimeType !== 'image/png' &&
    mimeType !== 'image/webp' &&
    mimeType !== 'image/gif'
  ) {
    throw new Error('Formato de imagem não suportado. Utilize JPG, PNG, WEBP ou GIF.');
  }
  var bytes = Utilities.base64Decode(imageBase64);
  if (!bytes || bytes.length === 0) {
    throw new Error('Conteúdo de imagem inválido.');
  }
  if (bytes.length > 5 * 1024 * 1024) {
    throw new Error('A imagem excede o limite de 5 MB para envio ao Google Drive.');
  }

  var rootId = obterPhotosRootFolderId_(req.folderId);
  var info = listarArvorePastaFotos_(rootId, false);
  var allowedParents = {};
  for (var i = 0; i < info.searchFolderIds.length; i++) {
    allowedParents[info.searchFolderIds[i]] = true;
  }

  var destinoFolder = DriveApp.getFolderById(rootId);
  var replaceFileId = String(req.replaceFileId || '').trim();
  var oldFileObj = null;

  if (replaceFileId && /^[a-zA-Z0-9_-]{10,}$/.test(replaceFileId)) {
    try {
      var candidatoOld = DriveApp.getFileById(replaceFileId);
      if (!candidatoOld.isTrashed()) {
        var pIt = candidatoOld.getParents();
        while (pIt.hasNext()) {
          var parent = pIt.next();
          if (allowedParents[parent.getId()]) {
            destinoFolder = parent;
            oldFileObj = candidatoOld;
            break;
          }
        }
      }
    } catch (e) {}
  }

  var fileName = sanitizarNomeArquivoFotoDrive_(req.fileName, mimeType);
  var blob = Utilities.newBlob(bytes, mimeType, fileName);
  var novoArquivo = destinoFolder.createFile(blob);

  var replacedFileId = '';
  if (oldFileObj && oldFileObj.getId() !== novoArquivo.getId()) {
    try {
      oldFileObj.setTrashed(true);
      replacedFileId = oldFileObj.getId();
    } catch (e) {}
  }

  try {
    CacheService.getScriptCache().remove('sgrh_photo_tree_v2_' + rootId);
  } catch (e) {}

  registrarLog_(
    ss,
    sess.nome + ' (' + sess.matricula + ')',
    replacedFileId ? 'SUBSTITUIR_FOTO_DRIVE' : 'ENVIAR_FOTO_DRIVE',
    String(req.referencia || fileName).substring(0, 120),
    'Foto "' + fileName + '" gravada na pasta "' + destinoFolder.getName() + '"' +
      (replacedFileId ? ' (anterior enviada à lixeira)' : '')
  );

  return {
    success: true,
    file: serializarFotoDrive_(novoArquivo),
    dataUrl: 'data:' + mimeType + ';base64,' + imageBase64,
    folderName: destinoFolder.getName(),
    replacedFileId: replacedFileId
  };
}

function acaoExcluirFotoDrive_(ss, sess, req) {
  var fileId = String(req.fileId || '').trim();
  if (!fileId || !/^[a-zA-Z0-9_-]{10,}$/.test(fileId)) {
    throw new Error('ID de arquivo de foto inválido para exclusão.');
  }
  var rootId = obterPhotosRootFolderId_(req.folderId);
  var info = listarArvorePastaFotos_(rootId, false);
  var allowedParents = {};
  for (var i = 0; i < info.searchFolderIds.length; i++) {
    allowedParents[info.searchFolderIds[i]] = true;
  }

  var file = DriveApp.getFileById(fileId);
  var autorizado = false;
  var pIt = file.getParents();
  while (pIt.hasNext()) {
    var parent = pIt.next();
    if (allowedParents[parent.getId()]) {
      autorizado = true;
      break;
    }
  }
  if (!autorizado) {
    throw new Error('Arquivo fora da pasta de fotos autorizada do SGRH.');
  }

  var nomeArquivo = file.getName();
  if (!file.isTrashed()) {
    file.setTrashed(true);
  }

  try {
    CacheService.getScriptCache().remove('sgrh_photo_tree_v2_' + rootId);
  } catch (e) {}

  registrarLog_(
    ss,
    sess.nome + ' (' + sess.matricula + ')',
    'EXCLUIR_FOTO_DRIVE',
    String(req.referencia || nomeArquivo).substring(0, 120),
    'Foto "' + nomeArquivo + '" movida para a Lixeira do Google Drive.'
  );

  return {
    success: true,
    deletedFileId: fileId,
    fileName: nomeArquivo
  };
}
`;

/**
 * Macro VBA Completo para Microsoft Access 2010 (Sistema do RH_be.accdb)
 * Compatível com 100% das tabelas mapeadas em 01_Tabelas:
 *   01_Candidatos_Completo.xlsx         (BaseConcurso + CaminhoFotos + Documentos + TextoDocAdmissao)
 *   02_Processos_Secretarias_Completo.xlsx (Solicitacoes + DetalhesSolicitacao)
 *   03_Cargos_Vagas.xlsx                (TabelaCargosVagas)
 *   04_Apenados_Servico_Comunitario.xlsx (Apenados — Serviço Comunitário completo)
 *   05_Apenados_Documentos.xlsx         (Documentos1 cruzado com Apenados)
 *   06_Estagiarios_Completo.xlsx        (Estagiarios com fotoEstagiario e CIEE)
 */
export const SGRH_ACCESS_2010_VBA_EXTRATOR = `Option Compare Database
Option Explicit

' =============================================================================
' EXTRATOR COMPLETO ACCESS 2010 -> SGRH-PMRC  (v3.1 CORRIGIDA)
' CONCURSOS + FOTOS + SERVICO COMUNITARIO + ESTAGIARIOS
' Prefeitura Municipal de Rio Claro - RJ | Departamento de Recursos Humanos
'
' COMO USAR:
'   1. Alt + F11 -> Inserir -> Modulo (ou Arquivo -> Importar arquivo... com o .bas)
'   2. Cursor dentro de ExportarTudoParaSGRH e F5
'   3. Arquivos em: Area de Trabalho\\SGRH_Exportacao_Access\\
'
' CORRECOES DA v3.0:
'   - "For Each" com variavel String (erro de compilacao) -> corrigido
'   - Pasta Desktop fixa (quebra com OneDrive) -> usa a Area de Trabalho real
'   - Codigo sem acentos: campos/tabelas com acento sao achados automaticamente
'   - SQL com nomes fixos (erro 3061) e "On Error GoTo Fim" que escondia falhas
'     -> leitura segura; tabela ausente gera AVISO no final
'   - Sub vazia com acento no nome removida
'   - Erro mostra a etapa exata; Excel e planilha sempre fechados em caso de erro
' =============================================================================

Private mEtapa As String
Private mAvisos As String

Public Sub ExportarTudoParaSGRH()
    Dim db As DAO.Database
    Dim xlApp As Object
    Dim pasta As String
    Dim inicio As Double
    Dim n1 As Long, n2 As Long, n3 As Long, n4 As Long, n5 As Long, n6 As Long

    On Error GoTo TrataErro
    inicio = Timer
    mAvisos = ""
    DoCmd.Hourglass True
    Set db = CurrentDb

    mEtapa = "Preparando pasta de saida"
    pasta = PastaDesktop() & "\\SGRH_Exportacao_Access"
    GarantirPasta pasta

    mEtapa = "Abrindo o Excel (precisa estar instalado)"
    Set xlApp = CreateObject("Excel.Application")
    xlApp.Visible = False
    xlApp.DisplayAlerts = False
    xlApp.ScreenUpdating = False

    n1 = ExportarCandidatos(db, xlApp, pasta & "\\01_Candidatos_Completo.xlsx")
    n2 = ExportarProcessos(db, xlApp, pasta & "\\02_Processos_Secretarias_Completo.xlsx")
    n3 = ExportarCargosVagas(db, xlApp, pasta & "\\03_Cargos_Vagas.xlsx")
    n4 = ExportarApenados(db, xlApp, pasta & "\\04_Apenados_Servico_Comunitario.xlsx")
    n5 = ExportarDocumentosApenados(db, xlApp, pasta & "\\05_Apenados_Documentos.xlsx")
    n6 = ExportarEstagiarios(db, xlApp, pasta & "\\06_Estagiarios_Completo.xlsx")

    xlApp.Quit
    Set xlApp = Nothing
    DoCmd.Hourglass False

    MsgBox "Exportacao concluida em " & Format$(Timer - inicio, "0.0") & " segundos." & vbCrLf & vbCrLf & _
           "Pasta: " & pasta & vbCrLf & vbCrLf & _
           "01_Candidatos_Completo.xlsx: " & n1 & " linhas" & vbCrLf & _
           "02_Processos_Secretarias_Completo.xlsx: " & n2 & " linhas" & vbCrLf & _
           "03_Cargos_Vagas.xlsx: " & n3 & " linhas" & vbCrLf & _
           "04_Apenados_Servico_Comunitario.xlsx: " & n4 & " linhas" & vbCrLf & _
           "05_Apenados_Documentos.xlsx: " & n5 & " linhas" & vbCrLf & _
           "06_Estagiarios_Completo.xlsx: " & n6 & " linhas" & _
           IIf(Len(mAvisos) > 0, vbCrLf & vbCrLf & "AVISOS:" & vbCrLf & mAvisos, ""), _
           IIf(Len(mAvisos) > 0, vbExclamation, vbInformation), "Extrator SGRH-PMRC v3.1"
    Exit Sub

TrataErro:
    Dim nErr As Long, dErr As String
    nErr = Err.Number
    dErr = Err.Description
    DoCmd.Hourglass False
    On Error Resume Next
    If Not xlApp Is Nothing Then xlApp.Quit
    Set xlApp = Nothing
    MsgBox "Erro na etapa: " & mEtapa & vbCrLf & _
           "Codigo: " & nErr & vbCrLf & _
           "Detalhe: " & dErr, vbCritical, "Erro no Extrator SGRH-PMRC"
End Sub

' =============================================================================
' 1. CANDIDATOS (BaseConcurso + CaminhoFotos + Documentos + TextoDocAdmissao)
' =============================================================================
Private Function ExportarCandidatos(ByVal db As DAO.Database, ByVal xlApp As Object, ByVal arquivo As String) As Long
    Dim rs As DAO.Recordset, mp As Object
    Dim dictFotos As Object, dictDocs As Object, dictAdm As Object
    Dim headers As Variant, dados() As Variant
    Dim total As Long, r As Long
    Dim codId As String, insc As String, inscA As String, inscComp As String, inscId As String, inscCurta As String
    Dim cliIma As String, docF As String, docV As String, fotoCol As String
    Dim fotoInfo As Variant, docInfo As Variant
    Dim temDoc As Boolean, temAdm As Boolean, admData As String, k As String
    Dim ehConv As Boolean, ehComp As Boolean, ehNaoComp As Boolean, ehDocOk As Boolean, ehDesist As Boolean, ehReclass As Boolean
    Dim sReclass As String, statusCons As String, secDest As String, procSol As String
    Dim numConv As String, dataConv As String, eventoComp As String
    Dim rg As String, tel As String, cel As String, fixo As String

    mEtapa = "Candidatos - carregando fotos, documentos e admissao"
    Set dictFotos = CarregarFotos(db)
    Set dictDocs = CarregarDocumentosConcurso(db)
    Set dictAdm = CarregarTextoDocAdmissao(db)

    headers = Array( _
        "Identificacao", "Inscricao", "Nome", "CPF", "RG", "DataNascimento", "Sexo", _
        "Email", "Telefone", "Endereco", "Edital", "Cargo", _
        "PosicaoAmpla", "PosicaoCotaRacial", "PosicaoPcd", "NotaFinal", _
        "Convocado", "Compareceu", "NaoCompareceu", "DocumentacaoOk", "Desistente", "Reclassificado", _
        "StatusConsolidado", "SecretariaDestino", "ProcessoSolicitacao", "ProcessoAdmissao", _
        "NumeracaoConvocacao", "DataUltimaConvocacao", "EventoComparecimento", _
        "NomeMae", "Escolaridade", "ContaBanco", "CID", _
        "FOTO", "cli_ima", "Foto Doc F", "Foto Doc V", "Observacoes")

    mEtapa = "Candidatos - lendo BaseConcurso"
    Set rs = AbrirSnap(db, "BaseConcurso")
    If rs Is Nothing Then
        GravarPlanilha xlApp, arquivo, "Candidatos", headers, Empty, 0, Array(13, 14, 15, 16)
        Exit Function
    End If
    If rs.EOF Then
        rs.Close
        GravarPlanilha xlApp, arquivo, "Candidatos", headers, Empty, 0, Array(13, 14, 15, 16)
        Exit Function
    End If

    Set mp = MapaCampos(rs)
    rs.MoveLast
    total = rs.RecordCount
    rs.MoveFirst
    ReDim dados(1 To total, 1 To UBound(headers) + 1)
    r = 0

    Do While Not rs.EOF
        r = r + 1
        If r > total Then Exit Do
        codId = Txt(rs, mp, "Identificacao")
        mEtapa = "Candidatos - linha " & r & " (Identificacao " & codId & ")"

        inscA = Txt(rs, mp, "Inscricao")
        inscComp = Txt(rs, mp, "Inscricao Completa")
        inscId = Txt(rs, mp, "ID Inscricao")
        inscCurta = Txt(rs, mp, "INSC")
        insc = PrimeiroPreenchido(inscA, inscComp, inscId, inscCurta)

        ' Fotos: prioridade BaseConcurso -> fallback CaminhoFotos
        fotoCol = Txt(rs, mp, "FOTO")
        cliIma = Txt(rs, mp, "cli_ima")
        docF = Txt(rs, mp, "Foto Doc F")
        docV = Txt(rs, mp, "Foto Doc V")
        If Len(cliIma) = 0 Or Len(docF) = 0 Or Len(docV) = 0 Then
            If BuscarNoDict(dictFotos, Array(codId, SoDigitos(insc)), fotoInfo) Then
                If Len(cliIma) = 0 Then cliIma = CStr(fotoInfo(0))
                If Len(docF) = 0 Then docF = CStr(fotoInfo(1))
                If Len(docV) = 0 Then docV = CStr(fotoInfo(2))
            End If
        End If
        If Len(cliIma) = 0 And Len(fotoCol) > 0 Then cliIma = fotoCol

        ' Convocacao / documentos / comparecimento
        temDoc = BuscarNoDict(dictDocs, Array(inscA, inscComp, inscId, inscCurta), docInfo)
        temAdm = False
        admData = ""
        k = NormChave(codId)
        If Len(k) > 0 Then
            If dictAdm.Exists(k) Then
                admData = CStr(dictAdm(k))
                temAdm = True
            End If
        End If

        ehComp = LerBool(rs, mp, "Compareceu")
        ehDocOk = LerBool(rs, mp, "Documentacao")
        ehDesist = LerBool(rs, mp, "Desistente")
        ehNaoComp = LerBool(rs, mp, "NaoCompareceu")
        If ehNaoComp And (ehComp Or ehDocOk) Then ehNaoComp = False

        sReclass = Txt(rs, mp, "Reclassificado")
        ehReclass = (Len(sReclass) > 0)
        If ehReclass Then
            Select Case Norm(sReclass)
                Case "NAO", "N", "0", "FALSE", "FALSO": ehReclass = False
            End Select
        End If

        secDest = Txt(rs, mp, "Secretaria")
        procSol = Txt(rs, mp, "ProcessoSolicitacao")
        numConv = ""
        dataConv = ""
        If temDoc Then
            dataConv = CStr(docInfo(0))
            numConv = CStr(docInfo(1))
            If Len(secDest) = 0 Then secDest = CStr(docInfo(2))
            If Len(procSol) = 0 Then procSol = CStr(docInfo(3))
        End If
        If Len(dataConv) = 0 And temAdm Then dataConv = admData

        ehConv = temDoc Or temAdm Or ehComp Or ehDocOk Or ehDesist Or ehNaoComp _
                 Or Len(Txt(rs, mp, "Secretaria")) > 0 Or Len(Txt(rs, mp, "ProcessoSolicitacao")) > 0

        eventoComp = ""
        If Len(admData) > 0 Then
            eventoComp = "Comparecimento em " & admData
        ElseIf Len(dataConv) > 0 Then
            eventoComp = "Convocado em " & dataConv
        End If

        If ehDesist Then
            statusCons = "desistente"
        ElseIf ehNaoComp Then
            statusCons = "nao_compareceu"
        ElseIf ehDocOk Then
            statusCons = "apto_posse"
        ElseIf ehComp Then
            statusCons = "compareceu"
        ElseIf ehReclass Then
            statusCons = "reclassificado"
        ElseIf ehConv Then
            statusCons = "convocado"
        Else
            statusCons = "habilitado"
        End If

        rg = PrimeiroPreenchido(Txt(rs, mp, "Identidade"), Txt(rs, mp, "IDENT"))
        If Len(rg) > 0 And Len(Txt(rs, mp, "DIGITO")) > 0 Then rg = rg & "-" & Txt(rs, mp, "DIGITO")

        cel = Txt(rs, mp, "CEL")
        fixo = Txt(rs, mp, "TEL")
        tel = PrimeiroPreenchido(cel, fixo)
        If Len(cel) > 0 And Len(fixo) > 0 And cel <> fixo Then tel = cel & " / " & fixo

        dados(r, 1) = codId
        dados(r, 2) = insc
        dados(r, 3) = Txt(rs, mp, "NOME")
        dados(r, 4) = Txt(rs, mp, "CPF")
        dados(r, 5) = rg
        dados(r, 6) = DataTxt(Campo(rs, mp, "NASC"))
        dados(r, 7) = Txt(rs, mp, "Sexo")
        dados(r, 8) = Txt(rs, mp, "email")
        dados(r, 9) = tel
        dados(r, 10) = MontarEndereco(Txt(rs, mp, "ENDERECO"), Txt(rs, mp, "Num"), Txt(rs, mp, "COMPLEMENTO"), _
                                      Txt(rs, mp, "BAIRRO"), Txt(rs, mp, "MUNICIPIO"), Txt(rs, mp, "UF"), Txt(rs, mp, "CEP"))
        dados(r, 11) = PrimeiroPreenchido(Txt(rs, mp, "Edital"), Txt(rs, mp, "Edital-Detalhamento"))
        dados(r, 12) = Txt(rs, mp, "CARGO")
        dados(r, 13) = NumOuVazio(Campo(rs, mp, "POSICAO"))
        dados(r, 14) = NumOuVazio(Campo(rs, mp, "CLASS COTA RACIAL"))
        dados(r, 15) = NumOuVazio(Campo(rs, mp, "CLASS PCD"))
        dados(r, 16) = DecOuVazio(PrimeiroPreenchido(Txt(rs, mp, "NOTA FINAL"), Txt(rs, mp, "TOTAL")))
        dados(r, 17) = IIf(ehConv, "SIM", "NAO")
        dados(r, 18) = IIf(ehComp, "SIM", "NAO")
        dados(r, 19) = IIf(ehNaoComp, "SIM", "NAO")
        dados(r, 20) = IIf(ehDocOk, "SIM", "NAO")
        dados(r, 21) = IIf(ehDesist, "SIM", "NAO")
        dados(r, 22) = sReclass
        dados(r, 23) = statusCons
        dados(r, 24) = secDest
        dados(r, 25) = procSol
        dados(r, 26) = Txt(rs, mp, "ProcessoAdmissao")
        dados(r, 27) = numConv
        dados(r, 28) = dataConv
        dados(r, 29) = eventoComp
        dados(r, 30) = Txt(rs, mp, "Nome da mae")
        dados(r, 31) = Txt(rs, mp, "Escolaridade")
        dados(r, 32) = Txt(rs, mp, "ContaBanco")
        dados(r, 33) = Txt(rs, mp, "CID")
        dados(r, 34) = fotoCol
        dados(r, 35) = cliIma
        dados(r, 36) = docF
        dados(r, 37) = docV
        dados(r, 38) = Left$(LimparQuebras(Txt(rs, mp, "TextoDocCandidato")), 1800)

        rs.MoveNext
    Loop
    rs.Close

    mEtapa = "Candidatos - gravando planilha"
    GravarPlanilha xlApp, arquivo, "Candidatos", headers, dados, total, Array(13, 14, 15, 16)
    ExportarCandidatos = total
End Function

' =============================================================================
' 2. PROCESSOS / SOLICITACOES (Solicitacoes + DetalhesSolicitacao + legado)
' =============================================================================
Private Function ExportarProcessos(ByVal db As DAO.Database, ByVal xlApp As Object, ByVal arquivo As String) As Long
    Dim rs As DAO.Recordset, mp As Object
    Dim dictSol As Object, dictTemDet As Object, linhas As Collection
    Dim headers As Variant, dados() As Variant
    Dim k As String, codigo As String, cargo As String, procDet As String, qtd As String
    Dim hdr As Variant, chave As Variant, linha As Variant
    Dim i As Long, j As Long, n As Long
    Dim cNome As String, qItem As String

    mEtapa = "Processos - lendo Solicitacoes"
    headers = Array("ProtocoloProcesso", "Secretaria", "DataSolicitacao", "Memo", "Edital", _
                    "CargoSolicitado", "QuantidadeSolicitada", "OutrasInformacoes")
    Set dictSol = CreateObject("Scripting.Dictionary")
    Set dictTemDet = CreateObject("Scripting.Dictionary")
    Set linhas = New Collection

    Set rs = AbrirSnap(db, "Solicitacoes")
    If Not rs Is Nothing Then
        Set mp = MapaCampos(rs)
        Do While Not rs.EOF
            codigo = Txt(rs, mp, "Codigo")
            k = NormChave(codigo)
            If Len(k) > 0 And Not dictSol.Exists(k) Then
                ' (0)Processo (1)Secretaria (2)Data (3)Memo (4)Edital (5)Outras (6)NumeroVagas
                dictSol.Add k, Array(Txt(rs, mp, "Processo"), Txt(rs, mp, "Secretaria"), _
                                     DataTxt(Campo(rs, mp, "DataMemo")), Txt(rs, mp, "Memo"), _
                                     Txt(rs, mp, "Edital"), _
                                     Left$(LimparQuebras(Txt(rs, mp, "Outras informacoes")), 1500), _
                                     Txt(rs, mp, "NumeroVagas"))
            End If
            rs.MoveNext
        Loop
        rs.Close
    End If

    mEtapa = "Processos - lendo DetalhesSolicitacao"
    Set rs = AbrirSnap(db, "DetalhesSolicitacao")
    If Not rs Is Nothing Then
        Set mp = MapaCampos(rs)
        Do While Not rs.EOF
            codigo = Txt(rs, mp, "CodigoSolicitacao")
            cargo = Txt(rs, mp, "CargoSolicitado")
            procDet = Txt(rs, mp, "Processo")
            qtd = Txt(rs, mp, "QuantidadeSolicitada")
            k = NormChave(codigo)
            If Len(codigo) > 0 Or Len(cargo) > 0 Then
                If Len(k) > 0 And dictSol.Exists(k) Then
                    hdr = dictSol(k)
                    If Not dictTemDet.Exists(k) Then dictTemDet.Add k, True
                    If Len(qtd) = 0 Then qtd = CStr(hdr(6))
                    If Len(qtd) = 0 Then qtd = "1"
                    linhas.Add Array(PrimeiroPreenchido(CStr(hdr(0)), procDet, CStr(hdr(3)), "SOL-" & codigo), _
                                     CStr(hdr(1)), CStr(hdr(2)), CStr(hdr(3)), CStr(hdr(4)), cargo, _
                                     NumOuVazio(qtd), CStr(hdr(5)))
                Else
                    If Len(qtd) = 0 Then qtd = "1"
                    linhas.Add Array(PrimeiroPreenchido(procDet, "SOL-" & codigo), "", "", "", "", cargo, NumOuVazio(qtd), "")
                End If
            End If
            rs.MoveNext
        Loop
        rs.Close
    End If

    ' Solicitacoes sem itens: nao perde nenhum processo
    mEtapa = "Processos - solicitacoes sem itens"
    For Each chave In dictSol.Keys
        If Not dictTemDet.Exists(CStr(chave)) Then
            hdr = dictSol(chave)
            qtd = CStr(hdr(6))
            If Len(qtd) = 0 Then qtd = "1"
            linhas.Add Array(PrimeiroPreenchido(CStr(hdr(0)), CStr(hdr(3))), CStr(hdr(1)), CStr(hdr(2)), _
                             CStr(hdr(3)), CStr(hdr(4)), "", NumOuVazio(qtd), CStr(hdr(5)))
        End If
    Next chave

    ' Formato antigo: SolicitacoesSecretarias (CargoSolicitado1..21)
    mEtapa = "Processos - lendo SolicitacoesSecretarias (legado)"
    Set rs = AbrirSnap(db, "SolicitacoesSecretarias")
    If Not rs Is Nothing Then
        Set mp = MapaCampos(rs)
        Do While Not rs.EOF
            For i = 1 To 21
                cNome = Txt(rs, mp, "CargoSolicitado" & i)
                If Len(cNome) > 0 Then
                    qItem = Txt(rs, mp, "QuantidadeSolicitada" & i)
                    If Len(qItem) = 0 Then qItem = "1"
                    linhas.Add Array(PrimeiroPreenchido(Txt(rs, mp, "Processo"), Txt(rs, mp, "Memo")), _
                                     Txt(rs, mp, "Secretaria"), DataTxt(Campo(rs, mp, "DataMemo")), _
                                     Txt(rs, mp, "Memo"), "", cNome, NumOuVazio(qItem), _
                                     "Importado de SolicitacoesSecretarias")
                End If
            Next i
            rs.MoveNext
        Loop
        rs.Close
    End If

    n = linhas.Count
    If n > 0 Then
        ReDim dados(1 To n, 1 To 8)
        For i = 1 To n
            linha = linhas(i)
            For j = 0 To 7
                dados(i, j + 1) = linha(j)
            Next j
        Next i
    End If

    mEtapa = "Processos - gravando planilha"
    If n > 0 Then
        GravarPlanilha xlApp, arquivo, "Processos", headers, dados, n, Array(7)
    Else
        GravarPlanilha xlApp, arquivo, "Processos", headers, Empty, 0, Array(7)
    End If
    ExportarProcessos = n
End Function

' =============================================================================
' 3. QUADRO DE CARGOS E VAGAS (TabelaCargosVagas)
' =============================================================================
Private Function ExportarCargosVagas(ByVal db As DAO.Database, ByVal xlApp As Object, ByVal arquivo As String) As Long
    Dim rs As DAO.Recordset, mp As Object
    Dim headers As Variant, dados() As Variant
    Dim total As Long, r As Long

    mEtapa = "Cargos e Vagas"
    headers = Array("Codigo", "Cargo", "Nivel", "TotalVagas", "VagasOcupadas", "VagosManual", _
                    "CargaHoraria", "Escolaridade", "Observacoes")

    Set rs = AbrirSnap(db, "TabelaCargosVagas")
    If rs Is Nothing Then
        GravarPlanilha xlApp, arquivo, "Cargos", headers, Empty, 0, Array(4, 5, 6, 7)
        Exit Function
    End If
    If rs.EOF Then
        rs.Close
        GravarPlanilha xlApp, arquivo, "Cargos", headers, Empty, 0, Array(4, 5, 6, 7)
        Exit Function
    End If

    Set mp = MapaCampos(rs)
    rs.MoveLast
    total = rs.RecordCount
    rs.MoveFirst
    ReDim dados(1 To total, 1 To 9)
    r = 0
    Do While Not rs.EOF
        r = r + 1
        If r > total Then Exit Do
        dados(r, 1) = Txt(rs, mp, "Identificacao")
        dados(r, 2) = Txt(rs, mp, "Cargos Efetivos")
        dados(r, 3) = Txt(rs, mp, "Nivel")
        dados(r, 4) = NumOuVazio(Campo(rs, mp, "Total"))
        dados(r, 5) = NumOuVazio(Campo(rs, mp, "Ocupados"))
        dados(r, 6) = NumOuVazio(PrimeiroPreenchido(Txt(rs, mp, "VagosManual"), Txt(rs, mp, "Vagos")))
        dados(r, 7) = NumOuVazio(Campo(rs, mp, "Carga Horaria Semanal"))
        dados(r, 8) = Txt(rs, mp, "Escolaridade")
        dados(r, 9) = Txt(rs, mp, "Observacoes")
        rs.MoveNext
    Loop
    rs.Close

    GravarPlanilha xlApp, arquivo, "Cargos", headers, dados, total, Array(4, 5, 6, 7)
    ExportarCargosVagas = total
End Function

' =============================================================================
' 4. SERVICO COMUNITARIO - APENADOS (tabela Apenados)
' =============================================================================
Private Function ExportarApenados(ByVal db As DAO.Database, ByVal xlApp As Object, ByVal arquivo As String) As Long
    Dim rs As DAO.Recordset, mp As Object
    Dim headers As Variant, dados() As Variant
    Dim total As Long, r As Long
    Dim endFull As String

    mEtapa = "Apenados"
    headers = Array( _
        "CodigoLegado", "processoPMRC", "processoPJ", "Nome", "CPF", "RG", "dtNascimento", _
        "Telefone", "Endereco", "RuaNum", "Bairro", "CidadeEstado", "CEP", _
        "Pena", "LocalPrestacao", "ChefiaImediata", "DtInicio", "TempoDaPena", "DtFinal", _
        "Status", "OficioTJ", "OficioPMRC", "RecebidaFrequencia", "EnviadaCarta", "EnviadaApresentacao", "Observacoes")

    Set rs = AbrirSnap(db, "Apenados")
    If rs Is Nothing Then
        GravarPlanilha xlApp, arquivo, "Apenados", headers, Empty, 0, Empty
        Exit Function
    End If
    If rs.EOF Then
        rs.Close
        GravarPlanilha xlApp, arquivo, "Apenados", headers, Empty, 0, Empty
        Exit Function
    End If

    Set mp = MapaCampos(rs)
    rs.MoveLast
    total = rs.RecordCount
    rs.MoveFirst
    ReDim dados(1 To total, 1 To 26)
    r = 0
    Do While Not rs.EOF
        r = r + 1
        If r > total Then Exit Do
        mEtapa = "Apenados - linha " & r

        endFull = Txt(rs, mp, "endereco")
        If Len(endFull) = 0 Then
            endFull = MontarEndereco(Txt(rs, mp, "rua-num"), "", "", Txt(rs, mp, "bairro"), _
                                     Txt(rs, mp, "cidade-estado"), "", Txt(rs, mp, "cep"))
        End If

        dados(r, 1) = Txt(rs, mp, "COD")
        dados(r, 2) = Txt(rs, mp, "processoPMRC")
        dados(r, 3) = Txt(rs, mp, "processoPJ")
        dados(r, 4) = Txt(rs, mp, "nome")
        dados(r, 5) = Txt(rs, mp, "CPF")
        dados(r, 6) = Txt(rs, mp, "RG")
        dados(r, 7) = DataTxt(Campo(rs, mp, "dtNascimento"))
        dados(r, 8) = Txt(rs, mp, "telefone")
        dados(r, 9) = endFull
        dados(r, 10) = Txt(rs, mp, "rua-num")
        dados(r, 11) = Txt(rs, mp, "bairro")
        dados(r, 12) = Txt(rs, mp, "cidade-estado")
        dados(r, 13) = Txt(rs, mp, "cep")
        dados(r, 14) = Left$(LimparQuebras(Txt(rs, mp, "pena")), 1800)
        dados(r, 15) = Txt(rs, mp, "localPrestacao")
        dados(r, 16) = Txt(rs, mp, "ChefiaImediata")
        dados(r, 17) = DataTxt(Campo(rs, mp, "DtInicio"))
        dados(r, 18) = Txt(rs, mp, "tempoDaPena")
        dados(r, 19) = DataTxt(Campo(rs, mp, "DtFinal"))
        dados(r, 20) = Txt(rs, mp, "status")
        dados(r, 21) = Txt(rs, mp, "oficioTJ")
        dados(r, 22) = Txt(rs, mp, "oficioPMRC")
        dados(r, 23) = IIf(LerBool(rs, mp, "RecebidaFrequencia"), "SIM", "NAO")
        dados(r, 24) = IIf(LerBool(rs, mp, "enviadaCarta"), "SIM", "NAO")
        dados(r, 25) = IIf(LerBool(rs, mp, "enviadaApresentacao"), "SIM", "NAO")
        dados(r, 26) = Left$(LimparQuebras(Txt(rs, mp, "observacoes")), 1800)
        rs.MoveNext
    Loop
    rs.Close

    GravarPlanilha xlApp, arquivo, "Apenados", headers, dados, total, Empty
    ExportarApenados = total
End Function

' =============================================================================
' 5. SERVICO COMUNITARIO - EXPEDIENTES / OFICIOS / DESPACHOS (Documentos1)
' =============================================================================
Private Function ExportarDocumentosApenados(ByVal db As DAO.Database, ByVal xlApp As Object, ByVal arquivo As String) As Long
    Dim rs As DAO.Recordset, mp As Object
    Dim dictApen As Object
    Dim headers As Variant, dados() As Variant, apInfo As Variant
    Dim total As Long, r As Long
    Dim procRef As String

    mEtapa = "Documentos dos Apenados"
    Set dictApen = CarregarApenadosPorProcesso(db)
    headers = Array( _
        "CodigoDocumento", "Numeracao", "TipoDocumento", "NumDocumento", "DataDocumento", _
        "Processo", "ProcessoPJ", "ApenadoNome", "ApenadoCPF", "Destinatario", _
        "Tratamento", "InformarPena", "Texto", "Comentario")

    Set rs = AbrirSnap(db, "Documentos1")
    If rs Is Nothing Then
        GravarPlanilha xlApp, arquivo, "Documentos_Apenados", headers, Empty, 0, Empty
        Exit Function
    End If
    If rs.EOF Then
        rs.Close
        GravarPlanilha xlApp, arquivo, "Documentos_Apenados", headers, Empty, 0, Empty
        Exit Function
    End If

    Set mp = MapaCampos(rs)
    rs.MoveLast
    total = rs.RecordCount
    rs.MoveFirst
    ReDim dados(1 To total, 1 To 14)
    r = 0
    Do While Not rs.EOF
        r = r + 1
        If r > total Then Exit Do
        procRef = Txt(rs, mp, "processo")

        dados(r, 1) = Txt(rs, mp, "CodDocumento")
        dados(r, 2) = Txt(rs, mp, "numeracao")
        dados(r, 3) = Txt(rs, mp, "tipoDocumento")
        dados(r, 4) = Txt(rs, mp, "NumDocumento")
        dados(r, 5) = DataTxt(Campo(rs, mp, "DataDocumento"))
        dados(r, 6) = procRef
        If BuscarNoDict(dictApen, Array(procRef), apInfo) Then
            dados(r, 7) = CStr(apInfo(0))
            dados(r, 8) = CStr(apInfo(1))
            dados(r, 9) = CStr(apInfo(2))
        End If
        dados(r, 10) = Txt(rs, mp, "Destinatario")
        dados(r, 11) = Txt(rs, mp, "tratamento")
        dados(r, 12) = IIf(LerBool(rs, mp, "informar pena"), "SIM", "NAO")
        dados(r, 13) = Left$(Txt(rs, mp, "texto"), 30000)
        dados(r, 14) = Left$(LimparQuebras(Txt(rs, mp, "Comentario")), 1500)
        rs.MoveNext
    Loop
    rs.Close

    GravarPlanilha xlApp, arquivo, "Documentos_Apenados", headers, dados, total, Empty
    ExportarDocumentosApenados = total
End Function

' =============================================================================
' 6. ESTAGIARIOS CIEE (tabela Estagiarios)
' =============================================================================
Private Function ExportarEstagiarios(ByVal db As DAO.Database, ByVal xlApp As Object, ByVal arquivo As String) As Long
    Dim rs As DAO.Recordset, mp As Object
    Dim headers As Variant, dados() As Variant
    Dim total As Long, r As Long

    mEtapa = "Estagiarios"
    headers = Array( _
        "Codigo", "Nome", "CPF", "RG", "DataNascimento", "Sexo", "PcD", "Email", "Telefone", _
        "Endereco", "Curso", "Instituicao", "Periodo", "Turno", "Secretaria", "Setor", _
        "TutorNome", "Regime", "Status", "InscricaoCiee", "ContaBanco", "UltimaFolhaPonto", "fotoEstagiario", "Observacoes")

    Set rs = AbrirSnap(db, "Estagiarios")
    If rs Is Nothing Then
        GravarPlanilha xlApp, arquivo, "Estagiarios", headers, Empty, 0, Empty
        Exit Function
    End If
    If rs.EOF Then
        rs.Close
        GravarPlanilha xlApp, arquivo, "Estagiarios", headers, Empty, 0, Empty
        Exit Function
    End If

    Set mp = MapaCampos(rs)
    rs.MoveLast
    total = rs.RecordCount
    rs.MoveFirst
    ReDim dados(1 To total, 1 To 24)
    r = 0
    Do While Not rs.EOF
        r = r + 1
        If r > total Then Exit Do
        dados(r, 1) = Txt(rs, mp, "Codigo")
        dados(r, 2) = Txt(rs, mp, "Nome")
        dados(r, 3) = Txt(rs, mp, "CPF")
        dados(r, 4) = Txt(rs, mp, "RG")
        dados(r, 5) = DataTxt(Campo(rs, mp, "Data de Nascimento"))
        dados(r, 6) = Txt(rs, mp, "Sexo")
        dados(r, 7) = IIf(LerBool(rs, mp, "Deficiente"), "SIM", "NAO")
        dados(r, 8) = Txt(rs, mp, "E-mail")
        dados(r, 9) = Txt(rs, mp, "Telefone")
        dados(r, 10) = MontarEndereco(Txt(rs, mp, "Endereco"), "", "", Txt(rs, mp, "Bairro"), _
                                      Txt(rs, mp, "Cidade"), Txt(rs, mp, "UF"), Txt(rs, mp, "CEP"))
        dados(r, 11) = Txt(rs, mp, "Curso")
        dados(r, 12) = Txt(rs, mp, "Polo")
        dados(r, 13) = Txt(rs, mp, "Periodo")
        dados(r, 14) = Txt(rs, mp, "Turno")
        dados(r, 15) = Txt(rs, mp, "Secretaria")
        dados(r, 16) = PrimeiroPreenchido(Txt(rs, mp, "LocalEstagio"), Txt(rs, mp, "Lotacao"))
        dados(r, 17) = PrimeiroPreenchido(Txt(rs, mp, "TUTOR NOME"), Txt(rs, mp, "Supervisor"))
        dados(r, 18) = Txt(rs, mp, "TipoRenumeracao")
        dados(r, 19) = Txt(rs, mp, "Status")
        dados(r, 20) = Txt(rs, mp, "Inscricao CIEE")
        dados(r, 21) = Txt(rs, mp, "ContaBanco")
        dados(r, 22) = DataTxt(Campo(rs, mp, "UltimaFolhaPonto"))
        dados(r, 23) = Txt(rs, mp, "fotoEstagiario")
        dados(r, 24) = Left$(LimparQuebras(PrimeiroPreenchido(Txt(rs, mp, "Observacao"), Txt(rs, mp, "Obs"))), 1500)
        rs.MoveNext
    Loop
    rs.Close

    GravarPlanilha xlApp, arquivo, "Estagiarios", headers, dados, total, Empty
    ExportarEstagiarios = total
End Function

' =============================================================================
' MAPAS DE CRUZAMENTO
' =============================================================================
Private Function CarregarFotos(ByVal db As DAO.Database) As Object
    Dim d As Object, rs As DAO.Recordset, mp As Object
    Dim k As String, a As String, b As String, c As String
    Set d = CreateObject("Scripting.Dictionary")
    Set rs = AbrirSnap(db, "CaminhoFotos")
    If Not rs Is Nothing Then
        Set mp = MapaCampos(rs)
        Do While Not rs.EOF
            k = NormChave(PrimeiroPreenchido(Txt(rs, mp, "Codigo"), Txt(rs, mp, "Identificacao")))
            a = Txt(rs, mp, "cli_ima")
            b = Txt(rs, mp, "Foto Doc F")
            c = Txt(rs, mp, "Foto Doc V")
            If Len(k) > 0 And (Len(a) > 0 Or Len(b) > 0 Or Len(c) > 0) Then d(k) = Array(a, b, c)
            rs.MoveNext
        Loop
        rs.Close
    End If
    Set CarregarFotos = d
End Function

' chave = Inscricao; guarda o registro mais recente: (0)DataBR (1)Numeracao (2)Secretaria (3)Processo (4)DataISO
Private Function CarregarDocumentosConcurso(ByVal db As DAO.Database) As Object
    Dim d As Object, rs As DAO.Recordset, mp As Object
    Dim k As String, iso As String, info As Variant
    Dim num As String, sec As String, proc As String, dBR As String
    Set d = CreateObject("Scripting.Dictionary")
    Set rs = AbrirSnap(db, "Documentos")
    If Not rs Is Nothing Then
        Set mp = MapaCampos(rs)
        Do While Not rs.EOF
            k = NormChave(Txt(rs, mp, "Inscricao"))
            If Len(k) > 0 Then
                iso = DataISO(Campo(rs, mp, "Data"))
                dBR = DataTxt(Campo(rs, mp, "Data"))
                num = PrimeiroPreenchido(Txt(rs, mp, "Numeracao"), Txt(rs, mp, "Numero"))
                sec = Txt(rs, mp, "Secretaria")
                proc = Txt(rs, mp, "ProcessoSolicitacao")
                If Not d.Exists(k) Then
                    d.Add k, Array(dBR, num, sec, proc, iso)
                Else
                    info = d(k)
                    If iso >= CStr(info(4)) Then
                        info(0) = dBR
                        If Len(num) > 0 Then info(1) = num
                        If Len(sec) > 0 Then info(2) = sec
                        If Len(proc) > 0 Then info(3) = proc
                        info(4) = iso
                    Else
                        If Len(CStr(info(1))) = 0 Then info(1) = num
                        If Len(CStr(info(2))) = 0 Then info(2) = sec
                        If Len(CStr(info(3))) = 0 Then info(3) = proc
                    End If
                    d(k) = info
                End If
            End If
            rs.MoveNext
        Loop
        rs.Close
    End If
    Set CarregarDocumentosConcurso = d
End Function

' chave = CodIdentificacao; guarda a data (dd/mm/aaaa) do registro mais recente
Private Function CarregarTextoDocAdmissao(ByVal db As DAO.Database) As Object
    Dim d As Object, rs As DAO.Recordset, mp As Object, dIso As Object
    Dim k As String, iso As String
    Set d = CreateObject("Scripting.Dictionary")
    Set dIso = CreateObject("Scripting.Dictionary")
    Set rs = AbrirSnap(db, "TextoDocAdmissao")
    If Not rs Is Nothing Then
        Set mp = MapaCampos(rs)
        Do While Not rs.EOF
            k = NormChave(Txt(rs, mp, "CodIdentificacao"))
            If Len(k) > 0 Then
                iso = DataISO(Campo(rs, mp, "Data"))
                If Not d.Exists(k) Then
                    d.Add k, DataTxt(Campo(rs, mp, "Data"))
                    dIso.Add k, iso
                ElseIf iso >= CStr(dIso(k)) Then
                    d(k) = DataTxt(Campo(rs, mp, "Data"))
                    dIso(k) = iso
                End If
            End If
            rs.MoveNext
        Loop
        rs.Close
    End If
    Set CarregarTextoDocAdmissao = d
End Function

' chave = processoPMRC e processoPJ; valor = (0)processoPJ (1)nome (2)CPF
Private Function CarregarApenadosPorProcesso(ByVal db As DAO.Database) As Object
    Dim d As Object, rs As DAO.Recordset, mp As Object
    Dim info As Variant, k1 As String, k2 As String
    Set d = CreateObject("Scripting.Dictionary")
    Set rs = AbrirSnap(db, "Apenados")
    If Not rs Is Nothing Then
        Set mp = MapaCampos(rs)
        Do While Not rs.EOF
            info = Array(Txt(rs, mp, "processoPJ"), Txt(rs, mp, "nome"), Txt(rs, mp, "CPF"))
            k1 = NormChave(Txt(rs, mp, "processoPMRC"))
            k2 = NormChave(Txt(rs, mp, "processoPJ"))
            If Len(k1) > 0 Then d(k1) = info
            If Len(k2) > 0 Then d(k2) = info
            rs.MoveNext
        Loop
        rs.Close
    End If
    Set CarregarApenadosPorProcesso = d
End Function

' =============================================================================
' GRAVACAO RAPIDA EM EXCEL (.xlsx)
' Todas as colunas saem como TEXTO (CPF, inscricao, processo, datas ficam
' intactos), exceto as colunas numericas informadas em colsNumero.
' =============================================================================
Private Sub GravarPlanilha(ByVal xlApp As Object, ByVal arquivo As String, ByVal nomeAba As String, _
                           ByVal headers As Variant, ByVal dados As Variant, ByVal totalLinhas As Long, _
                           ByVal colsNumero As Variant)
    Dim wb As Object, ws As Object
    Dim numCols As Long
    Dim c As Variant
    Dim nErr As Long, dErr As String

    numCols = UBound(headers) + 1

    If Len(Dir$(arquivo)) > 0 Then
        On Error Resume Next
        Kill arquivo
        Err.Clear
        On Error GoTo 0
        If Len(Dir$(arquivo)) > 0 Then
            Err.Raise vbObjectError + 2, , "O arquivo esta aberto no Excel. Feche-o e rode de novo: " & arquivo
        End If
    End If

    Set wb = xlApp.Workbooks.Add
    On Error GoTo ErroGravar
    Set ws = wb.Worksheets(1)
    ws.Name = Left$(nomeAba, 31)

    ws.Cells.NumberFormat = "@"
    If IsArray(colsNumero) Then
        For Each c In colsNumero
            ws.Columns(CLng(c)).NumberFormat = "General"
        Next c
    End If

    ws.Range(ws.Cells(1, 1), ws.Cells(1, numCols)).Value = headers
    ws.Range(ws.Cells(1, 1), ws.Cells(1, numCols)).Font.Bold = True

    If totalLinhas > 0 Then
        ws.Range(ws.Cells(2, 1), ws.Cells(totalLinhas + 1, numCols)).Value = dados
    End If

    wb.SaveAs arquivo, 51   ' 51 = xlOpenXMLWorkbook (.xlsx)
    wb.Close False
    Exit Sub

ErroGravar:
    nErr = Err.Number
    dErr = Err.Description
    On Error Resume Next
    wb.Close False
    On Error GoTo 0
    Err.Raise nErr, , dErr
End Sub

' =============================================================================
' FUNCOES AUXILIARES
' =============================================================================

' Normaliza: maiusculas, sem acento, so letras e numeros
Private Function Norm(ByVal s As String) As String
    Dim i As Long, code As Long, r As String
    s = UCase$(s)
    For i = 1 To Len(s)
        code = AscW(Mid$(s, i, 1))
        Select Case code
            Case 192 To 198, 224 To 230: code = 65
            Case 199, 231: code = 67
            Case 200 To 203, 232 To 235: code = 69
            Case 204 To 207, 236 To 239: code = 73
            Case 209, 241: code = 78
            Case 210 To 214, 242 To 246: code = 79
            Case 217 To 220, 249 To 252: code = 85
        End Select
        If (code >= 65 And code <= 90) Or (code >= 48 And code <= 57) Then r = r & ChrW$(code)
    Next i
    Norm = r
End Function

Private Function NormChave(ByVal s As String) As String
    Dim r As String
    r = Norm(s)
    Do While Len(r) > 1 And Left$(r, 1) = "0"
        r = Mid$(r, 2)
    Loop
    NormChave = r
End Function

Private Function AcharTabela(ByVal db As DAO.Database, ByVal nome As String) As String
    Dim td As DAO.TableDef, alvo As String
    alvo = Norm(nome)
    For Each td In db.TableDefs
        If Norm(td.Name) = alvo Then
            AcharTabela = td.Name
            Exit Function
        End If
    Next td
    AcharTabela = ""
End Function

' Abre a tabela inteira (snapshot). Se nao existir, registra aviso e devolve Nothing.
Private Function AbrirSnap(ByVal db As DAO.Database, ByVal nome As String) As DAO.Recordset
    Dim t As String
    t = AcharTabela(db, nome)
    If Len(t) = 0 Then
        If InStr(1, mAvisos, "[" & nome & "]", vbBinaryCompare) = 0 Then
            mAvisos = mAvisos & "- Tabela nao encontrada neste banco: [" & nome & "]" & vbCrLf
        End If
        Set AbrirSnap = Nothing
    Else
        Set AbrirSnap = db.OpenRecordset("SELECT * FROM [" & t & "]", dbOpenSnapshot)
    End If
End Function

' nome normalizado do campo -> nomes reais (se houver duplicados, separados por "|")
Private Function MapaCampos(ByVal rs As DAO.Recordset) As Object
    Dim d As Object, f As DAO.Field, k As String
    Set d = CreateObject("Scripting.Dictionary")
    For Each f In rs.Fields
        k = Norm(f.Name)
        If Len(k) > 0 Then
            If d.Exists(k) Then
                d(k) = d(k) & "|" & f.Name
            Else
                d.Add k, f.Name
            End If
        End If
    Next f
    Set MapaCampos = d
End Function

' Valor bruto do campo; Null se o campo nao existir. Com nomes duplicados, devolve o primeiro preenchido.
Private Function Campo(ByVal rs As DAO.Recordset, ByVal mp As Object, ByVal nomeCampo As String) As Variant
    Dim k As String, nomes() As String, i As Long, v As Variant
    Campo = Null
    k = Norm(nomeCampo)
    If Not mp.Exists(k) Then Exit Function
    nomes = Split(CStr(mp(k)), "|")
    For i = 0 To UBound(nomes)
        v = Null
        On Error Resume Next
        v = rs.Fields(nomes(i)).Value
        If Err.Number <> 0 Then v = Null
        Err.Clear
        On Error GoTo 0
        If Not IsNull(v) Then
            If Len(Trim$(CStr(v))) > 0 Or i = UBound(nomes) Then
                Campo = v
                Exit Function
            End If
        End If
    Next i
End Function

Private Function Txt(ByVal rs As DAO.Recordset, ByVal mp As Object, ByVal nomeCampo As String) As String
    Txt = NzStr(Campo(rs, mp, nomeCampo))
End Function

Private Function NzStr(ByVal v As Variant) As String
    On Error Resume Next
    NzStr = ""
    If IsNull(v) Or IsEmpty(v) Then Exit Function
    NzStr = Trim$(CStr(v))
End Function

Private Function LerBool(ByVal rs As DAO.Recordset, ByVal mp As Object, ByVal nomeCampo As String) As Boolean
    Dim v As Variant, s As String
    On Error Resume Next
    LerBool = False
    v = Campo(rs, mp, nomeCampo)
    If IsNull(v) Or IsEmpty(v) Then Exit Function
    If VarType(v) = vbBoolean Then
        LerBool = v
        Exit Function
    End If
    s = Norm(CStr(v))
    If Len(s) = 0 Then Exit Function
    If IsNumeric(s) Then
        LerBool = (Val(s) <> 0)
    Else
        LerBool = (s = "SIM" Or s = "S" Or s = "TRUE" Or s = "VERDADEIRO" Or s = "X" Or s = "OK")
    End If
End Function

Private Function ParaLong(ByVal v As Variant) As Long
    Dim s As String
    On Error Resume Next
    ParaLong = 0
    If IsNull(v) Or IsEmpty(v) Then Exit Function
    Select Case VarType(v)
        Case vbInteger, vbLong, vbSingle, vbDouble, vbCurrency, vbDecimal, vbByte
            ParaLong = CLng(Fix(CDbl(v)))
            Exit Function
    End Select
    s = SoDigitos(CStr(v))
    If Len(s) > 0 And Len(s) <= 9 Then ParaLong = CLng(s)
End Function

Private Function ParaDouble(ByVal v As Variant) As Double
    Dim s As String
    On Error Resume Next
    ParaDouble = 0
    If IsNull(v) Or IsEmpty(v) Then Exit Function
    Select Case VarType(v)
        Case vbInteger, vbLong, vbSingle, vbDouble, vbCurrency, vbDecimal, vbByte
            ParaDouble = CDbl(v)
            Exit Function
    End Select
    s = Trim$(CStr(v))
    If InStr(1, s, ",", vbBinaryCompare) > 0 Then
        s = Replace(s, ".", "")
        s = Replace(s, ",", ".")
    End If
    ParaDouble = Val(s)
End Function

' Numero inteiro, ou "" se vazio
Private Function NumOuVazio(ByVal v As Variant) As Variant
    If Len(NzStr(v)) = 0 Then
        NumOuVazio = ""
    Else
        NumOuVazio = ParaLong(v)
    End If
End Function

' Decimal, ou "" se vazio
Private Function DecOuVazio(ByVal v As Variant) As Variant
    If Len(NzStr(v)) = 0 Then
        DecOuVazio = ""
    Else
        DecOuVazio = ParaDouble(v)
    End If
End Function

Private Function DataISO(ByVal v As Variant) As String
    Dim s As String
    On Error Resume Next
    DataISO = ""
    If IsNull(v) Or IsEmpty(v) Then Exit Function
    If VarType(v) = vbDate Then
        DataISO = Format$(v, "yyyy-mm-dd")
        Exit Function
    End If
    s = Trim$(CStr(v))
    If Len(s) > 10 Then s = Left$(s, 10)
    If Len(s) > 0 Then
        If IsDate(s) Then DataISO = Format$(CDate(s), "yyyy-mm-dd")
    End If
End Function

' Data em dd/mm/aaaa (texto cru se nao for data)
Private Function DataTxt(ByVal v As Variant) As String
    Dim d As Date, s As String, ok As Boolean
    On Error Resume Next
    DataTxt = ""
    If IsNull(v) Or IsEmpty(v) Then Exit Function
    If VarType(v) = vbDate Then
        d = v
        ok = True
    Else
        s = Trim$(CStr(v))
        If Len(s) = 0 Then Exit Function
        If IsDate(s) Then
            d = CDate(s)
            ok = True
        Else
            DataTxt = s
            Exit Function
        End If
    End If
    If ok Then DataTxt = Right$("0" & Day(d), 2) & "/" & Right$("0" & Month(d), 2) & "/" & Year(d)
End Function

Private Function SoDigitos(ByVal s As String) As String
    Dim i As Long, c As Long, r As String
    For i = 1 To Len(s)
        c = AscW(Mid$(s, i, 1))
        If c >= 48 And c <= 57 Then r = r & ChrW$(c)
    Next i
    SoDigitos = r
End Function

Private Function PrimeiroPreenchido(ParamArray vals() As Variant) As String
    Dim i As Long, s As String
    For i = LBound(vals) To UBound(vals)
        s = NzStr(vals(i))
        If Len(s) > 0 Then
            PrimeiroPreenchido = s
            Exit Function
        End If
    Next i
    PrimeiroPreenchido = ""
End Function

Private Function BuscarNoDict(ByVal dict As Object, ByVal chaves As Variant, ByRef outVal As Variant) As Boolean
    Dim i As Long, k As String
    BuscarNoDict = False
    For i = LBound(chaves) To UBound(chaves)
        k = NormChave(NzStr(chaves(i)))
        If Len(k) > 0 Then
            If dict.Exists(k) Then
                outVal = dict(k)
                BuscarNoDict = True
                Exit Function
            End If
        End If
    Next i
End Function

Private Function LimparQuebras(ByVal s As String) As String
    Dim r As String
    r = Replace(s, vbCrLf, " | ")
    r = Replace(r, vbCr, " | ")
    r = Replace(r, vbLf, " | ")
    LimparQuebras = Trim$(r)
End Function

Private Function MontarEndereco(ByVal rua As String, ByVal num As String, ByVal comp As String, _
                                ByVal bairro As String, ByVal cid As String, ByVal uf As String, _
                                ByVal cep As String) As String
    Dim s As String
    s = rua
    If Len(num) > 0 Then s = JuntarParte(s, ", ", num)
    If Len(comp) > 0 Then s = JuntarParte(s, " - ", comp)
    If Len(bairro) > 0 Then s = JuntarParte(s, " - ", bairro)
    If Len(cid) > 0 Then s = JuntarParte(s, " - ", cid)
    If Len(uf) > 0 Then s = JuntarParte(s, "/", uf)
    If Len(cep) > 0 Then s = JuntarParte(s, " - ", "CEP " & cep)
    MontarEndereco = Trim$(s)
End Function

Private Function JuntarParte(ByVal atual As String, ByVal sep As String, ByVal parte As String) As String
    If Len(atual) = 0 Then
        JuntarParte = parte
    Else
        JuntarParte = atual & sep & parte
    End If
End Function

Private Function PastaDesktop() As String
    Dim s As String
    On Error Resume Next
    s = CreateObject("WScript.Shell").SpecialFolders("Desktop")
    Err.Clear
    On Error GoTo 0
    If Len(s) = 0 Then s = Environ$("USERPROFILE") & "\\Desktop"
    If Len(Dir$(s, vbDirectory)) = 0 Then s = CurrentProject.Path
    PastaDesktop = s
End Function

Private Sub GarantirPasta(ByVal caminho As String)
    If Len(Dir$(caminho, vbDirectory)) = 0 Then MkDir caminho
End Sub
`;


