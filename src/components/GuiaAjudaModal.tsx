import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Briefcase,
  FileText,
  GraduationCap,
  HelpCircle,
  LayoutDashboard,
  Lightbulb,
  Loader2,
  Megaphone,
  Play,
  Printer,
  Scale,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import type { NavSectionId } from './SidebarLayout.tsx';
import type { UsuarioPerfil } from '../types/database.ts';
import type { PassoGuiadoIA } from '../lib/sgrhHelpCatalog.ts';
import { AjudaAssistenteIA } from './AjudaAssistenteIA.tsx';
import { useHelpGuide } from './FloatingTips.tsx';
import { baixarBlob } from '../services/documentEngine.ts';
import { carregarBrasaoPmrc } from '../services/pmrcPdfPrimitives.ts';

// =============================================================================
// MODAL "GUIA DE ORIENTAÇÕES & AJUDA AO SERVIDOR" + MANUAL IMPRIMÍVEL A4 (PDF)
// =============================================================================

interface GuiaAjudaModalProps {
  aberto: boolean;
  onClose: () => void;
  activeSection: NavSectionId;
  screenTitle: string;
  screenSummary: string;
  perfil: UsuarioPerfil;
  onNotify: (tipo: 'sucesso' | 'erro' | 'info', texto: string) => void;
}

type AbaGuiaId =
  | 'ia'
  | 'visao_geral'
  | 'estagios'
  | 'concursos'
  | 'convocacoes'
  | 'documentos'
  | 'apenados'
  | 'docs_pmrc'
  | 'lgpd_admin'
  | 'faq';

interface SecaoManual {
  id: Exclude<AbaGuiaId, 'ia' | 'faq'>;
  titulo: string;
  resumo: string;
  icon: React.ComponentType<{ className?: string }>;
  passos: Array<{ titulo: string; descricao: string }>;
  dicaOuro: string;
  passosTour?: PassoGuiadoIA[];
}

const SECOES_MANUAL: SecaoManual[] = [
  {
    id: 'visao_geral',
    titulo: 'Visão Geral & Importador',
    resumo: 'Painel Executivo, Cargos & Pleitos (Saldo Futuro), Importador Access/Excel e PWA.',
    icon: LayoutDashboard,
    passos: [
      {
        titulo: '1. Painel Executivo e Indicadores',
        descricao:
          'Acompanhe em tempo real o resumo de concursos ativos, cargos com saldo crítico, estágios próximos do teto de 24 meses, prestadores comunitários e expedientes recentes.',
      },
      {
        titulo: '2. Cargos & Pleitos (Saldo Futuro)',
        descricao:
          'Consulte o quadro oficial de vagas criadas por lei, vagas ocupadas e pleitos das Secretarias. O SGRH calcula automaticamente o Saldo Futuro antes de autorizar novas convocações.',
      },
      {
        titulo: '3. Importador Excel, CSV e Microsoft Access (.accdb / .mdb)',
        descricao:
          'Em Importar Planilhas / Access, suba arquivos Excel/CSV ou bancos legados do Microsoft Access (até 200 MB) para migrar editais, candidatos, estagiários ou cargos com pré-visualização segura.',
      },
      {
        titulo: '4. Aplicativo Instalável (PWA) e Ajuda IA com Print de Tela',
        descricao:
          'O SGRH pode ser instalado no computador ou celular como aplicativo (PWA). Sempre que tiver uma dúvida, abra o botão flutuante "Ajuda IA" — você pode digitar, colar um print (Ctrl+V), anexar imagem, capturar a tela atual ou clicar em "Diagnosticar Tela" com proteção LGPD.',
      },
    ],
    dicaOuro:
      'Tudo fica reunido no botão flutuante arrastável "Ajuda IA": dúvidas em texto, análise de prints (Ctrl+V), diagnóstico da tela e balões piscando passo a passo.',
    passosTour: [
      {
        alvo: 'nav-dashboard',
        titulo: 'Painel Executivo',
        texto: 'Visão consolidada dos indicadores de RH e alertas prioritários do mês.',
      },
      {
        alvo: 'nav-convocacoes',
        titulo: 'Convocações e Processos / Pleitos',
        texto: 'Acompanhe solicitações das secretarias, saldo de vagas e execute convocações no mesmo lugar.',
      },
      {
        alvo: 'nav-importador',
        titulo: 'Importador Access / Excel',
        texto: 'Migre planilhas Excel/CSV ou arquivos Access (.accdb/.mdb até 200 MB).',
      },
      {
        alvo: 'btn-ajuda-ia-flutuante',
        titulo: 'Ajuda IA Unificada',
        texto: 'Abra o botão flutuante para perguntar, colar prints (Ctrl+V) ou ativar balões piscando.',
      },
    ],
  },
  {
    id: 'estagios',
    titulo: 'Estágios & Folha',
    resumo: 'Frequência diária, lançamento em lote na folha, Memorando de Pagamento e teto 24 meses.',
    icon: GraduationCap,
    passos: [
      {
        titulo: '1. Abrir Competência e Imprimir Folhas em Branco (PDF)',
        descricao:
          'Na aba Frequência & Folha, clique em "Nova competência" para criar o mês (Ano/Mês, Processo SEI e fórmula padrão). Antes ou durante o mês, clique em "Folhas em Branco (PDF)" para gerar o lote de folhas de ponto já preenchidas com os feriados municipais de Rio Claro para assinatura nas Secretarias.',
      },
      {
        titulo: '2. Receber Frequência e usar o Calendário Diário',
        descricao:
          'À medida que as Secretarias entregam as folhas assinadas, marque cada estagiário como "Recebido" (ou use "Receber Ponto (Visíveis)"). Para detalhar faltas ou recesso, clique em "Calendário" na linha do estagiário: marque cada dia como P (Presente), F (Falta), J (Justificada) ou R (Recesso) — os feriados de Rio Claro já vêm destacados — ou use os atalhos "Mês Integral (30d)", "15d Recesso" e "30d Recesso".',
      },
      {
        titulo: '3. Lançamento em Lote na Folha de Pagamento',
        descricao:
          'Use "Carregar Ativos (30d)" para incluir todos os estagiários ativos remunerados com 30 dias integrais. Ajuste dias trabalhados, faltas e recesso direto na grade com botões - / +, filtre clicando no "Resumo por Secretaria", sinalize eventuais "Fora da Folha", marque "Conferir Visíveis" e clique em "Salvar Alterações". O sistema recalcula automaticamente as 3 fórmulas institucionais (Reformulada com Recesso, Proporcional Total ou Bolsa Proporcional + Transporte Integral) e a taxa CIEE.',
      },
      {
        titulo: '4. Estúdio do Memorando de Pagamento, Docs PMRC e 4 PDFs Transparência',
        descricao:
          'Clique em "Memorando de Pagamento" para abrir o estúdio com pré-visualização ao vivo em PDF (A4 paisagem), preencher Nº do Memorando, Processo SEI, destinatário e máscara de CPF (LGPD). De lá, você baixa o PDF, copia HTML limpo para o SEI, registra na Central de Documentos e envia direto ao Docs PMRC. Ao concluir, clique em "Finalizar Folha" (Admin RH pode reabrir se precisar) e baixe o "Pacote 4 PDFs Transparência (.zip)".',
      },
      {
        titulo: '5. Estagiários, Contratos, Teto 24 meses / PcD e Tutores',
        descricao:
          'Nas abas "Estagiários & Contratos" e "Tutores / Supervisores", mantenha os termos de compromisso e supervisores atualizados (Lei nº 11.788/2008). O SGRH alerta automaticamente quando um contrato aproxima-se do limite legal de 24 meses no CNPJ (com exceção automática para PcD) e gera Carta de Apresentação em 1 clique.',
      },
    ],
    dicaOuro:
      'Marque "Mascarar CPF no relatório (LGPD)" no Estúdio do Memorando e nos relatórios de Transparência sempre que o documento for publicado no Portal da Transparência.',
    passosTour: [
      {
        alvo: 'nav-estagios',
        titulo: 'Módulo Estágios (CIEE)',
        texto: 'Acesse a gestão completa de frequência, folha de pagamento, contratos e tutores.',
      },
      {
        alvo: 'btn-estagios-folhas-branco',
        titulo: 'Folhas em Branco (PDF)',
        texto: 'Gere o PDF das folhas mensais com feriados de Rio Claro para coleta nas Secretarias.',
      },
      {
        alvo: 'btn-estagios-carregar-ativos',
        titulo: 'Carregar Ativos (30d)',
        texto: 'Preencha todos os estagiários ativos remunerados da competência em 1 clique.',
      },
      {
        alvo: 'btn-estagios-memorando',
        titulo: 'Estúdio do Memorando de Pagamento',
        texto: 'Visualize o PDF ao vivo, copie HTML para o SEI, registre na Central e envie ao Docs PMRC.',
      },
    ],
  },
  {
    id: 'concursos',
    titulo: 'Concursos & Posse',
    resumo: 'Gestão de editais, fotos 3x4 sob demanda no Drive do RH e investidura com ponte SGEP.',
    icon: Users,
    passos: [
      {
        titulo: '1. Localizar candidatos e fotos 3x4 automáticas (Drive do RH)',
        descricao:
          'Acesse Concursos e Posse, selecione o Edital e filtre por cargo, nome ou status. Com o Google Drive conectado à pasta compartilhada oficial do RH, as fotos 3x4 dos candidatos visíveis na tela são carregadas automaticamente sob demanda — sem varrer milhares de arquivos desnecessários.',
      },
      {
        titulo: '2. Conferir Dossiê e travas de comparecimento',
        descricao:
          'Clique no candidato para abrir o Dossiê completo. O sistema impede marcar simultaneamente "Compareceu" e "Não compareceu", garantindo consistência do histórico e das estatísticas do edital.',
      },
      {
        titulo: '3. Registrar Posse e Ponte SGEP (36 meses)',
        descricao:
          'Após entrega da documentação admissional, registre a Posse e Exercício. O sistema atualiza o saldo de vagas ocupadas do cargo e prepara o marco legal de 36 meses do Estágio Probatório (SGEP).',
      },
    ],
    dicaOuro:
      'Use Configurações → Cargos & Vagas e Convocações → Processos / Pleitos para conferir o Saldo Futuro antes de abrir novos lotes.',
    passosTour: [
      {
        alvo: 'nav-concursos',
        titulo: 'Concursos e Posse',
        texto: 'Consulte candidatos, fotos 3x4 automáticas do Drive do RH e registre posses.',
      },
      {
        alvo: 'nav-configuracoes',
        titulo: 'Tabela Cargos & Vagas',
        texto: 'Consulte e edite o quadro de vagas e o saldo futuro em Configurações → Cargos & Vagas.',
      },
    ],
  },
  {
    id: 'convocacoes',
    titulo: 'Convocações & Cotas',
    resumo: 'Alternância legal entre Ampla Concorrência, Cota Racial e PcD, lotes e telegramas.',
    icon: Megaphone,
    passos: [
      {
        titulo: '1. Selecionar Edital e Cargo',
        descricao:
          'Na aba Convocações, escolha o Edital e o Cargo desejado para visualizar o carrossel de vagas e a ordem legal de chamamento.',
      },
      {
        titulo: '2. Verificar alternância de cotas',
        descricao:
          'O SGRH calcula automaticamente a alternância entre Ampla, Cota Racial e PcD e permite acionar a análise inteligente da fila antes de emitir o edital de convocação.',
      },
      {
        titulo: '3. Registrar comparecimento ou desistência',
        descricao:
          'Registre o desfecho do candidato (Compareceu, Não Compareceu ou Desistente). Em caso de desistência em cota, o sistema preserva a vaga para o próximo classificado da respectiva lista.',
      },
    ],
    dicaOuro:
      'Gere o Termo de Comparecimento, Termo de Desistência e Telegrama Correios em 1 clique pela Central de Documentos.',
    passosTour: [
      {
        alvo: 'nav-convocacoes',
        titulo: 'Rotina de Convocações',
        texto: 'Acompanhe o carrossel de vagas, alternância de cotas e registros de comparecimento.',
      },
    ],
  },
  {
    id: 'documentos',
    titulo: 'Central de Documentos',
    resumo: '35 formulários e relatórios PMRC com visualizador PDF na tela, 4 kits ZIP e HTML SEI.',
    icon: FileText,
    passos: [
      {
        titulo: '1. Estúdio & Visualizador (35 Modelos PMRC)',
        descricao:
          'Escolha a categoria (Cartas/Checklists, Declarações/Termos, Convocações/Memos, Estágios ou Serviços Comunitários), selecione o candidato/estagiário e veja o PDF oficial com Brasão de Rio Claro renderizado ao vivo na tela.',
      },
      {
        titulo: '2. 4 Pacotes ZIP em 1 clique',
        descricao:
          'Na barra superior do Estúdio, clique em um dos 4 kits (Kit Posse Efetivo / Admissional, Kit Contrato Temporário, Kit Convocação & Heteroidentificação ou Kit Estágios & Transparência) para baixar todos os PDFs prontos em um único arquivo ZIP.',
      },
      {
        titulo: '3. Expediente Livre, HTML SEI e Registro na Central',
        descricao:
          'Use "Expediente Livre" para redigir Portarias, Certidões de Tempo de Serviço (CTS), Despachos ou Ofícios sob medida. Clique em "HTML SEI" para colar sem formatação quebrada no editor do SEI, ou "Registrar" para salvar no histórico do Firestore.',
      },
    ],
    dicaOuro:
      'Sempre preencha o campo "Processo SEI (NUP)" antes de gerar ou registrar o expediente para que ele já conste no cabeçalho oficial e no envio ao Docs PMRC.',
    passosTour: [
      {
        alvo: 'nav-documentos',
        titulo: 'Central de Documentos',
        texto: 'Acesse o Estúdio com 35 modelos e o histórico de Expedientes Salvos.',
      },
      {
        alvo: 'btn-kits-zip',
        titulo: 'Pacotes ZIP em 1 Clique',
        texto: 'Baixe dossiês completos em ZIP sem precisar emitir cada PDF individualmente.',
      },
      {
        alvo: 'btn-copiar-sei',
        titulo: 'HTML Limpo para o SEI',
        texto: 'Copie o texto estruturado pronto para colar diretamente no editor do SEI.',
      },
      {
        alvo: 'btn-enviar-docs-pmrc',
        titulo: 'Enviar ao Docs PMRC',
        texto: 'Transmita o PDF oficial ao sistema central Docs PMRC com protocolo e SHA-256.',
      },
    ],
  },
  {
    id: 'apenados',
    titulo: 'Serviços Comunitários',
    resumo: 'Acompanhamento de prestadores encaminhados pelo TJ-RJ, frequência e saldo de horas.',
    icon: Scale,
    passos: [
      {
        titulo: '1. Cadastrar o prestador (TJ-RJ)',
        descricao:
          'Informe nome, CPF válido, número do processo judicial, secretaria de lotação, carga horária total da pena e horas semanais previstas.',
      },
      {
        titulo: '2. Lançar frequência mensal',
        descricao:
          'O SGRH exige CPF válido para lançar frequência, somando automaticamente as horas cumpridas e recalculando o saldo restante e a previsão de término.',
      },
      {
        titulo: '3. Emitir ofícios e relatórios para o Juízo',
        descricao:
          'Na Central de Documentos (categoria Serviços Comunitários), gere Ofício de Apresentação, Relatório Mensal de Frequência, Termo de Desistência e Certidão de Cumprimento Integral.',
      },
    ],
    dicaOuro:
      'Mantenha o processo judicial preenchido para sair automaticamente no cabeçalho dos ofícios ao TJ-RJ.',
    passosTour: [
      {
        alvo: 'nav-apenados',
        titulo: 'Serviços Comunitários (TJ-RJ)',
        texto: 'Gerencie prestadores, frequência mensal com validação de CPF e saldo de horas.',
      },
    ],
  },
  {
    id: 'docs_pmrc',
    titulo: 'Integração Docs PMRC',
    resumo: 'Envio direto (PMRC-BRIDGE v1) e contingência offline (.pmrc.json) com integridade SHA-256.',
    icon: Send,
    passos: [
      {
        titulo: '1. Conferir dados e clicar em "Docs PMRC"',
        descricao:
          'No Visualizador de PDF, na lista de Expedientes Salvos ou direto no Estúdio do Memorando de Pagamento de Estágios, clique em "Docs PMRC". A janela exibe o status ao vivo do servidor central e permite revisar Categoria de Origem, Tipo Sugerido, Processo SEI e Dados Estruturados.',
      },
      {
        titulo: '2. Envio Direto com Protocolo e SHA-256',
        descricao:
          'Clique em "Enviar ao Docs PMRC". O servidor SGRH envia o documento + PDF (até 8 MB) de forma autenticada ao Docs PMRC, grava o Protocolo oficial no registro e exibe o selo verde "Enviado ao Docs PMRC" para evitar duplicidade.',
      },
      {
        titulo: '3. Contingência offline (.pmrc.json)',
        descricao:
          'Se a chave INTEGRACAO_API_KEY ainda não estiver configurada ou o destino estiver em manutenção, clique em ".pmrc.json" para baixar o pacote PMRC_BRIDGE_V1 (com PDF embutido se <= 4 MB) e importar manualmente no Docs PMRC.',
      },
    ],
    dicaOuro:
      'A chave INTEGRACAO_API_KEY deve ser idêntica em Settings → Secrets tanto no SGRH quanto no Docs PMRC.',
    passosTour: [
      {
        alvo: 'nav-documentos',
        titulo: 'Central de Documentos',
        texto: 'Abra um documento no Estúdio ou em Expedientes Salvos para enviar ao Docs PMRC.',
      },
      {
        alvo: 'btn-enviar-docs-pmrc',
        titulo: 'Enviar ao Docs PMRC',
        texto: 'Transmite o documento via PMRC-BRIDGE v1 com retorno de protocolo e SHA-256.',
      },
      {
        alvo: 'btn-exportar-pmrc-json',
        titulo: 'Contingência (.pmrc.json)',
        texto: 'Exporta o pacote portátil para importação manual caso a ponte online esteja offline.',
      },
    ],
  },
  {
    id: 'lgpd_admin',
    titulo: 'LGPD & Administração',
    resumo: 'Escudo LGPD de 11 categorias, perfis RBAC, feriados de Rio Claro e auditoria.',
    icon: ShieldCheck,
    passos: [
      {
        titulo: '1. Escudo LGPD Reversível na Ajuda IA',
        descricao:
          'Antes de qualquer consulta à IA, 11 categorias de dados pessoais (CPF, CNPJ, e-mail, telefone, RG, CNS/SUS, PIS/NIS, dados bancários/PIX, endereço, CEP e termos manuais) são mascaradas automaticamente. Conteúdo sensível (CID/laudos, contracheque individual, PAD, Segredo de Justiça ou menores) é bloqueado ainda no navegador.',
      },
      {
        titulo: '2. Controle de Acessos (RBAC)',
        descricao:
          'Novos usuários precisam ser aprovados pelo Administrador RH em Configurações → Usuários RBAC, definindo exatamente quais módulos podem acessar (Admin RH, Concursos, Estágios, Comunitário ou Consulta Secretaria).',
      },
      {
        titulo: '3. Feriados Municipais, Assinantes, Temas e Trilha LGPD',
        descricao:
          'Em Configurações, sincronize os feriados municipais e nacionais (usados automaticamente nas Folhas de Frequência e no Calendário Diário de Estágios), atualize os assinantes oficiais dos documentos, personalize o tema visual e consulte a Trilha de Auditoria LGPD.',
      },
    ],
    dicaOuro:
      'Todas as emissões de PDF, fechamentos de folha, integrações e alterações sensíveis ficam registradas na Trilha de Auditoria LGPD.',
    passosTour: [
      {
        alvo: 'nav-configuracoes',
        titulo: 'Configurações, Feriados e LGPD',
        texto: 'Gerencie perfis RBAC, feriados de Rio Claro, assinantes oficiais e auditoria.',
      },
    ],
  },
];

const FAQ_ITEMS: Array<{ pergunta: string; resposta: string; categoria: string }> = [
  {
    categoria: 'Estágios & Folha',
    pergunta: 'Como fazer o lançamento mensal de frequência e gerar o Memorando de Pagamento dos estagiários?',
    resposta:
      'Em Estágios (CIEE) → aba Frequência & Folha: (1) selecione ou crie a Competência Mensal com o Processo SEI; (2) clique em "Carregar Ativos (30d)" para puxar todos os estagiários ativos; (3) marque o ponto recebido ("Recebido" ou "Receber Ponto Visíveis"), ajuste dias/faltas/recesso na grade ou na gaveta "Calendário" e clique em "Salvar Alterações"; (4) clique em "Memorando de Pagamento" para conferir o PDF ao vivo, baixar, copiar HTML SEI, registrar na Central ou enviar ao Docs PMRC.',
  },
  {
    categoria: 'Estágios & Folha',
    pergunta: 'Como funciona o Calendário Diário (P, F, J, R) e os feriados de Rio Claro nos Estágios?',
    resposta:
      'Na linha de qualquer estagiário, clique em "Calendário" para abrir o mês dia a dia. Os feriados nacionais e municipais de Rio Claro (configurados em Configurações) já aparecem destacados. Marque cada dia como P (Presente), F (Falta), J (Justificada) ou R (Recesso) ou use os atalhos "Mês Integral (30d)", "15d Recesso" e "30d Recesso" para preencher dias trabalhados, faltas e recesso automaticamente.',
  },
  {
    categoria: 'Estágios & Folha',
    pergunta: 'Como imprimir folhas de frequência em branco para as Secretarias assinarem?',
    resposta:
      'Na aba Frequência & Folha de Estágios, selecione a competência desejada e clique em "Folhas em Branco (PDF)". O sistema gera um PDF pronto para impressão contendo todos os estagiários ativos (ou filtrados por Secretaria) já com o calendário e feriados de Rio Claro do mês.',
  },
  {
    categoria: 'Estágios & Folha',
    pergunta: 'Finalizei a folha de estágio por engano. É possível reabrir?',
    resposta:
      'Sim. Quando a competência está finalizada (travada para auditoria), usuários com perfil Administrador RH visualizam o botão "Reabrir Folha" na barra superior da competência para destravar edições e gerar um novo Memorando de Pagamento.',
  },
  {
    categoria: 'Estágios & Folha',
    pergunta: 'Como funciona o limite de 24 meses de estágio?',
    resposta:
      'Conforme a Lei nº 11.788/2008, o estágio no mesmo CNPJ tem limite máximo de 24 meses, exceto para estagiários PcD (Pessoa com Deficiência). O SGRH alerta automaticamente no painel e na aba Estagiários & Contratos.',
  },
  {
    categoria: 'Docs PMRC',
    pergunta: 'Qual a diferença entre "Enviar ao Docs PMRC" e "Exportar Pacote (.pmrc.json)"?',
    resposta:
      '"Enviar ao Docs PMRC" transmite o documento e o PDF (até 8 MB) diretamente do servidor do SGRH para o Docs PMRC e devolve o Protocolo e Hash SHA-256 na hora. "Exportar Pacote (.pmrc.json)" gera um arquivo portátil offline (PMRC_BRIDGE_V1) para importação manual caso a chave INTEGRACAO_API_KEY ainda não esteja configurada.',
  },
  {
    categoria: 'Docs PMRC',
    pergunta: 'Como sei se um documento já foi enviado ao Docs PMRC?',
    resposta:
      'Após o envio bem-sucedido, o SGRH salva o protocolo localmente e no Firestore, exibindo o selo verde "Enviado ao Docs PMRC (Prot. ...)" tanto no Estúdio quanto na lista de Expedientes Salvos e no Estúdio do Memorando de Estágios.',
  },
  {
    categoria: 'Docs PMRC',
    pergunta: 'Apareceu erro 401 ou 503 ao enviar para o Docs PMRC. O que fazer?',
    resposta:
      'Erro 503 indica que INTEGRACAO_API_KEY não está configurada em Settings → Secrets; erro 401 indica que a chave está diferente entre o SGRH e o Docs PMRC. Enquanto ajusta a chave, use "Exportar Pacote (.pmrc.json)".',
  },
  {
    categoria: 'Ajuda IA & LGPD',
    pergunta: 'Meus dados ou CPFs de servidores são enviados para a IA externa?',
    resposta:
      'Não. O Escudo LGPD mascara automaticamente 11 categorias de dados pessoais (CPF, RG, e-mail, telefone, endereço, dados bancários, PIS/NIS, CNS etc.) ainda no seu navegador antes do envio, e restaura apenas localmente na sua tela.',
  },
  {
    categoria: 'Ajuda IA & LGPD',
    pergunta: 'Por que a Ajuda IA bloqueou minha mensagem com aviso de risco ALTO?',
    resposta:
      'Por conformidade com a LGPD, ECA e CPC, o sistema bloqueia automaticamente textos que contenham laudos médicos/CID, contracheques individuais, processos disciplinares (PAD/sindicância), segredo de justiça ou dados identificáveis de menores. Reformule a dúvida de forma genérica.',
  },
  {
    categoria: 'Ajuda IA & LGPD',
    pergunta: 'Como funcionam os "Balões Piscando" do Guia Visual?',
    resposta:
      'Quando você pergunta "como fazer" algo na Ajuda IA (ou clica em "Mostrar na tela (Guia visual)" dentro deste Guia), o SGRH ilumina o botão exato na tela e avança passo a passo automaticamente quando você clica.',
  },
  {
    categoria: 'Ajuda IA & LGPD',
    pergunta: 'O botão "Ajuda IA" ficou em cima de um campo. Posso mover?',
    resposta:
      'Sim! Tanto o botão flutuante "Ajuda IA" quanto a janela de chat são livremente arrastáveis por mouse ou toque. Dê um duplo clique no cabeçalho do chat (ou clique no ícone de restaurar) para voltar ao canto padrão.',
  },
  {
    categoria: 'Documentos & SEI',
    pergunta: 'Como colar um documento do SGRH no SEI sem perder a formatação?',
    resposta:
      'Clique no botão "HTML SEI" no Visualizador de PDF, na tabela de Expedientes Salvos ou no Estúdio do Memorando de Estágios e cole (Ctrl+V) diretamente no editor de documentos do SEI.',
  },
  {
    categoria: 'Concursos & Fotos',
    pergunta: 'Como funciona o carregamento automático das fotos 3x4 do Google Drive do RH?',
    resposta:
      'Quando você conecta sua conta ao Google Drive com acesso à pasta compartilhada oficial de Fotos do RH, o SGRH carrega automaticamente sob demanda apenas as fotos 3x4 dos candidatos que estão visíveis na tela naquele momento — evitando varrer milhares de arquivos e mantendo a navegação rápida.',
  },
  {
    categoria: 'Concursos & Posse',
    pergunta: 'Por que o sistema bloqueia marcar "Compareceu" e "Não compareceu" juntos?',
    resposta:
      'É uma trava de integridade do SGRH para evitar inconsistências no histórico de convocação e na contagem de vagas do edital.',
  },
  {
    categoria: 'Serviços Comunitários',
    pergunta: 'Por que não consigo lançar frequência de um apenado?',
    resposta:
      'O SGRH exige CPF válido cadastrado no registro do prestador de serviços à comunidade antes de liberar o lançamento de frequência mensal.',
  },
  {
    categoria: 'Importador & PWA',
    pergunta: 'Posso importar bancos do sistema legado em Microsoft Access e instalar o SGRH no PC?',
    resposta:
      'Sim! No menu "Importar Planilhas / Access", o SGRH aceita arquivos Excel, CSV e Microsoft Access (.accdb e .mdb de até 200 MB). Além disso, o SGRH é um PWA instalável: clique no ícone de instalação na barra do navegador para usá-lo como aplicativo.',
  },
  {
    categoria: 'Acessos & Perfis',
    pergunta: 'Não consigo ver determinado módulo ou aprovar usuários. Por quê?',
    resposta:
      'O acesso segue o perfil RBAC atribuído à sua conta. Caso precise de acesso a outro módulo ou permissão administrativa, solicite ao Administrador de RH no DRH / Secretaria Municipal de Administração.',
  },
];

export function GuiaAjudaModal({
  aberto,
  onClose,
  activeSection,
  screenTitle,
  screenSummary,
  perfil,
  onNotify,
}: GuiaAjudaModalProps) {
  const { dicasAtivas, reativarDicas, iniciarTourGuiado } = useHelpGuide();
  const [aba, setAba] = useState<AbaGuiaId>('ia');
  const [buscaFaq, setBuscaFaq] = useState('');
  const [gerandoManual, setGerandoManual] = useState(false);

  const faqFiltrado = useMemo(() => {
    const termo = buscaFaq.trim().toLowerCase();
    if (!termo) return FAQ_ITEMS;
    return FAQ_ITEMS.filter(
      (item) =>
        item.pergunta.toLowerCase().includes(termo) ||
        item.resposta.toLowerCase().includes(termo) ||
        item.categoria.toLowerCase().includes(termo)
    );
  }, [buscaFaq]);

  if (!aberto) return null;

  const secaoAtual = SECOES_MANUAL.find((s) => s.id === aba);

  function handleReativarDicas() {
    reativarDicas();
    onNotify('sucesso', 'Dicas flutuantes reativadas! Passe o mouse sobre os botões para vê-las.');
  }

  function handleIniciarTourSecao(passos: PassoGuiadoIA[]) {
    if (!passos.length) return;
    iniciarTourGuiado(passos);
    onClose();
  }

  async function handleImprimirSalvarManualA4() {
    setGerandoManual(true);
    try {
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageW = 210;
      const pageH = 297;
      const margin = 16;
      const contentW = pageW - margin * 2;
      let y = 16;

      const brasao = await carregarBrasaoPmrc();

      const drawHeader = (pagina: number) => {
        if (pagina === 1) {
          doc.setFillColor(23, 37, 84);
          doc.rect(0, 0, pageW, 34, 'F');
          if (brasao) {
            try {
              doc.addImage(brasao, 'PNG', margin, 5, 19, 24);
            } catch {
              // ignora se brasão indisponível
            }
          }
          doc.setTextColor(255, 255, 255);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(12);
          doc.text('PREFEITURA MUNICIPAL DE RIO CLARO – RJ', margin + (brasao ? 24 : 0), 13);
          doc.setFontSize(9.5);
          doc.setFont('helvetica', 'normal');
          doc.text(
            'Secretaria Municipal de Administração • Departamento de Recursos Humanos (DRH)',
            margin + (brasao ? 24 : 0),
            19.5
          );
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(11);
          doc.setTextColor(252, 211, 77);
          doc.text(
            'MANUAL OFICIAL DO SERVIDOR — SGRH (SISTEMA DE GESTÃO DE RH)',
            margin + (brasao ? 24 : 0),
            27.5
          );
          doc.setTextColor(15, 23, 42);
          y = 42;
        } else {
          doc.setDrawColor(203, 213, 225);
          doc.line(margin, 12, pageW - margin, 12);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(8.5);
          doc.setTextColor(71, 85, 105);
          doc.text('SGRH — Prefeitura Municipal de Rio Claro/RJ • Manual do Servidor', margin, 9.5);
          doc.text(`Página ${pagina}`, pageW - margin, 9.5, { align: 'right' });
          doc.setTextColor(15, 23, 42);
          y = 19;
        }
      };

      const drawFooter = () => {
        doc.setDrawColor(226, 232, 240);
        doc.line(margin, pageH - 13, pageW - margin, pageH - 13);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(100, 116, 139);
        doc.text(
          `Emitido via SGRH-PMRC em ${new Date().toLocaleDateString('pt-BR')} • Conformidade LGPD (Lei nº 13.709/2018)`,
          margin,
          pageH - 8.5
        );
        doc.setTextColor(15, 23, 42);
      };

      let pageNum = 1;
      drawHeader(pageNum);

      const ensureSpace = (neededMm: number) => {
        if (y + neededMm > pageH - 18) {
          drawFooter();
          doc.addPage();
          pageNum += 1;
          drawHeader(pageNum);
        }
      };

      // Introdução
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      const introLines = doc.splitTextToSize(
        'Este manual reúne os procedimentos oficiais do Sistema de Gestão de Recursos Humanos (SGRH) da Prefeitura Municipal de Rio Claro – RJ: Painel Executivo, Cargos e Pleitos (Saldo Futuro), Importador Excel/CSV/Access (.accdb/.mdb), Estágios CIEE (Frequência, Calendário Diário, Lançamento em Lote e Estúdio do Memorando de Pagamento), Concursos com fotos 3x4 sob demanda no Drive do RH, Convocações, Central de Documentos (35 modelos e 4 kits ZIP), Serviços Comunitários (TJ-RJ), integração Docs PMRC (PMRC-BRIDGE v1), PWA e Escudo LGPD.',
        contentW
      );
      doc.text(introLines, margin, y);
      y += introLines.length * 4.8 + 4;

      // Seções do Manual
      for (const secao of SECOES_MANUAL) {
        ensureSpace(24);
        doc.setFillColor(239, 246, 255);
        doc.setDrawColor(191, 219, 254);
        doc.roundedRect(margin, y, contentW, 9, 1.5, 1.5, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10.5);
        doc.setTextColor(30, 58, 138);
        doc.text(secao.titulo.toUpperCase(), margin + 3, y + 6);
        doc.setTextColor(15, 23, 42);
        y += 12.5;

        for (const p of secao.passos) {
          const descLines = doc.splitTextToSize(p.descricao, contentW - 4);
          ensureSpace(7 + descLines.length * 4.4);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(9.2);
          doc.text(p.titulo, margin + 2, y);
          y += 4.5;
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8.8);
          doc.setTextColor(51, 65, 85);
          doc.text(descLines, margin + 2, y);
          doc.setTextColor(15, 23, 42);
          y += descLines.length * 4.3 + 2.5;
        }

        const dicaLines = doc.splitTextToSize(`Dica prática: ${secao.dicaOuro}`, contentW - 6);
        ensureSpace(dicaLines.length * 4.2 + 6);
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(8.5);
        doc.setTextColor(30, 64, 175);
        doc.text(dicaLines, margin + 3, y);
        doc.setTextColor(15, 23, 42);
        y += dicaLines.length * 4.2 + 5;
      }

      // FAQ Resumido
      ensureSpace(22);
      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(margin, y, contentW, 9, 1.5, 1.5, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(15, 23, 42);
      doc.text('PERGUNTAS FREQUENTES (FAQ DO SERVIDOR)', margin + 3, y + 6);
      y += 13;

      for (const item of FAQ_ITEMS) {
        const qLines = doc.splitTextToSize(`• ${item.pergunta}`, contentW - 2);
        const aLines = doc.splitTextToSize(item.resposta, contentW - 5);
        ensureSpace(qLines.length * 4.4 + aLines.length * 4.2 + 5);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.8);
        doc.text(qLines, margin + 1, y);
        y += qLines.length * 4.3 + 1;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(51, 65, 85);
        doc.text(aLines, margin + 4, y);
        doc.setTextColor(15, 23, 42);
        y += aLines.length * 4.1 + 3;
      }

      drawFooter();

      const pdfBlob = doc.output('blob');
      const nomeArquivo = `Manual_Servidor_SGRH_PMRC_${new Date().toISOString().slice(0, 10)}.pdf`;

      // Salva o PDF A4 e também aciona impressão limpa via iframe oculto (sem window.open!)
      baixarBlob(pdfBlob, nomeArquivo);

      const url = URL.createObjectURL(pdfBlob);
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      iframe.src = url;
      iframe.onload = () => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } catch {
          // PDF já foi baixado acima
        }
        window.setTimeout(() => {
          if (iframe.parentNode) document.body.removeChild(iframe);
          URL.revokeObjectURL(url);
        }, 60_000);
      };
      document.body.appendChild(iframe);

      onNotify('sucesso', `Manual A4 (${nomeArquivo}) gerado para impressão e salvo em PDF!`);
    } catch (err) {
      onNotify('erro', err instanceof Error ? err.message : 'Erro ao gerar Manual A4 em PDF.');
    } finally {
      setGerandoManual(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[1px] flex items-center justify-center p-2.5 sm:p-5"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label="Guia de Orientações e Ajuda ao Servidor"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl h-[90vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
      >
        {/* Cabeçalho */}
        <div className="px-5 py-4 bg-blue-950 text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-400 text-blue-950 flex items-center justify-center shrink-0">
              <BookOpen className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold truncate">
                Guia de Orientações &amp; Ajuda ao Servidor — SGRH
              </h2>
              <p className="text-xs text-blue-200 truncate">
                Prefeitura Municipal de Rio Claro – RJ • Assistente IA, Passo a Passo, FAQ e Manual A4
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleReativarDicas}
              className="px-3 py-1.5 text-xs font-semibold text-amber-200 bg-blue-900 hover:bg-blue-800 border border-blue-700 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Lightbulb className="w-3.5 h-3.5" />
              {dicasAtivas ? 'Reiniciar dicas flutuantes' : 'Reativar dicas flutuantes'}
            </button>

            <button
              type="button"
              disabled={gerandoManual}
              onClick={() => void handleImprimirSalvarManualA4()}
              className="px-3 py-1.5 text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              {gerandoManual ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Printer className="w-3.5 h-3.5" />
              )}
              Imprimir / Salvar Manual A4 (PDF)
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar Guia de Ajuda"
              className="p-1.5 rounded-lg text-blue-200 hover:text-white hover:bg-blue-900"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Navegação por Abas */}
        <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50 flex items-center gap-1.5 overflow-x-auto shrink-0">
          <button
            type="button"
            onClick={() => setAba('ia')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              aba === 'ia'
                ? 'bg-blue-900 text-white'
                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            Pergunte à IA
          </button>

          {SECOES_MANUAL.map((sec) => {
            const Icon = sec.icon;
            const active = aba === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => setAba(sec.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-blue-900 text-white'
                    : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {sec.titulo}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setAba('faq')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              aba === 'faq'
                ? 'bg-blue-900 text-white'
                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
            }`}
          >
            <HelpCircle className="w-3.5 h-3.5" />
            FAQ ({FAQ_ITEMS.length})
          </button>
        </div>

        {/* Conteúdo da Aba Selecionada */}
        <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
          {aba === 'ia' && (
            <AjudaAssistenteIA
              activeSection={activeSection}
              screenTitle={screenTitle}
              screenSummary={screenSummary}
              perfil={perfil}
              modo="modal"
              onIniciarTourCallback={onClose}
            />
          )}

          {secaoAtual && (
            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-900 border border-blue-200 flex items-center justify-center shrink-0">
                    <secaoAtual.icon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-lg font-bold text-slate-900">{secaoAtual.titulo}</h3>
                    <p className="text-sm text-slate-600 mt-0.5">{secaoAtual.resumo}</p>
                  </div>
                </div>

                {secaoAtual.passosTour && secaoAtual.passosTour.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleIniciarTourSecao(secaoAtual.passosTour ?? [])}
                    className="px-3.5 py-2 text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    Mostrar na tela (Guia visual)
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3.5">
                {secaoAtual.passos.map((passo) => (
                  <div
                    key={passo.titulo}
                    className="border border-slate-200 rounded-xl p-4 bg-slate-50/50 space-y-1.5"
                  >
                    <h4 className="text-sm font-bold text-blue-950">{passo.titulo}</h4>
                    <p className="text-sm text-slate-700 leading-relaxed">{passo.descricao}</p>
                  </div>
                ))}
              </div>

              <div className="border border-amber-200 bg-amber-50/80 rounded-xl p-4 flex items-start gap-2.5 text-sm text-amber-950">
                <Briefcase className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold">Dica prática do DRH: </span>
                  {secaoAtual.dicaOuro}
                </div>
              </div>
            </div>
          )}

          {aba === 'faq' && (
            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              <div className="relative max-w-xl">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={buscaFaq}
                  onChange={(e) => setBuscaFaq(e.target.value)}
                  placeholder="Pesquisar dúvida no FAQ em tempo real (ex.: Estágios, Calendário, Memorando, Docs PMRC, LGPD, Drive)..."
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                />
              </div>

              <div className="space-y-3">
                {faqFiltrado.map((item) => (
                  <div
                    key={item.pergunta}
                    className="border border-slate-200 rounded-xl p-4 bg-white space-y-1.5"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h4 className="text-sm font-bold text-slate-900">{item.pergunta}</h4>
                      <span className="text-[11px] font-semibold text-blue-900/75 shrink-0">
                        {item.categoria}
                      </span>
                    </div>
                    <p className="text-sm text-slate-600 leading-relaxed">{item.resposta}</p>
                  </div>
                ))}
                {faqFiltrado.length === 0 && (
                  <p className="text-sm text-slate-500 py-8 text-center">
                    Nenhuma dúvida encontrada para "{buscaFaq}". Experimente perguntar na aba{' '}
                    <strong>Pergunte à IA</strong>.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
