# Painel de contas na primeira abertura: catálogo frio e tutor ligado

Dois defeitos do mesmo painel (“Entrar com uma conta”) no passo Tutor:

1. **Catálogo frio travava no Copiar.** Um serve recém-subido devolve a
   lista de integrações vazia até o catálogo assentar (medido com o binário
   real 2.4.6: vazia na leitura imediata, populada ~45 s depois). O painel
   tratava essa lista como “carregada” e nunca reconsultava — a primeira
   abertura ficava só com o comando de terminal, enquanto as Configurações
   (serve quente) mostravam **Entrar** e **Usar uma chave de API**.
   - Antes: `antes-<sistema>-catalogo-frio-claro.png` (lista vazia simulada
     nas primeiras leituras do fake: só o comando `auth login` + Copiar).
   - Depois: `depois-<sistema>-catalogo-quente-claro/escuro.png` — o painel
     reconsulta sozinho até a lista assentar e as linhas ganham **Entrar** +
     **Usar uma chave de API**, o mesmo componente e fluxo das Configurações;
     o comando de terminal só sobra para plano sem ação no app, como já era
     nas Configurações.

2. **Ligar o tutor escondia o painel.** Depois de “Chamar o tutor”, a tela
   “O tutor está ligado.” perdia o “Entrar com uma conta” — quem ligava
   antes de entrar ficava sem caminho no passo.
   - Antes: `antes-<sistema>-tutor-ligado-claro.png` (da prova da primeira
     abertura limpa, run 48438314276: painel ausente).
   - Depois: `depois-<sistema>-tutor-ligado-com-contas-claro/escuro.png` —
     o painel continua visível, com Entrar utilizável, enquanto nenhum
     provedor estiver conectado; ao conectar, ele sai de cena.

Runs: vermelho 48466408851 (os três sistemas param na espera do Entrar que
nunca volta), verde 48467075480 (os três sistemas, com as capturas acima).
