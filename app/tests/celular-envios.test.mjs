// @ts-check
/* A grade de enviadas, o Reenviar e a conversa de fundo da página do celular
   (`envios.js`, `ligacao.js` e a fila de `pagina.rs`, em `src-tauri/src/phone`). */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const ler = (/** @type {string} */ nome) => fs.readFileSync(new URL(`../src-tauri/src/phone/${nome}`, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const assentar = async () => { for (let i = 0; i < 30; i++) await new Promise((ok) => setImmediate(ok)); };

/** Um elemento de mentira, com o que `envios.js` usa. */
function no() {
  /** @type {Map<string, Function>} */ const ouvintes = new Map();
  const classes = new Set();
  /** @type {any} */ const el = {dataset: {}, atributos: {}, filhos: [], hidden: false, src: '', textContent: '',
    classList: {add: (/** @type {string} */ c) => classes.add(c), remove: (/** @type {string} */ c) => classes.delete(c), toggle: (/** @type {string} */ c, /** @type {boolean} */ sim) => (sim ? classes.add(c) : classes.delete(c)), contains: (/** @type {string} */ c) => classes.has(c)},
    append: (/** @type {any[]} */ ...n) => el.filhos.push(...n), addEventListener: (/** @type {string} */ t, /** @type {Function} */ f) => ouvintes.set(t, f),
    clicar: () => ouvintes.get('click')?.(), setAttribute: (/** @type {string} */ k, /** @type {string} */ v) => { el.atributos[k] = v; }, removeAttribute: () => { el.src = ''; },
    focus() {}, scrollIntoView() {}, cloneNode: no, get firstElementChild() { return el.filhos[0]; }};
  return el;
}

/** A página com a fila e a grade de verdade; `responder` faz o papel da Summa. */
function pagina({responder = async (/** @type {string} */ _id) => ({ok: true, status: 201, reason: ''}), TETO = 1e9, digitalizadas = false} = {}) {
  const partes = new Map([['done-mark', Object.assign(no(), {content: no()})]]);
  const el = (/** @type {string} */ id) => { if (!partes.has(id)) partes.set(id, no()); return partes.get(id); };
  const main = no(), titulo = no();
  const documento = {getElementById: el, querySelector: (/** @type {string} */ s) => (s === 'main' ? main : titulo), createElement: no};
  const textos = {sentAlt: 'Foto enviada {n}', failedAlt: 'Foto {n}, não enviada', sendingAlt: 'Foto {n}, enviando', viewTitle: 'Foto {n}', viewSent: 'foi', viewSending: 'indo', viewFailed: 'não foi', viewSmall: 'só a miniatura', network: 'sem rede'};
  /** @type {Map<any, any>} */ const leves = new Map();
  const leve = async (/** @type {any} */ f) => { if (!leves.has(f)) leves.set(f, digitalizadas ? f : {size: 100, de: f}); return leves.get(f); };
  const revisao = {leve, pronta: (/** @type {any} */ f) => leves.has(f), esquecer: (/** @type {any} */ f) => leves.delete(f), soAqui: () => digitalizadas, miniatura: async (/** @type {any} */ f) => { await leve(f); return {size: 1}; }};
  const [Fila, Envios] = new Function('document', 'addEventListener', 'scrollTo', 'URL', `${ler('pagina.rs').split('const UPLOADER_JS: &str = r#"')[1].split('"#;')[0]}\n${ler('envios.js')}\nreturn [createPhotoUploader, criarEnvios];`)(documento, () => {}, () => {}, {createObjectURL: () => 'blob:', revokeObjectURL() {}});
  /** @type {string[]} */ const ids = [];
  const envios = Envios({textos, TETO, revisao, preencher: (/** @type {string} */ s, /** @type {any} */ v) => s.replace('{n}', v.n), movimento: {primeira: () => false}, enfileirar: (/** @type {any[]} */ f) => fila.enqueue(f), retomar: () => fila.resume()});
  const fila = Fila({post: async (/** @type {any} */ f, /** @type {any} */ _s, /** @type {string} */ id) => { ids.push(id); await leve(f); void envios.pintar(f); return responder(id); }, newController: () => ({abort() {}, signal: null}), setTimer: () => 0, clearTimer() {}, limits: {base: 1, perMb: 1, cap: 1},
    on: {added: envios.adicionar, sent: envios.chegou, dropped: (/** @type {any} */ i, /** @type {any} */ v) => envios.recusada(i, v.reason), phase: (/** @type {string} */ nome) => envios.paradas(nome === 'offline')}});
  const fotos = () => el('sent').filhos;
  return {el, ids, fotos, leves, mandar: async (/** @type {any[]} */ ...f) => { void fila.enqueue(f); await assentar(); }, estados: () => fotos().map((/** @type {any} */ f) => f.dataset.estado),
    reenviar: async (/** @type {number} */ n) => { fotos()[n].clicar(); el('view-resend').clicar(); await assentar(); }};
}
const foto = (nome = '') => ({size: 1000, nome});

test('reenviar uma foto que já foi manda de novo, com outro número, na mesma miniatura', async () => {
  const p = pagina();
  await p.mandar(foto('a'), foto('b'));
  assert.deepEqual(p.estados(), ['enviada', 'enviada']);
  await p.reenviar(0);
  assert.equal(p.ids.length, 3);
  assert.equal(new Set(p.ids).size, 3, 'a Summa ignora número repetido');
  assert.deepEqual(p.estados(), ['enviada', 'enviada']);
});

test('a que falhou fica na grade, diz por quê e pode ir de novo', async () => {
  let cheia = true;
  const p = pagina({responder: async () => (cheia ? {ok: false, status: 415, reason: 'tipo errado'} : {ok: true, status: 201, reason: ''})});
  await p.mandar(foto());
  assert.deepEqual(p.estados(), ['falhou']);
  assert.equal(p.fotos()[0].atributos['aria-label'], 'Foto 1, não enviada');
  p.fotos()[0].clicar();
  assert.equal(p.el('view-status').textContent, 'tipo errado');
  cheia = false;
  p.el('view-resend').clicar();
  await assentar();
  assert.deepEqual(p.estados(), ['enviada']);
});

test('sem rede a foto espera; Reenviar retoma o mesmo envio, sem duplicar', async () => {
  let rede = false;
  const p = pagina({responder: async () => { if (!rede) throw Error('rede'); return {ok: true, status: 201, reason: ''}; }});
  await p.mandar(foto());
  assert.deepEqual(p.estados(), ['falhou']);
  rede = true;
  await p.reenviar(0);
  assert.deepEqual(p.estados(), ['enviada']);
  assert.equal(new Set(p.ids).size, 1);
});

test('muitas fotos não enchem a memória: as antigas soltam a cópia pronta e ainda reenviam', async () => {
  const p = pagina({TETO: 350});
  const todas = Array.from({length: 20}, (_, i) => foto(String(i)));
  for (const uma of todas) await p.mandar(uma);
  assert.ok(p.leves.size <= 4, `${p.leves.size} cópias guardadas`);
  assert.equal(p.leves.has(todas[0]), false);
  await p.reenviar(0);
  assert.equal(p.ids.length, 21);
  assert.ok(p.leves.size <= 4);
});

test('da folha digitalizada antiga sobra a miniatura, sem oferecer o Reenviar', async () => {
  const p = pagina({TETO: 2500, digitalizadas: true});
  for (let i = 0; i < 4; i++) await p.mandar(foto(String(i)));
  p.fotos()[0].clicar();
  assert.deepEqual([p.el('view-status').textContent, p.el('view-resend').hidden], ['só a miniatura', true]);
  p.el('view-close').clicar();
  p.fotos()[3].clicar();
  assert.equal(p.el('view-resend').hidden, false);
});

const criarLigacao = new Function(`${ler('ligacao.js')}\nreturn criarLigacao;`)();
/** Roda a ligação contra respostas em sequência; depois da última, o pedido fica no ar. */
async function conversar(/** @type {any[]} */ respostas, {demora = 0, online = true} = {}) {
  let hora = 0;
  /** @type {any[]} */ const avisos = [], materias = [], versoes = [];
  const l = criarLigacao({versao: 1, agora: () => hora, esperar: async () => {}, online: () => online, avisar: (/** @type {string} */ a) => { if (avisos.at(-1) !== a) avisos.push(a); }, materia: (/** @type {any} */ m) => materias.push(m),
    pedir: async (/** @type {number} */ v) => { versoes.push(v); hora += demora; const r = respostas.shift(); if (r === undefined) return new Promise(() => {}); if (r === null) throw Error('rede'); return r; }});
  l.ligar();
  await assentar();
  return {avisos, materias, versoes, l};
}
const OK = {ok: true, status: 200, v: 1, subject: null};

test('a matéria que muda no computador chega ao celular', async () => {
  const {materias, versoes, avisos} = await conversar([OK, {...OK, v: 2, subject: {name: 'Física'}}]);
  assert.deepEqual([materias, versoes, avisos], [[{name: 'Física'}], [1, 1, 2], ['']]);
});

test('quando a Summa para, o celular avisa na hora e não pergunta mais', async () => {
  const {avisos, versoes, l} = await conversar([OK, {ok: false, status: 404}]);
  assert.deepEqual(avisos, ['', 'parou']);
  l.ligar();
  await assentar();
  assert.equal(versoes.length, 2);
});

test('recusa na hora é a Summa fechada; demora ou celular sem rede é falta de conexão; uma falha só não assusta', async () => {
  assert.deepEqual((await conversar([null])).avisos, []);
  assert.deepEqual((await conversar([null, null])).avisos, ['parou']);
  assert.deepEqual((await conversar([null, null], {demora: 5000})).avisos, ['rede']);
  assert.deepEqual((await conversar([null, null], {online: false})).avisos, ['rede']);
  assert.deepEqual((await conversar([null, null, OK])).avisos, ['parou', '']);
});
