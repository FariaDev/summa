// Build do site: escolha dos instaladores, preenchimento do template e as duas páginas.
// Rode com: node --test site/test/*.test.mjs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, readFile, rm, stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {pickDownloads, RELEASES_PAGE} from '../lib/downloads.mjs';
import {llmsTxt} from '../lib/llms.mjs';
import {fill, fillStrings, downloadStrings, scriptStrings} from '../lib/render.mjs';
import {build} from '../build.mjs';
import {ESTREITA, LARGA, curva} from '../src/assets/js/curva.js';
import {vale, visivel} from '../src/assets/js/estados.js';

const here = dirname(fileURLToPath(import.meta.url));
const fixture = join(here, 'fixtures/releases.json');
const releases = JSON.parse(await readFile(fixture, 'utf8'));

test('cada sistema pega o instalador da Release publicada mais nova que o tem', () => {
  const got = pickDownloads(releases);
  assert.equal(got.latest, 'v2.1.0', 'vale a maior versão 2, não a primeira da lista');
  assert.deepEqual(got.mac, {version: '2.1.0', file: 'Summa-2.1.0.dmg', url: 'https://example.test/Summa-2.1.0.dmg', size: 10_480_000});
  assert.equal(got.win.file, 'Summa-Setup-2.0.0.exe', 'o Windows volta para a Release 2 que tem o .exe');
  assert.equal(got.linux.file, 'Summa-2.1.0-x86_64.AppImage');
});

test('a versão antiga (1.x) nunca é oferecida, mesmo marcada como latest', () => {
  const antigas = releases.filter((release) => release.tag_name.startsWith('v1.'));
  assert.deepEqual(pickDownloads(antigas), {latest: '', mac: null, win: null, linux: null});
});

test('sem a lista do GitHub ou sem versão nova, o botão vai à lista de Releases, não à latest', () => {
  assert.equal(RELEASES_PAGE, 'https://github.com/FariaDev/summa/releases');
});

test('pickDownloads recusa o que não é a lista da API', () => {
  assert.throws(() => pickDownloads({message: 'Not Found'}), /esperava a lista/);
});

test('fill troca as chaves e acusa as que faltam', () => {
  assert.equal(fill('<a href="{{base}}x">{{nav.demo}}</a>', {base: '../', 'nav.demo': 'Try'}), '<a href="../x">Try</a>');
  assert.throws(() => fill('{{a}} {{b}} {{a}}', {}), /chaves sem texto: a, b/);
});

test('fillStrings preenche o instalador dentro de um texto; scriptStrings só leva os js.*', () => {
  assert.deepEqual(fillStrings({a: 'Baixe o {{dl.mac.file}}.'}, {'dl.mac.file': 'Summa.dmg'}), {a: 'Baixe o Summa.dmg.'});
  assert.deepEqual(JSON.parse(scriptStrings({'js.reveal': 'Revelar', 'nav.faq': 'Perguntas'})['js.json']), {reveal: 'Revelar'});
});

test('downloadStrings cai na página de Releases quando falta o instalador', () => {
  const strings = {'dl.missing.mac': 'o instalador', 'dl.missing.win': 'o instalador', 'dl.missing.linux': 'o AppImage'};
  const got = downloadStrings(pickDownloads(releases.slice(-1)), strings, RELEASES_PAGE);
  assert.equal(got['dl.mac.href'], RELEASES_PAGE);
  assert.equal(got['dl.linux.file'], 'o AppImage');
  const full = downloadStrings(pickDownloads(releases), strings, RELEASES_PAGE);
  assert.equal(full['dl.win.file'], '<b>Summa-Setup-2.0.0.exe</b>');
});

test('o JSON embutido não fecha o <script> antes da hora', () => {
  const got = downloadStrings({latest: '</script><x>', mac: null, win: null, linux: null}, {}, RELEASES_PAGE);
  assert.ok(!got['dl.json'].includes('</'));
  assert.equal(JSON.parse(got['dl.json']).latest, '</script><x>');
});

// Monta o site numa pasta temporária e entrega as duas páginas e um leitor de arquivos.
async function comBuild(args, usa) {
  const out = await mkdtemp(join(tmpdir(), 'summa-site-'));
  const le = (arquivo) => readFile(join(out, arquivo), 'utf8');
  try {
    await build({out, releases: fixture, offline: false, ...args});
    await usa({out, le, pt: await le('index.html'), en: await le('en/index.html')});
  } finally {
    await rm(out, {recursive: true, force: true});
  }
}

test('o tamanho de cada instalador vem do arquivo da Release', () => comBuild({}, async ({pt, en}) => {
  assert.match(pt, /Summa-2\.1\.0\.dmg<\/b><\/a> \(10,5 MB\)\./);
  assert.match(en, /Summa-2\.1\.0\.dmg<\/b><\/a> \(10\.5 MB\)\./);
  assert.match(pt, /AppImage<\/b><\/a> \(x86_64, 91 MB\)/);
  assert.match(pt, /Summa-Setup-2\.0\.0\.exe<\/b><\/a>\./, 'sem o tamanho na API, o texto fica sem ele');
}));

test('build monta as páginas PT e EN, com os links das Releases', () => comBuild({}, async ({out, le, pt, en}) => {
  assert.match(pt, /<html lang="pt-BR">/);
  assert.match(en, /<html lang="en">/);
  assert.match(pt, /href="assets\/style\.css"/);
  assert.match(en, /href="\.\.\/assets\/style\.css"/);
  assert.match(pt, /href="https:\/\/example\.test\/Summa-2\.1\.0\.dmg"><b>Summa-2\.1\.0\.dmg<\/b>/);
  assert.match(en, /<link rel="canonical" href="https:\/\/fariadev\.github\.io\/summa\/en\/">/);
  assert.ok(!/\{\{|undefined|NaN/.test(pt + en), 'nenhuma chave sobra e nenhuma conta dá em nada');
  await stat(join(out, '.nojekyll'));
  for (const [, arquivo] of pt.matchAll(/(?:href|src)="(assets\/[^"]+)"/g)) await stat(join(out, arquivo));
  for (const [, modulo] of (await le('assets/js/main.js')).matchAll(/from '\.\/([^']+)'/g)) await stat(join(out, 'assets/js', modulo));
}));

test('os dois idiomas têm as mesmas chaves, as mesmas variáveis e as mesmas marcas de demonstração', async () => {
  const [pt, en] = await Promise.all(['pt', 'en'].map(async (l) => JSON.parse(await readFile(join(here, `../src/strings/${l}.json`), 'utf8'))));
  assert.deepEqual(Object.keys(en), Object.keys(pt));
  const marcas = (texto) => (texto.match(/\{\{?[\w.]+\}?\}|data-[a-z]+="[^"]*"|<\/?[a-z]+/g) || []).sort().join(' ');
  for (const chave of Object.keys(pt)) if (chave !== 'nav.lang') assert.equal(marcas(en[chave]), marcas(pt[chave]), `marcas de ${chave}`);
  assert.doesNotMatch(Object.values(en).join(' '), /\bsen\b|\btg\b|\d,\d(?![,)\d ])/, 'função e decimal em português no texto inglês');
});

test('site só oferece o Claude pelo Claude Agent do OpenCode, avisa Apple Silicon (#579) e diz por que conectar uma conta (#632)', () => comBuild({}, ({pt, en}) => {
  for (const page of [pt, en]) {
    assert.match(page, /Claude Agent/);
    assert.match(page.slice(page.indexOf('id="instalar"')), /Apple Silicon/, 'o passo do macOS avisa a arquitetura');
    assert.equal((page.match(/<details open>/g) || []).length, 1, 'só a primeira pergunta vem aberta');
  }
  assert.ok(pt.indexOf('o tutor usa um modelo de IA') > pt.indexOf('id="conectar"') && pt.indexOf('o tutor usa um modelo de IA') < pt.indexOf('data-tab="free"'), 'a frase vem antes das abas');
}));

test('a promessa do tutor: ajuda como a pessoa pedir; só segura no treino', () => comBuild({}, ({pt, en}) => {
  assert.doesNotMatch(pt, /não dá a resposta|antes de você/);
  assert.doesNotMatch(en, /won’t give you the answer|before you do/);
}));

test('a página não chama outro servidor: fontes, estilo e script vêm do próprio site', () => comBuild({}, async ({out, le, pt}) => {
  for (const [, fonte] of (await le('assets/style.css')).matchAll(/url\((fonts\/[^)]+)\)/g)) await stat(join(out, 'assets', fonte));
  assert.doesNotMatch(await le('assets/style.css'), /url\(["']?https?:|@import/);
  assert.deepEqual([...pt.matchAll(/<(?:script|link rel="(?:stylesheet|preload|icon)")[^>]*(?:src|href)="(https?:[^"]+)"/g)], []);
}));

test('demonstração: cada trecho só depende de estados que existem, e o começo já vem visível no HTML', () => comBuild({}, ({pt}) => {
  const comeco = {mat: 'calc', aba: 'lista', fase: -1, pensa: false, scan: false, leu: false, livres: 0};
  const estado = visivel(comeco), extras = ['fis', 'alg', 'apostila', 'graf', 'reta'];
  for (const [tag, condicao] of pt.matchAll(/<[^>]*data-se="([^"]+)"[^>]*>/g)) {
    for (const nome of condicao.split(' ')) assert.ok(nome.replace('!', '') in estado || extras.includes(nome), `estado desconhecido: ${nome}`);
    assert.equal(/ hidden/.test(tag), !vale(condicao, estado), `hidden inicial de ${tag}`);
  }
}));

test('demonstração: a resposta certa só aparece depois de respondida ou pedida', () => {
  const base = {mat: 'calc', aba: 'lista', fase: 0, pensa: false, scan: false, leu: false, livres: 0};
  const v = (mais) => visivel({...base, ...mais});
  assert.ok(!v({}).corr && !v({}).r2 && !v({}).r3);
  assert.ok(!v({fase: 1, pensa: true}).corr, 'enquanto o tutor pensa, a folha não muda');
  assert.ok(v({fase: 1}).corr && !v({fase: 1}).r2);
  assert.ok(v({fase: 2}).r2 && v({fase: 3}).r3 && !v({fase: 3}).corr);
});

test('a curva fica dentro da altura do desenho e vira outra sem salto', () => {
  const alturas = (linha) => linha.split(/[ML]/).slice(1).map((p) => Number(p.split(' ')[1]));
  for (const medidas of [LARGA, ESTREITA]) for (const m of ['calc', 'fis', 'alg']) {
    const ys = alturas(curva(medidas, m).linha);
    assert.ok(Math.min(...ys) > 76 && Math.max(...ys) < medidas.H, `${m}: não invade o menu do topo`);
  }
  assert.equal(curva(LARGA, 'fis', 'calc', 0).linha, curva(LARGA, 'calc').linha);
  assert.equal(curva(LARGA, 'fis', 'calc', 1).linha, curva(LARGA, 'fis').linha);
});

test('build --offline aponta todo download para a página de Releases', async () => {
  const out = await mkdtemp(join(tmpdir(), 'summa-site-'));
  try {
    await build({out, releases: null, offline: true});
    const pt = await readFile(join(out, 'index.html'), 'utf8');
    assert.match(pt, new RegExp(`Baixe o <a href="${RELEASES_PAGE}">AppImage na página de Releases</a>`));
    const llms = await readFile(join(out, 'llms.txt'), 'utf8');
    assert.ok(llms.includes(`](${RELEASES_PAGE})`), 'offline: o llms.txt aponta para a página de Releases');
  } finally {
    await rm(out, {recursive: true, force: true});
  }
});

test('llms.txt (PT e EN), robots.txt e sitemap.xml gerados das strings e das Releases', async () => {
  const out = await mkdtemp(join(tmpdir(), 'summa-site-'));
  try {
    await build({out, releases: fixture, offline: false});
    const pt = JSON.parse(await readFile(join(here, '../src/strings/pt.json'), 'utf8'));
    const en = JSON.parse(await readFile(join(here, '../src/strings/en.json'), 'utf8'));
    const llmsPt = await readFile(join(out, 'llms.txt'), 'utf8');
    const llmsEn = await readFile(join(out, 'en/llms.txt'), 'utf8');
    assert.ok(llmsPt.startsWith('# Summa\n\n> '), 'título e resumo abrem o arquivo');
    assert.ok(llmsPt.includes(`> ${pt['meta.description']}`), 'o resumo é a meta.description do PT');
    assert.ok(llmsEn.includes(`> ${en['meta.description']}`), 'o resumo EN vem da meta.description do EN');
    assert.ok(llmsPt.includes('[Summa-2.1.0.dmg](https://example.test/Summa-2.1.0.dmg)'), 'download do macOS da fixture, com a versão');
    assert.ok(llmsPt.includes('[Summa-Setup-2.0.0.exe](https://example.test/Summa-Setup-2.0.0.exe)'), 'download do Windows volta para a Release que o tem');
    assert.ok(llmsPt.includes('[Summa-2.1.0-x86_64.AppImage](https://example.test/Summa-2.1.0-x86_64.AppImage)'), 'download do Linux da fixture');
    assert.match(llmsPt, /^Base URL: https:\/\/fariadev\.github\.io\/summa\/$/m, 'Base URL da raiz');
    assert.match(llmsEn, /^Base URL: https:\/\/fariadev\.github\.io\/summa\/en\/$/m, 'Base URL do inglês');
    for (const [nome, texto] of [['PT', llmsPt], ['EN', llmsEn]]) {
      const urls = [...texto.matchAll(/\]\(([^)]+)\)/g)].map((m) => m[1]);
      assert.ok(urls.length > 0, `o llms.txt ${nome} tem links`);
      assert.deepEqual(urls.filter((u) => !u.startsWith('https://')), [], `todo link do llms.txt ${nome} é absoluto`);
    }
    for (const url of [
      'https://github.com/FariaDev/summa',
      'https://github.com/FariaDev/summa/releases',
      'https://github.com/FariaDev/summa/blob/main/README.md',
      'https://github.com/FariaDev/summa/blob/main/CHANGELOG.md',
    ]) assert.ok(llmsPt.includes(`](${url})`), `link presente: ${url}`);
    assert.ok(llmsEn.includes('](https://github.com/FariaDev/summa/blob/main/README.en.md)'), 'o EN aponta o README em inglês');
    const robots = await readFile(join(out, 'robots.txt'), 'utf8');
    assert.match(robots, /^User-agent: \*$/m, 'robots libera tudo');
    assert.match(robots, /^Sitemap: https:\/\/fariadev\.github\.io\/summa\/sitemap\.xml$/m, 'robots aponta o sitemap');
    const sitemap = await readFile(join(out, 'sitemap.xml'), 'utf8');
    assert.ok(sitemap.includes('<loc>https://fariadev.github.io/summa/</loc>'), 'o sitemap lista o PT');
    assert.ok(sitemap.includes('<loc>https://fariadev.github.io/summa/en/</loc>'), 'o sitemap lista o EN');
    assert.ok(sitemap.includes('hreflang="pt-BR"') && sitemap.includes('hreflang="en"'), 'alternates dos dois idiomas');
    // Vem da fonte: resumo trocado e pergunta nova nas strings aparecem sem tocar no gerador.
    const comExtra = {...pt, 'meta.description': 'RESUMO DA FONTE DE TESTE', 'faq.extra': 'Pergunta extra?', 'faq.extraText': 'Resposta extra.'};
    const gerado = llmsTxt({strings: comExtra, downloads: pickDownloads(releases), baseUrl: 'https://fariadev.github.io/summa/', readme: 'README.md', releasesPage: RELEASES_PAGE});
    assert.ok(gerado.includes('> RESUMO DA FONTE DE TESTE'), 'o resumo troca com a string');
    assert.ok(gerado.includes('[Pergunta extra?](https://fariadev.github.io/summa/#perguntas): Resposta extra.'), 'pergunta nova ganha linha absoluta automaticamente');
  } finally {
    await rm(out, {recursive: true, force: true});
  }
});

test('a página diz ao Google e aos links compartilhados o que é, e não oferece o Ambitus', async () => {
  const out = await mkdtemp(join(tmpdir(), 'site-'));
  try {
    await build({out, releases: fixture});
    for (const [arquivo, breve] of [['index.html', 'em breve'], ['en/index.html', 'coming soon']]) {
      const html = await readFile(join(out, arquivo), 'utf8');
      const ficha = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
      assert.equal(ficha['@type'], 'SoftwareApplication');
      const titulo = html.match(/<title>(.*?)<\/title>/)[1];
      assert.ok(html.includes(`property="og:title" content="${titulo}"`), 'título do link igual ao da página');
      assert.ok(html.includes(`Ambitus (${breve})`));
      assert.doesNotMatch(html, /href="[^"]*ambitus/i, 'sem link enquanto o Ambitus não sai');
    }
    for (const nome of ['icone-96.png', 'icone-180.png']) await stat(join(out, 'assets', nome));
  } finally { await rm(out, {recursive: true, force: true}); }
});
