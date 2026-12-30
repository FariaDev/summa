// @ts-check
/* Shim B.3: o tutor sobre o fake — tradução SSE→Pi pura, formatos do
   catálogo/medidor e o caminho connect/prompt/settings/providers/status
   do shim contra invoke fakeado; mais um turno de verdade contra o
   `fake-opencode.mjs` do repo (`testes-fakes/`) servindo em processo (o
   mesmo protocolo que o Rust exercita no app). Sem o fake, o teste de
   integração falha dizendo o caminho esperado. */
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {
  anotarModelos, capacidadesTutor, catalogoDoServe, criarTradutorTutor, usoDeContexto,
} from '../casca-real/tutor-fake.mjs';
import {criarMetodosProvedores} from '../casca-real/provedores-shim.mjs';

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const RESPOSTA_KATEX = 'A identidade de Pitágoras: $a^2 + b^2 = c^2$ vale em triângulos retângulos.\n\n$$E = mc^2$$';

test('tradutor: delta curto + ended inteiro entrega sufixo e fecha no índice 0', () => {
  /** @type {Array<Record<string, any>>} */
  const eventos = [];
  const tradutor = criarTradutorTutor({emitir: (e) => eventos.push(e), conversationId: 'conv-teste', agora: () => 1000});
  tradutor.aguardarAceite();
  tradutor.receberSse('session.text.delta', {sessionID: 'ses_1', assistantMessageID: 'msg_a1', delta: 'A identi'});
  assert.equal(eventos.length, 0, 'quadro antes do aceite fica na fila');
  tradutor.abrirTurno('msg_u1');
  tradutor.receberSse('session.text.ended', {sessionID: 'ses_1', assistantMessageID: 'msg_a1', text: RESPOSTA_KATEX});
  tradutor.receberSse('session.execution.succeeded', {sessionID: 'ses_1'});
  assert.deepEqual(eventos.map((e) => e.type), ['agent_start', 'message_start', 'message_update', 'message_update', 'message_end', 'agent_settled']);
  for (const evento of eventos) assert.equal(evento.conversationId, 'conv-teste');
  assert.equal(eventos[0].runId, 'msg_u1');
  const deltas = eventos.filter((e) => e.type === 'message_update').map((e) => e.assistantMessageEvent.delta).join('');
  assert.equal(deltas, RESPOSTA_KATEX);
  const fim = eventos.find((e) => e.type === 'message_end');
  assert.deepEqual(fim.message.content, [{type: 'text', text: RESPOSTA_KATEX}]);
  assert.deepEqual(fim.message.contentIndexes, [0]);
  assert.equal(eventos.at(-1).isError, false);
  assert.equal(tradutor.ocupado(), false);
});

test('tradutor: execução falhada vira desk_error não fatal + agent_settled isError', () => {
  /** @type {Array<Record<string, any>>} */
  const eventos = [];
  const tradutor = criarTradutorTutor({emitir: (e) => eventos.push(e), conversationId: 'c'});
  tradutor.abrirTurno('msg_u2');
  tradutor.receberSse('session.text.delta', {assistantMessageID: 'msg_a2', delta: 'Começou…'});
  tradutor.receberSse('session.execution.failed', {sessionID: 'ses_1', error: {message: 'boom'}});
  assert.deepEqual(eventos.map((e) => e.type), ['agent_start', 'message_start', 'message_update', 'message_end', 'desk_error', 'agent_settled']);
  assert.equal(eventos.find((e) => e.type === 'desk_error').fatal, false);
  assert.equal(eventos.at(-1).isError, true);
});

test('tradutor: falha do passo antes de execution.interrupted não vira erro no chat', () => {
  const eventos = [];
  const tradutor = criarTradutorTutor({emitir: (e) => eventos.push(e), conversationId: 'c'});
  tradutor.abrirTurno('msg_u3');
  tradutor.receberSse('session.step.failed', {sessionID: 'ses_1'});
  tradutor.receberSse('session.execution.interrupted', {sessionID: 'ses_1'});
  assert.deepEqual(eventos.map((e) => e.type), ['agent_start', 'agent_settled']);
  assert.equal(eventos.at(-1).cancelled, true);
  assert.equal(eventos.at(-1).isError, false);
});

test('catálogo do serve: sanitiza como o host real; grátis do Zen sai sem keepFree (annotate da 1.5.3)', () => {
  const bruto = {data: [
    {id: 'deepseek-v4.1-flash-free', providerID: 'opencode', name: 'DeepSeek V4.1 Flash Free', capabilities: {input: ['text', 'image']}, variants: [{id: 'low'}, {id: 'high'}], cost: [{input: 0, output: 0}], limit: {context: 200000}},
    {id: 'gpt-5.5', providerID: 'opencode', name: 'GPT 5.5', capabilities: {input: ['text']}, variants: [{id: 'high'}], cost: [{input: 1.25, output: 10}], limit: {context: 400000}},
    {id: 'deepseek-v4.1-flash-free', providerID: 'opencode', name: 'Duplicado'},
    {providerID: 'sem-id'},
  ]};
  /* `annotate` fiel (opencode-host.cjs:146): sem `keepFree`, o grátis do
     Zen (`isFree`: custo zero provado, `-free` ou `big-pickle`) sai da
     lista; o pago do Zen fica anotado `free.is=false`. */
  const semGratis = anotarModelos(catalogoDoServe(bruto));
  assert.equal(semGratis.length, 1);
  assert.equal(semGratis[0].id, 'gpt-5.5');
  assert.equal(semGratis[0].free.is, false);
  assert.deepEqual(semGratis[0].input, ['text']);
  /* Com `keepFree` (o `openCodeSettings` fiel), o grátis fica com selo. */
  const comGratis = anotarModelos(catalogoDoServe(bruto), {keepFree: true});
  assert.equal(comGratis.length, 2);
  assert.deepEqual(comGratis[0].variants, ['low', 'high']);
  assert.equal(comGratis[0].reasoning, true);
  assert.equal(comGratis[0].contextWindow, 200000);
  assert.deepEqual(comGratis[0].input, ['text', 'image']);
  assert.equal(comGratis[0].free.is, true);
  assert.equal(comGratis[1].free.is, false);
  /* Lista ao vivo conferida sem o grátis: a cauda ganha "pode ter saído";
     sem lista (null), o aviso não aparece — o `mayHaveLeft` da fiel. */
  assert.ok(!comGratis[0].free.tail.includes('\uE000freeModels.maybeLeft'));
  const comLista = anotarModelos(catalogoDoServe(bruto), {keepFree: true, idsAoVivo: new Set(['outro-modelo'])});
  assert.ok(comLista[0].free.tail.includes('\uE000freeModels.maybeLeft'));
});

test('uso de contexto: soma os cinco tokens contra o teto do modelo; compactação corta', () => {
  const catalogo = {data: [{id: 'm1', providerID: 'opencode', limit: {context: 200000}}]};
  const uso = usoDeContexto({data: [{type: 'assistant', model: {id: 'm1', providerID: 'opencode'}, tokens: {input: 900, output: 100, reasoning: 50, cache: {read: 25, write: 25}}}]}, catalogo);
  assert.deepEqual(uso, {tokens: 1100, contextWindow: 200000, percent: 1});
  assert.equal(usoDeContexto({data: [
    {type: 'compaction', status: 'completed'},
    {type: 'assistant', model: {id: 'm1', providerID: 'opencode'}, tokens: {input: 1, output: 1, reasoning: 0, cache: {read: 0, write: 0}}},
  ]}, catalogo), null);
  assert.equal(capacidadesTutor(true).contextUsage, true);
  assert.equal(capacidadesTutor(false).effort, false);
});

test('turno de verdade contra o fake servindo: prompt aceito, deltas KaTeX e settled', async () => {
  const caminhoFake = process.env.SUMMA_NATIVO_FAKE_OPENCODE || path.join(RAIZ, 'testes-fakes', 'fake-opencode.mjs');
  const fake = await import(pathToFileURL(caminhoFake).href).catch(() => {
    throw new Error(`fake-opencode.mjs não achado em ${caminhoFake}; esperado o fake do repo em testes-fakes/ (SUMMA_NATIVO_FAKE_OPENCODE sobrepõe).`);
  });
  const serve = await fake.createFakeOpencodeServe({
    password: 'segr3do-teste', reply: () => RESPOSTA_KATEX,
  });
  const autenticacao = `Basic ${Buffer.from('opencode:segr3do-teste').toString('base64')}`;
  /** @type {Array<Record<string, any>>} */
  const eventos = [];
  let liquidar = () => {};
  const liquidado = new Promise((resolve) => { liquidar = resolve; });
  const tradutor = criarTradutorTutor({
    emitir: (e) => { eventos.push(e); if (e.type === 'agent_settled') liquidar(); },
    conversationId: 'conv-fake',
  });
  const controlador = new AbortController();
  try {
    const fluxo = await fetch(`${serve.url}/api/event`, {
      headers: {authorization: autenticacao, accept: 'text/event-stream'},
      signal: controlador.signal,
    });
    assert.equal(fluxo.ok, true);
    const leitura = (async () => {
      const leitor = fluxo.body.getReader();
      const decodificador = new TextDecoder();
      let resto = '';
      for (;;) {
        const {done, value} = await leitor.read();
        if (done) break;
        resto += decodificador.decode(value, {stream: true}).replace(/\r\n/g, '\n');
        let at;
        while ((at = resto.indexOf('\n\n')) >= 0) {
          const bloco = resto.slice(0, at);
          resto = resto.slice(at + 2);
          const bruto = bloco.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('\n');
          if (!bruto) continue;
          const quadro = JSON.parse(bruto);
          tradutor.receberSse(quadro.type, quadro.data || {});
        }
      }
    })();
    const sessao = await fetch(`${serve.url}/api/session`, {
      method: 'POST', headers: {authorization: autenticacao, 'content-type': 'application/json'},
      body: JSON.stringify({id: 'ses_teste-b3'}),
    });
    assert.equal(sessao.status, 200);
    tradutor.aguardarAceite();
    const prompt = await fetch(`${serve.url}/api/session/ses_teste-b3/prompt`, {
      method: 'POST', headers: {authorization: autenticacao, 'content-type': 'application/json'},
      body: JSON.stringify({id: 'msg_u9', text: 'Explique Pitágoras.', resume: true}),
    });
    const corpoPrompt = await prompt.json();
    assert.equal(prompt.status, 200);
    assert.equal(corpoPrompt.data.type, 'user');
    tradutor.abrirTurno(corpoPrompt.data.id);
    await Promise.race([
      liquidado,
      new Promise((_, reject) => setTimeout(() => reject(new Error('turno do fake não liquidou em 10 s')), 10000)),
    ]);
    const texto = eventos.filter((e) => e.type === 'message_update')
      .map((e) => e.assistantMessageEvent.delta).join('');
    assert.equal(texto, RESPOSTA_KATEX);
    const fim = eventos.find((e) => e.type === 'message_end');
    assert.deepEqual(fim.message.content, [{type: 'text', text: RESPOSTA_KATEX}]);
    assert.equal(eventos.at(-1).type, 'agent_settled');
    assert.equal(eventos.at(-1).isError, false);
    assert.ok(serve.requests.every((r) => r.authorized), 'todos os pedidos com a senha do fake');
    controlador.abort();
    await leitura.catch(() => {});
  } finally {
    controlador.abort();
    await serve.close();
  }
});

/* ---- O caminho desk.* do shim com o fake ligado (invoke fakeado) ---- */

const comandosTutor = [];
const estudo = new Map();
/** @type {number} 0 = aceita; status HTTP = recusa a resposta do prompt */
let recusarPrompt = 0;
/** @type {Map<string, (carga: any) => void>} */
const eventosSseTutor = new Map();
/** @type {Map<string, string>} descritores nativos vivos */
const conversasTutor = new Map();
let estadoTutorTexto = null;
/* Primeiras respostas de GET /api/model vazias (serve aquecendo). */
let catalogoVazioRestante = 0;
const MODELOS_HTTP = {data: [
  {id: 'deepseek-v4.1-flash-free', providerID: 'opencode', name: 'DeepSeek V4.1 Flash Free', capabilities: {input: ['text', 'image']}, variants: [{id: 'low'}, {id: 'high'}], cost: [{input: 0, output: 0}], limit: {context: 200000}},
  {id: 'gpt-5.5', providerID: 'opencode', name: 'GPT 5.5', capabilities: {input: ['text', 'image']}, variants: [{id: 'high'}], cost: [{input: 1.25, output: 10}], limit: {context: 400000}},
]};
globalThis.window = globalThis;
globalThis.__summaB7 = {ajudantes, nucleos};
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
globalThis.__TAURI__ = {event: {listen: async (/** @type {string} */ canal, /** @type {(carga: any) => void} */ fn) => { eventosSseTutor.set(canal, fn); }}};
globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
    comandosTutor.push([comando, args]);
    if (comando === 'casca_config') {
      return {dir: '/tmp/casca-teste-b3', estadoJson: estadoTutorTexto, pdf: null, medir: false, tutorFake: true, tutorBinario: '/fake/opencode'};
    }
    if (comando === 'casca_gravar_estado') { estadoTutorTexto = String(args?.estadoJson || '{}'); return undefined; }
    if (comando === 'casca_conversa_ler') return conversasTutor.get(String(args?.nome || '')) ?? null;
    if (comando === 'casca_conversa_gravar') {
      conversasTutor.set(String(args?.nome || ''), String(args?.texto || ''));
      return `/tmp/casca-teste-b3/conversations/${String(args?.nome || '')}`;
    }
    if (comando === 'casca_conversa_turno_remover') return false;
    if (comando === 'casca_tutor_subir') return 'http://127.0.0.1:54321';
    if (comando === 'casca_tutor_pasta_conversa') return `/tmp/casca-teste-b3/runtime/opencode-workspaces/${args.id}`;
    if (comando === 'casca_estudo_ler') return estudo.get(args.nome) ?? null;
    if (comando === 'casca_estudo_gravar') {
      estudo.set(args.nome, args.texto);
      return null;
    }
    if (comando === 'casca_tutor_http') {
      const {metodo, rota} = args;
      if (metodo === 'POST' && rota === '/api/session') {
        let pedido = {};
        try { pedido = args.corpo ? JSON.parse(args.corpo) : {}; } catch { pedido = {}; }
        return {status: 200, payload: {data: {id: pedido.id || 'ses_sumnativo-b3'}}};
      }
      if (metodo === 'GET' && rota === '/api/model') {
        if (catalogoVazioRestante > 0) { catalogoVazioRestante -= 1; return {status: 200, payload: {data: []}}; }
        return {status: 200, payload: MODELOS_HTTP};
      }
      if (metodo === 'GET' && rota === '/api/model/default') return {status: 200, payload: {data: {id: 'deepseek-v4.1-flash-free', providerID: 'opencode'}}};
      if (metodo === 'GET' && rota === '/api/integration') {
        return {status: 200, payload: {data: [
          {id: 'openai', name: 'OpenAI', methods: [{type: 'key'}, {id: 'chatgpt-token-sharing', type: 'oauth', label: 'Entrar'}], connections: []},
          {id: 'xai', name: 'xAI', methods: [{id: 'device', type: 'oauth', label: 'SuperGrok'}], connections: [{type: 'credential', status: {status: 'needs_auth'}}]},
          {id: 'anthropic', name: 'Anthropic', methods: [{type: 'key'}], connections: []},
        ]}};
      }
      if (metodo === 'GET' && rota === '/api/command') return {status: 200, payload: {data: [{name: 'init', description: 'guia'}]}};
      if (metodo === 'GET' && rota.includes('/message?')) return {status: 200, payload: {data: []}};
      if (metodo === 'POST' && rota.endsWith('/prompt')) {
        if (recusarPrompt) return {status: recusarPrompt, payload: null};
        return {status: 200, payload: {data: {type: 'user', id: args.corpo ? JSON.parse(args.corpo).id : 'msg_x'}}};
      }
      if (metodo === 'POST' && rota.endsWith('/model')) return {status: 204, payload: null};
      return {status: 404, payload: null};
    }
    return undefined;
  },
};

await import('../casca-real/shim-boot.mjs');
const desk = globalThis.window.desk;

/** @param {Record<string, unknown>} [dados] */
function emitirSseTutorSettled(dados = {}) {
  eventosSseTutor.get('casca-tutor-sse')?.({payload: {type: 'session.execution.succeeded', data: dados}});
}

test('init com tutor ligado anuncia o binário do fake e a sessão local', async () => {
  const dados = await desk.init();
  assert.equal(dados.detectedOpenCode, '/fake/opencode');
  assert.match(String(dados.session), /\/conversations\/opencode-[0-9a-f-]{36}\.json$/,
    'a sessão local é o caminho absoluto do descritor, como a fiel');
  assert.equal(dados.capabilities.modelSelection, false);
  assert.equal(dados.capabilities.effort, false);
  assert.equal(dados.visibleEngines[0], 'opencode');
  /* O rótulo inicial é a data/hora do host fiel ("DD/MM, HH:MM"), que o
     renderer mostra como "Sessão de <data, hora>" — sem "(fake B.3)" e sem
     trocar por "Conversa N" nem pelo título de servidor "Summa". A fiel
     não manda `title` no descritor da sessão (só `label`). */
  assert.match(dados.sessions[0].label, /^\d{2}\/\d{2}, \d{2}:\d{2}$/);
  assert.equal(Object.hasOwn(dados.sessions[0], 'title'), false);
  /* A fiel nasce sem plano sintético, mas com o plano vazio saneado
     (`sanitizeStudyPlan(undefined)` de study-plan.mjs:267): objeto, não
     `null` — o gatilho fica em "Plano" seco. */
  assert.deepEqual(dados.state.studyPlan, {tasks: [], notes: '', exams: [], examDismissedOn: ''});
});

test('connect devolve estado, modelos, níveis e sessão nos formatos do host real', async () => {
  const resultado = await desk.connect('identidade-x');
  assert.equal(resultado.state.model, null); // B.8: sem seleção salva, chip nasce desligado
  /* Connect como o `pi-connect` fiel (`keepFree: kind === 'opencode'`): o
     catálogo anotado mantém os dois modelos do Zen, o grátis selado. */
  assert.equal(resultado.models[0].id, 'deepseek-v4.1-flash-free');
  assert.equal(resultado.models[0].free.is, true);
  assert.equal(resultado.models[1].id, 'gpt-5.5');
  assert.equal(resultado.models[1].free.is, false);
  assert.equal(resultado.models.length, 2);
  /* Nenhum rótulo de sessão carrega o marcador "(fake B.3)" — nem com
     o tutor fake dos testes, quanto mais com o real. O descritor da
     sessão em `sessions` segue a fiel (`courseSessions`), sem `title`. */
  assert.ok(resultado.sessions.every((/** @type {{label?: string}} */ s) => !String(s.label || '').includes('fake')));
  assert.ok(resultado.sessions.every((/** @type {Record<string, unknown>} */ s) => !Object.hasOwn(s, 'title')));
  assert.deepEqual(resultado.levels, []); // B.8: sem seleção, sem níveis (chip desligado)
  const caminhoSessao = String(resultado.session);
  const idSessao = /opencode-([0-9a-f-]{36})\.json$/.exec(caminhoSessao)?.[1] || '';
  const sessao = JSON.parse(conversasTutor.get(`opencode-${idSessao}.json`) || '{}');
  assert.match(String(idSessao), /^[0-9a-f-]{36}$/);
  assert.equal(sessao.nativeSessionId, 'ses_sumnativo-b3', 'o ses_ do servidor fica gravado no descritor (admitSession)');
  assert.equal(caminhoSessao, `/tmp/casca-teste-b3/conversations/opencode-${idSessao}.json`);
  assert.equal(resultado.sessions[0].path, caminhoSessao);
  assert.deepEqual(resultado.messages, []);
  assert.equal(resultado.capabilities.contextUsage, true);
  assert.equal(resultado.capabilities.retryLastTurn, true); // B.8 nº 8
  assert.ok(comandosTutor.some(([c]) => c === 'casca_tutor_subir'));
});

test('sessão nova do tutor fake nasce com o rótulo data/hora do host fiel', async () => {
  const resultado = await desk.connect('identidade-x');
  assert.match(resultado.sessions[0].label, /^\d{2}\/\d{2}, \d{2}:\d{2}$/, 'prefixo DD/MM, HH:MM que o renderer fiel lê como data da sessão');
  assert.ok(resultado.sessions[0].started > 0, 'started presente para o cabeçalho formatar a data');
});

test('prompt aceito abre o turno no ouvinte onEvent e devolve streaming', async () => {
  /** @type {Array<Record<string, any>>} */
  const vistos = [];
  desk.onEvent((/** @type {any} */ e) => vistos.push(e));
  const retorno = await desk.prompt({text: 'Explique.', refs: [{path: '/tmp/x.pdf', page: 3}], attemptId: 'tentativa-1'});
  assert.deepEqual(retorno, {streaming: true});
  assert.equal(vistos[0]?.type, 'agent_start');
  assert.equal(vistos[0]?.runId, 'tentativa-1');
  const estado = JSON.parse(estadoTutorTexto || '{}');
  assert.equal(vistos[0]?.conversationId, estado.session, 'id dinâmico da sessão corrente (caminho do descritor)');
  const http = comandosTutor.find(([c, a]) => c === 'casca_tutor_http' && a.rota.endsWith('/prompt'));
  assert.ok(JSON.parse(http[1].corpo).text.includes('Explique.')); // B.8: texto vai dentro do prompt montado
  assert.ok(JSON.parse(http[1].corpo).text.includes('/tmp/x.pdf')); // B.8: refs do PDF entram de verdade no prompt
  emitirSseTutorSettled();
});

test('estatísticas da matéria contam só o prompt aceito e não guardam seu texto', async () => {
  /* O modelo das estatísticas vem do descritor da conversa na 1.5.3
     (`tutor-prompt-host.cjs:125`), não do corpo do prompt, que não leva
     `model` (`opencode-adapter.cjs:396`). */
  const estadoStats = JSON.parse(String(estadoTutorTexto || '{}'));
  const nomeStats = String(estadoStats.session || '').split('/').at(-1);
  const descStats = JSON.parse(conversasTutor.get(nomeStats) || '{}');
  assert.ok(descStats.id, 'sessão corrente no descritor para o modelo');
  const descAntes = conversasTutor.get(nomeStats);
  descStats.model = 'opencode/deepseek-v4.1-flash-free';
  conversasTutor.set(nomeStats, JSON.stringify(descStats));
  try {
    const filtro = {period: 'all', courseId: 'curso-b1'};
    const antes = (await desk.studyStatsSummary(filtro)).totals.prompts;
    const prompt = {
      text: 'Pergunta sintética privada.', attemptId: 'pergunta-stats',
      images: [{capturedAt: 1, exercise: '  Lista 2 · Q3  '}],
    };

    recusarPrompt = 409;
    try {
      assert.equal((await desk.prompt(prompt)).sent, false);
      assert.equal((await desk.studyStatsSummary(filtro)).totals.prompts, antes);
    } finally {
      recusarPrompt = 0;
    }

    assert.equal((await desk.prompt(prompt)).streaming, true);
    assert.equal((await desk.studyStatsSummary(filtro)).totals.prompts, antes + 1);
    const persistido = estudo.get('study-stats.json');
    const registro = JSON.parse(persistido).prompts.at(-1);
    assert.equal(registro.courseId, filtro.courseId);
    assert.equal(registro.engine, 'opencode');
    assert.equal(registro.model, 'opencode/deepseek-v4.1-flash-free');
    assert.equal(registro.attempt, 1);
    assert.equal(registro.exercise, 'Lista 2 · Q3');
    assert.ok(!persistido.includes(prompt.text));
    /* O host gera `id: crypto.randomUUID()` novo a cada aceite
       (`tutor-prompt-host.cjs:125`); `attemptId` só serve ao Parar
       (`service.cjs:427-440`). O dedupe é por `id`
       (`statistics.cjs:277-279,407-408`), então o mesmo attemptId reenviado
       ganha outro id e volta a contar. */
    assert.match(registro.id, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    assert.notEqual(registro.id, prompt.attemptId);

    emitirSseTutorSettled();
    assert.equal((await desk.prompt(prompt)).streaming, true);
    assert.equal((await desk.studyStatsSummary(filtro)).totals.prompts, antes + 2);
    const segundo = JSON.parse(estudo.get('study-stats.json')).prompts.at(-1);
    assert.notEqual(segundo.id, registro.id);
    emitirSseTutorSettled();
  } finally {
    conversasTutor.set(nomeStats, descAntes);
    await desk.settings({model: null}).catch(() => null);
  }
});

test('status e provedores têm formato completo (nunca undefined para o renderer)', async () => {
  const status = await desk.opencodeStatus();
  assert.equal(status.saved, false);
  assert.equal(typeof status.authFile.display, 'string');
  assert.equal(status.model, 'deepseek-v4.1-flash-free'); // seleção corrente do descritor (teste de estatísticas anterior)
  const provedores = await desk.opencodeProviders();
  assert.equal(provedores.state, 'ready');
  assert.deepEqual(provedores.providers.map((p) => p.id), ['openai', 'xai']);
  assert.equal(provedores.providers[1].status, 'expired');
  assert.equal(provedores.others[0].id, 'anthropic');
  assert.equal(provedores.binary, '/fake/opencode');
});

test('settings troca o modelo no servidor e relê catálogo e níveis', async () => {
  const antes = comandosTutor.length;
  const resultado = await desk.settings({model: {provider: 'opencode', id: 'gpt-5.5'}});
  assert.equal(resultado.state.model.id, 'gpt-5.5');
  assert.deepEqual(resultado.levels, ['default', 'high']);
  assert.ok(resultado.models.length === 2);
  const post = comandosTutor.slice(antes).find(([c, a]) => c === 'casca_tutor_http' && a.metodo === 'POST' && a.rota.endsWith('/model'));
  assert.equal(JSON.parse(post[1].corpo).model.id, 'gpt-5.5');
});

test('tutor real sem o fake sobe para listar provedores, envia id e modelo nativos e permite abortar', async () => {
  const invokeFake = globalThis.__TAURI_INTERNALS__.invoke;
  const dirReal = '/tmp/casca-teste-tutor-real';
  /** @type {Map<string, string>} */
  const conversasReal = new Map();
  let estadoRealTexto = null;
  const criacoes = [];
  const primeiraSessao = 'ses_abc0123456PrimeiraSessao';
  globalThis.__TAURI_INTERNALS__.invoke = async (comando, args) => {
    if (comando === 'casca_config') {
      return {dir: dirReal, estadoJson: estadoRealTexto, medir: false,
        tutorFake: false, tutorReal: true, tutorBinario: '/real/opencode'};
    }
    if (comando === 'casca_gravar_estado') { estadoRealTexto = String(args?.estadoJson || '{}'); return undefined; }
    if (comando === 'casca_conversa_ler') return conversasReal.get(String(args?.nome || '')) ?? null;
    if (comando === 'casca_conversa_gravar') {
      conversasReal.set(String(args?.nome || ''), String(args?.texto || ''));
      return `${dirReal}/conversations/${String(args?.nome || '')}`;
    }
    if (comando === 'casca_conversa_turno_remover') return false;
    if (comando === 'casca_tutor_http' && args.rota === '/api/model') {
      return {status: 200, payload: {data: [{id: 'modelo-local', providerID: 'openai', name: 'Local'}]}};
    }
    if (comando === 'casca_tutor_http' && args.rota === '/api/session' && args.metodo === 'POST') {
      const pedido = JSON.parse(args.corpo);
      if (!pedido.id) criacoes.push(pedido);
      return {status: 200, payload: {data: {id: pedido.id || (criacoes.length === 1 ? primeiraSessao : 'ses_abc0123456SegundaSessao')}}};
    }
    if (comando === 'casca_tutor_pasta_conversa') return `${dirReal}/runtime/opencode-workspaces/${args.id}`;
    return invokeFake(comando, args);
  };
  const inicio = comandosTutor.length;
  try {
    await import('../casca-real/shim-boot.mjs?real');
    const real = globalThis.window.desk;
    await real.init();
    const provedores = await real.opencodeProviders();
    assert.equal(provedores.binary, '/real/opencode');
    assert.equal(provedores.state, 'ready');
    const chamadas = comandosTutor.slice(inicio);
    assert.ok(chamadas.findIndex(([c]) => c === 'casca_tutor_subir') <
      chamadas.findIndex(([, a]) => a?.rota === '/api/integration'));
    await real.settings({model: 'openai/modelo-local'});
    const estadoSalvo = JSON.parse(String(estadoRealTexto || '{}'));
    const caminhoSalvo = String(estadoSalvo.session || '');
    const idSalvo = /opencode-([0-9a-f-]{36})\.json$/.exec(caminhoSalvo)?.[1] || '';
    const registroSalvo = JSON.parse(conversasReal.get(`opencode-${idSalvo}.json`) || '{}');
    assert.equal(registroSalvo.nativeSessionId, primeiraSessao, 'o ses_ do servidor fica em nativeSessionId no descritor');
    assert.match(idSalvo, /^[0-9a-f-]{36}$/, 'id do descritor é UUID');
    assert.equal(registroSalvo.model, 'openai/modelo-local', 'a seleção mora no descritor (onSelection fiel)');
    const trocaModelo = comandosTutor.slice(inicio).filter(([c, a]) => c === 'casca_tutor_http'
      && a.metodo === 'POST' && a.rota === `/api/session/${primeiraSessao}/model`).at(-1);
    assert.ok(trocaModelo, 'modelo aplicado por POST /api/session/<ses>/model (opencode-adapter-controls.mts:178-181)');
    assert.equal(JSON.parse(trocaModelo[1].corpo).model.id, 'modelo-local');
    const comecoPrompt = comandosTutor.length;
    assert.equal((await real.prompt({attemptId: 'tentativa-ui', text: 'Teste sintético'})).streaming, true);
    const prompt = comandosTutor.slice(comecoPrompt).find(([c, a]) => c === 'casca_tutor_http' && a.rota.endsWith('/prompt'));
    const corpo = JSON.parse(prompt[1].corpo);
    assert.equal(prompt[1].rota, `/api/session/${primeiraSessao}/prompt`);
    assert.match(corpo.id, /^msg_[a-f0-9]{12}[A-Za-z0-9]{14}$/);
    /* A 1.5.3 monta o corpo do prompt sem `model` (opencode-adapter.cjs:396):
       o modelo foi por POST /model (acima) e vai na criação (abaixo). */
    assert.equal(Object.hasOwn(corpo, 'model'), false, 'corpo do /prompt sem model (opencode-adapter.cjs:396)');
    await real.abort('tentativa-ui');
    assert.ok(comandosTutor.slice(comecoPrompt).some(([, a]) => a?.metodo === 'POST' && a.rota.endsWith('/interrupt')));
    const nova = await real.newSession();
    const estadoDepois = JSON.parse(String(estadoRealTexto || '{}'));
    const caminhoSegunda = String(estadoDepois.session || '');
    const idSegunda = /opencode-([0-9a-f-]{36})\.json$/.exec(caminhoSegunda)?.[1] || '';
    const registroSegunda = JSON.parse(conversasReal.get(`opencode-${idSegunda}.json`) || '{}');
    assert.equal(registroSegunda.nativeSessionId, 'ses_abc0123456SegundaSessao', 'segunda sessão com o ses_ do servidor em nativeSessionId');
    assert.equal(nova.session, caminhoSegunda);
    assert.equal(criacoes.length, 2);
    assert.ok(criacoes.every((pedido) => pedido.title === 'Summa'), 'título da sessão no servidor = opencode.session.title da fiel ("Summa")');
    /* A criação da sessão leva o modelo escolhido como ref `{providerID, id}`
       na 1.5.3 (opencode-adapter.cjs:204-205); a primeira nasceu antes da escolha. */
    assert.equal(Object.hasOwn(criacoes[0], 'model'), false);
    assert.deepEqual(criacoes[1].model, {providerID: 'openai', id: 'modelo-local'});
  } finally {
    globalThis.__TAURI_INTERNALS__.invoke = invokeFake;
  }
});

test('tutor real não troca a conversa antes de gravar o descritor da sessão nova', async () => {
  const anterior = globalThis.__TAURI_INTERNALS__.invoke;
  const dirFalha = '/tmp/casca-teste-tutor-falha';
  let gravacaoFalha = false;
  let estadoFalhaTexto = null;
  /** @type {Map<string, string>} */
  const conversasFalha = new Map();
  let criacoes = 0;
  const prompts = [];
  globalThis.__TAURI_INTERNALS__.invoke = async (comando, args) => {
    if (comando === 'casca_config') return {dir: dirFalha, estadoJson: estadoFalhaTexto, pdf: null, medir: false,
      tutorFake: false, tutorReal: true, tutorBinario: '/real/opencode'};
    if (comando === 'casca_gravar_estado') { estadoFalhaTexto = String(args?.estadoJson || '{}'); return undefined; }
    if (comando === 'casca_conversa_ler') return conversasFalha.get(String(args?.nome || '')) ?? null;
    if (comando === 'casca_conversa_gravar') {
      if (gravacaoFalha) throw Error('disco cheio de mentira');
      conversasFalha.set(String(args?.nome || ''), String(args?.texto || ''));
      return `${dirFalha}/conversations/${String(args?.nome || '')}`;
    }
    if (comando === 'casca_conversa_turno_remover') return false;
    if (comando === 'casca_tutor_http' && args.metodo === 'GET' && args.rota === '/api/model') {
      return {status: 200, payload: {data: [{id: 'modelo-local', providerID: 'openai', name: 'Local'}]}};
    }
    if (comando === 'casca_tutor_http' && args.metodo === 'POST') {
      if (args.rota === '/api/session') {
        return {status: 200, payload: {data: {id: JSON.parse(args.corpo).id || `ses_servidor${++criacoes}`}}};
      }
      if (args.rota.endsWith('/prompt')) prompts.push(args.rota);
    }
    if (comando === 'casca_tutor_pasta_conversa') return `${dirFalha}/runtime/opencode-workspaces/${args.id}`;
    return anterior(comando, args);
  };
  try {
    await import('../casca-real/shim-boot.mjs?real-falha-indice');
    const real = globalThis.window.desk;
    await real.init();
    const estadoInicial = JSON.parse(String(estadoFalhaTexto || '{}'));
    const caminhoInicial = String(estadoInicial.session || '');
    assert.match(caminhoInicial, /\/conversations\/opencode-[0-9a-f-]{36}\.json$/, 'boot cria o descritor da sessão inicial');
    gravacaoFalha = true;
    await assert.rejects(real.newSession(), /disco cheio de mentira/);
    const estadoDepoisFalha = JSON.parse(String(estadoFalhaTexto || '{}'));
    assert.equal(estadoDepoisFalha.session, caminhoInicial, 'falha ao gravar o descritor não troca a conversa corrente');
    assert.deepEqual(prompts, []);
    gravacaoFalha = false;
    const nova = await real.newSession();
    const estadoSalvo = JSON.parse(String(estadoFalhaTexto || '{}'));
    assert.equal(estadoSalvo.session, nova.session);
    const idNova = /opencode-([0-9a-f-]{36})\.json$/.exec(String(nova.session))?.[1] || '';
    const registroNovo = JSON.parse(conversasFalha.get(`opencode-${idNova}.json`) || '{}');
    assert.equal(registroNovo.nativeSessionId, 'ses_servidor1', 'o ses_ do servidor fica em nativeSessionId do descritor novo');
    assert.equal((await real.prompt({text: 'agora enviar'})).streaming, true);
    assert.deepEqual(prompts, ['/api/session/ses_servidor1/prompt']);
  } finally {
    globalThis.__TAURI_INTERNALS__.invoke = anterior;
  }
});

test('login com ponte ociosa registra o MCP Mesa de novo no próximo turno', async () => {
  const anterior = globalThis.__TAURI_INTERNALS__.invoke;
  const eventosAnteriores = globalThis.__TAURI__;
  const eventos = new Map();
  globalThis.__TAURI__ = {event: {listen: async (nome, fn) => { eventos.set(nome, fn); }}};
  let porta = 54321;
  const registros = [];
  globalThis.__TAURI_INTERNALS__.invoke = async (comando, args) => {
    if (comando === 'casca_tutor_subir') return `http://127.0.0.1:${porta}`;
    if (comando === 'casca_tutor_parar') { porta++; return; }
    if (comando === 'casca_mesa_mcp_registrar') { registros.push(porta); return {status: 200, connected: true}; }
    if (comando === 'casca_tutor_http') {
      if (args.rota.startsWith('/api/mcp?')) return {status: 200, payload: {data: [{name: 'mesa', status: 'connected'}]}};
      if (args.rota.endsWith('/connect/key')) return {status: 204, payload: null};
    }
    return anterior(comando, args);
  };
  try {
    await import('../casca-real/shim-boot.mjs?relink-mcp');
    const app = globalThis.window.desk;
    await app.init();
    for (const text of ['primeiro', 'segundo']) {
      await app.prompt({text});
      eventos.get('casca-tutor-sse')({payload: {type: 'session.execution.succeeded', data: {}}});
    }
    assert.deepEqual(registros, [54321]);
    assert.equal((await app.opencodeProviderLoginStart({integrationID: 'openai', key: 'teste'})).relinked, true);
    await app.prompt({text: 'depois do login'});
    assert.deepEqual(registros, [54321, 54322]);
  } finally {
    globalThis.__TAURI_INTERNALS__.invoke = anterior;
    globalThis.__TAURI__ = eventosAnteriores;
  }
});

test('salvar o OpenCode escolhido no setup habilita o tutor sem reiniciar', async () => {
  const anterior = globalThis.__TAURI_INTERNALS__.invoke;
  const escolhido = '/instalacao/opencode';
  let config = {vaultPath: '/vault', opencodePath: '', courses: []};
  globalThis.__TAURI_INTERNALS__.invoke = async (comando, args) => {
    if (comando === 'casca_config') return {dir: '/casca', estadoJson: null, pdf: null, medir: false,
      tutorReal: Boolean(config.opencodePath), tutorBinario: config.opencodePath};
    if (comando === 'casca_config_ler') return {existe: true, config};
    if (comando === 'casca_config_gravar') { config = JSON.parse(args.configJson); return config; }
    if (comando === 'casca_escolher') return {caminho: escolhido, nativo: false};
    return anterior(comando, args);
  };
  try {
    await import('../casca-real/shim-boot.mjs?setup-opencode');
    const app = globalThis.window.desk;
    const antes = await app.init();
    assert.equal(antes.detectedOpenCode, '');
    assert.equal((await app.opencodeProviders()).state, 'missing');
    assert.equal(await app.pickExecutable('opencode'), escolhido);
    const salvo = await app.saveConfig({...antes.config, opencodePath: escolhido});
    assert.equal(salvo.detectedOpenCode, escolhido);
    assert.equal((await app.opencodeProviders()).state, 'ready');
  } finally {
    globalThis.__TAURI_INTERNALS__.invoke = anterior;
  }
});

test('OpenCode 1.x aparece como antigo no setup e nos provedores, sem iniciar o tutor', async () => {
  const anterior = globalThis.__TAURI_INTERNALS__.invoke;
  const binario = '/real/opencode';
  const inicio = comandosTutor.length;
  globalThis.__TAURI_INTERNALS__.invoke = async (comando, args) => {
    if (comando === 'casca_config') return {dir: '/casca', estadoJson: null, pdf: null, medir: false,
      tutorFake: false, tutorReal: false, tutorBinario: binario, tutorVersaoAntiga: '1.19.5'};
    if (comando === 'casca_config_ler') return {existe: true, config: {opencodePath: binario, courses: []}};
    return anterior(comando, args);
  };
  try {
    await import('../casca-real/shim-boot.mjs?opencode-antigo');
    const app = globalThis.window.desk;
    const dados = await app.init();
    assert.equal(dados.detectedOpenCode, '');
    assert.equal(dados.detectedOpenCodeOldVersion, '1.19.5');
    const provedores = await app.opencodeProviders();
    assert.equal(provedores.state, 'old');
    assert.equal(provedores.version, '1.19.5');
    assert.equal((await app.prompt({text: 'teste'})).sent, false);
    assert.ok(!comandosTutor.slice(inicio).some(([c]) => c === 'casca_tutor_subir'));
  } finally {
    globalThis.__TAURI_INTERNALS__.invoke = anterior;
  }
});

/* Fatia opencode-catalogo (Duet 16/12 10:22, seguir a 1.5.3): o catálogo
   do connect mantém os grátis do Zen anotados, o refresh (`settings({})`)
   relê `/api/model`, e uma troca de modelo confere contra o catálogo em
   cache como o `compileSelection`/`set_controls` fiel — recusando modelo
   fora dele com `opencode.controls.modelUnavailable` sem escrever no
   servidor. */

test('settings mantém o grátis do Zen no seletor e o connect seguinte resolve a seleção no catálogo em cache', async () => {
  /* Refresh do settings (`openCodeSettings` fiel, keepFree:true): os dois
     modelos do serve aparecem, com o grátis selado. */
  const atualizado = await desk.settings({});
  assert.equal(atualizado.models.length, 2);
  assert.equal(atualizado.models[0].id, 'deepseek-v4.1-flash-free');
  assert.equal(atualizado.models[0].free.is, true);
  /* Escolher o grátis do Zen grava a seleção; o connect seguinte usa o
     mesmo catálogo em cache e mantém o grátis anotado (fiel mantém o grátis
     do Zen no connect de OpenCode). */
  const escolhido = await desk.settings({model: {provider: 'opencode', id: 'deepseek-v4.1-flash-free'}});
  assert.equal(escolhido.state.model.id, 'deepseek-v4.1-flash-free');
  const conectado = await desk.connect('identidade-chip');
  assert.equal(conectado.state.model.id, 'deepseek-v4.1-flash-free');
  assert.equal(conectado.state.model.name, 'DeepSeek V4.1 Flash Free');
  assert.ok(conectado.models.some((m) => m.id === 'deepseek-v4.1-flash-free' && m.free?.is === true));
  assert.equal(conectado.models.length, 2);
});

test('recentes e favoritos do seletor voltam no estado do connect/settings seguintes', async () => {
  /* Regressão do par estrutural do popover de modelos
     (opencode-paridade-estrutural): o renderer guarda recentes/
     favoritos no snapshot do save e o host fiel os devolve em
     `state` a cada connect/settings; sem devolvê-los, o
     `loadModelRecents(undefined)` zera a lista em memória e a seção
     Recentes nunca renderiza no porte. */
  await desk.save({
    modelRecents: {opencode: [['opencode', 'gpt-5.5']]},
    modelFavorites: {opencode: [['opencode', 'deepseek-v4.1-flash-free']]},
    modelLast: {provider: 'opencode', id: 'gpt-5.5', effort: ''},
  });
  const conectado = await desk.connect('identidade-recentes');
  assert.deepEqual(conectado.state.modelRecents, {opencode: [['opencode', 'gpt-5.5']]});
  assert.deepEqual(conectado.state.modelFavorites, {opencode: [['opencode', 'deepseek-v4.1-flash-free']]});
  assert.deepEqual(conectado.state.modelLast, {provider: 'opencode', id: 'gpt-5.5', effort: ''});
  const atualizado = await desk.settings({});
  assert.deepEqual(atualizado.state.modelRecents, {opencode: [['opencode', 'gpt-5.5']]});
});

test('provedores: com o serve respondendo, a lista e a curada da fiel mesmo sem ponte ligada', async () => {
  let subiu = false;
  const metodos = criarMetodosProvedores({
    invoke: async (comando) => {
      if (comando === 'casca_opencode_detectado') return '/fake/opencode';
      if (comando === 'casca_cofre_status') return {saved: false, readable: false, masked: ''};
      return undefined;
    },
    registrarReal: () => {},
    registrarChamada: () => {},
    /* Sem ponte ligada: o host fiel sobe o servidor ao listar
       (`acquireAuth`); o porte deve fazer o mesmo e devolver a vista. */
    tutorLigado: () => false,
    garantirTutor: async () => { subiu = true; },
    tutorHttp: async (metodo, rota) => {
      assert.equal(metodo, 'GET');
      assert.equal(rota, '/api/integration');
      /* Estado do Lucas na prova: cinco integracoes conectadas. */
      return {status: 200, payload: {data: [
        {id: 'openai', name: 'OpenAI', methods: [{id: 'chatgpt-token-sharing', type: 'oauth', label: 'Entrar'}], connections: [{type: 'credential', status: {}}]},
        {id: 'xai', name: 'xAI', methods: [{id: 'device', type: 'oauth', label: 'Grok'}], connections: [{type: 'credential', status: {}}]},
        {id: 'opencode', name: 'OpenCode', methods: [{type: 'key'}], connections: [{type: 'credential', status: {}}]},
        {id: 'anthropic', name: 'Anthropic', methods: [{type: 'key'}], connections: [{type: 'credential', status: {}}]},
        {id: 'meta', name: 'Meta', methods: [{type: 'key'}], connections: [{type: 'credential', status: {}}]},
      ]}};
    },
    tutorBinario: () => '/fake/opencode',
    lerEstado: () => ({}),
    aplicarEstado: async () => {},
    relinkTutor: async () => ({relinked: false}),
    confirmar: async () => false,
    binarioConfigurado: () => '',
  });
  const lista = await metodos.opencodeProviders();
  assert.equal(subiu, true);
  assert.equal(lista.state, 'ready');
  /* Curados por nome, na ordem da fiel, com o estado conectado. */
  assert.deepEqual(lista.providers.map((/** @type {{id: string}} */ p) => p.id), ['openai', 'xai']);
  assert.deepEqual(lista.providers.map((/** @type {{status: string}} */ p) => p.status), ['connected', 'connected']);
  /* Os outros: conectados primeiro, ordem por nome — o subconjunto fiel. */
  assert.deepEqual(lista.others.map((/** @type {{id: string}} */ p) => p.id), ['anthropic', 'meta', 'opencode']);
  assert.equal(lista.binary, '/fake/opencode');
});

/* Por último e com módulo fresco: os testes acima deixam a seleção
   em cache no módulo já importado, o que mascararia a resolução
   contra o catálogo. Regressão do chip "automático" ao vivo: no
   boot, o serve responde `data` vazio por alguns segundos;
   resolver contra o vazio fazia `state.model` nascer nulo. */
test('connect com o catálogo ainda aquecendo espera a lista antes de resolver a seleção salva (chip com o nome do modelo)', async () => {
  const U_CHIP = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const caminhoChip = `/tmp/casca-teste-b3/conversations/opencode-${U_CHIP}.json`;
  const startedChip = Date.now();
  estadoTutorTexto = JSON.stringify({
    courseId: 'curso-b1', activeCourseId: 'curso-b1', session: caminhoChip,
    courseStates: {'curso-b1': {session: caminhoChip, sessions: [{path: caminhoChip, started: startedChip, preview: ''}]}},
  });
  conversasTutor.set(`opencode-${U_CHIP}.json`, JSON.stringify({
    schemaVersion: 1, engine: 'opencode', id: U_CHIP, nativeSessionId: 'ses_chip',
    nativeEstablished: true, courseId: 'curso-b1', started: startedChip, preview: '',
    model: 'opencode/gpt-5.5', messages: [],
  }));
  catalogoVazioRestante = 2;
  try {
    await import('../casca-real/shim-boot.mjs?chip-aquecendo=1');
    const deskFresco = globalThis.window.desk;
    await deskFresco.init();
    const antes = comandosTutor.filter(([c, a]) => c === 'casca_tutor_http' && a.rota === '/api/model').length;
    const resultado = await deskFresco.connect('identidade-chip-aquecendo');
    const depois = comandosTutor.filter(([c, a]) => c === 'casca_tutor_http' && a.rota === '/api/model').length;
    assert.equal(resultado.state.model?.id, 'gpt-5.5');
    assert.equal(resultado.state.model?.name, 'GPT 5.5');
    assert.ok(depois - antes >= 3, `esperado ao menos 3 leituras do catálogo (2 vazias + a quente), vieram ${depois - antes}`);
  } finally {
    catalogoVazioRestante = 0;
  }
});

test('catálogo estagiado: connect/refresh guardam o cache e a troca recusa modelo fora dele com modelUnavailable', async () => {
  const anterior = globalThis.__TAURI_INTERNALS__.invoke;
  const antesEstudo = new Map(estudo);
  let catalogo = 'inicial';
  /** @type {Array<[string, any]>} */
  const chamadas = [];
  const CATALOGO_INICIAL = {data: [
    {id: 'subq-savant-1.4-free', providerID: 'opencode-go', name: 'SubQ Savant 1.4 Free', capabilities: {input: ['text', 'image']}, variants: [], cost: [{input: 0, output: 0}], limit: {context: 200000}},
    {id: 'gpt-5.5', providerID: 'opencode', name: 'GPT 5.5', capabilities: {input: ['text', 'image']}, variants: [{id: 'high'}], cost: [{input: 1.25, output: 10}], limit: {context: 400000}},
  ]};
  const CATALOGO_COMPLETO = {data: [...CATALOGO_INICIAL.data,
    {id: 'nemotron-3.5-super-vl-free', providerID: 'opencode', name: 'Nemotron 3.5 Super VL Free', capabilities: {input: ['text', 'image']}, variants: [], cost: [{input: 0, output: 0}], limit: {context: 200000}},
    {id: 'deepseek-v4.1-flash-free', providerID: 'opencode', name: 'DeepSeek V4.1 Flash Free', capabilities: {input: ['text', 'image']}, variants: [{id: 'low'}, {id: 'high'}], cost: [{input: 0, output: 0}], limit: {context: 200000}},
  ]};
  estudo.set('tutor-sessoes.json', JSON.stringify({counter: 0, current: '', sessions: [], selecao: null, resumos: {}}));
  globalThis.__TAURI_INTERNALS__.invoke = async (comando, args) => {
    chamadas.push([comando, args]);
    if (comando === 'casca_tutor_http' && args.metodo === 'GET' && args.rota === '/api/model') {
      if (catalogo === 'vazio') return {status: 200, payload: {data: []}};
      return {status: 200, payload: catalogo === 'completo' ? CATALOGO_COMPLETO : CATALOGO_INICIAL};
    }
    return anterior(comando, args);
  };
  const lidas = () => chamadas.filter(([c, a]) => c === 'casca_tutor_http' && a.metodo === 'GET' && a.rota === '/api/model').length;
  const postsModelo = () => chamadas.filter(([c, a]) => c === 'casca_tutor_http' && a.metodo === 'POST'
    && typeof a.rota === 'string' && a.rota.endsWith('/model')).length;
  try {
    await import('../casca-real/shim-boot.mjs?catalogo-estagiado=1');
    const app = globalThis.window.desk;
    await app.init();
    const conectado = await app.connect('id-catalogo');
    assert.deepEqual(conectado.models.map((m) => `${m.provider}/${m.id}`),
      ['opencode-go/subq-savant-1.4-free', 'opencode/gpt-5.5']);
    assert.equal(conectado.models[0].free, undefined, 'só o Zen (opencode) é anotado pelo annotate fiel');
    assert.equal(conectado.models[1].free.is, false);
    const leiturasAntes = lidas();
    /* Xournal: troca direta sem refresh usa o catálogo do connect (sem o
       grátis do Zen) e recusa com modelUnavailable, sem POST /model. */
    const recusa = await app.settings({model: {provider: 'opencode', id: 'nemotron-3.5-super-vl-free'}})
      .then(() => null, (/** @type {any} */ e) => e);
    assert.ok(recusa, 'modelo fora do catálogo corrente é recusado');
    assert.equal(recusa.reason, 'model_unknown');
    assert.equal(recusa.notSent, true);
    assert.equal(recusa.message,
      '\uE000opencode.controls.modelUnavailable\uE001model\uE001opencode/nemotron-3.5-super-vl-free\uE001effort\uE001');
    assert.equal(postsModelo(), 0);
    assert.equal(lidas(), leiturasAntes, 'troca de modelo não relê o catálogo (set_controls usa o corrente)');
    const conectadoDeNovo = await app.connect('id-catalogo');
    assert.equal(lidas(), leiturasAntes, 'connect reusa o catálogo em cache como o controls.catalog fiel');
    assert.equal(conectadoDeNovo.models.length, 2);
    const aceito = await app.settings({model: {provider: 'opencode-go', id: 'subq-savant-1.4-free'}});
    assert.equal(aceito.state.model.name, 'SubQ Savant 1.4 Free');
    assert.equal(postsModelo(), 1);
    /* Abrir o seletor (`settings({})`) relê e recebe o catálogo completo. */
    catalogo = 'completo';
    const atualizado = await app.settings({});
    assert.deepEqual(atualizado.models.map((m) => `${m.provider}/${m.id}`),
      ['opencode-go/subq-savant-1.4-free', 'opencode/gpt-5.5', 'opencode/nemotron-3.5-super-vl-free', 'opencode/deepseek-v4.1-flash-free']);
    assert.equal(atualizado.models.find((m) => m.id === 'nemotron-3.5-super-vl-free').free.is, true);
    assert.equal(atualizado.models.find((m) => m.id === 'deepseek-v4.1-flash-free').free.policy, 'zero');
    const escolhido = await app.settings({model: {provider: 'opencode', id: 'nemotron-3.5-super-vl-free'}});
    assert.equal(escolhido.state.model.id, 'nemotron-3.5-super-vl-free');
    const comEsforco = await app.settings({model: {provider: 'opencode', id: 'deepseek-v4.1-flash-free'}});
    assert.deepEqual(comEsforco.levels, ['default', 'low', 'high']);
    const nivel = await app.settings({level: 'high'});
    assert.equal(nivel.state.thinkingLevel, 'high');
    const ultimoPost = chamadas.filter(([c, a]) => c === 'casca_tutor_http' && a.metodo === 'POST'
      && typeof a.rota === 'string' && a.rota.endsWith('/model')).at(-1)[1];
    assert.deepEqual(JSON.parse(ultimoPost.corpo).model,
      {id: 'deepseek-v4.1-flash-free', providerID: 'opencode', variant: 'high'});
    const recusaNivel = await app.settings({level: 'turbo'}).then(() => null, (/** @type {any} */ e) => e);
    assert.equal(recusaNivel?.reason, 'effort_unknown');
    assert.equal(recusaNivel?.message,
      '\uE000opencode.controls.effortUnsupported\uE001model\uE001opencode/deepseek-v4.1-flash-free\uE001effort\uE001turbo');
    /* Refresh com resposta vazia preserva o catálogo anterior (fiel load). */
    catalogo = 'vazio';
    const preservado = await app.settings({});
    assert.equal(preservado.models.length, 4);
    const final = await app.connect('id-catalogo');
    assert.equal(final.models.length, 4);
    assert.equal(final.models.find((m) => m.id === 'deepseek-v4.1-flash-free').free.is, true);
  } finally {
    globalThis.__TAURI_INTERNALS__.invoke = anterior;
    estudo.clear();
    for (const [chave, valor] of antesEstudo) estudo.set(chave, valor);
  }
});

test('o seletor anota "pode ter saído do plano gratuito" com a lista ao vivo do Zen conferida no boot', async () => {
  /* Regressão do par estrutural do popover (opencode-paridade-estrutural):
     a fiel chama `refreshLive` no main e usa os ids na hora de anotar o
     catálogo do seletor; sem o equivalente no porte, o grátis fora da lista
     ao vivo fica sem a frase que a fiel mostra no `optionTail`. */
  const anterior = globalThis.__TAURI_INTERNALS__.invoke;
  globalThis.__TAURI_INTERNALS__.invoke = async (comando, args) => {
    if (comando === 'casca_zen_ao_vivo') return ['outro-modelo-qualquer'];
    return anterior(comando, args);
  };
  try {
    await import('../casca-real/shim-boot.mjs?zen-ao-vivo=1');
    const app = globalThis.window.desk;
    await app.init();
    await new Promise((resolve) => setTimeout(resolve, 0));
    const atualizado = await app.settings({});
    const gratis = atualizado.models.find((m) => m.id === 'deepseek-v4.1-flash-free');
    assert.ok(
      gratis?.free?.tail?.includes('\uE000freeModels.maybeLeft'),
      `tail do grátis sem o aviso da lista ao vivo: ${JSON.stringify(gratis?.free?.tail)}`,
    );
  } finally {
    globalThis.__TAURI_INTERNALS__.invoke = anterior;
  }
});
