// @ts-check
/* Modelo do lateral, erros `err.sidechat.*` e `nativeTurns` do refazer como
   a 1.5.3:
   - `sidechatSetModel` fiel (`sidechat-manager.cjs:675-685`,
     `sidechat-engine.cjs:98-104`, `service.cjs:329-343`,
     `opencode-adapter-controls.mts:155-171`): catálogo + POST /model na
     sessão do lateral, recusas `err.model.notInTutor`,
     `opencode.controls.modelUnavailable`, `err.opencode.modelRefused`,
     `err.sidechat.uncertain` (antes de subir canal) e `err.sidechat.waitTurn`;
   - mensagens `err.sidechat.*` do lateral com a marca do catálogo fiel
     (`src/i18n.mjs:message`, `sidechat-manager.cjs`, `sidechat-store.cjs`);
   - `retryLastTurn` persistindo `nativeTurns` (`native-persistence.cjs:70-86`,
     `native-turns.cjs:11-44`, `service.cjs:382-418`), descritor antigo sem o
     campo recusando `RETRY_NO_TURN` (não cai no último usuário do histórico),
     `index<0` (`service.cjs:390-391`) e `RETRY_UNSUPPORTED`
     (`service.cjs:30-33,384`). */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {createI18n, parseMessage} from '../casca-real/src/i18n.mjs';
import {criarLateral} from '../casca-real/sidechat-shim.mjs';

const catalogo = (/** @type {string} */ idioma) => JSON.parse(
  fs.readFileSync(new URL(`../casca-real/src/locales/${idioma}.json`, import.meta.url), 'utf8'),
);
const i18n = createI18n({catalogs: {'pt-BR': catalogo('pt-BR'), en: catalogo('en')}});
const texto = (/** @type {'pt-BR' | 'en'} */ idioma, /** @type {string} */ mensagem) => {
  i18n.setLanguage(idioma);
  return i18n.text(mensagem);
};

const MODELOS = [
  {id: 'gpt-6.2-astra', providerID: 'openai', name: 'GPT 6.2 Astra', capabilities: {input: ['text']}, variants: [], cost: [{input: 1, output: 1}], limit: {context: 200000}},
  {id: 'grok-4.7', providerID: 'xai', name: 'Grok 4.7', capabilities: {input: ['text']}, variants: [], cost: [{input: 1, output: 1}], limit: {context: 200000}},
  {id: 'deepseek-v4.1-flash-free', providerID: 'opencode', name: 'DeepSeek', capabilities: {input: ['text']}, variants: [], cost: [{input: 0, output: 0}], limit: {context: 200000}},
];

/**
 * O lateral direto sobre um `tutorHttp` roteirizado em memória (o mesmo
 * contrato de `sidechat-shim.mjs`), com loja `sidechats.json` num mapa.
 * @param {{idioma?: 'pt-BR' | 'en', estadoInicial?: Record<string, any>, modeloPrincipal?: string | null,
 *   xoppPermitido?: (caminho: string) => boolean}} [opcoes]
 */
function montarLateral(opcoes = {}) {
  const {idioma = 'pt-BR', estadoInicial = {}, modeloPrincipal = 'opencode/deepseek-v4.1-flash-free',
    xoppPermitido = () => false} = opcoes;
  /** @type {Map<string, string>} */
  const arquivos = new Map(Object.entries(estadoInicial).map(([nome, valor]) => [nome, JSON.stringify(valor)]));
  /** @type {Array<{metodo: string, rota: string, corpo: any}>} */
  const http = [];
  let contadorIds = 0;
  let statusModelo = 204;
  let statusPrompt = 200;
  let caminhoPrincipal = 'tutor/ses_local_1';
  const tutorHttp = async (/** @type {string} */ metodo, /** @type {string} */ rota, /** @type {any} */ corpo) => {
    http.push({metodo, rota, corpo});
    if (metodo === 'POST' && rota === '/api/session') {
      return {status: 200, payload: {data: {id: corpo?.id || 'ses_side_1'}}};
    }
    if (metodo === 'GET' && rota === '/api/model') return {status: 200, payload: {data: MODELOS}};
    if (metodo === 'POST' && rota.endsWith('/model')) return {status: statusModelo, payload: null};
    if (metodo === 'POST' && rota.endsWith('/prompt')) {
      if (statusPrompt !== 200) return {status: statusPrompt, payload: null};
      return {status: 200, payload: {data: {type: 'user', id: corpo?.id || 'msg_side'}}};
    }
    if (metodo === 'POST' && rota.endsWith('/interrupt')) return {status: 200, payload: {}};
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
    sessaoPrincipal: () => ({id: 'ses_local_1', path: caminhoPrincipal, courseId: 'curso-b1'}),
    historicoPrincipal: async () => [],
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
    uuid: () => `00000000-0000-4000-8000-${String(++contadorIds).padStart(12, '0')}`,
  });
  const lerLateral = (/** @type {string} */ id) => JSON.parse(arquivos.get(`sidechats/${id}.json`) || '{}');
  const modeloNativoLateral = (/** @type {string} */ id) => {
    const descritor = lerLateral(id);
    const nome = String(descritor.claude || '').split('/').pop() || '';
    const nativo = JSON.parse(arquivos.get(`conversations/${nome}`) || '{}');
    return nativo.model;
  };
  return {
    lateral, http, arquivos, lerLateral, modeloNativoLateral,
    /** @param {number} status */
    definirStatusModelo: (status) => { statusModelo = status; },
    /** @param {number} status */
    definirStatusPrompt: (status) => { statusPrompt = status; },
    /** @param {string} caminho */
    trocarPrincipal: (caminho) => { caminhoPrincipal = caminho; },
  };
}

/* ---------- sidechatSetModel fiel ---------- */

test('sidechatSetModel: não-objeto, inválido e fora do catálogo recusam com as chaves fiéis sem POST /model', async () => {
  const ambiente = montarLateral();
  const aberta = await ambiente.lateral.metodos.sidechatOpen({refs: []});
  assert.equal(aberta.model, 'opencode/deepseek-v4.1-flash-free');

  await assert.rejects(
    () => ambiente.lateral.metodos.sidechatSetModel({id: aberta.id, model: 'opencode/gpt-6.2-astra'}),
    (/** @type {any} */ erro) => {
      assert.deepEqual(parseMessage(erro.message), {key: 'err.model.notInTutor', args: {}});
      assert.equal(texto('pt-BR', erro.message), 'Modelo não disponível no tutor.');
      assert.equal(texto('en', erro.message), 'Model not available in the tutor.');
      return true;
    },
  );
  assert.equal(ambiente.http.filter((c) => c.metodo === 'POST' && String(c.rota).endsWith('/model')).length, 0);

  await assert.rejects(
    () => ambiente.lateral.metodos.sidechatSetModel({id: aberta.id, model: {provider: '', id: 'x'}}),
    (/** @type {any} */ erro) => {
      assert.deepEqual(parseMessage(erro.message), {key: 'err.model.notInTutor', args: {}});
      assert.equal(erro.notSent, true);
      return true;
    },
  );
  assert.equal(ambiente.http.filter((c) => c.metodo === 'POST' && String(c.rota).endsWith('/model')).length, 0);

  await assert.rejects(
    () => ambiente.lateral.metodos.sidechatSetModel({id: aberta.id, model: {provider: 'xai', id: 'nao-existe'}}),
    (/** @type {any} */ erro) => {
      assert.deepEqual(parseMessage(erro.message), {
        key: 'opencode.controls.modelUnavailable', args: {model: 'xai/nao-existe', effort: ''},
      });
      assert.equal(texto('pt-BR', erro.message), 'O modelo xai/nao-existe não está no catálogo do OpenCode.');
      assert.equal(texto('en', erro.message), "The model xai/nao-existe is not in OpenCode's catalog.");
      assert.equal(erro.notSent, true);
      assert.equal(erro.reason, 'model_unknown');
      return true;
    },
  );
  assert.equal(ambiente.http.filter((c) => c.metodo === 'POST' && String(c.rota).endsWith('/model')).length, 0);

});

test('sidechatSetModel: válido lê o catálogo, faz POST /model na sessão lateral e grava o descritor', async () => {
  const ambiente = montarLateral();
  const aberta = await ambiente.lateral.metodos.sidechatOpen({refs: []});
  const trocado = await ambiente.lateral.metodos.sidechatSetModel({
    id: aberta.id, model: {provider: 'xai', id: 'grok-4.7'},
  });
  assert.equal(trocado.model, 'xai/grok-4.7');
  const indiceCatalogo = ambiente.http.findIndex((c) => c.metodo === 'GET' && c.rota === '/api/model');
  const indiceModelo = ambiente.http.findIndex((c) => c.metodo === 'POST' && c.rota === '/api/session/ses_side_1/model');
  assert.ok(indiceCatalogo >= 0, 'GET /api/model como o set_controls do canal');
  assert.ok(indiceModelo > indiceCatalogo, 'POST /model depois do catálogo, na sessão do lateral');
  assert.deepEqual(ambiente.http[indiceModelo].corpo, {model: {providerID: 'xai', id: 'grok-4.7'}});
  assert.equal(ambiente.modeloNativoLateral(aberta.id), 'xai/grok-4.7');
  assert.equal(ambiente.lerLateral(aberta.id).model, undefined, 'o modelo mora no descritor nativo da conversa');
});

test('sidechatSetModel: POST /model recusado pelo servidor vira err.opencode.modelRefused e não grava', async () => {
  const ambiente = montarLateral();
  const aberta = await ambiente.lateral.metodos.sidechatOpen({refs: []});
  ambiente.definirStatusModelo(409);
  await assert.rejects(
    () => ambiente.lateral.metodos.sidechatSetModel({id: aberta.id, model: {provider: 'xai', id: 'grok-4.7'}}),
    (/** @type {any} */ erro) => {
      assert.deepEqual(parseMessage(erro.message), {key: 'err.opencode.modelRefused', args: {model: 'xai/grok-4.7'}});
      assert.equal(texto('pt-BR', erro.message), 'O OpenCode recusou o modelo xai/grok-4.7. Escolha outro modelo e tente de novo.');
      assert.equal(texto('en', erro.message), 'OpenCode refused the xai/grok-4.7 model. Pick another model and try again.');
      assert.equal(erro.notSent, true);
      assert.equal(erro.status, 409);
      return true;
    },
  );
  assert.equal(ambiente.modeloNativoLateral(aberta.id), 'opencode/deepseek-v4.1-flash-free');
});

test('sidechatSetModel: incerta recusa antes de subir canal e ocupada recusa antes de ler o catálogo', async () => {
  const id = 'sc-22222222-2222-4222-8222-222222222222';
  const descritor = {
    schemaVersion: 1, id, engine: 'opencode', courseId: 'curso-b1', mainSession: 'tutor/ses_local_1',
    createdAt: 1, updatedAt: 1, draft: '', messages: [], delivery: {id: 'entrega-1', status: 'uncertain', at: 1},
    context: {mainSession: 'tutor/ses_local_1', refs: [], study: {title: '', xopp: ''}, at: 1, digest: '', key: 'k'},
    contextDeliveredKey: '', serverId: null, model: 'opencode/deepseek-v4.1-flash-free',
  };
  const incerta = montarLateral({
    estadoInicial: {'sidechats.json': {mapping: {}, descriptors: {[id]: descritor}, counter: 0}},
  });
  await assert.rejects(
    () => incerta.lateral.metodos.sidechatSetModel({id, model: {provider: 'xai', id: 'grok-4.7'}}),
    (/** @type {any} */ erro) => {
      assert.deepEqual(parseMessage(erro.message), {key: 'err.sidechat.uncertain', args: {}});
      assert.equal(texto('pt-BR', erro.message), 'A entrega anterior está incerta; abra uma nova conversa à parte para continuar sem repetir a mensagem.');
      assert.equal(texto('en', erro.message), 'The previous delivery is uncertain; open a new side chat to continue without repeating the message.');
      return true;
    },
  );
  assert.equal(incerta.http.filter((c) => c.metodo === 'POST' && c.rota === '/api/session').length, 0, 'incerta não sobe canal');
  assert.equal(incerta.http.filter((c) => c.metodo === 'GET' && c.rota === '/api/model').length, 0, 'incerta não lê catálogo');

  const ocupada = montarLateral();
  const aberta = await ocupada.lateral.metodos.sidechatOpen({refs: []});
  const envio = await ocupada.lateral.metodos.sidechatPrompt({id: aberta.id, text: 'em voo'});
  assert.equal(envio.sent, true);
  await assert.rejects(
    () => ocupada.lateral.metodos.sidechatSetModel({id: aberta.id, model: {provider: 'xai', id: 'grok-4.7'}}),
    (/** @type {any} */ erro) => {
      assert.deepEqual(parseMessage(erro.message), {key: 'err.sidechat.waitTurn', args: {}});
      assert.equal(texto('pt-BR', erro.message), 'Espere o tutor terminar antes de enviar outra mensagem.');
      assert.equal(texto('en', erro.message), 'Wait for the current reply to finish before sending another message.');
      return true;
    },
  );
  assert.equal(ocupada.http.filter((c) => c.metodo === 'POST' && String(c.rota).endsWith('/model')).length, 0);
  assert.equal(ocupada.http.filter((c) => c.metodo === 'GET' && c.rota === '/api/model').length, 0);
});

/* ---------- err.sidechat.* com a marca do catálogo fiel ---------- */

test('erros do lateral carregam a marca do catálogo fiel com os textos pt-BR/en', async () => {
  const ambiente = montarLateral();
  await assert.rejects(
    () => ambiente.lateral.metodos.sidechatRead({id: 'sc-33333333-3333-4333-8333-333333333333'}),
    (/** @type {any} */ erro) => {
      assert.deepEqual(parseMessage(erro.message), {key: 'err.sidechat.notFound', args: {}});
      assert.equal(texto('pt-BR', erro.message), 'Conversa à parte não encontrada.');
      assert.equal(texto('en', erro.message), 'Side chat not found.');
      return true;
    },
  );

  const aberta = await ambiente.lateral.metodos.sidechatOpen({refs: []});
  await assert.rejects(
    () => ambiente.lateral.metodos.sidechatPrompt({id: aberta.id, text: 'x'.repeat(100001)}),
    (/** @type {any} */ erro) => {
      assert.deepEqual(parseMessage(erro.message), {key: 'err.sidechat.tooLong', args: {}});
      assert.equal(texto('pt-BR', erro.message), 'Mensagem grande demais para a conversa à parte.');
      assert.equal(texto('en', erro.message), 'Message too long for the side chat.');
      return true;
    },
  );
  await assert.rejects(
    () => ambiente.lateral.metodos.sidechatOpen({refs: [
      {path: '/curso/limites.pdf', page: 1}, {path: '/curso/limites.pdf', page: 2}, {path: '/curso/limites.pdf', page: 3},
    ]}),
    (/** @type {any} */ erro) => {
      assert.deepEqual(parseMessage(erro.message), {key: 'err.sidechat.refsMax', args: {}});
      assert.equal(texto('en', erro.message), 'Too many references: at most two pages.');
      return true;
    },
  );
  await assert.rejects(
    () => ambiente.lateral.metodos.sidechatOpen({refs: [{path: '/curso/limites.pdf', page: 0}]}),
    (/** @type {any} */ erro) => {
      assert.deepEqual(parseMessage(erro.message), {key: 'err.sidechat.refRange', args: {}});
      assert.equal(texto('pt-BR', erro.message), 'Referência inválida: página fora do intervalo.');
      return true;
    },
  );
  await assert.rejects(
    () => ambiente.lateral.metodos.sidechatOpen({refs: [{path: '', page: 1}]}),
    (/** @type {any} */ erro) => {
      assert.deepEqual(parseMessage(erro.message), {key: 'err.ref.reselect', args: {}});
      assert.equal(texto('en', erro.message), 'Invalid reference: select the pages again.');
      return true;
    },
  );
  await assert.rejects(
    () => ambiente.lateral.metodos.sidechatPrompt({id: aberta.id, text: 'oi', images: 'nao-array'}),
    (/** @type {any} */ erro) => {
      assert.deepEqual(parseMessage(erro.message), {key: 'err.sidechat.attachInvalid', args: {received: '"nao-array"'}});
      assert.equal(texto('pt-BR', erro.message), 'Anexos inválidos na conversa à parte: recebi "nao-array"; esperava até 4 imagens e até 4 cadernos.');
      return true;
    },
  );
  await assert.rejects(
    () => ambiente.lateral.metodos.sidechatPrompt({id: aberta.id, text: 'oi', notebooks: [{caminho: '/fora/caderno.xopp', nome: 'X', pagina: 1}]}),
    (/** @type {any} */ erro) => {
      assert.deepEqual(parseMessage(erro.message), {key: 'err.sidechat.notebookUnknown', args: {received: '/fora/caderno.xopp'}});
      assert.equal(texto('en', erro.message), 'Summa does not know the notebook /fora/caderno.xopp; send the page again from Ambitus.');
      return true;
    },
  );

  const comCaderno = montarLateral({xoppPermitido: () => true});
  const abertaCaderno = await comCaderno.lateral.metodos.sidechatOpen({refs: []});
  await assert.rejects(
    () => comCaderno.lateral.metodos.sidechatPrompt({
      id: abertaCaderno.id, text: 'oi',
      notebooks: [{caminho: '/curso/caderno.xopp', nome: 'C', pagina: 1, recorte: {x: -1, y: 1, largura: 2, altura: 2}}],
    }),
    (/** @type {any} */ erro) => {
      assert.deepEqual(parseMessage(erro.message), {
        key: 'err.sidechat.notebookRecorte', args: {received: '{"x":-1,"y":1,"largura":2,"altura":2}'},
      });
      assert.equal(texto('en', erro.message), 'The excerpt {"x":-1,"y":1,"largura":2,"altura":2} does not have a valid x, y, width and height; send the page again from Ambitus.');
      return true;
    },
  );

  await assert.rejects(
    () => ambiente.lateral.metodos.sidechatRespond({id: aberta.id, response: {id: 'r1'}}),
    (/** @type {any} */ erro) => {
      assert.deepEqual(parseMessage(erro.message), {key: 'err.sidechat.noPending', args: {}});
      assert.equal(texto('pt-BR', erro.message), 'Nenhum pedido pendente nesta conversa à parte.');
      return true;
    },
  );

  ambiente.trocarPrincipal('tutor/ses_local_2');
  await assert.rejects(
    () => ambiente.lateral.metodos.sidechatRead({id: aberta.id}),
    (/** @type {any} */ erro) => {
      assert.deepEqual(parseMessage(erro.message), {key: 'err.sidechat.wrongSession', args: {}});
      assert.equal(texto('en', erro.message), 'This side chat does not belong to the current session.');
      return true;
    },
  );
});

/* ---------- retryLastTurn: nativeTurns, descritor antigo, index<0 e RETRY_UNSUPPORTED ---------- */

const T = 1700000000000;
const UUID_SALVA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
/** @param {{engine?: string, nativeTurns?: any[], mensagens?: any[]}} [opcoes] */
function sessaoSalva({engine = 'opencode', nativeTurns, mensagens = []} = {}) {
  const nome = `${engine}-${UUID_SALVA}.json`;
  const caminho = `/tmp/casca-teste-lateral-modelo-fiel/conversations/${nome}`;
  const descritor = {
    schemaVersion: 1, engine, id: UUID_SALVA,
    nativeSessionId: engine === 'opencode' ? 'ses_local_1' : UUID_SALVA,
    nativeEstablished: true, courseId: 'curso-b1', started: T, preview: 'Conversa 1',
    ...(nativeTurns !== undefined ? {nativeTurns} : {}),
  };
  const estado = {
    courseId: 'curso-b1', activeCourseId: 'curso-b1', session: caminho,
    courseStates: {'curso-b1': {session: caminho, sessions: [{path: caminho, started: T, preview: 'Conversa 1'}]}},
  };
  return {nome, caminho, descritor, estadoJson: JSON.stringify(estado), mensagens};
}

/** @type {any} */
let cena;
/** @type {number} */
let relogioTutor = 0;

globalThis.window = globalThis;
globalThis.__summaB7 = {ajudantes, nucleos};
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};

globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
    if (comando === 'casca_config') {
      return {dir: '/tmp/casca-teste-lateral-modelo-fiel', estadoJson: cena.estadoJson, pdf: null, medir: false, tutorFake: true, tutorBinario: '/fake/opencode'};
    }
    if (comando === 'casca_tutor_subir') return 'http://127.0.0.1:54321';
    if (comando === 'casca_tutor_sse_abrir') return null;
    if (comando === 'casca_tutor_parar') return null;
    if (comando === 'casca_gravar_estado') { cena.estadoJson = String(args?.estadoJson ?? '{}'); return null; }
    if (comando === 'casca_conversa_ler') return cena.conversas.get(String(args.nome || '')) ?? null;
    if (comando === 'casca_conversa_gravar') {
      const nome = String(args.nome || '');
      cena.conversas.set(nome, String(args.texto || ''));
      return `/tmp/casca-teste-lateral-modelo-fiel/conversations/${nome}`;
    }
    if (comando === 'casca_conversa_turno_remover') {
      return cena.conversas.delete(`${String(args.nome || '')}.turn`);
    }
    if (comando === 'casca_tutor_pasta_conversa') return `/tmp/casca-teste-lateral-modelo-fiel/runtime/opencode-workspaces/${args.id}`;
    if (comando === 'casca_mesa_mcp_registrar') return {status: 200, connected: true};
    if (comando === 'casca_estudo_ler') return cena.estudo.get(args.nome) ?? null;
    if (comando === 'casca_estudo_gravar') { cena.estudo.set(args.nome, args.texto); return null; }
    if (comando === 'registrar_log') { cena.logs.push(String(args?.mensagem ?? '')); return null; }
    if (comando === 'casca_zen_ao_vivo') return [];
    if (comando === 'casca_lateral_listar' || comando === 'casca_lateral_antiga_ler') return [];
    if (comando === 'casca_lateral_ler') return null;
    if (comando === 'casca_tutor_http') {
      const {metodo, rota} = args;
      cena.http.push(args);
      if (metodo === 'POST' && rota === '/api/session') return {status: 200, payload: {data: {id: 'ses_local_1'}}};
      if (metodo === 'GET' && rota === '/api/model') return {status: 200, payload: {data: MODELOS.map((m) => ({...m, variants: m.variants.map((id) => ({id}))}))}};
      if (metodo === 'GET' && rota === '/api/model/default') return {status: 200, payload: {data: {providerID: 'opencode', id: 'deepseek-v4.1-flash-free'}}};
      if (metodo === 'POST' && String(rota).endsWith('/revert/stage')) return cena.stagear(args);
      if (metodo === 'DELETE' && String(rota).endsWith('/revert')) return {status: 204, payload: null};
      if (metodo === 'POST' && String(rota).endsWith('/prompt')) return cena.promptar(args);
      if (metodo === 'GET' && String(rota).includes('/message?')) return {status: 200, payload: {data: cena.mensagens}};
      if (metodo === 'PUT' && String(rota).startsWith('/api/experimental/')) return {status: 204, payload: null};
      if (metodo === 'GET' && String(rota).startsWith('/api/mcp')) return {status: 200, payload: {data: [{name: 'mesa', status: 'connected'}]}};
      return {status: 200, payload: {}};
    }
    return undefined;
  },
};

/**
 * @param {string} sufixo
 * @param {{estudo?: Record<string, string>, estadoJson?: string | null, conversas?: Record<string, string>,
 *   mensagens?: any[], promptar?: (args: any) => any, stagear?: (args: any) => any}} [opcoes]
 */
async function carregarTutor(sufixo, opcoes = {}) {
  cena = {
    estudo: new Map(Object.entries(opcoes.estudo || {})),
    conversas: new Map(Object.entries(opcoes.conversas || {})),
    estadoJson: opcoes.estadoJson ?? null,
    http: [], logs: [], mensagens: opcoes.mensagens || [],
    promptar: opcoes.promptar || ((/** @type {any} */ args) => {
      const corpo = JSON.parse(String(args?.corpo || '{}'));
      return {status: 200, payload: {data: {type: 'user', id: corpo.id || `msg_u_${++relogioTutor}`}}};
    }),
    stagear: opcoes.stagear || (() => ({status: 200, payload: {data: {}}})),
    eventos: new Map(),
  };
  globalThis.__TAURI__ = {event: {listen: async (/** @type {string} */ canal, /** @type {(carga: any) => void} */ fn) => { cena.eventos.set(canal, fn); }}};
  await import(`../casca-real/shim-boot.mjs?lateral-modelo-fiel-${sufixo}`);
  const desk = globalThis.window.desk;
  await desk.init();
  return {desk};
}

const callHttp = (/** @type {string} */ metodo, /** @type {string | RegExp} */ rota) => cena.http.filter(
  (/** @type {any} */ c) => c.metodo === metodo && (rota instanceof RegExp ? rota.test(String(c.rota)) : c.rota === rota),
);
const bodyOf = (/** @type {any} */ chamada) => JSON.parse(String(chamada?.corpo || '{}'));
const nomeAtual = () => String(JSON.parse(cena.estadoJson || '{}').session || '').split('/').pop() || '';
const descritorAtual = () => {
  const nome = nomeAtual();
  const base = JSON.parse(cena.conversas.get(nome) || '{}');
  const lado = JSON.parse(cena.conversas.get(`${nome}.turn`) || '{}');
  return {...base, ...lado, ...(lado.nativeTurns ? {nativeTurns: lado.nativeTurns} : {})};
};
const emitirTurno = () => {
  cena.eventos.get('casca-tutor-sse')?.({payload: {type: 'session.execution.succeeded', data: {sessionID: 'ses_local_1'}}});
};

test('retryLastTurn persiste nativeTurns no aceite e no refazer (pop no retry), como nativePersistence', async () => {
  let chamadas = 0;
  const {desk} = await carregarTutor('persiste', {
    promptar: (/** @type {any} */ args) => {
      chamadas += 1;
      if (chamadas === 3) return {status: 200, payload: {data: {type: 'user', id: 'msg_retry_3'}}};
      return {status: 200, payload: {data: {type: 'user', id: `msg_aceite_${chamadas}`}}};
    },
  });
  await desk.connect('id-persiste');
  await desk.prompt({text: 'primeira pergunta', attemptId: 'run-1'});
  assert.deepEqual(descritorAtual().nativeTurns?.map((/** @type {any} */ t) => t.messageId), ['msg_aceite_1']);
  assert.equal(typeof descritorAtual().nativeTurns?.[0]?.user, 'string');
  emitirTurno();

  const segundo = await desk.prompt({text: 'segunda pergunta', attemptId: 'run-2'});
  assert.equal(segundo.streaming, true);
  assert.deepEqual(descritorAtual().nativeTurns?.map((/** @type {any} */ t) => t.messageId), ['msg_aceite_1', 'msg_aceite_2']);
  emitirTurno();

  const refeito = await desk.retryLastTurn();
  assert.equal(refeito.retried, true);
  assert.equal(refeito.messageId, 'msg_retry_3');
  const turns = descritorAtual().nativeTurns || [];
  assert.equal(turns.length, 2, 'o retry troca a última entrada como onTurn({retry:true})');
  assert.equal(turns[0].messageId, 'msg_aceite_1');
  assert.equal(turns[1].messageId, 'msg_retry_3');
  assert.equal(typeof turns[1].user, 'string');
});

test('retryLastTurn reaberto usa o messageId do nativeTurns do descritor e a fala do histórico', async () => {
  const salva = sessaoSalva({
    nativeTurns: [{user: 'u-antigo', messageId: 'msg_nativo_antigo'}],
    mensagens: [
      {id: 'msg_hist_fala', type: 'user', text: 'pergunta reaberta'},
      {id: 'msg_hist_assist', type: 'assistant', content: [{type: 'text', text: 'resposta antiga'}]},
    ],
  });
  const {desk} = await carregarTutor('reaberto', {
    estadoJson: salva.estadoJson,
    conversas: {[salva.nome]: JSON.stringify(salva.descritor)},
    mensagens: salva.mensagens,
    promptar: (/** @type {any} */ _args) => {
      return {status: 200, payload: {data: {type: 'user', id: 'msg_novo_retry'}}};
    },
  });
  await desk.connect('id-reaberto');
  const refeito = await desk.retryLastTurn();
  assert.equal(refeito.retried, true);
  assert.equal(refeito.messageId, 'msg_novo_retry');
  const stage = callHttp('POST', /\/revert\/stage$/)[0];
  assert.equal(bodyOf(stage).messageID, 'msg_nativo_antigo', 'stage usa o messageId guardado no descritor, não o id do histórico');
  const prompt = callHttp('POST', /\/prompt$/).at(-1);
  assert.equal(bodyOf(prompt).text, 'pergunta reaberta');
  assert.equal(bodyOf(prompt).resume, true);
  const turns = descritorAtual().nativeTurns || [];
  assert.equal(turns.length, 1);
  assert.equal(turns[0].messageId, 'msg_novo_retry');
  assert.equal(typeof turns[0].user, 'string');
});

test('descritor antigo sem nativeTurns continua abrindo e o refazer recusa RETRY_NO_TURN como a fiel', async () => {
  const salva = sessaoSalva({
    mensagens: [{id: 'msg_hist_antiga', type: 'user', text: 'pergunta antiga do descritor sem campo'}],
  });
  const {desk: deskReal} = await carregarTutor('sem-native-turns', {
    estadoJson: salva.estadoJson,
    conversas: {[salva.nome]: JSON.stringify(salva.descritor)},
    mensagens: salva.mensagens,
  });
  const conectado = await deskReal.connect('id-sem-native-turns');
  assert.equal(conectado.session, salva.caminho, 'conversa antiga abre normalmente no connect');
  assert.equal(conectado.messages[0].content[0].text, 'pergunta antiga do descritor sem campo');
  const aberta = await deskReal.openSession(salva.caminho);
  assert.equal(aberta.session, salva.caminho, 'retomada da biblioteca abre o descritor antigo');
  assert.deepEqual(await deskReal.retryLastTurn(), {refused: true, code: 'RETRY_NO_TURN'});
  assert.equal(callHttp('POST', /\/revert\/stage$/).length, 0, 'sem nativeTurns não cai no último usuário do histórico');
});

test('retryLastTurn com turno salvo mas sem fala do usuário no histórico recusa RETRY_NO_TURN (index<0)', async () => {
  const salva = sessaoSalva({
    nativeTurns: [{user: 'u-sem-fala', messageId: 'msg_orfao'}],
    mensagens: [{id: 'msg_so_assist', type: 'assistant', content: [{type: 'text', text: 'só resposta'}]}],
  });
  const {desk} = await carregarTutor('indice-negativo', {
    estadoJson: salva.estadoJson,
    conversas: {[salva.nome]: JSON.stringify(salva.descritor)},
    mensagens: salva.mensagens,
  });
  await desk.connect('id-indice-negativo');
  assert.deepEqual(await desk.retryLastTurn(), {refused: true, code: 'RETRY_NO_TURN'});
  assert.equal(callHttp('POST', /\/revert\/stage$/).length, 0);
});

test('retryLastTurn em motor sem revert (não-OpenCode) recusa RETRY_UNSUPPORTED antes de qualquer escrita', async () => {
  const salva = sessaoSalva({
    engine: 'claude',
    nativeTurns: [{user: 'u-claude', messageId: 'msg_claude_1'}],
    mensagens: [{id: 'msg_claude_1', type: 'user', text: 'pergunta do claude'}],
  });
  const {desk} = await carregarTutor('nao-suportado', {
    estadoJson: salva.estadoJson,
    conversas: {[salva.nome]: JSON.stringify(salva.descritor)},
    mensagens: salva.mensagens,
  });
  await desk.openSession(salva.caminho);
  assert.deepEqual(await desk.retryLastTurn(), {refused: true, code: 'RETRY_UNSUPPORTED'});
  assert.equal(callHttp('POST', /\/revert\/stage$/).length, 0);
  assert.equal(callHttp('POST', /\/prompt$/).length, 0);
});

test('retryLastTurn com nativeTurns persistido: messageId vazio recusa RETRY_NO_ENGINE_ID e fala vazia RETRY_EMPTY', async () => {
  const semId = sessaoSalva({
    nativeTurns: [{user: 'u', messageId: ''}],
    mensagens: [{id: 'msg_x', type: 'user', text: 'pergunta sem id'}],
  });
  const {desk: deskSemId} = await carregarTutor('sem-id-persistido', {
    estadoJson: semId.estadoJson,
    conversas: {[semId.nome]: JSON.stringify(semId.descritor)},
    mensagens: semId.mensagens,
  });
  await deskSemId.connect('id-sem-id-p');
  assert.deepEqual(await deskSemId.retryLastTurn(), {refused: true, code: 'RETRY_NO_ENGINE_ID'});

  const vazia = sessaoSalva({
    nativeTurns: [{user: 'u', messageId: 'msg_vazio'}],
    mensagens: [{id: 'msg_vazio', type: 'user', text: '   '}],
  });
  const {desk: deskVazia} = await carregarTutor('vazia-persistida', {
    estadoJson: vazia.estadoJson,
    conversas: {[vazia.nome]: JSON.stringify(vazia.descritor)},
    mensagens: vazia.mensagens,
  });
  await deskVazia.connect('id-vazia-p');
  assert.deepEqual(await deskVazia.retryLastTurn(), {refused: true, code: 'RETRY_EMPTY'});
  assert.equal(callHttp('POST', /\/revert\/stage$/).length, 0, 'nada chama stage antes das recusas');
});
