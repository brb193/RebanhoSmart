# Roteiro de apresentação — RebanhoSmart

Material de apoio para a apresentação presencial e demonstração ao vivo. Sugestão de duração: 6 a 8 minutos. A apresentação em aula deve ser realizada pelo grupo; este roteiro não substitui a demonstração no dispositivo.

## Abertura — problema e proposta (cerca de 1 minuto)

**Fala sugerida**

“O RebanhoSmart foi desenvolvido para ajudar pequenos e médios pecuaristas a acompanhar animais, pesagens, manejos e datas importantes. A proposta é reunir esses registros em um aplicativo móvel, com alertas e continuidade de uso mesmo quando a conexão falha.”

Apresentem o grupo e resumam o público-alvo. Reforcem que a primeira versão não usa RFID, não reconhece brincos por imagem e não toma decisões ou executa alterações por IA.

## Demonstração do aplicativo (cerca de 3 minutos)

Use uma conta e dados de demonstração previamente preparados. Não mostre senhas, chaves ou dados pessoais.

1. **Dashboard e autenticação:** entre em uma conta de demonstração e mostre o resumo do plantel e o estado de sincronização.
2. **Animal:** abra a lista, pesquise um brinco e mostre o prontuário, incluindo histórico e pesagem.
3. **Manejo:** registre ou apresente um manejo pendente; explique a diferença entre escopo individual e coletivo.
4. **Alertas:** abra um alerta e mostre o detalhe e a ação para marcar o manejo como concluído.
5. **Consulta Inteligente:** faça uma pergunta suportada, por exemplo, sobre manejos atrasados ou manejos pendentes na semana.

Se houver tempo e o ambiente estiver preparado, mostrem uma operação offline e o estado pendente de sincronização; reconectem o dispositivo e mostrem a sincronização. A consulta inteligente precisa de internet.

## Arquitetura, segurança e resiliência (cerca de 2 minutos)

**Fala sugerida**

“O aplicativo usa React Native com Expo. A autenticação, o banco PostgreSQL e as políticas RLS são fornecidos pelo Supabase. As políticas limitam a leitura e a gravação aos dados do usuário autenticado. A Consulta Inteligente chama uma Edge Function, que valida a sessão e consulta o banco com as permissões dessa conta. A chave da Gemini fica nos secrets da função, não no aplicativo.”

Expliquem que:

- o cache e a fila local permitem continuar operações principais sem conexão depois do primeiro carregamento;
- as alterações pendentes são sincronizadas ao reconectar;
- o controle otimista de versão detecta alterações concorrentes e evita sobrescritas silenciosas;
- a Consulta Inteligente depende da internet e informa quando o serviço está indisponível;
- notificações locais dependem da permissão do sistema e os alertas internos continuam disponíveis se ela for negada.

## Limites conhecidos e encerramento (cerca de 1 minuto)

Se perguntarem sobre perguntas arbitrárias à IA, expliquem que a consulta está delimitada a categorias implementadas, como manejos atrasados, partos próximos, pendências da semana e maior ganho de peso. Uma pergunta fora dessas categorias pode não ser respondida; a IA não cria nem altera dados.

**Encerramento sugerido**

“O principal resultado é um fluxo integrado para acompanhar animais e manejos, com dados protegidos por usuário, alertas, consulta assistida e suporte offline. Obrigado.”

## Preparação técnica da demonstração

- Iniciem o app e confirmem a conexão antes da aula.
- Usem uma conta de demonstração e registros preparados; não dependam de cadastro ou confirmação de e-mail durante a apresentação.
- Deixem pelo menos um animal, um manejo pendente e uma pergunta de consulta suportada disponíveis.
- Se forem demonstrar notificações, habilitem a permissão com antecedência.
- Mantenham `.env`, senhas, chaves Supabase privadas e `GEMINI_API_KEY` fora da projeção. O `.env` do Expo deve conter apenas os valores públicos previstos no README.
- Tenham o README e este roteiro acessíveis caso a rede ou o emulador falhe; expliquem a contingência sem expor credenciais.

O professor pode perguntar a qualquer integrante sobre qualquer parte do sistema. Todos os integrantes devem conseguir explicar os fluxos, as políticas de acesso, o comportamento offline e os limites da IA.
