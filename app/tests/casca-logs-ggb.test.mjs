// @ts-check
/* Logs fiéis da 1.5.3 que faltavam no porte — GeoGebra:
   - geogebra-host.cjs:149/154: `rede recusada no GeoGebra online|offline: <url>`
     (ggb/info, teto de 5 por documento);
   - geogebra-host.cjs:224: `construção não salva: <n> caracteres passam do teto
     de 400000` (ggb/warn);
   - geogebra-host.cjs:231: `construção não salva: o destino recusou <n> caracteres`
     (ggb/warn);
   - ggb-cache.cjs:26 (geogebra-host.cjs:294): `cache do applet não gravado: <erro>`
     (ggb/info);
   - ggb-board.cjs:134 (geogebra-host.cjs:294): `construções guardadas sem gravar
     (<chave>): <erro>` (ggb/info). */
import test from 'node:test';
import assert from 'node:assert/strict';

import {criarCapturasGgb} from '../casca-real/ggb-capturas.mjs';
import {criarCacheGgb} from '../casca-real/ggb-cache.mjs';
import {criarMetodosGgbQuadro} from '../casca-real/ggb-quadro.mjs';

/** @param {{tamanho?: number, salvar?: boolean}} [opcoes] */
function capturasComLogs(opcoes = {}) {
  const tamanho = opcoes.tamanho ?? 4;
  const desenho = 'A'.repeat(tamanho);
  /** @type {Array<{area: string, level: string, msg: string, campos?: Record<string, unknown>}>} */
  const logs = [];
  const capturas = criarCapturasGgb({
    registrarReal: () => {},
    registrarLogFiel: (/** @type {string} */ area, /** @type {string} */ level, /** @type {string} */ msg, /** @type {Record<string, unknown> | undefined} */ campos) => {
      logs.push(campos === undefined ? {area, level, msg} : {area, level, msg, campos});
    },
    alvoSnapshot: () => ({chave: 'curso-b1', salvar: async () => opcoes.salvar !== false}),
    snapshotPersistido: () => '',
    epocaAtual: () => 1,
    quadroPronto: () => true,
    ponteAtual: () => /** @type {any} */ ({chamar: async () => ({data: desenho, epoch: 1})}),
  });
  return {capturas, logs};
}

test('logs 1.5.3 ggb: snapshot acima do teto grava ggb/warn com o tamanho e o limite', async () => {
  const {capturas, logs} = capturasComLogs({tamanho: 400001});
  assert.deepEqual(await capturas.capturarSnapshot(), {saved: false, reason: 'tooBig', size: 400001});
  assert.deepEqual(logs, [
    {
      area: 'ggb', level: 'warn',
      msg: 'construção não salva: 400001 caracteres passam do teto de 400000',
      campos: {reason: 'tooBig', size: 400001, limit: 400000},
    },
  ]);
});

test('logs 1.5.3 ggb: destino recusa o snapshot e grava ggb/warn com o tamanho', async () => {
  const {capturas, logs} = capturasComLogs({tamanho: 12, salvar: false});
  assert.deepEqual(await capturas.capturarSnapshot(), {saved: false, reason: 'saveRefused', size: 12});
  assert.deepEqual(logs, [
    {
      area: 'ggb', level: 'warn',
      msg: 'construção não salva: o destino recusou 12 caracteres',
      campos: {reason: 'saveRefused', size: 12},
    },
  ]);
});

test('logs 1.5.3 ggb: snapshot salvo não grava as linhas de aviso', async () => {
  const {capturas, logs} = capturasComLogs({tamanho: 12, salvar: true});
  assert.deepEqual(await capturas.capturarSnapshot(), {saved: true, size: 12});
  assert.deepEqual(logs, []);
});

test('logs 1.5.3 ggb: cache do applet não gravado grava ggb/info com a mensagem', async () => {
  /** @type {string[]} */
  const logs = [];
  const cache = criarCacheGgb({
    invoke: async (/** @type {string} */ comando) => {
      if (comando === 'casca_ggb_cache_gravar') throw new Error('disco cheio (fake)');
      return null;
    },
    log: () => {},
    logFiel: (/** @type {string} */ linha) => logs.push(linha),
  });
  await cache.persist('materia-a', 'QUJD');
  assert.deepEqual(logs, ['cache do applet não gravado: disco cheio (fake)']);
});

test('logs 1.5.3 ggb: cache gravado com sucesso não grava linha fiel', async () => {
  /** @type {string[]} */
  const logs = [];
  const cache = criarCacheGgb({
    invoke: async () => null,
    log: () => {},
    logFiel: (/** @type {string} */ linha) => logs.push(linha),
  });
  await cache.persist('materia-a', 'QUJD');
  assert.deepEqual(logs, []);
});

/** Fake mínimo do iframe e da página do applet para o quadro do shim. */
function montarQuadroGgb({offline = false, falharGuardadas = false} = {}) {
  /** @type {Array<{area: string, level: string, msg: string}>} */
  const logs = [];
  /** @type {Record<string, (evento: any) => void>} */
  const ouvintesJanela = {};
  /** @type {any} */
  let iframe;
  const responder = (/** @type {any} */ mensagem) => {
    if (mensagem?.origem !== 'summa-ggb-pai') return null;
    const ok = (/** @type {any} */ resultado) => ({
      origem: 'summa-ggb', tipo: 'summa-ggb-resposta', id: mensagem.id, ok: true, resultado,
    });
    if (mensagem.comando === 'resumo') return ok({objects: [{name: 'A'}], count: 1});
    if (mensagem.comando === 'base64') return ok({data: 'QUJD'});
    if (mensagem.comando === 'limpar') return ok({ok: true});
    if (mensagem.comando === 'estado') return ok({pronto: false});
    return ok(null);
  };
  const contentWindow = {
    /** @param {any} mensagem */
    postMessage: (mensagem) => {
      const resposta = responder(mensagem);
      if (!resposta) return;
      queueMicrotask(() => {
        ouvintesJanela.message?.({origin: 'mesa-ggb://app', source: contentWindow, data: resposta});
      });
    },
  };
  iframe = {
    id: '', title: '', style: {}, contentWindow,
    /** @type {Record<string, (evento: any) => void>} */
    ouvintes: {},
    /** @param {string} tipo @param {(evento: any) => void} fn */
    addEventListener(tipo, fn) { this.ouvintes[tipo] = fn; },
  };
  const windowAnterior = globalThis.window;
  const documentAnterior = /** @type {any} */ (globalThis).document;
  const addAnterior = globalThis.addEventListener;
  const locationAnterior = globalThis.location;
  globalThis.window = globalThis;
  globalThis.location = /** @type {any} */ ({href: 'tauri://localhost/casca.html?tema=claro'});
  /** @type {any} */ (globalThis).document = {
    createElement: () => iframe,
    body: {appendChild: () => {}},
    documentElement: {appendChild: () => {}},
  };
  /** @type {any} */ (globalThis).addEventListener = (/** @type {string} */ tipo, /** @type {(evento: any) => void} */ fn) => {
    ouvintesJanela[tipo] = fn;
  };
  const metodos = criarMetodosGgbQuadro({
    registrarReal: () => {},
    registrarLogFiel: (/** @type {string} */ area, /** @type {string} */ level, /** @type {string} */ msg) => {
      logs.push({area, level, msg});
    },
    disparar: () => {},
    configGgb: () => ({offline, comando: null}),
    snapshotPersistido: () => '',
    alvoSnapshot: () => ({chave: 'curso-b1', salvar: async () => true}),
    chaveGuardadas: () => 'curso-b1', lerGuardadas: async () => [],
    gravarGuardadas: async () => {
      if (falharGuardadas) throw new Error('disco cheio (fake)');
    },
  });
  const restaurar = () => {
    globalThis.window = windowAnterior;
    /** @type {any} */ (globalThis).document = documentAnterior;
    globalThis.addEventListener = addAnterior;
    globalThis.location = locationAnterior;
  };
  return {metodos, logs, iframe, ouvintesJanela, restaurar};
}

test('logs 1.5.3 ggb: rede recusada online e offline grava ggb/info com teto de 5 por documento', async () => {
  for (const offline of [false, true]) {
    const cena = montarQuadroGgb({offline});
    try {
      await cena.metodos.ggbShow({visible: true, covered: false, rect: [0, 0, 800, 600]});
      for (let i = 0; i < 7; i++) {
        cena.ouvintesJanela.message({
          origin: 'mesa-ggb://app',
          source: cena.iframe.contentWindow,
          data: {origem: 'summa-ggb', tipo: 'summa-ggb-rede-recusada', url: `https://sink.exemplo/${i}.png`, offline},
        });
      }
      const esperado = `rede recusada no GeoGebra ${offline ? 'offline' : 'online'}: https://sink.exemplo/0.png`;
      assert.equal(cena.logs.length, 5, 'sete recusas, cinco linhas fiéis');
      assert.deepEqual(cena.logs[0], {area: 'ggb', level: 'info', msg: esperado});
      cena.iframe.ouvintes.load({type: 'load'});
      cena.ouvintesJanela.message({
        origin: 'mesa-ggb://app',
        source: cena.iframe.contentWindow,
        data: {origem: 'summa-ggb', tipo: 'summa-ggb-rede-recusada', url: 'https://sink.exemplo/novo.png', offline},
      });
      assert.equal(cena.logs.length, 6, 'documento novo recomeça a contagem');
      assert.equal(cena.logs[5].msg, `rede recusada no GeoGebra ${offline ? 'offline' : 'online'}: https://sink.exemplo/novo.png`);
      /* Pronto encerra o prazo/sonda do documento novo e não deixa timer vivo. */
      cena.ouvintesJanela.message({
        origin: 'mesa-ggb://app',
        source: cena.iframe.contentWindow,
        data: {origem: 'summa-ggb', tipo: 'summa-ggb-pronto'},
      });
      await new Promise((resolver) => setTimeout(resolver, 10));
    } finally {
      cena.restaurar();
    }
  }
});

test('logs 1.5.3 ggb: construções guardadas sem gravar grava ggb/info com a chave e o erro', async () => {
  const cena = montarQuadroGgb({falharGuardadas: true});
  try {
    await cena.metodos.ggbShow({visible: true, covered: false, rect: [0, 0, 800, 600]});
    await cena.metodos.quadroGuardado.antesDeUsar({kind: 'run'});
    assert.deepEqual(cena.logs, [
      {area: 'ggb', level: 'info', msg: 'construções guardadas sem gravar (curso-b1): disco cheio (fake)'},
    ]);
  } finally {
    cena.restaurar();
  }
});

test('logs 1.5.3 ggb: construções guardadas com sucesso não gravam a linha de erro', async () => {
  const cena = montarQuadroGgb({falharGuardadas: false});
  try {
    await cena.metodos.ggbShow({visible: true, covered: false, rect: [0, 0, 800, 600]});
    await cena.metodos.quadroGuardado.antesDeUsar({kind: 'run'});
    assert.deepEqual(cena.logs, []);
  } finally {
    cena.restaurar();
  }
});


/** @param {{ponte?: any}} [opcoes] */
function capturasComPonte(ponte) {
  /** @type {Array<{area: string, level: string, msg: string, campos?: Record<string, unknown>}>} */
  const logs = [];
  const capturas = criarCapturasGgb({
    registrarReal: () => {},
    registrarLogFiel: (/** @type {string} */ area, /** @type {string} */ level, /** @type {string} */ msg, /** @type {Record<string, unknown> | undefined} */ campos) => {
      logs.push(campos === undefined ? {area, level, msg} : {area, level, msg, campos});
    },
    alvoSnapshot: () => ({chave: 'curso-b1', salvar: async () => true}),
    snapshotPersistido: () => '',
    epocaAtual: () => 1,
    quadroPronto: () => true,
    ponteAtual: () => ponte,
  });
  return {capturas, logs};
}

test('logs 1.5.3 ggb: captura descartada por stale grava ggb/debug com reason e seq', async () => {
  const {capturas, logs} = capturasComPonte({chamar: async () => ({data: 'QUJD', epoch: 2})});
  assert.deepEqual(await capturas.capturarSnapshot(), {saved: false, reason: 'stale'});
  assert.deepEqual(logs, [
    {
      area: 'ggb', level: 'debug',
      msg: 'captura 1 descartada: stale',
      campos: {reason: 'stale', seq: 1},
    },
  ]);
});

test('logs 1.5.3 ggb: captura que lança grava ggb/debug com reason unavailable', async () => {
  const {capturas, logs} = capturasComPonte({chamar: async () => { throw new Error('ifrâme sumiu'); }});
  assert.deepEqual(await capturas.capturarSnapshot(), {saved: false, reason: 'unavailable'});
  assert.deepEqual(logs, [
    {
      area: 'ggb', level: 'debug',
      msg: 'construção não capturada: ifrâme sumiu',
      campos: {reason: 'unavailable'},
    },
  ]);
});

test('logs 1.5.3 ggb: captura indisponível sem exceção não grava linha fiel', async () => {
  const {capturas, logs} = capturasComPonte({chamar: async () => ({data: '', epoch: 1})});
  assert.deepEqual(await capturas.capturarSnapshot(), {saved: false, reason: 'unavailable'});
  assert.deepEqual(logs, []);
});
