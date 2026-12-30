# Site da Summa

Página estática em PT (raiz) e EN (`en/`), publicada no GitHub Pages pelo
workflow `.github/workflows/site.yml` a cada Release e a cada mudança em `site/`
na `main`. Endereço: https://fariadev.github.io/summa/

## Montar e testar

```sh
node site/build.mjs --offline        # sem rede; downloads vão à página de Releases
node site/build.mjs                  # com as Releases da API (GITHUB_TOKEN opcional)
node --test site/test/*.test.mjs     # build, textos, downloads, roteiro da demonstração e READMEs
node site/test/demo-ui.mjs [pt|en]   # a página no Chromium (precisa do Playwright)
node site/test/a11y-ui.mjs           # contraste, alvos de toque, nomes e títulos
```

O Playwright não vem no repositório: `npm i --no-save --prefix site playwright` e
`npx --prefix site playwright install chromium`. Sem o Chromium dele, aponte `CHROMIUM_PATH` para um Chrome instalado. Para
olhar no navegador, sirva `site/dist` (módulos ES não carregam de `file://`), por
exemplo `npx serve site/dist`.

## Onde mexer

- Textos, inclusive os da demonstração: `src/strings/pt.json` e `en.json` (mesmas chaves, na
  mesma ordem; chave que falta quebra o build). As `js.*` são as que o script usa.
- Estrutura: `src/page.html`; as janelas que imitam o app ficam em `src/vitrine.html` (tela nova no app, mude só lá). Todo o conteúdo já vem no HTML, e a página funciona sem script.
- Demonstração: cada trecho com `data-se="calc r1"` aparece quando todos os estados valem.
  Os estados saem de `src/assets/js/estados.js`; `demo.js` só muda de um para outro.
- Exemplos de Recursos (dúvida, livro, Caderno): `src/assets/js/recursos.js`.
- Curva do topo: `src/assets/js/curva.js`, usada pelo build e pelo navegador.
- Estilo: `src/assets/style.css`. As fontes são servidas daqui; a página não chama outro servidor.
- Imagens de compartilhamento (`social-preview*.png`): refaça quando o título mudar.
- Downloads: `lib/downloads.mjs` procura `Summa-X.Y.Z.dmg`, `Summa-Setup-X.Y.Z.exe` e
  `Summa-X.Y.Z-x86_64.AppImage` nas Releases publicadas e fica com a maior versão de 2 em diante
  (a 1.x é o app antigo, e a 1.5.4 fica como `releases/latest`). Sem nenhuma, o botão leva à
  lista de Releases. A escolha é feita no build, porque o navegador não lê os arquivos anexados
  a uma Release (sem CORS). Se a API falhar, o build falha e o site publicado fica como está.
- `llms.txt` (PT na raiz, EN em `en/`), `robots.txt` e `sitemap.xml`: o build gera os três
  das mesmas fontes (`lib/llms.mjs` usa as strings e os downloads escolhidos); o Pages não gera nenhum.
- Conectar (`connect.*` nos strings) repete o login do app: `setup.tutor.*` e
  `opencodeProviders.*` nos `locales` do app. Mudou o fluxo lá, mude aqui.
- Celular e tablet não recebem instalador: `src/assets/js/os.js` dá `mobile` e
  `pagina.js` troca o botão de baixar por "Mandar para o computador".
- O desenho que deu origem fica em `docs/design/redesign/prototipo/Site.dc.html`.
