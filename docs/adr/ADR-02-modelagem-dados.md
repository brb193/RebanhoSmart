# ADR-02 — Modelagem de Dados

## Status

Aceita e implementada. O backend atual utiliza Supabase Auth e PostgreSQL, com o esquema criado pelas migrations em `supabase/migrations/`. O modelo Firestore descrito no planejamento inicial foi substituído antes da implementação do backend.

## Contexto

O RebanhoSmart precisa armazenar dados de usuários, animais, pesagens, manejos e participantes de manejos. O aplicativo também precisa:

- manter um manejo coletivo como uma única atividade, com situação individual por animal;
- consultar o histórico de manejos de cada animal;
- restringir os dados à conta autenticada;
- continuar permitindo operações principais após o primeiro carregamento, mesmo sem conexão;
- sincronizar alterações offline sem duplicar manejos;
- detectar alterações concorrentes e evitar sobrescrita silenciosa.

O produto utiliza Supabase Auth para autenticação e PostgreSQL no Supabase para persistência remota. O acesso às tabelas é feito com a sessão do usuário e protegido por Row Level Security (RLS). O aplicativo mantém cache e fila de sincronização local no aparelho para operações offline.

## Decisão

Adotar um modelo relacional normalizado no PostgreSQL do Supabase. Cada entidade tem uma tabela própria, e a relação muitos-para-muitos entre manejos e animais é representada por `handling_animals`.

### Estrutura implementada

| Tabela | Responsabilidade |
|---|---|
| `profiles` | Dados de perfil associados ao identificador do usuário do Supabase Auth. |
| `animals` | Cadastro dos animais, proprietário, categoria, situação, exclusão lógica e versão para concorrência. |
| `weighings` | Pesagens de um animal, com data e peso em quilogramas. |
| `handlings` | Dados gerais de uma atividade sanitária ou reprodutiva, incluindo escopo, data e versão. |
| `handling_animals` | Relação entre manejo e animal participante, com situação e data de realização individuais. |
| `alert_dismissals` | Registro de alertas dispensados pelo usuário. |

As tabelas de dados incluem `user_id`. Chaves estrangeiras compostas associam animais, pesagens, manejos e participantes ao mesmo proprietário. As tabelas têm RLS habilitado, com políticas que restringem leitura e gravação ao usuário autenticado (`auth.uid()`). As permissões para `anon` são revogadas.

Um manejo coletivo é armazenado como uma linha em `handlings` e uma linha em `handling_animals` para cada participante. A situação de cada animal pode, portanto, ser acompanhada sem criar uma atividade independente para cada participante.

### Operações e consistência

- As RPCs `create_handling_with_animals` e `create_handling_with_animals_idempotent` criam o manejo e seus participantes na mesma operação; a segunda recebe um identificador estável para permitir repetição segura durante a sincronização offline.
- A RPC `complete_handling_if_version_matches` conclui um manejo somente quando a versão esperada ainda corresponde à versão do banco.
- `animals` e `handlings` têm versão incrementada no banco. A conclusão de manejo usa a versão esperada por meio de `complete_handling_if_version_matches`; atualizações baseadas em versão antiga são rejeitadas.
- Animais são removidos logicamente, preservando o histórico relacionado.
- O aplicativo mantém cache e fila local de operações no AsyncStorage. Esse armazenamento é uma camada de continuidade offline, não a fonte remota definitiva.
- As fotos permanecem no aparelho; o projeto não configura bucket de Storage para elas.

O esquema, as políticas, as funções e os triggers estão definidos nas migrations `20261128115300_initial_schema.sql`, `20261128170000_handling_rpc.sql`, `20261129190000_offline_handling_idempotency.sql` e `20261129204900_optimistic_concurrency.sql`.

## Alternativas consideradas

### Alternativa 1 — Firestore com participantes embutidos no documento de manejo

Cada manejo teria uma lista de animais e suas situações dentro do próprio documento.

**Vantagens**

- Uma leitura poderia recuperar o manejo e todos os participantes.
- A estrutura seria direta para atividades pequenas.

**Desvantagens e consequências**

- Consultar o histórico de um animal entre vários manejos seria menos direto.
- O documento cresceria com o número de participantes.
- Alterações de animais diferentes disputariam o mesmo documento, aumentando o risco de conflito.

### Alternativa 2 — Firestore com participantes em subcoleção

O manejo ficaria em um documento e seus participantes em uma subcoleção.

**Vantagens**

- Separa os dados gerais do manejo da situação individual dos animais.
- Permite atualizar participantes em documentos diferentes.

**Desvantagens e consequências**

- Consultas globais por animal exigiriam consultas de grupo de coleção ou duplicação de dados.
- A aplicação precisaria tratar a consistência e a exclusão dos documentos da subcoleção.

### Alternativa 3 — Modelo relacional normalizado no PostgreSQL (escolhida)

O manejo fica em `handlings`; cada participante fica em `handling_animals`, relacionado por chaves estrangeiras.

**Vantagens**

- Representa diretamente a relação muitos-para-muitos entre manejos e animais.
- Mantém situação individual de cada participante e facilita consultas nos dois sentidos.
- Permite restrições relacionais, integridade referencial, operações transacionais e políticas RLS.
- Integra persistência e autenticação no Supabase já utilizado pelo aplicativo.

**Desvantagens e consequências**

- Consultas que combinam manejo, participantes e animais precisam usar relacionamentos/consultas múltiplas.
- O grupo precisa manter migrations compatíveis com o banco e aplicá-las na ordem documentada.
- A sincronização offline ainda exige cache e fila no aplicativo; o banco remoto não elimina esses estados locais.

## Consequências

### Positivas

- A implementação atual e sua documentação usam o mesmo modelo de dados.
- O manejo coletivo permanece uma atividade única com estado por animal.
- RLS protege os dados no banco, não apenas na interface.
- Chaves estrangeiras ajudam a impedir relações entre registros de proprietários diferentes.
- RPCs e controle de versão tratam operações atômicas, repetição offline e concorrência nos fluxos implementados.

### Negativas

- A instalação de um ambiente novo requer configurar Supabase, variáveis de ambiente e aplicar as migrations na ordem indicada no README.
- A interface precisa combinar dados relacionados e tratar falhas de rede e sincronização.
- O uso offline depende de dados previamente carregados e de espaço local no dispositivo.

## Resultado

O modelo implementado é **Supabase PostgreSQL**, com `handling_animals` como tabela associativa, RLS por usuário e migrations versionadas. Firestore foi uma alternativa do planejamento inicial, mas não é o banco usado pelo aplicativo entregue. O grupo confirmou que aplicou as migrations no projeto Supabase.
