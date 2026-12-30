# Summa — instruções para agentes

Mesa de estudo local (Tauri 2) ao lado do Xournal++. O app fica em `app/` e o site em `site/`. A versão antiga (Electron, `desk/`) saiu na 2.0.0: está na tag `v1.5.4`.

## Regras do produto

- **Não altere os defaults de configuração** (`app/src-tauri/src/config.rs`): são a mesa do autor. Para outra pessoa, personalize o `config.json` **dela** ([`docs/agents/customizar.md`](docs/agents/customizar.md)).
- **Não altere PDFs nem materiais de curso.**
- **Não publique** conversas, credenciais, capturas com material de curso nem livros: o repositório é público.
- **Dois apps:** a Summa e um programa de escrita (Xournal++ por padrão). A escrita à mão é dele: não implemente canvas de tinta na Summa.
- **Regra que custaria algo ao aluno mora no núcleo Bend** (`app/scripts/provas-bend/`), com lei e prova; o que a lei só repetiria fica em JS com teste ([ADR 0003](docs/adr/0003-bend-pelo-que-a-lei-prova.md)).

## Verificar (em `app/`)

```sh
npm ci
node --test tests/<nome>.test.mjs   # um arquivo de teste
npm test && npm run check && npm run verify:fidelidade
npm run leis:conferir               # o código gerado bate com as leis; precisa do bend
npm run test:proof                  # as provas fecham; precisa do bend
```

- O CI (`app-testes`) roda tudo no macOS, Windows e Linux. Em trabalho em curso, rode só os testes da área.
- **Nunca use dados reais do aluno.** Script que abre o app passa por `scripts/isolamento-captura.mjs`, e `cargo test` roda com `HOME` temporário: sem isso o app lê e grava na pasta de dados de verdade.
- Encerre processos pelo PID que você lançou, nunca por nome.
- Mudança de tela se confere na tela, nos temas claro e escuro, em português e inglês.
- Teste de correção falha sem ela e passa com ela.

## Código

- Em `casca.html`, só o bloco do shim é gerado: mude o shim, ou o módulo de `casca-real/src/` que ele embute, e rode `node scripts/gerar-shim-casca.mjs`. O HTML das telas se edita ali.
- `casca-real/src/generated/` sai das leis: mude a fonte, a lei e a prova, e rode `npm run leis:gerar`.
- Arquivo de `casca-real/src/` que muda em relação à 1.5.3 entra em `scripts/liberados-redesenho.json`; `npm run verify:fidelidade` cobra.
- Mensagem de erro traz o valor recebido e o formato esperado, sem caminho pessoal nem segredo.
- Comentário diz o porquê; preserve-o em refactor.
- Não rode formatador no repositório inteiro: apagaria o `git blame`.

## Interface

- Sem sobretítulo (o rótulo pequeno acima do título) e sem subtítulo desnecessário. Antes de pôr uma frase na tela, pergunte o que a pessoa perderia sem ela.

## Mais detalhe (leia só quando o trabalho pedir)

- [`app/README.md`](app/README.md): mapa das pastas. [`app/SETUP.md`](app/SETUP.md): instalar e rodar.
- [`docs/agents/release.md`](docs/agents/release.md): publicar uma versão.
- [`docs/agents/customizar.md`](docs/agents/customizar.md): `config.json` e exemplos de pedido.
- [`docs/agents/issue-tracker.md`](docs/agents/issue-tracker.md), [`triage-labels.md`](docs/agents/triage-labels.md) e [`domain.md`](docs/agents/domain.md): issues, labels e vocabulário (`CONTEXT.md`, `docs/adr/`).
