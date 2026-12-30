// @ts-check
/* O rodapé da lateral fica fora do que rola: em janela baixa, com muitas matérias,
   as Configurações sumiam sem sinal. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

const html = readFileSync(new URL('../casca.html', import.meta.url), 'utf8');
/** Os ids abertos em volta de `id`, pelo aninhamento das tags da lateral. @param {string} id */
function emVoltaDe(id) {
  const lateral = html.slice(html.indexOf('<header aria-label="Lateral"'), html.indexOf('</header>') + 9);
  /** @type {string[]} */
  const pilha = [];
  for (const [, fecha, , attrs] of lateral.matchAll(/<(\/?)(header|div|button|span|kbd)\b([^>]*)>/g)) {
    if (fecha) { pilha.pop(); continue; }
    const este = /\bid="([^"]+)"/.exec(attrs)?.[1] ?? '';
    if (este === id) return pilha.filter(Boolean);
    pilha.push(este);
  }
  throw new Error(`#${id} não está na lateral`);
}

test('matérias, Plano e sessões rolam', () => {
  for (const id of ['course-tabs', 'study-plan-menu', 'side-sessions']) assert.deepEqual(emVoltaDe(id), ['side-scroll'], id);
});
test('busca, aviso de atualização, Configurações e Guia não rolam', () => {
  for (const id of ['palette-field', 'update-notice', 'settings-trigger', 'side-help']) assert.deepEqual(emVoltaDe(id), [], id);
});
test('o esmaecido só aparece do lado em que há mais', async () => {
  const fonte = readFileSync(new URL('../casca-real/src/side-scroll.mjs', import.meta.url), 'utf8');
  const moreSides = new Function(`${/export (function moreSides[\s\S]*?\n\})/.exec(fonte)?.[1]};return moreSides`)();
  assert.deepEqual(moreSides({scrollTop: 0, scrollHeight: 400, clientHeight: 400}), {up: false, down: false});
  assert.deepEqual(moreSides({scrollTop: 0, scrollHeight: 900, clientHeight: 400}), {up: false, down: true});
  assert.deepEqual(moreSides({scrollTop: 500, scrollHeight: 900, clientHeight: 400}), {up: true, down: false});
});
