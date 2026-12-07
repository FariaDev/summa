# Assets da 1.5.0

Banner e capturas dos dois READMEs, com a Mesa redesenhada (topo com Livros e
Plano, caixa de mensagem com borda, Conferir com nome e, embaixo dela, o "Vai
junto" com o modelo ao lado). Nasceram da pasta `v1.3.0/` (#21), que fica como
estava para as releases antigas. As capturas mostram a tela com as PRs do
redesenho (#354 a #399) já juntas: refaça-as se alguma delas mudar antes da
release.

## Capturas do app

| Arquivo | Tela |
|---|---|
| `app-claro-pt.png` | janela principal, tema claro, interface em português |
| `app-escuro-pt.png` | janela principal, tema escuro, interface em português (acento violeta) |
| `app-claro-en.png` | janela principal, tema claro, interface em inglês |
| `app-escuro-en.png` | janela principal, tema escuro, interface em inglês (acento violeta) |

`src/shoot-app.mjs` usa o harness dos testes de janela (`desk/tests/helpers.mjs`),
o `fake-opencode.mjs` e um runtime temporário. Os PDFs são inventados por
`src/exercise-pdf.mjs` (uma lista de derivadas e um formulário), sem nenhum
material de curso. A janela é 1440×900. A partir da raiz do repositório, com
`desk/node_modules` instalado:

```sh
node docs/release-assets/v1.5.0/src/shoot-app.mjs
```

No Mac com tela Retina o PNG sai em 2880×1800. No Linux sem tela:

```sh
SUMMA_SHOTS_SCALE=2 xvfb-run -a -s "-screen 0 1920x1200x24" node docs/release-assets/v1.5.0/src/shoot-app.mjs
```

`--out /pasta/fora/do/repo` (ou `SUMMA_SHOTS_DIR`) grava fora do repositório,
para uma prova. No Linux o atalho da busca aparece como Ctrl+K; no Mac, ⌘K.
Sem o Ambitus o Linux deixa o Conferir apagado, então o script o mostra ligado,
como no macOS e no Windows.

## Banner

`banner-readme-{claro,escuro}.png` (português, com o lema) e
`banner-readme-en-{claro,escuro}.png` (inglês, com a frase aprovada) saem da
prancheta D de `docs/design/marca/divulgacao.html`. A arte é a mesma da 1.3.0;
só a janela do app troca pela captura desta pasta, sem mexer nas imagens da
marca. Têm 2560×1280 (1280×640 em 2×). Depois das capturas, a partir de `desk/`:

```sh
node_modules/.bin/electron ../docs/release-assets/v1.5.0/src/render-banner.cjs
```

No Linux sem tela, rode sob `xvfb-run -a -s "-screen 0 1920x1200x24"` (como root,
com `--no-sandbox` antes do caminho do script).
