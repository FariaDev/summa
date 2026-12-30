import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {newCourseFacts} from '../casca-real/src/nova-materia-fatos.mjs';
import {pickContextNotice} from '../casca-real/src/context-notice.mjs';

const courses = [{id: 'calc', name: 'Cálculo I'}];

test('nova matéria pede nome e pasta antes de gravar', () => {
  assert.deepEqual(newCourseFacts({name: '  ', folder: '/a', courses}), {error: 'newCourse.needName'});
  assert.deepEqual(newCourseFacts({name: 'Química', folder: '', courses}), {error: 'newCourse.needFolder'});
  assert.deepEqual(newCourseFacts({name: ' Química ', folder: '/a', courses}), {id: 'Química', name: 'Química'});
});

test('nome ou id repetido não substitui a matéria que já existe', () => {
  for (const name of ['cálculo i', 'CALC']) {
    assert.deepEqual(newCourseFacts({name, folder: '/a', courses}), {error: 'settings.error.duplicate'});
  }
});

test('a falha ao salvar passa na frente dos outros avisos da caixa', () => {
  const notice = (id) => ({id, text: id, actions: []});
  assert.equal(pickContextNotice(['passivity', 'context', 'desk-save'].map(notice))?.id, 'desk-save');
  assert.equal(pickContextNotice([]), undefined);
});

test('toda figura tem nome nos dois idiomas', async () => {
  const {FIGURE_IDS} = await import('../casca-real/src/subject.mjs');
  for (const language of ['pt-BR', 'en']) {
    const words = JSON.parse(readFileSync(new URL(`../casca-real/src/locales/${language}.json`, import.meta.url), 'utf8'));
    for (const id of FIGURE_IDS) assert.ok(words[`newCourse.figure.${id}`], `${language} ${id}`);
  }
});
