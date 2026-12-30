// @ts-check
/* B.9: a fiação da casca final sobre fakes — notify/openLog reais chamam os
   comandos do Rust, traySave/pendingSave/openDroppedPDF idem (com o texto
   fiel quando o caminho nativo falta), setKeymap alimenta o menu nativo, a
   assinatura do menu-check usa a API oficial injetada, e a semente de
   novidades não finge versão vista. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {criarMetodosConfig} from '../casca-real/config-metodos.mjs';
import {criarMetodosAtalhos} from '../casca-real/atalhos-shim.mjs';
import {assinarMenuCheckConferir} from '../casca-real/conferir-shim.mjs';

/** @type {Array<[string, any]>} */
const comandos = [];
globalThis.window = globalThis;
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
    comandos.push([comando, args]);
    if (comando === 'casca_config') {
      return {dir: '/tmp/casca-teste-b9', estadoJson: null, pdf: null, medir: false, tutorFake: false, tutorBinario: '', capturarDisponivel: true};
    }
    if (comando === 'casca_pending_ler') {
      return {items: [{id: 'fila-0', text: 'pergunta guardada'}], attachments: [], pdfs: [], held: false, live: false};
    }
    if (comando === 'casca_tray_gravar') return {items: [], attachments: args.images, pdfs: args.pdfs, held: false, dropped: 0};
    if (comando === 'casca_fila_gravar') return {items: args.items, attachments: [], pdfs: [], held: args.held, dropped: 0};
    if (comando === 'casca_pdf_soltado_validar') return {name: 'sintetico.pdf', path: args.caminho};
    if (comando === 'casca_menu_atualizar') return 6;
    if (comando === 'casca_notificar') return true;
    if (comando === 'casca_abrir_log') return {ok: true, caminho: '/tmp/casca-teste-b9/desk-legivel.log'};
    return undefined;
  },
};

await import('../casca-real/shim-boot.mjs');
const desk = globalThis.window.desk;

test('notify extrai o corpo do payload do renderer e chama o comando real', async () => {
  const antes = comandos.length;
  const mostrou = await desk.notify({title: 'Summa', body: 'resposta pronta'});
  assert.equal(mostrou, true);
  assert.ok(comandos.slice(antes).some(([c, a]) => c === 'casca_notificar' && a.body === 'resposta pronta'));
});

test('openLog chama casca_abrir_log sem informar uma pasta ao host', async () => {
  const antes = comandos.length;
  const resultado = await desk.openLog();
  assert.equal(resultado.ok, true);
  assert.deepEqual(comandos.slice(antes).find(([c]) => c === 'casca_abrir_log'), ['casca_abrir_log', {}]);
});

test('traySave e pendingSave persistem pela sessão corrente', async () => {
  await desk.traySave({images: [{dataUrl: 'data:image/png;base64,aGVsbG8='}], pdfs: [{path: '/tmp/A.pdf'}]});
  const bandeja = comandos.find(([c]) => c === 'casca_tray_gravar');
  assert.ok(bandeja && typeof bandeja[1].sessao === 'string' && bandeja[1].sessao.length > 0);
  assert.equal(bandeja[1].pdfs.length, 1);
  await desk.pendingSave({items: [{id: 'fila-0', text: 'oi'}], held: true});
  const fila = comandos.find(([c]) => c === 'casca_fila_gravar');
  assert.ok(fila && fila[1].held === true && fila[1].items.length === 1);
});

test('init hidrata a bandeja guardada (pending) no boot', async () => {
  const dados = await desk.init();
  assert.equal(dados.pending.items.length, 1);
  assert.equal(dados.pending.items[0].text, 'pergunta guardada');
});

test('openDroppedPDF com caminho nativo valida no Rust e devolve name/path', async () => {
  const aberto = await desk.openDroppedPDF({name: 'sintetico.pdf', caminhoTauri: '/tmp/sintetico.pdf'}, 0);
  assert.deepEqual(aberto, {name: 'sintetico.pdf', path: '/tmp/sintetico.pdf'});
});

test('openDroppedPDF sem caminho nativo recusa com o texto fiel', async () => {
  await assert.rejects(
    desk.openDroppedPDF({name: 'arrastado-no-dom.pdf'}, 0),
    /err\.drop\.notPdf/,
  );
});

test('semente de novidades não finge a 1.5.3 vista', async () => {
  const dados = await desk.init();
  assert.notEqual(dados.state.releaseNotesSeen, '1.5.3');
});

test('config: notify/openLog da fábrica chamam os comandos (sem stub)', async () => {
  /** @type {Array<[string, any]>} */
  const chamadas = [];
  const fabrica = criarMetodosConfig({
    invoke: async (/** @type {string} */ c, /** @type {any} */ a) => {
      chamadas.push([c, a]);
      if (c === 'casca_notificar') return false;
      if (c === 'casca_abrir_log') return {ok: true, caminho: '/tmp/x/desk-legivel.log'};
      return undefined;
    },
    registrarReal: () => {}, registrarChamada: () => {},
    dirCasca: () => '/tmp/x',
    lerConfigCasca: async () => ({virgem: true, dir: '/tmp/x'}),
    lerEstado: () => ({}),
    aplicarEstado: async () => {},
    idiomaAtual: () => 'pt-BR',
    definirIdioma: () => {},
    tutorLigado: () => false,
    relinkTutor: async () => ({relinked: false}),
    dadosLegados: async (/** @type {any} */ salvo) => ({needsSetup: false, courseId: 'c', courses: [{id: 'c'}], state: salvo, config: {}}),
    comMetaTutor: async (/** @type {any} */ dados) => dados,
    fatosTutor: () => ({ligado: false, binario: ''}),
    capturarAtiva: () => false,
  });
  assert.equal(await fabrica.metodos.notify('corpo solto'), false);
  assert.ok(chamadas.some(([c, a]) => c === 'casca_notificar' && a.body === 'corpo solto'));
  const aberto = await fabrica.metodos.openLog();
  assert.equal(aberto.ok, true);
  assert.ok(chamadas.some(([c]) => c === 'casca_abrir_log'));
});

test('setKeymap alimenta o menu nativo com o mapa remapeado', async () => {
  /** @type {Array<any>} */
  const menus = [];
  const metodos = criarMetodosAtalhos({
    registrarReal: () => {}, registrarChamada: () => {},
    aoMudarMenu: (/** @type {any} */ menu) => menus.push(menu),
  });
  await metodos.setKeymap({menu: {help: 'F1', stop: null}});
  assert.deepEqual(menus, [{help: 'F1', stop: null}]);
});

test('menu-check assina pela escuta oficial injetada e dispara o canal', () => {
  /** @type {Array<[string, unknown]>} */
  const disparos = [];
  let tratar = null;
  const assinou = assinarMenuCheckConferir({
    escutaEvento: (/** @type {string} */ canal, /** @type {() => void} */ cb) => {
      assert.equal(canal, 'casca-menu-check');
      tratar = cb;
      return true;
    },
    registrarChamada: () => {},
    disparar: (/** @type {string} */ nome, /** @type {unknown} */ arg) => disparos.push([nome, arg]),
  });
  assert.equal(assinou, true);
  tratar();
  assert.deepEqual(disparos, [['onMenuCheck', undefined]]);
});

test('menu-check sem escuta fica o stub nomeado (nunca silêncio)', () => {
  /** @type {Array<[string, unknown]>} */
  const registros = [];
  const assinou = assinarMenuCheckConferir({
    registrarChamada: (/** @type {string} */ m, /** @type {unknown} */ d) => registros.push([m, d]),
    disparar: () => {},
  });
  assert.equal(assinou, false);
  assert.ok(registros.some(([m]) => m === 'menuCheckEvent'));
});
