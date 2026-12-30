// @ts-check
/* Limpeza comum das provas (fix-isolamento): identificador do
   armazenamento espelhando o Rust, apagar validado que nunca toca
   a pasta compartilhada, encerramento do `opencode serve` só pelo
   banco aberto na base da prova, e a varredura que reprova
   roteiro novo sem o isolamento/limpeza comuns. Sem tocar nada
   real: casa e raízes são temporários do teste. */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

import {
  ErroEncerramentoCaptura, apagarArmazenamentoWebview, caminhoArmazenamentoWebview,
  ehOpencodeServeDaBase, encerrarCapturaIsolada, encerrarOpencodeServeDaBaseSincrono,
  identificadorArmazenamentoWebview, problemasDeIsolamentoDeRoteiro,
  registrarDirCascaDaProva, registrarRaizDaProva, uuidDoIdentificador,
} from '../scripts/isolamento-captura.mjs';

const DA_RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** @param {string} rotulo @returns {string} */
function dirTemporario(rotulo) {
  return mkdtempSync(path.join(tmpdir(), `summa-limpeza-${rotulo}-`));
}

test('identificador bate com o vetor independente do sha256 (o mesmo do Rust)', {skip: process.platform !== 'darwin'}, () => {
  /* Vetor de `printf %s /tmp/base-a | shasum -a 256`, primeiros 16
     bytes: o Rust (isolamento_webview.rs) e este JS têm de dar o
     mesmo identificador para o mesmo caminho absoluto. */
  assert.equal(identificadorArmazenamentoWebview('/tmp/base-a'),
    '496e898835828558b342d6e9032ed2b7');
  assert.equal(identificadorArmazenamentoWebview('/tmp/base-b'),
    '014d2e526a286349ebeeb2b22da5410c');
  assert.equal(uuidDoIdentificador('496e898835828558b342d6e9032ed2b7'),
    '496E8988-3582-8558-B342-D6E9032ED2B7');
  assert.throws(() => identificadorArmazenamentoWebview(''),
    (erro) => erro instanceof ErroEncerramentoCaptura
      && erro.message.includes('esperado caminho não vazio'));
  assert.throws(() => uuidDoIdentificador('xyz'), /esperado 32 hex/);
});

test('apagarArmazenamentoWebview apaga só a pasta do identificador (macOS)', {skip: process.platform !== 'darwin'}, () => {
  const casa = dirTemporario('casa');
  try {
    const dirCasca = path.join(casa, 'base-a', 'runtime');
    const minha = caminhoArmazenamentoWebview(dirCasca, {casa}).caminho;
    assert.ok(minha);
    const compartilhada = path.join(path.dirname(minha), 'Default');
    const vizinha = path.join(path.dirname(minha), '11111111-2222-3333-4444-555555555555');
    for (const dir of [minha, compartilhada, vizinha]) {
      mkdirSync(dir, {recursive: true});
      writeFileSync(path.join(dir, 'junk.txt'), 'junk\n');
    }
    const resultado = apagarArmazenamentoWebview(dirCasca, {casa});
    assert.equal(resultado?.apagado, true);
    assert.ok(!existsSync(minha), 'a pasta desta base saiu');
    assert.ok(existsSync(path.join(compartilhada, 'junk.txt')), 'a compartilhada ficou');
    assert.ok(existsSync(path.join(vizinha, 'junk.txt')), 'a base vizinha ficou');
    assert.equal(apagarArmazenamentoWebview(dirCasca, {casa})?.apagado, false);
  } finally {
    rmSync(casa, {recursive: true, force: true});
  }
});

test('apagarArmazenamentoWebview no Linux apaga só webview-<hex> sob a casca', {skip: process.platform === 'darwin'}, () => {
  const base = dirTemporario('linux');
  try {
    const dirCasca = path.join(base, 'runtime');
    const alvo = caminhoArmazenamentoWebview(dirCasca, {plataforma: 'linux'}).caminho;
    assert.ok(alvo);
    mkdirSync(alvo, {recursive: true});
    writeFileSync(path.join(alvo, 'junk.txt'), 'junk\n');
    const dentro = path.join(path.dirname(alvo), 'config.json');
    writeFileSync(dentro, '{}\n');
    assert.equal(apagarArmazenamentoWebview(dirCasca, {plataforma: 'linux'})?.apagado, true);
    assert.ok(!existsSync(alvo));
    assert.ok(existsSync(dentro), 'o resto da casca ficou');
  } finally {
    rmSync(base, {recursive: true, force: true});
  }
});

test('ehOpencodeServeDaBase identifica pelo banco aberto na base, com as guardas', () => {
  const base = '/tmp/prova/base';
  const casaReal = '/Users/alguem';
  const dbDaBase = `${base}/xdg-data/opencode/opencode.db`;
  const serve = '/opt/opencode serve --hostname 127.0.0.1 --port 0';
  assert.equal(ehOpencodeServeDaBase(
    {pid: 4242, comando: serve, arquivos: [dbDaBase]},
    {raizes: [base], casaReal}), true);
  assert.equal(ehOpencodeServeDaBase(
    {pid: 4242, comando: `${serve} --service`, arquivos: [dbDaBase]},
    {raizes: [base], casaReal}), false, '--service nunca encerra');
  assert.equal(ehOpencodeServeDaBase(
    {pid: 4242, comando: serve, arquivos: [`${casaReal}/.local/share/opencode/opencode.db`]},
    {raizes: [casaReal], casaReal}), false, 'banco real nunca encerra');
  assert.equal(ehOpencodeServeDaBase(
    {pid: 4242, comando: serve, arquivos: ['/tmp/outra-prova/opencode/opencode.db']},
    {raizes: [base], casaReal}), false, 'banco de outra prova não encerra');
  assert.equal(ehOpencodeServeDaBase(
    {pid: 4242, comando: serve, arquivos: [`${base}/xdg-data/opencode/log/opencode.log`]},
    {raizes: [base], casaReal}), false, 'sem o banco aberto, não encerra');
  assert.equal(ehOpencodeServeDaBase(
    {pid: 4242, comando: '/opt/opencode --version', arquivos: [dbDaBase]},
    {raizes: [base], casaReal}), false, 'sem serve no comando, não encerra');
  assert.equal(ehOpencodeServeDaBase(
    {pid: process.pid, comando: serve, arquivos: [dbDaBase]},
    {raizes: [base], casaReal}), false, 'o próprio processo nunca encerra');
});

test('encerrarOpencodeServeDaBaseSincrono mata o serve real da base e poupa o --service', {skip: process.platform === 'win32'}, async () => {
  const base = dirTemporario('serve');
  const db = path.join(base, 'home', '.local/share/opencode/opencode.db');
  mkdirSync(path.dirname(db), {recursive: true});
  writeFileSync(db, '');
  /* O sono nasce neto (órfão, como o serve da fiel): filho direto
     viraria zumbi na espera síncrona e o kill(pid, 0) mentiria. */
  const neto = () => Number(execFileSync('/bin/sh',
    ['-c', 'sleep 60 </dev/null >/dev/null 2>&1 & echo $!'],
    {encoding: 'utf8'}).trim());
  const dorminhoco = {pid: neto()};
  const protegido = {pid: neto()};
  try {
    const encerrados = encerrarOpencodeServeDaBaseSincrono([base], {
      tetoMs: 3000,
      listarProcessos: () => [
        {
          pid: dorminhoco.pid ?? -1,
          comando: '/opt/opencode serve --hostname 127.0.0.1 --port 0',
          arquivos: [db],
        },
        {
          pid: protegido.pid ?? -1,
          comando: '/opt/opencode serve --service',
          arquivos: [db],
        },
      ],
    });
    assert.deepEqual(encerrados, [dorminhoco.pid]);
    assert.throws(() => process.kill(dorminhoco.pid, 0), /ESRCH/);
    process.kill(protegido.pid, 0);
  } finally {
    try { process.kill(dorminhoco.pid, 'SIGKILL'); } catch { /* já morreu */ }
    try { process.kill(protegido.pid, 'SIGKILL'); } catch { /* já morreu */ }
    await new Promise((r) => setTimeout(r, 200));
    rmSync(base, {recursive: true, force: true});
  }
});

test('encerrarCapturaIsolada apaga o armazenamento e devolve o resumo', {skip: process.platform !== 'darwin'}, async () => {
  const casa = dirTemporario('orquestra');
  try {
    const iso = {
      base: path.join(casa, 'base'), userDataDir: path.join(casa, 'base/user-data'),
      homeIso: path.join(casa, 'base/home'), tmpDir: path.join(casa, 'base/tmp'),
      runtimeDir: path.join(casa, 'base/runtime'),
    };
    const alvo = caminhoArmazenamentoWebview(iso.runtimeDir, {casa}).caminho;
    assert.ok(alvo);
    mkdirSync(alvo, {recursive: true});
    writeFileSync(path.join(alvo, 'junk.txt'), 'junk\n');
    const resumo = await encerrarCapturaIsolada(iso, iso.runtimeDir, {
      casa, listarProcessos: () => [],
    });
    assert.deepEqual(resumo.opencodeEncerrados, []);
    assert.deepEqual(resumo.armazenamentosApagados, [alvo]);
    assert.ok(!existsSync(alvo));
  } finally {
    rmSync(casa, {recursive: true, force: true});
  }
});

test('registrarRaizDaProva e registrarDirCascaDaProva validam valor e formato', () => {
  const iso = {
    base: '/tmp/x', userDataDir: '/tmp/x/u', homeIso: '/tmp/x/h',
    tmpDir: '/tmp/x/t', runtimeDir: '/tmp/x/r',
  };
  assert.equal(registrarRaizDaProva(iso, '/tmp/x/home-real'), true);
  assert.equal(registrarDirCascaDaProva(iso, '/tmp/x/casca-real'), true);
  assert.throws(() => registrarRaizDaProva(iso, ''), /esperado caminho não vazio/);
  assert.throws(() => registrarDirCascaDaProva(iso, '  '), /esperado caminho não vazio/);
});

test('problemasDeIsolamentoDeRoteiro reprova roteiro novo sem o módulo comum', () => {
  const novoSemModulo = [
    "import {execFileSync} from 'node:child_process';",
    "spawn('/caminho/Summa.app/Contents/MacOS/Electron', []);",
  ].join('\n');
  assert.deepEqual(problemasDeIsolamentoDeRoteiro(novoSemModulo), [
    'sem import do isolamento-captura.mjs',
    'sem criarBaseIsolada( (isolamento e limpeza comuns)',
    'lançamento de app fora de lancarAppIsolado/executarAppIsoladoSincrono',
  ]);
  const comModulo = [
    "import {criarBaseIsolada} from './isolamento-captura.mjs';",
    "const iso = criarBaseIsolada('novo');",
  ].join('\n');
  assert.deepEqual(problemasDeIsolamentoDeRoteiro(comModulo), []);
});

test('todo roteiro que lança porte ou fiel passa pelo isolamento comum', () => {
  const dirScripts = path.join(DA_RAIZ, 'scripts');
  const nomes = readdirSync(dirScripts)
    .filter((n) => /^(capturar-153-|provar-tauri-|prova-)/.test(n) && n.endsWith('.mjs'))
    .sort();
  assert.ok(nomes.length >= 80, `esperada a família inteira de roteiros, veio ${nomes.length}`);
  /** @type {string[]} */
  const reprovados = [];
  for (const nome of nomes) {
    const texto = readFileSync(path.join(dirScripts, nome), 'utf8');
    const lancaApp = /spawn\(/.test(texto)
      && /(Electron|summa-nativo-tauri|SUMMA_TESTE_BIN)/.test(texto);
    if (!lancaApp) continue;
    const problemas = problemasDeIsolamentoDeRoteiro(texto);
    if (problemas.length > 0) reprovados.push(`${nome}: ${problemas.join('; ')}`);
  }
  assert.deepEqual(reprovados, []);
});
