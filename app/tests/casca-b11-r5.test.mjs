// @ts-check
/* B.11 R5 (menu i18n + idioma virgem): a resolução salvo > sistema espelha o
   núcleo fiel `core/language.bend` (storedUi/fromSystem/resolveUi/tutor); o
   `languageSet` dispara `aoTrocarIdioma` (o `onChange: buildMenu` fiel), e a
   fiação real do shim-boot retraduz o pedido `casca_menu_atualizar` na hora. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  idiomaDoLocaleSistema, idiomaSalvoNormalizado, localeEhPortugues,
  normalizarIdiomaTutor, resolverIdiomaUi,
} from '../casca-real/config-shim.mjs';
import {criarMetodosConfig} from '../casca-real/config-metodos.mjs';

/* ---- Puros: o contrato do core fiel, caso a caso ---- */

test('R5 puro: storedUi só aceita pt-BR/en exatos', () => {
  assert.equal(idiomaSalvoNormalizado('pt-BR'), 'pt-BR');
  assert.equal(idiomaSalvoNormalizado('en'), 'en');
  assert.equal(idiomaSalvoNormalizado('fr'), '');
  assert.equal(idiomaSalvoNormalizado(''), '');
  assert.equal(idiomaSalvoNormalizado(undefined), '');
  assert.equal(idiomaSalvoNormalizado(null), '');
  assert.equal(idiomaSalvoNormalizado(42), '');
});

test('R5 puro: fromSystem segue o locale (pt* vira pt-BR, resto vira en)', () => {
  assert.equal(localeEhPortugues('pt-BR'), true);
  assert.equal(localeEhPortugues('PT-BR'), true);
  assert.equal(localeEhPortugues('Pt-PT'), true);
  assert.equal(localeEhPortugues('pT'), true);
  assert.equal(localeEhPortugues('en-US'), false);
  assert.equal(localeEhPortugues(''), false);
  assert.equal(localeEhPortugues(undefined), false);
  assert.equal(idiomaDoLocaleSistema('pt-BR'), 'pt-BR');
  assert.equal(idiomaDoLocaleSistema('en-US'), 'en');
  assert.equal(idiomaDoLocaleSistema('en_BR'), 'en');
  assert.equal(idiomaDoLocaleSistema(''), 'en');
});

test('R5 puro: resolveUi é salvo normalizado > sistema', () => {
  assert.equal(resolverIdiomaUi('en', 'pt-BR'), 'en');
  assert.equal(resolverIdiomaUi('pt-BR', 'en-US'), 'pt-BR');
  assert.equal(resolverIdiomaUi('', 'en-US'), 'en');
  assert.equal(resolverIdiomaUi('', 'pt-BR'), 'pt-BR');
  assert.equal(resolverIdiomaUi('fr', 'en-US'), 'en');
  assert.equal(resolverIdiomaUi('fr', 'pt-PT'), 'pt-BR');
  assert.equal(resolverIdiomaUi(undefined, ''), 'en');
});

test('R5 puro: tutor fiel normaliza para follow/pt-BR/en', () => {
  assert.equal(normalizarIdiomaTutor('pt-BR'), 'pt-BR');
  assert.equal(normalizarIdiomaTutor('en'), 'en');
  assert.equal(normalizarIdiomaTutor('follow'), 'follow');
  assert.equal(normalizarIdiomaTutor('lixo'), 'follow');
  assert.equal(normalizarIdiomaTutor(undefined), 'follow');
});

/* ---- Fábrica: resolução + callback de retradução com fakes nomeados ---- */

/** @param {Record<string, any>} opts */
function montarFabricaR5(opts) {
  let estado = {...(opts.estado || {})};
  /** @type {Array<{ui: string, tutor: string}>} */
  const trocas = [];
  const deps = {
    invoke: async () => undefined,
    registrarReal: () => {}, registrarChamada: () => {},
    dirCasca: () => '/tmp/casca-r5',
    lerConfigCasca: async () => ({virgem: true, dir: '/tmp/casca-r5'}),
    lerEstado: () => estado,
    aplicarEstado: async (/** @type {Record<string, any>} */ patch) => { estado = {...estado, ...patch}; },
    idiomaAtual: () => 'pt-BR',
    definirIdioma: () => {},
    idiomaSistema: () => opts.sistema,
    aoTrocarIdioma: (/** @type {{ui: string, tutor: string}} */ resolvido) => { trocas.push(resolvido); },
    tutorLigado: () => false,
    relinkTutor: async () => ({relinked: false}),
    dadosLegados: async (/** @type {any} */ salvo) => ({needsSetup: false, courseId: 'curso-b1', courses: [{id: 'curso-b1'}], state: salvo, config: {}}),
    comMetaTutor: async (/** @type {any} */ dados) => dados,
    fatosTutor: () => ({ligado: false, binario: ''}),
    capturarAtiva: () => false,
  };
  return {metodos: criarMetodosConfig(deps).metodos, trocas, estadoDe: () => estado};
}

test('R5 fábrica: virgem resolve do sistema nos dois locales', async () => {
  const en = montarFabricaR5({sistema: 'en-US'});
  assert.deepEqual(await en.metodos.languageGet(), {ui: 'en', tutor: 'follow', chosen: false});
  const pt = montarFabricaR5({sistema: 'pt-BR'});
  assert.deepEqual(await pt.metodos.languageGet(), {ui: 'pt-BR', tutor: 'follow', chosen: false});
});

test('R5 fábrica: salvo vence o sistema; salvo inválido cai no sistema', async () => {
  const salvoEn = montarFabricaR5({sistema: 'pt-BR', estado: {uiLanguage: 'en'}});
  assert.deepEqual(await salvoEn.metodos.languageGet(), {ui: 'en', tutor: 'follow', chosen: true});
  const salvoFr = montarFabricaR5({sistema: 'en-US', estado: {uiLanguage: 'fr', tutorLanguage: 'lixo'}});
  assert.deepEqual(await salvoFr.metodos.languageGet(), {ui: 'en', tutor: 'follow', chosen: false});
});

test('R5 fábrica: languageSet dispara aoTrocarIdioma (retraduz o menu)', async () => {
  const f = montarFabricaR5({sistema: 'pt-BR'});
  assert.deepEqual(await f.metodos.languageSet({ui: 'en'}), {ui: 'en', tutor: 'follow', chosen: true});
  assert.deepEqual(f.trocas, [{ui: 'en', tutor: 'follow', chosen: true}]);
  assert.deepEqual(await f.metodos.languageSet({tutor: 'pt-BR'}), {ui: 'en', tutor: 'pt-BR', chosen: true});
  assert.equal(f.trocas.length, 2);
  await assert.rejects(() => f.metodos.languageSet({ui: 'fr'}), /"pt-BR" ou "en"/);
  assert.equal(f.trocas.length, 2, 'set inválido não retraduz menu nenhum');
});

/* ---- Fiação real do shim-boot (padrão casca-b9): boot virgem en + retradução ---- */

/** @type {Array<[string, any]>} */
const comandosR5 = [];
globalThis.window = globalThis;
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
Object.defineProperty(globalThis, 'navigator', {value: {language: 'en-US', platform: 'MacIntel'}, configurable: true});
globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
    comandosR5.push([comando, args]);
    if (comando === 'casca_config') {
      return {dir: '/tmp/casca-r5-boot', estadoJson: null, pdf: null, medir: false, tutorFake: false, tutorBinario: '', capturarDisponivel: true};
    }
    if (comando === 'casca_menu_atualizar') return 6;
    if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
    return undefined;
  },
};

await import('../casca-real/shim-boot.mjs');
const deskR5 = globalThis.window.desk;

/** Pedidos de menu já enviados ao Rust, em ordem. */
function pedidosMenuR5() {
  return comandosR5.filter(([c]) => c === 'casca_menu_atualizar').map(([, a]) => a.pedido);
}

/** @param {() => boolean} condicao @param {string} nome */
async function esperarAteR5(condicao, nome) {
  const limite = Date.now() + 3000;
  while (!condicao()) {
    if (Date.now() > limite) throw new Error(`R5: tempo esgotado esperando ${nome}.`);
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

const ROTULOS_EN_ESPERADOS = {
  'menu.aboutApp': 'About Summa', 'menu.settingsItem': 'Settings…',
  'menu.role.quit': 'Quit Summa', 'menu.edit': 'Edit', 'menu.role.undo': 'Undo',
  'menu.role.redo': 'Redo', 'menu.role.cut': 'Cut', 'menu.role.copy': 'Copy',
  'menu.role.paste': 'Paste', 'menu.role.selectAll': 'Select All', 'chrome.study': 'Study',
  'menu.check': 'Check {app}', 'menu.checkGeogebra': 'Check GeoGebra',
  'menu.toggleTutor': 'Toggle tutor', 'menu.stop': 'Stop', 'menu.view': 'View',
  'menu.palette': 'Search…', 'menu.role.reload': 'Reload',
  'menu.role.togglefullscreen': 'Toggle Full Screen', 'menu.window': 'Window', 'menu.help': 'Help',
  'menu.guide': 'Summa guide', 'menu.about': 'About',
};
const ROTULOS_PT_ESPERADOS = {
  'menu.aboutApp': 'Sobre a Summa', 'menu.settingsItem': 'Configurações…',
  'menu.role.quit': 'Sair da Summa', 'menu.edit': 'Editar', 'menu.role.undo': 'Desfazer',
  'menu.role.redo': 'Refazer', 'menu.role.cut': 'Recortar', 'menu.role.copy': 'Copiar',
  'menu.role.paste': 'Colar', 'menu.role.selectAll': 'Selecionar tudo', 'chrome.study': 'Estudar',
  'menu.check': 'Conferir {app}', 'menu.checkGeogebra': 'Conferir GeoGebra',
  'menu.toggleTutor': 'Alternar tutor', 'menu.stop': 'Parar', 'menu.view': 'Visualizar',
  'menu.palette': 'Buscar…', 'menu.role.reload': 'Recarregar',
  'menu.role.togglefullscreen': 'Tela cheia', 'menu.window': 'Janela', 'menu.help': 'Ajuda',
  'menu.guide': 'Guia da Summa', 'menu.about': 'Sobre',
};

test('R5 shim-boot: virgem sem ?lang= em sistema en-US nasce em en (menu EN)', async () => {
  await esperarAteR5(() => pedidosMenuR5().length >= 1, 'menu de boot');
  assert.deepEqual(await deskR5.languageGet(), {ui: 'en', tutor: 'follow', chosen: false});
  assert.deepEqual(pedidosMenuR5()[0].rotulos, ROTULOS_EN_ESPERADOS);
});

test('R5 shim-boot: languageSet retraduz o menu nativo sem reboot', async () => {
  const antes = pedidosMenuR5().length;
  assert.deepEqual(await deskR5.languageSet({ui: 'pt-BR'}), {ui: 'pt-BR', tutor: 'follow', chosen: true});
  await esperarAteR5(() => pedidosMenuR5().length > antes, 'menu retraduzido');
  assert.deepEqual(pedidosMenuR5().at(-1).rotulos, ROTULOS_PT_ESPERADOS);
  assert.deepEqual(await deskR5.languageGet(), {ui: 'pt-BR', tutor: 'follow', chosen: true});
});
