// @ts-check
/* O que foi digitado no chat lateral não se perde: volta depois de recarregar
   ou de um envio recusado, e não aparece em outra conversa. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createSidechatDraft} from '../casca-real/src/sidechat/sidechat-draft.mjs';

const assentar = async () => { for (let i = 0; i < 10; i++) await new Promise((ok) => setImmediate(ok)); };
/** @type {Map<string, string>} */
const guardado = new Map();
Object.defineProperty(globalThis, 'localStorage', {configurable: true, value: {
  getItem: (/** @type {string} */ k) => guardado.get(k) ?? null,
  setItem: (/** @type {string} */ k, /** @type {string} */ v) => guardado.set(k, String(v)),
  removeItem: (/** @type {string} */ k) => guardado.delete(k),
}});

/** O host: um rascunho por conversa, que pode demorar ou recusar. */
function host() {
  /** @type {any} */
  const h = {rascunhos: {}, falhar: false, segurar: false, presos: []};
  h.sidechatSave = async (/** @type {{id: string, draft: string}} */ {id, draft}) => {
    if (h.segurar) await new Promise((ok) => h.presos.push(ok));
    if (h.falhar) throw Error('host fora');
    h.rascunhos[id] = draft;
  };
  h.soltar = async () => { while (h.presos.length) { h.presos.shift()(); await assentar(); } };
  return h;
}

/** Uma janela: monta o chat lateral numa conversa, com o campo vazio. */
function janela(/** @type {any} */ h, id = 'c1', scope = {courseId: 'calc', session: 's1'}) {
  const campo = {value: ''};
  const state = {id, draft: '', scope};
  const drafts = createSidechatDraft({state, api: () => h, available: () => true, scopeOf: () => scope,
    promptEl: () => /** @type {any} */ (campo), paintSend() {}});
  return {
    campo, state, drafts,
    digitar: (/** @type {string} */ texto) => { campo.value = texto; drafts.onDraftInput(); },
    /** Abre a conversa com o rascunho que o host tem. */
    abrir: (useLocal = true) => drafts.restoreDraft(h.rascunhos[id] ?? '', useLocal),
  };
}

/** @param {import('node:test').TestContext} t */
function cena(t) {
  t.mock.timers.enable({apis: ['setTimeout']});
  guardado.clear();
  const h = host();
  const passar = async (ms = 1000) => { t.mock.timers.tick(ms); await assentar(); };
  return {h, passar};
}

test('recarregar antes da gravação: o texto volta e chega ao host', async (t) => {
  const {h, passar} = cena(t);
  const antes = janela(h);
  antes.digitar('por que a série diverge?');
  t.mock.timers.reset();
  t.mock.timers.enable({apis: ['setTimeout']});
  const depois = janela(h);
  depois.abrir();
  await passar();
  assert.equal(depois.campo.value, 'por que a série diverge?');
  assert.equal(h.rascunhos.c1, 'por que a série diverge?');
});

test('pausa na digitação grava no host o texto inteiro', async (t) => {
  const {h, passar} = cena(t);
  const j = janela(h);
  j.digitar('por que');
  await passar(100);
  j.digitar('por que diverge?');
  await passar();
  assert.equal(h.rascunhos.c1, 'por que diverge?');
});

test('depois de gravado, vale o que o host tem (mudou em outra janela)', async (t) => {
  const {h, passar} = cena(t);
  janela(h).digitar('primeira versão');
  await passar();
  h.rascunhos.c1 = 'versão da outra janela';
  const depois = janela(h);
  depois.abrir();
  assert.equal(depois.campo.value, 'versão da outra janela');
});

test('campo apagado de propósito continua apagado mesmo sem a gravação ter chegado', async (t) => {
  const {h, passar} = cena(t);
  const j = janela(h);
  j.digitar('rascunho velho');
  await passar();
  h.falhar = true;
  j.digitar('');
  await passar();
  const depois = janela(h);
  depois.abrir();
  assert.equal(depois.campo.value, '');
});

test('host recusando a gravação: o texto fica guardado e volta', async (t) => {
  const {h, passar} = cena(t);
  h.falhar = true;
  janela(h).digitar('não pode sumir');
  await passar();
  h.falhar = false;
  const depois = janela(h);
  depois.abrir();
  await passar();
  assert.equal(depois.campo.value, 'não pode sumir');
  assert.equal(h.rascunhos.c1, 'não pode sumir');
});

test('a resposta atrasada de uma gravação velha não descarta o texto novo', async (t) => {
  const {h, passar} = cena(t);
  h.segurar = true;
  const j = janela(h);
  j.digitar('velho');
  await passar();
  j.digitar('novo');
  h.presos.shift()();
  await assentar();
  const depois = janela(h);
  depois.abrir();
  assert.equal(depois.campo.value, 'novo');
});

test('gravação lenta não sobrescreve a mais nova no host', async (t) => {
  const {h, passar} = cena(t);
  const soltar = /** @type {Function[]} */ ([]);
  const gravar = h.sidechatSave;
  h.sidechatSave = async (/** @type {any} */ pedido) => {
    await new Promise((ok) => soltar.push(ok));
    return gravar(pedido);
  };
  const j = janela(h);
  j.digitar('A');
  await passar();
  j.digitar('AB');
  await passar();
  /* O host responde primeiro o pedido mais recente que tiver em mãos. */
  while (soltar.length) { soltar.pop()?.(); await assentar(); }
  assert.equal(h.rascunhos.c1, 'AB');
});

test('outra conversa começa vazia, e conversa nova não ressuscita o rascunho antigo', async (t) => {
  const {h, passar} = cena(t);
  janela(h).digitar('só desta conversa');
  await passar();
  const outra = janela(h, 'c2', {courseId: 'fisica', session: 's9'});
  outra.abrir();
  assert.equal(outra.campo.value, '');
  h.falhar = true;
  janela(h).digitar('sobrou só no espelho');
  await passar();
  const nova = janela(h);
  nova.drafts.restoreDraft('', false);
  assert.equal(nova.campo.value, '');
});

test('depois de enviado, o rascunho não volta', async (t) => {
  const {h, passar} = cena(t);
  h.falhar = true;
  const j = janela(h);
  j.digitar('já enviada');
  await passar();
  j.drafts.clearLocalDraft(j.state.scope);
  const depois = janela(h);
  depois.abrir();
  assert.equal(depois.campo.value, '');
});

test('envio recusado devolve o texto como foi digitado, sem passar por cima de um novo', async (t) => {
  const {h, passar} = cena(t);
  const vazio = janela(h);
  vazio.drafts.restoreRefusedDraft('  pergunta recusada\n');
  await passar();
  assert.equal(vazio.campo.value, '  pergunta recusada\n');
  assert.equal(h.rascunhos.c1, '  pergunta recusada\n');
  const ocupado = janela(h);
  ocupado.digitar('já estou escrevendo outra');
  ocupado.drafts.restoreRefusedDraft('pergunta recusada');
  await passar();
  assert.equal(ocupado.campo.value, 'já estou escrevendo outra');
  assert.equal(h.rascunhos.c1, 'já estou escrevendo outra');
});

test('trocou de conversa durante o envio: o texto volta na de origem, não na atual', async (t) => {
  const {h} = cena(t);
  const atual = janela(h, 'c2', {courseId: 'fisica', session: 's9'});
  atual.drafts.restoreOriginDraft('da conversa de cálculo', {id: 'c1', scope: {courseId: 'calc', session: 's1'}});
  assert.equal(atual.campo.value, '');
  const origem = janela(h);
  origem.abrir();
  assert.equal(origem.campo.value, 'da conversa de cálculo');
});
