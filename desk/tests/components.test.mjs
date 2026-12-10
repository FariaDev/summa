import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {ptText} from './pt-text.mjs';
import {tempDir} from './temp-dir.mjs';
import {fakeRedirectResponse} from './fake-github-release.mjs';

/* Painel "Componentes" com tudo injetado (fetch e comandos falsos, sem rede):
   aviso de Node antigo (decisão do núcleo), Xournal++ só informativo, o
   OpenCode do tutor pela versão injetada da detecção e a ordem das linhas
   vinda de `dialogsCore.componentIds()`. */
const require = createRequire(import.meta.url);
const components = require('../components.cjs');
const updater = require('../updater.cjs');

const tmp = () => tempDir('mesa-components-test');

test('collect: linhas na ordem do núcleo, Mesa pelo cache do updater', async () => {
  const deskDir = tmp();
  const cacheFile = path.join(deskDir, 'update.json');
  updater.writeCache(cacheFile, {release: {at: Date.now(), version: '0.4.1', notes: '', url: ''}});
  const fetchPage = async () => fakeRedirectResponse('/xournalpp/xournalpp/releases/tag/v1.2.7');
  const run = async () => ({stdout: ''});
  const {rows} = await components.collect({
    deskDir, config: {}, cacheFile, version: '0.4.0', manual: true, fetchPage, run,
    platform: 'linux', nodeVersion: '22.19.0', envPath: '',
  });
  assert.deepEqual(rows.map((r) => r.id), ['opencode', 'node', 'xournal'], 'ordem: OpenCode, Node, Xournal++ (a Mesa não é linha)');

  const [opencode, node, xournal] = rows;
  assert.equal(opencode.label, 'OpenCode', 'o motor do tutor abre o painel');
  assert.equal(opencode.version, '', 'sem o fato injetado, a versão é desconhecida');
  assert.equal(opencode.state, 'unknown');
  assert.equal(ptText(opencode.hint), 'Não está instalado.');
  assert.equal(opencode.link, 'https://opencode.ai', 'o link do OpenCode é o site oficial, não uma constante qualquer');
  assert.equal(components.OPENCODE_SITE_URL, 'https://opencode.ai');
  assert.equal(ptText(opencode.linkLabel), 'Abrir o site');
  assert.equal(opencode.note, '', 'desconhecido não carrega nota');
  assert.equal(opencode.latest, '', 'sem comparação com release nenhuma');
  assert.equal(opencode.canUpdate, false, 'o app não atualiza o OpenCode');
  assert.equal(node.state, 'ok');
  assert.equal(node.version, '22.19.0');
  assert.equal(ptText(node.label), 'Node (sistema)', 'o Node do painel é o do sistema (fato injetado aqui)');
  assert.equal(node.hint, '');

  assert.equal(xournal.state, 'unknown', 'sem exec no fake, a versão do Xournal++ é desconhecida');
  assert.equal(xournal.link, updater.XOURNAL_SITE_URL);
  assert.equal(ptText(xournal.linkLabel), 'Abrir o site');
  assert.equal(xournal.canUpdate, false, 'o app não atualiza o Xournal++');
});

test('collect: Node do SISTEMA é medido de verdade; sem node cai no embutido, rotulado', async () => {
  const chamadas = [];
  const medido = await components.systemNodeVersion({run: async (cmd, args, opts) => {
    chamadas.push({cmd, args, timeout: opts?.timeout});
    return {stdout: 'v24.4.1\n'};
  }});
  assert.deepEqual(medido, {version: '24.4.1', source: 'system'}, 'a versão vem do node --version do sistema');
  assert.deepEqual(chamadas, [{cmd: 'node', args: ['--version'], timeout: 5000}]);

  const embutido = await components.systemNodeVersion({run: async () => { throw Error('node não está no PATH'); }});
  assert.equal(embutido.source, 'embedded', 'sem resposta do sistema = runtime embutido');
  assert.equal(embutido.version, String(process.versions.node));

  /* E o painel rotula os dois: */
  const base = {deskDir: tmp(), config: {}, cacheFile: '', version: '0.4.0', testMode: true, run: async () => ({stdout: ''}), platform: 'linux', envPath: ''};
  const comSistema = await components.collect({...base, nodeVersion: '24.4.0', nodeSource: 'system'});
  const comNode = comSistema.rows.find((row) => row.id === 'node');
  assert.equal(comSistema.rows.some((row) => row.id === 'pi'), false, 'a linha do Pi não existe mais');
  assert.equal(ptText(comNode.label), 'Node (sistema)');
  const semSistema = await components.collect({...base, nodeVersion: '22.19.0', nodeSource: 'embedded'});
  const semNode = semSistema.rows.find((row) => row.id === 'node');
  assert.equal(ptText(semNode.label), 'Node (embutido)');
  assert.match(ptText(semNode.hint), /node do sistema/);
});

test('collect: sem Node do sistema (instalador, #148) a linha some e nada roda node', async () => {
  const comandos = [];
  const run = async (cmd) => { comandos.push(cmd); return {stdout: ''}; };
  const {rows} = await components.collect({deskDir: tmp(), config: {}, cacheFile: '', version: '1.4.0', testMode: true, run, platform: 'linux', envPath: '', systemNode: false});
  assert.deepEqual(rows.map((r) => r.id), ['opencode', 'xournal'], 'sem Node do sistema o OpenCode continua no painel');
  assert.equal(comandos.includes('node'), false, 'o instalador não mede um Node que não usa');
});

test('collect: OpenCode com versão conhecida fica em dia; 1.x avisa o corte da 2.x', async () => {
  const base = {deskDir: tmp(), config: {}, cacheFile: '', version: '0.4.0', testMode: true, run: async () => ({stdout: ''}), platform: 'linux', envPath: ''};
  const novo = await components.collect({...base, opencodeVersion: 'opencode v2.2.4', opencodeFound: true});
  const novoRow = novo.rows.find((row) => row.id === 'opencode');
  assert.equal(novoRow.version, '2.2.4', 'a versão vem do fato da detecção, sem o prefixo do comando');
  assert.equal(novoRow.state, 'ok');
  assert.equal(novoRow.hint, '');

  const velho = await components.collect({...base, opencodeVersion: '1.19.5', opencodeFound: true});
  const velhoRow = velho.rows.find((row) => row.id === 'opencode');
  assert.equal(velhoRow.state, 'warn', 'a 1.x não roda o turno do tutor');
  assert.match(ptText(velhoRow.note), /2\.x/);

  const semLeitura = await components.collect({...base, opencodeVersion: '', opencodeFound: true});
  const semRow = semLeitura.rows.find((row) => row.id === 'opencode');
  assert.equal(semRow.state, 'unknown');
  assert.equal(semRow.hint, '', 'achado mas ilegível não finge ausência');

  assert.equal(novoRow.note, '', 'em dia não carrega nota de corte');
  const corte = await components.collect({...base, opencodeVersion: '2.0.0', opencodeFound: true});
  assert.equal(corte.rows.find((row) => row.id === 'opencode').state, 'ok', 'a 2.0.0 é o corte exato: roda o turno');
  const zero = await components.collect({...base, opencodeVersion: '0.9.9', opencodeFound: true});
  assert.equal(zero.rows.find((row) => row.id === 'opencode').state, 'warn', 'abaixo da 2.x avisa');
  const comV = await components.collect({...base, opencodeVersion: 'v1.2.3', opencodeFound: true});
  const comVRow = comV.rows.find((row) => row.id === 'opencode');
  assert.equal(comVRow.version, '1.2.3', 'a saída do comando perde o prefixo v');
  assert.equal(comVRow.state, 'warn');
});

test('collect: Node abaixo de 22.19 avisa (o corte é do núcleo)', async () => {
  const base = {deskDir: tmp(), config: {}, cacheFile: '', version: '0.4.0', testMode: true, run: async () => ({stdout: ''}), platform: 'linux', envPath: ''};
  const antigo = await components.collect({...base, nodeVersion: '22.18.0'});
  const antigoNode = antigo.rows.find((row) => row.id === 'node');
  assert.equal(antigoNode.state, 'warn');
  assert.match(ptText(antigoNode.note), /22\.19/);
  const limite = await components.collect({...base, nodeVersion: '22.19.0'});
  assert.equal(limite.rows.find((row) => row.id === 'node').state, 'ok');
  const velho = await components.collect({...base, nodeVersion: '20.11.0'});
  assert.equal(velho.rows.find((row) => row.id === 'node').state, 'warn');
});

test('collect: Xournal++ no macOS lê o CFBundleShortVersionString e compara (só informativo)', async () => {
  const deskDir = tmp();
  const app = path.join(deskDir, 'Xournal++.app');
  fs.mkdirSync(path.join(app, 'Contents'), {recursive: true});
  fs.writeFileSync(path.join(app, 'Contents', 'Info.plist'), '<plist/>');
  const cacheFile = path.join(deskDir, 'update.json');
  updater.writeCache(cacheFile, {xournal: {at: Date.now(), version: '1.2.7'}});
  const chamadas = [];
  const run = async (cmd, args) => {
    chamadas.push([cmd, ...args]);
    return {stdout: '1.2.5\n'};
  };
  const {rows} = await components.collect({
    deskDir, config: {xournalPath: app}, cacheFile, version: '0.4.0', manual: true,
    fetchPage: async () => fakeRedirectResponse('/xournalpp/xournalpp/releases/tag/v1.2.7'),
    run, platform: 'darwin', nodeVersion: '22.19.0', envPath: '',
  });
  assert.ok(chamadas.some(([cmd]) => cmd.endsWith('PlistBuddy')), 'a versão vem do plist');
  const xournal = rows.find((row) => row.id === 'xournal');
  assert.equal(xournal.version, '1.2.5');
  assert.equal(xournal.state, 'outdated');
  assert.equal(xournal.latest, '1.2.7');
  assert.equal(xournal.canUpdate, false, 'informativo: o app não mexe no Xournal++');
  assert.equal(xournal.link, updater.XOURNAL_SITE_URL);
});

test('collect: sem clique manual, a versão conhecida do Xournal++ vem do cache sem rede', async () => {
  const deskDir = tmp();
  const cacheFile = path.join(deskDir, 'update.json');
  updater.writeCache(cacheFile, {xournal: {version: '1.2.5', at: Date.now()}});
  let buscou = 0;
  const {rows} = await components.collect({
    deskDir, config: {}, cacheFile, version: '0.4.0', manual: false,
    fetchPage: async () => { buscou += 1; return fakeRedirectResponse('/xournalpp/xournalpp/releases/tag/v1.2.7'); },
    run: async () => ({stdout: ''}), platform: 'linux', nodeVersion: '22.19.0', envPath: '',
  });
  const xournal = rows.find((row) => row.id === 'xournal');
  assert.equal(buscou, 0, 'abrir o Sobre não rede sem clique: vale o cache');
  assert.equal(xournal.version, '', 'sem o executável no fake, a instalada segue desconhecida');
  assert.equal(xournal.latest, '1.2.5', 'a última conhecida vem do cache, sem buscar');
});

test('xournalTarget: destino único do Xournal++ (darwin padrão, fora dele vazio)', () => {
  assert.equal(typeof components.xournalTarget, 'function', 'xournalTarget exportada');
  assert.equal(components.xournalTarget({xournalPath: '/opt/xournalpp'}, 'darwin'), '/opt/xournalpp');
  assert.equal(components.xournalTarget({}, 'darwin'), '/Applications/Xournal++.app');
  assert.equal(components.xournalTarget({xournalPath: ''}, 'darwin'), '/Applications/Xournal++.app');
  assert.equal(components.xournalTarget({xournalPath: '/usr/bin/xournalpp'}, 'linux'), '/usr/bin/xournalpp');
  assert.equal(components.xournalTarget({}, 'linux'), '');
  assert.equal(components.xournalTarget({xournalPath: 'C:/xournalpp.exe'}, 'win32'), 'C:/xournalpp.exe');
  assert.equal(components.xournalTarget({}, 'win32'), '');
});
