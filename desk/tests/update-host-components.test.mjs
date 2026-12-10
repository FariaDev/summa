import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fakeIpcMain,fakeShell} from './fake-electron-shell.mjs';
import {tempDir} from './temp-dir.mjs';

/* #148: .exe, AppImage e DMG se atualizam pelo próprio app, sem o Node do
   sistema; o Sobre só lista o Node para quem roda do código. */
const require=createRequire(import.meta.url);
const {registerUpdateHost}=require('../update-host.cjs');

function macosReleaseDesk(){
 const deskDir=tempDir('summa-dmg-desk-');
 fs.writeFileSync(path.join(deskDir,'release-install.json'),JSON.stringify({kind:'macos-dmg',version:'1.4.0'}));
 return deskDir;
}

const MODES=[
 {name:'código',platform:'linux',deskDir:path.resolve(import.meta.dirname,'..'),env:{},systemNode:true},
 {name:'AppImage',platform:'linux',deskDir:'/tmp/mount/resources/app',env:{APPIMAGE:'/apps/Summa.AppImage',APPDIR:'/tmp/mount'},systemNode:false},
 {name:'instalador .exe',platform:'win32',deskDir:'C:\\Users\\ana\\AppData\\Local\\Programs\\Summa\\resources\\app',env:{LOCALAPPDATA:'C:\\Users\\ana\\AppData\\Local'},systemNode:false},
 {name:'DMG',platform:'darwin',deskDir:macosReleaseDesk(),env:{},systemNode:false},
];

for(const mode of MODES){
 test(`componentes do Sobre (${mode.name}): Node só onde o updater usa o do sistema`,async()=>{
  const ipcMain=fakeIpcMain(),runtime=tempDir('summa-components-host-');
  const host=registerUpdateHost({
   registrar: ipcMain,shell:fakeShell(),runtime,deskDir:mode.deskDir,logFile:path.join(runtime,'desk.log'),testMode:true,platform:mode.platform,env:mode.env,
   app:{isPackaged:mode.platform!=='linux'||!!mode.env.APPIMAGE,getVersion:()=>'1.4.0'},
   config:()=>({xournalPath:''}),win:()=>null,appendLog:()=>{},
   toolHost:{state:()=>({}),persist:()=>{},isBusy:()=>false,hasBridge:()=>false,relink:()=>{}},
  });
  assert.equal(host.usesSystemNode,mode.systemNode);
  const {rows}=await ipcMain.invoke('components',{manual:false});
  assert.deepEqual(rows.map(row=>row.id),mode.systemNode?['opencode','node','xournal']:['opencode','xournal']);
 });
}

test('componentes do Sobre: o OpenCode vem do fato injetado da detecção do motor', async () => {
  const ipcMain = fakeIpcMain(), runtime = tempDir('summa-components-opencode-');
  registerUpdateHost({
    registrar: ipcMain, shell: fakeShell(), runtime, deskDir: path.resolve(import.meta.dirname, '..'),
    logFile: path.join(runtime, 'desk.log'), testMode: true, platform: 'linux', env: {},
    app: { isPackaged: false, getVersion: () => '1.5.2' },
    config: () => ({ xournalPath: '' }), win: () => null, appendLog: () => {},
    opencodeFacts: () => ({ found: true, version: '2.2.4' }),
  });
  const { rows } = await ipcMain.invoke('components', { manual: false });
  const opencode = rows.find((row) => row.id === 'opencode');
  assert.equal(opencode.version, '2.2.4');
  assert.equal(opencode.state, 'ok');
});

test('componentes do Sobre: sem o fato do OpenCode, a linha fica desconhecida com o aviso', async () => {
  const ipcMain = fakeIpcMain(), runtime = tempDir('summa-components-opencode-sem-');
  registerUpdateHost({
    registrar: ipcMain, shell: fakeShell(), runtime, deskDir: path.resolve(import.meta.dirname, '..'),
    logFile: path.join(runtime, 'desk.log'), testMode: true, platform: 'linux', env: {},
    app: { isPackaged: false, getVersion: () => '1.5.2' },
    config: () => ({ xournalPath: '' }), win: () => null, appendLog: () => {},
  });
  const { rows } = await ipcMain.invoke('components', { manual: false });
  const opencode = rows.find((row) => row.id === 'opencode');
  assert.equal(opencode.version, '');
  assert.equal(opencode.state, 'unknown');
  assert.ok(opencode.hint, 'não achado: o painel diz onde instalar');
});

test('componentes do Sobre: fato presente sem leitura não finge ausência; não-função é ignorada', async () => {
  const busca = async (opencodeFacts) => {
    const ipcMain = fakeIpcMain(), runtime = tempDir('summa-components-opencode-fato-');
    registerUpdateHost({
      registrar: ipcMain, shell: fakeShell(), runtime, deskDir: path.resolve(import.meta.dirname, '..'),
      logFile: path.join(runtime, 'desk.log'), testMode: true, platform: 'linux', env: {},
      app: { isPackaged: false, getVersion: () => '1.5.2' },
      config: () => ({ xournalPath: '' }), win: () => null, appendLog: () => {},
      opencodeFacts,
    });
    const { rows } = await ipcMain.invoke('components', { manual: false });
    return rows.find((row) => row.id === 'opencode');
  };
  const achadoSemLeitura = await busca(() => ({found: true}));
  assert.equal(achadoSemLeitura.version, '', 'versão ilegível continua vazia, sem texto inventado');
  assert.equal(achadoSemLeitura.state, 'unknown');
  assert.equal(achadoSemLeitura.hint, '', 'achado mas ilegível não finge ausência');
  const naoAchado = await busca(() => ({found: false, version: ''}));
  assert.ok(naoAchado.hint, 'não achado: o aviso de instalação aparece');
  const ignorado = await busca({found: true, version: '2.2.4'});
  assert.equal(ignorado.version, '', 'fato que não é função não é chamado');
  assert.equal(ignorado.state, 'unknown');
});
