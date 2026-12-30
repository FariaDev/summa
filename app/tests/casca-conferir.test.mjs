// @ts-check
/* Host do Conferir (B.5): o shim contra um mundo fakeado (listar/capturar
   do Rust) e a decisão comparada, caso a caso, com o núcleo Bend gerado
   da 1.5.3 (`core/conferir.bend`) — a mesma regra, provada dos dois lados.
   A janela e o atalho de verdade se provam no boot pela trava. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  assinarMenuCheckConferir, criarMetodosConferir, decidirConferir, fatoDeJanelaConferir,
} from '../casca-real/conferir-shim.mjs';
import conferirCore from '../casca-real/src/generated/conferir.core.js';

const PNG_FAKE = 'data:image/png;base64,iVBORw0KGgo=';

/**
 * @param {{id: number, app: string, title?: string, largura?: number, altura?: number}} desenho
 * @returns {{id: number, app: string, title: string, bounds: {Width: number, Height: number, X: number, Y: number}}}
 */
function janela(desenho) {
  return {
    id: desenho.id,
    app: desenho.app,
    title: desenho.title ?? '',
    bounds: {Width: desenho.largura ?? 800, Height: desenho.altura ?? 600, X: 0, Y: 0},
  };
}

/**
 * Mundo fake + estado em memória, com o registro das chamadas ao invoke.
 * @param {ReturnType<typeof janela>[]} janelas
 * @param {{app: string, key: string} | null} [escolhaInicial]
 */
function mundoFake(janelas, escolhaInicial = null) {
  /** @type {Array<[string, unknown]>} */
  const chamadas = [];
  const estado = {conferirApp: escolhaInicial, conferirGlobal: false};
  let statusGlobal = {enabled: false, registered: false, captureAvailable: true, accelerator: 'CommandOrControl+Shift+C'};
  const invoke = async (/** @type {string} */ comando, /** @type {any} */ args) => {
    chamadas.push([comando, args]);
    if (comando === 'casca_capturar_listar') return {permission: true, windows: janelas};
    if (comando === 'casca_capturar_janela') return PNG_FAKE;
    if (comando === 'casca_conferir_global_obter') return statusGlobal;
    if (comando === 'casca_conferir_global_definir') {
      statusGlobal = {...statusGlobal, enabled: args.enabled === true, registered: args.enabled === true};
      return statusGlobal;
    }
    throw Error(`comando desconhecido ${comando}`);
  };
  const metodos = criarMetodosConferir({
    invoke,
    registrarReal: () => {},
    lerEscolha: () => estado.conferirApp,
    gravarEscolha: async (escolha) => { estado.conferirApp = escolha; },
    lerGlobalSalvo: () => estado.conferirGlobal,
    gravarGlobal: async (ligado) => { estado.conferirGlobal = ligado; },
    capturaDisponivel: () => true,
  });
  return {chamadas, estado, metodos};
}

test('captureReady sem escolha captura a janela do Xournal++ da frente', async () => {
  const {chamadas, metodos} = mundoFake([
    janela({id: 1, app: 'Summa', title: 'Estudo'}),
    janela({id: 2, app: 'Xournal++', title: 'Caderno - Xournal++'}),
    janela({id: 3, app: 'Finder', title: 'Pasta'}),
  ]);
  const shot = /** @type {any} */ (await metodos.captureReady());
  assert.deepEqual(shot, {title: 'Caderno - Xournal++', dataUrl: PNG_FAKE, app: 'Xournal++'});
  assert.deepEqual(chamadas.filter(([c]) => c === 'casca_capturar_janela'), [['casca_capturar_janela', {id: 2}]]);
});

test('captureReady sem Xournal++ devolve ausente e não captura nada', async () => {
  const {chamadas, metodos} = mundoFake([janela({id: 1, app: 'Finder'})]);
  const shot = /** @type {any} */ (await metodos.captureReady());
  assert.equal(shot.absent, true);
  assert.equal(shot.app, 'Xournal++');
  assert.equal(shot.saved, false);
  assert.match(shot.message, /Xournal\+\+/);
  assert.equal(chamadas.some(([c]) => c === 'casca_capturar_janela'), false);
});

test('captureReady com escolha salva captura o programa escolhido; sem ele, ausente saved', async () => {
  const com = mundoFake(
    [janela({id: 1, app: 'Xournal++'}), janela({id: 2, app: 'Finder', title: 'Pasta'})],
    {app: 'Finder', key: 'finder'},
  );
  const shot = /** @type {any} */ (await com.metodos.captureReady());
  assert.equal(shot.app, 'Finder');
  assert.deepEqual(com.chamadas.filter(([c]) => c === 'casca_capturar_janela'), [['casca_capturar_janela', {id: 2}]]);

  const sem = mundoFake([janela({id: 1, app: 'Xournal++'})], {app: 'Finder', key: 'finder'});
  const ausente = /** @type {any} */ (await sem.metodos.captureReady());
  assert.deepEqual(
    {absent: ausente.absent, app: ausente.app, saved: ausente.saved},
    {absent: true, app: 'Finder', saved: true},
  );
});

test('captureWindows devolve fatos com usable/self e a escolha com canGoBack', async () => {
  const {metodos} = mundoFake([
    janela({id: 1, app: 'Summa', title: 'Estudo'}),
    janela({id: 2, app: 'Xournal++', largura: 80, altura: 80}),
  ], {app: 'Xournal++', key: 'xournal++'});
  const lista = /** @type {any} */ (await metodos.captureWindows());
  assert.equal(lista.windows[0].self, true);
  assert.equal(lista.windows[1].usable, false);
  assert.equal(lista.windows[1].key, 'xournal++');
  assert.deepEqual(lista.choice, {app: 'Xournal++', key: 'xournal++'});
  assert.equal(lista.canGoBack, true);
});

test('captureChoose captura antes de gravar e devolve a escolha; id inelegível lança e não grava', async () => {
  const {estado, metodos} = mundoFake([
    janela({id: 1, app: 'Xournal++', largura: 80, altura: 700}),
    janela({id: 2, app: 'Blocos', title: 'Notas'}),
  ]);
  await assert.rejects(metodos.captureChoose({id: 1}), /não está mais aberta/);
  assert.equal(estado.conferirApp, null);
  const shot = /** @type {any} */ (await metodos.captureChoose({id: 2}));
  assert.equal(shot.dataUrl, PNG_FAKE);
  assert.deepEqual(shot.choice, {app: 'Blocos', key: 'blocos'});
  assert.deepEqual(estado.conferirApp, {app: 'Blocos', key: 'blocos'});
});

test('captureDefault limpa a escolha salva', async () => {
  const {estado, metodos} = mundoFake([], {app: 'Finder', key: 'finder'});
  const retorno = /** @type {any} */ (await metodos.captureDefault());
  assert.deepEqual(retorno, {choice: null});
  assert.equal(estado.conferirApp, null);
});

test('conferirGlobalSet valida o booleano, grava e aplica; Get devolve o status', async () => {
  const {estado, metodos} = mundoFake([]);
  await assert.rejects(metodos.conferirGlobalSet('sim'), /conferir-global-set: esperava true ou false, recebi "sim"/);
  const ligado = /** @type {any} */ (await metodos.conferirGlobalSet(true));
  assert.equal(estado.conferirGlobal, true);
  assert.equal(ligado.enabled, true);
  assert.equal(ligado.registered, true);
  assert.equal(ligado.accelerator, 'CommandOrControl+Shift+C');
  const lido = /** @type {any} */ (await metodos.conferirGlobalGet());
  assert.equal(lido.enabled, true);
});

test('permissão negada na listagem vira o erro do catálogo', async () => {
  const metodos = criarMetodosConferir({
    invoke: async () => ({permission: false, windows: []}),
    registrarReal: () => {},
    lerEscolha: () => null,
    gravarEscolha: async () => {},
    lerGlobalSalvo: () => false,
    gravarGlobal: async () => {},
    capturaDisponivel: () => true,
  });
  await assert.rejects(metodos.captureReady(), /Gravação de Tela/);
});

test('assinarMenuCheckConferir sem Tauri assina nada e deixa o stub nomeado', () => {
  /** @type {Array<[string, unknown]>} */
  const registros = [];
  const assinou = assinarMenuCheckConferir({
    glob: {},
    registrarChamada: (metodo, detalhe) => registros.push([metodo, detalhe]),
    disparar: () => {},
  });
  assert.equal(assinou, false);
  assert.ok(registros.some(([metodo]) => metodo === 'menuCheckEvent'));
});

test('a decisão do shim é a decisão do Bend nos mesmos casos', () => {
  /**
   * @param {ReturnType<typeof janela>[]} cruas
   * @param {{app: string, key: string} | null} escolha
   * @returns {{kind: string, id?: string, app: string, saved?: boolean}}
   */
  const peloShim = (cruas, escolha) => {
    const decisao = decidirConferir(cruas.map((crua) => fatoDeJanelaConferir(
      {...crua, id: String(crua.id)},
    )), escolha);
    return decisao.type === 'captura'
      ? {kind: 'captura', id: decisao.id, app: decisao.app}
      : {kind: 'ausente', app: decisao.app, saved: decisao.saved};
  };
  /**
   * @param {ReturnType<typeof janela>[]} cruas
   * @param {{app: string, key: string} | null} escolha
   * @returns {{kind: string, id?: string, app: string, saved?: boolean}}
   */
  const peloBend = (cruas, escolha) => {
    const fatos = cruas.map((crua) => fatoDeJanelaConferir({...crua, id: String(crua.id)}));
    const lista = fatos.reduceRight(
      (cauda, cabeca) => ({$: 'Con', head: cabeca, tail: cauda}),
      {$: 'Nil'},
    );
    const nenhuma = {$: 'None'};
    const fatoEscolha = escolha
      ? {$: 'Some', value: {app: escolha.app, key: escolha.key, windowId: nenhuma}}
      : nenhuma;
    const decisao = conferirCore.decide(lista, fatoEscolha);
    return decisao.$ === 'ConfCapture'
      ? {kind: 'captura', id: decisao.id, app: decisao.app}
      : {kind: 'ausente', app: decisao.app, saved: decisao.saved};
  };
  /** @type {Array<[ReturnType<typeof janela>[], {app: string, key: string} | null]>} */
  const casos = [
    [[janela({id: 1, app: 'Finder'}), janela({id: 2, app: 'Xournal++'})], null],
    [[janela({id: 1, app: 'Finder'})], null],
    [[janela({id: 1, app: 'Xournal++'}), janela({id: 2, app: 'Finder'})], {app: 'Finder', key: 'finder'}],
    [[janela({id: 1, app: 'Xournal++'})], {app: 'Finder', key: 'finder'}],
    [[janela({id: 1, app: 'Window Server'}), janela({id: 2, app: 'Xournal++'})], null],
    [[janela({id: 1, app: 'Summa'}), janela({id: 2, app: 'Xournal++'})], null],
    [[janela({id: 1, app: 'Xournal++', largura: 50, altura: 50}), janela({id: 2, app: 'Finder'})], null],
    [[janela({id: 1, app: 'Xournal++'})], {app: 'Xournal++', key: 'xournal++'}],
    [[janela({id: 1, app: 'Notification Center'}), janela({id: 2, app: 'Blocos'})], {app: 'Blocos', key: 'blocos'}],
    [[], null],
  ];
  for (const [cruas, escolha] of casos) {
    assert.deepEqual(peloShim(cruas, escolha), peloBend(cruas, escolha),
      `caso ${JSON.stringify(cruas.map((c) => c.app))} escolha=${JSON.stringify(escolha)}`);
  }
});

/* Adendo B5#7: os textos de erro do Conferir seguem o idioma da sessão. */
test('conferir (B5#7): com idioma en, permissão e janela sumida saem no catálogo EN fiel', async () => {
  const semPermissao = criarMetodosConferir({
    invoke: async () => ({permission: false, windows: []}),
    registrarReal: () => {},
    lerEscolha: () => null,
    gravarEscolha: async () => {},
    lerGlobalSalvo: () => false,
    gravarGlobal: async () => {},
    capturaDisponivel: () => true,
    idioma: () => 'en',
  });
  await assert.rejects(
    semPermissao.captureChoose({id: 2}),
    /Allow Screen Recording for Summa in System Settings/,
  );
  const conferirEn = criarMetodosConferir({
    invoke: async (comando) => {
      if (comando === 'casca_capturar_listar') {
        return {permission: true, windows: [janela({id: 2, app: 'Xournal++'})]};
      }
      return PNG_FAKE;
    },
    registrarReal: () => {},
    lerEscolha: () => null,
    gravarEscolha: async () => {},
    lerGlobalSalvo: () => false,
    gravarGlobal: async () => {},
    capturaDisponivel: () => true,
    idioma: () => 'en',
  });
  await assert.rejects(
    conferirEn.captureChoose({id: 999}),
    /That window is no longer open\. Refresh the list and pick again\./,
  );
  /* PT segue o catálogo pt-BR fiel (o teste antigo já cobria o texto). */
  const conferirPt = criarMetodosConferir({
    invoke: async () => ({permission: false, windows: []}),
    registrarReal: () => {},
    lerEscolha: () => null,
    gravarEscolha: async () => {},
    lerGlobalSalvo: () => false,
    gravarGlobal: async () => {},
    capturaDisponivel: () => true,
    idioma: () => 'pt-BR',
  });
  await assert.rejects(
    conferirPt.captureChoose({id: 2}),
    /Autorize Gravação de Tela para a Summa/,
  );
});
