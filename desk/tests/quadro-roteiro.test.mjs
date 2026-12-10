import assert from 'node:assert/strict';
import test from 'node:test';
import {Script, runInNewContext} from 'node:vm';
import {roteiros, specRoteiro} from './fixtures/quadro-roteiros.mjs';
import {estruturas} from '../src/quadro/kit-roteiro/estruturas.mjs';
import {gravador} from '../src/quadro/kit-roteiro/gravar.mjs';
import {palco} from '../src/quadro/kit-roteiro/palco.mjs';
import documento from '../src/quadro/kit-roteiro/documento.cjs';
import store from '../activity-store.cjs';
import runtime from '../activity-runtime.cjs';
import preview from '../activity-preview.cjs';

const textos = documento.textosRoteiro('en'), criar = estruturas(textos), stage = palco();
const gravar = gravador(criar, stage.medidas, textos);
const def = roteiro => ({titulo: 'Roteiro', codigo: ['início'], roteiro});
const entradas = def => Object.fromEntries(Object.entries(def.entradas).map(([key, {valor}]) => [key, valor]));

test('grava 12 passos da busca binária e 29 da árvore; a raiz não se move ao inserir', () => {
  const [busca, arvore] = roteiros.map(def => gravar(def, entradas(def)));
  assert.equal(busca.frames.length, 12);
  assert.deepEqual(busca.marcos, [{t: 0, label: 'Busca binária'}]);
  assert.equal(arvore.frames.length, 29);
  assert.deepEqual(arvore.marcos.map(m => m.t), [0, 1, 4, 7, 12, 17, 22]);
  assert.equal(arvore.maxPilha, 4);
  assert.equal(arvore.W, 480);
  const primeiro = stage.itensDoPasso(arvore.frames[0], arvore);
  const insercao = stage.itensDoPasso(arvore.frames[2], arvore);
  const raiz = itens => itens.find(i => i.k === '0:n:n1');
  assert.deepEqual(raiz(primeiro).s, raiz(insercao).s);
  assert.deepEqual(insercao.find(i => i.k === '0:n:n2').de, raiz(primeiro).s);
  assert.ok(insercao.some(i => i.cls === 'est-aresta caminho'));
  assert.equal(insercao.filter(i => i.cls === 'est-cursor').length, 1);
});

test('aresta para na borda do círculo e a pintura vai aresta < nó < rótulo', () => {
  /* Rodada 4 (letra L): o fill do nó "caminho" é translúcido no escuro
     (`--mesa-hover`), então a aresta centro a centro aparecia através do
     círculo, por cima dos dígitos. A aresta agora termina na circunferência
     dos dois nós, e as camadas do palco mantêm a ordem de pintura. */
  const arvore = gravar(roteiros[1], entradas(roteiros[1]));
  const itens = stage.itensDoPasso(arvore.frames.at(-1), arvore);
  const centro = new Map(), camadaDe = new Map();
  for (const it of itens) {
    const id = it.k.split(':').at(-1);
    if (it.tag === 'circle' && it.cls.startsWith('est-no')) {
      const [, x, y] = /translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(it.s.transform).map(Number);
      centro.set(id, {x, y, r: it.a.r});
    }
    camadaDe.set(`${it.k.split(':')[1]}:${id}`, it.camada);
  }
  assert.ok(centro.size >= 3, 'a árvore do fim tem nós para conferir');
  for (const id of centro.keys()) {
    assert.equal(camadaDe.get(`n:${id}`), 1, `nó ${id} na camada 1`);
    assert.equal(camadaDe.get(`t:${id}`), 2, `rótulo ${id} na camada 2, sobre o círculo`);
    if (camadaDe.has(`e:${id}`)) assert.equal(camadaDe.get(`e:${id}`), 0, `aresta de ${id} na camada 0, sob o nó`);
  }
  for (const it of itens.filter(i => i.tag === 'path' && i.cls.startsWith('est-aresta'))) {
    const [, sx, sy, ex, ey] = /path\("M(-?[\d.]+) (-?[\d.]+)L(-?[\d.]+) (-?[\d.]+)"\)/.exec(it.s.d).map(Number);
    for (const [x, y] of [[sx, sy], [ex, ey]]) for (const c of centro.values()) {
      const dist = Math.hypot(x - c.x, y - c.y);
      assert.ok(dist >= c.r - 0.01, `${it.k}: ponta a ${dist.toFixed(2)} do centro, dentro do círculo de raio ${c.r}`);
    }
  }
  const marca = documento.markupRoteiro(documento.textosRoteiro('en'), s => s);
  const ordem = ['0', '1', '2'].map(c => marca.indexOf(`data-camada="${c}"`));
  assert.ok(ordem.every(i => i >= 0) && ordem[0] < ordem[1] && ordem[1] < ordem[2], 'os grupos do SVG nascem na ordem aresta < nó < rótulo');
});

test('grava eventos determinísticos, clona variáveis e restaura Math.random e Date mesmo com erro', () => {
  const random = Math.random, date = Date;
  const roteiro = def(k => {
    const vars = {valores: [Math.random()], agora: Date.now(), data: new Date().toISOString()};
    k.linha(1, '', vars);
    vars.valores.push(Math.random());
    k.linha(1, '', vars);
  });
  const rec = gravar(roteiro, {});
  assert.deepEqual(rec, gravar(roteiro, {}));
  assert.deepEqual(rec.frames[0].vars, {valores: [0.4484467029105872], agora: 1704067200000, data: '2024-01-01T00:00:00.000Z'});
  assert.notEqual(rec.frames[0].vars.valores[0], rec.frames[1].vars.valores[1]);
  assert.deepEqual(stage.itensDoPasso(rec.frames[0], rec), []);
  assert.throws(() => gravar(def(() => { throw new Error('falha'); }), {}), /falha/);
  assert.equal(Math.random, random);
  assert.equal(Date, date);
});

test('aceita exatamente 400 passos, rejeita zero, 401 e linha inválida', () => {
  const steps = n => def(k => { for (let i = 0; i < n; i++) k.linha(1, 'passo'); });
  assert.equal(gravar(steps(400), {}).frames.length, 400);
  assert.throws(() => gravar(steps(0), {}), /k\.linha: received 0; expected 1\.\.400/);
  assert.throws(() => gravar(steps(401), {}), /k\.linha: received 401; expected 1\.\.400/);
  assert.throws(() => gravar(def(k => k.linha(0, '')), {}), /linha: received 0; expected 1\.\.1/);
  assert.throws(() => gravar(def(k => { k.pilha('um'); k.pilha('dois'); }), {}), /"dois".*only one stack/);
  assert.throws(() => gravar(def(async () => {}), {}), /expected synchronous script/);
});

test('estruturas: snapshots, edição, estados e erros com valor/formato', () => {
  const v = criar.vetor('v', [1]);
  assert.deepEqual(criar.vetor('vazia', []).snap().valores, []);
  v.api.definir(0, 2);
  v.api.marcar(0, 'achado');
  const marcado = v.snap();
  v.api.limpar();
  assert.deepEqual(v.snap().marcas, {});
  assert.deepEqual(marcado.valores, [2]);
  assert.equal(marcado.marcas[0], 'achado');
  assert.throws(() => v.api.marcar(0, 'cool'), /"cool".*atual \| achado/);
  const t = criar.arvore('t');
  assert.deepEqual(t.snap().nos, []);
  const raiz = t.api.raiz(1);
  assert.throws(() => t.api.filho(raiz, 'left', 0), /"left".*'esq' \| 'dir'/);
  assert.throws(() => t.api.marcar('n99', 'novo'), /"n99".*existing node/);
  const filho = t.api.filho(raiz, 'esq', 0);
  t.api.marcar(raiz, 'atual');
  t.api.marcar(filho, 'atual');
  assert.deepEqual(t.snap().nos.map(n => n.estado), ['caminho', 'atual']);
  t.api.limpar();
  assert.deepEqual(t.snap().nos.map(n => n.estado), ['', '']);
  const p = criar.pilha('p');
  p.api.empilhar('sobe');
  assert.deepEqual(p.snap().itens, ['sobe']);
  p.api.desempilhar();
  assert.throws(p.api.desempilhar, /\[\].*stack with at least one item/);
});

test('valida e preserva spec.peca, sem incluir o campo em atividades comuns', () => {
  const spec = specRoteiro(roteiros[0]);
  assert.deepEqual(store.normalizeSpec(spec).peca, spec.peca);
  assert.deepEqual(preview.previewSpec(spec).peca, spec.peca);
  const {peca, ...comum} = spec;
  assert.ok(!Object.hasOwn(store.normalizeSpec({...comum, html: '<p>comum</p>'}), 'peca'));
  for (const [field, val, expected] of [['kit', 'cena', /cena.*roteiro/], ['codigo', [], /codigo.*string\[1\.\.400\]/],
    ['entradas', null, /entradas.*null/], ['roteiro', '', /roteiro.*string\(1\.\.32768\)/]]) {
    assert.throws(() => store.normalizeSpec({...spec, peca: {...peca, [field]: val}}), error => error.code === 'BAD_SPEC' && expected.test(error.message));
  }
});

test('protocolo entrega o script clássico e a peça usa só CSP e marcação próprias do kit', async () => {
  const rt = runtime.createActivityRuntime({language: () => 'en'});
  let get;
  rt.installProtocol({protocol: {handle(scheme, handle) { assert.equal(scheme, 'mesa-activity'); get = handle; }}});
  const lib = get({url: 'mesa-activity://lib/quadro-roteiro.js'});
  assert.equal(lib.status, 200);
  assert.match(lib.headers.get('content-type'), /javascript/);
  const window = {};
  runInNewContext(await lib.text(), {window});
  assert.equal(typeof window.summaQuadroRoteiro, 'function');
  const spec = specRoteiro(roteiros[0]);
  spec.peca.roteiro = 'function(k) { k.linha(1, "</script>"); }';
  spec.html = '<strong>ignored-html</strong>';
  spec.js = '/* ignored-js */';
  assert.ok(rt.remember({id: 'act-quadro', version: 1}, spec));
  const doc = await get({url: 'mesa-activity://act-quadro--v1/index.html'}).text();
  assert.match(doc, /<html lang="en"/);
  assert.match(doc, /script-src [^;]+ mesa-activity:\/\/lib\/quadro-roteiro\.js;/);
  assert.match(doc, /role="slider"[^>]*aria-label="Timeline"/);
  assert.match(doc, /prefers-reduced-motion/);
  assert.doesNotMatch(doc, /ignored-html|ignored-js|unsafe-eval/);
  const mount = [...doc.matchAll(/<script>([\s\S]*?)<\/script>/g)].find(m => m[1].startsWith('window.summaQuadroRoteiro'));
  assert.ok(mount);
  const notes = [];
  new Script(mount[1]).runInNewContext({window: {summaQuadroRoteiro(_def, run) { run({linha(_step, note) { notes.push(note); }}); }}});
  assert.deepEqual(notes, ['</script>']);
});
