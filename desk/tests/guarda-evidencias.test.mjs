import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  arquivosProibidos,
  caminhoNovo,
  mensagemDeReprovacao,
} from '../scripts/guarda-evidencias.mts';
import {parseDiff} from '../scripts/visual-evidence.mts';

const SCRIPT = path.resolve(import.meta.dirname, '..', 'scripts', 'guarda-evidencias.mts');
const proibidos = (texto) => arquivosProibidos(parseDiff(texto));

test('adicionar captura sob evidencias/ reprova citando o arquivo', () => {
  assert.deepEqual(proibidos('A\tevidencias/901/antes.png'), ['evidencias/901/antes.png']);
});

test('modificar captura sob evidencias/ reprova', () => {
  assert.deepEqual(proibidos('M\tevidencias/901/antes.png'), ['evidencias/901/antes.png']);
});

test('remover captura de evidencias/ passa (é a saída do main, #901)', () => {
  assert.deepEqual(proibidos('D\tevidencias/901/antes.png'), []);
});

test('renomear ou copiar para dentro de evidencias/ reprova pelo caminho novo', () => {
  assert.deepEqual(proibidos('R90\tcaptura.png\tevidencias/901/antes.png'), ['evidencias/901/antes.png']);
  assert.deepEqual(proibidos('C100\tcaptura.png\tevidencias/901/antes.png'), ['evidencias/901/antes.png']);
});

test('renomear para fora de evidencias/ passa', () => {
  assert.deepEqual(proibidos('R90\tevidencias/901/antes.png\tdesk/captura.png'), []);
});

test('arquivo fora da raiz evidencias/ passa', () => {
  const diff = [
    'A\tdesk/src/chat/chat.mjs',
    'A\toutro/evidencias/antes.png',
    'M\tREADME.md',
  ].join('\n');
  assert.deepEqual(proibidos(diff), []);
});

test('diff misto lista só os proibidos, na ordem do diff', () => {
  const diff = [
    'M\tdesk/index.html',
    'A\tevidencias/902/depois.png',
    'D\tevidencias/902/antes.png',
    'M\tevidencias/902/extra.png',
  ].join('\n');
  assert.deepEqual(proibidos(diff), ['evidencias/902/depois.png', 'evidencias/902/extra.png']);
});

test('caminhoNovo usa o destino em R/C e o único caminho nos demais status', () => {
  assert.equal(caminhoNovo({status: 'R', similarity: 90, paths: ['a.png', 'b.png']}), 'b.png');
  assert.equal(caminhoNovo({status: 'A', similarity: null, paths: ['b.png']}), 'b.png');
  assert.equal(caminhoNovo({status: 'A', similarity: null, paths: []}), '');
});

test('a mensagem manda usar o branch órfão e o link raw por SHA', () => {
  const mensagem = mensagemDeReprovacao(['evidencias/901/antes.png']);
  assert.match(mensagem, /evidencias\/901\/antes\.png/);
  assert.match(mensagem, /branch órfão evidencias/);
  assert.match(mensagem, /raw\.githubusercontent\.com\/FariaDev\/summa\//);
  assert.match(mensagem, /#901/);
});

function rodarCli(diffTexto) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'guarda-evidencias-'));
  const diffFile = path.join(dir, 'diff.txt');
  fs.writeFileSync(diffFile, diffTexto);
  const resultado = spawnSync(process.execPath, [SCRIPT, '--diff-file', diffFile], {encoding: 'utf8'});
  fs.rmSync(dir, {recursive: true, force: true});
  return resultado;
}

test('CLI sai 1 com a instrução quando o diff tem captura proibida', () => {
  const resultado = rodarCli('A\tevidencias/901/antes.png\n');
  assert.equal(resultado.status, 1);
  assert.match(resultado.stderr, /branch órfão evidencias/);
  assert.match(resultado.stderr, /evidencias\/901\/antes\.png/);
});

test('CLI sai 0 quando o diff só remove captura ou não toca evidencias/', () => {
  assert.equal(rodarCli('D\tevidencias/901/antes.png\nM\tREADME.md\n').status, 0);
});

test('CLI sai 2 sem --diff-file', () => {
  const resultado = spawnSync(process.execPath, [SCRIPT], {encoding: 'utf8'});
  assert.equal(resultado.status, 2);
  assert.match(resultado.stderr, /uso:/);
});
