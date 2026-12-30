#!/usr/bin/env node
/* Capturas da Summa 2 para os READMEs: a interface de verdade no Chromium, com o Rust trocado
   pelo apoio dos testes (`tests/apoio-tutor-ferramentas.mjs`) e tudo inventado.
     cd app && npm ci && npm run copiar-pdfjs && npx vite build --outDir /tmp/summa-dist
     node docs/release-assets/v2.0.0/src/shoot-app.mjs --dist /tmp/summa-dist [--app app] [--out pasta] */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {pdfs} from './pdfs.mjs';

const SRC = import.meta.dirname;
const RAIZ = path.resolve(SRC, '..', '..', '..', '..');
const opcao = (nome, padrao) => {const i = process.argv.indexOf(nome); return path.resolve(i > 0 ? process.argv[i + 1] : padrao);};
const APP = opcao('--app', path.join(RAIZ, 'app'));
const DIST = opcao('--dist', path.join(APP, 'dist'));
const OUT = opcao('--out', path.join(SRC, '..'));
const {chromium} = createRequire(path.join(process.cwd(), 'x.js'))('playwright');

const P = await import(pathToFileURL(path.join(APP, 'tests', 'apoio-tutor-ferramentas.mjs')).href);
const ouvir = globalThis.__TAURI__.event.listen, chamar = globalThis.__TAURI_INTERNALS__.invoke;

const TIPOS = {'.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.woff2': 'font/woff2'};
const servidor = http.createServer((q, r) => {
  const arq = path.join(DIST, decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (!arq.startsWith(DIST) || !fs.existsSync(arq) || fs.statSync(arq).isDirectory()) return r.writeHead(404).end();
  r.writeHead(200, {'content-type': TIPOS[path.extname(arq)] || 'application/octet-stream'}).end(fs.readFileSync(arq));
});
await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
const URL_APP = `http://127.0.0.1:${servidor.address().port}/casca.html`;

const TEXTOS = {
  pt: {
    loc: 'pt-BR', lista: 'Lista 3.pdf', regras: 'Regras.pdf', materias: ['Cálculo', 'Física', 'Álgebra Linear'],
    pergunta: 'Na 1, deu f′(x) = 3x² − 3x. Certo?',
    resposta: '**Quase.** O primeiro termo está certo, e a constante some mesmo. Olhe de novo o termo do meio, $-3x^2$, com a primeira regra de Regras.pdf, p. 1:\n\n$$(x^n)\' = n\\,x^{n-1}$$\n\nO expoente desce e **multiplica** o coeficiente. Quanto dá a derivada de $-3x^2$?',
    sessoes: [['calculo', 'Regra da cadeia passo a passo'], ['calculo', 'Limites no infinito']],
  },
  en: {
    loc: 'en-US', lista: 'Problem set 3.pdf', regras: 'Rules.pdf', materias: ['Calculus', 'Physics', 'Linear Algebra'],
    pergunta: 'For 1, I got f′(x) = 3x² − 3x. Right?',
    resposta: '**Almost.** The first term is right, and the constant does vanish. Look again at the middle term, $-3x^2$, with the first rule in Rules.pdf, p. 1:\n\n$$(x^n)\' = n\\,x^{n-1}$$\n\nThe exponent comes down and **multiplies** the coefficient. What is the derivative of $-3x^2$?',
    sessoes: [['calculo', 'Chain rule step by step'], ['calculo', 'Limits at infinity']],
  },
};
const DIR = '/iso/cursos/calculo/';
const nomesOriginais = P.CURSOS.splice(0).filter((c) => c.id !== 'vazia');

const b = await chromium.launch();

async function captura(lang, escuro) {
  const t = TEXTOS[lang];
  const papel = await pdfs(b, lang, RAIZ, APP);
  P.CURSOS.splice(0, Infinity, ...nomesOriginais.map((c, i) => ({...c, name: t.materias[i]})));
  P.pdfs.clear();
  P.pdfs.set(DIR + t.regras, ['r']);
  P.pdfs.set(DIR + t.lista, ['l']);
  P.comandosExtras.ler_pdf = (a) => (a.caminho.endsWith(t.lista) ? papel.lista : papel.regras).toString('base64');
  P.comandosExtras.casca_barra_modo = () => 'system';
  P.comandosExtras.casca_barra_overlay = () => ({ok: true});
  P.comandosExtras.casca_config = () => ({dir: '/iso', platform: 'darwin', estadoJson: P.estado.salvo, pdf: null, medir: false, tutorFake: false, tutorReal: true, tutorBinario: '/fake/opencode', capturarDisponivel: true});
  P.estado.resposta = t.resposta;
  P.conversas.clear();
  const agora = Date.now();
  const sessoes = t.sessoes.map(([c, q], i) => {
    const id = `${i}0000000-0000-4000-8000-000000000000`, quando = agora - (i + 1) * 9e7;
    P.conversas.set(`opencode-${id}.json`, JSON.stringify({schemaVersion: 1, engine: 'opencode', id, nativeSessionId: `ses_${i}`, nativeEstablished: true, courseId: c, started: quando, preview: q, delivery: {id: `d${i}`, status: 'settled'}, nativeTurns: [], importedPrefixLength: 0, messages: [{role: 'user', content: [{type: 'text', text: q}], uuid: `u${i}`, timestamp: quando}]}));
    return {path: `/iso/conversations/opencode-${id}.json`, started: quando, preview: q};
  });
  P.estado.salvo = JSON.stringify({courseId: 'calculo', activeCourseId: 'calculo', courseStates: {calculo: {session: '', sessions: sessoes, pdfs: [{path: DIR + t.lista, page: 1}, {path: DIR + t.regras, page: 1}]}}, pdfs: [], passivityNotice: true, theme: 'auto', uiLanguage: t.loc === 'en-US' ? 'en' : 'pt-BR'});

  const p = await b.newPage({viewport: {width: 1440, height: 900}, colorScheme: escuro ? 'dark' : 'light', locale: t.loc, deviceScaleFactor: 2});
  p.setDefaultTimeout(5000);
  p.on('pageerror', (e) => console.error('[pageerror]', e.message));
  await p.exposeFunction('__inv', async (c, a) => {try {return {v: (await chamar(c, a)) ?? null};} catch (e) {return {e: String(e?.message || e)};}});
  await p.exposeFunction('__lis', async (c) => {await ouvir(c, ({payload}) => p.evaluate(([c, x]) => window.__em(c, x), [c, payload]).catch(() => {}));});
  await p.addInitScript(() => {
    const m = new Map();
    window.__em = (c, x) => {for (const f of m.get(c) || []) f({payload: x});};
    window.__TAURI__ = {event: {listen: async (c, f) => {if (!m.has(c)) {m.set(c, new Set()); window.__lis(c);} m.get(c).add(f); return () => m.get(c).delete(f);}}};
    window.__TAURI_INTERNALS__ = {metadata: {currentWindow: {label: 'main'}, currentWebview: {label: 'main'}}, transformCallback: () => 1, invoke: async (c, a = {}) => {const r = await window.__inv(c, JSON.parse(JSON.stringify(a))); if (r.e) throw Error(r.e); return r.v ?? undefined;}};
  });
  await p.goto(URL_APP);
  await p.waitForSelector('#course-tabs button');
  await p.waitForTimeout(2500);
  for (let i = 0; i < 8 && await p.evaluate(() => !!document.querySelector('dialog[open]')); i++) {await p.keyboard.press('Escape'); await p.waitForTimeout(400);}
  await p.click('#prompt');
  await p.keyboard.type(t.pergunta);
  await p.click('#send');
  await p.waitForTimeout(4500);
  await p.evaluate(() => document.activeElement?.blur());
  await p.mouse.move(720, 895);
  await p.waitForTimeout(600);
  /* No Mac, quem desenha os três botões da janela é o sistema: aqui eles entram por cima, no lugar deles. */
  await p.evaluate(() => {
    ['#ff5f57', '#febc2e', '#28c840'].forEach((cor, i) => {
      const d = document.createElement('i');
      d.style.cssText = `position:fixed;z-index:9;left:${14 + i * 20}px;top:21px;width:12px;height:12px;border-radius:50%;background:${cor}`;
      document.body.append(d);
    });
  });
  const arquivo = path.join(OUT, `app-${escuro ? 'escuro' : 'claro'}-${lang}.png`);
  await p.screenshot({path: arquivo});
  await p.close();
  console.log(arquivo);
}

fs.mkdirSync(OUT, {recursive: true});
for (const lang of ['pt', 'en']) for (const escuro of [false, true]) await captura(lang, escuro);
await b.close();
P.encerrar();
servidor.close();
process.exit(0);
