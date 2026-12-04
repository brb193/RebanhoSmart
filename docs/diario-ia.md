# Diário de Uso de IA — RebanhoSmart

Este documento registra o uso de ferramentas de IA durante a elaboração dos artefatos e da implementação do RebanhoSmart.

A IA foi utilizada como apoio para organização, revisão, comparação de alternativas e geração inicial de textos. As decisões finais foram revisadas e assumidas pelo grupo.

---

## Sessão 1 — Definição do problema e escopo

**Objetivo:** estruturar o problema do produto e delimitar o escopo inicial.

**Uso da IA:**
- auxílio na formulação do problema;
- organização do público-alvo;
- levantamento de funcionalidades centrais;
- separação entre escopo v1 e não-escopo.

**Resultado aproveitado:**
- definição do RebanhoSmart como aplicativo para acompanhamento de animais, manejos, pesagens, alertas e consultas sobre os dados do rebanho;
- definição do escopo v1;
- definição explícita do não-escopo.

**Revisão humana:**
Removemos funcionalidades que ampliavam demais o domínio, mantendo somente o que estava coerente com a proposta da disciplina.

---

## Sessão 2 — Requisitos funcionais e não funcionais

**Objetivo:** transformar o escopo em requisitos rastreáveis.

**Uso da IA:**
- apoio na escrita dos RFs;
- organização dos critérios de aceite;
- criação dos cenários de erro;
- transformação de requisitos não funcionais vagos em critérios mensuráveis.

**Resultado aproveitado:**
- RF-01 a RF-15, conforme o PRD atual: autenticação, cadastro e consulta de animais, pesagens, manejos individuais e coletivos, alertas, Consulta Inteligente e contingência da IA;
- RNF-01 a RNF-04: capacidade e desempenho, operação offline, concorrência otimista e ergonomia/acessibilidade;
- cenários de autenticação, CRUD, manejo coletivo, offline, IA indisponível e concorrência.

**Revisão humana:**
Os requisitos foram ajustados para manter coerência com o escopo do projeto e evitar funcionalidades não previstas.

---

## Sessão 3 — Funcionalidade de IA do produto

**Objetivo:** definir uma funcionalidade de IA útil e alinhada ao domínio.

**Uso da IA:**
- comparação de possibilidades de uso de LLM;
- refinamento da proposta de consulta em linguagem natural;
- definição de comportamento em caso de indisponibilidade.

**Resultado aproveitado:**
- Consulta Inteligente em linguagem natural sobre os dados persistidos do rebanho;
- exemplos de perguntas como vacinação atrasada, parto próximo, ganho de peso e manejos pendentes;
- definição de que a IA não cria nem inventa dados.

**Revisão humana:**
O grupo decidiu manter a IA somente como ferramenta de consulta, sem ações automáticas de escrita ou alteração de registros.

---

## Sessão 4 — Protótipo de telas

**Objetivo:** gerar uma primeira proposta visual para o aplicativo.

**Ferramenta utilizada:** Google Stitch.

**Uso da IA:**
- geração inicial das telas;
- criação de uma primeira proposta de fluxo;
- apoio na definição visual de estados como vazio, offline e permissão negada.

**Problemas encontrados:**
A primeira geração adicionou funcionalidades fora do escopo, como RFID, Bluetooth, SISBOV, GTA, lotes, piquetes e outras funções não previstas.

**Ação tomada:**
Foram criados prompts de correção com o PRD como fonte única de verdade.

**Resultado aproveitado:**
- Dashboard;
- Lista de Animais;
- Estado Vazio;
- Cadastro de Animal;
- Detalhes do Animal;
- Registrar Manejo;
- Seleção de Animais;
- Confirmar Manejo;
- Tela de Sucesso;
- Consulta Inteligente.

**Revisão humana:**
As telas foram revisadas manualmente antes da exportação para o Figma.

---

## Sessão 5 — Protótipo navegável

**Objetivo:** preparar o fluxo principal para ligação manual no Figma.

**Uso da IA:**
- auxílio na organização do fluxo;
- identificação das telas que deveriam permanecer no caminho principal;
- apoio na criação do arquivo `docs/prototipo.md`.

**Fluxo principal definido:**

`Login / Cadastro → Lista de Animais → Detalhes do Animal → Registrar Manejo → Confirmar Manejo → Sucesso`

Também foi mantido o fluxo de primeiro uso com estado vazio:

`Lista de Animais — Estado Vazio → Cadastrar primeiro animal → Cadastro de Animal`

**Revisão humana:**
As ligações no Figma são feitas manualmente pelo grupo. O teste final deve ser realizado com um colega de outro grupo sem explicação verbal.

---

## Sessão 6 — ADR-01: Navegação

**Objetivo:** documentar a decisão de navegação.

**Uso da IA:**
- comparação entre Stack, Tabs e Tabs + Stack;
- organização do ADR.

**Decisão do grupo:**
**Tabs + Stack**

**Motivo resumido:**
Tabs para áreas principais e Stack para fluxos lineares de cadastro, detalhes, edição e manejo.

---

## Sessão 7 — ADR-02: Modelagem de Dados

**Objetivo:** comparar formas de modelar manejos coletivos. O planejamento inicial avaliou alternativas no Firestore; essa escolha foi posteriormente revista quando o grupo definiu o backend Supabase/PostgreSQL.

**Alternativas analisadas com apoio da IA:**
1. animais embutidos no documento de Manejo;
2. participantes em subcoleção;
3. `Manejo` e `ManejoAnimal` em coleções separadas.

**Decisão inicial:**
`Manejo` e `ManejoAnimal` em coleções separadas no modelo Firestore planejado.

**Motivo resumido:**
Permite manter um único manejo coletivo, situação individual por animal e consultas por manejo ou por animal.

**Consequência aceita:**
Mais documentos e necessidade de combinar dados de diferentes coleções.

**Revisão para a implementação final:**
Na integração do backend, o grupo adotou Supabase/PostgreSQL. O manejo coletivo é representado por uma linha em `handlings` e seus participantes por linhas relacionadas em `handling_animals`. Essa revisão está registrada no [ADR-02](adr/ADR-02-modelagem-dados.md); Firestore não é utilizado pelo aplicativo.

---

## Sessão 8 — ADR-03: Gerenciamento de Estado

**Objetivo:** escolher a estratégia de gerenciamento de estado.

**Alternativas analisadas com apoio da IA:**
- Context API;
- Zustand;
- Redux Toolkit.

**Decisão do grupo:**
**Context API**

**Motivo resumido:**
Atende ao tamanho atual do projeto sem adicionar uma biblioteca externa específica para gerenciamento de estado.

**Consequência aceita:**
Será necessário evitar contextos muito grandes e manter estados locais dentro das telas quando não precisarem ser compartilhados.

---

## Sessão 9 — Implementação das telas e persistência local

**Objetivo:** transformar as telas demonstrativas em fluxos navegáveis e manter os registros no aparelho para a etapa de codificação.

**Uso da IA:**
- integração de AsyncStorage com os dados de animais, perfis, históricos, pesagens, manejos e alertas;
- ligação das ações de cadastro, edição, exclusão e resolução de alerta à persistência local;
- revisão da exibição dos dados compartilhados no dashboard, lista e perfil;
- depuração de erros de tipagem e validação da exportação Android do Expo.

**Resultado aproveitado:**
- módulo de armazenamento local com inicialização demonstrativa única e chave versionada;
- atualizações da interface após operações de gravação;
- tratamento explícito de falhas de leitura e gravação.

**Revisão humana:**
O grupo testou os fluxos no aplicativo e reportou problemas de uso e apresentação para correção. A autenticação e os serviços remotos permaneceram fora do escopo desta etapa.

---

## Sessão 10 — Ajustes de navegação, estados e interface

**Objetivo:** corrigir inconsistências observadas durante o uso das telas.

**Uso da IA:**
- padronização da navegação inferior e sincronização dos contadores de alertas;
- ajuste do espaço de conteúdo para não conflitar com a barra de status do Android;
- separação do estado vazio real da lista do estado de busca sem resultados;
- conexão de estados de carregamento, vazio e erro das listagens à leitura do armazenamento;
- checagem de tipos e exportação Android após as alterações.

**Resultado aproveitado:**
- barra inferior compartilhada entre as telas principais;
- contagens derivadas dos alertas persistidos;
- mensagem compacta para buscas sem correspondência e estados de carregamento/erro com nova tentativa.

**Revisão humana:**
O usuário apontou os conflitos visuais e confirmou que os testes da sessão 2 passaram. A validação do layout em diferentes aparelhos deve continuar sendo feita no dispositivo/emulador.

---

## Sessão 11 — Revisão de arquitetura e execução limpa

**Objetivo:** alinhar instruções de execução e decisões arquiteturais à implementação entregue.

**Uso da IA:**
- atualização do README com pré-requisitos e comandos de instalação e inicialização;
- validação de `npm ci`, TypeScript e exportação Android em uma cópia temporária limpa;
- revisão dos ADRs de navegação, modelagem de dados e gerenciamento de estado, registrando diferenças entre arquitetura planejada e implementação atual.

**Resultado aproveitado:**
- instruções para executar o projeto a partir de clone limpo;
- documentação de que Tabs + Stack e Context API eram decisões-alvo, enquanto a implementação daquela etapa usava navegação por estado/callbacks, estado React no `App` e persistência local AsyncStorage. A escolha de Firestore ainda era apenas uma hipótese de backend e foi substituída pela implementação Supabase/PostgreSQL descrita na sessão 12.

**Revisão humana:**
O usuário confirmou a conclusão dos testes das listagens e conduziu a priorização das entregas. O grupo deve revisar o conteúdo final dos ADRs e do diário antes da submissão.

---

## Sessão 12 — Backend Supabase e autenticação

**Objetivo:** conectar o aplicativo a uma base remota e proteger o acesso aos dados de cada usuário.

**Uso da IA:**
- apoio na integração do Supabase Auth com cadastro e login por e-mail;
- organização do esquema relacional para perfis, animais, pesagens, manejos e participantes;
- revisão da configuração por variáveis de ambiente e das políticas de Row Level Security (RLS);
- depuração de erros de integração e documentação dos passos de configuração.

**Resultado aproveitado:**
- autenticação remota e acesso privado às telas do aplicativo;
- persistência em PostgreSQL com políticas que restringem os registros ao usuário autenticado;
- documentação da URL e chave pública do Supabase, migrations e secrets da Edge Function sem registrar segredos no repositório.

**Revisão humana:**
O grupo configurou o projeto Supabase, aplicou as migrations e testou o cadastro e o acesso com conta autenticada. As credenciais privadas permaneceram fora do aplicativo e do repositório.

---

## Sessão 13 — Consulta Inteligente integrada

**Objetivo:** responder perguntas em linguagem natural usando os registros do rebanho sem permitir que a IA altere dados.

**Uso da IA:**
- implementação da classificação de perguntas pela Edge Function com Gemini;
- consulta dos registros usando a sessão do usuário e as políticas RLS;
- criação de respostas de contingência para falhas do serviço ou solicitações que não possam ser interpretadas;
- validação da integração e esclarecimento dos limites das perguntas suportadas.

**Resultado aproveitado:**
- consultas para manejos atrasados, partos próximos, pendências da semana e maior ganho de peso;
- resposta derivada dos registros do usuário, sem enviar o conteúdo do rebanho ao modelo;
- mensagem de indisponibilidade que mantém as demais áreas do app utilizáveis.

**Revisão humana:**
O usuário testou a Consulta Inteligente e identificou que uma pergunta sobre a quantidade total de animais não era respondida. O grupo manteve a funcionalidade consultiva delimitada às intenções implementadas, sem apresentar a IA como capaz de responder qualquer pergunta.

---

## Sessão 14 — Operação offline e sincronização

**Objetivo:** manter as operações principais disponíveis depois que os dados forem carregados, mesmo sem conexão.

**Uso da IA:**
- análise do fluxo de cache por conta, projeção local e fila de sincronização;
- implementação e revisão de gravações locais para animais, pesagens e manejos;
- criação de uma migration para tornar repetível a criação de manejos durante a sincronização;
- investigação de falha observada no modo avião e ajuste para consultar o estado de conectividade mais recente antes de enfileirar operações.

**Resultado aproveitado:**
- cache remoto isolado por usuário e fila persistida de operações;
- estados de sincronização apresentados ao usuário;
- envio automático ao restabelecer a conexão, com identificadores estáveis para evitar duplicações.

**Revisão humana:**
O usuário aplicou a migration e testou a criação offline de um animal e a sincronização ao reconectar. Após corrigir a condição de conectividade observada no teste, confirmou que o fluxo funcionou.

---

## Sessão 15 — Concorrência otimista

**Objetivo:** impedir que uma sessão desatualizada sobrescreva silenciosamente alterações mais recentes.

**Uso da IA:**
- análise dos pontos de gravação de animais e conclusão de manejos;
- implementação de controle de versão e tratamento explícito de conflitos;
- criação da migration de concorrência e documentação do teste com duas sessões;
- validação de tipos e exportação Android.

**Resultado aproveitado:**
- uma gravação baseada em versão antiga é rejeitada;
- o aplicativo informa o conflito e permite atualizar os dados antes de uma nova tentativa.

**Revisão humana:**
O usuário aplicou a migration, realizou o teste de concorrência e confirmou a validação da fase.

---

## Sessão 16 — Notificações do sistema

**Objetivo:** implementar notificações de sistema para os manejos próximos e atrasados, conforme o RF-13 do PRD.

**Uso da IA:**
- análise do requisito e do fluxo existente de alertas;
- identificação de que a permissão de notificações ainda era apenas um aviso visual e que não havia integração com notificações do sistema;
- esclarecimento da frequência desejada com o usuário antes da implementação;
- integração do `expo-notifications`, agendamento local, solicitação e tratamento da permissão, cancelamento de lembretes concluídos e abertura do manejo correspondente ao tocar na notificação;
- verificação com TypeScript, exportação Android do Expo e `git diff --check`.

**Decisão do usuário:**
Um aviso às 9h na data prevista de cada manejo pendente. Para manejos já atrasados, um aviso imediato único, sem repetição diária.

**Resultado aproveitado:**
- notificações locais, sem dependência de serviço remoto ou nova migration do banco;
- lembretes associados à conta e ao identificador do manejo;
- manutenção dos alertas dentro do app quando a permissão do sistema não é concedida;
- navegação da notificação para o detalhe do manejo relacionado.

**Revisão humana:**
O usuário confirmou que a fase foi concluída após os testes no dispositivo. As verificações técnicas também passaram: TypeScript, exportação Android e verificação de formatação do diff.

---

## Sessão 17 — Alinhamento dos documentos com a implementação final

**Objetivo:** corrigir divergências entre a documentação arquitetural, o PRD vigente e o aplicativo entregue.

**Uso da IA:**
- revisão do ADR de modelagem com base no esquema e nas migrations Supabase;
- atualização do registro das alternativas iniciais de modelagem para distinguir o planejamento Firestore do backend efetivamente implantado;
- conferência das faixas de requisitos funcionais e não funcionais registradas no diário com o PRD atual.

**Resultado aproveitado:**
- ADR-02 atualizado para Supabase/PostgreSQL, incluindo tabelas, RLS, operações de manejo, sincronização offline e concorrência;
- ADR-03 atualizado para descrever a sessão Supabase persistida e o estado compartilhado atualmente mantido no `App`;
- diário corrigido para RF-01 a RF-15 e RNF-01 a RNF-04, com o histórico da decisão Firestore identificado como planejamento inicial já substituído.

**Revisão humana:**
O grupo confirmou que as migrations documentadas foram aplicadas no projeto Supabase. O conteúdo atualizado será revisado pelo grupo antes de publicar as alterações pendentes.

---

## Observações sobre uso responsável de IA

- Nenhuma resposta da IA foi considerada automaticamente correta.
- Sugestões fora do PRD foram removidas.
- O PRD foi utilizado como referência principal para validar as telas e requisitos.
- Decisões arquiteturais foram comparadas antes de serem registradas.
- O grupo continua responsável por compreender e explicar todos os artefatos produzidos.
