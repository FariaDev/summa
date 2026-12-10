# Portões e rodada local

O `AGENTS.md` guarda os comandos. Aqui ficam só os porquês e os atalhos que o
código não diz. O que o CI roda está nos comentários de `.github/workflows/`.

- **Núcleo Bend:** `npm run verify:bend` exige a toolchain pinada
  (`core/toolchain.json`). Antes do bend, `core/unsafe-scan.mjs` recusa
  `@unsafe`, def estrangeira e import por string: a toolchain 2.0.27 aceitava
  prova falsa por um `@unsafe` importado (#47), e a varredura continua como
  segunda camada. O hook `.githooks/pre-push` roda o portão; `npm run setup` o
  liga. `git push --no-verify` é só a saída de emergência. O portão roda
  sob a trava de máquina de `desk/scripts/prepush-lock.sh` (mkdir atômico
  no git-common-dir, com o PID do dono): worktrees distintas fazem fila em
  vez de rodarem typecheck + `verify:bend` em paralelo, a trava de dono
  morto é retomada, e quem espera lê `aguardando trava do pre-push (dono:
  <pid>)`.
- **Cache do portão:** `npm test` guarda o resultado do núcleo por conteúdo;
  `MESA_GATE_CACHE=0 npm test` força. Sem a toolchain, `npm test` pula
  `build:bend` e `test:proof` com aviso, e `MESA_REQUIRE_BEND=1` troca o pulo
  por falha. Teste que sai com 77 e `PULADO: motivo` na primeira linha aparece
  como pulado no resumo: pular nunca reprova a rodada, mas nunca some calado.
- **Fumaça do OpenCode real (#529):** `cd desk && SUMMA_FUMACA_SHOTS=<pasta> npm run ui --
  fumaca --jobs 1` sobe o app com o `@opencode/cli` da versão fixada
  (`src/tested-versions.json`) e um provedor de modelo falso local
  (`tests/fumaca-provider.mts`). O binário fica em
  `desk/.runtime/opencode-fumaca`; `node scripts/opencode-fumaca-binario.mts`
  baixa e confere a versão, e falha alto quando não consegue. O job
  `fumaca-opencode` do CI Linux roda o mesmo filtro; a suíte cheia não o inclui
  (100 MB de download não podem pesar nas fatias do Windows).
- **Hunts e janelas:** `npm run hunts` e `npm run ui` aceitam filtro por nome
  (`npm run ui -- composer,calc`), `--jobs N`, `--verbose` e `--shard I/N`.
  Rode só a suíte da área que você mexeu; a rodada cheia fica para o fim,
  antes de dar por pronto. O prazo por arquivo é de 300 s (`--timeout` troca;
  ~1,8× a mediana de 163 s do `first-run-ui` em `windows-ui-seconds.json`):
  estourou, o relatório diz há quanto tempo o teste calou e mostra as últimas
  linhas, um artefato `-timeout.txt` fica em `desk/tests/artifacts/` e uma
  linha no resumo do passo. No estouro e na falha o relatório traz ainda o
  diagnóstico do corredor (#821): a árvore de processos viva (pid, pai, início
  e linha de comando, lida antes da morte), as portas em escuta dessa árvore e
  a última atividade do Electron (stdout/stderr do main, tee do `launchDesk`
  via `SUMMA_HARNESS_DIAG`), com CPU/handles por processo, um segundo
  retrato ao fim da graça para separar bloqueio síncrono de espera parada e
  os órfãos sob os mains mortos registrados no tee (a caminhada pela raiz não
  os alcança depois que o pai intermediário morre).
  Árvore só com a raiz e sem porta é bloqueio síncrono dentro do processo do
  teste (a ocorrência do `ui-smoke` no laço da #821 parou no `rmSync` do
  runtime, repetido sem teto em arquivo ocupado — o `removeDirBounded` limita
  por tentativas e por tempo de parede); árvore com driver/Electron aponta o
  encerramento do app. Dentro do teste, um watchdog despeja os recursos
  ativos do próprio node após 60 s de silêncio e sai com o código 86 após
  150 s; o corredor trata o 86 como trava (mesma repetição do estouro) e o
  corte do PASS aceita o despejo do watchdog. `SUMMA_HARNESS_WATCHDOG=off` e
  `SUMMA_HARNESS_TEE=off` isolam watchdog e tee no laço de reprodução. O
  encerramento do bloco é gracioso primeiro (`app.close()` com o Electron
  vivo, que fecha os transportes) e força depois (`closeApp`, com a prova de
  início relida com repetição curta antes de matar árvore de pid reusável).
  O arquivo só é repetido uma vez se a 1ª tentativa
  já tinha o PASS impresso — repetido aparece na linha de status, na contagem
  do resumo final e no artefato, nunca verde calado; trava sem PASS é falha
  de verdade, sem repetição (#612). Na PR, o job `hunts-na-pr` do
  `hunts.yml` roda só os hunts que a mudança pode afetar, pela seleção de
  `desk/scripts/hunts-na-pr.mts`: tocar `locales/`, `chat/` ou `agents/`
  roda a suíte leve inteira (os de dependência externa pulam sozinhos, como
  no main), tocar hunt roda só ele por `--files`, e o resto fecha verde sem
  instalar nada — sem o job, a #837 passou verde com o `hunt-queue` vermelho
  no main até a #859.

  | Área | Filtro |
  |---|---|
  | PDF e leitor | `npm run ui -- pdf,reader` e `npm run hunts -- pdf,memory` |
  | Chat principal, turnos e fila | `npm run ui -- chat,composer,send,tutor,timeline,model-indicator,settled,prompt-capture` e `npm run hunts -- chat,queue,timeline,chaos` |
  | Chat lateral | `npm run ui -- sidechat` |
  | Atividades | `npm run ui -- activity,mesa-interactive,bundle` e `npm run hunts -- activity` |
  | Calculadora | `npm run ui -- calc` e `npm run hunts -- calc` |
  | Estudo livre e materiais | `npm run ui -- free-study,material` |
  | Configurações, tema e ajuda | `npm run ui -- settings,accent,color-roles,about,guide` |
  | Conferir | `npm run ui -- conferir` |
  | Revisão, caderno e estatísticas | `npm run ui -- review,study-,improvements,dialog-standard` e `npm run hunts -- review,study` |
  | Layout, janela e primeira execução | `npm run ui -- layout,responsive,splitter,topbar,first-run,qol,ui-smoke` e `npm run hunts -- shell,nav` |

- **Evidência visual:** conta como tela todo arquivo alcançado pelo grafo de
  `desk/renderer.mjs` e dos HTML do app (mais CSS, assets alcançados via
  `@import`/`url()` e `src`/`href` — fontes e imagens —, locales e
  `generated/*.core.js` alcançados; ícones de marca montados por template
  contam sempre), menos `study-data/**`, `extensions/summa-mcp/**` e a
  allowlist explícita de lógica pura (vazia desde a #680); critério e
  testes em [`desk/scripts/visual-evidence.mts`](../../desk/scripts/visual-evidence.mts).
  O job roda o script, a allowlist e o grafo da base (checkout em
  `gate-base/`), nunca os da PR (#679): mudar o próprio portão só vale depois
  da mesclagem, e a PR que depende dessa mudança precisa da evidência — o log
  avisa com `nota: esta PR muda o próprio portão`. Sem label de emergência:
  evidência antes/depois é a única saída, como para qualquer tela. Na PR que
  introduz este portão (e em qualquer PR enquanto a base tiver o script
  antigo), a nota não aparece, porque quem roda é o script da base.
- **Capturas moram no branch órfão `evidencias` (#901):** captura de PR nunca
  vai para `evidencias/` no main — o mesmo job `evidência visual` reprova
  arquivo novo ou modificado ali (`desk/scripts/guarda-evidencias.mts`, da
  base). Commita sem trocar de branch na worktree do main:
  `git worktree add /tmp/evidencias-<tema> origin/evidencias`, copie as
  capturas para `/tmp/evidencias-<tema>/evidencias/<tema>/`, depois
  `git -C /tmp/evidencias-<tema> add evidencias/<tema>`,
  `git -C /tmp/evidencias-<tema> commit -m "..."` e
  `git -C /tmp/evidencias-<tema> push origin HEAD:evidencias`; por fim
  `git worktree remove /tmp/evidencias-<tema>`. Linka no corpo da PR por
  `https://raw.githubusercontent.com/FariaDev/summa/<sha-de-40-hex>/evidencias/<tema>/<arquivo>.png`.
- **Evidência de fluxo:** `npm run verify:flow -- <fluxo>` (em `desk/`) abre o
  app real com `LEARNING_DESK_RUNTIME` e `LEARNING_VAULT` temporários e o OpenCode falso, roda o
  fluxo nomeado, tira capturas no claro e no escuro em 900×650 e imprime os
  caminhos e o fim do `desk.log`. `--list` mostra os fluxos; o resto fica em
  `desk/.runtime/verify-flow/`. Use antes de dizer "pronto" quando mexer num
  fluxo, e cole o trecho do log no corpo da PR.

- **Automação fora dos harnesses:** o app só reconhece `DESK_TEST=1` e
  `SUMMA_AGENT=1` como automação; `OPENCODE`, `AI_AGENT` e `CLAUDECODE` de um
  terminal do aluno não contam. Todo script de agente precisa setar
  `SUMMA_AGENT=1`, `LEARNING_DESK_RUNTIME` e `LEARNING_VAULT` temporários.
  Quem esquecer fica sem proteção e pode abrir o cofre real como uso normal; a
  #584 tira a adoção silenciosa do cofre e fecha o resto do buraco.

- **Uma rodada de Electron por máquina:** duas sessões abrindo Electron ao
  mesmo tempo disputam CPU e GPU, e o teste que passa sozinho estoura prazo e
  vira "intermitente". Confira que nenhuma outra sessão ou worktree está com a
  rodada aberta; sobrando um Electron de teste, registre de onde ele veio em
  vez de só matá-lo. Rodada longa vai em segundo plano: uma ferramenta que mata
  o comando por prazo em primeiro plano deixa Electron órfão.
- **Ambiente dos testes de janela:** `pdftotext` (Poppler) instalado; no Linux
  sem sessão gráfica, `xvfb-run -a npm run ui`; no macOS, permissão de Gravação
  de Tela para o processo que roda `screencapture`.
- **Capturas de revisão:** as telas dos testes de janela só saem com
  `MESA_REVIEW_SHOTS=1` (pasta `desk/.runtime/review-shots/<data>/`) ou
  `MESA_REVIEW_SHOTS=<pasta>`. `MESA_KEEP_RUNTIME=1` mantém runtime e capturas
  também no sucesso.
- **Medir antes de mexer:** o corredor grava um tempo por arquivo em
  `desk/.runtime/suite-tempos.jsonl`; `node tests/suite-tempos.mjs` lista os
  mais lentos.
- **Vermelho sem o conserto (#544):** PR de bug (título `SWF(bug)` ou label
  `bug`) roda `desk/scripts/vermelho-sem-conserto.mts` no CI: a produção volta
  à base (merge-base da PR) e só os testes tocados rodam — os
  `desk/tests/*.test.mjs` com `node --test`, os de janela que
  `tests/suite-files.mjs` entrega a `npm run ui`/`npm run hunts`, com nomes
  exatos (`--files`), no máximo 6 arquivos, e o `test:proof` inteiro quando a
  PR só toca `core/*.bend` com `core/laws/**`/`core/proofs/**` (o job instala
  a toolchain do bend para isso). No CI Linux os testes de janela abrem
  Electron sob o Xvfb com espera de prontidão de
  `desk/scripts/xvfb-pronto.sh` (padrão da #738), no setup do job
  `fumaca-opencode`. Teste que
  já existia só conta se ganhou linha de asserção nova (`assert.*(`,
  `assert(...)`, `expect(`, `throw new Error`, `fail(`); mudança só de setup
  não pode reprovar — lei e prova do núcleo contam sempre. O veredito é dos
  dois lados (#678): vermelho só quando o teste falha com a produção da base
  **e** passa com a da PR (a confirmação roda só o que falhou na base, depois
  de devolver a produção da PR à árvore). O check tem três saídas:
  `VERMELHO SEM O CONSERTO: ok` (falhou sem ela e passou com ela; exit 0),
  `VERMELHO SEM O CONSERTO: reprovado` (todos verdes sem ela, falha também com
  ela, ou PR de bug sem teste nenhum tocado; exit 1) e `SÓ CARGA` (nenhum
  teste rodou — não carrega, pulou, só removeu teste, não ganhou asserção ou
  bend ausente; exit 0, confira à mão). O resumo registra a duração dos testes
  Node, das provas e de janela e quais ficaram fora do limite. A label
  `sem-teste-vermelho` é a saída de emergência, mas só com a linha
  `Motivo sem-teste-vermelho: <texto>` no corpo da PR — o workflow confere o
  corpo e reprova sem ela (#682). Hoje é informativo; antes de virar
  obrigatório, o workflow precisa rodar o **script da base**, não o da PR,
  porque a PR pode editar o próprio check — isso ainda não vale.
- **Mutantes do diff (#546):** Stryker só nos arquivos de produção que a PR
  alterou, nas linhas do diff e com os `desk/tests/*.test.mjs` que importam cada
  arquivo. O comando é
  `cd desk && node scripts/mutantes-do-diff.mts --base origin/main`; o Stryker
  fica atrás de `scripts/stryker-casca.mts` (devDependency) e a parte pura roda
  com `node --test --test-concurrency=2 tests/mutantes-do-diff.test.mjs`, sem
  instalar nem abrir Stryker. Teto de 10 min e 120 linhas alteradas por rodada;
  acima disso as linhas (e os mutantes) entram por amostra determinística e o
  placar diz. O job `.github/workflows/mutantes-do-diff.yml` é informativo e
  atualiza um comentário na PR com os sobreviventes em arquivo:linha; vira
  required só depois da avaliação de 2 semanas, e por enquanto não reprova.
  **No Mac, o Stryker pesado roda só no CI**; não rode nem um arquivo local.

- **Modelos Tear:** invariantes sobre o código real (`tear/turno.tear.ts` —
  entrega/recuperação do turno; `tear/fila.tear.ts` — fila do chat lateral)
  rodam no CI no job separado `modelos Tear` (`.github/workflows/tear.yml`,
  ubuntu-26.04, Bun 1.4.5 pelo `oven-sh/setup-bun` fixado por SHA,
  `@anomaly/tear` 0.3.0 exato no `tear/package.json` com `bun.lock`). Ficam
  fora do `npm test` do desk (o `npm ci` dele não exige Bun) e fora dos
  checks obrigatórios da main: o vermelho aparece na PR para leitura, sem
  travar a mesclagem — por isso o job não usa `continue-on-error`. Cada
  rodada roda os dois modelos com a seed fixa 424242 e de novo com uma seed
  aleatória sorteada no passo e registrada no log. Local, com Bun isolado:
  `cd tear && bun install --frozen-lockfile && npx tear test fila.tear.ts
  --runs 200 --seed 424242` (passo a passo em `tear/README.md`). Falha
  imprime o caso mínimo e um token `tpbt1_…`: o replay de um caso é o
  comando `--replay <token>` impresso; o da busca inteira é repetir com a
  `--seed N` da rodada. O `knownBug` do turno mascara o bug real do #904 e
  sai quando a #904 mesclar.
- **Banco de memória:** quem mudar o leitor de PDF mede com
  `SUMMA_MEMORY_BASELINE=1` (`tests/hunt-memory.mjs`) e baixa o teto da
  plataforma para o valor novo com uns 15% de folga.
