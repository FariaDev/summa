# Testes de janela — app Tauri empacotado (Etapa A.2)

Cobertura mínima confiável para o `.app` **release** (WKWebView empacotado,
não o dev server Vite): cada caso sobe o binário real, dirige por
processo/env de partida, lê eventos do stdout e retratos de estado do
stderr, e prova a pintura com captura da janela + estatística de pixel.
Um comando só roda tudo, com saída pass/fail por caso, tempos por caso e
exit code honesto (0 só se todos passarem).

## Como rodar

Pré-requisitos: Node ≥ 22, macOS com sessão gráfica (a captura usa
`screencapture` da janela), build release pela trava e o PDF sintético:

```sh
cd app
npm ci   # só na primeira vez (árvore nova)

# build release pela trava de build pesado (uma vez; repetir só se o
# fonte mudar — o harness aponta para este bundle):
export CARGO_TARGET_DIR=$HOME/Library/Caches/summa-nativo/target-tauri
./comum/pesado.sh npm run tauri build

# PDF sintético de 1000 pp. (o harness gera neste caminho se faltar):
python3 -I ./comum/gerar_pdf.py /tmp/summa-nativo-1000.pdf

npm run test:janela
```

`boot-sem-regravar` e o relógio de prova (`SUMMA_NATIVO_RELOGIO_PROVA`) exigem
bundle compilado com a meta-feature **`prova-harness`** — use o ponto único
`sh scripts/construir-prova-harness.sh` (fixa `SUMMA_TAURI_FEATURES=prova-harness`
e `SUMMA_SHIM_PROVA=1`; a leaf `prova-relogio` serve só a recorte estreito). Sem
a feature o release nem expõe `casca_relogio_prova` e
`boot-sem-regravar` falha com timeout de 60 s — achado `flaky-macos` `68a3d372`.

Saída esperada (rodadas reais de 2026-12-10, carga ~4–6): 8/8 em ~38 s,
exit 0, duas rodadas seguidas sem flake (os 2 casos da casca, da fatia
19, rodam verdes com `SUMMA_TESTE_SO=casca-livre,casca-curso` em ~10 s;
a suíte cheia com os 11 casos atuais — merge das fatias e do caso
`boot-sem-regravar` — é do merge). Sem o binário, o harness falha no
preflight com o comando de build e sai 1 (provado). As fotos de cada caso
ficam em `testes-janela/saida/<caso>.png` (regeneráveis, ignoradas no git).

Variáveis do harness (todas opcionais): `SUMMA_TESTE_BIN` (binário do
`.app`; padrão: bundle em `CARGO_TARGET_DIR`), `SUMMA_TESTE_PDF`,
`SUMMA_TESTE_SAIDA`, `SUMMA_TESTE_SO=<caso1,visual…>` (só os casos
listados, separados por vírgula), `SUMMA_TESTE_CARGA=<texto>` (só ecoa a
carga no cabeçalho, para registrar em log).

## O caminho escolhido, e por quê (com evidência)

Ordem da tarefa: driver real primeiro. A tentativa está documentada em
[TENTATIVA-DRIVER.md](TENTATIVA-DRIVER.md) com as saídas literais: o
`tauri-driver` 2.2.0 (instalado pela trava em segundos) responde
`tauri-driver is not supported on this platform` a qualquer invocação no
macOS — a fonte do crate só compila servidor WebDriver para Linux e
Windows. Bloqueio de plataforma provado, não palpite.

Sondas seguintes, também reais:

- **Árvore AX do macOS**: a janela aparece, mas o grupo do WKWebView tem
  0 filhos (sem `AXWebArea`) — nenhum texto do DOM é legível por fora.
- **Eventos do contrato** (`SUMMA_NATIVO_MEDIR=1`): `primeira_pintura` e
  `primeira_pagina_pdf` chegam no stdout do `.app` empacotado. É a metade
  externa da prova (o Rust imprime; o renderer emite no ponto exato).

O substituto do driver neste macOS é, portanto, **dirigir + espelhar**:
dirigir por env de partida (contrato de `REGRAS.md`:
`SUMMA_NATIVO_TEMA/IR_IMPRESSA/BUSCAR/CAPTURA_ABA`) e ler o estado por um
**espelho de teste** mínimo no renderer (`src/main.js`,
`SUMMA_NATIVO_DEBUG=1`): quando ligado, ele publica em linhas JSON no
stderr (`SUMMA_TESTE_ESTADO …`, via `registrar_log` já existente) o texto
dos mesmos nós que um driver leria — `#pagina-atual`, `#busca-contador`,
`#barra-estado`, tema, contagem de fórmulas `.katex` do chat, trecho final
do stream e `__ggbReady` do iframe do GeoGebra — sempre que mudam, com
sondagem de 500 ms para o que não é nó de texto. Sem debug, zero efeito.

A honestidade do desenho: o espelho sozinho poderia mentir se a pintura
quebrasse (DOM certo, tela vazia). Por isso cada caso junta **três
observáveis independentes**: evento do stdout (Rust), retrato do espelho
(renderer) e pixel da captura da janela (compositor do macOS, fora do
processo). Os limiares de pixel foram calibrados nas capturas existentes
em `../capturas/` (página pintada: média ~230, desvio ~66–73; barra clara
254 × escura 32; applet desvio 11–22 contra ~0 do carregamento).

## O que cada caso prova

Cada caso é uma subida nova do `.app` release (processo separado, morto
ao fim do caso pelo grupo). Falha sempre traz recebido × esperado — por
exemplo `após 60 s sem contador "1 de 3" … retrato={…}`.

| Caso | Dirige por | Prova (observável) |
|---|---|---|
| `boot-eventos` | `MEDIR=1 --pdf` | `primeira_pintura ≤ primeira_pagina_pdf` no stdout; região da página clara e com texto (pixel) |
| `primeira-pagina` | idem | PDF de 1000 pp. aberto na física 1, impressa `i` (prefácio) |
| `salto-impressa-700` | `IR_IMPRESSA=700` | impressa 700 cai na **física 710** (`física 710 de 1000 · impressa 700`) e a página está pintada |
| `busca-contador` | `BUSCAR=quaterniao` | contador exato **`1 de 3`**; página da 1ª ocorrência (física 13, impressa 3) pintada |
| `chat-formulas` | boot | stream completo (trecho final presente) com fórmulas renderizadas — observado: 10 nós `.katex` no DOM; assert ≥ 5 (ver nota abaixo); painel pintado |
| `geogebra-carregado` | `CAPTURA_ABA=geogebra` | `ggbPronto=true` (o `appletOnLoad` do `ggb.html`) e applet desenhado na aba (pixel); **precisa de rede** na 1ª abertura |
| `tema-claro` / `tema-escuro` | `TEMA=claro\|escuro` | `data-tema` no retrato **e** luminância da barra (claro > 150; escuro < 110) |
| `casca-livre` (fatia 19) | `CASCA=1 CASCA_LIVRE=1`, sem `--pdf` | linha `SUMMA_CASCA REAL desk.livre.boot` no stderr + mesa pintada (desvio > 3; observado 17) e barra clara |
| `casca-curso` (fatia 19) | `CASCA=1`, sem `--pdf` | boot real da casca sem nenhuma linha `livre.boot` + mesa pintada (desvio observado 14) |
| `boot-sem-regravar` (suite-boot-bytes) | `CASCA=1 SEMENTE_BOOT=plano-congelado RELOGIO_PROVA=<instante> AUTOTESTE_CADERNO=1`, sem `--pdf` (bundle com `SUMMA_TAURI_FEATURES=prova-harness` e `SUMMA_SHIM_PROVA=1` via `sh scripts/construir-prova-harness.sh`) | bytes de `review-schedule.json` iguais aos semeados e `study-stats.json` igual salvo `CAMPOS_DE_BOOT` e os voláteis de boot (`testes-janela/lojas-boot.mjs`); Caderno com 4 itens / 2 para hoje pelo espelho de DOM `desk.caderno.boot` (só este caso liga o sinal explícito; os demais não o definem nem herdam) |

Nota sobre "as 5 fórmulas": o README da fatia nomeia 5 (inline
`e^{iπ}`, `\frac{a}{b}`; integral, `pmatrix` e soma em bloco), mas o
texto fixo do chat contém 10 expressões matemáticas — somam-se
`f(x)=e^x`, `x^2`, `0`, `1` e a soma em bloco repetida no fecho. O
harness conta nós `.katex` renderizados no stream completo e exige ≥ 5,
registrando o valor observado (10 nas rodadas). Exigir exatamente 5
reprovava o app correto.

Tempos de espera são por sondagem do observável (250 ms), não sleeps
fixos: os tetos são 30 s (boot/salto/chat/temas), 60 s (busca varre
1000 páginas) e 45 s (GeoGebra). Nas rodadas reais tudo resolveu em
≤ 3,5 s por caso — o grosso dos ~38 s é compilação dos helpers Swift a
cada captura.

## O que isto NÃO prova (limites honestos)

- **Sem gestos de verdade.** Não há driver no macOS, então ninguém
  clica/digita na janela: os casos dirigem pela env de partida do
  contrato (estados montados no boot, como em `scripts/capturar.sh`).
  Interação por teclado/ponteiro, foco, atalhos e ordem de tab **não**
  são cobertos — é a lacuna principal contra a suíte Playwright/Electron
  da Summa (`/tmp/summa-nativo-ref/desk/tests/`).
- **Sem acessibilidade.** A árvore AX da web area não existe neste
  WKWebView (sonda em TENTATIVA-DRIVER.md); VoiceOver, papéis ARIA e `aria-live` não
  são exercitados. O espelho lê `textContent`, não a árvore exposta.
- **Casca quase sem espelho.** Os casos `casca-*` rodam a casca real
  (`SUMMA_NATIVO_CASCA=1`), que não instala o espelho
  `SUMMA_TESTE_ESTADO` (ele mora na fatia `src/main.js`); o boot se
  prova pela linha `SUMMA_CASCA REAL …` do stderr, coletada pelo
  harness, mais o pixel. Exceção do caso `boot-sem-regravar`: com o
  sinal explícito `SUMMA_NATIVO_AUTOTESTE_CADERNO=1` (lido pelo Rust em
  `config_inicial`), `SUMMA_NATIVO_DEBUG=1` e o relógio de prova congelado,
  o shim da casca abre a aba Caderno pelo botão real e publica a contagem
  do DOM (`desk.caderno.boot`) — o espelho de DOM que pega a regressão do
  Caderno vazio; sem o sinal (mesmo com debug e relógio), nos outros casos
  e em produção ele não clica nem registra, e o isolamento de captura não
  herda a variável do ambiente. Gestos dentro da aba seguem sem driver.
- **O espelho é código do app.** Ele só liga com `SUMMA_NATIVO_DEBUG=1`
  e lê os nós crus; ainda assim, um bug futuro no espelho pode mascarar
  uma regressão de UI. Mitigação declarada: eventos do Rust e pixel da
  captura são independentes dele e vão junto em cada caso de pintura.
- **Pixel é estatística, não leitura.** Média/desvio de região provam
  "pintado/claro/escuro", não o conteúdo fino (um texto errado com a
  mesma mancha passa no pixel — quem pega é o retrato). Limiares
  calibrados nesta máquina/resolução; outra escala de janela ou tema do
  sistema pode deslocar valores (a barra da janela é do sistema, a do
  app não — a região escolhida evita a titlebar).
- **GeoGebra depende da rede** (modo online, como na fatia). Sem rede o
  caso falha em 45 s com o retrato recebido — falha honesta, não skip.
- **Sessão gráfica necessária.** `screencapture -l` exige tela
  desbloqueada; em CI headless o harness precisa de sessão Aqua ou
  captura remota — fora do escopo desta máquina de desenvolvimento.
- **Só macOS/WKWebView.** Nada aqui diz sobre Linux (WebKitGTK) nem
  Windows (WebView2) — onde, ironicamente, o `tauri-driver` existe.

## Como estender (Etapa B)

1. **Estado novo alcançável na partida**: vira caso novo em
   `executar.mjs` — env de partida (reusar o contrato ou somar uma env
   `SUMMA_NATIVO_*` no Rust + leitura em `main.js`) + predicado sobre
   retrato/evento + região de pixel nova em `REGIOES` se a pintura for
   parte da prova. Manter os três observáveis quando houver pintura.
2. **Campo novo do retrato**: somar ao objeto em `instalarEspelhoTeste`
   (manter o JSON curto: o `registrar_log` trunca mensagens em 500
   caracteres) e ao tipo JSDoc no harness.
3. **Interação que exige gesto** (clique, digitação, arrasto): quando a
   Etapa B trouxer essas telas, o caminho honesto é (a) env/comando que
   monta o estado no boot, como hoje, para a cobertura mínima; e (b) em
   paralelo, quando o alvo deixar de ser só macOS, reavaliar o
   `tauri-driver` (Linux/Windows têm servidor) ou WebDriver via
   WebKitGTK — com a mesma regra desta etapa: só declarar que funciona
   com uma rodada verde contra o binário empacotado.
4. **Portar casos da Summa**: traduzir por equivalência observável
   (o que o teste Playwright lê no DOM vira campo de retrato; o que ele
   vê na tela vira região de pixel ou evento). Não portar a suíte
   inteira: a fatia desta etapa é o contrato de medição + leitor + chat
   + GeoGebra + tema.

