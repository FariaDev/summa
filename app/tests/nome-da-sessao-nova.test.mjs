// @ts-check
/* A sessão nova ganha o nome da primeira pergunta sem esperar a reconexão. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {instalarDeskFake, instalarDomRenderer, registrarGanchoNodeModules} from './ajuda-renderer-prova-dom.mjs';

registrarGanchoNodeModules();
instalarDomRenderer();
/** @type {any[]} */ let linhas = [];
/** @type {() => void} */ let antesDeResponder = () => {};
let consultas = 0;
instalarDeskFake({conversations: async () => { consultas += 1; antesDeResponder(); return linhas; }});
const {S} = await import('../casca-real/src/state.mjs');
const {fillSessions, refreshSessionName, sessionNameOf} = await import('../casca-real/src/session-labels.mjs');

const PERGUNTA = '24/12, 09:40 · Como derivo um produto?';
function cena() {
  consultas = 0; antesDeResponder = () => {};
  Object.assign(S, {currentCourseId: 'calc', currentSession: '/s1', sessions: [
    {path: '/s1', label: '24/12, 09:40', engine: 'opencode', preview: '', started: 0},
    {path: '/s2', label: '23/12, 10:00', engine: 'opencode', preview: '', started: 0},
  ]});
  linhas = [{id: '/s2', title: '23/12, 10:00 · Outra'}, {id: '/s1', title: PERGUNTA, preview: 'Como derivo um produto?'}];
}

test('ao fim da resposta, a sessão sem nome recebe o da lista e as outras ficam', async () => {
  cena();
  assert.match(sessionNameOf(S.sessions[0]), /^Sessão de /);
  await refreshSessionName();
  assert.equal(sessionNameOf(S.sessions[0]), 'Como derivo um produto?');
  assert.equal(S.sessions[1].label, '23/12, 10:00');
  await refreshSessionName();
  assert.equal(consultas, 1, 'com nome, não pergunta de novo a cada resposta');
});

test('trocar de matéria no meio da consulta não renomeia nada', async () => {
  cena();
  antesDeResponder = () => { S.currentCourseId = 'fisica'; };
  await refreshSessionName();
  assert.equal(S.sessions[0].label, '24/12, 09:40');
});

test('cada sessão da Livre leva o assunto da primeira pergunta; o nome dado pelo aluno manda', async () => {
  cena();
  const pergunta = 'Por que o limite lateral pela direita pode ser diferente do limite pela esquerda?';
  linhas = [{id: '/a', title: 'Sessão livre', preview: `${pergunta}\n\n[Contexto da Mesa]`}, {id: '/b', title: 'Sessão livre', preview: ''}, {id: '/c', title: 'Prova 2', preview: 'Oi'}];
  fillSessions({session: '/b', sessions: linhas.map((r) => ({path: r.id, label: r.title, engine: 'opencode'}))});
  await new Promise((ok) => setTimeout(ok, 0));
  const [a, b, c] = S.sessions.map(sessionNameOf);
  assert.match(a, /^Por que o limite lateral .*…$/);
  assert.ok(a.length <= 61 && !a.includes('Contexto'));
  assert.equal(b, 'Sessão livre');
  assert.equal(c, 'Prova 2');
});
