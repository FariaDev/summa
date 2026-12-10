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
import {fill, downloadStrings} from '../lib/render.mjs';
import {build} from '../build.mjs';
import {calc} from '../src/assets/js/calc.js';

const here = dirname(fileURLToPath(import.meta.url));
const fixture = join(here, 'fixtures/releases.json');
const releases = JSON.parse(await readFile(fixture, 'utf8'));

test('cada sistema pega o instalador da Release publicada mais nova que o tem', () => {
  const got = pickDownloads(releases);
  assert.equal(got.latest, 'v1.4.0', 'a pré-release não conta como a última');
  assert.deepEqual(got.mac, {version: '1.4.0', file: 'Summa-1.4.0.dmg', url: 'https://example.test/Summa-1.4.0.dmg'});
  assert.equal(got.win.file, 'Summa-Setup-1.3.9.exe', 'o Windows volta para a Release que tem o .exe');
  assert.equal(got.linux.file, 'Summa-1.4.0-x86_64.AppImage');
});

test('Releases só com o zip do atualizador (até a v1.3.3) não dão instalador', () => {
  const got = pickDownloads([releases.at(-1)]);
  assert.deepEqual(got, {latest: 'v1.3.3', mac: null, win: null, linux: null});
});

test('pickDownloads recusa o que não é a lista da API', () => {
  assert.throws(() => pickDownloads({message: 'Not Found'}), /esperava a lista/);
});

test('fill troca as chaves e acusa as que faltam', () => {
  assert.equal(fill('<a href="{{base}}x">{{nav.demo}}</a>', {base: '../', 'nav.demo': 'Try'}), '<a href="../x">Try</a>');
  assert.throws(() => fill('{{a}} {{b}} {{a}}', {}), /chaves sem texto: a, b/);
});

test('downloadStrings cai na página de Releases quando falta o instalador', () => {
  const strings = {'dl.missing.mac': 'o instalador', 'dl.missing.win': 'o instalador', 'dl.missing.linux': 'o AppImage'};
  const got = downloadStrings(pickDownloads(releases.slice(-1)), strings, RELEASES_PAGE);
  assert.equal(got['dl.mac.href'], RELEASES_PAGE);
  assert.equal(got['dl.linux.file'], 'o AppImage');
  const full = downloadStrings(pickDownloads(releases), strings, RELEASES_PAGE);
  assert.equal(full['dl.win.file'], '<b>Summa-Setup-1.3.9.exe</b>');
});

test('o JSON embutido não fecha o <script> antes da hora', () => {
  const got = downloadStrings({latest: '</script><x>', mac: null, win: null, linux: null}, {}, RELEASES_PAGE);
  assert.ok(!got['dl.json'].includes('</'));
  assert.equal(JSON.parse(got['dl.json']).latest, '</script><x>');
});

test('build monta as páginas PT e EN, com os links das Releases', async () => {
  const out = await mkdtemp(join(tmpdir(), 'summa-site-'));
  try {
    await build({out, releases: fixture, offline: false});
    const pt = await readFile(join(out, 'index.html'), 'utf8');
    const en = await readFile(join(out, 'en/index.html'), 'utf8');
    assert.match(pt, /<html lang="pt-BR">/);
    assert.match(en, /<html lang="en">/);
    assert.match(pt, /href="assets\/style\.css"/);
    assert.match(en, /href="\.\.\/assets\/style\.css"/);
    assert.match(pt, /href="https:\/\/example\.test\/Summa-1\.4\.0\.dmg"><b>Summa-1\.4\.0\.dmg<\/b>/);
    assert.match(en, /<link rel="canonical" href="https:\/\/fariadev\.github\.io\/summa\/en\/">/);
    assert.ok(!/\{\{/.test(pt + en), 'nenhuma chave sobra');
    await stat(join(out, '.nojekyll'));
    await stat(join(out, 'assets/js/main.js'));
  } finally {
    await rm(out, {recursive: true, force: true});
  }
});

test('site não oferece instalar o Claude Code e o macOS diz Apple Silicon (#579)', async () => {
  const out = await mkdtemp(join(tmpdir(), 'summa-site-'));
  try {
    await build({out, releases: fixture, offline: false});
    const pt = await readFile(join(out, 'index.html'), 'utf8');
    const en = await readFile(join(out, 'en/index.html'), 'utf8');
    for (const page of [pt, en]) {
      assert.doesNotMatch(page, /claude/i, 'a página não menciona Claude (nem a aba, nem os comandos, nem o link)');
      assert.doesNotMatch(page, /code\.claude\.com/);
      assert.doesNotMatch(page, /data-tab="claude"/);
      assert.match(page, /Apple Silicon/, 'o download do macOS avisa a arquitetura');
    }
    const css = await readFile(join(out, 'assets/style.css'), 'utf8');
    const bloco560 = css.slice(css.indexOf('@container site (max-width:560px)'), css.indexOf('@container site (max-width:359px)'));
    assert.match(bloco560, /\.os-tabs\{[^}]*mask-image:linear-gradient/, 'a 390 px as abas de Conectar rolam em fileira única, com véu na borda (rodada 3, achado 12)');
    assert.doesNotMatch(bloco560, /\.os-tabs\{[^}]*flex-wrap/, 'a 390 px as abas não quebram em duas fileiras');
  } finally {
    await rm(out, {recursive: true, force: true});
  }
});

test('tela estreita: botão Seções abre a navegação em painel (#631)', async () => {
  const out = await mkdtemp(join(tmpdir(), 'summa-site-'));
  try {
    await build({out, releases: fixture, offline: false});
    const pt = await readFile(join(out, 'index.html'), 'utf8');
    const en = await readFile(join(out, 'en/index.html'), 'utf8');
    for (const page of [pt, en]) {
      assert.match(page, /id="nav-btn"[^>]*aria-expanded="false"[^>]*aria-controls="site-nav"/, 'botão começa fechado e aponta para a navegação');
      assert.match(page, /<nav class="tabs" id="site-nav"/);
    }
    const css = await readFile(join(out, 'assets/style.css'), 'utf8');
    assert.match(css, /\.nav-btn\{display:none\}/, 'em tela larga o botão não aparece');
    assert.match(css, /@container site \(max-width:900px\)[\s\S]*?\.tabs\.open\{[^}]*position:absolute/, 'fechada a navegação some; aberta vira painel sob o cabeçalho');
    assert.match(css, /\.nav-btn\[aria-expanded=true\] \.icon\{transform:rotate\(180deg\)\}/);
    assert.match(css, /@container site \(max-width:359px\)[\s\S]*?\.nav-btn-text\{display:none\}/, 'o texto do botão só some abaixo de 360 px');
    const bloco560 = css.slice(css.indexOf('@container site (max-width:560px)'), css.indexOf('@container site (max-width:359px)'));
    assert.doesNotMatch(bloco560, /\.nav-btn-text/, 'a 390 e 360 px o botão mostra "Seções" por inteiro');
    const js = await readFile(join(out, 'assets/js/page.js'), 'utf8');
    assert.match(js, /Escape.*closest\('\.top'\)/, 'Esc só age com o foco dentro do cabeçalho');
    assert.match(js, /e\.detail !== 0/, 'o foco vai ao destino só na ativação por teclado');
    assert.match(js, /querySelector\('h1, h2'\)/, 'o destino é o título da seção');
    assert.match(js, /heading\.tabIndex = -1/, 'o título recebe foco programático');
    assert.match(js, /history\.pushState\(null, '', a\.getAttribute\('href'\)\)/, 'o Enter repõe o hash (URL compartilhada e Voltar)');
    assert.match(js, /aria-expanded/, 'o botão anuncia o estado');
  } finally {
    await rm(out, {recursive: true, force: true});
  }
});

test('réplica da demo: inert só no cenário puro; o roteiro inteiro fica operável (#630)', async () => {
  const out = await mkdtemp(join(tmpdir(), 'summa-site-'));
  try {
    await build({out, releases: fixture, offline: false});
    const pt = await readFile(join(out, 'index.html'), 'utf8');
    const en = await readFile(join(out, 'en/index.html'), 'utf8');
    // Cenário puro: inert, um por seletor — remover um da lista quebra o teste.
    const cenario = [
      ['class="win xpp"', 'janela do Xournal++'],
      ['class="course-tabs"', 'abas do cabeçalho'],
      ['class="tbar"', 'barra do tutor'],
      ['id="attach-btn"', 'clipe do composer'],
      ['id="model-btn"', 'seletor de modelo'],
      ['class="calc"', 'calculadora'],
      ['id="caderno"', 'tela do Caderno'],
      ['class="view view-ggb"', 'tela do GeoGebra'],
      ['id="gear-btn"', 'engrenagem das configurações (#632: parada de Tab que abria painel inert)'],
      ['id="settings"', 'popover de configurações'],
      ['id="qr-pop"', 'popover do QR'],
      ['id="model-pop"', 'popover do modelo'],
    ];
    // Roteiro: operável de verdade, com nome acessível próprio.
    const roteiro = [
      'id="ask"', 'id="d-check"', 'id="send"',
      'id="thread"', 'class="reader"', 'class="reader second"',
      'id="palette"', 'id="livros"', 'id="plano"',
      'id="palette-btn"', 'class="app-head"',
    ];
    const tagDe = (stage, marca) => stage.match(new RegExp(`<[^>]*${marca}[^>]*>`))?.[0] || '';
    for (const page of [pt, en]) {
      const stage = page.slice(page.indexOf('id="stage"'), page.indexOf('id="recursos"'));
      assert.ok(stage, 'a página tem a demo');
      for (const [marca, nome] of cenario) {
        assert.match(tagDe(stage, marca), /\binert\b/, `${nome} (${marca}) é cenário: inert`);
      }
      assert.equal((stage.match(/\binert\b/g) || []).length, cenario.length, 'nenhum inert além da lista de cenário');
      for (const marca of roteiro) {
        const tag = tagDe(stage, marca);
        assert.ok(tag, `${marca} existe na réplica`);
        assert.doesNotMatch(tag, /\binert\b/, `${marca} é roteiro: não é inert`);
      }
      assert.match(tagDe(stage, 'id="thread"'), /aria-live="polite"/, 'a conversa volta a anunciar as respostas');
      assert.match(page, /<p class="sr-only">[^<]{20,}/, 'descrição sr-only da demo fora do inert');
    }
    const css = await readFile(join(out, 'assets/style.css'), 'utf8');
    assert.match(css, /\.sr-only\{position:absolute/, 'a classe sr-only existe no CSS');
    // A aba Livre sai do inert (está nas abas inertes): a paleta precisa alcançar ela (#630).
    const tools = await readFile(join(out, 'assets/js/tools.js'), 'utf8');
    assert.match(tools, /setTab\('livre'\)/, 'a paleta tem comando para a aba Livre');
    const contentPt = await readFile(join(out, 'assets/js/content-pt.js'), 'utf8');
    assert.match(contentPt, /livre: 'Ir para a aba Livre'/, 'o comando tem nome nos dois idiomas');
  } finally {
    await rm(out, {recursive: true, force: true});
  }
});

test('miudezas (#632): sistemas em botões, primeira pergunta aberta, Conectar diz o porquê antes das abas', async () => {
  const out = await mkdtemp(join(tmpdir(), 'summa-site-'));
  try {
    await build({out, releases: fixture, offline: false});
    const pt = await readFile(join(out, 'index.html'), 'utf8');
    const en = await readFile(join(out, 'en/index.html'), 'utf8');
    const paginas = [
      [pt, 'Quanto custa?', 'Para responder, o tutor usa um modelo de IA pela conta que você escolher'],
      [en, 'How much does it cost?', 'To answer, the tutor uses an AI model through the account you choose'],
    ];
    for (const [page, custo, lead] of paginas) {
      assert.match(page, new RegExp(`<details open><summary>${custo}`), 'a primeira pergunta (custo) vem aberta');
      assert.equal((page.match(/<details open>/g) || []).length, 1, 'só a primeira vem aberta');
      // O porquê da conta aparece antes da primeira aba de Conectar.
      assert.ok(page.indexOf(lead) > page.indexOf('id="conectar"') && page.indexOf(lead) < page.indexOf('data-tab="go"'), 'a frase do problema vem antes das abas');
      // As abas já começam no caminho marcado Recomendado, selecionado e aberto.
      const conectar = page.slice(page.indexOf('id="conectar"'));
      assert.match(conectar.slice(0, conectar.indexOf('</div>\n  <!--')), /data-tab="go" aria-selected="true"[^>]*>OpenCode Go <span class="tab-badge">/, 'a primeira aba é a marcada Recomendado');
      assert.match(page, /<span class="get-os"><\/span>/, 'há a fileira dos outros sistemas');
      assert.match(page, /<button[^>]*id="gear-btn"[^>]*\binert\b/, 'a engrenagem volta ao inert: não abre painel inoperável');
    }
    const css = await readFile(join(out, 'assets/style.css'), 'utf8');
    assert.match(css, /\.get-os\{display:flex/, 'a fileira dos sistemas é flexível como o .get-meta era');
    assert.match(css, /\.get-os:empty\{display:none\}/, 'sem botões (celular), a fileira some');
    assert.match(css, /\.get-os \.btn\{border:1px solid var\(--border\)\}/, 'os botões têm contorno, como os .btn da demo');
    assert.match(css, /\.connect-lead\{max-width:60ch/, 'a frase do Conectar tem largura de leitura');
    const js = await readFile(join(out, 'assets/js/page.js'), 'utf8');
    assert.match(js, /class="btn" href="#instalar" data-os=/, 'os outros sistemas viram botões secundários (.btn do topo)');
    assert.match(js, /\$\('\.get-os'\)\.innerHTML = others\.join\(''\)/, 'os botões entram na fileira própria');
    assert.match(js, /\$\('\.get-meta'\)\.innerHTML = \[version, notes\]\.filter\(Boolean\)\.join\(' · '\)/, 'o .get-meta fica só com versão e notas');
    assert.doesNotMatch(js, /\.\.\.others/, 'nenhum sistema sobra na linha miúda');
  } finally {
    await rm(out, {recursive: true, force: true});
  }
});

test('build --offline aponta todo download para a página de Releases', async () => {
  const out = await mkdtemp(join(tmpdir(), 'summa-site-'));
  try {
    await build({out, releases: null, offline: true});
    const pt = await readFile(join(out, 'index.html'), 'utf8');
    assert.match(pt, new RegExp(`id="get-btn" href="${RELEASES_PAGE}"`));
    assert.match(pt, /o AppImage na página de Releases/);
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
    assert.ok(llmsPt.includes('[Summa-1.4.0.dmg](https://example.test/Summa-1.4.0.dmg)'), 'download do macOS da fixture, com a versão');
    assert.ok(llmsPt.includes('[Summa-Setup-1.3.9.exe](https://example.test/Summa-Setup-1.3.9.exe)'), 'download do Windows volta para a Release que o tem');
    assert.ok(llmsPt.includes('[Summa-1.4.0-x86_64.AppImage](https://example.test/Summa-1.4.0-x86_64.AppImage)'), 'download do Linux da fixture');
    assert.match(llmsPt, /^Base URL: https:\/\/fariadev\.github\.io\/summa\/$/m, 'Base URL da raiz');
    assert.match(llmsEn, /^Base URL: https:\/\/fariadev\.github\.io\/summa\/en\/$/m, 'Base URL do inglês');
    for (const [nome, texto] of [['PT', llmsPt], ['EN', llmsEn]]) {
      const urls = [...texto.matchAll(/\]\(([^)]+)\)/g)].map((m) => m[1]);
      assert.ok(urls.length > 0, `o llms.txt ${nome} tem links`);
      assert.deepEqual(urls.filter((u) => !u.startsWith('https://')), [], `todo link do llms.txt ${nome} é absoluto`);
    }
    for (const url of [
      'https://github.com/FariaDev/summa',
      'https://github.com/FariaDev/summa/releases/latest',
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

test('acessibilidade (#799): contraste AA da versão e das miudezas, foco visível, nomes, alvos e movimento reduzido', async () => {
  const out = await mkdtemp(join(tmpdir(), 'summa-site-'));
  try {
    await build({out, releases: fixture, offline: false});
    const pt = await readFile(join(out, 'index.html'), 'utf8');
    const en = await readFile(join(out, 'en/index.html'), 'utf8');
    const css = await readFile(join(out, 'assets/style.css'), 'utf8');
    // Razão de contraste WCAG entre dois hex (AA: 4,5 para texto miúdo).
    const luminancia = (hex) => {
      const canal = (i) => {
        const c = parseInt(hex.slice(i, i + 2), 16) / 255;
        return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
      };
      return 0.2126 * canal(1) + 0.7152 * canal(3) + 0.0722 * canal(5);
    };
    const ratio = (a, b) => {
      const [hi, lo] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    };
    const token = (nome) => {
      const m = css.match(new RegExp(`--${nome}:light-dark\\(#([0-9a-f]{6}),#([0-9a-f]{6})\\)`, 'i'));
      assert.ok(m, `o token --${nome} existe nos dois temas`);
      return {light: `#${m[1]}`, dark: `#${m[2]}`};
    };
    // A faixa tingida da linha selecionada: o acento grafite a 11% sobre o fundo claro.
    const mistura = (fg, bg, a) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(fg.slice(i, i + 2), 16) * a + parseInt(bg.slice(i, i + 2), 16) * (1 - a)).toString(16).padStart(2, '0')).join('');
    const muted = token('muted');
    const success = token('success');
    const graphite = token('acc-graphite');
    const tingida = mistura(graphite.light, '#ffffff', 0.11);
    assert.match(css, /\.get-meta\{[^}]*color:var\(--muted\)/, 'a linha de versão do hero usa o cinza de corpo, não o desbotado');
    assert.ok(ratio(muted.light, '#ffffff') >= 4.5, 'a linha de versão passa AA no claro');
    assert.ok(ratio(muted.dark, '#161616') >= 4.5, 'a linha de versão passa AA no escuro');
    assert.match(css, /\.acct-row small\{[^}]*color:var\(--muted\)/, 'o provedor miúdo do cartão usa o cinza de corpo');
    assert.ok(ratio(muted.light, tingida) >= 4.5, 'o provedor miúdo passa AA sobre a faixa tingida');
    assert.ok(ratio(success.light, '#ffffff') >= 4.5, 'o verde de "Conectado" passa AA no claro');
    assert.ok(ratio(success.dark, '#161616') >= 4.5, 'o verde de "Conectado" passa AA no escuro');
    // Foco visível: o contorno global e os campos que tinham outline:none sem substituto.
    assert.match(css, /:focus-visible\{outline:2px solid var\(--ring\)/, 'todo foco por teclado ganha contorno');
    assert.match(css, /\.composer textarea:focus-visible\{outline:2px solid var\(--ring\)/, 'o campo de pergunta mantém foco visível dentro da caixa');
    assert.match(css, /\.palette input:focus-visible\{outline:2px solid var\(--ring\)/, 'a busca da paleta mantém foco visível');
    assert.match(css, /@media \(prefers-reduced-motion:reduce\)\{[\s\S]*?\.thread\{scroll-behavior:auto\}/, 'com movimento reduzido a conversa não rola suave');
    // Alvos de toque de 44 px a 390 px (os blocos estreitos); a tela larga fica como o app.
    // Área de toque por ::before: a caixa visual fica a de antes e o pseudo chega a 44 px
    // (quem mede as duas caixas no Chromium é site/test/a11y-ui.mjs).
    const bloco560 = css.slice(css.indexOf('@container site (max-width:560px)'), css.indexOf('@container site (max-width:359px)'));
    assert.doesNotMatch(bloco560, /min-height:44px/, 'a 390 px nenhum alvo cresce visualmente para 44 px');
    assert.doesNotMatch(bloco560, /\.top\{/, 'as margens laterais do cabeçalho são as de antes');
    assert.match(bloco560, /\.top-actions \.btn\.primary::before[^{]*\{content:"";position:absolute;left:0;top:50%;width:100%;height:44px/, 'o Baixar do cabeçalho tem área de toque de 44 px sem mudar a caixa');
    assert.match(bloco560, /#theme-btn::before[^{]*\{content:"";position:absolute;left:50%;top:50%;width:44px;height:44px/, 'o botão de tema tem área de toque de 44×44');
    assert.match(bloco560, /\.get-os \.btn::before[^{]*\{[^}]*height:44px/, 'Windows e Linux mantêm a caixa visual e ganham área de toque');
    assert.match(bloco560, /:lang\(en\) \.top-actions \.btn\.primary\{font-size:0/, 'em EN a 390 px o Baixar vira só ícone para o cabeçalho caber com margens');
    assert.match(css, /@container stage \(max-width:760px\)[\s\S]*?#send::before[^{]*\{content:"";position:absolute;left:50%;top:50%;width:44px;height:44px/, 'Enviar tem área de toque de 44×44 na demo estreita');
    assert.doesNotMatch(css, /\.c-actions \.btn\{height:44px\}/, 'Conferir e Enviar voltam à altura visual de antes');
    // Nomes acessíveis: tema e baixar nomeados, idioma marcado, ícone decorativo fora da árvore.
    const rotulo = (page) => page.match(/id="get-btn"[^>]*>([\s\S]*?)<\/a>/)?.[1].replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, '').trim() || '';
    for (const page of [pt, en]) {
      assert.match(page, /id="theme-btn"[^>]*aria-label="[^"]+"/, 'o botão de tema tem nome acessível');
      assert.ok(rotulo(page), 'o botão de baixar tem texto');
    }
    assert.match(pt, /<a href="en\/" hreflang="en" lang="en">EN<\/a>/, 'o link para o inglês está marcado lang=en');
    assert.match(en, /<a href="\.\.\/" hreflang="pt-BR" lang="pt-BR">PT<\/a>/, 'o link para o português está marcado lang=pt-BR');
    const jsDaDemo = (await Promise.all(['demo.js', 'books.js', 'tools.js', 'picker.js', 'page.js'].map((f) => readFile(join(out, 'assets/js', f), 'utf8')))).join('\n');
    const semAriaHidden = (html) => [...html.matchAll(/<svg class="icon[^>]*>/g)].filter((m) => !m[0].includes('aria-hidden="true"'));
    assert.deepEqual([...semAriaHidden(pt), ...semAriaHidden(en), ...semAriaHidden(jsDaDemo)], [], 'ícone decorativo dentro de botão ou link leva aria-hidden');
  } finally {
    await rm(out, {recursive: true, force: true});
  }
});

test('calculadora da demo: separador do idioma e entrada fora da lista', () => {
  assert.equal(calc('sqrt(16) + sin(pi/2)', ','), '5');
  assert.equal(calc('1/4', ','), '0,25');
  assert.equal(calc('1/4', '.'), '0.25');
  assert.equal(calc('2,5*2', '.'), '5');
  assert.equal(calc('alert(1)', ','), '—');
  assert.equal(calc('1/0', ','), '—');
  assert.equal(calc('(', ','), '—');
});
