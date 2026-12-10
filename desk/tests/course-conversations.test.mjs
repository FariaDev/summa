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

/* Mutantes (#546): a lista consultada durante uma troca não pode pintar na
   matéria nova — a consulta se repete até o par matéria/sessões estabilizar. */
test('troca de matéria durante a consulta repete a consulta', async () => {
  let calls = 0;
  primeConversations(async () => {
    calls += 1;
    if (calls === 1) {
      S.currentCourseId = 'curso-y';
      return [{id: '/velha.jsonl', title: 'Conversa velha', preview: 'oi', at: 1, engine: 'opencode'}];
    }
    return [{id: '/nova.jsonl', title: 'Conversa nova', preview: 'oi', at: 2, engine: 'opencode'}];
  });
  await renderConversations();
  assert.equal(calls, 2, 'a resposta da matéria antiga é descartada e a consulta se repete');
  assert.equal(elFor('#conv-list').children[0].dataset?.id, '/nova.jsonl');
});

test('troca das sessões em memória durante a consulta repete a consulta', async () => {
  let calls = 0;
  primeConversations(async () => {
    calls += 1;
    if (calls === 1) {
      S.sessions = [{path: '/outra.jsonl', label: 'Outra', preview: '', started: 3, engine: 'opencode'}];
      return [{id: '/velha.jsonl', title: 'Conversa velha', preview: 'oi', at: 1, engine: 'opencode'}];
    }
    return [{id: '/nova.jsonl', title: 'Conversa nova', preview: 'oi', at: 2, engine: 'opencode'}];
  });
  await renderConversations();
  assert.equal(calls, 2);
  assert.equal(elFor('#conv-list').children[0].dataset?.id, '/nova.jsonl');
});

test('resposta nula do host usa o fallback em memória sem toast de falha', async () => {
  primeConversations(async () => null);
  await renderConversations();
  const rows = elFor('#conv-list').children;
  assert.equal(rows.length, 1, 'a sessão em memória é a mostrada');
  assert.equal(rows[0].dataset?.id, '/velha.jsonl');
  assert.equal(elFor('#toast').children.length, 0, 'nula não é falha do IPC');
  assert.deepEqual(loggedLines, [], 'nada vai para o log');
});

function rowParts(row) {
  const line = row.children[0];
  const meta = row.children[1];
  const preview = row.children[2] || null;
  return {line, meta, preview};
}

test('a conversa atual ganha a classe current e a etiqueta na primeira linha', async () => {
  primeConversations(async () => [{id: '/atual.jsonl', title: 'Estudando limites', preview: 'quero revisar', at: 2, engine: 'opencode'}]);
  await renderConversations();
  const row = elFor('#conv-list').children[0];
  assert.equal(row.className, 'conv-row current');
  const tags = rowParts(row).line.children.filter((child) => child.className === 'conv-tag');
  assert.equal(tags.length, 1, 'a etiqueta de atual aparece uma vez');
});

test('prévia que só repete o título não vira segunda linha', async () => {
  primeConversations(async () => [
    {id: '/a.jsonl', title: 'Estudando limites', preview: 'Estudando limites e mais um pouco', at: 2, engine: 'opencode'},
    {id: '/b.jsonl', title: 'Estudando derivadas', preview: 'quero revisar derivadas', at: 2, engine: 'opencode'},
  ]);
  await renderConversations();
  const [first, second] = elFor('#conv-list').children;
  assert.equal(rowParts(first).preview, null, 'o começo da prévia já é o título');
  assert.equal(rowParts(second).preview.className, 'conv-preview', 'prévia nova aparece');
  assert.equal(rowParts(second).preview.textContent, 'quero revisar derivadas');
});

test('metadados: data só com carimbo, motor só quando não é o padrão, modelo fora do catálogo', async () => {
  primeConversations(async () => [
    {id: '/a.jsonl', title: 'Sem data', preview: 'Sem data', at: 0, engine: 'opencode'},
    {id: '/b.jsonl', title: 'Com tudo', preview: 'Com tudo', at: Date.now(), engine: 'claude', model: 'prov/meu-modelo'},
  ]);
  await renderConversations();
  const [bare, full] = elFor('#conv-list').children;
  assert.equal(rowParts(bare).meta.hidden, true, 'sem data, sem modelo e motor padrão: faixa vazia some');
  assert.equal(rowParts(full).meta.hidden, false, 'com carimbo a faixa aparece');
  assert.match(rowParts(full).meta.textContent, /meu-modelo/, 'modelo fora do catálogo é mostrado pelo id');
  assert.doesNotMatch(rowParts(full).meta.textContent, /Claude|Pi \(antigo\)/, 'sessão de motor antigo sem rótulo: o título fica limpo (#870)');
});

/* Rótulo de linhagem (#57, mapa sem Claude desde a #870): a origem conhecida
   aparece como "continua de …"; o OpenCode padrão não vira ruído na própria
   linha, e motor sem mapa não inventa rótulo. */
test('metadados: linhagem nomeia a origem conhecida e respeita o motor sem rótulo', async () => {
  primeConversations(async () => [
    {id: '/pi.jsonl', title: 'Veio do Pi', preview: 'oi', at: 0, engine: 'opencode', origin: {engine: 'pi'}},
    {id: '/oc.jsonl', title: 'Veio do OpenCode', preview: 'oi', at: 0, engine: 'opencode', origin: {engine: 'opencode'}},
    {id: '/claude.jsonl', title: 'Veio de motor antigo', preview: 'oi', at: 0, engine: 'opencode', origin: {engine: 'claude'}},
    {id: '/pi-linha.jsonl', title: 'Sessão do Pi antigo', preview: 'oi', at: 0, engine: 'pi'},
  ]);
  await renderConversations();
  const metas = elFor('#conv-list').children.map((row) => rowParts(row).meta.textContent);
  assert.match(metas[0], /continua de Pi \(antigo\)/, 'a origem Pi é nomeada na linhagem');
  assert.match(metas[1], /continua de OpenCode/, 'a origem OpenCode também tem rótulo no mapa');
  assert.doesNotMatch(metas[2], /continua de/, 'motor fora do mapa não ganha linhagem');
  assert.match(metas[3], /Pi \(antigo\)/, 'a sessão do Pi antigo leva o rótulo na própria linha');
  assert.doesNotMatch(metas[3], /continua de/, 'sem origem, não há linhagem');
});
