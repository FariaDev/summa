#!/usr/bin/env node
// Monta o site estático em site/dist: a página em português na raiz e a inglesa em
// en/, com os links de download tirados das Releases do GitHub. Sem dependências.
//
//   node site/build.mjs                       # busca as Releases na API
//   node site/build.mjs --releases r.json     # usa uma lista salva (testes)
//   node site/build.mjs --offline             # sem rede: todo botão vai à página de Releases
//   node site/build.mjs --out /tmp/site
import {cp, mkdir, readFile, rm, writeFile} from 'node:fs/promises';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {pickDownloads, RELEASES_PAGE} from './lib/downloads.mjs';
import {fichaDoApp, fill, fillStrings, downloadStrings, scriptStrings} from './lib/render.mjs';
import {llmsTxt} from './lib/llms.mjs';
import {ESTREITA, LARGA, curva, curvaDoRodape, graficoDeG} from './src/assets/js/curva.js';

const SITE_URL = 'https://fariadev.github.io/summa/';
const API = 'https://api.github.com/repos/FariaDev/summa/releases?per_page=100';
const here = dirname(fileURLToPath(import.meta.url));

const LANGS = [
  {code: 'pt', dir: '', base: '', image: 'social-preview.png', hreflang: 'pt-BR', readme: 'README.md'},
  {code: 'en', dir: 'en', base: '../', image: 'social-preview-en.png', hreflang: 'en', readme: 'README.en.md'},
];

function parseArgs(argv) {
  const args = {out: join(here, 'dist'), releases: null, offline: false};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--out') args.out = resolve(argv[++i]);
    else if (argv[i] === '--releases') args.releases = resolve(argv[++i]);
    else if (argv[i] === '--offline') args.offline = true;
    else throw new Error(`argumento desconhecido: ${argv[i]} (esperava --out <pasta>, --releases <arquivo.json> ou --offline)`);
  }
  return args;
}

async function loadReleases({releases, offline}) {
  if (offline) return [];
  if (releases) return JSON.parse(await readFile(releases, 'utf8'));
  const headers = {accept: 'application/vnd.github+json', 'user-agent': 'summa-site-build'};
  if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const res = await fetch(API, {headers});
  if (!res.ok) throw new Error(`API do GitHub respondeu ${res.status} em ${API} (esperava 200 com a lista de Releases)`);
  return res.json();
}

/**
 * O robots.txt da raiz: libera tudo e aponta o sitemap que o build gera junto.
 * @returns {string}
 * @example robotsTxt() // → 'User-agent: *\nAllow: /\n\nSitemap: https://fariadev.github.io/summa/sitemap.xml\n'
 */
function robotsTxt() {
  return `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}sitemap.xml\n`;
}

/**
 * O sitemap.xml: as duas páginas do site, cada uma com o alternate do outro idioma.
 * Sem lastmod — o build não tem uma data estável para afirmar.
 * @returns {string}
 * @example sitemapXml().includes('<loc>https://fariadev.github.io/summa/en/</loc>') // → true
 */
function sitemapXml() {
  const urlDe = (lang) => SITE_URL + (lang.dir ? `${lang.dir}/` : '');
  const alternates = LANGS.map((lang) => `<xhtml:link rel="alternate" hreflang="${lang.hreflang}" href="${urlDe(lang)}"/>`).join('');
  const urls = LANGS.map((lang) => `<url><loc>${urlDe(lang)}</loc>${alternates}</url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join('\n')}\n</urlset>\n`;
}

/** Os desenhos do topo e do rodapé, já no HTML: a página aparece inteira antes do script e sem ele. */
function desenhos() {
  const larga = curva(LARGA), estreita = curva(ESTREITA), rodape = curvaDoRodape();
  return {
    'curva.barras': larga.barras, 'curva.linha': larga.linha, 'curva.barrasP': estreita.barras, 'curva.linhaP': estreita.linha,
    'curva.pe': rodape.barras, 'curva.peLinha': rodape.linha, 'curva.g': graficoDeG(),
  };
}

/**
 * Monta as duas páginas e copia os arquivos. Devolve o que escolheu, para o log e os testes.
 * @param {{out: string, releases: string|null, offline: boolean}} args
 * @example await build({out: 'site/dist', releases: null, offline: true})
 */
export async function build(args) {
  const downloads = pickDownloads(await loadReleases(args));
  // A vitrine do app mora num arquivo próprio e entra no lugar de <!--vitrine-->.
  const [pagina, vitrine] = await Promise.all(['src/page.html', 'src/vitrine.html'].map((nome) => readFile(join(here, nome), 'utf8')));
  const template = pagina.replace('<!--vitrine-->', () => vitrine.trimEnd());
  await rm(args.out, {recursive: true, force: true});
  await mkdir(args.out, {recursive: true});
  await cp(join(here, 'src/assets'), join(args.out, 'assets'), {recursive: true});
  for (const lang of LANGS) {
    const textos = JSON.parse(await readFile(join(here, `src/strings/${lang.code}.json`), 'utf8'));
    const instaladores = downloadStrings(downloads, textos, RELEASES_PAGE);
    const strings = fillStrings(textos, instaladores);
    const pageUrl = SITE_URL + (lang.dir ? lang.dir + '/' : '');
    const page = fill(template, {
      ...strings,
      ...instaladores,
      ...scriptStrings(strings),
      ...desenhos(),
      ...fichaDoApp(strings, {url: pageUrl, image: SITE_URL + 'assets/' + lang.image, releasesPage: RELEASES_PAGE, version: String(downloads.latest || '')}),
      base: lang.base,
      lang: lang.code,
      'meta.url': pageUrl,
      'meta.url.pt': SITE_URL,
      'meta.url.en': SITE_URL + 'en/',
      'meta.image': SITE_URL + 'assets/' + lang.image,
    });
    await mkdir(join(args.out, lang.dir), {recursive: true});
    await writeFile(join(args.out, lang.dir, 'index.html'), page);
    await writeFile(join(args.out, lang.dir, 'llms.txt'), llmsTxt({strings, downloads, baseUrl: pageUrl, readme: lang.readme, releasesPage: RELEASES_PAGE}));
  }
  // O llms.txt de cada idioma saiu no loop; robots e sitemap são um por site e o
  // Pages não gera nenhum dos três sozinho — nascem aqui, das URLs que o build já tem.
  await writeFile(join(args.out, 'robots.txt'), robotsTxt());
  await writeFile(join(args.out, 'sitemap.xml'), sitemapXml());
  // Sem isso, o Pages passa a pasta pelo Jekyll, que pula arquivos e pastas com "_".
  await writeFile(join(args.out, '.nojekyll'), '');
  return downloads;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = parseArgs(process.argv.slice(2));
  const downloads = await build(args);
  for (const os of ['mac', 'win', 'linux']) {
    const item = downloads[os];
    if (item) console.log(`${os}: ${item.file}`);
    else console.warn(`aviso: nenhuma Release tem o instalador de ${os}; o link vai para ${RELEASES_PAGE}`);
  }
  console.log(`site em ${args.out} (versão nova mais recente: ${downloads.latest || 'nenhuma'})`);
}
