# DOSSIÊ TÉCNICO — SISTEMA ACCESS 2010 (RH)
Gerado em: 06/12/2026, 12:25:16
Stack alvo: Next.js + Tailwind CSS + Firebase (Firestore + Auth)

## NOTAS DO USUÁRIO
voce tem a liberdade de montar o desing, layout,

## MAPA DE PRINTS
- 01_Banco_e_outros_recursos.png → Banco e outros recursos
- 02_tela_abertura_sistema_2.png → tela abertura sistema 2
- 03_candidatos_pleitos.png → candidatos pleitos
- 04_tela_abertura_sistema_3.png → tela abertura sistema 3
- 05_Central_de_documentos.png → Central de documentos
- 06_tela_abertura_sistema.png → tela abertura sistema
- 07_tela_servi_os_comunit_rios_2.png → tela serviços comunitários 2
- 08_tela_servi_os_comunit_rios_3.png → tela serviços comunitários 3
- 09_tela_servi_os_comunit_rios.png → tela serviços comunitários


## ARQUIVO: 01_Tabelas.txt

```
Tipos DAO: 1=Sim/Nao 2=Byte 3=Inteiro 4=Long(ID) 5=Moeda 6=Single 7=Double 8=Data/Hora 10=Texto 11=OLE 12=Memo 15=GUID 20=Decimal

TABELA: Apenados  [VINCULADA: ;DATABASE=C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb] | Registros: 243
  - CÓD | tipo=4 | tam=4 | obrig=Falso | padrao=GenUniqueID() | regra= | desc= | combo=
  - processoPMRC | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - processoPJ | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - nome | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - endereço | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - dtNascimento | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - pena | tipo=12 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - localPrestação | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - RecebidaFrequencia | tipo=1 | tam=1 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ChefiaImediata | tipo=10 | tam=50 | obrig=Falso | padrao= | regra= | desc= | combo=
  - DtInicio | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - enviadaCarta | tipo=1 | tam=1 | obrig=Falso | padrao= | regra= | desc= | combo=
  - enviadaApresentação | tipo=1 | tam=1 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ofícioTJ | tipo=10 | tam=50 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ofícioPMRC | tipo=10 | tam=50 | obrig=Falso | padrao= | regra= | desc= | combo=
  - observações | tipo=12 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - rua-num | tipo=10 | tam=250 | obrig=Falso | padrao= | regra= | desc= | combo=
  - cidade-estado | tipo=10 | tam=50 | obrig=Falso | padrao= | regra= | desc= | combo=
  - cep | tipo=10 | tam=50 | obrig=Falso | padrao= | regra= | desc= | combo=
  - bairro | tipo=10 | tam=50 | obrig=Falso | padrao= | regra= | desc= | combo=
  - tempoDaPena | tipo=4 | tam=4 | obrig=Falso | padrao=0 | regra= | desc= | combo=
  - DtFinal | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - status | tipo=10 | tam=50 | obrig=Falso | padrao= | regra= | desc= | combo=
  - telefone | tipo=10 | tam=50 | obrig=Falso | padrao= | regra= | desc= | combo=
  - RG | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Gen_observações | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Gen_pena | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_GUID | tipo=15 | tam=16 | obrig=Falso | padrao=GenGUID() | regra= | desc= | combo=
  - Aen_observações | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Aen_pena | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_ColLineage | tipo=11 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Generation | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Lineage | tipo=11 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CPF | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] PrimaryKey (CÓD,) PK UNICO
  [IDX] processoPMRC (processoPMRC,) UNICO
  [IDX] s_Generation (s_Generation,)
  [IDX] s_GUID (s_GUID,) UNICO

TABELA: Apenados2 | Registros: 242
  - CÓD | tipo=4 | tam=4 | obrig=Falso | padrao=GenUniqueID() | regra= | desc= | combo=
  - processoPMRC | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - processoPJ | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - nome | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - endereço | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - dtNascimento | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - pena | tipo=12 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - localPrestação | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - RecebidaFrequencia | tipo=1 | tam=1 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ChefiaImediata | tipo=10 | tam=50 | obrig=Falso | padrao= | regra= | desc= | combo=
  - DtInicio | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - enviadaCarta | tipo=1 | tam=1 | obrig=Falso | padrao= | regra= | desc= | combo=
  - enviadaApresentação | tipo=1 | tam=1 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ofícioTJ | tipo=10 | tam=50 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ofícioPMRC | tipo=10 | tam=50 | obrig=Falso | padrao= | regra= | desc= | combo=
  - observações | tipo=12 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - rua-num | tipo=10 | tam=250 | obrig=Falso | padrao= | regra= | desc= | combo=
  - cidade-estado | tipo=10 | tam=50 | obrig=Falso | padrao= | regra= | desc= | combo=
  - cep | tipo=10 | tam=50 | obrig=Falso | padrao= | regra= | desc= | combo=
  - bairro | tipo=10 | tam=50 | obrig=Falso | padrao= | regra= | desc= | combo=
  - tempoDaPena | tipo=4 | tam=4 | obrig=Falso | padrao=0 | regra= | desc= | combo=
  - DtFinal | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - status | tipo=10 | tam=50 | obrig=Falso | padrao= | regra= | desc= | combo=
  - telefone | tipo=10 | tam=50 | obrig=Falso | padrao= | regra= | desc= | combo=
  - RG | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Gen_observações | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Gen_pena | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_GUID | tipo=15 | tam=16 | obrig=Falso | padrao=GenGUID() | regra= | desc= | combo=
  - Aen_observações | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Aen_pena | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_ColLineage | tipo=11 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Generation | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Lineage | tipo=11 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CPF | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] PrimaryKey (CÓD,) PK UNICO
  [IDX] processoPMRC (processoPMRC,) UNICO
  [IDX] s_Generation (s_Generation,)
  [IDX] s_GUID (s_GUID,) UNICO

TABELA: Banco  [VINCULADA: ;DATABASE=C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb] | Registros: 98
  - Código | tipo=4 | tam=4 | obrig=Falso | padrao=GenUniqueID() | regra= | desc= | combo=
  - Numeração | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Edital | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Edital-Detalhamento | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Opções | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - data | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Cargos | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Secretarias | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Documento | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Secretários | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - TextoDoc | tipo=12 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_GUID | tipo=15 | tam=16 | obrig=Falso | padrao=GenGUID() | regra= | desc= | combo=
  - s_ColLineage | tipo=11 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Generation | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Lineage | tipo=11 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Status | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ValorEstágio | tipo=5 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ValorTransporte | tipo=5 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ValorCiee | tipo=5 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - meses | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - PrazoContrato | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Sexo | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ano | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Lembretes | tipo=12 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] meses (meses,)
  [IDX] PrimaryKey (Código,) PK UNICO
  [IDX] s_Generation (s_Generation,)
  [IDX] s_GUID (s_GUID,) UNICO

TABELA: Banco2 | Registros: 98
  - Código | tipo=4 | tam=4 | obrig=Falso | padrao=GenUniqueID() | regra= | desc= | combo=
  - Numeração | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Edital | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Edital-Detalhamento | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Opções | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - data | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Cargos | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Secretarias | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Documento | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Secretários | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - TextoDoc | tipo=12 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_GUID | tipo=15 | tam=16 | obrig=Falso | padrao=GenGUID() | regra= | desc= | combo=
  - s_ColLineage | tipo=11 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Generation | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Lineage | tipo=11 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Status | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ValorEstágio | tipo=5 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ValorTransporte | tipo=5 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ValorCiee | tipo=5 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - meses | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - PrazoContrato | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Sexo | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ano | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Lembretes | tipo=12 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] meses (meses,)
  [IDX] PrimaryKey (Código,) PK UNICO
  [IDX] s_Generation (s_Generation,)
  [IDX] s_GUID (s_GUID,) UNICO

TABELA: BaseConcurso  [VINCULADA: ;DATABASE=C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb] | Registros: 5397
  - Identificação | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Identificação2 | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ID INSCRIÇÃO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - INSCRIÇÃO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - INSCRIÇÃO COMPLETA | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NOME | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CPF | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - INSC | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - IDADE | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - IDENT | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Identidade | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - DIGITO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NASC | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ESTADO ONDE NASCEU | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - RNE | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - FILHOS | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - DATA DA EXPEDIÇÃO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ENDERECO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - COMPLEMENTO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - BAIRRO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - MUNICIPIO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - UF | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CEP | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - TEL | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CEL | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - TOTAL | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - POSICAO | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CARGO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ESPECIALIDADE | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - SecratariO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Secretaria | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QtEdital | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CorrespondênciaEnviada | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Acumulação | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NDemitido | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Curriculo | tipo=12 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - email | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ContaBanco | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Compareceu | tipo=1 | tam=1 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Documentação | tipo=1 | tam=1 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Desistente | tipo=1 | tam=1 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Reclassificado | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NãoCompareceu | tipo=1 | tam=1 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_GUID | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_ColLineage | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Generation | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Lineage | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Edital | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Edital-Detalhamento | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Orgão Expedidor | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ESTADO EMISSOR | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - PAÍS ONDE NASCEU | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CIDADE ONDE NASCEU | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Nome da mãe | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ESTADO CIVIL | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Sexo | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Num | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NIS | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Cor da Pele | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Escolaridade | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Vaga PNE 2 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Vaga PNE | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Vaga AFRO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - PNE | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - PCD SITUAÇÃO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CID | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Qual Necessidade Especial? | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Cond Especial | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Qual condição Especial? | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - STATUS | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - TÍTULOS | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CG | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - PORT | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - LSUS | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CTP | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - IDOSO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - OBJETIVA | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Cota Racial | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CARGO 2 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - MAT | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NOTA FINAL | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - TextoDocCandidato | tipo=12 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - COMO FICOU SABENDO DO CERTAME | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ETNIA | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ENVIOU DOCUMENTAÇÃO2 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ENVIOU TITULO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - SITUAÇÃO2 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - SOLICITA NOME SOCIAL | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QUAL NOME SOCIAL | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CIDADE DE TRABALHO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CIDADE DE PROVA | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - PERÍODO DA PROVA | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - SOLICITOU ISENÇÃO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ID DA INSCRIÇÃO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ID DO CADASTRO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - DATA DA APLICAÇÃO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - COD DO CERTAME | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - FOTO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - cli_ima | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Foto Doc F | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Foto Doc V | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CLASS PCD | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CLASS COTA RACIAL | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ProcessoSolicitação | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ProcessoAdmissão | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] CID (CID,)
  [IDX] Edital (Edital,)
  [IDX] EditalCARGOPOSICAO (Edital,CARGO,POSICAO,)
  [IDX] EditalCARGOPOSICAO0 (Edital,CARGO,POSICAO,)
  [IDX] EditalCARGOPOSICAO1 (Edital,CARGO,POSICAO,)
  [IDX] EditalCARGOPOSICAO2 (Edital,CARGO,POSICAO,)
  [IDX] ID DA INSCRIÇÃO (ID DA INSCRIÇÃO,)
  [IDX] ID DO CADASTRO (ID DO CADASTRO,)
  [IDX] ID INSCRIÇÃO (ID INSCRIÇÃO,)
  [IDX] IDADE (IDADE,)
  [IDX] IDENT (IDENT,)
  [IDX] Identidade (Identidade,)
  [IDX] Identificação (Identificação2,)
  [IDX] Identificação1 (Identificação,) PK UNICO
  [IDX] IDOSO (IDOSO,)
  [IDX] INSC (INSC,)
  [IDX] NOME (NOME,)
  [IDX] s_GUID (s_GUID,)

TABELA: BaseConcurso2 | Registros: 5394
  - Identificação | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Identificação2 | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ID INSCRIÇÃO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - INSCRIÇÃO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - INSCRIÇÃO COMPLETA | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NOME | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CPF | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - INSC | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - IDADE | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - IDENT | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Identidade | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - DIGITO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NASC | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ESTADO ONDE NASCEU | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - RNE | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - FILHOS | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - DATA DA EXPEDIÇÃO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ENDERECO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - COMPLEMENTO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - BAIRRO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - MUNICIPIO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - UF | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CEP | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - TEL | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CEL | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - TOTAL | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - POSICAO | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CARGO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ESPECIALIDADE | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - SecratariO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Secretaria | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QtEdital | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CorrespondênciaEnviada | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Acumulação | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NDemitido | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Curriculo | tipo=12 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - email | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ContaBanco | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Compareceu | tipo=1 | tam=1 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Documentação | tipo=1 | tam=1 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Desistente | tipo=1 | tam=1 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Reclassificado | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NãoCompareceu | tipo=1 | tam=1 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_GUID | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_ColLineage | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Generation | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Lineage | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Edital | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Edital-Detalhamento | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Orgão Expedidor | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ESTADO EMISSOR | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - PAÍS ONDE NASCEU | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CIDADE ONDE NASCEU | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Nome da mãe | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ESTADO CIVIL | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Sexo | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Num | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NIS | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Cor da Pele | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Escolaridade | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Vaga PNE 2 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Vaga PNE | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Vaga AFRO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - PNE | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - PCD SITUAÇÃO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CID | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Qual Necessidade Especial? | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Cond Especial | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Qual condição Especial? | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - STATUS | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - TÍTULOS | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CG | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - PORT | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - LSUS | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CTP | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - IDOSO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - OBJETIVA | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Cota Racial | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CARGO 2 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - MAT | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NOTA FINAL | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - TextoDocCandidato | tipo=12 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - COMO FICOU SABENDO DO CERTAME | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ETNIA | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ENVIOU DOCUMENTAÇÃO2 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ENVIOU TITULO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - SITUAÇÃO2 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - SOLICITA NOME SOCIAL | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QUAL NOME SOCIAL | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CIDADE DE TRABALHO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CIDADE DE PROVA | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - PERÍODO DA PROVA | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - SOLICITOU ISENÇÃO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ID DA INSCRIÇÃO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ID DO CADASTRO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - DATA DA APLICAÇÃO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - COD DO CERTAME | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - FOTO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - cli_ima | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Foto Doc F | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Foto Doc V | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CLASS PCD | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CLASS COTA RACIAL | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ProcessoSolicitação | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ProcessoAdmissão | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] CID (CID,)
  [IDX] Edital (Edital,)
  [IDX] EditalCARGOPOSICAO (Edital,CARGO,POSICAO,)
  [IDX] EditalCARGOPOSICAO0 (Edital,CARGO,POSICAO,)
  [IDX] EditalCARGOPOSICAO1 (Edital,CARGO,POSICAO,)
  [IDX] EditalCARGOPOSICAO2 (Edital,CARGO,POSICAO,)
  [IDX] ID DA INSCRIÇÃO (ID DA INSCRIÇÃO,)
  [IDX] ID DO CADASTRO (ID DO CADASTRO,)
  [IDX] ID INSCRIÇÃO (ID INSCRIÇÃO,)
  [IDX] IDADE (IDADE,)
  [IDX] IDENT (IDENT,)
  [IDX] Identidade (Identidade,)
  [IDX] Identificação (Identificação2,)
  [IDX] Identificação1 (Identificação,) PK UNICO
  [IDX] IDOSO (IDOSO,)
  [IDX] INSC (INSC,)
  [IDX] NOME (NOME,)
  [IDX] s_GUID (s_GUID,)

TABELA: BaseConcursoTotal  [VINCULADA: ;DATABASE=C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb] | Registros: 35703
  - Identificação | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Identificação2 | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ID INSCRIÇÃO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - INSCRIÇÃO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - INSCRIÇÃO COMPLETA | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NOME | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CPF | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - INSC | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - IDADE | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - IDENT | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Identidade | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - DIGITO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NASC | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ESTADO ONDE NASCEU | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - RNE | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - FILHOS | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - DATA DA EXPEDIÇÃO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ENDERECO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - COMPLEMENTO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - BAIRRO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - MUNICIPIO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - UF | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CEP | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - TEL | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CEL | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - TOTAL | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - POSICAO | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CARGO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ESPECIALIDADE | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - SecratariO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Secretaria | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QtEdital | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CorrespondênciaEnviada | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Acumulação | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NDemitido | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Curriculo | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - email | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ContaBanco | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Compareceu | tipo=1 | tam=1 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Documentação | tipo=1 | tam=1 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Desistente | tipo=1 | tam=1 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Reclassificado | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NãoCompareceu | tipo=1 | tam=1 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_GUID | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_ColLineage | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Generation | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Lineage | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Edital | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Edital-Detalhamento | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Orgão Expedidor | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ESTADO EMISSOR | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - PAÍS ONDE NASCEU | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CIDADE ONDE NASCEU | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Nome da mãe | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ESTADO CIVIL | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Sexo | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Num | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NIS | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Cor da Pele | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Escolaridade | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Vaga PNE 2 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Vaga PNE | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Vaga AFRO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - PNE | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - PCD SITUAÇÃO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CID | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Qual Necessidade Especial? | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Cond Especial | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Qual condição Especial? | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - STATUS | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - TÍTULOS | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CG | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - PORT | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - LSUS | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CTP | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - IDOSO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - OBJETIVA | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Cota Racial | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CARGO 2 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - MAT | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NOTA FINAL | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - TextoDocCandidato | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - COMO FICOU SABENDO DO CERTAME | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ETNIA | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ENVIOU DOCUMENTAÇÃO2 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ENVIOU TITULO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - SITUAÇÃO2 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - SOLICITA NOME SOCIAL | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QUAL NOME SOCIAL | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CIDADE DE TRABALHO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CIDADE DE PROVA | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - PERÍODO DA PROVA | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - SOLICITOU ISENÇÃO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ID DA INSCRIÇÃO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ID DO CADASTRO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - DATA DA APLICAÇÃO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - COD DO CERTAME | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - FOTO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - cli_ima | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Foto Doc F | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Foto Doc V | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CLASS PCD | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CLASS COTA RACIAL | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ProcessoSolicitação | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ProcessoAdmissão | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] CID (CID,)
  [IDX] ID DA INSCRIÇÃO (ID DA INSCRIÇÃO,)
  [IDX] ID DO CADASTRO (ID DO CADASTRO,)
  [IDX] ID INSCRIÇÃO (ID INSCRIÇÃO,)
  [IDX] IDADE (IDADE,)
  [IDX] IDENT (IDENT,)
  [IDX] Identidade (Identidade,)
  [IDX] Identificação (Identificação,) PK UNICO
  [IDX] Identificação2 (Identificação2,)
  [IDX] IDOSO (IDOSO,)
  [IDX] s_GUID (s_GUID,)

TABELA: BaseConcursoTotal2 | Registros: 35703
  - Identificação | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Identificação2 | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ID INSCRIÇÃO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - INSCRIÇÃO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - INSCRIÇÃO COMPLETA | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NOME | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CPF | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - INSC | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - IDADE | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - IDENT | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Identidade | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - DIGITO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NASC | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ESTADO ONDE NASCEU | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - RNE | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - FILHOS | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - DATA DA EXPEDIÇÃO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ENDERECO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - COMPLEMENTO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - BAIRRO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - MUNICIPIO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - UF | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CEP | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - TEL | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CEL | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - TOTAL | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - POSICAO | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CARGO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ESPECIALIDADE | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - SecratariO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Secretaria | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QtEdital | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CorrespondênciaEnviada | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Acumulação | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NDemitido | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Curriculo | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - email | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ContaBanco | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Compareceu | tipo=1 | tam=1 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Documentação | tipo=1 | tam=1 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Desistente | tipo=1 | tam=1 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Reclassificado | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NãoCompareceu | tipo=1 | tam=1 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_GUID | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_ColLineage | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Generation | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Lineage | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Edital | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Edital-Detalhamento | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Orgão Expedidor | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ESTADO EMISSOR | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - PAÍS ONDE NASCEU | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CIDADE ONDE NASCEU | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Nome da mãe | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ESTADO CIVIL | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Sexo | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Num | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NIS | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Cor da Pele | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Escolaridade | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Vaga PNE 2 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Vaga PNE | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Vaga AFRO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - PNE | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - PCD SITUAÇÃO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CID | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Qual Necessidade Especial? | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Cond Especial | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Qual condição Especial? | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - STATUS | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - TÍTULOS | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CG | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - PORT | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - LSUS | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CTP | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - IDOSO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - OBJETIVA | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Cota Racial | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CARGO 2 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - MAT | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NOTA FINAL | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - TextoDocCandidato | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - COMO FICOU SABENDO DO CERTAME | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ETNIA | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ENVIOU DOCUMENTAÇÃO2 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ENVIOU TITULO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - SITUAÇÃO2 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - SOLICITA NOME SOCIAL | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QUAL NOME SOCIAL | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CIDADE DE TRABALHO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CIDADE DE PROVA | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - PERÍODO DA PROVA | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - SOLICITOU ISENÇÃO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ID DA INSCRIÇÃO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ID DO CADASTRO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - DATA DA APLICAÇÃO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - COD DO CERTAME | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - FOTO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - cli_ima | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Foto Doc F | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Foto Doc V | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CLASS PCD | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CLASS COTA RACIAL | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ProcessoSolicitação | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ProcessoAdmissão | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] CID (CID,)
  [IDX] ID DA INSCRIÇÃO (ID DA INSCRIÇÃO,)
  [IDX] ID DO CADASTRO (ID DO CADASTRO,)
  [IDX] ID INSCRIÇÃO (ID INSCRIÇÃO,)
  [IDX] IDADE (IDADE,)
  [IDX] IDENT (IDENT,)
  [IDX] Identidade (Identidade,)
  [IDX] Identificação (Identificação,) PK UNICO
  [IDX] Identificação2 (Identificação2,)
  [IDX] IDOSO (IDOSO,)
  [IDX] s_GUID (s_GUID,)

TABELA: CaminhoFotos  [VINCULADA: ;DATABASE=C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb] | Registros: 28912
  - Código | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - cli_ima | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Foto Doc F | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Foto Doc V | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] PrimaryKey (Código,) PK UNICO

TABELA: CaminhoFotos2 | Registros: 28912
  - Código | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - cli_ima | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Foto Doc F | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Foto Doc V | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] PrimaryKey (Código,) PK UNICO

TABELA: ContratoEstagio  [VINCULADA: ;DATABASE=C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb] | Registros: 647
  - Código | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - DataInicio | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - DataFinal | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Prazo | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - valorTransporte | tipo=5 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - valorCiee | tipo=5 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Contrato | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CPF | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - valorBolsa | tipo=5 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - LocalEstágio | tipo=10 | tam=25 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Secretaria | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Secretario | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - contaBanco | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Duracao6meses | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Duracao12meses | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - status | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Tutor | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - DataInicioTrabalho | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ObservContrato | tipo=12 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] CódigoDataFinal (Código,DataFinal,)
  [IDX] Contrato (Contrato,)
  [IDX] CPF (CPF,)
  [IDX] PrimaryKey (Código,) PK UNICO
  [IDX] Tutor (Tutor,)

TABELA: ContratoEstagio2 | Registros: 640
  - Código | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - DataInicio | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - DataFinal | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Prazo | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - valorTransporte | tipo=5 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - valorCiee | tipo=5 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Contrato | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CPF | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - valorBolsa | tipo=5 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - LocalEstágio | tipo=10 | tam=25 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Secretaria | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Secretario | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - contaBanco | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Duracao6meses | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Duracao12meses | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - status | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Tutor | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - DataInicioTrabalho | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ObservContrato | tipo=12 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] CódigoDataFinal (Código,DataFinal,)
  [IDX] Contrato (Contrato,)
  [IDX] CPF (CPF,)
  [IDX] PrimaryKey (Código,) PK UNICO
  [IDX] Tutor (Tutor,)

TABELA: DadosOportunidade  [VINCULADA: ;DATABASE=C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb] | Registros: 3
  - Código Oportunidade | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Memo | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - DataMemo | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Secretaria | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NumeroVagas | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Sexo | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CursoSolicitado1 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CursoSolicitado2 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Escolaridade | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Periodo | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - AnoOportunidade | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - AtividadesOportunidade1 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - AtividadesOportunidade2 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - AtividadesOportunidade3 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - RequisitosDesejaveis | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - DuraçaoEstagio | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - HorarioEstagio | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - OutrasInformaçoes | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - EndereçoEstagio | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ValorBolsa | tipo=5 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ValorAuxilioTransporte | tipo=5 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Beneficio | tipo=5 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - FormaContatoCantidato | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Observaçao | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ProcurarPor | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Telefone | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Email | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NumeroConvenio | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] PrimaryKey (Código Oportunidade,) PK UNICO

TABELA: DadosOportunidade2 | Registros: 3
  - Código Oportunidade | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Memo | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - DataMemo | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Secretaria | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NumeroVagas | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Sexo | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CursoSolicitado1 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CursoSolicitado2 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Escolaridade | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Periodo | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - AnoOportunidade | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - AtividadesOportunidade1 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - AtividadesOportunidade2 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - AtividadesOportunidade3 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - RequisitosDesejaveis | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - DuraçaoEstagio | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - HorarioEstagio | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - OutrasInformaçoes | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - EndereçoEstagio | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ValorBolsa | tipo=5 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ValorAuxilioTransporte | tipo=5 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Beneficio | tipo=5 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - FormaContatoCantidato | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Observaçao | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ProcurarPor | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Telefone | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Email | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NumeroConvenio | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] PrimaryKey (Código Oportunidade,) PK UNICO

TABELA: DetalhesSolicitacao  [VINCULADA: ;DATABASE=C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb] | Registros: 225
  - ID | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CodigoSolicitacao | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Processo | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] CargoSolicitado (CargoSolicitado,)
  [IDX] CodigoSolicitacao (CodigoSolicitacao,)
  [IDX] PrimaryKey (ID,) PK UNICO

TABELA: DetalhesSolicitacao2 | Registros: 224
  - ID | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CodigoSolicitacao | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Processo | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] CargoSolicitado (CargoSolicitado,)
  [IDX] CodigoSolicitacao (CodigoSolicitacao,)
  [IDX] PrimaryKey (ID,) PK UNICO

TABELA: Documentos  [VINCULADA: ;DATABASE=C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb] | Registros: 3523
  - Código | tipo=4 | tam=4 | obrig=Falso | padrao=GenUniqueID() | regra= | desc= | combo=
  - Documento | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Numeração | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Data | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Inscrição | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Numero | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Secretaria | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - TextoDoc | tipo=12 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Gen_TextoDoc | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_GUID | tipo=15 | tam=16 | obrig=Falso | padrao=GenGUID() | regra= | desc= | combo=
  - Aen_TextoDoc | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_ColLineage | tipo=11 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Generation | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Lineage | tipo=11 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ProcessoSolicitação | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] CódigoData (Código,Data,)
  [IDX] Data (Data,)
  [IDX] Identificação (Inscrição,)
  [IDX] PrimaryKey (Código,) PK UNICO
  [IDX] ProcessoSolicitação (ProcessoSolicitação,)
  [IDX] s_Generation (s_Generation,)
  [IDX] s_GUID (s_GUID,) UNICO

TABELA: Documentos1  [VINCULADA: ;DATABASE=C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb] | Registros: 2137
  - tipoDocumento | tipo=10 | tam=50 | obrig=Falso | padrao= | regra= | desc= | combo=
  - DataDocumento | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Destinatário | tipo=10 | tam=250 | obrig=Falso | padrao= | regra= | desc= | combo=
  - processo | tipo=10 | tam=50 | obrig=Falso | padrao= | regra= | desc= | combo=
  - texto | tipo=12 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CódDocumento | tipo=4 | tam=4 | obrig=Falso | padrao=0 | regra= | desc= | combo=
  - numeração | tipo=4 | tam=4 | obrig=Falso | padrao=GenUniqueID() | regra= | desc= | combo=
  - NumDocumento | tipo=10 | tam=50 | obrig=Falso | padrao= | regra= | desc= | combo=
  - tratamento | tipo=10 | tam=50 | obrig=Falso | padrao= | regra= | desc= | combo=
  - informar pena? | tipo=1 | tam=1 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Comentário | tipo=12 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Gen_Comentário | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Gen_texto | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_GUID | tipo=15 | tam=16 | obrig=Falso | padrao=GenGUID() | regra= | desc= | combo=
  - Aen_Comentário | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Aen_texto | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_ColLineage | tipo=11 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Generation | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Lineage | tipo=11 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] numeração (numeração,) UNICO
  [IDX] s_Generation (s_Generation,)
  [IDX] s_GUID (s_GUID,) UNICO

TABELA: Documentos12 | Registros: 2131
  - tipoDocumento | tipo=10 | tam=50 | obrig=Falso | padrao= | regra= | desc= | combo=
  - DataDocumento | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Destinatário | tipo=10 | tam=250 | obrig=Falso | padrao= | regra= | desc= | combo=
  - processo | tipo=10 | tam=50 | obrig=Falso | padrao= | regra= | desc= | combo=
  - texto | tipo=12 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CódDocumento | tipo=4 | tam=4 | obrig=Falso | padrao=0 | regra= | desc= | combo=
  - numeração | tipo=4 | tam=4 | obrig=Falso | padrao=GenUniqueID() | regra= | desc= | combo=
  - NumDocumento | tipo=10 | tam=50 | obrig=Falso | padrao= | regra= | desc= | combo=
  - tratamento | tipo=10 | tam=50 | obrig=Falso | padrao= | regra= | desc= | combo=
  - informar pena? | tipo=1 | tam=1 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Comentário | tipo=12 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Gen_Comentário | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Gen_texto | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_GUID | tipo=15 | tam=16 | obrig=Falso | padrao=GenGUID() | regra= | desc= | combo=
  - Aen_Comentário | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Aen_texto | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_ColLineage | tipo=11 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Generation | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Lineage | tipo=11 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] numeração (numeração,) UNICO
  [IDX] s_Generation (s_Generation,)
  [IDX] s_GUID (s_GUID,) UNICO

TABELA: Documentos3 | Registros: 3432
  - Código | tipo=4 | tam=4 | obrig=Falso | padrao=GenUniqueID() | regra= | desc= | combo=
  - Documento | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Numeração | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Data | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Inscrição | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Numero | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Secretaria | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - TextoDoc | tipo=12 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Gen_TextoDoc | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_GUID | tipo=15 | tam=16 | obrig=Falso | padrao=GenGUID() | regra= | desc= | combo=
  - Aen_TextoDoc | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_ColLineage | tipo=11 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Generation | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Lineage | tipo=11 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ProcessoSolicitação | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] CódigoData (Código,Data,)
  [IDX] Data (Data,)
  [IDX] Identificação (Inscrição,)
  [IDX] PrimaryKey (Código,) PK UNICO
  [IDX] ProcessoSolicitação (ProcessoSolicitação,)
  [IDX] s_Generation (s_Generation,)
  [IDX] s_GUID (s_GUID,) UNICO

TABELA: DocuOficioMemo  [VINCULADA: ;DATABASE=C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb] | Registros: 1
  - Código | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Insc | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Conteudo | tipo=12 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Data | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] PrimaryKey (Código,) PK UNICO

TABELA: DocuOficioMemo2 | Registros: 1
  - Código | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Insc | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Conteudo | tipo=12 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Data | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] PrimaryKey (Código,) PK UNICO

TABELA: Edital  [VINCULADA: ;DATABASE=C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb] | Registros: 153
  - Identificação | tipo=4 | tam=4 | obrig=Falso | padrao=GenUniqueID() | regra= | desc= | combo=
  - CARGOS / SECRETARIAS | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Escolaridade | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - carga horária | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - OBRAS | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ADM | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - GOV/TR | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - FIN | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - AGR | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - EDU | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ASDH | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - AECTEEL | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - COMUN | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - PROC | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CINT | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - SPS | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - SAUDE | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Total desviado | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Total solicitado | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Total Cargos | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Cargos ocupa | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Após concurso | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - SALDO VAGAS | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Chamada inicial | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NIVEL | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Sal Estat | tipo=5 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - DESP ESTAT | tipo=5 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ###### | tipo=5 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_GUID | tipo=15 | tam=16 | obrig=Falso | padrao=GenGUID() | regra= | desc= | combo=
  - s_ColLineage | tipo=11 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Generation | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Lineage | tipo=11 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] Identificação (Identificação,) PK UNICO
  [IDX] s_Generation (s_Generation,)
  [IDX] s_GUID (s_GUID,) UNICO

TABELA: Edital2 | Registros: 153
  - Identificação | tipo=4 | tam=4 | obrig=Falso | padrao=GenUniqueID() | regra= | desc= | combo=
  - CARGOS / SECRETARIAS | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Escolaridade | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - carga horária | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - OBRAS | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ADM | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - GOV/TR | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - FIN | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - AGR | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - EDU | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ASDH | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - AECTEEL | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - COMUN | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - PROC | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CINT | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - SPS | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - SAUDE | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Total desviado | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Total solicitado | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Total Cargos | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Cargos ocupa | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Após concurso | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - SALDO VAGAS | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Chamada inicial | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NIVEL | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Sal Estat | tipo=5 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - DESP ESTAT | tipo=5 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ###### | tipo=5 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_GUID | tipo=15 | tam=16 | obrig=Falso | padrao=GenGUID() | regra= | desc= | combo=
  - s_ColLineage | tipo=11 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Generation | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Lineage | tipo=11 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] Identificação (Identificação,) PK UNICO
  [IDX] s_Generation (s_Generation,)
  [IDX] s_GUID (s_GUID,) UNICO

TABELA: Estagiarios  [VINCULADA: ;DATABASE=C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb] | Registros: 411
  - Código | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Nr | tipo=7 | tam=8 | obrig=Falso | padrao=0 | regra= | desc= | combo=
  - Nome | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CPF | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - RG | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Secretária | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Supervisor | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Lotação | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Curso | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Turno | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Polo | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Bairro | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Telefone | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - E-mail | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Deficiente | tipo=1 | tam=1 | obrig=Falso | padrao=0 | regra= | desc= | combo=
  - Filhos | tipo=7 | tam=8 | obrig=Falso | padrao=0 | regra= | desc= | combo=
  - Inicio do estagio | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Fim do estagio | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Obs | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Periodo | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Sexo | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Inicio | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Fim | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Inscrição CIEE | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Endereço | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Cidade | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CEP | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - UF | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Data de Nascimento | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - TUTOR NOME | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - TUTOR CARGO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - TUTOR FORMAÇÃO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - TUTOR EMAIL | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - TUTOR CELULAR | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - TUTOR REGISTRO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - 1 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - 2 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - 3 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Status | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - LocalEstágio | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Secretaria | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Secretario | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ValorBolsaEstagio | tipo=5 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Observacao | tipo=12 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - UltimaFolhaPonto | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ContaBanco | tipo=10 | tam=29 | obrig=Falso | padrao= | regra= | desc= | combo=
  - DataDoRegistro | tipo=8 | tam=8 | obrig=Falso | padrao==Date() | regra= | desc= | combo=
  - ObservaçãoStatus | tipo=10 | tam=33 | obrig=Falso | padrao= | regra= | desc= | combo=
  - TipoRenumeração | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - fotoEstagiario | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] CPF (CPF,)
  [IDX] Nome (Nome,)
  [IDX] PrimaryKey (Código,) PK UNICO

TABELA: Estagiarios2 | Registros: 408
  - Código | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Nr | tipo=7 | tam=8 | obrig=Falso | padrao=0 | regra= | desc= | combo=
  - Nome | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CPF | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - RG | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Secretária | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Supervisor | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Lotação | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Curso | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Turno | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Polo | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Bairro | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Telefone | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - E-mail | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Deficiente | tipo=1 | tam=1 | obrig=Falso | padrao=0 | regra= | desc= | combo=
  - Filhos | tipo=7 | tam=8 | obrig=Falso | padrao=0 | regra= | desc= | combo=
  - Inicio do estagio | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Fim do estagio | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Obs | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Periodo | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Sexo | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Inicio | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Fim | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Inscrição CIEE | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Endereço | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Cidade | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CEP | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - UF | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Data de Nascimento | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - TUTOR NOME | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - TUTOR CARGO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - TUTOR FORMAÇÃO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - TUTOR EMAIL | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - TUTOR CELULAR | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - TUTOR REGISTRO | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - 1 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - 2 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - 3 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Status | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - LocalEstágio | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Secretaria | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Secretario | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ValorBolsaEstagio | tipo=5 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Observacao | tipo=12 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - UltimaFolhaPonto | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ContaBanco | tipo=10 | tam=29 | obrig=Falso | padrao= | regra= | desc= | combo=
  - DataDoRegistro | tipo=8 | tam=8 | obrig=Falso | padrao==Date() | regra= | desc= | combo=
  - ObservaçãoStatus | tipo=10 | tam=33 | obrig=Falso | padrao= | regra= | desc= | combo=
  - TipoRenumeração | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - fotoEstagiario | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] CPF (CPF,)
  [IDX] Nome (Nome,)
  [IDX] PrimaryKey (Código,) PK UNICO

TABELA: Exames  [VINCULADA: ;DATABASE=C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb] | Registros: 0
  - Código | tipo=4 | tam=4 | obrig=Falso | padrao=GenUniqueID() | regra= | desc= | combo=
  - Exames | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Data | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Candidato | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Cargo | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_GUID | tipo=15 | tam=16 | obrig=Falso | padrao=GenGUID() | regra= | desc= | combo=
  - s_ColLineage | tipo=11 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Generation | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Lineage | tipo=11 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] PrimaryKey (Código,) PK UNICO
  [IDX] s_Generation (s_Generation,)
  [IDX] s_GUID (s_GUID,) UNICO

TABELA: Exames2 | Registros: 0
  - Código | tipo=4 | tam=4 | obrig=Falso | padrao=GenUniqueID() | regra= | desc= | combo=
  - Exames | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Data | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Candidato | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Cargo | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_GUID | tipo=15 | tam=16 | obrig=Falso | padrao=GenGUID() | regra= | desc= | combo=
  - s_ColLineage | tipo=11 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Generation | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Lineage | tipo=11 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] PrimaryKey (Código,) PK UNICO
  [IDX] s_Generation (s_Generation,)
  [IDX] s_GUID (s_GUID,) UNICO

TABELA: FolhaPagamentoMensal  [VINCULADA: ;DATABASE=C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb] | Registros: 0
  - Código | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CPF_freq | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ano | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - mês | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - dia | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - horaEntrada | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - horaSaida | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - faltas | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - diasTrabalhados | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Observações | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NunMemoPag | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - memoDatPag | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - mesPag | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - anoPag | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Nr | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Nome | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - LocalEstágio | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Secretaria | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Curso | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ContaBanco | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - DataInicio | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - DataFinal | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CalcValor | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] PrimaryKey (Código,) PK UNICO

TABELA: FolhaPagamentoMensal2 | Registros: 0
  - Código | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CPF_freq | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ano | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - mês | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - dia | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - horaEntrada | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - horaSaida | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - faltas | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - diasTrabalhados | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Observações | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NunMemoPag | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - memoDatPag | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - mesPag | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - anoPag | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Nr | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Nome | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - LocalEstágio | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Secretaria | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Curso | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ContaBanco | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - DataInicio | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - DataFinal | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CalcValor | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] PrimaryKey (Código,) PK UNICO

TABELA: FolhaPagEstagiário  [VINCULADA: ;DATABASE=C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb] | Registros: 183
  - Código | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - anoPag | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - mesPag | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NunMemoPag | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - TextoDocPag | tipo=12 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - memoDatPag | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - finalizada | tipo=1 | tam=1 | obrig=Falso | padrao=0 | regra= | desc= | combo=
  [IDX] anoPag (anoPag,mesPag,)
  [IDX] anoPagCódigo (anoPag,Código,)
  [IDX] PrimaryKey (Código,) PK UNICO

TABELA: FolhaPagEstagiário2 | Registros: 181
  - Código | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - anoPag | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - mesPag | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NunMemoPag | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - TextoDocPag | tipo=12 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - memoDatPag | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - finalizada | tipo=1 | tam=1 | obrig=Falso | padrao=0 | regra= | desc= | combo=
  [IDX] anoPag (anoPag,mesPag,)
  [IDX] anoPagCódigo (anoPag,Código,)
  [IDX] PrimaryKey (Código,) PK UNICO

TABELA: Frequencia  [VINCULADA: ;DATABASE=C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb] | Registros: 4836
  - Código | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CPF-freq | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ano | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - mês | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - dia | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - horaEntrada | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - horaSaida | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Observações | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - faltas | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - diasTrabalhados | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - HorasTrabalhadas | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - memoPag | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - dataPag | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Férias | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NumeroContrato2 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NumeroContrato | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] ano (ano,mês,)
  [IDX] CPF-freq (CPF-freq,)
  [IDX] diaano (dia,ano,)
  [IDX] mês (mês,)
  [IDX] NumeroContrato (NumeroContrato,)
  [IDX] PrimaryKey (Código,) PK UNICO

TABELA: Frequencia2 | Registros: 4408
  - Código | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CPF-freq | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ano | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - mês | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - dia | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - horaEntrada | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - horaSaida | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Observações | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - faltas | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - diasTrabalhados | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - HorasTrabalhadas | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - memoPag | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - dataPag | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Férias | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NumeroContrato2 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NumeroContrato | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] ano (ano,mês,)
  [IDX] CPF-freq (CPF-freq,)
  [IDX] diaano (dia,ano,)
  [IDX] mês (mês,)
  [IDX] NumeroContrato (NumeroContrato,)
  [IDX] PrimaryKey (Código,) PK UNICO

TABELA: Secretarias  [VINCULADA: ;DATABASE=C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb] | Registros: 0
  - Código | tipo=4 | tam=4 | obrig=Falso | padrao=GenUniqueID() | regra= | desc= | combo=
  - Secretarias | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - vagas | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_GUID | tipo=15 | tam=16 | obrig=Falso | padrao=GenGUID() | regra= | desc= | combo=
  - s_ColLineage | tipo=11 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Generation | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Lineage | tipo=11 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] PrimaryKey (Código,) PK UNICO
  [IDX] s_Generation (s_Generation,)
  [IDX] s_GUID (s_GUID,) UNICO

TABELA: Secretarias2 | Registros: 0
  - Código | tipo=4 | tam=4 | obrig=Falso | padrao=GenUniqueID() | regra= | desc= | combo=
  - Secretarias | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - vagas | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_GUID | tipo=15 | tam=16 | obrig=Falso | padrao=GenGUID() | regra= | desc= | combo=
  - s_ColLineage | tipo=11 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Generation | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Lineage | tipo=11 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] PrimaryKey (Código,) PK UNICO
  [IDX] s_Generation (s_Generation,)
  [IDX] s_GUID (s_GUID,) UNICO

TABELA: Solicitacoes  [VINCULADA: ;DATABASE=C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb] | Registros: 120
  - Código | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Memo | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - DataMemo | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Secretaria | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NumeroVagas | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Processo | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Outras informações | tipo=12 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Edital | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] Edital (Edital,)
  [IDX] PrimaryKey (Código,) PK UNICO
  [IDX] Processo (Processo,)

TABELA: Solicitacoes2 | Registros: 117
  - Código | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Memo | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - DataMemo | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Secretaria | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NumeroVagas | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Processo | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Outras informações | tipo=12 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Edital | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] Edital (Edital,)
  [IDX] PrimaryKey (Código,) PK UNICO
  [IDX] Processo (Processo,)

TABELA: SolicitaçõesSecretarias  [VINCULADA: ;DATABASE=C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb] | Registros: 2
  - Código | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Memo | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - DataMemo | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Secretaria | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NumeroVagas | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Processo | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado1 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada1 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado2 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada2 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado3 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada3 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado4 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada4 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado5 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada5 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado6 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada6 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado7 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada7 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado8 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada8 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado9 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada9 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado10 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada10 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado11 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada11 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado12 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada12 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado13 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada13 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado14 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada14 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado15 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada15 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado16 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada16 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado17 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada17 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado18 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada18 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado19 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada19 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado20 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada20 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado21 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada21 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] PrimaryKey (Código,) PK UNICO

TABELA: SolicitaçõesSecretarias2 | Registros: 2
  - Código | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Memo | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - DataMemo | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Secretaria | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - NumeroVagas | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Processo | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado1 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada1 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado2 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada2 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado3 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada3 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado4 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada4 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado5 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada5 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado6 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada6 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado7 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada7 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado8 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada8 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado9 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada9 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado10 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada10 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado11 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada11 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado12 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada12 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado13 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada13 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado14 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada14 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado15 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada15 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado16 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada16 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado17 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada17 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado18 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada18 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado19 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada19 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado20 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada20 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CargoSolicitado21 | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - QuantidadeSolicitada21 | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] PrimaryKey (Código,) PK UNICO

TABELA: status  [VINCULADA: ;DATABASE=C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb] | Registros: 2
  - status | tipo=10 | tam=50 | obrig=Falso | padrao= | regra= | desc= | combo=
  - destinatário | tipo=10 | tam=50 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_GUID | tipo=15 | tam=16 | obrig=Falso | padrao=GenGUID() | regra= | desc= | combo=
  - s_ColLineage | tipo=11 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Generation | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Lineage | tipo=11 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] s_Generation (s_Generation,)
  [IDX] s_GUID (s_GUID,) UNICO

TABELA: status2 | Registros: 2
  - status | tipo=10 | tam=50 | obrig=Falso | padrao= | regra= | desc= | combo=
  - destinatário | tipo=10 | tam=50 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_GUID | tipo=15 | tam=16 | obrig=Falso | padrao=GenGUID() | regra= | desc= | combo=
  - s_ColLineage | tipo=11 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Generation | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Lineage | tipo=11 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] s_Generation (s_Generation,)
  [IDX] s_GUID (s_GUID,) UNICO

TABELA: Switchboard Items  [VINCULADA: ;DATABASE=C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb] | Registros: 1
  - SwitchboardID | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ItemNumber | tipo=3 | tam=2 | obrig=Falso | padrao=0 | regra= | desc= | combo=
  - ItemText | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Command | tipo=3 | tam=2 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Argument | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] PrimaryKey (SwitchboardID,ItemNumber,) PK UNICO

TABELA: Switchboard Items2 | Registros: 1
  - SwitchboardID | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - ItemNumber | tipo=3 | tam=2 | obrig=Falso | padrao=0 | regra= | desc= | combo=
  - ItemText | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Command | tipo=3 | tam=2 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Argument | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] PrimaryKey (SwitchboardID,ItemNumber,) PK UNICO

TABELA: TabelaCargosVagas  [VINCULADA: ;DATABASE=C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb] | Registros: 168
  - Identificação | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Cargos Efetivos | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Nível | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Total | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Ocupados | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - VagosManual | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Carga Horária Semanal | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Escolaridade | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Observações | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Vagos | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] Cargos Efetivos (Cargos Efetivos,)
  [IDX] Identificação (Identificação,) PK UNICO

TABELA: TabelaCargosVagas2 | Registros: 168
  - Identificação | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Cargos Efetivos | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Nível | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Total | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Ocupados | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - VagosManual | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Carga Horária Semanal | tipo=7 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Escolaridade | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Observações | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Vagos | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] Cargos Efetivos (Cargos Efetivos,)
  [IDX] Identificação (Identificação,) PK UNICO

TABELA: TextoDocAdmissao  [VINCULADA: ;DATABASE=C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb] | Registros: 796
  - Código | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - TextoDocAdmissao | tipo=12 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CodIdentificacao | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Data | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - TextoWhatsapp | tipo=12 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] CodIdentificacao (CodIdentificacao,)
  [IDX] PrimaryKey (Código,) PK UNICO

TABELA: TextoDocAdmissao2 | Registros: 780
  - Código | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - TextoDocAdmissao | tipo=12 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CodIdentificacao | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Data | tipo=8 | tam=8 | obrig=Falso | padrao= | regra= | desc= | combo=
  - TextoWhatsapp | tipo=12 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] CodIdentificacao (CodIdentificacao,)
  [IDX] PrimaryKey (Código,) PK UNICO

TABELA: TipoDocumento  [VINCULADA: ;DATABASE=C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb] | Registros: 16
  - tipoDocumento | tipo=10 | tam=50 | obrig=Falso | padrao= | regra= | desc= | combo=
  - sequencia | tipo=4 | tam=4 | obrig=Falso | padrao=GenUniqueID() | regra= | desc= | combo=
  - OrgãoDestinatário | tipo=10 | tam=250 | obrig=Falso | padrao= | regra= | desc= | combo=
  - EndDestinátario | tipo=10 | tam=50 | obrig=Falso | padrao= | regra= | desc= | combo=
  - RespDestinatário | tipo=10 | tam=50 | obrig=Falso | padrao= | regra= | desc= | combo=
  - destinatário | tipo=10 | tam=50 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_GUID | tipo=15 | tam=16 | obrig=Falso | padrao=GenGUID() | regra= | desc= | combo=
  - s_ColLineage | tipo=11 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Generation | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Lineage | tipo=11 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] s_Generation (s_Generation,)
  [IDX] s_GUID (s_GUID,) UNICO
  [IDX] sequencia (sequencia,) UNICO

TABELA: TipoDocumento2 | Registros: 16
  - tipoDocumento | tipo=10 | tam=50 | obrig=Falso | padrao= | regra= | desc= | combo=
  - sequencia | tipo=4 | tam=4 | obrig=Falso | padrao=GenUniqueID() | regra= | desc= | combo=
  - OrgãoDestinatário | tipo=10 | tam=250 | obrig=Falso | padrao= | regra= | desc= | combo=
  - EndDestinátario | tipo=10 | tam=50 | obrig=Falso | padrao= | regra= | desc= | combo=
  - RespDestinatário | tipo=10 | tam=50 | obrig=Falso | padrao= | regra= | desc= | combo=
  - destinatário | tipo=10 | tam=50 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_GUID | tipo=15 | tam=16 | obrig=Falso | padrao=GenGUID() | regra= | desc= | combo=
  - s_ColLineage | tipo=11 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Generation | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - s_Lineage | tipo=11 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] s_Generation (s_Generation,)
  [IDX] s_GUID (s_GUID,) UNICO
  [IDX] sequencia (sequencia,) UNICO

TABELA: Tutor  [VINCULADA: ;DATABASE=C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb] | Registros: 90
  - Código | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Nome | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Formação | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Registro | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Email | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Celular | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Cargo | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Local | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Secretaria | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Atividades1 | tipo=12 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Atividades2 | tipo=12 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Atividades3 | tipo=12 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CPF-tutor | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] Nome (Nome,)
  [IDX] PrimaryKey (Código,) PK UNICO

TABELA: Tutor2 | Registros: 88
  - Código | tipo=4 | tam=4 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Nome | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Formação | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Registro | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Email | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Celular | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Cargo | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Local | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Secretaria | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Atividades1 | tipo=12 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Atividades2 | tipo=12 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - Atividades3 | tipo=12 | tam=0 | obrig=Falso | padrao= | regra= | desc= | combo=
  - CPF-tutor | tipo=10 | tam=255 | obrig=Falso | padrao= | regra= | desc= | combo=
  [IDX] Nome (Nome,)
  [IDX] PrimaryKey (Código,) PK UNICO

```


## ARQUIVO: 02_Relacionamentos.txt

```
[C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb].Reference | pai=BaseConcurso | filha=Documentos | atributos=6 (256=atualiza em cascata, 4096=exclui em cascata) | INSC=Inscrição; 
[C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb].Reference1 | pai=BaseConcurso | filha=TextoDocAdmissao | atributos=6 (256=atualiza em cascata, 4096=exclui em cascata) | Identificação=CodIdentificacao; 
[C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb].Reference10 | pai=ContratoEstagio | filha=Tutor | atributos=6 (256=atualiza em cascata, 4096=exclui em cascata) | Tutor=Nome; 
[C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb].Reference11 | pai=Documentos | filha=Solicitacoes | atributos=6 (256=atualiza em cascata, 4096=exclui em cascata) | ProcessoSolicitação=Processo; 
[C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb].Reference12 | pai=Frequencia | filha=ContratoEstagio | atributos=6 (256=atualiza em cascata, 4096=exclui em cascata) | NumeroContrato=Contrato; 
[C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb].Reference13 | pai=Frequencia | filha=Banco | atributos=6 (256=atualiza em cascata, 4096=exclui em cascata) | mês=meses; 
[C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb].Reference14 | pai=Solicitacoes | filha=BaseConcurso | atributos=6 (256=atualiza em cascata, 4096=exclui em cascata) | Edital=Edital; 
[C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb].Reference15 | pai=TabelaCargosVagas | filha=DetalhesSolicitacao | atributos=6 (256=atualiza em cascata, 4096=exclui em cascata) | Cargos Efetivos=CargoSolicitado; 
[C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb].Reference2 | pai=BaseConcurso | filha=Documentos | atributos=6 (256=atualiza em cascata, 4096=exclui em cascata) | Identificação=Inscrição; 
[C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb].Reference3 | pai=Estagiarios | filha=ContratoEstagio | atributos=6 (256=atualiza em cascata, 4096=exclui em cascata) | CPF=CPF; 
[C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb].Reference4 | pai=Frequencia | filha=FolhaPagEstagiário | atributos=6 (256=atualiza em cascata, 4096=exclui em cascata) | ano=anoPag; mês=mesPag; 
[C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb].Reference5 | pai=Frequencia | filha=Estagiarios | atributos=6 (256=atualiza em cascata, 4096=exclui em cascata) | CPF-freq=CPF; 
[C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb].Reference6 | pai=Solicitacoes | filha=DetalhesSolicitacao | atributos=6 (256=atualiza em cascata, 4096=exclui em cascata) | Código=CodigoSolicitacao; 
[C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb].Reference7 | pai=TabelaCargosVagas | filha=TabelaCargosVagas | atributos=7 (256=atualiza em cascata, 4096=exclui em cascata) | Identificação=Identificação; 
[C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb].Reference8 | pai=TabelaCargosVagas | filha=BaseConcurso | atributos=6 (256=atualiza em cascata, 4096=exclui em cascata) | Cargos Efetivos=CARGO; 
[C:\Users\Augusto\OneDrive\Desktop\Sistema do RH_be.accdb].Reference9 | pai=BaseConcurso | filha=BaseConcurso | atributos=7 (256=atualiza em cascata, 4096=exclui em cascata) | Identificação=Identificação; 
{0898B051-A0A5-4532-9DB6-AB93BFD93AED} | pai=Documentos3 | filha=Solicitacoes2 | atributos=2 (256=atualiza em cascata, 4096=exclui em cascata) | ProcessoSolicitação=Processo; 
{0B5B1B6B-8D9F-4B99-880D-9256EFEB6881} | pai=Solicitacoes2 | filha=BaseConcurso2 | atributos=2 (256=atualiza em cascata, 4096=exclui em cascata) | Edital=Edital; 
{1E0416E8-124C-4E4F-A3A3-D02ECA8E0905} | pai=TabelaCargosVagas2 | filha=BaseConcurso2 | atributos=2 (256=atualiza em cascata, 4096=exclui em cascata) | Cargos Efetivos=CARGO; 
{22DA858C-039F-4898-8926-B9AADF566EF2} | pai=Frequencia2 | filha=Banco2 | atributos=2 (256=atualiza em cascata, 4096=exclui em cascata) | mês=meses; 
{2DA1C5B4-6DFC-4180-B33A-4828F2A18B52} | pai=ContratoEstagio2 | filha=Tutor2 | atributos=2 (256=atualiza em cascata, 4096=exclui em cascata) | Tutor=Nome; 
{5DA94FC4-FF1F-4859-83B2-A7B1E6A51608} | pai=Solicitacoes2 | filha=DetalhesSolicitacao2 | atributos=2 (256=atualiza em cascata, 4096=exclui em cascata) | Código=CodigoSolicitacao; 
{67A1E6CF-2DE3-4BD2-B80C-0DA72B253A34} | pai=BaseConcurso2 | filha=Documentos3 | atributos=2 (256=atualiza em cascata, 4096=exclui em cascata) | Identificação=Inscrição; 
{73928A09-5029-4FA7-9B08-C74B8C29D1E7} | pai=BaseConcurso2 | filha=TextoDocAdmissao2 | atributos=2 (256=atualiza em cascata, 4096=exclui em cascata) | Identificação=CodIdentificacao; 
{762D190C-75A8-4775-B053-4308D20D6249} | pai=Frequencia2 | filha=FolhaPagEstagiário2 | atributos=2 (256=atualiza em cascata, 4096=exclui em cascata) | ano=anoPag; mês=mesPag; 
{8806373A-6FBE-49D7-8924-1AB52D1A5CE8} | pai=Frequencia2 | filha=Estagiarios2 | atributos=2 (256=atualiza em cascata, 4096=exclui em cascata) | CPF-freq=CPF; 
{AC912388-C08C-455C-8B35-AEEE01D212E1} | pai=BaseConcurso2 | filha=BaseConcurso2 | atributos=3 (256=atualiza em cascata, 4096=exclui em cascata) | Identificação=Identificação; 
{B2432853-51B8-4A87-9F2A-190C667F4337} | pai=TabelaCargosVagas2 | filha=DetalhesSolicitacao2 | atributos=2 (256=atualiza em cascata, 4096=exclui em cascata) | Cargos Efetivos=CargoSolicitado; 
{D2CF7C12-1419-4034-8E01-1DB29634E620} | pai=Frequencia2 | filha=ContratoEstagio2 | atributos=2 (256=atualiza em cascata, 4096=exclui em cascata) | NumeroContrato=Contrato; 
{D69BA239-985B-4EAF-9820-78C3C48E1CD2} | pai=BaseConcurso2 | filha=Documentos3 | atributos=2 (256=atualiza em cascata, 4096=exclui em cascata) | INSC=Inscrição; 
{DBDC172D-5E08-4880-96A5-DBEABDBC5A4F} | pai=Estagiarios2 | filha=ContratoEstagio2 | atributos=2 (256=atualiza em cascata, 4096=exclui em cascata) | CPF=CPF; 
{EE5A5F06-7C45-4B7F-8783-572A531E6523} | pai=TabelaCargosVagas2 | filha=TabelaCargosVagas2 | atributos=3 (256=atualiza em cascata, 4096=exclui em cascata) | Identificação=Identificação; 

```


## ARQUIVO: 03_Consultas_SQL.txt

```

--- CONSULTA: Apenados Consulta (tipo 0) ---
SELECT Apenados.nome AS Expr1, Apenados.processoPJ AS Expr2, Apenados.dtNascimento AS Expr3
FROM Apenados
WHERE (((Apenados.nome)=[Apenados]![nome]));


--- CONSULTA: Apenados Consulta ATIVOS (tipo 0) ---
SELECT Apenados.nome, Apenados.localPrestação, Documentos.NumDocumento, Apenados.observações, Documentos.numeração, Apenados.processoPJ, Apenados.processoPMRC, Apenados.DtInicio, Apenados.tempoDaPena, Apenados.status, Documentos.tipoDocumento, Documentos.DataDocumento, Documentos.Destinatário, Documentos.Comentário
FROM Apenados INNER JOIN Documentos ON Apenados.CÓD=Documentos.CódDocumento
WHERE (((Documentos.DataDocumento)>#1/1/2013#));


--- CONSULTA: Apenados Consulta1 (tipo 0) ---
SELECT Apenados.CÓD, Apenados.CPF, Apenados.processoPMRC, Apenados.processoPJ, Apenados.nome, Apenados.endereço, Apenados.dtNascimento, Apenados.pena, Apenados.localPrestação, Apenados.RecebidaFrequencia, Apenados.ChefiaImediata, Apenados.DtInicio, Apenados.enviadaCarta, Apenados.enviadaApresentação, Apenados.ofícioTJ, Apenados.ofícioPMRC, Apenados.observações, Apenados.[rua-num], Apenados.[cidade-estado], Apenados.cep, Apenados.bairro, Apenados.tempoDaPena, Apenados.DtFinal, Apenados.status, Apenados.telefone, Apenados.RG, Apenados.Gen_observações, Apenados.Gen_pena, Apenados.s_GUID, Apenados.Aen_observações, Apenados.Aen_pena, Apenados.s_ColLineage, Apenados.s_Generation, Apenados.s_Lineage
FROM Apenados;


--- CONSULTA: Apenados Consulta2 (tipo 0) ---
SELECT Apenados.CÓD AS Expr1, Apenados.processoPJ AS Expr2, Apenados.nome AS Expr3, Apenados.observações AS Expr4, Apenados.tempoDaPena AS Expr5, Apenados.status AS Expr6
FROM Apenados
WHERE ((([Apenados].[processoPJ])<>""));


--- CONSULTA: BaseConcurso Consulta (tipo 0) ---
SELECT BaseConcurso.Identificação, BaseConcurso.Edital, BaseConcurso.ProcessoAdmissão, BaseConcurso.INSC, BaseConcurso.ProcessoSolicitação, BaseConcurso.CARGO, BaseConcurso.POSICAO, BaseConcurso.[ID INSCRIÇÃO], BaseConcurso.INSCRIÇÃO, BaseConcurso.[INSCRIÇÃO COMPLETA], BaseConcurso.NOME, BaseConcurso.CPF, BaseConcurso.INSC, BaseConcurso.IDADE, BaseConcurso.IDENT, BaseConcurso.Identidade, BaseConcurso.DIGITO, BaseConcurso.NASC, BaseConcurso.[ESTADO ONDE NASCEU], BaseConcurso.RNE, BaseConcurso.FILHOS, BaseConcurso.[DATA DA EXPEDIÇÃO], BaseConcurso.ENDERECO, BaseConcurso.COMPLEMENTO, BaseConcurso.BAIRRO, BaseConcurso.MUNICIPIO, BaseConcurso.UF, BaseConcurso.CEP, BaseConcurso.TEL, BaseConcurso.CEL, BaseConcurso.TOTAL, BaseConcurso.ESPECIALIDADE, BaseConcurso.SecratariO, BaseConcurso.Secretaria, BaseConcurso.QtEdital, BaseConcurso.CorrespondênciaEnviada, BaseConcurso.Acumulação, BaseConcurso.NDemitido, BaseConcurso.Curriculo, BaseConcurso.email, BaseConcurso.ContaBanco, BaseConcurso.Compareceu, BaseConcurso.Documentação, BaseConcurso.Desistente, BaseConcurso.Reclassificado, BaseConcurso.NãoCompareceu, BaseConcurso.s_GUID, BaseConcurso.s_ColLineage, BaseConcurso.s_Generation, BaseConcurso.s_Lineage, BaseConcurso.[Edital-Detalhamento], BaseConcurso.[Orgão Expedidor], BaseConcurso.[ESTADO EMISSOR], BaseConcurso.[PAÍS ONDE NASCEU], BaseConcurso.[CIDADE ONDE NASCEU], BaseConcurso.[Nome da mãe], BaseConcurso.[ESTADO CIVIL], BaseConcurso.Sexo, BaseConcurso.Num, BaseConcurso.NIS, BaseConcurso.[Cor da Pele], BaseConcurso.Escolaridade, BaseConcurso.[Vaga PNE 2], BaseConcurso.[Vaga PNE], BaseConcurso.[Vaga AFRO], BaseConcurso.PNE, BaseConcurso.[PCD SITUAÇÃO], BaseConcurso.CID, BaseConcurso.[Qual Necessidade Especial?], BaseConcurso.[Cond Especial], BaseConcurso.[Qual condição Especial?], BaseConcurso.STATUS, BaseConcurso.TÍTULOS, BaseConcurso.CG, BaseConcurso.PORT, BaseConcurso.LSUS, BaseConcurso.CTP, BaseConcurso.IDOSO, BaseConcurso.OBJETIVA, BaseConcurso.[Cota Racial], BaseConcurso.[CARGO 2], BaseConcurso.MAT, BaseConcurso.[NOTA FINAL], BaseConcurso.TextoDocCandidato, BaseConcurso.[COMO FICOU SABENDO DO CERTAME], BaseConcurso.ETNIA, BaseConcurso.[ENVIOU DOCUMENTAÇÃO2], BaseConcurso.[ENVIOU TITULO], BaseConcurso.SITUAÇÃO2, BaseConcurso.[SOLICITA NOME SOCIAL], BaseConcurso.[QUAL NOME SOCIAL], BaseConcurso.[CIDADE DE TRABALHO], BaseConcurso.[CIDADE DE PROVA], BaseConcurso.[PERÍODO DA PROVA], BaseConcurso.[SOLICITOU ISENÇÃO], BaseConcurso.[ID DA INSCRIÇÃO], BaseConcurso.[ID DO CADASTRO], BaseConcurso.[DATA DA APLICAÇÃO], BaseConcurso.[COD DO CERTAME], BaseConcurso.FOTO, BaseConcurso.cli_ima, BaseConcurso.[Foto Doc F], BaseConcurso.[Foto Doc V], BaseConcurso.[CLASS PCD], BaseConcurso.[CLASS COTA RACIAL]
FROM BaseConcurso
ORDER BY BaseConcurso.Edital DESC , BaseConcurso.CARGO, BaseConcurso.POSICAO;


--- CONSULTA: BaseConcurso Consulta 2 (tipo 0) ---
SELECT BaseConcurso.Edital, BaseConcurso.INSC, BaseConcurso.Identificação, BaseConcurso.NOME, BaseConcurso.CPF, BaseConcurso.IDENT, BaseConcurso.NASC, BaseConcurso.FILHOS, BaseConcurso.ENDERECO, BaseConcurso.BAIRRO, BaseConcurso.MUNICIPIO, BaseConcurso.UF, BaseConcurso.CEP, BaseConcurso.TEL, BaseConcurso.CEL, BaseConcurso.TOTAL, BaseConcurso.CARGO, BaseConcurso.POSICAO, BaseConcurso.SecratariO, BaseConcurso.Secretaria, BaseConcurso.QtEdital, BaseConcurso.CorrespondênciaEnviada, BaseConcurso.Acumulação, BaseConcurso.NDemitido, BaseConcurso.Curriculo, BaseConcurso.email, BaseConcurso.ContaBanco, BaseConcurso.Compareceu, BaseConcurso.Documentação, BaseConcurso.Desistente, BaseConcurso.Reclassificado, BaseConcurso.NãoCompareceu, BaseConcurso.s_GUID, BaseConcurso.s_ColLineage, BaseConcurso.s_Generation, BaseConcurso.s_Lineage, BaseConcurso.[Orgão Expedidor], BaseConcurso.[Nome da mãe], BaseConcurso.Sexo, BaseConcurso.Num, BaseConcurso.NIS, BaseConcurso.[Cor da Pele], BaseConcurso.Escolaridade, BaseConcurso.[Vaga PNE 2], BaseConcurso.[Vaga PNE], BaseConcurso.[Vaga AFRO], BaseConcurso.PNE, BaseConcurso.[Qual Necessidade Especial?], BaseConcurso.[Cond Especial], BaseConcurso.[Qual condição Especial?], BaseConcurso.STATUS, BaseConcurso.TÍTULOS, BaseConcurso.CG, BaseConcurso.PORT, BaseConcurso.LSUS, BaseConcurso.CTP, BaseConcurso.IDOSO, BaseConcurso.OBJETIVA, BaseConcurso.[Cota Racial], BaseConcurso.[CARGO 2]
FROM BaseConcurso
ORDER BY BaseConcurso.Edital DESC , BaseConcurso.CARGO, BaseConcurso.POSICAO;


--- CONSULTA: BaseConcurso Consulta Pofessores (tipo 0) ---
SELECT BaseConcurso.Edital, BaseConcurso.[CLASS PCD], BaseConcurso.[CLASS COTA RACIAL], BaseConcurso.Identificação, BaseConcurso.Num, BaseConcurso.NOME, BaseConcurso.ENDERECO, BaseConcurso.BAIRRO, BaseConcurso.MUNICIPIO, BaseConcurso.UF, BaseConcurso.CEP, BaseConcurso.TEL, BaseConcurso.CEL, BaseConcurso.CARGO, BaseConcurso.POSICAO, BaseConcurso.email, BaseConcurso.Compareceu, BaseConcurso.Documentação, BaseConcurso.Desistente, BaseConcurso.Reclassificado, BaseConcurso.NãoCompareceu, BaseConcurso.STATUS, DLookUp("[Documento]","[Documentos]","[Inscrição] = '" & [BaseConcurso].[INSC] & "' AND [Documento] LIKE 'Convoca*' AND [Documento] NOT LIKE '*Temp*'") AS [Convocação no Documento], DLookUp("[Data]","[Documentos]","[Inscrição] = '" & [BaseConcurso].[INSC] & "' AND [Documento] LIKE 'Convoca*' AND [Documento] NOT LIKE '*Temp*'") AS [Data da convocação]
FROM BaseConcurso
WHERE (((BaseConcurso.Edital) Like "*CP*") AND ((BaseConcurso.CARGO) Like "*docen*") AND ((BaseConcurso.STATUS) Like "habili*"))
ORDER BY BaseConcurso.Edital, BaseConcurso.CARGO, BaseConcurso.POSICAO;


--- CONSULTA: BaseConcurso Consulta Pofessores documentos (tipo 0) ---
SELECT Documentos.Código, Documentos.Documento, Documentos.Numeração, Documentos.Data, Documentos.Inscrição, Documentos.Numero, Documentos.Secretaria, Documentos.TextoDoc, Documentos.Gen_TextoDoc, Documentos.s_GUID, Documentos.Aen_TextoDoc, Documentos.s_ColLineage, Documentos.s_Generation, Documentos.s_Lineage, Documentos.ProcessoSolicitação
FROM Documentos;


--- CONSULTA: BaseConcurso Consulta Relatorios (tipo 0) ---
SELECT BaseConcurso.Identificação, Documentos.Documento, Documentos.Data, BaseConcurso.[Edital-Detalhamento], BaseConcurso.Reclassificado, Documentos.Numeração, BaseConcurso.Edital, BaseConcurso.[Orgão Expedidor], BaseConcurso.[Nome da mãe], BaseConcurso.Sexo, BaseConcurso.Num, BaseConcurso.NIS, BaseConcurso.[Cor da Pele], BaseConcurso.Escolaridade, BaseConcurso.[Vaga PNE 2], BaseConcurso.[Vaga PNE], BaseConcurso.[Vaga AFRO], BaseConcurso.PNE, BaseConcurso.[Qual Necessidade Especial?], BaseConcurso.[Cond Especial], BaseConcurso.[Qual condição Especial?], BaseConcurso.STATUS, BaseConcurso.TÍTULOS, BaseConcurso.CG, BaseConcurso.PORT, BaseConcurso.LSUS, BaseConcurso.CTP, BaseConcurso.IDOSO, BaseConcurso.OBJETIVA, BaseConcurso.[Cota Racial], BaseConcurso.[CARGO 2], [BaseConcurso Consulta].Desistente, BaseConcurso.Documentação, Documentos.Documento, Documentos.Data, BaseConcurso.Compareceu, BaseConcurso.ContaBanco, BaseConcurso.email, BaseConcurso.NOME, BaseConcurso.CPF, BaseConcurso.INSC, BaseConcurso.IDENT, BaseConcurso.NASC, BaseConcurso.FILHOS, BaseConcurso.ENDERECO, BaseConcurso.BAIRRO, BaseConcurso.MUNICIPIO, BaseConcurso.UF, BaseConcurso.CEP, BaseConcurso.TEL, BaseConcurso.CEL, BaseConcurso.TOTAL, BaseConcurso.POSICAO, BaseConcurso.CARGO, BaseConcurso.Secretaria, BaseConcurso.QtEdital, BaseConcurso.CorrespondênciaEnviada, BaseConcurso.Acumulação, BaseConcurso.NDemitido, BaseConcurso.Curriculo, BaseConcurso.SecratariO, BaseConcurso.TEL
FROM (BaseConcurso INNER JOIN Documentos ON BaseConcurso.INSC = Documentos.Inscrição) INNER JOIN [BaseConcurso Consulta] ON BaseConcurso.Identificação = [BaseConcurso Consulta].Identificação
WHERE (((Documentos.Documento)="Convocação" Or (Documentos.Documento)="Convocação CP" Or (Documentos.Documento)="Convocação Processo Seletivo" Or (Documentos.Documento)="Convocação PSS"))
ORDER BY BaseConcurso.POSICAO, BaseConcurso.CARGO;


--- CONSULTA: BaseConcurso Consulta RelatoriosDesistente (tipo 0) ---
SELECT BaseConcurso.Identificação, BaseConcurso.NOME, BaseConcurso.CARGO, BaseConcurso.POSICAO, Documentos.Data, Documentos.Numeração, [BaseConcurso Consulta].NãoCompareceu, [BaseConcurso Consulta].Desistente, [BaseConcurso Consulta].Reclassificado
FROM (BaseConcurso INNER JOIN Documentos ON BaseConcurso.INSC = Documentos.Inscrição) INNER JOIN [BaseConcurso Consulta] ON BaseConcurso.Identificação = [BaseConcurso Consulta].Identificação
WHERE ((([BaseConcurso Consulta].Desistente)=True));


--- CONSULTA: BaseConcurso Consulta RelatoriosNãoCompareceu (tipo 0) ---
SELECT BaseConcurso.Identificação, BaseConcurso.NOME, BaseConcurso.CARGO, BaseConcurso.POSICAO, Documentos.Data, Documentos.Numeração, [BaseConcurso Consulta].NãoCompareceu, [BaseConcurso Consulta].Desistente, [BaseConcurso Consulta].Reclassificado
FROM (BaseConcurso INNER JOIN Documentos ON BaseConcurso.INSC=Documentos.Inscrição) INNER JOIN [BaseConcurso Consulta] ON BaseConcurso.Identificação=[BaseConcurso Consulta].Identificação
WHERE ((([BaseConcurso Consulta].NãoCompareceu)=-1));


--- CONSULTA: BaseConcurso Consulta RelatoriosNC (tipo 0) ---
SELECT BaseConcurso.Identificação, BaseConcurso.NOME, BaseConcurso.CARGO, BaseConcurso.POSICAO, Documentos.Data, Documentos.Numeração, [BaseConcurso Consulta].NãoCompareceu, [BaseConcurso Consulta].Desistente, [BaseConcurso Consulta].Reclassificado
FROM (BaseConcurso INNER JOIN Documentos ON BaseConcurso.INSC = Documentos.Inscrição) INNER JOIN [BaseConcurso Consulta] ON BaseConcurso.Identificação = [BaseConcurso Consulta].Identificação;


--- CONSULTA: BaseConcurso Consulta RelatoriosReclassificado (tipo 0) ---
SELECT BaseConcurso.Identificação, BaseConcurso.NOME, BaseConcurso.CARGO, BaseConcurso.POSICAO, Documentos.Data, Documentos.Numeração, [BaseConcurso Consulta].NãoCompareceu, [BaseConcurso Consulta].Desistente, [BaseConcurso Consulta].Reclassificado
FROM (BaseConcurso INNER JOIN Documentos ON BaseConcurso.INSC=Documentos.Inscrição) INNER JOIN [BaseConcurso Consulta] ON BaseConcurso.Identificação=[BaseConcurso Consulta].Identificação
WHERE ((([BaseConcurso Consulta].Reclassificado)<>""));


--- CONSULTA: BaseConcurso Dados Candidato (tipo 0) ---
SELECT BaseConcurso.SecratariO, BaseConcurso.Identificação, BaseConcurso.[Edital-Detalhamento], BaseConcurso.Edital, BaseConcurso.email, BaseConcurso.NOME, BaseConcurso.TextoDocCandidato, BaseConcurso.CPF, BaseConcurso.Edital, BaseConcurso.[Orgão Expedidor], BaseConcurso.[Nome da mãe], BaseConcurso.Sexo, BaseConcurso.Num, BaseConcurso.NIS, BaseConcurso.[Cor da Pele], BaseConcurso.Escolaridade, BaseConcurso.[Vaga PNE 2], BaseConcurso.[Vaga PNE], BaseConcurso.[Vaga AFRO], BaseConcurso.PNE, BaseConcurso.[Qual Necessidade Especial?], BaseConcurso.[Cond Especial], BaseConcurso.[Qual condição Especial?], BaseConcurso.STATUS, BaseConcurso.TÍTULOS, BaseConcurso.CG, BaseConcurso.PORT, BaseConcurso.LSUS, BaseConcurso.CTP, BaseConcurso.IDOSO, BaseConcurso.OBJETIVA, BaseConcurso.[Cota Racial], BaseConcurso.[CARGO 2], BaseConcurso.INSC, BaseConcurso.IDENT, BaseConcurso.NASC, BaseConcurso.FILHOS, BaseConcurso.ENDERECO, BaseConcurso.BAIRRO, BaseConcurso.MUNICIPIO, BaseConcurso.UF, BaseConcurso.CEP, BaseConcurso.TEL, BaseConcurso.CEL, BaseConcurso.TOTAL, BaseConcurso.POSICAO, BaseConcurso.CARGO, BaseConcurso.Secretaria, BaseConcurso.QtEdital, BaseConcurso.CorrespondênciaEnviada, BaseConcurso.Acumulação, BaseConcurso.NDemitido, BaseConcurso.Curriculo
FROM BaseConcurso
WHERE (((BaseConcurso.Identificação)=[Formulários]![Dados Concursados]![Identificação]));


--- CONSULTA: BaseConcurso Dados Candidato consulta (tipo 0) ---
SELECT BaseConcurso.SecratariO, BaseConcurso.Identificação, BaseConcurso.[Edital-Detalhamento], BaseConcurso.NOME, BaseConcurso.CPF, BaseConcurso.Edital, BaseConcurso.[Orgão Expedidor], BaseConcurso.[Nome da mãe], BaseConcurso.Sexo, BaseConcurso.Num, BaseConcurso.NIS, BaseConcurso.[Cor da Pele], BaseConcurso.Escolaridade, BaseConcurso.[Vaga PNE 2], BaseConcurso.[Vaga PNE], BaseConcurso.[Vaga AFRO], BaseConcurso.PNE, BaseConcurso.[Qual Necessidade Especial?], BaseConcurso.[Cond Especial], BaseConcurso.[Qual condição Especial?], BaseConcurso.STATUS, BaseConcurso.TÍTULOS, BaseConcurso.CG, BaseConcurso.PORT, BaseConcurso.LSUS, BaseConcurso.CTP, BaseConcurso.IDOSO, BaseConcurso.OBJETIVA, BaseConcurso.[Cota Racial], BaseConcurso.[CARGO 2], BaseConcurso.INSC, BaseConcurso.IDENT, BaseConcurso.NASC, BaseConcurso.FILHOS, BaseConcurso.ENDERECO, BaseConcurso.BAIRRO, BaseConcurso.MUNICIPIO, BaseConcurso.UF, BaseConcurso.CEP, BaseConcurso.TEL, BaseConcurso.CEL, BaseConcurso.TOTAL, BaseConcurso.POSICAO, BaseConcurso.CARGO, BaseConcurso.Secretaria, BaseConcurso.QtEdital, BaseConcurso.CorrespondênciaEnviada, BaseConcurso.Acumulação, BaseConcurso.NDemitido, BaseConcurso.Curriculo
FROM BaseConcurso
WHERE (((BaseConcurso.Identificação)=[Formulários]![Dados Concursados]![Identificação]));


--- CONSULTA: BaseConcurso Dados Candidato Consulta 1 (tipo 0) ---
SELECT BaseConcurso.SecratariO, BaseConcurso.Identificação, BaseConcurso.NOME, BaseConcurso.TextoDocCandidato, BaseConcurso.CPF, BaseConcurso.Edital, BaseConcurso.[Orgão Expedidor], BaseConcurso.[Nome da mãe], BaseConcurso.Sexo, BaseConcurso.Num, BaseConcurso.NIS, BaseConcurso.[Cor da Pele], BaseConcurso.Escolaridade, BaseConcurso.[Vaga PNE 2], BaseConcurso.[Vaga PNE], BaseConcurso.[Vaga AFRO], BaseConcurso.PNE, BaseConcurso.[Qual Necessidade Especial?], BaseConcurso.[Cond Especial], BaseConcurso.[Qual condição Especial?], BaseConcurso.STATUS, BaseConcurso.TÍTULOS, BaseConcurso.CG, BaseConcurso.PORT, BaseConcurso.LSUS, BaseConcurso.CTP, BaseConcurso.IDOSO, BaseConcurso.OBJETIVA, BaseConcurso.[Cota Racial], BaseConcurso.[CARGO 2], BaseConcurso.INSC, BaseConcurso.IDENT, BaseConcurso.NASC, BaseConcurso.FILHOS, BaseConcurso.ENDERECO, BaseConcurso.BAIRRO, BaseConcurso.MUNICIPIO, BaseConcurso.UF, BaseConcurso.CEP, BaseConcurso.TEL, BaseConcurso.CEL, BaseConcurso.TOTAL, BaseConcurso.POSICAO, BaseConcurso.CARGO, BaseConcurso.Secretaria, BaseConcurso.QtEdital, BaseConcurso.CorrespondênciaEnviada, BaseConcurso.Acumulação, BaseConcurso.NDemitido, BaseConcurso.Curriculo
FROM BaseConcurso
WHERE (((BaseConcurso.Identificação)=[Formulários]![Dados Concursados Consulta]![Identificação]));


--- CONSULTA: BaseConcurso Dados CandidatoTel (tipo 0) ---
SELECT BaseConcurso.SecratariO, BaseConcurso.Identificação, BaseConcurso.NOME, BaseConcurso.[Edital-Detalhamento], BaseConcurso.Edital, BaseConcurso.[Orgão Expedidor], BaseConcurso.[Nome da mãe], BaseConcurso.Sexo, BaseConcurso.Num, BaseConcurso.NIS, BaseConcurso.[Cor da Pele], BaseConcurso.Escolaridade, BaseConcurso.[Vaga PNE 2], BaseConcurso.[Vaga PNE], BaseConcurso.[Vaga AFRO], BaseConcurso.PNE, BaseConcurso.[Qual Necessidade Especial?], BaseConcurso.[Cond Especial], BaseConcurso.[Qual condição Especial?], BaseConcurso.STATUS, BaseConcurso.TÍTULOS, BaseConcurso.CG, BaseConcurso.PORT, BaseConcurso.LSUS, BaseConcurso.CTP, BaseConcurso.IDOSO, BaseConcurso.OBJETIVA, BaseConcurso.[Cota Racial], BaseConcurso.[CARGO 2], Documentos.Numeração, BaseConcurso.CPF, BaseConcurso.INSC, BaseConcurso.IDENT, BaseConcurso.NASC, BaseConcurso.FILHOS, BaseConcurso.ENDERECO, BaseConcurso.BAIRRO, BaseConcurso.MUNICIPIO, BaseConcurso.UF, BaseConcurso.CEP, BaseConcurso.TEL, BaseConcurso.CEL, BaseConcurso.TOTAL, BaseConcurso.POSICAO, BaseConcurso.CARGO, BaseConcurso.Secretaria, BaseConcurso.QtEdital, BaseConcurso.CorrespondênciaEnviada, BaseConcurso.Acumulação, BaseConcurso.NDemitido, BaseConcurso.Curriculo
FROM BaseConcurso INNER JOIN Documentos ON BaseConcurso.INSC = Documentos.Inscrição
WHERE (((BaseConcurso.Identificação)=[Formulários]![Dados Concursados]![Identificação]));


--- CONSULTA: BaseConcurso Dados CandidatoTel consulta (tipo 0) ---
SELECT BaseConcurso.SecratariO, BaseConcurso.Identificação, BaseConcurso.email, BaseConcurso.NOME, BaseConcurso.Edital, BaseConcurso.[Orgão Expedidor], BaseConcurso.[Nome da mãe], BaseConcurso.Sexo, BaseConcurso.Num, BaseConcurso.NIS, BaseConcurso.[Cor da Pele], BaseConcurso.Escolaridade, BaseConcurso.[Vaga PNE 2], BaseConcurso.[Vaga PNE], BaseConcurso.[Vaga AFRO], BaseConcurso.PNE, BaseConcurso.[Qual Necessidade Especial?], BaseConcurso.[Cond Especial], BaseConcurso.[Qual condição Especial?], BaseConcurso.STATUS, BaseConcurso.TÍTULOS, BaseConcurso.CG, BaseConcurso.PORT, BaseConcurso.LSUS, BaseConcurso.CTP, BaseConcurso.IDOSO, BaseConcurso.OBJETIVA, BaseConcurso.[Cota Racial], BaseConcurso.[CARGO 2], Documentos.Numeração, BaseConcurso.CPF, BaseConcurso.INSC, BaseConcurso.IDENT, BaseConcurso.NASC, BaseConcurso.FILHOS, BaseConcurso.ENDERECO, BaseConcurso.BAIRRO, BaseConcurso.MUNICIPIO, BaseConcurso.UF, BaseConcurso.CEP, BaseConcurso.TEL, BaseConcurso.CEL, BaseConcurso.TOTAL, BaseConcurso.POSICAO, BaseConcurso.CARGO, BaseConcurso.Secretaria, BaseConcurso.QtEdital, BaseConcurso.CorrespondênciaEnviada, BaseConcurso.Acumulação, BaseConcurso.NDemitido, BaseConcurso.Curriculo
FROM BaseConcurso INNER JOIN Documentos ON BaseConcurso.INSC = Documentos.Inscrição
WHERE (((BaseConcurso.Identificação)=[Formulários]![Dados Concursados Consulta]![Identificação]));


--- CONSULTA: BaseConcurso Dados Estagiário (tipo 0) ---
SELECT Estagiarios.Nome, Estagiarios.Secretária, Estagiarios.Supervisor, Estagiarios.Curso, Estagiarios.Lotação
FROM Estagiarios
WHERE (((Estagiarios.Nome)=[Formulários]![Estagiario tela inicial]![NOME]));


--- CONSULTA: CargosProcessadosPedidosCandidatos (tipo 0) ---
SELECT BaseConcurso.Identificação, BaseConcurso.ProcessoSolicitação, BaseConcurso.Desistente, BaseConcurso.ProcessoSolicitação, BaseConcurso.Documentação, BaseConcurso.[INSCRIÇÃO COMPLETA], BaseConcurso.NOME, BaseConcurso.CARGO, BaseConcurso.Secretaria, BaseConcurso.POSICAO, BaseConcurso.Compareceu, BaseConcurso.Desistente, BaseConcurso.Documentação, BaseConcurso.INSC, BaseConcurso.Edital, BaseConcurso.STATUS
FROM BaseConcurso
WHERE (((BaseConcurso.CARGO)=[Formulários]![Banco1]![Cargos ProcessadosPedidosProcessados].[Formulário]![CombinaçãoSolicitaçõesSecretaria]) AND ((BaseConcurso.Compareceu)=[Formulários]![Banco1]![Cargos ProcessadosPedidosProcessados].[Formulário]![Seleção46] Or (BaseConcurso.Compareceu)=[Formulários]![Banco1]![Cargos ProcessadosPedidosProcessados].[Formulário]![Seleção52]) AND ((BaseConcurso.Desistente)=[Formulários]![Banco1]![Cargos ProcessadosPedidosProcessados].[Formulário]![Seleção48] Or (BaseConcurso.Desistente)=[Formulários]![Banco1]![Cargos ProcessadosPedidosProcessados].[Formulário]![Seleção52]) AND ((BaseConcurso.Documentação)=[Formulários]![Banco1]![Cargos ProcessadosPedidosProcessados].[Formulário]![Seleção47] Or (BaseConcurso.Documentação)=[Formulários]![Banco1]![Cargos ProcessadosPedidosProcessados].[Formulário]![Seleção52]) AND ((BaseConcurso.Edital)=[Formulários]![Banco1]![Cargos ProcessadosPedidosProcessados].[Formulário]![Combinação130]) AND ((BaseConcurso.STATUS)="Habilitado"))
ORDER BY BaseConcurso.CARGO, BaseConcurso.POSICAO;


--- CONSULTA: CargosProcessadosPedidosCandidatos Cota (tipo 0) ---
SELECT BaseConcurso.Identificação, BaseConcurso.Desistente, BaseConcurso.[CLASS COTA RACIAL], BaseConcurso.Compareceu, BaseConcurso.Documentação, BaseConcurso.Desistente, BaseConcurso.ProcessoSolicitação, BaseConcurso.Documentação, BaseConcurso.[INSCRIÇÃO COMPLETA], BaseConcurso.NOME, BaseConcurso.CARGO, BaseConcurso.Secretaria, BaseConcurso.POSICAO, BaseConcurso.Compareceu, BaseConcurso.INSC, BaseConcurso.Edital, BaseConcurso.STATUS
FROM BaseConcurso
WHERE (((BaseConcurso.[CLASS COTA RACIAL])<>'') AND ((BaseConcurso.Desistente)=[Formulários]![Banco1]![Cargos ProcessadosPedidosProcessados].[Formulário]![Seleção48] Or (BaseConcurso.Desistente)=[Formulários]![Banco1]![Cargos ProcessadosPedidosProcessados].[Formulário]![Seleção52]) AND ((BaseConcurso.Documentação)=[Formulários]![Banco1]![Cargos ProcessadosPedidosProcessados].[Formulário]![Seleção47] Or (BaseConcurso.Documentação)=[Formulários]![Banco1]![Cargos ProcessadosPedidosProcessados].[Formulário]![Seleção52]) AND ((BaseConcurso.CARGO)=[Formulários]![Banco1]![Cargos ProcessadosPedidosProcessados].[Formulário]![CombinaçãoSolicitaçõesSecretaria]) AND ((BaseConcurso.Compareceu)=[Formulários]![Banco1]![Cargos ProcessadosPedidosProcessados].[Formulário]![Seleção46] Or (BaseConcurso.Compareceu)=[Formulários]![Banco1]![Cargos ProcessadosPedidosProcessados].[Formulário]![Seleção52]) AND ((BaseConcurso.Edital)=[Formulários]![Banco1]![Cargos ProcessadosPedidosProcessados].[Formulário]![Combinação130]) AND ((BaseConcurso.STATUS)="Habilitado"))
ORDER BY BaseConcurso.[CLASS COTA RACIAL], BaseConcurso.CARGO;


--- CONSULTA: CargosProcessadosPedidosCandidatos PcD (tipo 0) ---
SELECT BaseConcurso.Identificação, BaseConcurso.Desistente, BaseConcurso.[CLASS PCD], BaseConcurso.Compareceu, BaseConcurso.Documentação, BaseConcurso.Desistente, BaseConcurso.ProcessoSolicitação, BaseConcurso.Documentação, BaseConcurso.[INSCRIÇÃO COMPLETA], BaseConcurso.NOME, BaseConcurso.CARGO, BaseConcurso.Secretaria, BaseConcurso.POSICAO, BaseConcurso.Compareceu, BaseConcurso.INSC, BaseConcurso.Edital, BaseConcurso.STATUS
FROM BaseConcurso
WHERE (((BaseConcurso.[CLASS PCD])<>'') AND ((BaseConcurso.Desistente)=[Formulários]![Banco1]![Cargos ProcessadosPedidosProcessados].[Formulário]![Seleção48] Or (BaseConcurso.Desistente)=[Formulários]![Banco1]![Cargos ProcessadosPedidosProcessados].[Formulário]![Seleção52]) AND ((BaseConcurso.Documentação)=[Formulários]![Banco1]![Cargos ProcessadosPedidosProcessados].[Formulário]![Seleção47] Or (BaseConcurso.Documentação)=[Formulários]![Banco1]![Cargos ProcessadosPedidosProcessados].[Formulário]![Seleção52]) AND ((BaseConcurso.CARGO)=[Formulários]![Banco1]![Cargos ProcessadosPedidosProcessados].[Formulário]![CombinaçãoSolicitaçõesSecretaria]) AND ((BaseConcurso.Compareceu)=[Formulários]![Banco1]![Cargos ProcessadosPedidosProcessados].[Formulário]![Seleção46] Or (BaseConcurso.Compareceu)=[Formulários]![Banco1]![Cargos ProcessadosPedidosProcessados].[Formulário]![Seleção52]) AND ((BaseConcurso.Edital)=[Formulários]![Banco1]![Cargos ProcessadosPedidosProcessados].[Formulário]![Combinação130]) AND ((BaseConcurso.STATUS)="Habilitado"))
ORDER BY BaseConcurso.[CLASS PCD], BaseConcurso.CARGO;


--- CONSULTA: CargosProcessadosPedidosCandidatos Total (tipo 0) ---
SELECT BaseConcurso.Identificação, BaseConcurso.ProcessoSolicitação, BaseConcurso.ProcessoSolicitação, BaseConcurso.[INSCRIÇÃO COMPLETA], BaseConcurso.NOME, BaseConcurso.CARGO, BaseConcurso.Secretaria, BaseConcurso.POSICAO, BaseConcurso.[CLASS COTA RACIAL], BaseConcurso.[CLASS PCD], BaseConcurso.Compareceu, BaseConcurso.Desistente, BaseConcurso.Documentação, BaseConcurso.IDADE, BaseConcurso.INSC, BaseConcurso.Edital, BaseConcurso.STATUS
FROM BaseConcurso
WHERE (((BaseConcurso.CARGO)=[Formulários]![Banco1]![Cargos ProcessadosPedidosProcessados].[Formulário]![CombinaçãoSolicitaçõesSecretaria]) AND ((BaseConcurso.Compareceu)=[Formulários]![Banco1]![Cargos ProcessadosPedidosProcessados].[Formulário]![Seleção46] Or (BaseConcurso.Compareceu)=[Formulários]![Banco1]![Cargos ProcessadosPedidosProcessados].[Formulário]![Seleção52]) AND ((BaseConcurso.Desistente)=[Formulários]![Banco1]![Cargos ProcessadosPedidosProcessados].[Formulário]![Seleção48] Or (BaseConcurso.Desistente)=[Formulários]![Banco1]![Cargos ProcessadosPedidosProcessados].[Formulário]![Seleção52]) AND ((BaseConcurso.Documentação)=[Formulários]![Banco1]![Cargos ProcessadosPedidosProcessados].[Formulário]![Seleção47] Or (BaseConcurso.Documentação)=[Formulários]![Banco1]![Cargos ProcessadosPedidosProcessados].[Formulário]![Seleção52]) AND ((BaseConcurso.Edital)=[Formulários]![Banco1]![Cargos ProcessadosPedidosProcessados].[Formulário]![Combinação130]) AND ((BaseConcurso.STATUS)="Habilitado"))
ORDER BY BaseConcurso.CARGO, BaseConcurso.POSICAO;


--- CONSULTA: CargosSaldoFuturo xxxxxxxxxxxxx (tipo 0) ---
SELECT TabelaCargosVagas.[Cargos Efetivos], TabelaCargosVagas.Ocupados, TabelaCargosVagas.Vagos, DetalhesSolicitacao.QuantidadeSolicitada, [Vagos]-[QuantidadeSolicitada] AS SaldoFuturo
FROM TabelaCargosVagas INNER JOIN DetalhesSolicitacao ON TabelaCargosVagas.[Cargos Efetivos] = DetalhesSolicitacao.CargoSolicitado;


--- CONSULTA: Consulta Documentos apenas (tipo 0) ---
SELECT Documentos1.tipoDocumento, Documentos1.DataDocumento, Documentos1.Destinatário, Documentos1.processo, Documentos1.texto, Documentos1.CódDocumento, Documentos1.numeração, Documentos1.NumDocumento, Documentos1.tratamento, Documentos1.[informar pena?], Documentos1.Comentário, Documentos1.Gen_Comentário, Documentos1.Gen_texto, Documentos1.s_GUID, Documentos1.Aen_Comentário, Documentos1.Aen_texto, Documentos1.s_ColLineage, Documentos1.s_Generation, Documentos1.s_Lineage
FROM Documentos1;


--- CONSULTA: Consulta Documentos apenas1 (tipo 0) ---
SELECT Documentos.Comentário AS Expr1, Documentos.tipoDocumento AS Expr2, Documentos.[informar pena?] AS Expr3, Documentos.DataDocumento AS Expr4, Documentos.Destinatário AS Expr5, Documentos.processo AS Expr6, Documentos.texto AS Expr7, Documentos.CódDocumento AS Expr8, Documentos.numeração, Documentos.NumDocumento AS Expr9, Documentos.tratamento AS Expr10
FROM Documentos;


--- CONSULTA: ConsultaDocumentos (tipo 0) ---
SELECT Documentos1.NumDocumento, Documentos1.Comentário, Documentos1.[informar pena?], Documentos1.Destinatário, Documentos1.tratamento, Apenados.observações, Apenados.pena, Apenados.localPrestação, Apenados.RecebidaFrequencia, Apenados.ChefiaImediata, Apenados.tempoDaPena, Apenados.DtFinal, Apenados.processoPMRC, Apenados.ofícioTJ, Apenados.ofícioPMRC, Apenados.CÓD, Documentos1.texto, Documentos1.CódDocumento, Documentos1.processo, Apenados.[rua-num], Apenados.[cidade-estado], Apenados.bairro, Apenados.cep, Apenados.endereço, Documentos1.numeração, Apenados.nome, Apenados.processoPMRC, Apenados.processoPJ, Documentos1.DataDocumento, Documentos1.texto, Documentos1.tipoDocumento
FROM Apenados, Documentos1
WHERE (((Apenados.CÓD)=[Formulários]![Apenados1]![CÓD]) AND ((Documentos1.CódDocumento)=[Formulários]![Apenados1]![Documentos].[Formulário]![cód]) AND ((Documentos1.numeração)=[Formulários]![Apenados1]![Documentos].[Form]![Texto16]))
ORDER BY Documentos1.NumDocumento DESC;


--- CONSULTA: ConsultaDocumentos1 (tipo 0) ---
SELECT Documentos.NumDocumento AS Expr1, Documentos.Comentário AS Expr2, Documentos.[informar pena?] AS Expr3, Documentos.Destinatário AS Expr4, Documentos.tratamento AS Expr5, Apenados.observações AS Expr6, Apenados.pena AS Expr7, Apenados.localPrestação AS Expr8, Apenados.RecebidaFrequencia AS Expr9, Apenados.ChefiaImediata AS Expr10, Apenados.tempoDaPena AS Expr11, Apenados.DtFinal AS Expr12, Apenados.processoPMRC AS Expr13, Apenados.ofícioTJ AS Expr14, Apenados.ofícioPMRC AS Expr15, Apenados.CÓD AS Expr16, Documentos.texto AS Expr17, Documentos.CódDocumento AS Expr1, Documentos.processo AS Expr18, Documentos.numeração, Apenados.[rua-num] AS Expr19, Apenados.[cidade-estado] AS Expr20, Apenados.bairro AS Expr21, Apenados.cep AS Expr22, Apenados.endereço AS Expr23, Apenados.nome AS Expr24, Apenados.processoPMRC AS Expr25, Apenados.processoPJ AS Expr26, Documentos.DataDocumento AS Expr27, Documentos.texto AS Expr28, Documentos.tipoDocumento AS Expr29
FROM Apenados, Documentos
WHERE (((Apenados.CÓD)=[Formulários]![Apenados1]![CÓD]) AND ((Documentos.numeração)=[Formulários]![Apenados1]![Documentos].[Form]![Texto16]))
ORDER BY Documentos.NumDocumento DESC;


--- CONSULTA: ConsultaStatus (tipo 0) ---
SELECT;


--- CONSULTA: ConsultaStatus1 (tipo 0) ---
SELECT;


--- CONSULTA: ConsultaTotalQuantidadesPorCargo (tipo 0) ---
SELECT Solicitacoes.Código, Solicitacoes.Memo, Solicitacoes.DataMemo, Solicitacoes.Secretaria, Solicitacoes.NumeroVagas, Solicitacoes.Processo, Solicitacoes.[Outras informações], DetalhesSolicitacao.ID, DetalhesSolicitacao.CodigoSolicitacao, DetalhesSolicitacao.CargoSolicitado, DetalhesSolicitacao.QuantidadeSolicitada
FROM Solicitacoes INNER JOIN DetalhesSolicitacao ON Solicitacoes.Código = DetalhesSolicitacao.CodigoSolicitacao;


--- CONSULTA: DetalhesPedidos Consulta (tipo 0) ---
SELECT DetalhesSolicitacao.ID, DetalhesSolicitacao.CodigoSolicitacao, DetalhesSolicitacao.CargoSolicitado, DetalhesSolicitacao.QuantidadeSolicitada, DetalhesSolicitacao.Processo, DSum("QuantidadeSolicitada","DetalhesSolicitacao","CargoSolicitado='" & [CargoSolicitado] & "'") AS FutSaldo, DLookUp("Vagos","TabelaCargosVagas Consulta Saldo","[Cargos Efetivos]='" & [CargoSolicitado] & "'")-DSum("QuantidadeSolicitada","DetalhesSolicitacao","CargoSolicitado='" & [CargoSolicitado] & "'") AS SaldoFuturo, DLookUp("Secretaria","Solicitacoes","[Processo]='" & [Processo] & "'") AS SecretariaSolicitante
FROM DetalhesSolicitacao
WHERE (((DetalhesSolicitacao.Processo)=[Forms]![Banco1]![SolicitaçõesSecretaria].[Form]![ProcessoSolicitado]))
ORDER BY DetalhesSolicitacao.CargoSolicitado;


--- CONSULTA: DetalhesPedidos Consulta 1 (tipo 0) ---
SELECT DetalhesSolicitacao.ID, DetalhesSolicitacao.CodigoSolicitacao, DetalhesSolicitacao.CargoSolicitado, DetalhesSolicitacao.QuantidadeSolicitada, DetalhesSolicitacao.Processo
FROM DetalhesSolicitacao
WHERE (((DetalhesSolicitacao.Processo)=[Forms]![Dados Concursados Consulta]![SolicitaçõesSecretaria].[Form]![ProcessoSolicitado]))
ORDER BY DetalhesSolicitacao.CargoSolicitado;


--- CONSULTA: DetalhesPedidos Consulta Secretaria (tipo 0) ---
SELECT DetalhesSolicitacao.ID, DetalhesSolicitacao.CodigoSolicitacao, DetalhesSolicitacao.CargoSolicitado, DetalhesSolicitacao.QuantidadeSolicitada, DetalhesSolicitacao.Processo, DSum("QuantidadeSolicitada","DetalhesSolicitacao","CargoSolicitado='" & [CargoSolicitado] & "'") AS FutSaldo, DLookUp("Vagos","TabelaCargosVagas Consulta Saldo","[Cargos Efetivos]='" & [CargoSolicitado] & "'")-DSum("QuantidadeSolicitada","DetalhesSolicitacao","CargoSolicitado='" & [CargoSolicitado] & "'") AS SaldoFuturo, DLookUp("Secretaria","Solicitacoes","[Processo]='" & [Processo] & "'") AS SecretariaSolicitante
FROM DetalhesSolicitacao
WHERE (((DLookUp("Secretaria","Solicitacoes","[Processo]='" & [Processo] & "'"))=[Formulários]![Banco1]![Filho350].[Formulário]![Formação]))
ORDER BY DetalhesSolicitacao.CargoSolicitado;


--- CONSULTA: DetalhesSolicitacao Consulta (tipo 0) ---
SELECT DISTINCTROW DetalhesSolicitacao.ID, DetalhesSolicitacao.CodigoSolicitacao, DetalhesSolicitacao.CargoSolicitado, DetalhesSolicitacao.Processo, DetalhesSolicitacao.QuantidadeSolicitada, Sum(DetalhesSolicitacao.QuantidadeSolicitada) AS [Soma De QuantidadeSolicitada], Count(*) AS [Contar De DetalhesSolicitacao]
FROM DetalhesSolicitacao
GROUP BY DetalhesSolicitacao.ID, DetalhesSolicitacao.CodigoSolicitacao, DetalhesSolicitacao.CargoSolicitado, DetalhesSolicitacao.Processo, DetalhesSolicitacao.QuantidadeSolicitada;


--- CONSULTA: DetalhesSolicitacao Consulta Edital (tipo 0) ---
SELECT DISTINCTROW Count(*) AS [Contar De DetalhesSolicitacao], Solicitacoes.Edital, BaseConcurso.[Edital-Detalhamento], Solicitacoes.Processo, Documentos.ProcessoSolicitação, BaseConcurso.[Edital-Detalhamento]
FROM Documentos INNER JOIN (Solicitacoes INNER JOIN BaseConcurso ON Solicitacoes.Edital = BaseConcurso.Edital) ON Documentos.ProcessoSolicitação = Solicitacoes.Processo
GROUP BY Solicitacoes.Edital, Solicitacoes.Processo, Documentos.ProcessoSolicitação, BaseConcurso.[Edital-Detalhamento], BaseConcurso.[Edital-Detalhamento]
HAVING (((Solicitacoes.Processo)=[Formulários]![Dados Concursados]![Documentos].[Formulário]![ProcessoSolicitação]));


--- CONSULTA: Documentos Consulta (tipo 0) ---
SELECT Documentos.Código, Documentos.Secretaria, Documentos.Numero, Documentos.Documento, Documentos.Numeração, Documentos.Data, Documentos.Inscrição
FROM Documentos
WHERE (((Documentos.Inscrição)=[Formulários]![Dados Concursados Consulta]![INSC]));


--- CONSULTA: DocumentosCandidatos (tipo 0) ---
SELECT Documentos.Documento, BaseConcurso.[CLASS PCD], BaseConcurso.[Edital-Detalhamento], BaseConcurso.[CLASS COTA RACIAL], BaseConcurso.CARGO, Documentos.TextoDoc, BaseConcurso.TextoDocCandidato, BaseConcurso.Edital, BaseConcurso.[Orgão Expedidor], BaseConcurso.[Nome da mãe], BaseConcurso.Sexo, BaseConcurso.Num, BaseConcurso.NIS, BaseConcurso.[Cor da Pele], BaseConcurso.Escolaridade, BaseConcurso.[Vaga PNE 2], BaseConcurso.[Vaga PNE], BaseConcurso.[Vaga AFRO], BaseConcurso.PNE, BaseConcurso.[Qual Necessidade Especial?], BaseConcurso.[Cond Especial], BaseConcurso.[Qual condição Especial?], BaseConcurso.STATUS, BaseConcurso.TÍTULOS, BaseConcurso.CG, BaseConcurso.PORT, BaseConcurso.LSUS, BaseConcurso.CTP, BaseConcurso.IDOSO, BaseConcurso.OBJETIVA, BaseConcurso.[Cota Racial], BaseConcurso.[CARGO 2], BaseConcurso.IDENT, Documentos.Numero, BaseConcurso.CPF, Documentos.Numeração, Documentos.Inscrição, BaseConcurso.NOME, BaseConcurso.INSC, BaseConcurso.POSICAO, Documentos.Data, BaseConcurso.ENDERECO, BaseConcurso.BAIRRO, BaseConcurso.MUNICIPIO, BaseConcurso.UF, BaseConcurso.CEP, BaseConcurso.TEL, BaseConcurso.CEL, BaseConcurso.SecratariO, BaseConcurso.Secretaria
FROM BaseConcurso INNER JOIN Documentos ON BaseConcurso.INSC = Documentos.Inscrição
WHERE (((Documentos.Documento)=[Formulários]![Central de Documentos]![Documento]) AND ((Documentos.Data)=[Formulários]![Central de Documentos]![Data]))
ORDER BY BaseConcurso.CARGO, BaseConcurso.POSICAO;


--- CONSULTA: DocumentosCandidatos 2 (tipo 0) ---
SELECT BaseConcurso.[CLASS COTA RACIAL], Documentos.Documento, Documentos.TextoDoc, BaseConcurso.Edital, BaseConcurso.[Orgão Expedidor], BaseConcurso.[Nome da mãe], BaseConcurso.Sexo, BaseConcurso.Num, BaseConcurso.NIS, BaseConcurso.[Cor da Pele], BaseConcurso.Escolaridade, BaseConcurso.[Vaga PNE 2], BaseConcurso.[Vaga PNE], BaseConcurso.[Vaga AFRO], BaseConcurso.PNE, BaseConcurso.[Qual Necessidade Especial?], BaseConcurso.[Cond Especial], BaseConcurso.[Qual condição Especial?], BaseConcurso.STATUS, BaseConcurso.TÍTULOS, BaseConcurso.CG, BaseConcurso.PORT, BaseConcurso.LSUS, BaseConcurso.CTP, BaseConcurso.IDOSO, BaseConcurso.OBJETIVA, BaseConcurso.[Cota Racial], BaseConcurso.[CARGO 2], BaseConcurso.IDENT, Documentos.Numero, BaseConcurso.CPF, Documentos.Numeração, Documentos.Inscrição, BaseConcurso.NOME, BaseConcurso.INSC, BaseConcurso.CARGO, BaseConcurso.POSICAO, Documentos.Data, BaseConcurso.ENDERECO, BaseConcurso.BAIRRO, BaseConcurso.MUNICIPIO, BaseConcurso.UF, BaseConcurso.CEP, BaseConcurso.TEL, BaseConcurso.CEL, BaseConcurso.SecratariO, BaseConcurso.Secretaria
FROM BaseConcurso INNER JOIN Documentos ON BaseConcurso.INSC = Documentos.Inscrição
ORDER BY BaseConcurso.CARGO, BaseConcurso.POSICAO;


--- CONSULTA: DocumentosConsultaForm (tipo 0) ---
SELECT Documentos.Código, Documentos.Secretaria, Documentos.Numero, Documentos.ProcessoSolicitação, Documentos.Documento, Documentos.Numeração, Documentos.Data, Documentos.Inscrição
FROM Documentos
WHERE (((Documentos.Inscrição)=[Forms]![Dados Concursados]![INSC]))
ORDER BY Documentos.Data DESC;


--- CONSULTA: DocumentosConsultaForm Consulta 1 (tipo 0) ---
SELECT Documentos.Código, Documentos.Secretaria, Documentos.Numero, Documentos.ProcessoSolicitação, Documentos.Documento, Documentos.Numeração, Documentos.Data, Documentos.Inscrição
FROM Documentos
WHERE (((Documentos.Inscrição)=[Forms]![Dados Concursados Consulta]![INSC]));


--- CONSULTA: EndereçoApenados (tipo 0) ---
SELECT Apenados.nome AS Expr1, Apenados.endereço AS Expr2
FROM Apenados;


--- CONSULTA: EndereçoApenados1 (tipo 0) ---
SELECT Apenados.nome AS Expr1, Apenados.endereço AS Expr2
FROM Apenados;


--- CONSULTA: Estagiarios Consulta (tipo 0) ---
SELECT Estagiarios.Código, Estagiarios.Nr, Estagiarios.Nome, ContratoEstagio.Tutor, ContratoEstagio.Secretaria, Estagiarios.CPF, Estagiarios.RG, Estagiarios.Secretária, Estagiarios.Supervisor, Estagiarios.Lotação, Estagiarios.Curso, Estagiarios.Turno, Estagiarios.Polo, Estagiarios.Bairro, Estagiarios.Telefone, Estagiarios.[E-mail], Estagiarios.Deficiente, Estagiarios.Filhos, Estagiarios.[Inicio do estagio], Estagiarios.[Fim do estagio], Estagiarios.Obs, Estagiarios.Periodo, Estagiarios.Sexo, Estagiarios.Inicio, Estagiarios.Fim, Estagiarios.[Inscrição CIEE], Estagiarios.Endereço, Estagiarios.Cidade, Estagiarios.CEP, Estagiarios.UF, Estagiarios.[Data de Nascimento], Estagiarios.[TUTOR NOME], Estagiarios.[TUTOR CARGO], Estagiarios.[TUTOR FORMAÇÃO], Estagiarios.[TUTOR EMAIL], Estagiarios.[TUTOR CELULAR], Estagiarios.[TUTOR REGISTRO], Estagiarios.[1], Estagiarios.[2], Estagiarios.[3]
FROM ContratoEstagio INNER JOIN Estagiarios ON ContratoEstagio.CPF = Estagiarios.CPF
WHERE (((Estagiarios.Código)=[Formulários]![Estagiario tela inicial]![Identificação]));


--- CONSULTA: Estagiarios Consulta Cursos (tipo 0) ---
SELECT Estagiarios.Curso
FROM Estagiarios
GROUP BY Estagiarios.Curso
ORDER BY Estagiarios.Curso;


--- CONSULTA: Estagiarios Contratos (tipo 0) ---
SELECT Estagiarios.Código, Estagiarios.Nr, Estagiarios.Nome, Estagiarios.RG, Estagiarios.Supervisor, ContratoEstagio.valorTransporte, Estagiarios.Curso, Estagiarios.Turno, Estagiarios.Polo, Estagiarios.Bairro, Estagiarios.Telefone, Estagiarios.[E-mail], Estagiarios.Deficiente, Estagiarios.Filhos, Estagiarios.[Inicio do estagio], Estagiarios.[Fim do estagio], Estagiarios.Obs, Estagiarios.Periodo, Estagiarios.Sexo, Estagiarios.Inicio, Estagiarios.Fim, Estagiarios.[Inscrição CIEE], Estagiarios.Endereço, Estagiarios.Cidade, Estagiarios.CEP, Estagiarios.UF, Estagiarios.[Data de Nascimento], Estagiarios.[TUTOR NOME], Estagiarios.[TUTOR CARGO], Estagiarios.[TUTOR FORMAÇÃO], Estagiarios.[TUTOR EMAIL], Estagiarios.[TUTOR CELULAR], Estagiarios.[TUTOR REGISTRO], Estagiarios.[1], Estagiarios.[2], Estagiarios.[3], ContratoEstagio.Código, Estagiarios.Status, ContratoEstagio.DataInicio, ContratoEstagio.DataFinal, ContratoEstagio.Prazo, ContratoEstagio.CPF, ContratoEstagio.valorBolsa, ContratoEstagio.LocalEstágio, ContratoEstagio.Secretaria, ContratoEstagio.Secretario, ContratoEstagio.contaBanco, ContratoEstagio.status, ContratoEstagio.status, Tutor.Nome, Tutor.Formação, Tutor.Registro, Tutor.Email, Tutor.Celular, Tutor.Cargo, Tutor.Local, Tutor.Secretaria, Tutor.Atividades1, Tutor.Atividades2, Tutor.Atividades3, Tutor.[CPF-tutor]
FROM (Estagiarios INNER JOIN ContratoEstagio ON Estagiarios.CPF = ContratoEstagio.CPF) INNER JOIN Tutor ON ContratoEstagio.Tutor = Tutor.Nome
WHERE (((Estagiarios.Código)=[Formulários]![Estagiario tela inicial]![Identificação]) AND ((ContratoEstagio.Código)=[Formulários]![Estagiario tela inicial]![ContratoEstagio].[Formulário]![Código]) AND ((ContratoEstagio.CPF)=[Formulários]![Estagiario tela inicial]![ContratoEstagio].[Formulário]![CPF]) AND ((ContratoEstagio.status)="Ativo"));


--- CONSULTA: Estagiarios Contratos FolhaPonto (tipo 0) ---
SELECT Estagiarios.Código, Estagiarios.Nr, Estagiarios.Nome, Estagiarios.RG, Estagiarios.Supervisor, Estagiarios.Lotação, Estagiarios.Curso, Estagiarios.Turno, Estagiarios.Polo, Estagiarios.Bairro, Estagiarios.Telefone, Estagiarios.[E-mail], Estagiarios.Deficiente, Estagiarios.Filhos, Estagiarios.[Inicio do estagio], Estagiarios.[Fim do estagio], Estagiarios.Obs, Estagiarios.Periodo, Estagiarios.Sexo, Estagiarios.Inicio, Estagiarios.Fim, Estagiarios.[Inscrição CIEE], Estagiarios.Endereço, Estagiarios.Cidade, Estagiarios.CEP, Estagiarios.UF, Estagiarios.[Data de Nascimento], ContratoEstagio.Código, Estagiarios.Status, ContratoEstagio.DataInicio, ContratoEstagio.DataFinal, ContratoEstagio.Prazo, ContratoEstagio.CPF, ContratoEstagio.valorBolsa, ContratoEstagio.LocalEstágio, ContratoEstagio.Secretaria, ContratoEstagio.Secretario, ContratoEstagio.contaBanco, ContratoEstagio.status, Tutor.Nome, Estagiarios.UltimaFolhaPonto
FROM (Estagiarios INNER JOIN ContratoEstagio ON Estagiarios.CPF = ContratoEstagio.CPF) INNER JOIN Tutor ON ContratoEstagio.Tutor = Tutor.Nome
WHERE (((Estagiarios.Código)=[Formulários]![Estagiario tela inicial]![Identificação]) AND ((Estagiarios.Status)="Ativo") AND ((ContratoEstagio.CPF)=[Formulários]![Estagiario tela inicial]![ContratoEstagio].[Formulário]![CPF]) AND ((ContratoEstagio.status)="Ativo"));


--- CONSULTA: EstagiariosAtivosMesAno (tipo 0) ---
SELECT Frequencia.Código, Frequencia.[CPF-freq], Frequencia.ano, Frequencia.mês, Frequencia.ano, Frequencia.dia, Frequencia.mês, FolhaPagEstagiário.anoPag, FolhaPagEstagiário.mesPag, FolhaPagEstagiário.anoPag, FolhaPagEstagiário.mesPag, FolhaPagEstagiário.NunMemoPag, FolhaPagEstagiário.TextoDocPag, FolhaPagEstagiário.memoDatPag, Frequencia.dia, Frequencia.horaEntrada, Frequencia.horaSaida, Frequencia.Justificativa AS Expr1, Frequencia.faltas, Frequencia.diasTrabalhados, Estagiarios.Nr, Estagiarios.Nome, Estagiarios.CPF, Estagiarios.RG, Estagiarios.Secretária, Estagiarios.Supervisor, Estagiarios.Lotação, Estagiarios.Curso, Estagiarios.Turno, Estagiarios.Polo, Estagiarios.Bairro, Estagiarios.Telefone, Estagiarios.[E-mail], Estagiarios.Deficiente, Estagiarios.Filhos, Estagiarios.[Inicio do estagio], Estagiarios.[Fim do estagio], Estagiarios.Obs, Estagiarios.Periodo, Estagiarios.Sexo, Estagiarios.Inicio, Estagiarios.Fim, Estagiarios.[Inscrição CIEE], Estagiarios.Endereço, Estagiarios.Cidade, Estagiarios.CEP, Estagiarios.UF, Estagiarios.[Data de Nascimento], Estagiarios.[TUTOR NOME], Estagiarios.[TUTOR CARGO], Estagiarios.[TUTOR FORMAÇÃO], Estagiarios.[TUTOR EMAIL], Estagiarios.[TUTOR CELULAR], Estagiarios.[TUTOR REGISTRO], Estagiarios.[1], Estagiarios.[2], Estagiarios.[3], Estagiarios.Status, Estagiarios.ContaBanco, Estagiarios.LocalEstágio, Estagiarios.Secretaria, Estagiarios.Secretario, ContratoEstagio.valorBolsa, ContratoEstagio.valorTransporte, ContratoEstagio.valorCiee, ContratoEstagio.status
FROM ((Frequencia INNER JOIN FolhaPagEstagiário ON (Frequencia.mês = FolhaPagEstagiário.mesPag) AND (Frequencia.ano = FolhaPagEstagiário.anoPag)) INNER JOIN Estagiarios ON Frequencia.[CPF-freq] = Estagiarios.CPF) INNER JOIN ContratoEstagio ON Estagiarios.CPF = ContratoEstagio.CPF
WHERE (((Frequencia.ano)=[Formulários]![Estagiario tela inicial]![FolhaPagEstagiário].[Formulário]![anoPag]) AND ((Frequencia.mês)=[Formulários]![Estagiario tela inicial]![FolhaPagEstagiário].[Formulário]![mesPag]) AND ((ContratoEstagio.status)="Ativo"));


--- CONSULTA: EstagiariosAtivosMesAno Relatorio (tipo 0) ---
SELECT Frequencia.Código, Frequencia.[CPF-freq], Frequencia.ano, Frequencia.mês, Frequencia.ano, Frequencia.dia, Frequencia.mês, FolhaPagEstagiário.anoPag, FolhaPagEstagiário.mesPag, FolhaPagEstagiário.anoPag, FolhaPagEstagiário.mesPag, FolhaPagEstagiário.NunMemoPag, FolhaPagEstagiário.TextoDocPag, FolhaPagEstagiário.memoDatPag, Frequencia.dia, Frequencia.horaEntrada, Frequencia.horaSaida, Frequencia.Justificativa AS Expr1, Frequencia.faltas, Frequencia.diasTrabalhados, Estagiarios.Nr, Estagiarios.Nome, Estagiarios.CPF, Estagiarios.RG, Estagiarios.Secretária, Estagiarios.Supervisor, Estagiarios.Lotação, Estagiarios.Curso, Estagiarios.Turno, Estagiarios.Polo, Estagiarios.Bairro, Estagiarios.Telefone, Estagiarios.[E-mail], Estagiarios.Deficiente, Estagiarios.Filhos, Estagiarios.[Inicio do estagio], Estagiarios.[Fim do estagio], Estagiarios.Obs, Estagiarios.Periodo, Estagiarios.Sexo, Estagiarios.Inicio, Estagiarios.Fim, Estagiarios.[Inscrição CIEE], Estagiarios.Endereço, Estagiarios.Cidade, Estagiarios.CEP, Estagiarios.UF, Estagiarios.[Data de Nascimento], Estagiarios.[TUTOR NOME], Estagiarios.[TUTOR CARGO], Estagiarios.[TUTOR FORMAÇÃO], Estagiarios.[TUTOR EMAIL], Estagiarios.[TUTOR CELULAR], Estagiarios.[TUTOR REGISTRO], Estagiarios.[1], Estagiarios.[2], Estagiarios.[3], Estagiarios.Status, Estagiarios.ContaBanco, Estagiarios.LocalEstágio, Estagiarios.Secretaria, Estagiarios.Secretario, ContratoEstagio.valorBolsa, ContratoEstagio.valorTransporte, ContratoEstagio.valorCiee, ContratoEstagio.status
FROM ((Frequencia INNER JOIN FolhaPagEstagiário ON (Frequencia.mês = FolhaPagEstagiário.mesPag) AND (Frequencia.ano = FolhaPagEstagiário.anoPag)) INNER JOIN Estagiarios ON Frequencia.[CPF-freq] = Estagiarios.CPF) INNER JOIN ContratoEstagio ON Estagiarios.CPF = ContratoEstagio.CPF
WHERE (((ContratoEstagio.status)="Ativo"));


--- CONSULTA: EstagiariosPagamento (tipo 0) ---
SELECT DISTINCTROW Estagiarios.Código, Estagiarios.Nr, Estagiarios.Nome, Estagiarios.CPF, Estagiarios.Status, Estagiarios.ContaBanco, Estagiarios.LocalEstágio, Sum(Estagiarios.ValorBolsaEstagio) AS [Soma De ValorBolsaEstagio], Count(*) AS [Contar De Estagiarios]
FROM Estagiarios INNER JOIN Frequencia ON Estagiarios.CPF = Frequencia.[CPF-freq]
GROUP BY Estagiarios.Código, Estagiarios.Nr, Estagiarios.Nome, Estagiarios.CPF, Estagiarios.Status, Estagiarios.ContaBanco, Estagiarios.LocalEstágio;


--- CONSULTA: FoPagEstagioMesAno (tipo 0) ---
SELECT Frequencia.Código, Frequencia.[CPF-freq], Frequencia.ano, Frequencia.mês, Frequencia.ano, Frequencia.dia, Frequencia.mês, FolhaPagEstagiário.anoPag, FolhaPagEstagiário.mesPag, FolhaPagEstagiário.anoPag, FolhaPagEstagiário.mesPag, FolhaPagEstagiário.NunMemoPag, FolhaPagEstagiário.TextoDocPag, FolhaPagEstagiário.memoDatPag, Frequencia.dia, Frequencia.horaEntrada, Frequencia.horaSaida, Frequencia.Justificativa AS Expr1, Frequencia.faltas, Frequencia.diasTrabalhados, Estagiarios.Nr, Estagiarios.Nome, Estagiarios.CPF, Estagiarios.RG, Estagiarios.Secretária, Estagiarios.Supervisor, Estagiarios.Lotação, Estagiarios.Curso, Estagiarios.Turno, Estagiarios.Polo, Estagiarios.Bairro, Estagiarios.Telefone, Estagiarios.[E-mail], Estagiarios.Deficiente, Estagiarios.Filhos, Estagiarios.[Inicio do estagio], Estagiarios.[Fim do estagio], Estagiarios.Obs, Estagiarios.Periodo, Estagiarios.Sexo, Estagiarios.Inicio, Estagiarios.Fim, Estagiarios.[Inscrição CIEE], Estagiarios.Endereço, Estagiarios.Cidade, Estagiarios.CEP, Estagiarios.UF, Estagiarios.[Data de Nascimento], Estagiarios.[TUTOR NOME], Estagiarios.[TUTOR CARGO], Estagiarios.[TUTOR FORMAÇÃO], Estagiarios.[TUTOR EMAIL], Estagiarios.[TUTOR CELULAR], Estagiarios.[TUTOR REGISTRO], Estagiarios.[1], Estagiarios.[2], Estagiarios.[3], Estagiarios.Status, Estagiarios.ContaBanco, Estagiarios.LocalEstágio, Estagiarios.Secretaria, Estagiarios.Secretario, ContratoEstagio.valorBolsa, ContratoEstagio.valorTransporte, ContratoEstagio.valorCiee, ContratoEstagio.status
FROM ((Frequencia INNER JOIN FolhaPagEstagiário ON (Frequencia.mês = FolhaPagEstagiário.mesPag) AND (Frequencia.ano = FolhaPagEstagiário.anoPag)) INNER JOIN Estagiarios ON Frequencia.[CPF-freq] = Estagiarios.CPF) INNER JOIN ContratoEstagio ON Estagiarios.CPF = ContratoEstagio.CPF
WHERE (((Frequencia.ano)=[Formulários]![Estagiario tela inicial]![FolhaPagEstagiário].[Formulário]![anoPag]) AND ((Frequencia.mês)=[Formulários]![Estagiario tela inicial]![FolhaPagEstagiário].[Formulário]![mesPag]) AND ((ContratoEstagio.status)="Ativo"));


--- CONSULTA: FoPagEstagioMesAno a (tipo 0) ---
SELECT Frequencia.Código, Estagiarios.Nome, Frequencia.NumeroContrato, Frequencia.[CPF-freq], ContratoEstagio.Secretaria, ContratoEstagio.LocalEstágio, ContratoEstagio.Secretario, Estagiarios.Curso, Frequencia.memoPag, Frequencia.dataPag, Frequencia.memoPag, Frequencia.ano, Frequencia.mês, Frequencia.faltas, Frequencia.diasTrabalhados, Estagiarios.ValorBolsaEstagio, ContratoEstagio.valorTransporte, IIf([faltas]=0,(([valorBolsa]+[valorTransporte])/30)*([diasTrabalhados]-[faltas]),(([valorBolsa]/30)*([diasTrabalhados]-[faltas])+[valorTransporte])) AS CalcValor, ContratoEstagio.contaBanco, Frequencia.Observações, ContratoEstagio.DataInicio, ContratoEstagio.DataFinal, Estagiarios.[Inicio do estagio], Estagiarios.[Fim do estagio], ContratoEstagio.status, Estagiarios.Status, Estagiarios.ContaBanco, Estagiarios.Nr, Frequencia.Observações, ContratoEstagio.DataInicio, ContratoEstagio.DataFinal, ContratoEstagio.valorCiee, ContratoEstagio.Contrato, ContratoEstagio.valorBolsa
FROM (Frequencia INNER JOIN Estagiarios ON Frequencia.[CPF-freq] = Estagiarios.CPF) INNER JOIN ContratoEstagio ON (Frequencia.NumeroContrato = ContratoEstagio.Contrato) AND (Estagiarios.CPF = ContratoEstagio.CPF)
WHERE (((Frequencia.dataPag)=[Formulários]![Estagiario tela inicial]![FolhaPagEstagiário].[Formulário]![memoDatPag]) AND ((Frequencia.memoPag)=[Formulários]![Estagiario tela inicial]![FolhaPagEstagiário].[Formulário]![NunMemoPag]) AND ((Frequencia.ano)=[Formulários]![Estagiario tela inicial]![FolhaPagEstagiário].[Formulário]![anoPag]))
ORDER BY Estagiarios.Nome;


--- CONSULTA: FoPagEstagioMesAno a 2 (tipo 0) ---
SELECT Frequencia.Observações, Frequencia.dataPag, Frequencia.memoPag, Frequencia.Código, Frequencia.ano, Frequencia.mês, Frequencia.[CPF-freq], Frequencia.dia, Frequencia.horaEntrada, Frequencia.horaSaida, Frequencia.faltas, Frequencia.diasTrabalhados, DLookUp("Nome", "Estagiarios", "CPF = '" & Frequencia.[CPF-freq] & "'") AS Nome, DLookUp("Nr", "Estagiarios", "CPF = '" & Frequencia.[CPF-freq] & "'") AS Nr, DLookUp("CPF", "Estagiarios", "CPF = '" & Frequencia.[CPF-freq] & "'") AS CPF, DLookUp("RG", "Estagiarios", "CPF = '" & Frequencia.[CPF-freq] & "'") AS RG, DLookUp("Secretária", "Estagiarios", "CPF = '" & Frequencia.[CPF-freq] & "'") AS Secretária, DLookUp("Supervisor", "Estagiarios", "CPF = '" & Frequencia.[CPF-freq] & "'") AS Supervisor, DLookUp("Curso", "Estagiarios", "CPF = '" & Frequencia.[CPF-freq] & "'") AS Curso, DLookUp("Turno", "Estagiarios", "CPF = '" & Frequencia.[CPF-freq] & "'") AS Turno, DLookUp("Polo", "Estagiarios", "CPF = '" & Frequencia.[CPF-freq] & "'") AS Polo, DLookUp("Bairro", "Estagiarios", "CPF = '" & Frequencia.[CPF-freq] & "'") AS Bairro, DLookUp("Telefone", "Estagiarios", "CPF = '" & Frequencia.[CPF-freq] & "'") AS Telefone, DLookUp("[E-mail]", "Estagiarios", "CPF = '" & Frequencia.[CPF-freq] & "'") AS [E-mail], DLookUp("Deficiente", "Estagiarios", "CPF = '" & Frequencia.[CPF-freq] & "'") AS Deficiente, DLookUp("Filhos", "Estagiarios", "CPF = '" & Frequencia.[CPF-freq] & "'") AS Filhos, DLookUp("[Inicio do estagio]", "Estagiarios", "CPF = '" & Frequencia.[CPF-freq] & "'") AS [Inicio do estagio], DLookUp("[Fim do estagio]", "Estagiarios", "CPF = '" & Frequencia.[CPF-freq] & "'") AS [Fim do estagio], DLookUp("Obs", "Estagiarios", "CPF = '" & Frequencia.[CPF-freq] & "'") AS Obs, DLookUp("Periodo", "Estagiarios", "CPF = '" & Frequencia.[CPF-freq] & "'") AS Periodo, DLookUp("Sexo", "Estagiarios", "CPF = '" & Frequencia.[CPF-freq] & "'") AS Sexo, DLookUp("Inicio", "Estagiarios", "CPF = '" & Frequencia.[CPF-freq] & "'") AS Inicio, DLookUp("Fim", "Estagiarios", "CPF = '" & Frequencia.[CPF-freq] & "'") AS Fim, DLookUp("[Inscrição CIEE]", "Estagiarios", "CPF = '" & Frequencia.[CPF-freq] & "'") AS [Inscrição CIEE], DLookUp("Endereço", "Estagiarios", "CPF = '" & Frequencia.[CPF-freq] & "'") AS Endereço, DLookUp("Cidade", "Estagiarios", "CPF = '" & Frequencia.[CPF-freq] & "'") AS Cidade, DLookUp("CEP", "Estagiarios", "CPF = '" & Frequencia.[CPF-freq] & "'") AS CEP, DLookUp("UF", "Estagiarios", "CPF = '" & Frequencia.[CPF-freq] & "'") AS UF, DLookUp("[Data de Nascimento]", "Estagiarios", "CPF = '" & Frequencia.[CPF-freq] & "'") AS [Data de Nascimento], DLookUp("[TUTOR CARGO]", "Estagiarios", "CPF = '" & Frequencia.[CPF-freq] & "'") AS [TUTOR CARGO], DLookUp("[TUTOR FORMAÇÃO]", "Estagiarios", "CPF = '" & Frequencia.[CPF-freq] & "'") AS [TUTOR FORMAÇÃO], DLookUp("[TUTOR EMAIL]", "Estagiarios", "CPF = '" & Frequencia.[CPF-freq] & "'") AS [TUTOR EMAIL], DLookUp("[TUTOR CELULAR]", "Estagiarios", "CPF = '" & Frequencia.[CPF-freq] & "'") AS [TUTOR CELULAR], DLookUp("[TUTOR REGISTRO]", "Estagiarios", "CPF = '" & Frequencia.[CPF-freq] & "'") AS [TUTOR REGISTRO], DLookUp("[1]", "Estagiarios", "CPF = '" & Frequencia.[CPF-freq] & "'") AS 1, DLookUp("[2]", "Estagiarios", "CPF = '" & Frequencia.[CPF-freq] & "'") AS 2, DLookUp("[3]", "Estagiarios", "CPF = '" & Frequencia.[CPF-freq] & "'") AS 3, DLookUp("Status", "Estagiarios", "CPF = '" & Frequencia.[CPF-freq] & "'") AS Status, DLookUp("ContaBanco", "Estagiarios", "CPF = '" & Frequencia.[CPF-freq] & "'") AS ContaBanco, DLookUp("Código", "Estagiarios", "CPF = '" & Frequencia.[CPF-freq] & "'") AS CódigoEstagiario, DLookUp("Secretario", "Estagiarios", "CPF = '" & Frequencia.[CPF-freq] & "'") AS Secretario, DLookUp("ValorBolsaEstagio", "Estagiarios", "CPF = '" & Frequencia.[CPF-freq] & "'") AS ValorBolsaEstagio, DLookUp("DataInicio", "ContratoEstagio", "Contrato = '" & Frequencia.NumeroContrato & "' AND CPF = '" & Frequencia.[CPF-freq] & "' AND DataFinal = (SELECT MAX(DataFinal) FROM ContratoEstagio ce2 WHERE ce2.CPF = Frequencia.[CPF-freq] AND ce2.Contrato = Frequencia.NumeroContrato)") AS DataInicio, DLookUp("DataFinal", "ContratoEstagio", "Contrato = '" & Frequencia.NumeroContrato & "' AND CPF = '" & Frequencia.[CPF-freq] & "' AND DataFinal = (SELECT MAX(DataFinal) FROM ContratoEstagio ce2 WHERE ce2.CPF = Frequencia.[CPF-freq] AND ce2.Contrato = Frequencia.NumeroContrato)") AS DataFinal, DLookUp("status", "ContratoEstagio", "Contrato = '" & Frequencia.NumeroContrato & "' AND CPF = '" & Frequencia.[CPF-freq] & "' AND DataFinal = (SELECT MAX(DataFinal) FROM ContratoEstagio ce2 WHERE ce2.CPF = Frequencia.[CPF-freq] AND ce2.Contrato = Frequencia.NumeroContrato)") AS ContratoStatus, DLookUp("Código", "ContratoEstagio", "Contrato = '" & Frequencia.NumeroContrato & "' AND CPF = '" & Frequencia.[CPF-freq] & "' AND DataFinal = (SELECT MAX(DataFinal) FROM ContratoEstagio ce2 WHERE ce2.CPF = Frequencia.[CPF-freq] AND ce2.Contrato = Frequencia.NumeroContrato)") AS ContratoCódigo, DLookUp("Prazo", "ContratoEstagio", "Contrato = '" & Frequencia.NumeroContrato & "' AND CPF = '" & Frequencia.[CPF-freq] & "' AND DataFinal = (SELECT MAX(DataFinal) FROM ContratoEstagio ce2 WHERE ce2.CPF = Frequencia.[CPF-freq] AND ce2.Contrato = Frequencia.NumeroContrato)") AS Prazo, DLookUp("valorTransporte", "ContratoEstagio", "Contrato = '" & Frequencia.NumeroContrato & "' AND CPF = '" & Frequencia.[CPF-freq] & "' AND DataFinal = (SELECT MAX(DataFinal) FROM ContratoEstagio ce2 WHERE ce2.CPF = Frequencia.[CPF-freq] AND ce2.Contrato = Frequencia.NumeroContrato)") AS valorTransporte, DLookUp("valorCiee", "ContratoEstagio", "Contrato = '" & Frequencia.NumeroContrato & "' AND CPF = '" & Frequencia.[CPF-freq] & "' AND DataFinal = (SELECT MAX(DataFinal) FROM ContratoEstagio ce2 WHERE ce2.CPF = Frequencia.[CPF-freq] AND ce2.Contrato = Frequencia.NumeroContrato)") AS valorCiee, DLookUp("Contrato", "ContratoEstagio", "Contrato = '" & Frequencia.NumeroContrato & "' AND CPF = '" & Frequencia.[CPF-freq] & "' AND DataFinal = (SELECT MAX(DataFinal) FROM ContratoEstagio ce2 WHERE ce2.CPF = Frequencia.[CPF-freq] AND ce2.Contrato = Frequencia.NumeroContrato)") AS Contrato, DLookUp("CPF", "ContratoEstagio", "Contrato = '" & Frequencia.NumeroContrato & "' AND CPF = '" & Frequencia.[CPF-freq] & "' AND DataFinal = (SELECT MAX(DataFinal) FROM ContratoEstagio ce2 WHERE ce2.CPF = Frequencia.[CPF-freq] AND ce2.Contrato = Frequencia.NumeroContrato)") AS ContratoCPF, DLookUp("valorBolsa", "ContratoEstagio", "Contrato = '" & Frequencia.NumeroContrato & "' AND CPF = '" & Frequencia.[CPF-freq] & "' AND DataFinal = (SELECT MAX(DataFinal) FROM ContratoEstagio ce2 WHERE ce2.CPF = Frequencia.[CPF-freq] AND ce2.Contrato = Frequencia.NumeroContrato)") AS valorBolsa, DLookUp("LocalEstágio", "ContratoEstagio", "Contrato = '" & Frequencia.NumeroContrato & "' AND CPF = '" & Frequencia.[CPF-freq] & "' AND DataFinal = (SELECT MAX(DataFinal) FROM ContratoEstagio ce2 WHERE ce2.CPF = Frequencia.[CPF-freq] AND ce2.Contrato = Frequencia.NumeroContrato)") AS LocalEstágio, DLookUp("Secretaria", "ContratoEstagio", "Contrato = '" & Frequencia.NumeroContrato & "' AND CPF = '" & Frequencia.[CPF-freq] & "' AND DataFinal = (SELECT MAX(DataFinal) FROM ContratoEstagio ce2 WHERE ce2.CPF = Frequencia.[CPF-freq] AND ce2.Contrato = Frequencia.NumeroContrato)") AS Secretaria, DLookUp("Secretario", "ContratoEstagio", "Contrato = '" & Frequencia.NumeroContrato & "' AND CPF = '" & Frequencia.[CPF-freq] & "' AND DataFinal = (SELECT MAX(DataFinal) FROM ContratoEstagio ce2 WHERE ce2.CPF = Frequencia.[CPF-freq] AND ce2.Contrato = Frequencia.NumeroContrato)") AS ContratoSecretario, DLookUp("contaBanco", "ContratoEstagio", "Contrato = '" & Frequencia.NumeroContrato & "' AND CPF = '" & Frequencia.[CPF-freq] & "' AND DataFinal = (SELECT MAX(DataFinal) FROM ContratoEstagio ce2 WHERE ce2.CPF = Frequencia.[CPF-freq] AND ce2.Contrato = Frequencia.NumeroContrato)") AS ContratoContaBanco, DLookUp("Duracao6meses", "ContratoEstagio", "Contrato = '" & Frequencia.NumeroContrato & "' AND CPF = '" & Frequencia.[CPF-freq] & "' AND DataFinal = (SELECT MAX(DataFinal) FROM ContratoEstagio ce2 WHERE ce2.CPF = Frequencia.[CPF-freq] AND ce2.Contrato = Frequencia.NumeroContrato)") AS Duracao6meses, DLookUp("Duracao12meses", "ContratoEstagio", "Contrato = '" & Frequencia.NumeroContrato & "' AND CPF = '" & Frequencia.[CPF-freq] & "' AND DataFinal = (SELECT MAX(DataFinal) FROM ContratoEstagio ce2 WHERE ce2.CPF = Frequencia.[CPF-freq] AND ce2.Contrato = Frequencia.NumeroContrato)") AS Duracao12meses, IIf(
        Frequencia.faltas = 0,
        ((DLookUp("valorBolsa", "ContratoEstagio", "Contrato = '" & Frequencia.NumeroContrato & "' AND CPF = '" & Frequencia.[CPF-freq] & "' AND DataFinal = (SELECT MAX(DataFinal) FROM ContratoEstagio ce2 WHERE ce2.CPF = Frequencia.[CPF-freq] AND ce2.Contrato = Frequencia.NumeroContrato)") + 
          DLookUp("valorTransporte", "ContratoEstagio", "Contrato = '" & Frequencia.NumeroContrato & "' AND CPF = '" & Frequencia.[CPF-freq] & "' AND DataFinal = (SELECT MAX(DataFinal) FROM ContratoEstagio ce2 WHERE ce2.CPF = Frequencia.[CPF-freq] AND ce2.Contrato = Frequencia.NumeroContrato)")) / 30) * (Frequencia.diasTrabalhados - Frequencia.faltas),
        ((DLookUp("valorBolsa", "ContratoEstagio", "Contrato = '" & Frequencia.NumeroContrato & "' AND CPF = '" & Frequencia.[CPF-freq] & "' AND DataFinal = (SELECT MAX(DataFinal) FROM ContratoEstagio ce2 WHERE ce2.CPF = Frequencia.[CPF-freq] AND ce2.Contrato = Frequencia.NumeroContrato)") / 30) * (Frequencia.diasTrabalhados - Frequencia.faltas) + 
         DLookUp("valorTransporte", "ContratoEstagio", "Contrato = '" & Frequencia.NumeroContrato & "' AND CPF = '" & Frequencia.[CPF-freq] & "' AND DataFinal = (SELECT MAX(DataFinal) FROM ContratoEstagio ce2 WHERE ce2.CPF = Frequencia.[CPF-freq] AND ce2.Contrato = Frequencia.NumeroContrato)"))
    ) AS CalcValor
FROM Frequencia
WHERE Frequencia.dataPag = [Formulários]![Estagiario tela inicial]![FolhaPagEstagiário].[Formulário]![memoDatPag]
    AND Frequencia.memoPag = [Formulários]![Estagiario tela inicial]![FolhaPagEstagiário].[Formulário]![NunMemoPag]
    AND Frequencia.ano = [Formulários]![Estagiario tela inicial]![FolhaPagEstagiário].[Formulário]![anoPag]
    AND Frequencia.mês = [Formulários]![Estagiario tela inicial]![FolhaPagEstagiário].[Formulário]![mesPag]
ORDER BY DLookUp("Nome", "Estagiarios", "CPF = '" & Frequencia.[CPF-freq] & "'");


--- CONSULTA: FoPagEstagioMesAno a teste (tipo 0) ---
SELECT Estagiarios.Nome, Frequencia.Observações, Frequencia.dataPag, Frequencia.memoPag, ContratoEstagio.DataInicio, ContratoEstagio.DataFinal, Frequencia.Código, ContratoEstagio.status, Frequencia.ano, Frequencia.mês, Frequencia.ano, Frequencia.mês, Frequencia.[CPF-freq], Frequencia.dia, Estagiarios.Nr, Estagiarios.CPF, Estagiarios.RG, Estagiarios.Secretária, Estagiarios.Supervisor, Estagiarios.Curso, Estagiarios.Turno, Estagiarios.Polo, Estagiarios.Bairro, Estagiarios.Telefone, Estagiarios.[E-mail], Estagiarios.Deficiente, Estagiarios.Filhos, Estagiarios.[Inicio do estagio], Estagiarios.[Fim do estagio], Estagiarios.Obs, Estagiarios.Periodo, Estagiarios.Sexo, Estagiarios.Inicio, Estagiarios.Fim, Estagiarios.[Inscrição CIEE], Estagiarios.Endereço, Estagiarios.Cidade, Estagiarios.CEP, Estagiarios.UF, Estagiarios.[Data de Nascimento], IIf([faltas]=0,(([valorBolsa]+[valorTransporte])/30)*([diasTrabalhados]-[faltas]),(([valorBolsa]/30)*([diasTrabalhados]-[faltas])+[valorTransporte])) AS CalcValor, Estagiarios.[TUTOR CARGO], Estagiarios.[TUTOR FORMAÇÃO], Estagiarios.[TUTOR EMAIL], Estagiarios.[TUTOR CELULAR], Estagiarios.[TUTOR REGISTRO], Estagiarios.[1], Estagiarios.[2], Estagiarios.[3], Estagiarios.Status, Estagiarios.ContaBanco, Frequencia.Código, Estagiarios.Código, Estagiarios.Secretario, Estagiarios.ValorBolsaEstagio, Frequencia.horaEntrada, Frequencia.horaSaida, Frequencia.Observações, Frequencia.faltas, Frequencia.diasTrabalhados, ContratoEstagio.Código, ContratoEstagio.DataInicio, ContratoEstagio.DataFinal, ContratoEstagio.Prazo, ContratoEstagio.valorTransporte, ContratoEstagio.valorCiee, ContratoEstagio.Contrato, ContratoEstagio.CPF, ContratoEstagio.valorBolsa, ContratoEstagio.LocalEstágio, ContratoEstagio.Secretaria, ContratoEstagio.Secretario, ContratoEstagio.contaBanco, ContratoEstagio.Duracao6meses, ContratoEstagio.Duracao12meses
FROM (Frequencia INNER JOIN Estagiarios ON Frequencia.[CPF-freq] = Estagiarios.CPF) INNER JOIN ContratoEstagio ON (Estagiarios.CPF = ContratoEstagio.CPF) AND (Frequencia.NumeroContrato = ContratoEstagio.Contrato)
GROUP BY Estagiarios.Nome, Frequencia.dataPag, Frequencia.memoPag, ContratoEstagio.status, Frequencia.ano, Frequencia.mês, Frequencia.[CPF-freq], Frequencia.dia, Estagiarios.Nr, Estagiarios.CPF, Estagiarios.RG, Estagiarios.Secretária, Estagiarios.Supervisor, Estagiarios.Curso, Estagiarios.Turno, Estagiarios.Polo, Estagiarios.Bairro, Estagiarios.Telefone, Estagiarios.[E-mail], Estagiarios.Deficiente, Estagiarios.Filhos, Estagiarios.[Inicio do estagio], Estagiarios.[Fim do estagio], Estagiarios.Obs, Estagiarios.Periodo, Estagiarios.Sexo, Estagiarios.Inicio, Estagiarios.Fim, Estagiarios.[Inscrição CIEE], Estagiarios.Endereço, Estagiarios.Cidade, Estagiarios.CEP, Estagiarios.UF, Estagiarios.[Data de Nascimento], IIf([faltas]=0,(([valorBolsa]+[valorTransporte])/30)*([diasTrabalhados]-[faltas]),(([valorBolsa]/30)*([diasTrabalhados]-[faltas])+[valorTransporte])), Estagiarios.[TUTOR CARGO], Estagiarios.[TUTOR FORMAÇÃO], Estagiarios.[TUTOR EMAIL], Estagiarios.[TUTOR CELULAR], Estagiarios.[TUTOR REGISTRO], Estagiarios.[1], Estagiarios.[2], Estagiarios.[3], Estagiarios.Status, Estagiarios.ContaBanco, Frequencia.Código, Estagiarios.Código, Estagiarios.Secretario, Estagiarios.ValorBolsaEstagio, Frequencia.horaEntrada, Frequencia.horaSaida, Frequencia.Observações, Frequencia.faltas, Frequencia.diasTrabalhados, ContratoEstagio.Código, ContratoEstagio.DataInicio, ContratoEstagio.DataFinal, ContratoEstagio.Prazo, ContratoEstagio.valorTransporte, ContratoEstagio.valorCiee, ContratoEstagio.Contrato, ContratoEstagio.CPF, ContratoEstagio.valorBolsa, ContratoEstagio.LocalEstágio, ContratoEstagio.Secretaria, ContratoEstagio.Secretario, ContratoEstagio.contaBanco, ContratoEstagio.Duracao6meses, ContratoEstagio.Duracao12meses, Frequencia.ano, Frequencia.mês, Frequencia.Código, Frequencia.Observações, ContratoEstagio.DataInicio, ContratoEstagio.DataFinal
HAVING (((Frequencia.dataPag)=[Formulários]![Estagiario tela inicial]![FolhaPagEstagiário].[Formulário]![memoDatPag]) AND ((Frequencia.memoPag)=[Formulários]![Estagiario tela inicial]![FolhaPagEstagiário].[Formulário]![NunMemoPag]) AND ((Frequencia.ano)=[Formulários]![Estagiario tela inicial]![FolhaPagEstagiário].[Formulário]![anoPag]) AND ((Frequencia.mês)=[Formulários]![Estagiario tela inicial]![FolhaPagEstagiário].[Formulário]![mesPag]))
ORDER BY Estagiarios.Nome;


--- CONSULTA: FoPagEstagioMesAno Entrada (tipo 0) ---
SELECT Frequencia.[CPF-freq], Frequencia.dataPag, Frequencia.memoPag, Frequencia.ano, Frequencia.mês
FROM Frequencia
WHERE (((Frequencia.ano)=[Formulários]![Estagiario tela inicial]![FolhaPagEstagiário].[Formulário]![anoPag]) AND ((Frequencia.mês)=[Formulários]![Estagiario tela inicial]![FolhaPagEstagiário].[Formulário]![mesPag]));


--- CONSULTA: FoPagEstagioMesAno todos por mês (tipo 0) ---
SELECT Estagiarios.Nome, Frequencia.Observações, Frequencia.dataPag, Frequencia.memoPag, Frequencia.Código, Frequencia.ano, Frequencia.mês, Frequencia.ano, Frequencia.mês, Frequencia.[CPF-freq], Frequencia.dia, Estagiarios.Nr, Estagiarios.CPF, Estagiarios.RG, Estagiarios.Secretária, Estagiarios.Supervisor, Estagiarios.Curso, Estagiarios.Turno, Estagiarios.Polo, Estagiarios.Bairro, Estagiarios.Telefone, Estagiarios.[E-mail], Estagiarios.Deficiente, Estagiarios.Filhos, Estagiarios.[Inicio do estagio], Estagiarios.[Fim do estagio], Estagiarios.Obs, Estagiarios.Periodo, Estagiarios.Sexo, Estagiarios.Inicio, Estagiarios.Fim, Estagiarios.[Inscrição CIEE], Estagiarios.Endereço, Estagiarios.Cidade, Estagiarios.CEP, Estagiarios.UF, Estagiarios.[Data de Nascimento], IIf([faltas]=0,(([valorBolsa]+[valorTransporte])/30)*([diasTrabalhados]-[faltas]),(([valorBolsa]/30)*([diasTrabalhados]-[faltas])+[valorTransporte])) AS CalcValor, Estagiarios.[TUTOR CARGO], Estagiarios.[TUTOR FORMAÇÃO], Estagiarios.[TUTOR EMAIL], Estagiarios.[TUTOR CELULAR], Estagiarios.[TUTOR REGISTRO], Estagiarios.[1], Estagiarios.[2], Estagiarios.[3], Estagiarios.Status, Estagiarios.ContaBanco, Frequencia.Código, Estagiarios.Código, Estagiarios.Secretario, Estagiarios.ValorBolsaEstagio, Frequencia.horaEntrada, Frequencia.horaSaida, Frequencia.Observações, Frequencia.faltas, Frequencia.diasTrabalhados, ContratoEstagio.Código, ContratoEstagio.DataInicio, ContratoEstagio.DataFinal, ContratoEstagio.Prazo, ContratoEstagio.valorTransporte, ContratoEstagio.valorCiee, ContratoEstagio.Contrato, ContratoEstagio.CPF, ContratoEstagio.valorBolsa, ContratoEstagio.LocalEstágio, ContratoEstagio.Secretaria, ContratoEstagio.Secretario, ContratoEstagio.contaBanco, ContratoEstagio.Duracao6meses, ContratoEstagio.Duracao12meses, ContratoEstagio.status
FROM (Frequencia INNER JOIN Estagiarios ON Frequencia.[CPF-freq] = Estagiarios.CPF) INNER JOIN ContratoEstagio ON Estagiarios.CPF = ContratoEstagio.CPF
WHERE (((Frequencia.ano)=[Formulários]![Estagiario tela inicial]![FolhaPagEstagiário].[Formulário]![anoPag]) AND ((Frequencia.mês)=[Formulários]![Estagiario tela inicial]![FolhaPagEstagiário].[Formulário]![mesPag]) AND ((ContratoEstagio.status)="Ativo"))
ORDER BY Estagiarios.Nome;


--- CONSULTA: Frequencia Consulta Apenados (tipo 0) ---
SELECT DISTINCTROW Frequencia.[CPF-freq], Frequencia.ano, Frequencia.mês, Banco.Numeração, Format$([Frequencia].[dia],'yyyy') AS [dia por ano], Frequencia.Observações, Sum(Frequencia.HorasTrabalhadas) AS [Soma De HorasTrabalhadas], Count(*) AS [Contar De Frequencia]
FROM Frequencia INNER JOIN Banco ON Frequencia.mês = Banco.meses
GROUP BY Frequencia.[CPF-freq], Frequencia.ano, Frequencia.mês, Banco.Numeração, Format$([Frequencia].[dia],'yyyy'), Frequencia.Observações, Year([Frequencia].[dia])
HAVING (((Frequencia.[CPF-freq])=[Formulários]![Apenados1]![Texto120]))
ORDER BY Frequencia.ano DESC , Banco.Numeração;


--- CONSULTA: Frequencia Consulta Folha Fechada (tipo 0) ---
SELECT Frequencia.Código, Frequencia.[CPF-freq], Frequencia.ano, Frequencia.mês, Frequencia.dia, Frequencia.horaEntrada, Frequencia.horaSaida, Frequencia.Observações, Frequencia.faltas, Frequencia.diasTrabalhados, FolhaPagEstagiário.finalizada
FROM Frequencia INNER JOIN FolhaPagEstagiário ON (Frequencia.mês = FolhaPagEstagiário.mesPag) AND (Frequencia.ano = FolhaPagEstagiário.anoPag);


--- CONSULTA: Processados Pedidos Candidatos (tipo 0) ---
SELECT DetalhesSolicitacao.CodigoSolicitacao, DetalhesSolicitacao.CargoSolicitado, DetalhesSolicitacao.QuantidadeSolicitada, DetalhesSolicitacao.Processo
FROM DetalhesSolicitacao
WHERE (((DetalhesSolicitacao.Processo)=[Formulários]![Dados Concursados]![SolicitaçõesSecretaria].[Formulário]![ProcessoSolicitado]));


--- CONSULTA: ProcessadosPedidosCandidatos (tipo 0) ---
SELECT BaseConcurso.Identificação, BaseConcurso.Desistente, BaseConcurso.ProcessoSolicitação, BaseConcurso.Documentação, BaseConcurso.[INSCRIÇÃO COMPLETA], BaseConcurso.NOME, BaseConcurso.CARGO, BaseConcurso.POSICAO, BaseConcurso.Compareceu, BaseConcurso.INSC
FROM BaseConcurso
WHERE (((BaseConcurso.ProcessoSolicitação)=[Forms]![Dados Concursados]![SolicitaçõesSecretaria].[Form]![ProcessoSolicitado]))
ORDER BY BaseConcurso.CARGO, BaseConcurso.POSICAO;


--- CONSULTA: ProcessadosPedidosCandidatos 2 (tipo 0) ---
SELECT BaseConcurso.Identificação, BaseConcurso.Desistente, BaseConcurso.ProcessoSolicitação, BaseConcurso.Documentação, BaseConcurso.[INSCRIÇÃO COMPLETA], BaseConcurso.NOME, BaseConcurso.CARGO, BaseConcurso.POSICAO, BaseConcurso.Compareceu, BaseConcurso.INSC
FROM BaseConcurso
WHERE (((BaseConcurso.ProcessoSolicitação)=[Formulários]![Dados Concursados]![Form ProcessadosPedidosProcessados].[Formulário]![CombinaçãoSolicitaçõesSecretaria]))
ORDER BY BaseConcurso.CARGO, BaseConcurso.POSICAO;


--- CONSULTA: ProcessadosPedidosCandidatos 3 (tipo 0) ---
SELECT BaseConcurso.Identificação, BaseConcurso.Desistente, BaseConcurso.ProcessoSolicitação, BaseConcurso.Documentação, BaseConcurso.NãoCompareceu, BaseConcurso.[INSCRIÇÃO COMPLETA], BaseConcurso.NOME, BaseConcurso.CARGO, BaseConcurso.POSICAO, BaseConcurso.Compareceu, BaseConcurso.Secretaria, BaseConcurso.INSC
FROM BaseConcurso
WHERE (((BaseConcurso.ProcessoSolicitação)=[Formulários]![Banco1]![Form ProcessadosPedidosProcessados].[Formulário]![CombinaçãoSolicitaçõesSecretaria]))
ORDER BY BaseConcurso.CARGO, BaseConcurso.POSICAO;


--- CONSULTA: ProcessadosPedidosCandidatos Consulta 1 (tipo 0) ---
SELECT BaseConcurso.Identificação, BaseConcurso.ProcessoSolicitação, BaseConcurso.Documentação, BaseConcurso.[INSCRIÇÃO COMPLETA], BaseConcurso.NOME, BaseConcurso.CARGO, BaseConcurso.POSICAO, BaseConcurso.Compareceu, BaseConcurso.INSC
FROM BaseConcurso
WHERE (((BaseConcurso.ProcessoSolicitação)=[Forms]![Dados Concursados Consulta]![SolicitaçõesSecretaria].[Form]![ProcessoSolicitado]))
ORDER BY BaseConcurso.CARGO, BaseConcurso.POSICAO;


--- CONSULTA: ProcessadosPedidosCandidatos geral (tipo 0) ---
SELECT BaseConcurso.Identificação, BaseConcurso.Edital, BaseConcurso.[Edital-Detalhamento], BaseConcurso.Desistente, BaseConcurso.ProcessoSolicitação, BaseConcurso.Documentação, BaseConcurso.NãoCompareceu, BaseConcurso.[INSCRIÇÃO COMPLETA], BaseConcurso.NOME, BaseConcurso.CARGO, BaseConcurso.POSICAO, BaseConcurso.Compareceu, BaseConcurso.Secretaria, BaseConcurso.INSC
FROM BaseConcurso
ORDER BY BaseConcurso.CARGO, BaseConcurso.POSICAO;


--- CONSULTA: Relação por secretaria (tipo 0) ---
SELECT Estagiarios.Nome, Frequencia.Código, Frequencia.ano, Frequencia.mês, ContratoEstagio.LocalEstágio, Frequencia.[CPF-freq], ContratoEstagio.Secretaria, Frequencia.dia, ContratoEstagio.Tutor, Estagiarios.Nr, Estagiarios.CPF, Estagiarios.RG, Estagiarios.Supervisor, Estagiarios.Curso, Estagiarios.Turno, Estagiarios.Polo, Estagiarios.Bairro, Estagiarios.Telefone, Estagiarios.[E-mail], Estagiarios.Deficiente, Estagiarios.Filhos, Estagiarios.[Inicio do estagio], Estagiarios.[Fim do estagio], Estagiarios.Obs, Estagiarios.Periodo, Estagiarios.Sexo, Estagiarios.Inicio, Estagiarios.Fim, Estagiarios.[Inscrição CIEE], Estagiarios.Endereço, Estagiarios.Cidade, Estagiarios.CEP, Estagiarios.UF, Estagiarios.[Data de Nascimento], (([valorBolsa]+[valorTransporte])/30)*([diasTrabalhados]-[faltas]) AS Expr1, Estagiarios.[TUTOR CARGO], Estagiarios.[TUTOR FORMAÇÃO], Estagiarios.[TUTOR EMAIL], Estagiarios.[TUTOR CELULAR], Estagiarios.[TUTOR REGISTRO], Estagiarios.[1], Estagiarios.[2], Estagiarios.[3], Estagiarios.Status, Estagiarios.ContaBanco, Frequencia.Código, Estagiarios.Código, Estagiarios.Secretario, Estagiarios.ValorBolsaEstagio, Frequencia.horaEntrada, Frequencia.horaSaida, Frequencia.faltas, Frequencia.diasTrabalhados, ContratoEstagio.Código, ContratoEstagio.DataInicio, ContratoEstagio.DataFinal, ContratoEstagio.Prazo, ContratoEstagio.valorTransporte, ContratoEstagio.valorCiee, ContratoEstagio.Contrato, ContratoEstagio.CPF, ContratoEstagio.valorBolsa, ContratoEstagio.LocalEstágio, ContratoEstagio.Secretario, ContratoEstagio.contaBanco, ContratoEstagio.Duracao6meses, ContratoEstagio.Duracao12meses, ContratoEstagio.status, ContratoEstagio.Secretaria, "***." & Mid([Estagiarios]![CPF],4,3) & "." & Mid([Estagiarios]![CPF],7,3) & "-**" AS [CPF ***]
FROM (Frequencia INNER JOIN Estagiarios ON Frequencia.[CPF-freq] = Estagiarios.CPF) INNER JOIN ContratoEstagio ON Estagiarios.CPF = ContratoEstagio.CPF
WHERE (((Frequencia.ano)=[Formulários]![Estagiario tela inicial]![FolhaPagEstagiário].[Formulário]![anoPag]) AND ((Frequencia.mês)=[Formulários]![Estagiario tela inicial]![FolhaPagEstagiário].[Formulário]![mesPag]) AND ((ContratoEstagio.status)="Ativo"))
ORDER BY Estagiarios.Nome;


--- CONSULTA: Relação por secretaria - Ativos (tipo 0) ---
SELECT Estagiarios.Nome, ContratoEstagio.Tutor, ContratoEstagio.LocalEstágio, Estagiarios.Nr, ContratoEstagio.DataFinal, ContratoEstagio.DataInicio, ContratoEstagio.Secretaria, Estagiarios.CPF, Estagiarios.RG, Estagiarios.Supervisor, Estagiarios.Curso, Estagiarios.Turno, Estagiarios.Polo, Estagiarios.Bairro, Estagiarios.Telefone, Estagiarios.[E-mail], Estagiarios.Deficiente, Estagiarios.Filhos, Estagiarios.[Inicio do estagio], Estagiarios.[Fim do estagio], Estagiarios.Obs, Estagiarios.Periodo, Estagiarios.Sexo, Estagiarios.Inicio, Estagiarios.Fim, Estagiarios.[Inscrição CIEE], Estagiarios.Endereço, Estagiarios.Cidade, Estagiarios.CEP, Estagiarios.UF, Estagiarios.[Data de Nascimento], Estagiarios.[TUTOR CARGO], Estagiarios.[TUTOR FORMAÇÃO], Estagiarios.[TUTOR EMAIL], Estagiarios.[TUTOR CELULAR], Estagiarios.[TUTOR REGISTRO], Estagiarios.[1], Estagiarios.[2], Estagiarios.[3], Estagiarios.Status, Estagiarios.ContaBanco, Estagiarios.Status, Estagiarios.Código, Estagiarios.Secretario, Estagiarios.ValorBolsaEstagio, "***." & Mid([Estagiarios]![CPF],4,3) & "." & Mid([Estagiarios]![CPF],7,3) & "-**" AS [CPF ***]
FROM ContratoEstagio INNER JOIN Estagiarios ON (ContratoEstagio.status = Estagiarios.Status) AND (ContratoEstagio.CPF = Estagiarios.CPF)
WHERE (((ContratoEstagio.Secretaria)<>"") AND ((Estagiarios.Status)="Ativo"))
ORDER BY Estagiarios.Nome;


--- CONSULTA: Relação por secretaria - Ativos - secretaria (tipo 0) ---
SELECT Estagiarios.Nome, ContratoEstagio.Tutor, ContratoEstagio.LocalEstágio, Estagiarios.Nr, ContratoEstagio.DataFinal, ContratoEstagio.DataInicio, ContratoEstagio.Secretaria, Estagiarios.CPF, Estagiarios.RG, Estagiarios.Supervisor, Estagiarios.Curso, Estagiarios.Turno, Estagiarios.Polo, Estagiarios.Bairro, Estagiarios.Telefone, Estagiarios.[E-mail], Estagiarios.Deficiente, Estagiarios.Filhos, Estagiarios.[Inicio do estagio], Estagiarios.[Fim do estagio], Estagiarios.Obs, Estagiarios.Periodo, Estagiarios.Sexo, Estagiarios.Inicio, Estagiarios.Fim, Estagiarios.[Inscrição CIEE], Estagiarios.Endereço, Estagiarios.Cidade, Estagiarios.CEP, Estagiarios.UF, Estagiarios.[Data de Nascimento], Estagiarios.[TUTOR CARGO], Estagiarios.[TUTOR FORMAÇÃO], Estagiarios.[TUTOR EMAIL], Estagiarios.[TUTOR CELULAR], Estagiarios.[TUTOR REGISTRO], Estagiarios.[1], Estagiarios.[2], Estagiarios.[3], Estagiarios.Status, Estagiarios.ContaBanco, Estagiarios.Status, Estagiarios.Código, Estagiarios.Secretario, Estagiarios.ValorBolsaEstagio, ContratoEstagio.Secretaria, "***." & Mid([Estagiarios]![CPF],4,3) & "." & Mid([Estagiarios]![CPF],7,3) & "-**" AS [CPF ***]
FROM ContratoEstagio INNER JOIN Estagiarios ON (ContratoEstagio.status = Estagiarios.Status) AND (ContratoEstagio.CPF = Estagiarios.CPF)
WHERE (((Estagiarios.Status)="Ativo") AND ((ContratoEstagio.Secretaria)=[Formulários]![Estagiario tela inicial]![Combinação99b]))
ORDER BY Estagiarios.Nome;


--- CONSULTA: Relação por secretaria - Ativos Sem Frequencia (tipo 0) ---
SELECT [Relação por secretaria - Ativos].Nome, [Relação por secretaria - Ativos].Tutor, [Relação por secretaria].[CPF-freq], [Relação por secretaria].mês, [Relação por secretaria].ano, [Relação por secretaria - Ativos].LocalEstágio, [Relação por secretaria - Ativos].Nr, [Relação por secretaria - Ativos].DataFinal, [Relação por secretaria - Ativos].DataInicio, [Relação por secretaria - Ativos].Secretaria, [Relação por secretaria - Ativos].RG, [Relação por secretaria - Ativos].Supervisor, [Relação por secretaria - Ativos].Curso, [Relação por secretaria - Ativos].Turno, [Relação por secretaria - Ativos].Polo, [Relação por secretaria - Ativos].Bairro, [Relação por secretaria - Ativos].Telefone, [Relação por secretaria - Ativos].[E-mail], [Relação por secretaria - Ativos].Deficiente, [Relação por secretaria - Ativos].Filhos, [Relação por secretaria - Ativos].[Inicio do estagio], [Relação por secretaria - Ativos].[Fim do estagio], [Relação por secretaria - Ativos].Obs, [Relação por secretaria - Ativos].Periodo, [Relação por secretaria - Ativos].Sexo, [Relação por secretaria - Ativos].Inicio, [Relação por secretaria - Ativos].Fim, [Relação por secretaria - Ativos].[Inscrição CIEE], [Relação por secretaria - Ativos].Endereço, [Relação por secretaria - Ativos].Cidade, [Relação por secretaria - Ativos].CEP, [Relação por secretaria - Ativos].UF, [Relação por secretaria - Ativos].[Data de Nascimento], [Relação por secretaria - Ativos].[TUTOR CARGO], [Relação por secretaria - Ativos].[TUTOR FORMAÇÃO], [Relação por secretaria - Ativos].[TUTOR EMAIL], [Relação por secretaria - Ativos].[TUTOR CELULAR], [Relação por secretaria - Ativos].[TUTOR REGISTRO], [Relação por secretaria - Ativos].[1], [Relação por secretaria - Ativos].[2], [Relação por secretaria - Ativos].[3], [Relação por secretaria - Ativos].Expr1039, [Relação por secretaria - Ativos].ContaBanco, [Relação por secretaria - Ativos].Status, [Relação por secretaria - Ativos].Código, [Relação por secretaria - Ativos].Secretario, [Relação por secretaria - Ativos].ValorBolsaEstagio
FROM [Relação por secretaria - Ativos] LEFT JOIN [Relação por secretaria] ON [Relação por secretaria - Ativos].[CPF] = [Relação por secretaria].[CPF-freq]
WHERE ((([Relação por secretaria].[CPF-freq]) Is Null));


--- CONSULTA: Relação por secretaria - dia escolhido (tipo 0) ---
SELECT Estagiarios.Nome, Estagiarios.Status, ContratoEstagio.Tutor, ContratoEstagio.LocalEstágio, Estagiarios.ObservaçãoStatus, Estagiarios.Nr, ContratoEstagio.DataFinal, ContratoEstagio.DataInicio, ContratoEstagio.Secretaria, Estagiarios.CPF, Estagiarios.RG, Estagiarios.Supervisor, Estagiarios.Curso, Estagiarios.Turno, Estagiarios.Polo, Estagiarios.Bairro, Estagiarios.Telefone, Estagiarios.[E-mail], Estagiarios.Deficiente, Estagiarios.Filhos, Estagiarios.[Inicio do estagio], Estagiarios.[Fim do estagio], Estagiarios.Obs, Estagiarios.Periodo, Estagiarios.Sexo, Estagiarios.Inicio, Estagiarios.Fim, Estagiarios.[Inscrição CIEE], Estagiarios.Endereço, Estagiarios.Cidade, Estagiarios.CEP, Estagiarios.UF, Estagiarios.[Data de Nascimento], Estagiarios.[TUTOR CARGO], Estagiarios.[TUTOR FORMAÇÃO], Estagiarios.[TUTOR EMAIL], Estagiarios.[TUTOR CELULAR], Estagiarios.[TUTOR REGISTRO], Estagiarios.ContaBanco, Estagiarios.Código, Estagiarios.Secretario, Estagiarios.ValorBolsaEstagio, "***." & Mid([Estagiarios]![CPF],4,3) & "." & Mid([Estagiarios]![CPF],7,3) & "-**" AS [CPF ***], IIf([Estagiarios].[Status]="Inativo" And Nz([Estagiarios].[ObservaçãoStatus],"")="" And [ContratoEstagio].[DataFinal]<=[Formulários]![Estagiario tela inicial]![Texto365],"Contrato finalizado em " & Format([ContratoEstagio].[DataFinal],"dd/mm/yyyy"),[Estagiarios].[ObservaçãoStatus]) AS ObsStatusCondicional
FROM ContratoEstagio INNER JOIN Estagiarios ON (ContratoEstagio.status = Estagiarios.Status) AND (ContratoEstagio.CPF = Estagiarios.CPF)
WHERE (((ContratoEstagio.DataFinal)>=[Formulários]![Estagiario tela inicial]![Texto365]) AND ((ContratoEstagio.DataInicio)>=[Formulários]![Estagiario tela inicial]![Texto404]) AND ((ContratoEstagio.Secretaria)<>"") AND ((IIf([Estagiarios].[Status]="Inativo" And Nz([Estagiarios].[ObservaçãoStatus],"")="" And [ContratoEstagio].[DataFinal]<=[Formulários]![Estagiario tela inicial]![Texto365],"Contrato finalizado em " & Format([ContratoEstagio].[DataFinal],"dd/mm/yyyy"),[Estagiarios].[ObservaçãoStatus]))<>"Falso"))
ORDER BY Estagiarios.Nome;


--- CONSULTA: Relação por secretaria marcada (tipo 0) ---
SELECT Estagiarios.Nome, Frequencia.Código, Frequencia.ano, Frequencia.mês, ContratoEstagio.LocalEstágio, Frequencia.[CPF-freq], Frequencia.dia, ContratoEstagio.Tutor, Estagiarios.Nr, Estagiarios.CPF, Estagiarios.RG, Estagiarios.Supervisor, Estagiarios.Curso, Estagiarios.Turno, Estagiarios.Polo, Estagiarios.Bairro, Estagiarios.Telefone, Estagiarios.[E-mail], Estagiarios.Deficiente, Estagiarios.Filhos, Estagiarios.[Inicio do estagio], Estagiarios.[Fim do estagio], Estagiarios.Obs, Estagiarios.Periodo, Estagiarios.Sexo, Estagiarios.Inicio, Estagiarios.Fim, Estagiarios.[Inscrição CIEE], Estagiarios.Endereço, Estagiarios.Cidade, Estagiarios.CEP, Estagiarios.UF, Estagiarios.[Data de Nascimento], (([valorBolsa]+[valorTransporte])/30)*([diasTrabalhados]-[faltas]) AS Expr1, Estagiarios.[TUTOR CARGO], Estagiarios.[TUTOR FORMAÇÃO], Estagiarios.[TUTOR EMAIL], Estagiarios.[TUTOR CELULAR], Estagiarios.[TUTOR REGISTRO], Estagiarios.[1], Estagiarios.[2], Estagiarios.[3], Estagiarios.Status, Estagiarios.ContaBanco, Frequencia.Código, Estagiarios.Código, Estagiarios.Secretario, Estagiarios.ValorBolsaEstagio, Frequencia.horaEntrada, Frequencia.horaSaida, Frequencia.faltas, Frequencia.diasTrabalhados, ContratoEstagio.Código, ContratoEstagio.DataInicio, ContratoEstagio.DataFinal, ContratoEstagio.Prazo, ContratoEstagio.valorTransporte, ContratoEstagio.valorCiee, ContratoEstagio.Contrato, ContratoEstagio.CPF, ContratoEstagio.valorBolsa, ContratoEstagio.LocalEstágio, ContratoEstagio.Secretario, ContratoEstagio.contaBanco, ContratoEstagio.Duracao6meses, ContratoEstagio.Duracao12meses, ContratoEstagio.status, ContratoEstagio.Secretaria, "***." & Mid([Estagiarios]![CPF],4,3) & "." & Mid([Estagiarios]![CPF],7,3) & "-**" AS [CPF ***]
FROM (Frequencia INNER JOIN Estagiarios ON Frequencia.[CPF-freq] = Estagiarios.CPF) INNER JOIN ContratoEstagio ON Estagiarios.CPF = ContratoEstagio.CPF
WHERE (((Frequencia.ano)=[Formulários]![Estagiario tela inicial]![FolhaPagEstagiário].[Formulário]![anoPag]) AND ((Frequencia.mês)=[Formulários]![Estagiario tela inicial]![FolhaPagEstagiário].[Formulário]![mesPag]) AND ((ContratoEstagio.Secretaria)=[Formulários]![Estagiario tela inicial]![Combinação99b]))
ORDER BY Estagiarios.Nome;


--- CONSULTA: Relação por secretaria todos folha marcada (tipo 0) ---
SELECT DISTINCT Frequencia.Código, Frequencia.ano, Frequencia.mês, Frequencia.[CPF-freq], IIf(IsNull(Frequencia.[CPF-freq]),"CPF Nulo",DLookUp("DataInicio","ContratoEstagio","CPF = '" & Replace(Frequencia.[CPF-freq],"'","''") & "'")) AS DataInicioContrato, IIf(IsNull(Frequencia.[CPF-freq]),"CPF Nulo",DLookUp("DataFinal","ContratoEstagio","CPF = '" & Replace(Frequencia.[CPF-freq],"'","''") & "'")) AS DataFinalContrato, IIf(IsNull(Frequencia.[CPF-freq]),"CPF Nulo",DLookUp("Nome","Estagiarios","CPF = '" & Replace(Frequencia.[CPF-freq],"'","''") & "'")) AS NomeEstagiario, IIf(Len(Nz(Frequencia.[CPF-freq],""))=11,"***." & Mid(Nz(Frequencia.[CPF-freq],""),4,3) & "." & Mid(Nz(Frequencia.[CPF-freq],""),7,3) & "-**","CPF Inválido") AS [CPF ***], IIf(IsNull(Frequencia.[CPF-freq]),"CPF Nulo",DLookUp("LocalEstágio","ContratoEstagio","CPF = '" & Replace(Frequencia.[CPF-freq],"'","''") & "'")) AS LocalEstágio, IIf(IsNull(Frequencia.[CPF-freq]),"CPF Nulo",DLookUp("Secretaria","ContratoEstagio","CPF = '" & Replace(Frequencia.[CPF-freq],"'","''") & "'")) AS Secretaria, IIf(IsNull(Frequencia.[CPF-freq]),"CPF Nulo",DLookUp("Status","Estagiarios","CPF = '" & Replace(Frequencia.[CPF-freq],"'","''") & "'")) AS StatusEstagiario, IIf(IsNull(Frequencia.[CPF-freq]),"CPF Nulo",DLookUp("Curso","Estagiarios","CPF = '" & Replace(Frequencia.[CPF-freq],"'","''") & "'")) AS Curso, IIf(IsNull(Frequencia.[CPF-freq]),"CPF Nulo",DLookUp("ContaBanco","Estagiarios","CPF = '" & Replace(Frequencia.[CPF-freq],"'","''") & "'")) AS ContaBanco, IIf(IsNull(Frequencia.[CPF-freq]),"CPF Nulo",DLookUp("Tutor","ContratoEstagio","CPF = '" & Replace(Frequencia.[CPF-freq],"'","''") & "'")) AS Tutor, [Formulários]![Estagiario tela inicial]![FolhaPagEstagiário].[Formulário]![memoDatPag] AS MemoDtPagamento, IIf(IsNull([Frequencia].[CPF-freq]),"CPF Nulo",DLookUp("ObservaçãoStatus","Estagiarios","CPF = '" & Replace([Frequencia].[CPF-freq],"'","''") & "'")) AS StatusObsEstagiario
FROM Frequencia
WHERE (((Frequencia.ano)=[Formulários]![Estagiario tela inicial]![FolhaPagEstagiário].[Formulário]![anoPag]) AND ((Frequencia.mês)=[Formulários]![Estagiario tela inicial]![FolhaPagEstagiário].[Formulário]![mesPag]))
ORDER BY IIf(IsNull(Frequencia.[CPF-freq]),"CPF Nulo",DLookUp("Nome","Estagiarios","CPF = '" & Replace(Frequencia.[CPF-freq],"'","''") & "'"));


--- CONSULTA: Relação por Supervisor (tipo 0) ---
SELECT Estagiarios.Nome, Frequencia.Código, Frequencia.ano, Frequencia.mês, ContratoEstagio.LocalEstágio, Frequencia.[CPF-freq], ContratoEstagio.Secretaria, Frequencia.dia, ContratoEstagio.Tutor, Estagiarios.Nr, Estagiarios.CPF, Estagiarios.RG, Estagiarios.Supervisor, Estagiarios.Curso, Estagiarios.Turno, Estagiarios.Polo, Estagiarios.Bairro, Estagiarios.Telefone, Estagiarios.[E-mail], Estagiarios.Deficiente, Estagiarios.Filhos, Estagiarios.[Inicio do estagio], Estagiarios.[Fim do estagio], Estagiarios.Obs, Estagiarios.Periodo, Estagiarios.Sexo, Estagiarios.Inicio, Estagiarios.Fim, Estagiarios.[Inscrição CIEE], Estagiarios.Endereço, Estagiarios.Cidade, Estagiarios.CEP, Estagiarios.UF, Estagiarios.[Data de Nascimento], (([valorBolsa]+[valorTransporte])/30)*([diasTrabalhados]-[faltas]) AS Expr1, Estagiarios.[TUTOR CARGO], Estagiarios.[TUTOR FORMAÇÃO], Estagiarios.[TUTOR EMAIL], Estagiarios.[TUTOR CELULAR], Estagiarios.[TUTOR REGISTRO], Estagiarios.[1], ContratoEstagio.Tutor, Estagiarios.[2], Estagiarios.[3], Estagiarios.Status, Estagiarios.ContaBanco, Frequencia.Código, Estagiarios.Código, Estagiarios.Secretario, Estagiarios.ValorBolsaEstagio, Frequencia.horaEntrada, Frequencia.horaSaida, Frequencia.faltas, Frequencia.diasTrabalhados, ContratoEstagio.Código, ContratoEstagio.DataInicio, ContratoEstagio.DataFinal, ContratoEstagio.Prazo, ContratoEstagio.valorTransporte, ContratoEstagio.valorCiee, ContratoEstagio.Contrato, ContratoEstagio.CPF, ContratoEstagio.valorBolsa, ContratoEstagio.LocalEstágio, ContratoEstagio.Secretario, ContratoEstagio.contaBanco, ContratoEstagio.Duracao6meses, ContratoEstagio.Duracao12meses, ContratoEstagio.status, ContratoEstagio.Secretaria
FROM (Frequencia INNER JOIN Estagiarios ON Frequencia.[CPF-freq] = Estagiarios.CPF) INNER JOIN ContratoEstagio ON Estagiarios.CPF = ContratoEstagio.CPF
WHERE (((Frequencia.ano)=[Formulários]![Estagiario tela inicial]![FolhaPagEstagiário].[Formulário]![anoPag]) AND ((Frequencia.mês)=[Formulários]![Estagiario tela inicial]![FolhaPagEstagiário].[Formulário]![mesPag]) AND ((ContratoEstagio.Tutor)=[Formulários]![Estagiario tela inicial]![TutorDados].[Formulário]![Nome]) AND ((ContratoEstagio.status)="Ativo"))
ORDER BY Estagiarios.Nome;


--- CONSULTA: Relação por Supervisor-Total (tipo 0) ---
SELECT Estagiarios.Nome, ContratoEstagio.LocalEstágio, ContratoEstagio.Secretaria, ContratoEstagio.Tutor, Estagiarios.Nr, Estagiarios.CPF, Estagiarios.RG, Estagiarios.Supervisor, Estagiarios.Curso, Estagiarios.Turno, Estagiarios.Polo, Estagiarios.Bairro, Estagiarios.Telefone, Estagiarios.[E-mail], Estagiarios.Deficiente, Estagiarios.Filhos, Estagiarios.[Inicio do estagio], Estagiarios.[Fim do estagio], Estagiarios.Obs, Estagiarios.Periodo, Estagiarios.Sexo, Estagiarios.Inicio, Estagiarios.Fim, Estagiarios.[Inscrição CIEE], Estagiarios.Endereço, Estagiarios.Cidade, Estagiarios.CEP, Estagiarios.UF, Estagiarios.[Data de Nascimento], Estagiarios.[TUTOR CARGO], Estagiarios.[TUTOR FORMAÇÃO], Estagiarios.[TUTOR EMAIL], Estagiarios.[TUTOR CELULAR], Estagiarios.[TUTOR REGISTRO], Estagiarios.[1], ContratoEstagio.Tutor, Estagiarios.[2], Estagiarios.[3], Estagiarios.Status, Estagiarios.ContaBanco, Estagiarios.Código, Estagiarios.Secretario, Estagiarios.ValorBolsaEstagio, ContratoEstagio.Código, ContratoEstagio.DataInicio, ContratoEstagio.DataFinal, ContratoEstagio.Prazo, ContratoEstagio.valorTransporte, ContratoEstagio.valorCiee, ContratoEstagio.Contrato, ContratoEstagio.CPF, ContratoEstagio.valorBolsa, ContratoEstagio.LocalEstágio, ContratoEstagio.Secretario, ContratoEstagio.contaBanco, ContratoEstagio.Duracao6meses, ContratoEstagio.Duracao12meses, ContratoEstagio.status, ContratoEstagio.Secretaria
FROM Estagiarios INNER JOIN ContratoEstagio ON Estagiarios.CPF = ContratoEstagio.CPF
WHERE (((ContratoEstagio.Tutor)=[Formulários]![Estagiario tela inicial]![TutorDados].[Formulário]![Nome]) AND ((ContratoEstagio.status)="Ativo"))
ORDER BY Estagiarios.Nome;


--- CONSULTA: SolicitaçõesSecretarias Consulta (tipo 0) ---
SELECT DISTINCTROW SolicitaçõesSecretarias.Código AS Expr1, SolicitaçõesSecretarias.Memo AS Expr2, SolicitaçõesSecretarias.NumeroVagas AS Expr3, SolicitaçõesSecretarias.DataMemo AS Expr4, Format$([SolicitaçõesSecretarias].[DataMemo],'Long Date') AS [DataMemo por dia], SolicitaçõesSecretarias.Secretaria AS Expr5, SolicitaçõesSecretarias.Processo AS Expr6, Sum(SolicitaçõesSecretarias.NumeroVagas) AS [Soma De NumeroVagas], Count(*) AS [Contar De SolicitaçõesSecretarias], SolicitaçõesSecretarias.CargoSolicitado1 AS Expr7, SolicitaçõesSecretarias.QuantidadeSolicitada1 AS Expr8, SolicitaçõesSecretarias.CargoSolicitado2 AS Expr9, SolicitaçõesSecretarias.QuantidadeSolicitada2 AS Expr10, SolicitaçõesSecretarias.CargoSolicitado3 AS Expr11, SolicitaçõesSecretarias.QuantidadeSolicitada3 AS Expr12, SolicitaçõesSecretarias.CargoSolicitado4 AS Expr13, SolicitaçõesSecretarias.QuantidadeSolicitada4 AS Expr14, SolicitaçõesSecretarias.CargoSolicitado5 AS Expr15, SolicitaçõesSecretarias.QuantidadeSolicitada5 AS Expr16, SolicitaçõesSecretarias.CargoSolicitado6 AS Expr17, SolicitaçõesSecretarias.QuantidadeSolicitada6 AS Expr18, SolicitaçõesSecretarias.CargoSolicitado7 AS Expr19, SolicitaçõesSecretarias.QuantidadeSolicitada7 AS Expr20, SolicitaçõesSecretarias.CargoSolicitado8 AS Expr21, SolicitaçõesSecretarias.QuantidadeSolicitada8 AS Expr22, SolicitaçõesSecretarias.CargoSolicitado9 AS Expr23, SolicitaçõesSecretarias.QuantidadeSolicitada9 AS Expr24, SolicitaçõesSecretarias.CargoSolicitado10 AS Expr25, SolicitaçõesSecretarias.QuantidadeSolicitada10 AS Expr26, SolicitaçõesSecretarias.CargoSolicitado11 AS Expr27, SolicitaçõesSecretarias.QuantidadeSolicitada11 AS Expr28, SolicitaçõesSecretarias.CargoSolicitado12 AS Expr29, SolicitaçõesSecretarias.QuantidadeSolicitada12 AS Expr30, SolicitaçõesSecretarias.CargoSolicitado13 AS Expr31, SolicitaçõesSecretarias.QuantidadeSolicitada13 AS Expr32, SolicitaçõesSecretarias.CargoSolicitado14 AS Expr33, SolicitaçõesSecretarias.QuantidadeSolicitada14 AS Expr34, SolicitaçõesSecretarias.CargoSolicitado15 AS Expr35, SolicitaçõesSecretarias.QuantidadeSolicitada15 AS Expr36, SolicitaçõesSecretarias.CargoSolicitado16 AS Expr37, SolicitaçõesSecretarias.QuantidadeSolicitada16 AS Expr38, SolicitaçõesSecretarias.CargoSolicitado17 AS Expr39, SolicitaçõesSecretarias.QuantidadeSolicitada17 AS Expr40, SolicitaçõesSecretarias.CargoSolicitado18 AS Expr41, SolicitaçõesSecretarias.QuantidadeSolicitada18 AS Expr42, SolicitaçõesSecretarias.CargoSolicitado19 AS Expr43, SolicitaçõesSecretarias.QuantidadeSolicitada19 AS Expr44, SolicitaçõesSecretarias.CargoSolicitado20 AS Expr45, SolicitaçõesSecretarias.QuantidadeSolicitada20 AS Expr46, SolicitaçõesSecretarias.CargoSolicitado21 AS Expr47, SolicitaçõesSecretarias.QuantidadeSolicitada21 AS Expr48
FROM SolicitaçõesSecretarias
GROUP BY SolicitaçõesSecretarias.Código, SolicitaçõesSecretarias.Memo, SolicitaçõesSecretarias.NumeroVagas, SolicitaçõesSecretarias.DataMemo, Format$([SolicitaçõesSecretarias].[DataMemo],'Long Date'), SolicitaçõesSecretarias.Secretaria, SolicitaçõesSecretarias.Processo, SolicitaçõesSecretarias.CargoSolicitado1, SolicitaçõesSecretarias.QuantidadeSolicitada1, SolicitaçõesSecretarias.CargoSolicitado2, SolicitaçõesSecretarias.QuantidadeSolicitada2, SolicitaçõesSecretarias.CargoSolicitado3, SolicitaçõesSecretarias.QuantidadeSolicitada3, SolicitaçõesSecretarias.CargoSolicitado4, SolicitaçõesSecretarias.QuantidadeSolicitada4, SolicitaçõesSecretarias.CargoSolicitado5, SolicitaçõesSecretarias.QuantidadeSolicitada5, SolicitaçõesSecretarias.CargoSolicitado6, SolicitaçõesSecretarias.QuantidadeSolicitada6, SolicitaçõesSecretarias.CargoSolicitado7, SolicitaçõesSecretarias.QuantidadeSolicitada7, SolicitaçõesSecretarias.CargoSolicitado8, SolicitaçõesSecretarias.QuantidadeSolicitada8, SolicitaçõesSecretarias.CargoSolicitado9, SolicitaçõesSecretarias.QuantidadeSolicitada9, SolicitaçõesSecretarias.CargoSolicitado10, SolicitaçõesSecretarias.QuantidadeSolicitada10, SolicitaçõesSecretarias.CargoSolicitado11, SolicitaçõesSecretarias.QuantidadeSolicitada11, SolicitaçõesSecretarias.CargoSolicitado12, SolicitaçõesSecretarias.QuantidadeSolicitada12, SolicitaçõesSecretarias.CargoSolicitado13, SolicitaçõesSecretarias.QuantidadeSolicitada13, SolicitaçõesSecretarias.CargoSolicitado14, SolicitaçõesSecretarias.QuantidadeSolicitada14, SolicitaçõesSecretarias.CargoSolicitado15, SolicitaçõesSecretarias.QuantidadeSolicitada15, SolicitaçõesSecretarias.CargoSolicitado16, SolicitaçõesSecretarias.QuantidadeSolicitada16, SolicitaçõesSecretarias.CargoSolicitado17, SolicitaçõesSecretarias.QuantidadeSolicitada17, SolicitaçõesSecretarias.CargoSolicitado18, SolicitaçõesSecretarias.QuantidadeSolicitada18, SolicitaçõesSecretarias.CargoSolicitado19, SolicitaçõesSecretarias.QuantidadeSolicitada19, SolicitaçõesSecretarias.CargoSolicitado20, SolicitaçõesSecretarias.QuantidadeSolicitada20, SolicitaçõesSecretarias.CargoSolicitado21, SolicitaçõesSecretarias.QuantidadeSolicitada21;


--- CONSULTA: SolicitaçõesSecretarias Consulta1 (tipo 0) ---
SELECT DISTINCTROW SolicitaçõesSecretarias.Código AS Expr1, SolicitaçõesSecretarias.Memo AS Expr2, SolicitaçõesSecretarias.Secretaria AS Expr3, SolicitaçõesSecretarias.DataMemo AS Expr4, SolicitaçõesSecretarias.Processo AS Expr5, SolicitaçõesSecretarias.CargoSolicitado1 AS Expr6, SolicitaçõesSecretarias.QuantidadeSolicitada1 AS Expr7, SolicitaçõesSecretarias.CargoSolicitado2 AS Expr8, SolicitaçõesSecretarias.QuantidadeSolicitada2 AS Expr9, SolicitaçõesSecretarias.CargoSolicitado3 AS Expr10, SolicitaçõesSecretarias.QuantidadeSolicitada3 AS Expr11, SolicitaçõesSecretarias.CargoSolicitado4 AS Expr12, SolicitaçõesSecretarias.QuantidadeSolicitada4 AS Expr13, SolicitaçõesSecretarias.CargoSolicitado5 AS Expr14, SolicitaçõesSecretarias.QuantidadeSolicitada5 AS Expr15, SolicitaçõesSecretarias.CargoSolicitado6 AS Expr16, SolicitaçõesSecretarias.QuantidadeSolicitada6 AS Expr17, SolicitaçõesSecretarias.CargoSolicitado7 AS Expr18, SolicitaçõesSecretarias.QuantidadeSolicitada7 AS Expr19, SolicitaçõesSecretarias.CargoSolicitado8 AS Expr20, SolicitaçõesSecretarias.QuantidadeSolicitada8 AS Expr21, SolicitaçõesSecretarias.CargoSolicitado9 AS Expr22, SolicitaçõesSecretarias.QuantidadeSolicitada9 AS Expr23, SolicitaçõesSecretarias.CargoSolicitado10 AS Expr24, SolicitaçõesSecretarias.QuantidadeSolicitada10 AS Expr25, SolicitaçõesSecretarias.CargoSolicitado11 AS Expr26, SolicitaçõesSecretarias.QuantidadeSolicitada11 AS Expr27, SolicitaçõesSecretarias.CargoSolicitado12 AS Expr28, SolicitaçõesSecretarias.QuantidadeSolicitada12 AS Expr29, SolicitaçõesSecretarias.CargoSolicitado13 AS Expr30, SolicitaçõesSecretarias.QuantidadeSolicitada13 AS Expr31, SolicitaçõesSecretarias.CargoSolicitado14 AS Expr32, SolicitaçõesSecretarias.QuantidadeSolicitada14 AS Expr33, SolicitaçõesSecretarias.CargoSolicitado15 AS Expr34, SolicitaçõesSecretarias.QuantidadeSolicitada15 AS Expr35, SolicitaçõesSecretarias.CargoSolicitado16 AS Expr36, SolicitaçõesSecretarias.QuantidadeSolicitada16 AS Expr37, SolicitaçõesSecretarias.CargoSolicitado17 AS Expr38, SolicitaçõesSecretarias.QuantidadeSolicitada17 AS Expr39, SolicitaçõesSecretarias.CargoSolicitado18 AS Expr40, SolicitaçõesSecretarias.QuantidadeSolicitada18 AS Expr41, SolicitaçõesSecretarias.CargoSolicitado19 AS Expr42, SolicitaçõesSecretarias.QuantidadeSolicitada19 AS Expr43, SolicitaçõesSecretarias.CargoSolicitado20 AS Expr44, SolicitaçõesSecretarias.QuantidadeSolicitada20 AS Expr45, SolicitaçõesSecretarias.CargoSolicitado21 AS Expr46, SolicitaçõesSecretarias.QuantidadeSolicitada21 AS Expr47, Sum(SolicitaçõesSecretarias.NumeroVagas) AS [Soma De NumeroVagas], Sum(SolicitaçõesSecretarias.QuantidadeSolicitada1) AS [Soma De QuantidadeSolicitada1], Sum(SolicitaçõesSecretarias.QuantidadeSolicitada2) AS [Soma De QuantidadeSolicitada2], Sum(SolicitaçõesSecretarias.QuantidadeSolicitada3) AS [Soma De QuantidadeSolicitada3], Sum(SolicitaçõesSecretarias.QuantidadeSolicitada4) AS [Soma De QuantidadeSolicitada4], Sum(SolicitaçõesSecretarias.QuantidadeSolicitada5) AS [Soma De QuantidadeSolicitada5], Sum(SolicitaçõesSecretarias.QuantidadeSolicitada6) AS [Soma De QuantidadeSolicitada6], Sum(SolicitaçõesSecretarias.QuantidadeSolicitada7) AS [Soma De QuantidadeSolicitada7], Sum(SolicitaçõesSecretarias.QuantidadeSolicitada8) AS [Soma De QuantidadeSolicitada8], Sum(SolicitaçõesSecretarias.QuantidadeSolicitada9) AS [Soma De QuantidadeSolicitada9], Sum(SolicitaçõesSecretarias.QuantidadeSolicitada10) AS [Soma De QuantidadeSolicitada10], Sum(SolicitaçõesSecretarias.QuantidadeSolicitada11) AS [Soma De QuantidadeSolicitada11], Sum(SolicitaçõesSecretarias.QuantidadeSolicitada12) AS [Soma De QuantidadeSolicitada12], Sum(SolicitaçõesSecretarias.QuantidadeSolicitada13) AS [Soma De QuantidadeSolicitada13], Sum(SolicitaçõesSecretarias.QuantidadeSolicitada14) AS [Soma De QuantidadeSolicitada14], Sum(SolicitaçõesSecretarias.QuantidadeSolicitada15) AS [Soma De QuantidadeSolicitada15], Sum(SolicitaçõesSecretarias.QuantidadeSolicitada16) AS [Soma De QuantidadeSolicitada16], Sum(SolicitaçõesSecretarias.QuantidadeSolicitada17) AS [Soma De QuantidadeSolicitada17], Sum(SolicitaçõesSecretarias.QuantidadeSolicitada18) AS [Soma De QuantidadeSolicitada18], Sum(SolicitaçõesSecretarias.QuantidadeSolicitada19) AS [Soma De QuantidadeSolicitada19], Count(*) AS [Contar De SolicitaçõesSecretarias]
FROM SolicitaçõesSecretarias
GROUP BY SolicitaçõesSecretarias.Código, SolicitaçõesSecretarias.Memo, SolicitaçõesSecretarias.Secretaria, SolicitaçõesSecretarias.DataMemo, SolicitaçõesSecretarias.Processo, SolicitaçõesSecretarias.CargoSolicitado1, SolicitaçõesSecretarias.QuantidadeSolicitada1, SolicitaçõesSecretarias.CargoSolicitado2, SolicitaçõesSecretarias.QuantidadeSolicitada2, SolicitaçõesSecretarias.CargoSolicitado3, SolicitaçõesSecretarias.QuantidadeSolicitada3, SolicitaçõesSecretarias.CargoSolicitado4, SolicitaçõesSecretarias.QuantidadeSolicitada4, SolicitaçõesSecretarias.CargoSolicitado5, SolicitaçõesSecretarias.QuantidadeSolicitada5, SolicitaçõesSecretarias.CargoSolicitado6, SolicitaçõesSecretarias.QuantidadeSolicitada6, SolicitaçõesSecretarias.CargoSolicitado7, SolicitaçõesSecretarias.QuantidadeSolicitada7, SolicitaçõesSecretarias.CargoSolicitado8, SolicitaçõesSecretarias.QuantidadeSolicitada8, SolicitaçõesSecretarias.CargoSolicitado9, SolicitaçõesSecretarias.QuantidadeSolicitada9, SolicitaçõesSecretarias.CargoSolicitado10, SolicitaçõesSecretarias.QuantidadeSolicitada10, SolicitaçõesSecretarias.CargoSolicitado11, SolicitaçõesSecretarias.QuantidadeSolicitada11, SolicitaçõesSecretarias.CargoSolicitado12, SolicitaçõesSecretarias.QuantidadeSolicitada12, SolicitaçõesSecretarias.CargoSolicitado13, SolicitaçõesSecretarias.QuantidadeSolicitada13, SolicitaçõesSecretarias.CargoSolicitado14, SolicitaçõesSecretarias.QuantidadeSolicitada14, SolicitaçõesSecretarias.CargoSolicitado15, SolicitaçõesSecretarias.QuantidadeSolicitada15, SolicitaçõesSecretarias.CargoSolicitado16, SolicitaçõesSecretarias.QuantidadeSolicitada16, SolicitaçõesSecretarias.CargoSolicitado17, SolicitaçõesSecretarias.QuantidadeSolicitada17, SolicitaçõesSecretarias.CargoSolicitado18, SolicitaçõesSecretarias.QuantidadeSolicitada18, SolicitaçõesSecretarias.CargoSolicitado19, SolicitaçõesSecretarias.QuantidadeSolicitada19, SolicitaçõesSecretarias.CargoSolicitado20, SolicitaçõesSecretarias.QuantidadeSolicitada20, SolicitaçõesSecretarias.CargoSolicitado21, SolicitaçõesSecretarias.QuantidadeSolicitada21;


--- CONSULTA: SolicitaçõesSecretarias Pedidos (tipo 0) ---
SELECT DISTINCTROW SolicitaçõesSecretarias.Código AS Expr1, SolicitaçõesSecretarias.Memo AS Expr2, SolicitaçõesSecretarias.NumeroVagas AS Expr3, SolicitaçõesSecretarias.DataMemo AS Expr4, Format$([SolicitaçõesSecretarias].[DataMemo],'Long Date') AS [DataMemo por dia], SolicitaçõesSecretarias.Secretaria AS Expr5, SolicitaçõesSecretarias.Processo AS Expr6, Sum(SolicitaçõesSecretarias.NumeroVagas) AS [Soma De NumeroVagas], Count(*) AS [Contar De SolicitaçõesSecretarias], SolicitaçõesSecretarias.CargoSolicitado1 AS Expr7, SolicitaçõesSecretarias.QuantidadeSolicitada1 AS Expr8, SolicitaçõesSecretarias.CargoSolicitado2 AS Expr9, SolicitaçõesSecretarias.QuantidadeSolicitada2 AS Expr10, SolicitaçõesSecretarias.CargoSolicitado3 AS Expr11, SolicitaçõesSecretarias.QuantidadeSolicitada3 AS Expr12, SolicitaçõesSecretarias.CargoSolicitado4 AS Expr13, SolicitaçõesSecretarias.QuantidadeSolicitada4 AS Expr14, SolicitaçõesSecretarias.CargoSolicitado5 AS Expr15, SolicitaçõesSecretarias.QuantidadeSolicitada5 AS Expr16, SolicitaçõesSecretarias.CargoSolicitado6 AS Expr17, SolicitaçõesSecretarias.QuantidadeSolicitada6 AS Expr18, SolicitaçõesSecretarias.CargoSolicitado7 AS Expr19, SolicitaçõesSecretarias.QuantidadeSolicitada7 AS Expr20, SolicitaçõesSecretarias.CargoSolicitado8 AS Expr21, SolicitaçõesSecretarias.QuantidadeSolicitada8 AS Expr22, SolicitaçõesSecretarias.CargoSolicitado9 AS Expr23, SolicitaçõesSecretarias.QuantidadeSolicitada9 AS Expr24, SolicitaçõesSecretarias.CargoSolicitado10 AS Expr25, SolicitaçõesSecretarias.QuantidadeSolicitada10 AS Expr26, SolicitaçõesSecretarias.CargoSolicitado11 AS Expr27, SolicitaçõesSecretarias.QuantidadeSolicitada11 AS Expr28, SolicitaçõesSecretarias.CargoSolicitado12 AS Expr29, SolicitaçõesSecretarias.QuantidadeSolicitada12 AS Expr30, SolicitaçõesSecretarias.CargoSolicitado13 AS Expr31, SolicitaçõesSecretarias.QuantidadeSolicitada13 AS Expr32, SolicitaçõesSecretarias.CargoSolicitado14 AS Expr33, SolicitaçõesSecretarias.QuantidadeSolicitada14 AS Expr34, SolicitaçõesSecretarias.CargoSolicitado15 AS Expr35, SolicitaçõesSecretarias.QuantidadeSolicitada15 AS Expr36, SolicitaçõesSecretarias.CargoSolicitado16 AS Expr37, SolicitaçõesSecretarias.QuantidadeSolicitada16 AS Expr38, SolicitaçõesSecretarias.CargoSolicitado17 AS Expr39, SolicitaçõesSecretarias.QuantidadeSolicitada17 AS Expr40, SolicitaçõesSecretarias.CargoSolicitado18 AS Expr41, SolicitaçõesSecretarias.QuantidadeSolicitada18 AS Expr42, SolicitaçõesSecretarias.CargoSolicitado19 AS Expr43, SolicitaçõesSecretarias.QuantidadeSolicitada19 AS Expr44, SolicitaçõesSecretarias.CargoSolicitado20 AS Expr45, SolicitaçõesSecretarias.QuantidadeSolicitada20 AS Expr46, SolicitaçõesSecretarias.QuantidadeSolicitada21 AS Expr47
FROM SolicitaçõesSecretarias
GROUP BY SolicitaçõesSecretarias.Código, SolicitaçõesSecretarias.Memo, SolicitaçõesSecretarias.NumeroVagas, SolicitaçõesSecretarias.DataMemo, Format$([SolicitaçõesSecretarias].[DataMemo],'Long Date'), SolicitaçõesSecretarias.Secretaria, SolicitaçõesSecretarias.Processo, SolicitaçõesSecretarias.CargoSolicitado1, SolicitaçõesSecretarias.QuantidadeSolicitada1, SolicitaçõesSecretarias.CargoSolicitado2, SolicitaçõesSecretarias.QuantidadeSolicitada2, SolicitaçõesSecretarias.CargoSolicitado3, SolicitaçõesSecretarias.QuantidadeSolicitada3, SolicitaçõesSecretarias.CargoSolicitado4, SolicitaçõesSecretarias.QuantidadeSolicitada4, SolicitaçõesSecretarias.CargoSolicitado5, SolicitaçõesSecretarias.QuantidadeSolicitada5, SolicitaçõesSecretarias.CargoSolicitado6, SolicitaçõesSecretarias.QuantidadeSolicitada6, SolicitaçõesSecretarias.CargoSolicitado7, SolicitaçõesSecretarias.QuantidadeSolicitada7, SolicitaçõesSecretarias.CargoSolicitado8, SolicitaçõesSecretarias.QuantidadeSolicitada8, SolicitaçõesSecretarias.CargoSolicitado9, SolicitaçõesSecretarias.QuantidadeSolicitada9, SolicitaçõesSecretarias.CargoSolicitado10, SolicitaçõesSecretarias.QuantidadeSolicitada10, SolicitaçõesSecretarias.CargoSolicitado11, SolicitaçõesSecretarias.QuantidadeSolicitada11, SolicitaçõesSecretarias.CargoSolicitado12, SolicitaçõesSecretarias.QuantidadeSolicitada12, SolicitaçõesSecretarias.CargoSolicitado13, SolicitaçõesSecretarias.QuantidadeSolicitada13, SolicitaçõesSecretarias.CargoSolicitado14, SolicitaçõesSecretarias.QuantidadeSolicitada14, SolicitaçõesSecretarias.CargoSolicitado15, SolicitaçõesSecretarias.QuantidadeSolicitada15, SolicitaçõesSecretarias.CargoSolicitado16, SolicitaçõesSecretarias.QuantidadeSolicitada16, SolicitaçõesSecretarias.CargoSolicitado17, SolicitaçõesSecretarias.QuantidadeSolicitada17, SolicitaçõesSecretarias.CargoSolicitado18, SolicitaçõesSecretarias.QuantidadeSolicitada18, SolicitaçõesSecretarias.CargoSolicitado19, SolicitaçõesSecretarias.QuantidadeSolicitada19, SolicitaçõesSecretarias.CargoSolicitado20, SolicitaçõesSecretarias.QuantidadeSolicitada20, SolicitaçõesSecretarias.QuantidadeSolicitada21, SolicitaçõesSecretarias.CargoSolicitado21;


--- CONSULTA: SolicitaçõesSecretarias_Tabela de referência cruzada (tipo 16) ---
TRANSFORM Count(SolicitaçõesSecretarias.[QuantidadeSolicitada1]) AS ContarDeQuantidadeSolicitada1
SELECT SolicitaçõesSecretarias.[Processo] AS Expr1, Count(SolicitaçõesSecretarias.[QuantidadeSolicitada1]) AS [Total de QuantidadeSolicitada1]
FROM SolicitaçõesSecretarias
GROUP BY SolicitaçõesSecretarias.[Processo]
PIVOT SolicitaçõesSecretarias.[Secretaria];


--- CONSULTA: SolicitaçõesSecretarias_Tabela de referência cruzada1 (tipo 16) ---
TRANSFORM Count(SolicitaçõesSecretarias.[NumeroVagas]) AS ContarDeNumeroVagas
SELECT SolicitaçõesSecretarias.[Processo] AS Expr1, SolicitaçõesSecretarias.[CargoSolicitado1] AS Expr2, SolicitaçõesSecretarias.[QuantidadeSolicitada1] AS Expr3, Count(SolicitaçõesSecretarias.[NumeroVagas]) AS [Total de NumeroVagas]
FROM SolicitaçõesSecretarias
GROUP BY SolicitaçõesSecretarias.[Processo], SolicitaçõesSecretarias.[CargoSolicitado1], SolicitaçõesSecretarias.[QuantidadeSolicitada1]
PIVOT SolicitaçõesSecretarias.[Secretaria];


--- CONSULTA: Tabela Cargos Consulta 2 (tipo 0) ---
SELECT DISTINCTROW TabelaCargosVagas.Identificação, TabelaCargosVagas.[Cargos Efetivos], TabelaCargosVagas.Nível, TabelaCargosVagas.Total, TabelaCargosVagas.Ocupados, TabelaCargosVagas.Vagos, TabelaCargosVagas.Saldo AS Expr1, TabelaCargosVagas.[Carga Horária Semanal], TabelaCargosVagas.Escolaridade, TabelaCargosVagas.Observações, Sum(TabelaCargosVagas.Total) AS [Soma De Total], Sum(TabelaCargosVagas.Ocupados) AS [Soma De Ocupados], Sum(TabelaCargosVagas.Vagos) AS [Soma De Vagos], Sum(TabelaCargosVagas.Saldo) AS [Soma De Saldo], Count(*) AS [Contar De TabelaCargosVagas], [Total]-[Ocupados] AS SaldoAutomático
FROM TabelaCargosVagas
GROUP BY TabelaCargosVagas.Identificação, TabelaCargosVagas.[Cargos Efetivos], TabelaCargosVagas.Nível, TabelaCargosVagas.Total, TabelaCargosVagas.Ocupados, TabelaCargosVagas.Vagos, TabelaCargosVagas.Saldo, TabelaCargosVagas.[Carga Horária Semanal], TabelaCargosVagas.Escolaridade, TabelaCargosVagas.Observações, [Total]-[Ocupados];


--- CONSULTA: TabelaCargosVagas Consulta (tipo 0) ---
SELECT DISTINCTROW TabelaCargosVagas.Identificação, TabelaCargosVagas.[Cargos Efetivos], TabelaCargosVagas.Nível, TabelaCargosVagas.Total, TabelaCargosVagas.Ocupados, TabelaCargosVagas.[Carga Horária Semanal], TabelaCargosVagas.Escolaridade, TabelaCargosVagas.Observações, Sum(TabelaCargosVagas.Total) AS [Soma De Total], Sum(TabelaCargosVagas.Ocupados) AS [Soma De Ocupados], Sum(TabelaCargosVagas.VagosManual) AS [Soma De Vagos], Sum(TabelaCargosVagas.Saldo) AS [Soma De Saldo], Count(*) AS [Contar De TabelaCargosVagas], [Total]-[Ocupados] AS SaldoAutomático
FROM TabelaCargosVagas
GROUP BY TabelaCargosVagas.Identificação, TabelaCargosVagas.[Cargos Efetivos], TabelaCargosVagas.Nível, TabelaCargosVagas.Total, TabelaCargosVagas.Ocupados, TabelaCargosVagas.[Carga Horária Semanal], TabelaCargosVagas.Escolaridade, TabelaCargosVagas.Observações, [Total]-[Ocupados];


--- CONSULTA: TabelaCargosVagas Consulta Saldo (tipo 0) ---
SELECT TabelaCargosVagas.Identificação, TabelaCargosVagas.[Cargos Efetivos], TabelaCargosVagas.Nível, TabelaCargosVagas.Total, TabelaCargosVagas.Ocupados, TabelaCargosVagas.[Carga Horária Semanal], TabelaCargosVagas.Escolaridade, TabelaCargosVagas.VagosManual, TabelaCargosVagas.Observações, [Total]-[Ocupados] AS Vagos
FROM TabelaCargosVagas;


--- CONSULTA: TabelaCargosVagas_Tabela de referência cruzada (tipo 16) ---
TRANSFORM Sum(TabelaCargosVagas.Identificação) AS SomaDeIdentificação
SELECT TabelaCargosVagas.[Cargos Efetivos], TabelaCargosVagas.Ocupados, TabelaCargosVagas.Vagos, Sum(TabelaCargosVagas.Identificação) AS [Total de Identificação]
FROM TabelaCargosVagas
GROUP BY TabelaCargosVagas.[Cargos Efetivos], TabelaCargosVagas.Ocupados, TabelaCargosVagas.Vagos
PIVOT TabelaCargosVagas.Total;


--- CONSULTA: TextoDocAdmissao Consulta (tipo 0) ---
SELECT TextoDocAdmissao.TextoDocAdmissao, TextoDocAdmissao.Inscri, TextoDocAdmissao.Código, TextoDocAdmissao.Data
FROM TextoDocAdmissao INNER JOIN BaseConcurso ON TextoDocAdmissao.Inscri = BaseConcurso.INSC;


--- CONSULTA: TextoWhatsApp Consulta (tipo 0) ---
SELECT TextoDocAdmissao.Código, TextoDocAdmissao.CodIdentificacao, TextoDocAdmissao.TextoWhatsapp, TextoDocAdmissao.Data
FROM TextoDocAdmissao;


--- CONSULTA: Vencimento recentes (tipo 0) ---
SELECT ContratoEstagio.status, Estagiarios.Nome, Estagiarios.Status, Estagiarios.Nr, ContratoEstagio.DataInicio, ContratoEstagio.DataFinal, Estagiarios.CPF, "***." & Mid([Estagiarios]![CPF],4,3) & "." & Mid([Estagiarios]![CPF],7,3) & "-**" AS [CPF ***]
FROM Estagiarios INNER JOIN ContratoEstagio ON Estagiarios.CPF = ContratoEstagio.CPF
WHERE (((ContratoEstagio.status)="Ativo") AND ((Estagiarios.Status)="Ativo"))
ORDER BY ContratoEstagio.DataFinal;


```


## ARQUIVO: 30_Macro_Abrir Consulta 1.txt

```
Version =196611
ColumnsShown =0
Begin
    Action ="OpenForm"
    Argument ="Dados Concursados Consulta"
    Argument ="0"
    Argument =""
    Argument =""
    Argument ="-1"
    Argument ="0"
End
Begin
    Action ="Close"
    Argument ="2"
    Argument ="Senha"
    Argument ="2"
End
Begin
    Comment ="_AXL:<?xml version=\"1.0\" encoding=\"UTF-16\" standalone=\"no\"?>\015\012<UserI"
        "nterfaceMacro MinimumClientDesignVersion=\"14.0.0000.0000\" xmlns=\"http://schem"
        "as.microsoft.com/office/accessservices/2009/11/application\" xmlns:a=\"http://sc"
        "hemas.microsoft.com/office/acc"
End
Begin
    Comment ="_AXL:essservices/2009/11/forms\"><Statements><Action Name=\"OpenForm\"><Argument"
        " Name=\"FormName\">Dados Concursados Consulta</Argument></Action><Action Name=\""
        "CloseWindow\"><Argument Name=\"ObjectType\">Form</Argument><Argument Name=\"Obje"
        "ctName\">Senha</Argument"
End
Begin
    Comment ="_AXL:><Argument Name=\"Save\">No</Argument></Action></Statements></UserInterface"
        "Macro>"
End

```


## ARQUIVO: 30_Macro_Abrir menu.txt

```
Version =196611
ColumnsShown =0
Begin
    Action ="OpenForm"
    Argument ="Menu"
    Argument ="0"
    Argument =""
    Argument =""
    Argument ="-1"
    Argument ="0"
End
Begin
    Action ="Close"
    Argument ="2"
    Argument ="Senha"
    Argument ="2"
End
Begin
    Comment ="_AXL:<?xml version=\"1.0\" encoding=\"UTF-16\" standalone=\"no\"?>\015\012<UserI"
        "nterfaceMacro MinimumClientDesignVersion=\"14.0.0000.0000\" xmlns=\"http://schem"
        "as.microsoft.com/office/accessservices/2009/11/application\" xmlns:a=\"http://sc"
        "hemas.microsoft.com/office/acc"
End
Begin
    Comment ="_AXL:essservices/2009/11/forms\"><Statements><Action Name=\"OpenForm\"><Argument"
        " Name=\"FormName\">Menu</Argument></Action><Action Name=\"CloseWindow\"><Argumen"
        "t Name=\"ObjectType\">Form</Argument><Argument Name=\"ObjectName\">Senha</Argume"
        "nt><Argument Name=\"Save\""
End
Begin
    Comment ="_AXL:>No</Argument></Action></Statements></UserInterfaceMacro>"
End

```


## ARQUIVO: 30_Macro_Abrir menu1.txt

```
Version =196611
ColumnsShown =8
Begin
    Action ="OpenForm"
    Argument ="Apenados1"
    Argument ="0"
    Argument =""
    Argument =""
    Argument ="-1"
    Argument ="0"
End
Begin
    Action ="Close"
    Argument ="2"
    Argument ="Senha"
    Argument ="2"
End

```


## ARQUIVO: 30_Macro_Abrir Senha fechar Consulta.txt

```
Version =196611
ColumnsShown =0
Begin
    Action ="OpenForm"
    Argument ="Senha"
    Argument ="0"
    Argument =""
    Argument =""
    Argument ="-1"
    Argument ="0"
End
Begin
    Action ="Close"
    Argument ="2"
    Argument ="Dados Concursados Consulta"
    Argument ="2"
End
Begin
    Comment ="_AXL:<?xml version=\"1.0\" encoding=\"UTF-16\" standalone=\"no\"?>\015\012<UserI"
        "nterfaceMacro MinimumClientDesignVersion=\"14.0.0000.0000\" xmlns=\"http://schem"
        "as.microsoft.com/office/accessservices/2009/11/application\" xmlns:a=\"http://sc"
        "hemas.microsoft.com/office/acc"
End
Begin
    Comment ="_AXL:essservices/2009/11/forms\"><Statements><Action Name=\"OpenForm\"><Argument"
        " Name=\"FormName\">Senha</Argument></Action><Action Name=\"CloseWindow\"><Argume"
        "nt Name=\"ObjectType\">Form</Argument><Argument Name=\"ObjectName\">Dados Concur"
        "sados Consulta</Argument"
End
Begin
    Comment ="_AXL:><Argument Name=\"Save\">No</Argument></Action></Statements></UserInterface"
        "Macro>"
End

```


## ARQUIVO: 30_Macro_Ação Repetir consulta.txt

```
Version =196611
ColumnsShown =0
Begin
    Action ="Requery"
End
Begin
    Action ="RunCommand"
    Argument ="18"
End

```


## ARQUIVO: 30_Macro_Atualizar.txt

```
Version =196611
ColumnsShown =0
Begin
    Action ="RunCommand"
    Argument ="18"
End

```


## ARQUIVO: 30_Macro_CopiarCodigoIdCargoProcesso.txt

```
Version =196611
PublishOption =1
ColumnsShown =0
Begin
    Action ="SetValue"
    Argument ="[Forms]![Banco1]![SolicitaçõesSecretaria entrada cargos].[Form]![CodigoSolicitac"
        "ao]"
    Argument ="[Forms]![Banco1]![SolicitaçõesSecretaria].[Form]![Texto287]"
End
Begin
    Action ="SetValue"
    Argument ="[Forms]![Banco1]![SolicitaçõesSecretaria entrada cargos].[Form]![Texto790]"
    Argument ="[Forms]![Banco1]![SolicitaçõesSecretaria].[Form]![ProcessoSolicitado]"
End
Begin
    Comment ="_AXL:<?xml version=\"1.0\" encoding=\"UTF-16\" standalone=\"no\"?>\015\012<UserI"
        "nterfaceMacro MinimumClientDesignVersion=\"14.0.0000.0000\" xmlns=\"http://schem"
        "as.microsoft.com/office/accessservices/2009/11/application\" xmlns:a=\"http://sc"
        "hemas.microsoft.com/office/acc"
End
Begin
    Comment ="_AXL:essservices/2009/11/forms\"><Statements><Action Name=\"SetValue\"><Argument"
        " Name=\"Item\">[Forms]![Banco1]![SolicitaçõesSecretaria entrada cargos].[Form]!["
        "CodigoSolicitacao]</Argument><Argument Name=\"Expression\">[Forms]![Banco1]![Sol"
        "icitaçõesSecretaria]"
End
Begin
    Comment ="_AXL:.[Form]![Texto287]</Argument></Action><Action Name=\"SetValue\"><Argument N"
        "ame=\"Item\">[Forms]![Banco1]![SolicitaçõesSecretaria entrada cargos].[Form]![Te"
        "xto790]</Argument><Argument Name=\"Expression\">[Forms]![Banco1]![SolicitaçõesSe"
        "cretaria].[Form]![P"
End
Begin
    Comment ="_AXL:rocessoSolicitado]</Argument></Action></Statements></UserInterfaceMacro>"
End

```


## ARQUIVO: 30_Macro_CopiarCodigoIdCargoProcessoSecretaria.txt

```
Version =196611
PublishOption =1
ColumnsShown =0
Begin
    Action ="SetValue"
    Argument ="[Forms]![Dados Concursados]![Filho351].[Form]![CodigoSolicitacao]"
    Argument ="[Forms]![Dados Concursados]![SolicitaçõesSecretaria].[Form]![Texto287]"
End
Begin
    Action ="SetValue"
    Argument ="[Forms]![Dados Concursados]![Filho351].[Form]![Texto790]"
    Argument ="[Forms]![Dados Concursados]![SolicitaçõesSecretaria].[Form]![ProcessoSolicitado]"
End
Begin
    Comment ="_AXL:<?xml version=\"1.0\" encoding=\"UTF-16\" standalone=\"no\"?>\015\012<UserI"
        "nterfaceMacro MinimumClientDesignVersion=\"14.0.0000.0000\" xmlns=\"http://schem"
        "as.microsoft.com/office/accessservices/2009/11/application\" xmlns:a=\"http://sc"
        "hemas.microsoft.com/office/acc"
End
Begin
    Comment ="_AXL:essservices/2009/11/forms\"><Statements><Action Name=\"SetValue\"><Argument"
        " Name=\"Item\">[Forms]![Dados Concursados]![Filho351].[Form]![CodigoSolicitacao]"
        "</Argument><Argument Name=\"Expression\">[Forms]![Dados Concursados]![Solicitaçõ"
        "esSecretaria].[Form]"
End
Begin
    Comment ="_AXL:![Texto287]</Argument></Action><Action Name=\"SetValue\"><Argument Name=\"I"
        "tem\">[Forms]![Dados Concursados]![Filho351].[Form]![Texto790]</Argument><Argume"
        "nt Name=\"Expression\">[Forms]![Dados Concursados]![SolicitaçõesSecretaria].[For"
        "m]![ProcessoSolicit"
End
Begin
    Comment ="_AXL:ado]</Argument></Action></Statements></UserInterfaceMacro>"
End

```


## ARQUIVO: 30_Macro_CopiarEstagioMemoPagDtPag.txt

```
Version =196611
PublishOption =1
ColumnsShown =0
Begin
    Action ="SetValue"
    Argument ="[Forms]![Estagiario tela inicial]![FoPagEstagioMesAno entrada].[Form]![memoPag]"
    Argument ="[Forms]![FolhaPagEstagiário]![NunMemoPag]"
End
Begin
    Action ="SetValue"
    Argument ="[Forms]![Estagiario tela inicial]![FoPagEstagioMesAno entrada].[Form]![mesPag]"
    Argument ="[Forms]![FolhaPagEstagiário]![memoDatPag]"
End
Begin
    Action ="RunCommand"
    Argument ="97"
End
Begin
    Comment ="_AXL:<?xml version=\"1.0\" encoding=\"UTF-16\" standalone=\"no\"?>\015\012<UserI"
        "nterfaceMacro MinimumClientDesignVersion=\"14.0.0000.0000\" xmlns=\"http://schem"
        "as.microsoft.com/office/accessservices/2009/11/application\" xmlns:a=\"http://sc"
        "hemas.microsoft.com/office/acc"
End
Begin
    Comment ="_AXL:essservices/2009/11/forms\"><Statements><Action Name=\"SetValue\"><Argument"
        " Name=\"Item\">[Forms]![Estagiario tela inicial]![FoPagEstagioMesAno entrada].[F"
        "orm]![memoPag]</Argument><Argument Name=\"Expression\">[Forms]![FolhaPagEstagiár"
        "io]![NunMemoPag]</Ar"
End
Begin
    Comment ="_AXL:gument></Action><Action Name=\"SetValue\"><Argument Name=\"Item\">[Forms]!["
        "Estagiario tela inicial]![FoPagEstagioMesAno entrada].[Form]![mesPag]</Argument>"
        "<Argument Name=\"Expression\">[Forms]![FolhaPagEstagiário]![memoDatPag]</Argumen"
        "t></Action><Action "
End
Begin
    Comment ="_AXL:Name=\"SaveRecord\"/></Statements></UserInterfaceMacro>"
End

```


## ARQUIVO: 30_Macro_CopiarProcesso.txt

```
Version =196611
PublishOption =1
ColumnsShown =0
Begin
    Condition ="[Forms]![Dados Concursados]![Combinação291]=\"\""
    Action ="StopMacro"
End
Begin
    Action ="SetValue"
    Argument ="[Forms]![Dados Concursados]![Texto327]"
    Argument ="[Forms]![Dados Concursados]![Combinação291]"
End
Begin
    Action ="SetValue"
    Argument ="[Forms]![Dados Concursados]![Documentos].[Form]![ProcessoSolicitação]"
    Argument ="[Forms]![Dados Concursados]![Combinação291]"
End
Begin
    Comment ="_AXL:<?xml version=\"1.0\" encoding=\"UTF-16\" standalone=\"no\"?>\015\012<UserI"
        "nterfaceMacro MinimumClientDesignVersion=\"14.0.0000.0000\" xmlns=\"http://schem"
        "as.microsoft.com/office/accessservices/2009/11/application\" xmlns:a=\"http://sc"
        "hemas.microsoft.com/office/acc"
End
Begin
    Comment ="_AXL:essservices/2009/11/forms\"><Statements><ConditionalBlock><If><Condition>[F"
        "orms]![Dados Concursados]![Combinação291]=\"\"</Condition><Statements><Action Na"
        "me=\"StopMacro\"/></Statements></If></ConditionalBlock><Action Name=\"SetValue\""
        "><Argument Name=\"Ite"
End
Begin
    Comment ="_AXL:m\">[Forms]![Dados Concursados]![Texto327]</Argument><Argument Name=\"Expre"
        "ssion\">[Forms]![Dados Concursados]![Combinação291]</Argument></Action><Action N"
        "ame=\"SetValue\"><Argument Name=\"Item\">[Forms]![Dados Concursados]![Documentos"
        "].[Form]![ProcessoSo"
End
Begin
    Comment ="_AXL:licitação]</Argument><Argument Name=\"Expression\">[Forms]![Dados Concursad"
        "os]![Combinação291]</Argument></Action></Statements></UserInterfaceMacro>"
End

```


## ARQUIVO: 30_Macro_Definir Despacho.txt

```
Version =196611
ColumnsShown =0
Begin
    Action ="SetValue"
    Argument ="[Forms]![Apenados1]![Documentos].[Form]![texto]"
    Argument ="[Forms]![Apenados1]![Documentos].[Form]![Texto66]"
End

```


## ARQUIVO: 30_Macro_Definir EstMesNumMemo.txt

```
Version =196611
ColumnsShown =0
Begin
    Action ="SetValue"
    Argument ="[Forms]![Estagiario tela inicial]![FrequenciaEntrada].[Form]![EntradaMemoPag]"
    Argument ="[Forms]![Estagiario tela inicial]![FolhaPagEstagiárioParaFreq].[Form]![NunMemoPa"
        "g]"
End
Begin
    Action ="SetValue"
    Argument ="[Forms]![Estagiario tela inicial]![FrequenciaEntrada].[Form]![EntradaDtPag]"
    Argument ="[Forms]![Estagiario tela inicial]![FolhaPagEstagiárioParaFreq].[Form]![memoDatPa"
        "g]"
End
Begin
    Action ="SetValue"
    Argument ="[Forms]![Estagiario tela inicial]![FrequenciaEntrada].[Form]![Texto169]"
    Argument ="[Forms]![Estagiario tela inicial]![Texto445]"
End
Begin
    Comment ="_AXL:<?xml version=\"1.0\" encoding=\"UTF-16\" standalone=\"no\"?>\015\012<UserI"
        "nterfaceMacro MinimumClientDesignVersion=\"14.0.0000.0000\" xmlns=\"http://schem"
        "as.microsoft.com/office/accessservices/2009/11/application\" xmlns:a=\"http://sc"
        "hemas.microsoft.com/office/acc"
End
Begin
    Comment ="_AXL:essservices/2009/11/forms\"><Statements><Action Name=\"SetValue\"><Argument"
        " Name=\"Item\">[Forms]![Estagiario tela inicial]![FrequenciaEntrada].[Form]![Ent"
        "radaMemoPag]</Argument><Argument Name=\"Expression\">[Forms]![Estagiario tela in"
        "icial]![FolhaPagEsta"
End
Begin
    Comment ="_AXL:giárioParaFreq].[Form]![NunMemoPag]</Argument></Action><Action Name=\"SetVa"
        "lue\"><Argument Name=\"Item\">[Forms]![Estagiario tela inicial]![FrequenciaEntra"
        "da].[Form]![EntradaDtPag]</Argument><Argument Name=\"Expression\">[Forms]![Estag"
        "iario tela inicial]"
End
Begin
    Comment ="_AXL:![FolhaPagEstagiárioParaFreq].[Form]![memoDatPag]</Argument></Action><Actio"
        "n Name=\"SetValue\"><Argument Name=\"Item\">[Forms]![Estagiario tela inicial]![F"
        "requenciaEntrada].[Form]![Texto169]</Argument><Argument Name=\"Expression\">[For"
        "ms]![Estagiario tel"
End
Begin
    Comment ="_AXL:a inicial]![Texto445]</Argument></Action></Statements></UserInterfaceMacro>"
End

```


## ARQUIVO: 30_Macro_Definir FrequenciaLista EstMesNumMemo.txt

```
Version =196611
ColumnsShown =0
Begin
    Action ="SetValue"
    Argument ="[Forms]![Estagiario tela inicial]![FrequenciaLista].[Form]![Texto157]"
    Argument ="[Forms]![Estagiario tela inicial]![FolhaPagEstagiárioParaFreq].[Form]![NunMemoPa"
        "g]"
End
Begin
    Action ="SetValue"
    Argument ="[Forms]![Estagiario tela inicial]![FrequenciaLista].[Form]![Texto159]"
    Argument ="[Forms]![Estagiario tela inicial]![FolhaPagEstagiárioParaFreq].[Form]![memoDatPa"
        "g]"
End
Begin
    Action ="SetValue"
    Argument ="[Forms]![Estagiario tela inicial]![FrequenciaLista].[Form]![Texto172]"
    Argument ="[Forms]![Estagiario tela inicial]![Texto445]"
End
Begin
    Comment ="_AXL:<?xml version=\"1.0\" encoding=\"UTF-16\" standalone=\"no\"?>\015\012<UserI"
        "nterfaceMacro MinimumClientDesignVersion=\"14.0.0000.0000\" xmlns=\"http://schem"
        "as.microsoft.com/office/accessservices/2009/11/application\" xmlns:a=\"http://sc"
        "hemas.microsoft.com/office/acc"
End
Begin
    Comment ="_AXL:essservices/2009/11/forms\"><Statements><Action Name=\"SetValue\"><Argument"
        " Name=\"Item\">[Forms]![Estagiario tela inicial]![FrequenciaLista].[Form]![Texto"
        "157]</Argument><Argument Name=\"Expression\">[Forms]![Estagiario tela inicial]!["
        "FolhaPagEstagiárioPa"
End
Begin
    Comment ="_AXL:raFreq].[Form]![NunMemoPag]</Argument></Action><Action Name=\"SetValue\"><A"
        "rgument Name=\"Item\">[Forms]![Estagiario tela inicial]![FrequenciaLista].[Form]"
        "![Texto159]</Argument><Argument Name=\"Expression\">[Forms]![Estagiario tela ini"
        "cial]![FolhaPagEsta"
End
Begin
    Comment ="_AXL:giárioParaFreq].[Form]![memoDatPag]</Argument></Action><Action Name=\"SetVa"
        "lue\"><Argument Name=\"Item\">[Forms]![Estagiario tela inicial]![FrequenciaLista"
        "].[Form]![Texto172]</Argument><Argument Name=\"Expression\">[Forms]![Estagiario "
        "tela inicial]![Text"
End
Begin
    Comment ="_AXL:o445]</Argument></Action></Statements></UserInterfaceMacro>"
End

```


## ARQUIVO: 30_Macro_Definir Memo.txt

```
Version =196611
ColumnsShown =0
Begin
    Action ="SetValue"
    Argument ="[Forms]![Apenados1]![Documentos].[Form]![texto]"
    Argument ="[Forms]![Apenados1]![Documentos].[Form]![Texto34]"
End

```


## ARQUIVO: 30_Macro_Definir Oficio.txt

```
Version =196611
ColumnsShown =0
Begin
    Action ="SetValue"
    Argument ="[Forms]![Apenados1]![Documentos].[Form]![texto]"
    Argument ="[Forms]![Apenados1]![Documentos].[Form]![Texto40]"
End

```


## ARQUIVO: 30_Macro_Definir Oficio2.txt

```
Version =196611
ColumnsShown =0
Begin
    Action ="SetValue"
    Argument ="[Forms]![Apenados1]![Documentos].[Form]![texto]"
    Argument ="[Forms]![Apenados1]![Documentos].[Form]![Texto47]"
End
Begin
    Comment ="_AXL:<?xml version=\"1.0\" encoding=\"UTF-16\" standalone=\"no\"?>\015\012<UserI"
        "nterfaceMacro MinimumClientDesignVersion=\"14.0.0000.0000\" xmlns=\"http://schem"
        "as.microsoft.com/office/accessservices/2009/11/application\" xmlns:a=\"http://sc"
        "hemas.microsoft.com/office/acc"
End
Begin
    Comment ="_AXL:essservices/2009/11/forms\"><Statements><Action Name=\"SetValue\"><Argument"
        " Name=\"Item\">[Forms]![Apenados1]![Documentos].[Form]![texto]</Argument><Argume"
        "nt Name=\"Expression\">[Forms]![Apenados1]![Documentos].[Form]![Texto47]</Argume"
        "nt></Action></Statem"
End
Begin
    Comment ="_AXL:ents></UserInterfaceMacro>"
End

```


## ARQUIVO: 30_Macro_Definir texto.txt

```
Version =196611
ColumnsShown =0
Begin
    Action ="SetValue"
    Argument ="[Forms]![Apenados1]![Documentos].[Form]![texto]"
    Argument ="[Forms]![Apenados1]![Documentos].[Form]![Texto32]"
End

```


## ARQUIVO: 30_Macro_DefinirContratoNum.txt

```
Version =196611
ColumnsShown =0
Begin
    Action ="SetValue"
    Argument ="[Forms]![Estagiario tela inicial]![3]"
    Argument ="[Forms]![Estagiario tela inicial]![TutorDados].[Form]![Atividades3]"
End
Begin
    Action ="RefreshRecord"
End
Begin
    Comment ="_AXL:<?xml version=\"1.0\" encoding=\"UTF-16\" standalone=\"no\"?>\015\012<UserI"
        "nterfaceMacro MinimumClientDesignVersion=\"14.0.0000.0000\" xmlns=\"http://schem"
        "as.microsoft.com/office/accessservices/2009/11/application\" xmlns:a=\"http://sc"
        "hemas.microsoft.com/office/acc"
End
Begin
    Comment ="_AXL:essservices/2009/11/forms\"><Statements><Action Name=\"SetValue\"><Argument"
        " Name=\"Item\">[Forms]![Estagiario tela inicial]![3]</Argument><Argument Name=\""
        "Expression\">[Forms]![Estagiario tela inicial]![TutorDados].[Form]![Atividades3]"
        "</Argument></Action>"
End
Begin
    Comment ="_AXL:<Action Name=\"RefreshRecord\"/></Statements></UserInterfaceMacro>"
End

```


## ARQUIVO: 30_Macro_DefinirNumeroDocumento.txt

```
Version =196611
ColumnsShown =0
Begin
    Condition ="[Forms]![Dados Concursados]![Documentos].[Form]![Documento]=\"Convocação\" Or \""
        "Convocação CP\" Or \"Convocação CP - Temporária\" Or \"Convocação PS\" Or \"Conv"
        "ocação PSS\""
    Action ="RunMacro"
    Argument ="DefinirProcessoNoCandidato"
End
Begin
    Action ="SetValue"
    Argument ="[Forms]![Dados Concursados]![Documentos].[Form]![Numeração]"
    Argument ="[Forms]![Dados Concursados]![NumeroDocumento]"
End
Begin
    Action ="SetValue"
    Argument ="[Forms]![Dados Concursados]![Documentos].[Form]![Texto12]"
    Argument ="[Forms]![Dados Concursados]![Combinação167]"
End
Begin
    Action ="SetValue"
    Argument ="[Forms]![Dados Concursados]![Secretaria]"
    Argument ="[Forms]![Dados Concursados]![Combinação167]"
End
Begin
    Action ="SetValue"
    Argument ="[Forms]![Dados Concursados]![Documentos].[Form]![ProcessoSolicitação]"
    Argument ="[Forms]![Dados Concursados]![Combinação291]"
End
Begin
    Action ="RunMacro"
    Argument ="Atualizar"
End
Begin
    Comment ="_AXL:<?xml version=\"1.0\" encoding=\"UTF-16\" standalone=\"no\"?>\015\012<UserI"
        "nterfaceMacro MinimumClientDesignVersion=\"14.0.0000.0000\" xmlns=\"http://schem"
        "as.microsoft.com/office/accessservices/2009/11/application\" xmlns:a=\"http://sc"
        "hemas.microsoft.com/office/acc"
End
Begin
    Comment ="_AXL:essservices/2009/11/forms\"><Statements><ConditionalBlock><If><Condition>[F"
        "orms]![Dados Concursados]![Documentos].[Form]![Documento]=\"Convocação\" Or \"Co"
        "nvocação CP\" Or \"Convocação CP - Temporária\" Or \"Convocação PS\" Or \"Convoc"
        "ação PSS\"</Condition><S"
End
Begin
    Comment ="_AXL:tatements><Action Name=\"RunMacro\"><Argument Name=\"MacroName\">DefinirPro"
        "cessoNoCandidato</Argument></Action></Statements></If></ConditionalBlock><Action"
        " Name=\"SetValue\"><Argument Name=\"Item\">[Forms]![Dados Concursados]![Document"
        "os].[Form]![Numeração"
End
Begin
    Comment ="_AXL:]</Argument><Argument Name=\"Expression\">[Forms]![Dados Concursados]![Nume"
        "roDocumento]</Argument></Action><Action Name=\"SetValue\"><Argument Name=\"Item\""
        ">[Forms]![Dados Concursados]![Documentos].[Form]![Texto12]</Argument><Argument N"
        "ame=\"Expression\">["
End
Begin
    Comment ="_AXL:Forms]![Dados Concursados]![Combinação167]</Argument></Action><Action Name="
        "\"SetValue\"><Argument Name=\"Item\">[Forms]![Dados Concursados]![Secretaria]</A"
        "rgument><Argument Name=\"Expression\">[Forms]![Dados Concursados]![Combinação167"
        "]</Argument></Actio"
End
Begin
    Comment ="_AXL:n><Action Name=\"SetValue\"><Argument Name=\"Item\">[Forms]![Dados Concursa"
        "dos]![Documentos].[Form]![ProcessoSolicitação]</Argument><Argument Name=\"Expres"
        "sion\">[Forms]![Dados Concursados]![Combinação291]</Argument></Action><Action Na"
        "me=\"RunMacro\"><Argu"
End
Begin
    Comment ="_AXL:ment Name=\"MacroName\">Atualizar</Argument></Action></Statements></UserInt"
        "erfaceMacro>"
End

```


## ARQUIVO: 30_Macro_DefinirProcessoNoCandidato.txt

```
Version =196611
ColumnsShown =0
Begin
    Action ="SetValue"
    Argument ="[Forms]![Dados Concursados]![Texto327]"
    Argument ="[Forms]![Dados Concursados]![Combinação291]"
End
Begin
    Comment ="_AXL:<?xml version=\"1.0\" encoding=\"UTF-16\" standalone=\"no\"?>\015\012<UserI"
        "nterfaceMacro MinimumClientDesignVersion=\"14.0.0000.0000\" xmlns=\"http://schem"
        "as.microsoft.com/office/accessservices/2009/11/application\" xmlns:a=\"http://sc"
        "hemas.microsoft.com/office/acc"
End
Begin
    Comment ="_AXL:essservices/2009/11/forms\"><Statements><Action Name=\"SetValue\"><Argument"
        " Name=\"Item\">[Forms]![Dados Concursados]![Texto327]</Argument><Argument Name=\""
        "Expression\">[Forms]![Dados Concursados]![Combinação291]</Argument></Action></St"
        "atements></UserInte"
End
Begin
    Comment ="_AXL:rfaceMacro>"
End

```


## ARQUIVO: 30_Macro_DefinirSecretariaProcesso.txt

```
Version =196611
ColumnsShown =0
Begin
    Action ="SetValue"
    Argument ="[Forms]![Dados Concursados]![Secretaria]"
    Argument ="[Forms]![Dados Concursados]![Documentos].[Form]![Texto12]"
End
Begin
    Action ="SetValue"
    Argument ="[Forms]![Dados Concursados]![Documentos].[Form]![ProcessoSolicitação]"
    Argument ="[Forms]![Dados Concursados]![Documentos].[Form]![ProcessoSolicitação]"
End
Begin
    Comment ="_AXL:<?xml version=\"1.0\" encoding=\"UTF-16\" standalone=\"no\"?>\015\012<UserI"
        "nterfaceMacro MinimumClientDesignVersion=\"14.0.0000.0000\" xmlns=\"http://schem"
        "as.microsoft.com/office/accessservices/2009/11/application\" xmlns:a=\"http://sc"
        "hemas.microsoft.com/office/acc"
End
Begin
    Comment ="_AXL:essservices/2009/11/forms\"><Statements><Action Name=\"SetValue\"><Argument"
        " Name=\"Item\">[Forms]![Dados Concursados]![Secretaria]</Argument><Argument Name"
        "=\"Expression\">[Forms]![Dados Concursados]![Documentos].[Form]![Texto12]</Argum"
        "ent></Action><Action"
End
Begin
    Comment ="_AXL: Name=\"SetValue\"><Argument Name=\"Item\">[Forms]![Dados Concursados]![Doc"
        "umentos].[Form]![ProcessoSolicitação]</Argument><Argument Name=\"Expression\">[F"
        "orms]![Dados Concursados]![Documentos].[Form]![ProcessoSolicitação]</Argument></"
        "Action></Statements"
End
Begin
    Comment ="_AXL:></UserInterfaceMacro>"
End

```


## ARQUIVO: 30_Macro_DefinirTermo.txt

```
Version =196611
ColumnsShown =0
Begin
    Action ="SetValue"
    Argument ="[Forms]![Apenados1]![Documentos].[Form]![texto]"
    Argument ="[Forms]![Apenados1]![Documentos].[Form]![Texto72]"
End
Begin
    Comment ="_AXL:<?xml version=\"1.0\" encoding=\"UTF-16\" standalone=\"no\"?>\015\012<UserI"
        "nterfaceMacro MinimumClientDesignVersion=\"14.0.0000.0000\" xmlns=\"http://schem"
        "as.microsoft.com/office/accessservices/2009/11/application\" xmlns:a=\"http://sc"
        "hemas.microsoft.com/office/acc"
End
Begin
    Comment ="_AXL:essservices/2009/11/forms\"><Statements><Action Name=\"SetValue\"><Argument"
        " Name=\"Item\">[Forms]![Apenados1]![Documentos].[Form]![texto]</Argument><Argume"
        "nt Name=\"Expression\">[Forms]![Apenados1]![Documentos].[Form]![Texto72]</Argume"
        "nt></Action></Statem"
End
Begin
    Comment ="_AXL:ents></UserInterfaceMacro>"
End

```


## ARQUIVO: 30_Macro_DefinirTutorAtividades.txt

```
Version =196611
ColumnsShown =0
Begin
    Action ="SetValue"
    Argument ="[Forms]![Estagiario tela inicial]![TUTOR NOME]"
    Argument ="[Forms]![Estagiario tela inicial]![TutorDados].[Form]![Nome]"
End
Begin
    Action ="SetValue"
    Argument ="[Forms]![Estagiario tela inicial]![TUTOR FORMAÇÃO]"
    Argument ="[Forms]![Estagiario tela inicial]![TutorDados].[Form]![Formação]"
End
Begin
    Action ="SetValue"
    Argument ="[Forms]![Estagiario tela inicial]![TUTOR REGISTRO]"
    Argument ="[Forms]![Estagiario tela inicial]![TutorDados].[Form]![Registro]"
End
Begin
    Action ="SetValue"
    Argument ="[Forms]![Estagiario tela inicial]![TUTOR CELULAR]"
    Argument ="[Forms]![Estagiario tela inicial]![TutorDados].[Form]![Celular]"
End
Begin
    Action ="SetValue"
    Argument ="[Forms]![Estagiario tela inicial]![TUTOR CARGO]"
    Argument ="[Forms]![Estagiario tela inicial]![TutorDados].[Form]![Cargo]"
End
Begin
    Action ="SetValue"
    Argument ="[Forms]![Estagiario tela inicial]![TUTOR EMAIL]"
    Argument ="[Forms]![Estagiario tela inicial]![TutorDados].[Form]![Email]"
End
Begin
    Action ="SetValue"
    Argument ="[Forms]![Estagiario tela inicial]![1]"
    Argument ="[Forms]![Estagiario tela inicial]![TutorDados].[Form]![Atividades1]"
End
Begin
    Action ="SetValue"
    Argument ="[Forms]![Estagiario tela inicial]![2]"
    Argument ="[Forms]![Estagiario tela inicial]![TutorDados].[Form]![Atividades2]"
End
Begin
    Action ="SetValue"
    Argument ="[Forms]![Estagiario tela inicial]![3]"
    Argument ="[Forms]![Estagiario tela inicial]![TutorDados].[Form]![Atividades3]"
End
Begin
    Action ="RefreshRecord"
End
Begin
    Comment ="_AXL:<?xml version=\"1.0\" encoding=\"UTF-16\" standalone=\"no\"?>\015\012<UserI"
        "nterfaceMacro MinimumClientDesignVersion=\"14.0.0000.0000\" xmlns=\"http://schem"
        "as.microsoft.com/office/accessservices/2009/11/application\" xmlns:a=\"http://sc"
        "hemas.microsoft.com/office/acc"
End
Begin
    Comment ="_AXL:essservices/2009/11/forms\"><Statements><Action Name=\"SetValue\"><Argument"
        " Name=\"Item\">[Forms]![Estagiario tela inicial]![TUTOR NOME]</Argument><Argumen"
        "t Name=\"Expression\">[Forms]![Estagiario tela inicial]![TutorDados].[Form]![Nom"
        "e]</Argument></Actio"
End
Begin
    Comment ="_AXL:n><Action Name=\"SetValue\"><Argument Name=\"Item\">[Forms]![Estagiario tel"
        "a inicial]![TUTOR FORMAÇÃO]</Argument><Argument Name=\"Expression\">[Forms]![Est"
        "agiario tela inicial]![TutorDados].[Form]![Formação]</Argument></Action><Action "
        "Name=\"SetValue\"><Ar"
End
Begin
    Comment ="_AXL:gument Name=\"Item\">[Forms]![Estagiario tela inicial]![TUTOR REGISTRO]</Ar"
        "gument><Argument Name=\"Expression\">[Forms]![Estagiario tela inicial]![TutorDad"
        "os].[Form]![Registro]</Argument></Action><Action Name=\"SetValue\"><Argument Nam"
        "e=\"Item\">[Forms]![E"
End
Begin
    Comment ="_AXL:stagiario tela inicial]![TUTOR CELULAR]</Argument><Argument Name=\"Expressi"
        "on\">[Forms]![Estagiario tela inicial]![TutorDados].[Form]![Celular]</Argument><"
        "/Action><Action Name=\"SetValue\"><Argument Name=\"Item\">[Forms]![Estagiario te"
        "la inicial]![TUTOR "
End
Begin
    Comment ="_AXL:CARGO]</Argument><Argument Name=\"Expression\">[Forms]![Estagiario tela ini"
        "cial]![TutorDados].[Form]![Cargo]</Argument></Action><Action Name=\"SetValue\"><"
        "Argument Name=\"Item\">[Forms]![Estagiario tela inicial]![TUTOR EMAIL]</Argument"
        "><Argument Name=\"Ex"
End
Begin
    Comment ="_AXL:pression\">[Forms]![Estagiario tela inicial]![TutorDados].[Form]![Email]</A"
        "rgument></Action><Action Name=\"SetValue\"><Argument Name=\"Item\">[Forms]![Esta"
        "giario tela inicial]![1]</Argument><Argument Name=\"Expression\">[Forms]![Estagi"
        "ario tela inicial]!["
End
Begin
    Comment ="_AXL:TutorDados].[Form]![Atividades1]</Argument></Action><Action Name=\"SetValue"
        "\"><Argument Name=\"Item\">[Forms]![Estagiario tela inicial]![2]</Argument><Argu"
        "ment Name=\"Expression\">[Forms]![Estagiario tela inicial]![TutorDados].[Form]!["
        "Atividades2]</Argum"
End
Begin
    Comment ="_AXL:ent></Action><Action Name=\"SetValue\"><Argument Name=\"Item\">[Forms]![Est"
        "agiario tela inicial]![3]</Argument><Argument Name=\"Expression\">[Forms]![Estag"
        "iario tela inicial]![TutorDados].[Form]![Atividades3]</Argument></Action><Action"
        " Name=\"RefreshRecor"
End
Begin
    Comment ="_AXL:d\"/></Statements></UserInterfaceMacro>"
End

```


## ARQUIVO: 30_Macro_Denir Ultimo Mês Digitado.txt

```
Version =196611
ColumnsShown =0
Begin
    Action ="SetValue"
    Argument ="[Forms]![Apenados1]![FrequenciaLista].[Form]![Texto159]"
    Argument ="[Forms]![Apenados1]![FrequenciaEntrada].[Form]![mês]"
End
Begin
    Action ="SetValue"
    Argument ="[Forms]![Apenados1]![FrequenciaLista].[Form]![Texto161]"
    Argument ="[Forms]![Apenados1]![FrequenciaEntrada].[Form]![ano]"
End
Begin
    Comment ="_AXL:<?xml version=\"1.0\" encoding=\"UTF-16\" standalone=\"no\"?>\015\012<UserI"
        "nterfaceMacro MinimumClientDesignVersion=\"14.0.0000.0000\" xmlns=\"http://schem"
        "as.microsoft.com/office/accessservices/2009/11/application\" xmlns:a=\"http://sc"
        "hemas.microsoft.com/office/acc"
End
Begin
    Comment ="_AXL:essservices/2009/11/forms\"><Statements><Action Name=\"SetValue\"><Argument"
        " Name=\"Item\">[Forms]![Apenados1]![FrequenciaLista].[Form]![Texto159]</Argument"
        "><Argument Name=\"Expression\">[Forms]![Apenados1]![FrequenciaEntrada].[Form]![m"
        "ês]</Argument></Acti"
End
Begin
    Comment ="_AXL:on><Action Name=\"SetValue\"><Argument Name=\"Item\">[Forms]![Apenados1]![F"
        "requenciaLista].[Form]![Texto161]</Argument><Argument Name=\"Expression\">[Forms"
        "]![Apenados1]![FrequenciaEntrada].[Form]![ano]</Argument></Action></Statements><"
        "/UserInterfaceMacro"
End
Begin
    Comment ="_AXL:>"
End

```


## ARQUIVO: 30_Macro_FaltaCPF.txt

```
Version =196611
ColumnsShown =0
Begin
    Action ="RunCommand"
    Argument ="18"
End

```


## ARQUIVO: 30_Macro_Fechar1.txt

```
Version =196611
ColumnsShown =0
Begin
    Action ="Close"
    Argument ="2"
    Argument ="Apenados1"
    Argument ="2"
End

```


## ARQUIVO: 30_Macro_RemoverFiltro.txt

```
Version =196611
ColumnsShown =0
Begin
    Action ="RunCommand"
    Argument ="144"
End

```


## ARQUIVO: 30_Macro_sair.txt

```
Version =196611
ColumnsShown =8
Begin
    Action ="Quit"
    Argument ="1"
End

```


## ARQUIVO: 30_Macro_sair1.txt

```
Version =196611
ColumnsShown =8
Begin
    Action ="Quit"
    Argument ="1"
End

```


## ARQUIVO: 40_Modulo_CalcularFuturoSaldo.txt

```
Option Compare Database

Private Sub Form_Load()
    ' Este evento é acionado quando o formulário é carregado

    ' Chama a função para calcular e exibir o saldo futuro
    CalcularFuturoSaldo
End Sub

Private Sub Form_Current()
    ' Este evento é acionado sempre que um novo registro é exibido no formulário

    ' Chama a função para calcular e exibir o saldo futuro
    CalcularFuturoSaldo
End Sub

Private Sub CalcularFuturoSaldo()

    ' Esta função calcula o saldo futuro com base nos registros correspondentes na consulta

    Dim CargoSolicitado As Variant ' Use Variant para acomodar valores nulos
    Dim somaQuantidade As Double
    Dim strSQL As String

    ' *** Correção: Verifica se o controle CargoSolicitado existe ***
    ' If Not IsNull(Me.CargoSolicitado) Then
    '    CargoSolicitado = Me.CargoSolicitado.Value
   ' Else
        MsgBox "O controle 'CargoSolicitado' não foi encontrado no formulário.", vbExclamation
        Exit Sub ' Sai da função se o controle não existir
   ' End If

    ' Define a consulta SQL para obter a soma da "QuantidadeSolicitada" para o "CargoSolicitado" atual
    strSQL = "SELECT Sum(QuantidadeSolicitada) AS SomaQuantidade FROM DetalhesPedidosConsulta WHERE CargoSolicitado = '" & Replace(CargoSolicitado, "'", "''") & "'"

    ' Executa a consulta SQL e armazena o resultado na variável "somaQuantidade"
    On Error Resume Next
    somaQuantidade = Nz(DLookup("SomaQuantidade", "DetalhesPedidosConsulta", "CargoSolicitado = '" & Replace(CargoSolicitado, "'", "''") & "'"), 0)
    On Error GoTo 0

    ' Exibe o resultado na textbox "FutSaldo" do formulário
   ' Me.FutSaldo.Value = somaQuantidade

End Sub
```


## ARQUIVO: 40_Modulo_FeriadosBrasileiros.txt

```
Option Compare Database
Option Explicit

Enum NomeEstado
Acre = 1
Alagoas = 2
Amapá = 3
Amazonas = 4
Bahía = 5
Ceará = 6
DistritoFederal = 7
EspíritoSanto = 8
Goiás = 9
Maranhão = 10
MatoGrosso = 11
MatoGrossoDoSul = 12
MinasGerais = 13
Pará = 14
Paraíba = 15
Paraná = 16
Pernambuco = 17
Piauí = 18
RioDeJaneiro = 19
RioGrandeDoNorte = 20
RioGrandeDoSul = 21
Rondônia = 22
Roraima = 23
SantaCatarina = 24
SãoPaulo = 25
Sergipe = 26
Tocantins = 27
End Enum

Function PascoaB(intAno As Integer) As Date
Dim X As Byte, Y As Byte
Dim a As Byte, B As Byte, c As Byte, D As Byte, e As Byte

If intAno > 1581 And intAno < 1600 Then X = 22: Y = 2
If intAno > 1599 And intAno < 1700 Then X = 22: Y = 2
If intAno > 1699 And intAno < 1800 Then X = 23: Y = 3
If intAno > 1799 And intAno < 1900 Then X = 23: Y = 4
If intAno > 1899 And intAno < 2000 Then X = 24: Y = 5
If intAno > 1999 And intAno < 2100 Then X = 24: Y = 5
If intAno > 2099 And intAno < 2200 Then X = 24: Y = 6
If intAno > 2199 And intAno < 2300 Then X = 25: Y = 7

a = intAno Mod 19
B = intAno Mod 4
c = intAno Mod 7
D = ((19 * a) + X) Mod 30
e = ((2 * B) + (4 * c) + (6 * D) + Y) Mod 7
If (D + e) < 10 Then
PascoaB = DateSerial(intAno, 3, D + e + 22)
Else
PascoaB = DateSerial(intAno, 4, D + e - 9)
End If
If PascoaB = DateSerial(intAno, 4, 26) Then PascoaB = DateAdd("d", -7, PascoaB)
If PascoaB = DateSerial(intAno, 4, 25) And D = 28 And a > 10 Then PascoaB = DateAdd("d", -7, PascoaB)
End Function

Function FeriadoBrasileiro(dtData As Date, Optional strNomeEstado As NomeEstado) As Boolean
'criada por Alexandre Neves
'www.esnips.com\web\AlexandreNeves
FeriadoBrasileiro = False
Select Case Format(dtData, "dd-mm")
Case "01=01"
FeriadoBrasileiro = True
Case "21-04"
FeriadoBrasileiro = True
Case "01-05"
FeriadoBrasileiro = True
Case "07-09"
FeriadoBrasileiro = True
Case "12-10"
FeriadoBrasileiro = True
Case "02-11"
FeriadoBrasileiro = True
Case "15-11"
FeriadoBrasileiro = True
Case "25-12"
FeriadoBrasileiro = True
End Select

If dtData = DateAdd("d", -47, PascoaB(Year(dtData))) Then FeriadoBrasileiro = True
If dtData = DateAdd("d", -2, PascoaB(Year(dtData))) Then FeriadoBrasileiro = True
If dtData = PascoaB(Year(dtData)) Then FeriadoBrasileiro = True
If dtData = DateAdd("d", 49, PascoaB(Year(dtData))) Then FeriadoBrasileiro = True
If dtData = DateAdd("d", 56, PascoaB(Year(dtData))) Then FeriadoBrasileiro = True
If dtData = DateAdd("d", 60, PascoaB(Year(dtData))) Then FeriadoBrasileiro = True

If Not IsMissing(strNomeEstado) Then
Select Case strNomeEstado
Case Acre
If Format(dtData, "dd-mm") = "15-06" Then FeriadoBrasileiro = True
If Format(dtData, "dd-mm") = "06-08" Then FeriadoBrasileiro = True
If Format(dtData, "dd-mm") = "05-09" Then FeriadoBrasileiro = True
If Format(dtData, "dd-mm") = "17-11" Then FeriadoBrasileiro = True
Case Alagoas
If Format(dtData, "dd-mm") = "24-06" Then FeriadoBrasileiro = True
If Format(dtData, "dd-mm") = "29-06" Then FeriadoBrasileiro = True
If Format(dtData, "dd-mm") = "16-09" Then FeriadoBrasileiro = True
If Format(dtData, "dd-mm") = "20-11" Then FeriadoBrasileiro = True
Case Amapá
If Format(dtData, "dd-mm") = "19-03" Then FeriadoBrasileiro = True
If Format(dtData, "dd-mm") = "05-10" Then FeriadoBrasileiro = True
If Format(dtData, "dd-mm") = "20-11" Then FeriadoBrasileiro = True
Case Amazonas
If Format(dtData, "dd-mm") = "05-09" Then FeriadoBrasileiro = True
If Format(dtData, "dd-mm") = "20-11" Then FeriadoBrasileiro = True
If Format(dtData, "dd-mm") = "08-12" Then FeriadoBrasileiro = True
Case Bahía
If Format(dtData, "dd-mm") = "28-06" Then FeriadoBrasileiro = True
If Format(dtData, "dd-mm") = "02-07" Then FeriadoBrasileiro = True
If Format(dtData, "dd-mm") = "20-11" Then FeriadoBrasileiro = True
Case DistritoFederal
If Format(dtData, "dd-mm") = "21-04" Then FeriadoBrasileiro = True
Case EspíritoSanto
If Format(dtData, "dd-mm") = "23-05" Then FeriadoBrasileiro = True
If Format(dtData, "dd-mm") = "28-10" Then FeriadoBrasileiro = True
Case Goiás
If Format(dtData, "dd-mm") = "26-07" Then FeriadoBrasileiro = True
If Format(dtData, "dd-mm") = "28-10" Then FeriadoBrasileiro = True
Case Maranhão
If Format(dtData, "dd-mm") = "28-07" Then FeriadoBrasileiro = True
If Format(dtData, "dd-mm") = "28-12" Then FeriadoBrasileiro = True
Case MatoGrosso
If Format(dtData, "dd-mm") = "20-11" Then FeriadoBrasileiro = True
Case MatoGrossoDoSul
If Format(dtData, "dd-mm") = "11-10" Then FeriadoBrasileiro = True
Case Pará
If Format(dtData, "dd-mm") = "15-08" Then FeriadoBrasileiro = True
If Format(dtData, "dd-mm") = "08-12" Then FeriadoBrasileiro = True
Case Paraíba
If Format(dtData, "dd-mm") = "05-08" Then FeriadoBrasileiro = True
Case Paraná
If Format(dtData, "dd-mm") = "08-09" Then FeriadoBrasileiro = True
Case Pernambuco
If Format(dtData, "dd-mm") = "06-03" Then FeriadoBrasileiro = True
If Format(dtData, "dd-mm") = "24-06" Then FeriadoBrasileiro = True
Case Piauí
If Format(dtData, "dd-mm") = "13-03" Then FeriadoBrasileiro = True
If Format(dtData, "dd-mm") = "19-10" Then FeriadoBrasileiro = True
Case RioDeJaneiro
If Format(dtData, "dd-mm") = "21-01" Then FeriadoBrasileiro = True
If Format(dtData, "dd-mm") = "23-04" Then FeriadoBrasileiro = True
If Format(dtData, "dd-mm") = "18-10" Then FeriadoBrasileiro = True
If Format(dtData, "dd-mm") = "28-10" Then FeriadoBrasileiro = True
If Format(dtData, "dd-mm") = "20-11" Then FeriadoBrasileiro = True
Case RioGrandeDoNorte
If Format(dtData, "dd-mm") = "29-06" Then FeriadoBrasileiro = True
If Format(dtData, "dd-mm") = "03-10" Then FeriadoBrasileiro = True
Case RioGrandeDoSul
If Format(dtData, "dd-mm") = "20-09" Then FeriadoBrasileiro = True
Case Rondônia
If Format(dtData, "dd-mm") = "04-01" Then FeriadoBrasileiro = True
Case Roraima
If Format(dtData, "dd-mm") = "05-10" Then FeriadoBrasileiro = True
Case SantaCatarina
If Format(dtData, "dd-mm") = "11-08" Then FeriadoBrasileiro = True
Case SãoPaulo
If Format(dtData, "dd-mm") = "09-07" Then FeriadoBrasileiro = True
If Format(dtData, "dd-mm") = "20-11" Then FeriadoBrasileiro = True
Case Sergipe
If Format(dtData, "dd-mm") = "08-07" Then FeriadoBrasileiro = True
Case Tocantins
If Format(dtData, "dd-mm") = "05-10" Then FeriadoBrasileiro = True
End Select
End If
End Function
```


## ARQUIVO: 40_Modulo_Função Foto.txt

```
Option Compare Database

Function AtualizarFoto(Coluna As String)
    Dim rs As Recordset
    Set rs = CurrentDb.OpenRecordset("BaseConcurso")
    rs.MoveFirst
    Do While Not rs.EOF
        rs.Edit
        rs(Coluna) = CurrentProject.Path & "\Fotos\" & Dir(rs(Coluna))
        rs.Update
        rs.MoveNext
    Loop
    rs.Close
    Set rs = Nothing
End Function
```


## ARQUIVO: 40_Modulo_Macro convertida- Abrir menu.txt

```
Option Compare Database

'------------------------------------------------------------
' Abrir_menu
'
'------------------------------------------------------------
Function Abrir_menu()
On Error GoTo Abrir_menu_Err

    DoCmd.OpenForm "Menu", acNormal, "", "", , acNormal
    DoCmd.Close acForm, "Senha"


Abrir_menu_Exit:
    Exit Function

Abrir_menu_Err:
    MsgBox Error$
    Resume Abrir_menu_Exit

End Function
```


## ARQUIVO: 40_Modulo_Macro convertida- Fechar1.txt

```
Option Compare Database

'------------------------------------------------------------
' Fechar1
'
'------------------------------------------------------------
Function Fechar1()
On Error GoTo Fechar1_Err

    DoCmd.Close acForm, "Apenados1"


Fechar1_Exit:
    Exit Function

Fechar1_Err:
    MsgBox Error$
    Resume Fechar1_Exit

End Function
```


## ARQUIVO: 40_Modulo_Módulo1 teste.txt

```
Option Compare Database
```


## ARQUIVO: 40_Modulo_modValida.txt

```
Option Compare Database
Option Explicit

'******************************************
'Rotinas para cálculo de dígito verificador
'e validação de CNPJ e CPF
'Autor: Luiz Cláudio C. V. Rocha
'******************************************

Public Function fDigCNPJ(cnpj As String) As String
'Calcula os dígitos verificadores do CNPJ
Dim i As Integer
Dim intFator As Integer
Dim intTotal As Integer
Dim intResto

'Verifica se tem 12 ou 14 dígitos
If Not (Len(cnpj) = 12 Or Len(cnpj) = 14) Then
    Exit Function
Else
    'Verifica se é numérico
    If Not IsNumeric(cnpj) Then
        Exit Function
    Else
        'Trunca o CNPJ em 12 caracteres
        cnpj = Left$(cnpj, 12)
    End If
End If

Inicio:
'Percorre as colunas (de trás para frente),
'multiplicando por seus respectivos fatores
intFator = 2
intTotal = 0
For i = Len(cnpj) To 1 Step -1
    If intFator > 9 Then intFator = 2
    intTotal = intTotal + ((CInt(Mid(cnpj, i, 1)) * intFator))
    intFator = intFator + 1
Next i

'Obtém o resto da divisão por 11
i = intTotal Mod 11
'Subtrai 11 do resto
i = 11 - i
'O dígito verificador é i
If i = 10 Or i = 11 Then i = 0
'Concatena ao CNPJ
cnpj = cnpj & CStr(i)

If Len(cnpj) = 13 Then
    'Calcula o segundo dígito
    GoTo Inicio
End If

'Retorna os dígitos verificadores
fDigCNPJ = Right$(cnpj, 2)
End Function

Public Function fDigCPF(CPF As String) As String
'Calcula os dígitos verificadores do CPF
Dim i As Integer
Dim intFator As Integer
Dim intTotal As Integer
Dim intResto

'Verifica se tem 9 ou 11 dígitos
If Not (Len(CPF) = 9 Or Len(CPF) = 11) Then
    Exit Function
Else
    'Verifica se é numérico
    If Not IsNumeric(CPF) Then
        Exit Function
    Else
        'Trunca o CPF em 9 caracteres
        CPF = Left$(CPF, 9)
    End If
End If

Inicio:
'Percorre as colunas (de trás para frente),
'multiplicando por seus respectivos fatores
intFator = 2
intTotal = 0
For i = Len(CPF) To 1 Step -1
    intTotal = intTotal + ((CInt(Mid(CPF, i, 1)) * intFator))
    intFator = intFator + 1
Next i

'Obtém o resto da divisão por 11
i = intTotal Mod 11
'Subtrai 11 do resto
i = 11 - i
'O dígito verificador é i
If i = 10 Or i = 11 Then i = 0
'Concatena ao CPF
CPF = CPF & CStr(i)

If Len(CPF) = 10 Then
    'Calcula o segundo dígito
    GoTo Inicio
End If

'Retorna os dígitos verificadores
fDigCPF = Right$(CPF, 2)
End Function

Public Function fCNPJ(cnpj As String) As Boolean
'Verifica se o CNPJ é válido
Dim strChar As String

'Verifica se tem 14 caracteres
If Not Len(cnpj) = 14 Then
    fCNPJ = False
    Exit Function
End If

'Verifica se o dígito verificador confere
strChar = Mid$(cnpj, 13, 2)
If fDigCNPJ(cnpj) = strChar Then
    fCNPJ = True
Else
    fCNPJ = False
End If
End Function

Public Function fCPF(CPF As String) As Boolean
'Verifica se o CPF é válido
Dim strChar As String

'Verifica se tem 11 caracteres
If Not Len(CPF) = 11 Then
    fCPF = False
    Exit Function
End If

'Verifica se o dígito verificador confere
strChar = Mid$(CPF, 10, 2)
If fDigCPF(CPF) = strChar Then
    fCPF = True
Else
    fCPF = False
End If
End Function
```
