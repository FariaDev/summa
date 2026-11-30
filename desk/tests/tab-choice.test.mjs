import test from 'node:test';
import assert from 'node:assert/strict';
import {courseTabsOnly, tabShown, toolTabsFacts, planShown} from '../src/tab-choice.mjs';

test('#326: a Livre sai da lista de matérias porque vira ferramenta', () => {
  assert.deepEqual(courseTabsOnly([{id: 'calc'}, {id: 'mesa-free'}, {id: 'fis'}]), [{id: 'calc'}, {id: 'fis'}]);
  assert.deepEqual(courseTabsOnly(undefined), []);
});

test('#326: só o false explícito esconde; matéria sempre aparece', () => {
  assert.equal(tabShown({}, 'review', true), true);
  assert.equal(tabShown({notebookTab: false}, 'review', true), false);
  assert.equal(tabShown({geogebraTab: false}, 'geogebra', true), false);
  assert.equal(tabShown({booksTab: false}, '/livros', true), false);
  assert.equal(tabShown({notebookTab: false}, 'calc', true), true);
  assert.equal(tabShown(undefined, 'geogebra', true), true);
});

test('#326: a Livre desligada só some quando há matéria', () => {
  assert.equal(tabShown({freeTab: false}, 'mesa-free', true), false);
  assert.equal(tabShown({freeTab: false}, 'mesa-free', false), true);
});

test('#326: fatos do núcleo e o Plano', () => {
  assert.deepEqual(toolTabsFacts({geogebraTab: false}, 'Livre'), {$: 'ToolTabs', notebook: true, geogebra: false, books: true, free: true, freeName: 'Livre'});
  assert.equal(planShown({}), true);
  assert.equal(planShown({planTab: false}), false);
});
