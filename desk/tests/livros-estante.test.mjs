/* Estante vazia dos Livros (#869, rodada 3): sem livro, montagem nem
   confirmação, a página abre com o bloco do vazio do Caderno e o cartão de
   adicionar centrado logo abaixo; com livro ou montagem, o vazio sai de cena.
   Import direto sobre o `dom-shim`; a pintura na janela real é
   `livros-ui.mjs`.
   Rodar: node --test --test-force-exit tests/livros-estante.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import {installDom} from './dom-shim.mjs';

installDom();
/* O `instanceof` de foco da repintura nomeia os construtores do navegador. */
globalThis.HTMLElement = class {};
globalThis.HTMLButtonElement = class {};

let listarImpl = async () => ({livros: [], pendente: null});
window.desk = new Proxy({
  livrosListar: () => listarImpl(),
  onLivrosProgresso: () => {},
}, {
  get: (target, key) => (key in target ? target[key] : () => Promise.resolve(undefined)),
  set: (target, key, value) => { target[key] = value; return true; },
});
const grid = document.querySelector('#livros-grid');
/* O `replaceChildren` do shim descarta os nós; a grade precisa dos filhos
   da pintura (mesmo remendo de `installer-switch-ui.test.mjs`). */
grid.replaceChildren = function (...nodes) { this.children = []; this.append(...nodes); };

const {abrirEstante, livrosDaEstante} = await import('../src/livros-estante.mjs');

const tick = async () => { await new Promise((r) => setImmediate(r)); await new Promise((r) => setImmediate(r)); };
function walk(node, visit) {
  visit(node);
  for (const kid of node.children || []) walk(kid, visit);
}
const byClass = (name) => {
  const found = [];
  walk(grid, (node) => { if (String(node.className || '').split(/\s+/).includes(name)) found.push(node); });
  return found;
};
const LIVRO = {
  id: 'l1', titulo: 'Limites', capa: '', secao: '', progresso: 0.5,
  paginas: 200, capitulos: 4, semTexto: 0, noCaderno: 2,
};
function walkText(node) {
  const parts = [];
  walk(node, (kid) => { if (kid.textContent) parts.push(kid.textContent); });
  return parts.join(' ');
}

/* Este caso precisa ser o primeiro a abrir: a falha mantém a montagem da
   abertura anterior em memória (o estado do módulo é único por processo). */
test('falha ao listar vira alerta visível sem esconder o vazio', async () => {
  listarImpl = async () => { throw new Error('host caiu'); };
  abrirEstante();
  await tick();
  assert.equal(byClass('livros-vazio').length, 1);
  const alertas = byClass('livros-erro');
  assert.equal(alertas.length, 1);
  assert.equal(alertas[0].getAttribute('role'), 'alert');
  assert.equal(alertas[0].textContent, 'Não foi possível abrir a estante.');
});

/* Regressão #878: a listagem boa seguinte apaga o alerta da falha — sem
   isso, o resto de `falha` fica na página até a próxima importação. */
test('listagem boa depois da falha apaga o alerta da estante (#878)', async () => {
  listarImpl = async () => { throw new Error('host caiu'); };
  abrirEstante();
  await tick();
  assert.equal(byClass('livros-erro').length, 1, 'a listagem que falha mostra o alerta');
  listarImpl = async () => ({livros: [], pendente: null});
  abrirEstante();
  await tick();
  assert.equal(byClass('livros-erro').length, 0, 'a listagem boa seguinte apaga o alerta');
});

test('estante vazia: bloco do vazio abre a página e o cartão de adicionar fica centrado', async () => {
  listarImpl = async () => ({livros: [], pendente: null});
  abrirEstante();
  await tick();
  const bloco = byClass('livros-vazio')[0];
  const novo = byClass('livros-novo-vazio')[0];
  assert.equal(bloco.className, 'review-empty-block livros-vazio');
  assert.equal(bloco.children[0].className, 'review-empty-title');
  assert.equal(bloco.children[0].textContent, 'Nenhum livro ainda');
  assert.equal(bloco.children[1].className, 'review-empty');
  assert.equal(bloco.children[1].textContent, 'Adicione um PDF do computador ou baixe um paper do arXiv para começar a ler.');
  assert.equal(novo.className, 'livros-novo livros-novo-vazio');
  assert.equal(byClass('livros-adicionar').length, 1, 'a ação de adicionar segue logo abaixo');
  assert.equal(byClass('livros-arxiv').length, 1, 'o campo do arXiv também');
  assert.equal(livrosDaEstante().length, 0);
});

test('com livro na estante, o vazio some e o cartão volta ao formato normal', async () => {
  listarImpl = async () => ({livros: [LIVRO], pendente: null});
  abrirEstante();
  await tick();
  assert.equal(byClass('livros-vazio').length, 0);
  assert.equal(grid.children[0].className, 'livros-card');
  assert.match(walkText(grid), /Limites/);
  assert.equal(grid.children.at(-1).className, 'livros-novo');
});

test('montagem aguardando confirmação não é estante vazia', async () => {
  const pendente = {id: 'l2', titulo: 'Derivadas', secoes: [{titulo: 'Cap. 1', pagina: 1, nivel: 1}], marcadoresRecusados: false};
  listarImpl = async () => ({livros: [], pendente});
  abrirEstante();
  await tick();
  assert.equal(byClass('livros-vazio').length, 0);
  assert.equal(byClass('livros-montagem').length, 1);
  const novo = grid.children.at(-1);
  assert.equal(novo.className, 'livros-novo');
  assert.equal(byClass('livros-adicionar')[0].disabled, true, 'confirmando, adicionar fica desligado');
});

