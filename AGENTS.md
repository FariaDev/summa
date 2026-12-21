# Summa — instruções para agentes

Mesa de referências local (Electron) ao lado do Xournal++. Código em `desk/` (app), `core/` (núcleo Bend) e `visual-check/` (captura, só macOS).

## Regras do produto

- **Não altere os defaults de `desk/config.cjs`:** são a mesa do autor, já do jeito dele. Para outra pessoa, personalize o `config.json` **dela**, e prefira `config.json` a editar `renderer.mjs` / `index.html`.
- **Não altere PDFs nem materiais de curso.**
- **Não publique** sessões JSONL, credenciais dos motores, capturas com material de curso, nem o bundle `Summa.app`: o repositório é público. O runtime fica em `desk/.runtime/` e não é versionado.
- **Dois apps:** a Mesa e um programa de escrita (Xournal++ por padrão; o Conferir aceita outra janela, e o app escolhido fica no estado de interface, fora do `config.json`). A escrita à mão é dele: não implemente canvas de tinta na Mesa.
- **Chat avulso mora na aba Livre da Mesa;** não crie um segundo app de chat.
- **Regra que custaria algo ao aluno mora no núcleo Bend**, com leis em `core/laws/` e provas em `core/proofs/` que fecham; os artefatos regenerados (`desk/src/generated/*`) vão commitados. Isso vale para invariante de domínio e para regra de interface com consequência ("a resposta certa não aparece antes da resposta"). A pergunta é "a lei diz algo que o código sozinho não diz, e a quebra custaria algo ao aluno?". O que a lei só repetiria (classe CSS, `tabindex`, ordem de nós, texto, rótulo, posição) fica em JS com teste ([ADR 0003](docs/adr/0003-bend-pelo-que-a-lei-prova.md)).

## Portões (em `desk/`)

```sh
npm ci && npm run setup && npm start   # computador novo
node --test tests/<nome>.test.mjs      # um arquivo de teste
npm run verify:bend                    # toolchain pinada: build + provas; o hook pre-push o roda
MESA_GATE_CACHE=0 npm test             # sem o cache por conteúdo do portão
npm run hunts                          # tests/hunt-*.mjs, 2 por vez
npm run ui                             # testes de janela; `npm run ui -- composer,calc` filtra
npm run verify:flow -- <fluxo>         # abre o app isolado, roda o fluxo e tira capturas; `--list` mostra os fluxos
```

- Mudança num fluxo ou numa tela só está pronta com `verify:flow` ou captura: teste verde não mostra a tela quebrada.
- Enquanto trabalha, rode só a suíte da área que mexeu; a tabela de filtros está em [`docs/agents/portoes.md`](docs/agents/portoes.md).
- Uma rodada de Electron por vez na máquina, contando outras sessões e worktrees: duas disputam CPU e geram falha intermitente.
- Script seu que abre o app precisa de `SUMMA_AGENT=1` e de `LEARNING_DESK_RUNTIME` e `LEARNING_VAULT` temporários; sem isso ele pode abrir o cofre real do aluno.
- `git push --no-verify` é só a saída de emergência.

## Código

- O nome de uma feature do núcleo (`core/<nome>.bend`) se repete no artefato gerado, no aplicador (`desk/src/`) e nos testes: `rg -l "termo" core desk` acha tudo.
- Módulo novo de Node/script nasce em `.mts` em `desk/src/` ou `desk/scripts/`; converta legado só ao reescrever por outro motivo. Renderer (`desk/src/**/*.mjs`) segue `.mjs` com `// @ts-check`, porque o Electron o carrega sem build.
- O que os dois motores dividem sai de uma fonte só (como os `guide.mjs`).
- Mensagem de erro traz o valor recebido e o formato esperado, sem caminho pessoal nem segredo.
- Comentário diz o porquê e cita o ticket ou commit; preserve-o em refactor.
- Função pública ganha JSDoc com tipos, intenção e um exemplo.
- Função nova ganha teste; correção ganha teste de regressão. I/O externo nos testes entra por fakes com nome (como `fake-opencode.mjs`).
- Dependência entra por parâmetro ou acessor (o padrão dos `*-host.cjs`); biblioteca de terceiros fica atrás de uma casca da Mesa. Host criado antes de outro recebe a função dele por wrapper, nunca por valor (TDZ); o main entrega o estado vivo aos hosts pelo objeto `live`.
- Não rode formatador no repositório inteiro: apagaria o `git blame` e colidiria com os tickets abertos.

## Interface

- Sem sobretítulo (o rótulo pequeno acima do título) e sem subtítulo desnecessário. Antes de pôr uma frase na tela, pergunte o que a pessoa perderia sem ela.

## Mais detalhe (leia só quando o trabalho pedir)

- [`docs/agents/portoes.md`](docs/agents/portoes.md): portões, filtros por área, evidência visual exigida nas PRs e falhas do CI.
- [`docs/agents/release.md`](docs/agents/release.md): publicar versão e comportamento do updater.
- [`docs/agents/customizar.md`](docs/agents/customizar.md): `config.json`, schema `desk` e exemplos de pedido.
- [`desk/README.md`](desk/README.md): fluxo de estudo. [`visual-check/README.md`](visual-check/README.md): Conferir Xournal++.
- [`README.md`](README.md), [`desk/SETUP.md`](desk/SETUP.md) e [`desk/config.example.json`](desk/config.example.json): usuário novo.

## Agent skills

- Issues e PRs ficam no GitHub, em `FariaDev/summa`, via `gh`: [`docs/agents/issue-tracker.md`](docs/agents/issue-tracker.md).
- Labels de triagem: [`docs/agents/triage-labels.md`](docs/agents/triage-labels.md).
- Vocabulário do domínio em `CONTEXT.md` e decisões em `docs/adr/`: [`docs/agents/domain.md`](docs/agents/domain.md).
