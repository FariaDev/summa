/* Primeira pintura em inglês (#836): com o idioma inicial em `en`, nenhum
   texto dos fallbacks em PT pode aparecer antes de o renderer aplicar o
   catálogo. O script inline do <head> marca o <html> com `i18n-pending`
   (lendo o `?lang=` que o main monta na URL com o idioma já resolvido), o CSS
   deixa só o glifo transparente e o `applyLanguage` tira a classe no mesmo
   turno em que traduz o texto estático. Em pt-BR nada muda: o fallback já é
   o idioma. */
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

const DESK = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const html = fs.readFileSync(path.join(DESK, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(DESK, 'style.css'), 'utf8');
const PENDING_SCRIPT = /<script>([^<]*i18n-pending[^<]*)<\/script>/;

/** O script inline de primeira pintura, com o conteúdo exato entre as tags. */
function pendingScript() {
  const match = PENDING_SCRIPT.exec(html);
  assert.ok(match, 'index.html tem um <script> inline com i18n-pending no <head>');
  return match[1];
}

/** <html> falso com classList de verdade, para o script e para o ui-text. */
function fakeDocumentElement() {
  const classes = new Set();
  return {
    lang: 'pt-BR',
    classes,
    classList: {
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
      contains: (name) => classes.has(name),
    },
  };
}

/** Roda o script extraído do index.html contra uma `location.search` dada.
 * @param {string | undefined} language */
function runPendingScript(language) {
  const documentElement = fakeDocumentElement();
  /** @type {{run: () => void, ms: number} | null} */
  let timer = null;
  vm.runInNewContext(pendingScript(), {
    URLSearchParams,
    location: {search: language === undefined ? '' : `?lang=${language}`},
    document: {documentElement},
    setTimeout: (run, ms) => { timer = {run, ms}; return 1; },
  });
  return {documentElement, timer: () => timer};
}

test('o script de primeira pintura vem no <head>, antes do corpo e dos estilos', () => {
  const at = html.indexOf(pendingScript());
  assert.ok(at > html.indexOf('Content-Security-Policy'), 'o script vem depois da CSP que o governa');
  assert.ok(at < html.indexOf('<body'), 'o script roda antes de o corpo existir');
  assert.ok(at < html.indexOf('rel="stylesheet"'), 'o script roda antes do primeiro CSS, então a classe já vale no primeiro desenho');
});

test('a CSP do index.html aceita o script inline pelo hash', () => {
  const hash = crypto.createHash('sha256').update(pendingScript()).digest('base64');
  const csp = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)?.[1] || '';
  assert.match(csp, new RegExp(`script-src [^;]*'sha256-${hash.replace(/[+/]/g, '\\$&')}'`));
});

test('com idioma inicial en, o script marca o <html> sem tocar no lang (o applyLanguage acerta depois)', () => {
  const {documentElement} = runPendingScript('en');
  assert.ok(documentElement.classList.contains('i18n-pending'), 'a classe i18n-pending entra no <html>');
  assert.equal(documentElement.lang, 'pt-BR', 'o lang segue o do HTML até o catálogo aplicar — sem pronúncia de EN sobre texto em PT');
});

test('com idioma inicial pt-BR ou sem o parâmetro na URL, o script não toca em nada', () => {
  for (const language of ['pt-BR', undefined]) {
    const {documentElement} = runPendingScript(language);
    assert.equal(documentElement.classes.size, 0, `idioma ${String(language)} não ganha a classe`);
    assert.equal(documentElement.lang, 'pt-BR', 'o lang do HTML segue o fallback');
  }
});

test('idioma desconhecido não ganha a classe (só o en resolvido pelo main)', () => {
  const {documentElement} = runPendingScript('fr');
  assert.equal(documentElement.classes.size, 0);
});

test('o prazo de segurança do script tira a classe se o renderer morrer antes', () => {
  const {documentElement, timer} = runPendingScript('en');
  const scheduled = timer();
  assert.ok(scheduled, 'um setTimeout ficou armado');
  assert.ok(scheduled.ms >= 1000 && scheduled.ms <= 30000, `prazo entre 1 s e 30 s, veio ${scheduled.ms}`);
  scheduled.run();
  assert.ok(!documentElement.classList.contains('i18n-pending'), 'o prazo revelou os fallbacks em vez de deixar a tela sem texto');
});

test('o fallback do Anexar e do Referências nasce dentro de <span>, como o labelBtn monta', () => {
  /* O CSS dos dois botões é só ícone: esconde o rótulo que está no <span>
     (composer.css). Com o texto solto no botão, ele vazava da caixa de 32px e
     um botão pintava sobre o outro na primeira pintura. */
  assert.match(html, /id="attach"[^>]*><span>Anexar<\/span><\/button>/, 'o fallback do Anexar está num <span>');
  assert.match(html, /id="include-refs"[^>]*><span>Referências<\/span><\/button>/, 'o fallback do Referências está num <span>');
});

test('o CSS esconde só o glifo sob i18n-pending (texto e placeholder transparentes)', () => {
  assert.match(css, /html\.i18n-pending[^{]*\{[^}]*color:transparent!important/, 'a regra de cor transparente existe');
  assert.match(css, /html\.i18n-pending \*::placeholder\{[^}]*color:transparent!important/, 'o placeholder some (color e -webkit-text-fill-color)');
});

test('aplicar o idioma tira a classe i18n-pending (cena do renderer, catálogo sob demanda)', async () => {
  const documentElement = fakeDocumentElement();
  documentElement.classList.add('i18n-pending');
  const previousWindow = globalThis.window;
  const previousDocument = globalThis.document;
  globalThis.window = {desk: {initialLanguage: 'en'}, dispatchEvent: () => {}};
  globalThis.document = {documentElement, querySelectorAll: () => []};
  const original = process.getBuiltinModule;
  process.getBuiltinModule = undefined;
  try {
    const module = await import(`../src/ui-text.mjs?first-paint=${Date.now()}`);
    assert.equal(module.I18N_PENDING_CLASS, 'i18n-pending', 'a constante do ui-text é a classe que o script inline põe');
    assert.ok(pendingScript().includes(module.I18N_PENDING_CLASS), 'o script inline usa a mesma classe');
    await module.uiTextReady;
    assert.ok(documentElement.classList.contains('i18n-pending'), 'a classe segue posta enquanto o catálogo não aplica');
    module.setUiLanguage(module.currentLanguage());
    assert.ok(!documentElement.classList.contains('i18n-pending'), 'aplicar o idioma tira a classe');
    assert.equal(documentElement.lang, 'en');
  } finally {
    process.getBuiltinModule = original;
    globalThis.window = previousWindow;
    globalThis.document = previousDocument;
  }
});
