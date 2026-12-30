// @ts-check
/* Restauro de backup pela fiação real do shim (`desk.backupRestoreApply` →
   `backup-shim.mjs:328` → `invalidarConnect` → `shim-boot.mjs:1048` →
   `apoio-shim.mjs:806-813` → `aoPararPonte` (`shim-boot.mjs:5656`) →
   `invalidarEscopoAtividade(true)` (`shim-boot.mjs:796`)), como o
   `stopBridge('restauração de backup', {keepStarting:false})` da fiel
   (`study-backup-host.cjs:43`; `main.cjs:271`; `tutor-bridge-host.cjs:104-110`).

   Com um connect em voo e o escopo de atividade aberto, o restauro:
   - cancela o connect (a promessa velha rejeita com `tutor.error.cancelled`);
   - invalida o escopo de atividade (scopeRef novo; o antigo não vale mais);
   - não deixa a conversa anterior ser gravada depois do restauro, mesmo
     depois de liberar a resposta HTTP que o connect esperava. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {ConversasNativasFake} from '../testes-fakes/fake-conversas.mjs';
import {criarLojaAtividadesFake} from './apoio-loja-atividades-fake.mjs';
import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {parseMessage} from '../casca-real/src/i18n.mjs';

const DIR = '/sintetico';
const CURSO = {id: 'curso-restauro', name: 'Matéria sintética restaurada', path: '/sintetico/restaurada'};
const U_A = 'a0000000-0000-4000-8000-000000000001';
const U_B = 'b0000000-0000-4000-8000-000000000002';
const NOME_A = `opencode-${U_A}.json`;
const NOME_B = `opencode-${U_B}.json`;
const CAMINHO_A = `${DIR}/conversations/${NOME_A}`;
const CAMINHO_B = `${DIR}/conversations/${NOME_B}`;
const SES_A = 'ses_antiga_A';
const SES_B = 'ses_restaurada_B';

/** @returns {{promessa: Promise<void>, resolver: () => void}} */
function diferida() {
  /** @type {() => void} */
  let resolver = () => {};
  const promessa = new Promise((/** @type {(v?: any) => void} */ r) => { resolver = () => r(undefined); });
  return {promessa, resolver};
}

/** @param {number} ms @returns {Promise<void>} */
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

/** @param {string} id @param {string} ses @param {string} texto */
function descritorConversa(id, ses, texto) {
  return {
    schemaVersion: 1, engine: 'opencode', id, nativeSessionId: ses, nativeEstablished: true,
    courseId: CURSO.id, started: 1700000000000, preview: texto,
    messages: [{role: 'user', content: [{type: 'text', text: texto}]}],
  };
}

async function subirCascaDeRestauro({sufixo, estadoInicial, estadoDoBackup, conversas, aoBloquearModelo}) {
  let estadoJson = JSON.stringify(estadoInicial);
  const lojaAtividades = criarLojaAtividadesFake({runtime: DIR});
  /** @type {Map<string, string>} */
  const estudo = new Map();
  /** @type {Array<{comando: string, args: any}>} */
  const escritas = [];
  /** @type {Array<{metodo: string, rota: string, corpo: any}>} */
  const chamadasHttp = [];
  let aplicouRestauro = false;
  const respondidas = new Map([
    /* A conversa A tem, no servidor, um histórico diferente do descritor: se
       o connect antigo não fosse cancelado, `abrirHistoricoDaSessao` gravaria
       o descritor A depois do restauro. */
    [SES_A, [{id: 'msg_antiga_1', type: 'assistant', content: [{type: 'text', text: 'resposta antiga'}]}]],
    [SES_B, []],
  ]);
  /**
   * @param {string} metodo @param {string} rota @param {any} corpo
   * @returns {Promise<{status: number, payload: any}>}
   */
  async function responderHttp(metodo, rota, corpo) {
    if (metodo === 'POST' && rota === '/api/session') {
      const id = typeof corpo?.id === 'string' && corpo.id ? corpo.id : `ses_nova_${respondidas.size + 1}`;
      if (!respondidas.has(id)) respondidas.set(id, []);
      return {status: 200, payload: {data: {id}}};
    }
    if (metodo === 'GET' && rota === '/api/model') {
      return {status: 200, payload: {data: [{id: 'modelo-restauro', providerID: 'opencode', name: 'Modelo Restauro',
        capabilities: {input: ['text']}, variants: [], cost: [{input: 0, output: 0}], limit: {context: 100000}}]}};
    }
    if (metodo === 'GET' && rota === '/api/model/default') {
      return {status: 200, payload: {data: {id: 'modelo-restauro', providerID: 'opencode'}}};
    }
    if (metodo === 'GET' && (rota.startsWith('/api/integration') || rota.startsWith('/api/command'))) {
      return {status: 200, payload: {data: []}};
    }
    if (metodo === 'GET' && rota.startsWith('/api/mcp')) return {status: 200, payload: {data: [{name: 'mesa', status: 'connected'}]}};
    if (metodo === 'PUT' && rota.includes('/mcp')) return {status: 200, payload: {data: {}}};
    if (metodo === 'DELETE' && rota.includes('/instructions/')) return {status: 200, payload: {data: {}}};
    const casa = /^\/api\/experimental\/session\/([^/]+)\/instructions\/entries(?:\/([^/?]+))?/.exec(rota.split('?')[0]);
    if (casa) {
      if (metodo === 'PUT') return {status: 200, payload: {data: {}}};
      if (metodo === 'GET') return {status: 200, payload: {data: []}};
      return {status: 200, payload: {data: {}}};
    }
    const sessao = /^\/api\/session\/([^/]+)(\/.*)?$/.exec(rota.split('?')[0]);
    if (sessao) {
      const id = decodeURIComponent(sessao[1]);
      const cauda = sessao[2] || '';
      if (!respondidas.has(id)) return {status: 404, payload: {_tag: 'SessionNotFound'}};
      if (metodo === 'GET' && cauda === '') return {status: 200, payload: {data: {id}}};
      if (metodo === 'GET' && cauda === '/message') {
        return {status: 200, payload: {data: respondidas.get(id)}};
      }
      return {status: 200, payload: {data: {}}};
    }
    return {status: 404, payload: null};
  }

  globalThis.__summaB7 = {nucleos, ajudantes};
  globalThis.window = globalThis;
  Object.defineProperty(globalThis, 'navigator', {value: {language: 'pt-BR', languages: ['pt-BR']}, configurable: true});
  globalThis.location = {search: '', href: 'tauri://localhost/casca.html'};
  globalThis.__TAURI__ = {event: {listen: async () => () => {}}};
  globalThis.__TAURI_INTERNALS__ = {
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
      if (conversas.atende(comando)) {
        if (comando === 'casca_conversa_gravar') escritas.push({comando, args: JSON.parse(JSON.stringify(args))});
        return conversas.invoke(comando, args);
      }
      if (comando === 'casca_config') {
        return {dir: DIR, platform: 'darwin', estadoJson, medir: false, pdf: null, livre: false,
          tutorFake: true, tutorReal: false, tutorBinario: '/fake/opencode', tutorVersaoAntiga: '',
          capturarDisponivel: false, systemLocale: 'pt-BR'};
      }
      if (comando === 'casca_config_ler') return {existe: true, config: {courses: [CURSO]}, vault_existe: false};
      if (comando === 'casca_config_gravar') return {ok: true};
      if (comando === 'casca_barra_modo') return 'system';
      if (comando === 'casca_gravar_estado') {
        escritas.push({comando, args: {estadoJson: String(args.estadoJson || '')}});
        estadoJson = String(args.estadoJson || '{}');
        return null;
      }
      if (comando === 'casca_copia_config_ler') return {destination: '/sintetico/backup'};
      if (comando === 'casca_copia_guardar_destino') return args.alvo;
      if (comando === 'casca_copia_preparar') {
        return {planId: args.planId, snapshotId: args.versaoId, snapshotCreated: '2026-01-01T00:00:00.000Z',
          materials: [], replaced: [], created: [], external: [], warnings: []};
      }
      if (comando === 'casca_copia_confirmar_restauracao') return true;
      if (comando === 'casca_copia_aplicar') {
        aplicouRestauro = true;
        estadoJson = JSON.stringify(estadoDoBackup);
        return {applied: true};
      }
      if (comando === 'casca_copia_status_ler') {
        return {available: true, lastBackupAt: '', lastSnapshotId: '', lastError: '', lastResult: null,
          auto: {attemptedAt: '', snapshotId: '', error: ''}, gitError: '', gitAt: ''};
      }
      if (comando === 'casca_copia_listar') return [];
      if (comando === 'casca_copia_atividade') return 0;
      if (comando === 'casca_estudo_ler') return estudo.get(String(args.nome || '')) ?? null;
      if (comando === 'casca_estudo_gravar') {
        escritas.push({comando, args: {nome: String(args.nome || ''), texto: String(args.texto || '')}});
        estudo.set(String(args.nome || ''), String(args.texto || ''));
        return null;
      }
      if (comando === 'casca_atividade_doc_gravar') return null;
      if (comando && comando.startsWith('casca_atividade_loja_')) return lojaAtividades.invoke(comando, args);
      if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
      if (comando === 'casca_retomada_ler') return null;
      if (comando === 'casca_caminho_real') return args.caminho;
      if (comando === 'casca_xopp_canonico') return null;
      if (comando === 'casca_listar_pdfs' || comando === 'casca_curso_pdfs_listar' || comando === 'casca_curso_notas_listar' || comando === 'casca_livros_listar') return [];
      if (comando === 'casca_stat_simples') return null;
      if (comando === 'casca_tutor_subir') return 'http://127.0.0.1:54321';
      if (comando === 'casca_tutor_sse_abrir') return undefined;
      if (comando === 'casca_tutor_pasta_conversa') return `${DIR}/runtime/opencode-workspaces/${String(args.id || '')}`;
      if (comando === 'casca_mesa_mcp_registrar') return {status: 200, connected: true};
      if (comando === 'casca_tutor_http') {
        const metodo = String(args.metodo || '');
        const rota = String(args.rota || '');
        let corpo = null;
        try { corpo = typeof args.corpo === 'string' && args.corpo ? JSON.parse(args.corpo) : args.corpo ?? null; } catch { corpo = null; }
        const chamada = {metodo, rota, corpo};
        chamadasHttp.push(chamada);
        if (aoBloquearModelo && metodo === 'GET' && rota === '/api/model') {
          await aoBloquearModelo();
        }
        return responderHttp(metodo, rota, corpo);
      }
      if (comando === 'casca_legado_listar') return [];
      if (comando === 'casca_legado_ler') return null;
      return undefined;
    },
  };
  await import(`../casca-real/shim-boot.mjs?restauro-connect-atividade-${sufixo}`);
  const desk = globalThis.window.desk;
  await desk.init();
  return {
    desk, conversas, escritas, chamadasHttp,
    aplicou: () => aplicouRestauro,
    estadoAtual: () => estadoJson,
    lerEstado: () => JSON.parse(estadoJson),
  };
}

test('restauro: connect em voo é cancelado, escopo de atividade é invalidado e a conversa anterior não grava depois', async () => {
  const conversas = new ConversasNativasFake(DIR);
  /* O backup restaurado mantém a MESMA matéria e conversa (A): só a geração
     do escopo de atividade (`invalidarEscopoAtividade(true)`) pode mudar o
     scopeRef; sem `aoPararPonte` o escopo antigo continuaria valendo. */
  const descA = descritorConversa(U_A, SES_A, 'fala da A');
  const descB = descritorConversa(U_B, SES_B, 'fala da B');
  conversas.arquivos.set(NOME_A, JSON.stringify(descA));
  conversas.arquivos.set(NOME_B, JSON.stringify(descB));
  const estadoInicial = {
    courseId: CURSO.id, activeCourseId: CURSO.id, session: CAMINHO_A,
    courseStates: {[CURSO.id]: {session: CAMINHO_A, study: {title: '', xopp: ''}}},
  };
  const estadoDoBackup = {
    courseId: CURSO.id, activeCourseId: CURSO.id, session: CAMINHO_A,
    courseStates: {[CURSO.id]: {session: CAMINHO_A, study: {title: 'Estudo restaurado', xopp: ''}}},
  };

  const chegouModelo = diferida();
  const liberarModelo = diferida();
  let bloqueou = false;
  const casca = await subirCascaDeRestauro({
    sufixo: 'principal',
    estadoInicial,
    estadoDoBackup,
    conversas,
    aoBloquearModelo: async () => {
      if (bloqueou) return;
      bloqueou = true;
      chegouModelo.resolver();
      await liberarModelo.promessa;
    },
  });

  /* Escopo de atividade aberto antes do restauro. */
  const escopoAntes = await casca.desk.activityScope();
  assert.equal(escopoAntes.conversationId, CAMINHO_A, 'escopo de atividade da conversa anterior');

  /* Connect em voo (bloqueado no GET /api/model). */
  const connectAntigo = casca.desk.connect();
  let connectSettled = false;
  connectAntigo.then(() => { connectSettled = true; }, () => { connectSettled = true; });
  await chegouModelo.promessa;
  assert.equal(connectSettled, false, 'connect em voo antes do restauro');

  /* Restauro pela fiação real do shim, com o connect ainda em voo. */
  const previa = await casca.desk.backupRestorePreview('snap-sintetico');
  const restaurado = await casca.desk.backupRestoreApply(previa.planId);
  assert.equal(casca.aplicou(), true, 'casca_copia_aplicar rodou');
  assert.equal(restaurado.applied, true);
  assert.equal(restaurado.data?.state?.session, CAMINHO_A, 'estado restaurado mantém a conversa A');
  assert.equal(restaurado.data?.state?.study?.title, 'Estudo restaurado', 'estado restaurado aplicado');

  /* 1. Connect cancelado. */
  liberarModelo.resolver();
  await assert.rejects(
    connectAntigo,
    (/** @type {any} */ erro) => {
      assert.deepEqual(parseMessage(String(erro?.message || '')), {key: 'tutor.error.cancelled', args: {}});
      return true;
    },
    'o connect em voo é cancelado pelo restauro (stopBridge fiel)',
  );

  /* 2. Escopo de atividade invalidado. */
  const escopoDepois = await casca.desk.activityScope();
  assert.equal(escopoDepois.conversationId, escopoAntes.conversationId, 'a conversa restaurada é a mesma A');
  assert.notEqual(escopoDepois.scopeRef, escopoAntes.scopeRef,
    'o restauro invalida o escopo de atividade (invalidarEscopoAtividade(true))');
  await assert.rejects(
    casca.desk.activityRead({id: 'act-qualquer1', version: 1, scopeRef: escopoAntes.scopeRef}),
    (/** @type {any} */ erro) => erro instanceof Error && erro.message === 'A sessão mudou; reabra a atividade.',
    'scopeRef anterior ao restauro não volta a valer',
  );

  /* 3. Nada da conversa anterior gravado depois do restauro. */
  const estadoDepoisDoRestauro = casca.estadoAtual();
  const arquivosDepoisDoRestauro = new Map(casca.conversas.arquivos);
  const escritasDepoisDoRestauro = casca.escritas.length;
  const httpDepoisDoRestauro = casca.chamadasHttp.length;
  await pausa(60);
  assert.equal(casca.estadoAtual(), estadoDepoisDoRestauro, 'nenhuma gravação de estado depois do restauro');
  assert.deepEqual([...casca.conversas.arquivos], [...arquivosDepoisDoRestauro], 'nenhum descritor gravado depois do restauro');
  assert.deepEqual(
    casca.escritas.slice(escritasDepoisDoRestauro).filter((item) => item.comando !== 'casca_gravar_estado'),
    [],
    `nenhuma gravação de estudo/descritor depois do restauro: ${JSON.stringify(casca.escritas.slice(escritasDepoisDoRestauro))}`,
  );
  assert.equal(
    casca.chamadasHttp.slice(httpDepoisDoRestauro).filter((c) => c.rota.startsWith(`/api/session/${SES_A}`)).length,
    0,
    'o connect cancelado não voltou a pedir o histórico da conversa A',
  );
});
