// @ts-check
/* Escritas do descritor nativo do chat lateral na mesma fila da conversa
   (`casca-real/fila-conversa.mjs`): ler-mudar-gravar do descritor é
   assíncrono no porte e síncrono na fiel (`conversations.cjs:281`). Cada
   operação do lateral que grava `conversations/opencode-<uuid>.json` entra
   na vez da conversa com a leitura dentro dela; a remoção também entra na
   fila para que uma gravação atrasada não recrie conversa apagada. */
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {criarLateral} from '../casca-real/sidechat-shim.mjs';
import {
  acrescentarMarcaTurno, atualizarConversaNativa, lerConversaNativa,
  recuperarConversaNativa, removerConversaNativa,
} from '../casca-real/loja-conversa.mjs';
import {escreverMetadadosTurno, lerLadoTurno} from '../casca-real/turno-sidecar.mjs';
import {tratarComandoLateral} from './ajuda-loja-lateral.mjs';

const volta = () => new Promise((resolver) => { setImmediate(resolver); });
const variasVoltas = async (n = 1) => { for (let i = 0; i < n; i += 1) await volta(); };
const T = (s) => 1700000000000 + s * 1000;
const MODELOS_HTTP = {data: [
  {id: 'm1', providerID: 'opencode', name: 'M1', capabilities: {input: ['text']}, variants: [{id: 'low'}], cost: [{input: 0, output: 0}], limit: {context: 200000}},
  {id: 'm2', providerID: 'opencode', name: 'M2', capabilities: {input: ['text']}, variants: [], cost: [{input: 0, output: 0}], limit: {context: 200000}},
]};

/** Loja em memória com I/O que demora uma volta do laço (como o IPC). */
class DiscoComLatencia {
  /** @param {{arquivos?: Record<string, string>, legado?: {mapping: Record<string, string>, descriptors: Record<string, any>}, caminhoPrincipal?: string, leituraCasada?: {nome: string, ocorrencia?: number, sinalizar: (valor: any) => void, liberar: Promise<void>}}} [opcoes] */
  constructor(opcoes = {}) {
    this.arquivos = new Map(Object.entries(opcoes.arquivos || {}));
    this.legado = opcoes.legado || {mapping: {}, descriptors: {}};
    this.caminhoPrincipal = opcoes.caminhoPrincipal || 'tutor/ses_local_1';
    this.leituraCasada = opcoes.leituraCasada || null;
    this.leiturasCasadas = 0;
    this.contadorUuid = 0;
    this.contadorSessao = 0;
    this.http = [];
    this.invoke = this.invoke.bind(this);
    this.tutorHttp = this.tutorHttp.bind(this);
  }

  montar() {
    this.lateral = criarLateral({
      invoke: this.invoke,
      tutorHttp: this.tutorHttp,
      garantirTutor: async () => {},
      tutorLigado: () => true,
      registrarReal: () => {},
      registrarChamada: () => {},
      stubNomeado: () => async () => ({}),
      dirCasca: () => '/tmp/casca-lateral-fila',
      sessaoPrincipal: () => ({id: 'ses_local_1', path: this.caminhoPrincipal, courseId: 'curso-b1'}),
      historicoPrincipal: async () => [],
      estudoAtual: () => ({title: '', xopp: ''}),
      estudoDesligado: () => true,
      nomeCurso: () => '',
      caminhosAutorizados: () => [],
      xoppPermitido: () => false,
      idioma: () => 'pt-BR',
      modeloPrincipal: () => 'opencode/m1',
      tradutorPrincipalOcupado: () => false,
      cartao: () => ({metodos: {cardList: async () => []}}),
      definirSessaoCartaoForcada: () => {},
      uuid: () => `00000000-0000-4000-8000-${String(++this.contadorUuid).padStart(12, '0')}`,
      lerLateralLegado: async () => this.legado,
    });
    return this.lateral;
  }

  async invoke(/** @type {string} */ comando, /** @type {any} */ args = {}) {
    await volta();
    if (comando === 'casca_conversa_ler' && this.leituraCasada && args.nome === this.leituraCasada.nome) {
      this.leiturasCasadas += 1;
      if (this.leiturasCasadas === (this.leituraCasada.ocorrencia || 1)) {
        const valor = this.arquivos.get(`conversations/${String(args.nome)}`) ?? null;
        this.leituraCasada.sinalizar(valor);
        await this.leituraCasada.liberar;
        return valor;
      }
    }
    if (comando === 'casca_conversa_ler') return this.arquivos.get(`conversations/${String(args.nome || '')}`) ?? null;
    if (comando === 'casca_conversa_gravar') {
      const nome = String(args.nome || '');
      if (!/^(opencode|claude)-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.json(?:\.turn)?$/.test(nome)) {
        throw Error(`casca_conversa_gravar: recebido nome ${JSON.stringify(nome)}`);
      }
      this.arquivos.set(`conversations/${nome}`, String(args.texto ?? ''));
      return `/tmp/casca-lateral-fila/conversations/${nome}`;
    }
    if (comando === 'casca_conversa_turno_remover') {
      return this.arquivos.delete(`conversations/${String(args.nome || '')}.turn`);
    }
    if (comando === 'casca_conversa_anexo_gravar') {
      const rel = `conversations/attachments/${String(args.nome || '').slice(0, -'.json'.length)}/${String(args.anexo || '')}`;
      if (!this.arquivos.has(rel)) this.arquivos.set(rel, Buffer.from(String(args.base64 || ''), 'base64').toString('base64'));
      return `/tmp/casca-lateral-fila/${rel}`;
    }
    if (comando === 'casca_conversa_remover') {
      const nome = String(args.nome || '');
      const casa = /^(opencode|claude)-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.json$/.exec(nome);
      if (!casa) throw Error(`casca_conversa_remover: recebido nome ${JSON.stringify(nome)}`);
      const prefixo = `conversations/attachments/${casa[1]}-${casa[2]}/`;
      let attachments = false;
      for (const chave of [...this.arquivos.keys()]) {
        if (chave.startsWith(prefixo)) { this.arquivos.delete(chave); attachments = true; }
      }
      const descriptor = this.arquivos.delete(`conversations/${nome}`);
      this.arquivos.delete(`conversations/${nome}.turn`);
      return {descriptor, attachments};
    }
    if (comando === 'casca_legado_ler_base64') {
      const texto = this.arquivos.get(String(args.relativo || ''));
      return texto === undefined ? null : Buffer.from(texto, 'utf8').toString('base64');
    }
    if (comando === 'casca_tutor_pasta_conversa') return `/tmp/casca-lateral-fila/runtime/opencode-workspaces/${String(args.id || '')}`;
    if (comando === 'casca_mesa_mcp_registrar') return {status: 200, connected: true};
    if (comando.startsWith('casca_lateral_')) return tratarComandoLateral(comando, args, {mapa: this.arquivos, base: '/tmp/casca-lateral-fila'});
    if (comando === 'casca_legado_listar') return [];
    if (comando === 'casca_legado_ler') return null;
    return null;
  }

  async tutorHttp(/** @type {string} */ metodo, /** @type {string} */ rota, /** @type {any} */ corpo) {
    await volta();
    this.http.push({metodo, rota, corpo});
    if (metodo === 'POST' && rota === '/api/session') {
      const id = typeof corpo?.id === 'string' && corpo.id ? corpo.id : `ses_lado_${++this.contadorSessao}`;
      return {status: 200, payload: {data: {id}}};
    }
    if (metodo === 'GET' && rota === '/api/model') return {status: 200, payload: MODELOS_HTTP};
    if (metodo === 'GET' && rota === '/api/model/default') return {status: 200, payload: {data: {id: 'm1', providerID: 'opencode'}}};
    if (metodo === 'GET' && (rota.startsWith('/api/integration') || rota.startsWith('/api/command'))) return {status: 200, payload: {data: []}};
    if (metodo === 'GET' && rota.startsWith('/api/mcp')) return {status: 200, payload: {data: [{name: 'mesa', status: 'connected'}]}};
    if (metodo === 'PUT' && rota.includes('/instructions/entries/')) return {status: 204, payload: null};
    const casa = /^\/api\/session\/([^/]+)(\/.*)?$/.exec(rota.split('?')[0]);
    if (casa) {
      const id = decodeURIComponent(casa[1]);
      const cauda = casa[2] || '';
      if (metodo === 'GET' && cauda === '') return {status: 200, payload: {data: {id}}};
      if (metodo === 'GET' && cauda === '/message') return {status: 200, payload: {data: []}};
      if (metodo === 'POST' && cauda === '/prompt') return {status: 200, payload: {data: {type: 'user', id: corpo?.id || 'msg_lado'}}};
      if (metodo === 'POST' && cauda === '/model') return {status: 204, payload: null};
      if (metodo === 'POST' && cauda.startsWith('/interrupt')) return {status: 200, payload: {data: {interrupted: false}}};
      return {status: 404, payload: null};
    }
    return {status: 404, payload: null};
  }
}

/** Abre o lateral (e opcionalmente aquece para gravar o `ses_`). */
async function abrirLateral(disco, {aquecer = true} = {}) {
  const lateral = disco.montar();
  const aberto = await lateral.metodos.sidechatOpen({refs: []});
  const id = String(aberto.id);
  if (aquecer) assert.deepEqual(await lateral.metodos.sidechatWarm({id}), {warmed: true});
  const lado = JSON.parse(disco.arquivos.get(`sidechats/${id}.json`) || '{}');
  const nome = path.basename(String(lado.claude || ''));
  return {lateral, id, nome};
}

const lerNativo = (disco, nome) => JSON.parse(disco.arquivos.get(`conversations/${nome}`) || '{}');

test('lateral: troca de modelo e gravação do turno na mesma conversa não se perdem', async () => {
  const disco = new DiscoComLatencia();
  const {lateral, id, nome} = await abrirLateral(disco);
  const mensagens = [{role: 'assistant', content: [{type: 'text', text: 'resposta do turno'}]}];
  await Promise.all([
    lateral.metodos.sidechatSetModel({id, model: {provider: 'opencode', id: 'm2'}}),
    atualizarConversaNativa(disco.invoke, nome, {messages: mensagens, preview: 'resposta do turno'}),
  ]);
  const nativo = lerNativo(disco, nome);
  assert.equal(nativo.model, 'opencode/m2', 'modelo trocado pelo lateral fica');
  assert.deepEqual(nativo.messages, mensagens, 'mensagens gravadas pelo turno ficam');
  assert.equal(nativo.preview, 'resposta do turno', 'prévia gravada pelo turno fica');
});

test('lateral: troca de modelo e recuperação da entrega na mesma conversa não se perdem', async () => {
  const disco = new DiscoComLatencia();
  const {lateral, id, nome} = await abrirLateral(disco);
  const pendente = {role: 'user', content: [{type: 'text', text: 'pergunta antes da queda'}], uuid: 'u-pend', serverId: 'msg_pend'};
  await escreverMetadadosTurno(disco.invoke, nome, {
    delivery: {id: 'd-pend', status: 'accepted'},
    nativeEstablished: true,
    pendingMessages: [pendente],
  });
  await Promise.all([
    lateral.metodos.sidechatSetModel({id, model: {provider: 'opencode', id: 'm2'}}),
    recuperarConversaNativa(disco.invoke, nome),
  ]);
  const lido = await lerConversaNativa(disco.invoke, nome);
  assert.equal(lido?.model, 'opencode/m2', 'modelo trocado pelo lateral fica');
  assert.equal(lido?.delivery?.status, 'uncertain', 'a entrega em voo vira incerta, não volta a accepted');
  assert.deepEqual(lido?.messages, [pendente], 'a fala pendente do .turn foi dobrada no descritor');
  assert.equal(disco.arquivos.has(`conversations/${nome}.turn`), false, 'a recuperação limpa o sidecar');
});

test('lateral: aquecimento grava o ses_ sem apagar gravação concorrente do descritor', async () => {
  const marcas = [{turnKey: 't1', text: 'recusado', state: 'fallback', at: T(1)}];
  /** @type {(valor: any) => void} */
  let sinalizar = () => {};
  /** @type {() => void} */
  let liberar = () => {};
  const leituraIniciada = new Promise((resolver) => { sinalizar = resolver; });
  const leituraLiberada = new Promise((resolver) => { liberar = resolver; });
  const disco = new DiscoComLatencia();
  const {lateral, id, nome} = await abrirLateral(disco, {aquecer: false});
  disco.leituraCasada = {nome, ocorrencia: 2, sinalizar, liberar: leituraLiberada};
  const aquecimento = lateral.metodos.sidechatWarm({id});
  await leituraIniciada;
  const atualizacao = atualizarConversaNativa(disco.invoke, nome, {preview: 'prévia da conversa', turnMarks: marcas});
  await variasVoltas(4);
  liberar();
  await Promise.all([aquecimento, atualizacao]);
  const nativo = lerNativo(disco, nome);
  assert.match(String(nativo.nativeSessionId), /^ses_lado_\d+$/, 'o ses_ do aquecimento fica no descritor');
  assert.equal(nativo.preview, 'prévia da conversa', 'a gravação concorrente não é apagada');
  assert.deepEqual(nativo.turnMarks, marcas, 'as marcas de turno não são apagadas');
});

test('lateral: troca de modelo preserva o sidecar .turn pendente, como updateNativeConversation', async () => {
  const disco = new DiscoComLatencia();
  const {lateral, id, nome} = await abrirLateral(disco);
  const pendente = {role: 'user', content: [{type: 'text', text: 'fala ainda pendente'}], uuid: 'u-1', serverId: 'msg_1'};
  await escreverMetadadosTurno(disco.invoke, nome, {
    delivery: {id: 'd-lado', status: 'accepted'},
    nativeEstablished: true,
    nativeTurns: [{user: 'u-1', messageId: 'msg_1'}],
    pendingMessages: [pendente],
  });
  const trocado = await lateral.metodos.sidechatSetModel({id, model: {provider: 'opencode', id: 'm2'}});
  assert.equal(trocado.model, 'opencode/m2');
  assert.deepEqual(await lerLadoTurno(disco.invoke, nome), {pendingMessages: [pendente]}, 'o .turn guarda só a fala pendente');
  const lido = await lerConversaNativa(disco.invoke, nome);
  assert.equal(lido?.model, 'opencode/m2');
  assert.deepEqual(lido?.delivery, {id: 'd-lado', status: 'accepted'}, 'o metadado do turno foi dobrado no descritor');
  assert.deepEqual(lido?.nativeTurns, [{user: 'u-1', messageId: 'msg_1'}]);
});

test('lateral: gravação atrasada da troca de modelo não recria conversa apagada', async () => {
  const disco = new DiscoComLatencia();
  const {lateral, id, nome} = await abrirLateral(disco);
  await Promise.all([
    lateral.metodos.sidechatSetModel({id, model: {provider: 'opencode', id: 'm2'}}),
    removerConversaNativa(disco.invoke, nome),
  ]);
  assert.equal(disco.arquivos.has(`conversations/${nome}`), false, 'a conversa apagada continua apagada');
  assert.equal(disco.arquivos.has(`conversations/${nome}.turn`), false, 'o sidecar .turn também fica apagado');
});

test('conversa: remoção na fila vence gravação atrasada de atualização e recuperação', async () => {
  for (const operacao of ['atualizar', 'recuperar']) {
    const id = '11111111-1111-4111-8111-111111111111';
    const nome = `opencode-${id}.json`;
    const descritor = {
      schemaVersion: 1, engine: 'opencode', id, nativeSessionId: 'ses_existente',
      nativeEstablished: true, courseId: 'curso-b1', started: T(1), preview: 'prévia',
      delivery: {id: 'd1', status: 'accepted'},
    };
    /** @type {(valor: any) => void} */
    let sinalizar = () => {};
    /** @type {() => void} */
    let liberar = () => {};
    const leituraIniciada = new Promise((resolver) => { sinalizar = resolver; });
    const leituraLiberada = new Promise((resolver) => { liberar = resolver; });
    const disco = new DiscoComLatencia({
      arquivos: {[`conversations/${nome}`]: JSON.stringify(descritor)},
      leituraCasada: {nome, sinalizar, liberar: leituraLiberada},
    });
    const pendente = operacao === 'atualizar'
      ? atualizarConversaNativa(disco.invoke, nome, {preview: 'atualizada durante a remoção'})
      : recuperarConversaNativa(disco.invoke, nome);
    await leituraIniciada;
    const remocao = removerConversaNativa(disco.invoke, nome);
    await variasVoltas(4);
    liberar();
    await Promise.all([pendente, remocao]);
    assert.equal(disco.arquivos.has(`conversations/${nome}`), false,
      `${operacao}: a gravação atrasada não recria a conversa apagada`);
    assert.equal(disco.arquivos.has(`conversations/${nome}.turn`), false,
      `${operacao}: o sidecar .turn não fica órfão`);
  }
});

/* ---- lateral legado: adoção (linhas 601/620 da base) e migração (475) ---- */

const U_MAIN = '22222222-2222-4222-8222-222222222222';
const U_SL = '55555555-5555-4555-8555-555555555555';
const U_ANTIGO = '88888888-8888-4888-8888-888888888888';
const SC_SL = `sc-${U_SL}`;
const SC_ANTIGO = 'sc-77777777-7777-4777-8777-777777777777';
const TOKEN_MAIN = `legado:conversations/opencode-${U_MAIN}.json`;

function legadoSl({nativePath} = {}) {
  const descritor = {
    schemaVersion: 1, id: SC_SL, engine: 'opencode', courseId: 'curso-b1', mainSession: TOKEN_MAIN,
    createdAt: T(2), updatedAt: T(3), draft: '', delivery: null,
    messages: [{role: 'user', content: [{type: 'text', text: 'fala legada'}]}],
    context: {mainSession: TOKEN_MAIN, refs: [], study: {title: '', xopp: ''}, at: T(2), digest: '[Contexto do chat lateral]\ndigest', key: 'chave-1'},
    contextDeliveredKey: '',
    legado: true,
    retomadaLegada: {
      nativeSessionId: 'ses_lateral_legado', model: 'opencode/m1', token: `legado:conversations/opencode-${U_SL}.json`,
      nativeId: U_SL, nativeEstablished: true, started: T(2), preview: '',
    },
  };
  if (nativePath !== undefined) descritor.nativePath = nativePath;
  return {
    mapping: {[TOKEN_MAIN]: SC_SL},
    descriptors: {[SC_SL]: descritor},
  };
}

function nativoExistente() {
  return {
    schemaVersion: 1, engine: 'opencode', id: U_SL, nativeSessionId: 'ses_lateral_legado',
    nativeEstablished: true, courseId: 'curso-b1', started: T(2), preview: 'conversa viva',
    model: 'opencode/m1',
    messages: [{role: 'user', content: [{type: 'text', text: 'fala viva'}]}],
  };
}

test('lateral legado: adoção lê a cópia existente na vez e não sobrescreve atualização concorrente', async () => {
  const nome = `opencode-${U_SL}.json`;
  /** @type {(valor: any) => void} */
  let sinalizar = () => {};
  /** @type {() => void} */
  let liberar = () => {};
  const leituraIniciada = new Promise((resolver) => { sinalizar = resolver; });
  const leituraLiberada = new Promise((resolver) => { liberar = resolver; });
  const disco = new DiscoComLatencia({
    arquivos: {[`conversations/${nome}`]: JSON.stringify(nativoExistente())},
    legado: legadoSl({nativePath: '/pasta-antiga/opencode-outro.json'}),
    caminhoPrincipal: TOKEN_MAIN,
    leituraCasada: {nome, sinalizar, liberar: leituraLiberada},
  });
  const lateral = disco.montar();
  const adocao = lateral.metodos.sidechatOpen({});
  await leituraIniciada;
  const atualizacao = atualizarConversaNativa(disco.invoke, nome, {preview: 'atualizada durante a adoção'});
  await variasVoltas(4);
  liberar();
  await Promise.all([adocao, atualizacao]);
  const nativo = lerNativo(disco, nome);
  assert.equal(nativo.preview, 'atualizada durante a adoção', 'a atualização concorrente não se perde na cópia da adoção');
  assert.ok(nativo.messages?.some((/** @type {any} */ m) => m.content?.[0]?.text === 'fala viva'), 'o conteúdo lido na vez fica');
});

test('lateral legado: adoção não recria a conversa apagada durante a cópia', async () => {
  const nome = `opencode-${U_SL}.json`;
  /** @type {(valor: any) => void} */
  let sinalizar = () => {};
  /** @type {() => void} */
  let liberar = () => {};
  const leituraIniciada = new Promise((resolver) => { sinalizar = resolver; });
  const leituraLiberada = new Promise((resolver) => { liberar = resolver; });
  const disco = new DiscoComLatencia({
    arquivos: {[`conversations/${nome}`]: JSON.stringify(nativoExistente())},
    legado: legadoSl({nativePath: '/pasta-antiga/opencode-outro.json'}),
    caminhoPrincipal: TOKEN_MAIN,
    leituraCasada: {nome, sinalizar, liberar: leituraLiberada},
  });
  const lateral = disco.montar();
  const adocao = lateral.metodos.sidechatOpen({});
  await leituraIniciada;
  const remocao = removerConversaNativa(disco.invoke, nome);
  await variasVoltas(4);
  liberar();
  await Promise.all([adocao, remocao]);
  assert.equal(disco.arquivos.has(`conversations/${nome}`), false, 'a cópia atrasada da adoção não recria a conversa apagada');
});

test('lateral legado: adoção nova em duas aberturas concorrentes termina com um descritor válido', async () => {
  const nome = `opencode-${U_SL}.json`;
  /** @type {(valor: any) => void} */
  let sinalizar = () => {};
  /** @type {() => void} */
  let liberar = () => {};
  const leituraIniciada = new Promise((resolver) => { sinalizar = resolver; });
  const leituraLiberada = new Promise((resolver) => { liberar = resolver; });
  const disco = new DiscoComLatencia({
    legado: legadoSl(),
    caminhoPrincipal: TOKEN_MAIN,
    leituraCasada: {nome, sinalizar, liberar: leituraLiberada},
  });
  const a = disco.montar();
  const b = disco.montar();
  const abertaA = a.metodos.sidechatOpen({});
  await leituraIniciada;
  const abertaB = b.metodos.sidechatOpen({});
  await variasVoltas(4);
  liberar();
  const [cargaA, cargaB] = await Promise.all([abertaA, abertaB]);
  assert.equal(cargaA.id, SC_SL);
  assert.equal(cargaB.id, SC_SL);
  const nativo = lerNativo(disco, nome);
  assert.equal(nativo.id, U_SL);
  assert.equal(nativo.nativeSessionId, 'ses_lateral_legado');
  assert.deepEqual(nativo.messages.map((/** @type {any} */ m) => m.content[0].text), ['fala legada']);
});

test('lateral do porte antigo: migração não sobrescreve conversa nativa existente já atualizada', async () => {
  const ladoAntigo = {
    schemaVersion: 1, id: SC_ANTIGO, engine: 'opencode', courseId: 'curso-b1',
    mainSession: 'tutor/ses_local_1', createdAt: T(3), updatedAt: T(3), draft: '', delivery: null,
    messages: [{role: 'user', content: [{type: 'text', text: 'fala antiga do lateral'}]}],
    context: {mainSession: 'tutor/ses_local_1', refs: [], study: {title: '', xopp: ''}, at: T(3), digest: '[Contexto do chat lateral]\nd', key: 'k'},
    contextDeliveredKey: '', serverId: 'ses_side_antigo', nativeId: U_ANTIGO, nativeSessionId: 'ses_side_antigo', model: 'opencode/modelo-antigo',
  };
  const nome = `opencode-${U_ANTIGO}.json`;
  const vivo = {
    schemaVersion: 1, engine: 'opencode', id: U_ANTIGO, nativeSessionId: 'ses_side_antigo',
    nativeEstablished: true, courseId: 'curso-b1', started: T(3), preview: 'prévia atualizada',
    messages: [{role: 'user', content: [{type: 'text', text: 'fala viva atualizada'}]}],
  };
  const disco = new DiscoComLatencia({
    arquivos: {
      [`conversations/${nome}`]: JSON.stringify(vivo),
      'sidechats.json': JSON.stringify({mapping: {'tutor/ses_local_1': SC_ANTIGO}, descriptors: {[SC_ANTIGO]: ladoAntigo}, counter: 1}),
    },
  });
  const lateral = disco.montar();
  const lido = await lateral.metodos.sidechatRead({id: SC_ANTIGO});
  assert.equal(lido.id, SC_ANTIGO);
  const nativo = lerNativo(disco, nome);
  assert.equal(nativo.preview, 'prévia atualizada', 'a migração preserva a conversa nativa que já estava no disco');
  assert.equal(nativo.messages?.[0]?.content?.[0]?.text, 'fala viva atualizada', 'as mensagens existentes não são trocadas pelas antigas');
  assert.equal(disco.arquivos.has('sidechats.json'), false, 'a loja antiga é removida depois de migrar');
});

test('lateral novo: duas aberturas concorrentes gravam cada uma o seu descritor nativo na fila da conversa', async () => {
  const disco = new DiscoComLatencia();
  const lateral = disco.montar();
  const [a, b] = await Promise.all([
    lateral.metodos.sidechatOpen({fresh: true, refs: []}),
    lateral.metodos.sidechatOpen({fresh: true, refs: []}),
  ]);
  assert.notEqual(a.id, b.id);
  const ladoA = JSON.parse(disco.arquivos.get(`sidechats/${a.id}.json`) || '{}');
  const ladoB = JSON.parse(disco.arquivos.get(`sidechats/${b.id}.json`) || '{}');
  const nomeA = path.basename(String(ladoA.claude || ''));
  const nomeB = path.basename(String(ladoB.claude || ''));
  assert.notEqual(nomeA, nomeB);
  assert.equal(lerNativo(disco, nomeA).id, nomeA.slice('opencode-'.length, -'.json'.length));
  assert.equal(lerNativo(disco, nomeB).id, nomeB.slice('opencode-'.length, -'.json'.length));
});

test('lateral não trava: operações concorrentes na mesma conversa terminam e preservam os campos', async () => {
  const disco = new DiscoComLatencia();
  const {lateral, id, nome} = await abrirLateral(disco);
  const trabalho = Promise.all([
    lateral.metodos.sidechatSetModel({id, model: {provider: 'opencode', id: 'm2'}}),
    atualizarConversaNativa(disco.invoke, nome, {preview: 'prévia concorrente'}),
    acrescentarMarcaTurno(disco.invoke, nome, {turnKey: 't1', text: 'marca', state: 'fallback', at: T(1)}),
    recuperarConversaNativa(disco.invoke, nome),
  ]);
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let relogio;
  const limite = new Promise((_, rejeitar) => {
    relogio = setTimeout(() => rejeitar(Error(`lateral travou na fila da conversa (${nome})`)), 3000);
  });
  await Promise.race([trabalho, limite]);
  clearTimeout(relogio);
  const nativo = lerNativo(disco, nome);
  assert.equal(nativo.model, 'opencode/m2');
  assert.equal(nativo.preview, 'prévia concorrente');
  assert.equal(nativo.turnMarks?.[0]?.turnKey, 't1');
});
