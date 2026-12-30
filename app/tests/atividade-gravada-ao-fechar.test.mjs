// @ts-check
/* O que o aluno mexeu numa atividade no último instante vai ao disco antes de
   a janela fechar: o módulo da tela (`activity.mjs`) contra o shim real. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from './apoio-tutor-ferramentas.mjs';
import {instalarDomRenderer, registrarGanchoNodeModules} from './ajuda-renderer-prova-dom.mjs';

/** O evento de fechar que o Rust manda à janela. @type {(() => void) | null} */
let fecharJanela = null;
const eventos = /** @type {any} */ (globalThis).__TAURI__.event;
const ouvir = eventos.listen;
eventos.listen = async (/** @type {string} */ canal, /** @type {any} */ fn) => {
  if (canal === 'casca-save-flush') fecharJanela = () => fn({payload: null});
  return ouvir(canal, fn);
};
let previas = 0;
Object.assign(globalThis, {__summaMedidorPrevia: {
  async medir() { previas += 1; return {previaId: `prv-previa${String(previas).padStart(4, '0')}`, height: 200, errors: [], consoleMessages: []}; },
  async medirAlturas() { return {heights: [[360, 200]], consoleMessages: []}; },
  montarDocumento: () => '<html></html>', montarDocumentoEstatico: () => '<html></html>', specDaPrevia: () => null,
}});
/* Quem publica espera 3 s pelo `session.tool.called`, que o servidor falso não manda. */
const esperar = globalThis.setTimeout;
globalThis.setTimeout = /** @type {any} */ ((/** @type {any} */ fn, /** @type {number} */ ms, /** @type {any[]} */ ...resto) => esperar(fn, ms === 3000 ? 30 : ms, ...resto));

const {desk} = await P.abrirApp();
test.after(P.encerrar);
const publicado = await P.chamar(P.ultimaPasta(), 'criar_atividade', {title: 'Termômetro', objective: 'ver', alternativeMarkdown: 'texto', html: '<p>oi</p>'});
assert.equal(publicado.erro, false, publicado.texto);
const [item] = (await desk.activityList()).items;
/* Daqui em diante, o DOM falso: a tela das atividades sobre o mesmo `desk`. */
globalThis.setTimeout = esperar;
registrarGanchoNodeModules();
const doc = instalarDomRenderer();
/** @type {Array<(e: any) => void>} */
const deMensagem = [];
Object.assign(globalThis, {desk, addEventListener: (/** @type {string} */ tipo, /** @type {any} */ fn) => { if (tipo === 'message') deMensagem.push(fn); }, removeEventListener() {}});
const {createActivityHost} = await import('../casca-real/src/activity.mjs');

/* Relógio parado: tudo acontece "no mesmo instante", dentro da janela em que o estado é juntado. */
const tela = createActivityHost({api: desk, now: () => 1_000_000});
tela.attach();
const slot = doc.createElement('div');
slot.className = 'activity-slot';
slot.dataset.activityCall = item.toolCallId;
doc.body.append(slot);
await tela.hydrateSlot(slot, {live: false});
const ctl = tela.cards.get(item.toolCallId);
assert.ok(ctl, 'o cartão da atividade foi montado');
tela.mount(ctl);
assert.ok(ctl.frame, 'o quadro foi criado');
const quadro = {postMessage() {}};
ctl.frame.contentWindow = quadro;
const doQuadro = (/** @type {string} */ type, /** @type {any} */ payload) => {
  for (const fn of deMensagem) fn({source: quadro, origin: 'null', data: {v: 1, type, id: item.id, version: item.version, hash: item.hash, payload}});
};

/** O que está no disco da atividade. */
const noDisco = async () => (await desk.activityStateGet({id: item.id, version: item.version, hash: item.hash, scopeRef: ctl.scopeRef})).state;

test('resposta ainda juntando no momento de fechar: vai ao disco antes de a janela fechar', async () => {
  doQuadro('state', {passo: 1});
  doQuadro('attempt', {resposta: 'a'});
  await P.ate(async () => (await noDisco())?.values?.passo === 1, 'a primeira gravação');
  await P.ate(() => !ctl.saveInFlight && !ctl.dirty, 'o cartão em repouso');
  /** @type {any} */
  let aoFechar = null;
  P.comandosExtras.casca_fechar_janela = () => { aoFechar = P.atividades.estadoItens(item.conversationId || P.ultimaPasta().split('/').pop()); return null; };
  doQuadro('state', {passo: 2});
  assert.ok(ctl.pendingState !== undefined, 'o segundo estado ficou esperando');
  assert.ok(fecharJanela, 'o shim escuta o fechamento');
  fecharJanela();
  await P.ate(() => aoFechar, 'a janela fechar');
  assert.match(JSON.stringify(aoFechar), /"passo":2/);
});
