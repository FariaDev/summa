// @ts-check
/* O diálogo "Relatar um problema" de verdade (`src/triage.mjs`) sobre o DOM
   falso: falha com frase e botão, sem caixa vazia, e o relatório à vista antes
   de o navegador (falso) abrir. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {instalarDeskFake, instalarDomRenderer, registrarGanchoNodeModules} from './ajuda-renderer-prova-dom.mjs';

registrarGanchoNodeModules();
const documento = instalarDomRenderer();
instalarDeskFake();

/** O DOM falso não lê HTML: cria aqui os elementos com id do diálogo. */
const anexar = documento.body.append.bind(documento.body);
documento.body.append = (/** @type {any[]} */ ...nos) => {
  anexar(...nos);
  for (const no of nos.filter((item) => item.id === 'triage-dialog')) {
    documento._porSeletor.set('#triage-dialog', no);
    no.showModal = () => { no.open = true; };
    for (const [, tag, atributos] of no.innerHTML.matchAll(/<(\w+)([^>]*\bid="[^"]+"[^>]*)>/g)) {
      const el = documento.createElement(tag);
      for (const [, nome, valor] of atributos.matchAll(/([\w-]+)="([^"]*)"/g)) el.setAttribute(nome, valor);
      el.hidden = /\bhidden\b/.test(atributos);
      el.disabled = /\bdisabled\b/.test(atributos);
      no.append(el);
      documento._porSeletor.set(`#${el.id}`, el);
    }
  }
};
const {initTriage, openTriage} = await import('../casca-real/src/triage.mjs');
const {t} = await import('../casca-real/src/ui-text.mjs');
initTriage();
const el = (/** @type {string} */ id) => documento.querySelector(`#triage-${id}`);
const clicar = async (/** @type {string} */ id) => { el(id).dispatchEvent({type: 'click'}); await new Promise((pronto) => setTimeout(pronto, 0)); };

const RESULTADO = {
  report: '## Ambiente\n- Summa: 1.5.3', agentPrompt: 'prompt', issue: {url: 'https://github.com/FariaDev/summa/issues/new?title=a&body=b', truncated: false},
  opencode: {command: null, reason: 'triage.opencode.missing'},
};

test('falha mostra a frase e Tentar de novo, sem caixa; a segunda tentativa mostra o relatório', async () => {
  /** @type {any[]} */
  const respostas = [{ok: false}, new Error('ponte caiu'), {ok: true, result: RESULTADO}];
  /** @type {any} */ (window).desk = {triageReport: async () => { const r = respostas.shift(); if (r instanceof Error) throw r; return r; }};
  await openTriage();
  for (let i = 0; i < 2; i += 1) {
    assert.equal(el('status').textContent, t('triage.failed'));
    assert.equal(el('report').hidden, true);
    assert.equal(el('retry').hidden, false);
    assert.equal(el('open-issue').disabled, true);
    await clicar('retry');
  }
  assert.equal(el('report').textContent, RESULTADO.report);
  assert.equal(el('report').hidden, false);
  assert.equal(el('retry').hidden, true);
  assert.equal(el('open-issue').disabled, false);
});

test('o clique abre só o endereço do relatório à vista; se falhar, diz como repetir', async () => {
  /** @type {string[]} */
  const abertos = [];
  let ok = false;
  /** @type {any} */ (window).desk = {
    triageReport: async () => ({ok: true, result: RESULTADO}),
    triageOpenIssue: async (/** @type {string} */ url) => { abertos.push(url); return {ok}; },
  };
  await openTriage();
  assert.deepEqual(abertos, [], 'nada abre sem o clique');
  await clicar('open-issue');
  assert.equal(el('status').textContent, t('triage.openFailed'));
  ok = true;
  await clicar('open-issue');
  assert.equal(el('status').textContent, t('triage.opened'));
  assert.deepEqual(abertos, [RESULTADO.issue.url, RESULTADO.issue.url]);
});

test('resposta atrasada de um pedido antigo não pinta por cima da nova', async () => {
  /** @type {Array<(r: any) => void>} */
  const soltar = [];
  /** @type {any} */ (window).desk = {triageReport: () => new Promise((pronto) => soltar.push(pronto))};
  const velho = openTriage();
  const novo = openTriage();
  soltar[1]({ok: true, result: RESULTADO});
  await novo;
  soltar[0]({ok: false});
  await velho;
  assert.equal(el('report').textContent, RESULTADO.report);
  assert.equal(el('retry').hidden, true);
});
