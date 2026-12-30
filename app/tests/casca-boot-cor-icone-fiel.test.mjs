// @ts-check
/* Cor da janela e ícone aplicados no boot como a fiel 1.5.3: o estado salvo
   é carregado e saneado antes de a janela existir (`desk/src/boot-host.mts:113-121`),
   e o boot aplica `appIcon.apply(null, state.accent, state.theme)`
   (`desk/main.cjs:175-177`), cria a BrowserWindow com
   `backgroundColor` e `startupWindowIcon` (`desk/main.cjs:181`) e reaplica o
   ícone com a janela viva (`desk/main.cjs:196-203`). O porte chama no boot o
   mesmo comando `casca_aparencia_janela` do save (dono único da escolha). */
import test from 'node:test';
import assert from 'node:assert/strict';

import {nucleos, ajudantes} from '../casca-real/nucleos-casca.mjs';

/**
 * Sobe o shim real com invoke fake e roda o `desk.init()` do boot.
 * @param {{sufixo: string, estado?: Record<string, any> | null, busca?: string}} opcoes
 */
async function carregarCasca({sufixo, estado = null, busca = ''}) {
  /** @type {Array<[string, any]>} */
  const comandos = [];
  globalThis.__summaB7 = {nucleos, ajudantes};
  globalThis.window = globalThis;
  globalThis.location = {search: busca, href: `tauri://localhost/casca.html${busca}`};
  globalThis.__TAURI__ = {event: {listen: async () => () => {}}};
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      comandos.push([comando, args]);
      if (comando === 'casca_config') {
        return {
          dir: `/tmp/casca-boot-aparencia-${sufixo}`, medir: false, pdf: null, livre: false,
          tutorFake: false, tutorReal: false, tutorBinario: '', capturarDisponivel: false,
          estadoJson: estado ? JSON.stringify(estado) : null,
        };
      }
      if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
      if (comando === 'casca_retomada_ler') return null;
      if (comando === 'casca_estudo_ler') return null;
      if (comando === 'casca_estudo_gravar') return null;
      if (comando === 'casca_estudo_quarentenar') return null;
      if (comando === 'casca_curso_notas_listar') return [];
      if (comando === 'casca_curso_pdfs_listar') return [];
      if (comando === 'casca_caminho_real') return args.caminho;
      if (comando === 'casca_xopp_canonico') return null;
      return undefined;
    },
  };
  await import(`../casca-real/shim-boot.mjs?boot-aparencia-${sufixo}`);
  const desk = globalThis.window.desk;
  const inicial = await desk.init();
  return {inicial, comandos};
}

test('boot aplica cor e ícone do estado salvo pelo comando uma vez, como a fiel', async () => {
  const {inicial, comandos} = await carregarCasca({
    sufixo: 'escuro',
    estado: {theme: 'dark', accent: 'violet', courseId: 'curso-b1'},
  });
  const aparencia = comandos.filter(([comando]) => comando === 'casca_aparencia_janela');
  assert.equal(aparencia.length, 1, 'o init chama casca_aparencia_janela uma vez (desk/main.cjs:175-181,196-203)');
  assert.deepEqual(aparencia[0][1], {theme: 'dark'});
  assert.equal(inicial.state.theme, 'dark');
  assert.equal(inicial.state.accent, 'subject', 'Violeta salvo vira a cor da matéria');
});

test('boot aplica o tema e o acento efetivos após sanear o estado e o override da URL', async () => {
  const escuroForcado = await carregarCasca({
    sufixo: 'override',
    estado: {theme: 'light', accent: 'violet', courseId: 'curso-b1'},
    busca: '?tema=escuro',
  });
  const pedidosOverride = escuroForcado.comandos.filter(([comando]) => comando === 'casca_aparencia_janela');
  assert.equal(pedidosOverride.length, 1);
  assert.deepEqual(pedidosOverride[0][1], {theme: 'dark'},
    'o fundo do boot acompanha o tema efetivo da carga (desk/main.cjs:181)');
  assert.equal(escuroForcado.inicial.state.theme, 'dark');

  const invalido = await carregarCasca({
    sufixo: 'invalido',
    estado: {theme: 'roxo', accent: 'roxo', courseId: 'curso-b1'},
  });
  const pedidosInvalidos = invalido.comandos.filter(([comando]) => comando === 'casca_aparencia_janela');
  assert.equal(pedidosInvalidos.length, 1);
  assert.equal(invalido.inicial.state.accent, 'subject');
  assert.deepEqual(pedidosInvalidos[0][1], {theme: 'auto'},
    'tema inválido cai no padrão do deskLayout (desk/src/boot-host.mts:113-121; desk/state-adapter.cjs:92-96)');

  const virgem = await carregarCasca({sufixo: 'virgem', estado: null});
  const pedidosVirgens = virgem.comandos.filter(([comando]) => comando === 'casca_aparencia_janela');
  assert.equal(pedidosVirgens.length, 1);
  assert.deepEqual(pedidosVirgens[0][1], {theme: 'auto'},
    'sem estado salvo o boot aplica o tema auto (desk/main.cjs:181)');
});
