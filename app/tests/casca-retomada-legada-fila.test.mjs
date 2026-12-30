// @ts-check
/* Adoção da conversa legada opencode na mesma fila da conversa
   (`casca-real/fila-conversa.mjs`): ler o descritor vivo, decidir e gravar
   precisa ser uma vez só; fora da fila, duas aberturas da mesma conversa
   antiga se sobrescrevem, e uma abertura simultânea a uma gravação na fila
   decide pelo retrato velho (carimbando transcript de conversa já
   estabelecida). A adoção fala pelo shim real (`window.desk.openSession`)
   sobre um I/O em memória que demora uma volta do laço, como o IPC. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {atualizarConversaNativa, removerConversaNativa} from '../casca-real/loja-conversa.mjs';

const volta = () => new Promise((resolver) => { setImmediate(resolver); });
const variasVoltas = async (n = 1) => { for (let i = 0; i < n; i += 1) await volta(); };
const T = (s) => 1700000000000 + s * 1000;
const DIR = '/tmp/casca-retomada-legada-fila';
const CURSO = 'curso-b1';
const U_BASE = 'b0000000-0000-4000-8000-000000000001';
const CAMINHO_BASE = `${DIR}/conversations/opencode-${U_BASE}.json`;

const U1 = '10000000-0000-4000-8000-000000000001';
const U2 = '10000000-0000-4000-8000-000000000002';
const U3 = '10000000-0000-4000-8000-000000000003';
const U4 = '10000000-0000-4000-8000-000000000004';

/** @param {{id: string, preview: string, text: string, nativeSessionId?: string | null, nativeEstablished?: boolean, started?: number}} o */
function descritorLegado({id, preview, text, nativeSessionId = null, nativeEstablished = false, started = T(2)}) {
  return {
    schemaVersion: 1, engine: 'opencode', id, nativeSessionId,
    nativeEstablished, courseId: CURSO, started, preview,
    messages: [{role: 'user', content: [{type: 'text', text}]}],
  };
}

/** Estado do porte com uma sessão própria base (`ses_local_1`), para o boot não criar outra. */
let estadoVirtualTexto = JSON.stringify({
  courseId: CURSO, activeCourseId: CURSO, session: CAMINHO_BASE,
  courseStates: {[CURSO]: {session: CAMINHO_BASE, sessions: [{path: CAMINHO_BASE, started: T(1), preview: 'Base'}]}},
});
/** @type {Map<string, string>} arquivos de `estudo/` */
const estudoVirtual = new Map();
/** @type {Map<string, string>} arquivo legado relativo → texto */
const legadoVirtual = new Map();
/** @type {Map<string, string>} `conversations/<nome>` vivos → texto */
const conversasVirtual = new Map([
  [`opencode-${U_BASE}.json`, JSON.stringify({
    schemaVersion: 1, engine: 'opencode', id: U_BASE, nativeSessionId: 'ses_local_1',
    nativeEstablished: true, courseId: CURSO, started: T(1), preview: 'Base', messages: [],
  })],
]);

/** @param {string} comando @param {Record<string, any>} args */
function executar(comando, args) {
  if (comando === 'casca_config') {
    return {
      dir: DIR, estadoJson: estadoVirtualTexto, pdf: null, medir: false,
      tutorFake: false, tutorReal: false, tutorBinario: '', tutorVersaoAntiga: '',
      capturarDisponivel: false, platform: 'macos',
    };
  }
  if (comando === 'casca_gravar_estado') { estadoVirtualTexto = String(args.estadoJson || '{}'); return undefined; }
  if (comando === 'casca_conversa_ler') return conversasVirtual.get(String(args.nome || '')) ?? null;
  if (comando === 'casca_conversa_gravar') {
    const nome = String(args.nome || '');
    conversasVirtual.set(nome, String(args.texto || ''));
    return `${DIR}/conversations/${nome}`;
  }
  if (comando === 'casca_conversa_remover') {
    const nome = String(args.nome || '');
    if (!/^(opencode|claude)-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.json$/.test(nome)) {
      throw Error(`casca_conversa_remover: recebido nome ${JSON.stringify(nome)}`);
    }
    const descriptor = conversasVirtual.delete(nome);
    conversasVirtual.delete(`${nome}.turn`);
    return {descriptor, attachments: false};
  }
  if (comando === 'casca_conversa_turno_ler') return null;
  if (comando === 'casca_conversa_turno_remover') {
    return conversasVirtual.delete(`${String(args.nome || '')}.turn`);
  }
  if (comando === 'casca_legado_listar') {
    const pasta = String(args.pasta || '');
    return [...legadoVirtual.keys()].filter((rel) => rel.startsWith(`${pasta}/`)).sort();
  }
  if (comando === 'casca_legado_ler') return legadoVirtual.get(String(args.relativo || '')) ?? null;
  if (comando === 'casca_legado_ler_base64') {
    const texto = legadoVirtual.get(String(args.relativo || ''));
    return texto === undefined ? null : Buffer.from(texto, 'utf8').toString('base64');
  }
  if (comando === 'casca_config_ler') {
    return {
      existe: true, vault_existe: false,
      config: {
        vaultPath: '', runtimePath: '', piPath: '', claudePath: '', xournalPath: '', opencodePath: '',
        courses: [{id: CURSO, name: 'Curso B1', path: '/tmp/curso-b1'}],
        hiddenCourses: [], desk: {panels: {}},
      },
    };
  }
  if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
  if (comando === 'casca_estudo_ler') return estudoVirtual.get(String(args.nome || '')) ?? null;
  if (comando === 'casca_estudo_gravar') { estudoVirtual.set(String(args.nome || ''), String(args.texto || '')); return undefined; }
  if (comando === 'casca_tutor_pasta_conversa') return `${DIR}/runtime/opencode-workspaces/${String(args.id || '')}`;
  return undefined;
}

/** @type {null | ((comando: string, args: Record<string, any>, prosseguir: () => any) => Promise<any> | any)} */
let interceptar = null;

globalThis.window = globalThis;
Object.defineProperty(globalThis, 'navigator', {value: {language: 'pt-BR', languages: ['pt-BR']}, configurable: true});
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
globalThis.__TAURI__ = {event: {listen: async () => () => {}}};
globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {Record<string, any>} */ args = {}) => {
    await volta();
    if (interceptar) return await interceptar(comando, args || {}, () => executar(comando, args || {}));
    return executar(comando, args || {});
  },
};

await import('../casca-real/shim-boot.mjs');
const desk = globalThis.window.desk;
await desk.init();

const invocar = (/** @type {string} */ comando, /** @type {Record<string, any>} */ args = {}) =>
  globalThis.__TAURI_INTERNALS__.invoke(comando, args);

test('duas aberturas ao mesmo tempo da mesma conversa antiga não se sobrescrevem', async () => {
  const token = `legado:conversations/opencode-${U1}.json`;
  const nome = `opencode-${U1}.json`;
  const caminho = `${DIR}/conversations/${nome}`;
  legadoVirtual.set(`conversations/${nome}`, JSON.stringify(descritorLegado({
    id: U1, preview: 'Conversa antiga 1', text: 'fala antiga 1',
  })));
  /** @type {() => void} */
  let sinalizar = () => {};
  /** @type {() => void} */
  let liberar = () => {};
  const leituraIniciada = new Promise((resolver) => { sinalizar = resolver; });
  const leituraLiberada = new Promise((resolver) => { liberar = resolver; });
  let primeiras = 0;
  interceptar = async (comando, args, prosseguir) => {
    if (comando === 'casca_conversa_ler' && args.nome === nome && primeiras === 0) {
      primeiras += 1;
      const valor = prosseguir();
      sinalizar();
      await leituraLiberada;
      return valor;
    }
    return prosseguir();
  };
  const abertaA = desk.openSession(token);
  await leituraIniciada;
  /* A 1.5.3 só admite uma navegação por vez (`withHostNav`,
     desk-guards-host.cjs:46-52): a segunda abertura concorrente recebe
     `err.busy.switch` em vez de entrar na adoção. A fila da conversa continua
     provada pela gravação concorrente e pela reabertura idempotente. */
  await assert.rejects(desk.openSession(token), (erro) => {
    assert.equal(erro.code, 'BUSY');
    assert.match(String(erro.message), /Aguarde a troca de sessão terminar/);
    return true;
  });
  await variasVoltas(150);
  const escrita = atualizarConversaNativa(invocar, nome, {preview: 'prévia da gravação concorrente'});
  await variasVoltas(150);
  liberar();
  const cargaA = await abertaA;
  await escrita;
  interceptar = null;
  const cargaB = await desk.openSession(token);
  assert.equal(cargaA.session, caminho);
  assert.equal(cargaB.session, caminho);
  const nativo = JSON.parse(conversasVirtual.get(nome) || '{}');
  assert.equal(nativo.nativeSessionId, null, 'sem ses_ no legado e tutor desligado, o descritor fica com nativeSessionId null');
  assert.equal(nativo.preview, 'prévia da gravação concorrente', 'a gravação concorrente não se perde na cópia atrasada');
  assert.deepEqual(nativo.messages, [{role: 'user', content: [{type: 'text', text: 'fala antiga 1'}]}]);
});

test('abertura ao mesmo tempo que uma gravação na fila decide sobre o descritor da vez', async () => {
  const nome = `opencode-${U2}.json`;
  const caminho = `${DIR}/conversations/${nome}`;
  const texto = JSON.stringify(descritorLegado({
    id: U2, preview: 'Conversa antiga 2', text: 'fala antiga 2',
    nativeSessionId: 'ses_legado_2', nativeEstablished: false,
  }));
  legadoVirtual.set(`conversations/${nome}`, texto);
  conversasVirtual.set(nome, texto);
  let gravacoes = 0;
  interceptar = async (comando, args, prosseguir) => {
    if (comando === 'casca_conversa_gravar' && args.nome === nome && gravacoes === 0) {
      gravacoes += 1;
      await variasVoltas(150);
      return prosseguir();
    }
    return prosseguir();
  };
  const gravacao = atualizarConversaNativa(invocar, nome, {nativeEstablished: true, preview: 'gravação na fila'});
  const aberta = desk.openSession(`legado:conversations/${nome}`);
  const [carga] = await Promise.all([aberta, gravacao]);
  interceptar = null;
  assert.equal(carga.session, caminho);
  const nativo = JSON.parse(conversasVirtual.get(nome) || '{}');
  assert.equal(nativo.nativeSessionId, 'ses_legado_2');
  assert.equal(nativo.nativeEstablished, true, 'a gravação na fila vale');
  assert.equal(nativo.preview, 'gravação na fila', 'a prévia gravada na fila não se perde');
  assert.equal(Object.hasOwn(nativo, 'importedTranscript'), false,
    'não carimba transcript de quem já está estabelecida na vez');
  assert.equal(Object.hasOwn(nativo, 'importedPrefixLength'), false);
});

test('abertura de conversa antiga não trava ao cunhar ses_local e carimbar transcript', async () => {
  const nome = `opencode-${U3}.json`;
  const caminho = `${DIR}/conversations/${nome}`;
  legadoVirtual.set(`conversations/${nome}`, JSON.stringify(descritorLegado({
    id: U3, preview: 'Conversa antiga 3', text: 'pergunta três',
    nativeSessionId: null, nativeEstablished: false,
  })));
  const aberta = desk.openSession(`legado:conversations/${nome}`);
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let relogio;
  const limite = new Promise((_, rejeitar) => {
    relogio = setTimeout(() => rejeitar(Error(`abertura travou na fila (${nome})`)), 3000);
  });
  const carga = await Promise.race([aberta, limite]);
  clearTimeout(relogio);
  assert.equal(carga.session, caminho);
  const nativo = JSON.parse(conversasVirtual.get(nome) || '{}');
  assert.equal(nativo.nativeSessionId, null,
    'sem ses_ no legado e tutor desligado, a adoção não inventa ses_local_N');
  assert.equal(nativo.importedTranscript, 'user: pergunta três');
  assert.equal(nativo.importedPrefixLength, 1);
  assert.deepEqual(nativo.messages, [{role: 'user', content: [{type: 'text', text: 'pergunta três'}]}]);
});

test('apagar a conversa durante a adoção principal legada não a recria', async () => {
  const nome = `opencode-${U4}.json`;
  legadoVirtual.set(`conversations/${nome}`, JSON.stringify(descritorLegado({
    id: U4, preview: 'Conversa antiga 4', text: 'fala antiga 4',
    nativeSessionId: 'ses_legado_4', nativeEstablished: false,
  })));
  /** @type {() => void} */
  let sinalizar = () => {};
  /** @type {() => void} */
  let liberar = () => {};
  const leituraIniciada = new Promise((resolver) => { sinalizar = resolver; });
  const leituraLiberada = new Promise((resolver) => { liberar = resolver; });
  let primeiras = 0;
  interceptar = async (comando, args, prosseguir) => {
    if (comando === 'casca_conversa_ler' && args.nome === nome && primeiras === 0) {
      primeiras += 1;
      const valor = prosseguir();
      sinalizar();
      await leituraLiberada;
      return valor;
    }
    return prosseguir();
  };
  const aberta = desk.openSession(`legado:conversations/${nome}`);
  await leituraIniciada;
  const remocao = removerConversaNativa(invocar, nome);
  await variasVoltas(150);
  liberar();
  await Promise.all([aberta, remocao]);
  interceptar = null;
  assert.equal(conversasVirtual.has(nome), false, 'a conversa apagada durante a adoção não é recriada');
  assert.equal(conversasVirtual.has(`${nome}.turn`), false, 'o sidecar .turn não fica órfão');
});
