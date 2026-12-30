// @ts-check
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {PAUSA_PINTURA_MS, fotografarAposAtivar} from '../scripts/foto-apos-ativar.mjs';

/** Janela encoberta do WebKit: só fica pintada um tempo depois de ativada. */
function criarJanelaEncobertaFake(pinturaMs = 170) {
  let agora = 0;
  let ativadaEm = Number.POSITIVE_INFINITY;
  /** @type {string[]} */
  const fotos = [];
  return {
    fotos,
    ativar: async () => { ativadaEm = agora; },
    esperar: async (/** @type {number} */ ms) => { agora += ms; },
    capturar: async () => { fotos.push(agora - ativadaEm >= pinturaMs ? 'pintada' : 'em branco'); },
  };
}

test('a foto só sai depois de a janela ativada ter tempo de pintar', async () => {
  const janela = criarJanelaEncobertaFake();
  await fotografarAposAtivar(janela);
  assert.deepEqual(janela.fotos, ['pintada']);
  assert.equal(PAUSA_PINTURA_MS, 800);
});

test('falha na ativação não vira foto', async () => {
  const janela = criarJanelaEncobertaFake();
  const ativar = async () => { throw new Error('sem foco'); };
  await assert.rejects(fotografarAposAtivar({...janela, ativar}), /sem foco/);
  assert.deepEqual(janela.fotos, []);
});

test('pausa zero ou inválida é recusada com o valor recebido', async () => {
  for (const pausaMs of [0, -1, Number.NaN]) {
    const janela = criarJanelaEncobertaFake();
    await assert.rejects(fotografarAposAtivar({...janela, pausaMs}), /pausaMs inválida: recebido/);
    assert.deepEqual(janela.fotos, []);
  }
});
