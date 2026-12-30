// @ts-check
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {janelaPrincipalVisivel, resolverTestesAppNsis, resumirTestesAppNsis, rodarTestesAppNsis} from '../scripts/prova-instalador-windows.mjs';

const DAQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_REPO = path.resolve(DAQUI, '..', '..');

/** Cria raiz Tauri temporária com testes fictícios. */
function criarRaizTauriTemp() {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'prova-inst-win-'));
  fs.mkdirSync(path.join(raiz, 'tests'), {recursive: true});
  const testePresente = path.join(raiz, 'tests', 'presente.test.mjs');
  const testeEstranho = path.join(raiz, 'tests', '..estranho.test.mjs');
  fs.writeFileSync(testePresente, '// fake\n', 'utf8');
  fs.writeFileSync(testeEstranho, '// fake\n', 'utf8');
  fs.mkdirSync(path.join(raiz, 'tests', 'pasta.test.mjs'));
  return {raiz, testePresente, testeEstranho};
}

test('resolverTestesAppNsis separa existentes e ausentes e bloqueia escape de pasta', () => {
  const {raiz, testePresente, testeEstranho} = criarRaizTauriTemp();
  try {
    const res = resolverTestesAppNsis('tests/presente.test.mjs, tests/ausente.test.mjs', raiz);
    assert.deepEqual(res.existentes, [testePresente]);
    assert.deepEqual(res.ausentes, ['tests/ausente.test.mjs']);
    assert.deepEqual(resolverTestesAppNsis('tests/..estranho.test.mjs', raiz).existentes, [testeEstranho]);
    assert.throws(() => resolverTestesAppNsis('../fora.test.mjs', raiz), /escapa/);
    assert.throws(() => resolverTestesAppNsis('fora.test.mjs', raiz), /estritamente em tests/);
    assert.throws(() => resolverTestesAppNsis('tests', raiz), /diretório tests/);
    assert.throws(() => resolverTestesAppNsis('tests/pasta.test.mjs', raiz), /não é arquivo/);
    assert.throws(() => resolverTestesAppNsis(path.join(raiz, 'tests', 'presente.test.mjs'), raiz), /absoluto/);
  } finally {
    fs.rmSync(raiz, {recursive: true, force: true});
  }
});

test('rodarTestesAppNsis pula com status 0 quando nenhum teste existe no HEAD', () => {
  const {raiz} = criarRaizTauriTemp();
  let chamado = false;
  const executorFake = () => {
    chamado = true;
    return {status: 1, stdout: '', stderr: ''};
  };
  try {
    const res = rodarTestesAppNsis('C:\\Summa\\summa-nativo-tauri.exe', 'tests/curso-pasta-windows.test.mjs', {
      raizTauri: raiz,
      executar: executorFake,
    });
    assert.equal(res.ok, true);
    assert.equal(res.status, 0);
    assert.equal(chamado, false);
    assert.deepEqual(res.ausentes, ['tests/curso-pasta-windows.test.mjs']);
  } finally {
    fs.rmSync(raiz, {recursive: true, force: true});
  }
});

test('rodarTestesAppNsis injeta SUMMA_TESTE_BIN do NSIS e propaga falha do teste', () => {
  const {raiz, testePresente} = criarRaizTauriTemp();
  /** @type {{comando: string, args: string[], env: NodeJS.ProcessEnv}[]} */
  const chamadas = [];
  /** @param {string} comando @param {string[]} args @param {{cwd: string, env: NodeJS.ProcessEnv}} opcoes */
  const executorFake = (comando, args, opcoes) => {
    chamadas.push({comando, args, env: opcoes.env});
    return {status: 1, stdout: 'falha simulada', stderr: ''};
  };
  try {
    const exeNsis = 'C:\\Users\\runner\\AppData\\Local\\Summa\\summa-nativo-tauri.exe';
    const res = rodarTestesAppNsis(exeNsis, 'tests/presente.test.mjs', {
      raizTauri: raiz,
      envBase: {PATH: 'C:\\Windows'},
      executar: executorFake,
    });
    assert.equal(res.ok, false);
    assert.equal(res.status, 1);
    assert.equal(chamadas.length, 1);
    assert.equal(chamadas[0].comando, process.execPath);
    assert.deepEqual(chamadas[0].args, ['--test', testePresente]);
    assert.equal(chamadas[0].env.SUMMA_TESTE_BIN, exeNsis);
  } finally {
    fs.rmSync(raiz, {recursive: true, force: true});
  }
});

test('resumirTestesAppNsis nunca apresenta zero execuções como sucesso real', () => {
  assert.equal(resumirTestesAppNsis(null), 'nao-solicitado(0/0)');
  assert.equal(resumirTestesAppNsis({ok: true, executados: [], ausentes: ['tests/ausente.test.mjs']}), 'skip(0/1)');
  assert.equal(resumirTestesAppNsis({ok: true, executados: ['tests/presente.test.mjs'], ausentes: []}), 'ok(1/1)');
  assert.equal(resumirTestesAppNsis({ok: false, executados: ['tests/presente.test.mjs'], ausentes: ['tests/ausente.test.mjs']}), 'falhou(1/2)');
});

test('janelaPrincipalVisivel exige MainWindowHandle diferente de zero', () => {
  assert.equal(janelaPrincipalVisivel('handle=52428 titulo=Summa'), true);
  assert.equal(janelaPrincipalVisivel('handle=1 titulo='), true);
  assert.equal(janelaPrincipalVisivel('handle=0 titulo=Summa'), false);
  assert.equal(janelaPrincipalVisivel('handle=0 titulo='), false);
  assert.equal(janelaPrincipalVisivel('erro: processo não achado'), false);
  assert.equal(janelaPrincipalVisivel(''), false);
});

test('PROVA-RESUMO e step summary carregam o resumo explícito dos testes do app', () => {
  const fonte = fs.readFileSync(path.resolve(DAQUI, '..', 'scripts', 'prova-instalador-windows.mjs'), 'utf8');
  assert.ok(fonte.includes('testesAppOk=${testesAppOk}|testesApp=${testesAppResumo}'));
  assert.ok(fonte.includes('testes app NSIS ok=${testesAppOk} resumo=${testesAppResumo}'));
});

test('workflow de instaladores observa a fixture PowerShell do teste NSIS', () => {
  const workflow = fs.readFileSync(path.join(RAIZ_REPO, '.github', 'workflows', 'app-instaladores.yml'), 'utf8');
  assert.ok(workflow.includes('app/tests/fixtures/curso-pasta-windows.ps1'));
});
