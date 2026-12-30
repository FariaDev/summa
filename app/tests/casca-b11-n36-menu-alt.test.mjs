// @ts-check
/* B.11 N36: a barra do menu nasce escondida no Windows/Linux e o Alt
   isolado (apertado e solto sem outra tecla no meio) alterna
   mostrar/esconder, como o `autoHideMenuBar` da 1.5.3 (`desk-menu.cjs:122`,
   `main.cjs:181`, `sidechat-window-host.cjs:121,198`). O Tauri não entrega
   teclado ao Rust, então o shim escuta `keydown`/`keyup` e o clique fora da
   barra e chama `casca_menu_alt`; a decisão mora na máquina pura `AltMenu`
   do Rust (provada em `cargo test`, `alt_solto_isolado_mostra_e_esconde_a_barra`
   e companhia). Aqui, sem GUI: o recorte dos eventos no shim (Alt isolado
   chama keydown e keyup; repetição e Alt sujo não armam; tecla no meio manda
   o desarme; clique manda click; alvo sem addEventListener vira stub
   nomeado) e o bloco embutido no casca.html ligando o mesmo caminho. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

import {ehAltSemRepetir, instalarMenuAlt} from '../casca-real/menu-alt-shim.mjs';

/** Flush das microtarefas do listener (invoke falso assíncrono). */
async function descarregarMicrotarefas() {
  await new Promise((resolve) => setImmediate(resolve));
}

/* ---- Fakes nomeados: o alvo dos eventos e o invoke do comando ---- */

/** A janela-alvo falsa: guarda os ouvintes por tipo e dispara eventos. */
function criarAlvoTecladoFalso(extras = {}) {
  /** @type {Map<string, Array<(evento: any) => void>>} */
  const ouvintes = new Map();
  return {
    ...extras,
    /** @param {string} tipo @param {(evento: any) => void} fn */
    addEventListener(tipo, fn) {
      const lista = ouvintes.get(tipo) ?? [];
      lista.push(fn);
      ouvintes.set(tipo, lista);
    },
    /** @param {string} tipo @param {any} evento */
    disparar(tipo, evento) {
      for (const fn of ouvintes.get(tipo) ?? []) fn(evento);
    },
    /** @param {string} tipo */
    total(tipo) {
      return (ouvintes.get(tipo) ?? []).length;
    },
  };
}

/** O invoke falso do comando: registra as chamadas e devolve as respostas da fila. */
function criarInvocadorMenuAltFalso(respostas = []) {
  /** @type {Array<[string, any]>} */
  const comandos = [];
  const fila = [...respostas];
  return {
    comandos,
    /** @param {string} comando @param {any} args */
    async invocar(comando, args) {
      comandos.push([comando, args]);
      return fila.length ? fila.shift() : true;
    },
  };
}

test('N36: ehAltSemRepetir só aceita o Alt isolado, sem repetição nem modificador', () => {
  assert.equal(ehAltSemRepetir({key: 'Alt', repeat: false}), true);
  assert.equal(ehAltSemRepetir({key: 'Alt'}), true);
  assert.equal(ehAltSemRepetir({key: 'Alt', repeat: true}), false, 'segurar o Alt não alterna de novo');
  assert.equal(ehAltSemRepetir({key: 'Alt', repeat: false, ctrlKey: true}), false, 'o AltGr do Windows vem com Ctrl');
  assert.equal(ehAltSemRepetir({key: 'Alt', repeat: false, shiftKey: true}), false, 'Alt+Shift não é Alt isolado');
  assert.equal(ehAltSemRepetir({key: 'Alt', repeat: false, metaKey: true}), false, 'Alt+Meta não é Alt isolado');
  assert.equal(ehAltSemRepetir({key: 'a', repeat: false}), false);
  assert.equal(ehAltSemRepetir({key: 'AltGraph', repeat: false}), false);
  assert.equal(ehAltSemRepetir({key: 'Escape', repeat: false}), false);
  assert.equal(ehAltSemRepetir(null), false);
  assert.equal(ehAltSemRepetir(undefined), false);
  assert.equal(ehAltSemRepetir('Alt'), false);
});

for (const platform of ['Linux x86_64', 'Win32']) test(`${platform}: Alt na barra própria não disputa o menu ≡; a barra do sistema continua recebendo Alt`, () => {
  const alvo = criarAlvoTecladoFalso({navigator: {platform}});
  const invocador = criarInvocadorMenuAltFalso();
  let modo = 'overlay';
  instalarMenuAlt({invocar: invocador.invocar, alvo, modoBarra: () => modo});
  const alt = () => {
    alvo.disparar('keydown', {key: 'Alt'});
    alvo.disparar('keyup', {key: 'Alt'});
  };
  alt();
  alvo.disparar('mousedown', {button: 0});
  assert.deepEqual(invocador.comandos, [], 'o renderer é o único dono do Alt na barra própria');
  modo = 'system';
  alt();
  assert.deepEqual(invocador.comandos, [
    ['casca_menu_alt', {evento: 'keydown', tecla: 'Alt'}],
    ['casca_menu_alt', {evento: 'keyup', tecla: 'Alt'}],
  ]);
});

test('Linux: chat destacado recebe Alt mesmo com a janela principal em modo overlay', () => {
  const alvo = criarAlvoTecladoFalso({navigator: {platform: 'Linux x86_64'}});
  const invocador = criarInvocadorMenuAltFalso();
  instalarMenuAlt({invocar: invocador.invocar, alvo, modoBarra: () => 'overlay', janelaLateral: true});
  alvo.disparar('keydown', {key: 'Alt'});
  alvo.disparar('keyup', {key: 'Alt'});
  assert.deepEqual(invocador.comandos, [
    ['casca_menu_alt', {evento: 'keydown', tecla: 'Alt'}],
    ['casca_menu_alt', {evento: 'keyup', tecla: 'Alt'}],
  ]);
});

test('N36: Alt apertado e solto isolado chama casca_menu_alt em keydown e keyup', async () => {
  const alvo = criarAlvoTecladoFalso();
  const invocador = criarInvocadorMenuAltFalso();
  /** @type {Array<[string, unknown]>} */
  const reais = [];
  const ligada = instalarMenuAlt({
    invocar: invocador.invocar,
    alvo,
    registrarReal: (nome, detalhe) => reais.push([nome, detalhe]),
  });
  assert.equal(ligada, true);
  assert.equal(alvo.total('keydown'), 1, 'uma escuta de keydown registrada');
  assert.equal(alvo.total('keyup'), 1, 'uma escuta de keyup registrada');
  assert.equal(alvo.total('mousedown'), 1, 'uma escuta de clique registrada');
  assert.equal(alvo.total('blur'), 1, 'uma escuta de blur local registrada');

  alvo.disparar('keydown', {key: 'Alt', repeat: false});
  alvo.disparar('keyup', {key: 'Alt'});
  await descarregarMicrotarefas();
  assert.deepEqual(invocador.comandos, [
    ['casca_menu_alt', {evento: 'keydown', tecla: 'Alt'}],
    ['casca_menu_alt', {evento: 'keyup', tecla: 'Alt'}],
  ]);
  assert.deepEqual(reais, [
    ['menuAlt', 'keydown tecla=Alt visivel=true'],
    ['menuAlt', 'keyup tecla=Alt visivel=true'],
  ]);
});

test('N36: repetição do Alt e outras teclas sem Alt em curso não chamam o comando', async () => {
  const alvo = criarAlvoTecladoFalso();
  const invocador = criarInvocadorMenuAltFalso();
  instalarMenuAlt({invocar: invocador.invocar, alvo});

  alvo.disparar('keydown', {key: 'Alt', repeat: true});
  alvo.disparar('keydown', {key: 'a', repeat: false});
  alvo.disparar('keydown', {key: 'Escape', repeat: false});
  alvo.disparar('keydown', {key: 'F5', repeat: false});
  alvo.disparar('keyup', {key: 'a'});
  await descarregarMicrotarefas();
  assert.deepEqual(invocador.comandos, [], 'nenhuma chamada fora do Alt apertado/solto');
});

test('N36: Alt+X manda a tecla do meio (desarma) e depois solta o Alt', async () => {
  const alvo = criarAlvoTecladoFalso();
  const invocador = criarInvocadorMenuAltFalso();
  instalarMenuAlt({invocar: invocador.invocar, alvo});

  alvo.disparar('keydown', {key: 'Alt', repeat: false});
  alvo.disparar('keydown', {key: 'x', repeat: false});
  alvo.disparar('keyup', {key: 'x'});
  alvo.disparar('keyup', {key: 'Alt'});
  await descarregarMicrotarefas();
  assert.deepEqual(invocador.comandos, [
    ['casca_menu_alt', {evento: 'keydown', tecla: 'Alt'}],
    ['casca_menu_alt', {evento: 'keydown', tecla: 'x'}],
    ['casca_menu_alt', {evento: 'keyup', tecla: 'Alt'}],
  ], 'o Rust recebe a tecla do meio entre o Alt apertado e o solto');
});

test('N36: Alt sujo (Ctrl/Shift/Meta) não arma e avisa o Rust do desarme', async () => {
  const alvo = criarAlvoTecladoFalso();
  const invocador = criarInvocadorMenuAltFalso();
  instalarMenuAlt({invocar: invocador.invocar, alvo});

  alvo.disparar('keydown', {key: 'Alt', repeat: false, ctrlKey: true});
  alvo.disparar('keydown', {key: 'Alt', repeat: false, shiftKey: true});
  await descarregarMicrotarefas();
  assert.deepEqual(invocador.comandos, [
    ['casca_menu_alt', {evento: 'keydown', tecla: 'AltModificado'}],
    ['casca_menu_alt', {evento: 'keydown', tecla: 'AltModificado'}],
  ]);
});

test('N36: clique no conteúdo manda click; barra escondida não chama; blur só desarma', async () => {
  const alvo = criarAlvoTecladoFalso();
  const invocador = criarInvocadorMenuAltFalso([true, false]);
  instalarMenuAlt({invocar: invocador.invocar, alvo});

  alvo.disparar('mousedown', {button: 0});
  await descarregarMicrotarefas();
  alvo.disparar('mousedown', {button: 0});
  await descarregarMicrotarefas();
  alvo.disparar('mousedown', {button: 0});
  await descarregarMicrotarefas();
  assert.deepEqual(invocador.comandos, [
    ['casca_menu_alt', {evento: 'click'}],
    ['casca_menu_alt', {evento: 'click'}],
  ], 'o terceiro clique (barra já escondida) não toca o comando');

  const alvoBlur = criarAlvoTecladoFalso();
  const invocadorBlur = criarInvocadorMenuAltFalso();
  instalarMenuAlt({invocar: invocadorBlur.invocar, alvo: alvoBlur});
  alvoBlur.disparar('blur', {});
  await descarregarMicrotarefas();
  assert.deepEqual(invocadorBlur.comandos, [], 'o blur local não chama o comando (o foco perde chega pelo Rust)');
});

test('N36: alvo sem addEventListener vira stub nomeado, sem lançar no boot', () => {
  /** @type {Array<[string, unknown]>} */
  const stubs = [];
  const ligada = instalarMenuAlt({
    invocar: async () => true,
    alvo: {},
    registrarChamada: (nome, detalhe) => stubs.push([nome, detalhe]),
  });
  assert.equal(ligada, false);
  assert.equal(stubs.length, 1);
  assert.equal(stubs[0][0], 'menuAlt');
  assert.match(String(stubs[0][1]), /STUB sem addEventListener/);
});

test('N36: no macOS o shim não registra escuta (o menu é global do app)', () => {
  const alvo = criarAlvoTecladoFalso({navigator: {platform: 'MacIntel'}});
  const ligada = instalarMenuAlt({invocar: async () => true, alvo});
  assert.equal(ligada, true);
  assert.equal(alvo.total('keydown'), 0);
  assert.equal(alvo.total('keyup'), 0);
  assert.equal(alvo.total('mousedown'), 0);
});

test('N36: o Rust registra casca_menu_alt e a máquina pura AltMenu mora no menu.rs', async () => {
  const {readFileSync} = await import('node:fs');
  const {dirname, join} = await import('node:path');
  const {fileURLToPath} = await import('node:url');
  const raizPort = dirname(dirname(fileURLToPath(import.meta.url)));
  const lib = readFileSync(join(raizPort, 'src-tauri/src/lib.rs'), 'utf8');
  assert.match(lib, /menu::casca_menu_alt,/, 'invoke_handler registra casca_menu_alt');
  const menuRs = readFileSync(join(raizPort, 'src-tauri/src/menu.rs'), 'utf8');
  assert.match(menuRs, /pub struct AltMenu \{/, 'a máquina de estados pura é o AltMenu');
  assert.match(menuRs, /pub fn on_key_down\(/, 'AltMenu decide o keydown');
  assert.match(menuRs, /pub fn on_key_up\(/, 'AltMenu decide o keyup');
  assert.match(menuRs, /pub fn on_blur\(/, 'AltMenu decide o blur');
  assert.match(menuRs, /pub fn on_click\(/, 'AltMenu decide o clique');
  assert.match(menuRs, /pub enum AcaoMenu \{[\s\S]*?Nada,[\s\S]*?Mostrar,[\s\S]*?Esconder,[\s\S]*?\}/, 'ações Nada/Mostrar/Esconder');
  assert.match(menuRs, /#\[cfg\(any\(target_os = "windows", target_os = "linux"\)\)\]/, 'aplicação só no Windows/Linux');
  assert.match(menuRs, /\.hide_menu\(\)/, 'esconder aplica hide_menu na janela');
  assert.match(menuRs, /\.show_menu\(\)/, 'mostrar aplica show_menu na janela');
  const janelaRs = readFileSync(join(raizPort, 'src-tauri/src/janela.rs'), 'utf8');
  assert.match(janelaRs, /janela_solta\.hide_menu\(\)/, 'a filha do sidechat nasce com hide_menu');
  assert.match(janelaRs, /registrar_janela_oculta\(ROTULO_LATERAL\)/, 'o estado da filha nasce oculto');
});

test('Visualizar: no Windows, Tela cheia é um item ativo com F11', () => {
  const fonte = readFileSync(new URL('../src-tauri/src/menu.rs', import.meta.url), 'utf8');
  const visual = fonte.slice(fonte.indexOf('let mut visual ='), fonte.indexOf('let app_menu = app_menu.build()'));
  assert.match(visual, /#\[cfg\(not\(target_os = "windows"\)\)\]\s*\{\s*visual = visual\.item\(&PredefinedMenuItem::fullscreen\(/,
    'o papel não implementado no Windows não deve aparecer');
  assert.match(visual, /if eh_mac \|\| cfg!\(target_os = "windows"\) \{[\s\S]*?\.id\("menu:fullscreen"\)\s*\.accelerator\(if eh_mac \{ "Ctrl\+Cmd\+F" \} else \{ "F11" \}\)\s*\.enabled\(true\)[\s\S]*?visual = visual\.item\(&tela_cheia\);/,
    'o item custom do Visualizar deve estar ativo com o atalho F11 no Windows');
  assert.match(fonte, /if id == "menu:fullscreen" \{[\s\S]*?\.find\(\|janela\| janela\.is_focused\(\)\.unwrap_or\(false\)\)[\s\S]*?\.or_else\(\|\| app\.get_webview_window\("principal"\)\)[\s\S]*?alternar_tela_cheia\(&janela\)/,
    'o clique alterna a janela focada, ou a principal sem foco');
  assert.match(fonte, /fn alternar_tela_cheia\([\s\S]*?\.is_fullscreen\(\)[\s\S]*?janela\.set_fullscreen\(!atual\)/,
    'o toggle inverte o estado da janela, inclusive para sair');
});

/* ---- O bloco clássico EMBUTIDO no casca.html (o que o WKWebView roda) ---- */

test('N36: bloco embutido do casca.html liga o Alt isolado a casca_menu_alt', async () => {
  const {readFileSync} = await import('node:fs');
  const {dirname, join} = await import('node:path');
  const {fileURLToPath} = await import('node:url');
  const vm = await import('node:vm');
  const raizPort = dirname(dirname(fileURLToPath(import.meta.url)));
  const html = readFileSync(join(raizPort, 'casca.html'), 'utf8').replace(/\r\n/g, '\n');
  const inicio = html.indexOf('<script>\n/* Shim');
  const corpo = html.slice(inicio, html.indexOf('\n</script>', inicio));
  const bloco = corpo.slice(corpo.indexOf('>') + 1);
  /** @type {Array<[string, any]>} */
  const comandosBloco = [];
  /** @type {Map<string, Array<(evento: any) => void>>} */
  const ouvintesBloco = new Map();
  const contexto = {
    console, setTimeout, clearTimeout, setInterval, clearInterval,
    TextEncoder, URL, URLSearchParams, crypto: globalThis.crypto,
    navigator: {platform: 'Win32', userAgent: 'teste-n36'},
    location: {href: 'tauri://localhost/casca.html?tema=claro', search: '?tema=claro'},
    /** @param {string} tipo @param {(evento: any) => void} fn */
    addEventListener(tipo, fn) {
      const lista = ouvintesBloco.get(tipo) ?? [];
      lista.push(fn);
      ouvintesBloco.set(tipo, lista);
    },
  };
  contexto.window = contexto;
  contexto.globalThis = contexto;
  contexto.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
      comandosBloco.push([comando, args]);
      if (comando === 'casca_config') return {dir: '/tmp/casca-teste-n36', estadoJson: null, pdf: null, medir: false, tutorFake: false, tutorBinario: '', capturarDisponivel: true};
      if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
      if (comando === 'casca_retomada_ler') return null;
      if (comando === 'casca_menu_alt') return true;
      if (comando === 'casca_barra_modo') return 'system';
      return undefined;
    },
  };
  vm.createContext(contexto);
  vm.runInContext(bloco, contexto, {filename: 'bloco-n36.js', timeout: 20000});
  await descarregarMicrotarefas();

  const nossos = (/** @type {string} */ tipo) =>
    (ouvintesBloco.get(tipo) ?? []).filter((fn) => String(fn).includes('altAbaixo'));
  const keydowns = nossos('keydown');
  const keyups = nossos('keyup');
  const cliques = nossos('mousedown');
  assert.equal(keydowns.length, 1, 'o bloco registrou a escuta de keydown do Alt');
  assert.equal(keyups.length, 1, 'o bloco registrou a escuta de keyup do Alt');
  assert.equal(cliques.length, 1, 'o bloco registrou a escuta de clique fora da barra');
  for (const fn of keydowns) fn({key: 'Alt', repeat: false});
  for (const fn of keyups) fn({key: 'Alt'});
  for (const fn of cliques) fn({button: 0});
  await descarregarMicrotarefas();
  const chamadas = comandosBloco.filter(([comando]) => comando === 'casca_menu_alt');
  assert.ok(
    chamadas.some(([, args]) => args?.evento === 'keydown' && args?.tecla === 'Alt'),
    'o keydown do Alt no bloco embutido chamou casca_menu_alt com {evento:"keydown", tecla:"Alt"}',
  );
  assert.ok(
    chamadas.some(([, args]) => args?.evento === 'keyup' && args?.tecla === 'Alt'),
    'o keyup do Alt no bloco embutido chamou casca_menu_alt com {evento:"keyup", tecla:"Alt"}',
  );
  assert.ok(
    chamadas.some(([, args]) => args?.evento === 'click'),
    'o clique no bloco embutido chamou casca_menu_alt com {evento:"click"}',
  );
});
