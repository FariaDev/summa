// @ts-check
/* O gerador das leis: acusa artefato que não bate com a fonte, regrava só ele
   e reprova sem a toolchain. Os dois primeiros casos usam o Bend de verdade e
   são pulados sem ele; o CI cobre com `npm run leis:conferir`. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {homedir, tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const GERADOR = path.join(RAIZ, 'scripts', 'gerar-leis-bend.mjs');
const FONTE = path.join(RAIZ, 'scripts', 'provas-bend', 'find.bend');
const GERADO = path.join(RAIZ, 'casca-real', 'src', 'generated', 'find.core.js');

const temToolchain = existsSync(path.join(homedir(), '.bend', 'current', 'bend2', 'main.ts'))
  && existsSync(path.join(homedir(), '.bun', 'bin', 'bun'));
const comToolchain = temToolchain ? {} : {skip: 'Bend ou bun ausente'};

/** Uma lei só, com a fonte e o artefato do porte. @param {import('node:test').TestContext} t */
function cenario(t) {
  const pasta = mkdtempSync(path.join(tmpdir(), 'leis-bend-'));
  t.after(() => rmSync(pasta, {recursive: true, force: true}));
  cpSync(FONTE, path.join(pasta, 'provas', 'find.bend'));
  cpSync(GERADO, path.join(pasta, 'gerado', 'find.core.js'));
  return {
    artefato: path.join(pasta, 'gerado', 'find.core.js'),
    rodar: (/** @type {string[]} */ extra = [], env = {}) => spawnSync(process.execPath, [
      GERADOR, '--provas', path.join(pasta, 'provas'), '--gerado', path.join(pasta, 'gerado'), ...extra,
    ], {encoding: 'utf8', env: {...process.env, ...env}}),
  };
}

test('leis: artefato igual ao que a fonte gera passa na conferência', comToolchain, (t) => {
  const r = cenario(t).rodar(['--conferir']);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /gerado e fonte batem/);
});

test('leis: artefato mexido à mão reprova sem ser tocado, e gerar o conserta', comToolchain, (t) => {
  const c = cenario(t);
  const mexido = `${readFileSync(c.artefato, 'utf8')}// à mão\n`;
  writeFileSync(c.artefato, mexido);
  const conferido = c.rodar(['--conferir']);
  assert.equal(conferido.status, 1);
  assert.match(conferido.stderr, /generated\/find\.core\.js/);
  assert.equal(readFileSync(c.artefato, 'utf8'), mexido);

  const gerado = c.rodar();
  assert.equal(gerado.status, 0, gerado.stderr);
  assert.equal(readFileSync(c.artefato, 'utf8'), readFileSync(GERADO, 'utf8').replace(/\r\n/g, '\n'));
});

test('leis: sem bun reprova dizendo onde procurou', (t) => {
  const r = cenario(t).rodar(['--conferir'], {BUN_BIN: '/inexistente/bun'});
  assert.equal(r.status, 1);
  assert.match(r.stderr, /bun não encontrado; procurei em \/inexistente\/bun/);
});
