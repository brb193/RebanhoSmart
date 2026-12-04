# RebanhoSmart

Aplicativo para pequenos e médios pecuaristas acompanharem o manejo sanitário e reprodutivo do rebanho, com controle de datas, histórico e alertas de atividades importantes.

## Como executar

### Requisitos

- Node.js 20.19 ou superior e npm;
- Git;
- Expo Go instalado no celular Android, ou um emulador Android configurado pelo Android Studio.

### Baixar e iniciar

Clone o repositório, entre na pasta do projeto, instale as dependências travadas no `package-lock.json` e inicie o Expo:

```bash
git clone https://github.com/brb193/RebanhoSmart.git
cd RebanhoSmart
npm ci
npx expo start
```

Para abrir no Android, escaneie o QR code exibido no terminal com o Expo Go. O celular e o computador devem estar na mesma rede Wi-Fi. Se a rede bloquear a conexão local, inicie o servidor em modo túnel:

```bash
npx expo start --tunnel
```

Com um emulador Android já aberto, também é possível iniciar diretamente com:

```bash
npm run android
```

Se o terminal informar `could not connect to TCP port 5554`, o Android Emulator não está atendendo na porta local esperada. Inicie um dispositivo virtual em **Android Studio → Device Manager** e confirme que ele aparece como `device` em `adb devices -l`. Esse erro é do emulador/ADB, não do Supabase. Se não houver um AVD configurado, crie um no Device Manager ou teste pelo Expo Go em um celular.

Para compilar e executar a development build Android do projeto (em vez do Expo Go), com o emulador aberto, use:

```bash
npm run android:dev
```

Depois da primeira compilação, inicie o bundler para essa build com `npm run start:dev`. A build local exige Android Studio/Android SDK configurados. No Windows, mantenha o projeto em um caminho sem acentos (por exemplo, `C:\src\RebanhoSmart`): o NDK não consegue compilar corretamente arquivos nativos quando o caminho contém caracteres como “á”. Ao mover o projeto, configure novamente o `.env` local sem compartilhá-lo. A development build permite testar o app nativo; se o app passar a usar push remoto, use essa build em vez do Expo Go.

No iOS, é necessário macOS com Xcode. Abra o projeto no Expo Go ou use `npm run ios` com o simulador configurado.

O projeto é direcionado a dispositivos móveis; a execução web não está configurada nesta etapa.

### Dados locais

O app mantém um cache remoto e uma fila de alterações separados pelo ID da conta Supabase. Após pelo menos um carregamento bem-sucedido, animais, pesagens, manejos e alertas podem ser consultados sem conexão. Cadastros, edições e exclusões de animais, pesagens e manejos feitos sem rede — ou durante uma falha de transporte — ficam no aparelho como **Pendente de sincronização** e são enviados quando a conexão retorna ou quando o app volta ao primeiro plano com internet. O status geral informa **Sincronizado**, **Disponível offline** ou **Pendente de sincronização**. O primeiro login precisa de internet; sem conexão, é possível continuar usando uma sessão previamente autenticada e os dados já carregados. Contas diferentes têm caches separados.

O primeiro carregamento remoto do rebanho exige internet. A Consulta Inteligente também exige conexão. Dados demonstrativos e históricos locais legados são preservados em armazenamento separado; não aparecem como animais reais e nunca são enviados ao Supabase. Fotos continuam apenas no aparelho. Limpar os dados do aplicativo ou reinstalar o Expo Go remove o cache e as alterações ainda pendentes; dados já sincronizados permanecem no Supabase.

### Notificações de manejos

Na aba **Alertas**, toque em **Ativar notificações** e conceda a permissão do sistema. O app agenda uma notificação local às 9h da data prevista de cada manejo pendente; manejos que já estiverem atrasados ao ativar ou atualizar os lembretes geram um único aviso imediato, sem repetição diária. Ao tocar no aviso, o app abre somente o manejo correspondente. Se a permissão for negada, os alertas continuam disponíveis normalmente dentro do app.

As notificações implementadas são locais e não dependem de serviço remoto; o app não solicita token nem envia push remoto. Os lembretes locais podem ser testados no Expo Go em Android. O app importa somente as APIs locais do módulo para não inicializar o registro de push remoto, que não é suportado pelo Expo Go. Após atualizar o código, reinicie o Expo com `npx expo start --go --clear` para remover o bundle antigo. Conceda a permissão do sistema e confira também as configurações de notificação do app no Android. Para testar, crie um manejo pendente para uma data próxima, habilite as notificações e confirme o aviso às 9h no dia previsto. Para testar um manejo atrasado, habilite a permissão com um manejo cuja data já passou; deve aparecer um aviso imediato apenas uma vez. Toque nele e confira se o detalhe do manejo correto é aberto. Conclua um manejo pendente e confirme que seu lembrete agendado é cancelado. Caso o projeto passe a usar push remoto, será necessário executá-lo em uma development build, não no Expo Go.

### Preparação do Supabase

1. Crie um projeto no [Supabase](https://supabase.com/dashboard).
2. No painel do projeto, abra **Connect** ou **Project Settings → API Keys** e copie a **Project URL** e a chave pública **Publishable** (começa com `sb_publishable_`).
3. Crie um arquivo `.env` na raiz do projeto com os valores de `.env.example`. Esse arquivo é ignorado pelo Git.
4. No painel do projeto, abra **SQL Editor**, crie consultas e execute, nesta ordem, cada migration uma única vez: [`20261128115300_initial_schema.sql`](supabase/migrations/20261128115300_initial_schema.sql), [`20261128170000_handling_rpc.sql`](supabase/migrations/20261128170000_handling_rpc.sql), [`20261129190000_offline_handling_idempotency.sql`](supabase/migrations/20261129190000_offline_handling_idempotency.sql) e [`20261129204900_optimistic_concurrency.sql`](supabase/migrations/20261129204900_optimistic_concurrency.sql). Se as três primeiras já foram executadas neste projeto, execute **somente a quarta migration**; não reaplique as anteriores.
5. Em **Authentication → Sign In / Providers**, habilite o provedor de e-mail e senha. Se a confirmação de e-mail estiver habilitada, confirme o endereço recebido antes de fazer login no app.
6. Reinicie o Expo após criar ou alterar `.env`, para carregar a URL e a chave Publishable.

As migrations criam o esquema, índices, políticas RLS para isolar os registros por usuário e RPCs transacionais. A terceira migration adiciona uma RPC com identificador estável para evitar duplicar um manejo se a conexão cair durante a sincronização. A quarta adiciona versionamento otimista para animais e manejos: uma alteração baseada em uma versão desatualizada é bloqueada em vez de sobrescrever a versão mais recente. Ao atualizar após um conflito offline, as alterações locais pendentes daquele registro são descartadas e os dados remotos atuais são carregados. As migrations não criam usuários nem dados demonstrativos. Alertas são derivados dos participantes pendentes, incluindo execuções parciais. Animais são removidos logicamente (`deleted_at`) para preservar o histórico. Fotos têm apenas um campo de caminho no banco, sem bucket ou políticas de Storage.

### Validação de concorrência

Use duas sessões autenticadas na mesma conta, em dois dispositivos ou emuladores:

1. Em ambas, carregue o mesmo animal e confirme que os dados estão sincronizados.
2. Na sessão A, altere um campo do animal e salve.
3. Sem atualizar a sessão B, altere outro campo do mesmo animal e tente salvar.
4. A sessão B deve informar que o registro foi alterado em outra sessão. Toque em **Atualizar dados**; a alteração da sessão B não deve sobrescrever a da sessão A.
5. Confira no app ou no Supabase que a versão mais recente permanece salva.

Também é possível validar o conflito offline: carregue o animal na sessão B, desconecte-a, altere-o, salve uma alteração diferente online na sessão A e reconecte B. A sincronização de B deve detectar o conflito e pedir atualização antes de substituir os dados locais desatualizados.

### Consulta Inteligente

A Consulta Inteligente usa a Edge Function `smart-consultation`. Depois de vincular o projeto à Supabase CLI, configure `GEMINI_API_KEY` em **Project Settings → Edge Functions → Secrets** e publique a função:

```bash
supabase functions deploy smart-consultation
```

A função exige uma sessão autenticada, interpreta somente a pergunta com Gemini e consulta os registros usando o token do próprio usuário e as políticas RLS. Os dados do rebanho não são enviados ao Gemini; a resposta é montada a partir dos resultados consultados no Supabase. A pergunta digitada é enviada ao Google Gemini para classificação.

Use somente a chave pública no aplicativo e mantenha RLS ativo. **Não** coloque a chave `service_role` ou a chave privada da Gemini em `.env` do Expo, no código ou no repositório. A chave Gemini deve permanecer nos secrets da Edge Function.

## Problema

Pequenos e médios pecuaristas precisam acompanhar datas de vacinação, vermifugação, cobertura, parto, secagem e outros manejos dos animais. Quando essas informações ficam espalhadas em cadernos, planilhas, calendários ou dependem da memória do responsável, atividades importantes podem ser esquecidas ou realizadas com atraso.

## Público

Pequenos e médios pecuaristas responsáveis pelo acompanhamento de um rebanho, principalmente durante a rotina de manejo da propriedade. O aplicativo também pode ser utilizado por estudantes de zootecnia em atividades de estágio ou prática, com uso frequente para consultar animais, registrar manejos e acompanhar atividades próximas ou atrasadas.

## Grupo

- Victor Galvão — [GitHub](https://github.com/brb193)
- Jonas — [GitHub](https://github.com/jonasribeiro-s)

## Stack

React Native + Expo SDK 54 com TypeScript, `lucide-react-native` e Inter (`@expo-google-fonts/inter`) para a interface. Supabase Auth já fornece cadastro e login; animais, pesagens e manejos usam PostgreSQL com RLS. A Consulta Inteligente usa uma Supabase Edge Function e Gemini para classificar perguntas sem enviar registros do rebanho ao modelo.

## Documentos

- [Tutorial de uso](docs/tutorial-uso.md)
- [Roteiro de apresentação](docs/roteiro-apresentacao.md)
- [PRD](docs/prd.md)
- [Protótipo](docs/prototipo.md)
- [Decisões de arquitetura](docs/adr/)
- [Diário de bordo de IA](docs/diario-ia.md)

## Uso na apresentação

O mesmo projeto pode ser utilizado integralmente na apresentação, desde que o Expo Go ou o emulador esteja configurado com o Supabase do grupo. Prepare previamente uma conta e dados demonstrativos, mantenha pelo menos um animal, um manejo pendente e uma pergunta suportada pela Consulta Inteligente disponíveis e valide o fluxo enquanto houver internet.

Na abertura do aplicativo, a tela começa na opção **Entrar** para facilitar o uso imediato da conta de demonstração. Não registre credenciais ou segredos neste repositório e não projete o arquivo `.env`.
