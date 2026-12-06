# Summa — instruções para agentes

Mesa de referências local (Electron) ao lado do Xournal++. Código em `desk/` (app), `core/` (núcleo Bend) e `visual-check/` (captura macOS). Fale com o usuário no idioma dele.

## Regras invioláveis

- **Não altere os defaults de `desk/config.cjs`.** A mesa do autor já está no jeito dele; para outra pessoa, personalize o `config.json` **dela**. Prefira `config.json` a editar `renderer.mjs` / `index.html`.
- **Não altere PDFs nem materiais de curso.**
- **Não publique** sessões JSONL, credenciais dos motores, capturas com material de curso, nem o bundle `Summa.app`. O runtime fica em `desk/.runtime/` e não é versionado.
- **Dois apps:** a Mesa e um programa de escrita (Xournal++ por padrão; o Conferir aceita outra janela, e o app escolhido fica no estado de interface, fora do `config.json`). **Não implemente canvas de tinta na Mesa.**
- **Chat avulso mora na aba Livre da Mesa** (sessões e leitores da Mesa para estudo avulso, geração revisada de PDF e criação de matéria; aprovada pelo usuário em 2026-10-06). O app Conversa (`chat/`) foi aposentado na #50: o código está só na tag local `conversa-final`, e não volta a existir um segundo app de chat.
- **Regra que custaria algo ao aluno mora no núcleo Bend**, com leis em `core/laws/` e provas em `core/proofs/` que fecham; os artefatos regenerados (`desk/src/generated/*`) vão commitados. Isso vale para invariante de domínio e para regra de interface com consequência ("a resposta certa não aparece antes da resposta"). A pergunta é "a lei diz algo que o código sozinho não diz, e a quebra custaria algo ao aluno?". O que a lei só repetiria (classe CSS, `tabindex`, ordem de nós, texto, rótulo, posição) fica em JS com teste ([ADR 0003](docs/adr/0003-bend-pelo-que-a-lei-prova.md)).
- **Passe pelos portões** abaixo antes de dar algo por pronto. O Conferir captura a janela do Xournal++ no macOS (`screencapture`) e no Windows (PowerShell); o helper `visual-check` é só macOS.

## Portões (em `desk/`)

```sh
npm ci && npm run setup && npm start   # computador novo
npm run verify:bend                    # toolchain pinada: build + provas; o hook pre-push o roda
MESA_GATE_CACHE=0 npm test             # sem o cache por conteúdo do portão
npm run hunts                          # tests/hunt-*.mjs, 2 por vez
npm run ui                             # testes de janela; `npm run ui -- composer,calc` filtra
```

`git push --no-verify` é só a saída de emergência. Detalhe em [`docs/agents/portoes.md`](docs/agents/portoes.md).

## Onde mora cada camada

1. Núcleo: `core/*.bend` com `core/laws/` e `core/proofs/`.
2. Artefato gerado: `desk/src/generated/*.core.js`.
3. Aplicador: `desk/src/*.mjs` cola no DOM; `desk/*-host.cjs` e `desk/main.cjs` ligam o resto.
4. IPC: `desk/preload.cjs` e os handlers `ipcMain`.
5. Testes: `desk/tests/`, cobrindo o núcleo e o aplicador.

Antes de mexer numa feature, ache os arquivos dela com `rg -l "termo" core desk` (o nome do núcleo repete no artefato, no aplicador e nos testes).

## Código

- **TypeScript em `desk/`:** módulo novo do processo principal ou de script nasce em `.mts` dentro de `desk/src/` ou `desk/scripts/` (só tipos apagáveis pelo Node, `erasableSyntaxOnly`; não crie `.mts` na raiz de `desk/`, pois o updater 0.5.0 só aceita `.cjs`/`.mjs` lá). Não crie novos `.cjs`, `.js` nem `.mjs` só-Node: a lista legada em `desk/scripts/js-legacy-files.json` só encolhe (`desk/tests/js-ratchet.test.mjs`). Converta um arquivo antigo para `.mts` só quando ele for reescrito de verdade por outro motivo — não faça reescritas mecânicas arquivo por arquivo. Módulos de renderer em `desk/src/**/*.mjs` continuam `.mjs` com `// @ts-check` (o Electron carrega o HTML direto do fonte sem bundler) e entram sem erros de `strictNullChecks` (`desk/scripts/strict-null-debt.json` só encolhe).
- Função de 4 a 20 linhas, com early return e no máximo 2 níveis de indentação, como **meta** para código novo e reescrito, não como lei: não quebre função coesa só para bater o número. O teto de linhas por arquivo é do `desk/tests/file-size.test.mjs`.
- Uma responsabilidade por módulo.
- Nomes específicos, fáceis de achar com `rg`: nada de `data`, `handler`, `manager`, `utils`.
- Sem duplicação: o que os dois motores dividem sai de uma fonte só (como os `guide.mjs`).
- Mensagem de erro com o valor recebido e o formato esperado, sem caminho pessoal nem segredo.
- Comentário diz o porquê e cita o ticket ou commit; não o apague em refactor. Comentário que repete o código sai.
- Função pública ganha JSDoc com tipos, intenção e um exemplo.
- Função nova ganha teste; toda correção ganha teste de regressão.
- I/O externo nos testes entra por fakes com nome (como `fake-opencode.mjs`), não por stubs inline.
- Dependência entra por parâmetro ou acessor (o padrão dos `*-host.cjs`); biblioteca de terceiros fica atrás de uma casca da Mesa. Host criado antes de outro recebe a função dele por wrapper, nunca por valor (TDZ); o main entrega o estado vivo aos hosts pelo objeto `live`.
- Não rode formatador no repositório inteiro: apagaria o `git blame` e colidiria com os tickets abertos. Mantenha o estilo do arquivo.

## Interface

- Sem sobretítulo (o rótulo pequeno acima do título) e sem subtítulo desnecessário. Texto que não é necessário não entra: antes de pôr uma frase na tela, pergunte o que a pessoa perderia sem ela.

## Mais detalhe (leia só quando o trabalho pedir)

- [`docs/agents/release.md`](docs/agents/release.md): publicar versão e comportamento do updater.
- [`docs/agents/customizar.md`](docs/agents/customizar.md): `config.json`, schema `desk` e exemplos de pedido.
- [`docs/agents/portoes.md`](docs/agents/portoes.md): cache do portão, hunts, ui e capturas.
- Fluxo de estudo: [`desk/README.md`](desk/README.md). Conferir Xournal++: [`visual-check/README.md`](visual-check/README.md).
- Contexto de usuário novo: [`README.md`](README.md), [`desk/SETUP.md`](desk/SETUP.md) e [`desk/config.example.json`](desk/config.example.json).

## Agent skills

### Issue tracker

Issues vivem no GitHub Issues de `FariaDev/summa` (remote `origin`), via `gh`. See `docs/agents/issue-tracker.md`.

### Triage labels

Vocabulário padrão: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: um `CONTEXT.md` e `docs/adr/` na raiz. See `docs/agents/domain.md`.
