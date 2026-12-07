import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeAccessibility,DEFAULT_ACCESSIBILITY,UI_SCALES} from '../src/settings/accessibility-preferences.mjs';
import sanitize from '../desk-state-sanitize.cjs';

test('padrões de acessibilidade = a Summa de antes', () => {
  assert.deepEqual(DEFAULT_ACCESSIBILITY, {reduceMotion: false, uiScale: 1, moreContrast: false, underlineLinks: false});
  assert.deepEqual(normalizeAccessibility(undefined), DEFAULT_ACCESSIBILITY);
  assert.deepEqual(sanitize.sanitizeState({}).a11y, DEFAULT_ACCESSIBILITY, 'desk.json sem a11y continua como hoje');
});

test('só valores conhecidos entram; o resto fica com o atual', () => {
  const current = {reduceMotion: true, uiScale: 1.25, moreContrast: false, underlineLinks: true};
  assert.deepEqual(normalizeAccessibility({uiScale: 3, reduceMotion: 'sim', moreContrast: 1}, current), current);
  assert.deepEqual(normalizeAccessibility({uiScale: '1.5'}).uiScale, 1.5);
  assert.deepEqual(normalizeAccessibility([true]), DEFAULT_ACCESSIBILITY);
  for (const scale of UI_SCALES) assert.equal(normalizeAccessibility({uiScale: scale}).uiScale, scale);
  assert.ok(UI_SCALES[0] === 0.9 && UI_SCALES.at(-1) === 1.5, 'de 90% a 150%');
});

test('o desk.json limpa a11y', () => {
  const out = sanitize.sanitizeState({a11y: {uiScale: 1.1, underlineLinks: true, extra: 'x'}}).a11y;
  assert.deepEqual(out, {reduceMotion: false, uiScale: 1.1, moreContrast: false, underlineLinks: true});
});
