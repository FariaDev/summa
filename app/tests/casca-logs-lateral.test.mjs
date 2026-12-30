// @ts-check
/* Logs do chat lateral (correção 1 de logs-153-lacunas-3, item 6):
   - `sidechat-host.cjs:49`: `histórico do principal ilegível: ...` (sidechat/info)
     quando a leitura do histórico do principal falha;
   - `sidechat-host.cjs:100`: o funil `log` do manager (`report`) grava
     `falha ao recuperar a entrega nativa de <id>: ...` e
     `falha ao guardar incerteza de <id>: ...` (sidechat/info);
   - `desk_warn` do lateral NÃO passa pelo funil `rpc` (na 1.5.3 só a ponte
     principal grava `rpc`, `tutor-bridge-host.cjs:79`). `:96` segue lacuna. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {criarLateral} from '../casca-real/sidechat-shim.mjs';
import {mensagemFalhaMcp} from '../casca-real/tutor-mcp-shim.mjs';

const MODELOS = [
  {id: 'deepseek-v4.1-flash-free', providerID: 'opencode', name: 'DeepSeek', capabilities: {input: ['text']}, variants: [], cost: [{input: 0, output: 0}], limit: {context: 200000}},
];

/** @param {number} [voltas] */
async function microtarefas(voltas = 8) {
  for (let i = 0; i < voltas; i += 1) await new Promise((resolver) => setImmediate(resolver));
}

/** @param {{arquivos?: Map<string, string>, historicoPrincipal?: () => Promise<any[]>, sobreHttp?: (metodo: string, rota: string, corpo: any) => any, falharLateralGravar?: (nome: string) => boolean, registroMcpHost?: (args: any) => any}} [opcoes] */
function montarLateral(opcoes = {}) {
  const {arquivos = new Map(), historicoPrincipal, sobreHttp, falharLateralGravar, registroMcpHost} = opcoes;
  const logs = [];
  const http = [];
  let contadorIds = 0;
  const tutorHttp = async (/** @type {string} */ metodo, /** @type {string} */ rota, /** @type {any} */ corpo) => {
    http.push({metodo, rota, corpo});
    const especial = typeof sobreHttp === 'function' ? await sobreHttp(metodo, rota, corpo) : undefined;
    if (especial !== undefined) return especial;
    if (metodo === 'POST' && rota === '/api/session') return {status: 200, payload: {data: {id: corpo?.id || `ses_side_${++contadorIds}`}}};
    if (metodo === 'GET' && rota === '/api/model') return {status: 200, payload: {data: MODELOS}};
    if (metodo === 'GET' && rota === '/api/model/default') return {status: 200, payload: {data: {id: 'deepseek-v4.1-flash-free', providerID: 'opencode'}}};
    if (metodo === 'POST' && rota.endsWith('/model')) return {status: 204, payload: null};
    if (metodo === 'POST' && rota.endsWith('/prompt')) return {status: 200, payload: {data: {type: 'user', id: corpo?.id || 'msg_side'}}};
    if (metodo === 'POST' && rota.includes('/permission/') && rota.endsWith('/reply')) return {status: 200, payload: {}};
    if (metodo === 'GET' && rota.includes('/message')) return {status: 200, payload: {data: []}};
    if (metodo === 'GET' && rota.startsWith('/api/mcp')) return {status: 200, payload: {data: [{name: 'mesa', status: 'connected'}]}};
    if (metodo === 'PUT' && rota.includes('/instructions/entries/')) return {status: 204, payload: null};
    return {status: 200, payload: {}};
  };
  const invoke = async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    if (comando === 'casca_estudo_ler') return arquivos.get(String(args.nome || '')) ?? null;
    if (comando === 'casca_estudo_gravar') { arquivos.set(String(args.nome || ''), String(args.texto || '')); return null; }
    if (comando === 'casca_conversa_ler') return arquivos.get(`conversations/${String(args.nome || '')}`) ?? null;
    if (comando === 'casca_conversa_gravar') {
      const nome = String(args.nome || '');
      arquivos.set(`conversations/${nome}`, String(args.texto || ''));
      return `/tmp/casca/conversations/${nome}`;
    }
    if (comando === 'casca_conversa_turno_remover') return arquivos.delete(`conversations/${String(args.nome || '')}.turn`);
    if (comando === 'casca_lateral_listar') {
      return [...arquivos.keys()]
        .filter((chave) => chave.startsWith('sidechats/') && !chave.slice('sidechats/'.length).includes('/'))
        .map((chave) => chave.slice('sidechats/'.length))
        .sort();
    }
    if (comando === 'casca_lateral_ler') return arquivos.get(`sidechats/${String(args.nome || '')}`) ?? null;
    if (comando === 'casca_lateral_gravar') {
      const nome = String(args.nome || '');
      if (typeof falharLateralGravar === 'function' && falharLateralGravar(nome)) {
        throw new Error('disco lateral travou');
      }
      arquivos.set(`sidechats/${nome}`, String(args.texto || ''));
      return null;
    }
    if (comando === 'casca_lateral_antiga_ler') return arquivos.get('sidechats.json') ?? null;
    if (comando === 'casca_lateral_antiga_remover') { arquivos.delete('sidechats.json'); return true; }
    if (comando === 'casca_tutor_pasta_conversa') return `/tmp/casca/runtime/opencode-workspaces/${String(args.id || '')}`;
    if (comando === 'casca_mesa_mcp_registrar') {
      if (typeof registroMcpHost === 'function') return registroMcpHost(args);
      return {status: 200, connected: true};
    }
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
    sessaoPrincipal: () => ({id: 'ses_local_1', path: 'tutor/ses_local_1', courseId: 'curso-b1'}),
    historicoPrincipal: historicoPrincipal || (async () => []),
    estudoAtual: () => ({title: '', xopp: ''}),
    estudoDesligado: () => true,
    nomeCurso: () => '',
    caminhosAutorizados: () => [],
    xoppPermitido: () => false,
    idioma: () => 'pt-BR',
    modeloPrincipal: () => 'opencode/deepseek-v4.1-flash-free',
    tradutorPrincipalOcupado: () => false,
    cartao: () => ({metodos: {cardList: async () => []}}),
    definirSessaoCartaoForcada: () => {},
    uuid: () => `00000000-0000-4000-8000-${String(++contadorIds).padStart(12, '0')}`,
    registrarLogFiel: (/** @type {string} */ area, /** @type {string} */ level, /** @type {string} */ msg) => {
      logs.push({area, level, msg});
    },
  });
  return {lateral, logs, arquivos, http};
}

/** @param {string} id @param {string} nativePath @param {Record<string, any>} delivery */
function descritorLateralDisco(id, nativePath, delivery) {
  return {
    schemaVersion: 1, id, engine: 'opencode', courseId: 'curso-b1', mainSession: 'tutor/ses_local_1',
    createdAt: 1, updatedAt: 1, draft: '', messages: [], delivery,
    context: {mainSession: 'tutor/ses_local_1', refs: [], study: {title: '', xopp: ''}, at: 1, digest: '', key: 'k'},
    contextDeliveredKey: '', claude: nativePath,
  };
}

test('logs 1.5.3 lateral: histórico do principal ilegível grava sidechat/info e a abertura continua (sidechat-host.cjs:49)', async () => {
  const ambiente = montarLateral({
    historicoPrincipal: async () => { throw new Error('descritor indisponível'); },
  });
  const aberto = await ambiente.lateral.metodos.sidechatOpen({fresh: true, refs: []});
  assert.ok(aberto?.id, 'a abertura do lateral não falha por causa do histórico');
  await microtarefas();
  assert.deepEqual(ambiente.logs, [
    {area: 'sidechat', level: 'info', msg: 'histórico do principal ilegível: descritor indisponível'},
  ]);
});

test('logs 1.5.3 lateral: recuperação da entrega nativa que falha grava sidechat/info (sidechat-host.cjs:100; sidechat-manager.cjs:355)', async () => {
  const id = 'sc-44444444-4444-4444-8444-444444444444';
  const uuidNativo = '55555555-5555-4555-8555-555555555555';
  const nomeNativo = `opencode-${uuidNativo}.json`;
  const arquivos = new Map([
    [`sidechats/${id}.json`, JSON.stringify(descritorLateralDisco(id, `/tmp/casca/conversations/${nomeNativo}`, {id: 'msg_rec', status: 'accepted'}))],
    [`conversations/${nomeNativo}`, '{corrompido'],
  ]);
  const ambiente = montarLateral({arquivos});
  const lido = await ambiente.lateral.metodos.sidechatRead({id});
  assert.equal(lido?.id, id);
  assert.deepEqual(ambiente.logs, [
    {area: 'sidechat', level: 'info', msg: `falha ao recuperar a entrega nativa de ${id}: Descritor de sessão inválido: ${nomeNativo}`},
  ]);
});

test('logs 1.5.3 lateral: falha ao guardar incerteza na recuperação grava sidechat/info (sidechat-host.cjs:100; sidechat-manager.cjs:364)', async () => {
  const id = 'sc-66666666-6666-4666-8666-666666666666';
  const uuidNativo = '77777777-7777-4777-8777-777777777777';
  const nomeNativo = `opencode-${uuidNativo}.json`;
  const nativo = {
    schemaVersion: 1, engine: 'opencode', id: uuidNativo, nativeSessionId: null, nativeEstablished: false,
    courseId: 'curso-b1', started: 1, preview: '', messages: [],
    delivery: {id: 'msg_rec', status: 'uncertain'},
  };
  const arquivos = new Map([
    [`sidechats/${id}.json`, JSON.stringify(descritorLateralDisco(id, `/tmp/casca/conversations/${nomeNativo}`, {id: 'msg_rec', status: 'accepted'}))],
    [`conversations/${nomeNativo}`, JSON.stringify(nativo)],
  ]);
  const ambiente = montarLateral({arquivos, falharLateralGravar: (nome) => nome === `${id}.json`});
  const lido = await ambiente.lateral.metodos.sidechatRead({id});
  assert.equal(lido?.id, id);
  assert.deepEqual(ambiente.logs, [
    {area: 'sidechat', level: 'info', msg: `falha ao guardar incerteza de ${id}: disco lateral travou`},
  ]);
});

test('logs 1.5.3 lateral: falha ao guardar incerteza ao suspender grava sidechat/info (sidechat-host.cjs:100; sidechat-manager.cjs:212)', async () => {
  /** @type {() => void} */
  let chegouPrompt = () => {};
  const noPrompt = new Promise((resolver) => { chegouPrompt = () => resolver(undefined); });
  /** @type {() => void} */
  let liberar = () => {};
  const portao = new Promise((resolver) => { liberar = resolver; });
  let falharAgora = false;
  const ambiente = montarLateral({
    falharLateralGravar: () => falharAgora,
    sobreHttp: async (metodo, rota) => {
      if (metodo === 'POST' && rota.endsWith('/prompt')) {
        chegouPrompt();
        await portao;
        return {status: 200, payload: {data: {type: 'user', id: 'msg_side'}}};
      }
      return undefined;
    },
  });
  const aberta = await ambiente.lateral.metodos.sidechatOpen({refs: []});
  const envio = ambiente.lateral.metodos.sidechatPrompt({id: aberta.id, text: 'em voo'});
  await noPrompt;
  falharAgora = true;
  await ambiente.lateral.suspender();
  liberar();
  await envio;
  await microtarefas();
  assert.deepEqual(ambiente.logs, [
    {area: 'sidechat', level: 'info', msg: `falha ao guardar incerteza de ${aberta.id}: disco lateral travou`},
  ]);
});

test('logs 1.5.3 lateral: desk_warn do lateral não grava rpc (só a ponte principal grava; tutor-bridge-host.cjs:79)', async () => {
  const eventos = [];
  const ambiente = montarLateral({
    registroMcpHost: () => ({status: 500, connected: false}),
  });
  ambiente.lateral.assinar((carga) => eventos.push(carga));
  const aberta = await ambiente.lateral.metodos.sidechatOpen({refs: []});
  await ambiente.lateral.metodos.sidechatWarm({id: aberta.id});
  await microtarefas();
  const aviso = eventos.find((carga) => carga?.event?.type === 'desk_warn');
  assert.ok(aviso, 'o desk_warn do lateral chega ao renderer lateral');
  assert.equal(aviso.event.code, 'OPENCODE_MCP_FAILED');
  assert.equal(aviso.event.message, mensagemFalhaMcp('500'));
  assert.deepEqual(ambiente.logs.filter((linha) => linha.area === 'rpc'), []);
});
