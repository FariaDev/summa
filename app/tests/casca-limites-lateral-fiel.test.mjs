// @ts-check
/* Limites da lateral solta pelo nome da fiel (`sidechatBounds`,
   `desk/desk-state-sanitize.cjs:147-148`; `desk/sidechat-window-host.cjs:187,209`):
   o evento de limites grava `sidechatBounds` e não o nome antigo do porte
   (`sidechatDetachedBounds`), e estado da fiel abre a lateral solta nos
   mesmos limites (`soltarLateralPorte` → `casca_sidechat_soltar`). */
import test from 'node:test';
import assert from 'node:assert/strict';

import {nucleos, ajudantes} from '../casca-real/nucleos-casca.mjs';

const LIMITES = {x: 100, y: 120, width: 400, height: 700};

/** @param {number} ms */
const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

/**
 * Sobe o shim real com invoke fake para o fluxo da lateral solta.
 * @param {{sufixo: string, estado?: Record<string, any> | null, aguardarStorageProva?: boolean}} opcoes
 */
async function subirCasca({sufixo, estado = null, aguardarStorageProva = false}) {
  /** @type {Array<[string, any]>} */
  const comandos = [];
  /** @type {Array<Record<string, any>>} */
  const gravacoes = [];
  /** @type {Record<string, (evento: any) => void>} */
  const escutas = {};
  /** @type {((valor: string) => void) | null} */
  let liberarStorage = null;
  const storageProva = aguardarStorageProva
    ? new Promise((resolve) => { liberarStorage = resolve; })
    : Promise.resolve(null);
  globalThis.__summaB7 = {nucleos, ajudantes};
  globalThis.window = globalThis;
  globalThis.location = {search: '', href: 'tauri://localhost/casca.html'};
  globalThis.localStorage = {getItem: () => null, setItem: () => {}, removeItem: () => {}};
  globalThis.__TAURI__ = {
    event: {
      listen: async (/** @type {string} */ canal, /** @type {(evento: any) => void} */ tratar) => {
        escutas[canal] = tratar;
        return () => {};
      },
    },
  };
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      comandos.push([comando, args]);
      if (comando === 'casca_config') {
        return {
          dir: `/tmp/casca-limites-${sufixo}`, medir: false, pdf: null, livre: false,
          tutorFake: false, tutorReal: false, tutorBinario: '', capturarDisponivel: false,
          estadoJson: estado ? JSON.stringify(estado) : null,
        };
      }
      if (comando === 'casca_storage_prova') return await storageProva;
      if (comando === 'casca_sidechat_soltar') return true;
      if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
      if (comando === 'casca_retomada_ler') return null;
      if (comando === 'casca_estudo_ler') return null;
      if (comando === 'casca_estudo_gravar') return null;
      if (comando === 'casca_estudo_quarentenar') return null;
      if (comando === 'casca_curso_notas_listar') return [];
      if (comando === 'casca_curso_pdfs_listar') return [];
      if (comando === 'casca_caminho_real') return args.caminho;
      if (comando === 'casca_xopp_canonico') return null;
      if (comando === 'casca_gravar_estado') {
        gravacoes.push(JSON.parse(args.estadoJson));
        return null;
      }
      return undefined;
    },
  };
  await import(`../casca-real/shim-boot.mjs?limites-lateral-${sufixo}`);
  const desk = globalThis.window.desk;
  const inicial = await desk.init();
  return {
    desk, inicial, comandos, gravacoes, escutas,
    liberarStorageProva: () => liberarStorage?.('soltarler chave'),
  };
}

test('limites: evento da lateral solta grava sidechatBounds e não grava o nome antigo', async () => {
  const {desk, escutas, gravacoes} = await subirCasca({
    sufixo: 'save',
    estado: {courseId: 'curso-b1', sidechatDetached: true},
  });
  assert.equal(typeof escutas['casca-sidechat-limites'], 'function');
  escutas['casca-sidechat-limites']({payload: LIMITES});
  await esperar(750);
  const gravado = gravacoes.at(-1);
  assert.ok(gravado, 'o evento de limites gravou o estado pelo debounce');
  assert.deepEqual(gravado.sidechatBounds, LIMITES, 'limites gravados com o nome da fiel');
  assert.equal('sidechatDetachedBounds' in gravado, false, 'nome antigo do porte não é gravado');
  await desk.save({});
  const depoisDoSave = gravacoes.at(-1);
  assert.deepEqual(depoisDoSave.sidechatBounds, LIMITES);
  assert.equal('sidechatDetachedBounds' in depoisDoSave, false, 'save seguinte mantém só o nome da fiel');
});

test('limites: estado da fiel com sidechatBounds abre a lateral solta nos mesmos limites', async () => {
  const {inicial, comandos, gravacoes, liberarStorageProva} = await subirCasca({
    sufixo: 'abrir',
    estado: {courseId: 'curso-b1', sidechatDetached: true, sidechatBounds: LIMITES},
    aguardarStorageProva: true,
  });
  assert.deepEqual(inicial.state.sidechatBounds, LIMITES, 'estado fiel lido sem mudança');
  assert.equal('sidechatDetachedBounds' in inicial.state, false);
  liberarStorageProva();
  for (let tentativa = 0; tentativa < 100; tentativa += 1) {
    if (comandos.some(([comando]) => comando === 'casca_sidechat_soltar')
      && gravacoes.some((estadoGravado) => estadoGravado.sidechatDetached === true)) break;
    await esperar(10);
  }
  const chamada = comandos.find(([comando]) => comando === 'casca_sidechat_soltar');
  assert.ok(chamada, 'soltar a lateral chamou o comando Rust');
  assert.deepEqual(chamada[1], {largura: 400, altura: 700, x: 100, y: 120},
    'a janela solta abre nos limites da lateral da fiel');
  const gravado = gravacoes.find((estadoGravado) => estadoGravado.sidechatDetached === true);
  assert.ok(gravado, 'estado com sidechatDetached gravado');
  assert.deepEqual(gravado.sidechatBounds, LIMITES);
  assert.equal('sidechatDetachedBounds' in gravado, false);
});
