/* Arnés de encerramento dos testes de janela (`tests/proc-tree.mjs`): a
   faxina pós-quit do Windows (#772) e a soltura dos pipes quando o app
   precisa morrer à força. Filho e app são fakes com nome; nenhum processo
   de verdade entra, e a tabela do CIM é texto montado no teste. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {closeApp, diagnoseProcessTree, parseListeningPorts, parsePosixProcessTableDetailed, parseWindowsProcessTable, parseWindowsProcessTableDetailed, shouldKillTree, treeRows, treeSurvivors} from './proc-tree.mjs';

test('treeSurvivors acha o neto órfão pelo pid do main já morto (#772)', () => {
  const comMain = parseWindowsProcessTable([
    '100 1 111',
    '101 100 112',
    '102 101 113',
    '200 1 114',
  ].join('\n'));
  assert.deepEqual(treeSurvivors(100, comMain).map((row) => row.pid), [101, 102]);

  const semMain = comMain.filter((row) => row.pid !== 100);
  assert.deepEqual(treeSurvivors(100, semMain).map((row) => row.pid), [101, 102],
    'o CIM guarda o pai de criação: o órfão continua sob o pid do main');
  assert.deepEqual(treeSurvivors(200, semMain), [], 'processo alheio não entra na faxina');
});

/** Processo fake do Electron: `exit` só quando o teste mandar, pipes falsos. */
function fakeElectron({pid = 424242, exitCode = null} = {}) {
  const proc = new EventEmitter();
  proc.pid = pid;
  proc.exitCode = exitCode;
  proc.signalCode = null;
  proc.stdio = Array.from({length: 5}, () => ({
    destroyed: false,
    destroy() { this.destroyed = true; },
  }));
  return proc;
}

function fakeApp(proc, {rawClose} = {}) {
  const app = {evaluate: async () => {}, process: () => proc};
  if (rawClose) app.summaRawClose = rawClose;
  return app;
}

test('closeApp solta os pipes quando o app sai no prazo', async () => {
  const proc = fakeElectron({exitCode: 0});
  await closeApp(fakeApp(proc), {ledgerDir: '', requestQuit: async () => {}});
  assert.ok(proc.stdio.every((stream) => stream.destroyed), 'os cinco pipes são soltos');
});

/* #821, PRs #890/#885: fechar direto pelo `closeApp` (sem `app.close()`)
   quitava o Electron, mas os transportes do Playwright ficavam abertos
   segurando o loop do teste depois do PASS (watchdog 86 no
   `config-corrompido-ui`; arquivo cancelado aos 180 s no `chat-assets`).
   O `closeApp` derruba o close cru uma vez, depois que o processo saiu. */
test('closeApp derruba os transportes do Playwright quando ele mesmo quitou o app (#821)', async () => {
  const proc = fakeElectron();
  let fechamentos = 0;
  const app = fakeApp(proc, {rawClose: async () => { fechamentos++; }});
  await closeApp(app, {ledgerDir: '', requestQuit: async () => { proc.exitCode = 0; proc.emit('exit', 0, null); }});
  assert.equal(fechamentos, 1, 'o close cru roda uma vez, para fechar socket/pipes do driver');
  await closeApp(app, {ledgerDir: '', requestQuit: async () => {}});
  assert.equal(fechamentos, 1, 'segunda chamada não derruba de novo');
});

test('closeApp não mexe nos transportes de app que já saiu (#821)', async () => {
  /* App já saído na entrada: quem fechou foi o `runAppClose` (dono dos
     transportes); chamar o cru de novo penduraria o fechamento à toa. */
  const proc = fakeElectron({exitCode: 0});
  let fechamentos = 0;
  await closeApp(fakeApp(proc, {rawClose: async () => { fechamentos++; }}), {ledgerDir: '', requestQuit: async () => {}});
  assert.equal(fechamentos, 0, 'transportes já eram do runAppClose');
});

test('closeApp derruba os transportes mesmo quando precisa matar o app (#821)', async () => {
  const proc = fakeElectron();
  let fechamentos = 0;
  await assert.rejects(
    closeApp(fakeApp(proc, {rawClose: async () => { fechamentos++; }}), {timeout: 60, ledgerDir: '', requestQuit: async () => {}}),
    /não fechou em 0 s/,
  );
  assert.equal(fechamentos, 1, 'app morto à força também solta a conexão com o driver');
});

/* #775: o Windows reusou o pid do main morto para o Electron do teste
   vizinho (rodam 2 por vez). Sem guardar o início da raiz antes do quit, a
   faxina confundia os filhos do vizinho com órfãos nossos e os matava —
   `activity-card-ui` e `preview-fallback-reopen-ui` travaram no boot na
   fatia 3 do lote 1 no mesmo minuto em que a dupla anterior fechou. */
test('treeSurvivors não toca nos filhos de um pid reusado pelo vizinho (#775)', () => {
  const table = parseWindowsProcessTable([
    '100 1 2000',   // pid reusado: main do vizinho, nasceu depois do nosso
    '101 100 1100', // órfão nosso: nasceu do main original (início 1000)
    '201 100 2100', // renderer do vizinho
    '202 201 2200', // neto do vizinho
    '300 1 2050',   // terceiro qualquer
  ].join('\n'));
  assert.deepEqual(treeSurvivors(100, table, '1000').map((row) => row.pid), [101],
    'só o órfão nascido do main original entra na faxina');
});

test('treeSurvivors sem reuso continua achando os órfãos do main morto (#775)', () => {
  const table = parseWindowsProcessTable([
    '101 100 1100', // órfão nosso
    '102 101 1200', // neto nosso
    '103 100 0500', // impossível para o nosso main (nasceu antes dele): fora
    '300 1 2050',
  ].join('\n'));
  assert.deepEqual(treeSurvivors(100, table, '1000').map((row) => row.pid), [101, 102]);
});

/* #821: o retrato do corredor precisa das três leituras crus (CIM detalhado e
   `ps` detalhado virando a mesma tabela; escuta por ferramenta) e da árvore
   com a raiz inclusa — sem isto o log volta a dizer só "sem saída". */
test('a tabela detalhada do Windows guarda nome, cpu, handles e comando (#821)', () => {
  const out = '100\t4\t133900000000000000\tnode.exe\t15000000\t312\t9\tnode.exe C:\\Summa\\hang-exit-test.mjs pendura\r\n200\t100\t133900000000000001\telectron.exe\t20000000\t900\t21\telectron.exe --remote-debugging-port=0 main.cjs\n';
  assert.deepEqual(parseWindowsProcessTableDetailed(out), [
    {pid: 100, ppid: 4, pgid: 100, start: '133900000000000000', name: 'node.exe', cpuTicks: 15000000, handles: 312, threads: 9, command: 'node.exe C:\\Summa\\hang-exit-test.mjs pendura'},
    {pid: 200, ppid: 100, pgid: 200, start: '133900000000000001', name: 'electron.exe', cpuTicks: 20000000, handles: 900, threads: 21, command: 'electron.exe --remote-debugging-port=0 main.cjs'},
  ]);
});

test('a tabela detalhada POSIX lê pid/pai/início/cpu/nome/comando do ps (#821)', () => {
  const out = ' 4242  4200  4242 Wed Dec  9 20:32:00 2026 1:23.45 node         node /Summa/hang-exit-test.mjs pendura\n';
  assert.deepEqual(parsePosixProcessTableDetailed(out), [
    {pid: 4242, ppid: 4200, pgid: 4242, start: 'Wed Dec  9 20:32:00 2026', cpuTime: '1:23.45', name: 'node', command: 'node /Summa/hang-exit-test.mjs pendura'},
  ]);
});

test('treeRows inclui a raiz viva e desce a cadeia de pais (#821)', () => {
  const table = parseWindowsProcessTableDetailed('100\t4\t10\tnode.exe\t0\t1\t1\tnode teste.mjs\n200\t100\t11\telectron.exe\t0\t1\t1\telectron main.cjs\n900\t4\t12\toutro.exe\t0\t1\t1\toutro\n');
  assert.deepEqual(treeRows(100, table).map((row) => row.pid), [100, 200]);
  assert.deepEqual(treeRows(999, table), [], 'raiz morta sem filhos: árvore vazia, não erro');
});

test('parseListeningPorts acha a escuta da árvore nos três formatos (#821)', () => {
  const win = '  TCP    127.0.0.1:51234    0.0.0.0:0    LISTENING    4242\r\n  TCP    0.0.0.0:135    0.0.0.0:0    LISTENING    999\r\n';
  assert.deepEqual(parseListeningPorts(win, {platform: 'win32', pids: [4242]}), [{port: 51234, pid: 4242}]);
  const linux = 'LISTEN 0 4096 127.0.0.1:51234 0.0.0.0:* users:(("node",pid=4242,fd=20))\nLISTEN 0 4096 0.0.0.0:22 0.0.0.0:* users:(("sshd",pid=999,fd=3))\n';
  assert.deepEqual(parseListeningPorts(linux, {platform: 'linux', pids: [4242]}), [{port: 51234, pid: 4242}]);
  const mac = 'tcp4   0      0   127.0.0.1.51234        *.*                    LISTEN    4242\n';
  assert.deepEqual(parseListeningPorts(mac, {platform: 'darwin', pids: [4242]}), [{port: 51234, pid: 4242}]);
});

/* #821: a morte forçada do `closeApp` mirava o pid do main sem reler a prova —
   main já saído e pid reusado pelo teste vizinho (2 por vez) levavam o
   `taskkill /T` para a árvore alheia, que morria muda. A guarda exige a mesma
   hora de início relida; sem prova lida, não mata. */
test('shouldKillTree só mata com a mesma hora de início relida no Windows (#821)', () => {
  assert.equal(shouldKillTree('1000', '1000', {win: true}), true, 'mesmo processo: mata');
  assert.equal(shouldKillTree('1000', '2000', {win: true}), false, 'pid reusado pelo vizinho: não mata');
  assert.equal(shouldKillTree('1000', '', {win: true}), false, 'main já saiu: não mata o que herdou o pid');
  assert.equal(shouldKillTree('', '1000', {win: true}), false, 'sem prova guardada: não mata');
  assert.equal(shouldKillTree('', '', {win: false}), true, 'POSIX mantém o comportamento de hoje');
});

/* #821: sem a hora do main, a hora do `exit` separa órfão de filho de pid
   reusado — o retrato da fatia 3/6 mostrou cpu parada com handles presos, que
   é o órfão segurando o pipe depois que a prova do início falhou na leitura. */
test('treeSurvivors com bornBefore acha o órfão e poupa o filho do impostor (#821)', () => {
  const table = parseWindowsProcessTableDetailed([
    '100\t1\t2000\telectron.exe\t0\t1\t1\tmain do vizinho (pid reusado)',
    '101\t100\t1100\telectron.exe\t0\t1\t1\tórfão nosso (antes do exit em 1500)',
    '201\t100\t2100\telectron.exe\t0\t1\t1\trenderer do vizinho (depois do exit)',
  ].join('\n'));
  assert.deepEqual(treeSurvivors(100, table, '', '1500').map((row) => row.pid), [101],
    'só quem nasceu antes da morte do main entra na faxina');
  assert.deepEqual(treeSurvivors(100, table, '', '').map((row) => row.pid), [101, 201],
    'sem nenhuma prova, volta o comportamento aberto antigo (só para leitura)');
});

test('diagnoseProcessTree lista órfãos sob main morto registrado no tee (#821)', () => {
  const table = parseWindowsProcessTableDetailed([
    '500\t4\t1000\tnode.exe\t10000000\t211\t14\tnode teste.mjs',
    '600\t500\t1100\telectron.exe\t0\t1\t1\tmain já morto não aparece (só os filhos)',
    '601\t600\t1200\tchrome.exe\t0\t1\t1\trenderer órfão',
    '602\t601\t1300\tchrome.exe\t0\t1\t1\tneto órfão',
  ].join('\n'));
  const diag = diagnoseProcessTree(500, {table: table.filter((row) => row.pid !== 600), extraRoots: [600]});
  assert.match(diag, /órfãos sob o main 600/);
  assert.match(diag, /pid 601/);
  assert.match(diag, /pid 602/);
  assert.match(diag, /cpu 1\.0s handles 211 threads 14/, 'a raiz traz cpu/handles para o segundo retrato comparar');
});

test('diagnoseProcessTree lê a tabela real e nomeia a própria raiz (#821)', {timeout: 30000}, () => {
  const diag = diagnoseProcessTree(process.pid);
  assert.match(diag, new RegExp(`pid ${process.pid} \\(pai \\d+\\)`), `a raiz aparece no retrato: ${diag}`);
  assert.match(diag, /portas em escuta da árvore|nenhuma porta em escuta/, 'o retrato declara as portas, mesmo vazias');
});

test('closeApp solta os pipes também quando mata o app à força (#772)', async () => {
  const proc = fakeElectron();
  await assert.rejects(
    closeApp(fakeApp(proc), {timeout: 60, ledgerDir: '', requestQuit: async () => {}}),
    /não fechou em 0 s/,
  );
  assert.ok(proc.stdio.every((stream) => stream.destroyed),
    'app morto à força não deixa pipe aberto segurando o processo de teste');
});
