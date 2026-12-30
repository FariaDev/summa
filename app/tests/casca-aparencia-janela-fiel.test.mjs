// @ts-check
/* Aparência da janela no save (`desk/desk-state-host.cjs:49-50`): o fiel
   chama `window.setBackgroundColor(theme==='dark'?'#191919':'#f7f7f7')` e
   `appIcon().apply(window, live.state.accent, live.state.theme)` antes de
   persistir. O porte chama o comando `casca_aparencia_janela` com o tema e o
   acento saneados do estado, e o Rust escolhe a cor e o ícone como a fiel. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {nucleos, ajudantes} from '../casca-real/nucleos-casca.mjs';

/**
 * Sobe o shim real com invoke fake e registra todos os comandos.
 * @param {{sufixo: string, estado: Record<string, any>}} opcoes
 */
async function carregarCasca({sufixo, estado}) {
  /** @type {Array<[string, any]>} */
  const comandos = [];
  /** @type {any} */
  let estadoPersistido = null;
  /** @type {Map<string, string>} */
  const estudio = new Map();
  globalThis.__summaB7 = {nucleos, ajudantes};
  globalThis.window = globalThis;
  globalThis.location = {search: '', href: 'tauri://localhost/casca.html'};
  globalThis.__TAURI__ = {event: {listen: async () => () => {}}};
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      comandos.push([comando, args]);
      if (comando === 'casca_config') {
        return {
          dir: `/tmp/casca-aparencia-${sufixo}`, medir: false, pdf: null, livre: false,
          tutorFake: false, tutorReal: false, tutorBinario: '', capturarDisponivel: false,
          estadoJson: JSON.stringify(estado),
        };
      }
      if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
      if (comando === 'casca_retomada_ler') return null;
      if (comando === 'casca_estudo_ler') return null;
      if (comando === 'casca_estudo_gravar') { estudio.set(args.nome, args.texto); return null; }
      if (comando === 'casca_estudo_quarentenar') return null;
      if (comando === 'casca_curso_notas_listar') return [];
      if (comando === 'casca_curso_pdfs_listar') return [];
      if (comando === 'casca_caminho_real') return args.caminho;
      if (comando === 'casca_xopp_canonico') return null;
      if (comando === 'casca_gravar_estado') {
        estadoPersistido = JSON.parse(args.estadoJson);
        return null;
      }
      return undefined;
    },
  };
  await import(`../casca-real/shim-boot.mjs?aparencia-fiel-${sufixo}`);
  const desk = globalThis.window.desk;
  await desk.init();
  return {desk, comandos, estadoPersistido: () => estadoPersistido};
}

test('save-state aplica cor e ícone pelo comando da casca antes de persistir, como a fiel', async () => {
  const {desk, comandos, estadoPersistido} = await carregarCasca({
    sufixo: 'escuro-violeta',
    estado: {theme: 'light', accent: 'graphite', courseId: 'curso-b1'},
  });
  comandos.length = 0;
  await desk.save({theme: 'dark', accent: 'subject'});
  const aparencia = comandos.filter(([comando]) => comando === 'casca_aparencia_janela');
  assert.equal(aparencia.length, 1, 'o save chama casca_aparencia_janela uma vez (desk-state-host.cjs:49-50)');
  assert.deepEqual(aparencia[0][1], {theme: 'dark'});
  const posicaoAparencia = comandos.findIndex(([comando]) => comando === 'casca_aparencia_janela');
  const posicaoGravar = comandos.findIndex(([comando]) => comando === 'casca_gravar_estado');
  assert.ok(posicaoAparencia >= 0 && posicaoGravar > posicaoAparencia,
    'a aparência é aplicada antes de persistir (desk-state-host.cjs:49-51)');
  assert.equal(estadoPersistido().theme, 'dark');
  assert.equal(estadoPersistido().accent, 'subject');
});

test('save-state manda o tema saneado do estado; auto e ausente seguem o corrente', async () => {
  const {desk, comandos} = await carregarCasca({
    sufixo: 'saneado',
    estado: {theme: 'dark', accent: 'violet', courseId: 'curso-b1'},
  });
  /** @returns {any} */
  const ultimoPedido = () => {
    const pedidos = comandos.filter(([comando]) => comando === 'casca_aparencia_janela');
    assert.ok(pedidos.length > 0, 'casca_aparencia_janela chamado no save');
    return pedidos.at(-1)?.[1];
  };
  await desk.save({theme: 'roxo', accent: 'roxo', draft: 'x'});
  assert.deepEqual(ultimoPedido(), {theme: 'dark'},
    'tema inválido cai no corrente, como saveState (state-adapter.cjs:101-112)');
  await desk.save({theme: 'auto', accent: 'graphite'});
  assert.deepEqual(ultimoPedido(), {theme: 'auto'});
  await desk.save({draft: 'y'});
  assert.deepEqual(ultimoPedido(), {theme: 'auto'},
    'save sem tema mantém o corrente');
});
