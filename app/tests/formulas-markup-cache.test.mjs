// @ts-check
/* Regressões de desempenho e segurança do pipeline de fórmulas/Markdown:
   - cache LRU em math-cache.mjs mantém fórmulas quentes;
   - dropBlankSvg evita parse de <template> quando não há <svg>;
   - markup() preserva MathML (.katex-mathml + <math> + data-tex), sanitiza
     cada fórmula única uma vez só no cache e recua para pré-DOMPurify se o
     token cair dentro de atributo ou se o modelo escrever MATHPLACEHOLDER. */
import test from 'node:test';
import assert from 'node:assert/strict';
import module from 'node:module';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const NODE_MODULES = path.join(RAIZ, 'node_modules');

let purifyInputs = [];
let templateParses = 0;

const fakePurifyUrl = 'data:text/javascript,' + encodeURIComponent(`
  const p = {
    version: '3.5.1',
    isSupported: true,
    addHook() {},
    sanitize(html) {
      const s = String(html ?? '');
      globalThis.__testePurifyInput?.(s);
      return s;
    },
  };
  export default p;
`);

/** @type {any} */ (module).registerHooks({
  resolve(specifier, context, next) {
    if (specifier.includes('dompurify/dist/purify.es.mjs')) return {url: fakePurifyUrl, shortCircuit: true};
    if (specifier.includes('node_modules/') && context.parentURL?.includes('/casca-real/')) {
      const rest = specifier.slice(specifier.indexOf('node_modules/') + 'node_modules/'.length);
      return {url: pathToFileURL(path.join(NODE_MODULES, rest)).href, shortCircuit: true};
    }
    return next(specifier, context);
  },
});

globalThis.__testePurifyInput = (/** @type {string} */ s) => { purifyInputs.push(s); };
globalThis.document = /** @type {any} */ ({
  documentElement: {lang: 'pt-BR', style: {}},
  createElement(tag) {
    const el = {
      tagName: String(tag).toUpperCase(),
      content: {querySelectorAll: () => []},
      set innerHTML(v) {
        if (tag === 'template') templateParses += 1;
        this._h = String(v);
      },
      get innerHTML() { return this._h || ''; },
    };
    return el;
  },
});

const {createMathCache} = await import('../casca-real/src/math-cache.mjs');
const {dropBlankSvg} = await import('../casca-real/src/figures/svg-blank.mjs');
const {ensureMath, markup, resetMarkupStats} = await import('../casca-real/src/markdown.mjs');

test('math-cache: evicção LRU preserva fórmula quente e remove a menos recente', () => {
  let renders = 0;
  const cache = createMathCache((tex, display) => {
    renders += 1;
    return `${display ? 'D' : 'I'}:${tex}`;
  }, {limit: 2});

  assert.equal(cache.render('x', false), 'I:x');
  assert.equal(cache.render('y', false), 'I:y');
  assert.equal(renders, 2);
  // Acessa 'x' para torná-lo mais recente; 'y' passa a ser o mais antigo
  assert.equal(cache.render('x', false), 'I:x');
  assert.equal(renders, 2);
  // Inserir 'z' deve despejar 'y', não 'x'
  assert.equal(cache.render('z', false), 'I:z');
  assert.equal(renders, 3);
  assert.equal(cache.render('x', false), 'I:x');
  assert.equal(renders, 3, 'fórmula quente continuou no cache LRU');
  assert.equal(cache.render('y', false), 'I:y');
  assert.equal(renders, 4, 'fórmula fria foi despejada');
});

test('dropBlankSvg: pula parse de <template> quando o HTML não contém <svg>', () => {
  templateParses = 0;
  const fakePurify = {sanitize: (s) => s, addHook() {}};
  const res = dropBlankSvg('<p>Apenas texto e <strong>negrito</strong></p>', fakePurify, {FORBID_TAGS: []});
  assert.equal(res.sources.length, 0);
  assert.equal(templateParses, 0, 'nenhum <template> criado sem <svg>');
});

test('markup: mantém MathML completo, não re-sanitiza fórmula do cache e protege token em atributo/colisão', async () => {
  await ensureMath();
  resetMarkupStats();
  purifyInputs = [];
  templateParses = 0;

  const primeira = markup('Veja $\\frac{x}{2}$ e $\\frac{x}{2}$.', true);
  assert.match(primeira, /class="katex-mathml"/, 'MathML preservado para leitores de tela');
  assert.match(primeira, /<math /, 'elemento <math> preservado');
  assert.match(primeira, /data-tex="\$\\frac\{x\}\{2\}\$"/, 'data-tex preservado para citar');
  assert.equal(templateParses, 0, 'sem <svg> no texto, dropBlankSvg não parseia DOM');
  // Na primeira chamada: 1 sanitize da fórmula única + 1 sanitize do HTML curto com placeholders
  assert.equal(purifyInputs.length, 2);
  assert.ok(!purifyInputs[1].includes('katex-mathml'), 'HTML da mensagem vai ao DOMPurify sem repetir o KaTeX já sanitizado');

  // Segunda chamada com a mesma fórmula: DOMPurify recebe só o parágrafo curto, zero KaTeX
  purifyInputs = [];
  const segunda = markup('De novo $\\frac{x}{2}$ aqui.', true);
  assert.match(segunda, /class="katex-mathml"/);
  assert.equal(purifyInputs.length, 1);
  assert.ok(!purifyInputs[0].includes('katex-mathml'), 'cache hit não re-sanitiza HTML/MathML da fórmula');

  // Fórmula dentro de atributo HTML (<a title="$x$">) recua para pré-DOMPurify
  purifyInputs = [];
  markup('<a href="https://exemplo.test" title="$y^2$">link</a>', true);
  assert.ok(purifyInputs.some((s) => s.includes('title="') && s.includes('katex')), 'token em atributo entra antes do DOMPurify');

  // Atributo mal fechado: a aspa solta engana quem lê o HTML cru, mas a fórmula não pode abrir a aspa do título
  const armadilha = markup('<a b=c"> <img title=">$ onerror=alert(1) x$">', true);
  assert.doesNotMatch(armadilha, /title="[^"]*<span data-tex="/, 'fórmula nunca é colada dentro de um atributo já pronto');

  // Texto literal MATHPLACEHOLDER0END do modelo não colide com fórmula real
  const colisao = markup('literal MATHPLACEHOLDER0END e fórmula $z^2$', true);
  assert.ok(colisao.includes('literal MATHPLACEHOLDER0END'), 'texto literal preservado intacto');
  assert.match(colisao, /data-tex="\$z\^2\$"/, 'fórmula real renderizada sem colisão');
});

test('composer-math-view: mover o cursor fora de fórmulas reaproveita o mesmo DecorationSet', async () => {
  const {EditorState} = await import('@codemirror/state');
  const {EditorView, Decoration} = await import('@codemirror/view');
  const {composerMathExtension} = await import('../casca-real/src/composer/composer-math-view.mjs');
  const ext = composerMathExtension();
  let state = EditorState.create({
    doc: 'Texto inicial sem encostar em $x^2$ e depois mais texto.',
    selection: {anchor: 0},
    extensions: [ext],
  });
  // Aciona o carregador do KaTeX via updateListener (como o EditorView faz)
  let pronto;
  const carregou = new Promise((resolve) => { pronto = resolve; });
  const listeners = state.facet(EditorView.updateListener);
  const fakeView = {
    dispatch(spec) {
      state = state.update(spec).state;
      pronto();
    },
  };
  for (const fn of listeners) fn({state, view: fakeView});
  await carregou;

  const decosDe = (s) => s.facet(EditorView.decorations)[0];
  const decosAntes = decosDe(state);
  assert.notEqual(decosAntes, Decoration.none, 'com KaTeX carregado, a fórmula tem decoração');
  // Move o cursor dentro do texto antes da fórmula (posição 5 -> não toca $x^2$)
  state = state.update({selection: {anchor: 5}}).state;
  const decosDepois = decosDe(state);
  assert.equal(decosDepois, decosAntes, 'mover o cursor sem alterar fórmulas tocadas reutiliza o mesmo DecorationSet');
  // Encostar na fórmula ($x^2$ começa em 30) precisa reconstruir as decorações
  state = state.update({selection: {anchor: 31}}).state;
  const decosTocando = decosDe(state);
  assert.notEqual(decosTocando, decosAntes, 'encostar na fórmula recalcula para mostrar o TeX cru');
});

