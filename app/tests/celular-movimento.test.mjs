// @ts-check
/* Os movimentos da página do celular (`src-tauri/src/phone/movimento.js`). */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const fonte = fs.readFileSync(new URL('../src-tauri/src/phone/movimento.js', import.meta.url), 'utf8');
const criarMovimento = new Function(`${fonte}\nreturn criarMovimento;`)();

test('numa leva de fotos só a primeira se mexe; cada movimento conta a sua', () => {
  let hora = 0;
  const m = criarMovimento({agora: () => hora, calmo: () => false});
  const em = (/** @type {number} */ s, nome = 'subir') => { hora = s * 1000; return m.primeira(nome); };
  assert.deepEqual([em(0), em(12), em(30), em(55), em(55, 'visto'), em(86)], [true, false, false, false, true, true]);
});

test('com movimento reduzido nada se mexe', () => {
  assert.equal(criarMovimento({calmo: () => true}).primeira('subir'), false);
});

test('a folha chega com cada canto no canto reto', () => {
  const {leva} = criarMovimento({calmo: () => false});
  const de = [[34, 30], [146, 41], [163, 212], [18, 201]], para = [[0, 0], [150, 0], [150, 200], [0, 200]];
  const m = leva(de, para).slice(9, -1).split(',').map(Number);
  assert.equal(m.length, 16);
  de.forEach(([x, y], i) => {
    const w = m[3] * x + m[7] * y + m[15];
    const chegou = [(m[0] * x + m[4] * y + m[12]) / w, (m[1] * x + m[5] * y + m[13]) / w];
    chegou.forEach((v, eixo) => assert.ok(Math.abs(v - para[i][eixo]) < 0.05, `canto ${i}: ${chegou}`));
  });
});
