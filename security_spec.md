# Especificação de Segurança Firestore — Sistema de Gerenciamento do RH (Prefeitura de Rio Claro/RJ)

## 1. Invariantes de Dados (Os Oito Pilares)
1. **Master Gate Relacional**: Nenhum subdocumento (`solicitacoes/{id}/itens`, `estagiarios/{id}/contratos`, `folhas_estagio/{id}/lancamentos`, `apenados/{id}/frequencias`, `apenados/{id}/documentos`) pode ser criado ou atualizado sem que o documento pai exista e que a chave estrangeira (`solicitacaoId`, `estagiarioId`, `folhaId`, `apenadoId`) corresponda exatamente ao segmento da rota.
2. **Validação Estrita (Anti-Update-Gap)**: Todo `create` e `update` executa `isValid[Entity](incoming())`, validando tipos, limites de tamanho (`.size()`), regex de IDs/CPFs/datas e lista exata de chaves (`hasAll` + `hasOnly` no create; `affectedKeys().hasOnly(...)` no update).
3. **Proteção contra ID Poisoning**: Todo `get`, `create`, `update` e `delete` exige `isValidId(docId)` (`^[a-zA-Z0-9_\-]+$`, `<= 128` caracteres).
4. **Identidade em Camadas (RBAC + E-mail Verificado)**: Nenhum acesso é concedido apenas por `isSignedIn()`. Todo usuário exige `request.auth.token.email_verified == true` e papel ativo na coleção `usuarios/{uid}` (ou e-mail bootstrap do administrador verificado). Nenhum usuário não-admin pode alterar o próprio `perfil` ou `ativo`.
5. **Isolamento de PII (LGPD)**: Perfis em `usuarios/{uid}` são restritos ao próprio titular ou `admin_rh`. Coleções contendo CPF/dados pessoais (`candidatos`, `estagiarios`, `apenados`, `servidores_admissoes`) só são acessíveis aos operadores do respectivo módulo ou `admin_rh`. Usuários `consulta_secretaria` só enxergam `solicitacoes` cuja `secretaria` coincide com a sua própria.
6. **Trava de Estado Terminal**: Quando uma folha de estágio (`folhas_estagio/{folhaId}`) atinge `status == 'finalizada'`, seus cabeçalhos e lançamentos ficam bloqueados para edição por operadores (somente `admin_rh` pode retificar).
7. **Regra de Negócio no Banco (Exclusividade Mútua)**: Um candidato não pode ter `naoCompareceu == true` simultaneamente com `compareceu == true` ou `documentacaoOk == true`.
8. **Integridade Temporal & Trilha Imutável**: `createdAt` e `updatedAt` exigem `request.time`; `createdAt` e `createdBy` são imutáveis após a criação; `audit_logs` é estritamente `append-only` (`allow update, delete: if false`).

## 2. "Dirty Dozen" — 12 Payloads Adversariais (Todos devem retornar PERMISSION_DENIED)
1. **Escalação de Privilégio (Self-Assigned Role)**: Usuário comum cria `/usuarios/{uid}` com `perfil: "admin_rh"`.
2. **Email Spoofing**: Token com `email: "augustojunior8@gmail.com"`, porém `email_verified: false`.
3. **Shadow Update (Ghost Field)**: Operador atualiza `/candidatos/{id}` injetando campo fantasma `isVerified: true`.
4. **ID Poisoning**: Requisição `create` em `/estagiarios/{id}` com ID de 200 caracteres ou caracteres especiais (`../admin`).
5. **Vazamento de PII (Listagem de Usuários)**: `operador_estagios` tenta `list` em `/usuarios` ou `get` no perfil de outro servidor.
6. **Cross-Module Leak**: `operador_comunitario` tenta ler `/candidatos` ou `/folhas_estagio`.
7. **Cross-Secretaria Leak**: `consulta_secretaria` (Educação) tenta ler `/solicitacoes/{id}` da Secretaria de Saúde.
8. **Orphaned Subcollection Write**: Criação de `/estagiarios/inexistente/contratos/c1` sem documento pai existente.
9. **State Shortcutting / Violação de Folha Finalizada**: `operador_estagios` tenta editar `/folhas_estagio/{id}/lancamentos/{l1}` quando a folha pai está `status: "finalizada"`.
10. **Contradição Lógica de Presença**: Criação/atualização de `/candidatos/{id}` com `naoCompareceu: true` e `compareceu: true`.
11. **Falsificação de Timestamp / Imutabilidade**: Atualização de `/apenados/{id}` tentando alterar `createdBy` ou enviar `updatedAt` diferente de `request.time`.
12. **Adulteração da Trilha LGPD**: Qualquer usuário (inclusive `admin_rh`) tenta `update` ou `delete` em `/audit_logs/{logId}`.
