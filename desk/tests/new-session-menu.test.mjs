/* Menu "Nova sessão" do cabeçalho (#87): rótulo, ordem e "(atual)". Puro, sem janela. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {sessionChoices} from '../src/new-session-menu.mjs';

function setup({engine = 'opencode', detected = {opencode: '/bin/opencode'}, visible = ['opencode'], ready = () => true} = {}) {
  return {state: {engine, detected}, visibleEngines: () => visible, engineReady: ready};
}

test('só o OpenCode entra no menu; com um motor só quem chama esconde o menu (#721 etapa 2)', () => {
  const choices = sessionChoices(setup({engine: 'opencode', visible: ['claude', 'opencode']}));
  assert.deepEqual(choices.map((choice) => choice.engine), ['opencode'], 'o Claude não é mais escolha de sessão nova');
  assert.equal(choices[0].current, true);
  assert.match(choices[0].label, /OpenCode/);
});

test('motor fora da vista ou não pronto fica de fora', () => {
  assert.deepEqual(sessionChoices(setup({visible: ['opencode']})).map((choice) => choice.engine), ['opencode']);
  assert.deepEqual(
    sessionChoices(setup({ready: ({engine}) => engine === 'opencode'})).map((choice) => choice.engine),
    ['opencode'],
  );
  assert.deepEqual(sessionChoices(setup({visible: ['pi', 'opencode']})).map((choice) => choice.engine), ['opencode']);
});

test('com um motor só a lista tem um item e quem chama esconde o menu', () => {
  const choices = sessionChoices(setup({visible: ['opencode'], engine: 'opencode'}));
  assert.equal(choices.length, 1);
  assert.equal(choices[0].current, true);
});
