// @ts-check
/* GGB-01 (revisão B.11): o kind `geogebra-shot` do shim-boot devolvia
   sempre `png: ''` porque tratava o `{dataUrl}` do `ggbShot` como string.
   Contrato fiel conferido na 1.5.3: ao renderer o host devolve
   `{dataUrl}` (`desk/geogebra-host.cjs` ggb-shot; o renderer lê
   `shot.dataUrl` em `src/chat/chat.mjs` e `src/ggb.mjs`); ao tutor o
   `service.screenshot` devolve `{png}` com o base64 cru do PNG. Este
   teste exercita o caminho real (evento `casca-mesa-pedido` → executor
   do shim → resposta `casca_mesa_responder`) nos dois caminhos do
   `ggbShot`: a vista inteira (comando Rust fake) e o canvas da ponte
   (página fake nomeada), e prova o `png` com o payload do dataUrl. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CANVAS_DATA_URL, QuadroGgbShotFake, VISTA_DATA_URL,
} from '../testes-fakes/fake-ggb-shot.mjs';

const quadro = new QuadroGgbShotFake();
quadro.instalar();

/** @type {Array<[string, any]>} */
const comandos = [];
/** @type {Array<{id: string, resultado: any}>} */
const respostasMesa = [];
/** @type {Map<string, (evento: any) => void>} */
const ouvintesEvento = new Map();
/** Modo da captura da vista: 'vista' responde, 'canvas' rejeita (reserva). */
let modoVista = 'vista';

globalThis.window = globalThis;
globalThis.location = {search: '', href: 'http://tauri.localhost/casca.html'};
globalThis.__TAURI_INTERNALS__ = {
  /** @param {string} comando @param {any} args */
  invoke: async (comando, args) => {
    comandos.push([comando, args]);
    if (comando === 'casca_config') {
      return {dir: '/tmp/casca-ggb01', estadoJson: null, tutorFake: true};
    }
    if (comando === 'casca_ggb_capturar_vista') {
      if (modoVista === 'vista') return VISTA_DATA_URL;
      throw new Error('sem permissão de gravação de tela (fake GGB-01)');
    }
    if (comando === 'casca_mesa_responder') {
      respostasMesa.push({id: args?.id, resultado: args?.resultado});
      return true;
    }
    if (comando === 'casca_tutor_http') return {status: 200, payload: {data: []}};
    return undefined;
  },
};
globalThis.__TAURI__ = {
  event: {
    /** @param {string} canal @param {(evento: any) => void} fn */
    listen: async (canal, fn) => {
      ouvintesEvento.set(canal, fn);
      return () => {};
    },
  },
};

await import('../casca-real/shim-boot.mjs');
const desk = globalThis.window.desk;

/**
 * Sobe o transporte (escuta `casca-mesa-pedido`), cria o quadro e o deixa
 * pronto pela página fake — o caminho real, sem atalho no executor.
 */
async function subirCaminhoReal() {
  await desk.init();
  await desk.settings({});
  await desk.ggbRetry();
  quadro.carregarEPronto();
}

/** @param {string} id */
async function pedirShot(id) {
  const ouvinte = ouvintesEvento.get('casca-mesa-pedido');
  assert.ok(ouvinte, 'o shim escutou casca-mesa-pedido ao subir o tutor');
  ouvinte({payload: {id, kind: 'geogebra-shot'}});
  const limite = Date.now() + 5000;
  while (Date.now() < limite) {
    const achada = respostasMesa.find((r) => r.id === id);
    if (achada) return achada.resultado;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`sem resposta mesa para ${id}; comandos vistos: ${comandos.map(([c]) => c).join(', ')}`);
}

test('GGB-01 vista: geogebra-shot devolve o png da vista inteira', async () => {
  await subirCaminhoReal();
  modoVista = 'vista';
  const resultado = await pedirShot('ggb01-vista');
  assert.equal(resultado?.png, 'VISTA-GGB01', 'png é o payload do dataUrl da vista, não vazio nem o objeto');
  assert.equal(Buffer.from(resultado?.png || '', 'base64').toString(), Buffer.from('VISTA-GGB01', 'base64').toString(), 'o png decodifica para os mesmos bytes do payload');
  const fotoRenderer = await desk.ggbShot();
  assert.equal(fotoRenderer?.dataUrl, VISTA_DATA_URL, 'o contrato do renderer ({dataUrl}) segue intacto');
});

test('GGB-01 canvas: sem a vista, geogebra-shot devolve o png do canvas', async () => {
  modoVista = 'canvas';
  const resultado = await pedirShot('ggb01-canvas');
  assert.equal(resultado?.png, 'CANVAS-GGB01', 'png é o payload do dataUrl do canvas, não vazio nem o objeto');
  assert.ok(quadro.pagina.comandos.includes('captura'), 'o caminho do canvas foi mesmo exercitado');
  const fotoRenderer = await desk.ggbShot();
  assert.equal(fotoRenderer?.dataUrl, CANVAS_DATA_URL, 'o contrato do renderer segue intacto no canvas');
});
