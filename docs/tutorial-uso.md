# Tutorial de uso — RebanhoSmart

Este guia apresenta as principais tarefas disponíveis no aplicativo. A configuração do Supabase, das variáveis de ambiente e da Edge Function está documentada no [README](../README.md).

## Antes de começar

- Use o aplicativo em um dispositivo Android com Expo Go ou em um emulador Android.
- O primeiro login e o primeiro carregamento do rebanho precisam de internet.
- Para entrar, use uma conta cadastrada no Supabase. Se a confirmação de e-mail estiver habilitada, confirme o endereço antes do primeiro login.

## Criar conta ou entrar

1. Na tela inicial, escolha **Criar conta** ou **Entrar**.
2. Para criar uma conta, informe nome, e-mail, senha e confirmação. A senha deve ter pelo menos oito caracteres.
3. Para acessar uma conta existente, informe e-mail e senha.
4. Após a autenticação, o aplicativo abre a área privada da conta.

## Consultar o dashboard e os animais

O dashboard apresenta o total de animais cadastrados, a distribuição por categoria, a situação da sincronização e um resumo de alertas. Use a navegação inferior para abrir **Início**, **Animais**, **Alertas** ou **Consulta**.

Na aba **Animais**, pesquise por número do brinco ou nome. Para cadastrar um animal:

1. Abra a ação de cadastro na lista.
2. Informe o número do brinco, que é obrigatório.
3. Preencha os demais dados disponíveis. Foto e nome são opcionais; a foto serve apenas como referência visual.
4. Salve o cadastro. O animal aparecerá na lista e poderá ser aberto para consultar seu prontuário.

No prontuário, confira dados cadastrais, histórico, última pesagem e próximo manejo. Use a opção de edição para atualizar o cadastro. A exclusão pede confirmação e remove o animal das listagens ativas, preservando o histórico.

## Registrar uma pesagem

1. Abra o prontuário do animal.
2. Toque em **+ Pesagem**.
3. Informe o peso em quilogramas e a data.
4. Toque em **Salvar pesagem**.

A pesagem passa a fazer parte do histórico do animal. O aplicativo não calcula GMD nem converte o peso em arrobas.

## Registrar um manejo

1. No prontuário, toque em **Registrar Manejo**.
2. Escolha um tipo sanitário ou reprodutivo.
3. Selecione o escopo **Individual** ou **Coletivo** e confira os animais participantes.
4. Informe a data prevista, a situação e, se necessário, observações.
5. Revise e confirme o registro.

Um manejo coletivo permanece como uma única atividade, com a situação de cada participante acompanhada individualmente. Manejos pendentes alimentam a aba **Alertas**.

## Consultar e concluir alertas

1. Abra a aba **Alertas**.
2. Use os filtros **Todos**, **Atrasados** ou **Próximos**.
3. Toque em um alerta para abrir os detalhes do manejo.
4. Para registrar sua conclusão, toque em **Marcar como concluído**.

Se as notificações do sistema estiverem habilitadas, o app agenda um aviso local às 9h na data prevista. Um manejo já atrasado quando os lembretes são sincronizados gera um aviso imediato único. Tocar na notificação abre somente o manejo correspondente. Se a permissão for negada, os alertas continuam acessíveis dentro do aplicativo.

## Usar o aplicativo sem conexão

Depois de carregar os dados ao menos uma vez com internet:

1. Desconecte o dispositivo ou ative o modo avião.
2. Consulte os dados já carregados e faça operações disponíveis, como cadastrar ou editar animal, registrar pesagem ou manejo.
3. Confira o estado **Pendente de sincronização**.
4. Reconecte o dispositivo e aguarde o envio automático das alterações. O estado deve voltar a **Sincronizado**.

A Consulta Inteligente exige internet. Fotos permanecem no aparelho. Não limpe os dados do aplicativo enquanto houver alterações pendentes, pois elas ainda não foram enviadas ao Supabase.

## Fazer uma pergunta à Consulta Inteligente

Abra **Consulta** e escolha uma sugestão ou digite uma pergunta sobre os registros do rebanho. Exemplos de perguntas atendidas:

- “Quais manejos estão atrasados?”
- “Quais vacas têm parto próximo?”
- “Quais manejos estão pendentes esta semana?”
- “Quais animais tiveram maior ganho de peso?”

A consulta é informativa: não cria nem altera registros. Ela cobre essas categorias de consulta; perguntas fora delas, como o total geral de animais, podem não ser respondidas. Se o serviço estiver indisponível, a tela informa a falha e as demais áreas do app continuam utilizáveis.

## Conflito entre sessões

Se outro dispositivo atualizar um registro enquanto ele está aberto nesta sessão, o app impede a sobrescrita silenciosa. Quando aparecer o aviso de registro alterado, escolha **Atualizar dados** para carregar a versão mais recente antes de tentar novamente.

## Sair da conta

No dashboard, toque no ícone da conta e confirme **Sair**. Será necessário entrar novamente para acessar os dados privados.
