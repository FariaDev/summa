// @ts-check
/* Restaurar um backup acontece uma vez só: segundo clique e Esc no meio não
   recomeçam nem apagam a cópia que está sendo lida. O painel da tela
   (`backup-panel.mjs`) contra o shim real; só os comandos do Rust são falsos. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from './apoio-tutor-ferramentas.mjs';
import {instalarDomRenderer, registrarGanchoNodeModules} from './ajuda-renderer-prova-dom.mjs';

/** Segura um comando até o teste soltar. @type {Map<string, Promise<void>>} */
const presos = new Map();
const segurar = (/** @type {string} */ comando) => {
  let soltar = () => {};
  presos.set(comando, new Promise((r) => { soltar = () => { presos.delete(comando); r(); }; }));
  return () => soltar();
};
let falhar = false;
const comando = (/** @type {string} */ nome, /** @type {any} */ resposta) => {
  P.comandosExtras[nome] = async (/** @type {any} */ a) => { await presos.get(nome); return resposta(a); };
};
comando('casca_copia_config_ler', () => ({destination: '/copias', keep: 10, auto: false}));
comando('casca_copia_listar', () => []);
comando('casca_copia_preparar', (a) => ({planId: a.planId, snapshotId: a.versaoId, snapshotCreated: '2026-01-01T00:00:00.000Z',
  bytes: 10, entries: 1, replaced: ['a.txt'], created: [], external: [], materials: []}));
comando('casca_copia_confirmar_restauracao', () => true);
comando('casca_copia_aplicar', (a) => {
  if (falhar) throw Error('disco cheio');
  return {applied: true, planId: a.planId, written: 1, external: [], materials: [], materialsRemapped: []};
});
comando('casca_copia_cancelar', (a) => ({cancelled: true, planId: a.planId}));

const {desk} = await P.abrirApp();
test.after(P.encerrar);
registrarGanchoNodeModules();
const doc = instalarDomRenderer();
Object.assign(globalThis, {desk, addEventListener() {}, removeEventListener() {}});
const {initBackupPanel} = await import('../casca-real/src/backup-panel.mjs');

/* A ponte do painel com o `desk`, como `main.mjs` a monta. */
const painel = initBackupPanel(doc, {
  status: () => desk.backupStatus(), listar: () => desk.backupList(), curso: () => desk.backupActiveCourse(), obterConfig: () => desk.backupConfig(),
  previaRestauracao: (/** @type {string} */ id) => desk.backupRestorePreview(id),
  aplicarRestauracao: (/** @type {string} */ id, /** @type {any} */ o) => desk.backupRestoreApply(id, o),
  cancelarRestauracao: (/** @type {string} */ id) => desk.backupRestoreCancel(id),
});
const dialogo = /** @type {any} */ (painel.element);
const clicar = (/** @type {string} */ acao, /** @type {string} */ id = '') => {
  const botao = doc.createElement('button');
  botao.setAttribute('data-bkp-act', acao);
  if (id) botao.setAttribute('data-bkp-id', id);
  dialogo.dispatchEvent({type: 'click', target: botao});
};
const esc = () => dialogo.dispatchEvent({type: 'keydown', key: 'Escape', preventDefault() {}});
const quantos = (/** @type {string} */ nome) => P.chamadas.filter(([c]) => c === nome).length;
const pausa = (ms = 80) => new Promise((r) => setTimeout(r, ms));
async function comPrevia() {
  presos.clear(); falhar = false;
  if (dialogo.open) painel.fechar();
  await painel.abrirRestaurar();
  clicar('previa', 'snap-20260101');
  await P.ate(() => painel.estado.planId, 'a prévia');
  P.chamadas.length = 0;
}

for (const [etapa, nome] of [['na confirmação', 'casca_copia_confirmar_restauracao'], ['aplicando', 'casca_copia_aplicar']]) {
  test(`segundo clique e Esc ${etapa}: uma restauração só, e a cópia fica até o fim`, async () => {
    await comPrevia();
    const soltar = segurar(nome);
    clicar('aplicar');
    await P.ate(() => quantos(nome) === 1, etapa);
    clicar('aplicar');
    esc();
    clicar('fechar');
    await pausa();
    assert.equal(dialogo.open, true, 'o painel espera a restauração terminar');
    assert.equal(quantos('casca_copia_cancelar'), 0, 'a cópia preparada não é apagada');
    soltar();
    await P.ate(() => !painel.estado.busy, 'o fim da restauração');
    assert.equal(quantos('casca_copia_confirmar_restauracao'), 1);
    assert.equal(quantos('casca_copia_aplicar'), 1);
    assert.equal(quantos('casca_copia_cancelar'), 0);
    assert.equal(painel.estado.planId, '');
    esc();
    assert.equal(dialogo.open, false, 'terminada, o Esc fecha');
  });
}

test('restauração que falha libera o painel: Esc fecha e descarta a cópia preparada', async () => {
  await comPrevia();
  falhar = true;
  clicar('aplicar');
  await P.ate(() => quantos('casca_copia_aplicar') === 1 && !painel.estado.busy, 'a falha');
  esc();
  assert.equal(dialogo.open, false);
  await P.ate(() => quantos('casca_copia_cancelar') === 1, 'o descarte');
});

test('Esc antes de restaurar descarta a cópia preparada e não aplica nada', async () => {
  await comPrevia();
  esc();
  clicar('aplicar');
  await P.ate(() => quantos('casca_copia_cancelar') === 1, 'o descarte');
  await pausa();
  assert.equal(quantos('casca_copia_aplicar'), 0);
});
