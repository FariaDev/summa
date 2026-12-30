// O botão principal leva letra branca: a cor de cada matéria, e a cor livre, têm de aguentá-la.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {luminance, subjectTones} from '../casca-real/src/subject.mjs';

const css = readFileSync(new URL('../casca-real/style.css', import.meta.url), 'utf8');
const onWhite = (hex) => 1.05 / (luminance(hex) + 0.05);

test('letra branca passa de 4,5:1 na cor do botão de cada matéria', () => {
  const fills = [...css.matchAll(/^\[data-subject=(\w+)\]\{[^}]*--fill:(#[0-9a-f]{6})\}/gm)];
  assert.equal(fills.length, 7);
  for (const [, id, hex] of fills) assert.ok(onWhite(hex) >= 4.5, `${id} ${hex}: ${onWhite(hex).toFixed(2)}`);
});

test('a cor livre também: clara, escura ou saturada', () => {
  for (const color of ['#ffff00', '#ffffff', '#000000', '#00ff00', '#112233', '#ff00aa', '#8f7ddb']) {
    const {fill} = /** @type {{fill: string}} */ (subjectTones(color));
    assert.ok(onWhite(fill) >= 4.5, `${color} virou ${fill}: ${onWhite(fill).toFixed(2)}`);
  }
});
