// @ts-check
/* Item 4c: `xournalPathExecutor12` lê o wrapper `ConfigLida` de
   `casca_config_ler` (`config.rs:558-573`): com `config.json`, o caminho
   salvo/autodetectado mora em `config.xournalPath`; no Linux virgem
   (`existe: false`, `config: null`), o `xournalpp` detectado chega em
   `xournal_path_linux` (como o `seedConfig` fiel que nasce com
   `detectXournalPath()`, `desk/config.cjs:335`). Os quatro consumidores
   (exportar página do caderno ×2, componentes e openXournal) recebem o
   caminho salvo ou o autodetectado; vazio, ausente, `config: null` sem
   detecção e o formato antigo (topo) devolvem vazio, como a fiel sem alvo. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';

const XML_CADERNO = [
  '<xournal><metadata/><page width="600" height="800">',
  '<background type="solid" color="#ffffffff" style="plain"/>',
  '<layer><text x="10" y="20" size="12">Ola&apos;caderno</text></layer></page></xournal>',
].join('');
const GZ_CADERNO = zlib.gzipSync(Buffer.from(XML_CADERNO, 'utf8'));

/** @type {any} */
let lida = {existe: true, config: {xournalPath: ''}, vault_existe: false, caminhos_cursos_existentes: []};
let falharConfigLer = false;
let caminhoXoppEscolhido = '/tmp/caderno.xopp';
/** @type {Array<[string, any]>} */
const comandos = [];
/* `invoke('comando')` do @tauri-apps/api entrega `{}` ao internals; zero-arg
   aqui significa sem caminho/alvo controlado pelo renderer. */
const semArgumentos = (/** @type {any} */ args) => args == null
  || (typeof args === 'object' && !Array.isArray(args) && Object.keys(args).length === 0);
let estadoSrv = null;

globalThis.window = globalThis;
globalThis.location = {search: '', href: 'tauri://localhost/casca.html'};
Object.defineProperty(globalThis, 'navigator', {
  value: {platform: 'Linux x86_64', language: 'pt-BR', languages: ['pt-BR']},
  configurable: true,
});
globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
    comandos.push([comando, args]);
    switch (comando) {
      case 'casca_config': return {dir: '/tmp/casca-xournal-config-lida', estadoJson: estadoSrv, platform: 'linux'};
      case 'casca_gravar_estado': estadoSrv = String(args?.estadoJson ?? '{}'); return undefined;
      case 'casca_config_ler':
        if (falharConfigLer) throw new Error('disco indisponível');
        return lida;
      case 'casca_abrir_caminho': return undefined;
      case 'casca_opencode_fatos': return {encontrado: false, versao: ''};
      case 'casca_xournal_versao': return '1.2.7\n';
      case 'casca_xournal_ultima_pagina': return '';
      case 'casca_xournal_ultima_json': return '{}';
      case 'casca_escolher': return {caminho: caminhoXoppEscolhido, nativo: true};
      case 'casca_xopp_canonico':
      case 'casca_caminho_real': return args?.caminho;
      case 'casca_stat_simples': return {tamanho: GZ_CADERNO.length, mtimeMs: 0, ehArquivo: true};
      case 'ler_xopp': return GZ_CADERNO.toString('base64');
      case 'casca_caderno_exportar': return {png: 'UE5HLUZPEFRVUkE=', backgroundIgnored: false};
      case 'casca_pdf_resolver': return null;
      case 'casca_estudo_ler': return null;
      case 'casca_conversa_turno_ler': return null;
      case 'casca_conversa_turno_remover': return false;
      default: return undefined;
    }
  },
};

await import('../casca-real/shim-boot.mjs');
const desk = globalThis.window.desk;

/** @param {string} comando @param {string} [campo] @returns {any} */
const ultimoArg = (comando, campo) => {
  const chamada = [...comandos].reverse().find(([c]) => c === comando);
  return campo ? chamada?.[1]?.[campo] : chamada?.[1];
};

test('openXournal usa ConfigLida.config.xournalPath salvo na UX e abre zero-arg', async () => {
  lida = {existe: true, config: {xournalPath: '/opt/xournalpp'}, vault_existe: false};
  comandos.length = 0;
  await desk.openXournal();
  assert.ok(semArgumentos(ultimoArg('casca_abrir_caminho')));
  assert.ok(globalThis.window.__deskChamadasBoot.some((linha) => linha.includes('REAL desk.openXournal "/opt/xournalpp"')));
});

test('openXournal: Linux virgem usa xournal_path_linux na UX e abre zero-arg', async () => {
  lida = {existe: false, config: null, vault_existe: false, xournal_path_linux: '/usr/bin/xournalpp'};
  comandos.length = 0;
  await desk.openXournal();
  assert.ok(semArgumentos(ultimoArg('casca_abrir_caminho')));
  assert.ok(globalThis.window.__deskChamadasBoot.some((linha) => linha.includes('REAL desk.openXournal "/usr/bin/xournalpp"')));
});

test('openXournal: vazio, ausente, config null, invoke falho e formato antigo recusam o pathMissing fiel', async () => {
  const casos = [
    {existe: true, config: {xournalPath: ''}, vault_existe: false},
    {existe: true, config: {}, vault_existe: false},
    {existe: true, config: null, vault_existe: false},
    {existe: false, config: null, vault_existe: false},
    {existe: false, config: null, vault_existe: false, xournal_path_linux: ''},
    {xournalPath: '/legado/formato-antigo'},
  ];
  for (const caso of casos) {
    lida = caso;
    await assert.rejects(() => desk.openXournal(), (/** @type {Error} */ e) => {
      assert.match(e.message, /err\.capture\.pathMissing/);
      return true;
    }, `caso ${JSON.stringify(caso)}`);
  }
  falharConfigLer = true;
  try {
    await assert.rejects(() => desk.openXournal(), /err\.capture\.pathMissing/);
  } finally {
    falharConfigLer = false;
  }
});

test('components: a linha do Xournal++ recebe ConfigLida.config.xournalPath', async () => {
  lida = {existe: true, config: {xournalPath: '/usr/bin/xournalpp'}, vault_existe: false};
  comandos.length = 0;
  const {rows} = await desk.components({manual: false});
  const xournal = rows.find((/** @type {any} */ r) => r.id === 'xournal');
  assert.equal(xournal.version, '1.2.7');
  assert.equal(xournal.hint, '');
  assert.ok(semArgumentos(ultimoArg('casca_xournal_versao')));
});

test('components: Linux virgem usa xournal_path_linux detectado', async () => {
  lida = {existe: false, config: null, vault_existe: false, xournal_path_linux: '/usr/bin/xournalpp'};
  comandos.length = 0;
  const {rows} = await desk.components({manual: false});
  const xournal = rows.find((/** @type {any} */ r) => r.id === 'xournal');
  assert.equal(xournal.version, '1.2.7');
  assert.equal(xournal.hint, '');
  assert.ok(semArgumentos(ultimoArg('casca_xournal_versao')));
});

test('components: sem xournalPath no ConfigLida a linha fica sem alvo (Linux)', async () => {
  for (const caso of [
    {existe: true, config: {xournalPath: ''}, vault_existe: false},
    {existe: true, config: {}, vault_existe: false},
    {existe: true, config: null, vault_existe: false},
  ]) {
    lida = caso;
    comandos.length = 0;
    const {rows} = await desk.components({manual: false});
    const xournal = rows.find((/** @type {any} */ r) => r.id === 'xournal');
    assert.equal(xournal.version, '', JSON.stringify(caso));
    assert.ok(xournal.hint.length > 0, `hint de não configurado em ${JSON.stringify(caso)}`);
    assert.equal(comandos.some(([c]) => c === 'casca_xournal_versao'), false, `não mede versão sem alvo em ${JSON.stringify(caso)}`);
  }
});

test('readNotebookPage: a exportação do caderno manda ConfigLida.config.xournalPath', async () => {
  lida = {existe: true, config: {xournalPath: '/usr/bin/xournalpp'}, vault_existe: false};
  await desk.init();
  assert.equal(await desk.pickXopp(), '/tmp/caderno.xopp');
  comandos.length = 0;
  const r = await desk.readNotebookPage({caminho: '/tmp/caderno.xopp', pagina: 1});
  assert.equal(r.image, 'UE5HLUZPEFRVUkE=');
  assert.equal(ultimoArg('casca_caderno_exportar', 'xournalPath'), '/usr/bin/xournalpp');
});

test('readNotebookPage: Linux virgem exporta com o xournal_path_linux detectado', async () => {
  lida = {existe: false, config: null, vault_existe: false, xournal_path_linux: '/usr/bin/xournalpp'};
  await desk.init();
  assert.equal(await desk.pickXopp(), '/tmp/caderno.xopp');
  comandos.length = 0;
  const r = await desk.readNotebookPage({caminho: '/tmp/caderno.xopp', pagina: 1});
  assert.equal(r.image, 'UE5HLUZPEFRVUkE=');
  assert.equal(ultimoArg('casca_caderno_exportar', 'xournalPath'), '/usr/bin/xournalpp');
});

test('readNotebookPage regressão S1: nomeBase corta separador Windows', async () => {
  lida = {existe: true, config: {xournalPath: '/usr/bin/xournalpp'}, vault_existe: false};
  caminhoXoppEscolhido = 'C:\\pasta\\caderno.xopp';
  try {
    await desk.init();
    assert.equal(await desk.pickXopp(), caminhoXoppEscolhido);
    comandos.length = 0;
    await desk.readNotebookPage({caminho: caminhoXoppEscolhido, pagina: 1});
    assert.equal(ultimoArg('casca_caderno_exportar', 'nomeBase'), 'caderno.xopp');
  } finally {
    caminhoXoppEscolhido = '/tmp/caderno.xopp';
  }
});

test('shim-boot: nenhum leitor plano antigo de xournalPath em casca_config_ler', () => {
  const shim = fs.readFileSync(new URL('../casca-real/shim-boot.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(shim, /\bcfg\?\.xournalPath\b/);
  assert.match(shim, /lida\?\.config\?\.xournalPath/);
  assert.match(shim, /lida\?\.xournal_path_linux/);
});
