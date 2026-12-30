// @ts-check
/* Bug #10 (varredura funcional): getConfig().platform e init().platform
   devem devolver a plataforma real do SO no formato Node/Electron
   ('win32', 'linux', 'darwin'), não 'darwin' fixo no shim. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {resolverPlataforma} from '../casca-real/config-shim.mjs';

/**
 * Carrega uma instância limpa do shim com `casca_config` devolvendo a
 * plataforma indicada (e opcionalmente um config.json gravado no modo B.6).
 * @param {string | undefined} plataformaRust
 * @param {{comConfig?: boolean, navigatorPlatform?: string, sufixo: string}} opcoes
 */
async function carregarShimComPlataforma(plataformaRust, {comConfig = false, navigatorPlatform = 'Win32', sufixo}) {
  globalThis.window = globalThis;
  globalThis.location = {search: '', href: 'tauri://localhost/casca.html'};
  Object.defineProperty(globalThis, 'navigator', {
    value: {platform: navigatorPlatform, language: 'pt-BR'},
    configurable: true,
  });
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando) => {
      switch (comando) {
        case 'casca_config':
          return {
            dir: `/tmp/casca-platform-${sufixo}`,
            estadoJson: null,
            pdf: null,
            medir: false,
            tutorFake: false,
            tutorBinario: '',
            virgem: false,
            ...(plataformaRust !== undefined ? {platform: plataformaRust} : {}),
          };
        case 'casca_config_ler':
          if (!comConfig) return undefined;
          return {
            config: {
              vaultPath: `/tmp/casca-platform-${sufixo}/vault`,
              courses: [{id: 'calc-1', name: 'Cálculo', path: `/tmp/casca-platform-${sufixo}/calc`}],
              hiddenCourses: [],
              desk: {title: 'Summa'},
            },
            vaultExiste: true,
          };
        case 'casca_bookmarks_ler':
          return [];
        case 'casca_curso_biblioteca':
          return {library: []};
        default:
          return undefined;
      }
    },
  };
  await import(`../casca-real/shim-boot.mjs?plat-${sufixo}`);
  return {desk: globalThis.window.desk};
}

test('bug #10: getConfig() e init() devolvem win32 no Windows (modo config e legado)', async () => {
  const {desk: deskConfig} = await carregarShimComPlataforma('win32', {
    comConfig: true, navigatorPlatform: 'Win32', sufixo: 'win32-config',
  });
  const cfg = await deskConfig.getConfig();
  assert.equal(cfg.platform, 'win32');
  assert.equal(cfg.config.platform, 'win32');

  const init = await deskConfig.init();
  assert.equal(init.platform, 'win32');
  assert.equal(init.config.platform, 'win32');

  const prov = await deskConfig.opencodeProviders();
  assert.equal(prov.platform, 'win32');

  const {desk: deskLegado} = await carregarShimComPlataforma('win32', {
    comConfig: false, navigatorPlatform: 'Win32', sufixo: 'win32-legado',
  });
  const cfgLegado = await deskLegado.getConfig();
  assert.equal(cfgLegado.platform, 'win32');
  assert.equal(cfgLegado.config.platform, 'win32');
});

test('bug #10: getConfig() e init() devolvem linux no Linux', async () => {
  const {desk} = await carregarShimComPlataforma('linux', {
    comConfig: true, navigatorPlatform: 'Linux x86_64', sufixo: 'linux-config',
  });
  const cfg = await desk.getConfig();
  assert.equal(cfg.platform, 'linux');
  assert.equal(cfg.config.platform, 'linux');

  const init = await desk.init();
  assert.equal(init.platform, 'linux');
  assert.equal(init.config.platform, 'linux');
});

test('bug #10: getConfig() devolve darwin no macOS', async () => {
  const {desk} = await carregarShimComPlataforma('darwin', {
    comConfig: true, navigatorPlatform: 'MacIntel', sufixo: 'darwin-config',
  });
  const cfg = await desk.getConfig();
  assert.equal(cfg.platform, 'darwin');
  assert.equal(cfg.config.platform, 'darwin');
});

test('resolverPlataforma prioriza Rust, traduz windows/macos e faz fallback para navigator.platform', () => {
  assert.equal(resolverPlataforma('win32', 'MacIntel'), 'win32');
  assert.equal(resolverPlataforma('windows', 'MacIntel'), 'win32');
  assert.equal(resolverPlataforma('linux', 'MacIntel'), 'linux');
  assert.equal(resolverPlataforma('macos', 'Win32'), 'darwin');
  assert.equal(resolverPlataforma('darwin', 'Win32'), 'darwin');
  assert.equal(resolverPlataforma('', 'Win32'), 'win32');
  assert.equal(resolverPlataforma(undefined, 'Linux x86_64'), 'linux');
  assert.equal(resolverPlataforma(undefined, 'MacIntel'), 'darwin');
  assert.equal(resolverPlataforma(undefined, ''), 'darwin');
});
