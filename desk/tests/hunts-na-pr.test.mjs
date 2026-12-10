import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {linhaSelecao, selecaoHuntsNaPr} from '../scripts/hunts-na-pr.mts';

/* Hunts na PR: o critério de `desk/scripts/hunts-na-pr.mts` e a fiação do
   job `hunts-na-pr` em `.github/workflows/hunts.yml`. Sem o job, a #837
   mudou `err.opencode.refused` nos catálogos, a PR passou verde e o
   `hunt-queue` ficou vermelho no main por 3 commits (#859); o bloco 4b
   (#840/#845) teve o mesmo destino. Os dois casos reais estão nas asserções
   de locale/agents/chat (rodada inteira) e de hunt tocado (só ele). */

const WORKFLOW = path.resolve(import.meta.dirname, '../..', '.github/workflows/hunts.yml');

/** Blocos de job do workflow: texto entre uma chave de dois espaços e a próxima. */
function jobBlocks(text) {
  const lines = text.split('\n');
  const start = lines.findIndex((line) => /^jobs:\s*$/.test(line));
  if (start < 0) return [];
  const blocks = [];
  let current = null;
  for (const line of lines.slice(start + 1)) {
    const heading = /^  ([A-Za-z0-9_-]+):\s*$/.exec(line);
    if (heading) {
      current = {name: heading[1], lines: []};
      blocks.push(current);
    } else if (current) current.lines.push(line);
  }
  return blocks.map((block) => ({name: block.name, text: block.lines.join('\n')}));
}

test('mudança de locale (o caso da #837) roda a suíte leve inteira na PR', () => {
  const selecao = selecaoHuntsNaPr(['desk/src/locales/pt-BR.json', 'desk/src/locales/en.json']);
  assert.equal(selecao.modo, 'todos', `locale tocado: esperado modo "todos"; recebido "${selecao.modo}"`);
  assert.equal(linhaSelecao(selecao), 'todos');
});

test('mudança em agents/ ou chat/ roda a suíte leve inteira na PR', () => {
  for (const arquivo of ['desk/src/agents/opencode-adapter.cjs', 'desk/src/chat/chat-compact.mjs']) {
    const selecao = selecaoHuntsNaPr([arquivo]);
    assert.equal(selecao.modo, 'todos', `${arquivo}: esperado modo "todos"; recebido "${selecao.modo}"`);
    assert.deepEqual(selecao.sensiveis, [arquivo]);
  }
});

test('hunt tocado (o caso do bloco 4b, #840) roda só esse hunt, por nome exato', () => {
  const selecao = selecaoHuntsNaPr(['desk/tests/hunt-queue.mjs']);
  assert.equal(selecao.modo, 'exatos', `hunt tocado: esperado modo "exatos"; recebido "${selecao.modo}"`);
  assert.deepEqual(selecao.hunts, ['hunt-queue.mjs']);
  assert.equal(linhaSelecao(selecao), 'exatos:hunt-queue.mjs');
});

test('vários hunts tocados rodam só eles, sem repetir nome', () => {
  const selecao = selecaoHuntsNaPr([
    'desk/tests/hunt-shell.mjs', 'desk/tests/hunt-queue.mjs', 'desk/tests/hunt-shell.mjs',
  ]);
  assert.deepEqual(selecao.hunts, ['hunt-queue.mjs', 'hunt-shell.mjs'],
    `hunts tocados: esperado [hunt-queue.mjs, hunt-shell.mjs]; recebido ${JSON.stringify(selecao.hunts)}`);
});

test('área sensível junto com hunt tocado roda a suíte inteira', () => {
  const selecao = selecaoHuntsNaPr(['desk/tests/hunt-queue.mjs', 'desk/src/chat/chat.mjs']);
  assert.equal(selecao.modo, 'todos', `sensível + hunt: esperado modo "todos"; recebido "${selecao.modo}"`);
});

test('fora de locales/chat/agents e de hunt-*.mjs, nenhum hunt roda', () => {
  for (const arquivos of [
    ['README.md'],
    ['desk/src/tools/calc.mjs'],
    ['desk/tests/hunt-queue.test.mjs'],
    ['desk/scripts/hunts-na-pr.mts', 'desk/tests/hunts-na-pr.test.mjs'],
    [],
  ]) {
    const selecao = selecaoHuntsNaPr(arquivos);
    assert.equal(selecao.modo, 'nenhum',
      `${JSON.stringify(arquivos)}: esperado modo "nenhum"; recebido "${selecao.modo}"`);
    assert.equal(linhaSelecao(selecao), 'nenhum');
  }
});

test('o workflow tem o job hunts-na-pr na PR, em ubuntu-24.04, usando o critério', () => {
  const text = fs.readFileSync(WORKFLOW, 'utf8');
  assert.match(text, /^\s+pull_request:\s*$/m,
    'hunts.yml sem o gatilho pull_request: o job hunts-na-pr nunca roda na PR');
  const blocks = Object.fromEntries(jobBlocks(text).map((block) => [block.name, block.text]));
  const job = blocks['hunts-na-pr'] || '';
  assert.ok(job, `job hunts-na-pr ausente em ${WORKFLOW}; esperado um job por PR com a seleção de hunts`);
  assert.match(job, /if:\s*github\.event_name == 'pull_request'/,
    `job hunts-na-pr sem a guarda de PR; recebido (trecho): ${job.split('\n').slice(0, 3).join(' | ')}`);
  assert.match(job, /runs-on:\s*ubuntu-24\.04\b/,
    'job hunts-na-pr fora do ubuntu-24.04 fixado (o latest é a imagem 26.04 sem libfuse2t64/x11-utils)');
  assert.match(job, /apt-get install/,
    'job hunts-na-pr sem as dependências do Electron por apt: hunt sob Xvfb não sobe');
  assert.match(job, /hunts-na-pr\.mts/,
    'job hunts-na-pr não chama desk/scripts/hunts-na-pr.mts: a seleção precisa morar num lugar só, com teste');
  assert.match(job, /npm run hunts/,
    'job hunts-na-pr não roda `npm run hunts` no modo todos');
  assert.match(job, /--files/,
    'job hunts-na-pr não usa --files no modo exatos: hunt tocado rodaria a suíte inteira');
  for (const nome of ['hunts', 'janelas-macos']) {
    assert.match(blocks[nome] || '', /if:\s*github\.event_name != 'pull_request'/,
      `job ${nome} sem guarda contra pull_request: na PR a suíte inteira e as janelas do macOS rodariam de novo`);
  }
});
