// @ts-check
/* Erros finais do chat lateral como a 1.5.3:
   - `err.sidechat.recordMissing` no mesmo ponto da fiel (`ensureChannel`,
     `sidechat-manager.cjs:278-282`; `sidechat-engine.cjs:90-91`): o registro
     persistido do lateral sumiu antes de subir o canal; prompt devolve
     `{sent:false, retryable:true}` e `sidechatSetModel` rejeita, sem POST
     `/api/session`;
   - `err.sidechat.busy` do backup pelo catálogo (`main.cjs:270`), coberto em
     `casca-b11-r3-backup.test.mjs`;
   - prova comportamental das chaves convertidas: `interrupted`
     (`sidechat-manager.cjs:295,543,632,646`), `pending` (`:555-556`),
     `copyFail` (`:415-416`), `createFail` (`:453`), `mainChanged` (`:488`),
     `engineChanged` (`:151`), `noDialog` (`:716-717`) e
     `err.dialog.notAccepted` (`:718-719`). */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {criarLateral} from '../casca-real/sidechat-shim.mjs';
import {createI18n, parseMessage} from '../casca-real/src/i18n.mjs';

const MODELOS = [
  {id: 'gpt-6.2-astra', providerID: 'openai', name: 'GPT 6.2 Astra', capabilities: {input: ['text']}, variants: [], cost: [{input: 1, output: 1}], limit: {context: 200000}},
  {id: 'grok-4.7', providerID: 'xai', name: 'Grok 4.7', capabilities: {input: ['text']}, variants: [], cost: [{input: 1, output: 1}], limit: {context: 200000}},
  {id: 'deepseek-v4.1-flash-free', providerID: 'opencode', name: 'DeepSeek', capabilities: {input: ['text']}, variants: [], cost: [{input: 0, output: 0}], limit: {context: 200000}},
];

const catalogo = (/** @type {string} */ idioma) => JSON.parse(
  fs.readFileSync(new URL(`../casca-real/src/locales/${idioma}.json`, import.meta.url), 'utf8'),
);
const i18n = createI18n({catalogs: {'pt-BR': catalogo('pt-BR'), en: catalogo('en')}});
const texto = (/** @type {'pt-BR' | 'en'} */ idioma, /** @type {string} */ mensagem) => {
  i18n.setLanguage(idioma);
  return i18n.text(mensagem);
};
const chaveDoErro = (/** @type {string} */ mensagem) => parseMessage(mensagem);

/**
 * O lateral direto sobre o `tutorHttp` roteirizado em memória, com as mesmas
 * deps do contrato de `sidechat-shim.mjs` e ganchos para os gestos raros.
 * @param {{idioma?: 'pt-BR' | 'en', estadoInicial?: Record<string, any>,
 *   modeloPrincipal?: string | null, xoppPermitido?: (caminho: string) => boolean,
 *   uuid?: () => string, sessaoPrincipal?: (chamada: number, caminho: string) => {id: string, path: string, courseId: string},
 *   historicoPrincipal?: () => Promise<Array<Record<string, any>>>,
 *   sobreHttp?: (metodo: string, rota: string, corpo: any) => any,
 *   criarTradutorLateral?: (opcoes: any) => any}} [opcoes]
 */
function montarLateral(opcoes = {}) {
  const {idioma = 'pt-BR', estadoInicial = {}, modeloPrincipal = 'opencode/deepseek-v4.1-flash-free',
    xoppPermitido = () => false, uuid, sessaoPrincipal, historicoPrincipal, sobreHttp,
    criarTradutorLateral} = opcoes;
  /** @type {Map<string, string>} */
  const arquivos = new Map(Object.entries(estadoInicial).map(([nome, valor]) => [nome, JSON.stringify(valor)]));
  /** @type {Array<{metodo: string, rota: string, corpo: any}>} */
  const http = [];
  let contadorIds = 0;
  let chamadasPrincipal = 0;
  let caminhoPrincipal = 'tutor/ses_local_1';
  const tutorHttp = async (/** @type {string} */ metodo, /** @type {string} */ rota, /** @type {any} */ corpo) => {
    http.push({metodo, rota, corpo});
    const especial = typeof sobreHttp === 'function' ? await sobreHttp(metodo, rota, corpo) : undefined;
    if (especial !== undefined) return especial;
    if (metodo === 'POST' && rota === '/api/session') return {status: 200, payload: {data: {id: corpo?.id || 'ses_side_1'}}};
    if (metodo === 'GET' && rota === '/api/model') return {status: 200, payload: {data: MODELOS}};
    if (metodo === 'POST' && rota.endsWith('/model')) return {status: 204, payload: null};
    if (metodo === 'POST' && rota.endsWith('/prompt')) {
      return {status: 200, payload: {data: {type: 'user', id: corpo?.id || 'msg_side'}}};
    }
    if (metodo === 'POST' && rota.includes('/permission/') && rota.endsWith('/reply')) return {status: 200, payload: {}};
    if (metodo === 'GET' && rota.includes('/message')) return {status: 200, payload: {data: []}};
    return {status: 200, payload: {}};
  };
  const invoke = async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    if (comando === 'casca_estudo_ler') return arquivos.get(args.nome) ?? null;
    if (comando === 'casca_estudo_gravar') { arquivos.set(String(args.nome), String(args.texto)); return null; }
    if (comando === 'casca_conversa_ler') return arquivos.get(`conversations/${String(args.nome || '')}`) ?? null;
    if (comando === 'casca_conversa_gravar') {
      const nome = String(args.nome || '');
      arquivos.set(`conversations/${nome}`, String(args.texto || ''));
      return `/tmp/casca/conversations/${nome}`;
    }
    if (comando === 'casca_conversa_turno_remover') return arquivos.delete(`conversations/${String(args.nome || '')}.turn`);
    if (comando === 'casca_lateral_listar') return [...arquivos.keys()].filter((k) => k.startsWith('sidechats/')).map((k) => k.slice('sidechats/'.length));
    if (comando === 'casca_lateral_ler') return arquivos.get(`sidechats/${String(args.nome || '')}`) ?? null;
    if (comando === 'casca_lateral_gravar') { arquivos.set(`sidechats/${String(args.nome || '')}`, String(args.texto || '')); return null; }
    if (comando === 'casca_lateral_antiga_ler') return arquivos.get('sidechats.json') ?? null;
    if (comando === 'casca_lateral_antiga_remover') { arquivos.delete('sidechats.json'); return true; }
    if (comando === 'casca_tutor_pasta_conversa') return `/tmp/casca/runtime/opencode-workspaces/${args.id}`;
    return null;
  };
  const lateral = criarLateral({
    invoke, tutorHttp,
    garantirTutor: async () => {},
    tutorLigado: () => true,
    registrarReal: () => {},
    registrarChamada: () => {},
    stubNomeado: () => async () => ({}),
    dirCasca: () => '/tmp/casca',
    sessaoPrincipal: () => {
      chamadasPrincipal += 1;
      if (typeof sessaoPrincipal === 'function') return sessaoPrincipal(chamadasPrincipal, caminhoPrincipal);
      return {id: 'ses_local_1', path: caminhoPrincipal, courseId: 'curso-b1'};
    },
    historicoPrincipal: historicoPrincipal || (async () => []),
    estudoAtual: () => ({title: '', xopp: ''}),
    estudoDesligado: () => true,
    nomeCurso: () => '',
    caminhosAutorizados: () => ['/curso/limites.pdf'],
    xoppPermitido: (/** @type {string} */ caminho) => xoppPermitido(caminho),
    idioma: () => idioma,
    modeloPrincipal: () => modeloPrincipal,
    tradutorPrincipalOcupado: () => false,
    cartao: () => ({metodos: {cardList: async () => []}}),
    definirSessaoCartaoForcada: () => {},
    uuid: uuid || (() => `00000000-0000-4000-8000-${String(++contadorIds).padStart(12, '0')}`),
    ...(criarTradutorLateral ? {criarTradutorLateral} : {}),
  });
  return {
    lateral, http, arquivos,
    trocarPrincipal: (/** @type {string} */ caminho) => { caminhoPrincipal = caminho; },
  };
}

/** @param {string} id */
function descritorLateral(id) {
  return {
    schemaVersion: 1, id, engine: 'opencode', courseId: 'curso-b1', mainSession: 'tutor/ses_local_1',
    createdAt: 1, updatedAt: 1, draft: '', messages: [], delivery: null,
    context: {mainSession: 'tutor/ses_local_1', refs: [], study: {title: '', xopp: ''}, at: 1, digest: '', key: 'k'},
    contextDeliveredKey: '', serverId: null, model: 'opencode/deepseek-v4.1-flash-free',
  };
}

test('recordMissing: registro persistido ausente barra prompt e setModel antes de subir canal', async () => {
  const ambiente = montarLateral();
  const aberta = await ambiente.lateral.metodos.sidechatOpen({refs: []});
  const chaveLateral = [...ambiente.arquivos.keys()].find((k) => k.startsWith('sidechats/sc-'));
  assert.ok(chaveLateral, 'descritor lateral persistido em sidechats/sc-<uuid>.json');
  const persistido = JSON.parse(String(ambiente.arquivos.get(chaveLateral) || '{}'));
  const chaveNativa = `conversations/${String(persistido.claude || '').split('/').pop()}`;
  assert.ok(ambiente.arquivos.has(chaveNativa), 'descritor nativo persistido em conversations/');
  ambiente.arquivos.delete(chaveNativa);

  const envio = await ambiente.lateral.metodos.sidechatPrompt({id: aberta.id, text: 'depois do registro sumir'});
  assert.equal(envio.sent, false);
  assert.equal(envio.retryable, true);
  /* Fiel `sidechat-manager.cjs:281` (ensureChannel) + `pt-BR.json:1041` / `en.json:1041`. */
  assert.deepEqual(chaveDoErro(envio.error), {key: 'err.sidechat.recordMissing', args: {}});
  assert.equal(texto('pt-BR', envio.error), 'O registro desta sessão está indisponível. O arquivo foi preservado; abra uma nova conversa à parte.');
  assert.equal(texto('en', envio.error), 'The record of this session is unavailable. The file was kept; open a new side chat.');
  assert.equal(ambiente.http.filter((c) => c.metodo === 'POST' && c.rota === '/api/session').length, 0, 'não sobe canal sem registro');

  await assert.rejects(
    () => ambiente.lateral.metodos.sidechatSetModel({id: aberta.id, model: {provider: 'xai', id: 'grok-4.7'}}),
    (/** @type {any} */ erro) => {
      assert.deepEqual(chaveDoErro(erro.message), {key: 'err.sidechat.recordMissing', args: {}});
      assert.equal(texto('pt-BR', erro.message), 'O registro desta sessão está indisponível. O arquivo foi preservado; abra uma nova conversa à parte.');
      assert.equal(texto('en', erro.message), 'The record of this session is unavailable. The file was kept; open a new side chat.');
      return true;
    },
  );
  assert.equal(ambiente.http.filter((c) => c.metodo === 'POST' && c.rota === '/api/session').length, 0);
  assert.equal(ambiente.http.filter((c) => c.metodo === 'POST' && String(c.rota).endsWith('/model')).length, 0);
});

test('pending: segundo envio enquanto o anterior está transmitting devolve a chave fiel', async () => {
  /** @type {() => void} */
  let iniciou = () => {};
  const inicio = new Promise((resolve) => { iniciou = () => resolve(undefined); });
  /** @type {(valor?: any) => void} */
  let liberar = () => {};
  const portao = new Promise((resolve) => { liberar = resolve; });
  const ambiente = montarLateral({
    sobreHttp: async (metodo, rota, corpo) => {
      if (metodo === 'POST' && rota.endsWith('/prompt')) {
        iniciou();
        await portao;
        return {status: 200, payload: {data: {type: 'user', id: corpo.id}}};
      }
      return undefined;
    },
  });
  const aberta = await ambiente.lateral.metodos.sidechatOpen({refs: []});
  const primeiro = ambiente.lateral.metodos.sidechatPrompt({id: aberta.id, text: 'primeiro'});
  await inicio;
  const segundo = await ambiente.lateral.metodos.sidechatPrompt({id: aberta.id, text: 'segundo'});
  assert.equal(segundo.sent, false);
  assert.equal(segundo.retryable, true);
  /* Fiel `sidechat-manager.cjs:556` + `pt-BR.json:1040` / `en.json:1040`. */
  assert.deepEqual(chaveDoErro(segundo.error), {key: 'err.sidechat.pending', args: {}});
  assert.equal(texto('pt-BR', segundo.error), 'O envio anterior ainda não foi confirmado; aguarde um instante.');
  assert.equal(texto('en', segundo.error), 'The previous send has not been confirmed yet; wait a moment.');
  assert.equal(ambiente.http.filter((c) => c.metodo === 'POST' && c.rota.endsWith('/prompt')).length, 1, 'o segundo não chega ao motor');
  liberar();
  assert.equal((await primeiro).sent, true);
});

test('interrupted: suspender com envio em voo devolve a chave fiel, appended:true e não deixa turno aberto', async () => {
  /** @type {() => void} */
  let iniciou = () => {};
  const inicio = new Promise((resolve) => { iniciou = () => resolve(undefined); });
  /** @type {() => void} */
  let liberar = () => {};
  const portao = new Promise((resolve) => { liberar = resolve; });
  const ambiente = montarLateral({
    sobreHttp: async (metodo, rota, corpo) => {
      if (metodo === 'POST' && rota.endsWith('/prompt')) {
        iniciou();
        await portao;
        return {status: 200, payload: {data: {type: 'user', id: corpo.id}}};
      }
      return undefined;
    },
  });
  const aberta = await ambiente.lateral.metodos.sidechatOpen({refs: []});
  const emVoo = ambiente.lateral.metodos.sidechatPrompt({id: aberta.id, text: 'em voo'});
  await inicio;
  assert.equal(ambiente.lateral.suspender().closed, 1);
  liberar();
  const resultado = await emVoo;
  assert.equal(resultado.sent, false);
  assert.equal(resultado.retryable, false);
  assert.equal(resultado.uncertain, true);
  assert.equal(resultado.appended, true);
  /* Fiel `sidechat-manager.cjs:646` + `pt-BR.json:1033` / `en.json:1033`. */
  assert.deepEqual(chaveDoErro(resultado.error), {key: 'err.sidechat.interrupted', args: {}});
  assert.equal(texto('pt-BR', resultado.error), 'O envio foi interrompido antes da confirmação; a mensagem não é repetida automaticamente.');
  assert.equal(texto('en', resultado.error), 'The send was interrupted before confirmation; the message is not repeated automatically.');
  assert.equal(ambiente.lateral.tradutorOcupado(), false, 'canal interrompido não deixa o tradutor aberto');
  const lida = await ambiente.lateral.metodos.sidechatRead({id: aberta.id});
  assert.equal(lida.delivery.status, 'uncertain');
  assert.equal(lida.messages.length, 1, 'a fala anexada fica no histórico');
});

test('copyFail: principal muda durante o snapshot da abertura e a cópia recusa com a chave fiel', async () => {
  /** @type {any} */
  let ambiente = null;
  ambiente = montarLateral({
    historicoPrincipal: async () => {
      ambiente.trocarPrincipal('tutor/ses_local_2');
      return [];
    },
  });
  await assert.rejects(
    () => ambiente.lateral.metodos.sidechatOpen({refs: []}),
    (/** @type {any} */ erro) => {
      /* Fiel `sidechat-manager.cjs:415-416` + `pt-BR.json:1030` / `en.json:1030`. */
      assert.deepEqual(chaveDoErro(erro.message), {key: 'err.sidechat.copyFail', args: {}});
      assert.equal(texto('pt-BR', erro.message), 'Não foi possível copiar o contexto da sessão principal.');
      assert.equal(texto('en', erro.message), 'Could not copy the context of the main session.');
      return true;
    },
  );
  assert.equal([...ambiente.arquivos.keys()].some((k) => k.startsWith('sidechats/')), false, 'cópia falha não grava descritor lateral');
});

test('mainChanged: principal troca entre a abertura e o snapshot e recusa com a chave fiel', async () => {
  const ambiente = montarLateral({
    sessaoPrincipal: (chamada) => (chamada === 1
      ? {id: 'ses_local_1', path: 'tutor/ses_local_1', courseId: 'curso-b1'}
      : {id: 'ses_local_2', path: 'tutor/ses_local_2', courseId: 'curso-b1'}),
  });
  await assert.rejects(
    () => ambiente.lateral.metodos.sidechatOpen({refs: []}),
    (/** @type {any} */ erro) => {
      /* Fiel `sidechat-manager.cjs:488` + `pt-BR.json:1034` / `en.json:1034`. */
      assert.deepEqual(chaveDoErro(erro.message), {key: 'err.sidechat.mainChanged', args: {}});
      assert.equal(texto('pt-BR', erro.message), 'A sessão principal mudou durante a abertura; tente de novo.');
      assert.equal(texto('en', erro.message), 'The main session changed while opening; try again.');
      return true;
    },
  );
  assert.equal([...ambiente.arquivos.keys()].some((k) => k.startsWith('sidechats/')), false, 'troca de principal não grava descritor lateral');
});

test('createFail: id de lateral fora do formato recusa a abertura com a chave fiel', async () => {
  const ambiente = montarLateral({uuid: () => 'nao-e-uuid'});
  await assert.rejects(
    () => ambiente.lateral.metodos.sidechatOpen({refs: []}),
    (/** @type {any} */ erro) => {
      /* Fiel `sidechat-manager.cjs:453` (`validDescriptor`) + `pt-BR.json:1031` / `en.json:1031`. */
      assert.deepEqual(chaveDoErro(erro.message), {key: 'err.sidechat.createFail', args: {}});
      assert.equal(texto('pt-BR', erro.message), 'Não foi possível criar a conversa à parte.');
      assert.equal(texto('en', erro.message), 'Could not create the side chat.');
      return true;
    },
  );
  assert.equal([...ambiente.arquivos.keys()].some((k) => k.startsWith('sidechats/')), false, 'falha de criação não grava descritor lateral');
});

test('engineChanged: descritor de outro motor recusa a resolução com a chave fiel', async () => {
  const id = 'sc-33333333-3333-4333-8333-333333333333';
  const descritor = {...descritorLateral(id), engine: 'claude'};
  const ambiente = montarLateral({
    estadoInicial: {'sidechats.json': {mapping: {}, descriptors: {[id]: descritor}, counter: 0}},
  });
  await assert.rejects(
    () => ambiente.lateral.metodos.sidechatRead({id}),
    (/** @type {any} */ erro) => {
      /* Fiel `sidechat-manager.cjs:151` + `pt-BR.json:1032` / `en.json:1032`. */
      assert.deepEqual(chaveDoErro(erro.message), {key: 'err.sidechat.engineChanged', args: {}});
      assert.equal(texto('pt-BR', erro.message), 'O tutor desta sessão mudou. Abra uma nova conversa à parte.');
      assert.equal(texto('en', erro.message), 'This session’s tutor changed. Open a new side chat.');
      return true;
    },
  );
});

test('noDialog: resposta com canal pronto e id sem pedido pendente recusa com a chave fiel', async () => {
  const ambiente = montarLateral();
  const aberta = await ambiente.lateral.metodos.sidechatOpen({refs: []});
  assert.deepEqual(await ambiente.lateral.metodos.sidechatWarm({id: aberta.id}), {warmed: true});
  await assert.rejects(
    () => ambiente.lateral.metodos.sidechatRespond({id: aberta.id, response: {id: 'pedido-sem-dono', confirmed: true}}),
    (/** @type {any} */ erro) => {
      /* Fiel `sidechat-manager.cjs:717` + `pt-BR.json:1035` / `en.json:1035`. */
      assert.deepEqual(chaveDoErro(erro.message), {key: 'err.sidechat.noDialog', args: {}});
      assert.equal(texto('pt-BR', erro.message), 'Não há diálogo pendente para esta resposta nesta conversa à parte.');
      assert.equal(texto('en', erro.message), 'There is no pending dialog for this answer in this side chat.');
      return true;
    },
  );
});

const microtarefas = async (/** @type {number} */ voltas = 6) => {
  for (let i = 0; i < voltas; i += 1) await new Promise((resolver) => setImmediate(resolver));
};

/** @param {() => boolean} condicao @param {string} descricao */
async function esperarPor(condicao, descricao) {
  for (let volta = 0; volta < 500; volta += 1) {
    if (condicao()) return;
    await microtarefas(1);
  }
  throw Error(`esperava ${descricao}; não aconteceu em 500 voltas de microtarefa.`);
}

test('sidechatRespond: HTTP 500 não manda segunda resposta; HTTP 400 manda exatamente uma {reply: reject}', async () => {
  /** @type {{emitir: null | ((pi: any) => void), aberto: boolean}} */
  const estadoTradutor = {emitir: null, aberto: false};
  const criarTradutorLateral = (/** @type {any} */ opcoes) => {
    estadoTradutor.emitir = opcoes.emitir;
    return {
      ocupado: () => estadoTradutor.aberto,
      aguardarAceite: () => { estadoTradutor.aberto = true; },
      abrirTurno: () => { estadoTradutor.aberto = true; },
      recusar: () => { estadoTradutor.aberto = false; },
      receberSse: () => {},
      fecharSse: () => { estadoTradutor.aberto = false; },
    };
  };
  const respostas = new Map([
    ['pedido-500', [500]],
    ['pedido-400', [400, 204]],
  ]);
  const ambiente = montarLateral({
    criarTradutorLateral,
    sobreHttp: (metodo, rota) => {
      if (metodo === 'POST' && rota.includes('/permission/') && rota.endsWith('/reply')) {
        const id = String(rota.match(/\/permission\/([^/]+)\/reply$/)?.[1] || '');
        const status = respostas.get(id)?.shift() ?? 204;
        return {status, payload: status < 400 ? null : {}};
      }
      return undefined;
    },
  });
  const aberta = await ambiente.lateral.metodos.sidechatOpen({refs: []});
  assert.deepEqual(await ambiente.lateral.metodos.sidechatWarm({id: aberta.id}), {warmed: true});
  assert.equal(typeof estadoTradutor.emitir, 'function');
  const postsDo = (/** @type {string} */ id) => ambiente.http.filter(
    (c) => c.metodo === 'POST' && String(c.rota).includes(`/permission/${id}/reply`),
  );

  estadoTradutor.emitir?.({type: 'extension_ui_request', id: 'pedido-500', method: 'confirm', title: 'Permitir?'});
  await assert.rejects(
    () => ambiente.lateral.metodos.sidechatRespond({id: aberta.id, response: {id: 'pedido-500', cancelled: true}}),
    (/** @type {any} */ erro) => {
      assert.deepEqual(chaveDoErro(erro.message), {key: 'err.dialog.notAccepted', args: {}});
      return true;
    },
  );
  assert.equal(postsDo('pedido-500').length, 1, '500 não manda segunda resposta');
  assert.deepEqual(postsDo('pedido-500')[0].corpo, {decision: 'reject'});

  estadoTradutor.emitir?.({type: 'extension_ui_request', id: 'pedido-400', method: 'confirm', title: 'Permitir?'});
  assert.deepEqual(
    await ambiente.lateral.metodos.sidechatRespond({id: aberta.id, response: {id: 'pedido-400', cancelled: true}}),
    {ok: true},
  );
  assert.equal(postsDo('pedido-400').length, 2, '400 manda a decision e exatamente uma resposta de reserva');
  assert.deepEqual(postsDo('pedido-400')[0].corpo, {decision: 'reject'});
  assert.deepEqual(postsDo('pedido-400')[1].corpo, {reply: 'reject'});
});

test('recusa automática do lateral: HTTP 500 não manda segunda resposta; HTTP 400 manda exatamente uma {reply: reject}', async () => {
  const respostas = new Map([
    ['perm_lat_500', [500]],
    ['perm_lat_400', [400, 204]],
  ]);
  const ambiente = montarLateral({
    sobreHttp: (metodo, rota) => {
      if (metodo === 'POST' && rota.includes('/permission/') && rota.endsWith('/reply')) {
        const id = String(rota.match(/\/permission\/([^/]+)\/reply$/)?.[1] || '');
        const status = respostas.get(id)?.shift() ?? 204;
        return {status, payload: status < 400 ? null : {}};
      }
      return undefined;
    },
  });
  const aberta = await ambiente.lateral.metodos.sidechatOpen({refs: []});
  assert.deepEqual(await ambiente.lateral.metodos.sidechatWarm({id: aberta.id}), {warmed: true});
  const nativo = [...ambiente.arquivos.entries()]
    .filter(([nome]) => nome.startsWith('conversations/'))
    .map(([, texto]) => JSON.parse(String(texto)))
    .find((descritor) => typeof descritor?.nativeSessionId === 'string' && descritor.nativeSessionId);
  const serverId = String(nativo?.nativeSessionId || 'ses_side_1');
  const postsDo = (/** @type {string} */ id) => ambiente.http.filter(
    (c) => c.metodo === 'POST' && String(c.rota).includes(`/permission/${id}/reply`),
  );

  ambiente.lateral.rotaSseQuadro({
    type: 'permission.asked',
    data: {sessionID: serverId, id: 'perm_lat_500', action: 'bash'},
  });
  await esperarPor(() => postsDo('perm_lat_500').length === 1, 'POST decision do 500 no lateral');
  await microtarefas();
  assert.equal(postsDo('perm_lat_500').length, 1, '500 não manda segunda resposta');
  assert.deepEqual(postsDo('perm_lat_500')[0].corpo, {decision: 'reject'});

  ambiente.lateral.rotaSseQuadro({
    type: 'permission.asked',
    data: {sessionID: serverId, id: 'perm_lat_400', action: 'bash'},
  });
  await esperarPor(() => postsDo('perm_lat_400').length === 2, 'POST decision e reply do 400 no lateral');
  assert.equal(postsDo('perm_lat_400').length, 2, '400 manda a decision e exatamente uma resposta de reserva');
  assert.deepEqual(postsDo('perm_lat_400')[0].corpo, {decision: 'reject'});
  assert.deepEqual(postsDo('perm_lat_400')[1].corpo, {reply: 'reject'});
  await microtarefas();
  assert.equal(postsDo('perm_lat_400').length, 2, '400 reenvia uma vez só');
});

test('notAccepted: resposta a diálogo pendente que o servidor recusa mantém o pedido e aceita a nova tentativa', async () => {
  /** @type {{emitir: null | ((pi: any) => void), aberto: boolean}} */
  const estadoTradutor = {emitir: null, aberto: false};
  const criarTradutorLateral = (/** @type {any} */ opcoes) => {
    estadoTradutor.emitir = opcoes.emitir;
    return {
      ocupado: () => estadoTradutor.aberto,
      aguardarAceite: () => { estadoTradutor.aberto = true; },
      abrirTurno: () => { estadoTradutor.aberto = true; },
      recusar: () => { estadoTradutor.aberto = false; },
      receberSse: () => {},
      fecharSse: () => { estadoTradutor.aberto = false; },
    };
  };
  let recusarResposta = true;
  const ambiente = montarLateral({
    criarTradutorLateral,
    sobreHttp: (metodo, rota) => {
      if (metodo === 'POST' && rota.includes('/permission/') && rota.endsWith('/reply')) {
        return {status: recusarResposta ? 400 : 200, payload: {}};
      }
      return undefined;
    },
  });
  const aberta = await ambiente.lateral.metodos.sidechatOpen({refs: []});
  assert.deepEqual(await ambiente.lateral.metodos.sidechatWarm({id: aberta.id}), {warmed: true});
  assert.equal(typeof estadoTradutor.emitir, 'function');
  /* Gesto da fiel (`sidechat-manager.cjs:239-240,716-719`): o motor anuncia um
     diálogo pendente e a resposta dele é recusada pelo canal. */
  estadoTradutor.emitir?.({type: 'extension_ui_request', id: 'pedido-9', method: 'confirm', title: 'Permitir?'});
  await assert.rejects(
    () => ambiente.lateral.metodos.sidechatRespond({id: aberta.id, response: {id: 'pedido-9', confirmed: true}}),
    (/** @type {any} */ erro) => {
      /* Fiel `sidechat-manager.cjs:719` + `pt-BR.json:756` / `en.json:756`. */
      assert.deepEqual(chaveDoErro(erro.message), {key: 'err.dialog.notAccepted', args: {}});
      assert.equal(texto('pt-BR', erro.message), 'A resposta não foi aceita pelo pedido atual. Confira as opções e tente novamente.');
      assert.equal(texto('en', erro.message), 'The answer was not accepted by the current request. Check the options and try again.');
      return true;
    },
  );
  assert.equal(ambiente.http.filter((c) => c.metodo === 'POST' && c.rota.includes('/permission/')).length, 2,
    'primeira tentativa e reserva do servidor');
  recusarResposta = false;
  assert.deepEqual(await ambiente.lateral.metodos.sidechatRespond({id: aberta.id, response: {id: 'pedido-9', confirmed: true}}), {ok: true});
  await assert.rejects(
    () => ambiente.lateral.metodos.sidechatRespond({id: aberta.id, response: {id: 'pedido-9', confirmed: true}}),
    (/** @type {any} */ erro) => {
      assert.deepEqual(chaveDoErro(erro.message), {key: 'err.sidechat.noDialog', args: {}});
      return true;
    },
  );
});
