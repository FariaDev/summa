// @ts-check
/* Cortar e "digitalizar" a foto na página do celular: as contas de
   `src-tauri/src/phone/digitalizar.js`, que entram no script da página. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const fonte = fs.readFileSync(new URL('../src-tauri/src/phone/digitalizar.js', import.meta.url), 'utf8');
const {acharCantos, endireitar, clarear, quadroValido, tamanhoDaFolha} = new Function(`${fonte}\nreturn {acharCantos, endireitar, clarear, quadroValido, tamanhoDaFolha};`)();

/** @typedef {[number, number]} Ponto */
/** @param {number} width @param {number} height @param {(x: number, y: number) => number[]} cor */
function imagem(width, height, cor) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0, at = 0; y < height; y++) for (let x = 0; x < width; x++, at += 4) data.set([...cor(x, y), 255], at);
  return {data, width, height};
}
const dentro = (/** @type {Ponto[]} */ q, /** @type {number} */ x, /** @type {number} */ y) => q.every(([ax, ay], i) => {
  const [bx, by] = q[(i + 1) % 4];
  return (bx - ax) * (y - ay) - (by - ay) * (x - ax) >= 0;
});
const MADEIRA = [132, 92, 60], PAPEL = [240, 235, 224];
/** @type {Ponto[]} */
const FOLHA = [[34, 30], [146, 41], [163, 212], [18, 201]];
const perto = (/** @type {Ponto[]} */ achado, /** @type {Ponto[]} */ esperado, tolerancia = 3) => achado.forEach(([x, y], i) => assert.ok(Math.hypot(x - esperado[i][0], y - esperado[i][1]) <= tolerancia, `canto ${i}: ${x},${y}; esperado ${esperado[i]}`));

test('acha os cantos da folha sobre a mesa, também com sombra num canto', () => {
  perto(acharCantos(imagem(180, 240, (x, y) => (dentro(FOLHA, x, y) ? PAPEL : MADEIRA))), FOLHA);
  const comSombra = imagem(180, 240, (x, y) => (dentro(FOLHA, x, y) ? PAPEL : MADEIRA).map((v) => v * (x + y > 290 ? 0.62 : 1)));
  perto(acharCantos(comSombra), FOLHA);
});

test('sem folha clara à vista não chuta: papel na foto toda e mesa branca', () => {
  assert.equal(acharCantos(imagem(180, 240, () => PAPEL)), null);
  assert.equal(acharCantos(imagem(180, 240, (x, y) => (dentro(FOLHA, x, y) ? PAPEL : [228, 226, 222]))), null);
});

test('endireitar leva cada canto do quadro ao canto da folha', () => {
  const cores = [[250, 0, 0], [0, 250, 0], [0, 0, 250], [250, 250, 0]];
  const foto = imagem(180, 240, (x, y) => cores[FOLHA.map(([u, v]) => Math.hypot(u - x, v - y)).reduce((m, d, i, a) => (d < a[m] ? i : m), 0)]);
  const {data, width, height} = endireitar(foto, FOLHA, 2000);
  assert.deepEqual({width, height}, tamanhoDaFolha(FOLHA, 2000));
  assert.ok(height > width);
  const cor = (/** @type {number} */ x, /** @type {number} */ y) => [...data.slice((y * width + x) * 4, (y * width + x) * 4 + 3)];
  assert.deepEqual([cor(2, 2), cor(width - 3, 2), cor(width - 3, height - 3), cor(2, height - 3)], cores);
  assert.equal(Math.max(...Object.values(tamanhoDaFolha(FOLHA, 100))), 100);
});

test('clarear deixa o papel branco, tira a sombra e o lápis claro fica mais forte, não some', () => {
  const luz = (/** @type {number} */ x) => 1 - 0.35 / (1 + Math.exp(-(x - 200) / 12));
  const traco = (/** @type {number} */ y) => y % 40 < 3;
  /* Em 200 passa a borda da sombra. */
  for (const lapis of [0.95, 0.9, 0.8]) {
    const {data, width} = clarear(imagem(400, 400, (x, y) => PAPEL.map((v) => v * luz(x) * (traco(y) ? lapis : 1))));
    for (const x of [40, 200, 360]) {
      const papel = data[(100 * width + x) * 4 + 1] / 255, risco = data[(121 * width + x) * 4 + 1] / 255;
      assert.ok(papel >= (x === 200 ? 0.94 : 0.97), `papel em ${x}: ${papel}`);
      assert.ok(risco <= lapis, `lápis ${lapis} em ${x} saiu ${risco}`);
    }
  }
});

test('clarear guarda a cor da caneta e o bloco escuro grande', () => {
  const {data, width} = clarear(imagem(400, 400, (x, y) => (x > 250 && y > 250 ? [60, 60, 70] : y % 40 < 3 ? [190, 30, 40] : PAPEL)));
  const [r, g] = data.slice((121 * width + 50) * 4);
  assert.ok(r > 150 && g < 40, `vermelho saiu ${r},${g}`);
  assert.ok(data[(320 * width + 320) * 4] < 90, 'a figura escura não vira papel');
});

test('quadro cruzado, com canto para dentro ou fino demais não vale', () => {
  assert.equal(quadroValido(FOLHA, 180, 240), true);
  assert.equal(quadroValido([FOLHA[1], FOLHA[0], FOLHA[2], FOLHA[3]], 180, 240), false);
  assert.equal(quadroValido([FOLHA[0], FOLHA[1], [60, 80], FOLHA[3]], 180, 240), false);
  assert.equal(quadroValido([[0, 0], [180, 0], [180, 1], [0, 1]], 180, 240), false);
});

test('a página manda a foto no lado que a Summa aceita sem comprimir de novo', () => {
  const ler = (/** @type {string} */ caminho) => fs.readFileSync(new URL(`../${caminho}`, import.meta.url), 'utf8');
  const lado = Number(ler('src-tauri/src/phone/revisao.js').match(/LADO_ENVIO = (\d+)/)?.[1]);
  assert.ok(lado > 0);
  assert.equal(Number(ler('casca-real/src/phone/phone-photo.mjs').match(/const MAX_EDGE=(\d+);/)?.[1]), lado);
});
