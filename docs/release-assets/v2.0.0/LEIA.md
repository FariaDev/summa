# Imagens da 2.0.0

O banner e as capturas dos dois READMEs, em claro e escuro, em português e inglês.

- `app-*.png` (2880×1800): `src/shoot-app.mjs` abre a interface de verdade no Chromium, com o Rust trocado pelo apoio dos testes do app. Matérias, conversa e PDFs (`src/pdfs.mjs`) são inventados. Os três botões da janela do Mac, que quem desenha é o sistema, entram por cima.
- `banner-readme-*.png` (2560×960): `src/render-banner.mjs` usa a marca, a frase e a curva do site.

Precisa do Playwright (`playwright`) ao alcance da pasta em que você roda ou no `NODE_PATH`:

```sh
(cd app && npm ci && npm run copiar-pdfjs && npx vite build --outDir /tmp/summa-dist)
node docs/release-assets/v2.0.0/src/shoot-app.mjs --dist /tmp/summa-dist
node docs/release-assets/v2.0.0/src/render-banner.mjs
```
