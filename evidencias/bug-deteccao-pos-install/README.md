# Depois de instalar, o painel de contas achava que o OpenCode tinha sumido

Antes (`antes-<sistema>-tutor-instalado-claro.png`, da prova da primeira
abertura limpa, run 48438314276): logo após “OpenCode 2.4.6 instalado.”, o
painel “Entrar com uma conta” mostrava o estado faltante (“Não achei o
tutor…”) com o comando genérico `opencode auth login`, nos três sistemas.

Depois (`depois-<sistema>-instalado-claro/escuro.png`, run 48461594716 do
teste `opencode-install-ui` com o instalador fake): o painel reconsulta a
detecção, acha a cópia da Mesa no runtime (o comando exibido é o caminho
dela) e sai do estado faltante. Como o binário do fake é um script que sai
na hora, o estado seguinte é “O OpenCode não respondeu” com “Conferir de
novo” — com o binário real instalado na primeira abertura, o mesmo caminho
sobe o serve e lista as contas.

Causa: em `testMode`, a lista de candidatas à detecção não incluía a cópia
do runtime (`runtime/opencode/<versão>/bin`), que é candidata em produção.
Corrigido nos três pontos (`openCodeBinary` e `engineFactsPrime` em
`desk/tutor-engine-host.cjs`, `detectTutorEngines` em
`desk/tutor-default-engine.cjs`), na mesma ordem de produção.
