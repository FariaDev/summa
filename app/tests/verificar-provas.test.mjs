// @ts-check
/* Regressão da fatia 17 (B.11): o verificador de provas Bend espelha o
   `core/proof.mjs` fiel — varredura anti-escape reprova antes do bend,
   artefato sem fonte vendored reprova, bend ausente pula com 0 e o
   status do bend atravessa. Bend falso com nome, nada de toolchain
   real dentro do `npm test` (a prova de verdade é o `test:proof`). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const VERIFICADOR = path.join(RAIZ, 'scripts', 'verificar-provas-bend.mjs');

/** Cenário mínimo: provasDir com PROOF.bend e generatedDir vazio. */
function cenario() {
  const provas = mkdtempSync(path.join(tmpdir(), 'provas-bend-'));
  const generated = mkdtempSync(path.join(tmpdir(), 'provas-generated-'));
  writeFileSync(path.join(provas, 'PROOF.bend'), 'import Base\n');
  return {provas, generated};
}

/** @param {{provas: string, generated: string}} c @param {Record<string, string>} env */
function rodar(c, env = {}) {
  return spawnSync(process.execPath, [VERIFICADOR, c.provas, c.generated], {
    encoding: 'utf8',
    env: {...process.env, BEND_BIN: '/inexistente/bend-fatia17', ...env},
  });
}

/**
 * Bend falso nomeado: imprime a linha de sucesso do bend real ou sai
 * com `codigo`, para o status atravessar o verificador.
 * @param {number} codigo
 */
function bendFake(codigo) {
  const dir = mkdtempSync(path.join(tmpdir(), 'bend-fake-'));
  const caminho = path.join(dir, 'bend-fake-fatia17.sh');
  writeFileSync(caminho, codigo === 0 ? '#!/bin/sh\necho "ALL PROOFS CHECK"\necho "ARGS:$@"\n' : `#!/bin/sh\nexit ${codigo}\n`);
  chmodSync(caminho, 0o755);
  return caminho;
}

test('provas: escape @unsafe reprova mesmo sem bend', () => {
  const c = cenario();
  writeFileSync(path.join(c.provas, 'modulo.bend'), 'def main = @unsafe (1)\n');
  const r = rodar(c);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /escape do verificador/);
  assert.match(r.stderr, /modulo\.bend:1 \[@unsafe\]/);
});

test('provas: artefato carregado sem fonte vendored reprova', () => {
  const c = cenario();
  writeFileSync(path.join(c.generated, 'orfao.core.js'), 'export const x = 1;\n');
  const r = rodar(c);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /sem fonte Bend vendored: orfao/);
});

test('provas: bend ausente pula com 0, como o proof.mjs fiel', () => {
  const r = rodar(cenario());
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /bend não encontrado; provas ignoradas/);
});

test('provas: REQUIRE_BEND=1 reprova quando o bend falta (exigência do CI)', () => {
  const r = rodar(cenario(), {REQUIRE_BEND: '1'});
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stderr, /REQUIRE_BEND=1 mas o bend não foi achado/);
  assert.match(r.stderr, /bendlang\/bend@9e8d7b79/);
});

// O bend falso é um script shell: no Windows ele não executa como binário.
const soNaoWindows = process.platform === 'win32' ? {skip: 'bend falso em shell não roda no Windows'} : {};

test('provas: bend verde sai 0 e bend vermelho atravessa o status', soNaoWindows, () => {
  const verde = rodar(cenario(), {BEND_BIN: bendFake(0)});
  assert.equal(verde.status, 0, verde.stderr);
  assert.match(verde.stdout, /ALL PROOFS CHECK/);
  assert.match(verde.stdout, /test:proof: ok/);
  // A entrada do bend vai com barras normais (uniformidade; a causa
  // real no Windows é o realpath com '\', ver o verificador).
  const args = /ARGS:(.*)/.exec(verde.stdout)?.[1] ?? '';
  assert.ok(args.includes('PROOF.bend') && !args.includes('\\'), `args sem barra invertida: ${args}`);

  const vermelho = rodar(cenario(), {BEND_BIN: bendFake(3)});
  assert.equal(vermelho.status, 3);
  assert.match(vermelho.stderr, /PROOF\.bend falhou/);
});

// A tolerância segue no verificador só para uso local/manual; o
// workflow de CI não define a variável mais (teste abaixo).
test('provas: PROVAS_TOLERAR_FALHA=1 tolera bend vermelho só com a variável (uso local; CI não usa mais)', soNaoWindows, () => {
  const tolerado = rodar(cenario(), {BEND_BIN: bendFake(3), PROVAS_TOLERAR_FALHA: '1'});
  assert.equal(tolerado.status, 0, tolerado.stderr);
  assert.match(tolerado.stderr, /PROVAS FALHARAM sob PROVAS_TOLERAR_FALHA=1/);
});

test('provas: BEND_BIN em .ts roda via BUN_BIN (invólucro do CI)', soNaoWindows, () => {
  const c = cenario();
  const r = rodar(c, {BEND_BIN: path.join(c.provas, 'bend2', 'main.ts'), BUN_BIN: bendFake(0)});
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /ALL PROOFS CHECK/);
  assert.match(r.stdout, /test:proof: ok/);
});

// Fatia bend-CI (B.11): o bend 2.0.39 quebra no Windows porque
// book_load fatia o realpath por '/'. O workflow agora aplica o
// patch pinado ao checkout nos três SOs e exige REQUIRE_BEND=1
// sem tolerância — é isso que este teste fixa no workflow e no patch.
test('provas: workflow aplica o patch do bend e exige REQUIRE_BEND nos três SOs', () => {
  const workflow = readFileSync(
    path.join(RAIZ, '..', '.github', 'workflows', 'app-testes.yml'),
    'utf8',
  );
  const patch = readFileSync(
    path.join(RAIZ, 'scripts', 'provas-bend', 'bend-windows-path.patch'),
    'utf8',
  );
  // O patch corrige a extração de diretório do book_load via node:path.
  assert.match(patch, /bend2\/bend\.ts/);
  assert.match(patch, /path\.dirname\(real\) \+ path\.sep/);
  // Aplicado depois do checkout do bend e antes das Provas Bend.
  const iPatch = workflow.indexOf('- name: Patch do bend pinado');
  const iCheckout = workflow.indexOf('- name: Checkout do bend pinado');
  const iProvas = workflow.indexOf('- name: Provas Bend (CI exige bend presente)');
  assert.ok(iCheckout >= 0 && iPatch > iCheckout && iProvas > iPatch, 'patch entre o checkout e as Provas Bend');
  assert.match(workflow, /git -C .*\.bend-ci" apply .*bend-windows-path\.patch/);
  // Sem condição por SO no passo do patch: vale para os três.
  const iFimPatch = workflow.indexOf('\n      - name:', iPatch + 1);
  assert.ok(iFimPatch > iPatch);
  assert.doesNotMatch(workflow.slice(iPatch, iFimPatch), /^\s+if:/m);
  // REQUIRE_BEND=1 sem tolerância: nada de PROVAS_TOLERAR_FALHA no workflow.
  assert.match(workflow, /REQUIRE_BEND:\s*"1"/);
  assert.doesNotMatch(workflow, /PROVAS_TOLERAR_FALHA/);
});
