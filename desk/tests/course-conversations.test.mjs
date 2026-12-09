/* Lista de conversas: resposta vazia do host é verdade (matéria sem conversa
   alguma), não falha (#690-1). Com `S.sessions` sujo, o vazio mostra o estado
   vazio; só a falha do IPC (resposta nula) cai para a lista em memória.
   Rodar: node --test --test-force-exit tests/course-conversations.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import {installDom} from './dom-shim.mjs';

const {window, elFor} = installDom();
const state = await import('../src/state.mjs');
const {S} = state;
const {renderConversations} = await import('../src/course-conversations.mjs');

const loggedLines = [];
window.desk.logError = async (line) => { loggedLines.push(String(line)); };

function primeConversations(response) {
  S.currentCourseId = 'curso-x';
  S.currentSession = '/atual.jsonl';
  S.engine = 'opencode';
  S.modelCatalog = [];
  S.sessions = [{path: '/velha.jsonl', label: 'Conversa velha', preview: 'oi', started: 1, engine: 'opencode'}];
  window.desk.conversations = response;
  loggedLines.length = 0;
  elFor('#toast').replaceChildren();
  elFor('#conv-list').replaceChildren();
}

test('#690-1: host responde [] e a lista mostra vazio, sem ressuscitar a sessão velha', async () => {
  primeConversations(async () => []);
  await renderConversations();
  const rows = elFor('#conv-list').children;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].className, 'conv-empty');
});

test('#690-1/#706-4: falha do IPC mantém o fallback, registra no log e avisa', async () => {
  primeConversations(async () => { throw Error('IPC caiu'); });
  await renderConversations();
  const rows = elFor('#conv-list').children;
  assert.equal(rows.length, 1);
  assert.match(rows[0].className, /^conv-row/);
  assert.deepEqual(loggedLines, ['conversations: IPC caiu']);
  assert.ok(elFor('#toast').children.length > 0, 'o aviso session.loadFailed saiu em toast');
});

test('#690-1: resposta com itens é a lista mostrada', async () => {
  primeConversations(async () => [{id: '/nova.jsonl', title: 'Estudando limites', preview: 'quero revisar', at: 2, engine: 'opencode'}]);
  await renderConversations();
  const rows = elFor('#conv-list').children;
  assert.equal(rows.length, 1);
  assert.match(rows[0].className, /^conv-row/);
  assert.equal(rows[0].dataset?.id, '/nova.jsonl');
});
