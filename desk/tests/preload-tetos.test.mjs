/* Guarda dos tetos do preload (#715): o preload roda em sandbox e não importa
   o store nem o núcleo gerado, então os números vivem nos três lugares. Este
   teste lê o preload como texto (mesmo padrão do preload-message-mark) e exige
   que cada teto seja igual ao exportado do store e ao do artefato gerado de
   freeworkspaces — divergência de um lado só reprova aqui, em vez de virar erro
   genérico na tela. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const activityStore = require('../activity-store.cjs');
const freeworkspacesCore = require('../src/generated/freeworkspaces.core.js').default;
const preloadSource = fs.readFileSync(new URL('../preload.cjs', import.meta.url), 'utf8');

/**
 * Lê um teto declarado no preload como texto.
 * @param {string} name nome da constante no preload (ex.: MAX_FREE_MARKDOWN)
 * @returns {number} valor declarado
 * @example preloadTeto('MAX_ACTIVITY_VALUES') // 16384
 */
function preloadTeto(name) {
  const match = preloadSource.match(new RegExp(`\\b${name}=(\\d+)\\b`));
  assert.ok(match, `preload.cjs sem a declaração ${name}=<número>; esperado o teto presente no fonte`);
  return Number(match[1]);
}

/**
 * Exige que o teto do preload seja o mesmo da fonte dona do número.
 * @param {string} preloadName nome da constante no preload
 * @param {number} expected valor da fonte (store exportado ou núcleo gerado)
 * @param {string} sourceName fonte do valor esperado, para a mensagem de erro
 */
function exigeTetoIgual(preloadName, expected, sourceName) {
  const received = preloadTeto(preloadName);
  assert.equal(received, expected, `${preloadName} no preload.cjs: recebido ${received}, esperado ${expected} (de ${sourceName}, #715)`);
}

test('preload: tetos da atividade iguais aos exportados do activity-store', () => {
  exigeTetoIgual('MAX_ACTIVITY_VALUES', activityStore.MAX_VALUES_BYTES, 'activity-store.cjs MAX_VALUES_BYTES');
  exigeTetoIgual('MAX_ACTIVITY_ATTEMPT', activityStore.MAX_ATTEMPT_BYTES, 'activity-store.cjs MAX_ATTEMPT_BYTES');
  exigeTetoIgual('MAX_ACTIVITY_ENVELOPE', activityStore.MAX_STATE_ENVELOPE_BYTES, 'activity-store.cjs MAX_STATE_ENVELOPE_BYTES');
});

test('preload: tetos da aba Livre iguais aos do núcleo gerado freeworkspaces', () => {
  exigeTetoIgual('MAX_FREE_TITLE', Number(freeworkspacesCore.maxTitle()), 'freeworkspaces.core.js maxTitle()');
  exigeTetoIgual('MAX_FREE_NAME', Number(freeworkspacesCore.maxName()), 'freeworkspaces.core.js maxName()');
  exigeTetoIgual('MAX_FREE_MARKDOWN', Number(freeworkspacesCore.maxDraftChars()), 'freeworkspaces.core.js maxDraftChars()');
});
