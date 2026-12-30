// @ts-check
/* B.11 fatia 8: (a) o caminho de produção da indexação (DECISÃO nº 16) não
   exibe anfitrião — o único toque no DOM é o canvas de raster, criado
   destacado (nunca anexado) e zerado ao fim; (b) o shim da janela solta
   publica o selo do pino pela flag persistida e a sonda do chip mede o
   cabeçalho (prova GUI nas capturas; aqui o contrato do bloco). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

import {rasterizarPagina} from '../casca-real/src/livros/indice-canvas.mjs';

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

/** Canvas falso que registra qualquer tentativa de entrar no documento. */
function criarMundoCanvas() {
  const criados = [];
  const anexos = [];
  const corpoFalso = {
    appendChild: (/** @type {unknown} */ el) => { anexos.push(el); return el; },
    insertBefore: (/** @type {unknown} */ el) => { anexos.push(el); return el; },
  };
  return {
    criados,
    anexos,
    corpoFalso,
    /** @param {string} _tag */
    criarCanvas(_tag) {
      const canvas = {
        width: 0,
        height: 0,
        parentNode: null,
        getContext: () => ({
          getImageData: (/** @type {number} */ _x, /** @type {number} */ _y, w, h) => ({
            width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(255),
          }),
        }),
        toDataURL: () => 'data:image/png;base64,QUJD',
      };
      criados.push(canvas);
      return canvas;
    },
  };
}

const paginaFalsa = {
  getViewport: (/** @type {{scale: number}} */ {scale}) => ({width: 612 * scale, height: 792 * scale}),
  render: () => ({promise: Promise.resolve()}),
};

test('raster da indexação usa canvas destacado, nunca anexado ao DOM', async () => {
  const mundo = criarMundoCanvas();
  const {imagem, capa} = await rasterizarPagina(paginaFalsa, 54 / 72, true, () => mundo.criarCanvas('canvas'));
  assert.equal(mundo.criados.length, 1);
  assert.equal(mundo.criados[0].parentNode, null);
  assert.deepEqual(mundo.anexos, []);
  assert.equal(mundo.criados[0].width, 0);
  assert.equal(mundo.criados[0].height, 0);
  assert.ok(imagem.width > 0 && imagem.height > 0);
  assert.equal(capa, 'QUJD');
});

test('raster sem ser a primeira página não pede capa e segue destacado', async () => {
  const mundo = criarMundoCanvas();
  const {capa} = await rasterizarPagina(paginaFalsa, 54 / 72, false, () => mundo.criarCanvas('canvas'));
  assert.equal(capa, null);
  assert.equal(mundo.criados[0].parentNode, null);
  assert.deepEqual(mundo.anexos, []);
});

test('o caminho de produção da indexação não abre janela nem iframe', () => {
  const nucleos = readFileSync(path.join(RAIZ, 'casca-real/nucleos-casca.mjs'), 'utf8');
  const indiceCanvas = readFileSync(path.join(RAIZ, 'casca-real/src/livros/indice-canvas.mjs'), 'utf8');
  for (const proibido of ['window.open', 'createElement(\'iframe\')', 'appendChild']) {
    assert.ok(!nucleos.includes(proibido), `nucleos-casca.mjs sem ${proibido}`);
    assert.ok(!indiceCanvas.includes(proibido), `indice-canvas.mjs sem ${proibido}`);
  }
  assert.match(nucleos, /montarIndice\(doc, \{rasterizar: rasterizarPagina, progresso, formulas\}\)/);
});

test('a janela solta do porte diz se está por cima', () => {
  const shim = readFileSync(path.join(RAIZ, 'casca-real/shim-boot.mjs'), 'utf8');
  assert.match(shim, /estadoEmMemoria\.sidechatAlwaysOnTop === true/);
  assert.match(shim, /sonda solta: sempreTopo=/);
  assert.match(shim, /chip texto=/);
});
