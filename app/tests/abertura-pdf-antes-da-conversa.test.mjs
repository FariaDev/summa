// @ts-check
/* Na abertura, a primeira página do PDF aparece antes da conversa guardada, e
   nada de PDF (lento, com erro, fora da tela) deixa a conversa sem aparecer. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {drawAfterPdf} from '../casca-real/src/history/history-after-pdf.mjs';

const daqui = (/** @type {number} */ ms) => new Promise((ok) => setTimeout(ok, ms));
/** @param {Record<string, any>} [mudar] */
function cena(mudar = {}) {
  /** @type {string[]} */ const ordem = [];
  const fatos = {loads: [Promise.resolve()], pageDrawn: () => ordem.includes('pdf'), readerVisible: () => true, isCurrent: () => true, listEmpty: () => true, draw: () => { ordem.push('conversa'); }, ...mudar};
  return {ordem, fatos};
}

test('a conversa espera a primeira página do PDF', async () => {
  const {ordem, fatos} = cena();
  const fim = drawAfterPdf(fatos);
  await daqui(60);
  assert.deepEqual(ordem, [], 'o PDF carregou, mas a página ainda não pintou');
  ordem.push('pdf');
  assert.equal(await fim, true);
  assert.deepEqual(ordem, ['pdf', 'conversa']);
});

test('sem PDF, com o leitor fora da tela ou com PDF que falhou, a conversa aparece na hora', async () => {
  for (const mudar of [{loads: []}, {readerVisible: () => false}, {loads: [Promise.reject(new Error('sumiu'))], readerVisible: () => false}]) {
    const {ordem, fatos} = cena({...mudar, limitMs: 60_000});
    assert.equal(await drawAfterPdf(fatos), true);
    assert.deepEqual(ordem, ['conversa']);
  }
});

test('PDF que não termina não segura a conversa', async () => {
  for (const mudar of [{loads: [new Promise(() => {})]}, {}]) {
    const {ordem, fatos} = cena({...mudar, limitMs: 40});
    assert.equal(await drawAfterPdf(fatos), true);
    assert.deepEqual(ordem, ['conversa']);
  }
});

test('a cópia do disco não entra em outra matéria nem por cima do que já está na lista', async () => {
  for (const mudar of [{isCurrent: () => false}, {listEmpty: () => false}]) {
    const {ordem, fatos} = cena({...mudar, limitMs: 20});
    assert.equal(await drawAfterPdf(fatos), false);
    assert.deepEqual(ordem, []);
  }
});

test('a abertura da matéria usa essa ordem e só esvazia a lista antes', () => {
  const estado = readFileSync(new URL('../casca-real/src/state.mjs', import.meta.url), 'utf8');
  const aplicar = estado.slice(estado.indexOf('function applyCourseData'), estado.indexOf('export async function loadCourse'));
  assert.deepEqual(aplicar.match(/showHistory\([^)]*\)/g), ['showHistory([])']);
  assert.match(estado, /const history=drawSavedHistory\(data,loads,loadGeneration\);\n await Promise\.all\(loads\)/);
});
