import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/* A trava do pre-push (desk/scripts/prepush-lock.sh) serializa o portão
   entre worktrees: aqui o passo pesado é um comando falso que só registra
   início e fim com Date.now(), e dois wrappers em paralelo disputam a
   mesma pasta comum via PREPUSH_LOCK_DIR. No Windows o hook roda no Git
   Bash, mas os caminhos e o spawn de `sh` a partir do Node não são POSIX
   como no macOS/Linux — o teste pula lá em vez de fingir cobertura. */
const DESK = path.resolve(import.meta.dirname, '..');
const TRAVA = path.join(DESK, 'scripts', 'prepush-lock.sh');
const PASSO_PESADO = `
import fs from 'node:fs';
const [arquivoLog, id, esperaMs] = process.argv.slice(2);
fs.appendFileSync(arquivoLog, 'inicio ' + id + ' ' + Date.now() + '\\n');
await new Promise((resolve) => setTimeout(resolve, Number(esperaMs)));
fs.appendFileSync(arquivoLog, 'fim ' + id + ' ' + Date.now() + '\\n');
`;
const PULAR =
  process.platform === 'win32'
    ? 'o hook roda no Git Bash, mas spawn de sh com caminhos do Node não é POSIX no Windows'
    : spawnSync('sh', ['-c', 'true']).status === 0
      ? false
      : 'sh não disponível neste runner';

/** Roda a trava com o comando dado e resolve {code, stdout, stderr}. */
function rodaTrava(pastaComum, comando) {
  return new Promise((resolve, reject) => {
    const filho = spawn('sh', [TRAVA, ...comando], {
      env: {...process.env, PREPUSH_LOCK_DIR: pastaComum, PREPUSH_LOCK_POLL: '0.1'},
    });
    let stdout = '';
    let stderr = '';
    filho.stdout.on('data', (chunk) => { stdout += chunk; });
    filho.stderr.on('data', (chunk) => { stderr += chunk; });
    filho.on('error', reject);
    filho.on('close', (code) => resolve({code, stdout, stderr}));
  });
}

/** PID de um processo que já morreu (kill -0 falha), para o dono morto. */
async function pidMorto() {
  for (let tentativa = 0; tentativa < 5; tentativa++) {
    const filho = spawn('sh', ['-c', 'true']);
    const pid = filho.pid;
    await new Promise((resolve) => filho.on('close', resolve));
    try {
      process.kill(pid, 0);
    } catch {
      return pid;
    }
  }
  throw new Error('nenhum PID morto confirmado depois de 5 tentativas');
}

test('dois pre-push falsos em paralelo não sobrepõem o passo pesado', {skip: PULAR}, async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'prepush-trava-'));
  try {
    const pastaComum = path.join(tmp, 'comum');
    fs.mkdirSync(pastaComum);
    const passo = path.join(tmp, 'passo-pesado.mjs');
    const log = path.join(tmp, 'passos.log');
    fs.writeFileSync(passo, PASSO_PESADO);
    const pesado = (id) => ['node', passo, log, id, '700'];
    const [a, b] = await Promise.all([rodaTrava(pastaComum, pesado('a')), rodaTrava(pastaComum, pesado('b'))]);
    assert.equal(a.code, 0, `primeira trava saiu ${a.code}: ${a.stderr}`);
    assert.equal(b.code, 0, `segunda trava saiu ${b.code}: ${b.stderr}`);
    const intervalos = {};
    for (const linha of fs.readFileSync(log, 'utf8').trim().split('\n')) {
      const [evento, id, instante] = linha.split(' ');
      intervalos[id] = {...intervalos[id], [evento]: Number(instante)};
    }
    const [primeiro, segundo] = ['a', 'b'].sort((x, y) => intervalos[x].inicio - intervalos[y].inicio);
    assert.ok(
      intervalos[primeiro].fim <= intervalos[segundo].inicio,
      `sobreposição: ${primeiro}=${JSON.stringify(intervalos[primeiro])} depois ${segundo}=${JSON.stringify(intervalos[segundo])}`,
    );
    assert.match(
      a.stderr + b.stderr,
      /aguardando trava do pre-push \(dono: \d+\)/,
      'quem esperou devia anunciar o dono da trava',
    );
    assert.equal(fs.existsSync(path.join(pastaComum, 'pre-push.lock.d')), false, 'a trava devia sair liberada');
  } finally {
    fs.rmSync(tmp, {recursive: true, force: true});
  }
});

test('trava de dono morto é retomada sem esperar', {skip: PULAR, timeout: 20000}, async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'prepush-morto-'));
  try {
    const pastaComum = path.join(tmp, 'comum');
    const trava = path.join(pastaComum, 'pre-push.lock.d');
    fs.mkdirSync(trava, {recursive: true});
    fs.writeFileSync(path.join(trava, 'pid'), `${await pidMorto()}\n`);
    const comeco = Date.now();
    const resultado = await rodaTrava(pastaComum, ['node', '-e', 'process.exit(0)']);
    assert.equal(resultado.code, 0, resultado.stderr);
    assert.ok(Date.now() - comeco < 5000, `retomada demorou ${Date.now() - comeco} ms`);
    assert.equal(fs.existsSync(trava), false, 'a trava retomada devia sair liberada');
  } finally {
    fs.rmSync(tmp, {recursive: true, force: true});
  }
});

test('código de saída do comando passa e a trava sai mesmo na falha', {skip: PULAR}, async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'prepush-falha-'));
  try {
    const pastaComum = path.join(tmp, 'comum');
    fs.mkdirSync(pastaComum);
    const resultado = await rodaTrava(pastaComum, ['node', '-e', 'process.exit(7)']);
    assert.equal(resultado.code, 7);
    assert.equal(fs.existsSync(path.join(pastaComum, 'pre-push.lock.d')), false);
  } finally {
    fs.rmSync(tmp, {recursive: true, force: true});
  }
});
