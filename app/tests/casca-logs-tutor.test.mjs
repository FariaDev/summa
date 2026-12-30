// @ts-check
/* Logs fiéis da 1.5.3 que faltavam no porte — tutor:
   - tutor-bridge-host.cjs:79: `desk_warn` da ponte grava rpc/warn com a frase
     do catálogo traduzida para o log (pt-BR), como `logText` fiel;
   - tutor-bridge-host.cjs:105: `Ponte do tutor parada: ${reason}` (tutor/info);
   - tutor-session-ipc.cjs:98: `Chamada ao tutor descartada: ${why} (...).` ou
     `Chamada ao tutor falhou: ...` (desk/info);
   - tutor-session-ipc.cjs:106: `Chamada ao tutor cancelada pela pessoa.`
     (desk/info);
   - opencode-tutor-host.cjs:107: o funil `log(area,line)` grava `opencode/info`
     (aqui o `compactação falhou: ...` do tradutor). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {parseMessage} from '../casca-real/src/i18n.mjs';
import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';

const DIR = '/tmp/casca-logs-tutor';
const CURSO = 'curso-logs-tutor';
const U_A = 'a0000000-0000-4000-8000-000000000001';
const NOME_A = `opencode-${U_A}.json`;
const CAMINHO_A = `${DIR}/conversations/${NOME_A}`;
const SES_A = 'ses_logs_tutor';
const CURSO_B = 'curso-logs-tutor-b';
const U_B = 'b0000000-0000-4000-8000-000000000002';
const NOME_B = `opencode-${U_B}.json`;
const CAMINHO_B = `${DIR}/conversations/${NOME_B}`;
const SES_B = 'ses_logs_tutor_b';
const T = 1700000000000;

/** @returns {{promessa: Promise<void>, resolver: () => void}} */
function diferida() {
  /** @type {() => void} */
  let resolver = () => {};
  const promessa = new Promise((/** @type {(v?: any) => void} */ r) => { resolver = () => r(undefined); });
  return {promessa, resolver};
}

/** @param {number} [voltas] */
async function microtarefas(voltas = 2) {
  for (let i = 0; i < voltas; i += 1) await new Promise((resolver) => setImmediate(resolver));
}

function descritorConversa() {
  return {
    schemaVersion: 1, engine: 'opencode', id: U_A, nativeSessionId: SES_A, nativeEstablished: true,
    courseId: CURSO, started: T, preview: 'fala da A',
    messages: [{role: 'user', content: [{type: 'text', text: 'fala da A'}]}],
  };
}

function configDuasMaterias() {
  return {
    vaultPath: '', runtimePath: '', piPath: '', claudePath: '', xournalPath: '', opencodePath: '',
    courses: [
      {id: CURSO, name: 'Curso Logs', path: '/tmp/curso-logs'},
      {id: CURSO_B, name: 'Curso Logs B', path: '/tmp/curso-logs-b'},
    ],
    hiddenCourses: [], desk: {panels: {}},
  };
}

function estadoDuasMaterias() {
  return {
    courseId: CURSO, activeCourseId: CURSO, session: CAMINHO_A,
    courseStates: {
      [CURSO]: {session: CAMINHO_A, sessions: [{path: CAMINHO_A, started: T, preview: 'fala da A'}]},
      [CURSO_B]: {session: CAMINHO_B, sessions: [{path: CAMINHO_B, started: T + 1000, preview: 'fala da B'}]},
    },
  };
}

function conversasDuasMaterias() {
  return new Map([
    [NOME_A, JSON.stringify(descritorConversa())],
    [NOME_B, JSON.stringify({
      ...descritorConversa(), id: U_B, nativeSessionId: SES_B, courseId: CURSO_B,
      started: T + 1000, preview: 'fala da B',
      messages: [{role: 'user', content: [{type: 'text', text: 'fala da B'}]}],
    })],
  ]);
}

/**
 * @param {{sufixo: string, falharSubida?: string,
 *   hookHttp?: (chamada: {metodo: string, rota: string, corpo: any}) => Promise<any> | any,
 *   hookInvoke?: (comando: string, args: any) => Promise<any> | any,
 *   config?: any, estadoInicial?: any, conversas?: Map<string, string>,
 *   tutorFake?: boolean, tutorReal?: boolean, tutorBinario?: string}} opcoes
 */
async function subirCasca({
  sufixo, falharSubida = '', hookHttp = null, hookInvoke = null,
  config = null, estadoInicial = null, conversas = null,
  tutorFake = true, tutorReal = false, tutorBinario = '/fake/opencode',
}) {
  const mapaConversas = conversas || new Map([[NOME_A, JSON.stringify(descritorConversa())]]);
  const estadoBase = estadoInicial || {
    courseId: CURSO, activeCourseId: CURSO, session: CAMINHO_A,
    courseStates: {[CURSO]: {session: CAMINHO_A, sessions: [{path: CAMINHO_A, started: T, preview: 'fala da A'}]}},
  };
  let estadoJson = JSON.stringify(estadoBase);
  let configAtual = JSON.parse(JSON.stringify(config || {
    vaultPath: '', runtimePath: '', piPath: '', claudePath: '', xournalPath: '', opencodePath: '',
    courses: [{id: CURSO, name: 'Curso Logs', path: '/tmp/curso-logs'}],
    hiddenCourses: [], desk: {panels: {}},
  }));
  const cenario = {tutorBinario, escolhaExecutavel: ''};
  /** @type {Map<string, string>} */
  const estudo = new Map();
  /** @type {Array<{area: string, level: string, msg: string}>} */
  const logs = [];
  /** @type {Map<string, (carga: any) => void>} */
  const ouvintes = new Map();
  /** @type {Map<string, {id: string, messages: any[]}>} */
  const sessoesServidor = new Map([[SES_A, {id: SES_A, messages: []}]]);

  /**
   * @param {string} metodo @param {string} rota @param {any} corpo
   * @returns {Promise<{status: number, payload: any}>}
   */
  async function responderHttp(metodo, rota, corpo) {
    if (metodo === 'POST' && rota === '/api/session') {
      const id = typeof corpo?.id === 'string' && corpo.id ? corpo.id : `ses_nova_${sessoesServidor.size + 1}`;
      if (!sessoesServidor.has(id)) sessoesServidor.set(id, {id, messages: []});
      return {status: 200, payload: {data: {id}}};
    }
    if (metodo === 'GET' && rota === '/api/model') {
      return {status: 200, payload: {data: [{id: 'modelo-logs', providerID: 'opencode', name: 'Modelo Logs',
        capabilities: {input: ['text']}, variants: [], cost: [{input: 0, output: 0}], limit: {context: 100000}}]}};
    }
    if (metodo === 'GET' && rota === '/api/model/default') {
      return {status: 200, payload: {data: {id: 'modelo-logs', providerID: 'opencode'}}};
    }
    if (metodo === 'GET' && (rota.startsWith('/api/integration') || rota.startsWith('/api/command'))) {
      return {status: 200, payload: {data: []}};
    }
    if (metodo === 'GET' && rota.startsWith('/api/mcp')) {
      return {status: 200, payload: {data: [{name: 'mesa', status: 'connected'}]}};
    }
    if (metodo === 'PUT' && rota.includes('/mcp')) return {status: 200, payload: {data: {}}};
    if (rota.startsWith('/api/experimental/session/')) {
      if (metodo === 'GET') return {status: 200, payload: {data: []}};
      return {status: 200, payload: {data: {}}};
    }
    const casa = /^\/api\/session\/([^/]+)(\/.*)?$/.exec(rota.split('?')[0]);
    if (casa) {
      const id = decodeURIComponent(casa[1]);
      const cauda = casa[2] || '';
      const sessao = sessoesServidor.get(id);
      if (!sessao) return {status: 404, payload: {_tag: 'SessionNotFound'}};
      if (metodo === 'GET' && cauda === '') return {status: 200, payload: {data: {id}}};
      if (metodo === 'GET' && cauda === '/message') return {status: 200, payload: {data: sessao.messages}};
      if (metodo === 'POST' && cauda === '/model') return {status: 204, payload: null};
      if (metodo === 'POST' && cauda === '/prompt') {
        return {status: 200, payload: {data: {type: 'user', id: corpo?.id || 'msg_logs'}}};
      }
      return {status: 200, payload: {data: {}}};
    }
    return {status: 404, payload: null};
  }

  globalThis.__summaB7 = {nucleos, ajudantes};
  globalThis.window = globalThis;
  Object.defineProperty(globalThis, 'navigator', {value: {language: 'pt-BR', languages: ['pt-BR']}, configurable: true});
  globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
  globalThis.__TAURI__ = {
    event: {
      listen: async (/** @type {string} */ canal, /** @type {(evento: any) => void} */ fn) => {
        ouvintes.set(canal, fn);
        return () => {};
      },
    },
  };
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      if (hookInvoke) {
        const respostaHook = await hookInvoke(comando, args);
        if (respostaHook !== undefined) return respostaHook;
      }
      if (comando === 'casca_config') {
        return {dir: DIR, estadoJson, pdf: null, medir: false, tutorFake, tutorReal,
          tutorBinario: cenario.tutorBinario, tutorVersaoAntiga: '', capturarDisponivel: true, platform: 'darwin'};
      }
      if (comando === 'casca_desk_log') {
        logs.push({area: String(args.area || ''), level: String(args.level || ''), msg: String(args.mensagem || '')});
        return null;
      }
      if (comando === 'registrar_log') return null;
      if (comando === 'casca_gravar_estado') { estadoJson = String(args?.estadoJson || '{}'); return null; }
      if (comando === 'casca_conversa_ler') return mapaConversas.get(String(args?.nome || '')) ?? null;
      if (comando === 'casca_conversa_gravar') {
        mapaConversas.set(String(args?.nome || ''), String(args?.texto || ''));
        return `${DIR}/conversations/${String(args?.nome || '')}`;
      }
      if (comando === 'casca_conversa_turno_ler') return null;
      if (comando === 'casca_conversa_turno_remover') return false;
      if (comando === 'casca_estudo_ler') return estudo.get(String(args?.nome || '')) ?? null;
      if (comando === 'casca_estudo_gravar') { estudo.set(String(args?.nome || ''), String(args?.texto || '')); return null; }
      if (comando === 'casca_config_ler') {
        return {existe: true, vault_existe: false, config: JSON.parse(JSON.stringify(configAtual))};
      }
      if (comando === 'casca_config_gravar') {
        try { configAtual = JSON.parse(String(args?.configJson || '{}')); } catch { /* mantém */ }
        return {ok: true};
      }
      if (comando === 'casca_escolher') return {caminho: cenario.escolhaExecutavel, nativo: false};
      if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
      if (comando === 'casca_retomada_ler') return null;
      if (comando === 'casca_tutor_subir') {
        if (falharSubida) throw new Error(falharSubida);
        return 'http://127.0.0.1:54321';
      }
      if (comando === 'casca_tutor_sse_abrir' || comando === 'casca_tutor_parar') return null;
      if (comando === 'casca_tutor_pasta_conversa') return `${DIR}/runtime/opencode-workspaces/${String(args?.id || '')}`;
      if (comando === 'casca_mesa_mcp_registrar') return {status: 200, connected: true};
      if (comando === 'casca_tutor_perfil') return [];
      if (comando === 'casca_lateral_listar') return [];
      if (comando === 'casca_lateral_ler') return null;
      if (comando === 'casca_lateral_gravar') return null;
      if (comando === 'casca_tutor_http') {
        let corpo = null;
        try { corpo = typeof args?.corpo === 'string' && args.corpo ? JSON.parse(args.corpo) : args?.corpo ?? null; } catch { corpo = null; }
        const chamada = {metodo: String(args?.metodo || ''), rota: String(args?.rota || ''), corpo};
        if (hookHttp) {
          const respostaHook = await hookHttp(chamada);
          if (respostaHook !== undefined) return respostaHook;
        }
        return responderHttp(chamada.metodo, chamada.rota, chamada.corpo);
      }
      if (comando === 'casca_legado_listar') return [];
      if (comando === 'casca_legado_ler') return null;
      if (comando === 'casca_listar_pdfs' || comando === 'casca_curso_pdfs_listar' || comando === 'casca_curso_notas_listar' || comando === 'casca_livros_listar') return [];
      if (comando === 'casca_caminho_real') return args.caminho;
      if (comando === 'casca_xopp_canonico') return null;
      if (comando === 'casca_barra_modo') return 'system';
      if (comando === 'casca_phone_stop') return null;
      return undefined;
    },
  };
  await import(`../casca-real/shim-boot.mjs?logs-tutor-${sufixo}`);
  const desk = globalThis.window.desk;
  await desk.init();
  return {
    desk, logs, ouvintes, cenario,
    limparLogs: () => { logs.length = 0; },
    estadoAtual: () => JSON.parse(estadoJson),
    emitirSse: (/** @type {string} */ tipo, /** @type {Record<string, unknown>} */ dados) => {
      ouvintes.get('casca-tutor-sse')?.({payload: {type: tipo, data: dados}});
    },
  };
}

test('logs 1.5.3 tutor: desk_warn grava rpc/warn com a frase do catálogo (tutor-bridge-host.cjs:79)', async () => {
  const casca = await subirCasca({sufixo: 'desk-warn'});
  await casca.desk.connect();
  casca.limparLogs();
  casca.emitirSse('session.compaction.ended', {sessionID: SES_A, reason: 'manual', text: 'Resumo.'});
  await microtarefas();
  assert.deepEqual(casca.logs.filter((linha) => linha.area === 'rpc'), [
    {area: 'rpc', level: 'warn', msg: 'A sessão foi resumida para caber no contexto.'},
  ]);
});

test('logs 1.5.3 tutor: connectCancel grava desk/info da pessoa e tutor/info da ponte parada (tutor-session-ipc.cjs:106; tutor-bridge-host.cjs:105)', async () => {
  const chegouModelo = diferida();
  const liberarModelo = diferida();
  let bloqueou = false;
  const casca = await subirCasca({
    sufixo: 'cancelar',
    hookHttp: async (chamada) => {
      if (!bloqueou && chamada.metodo === 'GET' && chamada.rota === '/api/model') {
        bloqueou = true;
        chegouModelo.resolver();
        await liberarModelo.promessa;
      }
    },
  });
  const connect = casca.desk.connect();
  await chegouModelo.promessa;
  casca.limparLogs();
  assert.equal(await casca.desk.connectCancel(), true);
  assert.deepEqual(casca.logs, [
    {area: 'desk', level: 'info', msg: 'Chamada ao tutor cancelada pela pessoa.'},
    {area: 'tutor', level: 'info', msg: 'Ponte do tutor parada: pessoa cancelou a chamada ao tutor'},
  ]);
  liberarModelo.resolver();
  await assert.rejects(connect, (/** @type {any} */ erro) => {
    assert.deepEqual(parseMessage(String(erro?.message || '')), {key: 'tutor.error.cancelled', args: {}});
    return true;
  });
  await microtarefas();
  assert.deepEqual(casca.logs.slice(2), [
    {area: 'desk', level: 'info', msg: 'Chamada ao tutor descartada: pessoa cancelou (Chamada ao tutor cancelada.).'},
  ]);
});

test('logs 1.5.3 tutor: connectCancel sem connect em voo não grava (tutor-session-ipc.cjs:106)', async () => {
  const casca = await subirCasca({sufixo: 'cancelar-sem-voo'});
  casca.limparLogs();
  assert.equal(await casca.desk.connectCancel(), false);
  assert.deepEqual(casca.logs, []);
});

test('logs 1.5.3 tutor: languageRelink grava tutor/info Ponte do tutor parada com o motivo (tutor-bridge-host.cjs:105)', async () => {
  const casca = await subirCasca({sufixo: 'relink-idioma'});
  await casca.desk.connect();
  casca.limparLogs();
  const resultado = await casca.desk.languageRelink();
  assert.deepEqual(resultado, {relinked: true});
  assert.deepEqual(casca.logs.filter((linha) => linha.area === 'tutor'), [
    {area: 'tutor', level: 'info', msg: 'Ponte do tutor parada: idioma do tutor trocado'},
  ]);
});

test('logs 1.5.3 tutor: falha do connect grava desk/info com o texto traduzido (tutor-session-ipc.cjs:98)', async () => {
  const casca = await subirCasca({sufixo: 'connect-falhou', falharSubida: 'falha de rede sintética'});
  casca.limparLogs();
  await assert.rejects(casca.desk.connect(), /falha de rede sintética/);
  assert.deepEqual(casca.logs.filter((linha) => linha.area === 'desk'), [
    {area: 'desk', level: 'info', msg: 'Chamada ao tutor falhou: falha de rede sintética'},
  ]);
});

test('logs 1.5.3 tutor: compactação que falha grava opencode/info pelo funil log (opencode-tutor-host.cjs:107)', async () => {
  const casca = await subirCasca({sufixo: 'opencode-log'});
  await casca.desk.connect();
  casca.limparLogs();
  casca.emitirSse('session.compaction.failed', {sessionID: SES_A, reason: 'manual', error: 'falhou zzz'});
  await microtarefas();
  assert.deepEqual(casca.logs.filter((linha) => linha.area === 'opencode'), [
    {area: 'opencode', level: 'info', msg: 'compactação falhou: falhou zzz'},
  ]);
});

test('logs 1.5.3 tutor: troca de matéria sem ponte grava Ponte do tutor parada (boot-ipc-host.mts:93; tutor-bridge-host.cjs:105)', async () => {
  const casca = await subirCasca({
    sufixo: 'troca-sem-ponte', config: configDuasMaterias(),
    estadoInicial: estadoDuasMaterias(), conversas: conversasDuasMaterias(),
  });
  casca.limparLogs();
  await casca.desk.switchCourse(CURSO_B);
  await microtarefas();
  assert.deepEqual(casca.logs.filter((linha) => linha.area === 'tutor'), [
    {area: 'tutor', level: 'info', msg: `Ponte do tutor parada: troca de matéria para ${CURSO_B}`},
  ]);
});

test('logs 1.5.3 tutor: troca de matéria com ponte OpenCode ociosa grava Ponte do tutor estacionada (boot-ipc-host.mts:93; tutor-bridge-host.cjs:131-137)', async () => {
  const casca = await subirCasca({
    sufixo: 'troca-ociosa', config: configDuasMaterias(),
    estadoInicial: estadoDuasMaterias(), conversas: conversasDuasMaterias(),
  });
  await casca.desk.connect();
  casca.limparLogs();
  await casca.desk.switchCourse(CURSO_B);
  await microtarefas();
  assert.deepEqual(casca.logs.filter((linha) => linha.area === 'tutor'), [
    {area: 'tutor', level: 'info', msg: `Ponte do tutor estacionada: troca de matéria para ${CURSO_B}`},
  ]);
});

test('logs 1.5.3 tutor: troca de matéria com connect em voo grava Ponte do tutor parada (boot-ipc-host.mts:93; tutor-bridge-host.cjs:131-137)', async () => {
  const chegouModelo = diferida();
  const liberarModelo = diferida();
  let bloqueou = false;
  const casca = await subirCasca({
    sufixo: 'troca-subida', config: configDuasMaterias(),
    estadoInicial: estadoDuasMaterias(), conversas: conversasDuasMaterias(),
    hookHttp: async (chamada) => {
      if (!bloqueou && chamada.metodo === 'GET' && chamada.rota === '/api/model') {
        bloqueou = true;
        chegouModelo.resolver();
        await liberarModelo.promessa;
      }
    },
  });
  const connect = casca.desk.connect().catch((erro) => erro);
  await chegouModelo.promessa;
  casca.limparLogs();
  await casca.desk.switchCourse(CURSO_B);
  await microtarefas();
  assert.deepEqual(casca.logs.filter((linha) => linha.area === 'tutor'), [
    {area: 'tutor', level: 'info', msg: `Ponte do tutor parada: troca de matéria para ${CURSO_B}`},
  ]);
  liberarModelo.resolver();
  await connect;
  await microtarefas();
  /* A troca muda a conversa corrente (`live.session!==sessionAtStart`, :95):
     é "sessão mudou", não "ponte trocada". */
  assert.deepEqual(casca.logs.filter((linha) => linha.area === 'desk'), [
    {area: 'desk', level: 'info', msg: 'Chamada ao tutor descartada: sessão mudou durante a subida (Chamada ao tutor cancelada.).'},
  ]);
});

test('logs 1.5.3 tutor: salvar configuração com binário novo não grava relink das ferramentas (boot-ipc-host.mts:153; main.cjs:434)', async () => {
  const casca = await subirCasca({sufixo: 'salvar-config', tutorFake: false, tutorReal: true});
  await casca.desk.connect();
  casca.cenario.escolhaExecutavel = '/novo/opencode';
  const escolhido = await casca.desk.pickExecutable('opencode');
  assert.equal(escolhido, '/novo/opencode');
  const dados = await casca.desk.getConfig();
  casca.cenario.tutorBinario = '/novo/opencode';
  casca.limparLogs();
  await casca.desk.saveConfig({...dados.config, opencodePath: escolhido});
  await microtarefas();
  assert.deepEqual(casca.logs.filter((linha) => linha.area === 'tutor'), [
    {area: 'tutor', level: 'info', msg: 'Ponte do tutor parada: configuração salva'},
  ]);
});

test('logs 1.5.3 tutor: cancelar e logo trocar de matéria mantém o motivo da tentativa (tutor-session-ipc.cjs:94-98,106-107)', async () => {
  const chegouModelo = diferida();
  const liberarModelo = diferida();
  let bloqueou = false;
  const casca = await subirCasca({
    sufixo: 'cancelar-troca', config: configDuasMaterias(),
    estadoInicial: estadoDuasMaterias(), conversas: conversasDuasMaterias(),
    hookHttp: async (chamada) => {
      if (!bloqueou && chamada.metodo === 'GET' && chamada.rota === '/api/model') {
        bloqueou = true;
        chegouModelo.resolver();
        await liberarModelo.promessa;
      }
    },
  });
  const connect = casca.desk.connect().catch((erro) => erro);
  await chegouModelo.promessa;
  casca.limparLogs();
  assert.equal(await casca.desk.connectCancel(), true);
  await casca.desk.switchCourse(CURSO_B);
  liberarModelo.resolver();
  const erro = await connect;
  await microtarefas();
  assert.deepEqual(parseMessage(String(erro?.message || '')), {key: 'tutor.error.cancelled', args: {}});
  assert.deepEqual(casca.logs.filter((linha) => linha.area === 'desk'), [
    {area: 'desk', level: 'info', msg: 'Chamada ao tutor cancelada pela pessoa.'},
    {area: 'desk', level: 'info', msg: 'Chamada ao tutor descartada: pessoa cancelou (Chamada ao tutor cancelada.).'},
  ]);
});

test('logs 1.5.3 tutor: connect com ponte já obtida e trocada na mesma sessão grava ponte trocada; sem ponte ainda cai em falhou (tutor-session-ipc.cjs:90-98)', async () => {
  const chegouModelo = diferida();
  const liberarModelo = diferida();
  let bloqueou = false;
  const casca = await subirCasca({
    sufixo: 'ponte-trocada',
    hookHttp: async (chamada) => {
      if (!bloqueou && chamada.metodo === 'GET' && chamada.rota === '/api/model') {
        bloqueou = true;
        chegouModelo.resolver();
        await liberarModelo.promessa;
      }
    },
  });
  const connect = casca.desk.connect().catch((erro) => erro);
  await chegouModelo.promessa;
  casca.limparLogs();
  const relink = await casca.desk.languageRelink();
  assert.deepEqual(relink, {relinked: true});
  liberarModelo.resolver();
  await connect;
  await microtarefas();
  assert.deepEqual(casca.logs.filter((linha) => linha.area === 'desk'), [
    {area: 'desk', level: 'info', msg: 'Chamada ao tutor descartada: ponte trocada durante a subida (Chamada ao tutor cancelada.).'},
  ]);

  const chegouSubida = diferida();
  const liberarSubida = diferida();
  let bloqueouSubida = false;
  const semPonte = await subirCasca({
    sufixo: 'ponte-ausente',
    hookInvoke: async (comando) => {
      if (comando === 'casca_tutor_subir' && !bloqueouSubida) {
        bloqueouSubida = true;
        chegouSubida.resolver();
        await liberarSubida.promessa;
        return 'http://127.0.0.1:54321';
      }
      return undefined;
    },
  });
  const dados = await semPonte.desk.getConfig();
  const connectSemPonte = semPonte.desk.connect().catch((erro) => erro);
  await chegouSubida.promessa;
  semPonte.limparLogs();
  await semPonte.desk.saveConfig({...dados.config});
  liberarSubida.resolver();
  await connectSemPonte;
  await microtarefas();
  assert.deepEqual(semPonte.logs.filter((linha) => linha.area === 'desk'), [
    {area: 'desk', level: 'info', msg: 'Chamada ao tutor falhou: Chamada ao tutor cancelada.'},
  ]);
});

test('lateral: flush do turno que falha não perde o histórico já gravado nem grava linha (service.cjs:265-276; sidechat-host.cjs:31-49)', async () => {
  let falharGravacaoPrincipal = false;
  /** @type {string[]} */
  const laterais = [];
  const casca = await subirCasca({
    sufixo: 'lateral-flush',
    hookInvoke: async (comando, args) => {
      if (falharGravacaoPrincipal && comando === 'casca_conversa_gravar' && args?.nome === NOME_A) {
        throw new Error('disco principal travou');
      }
      if (comando === 'casca_lateral_gravar') laterais.push(String(args?.texto || ''));
      return undefined;
    },
  });
  await casca.desk.connect();
  await casca.desk.prompt({text: 'Pergunta com flush', attemptId: 't-lateral-flush'});
  falharGravacaoPrincipal = true;
  casca.limparLogs();
  const aberto = await casca.desk.sidechatOpen({fresh: true, refs: []});
  assert.ok(aberto?.id, 'o lateral abre');
  await microtarefas();
  assert.ok(laterais.some((texto) => texto.includes('fala da A')), 'o contexto do lateral leva o histórico já gravado');
  assert.deepEqual(casca.logs.filter((linha) => linha.area === 'sidechat'), [], 'a 1.5.3 engole a falha do flush');
});

test('logs 1.5.3 lateral: desk_warn do lateral pela fiação real não grava rpc (só a ponte principal grava; tutor-bridge-host.cjs:79)', async () => {
  const eventos = [];
  let avisou = false;
  const casca = await subirCasca({
    sufixo: 'lateral-desk-warn',
    hookInvoke: async (comando) => {
      if (comando === 'casca_mesa_mcp_registrar') {
        avisou = true;
        return {status: 500, connected: false};
      }
      return undefined;
    },
  });
  casca.desk.onSidechatEvent((carga) => eventos.push(carga));
  const aberto = await casca.desk.sidechatOpen({fresh: true, refs: []});
  await casca.desk.sidechatWarm({id: aberto.id});
  await microtarefas();
  assert.equal(avisou, true, 'o MCP do lateral falhou no teste');
  assert.ok(eventos.some((carga) => carga?.event?.type === 'desk_warn' && carga.event.code === 'OPENCODE_MCP_FAILED'));
  assert.deepEqual(casca.logs.filter((linha) => linha.area === 'rpc'), []);
});

test('logs 1.5.3 motivos: biblioteca abre conversa antiga de outra matéria numa troca só (session-library-host.cjs:99,87)', async () => {
  const idAntigo = 'c0000000-0000-4000-8000-000000000003';
  const relativo = `conversations/claude-${idAntigo}.json`;
  const antigo = JSON.stringify({
    schemaVersion: 1, engine: 'claude', id: idAntigo, nativeSessionId: idAntigo, nativeEstablished: true,
    courseId: CURSO_B, started: T + 2000, preview: 'fala antiga da B',
    messages: [{role: 'user', content: [{type: 'text', text: 'fala antiga da B'}]}],
  });
  const casca = await subirCasca({
    sufixo: 'biblioteca-antiga', config: configDuasMaterias(),
    estadoInicial: estadoDuasMaterias(), conversas: conversasDuasMaterias(),
    hookInvoke: async (comando, args) => {
      if (comando === 'casca_legado_listar' && args?.pasta === 'conversations') {
        return [relativo];
      }
      if (comando === 'casca_legado_ler' && args?.relativo === relativo) return antigo;
      return undefined;
    },
  });
  const linhas = await casca.desk.libraryChats();
  const alvo = linhas.find((/** @type {any} */ linha) => linha.engine === 'claude' && linha.courseId === CURSO_B);
  assert.ok(alvo, `conversa antiga na biblioteca: ${JSON.stringify(linhas)}`);
  casca.limparLogs();
  await casca.desk.libraryChatOpen(alvo.id);
  await microtarefas();
  assert.equal(casca.estadoAtual().courseId, CURSO_B);
  assert.deepEqual(casca.logs.filter((linha) => linha.area === 'tutor'), [
    {area: 'tutor', level: 'info', msg: 'Ponte do tutor parada: abrir conversa de outra matéria'},
    {area: 'tutor', level: 'info', msg: 'Ponte do tutor parada: abrir conversa da matéria'},
  ]);
});
