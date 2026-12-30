#!/usr/bin/env node
import http from 'node:http';
import fs from 'node:fs';
import {spawn} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {bigCatalog} from './fake-opencode-catalog.mjs';

/* Console falso do OpenCode Zen para os testes (#44): só a lista de modelos
   (`GET /inference/v1/models`), do jeito que o Zen responde — pública sem
   chave e 401 com chave recusada. Registra cada pedido SEM a chave (só se veio
   e se valeu), para o teste provar que a Mesa nunca chamou inferência. */
const DEFAULT_LIVE = ['deepseek-v4.1-flash-free', 'glm-5.3-flash-free', 'big-pickle', 'nemotron-3-ultra-free', 'muse-spark-1.3-contributor-free', 'gpt-5.5'];

/**
 * @param {{validKeys?: string[], billingKeys?: string[], liveIds?: string[]}} [options]
 * @returns {Promise<{url: string, requests: Array<{method: string, path: string, bearer: boolean, valid: boolean}>, close: () => Promise<void>}>}
 * @example const fake = await createFakeOpencode({validKeys: ['sk-teste-1234567890abcdef']});
 */
export async function createFakeOpencode({validKeys = [], billingKeys = [], liveIds = DEFAULT_LIVE} = {}) {
  const requests = [];
  const server = http.createServer((req, res) => {
    const bearer = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const valid = validKeys.includes(bearer);
    requests.push({method: req.method, path: req.url, bearer: bearer !== '', valid});
    if (req.url !== '/inference/v1/models') { res.writeHead(404).end(); return; }
    if (bearer && billingKeys.includes(bearer)) { res.writeHead(402).end('{}'); return; }
    if (bearer && !valid) { res.writeHead(401).end('{}'); return; }
    res.writeHead(200, {'content-type': 'application/json'});
    res.end(JSON.stringify({object: 'list', data: liveIds.map((id) => ({id, object: 'model'}))}));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  /* `unref`: um teste que esquece o `close()` não segura o processo aberto (o corredor mataria por prazo). */
  server.unref();
  const {port} = server.address();
  return {
    url: `http://127.0.0.1:${port}`,
    requests,
    close: () => new Promise((resolve) => { server.closeAllConnections?.(); server.close(() => resolve()); }),
  };
}

/* ---------- `opencode serve` falso (#57) ----------

   O contrato medido no `opencode serve` 2.0.32, só no que a Mesa usa: Basic
   auth com `OPENCODE_PASSWORD`; `POST /api/session` idempotente pelo `ses_`;
   prompt 200 com o item `user` da inbox (aceite, o turno segue); SSE em
   `GET /api/event` com quadros `{type, data:{sessionID…}}`; troca de modelo
   204; compactação 200 com o item `compaction` e fim no SSE; comandos 204;
   permissões; MCP registrado em tempo de execução. Nenhum modelo de verdade:
   a resposta é `reply(texto)`. Cada pedido vai para `requests` (e para o
   arquivo `FAKE_OPENCODE_LOG` no modo executável) SEM o cabeçalho de senha. */

const DEFAULT_INTEGRATIONS = [
  {id: 'openai', name: 'OpenAI', methods: [
    {type: 'key'},
    {type: 'env', names: ['OPENAI_API_KEY']},
    {id: 'chatgpt-token-sharing', type: 'oauth', label: 'Sign in with ChatGPT'},
    {id: 'chatgpt-browser', type: 'oauth', label: 'Codex browser (legacy)'},
  ]},
  {id: 'xai', name: 'xAI', methods: [
    {type: 'key', label: 'Manually enter API Key'},
    {type: 'env', names: ['XAI_API_KEY']},
    {id: 'device', type: 'oauth', label: 'SuperGrok Subscription'},
  ]},
  {id: 'opencode-go', name: 'OpenCode Go', methods: [{type: 'key'}, {type: 'env', names: ['OPENCODE_API_KEY']}]},
  {id: 'anthropic', name: 'Anthropic', methods: [{type: 'key'}, {type: 'env', names: ['ANTHROPIC_API_KEY']}]},
];
const DEFAULT_MODELS = [
  {id: 'deepseek-v4.1-flash-free', providerID: 'opencode', name: 'DeepSeek V4.1 Flash Free', capabilities: {input: ['text', 'image']}, variants: [{id: 'low'}, {id: 'high'}, {id: 'max'}], cost: [{input: 0, output: 0}], limit: {context: 200000}},
  {id: 'big-pickle', providerID: 'opencode', name: 'Big Pickle', capabilities: {input: ['text', 'image']}, variants: [], cost: [{input: 0, output: 0}], limit: {context: 200000}},
  {id: 'gpt-5.5', providerID: 'opencode', name: 'GPT 5.5', capabilities: {input: ['text', 'image']}, variants: [{id: 'high'}], cost: [{input: 1.25, output: 10}], limit: {context: 400000}},
];
/* Catálogo grande no formato do Zen, como o `opencode models` da pessoa: usado
   pelo seletor (#59) para agrupar, filtrar e guardar recentes. */
const MANY_MODELS = [['xai', 'grok-4', 'Grok 4'], ['xai', 'grok-4-fast', 'Grok 4 Fast'], ['anthropic', 'sonnet-5', 'Sonnet 5'], ['openai', 'gpt-5.5-pro', 'GPT 5.5 Pro'], ['meu-provedor', 'caseiro', 'Modelo caseiro']];
/** Modelos do modo executável: o padrão do fake e as variações pedidas por
 *  variável de ambiente, todas no formato de `GET /api/model`. */
function modelsFromEnv(env = process.env) {
  const models = DEFAULT_MODELS.map((model) => ({...model, variants: model.variants.map((variant) => ({...variant}))}));
  if (env.FAKE_OPENCODE_SECOND_MODEL === '1') {
    models.push({id: 'big-pickle-vision', providerID: 'opencode', name: 'Big Pickle com visão', capabilities: {input: ['text', 'image']}, variants: [{id: 'low'}, {id: 'high'}], cost: [{input: 0, output: 0}], limit: {context: 200000}});
  }
  /* Modelo só-texto para o aviso de anexo sem visão (`attach.noVision`): sem
     `image` nas capacidades, a Mesa avisa em vez de fingir que o modelo vê. */
  if (env.FAKE_OPENCODE_TEXT_ONLY === '1') {
    models.push({id: 'text-only', providerID: 'opencode', name: 'Text Only', capabilities: {input: ['text']}, variants: [], cost: [{input: 0, output: 0}], limit: {context: 200000}});
  }
  /* Fluxos de recusa (#577): o catálogo do fake destes fluxos lista os modelos
     escolhidos com nome; sem o nome deles o chip mostra o id cru. Só nestes
     fluxos: o catálogo padrão é o dos demais testes (seletor/indicador). */
  if (env.FAKE_OPENCODE_FAIL === 'model-not-found' || env.FAKE_OPENCODE_FAIL === 'model-not-found-session-error' || env.FAKE_OPENCODE_FAIL === 'auth-invalid-grant') {
    models.push({id: 'gpt-6.2-astra', providerID: 'openai', name: 'GPT 6.2 Astra', capabilities: {input: ['text', 'image']}, variants: [], cost: [{input: 1, output: 2}], limit: {context: 200000}});
    models.push({id: 'grok-4.7', providerID: 'xai', name: 'Grok 4.7', capabilities: {input: ['text', 'image']}, variants: [], cost: [{input: 1, output: 2}], limit: {context: 200000}});
  }
  const many = Number(env.FAKE_OPENCODE_MANY_MODELS || 0);
  if (many >= 1) models.push(...MANY_MODELS.map(([providerID, id, name]) => ({id, providerID, name, capabilities: {input: ['text', 'image']}, variants: [{id: 'low'}, {id: 'high'}], cost: [{input: 1, output: 2}], limit: {context: 200000}})));
  if (many > 1) {
    /* Mesmo catálogo sintético do fake anterior do motor (OpenRouter com
       "Fabricante: Modelo", :free, mais openai-codex/opencode-go/commandcode/xai):
       os testes do seletor comparam trilho, subgrupos e busca nesse formato real. */
    const reasoning = env.FAKE_OPENCODE_REASONING === '1';
    models.push(...bigCatalog(Math.max(0, many - models.length), {reasoning}).map((model) => ({
      id: model.id,
      providerID: model.provider,
      name: model.name,
      capabilities: {input: model.input},
      variants: reasoning ? [{id: 'low'}, {id: 'high'}] : [],
      cost: [{input: model.cost.input, output: model.cost.output}],
      limit: {context: model.contextWindow || 200000},
    })));
  }
  return models;
}
/* O 403 do grátis do Zen como o `opencode serve` 2.0.32 o emite no SSE
   (medido em 2026-10-20): `session.step.failed` e `session.execution.failed`
   com o mesmo erro. */
export const FREE_TIER_403 = Object.freeze({type: 'provider.auth', status: 403,
  message: "OpenCode's free tier can only be used from within OpenCode. Download it at https://opencode.ai and keep building.",
  response: {body: '{"type":"error","error":{"type":"FreeTierError","message":"OpenCode\'s free tier can only be used from within OpenCode."}}'}});
/* O limite do grátis como o `opencode serve` 2.2.4 o emite no SSE (medido em
   2026-11-05, modelo grátis sem credencial e travas da Mesa): `session.step.failed`
   e `session.execution.failed` com o mesmo erro `provider.free-limit` (429,
   `FreeUsageLimitError`). O texto curto do provedor vai para a frase da Mesa;
   o resto (corpo, `retryAfterMs`) fica fora da tela. */
export const FREE_LIMIT_429 = Object.freeze({type: 'provider.free-limit',
  message: 'Free usage limit reached. Connect a provider or subscribe to OpenCode Go to keep going, or switch models.',
  status: 429,
  response: {body: '{"type":"error","error":{"type":"FreeUsageLimitError","message":"Free usage limit reached. Free models work in OpenCode (https://opencode.ai); subscribe to OpenCode Go to keep going: https://opencode.ai/go"}}'},
  retryAfterMs: 66813000});
/* Falha de transporte do provedor como o `opencode serve` 2.2.4 a emite no SSE
   (medido em 2026-11-05 com provedor OpenAI-compatible local em porta fechada
   e com certificado autoassinado): `session.step.failed` e
   `session.execution.failed` com o MESMO erro plano `{type, message}`, sem
   `data` e sem `cause`; o código do erro abre a mensagem. */
/* Recusa real da conta ChatGPT/Codex (#577): o modelo existe no catálogo, mas
   a conta não pode usá-lo. `model_not_found` é a recusa de modelo da #528. */
export const MODEL_NOT_FOUND_400 = Object.freeze({type: 'provider.error', status: 400,
  message: "model_not_found: The 'gpt-6.2-astra' model is not supported when using Codex with a ChatGPT account."});
/* Conta xAI expirada/desconectada (#577): 400 com `invalid_grant`; é
   reconexão, não escolha de modelo. */
export const INVALID_GRANT_400 = Object.freeze({type: 'provider.auth', status: 400,
  message: 'xAI request failed (400): {"error":"invalid_grant","error_description":"Invalid or unknown refresh token"}'});
export const PROVIDER_TRANSPORT_ECONNREFUSED = Object.freeze({type: 'provider.transport',
  message: 'ECONNREFUSED: Unable to connect. Is the computer able to access the url?'});
export const PROVIDER_TRANSPORT_SELF_SIGNED = Object.freeze({type: 'provider.transport',
  message: 'DEPTH_ZERO_SELF_SIGNED_CERT: self signed certificate'});
const DEFAULT_COMMANDS = [{name: 'init', description: 'guided AGENTS.md setup'}, {name: 'review', description: 'review changes'}];

/* Stream longo da sonda de desempenho (`tests/perf-probe.mjs --only=stream`):
   12 parágrafos, 24 fórmulas, lista, cerca de código e títulos, do mesmo jeito
   que o fake anterior do motor emitia antes de o Pi sair. */
export function longStreamText() {
  const paragraphs = Array.from({length: 12}, (_, i) => [
    `## Passo ${i + 1}`,
    `A ideia central é aplicar $f(x)=x^{${i + 1}}+${i}$ e conferir o sinal.`,
    '- derive termo a termo\n- simplifique antes de substituir\n- confira a unidade no fim',
    `$$\\int_0^1 x^{${i + 1}}\\,dx=\\frac{1}{${i + 2}}$$`,
    `Um trecho de código para fixar:\n\n\`\`\`js\nconst derivada = (x) => ${i + 1} * x ** ${i};\n\`\`\``,
  ].join('\n\n'));
  return paragraphs.join('\n\n') + '\n\nFim da resposta longa do tutor.';
}

/* Rodada da prova (B.11 fatia 6): os três estágios do tutor isolado
   (`no-hints-tutor.cjs` da 1.5.3) voltam no JSON estrito que cada host
   valida, para a cadeia generate/capture/submit/grade andar em GUI nos
   dois motores. O porte manda as instruções e o contexto na mesma
   mensagem; a 1.5.3 manda só o contexto (as instruções vão como system
   do worker). Os dois caminhos são reconhecidos — pela instrução ou pela
   forma exata do contexto, com subconjunto estrito de chaves para nenhum
   outro contexto do fake cair aqui. */
const QUESTOES_PROVA_FAKE = [
  'Calcule a derivada de x^2 + 3x.',
  'Enuncie o teorema do valor intermediário para funções contínuas.',
  'Determine se a matriz [[2,1],[0,3]] é diagonalizável e justifique.',
];
const SOLUCOES_PROVA_FAKE = [
  '2x + 3',
  "f contínua em [a, b] implica f'(c) = (f(b) - f(a)) / (b - a) para algum c em (a, b).",
  'Sim: os autovalores 2 e 3 são distintos, logo há base de autovetores.',
];
const NOTAS_PROVA_FAKE = [
  {correct: true, feedback: 'Correto: a derivada está certa.', errorKind: 'none'},
  {correct: false, feedback: 'Rever o enunciado do teorema.', errorKind: 'concept'},
  {correct: false, feedback: 'Rever autovalores e autovetores.', errorKind: 'method'},
];

/** Extrai o objeto JSON embutido (a mensagem do porte traz instruções antes dele). */
function extrairJsonProva(raw) {
  const tentativas = [raw];
  const quebra = raw.lastIndexOf('\n\n');
  if (quebra >= 0) tentativas.push(raw.slice(quebra + 2));
  tentativas.push(raw.slice(raw.lastIndexOf('{')));
  for (const tentativa of tentativas) {
    try {
      const valor = JSON.parse(tentativa);
      if (valor && typeof valor === 'object') return valor;
    } catch { /* próximo candidato */ }
  }
  return null;
}

/** Resposta do estágio da rodada da prova, ou null fora da rodada. */
function respostaEstagioProva(raw, contexto) {
  const objeto = contexto && typeof contexto === 'object' && !Array.isArray(contexto) ? contexto : null;
  const chaves = objeto ? Object.keys(objeto) : [];
  const soh = (...esperadas) => !!objeto && chaves.every((chave) => esperadas.includes(chave));
  const total = Array.isArray(objeto?.key) ? objeto.key.length
    : Array.isArray(objeto?.questions) ? objeto.questions.length : 3;
  if (raw.includes('Compare the image of the student submission')
    || (Array.isArray(objeto?.key) && soh('questions', 'key'))) {
    return JSON.stringify({grade: Array.from({length: total || 3}, (_, i) =>
      NOTAS_PROVA_FAKE[i] || {correct: false, feedback: 'Rever a resolução.', errorKind: 'execution'})});
  }
  if (raw.includes('Solve the frozen questions')
    || (Array.isArray(objeto?.questions) && soh('questions'))) {
    return JSON.stringify({key: Array.from({length: total || 3}, (_, i) =>
      SOLUCOES_PROVA_FAKE[i] || `Solução sintética ${i + 1}.`)});
  }
  if (raw.includes('Generate 3 distinct exam questions')
    || (!objeto?.questions && 'exam' in (objeto || {}) && soh('subject', 'exam'))) {
    return JSON.stringify({questions: [...QUESTOES_PROVA_FAKE]});
  }
  return null;
}

/**
 * Resposta padrão do fake. Contexto de quiz (JSON com `section` e `text`) vira
 * um cartão válido; o resto continua a resposta de texto de sempre. Sem isso o
 * `livros-quiz` registrava `Unexpected token 'R'` no desk.log ao abrir um livro.
 * @param {string} text mensagem recebida
 * @returns {string}
 * @example fakeReply(JSON.stringify({section:'Capítulo 1',text:'trecho'}))
 */
export function fakeReply(text) {
  const raw = String(text || '');
  /* Pergunta inválida de propósito (#581): a tela de falha permanente do
     quiz/prova precisa de um caso real de formato recusado. */
  if (process.env.FAKE_OPENCODE_QUIZ === 'invalido') return '{"question":"Pergunta sintética sem alternativas"}';
  const doEstagioProva = respostaEstagioProva(raw, extrairJsonProva(raw));
  if (doEstagioProva) return doEstagioProva;
  try {
    const context = JSON.parse(raw);
    /* Exercício de livro (#721 etapa 2, como na fixture do SDK): dica e
       conferência voltam em JSON, com a mesma regra de gabarito. */
    if (context && (context.action === 'hint' || context.action === 'check') && typeof context.answer === 'string') {
      if (context.action === 'check') return JSON.stringify(context.attempt === 'Uma tabela'
        ? {correct: true, text: 'Certo. Essa estrutura registra os próximos elementos.'}
        : {correct: false, text: 'Ainda não. Pense em como organizar os elementos.'});
      if (!context.hints?.length && !context.rejected) return JSON.stringify({text: context.answer});
      return JSON.stringify({text: ['Compare as opções de organização.', 'Escreva os primeiros elementos.', 'Observe como cada entrada aponta para a seguinte.'][context.hints.length] || 'Observe como cada entrada aponta para a seguinte.'});
    }
    if (context && typeof context.section === 'string' && typeof context.text === 'string') {
      return JSON.stringify({
        question: `Pergunta sintética sobre ${context.section}`,
        options: [{label: 'Resposta certa'}, {label: 'Resposta errada'}],
        correctAnswer: 'Resposta certa',
        explanation: 'Explicação sintética do quiz falso.',
      });
    }
  } catch {
    /* não é contexto de quiz: segue como texto */
  }
  return `Resposta do OpenCode falso: ${raw.slice(-40)}`;
}

/**
 * Sobe o servidor falso numa porta efêmera.
 * @param {{password?: string, models?: object[], integrations?: object[], connections?: Record<string, object[]>, oauthOutcome?: 'complete'|'pending'|'failed'|'expired'|'short', oauthPolls?: number, oauthMode?: 'auto'|'code', keyOutcome?: 'accept'|'reject', loginModels?: object[], commands?: object[], reply?: (text: string) => string, announceModel?: boolean,
 *   promptStatus?: number, revertStatus?: number, dropAfterAccept?: boolean, ask?: boolean, permission?: {action: string, resources?: string[], metadata?: object},
 *   permissionEvent?: 'asked'|'v2', permissionReply?: 'decision'|'reply',
 *   tool?: {name: string, input: object, output: string}, mcpCall?: {name: string, input: object},
  *   tokens?: object, failTurn?: 'free-tier'|'free-limit'|'network'|'unreachable'|'model-not-found'|'model-not-found-session-error'|'auth-invalid-grant'|'desk-error', turnDelayMs?: number, stream?: {deltas?: number, delayMs?: number}, log?: (entry: object) => void,
 *   queueLog?: (entry: object) => void, refusalLog?: (entry: object) => void,
 *   emptyCatalogReads?: number, partialCatalogReads?: number, catalogHiddenModels?: string[], announceModel?: boolean,
 *   emptyIntegrationReads?: number,
 *   catalogDelayMs?: number, refuseModelTurn?: string, defaultModelStatus?: number, defaultModelNull?: boolean, defaultModelDelayMs?: number, modelPostDelayMs?: number,
 *   promptLog?: (value: string) => void, chaos?: string[], reviewDraft?: string, reviewDelayMs?: number,
 *   mcpBefore?: string, mcpAfter?: string, historyHoldFile?: string, mcpReplaceRecovers?: boolean,
 *   autoCompact?: ''|'ended'|'failed', autoCompactAfter?: number, autoCompactDelayMs?: number, autoCompactText?: string, autoCompactMessage?: string, autoCompactDuring?: boolean,
 *   manualCompact?: ''|'ended'|'failed', manualCompactMessage?: string}} [options]
 *   `autoCompact` emite a compactação que o servidor faz sozinho (sem POST `/compact`) depois do turno `autoCompactAfter`; `failed` leva `autoCompactMessage` como a frase do provedor (#77). `autoCompactDuring` antecipa para antes do fim do turno (#599).
 *   `manualCompact` faz o mesmo no fim do POST `/compact`; `failed` leva `manualCompactMessage` (#599).
 * @example const serve = await createFakeOpencodeServe({password: 'p'}); // serve.url, serve.requests, serve.close()
 */
export async function createFakeOpencodeServe(options = {}) {
  const {password = '', models = DEFAULT_MODELS, commands = DEFAULT_COMMANDS, reply = fakeReply,
    log = () => {}, queueLog = () => {}, refusalLog = () => {}, promptLog = () => {}, reviewDraft = '', reviewDelayMs = 0, mcpBefore = '', mcpAfter = ''} = options;
  const autoCompact = options.autoCompact === 'failed' ? 'failed' : options.autoCompact === 'ended' ? 'ended' : '';
  const autoCompactDuring = options.autoCompactDuring === true;
  const autoCompactAfter = Math.max(1, Number(options.autoCompactAfter) || 1);
  const autoCompactDelayMs = Math.max(0, Number(options.autoCompactDelayMs ?? 50));
  const autoCompactText = String(options.autoCompactText || 'Resumo automático da conversa.');
  const autoCompactMessage = String(options.autoCompactMessage || '');
  const manualCompact = options.manualCompact === 'failed' ? 'failed' : options.manualCompact === 'ended' ? 'ended' : '';
  const manualCompactMessage = String(options.manualCompactMessage || '');
  const state = {promptStatus: options.promptStatus || 200, instructionsStatus: options.instructionsStatus || 0, instructionMaxBytes: options.instructionMaxBytes || 0, dropAfterAccept: !!options.dropAfterAccept, ask: !!options.ask, permission: options.permission || null, permissionEvent: options.permissionEvent || 'asked', permissionReply: options.permissionReply || 'decision', tool: options.tool || null, steps: options.steps || null, mcpCall: options.mcpCall || null, mcpStatus: options.mcpStatus || 'connected', mcpPendingFile: options.mcpPendingFile || '', mcpReplaceRecovers: !!options.mcpReplaceRecovers, mcpDeleted: false, failTurn: options.failTurn || '', pageSize: options.pageSize || 0, turnDelay: options.turnDelayMs ?? 10, stream: options.stream || null, mcpCalls: Array.isArray(options.mcpCalls) ? [...options.mcpCalls] : null, tokens: options.tokens || {input: 900, output: 100, reasoning: 0, cache: {read: 0, write: 0}}, chaos: new Set(Array.isArray(options.chaos) ? options.chaos : []), refusePrefix: options.refusePrefix || '', revertStatus: options.revertStatus ?? 200, reviewDraft: String(reviewDraft || ''), reviewDelay: reviewDelayMs, mcpBefore: String(mcpBefore || ''), mcpAfter: String(mcpAfter || ''), historyHoldFile: String(options.historyHoldFile || ''), lastMcpResult: '', announceModel: !!options.announceModel, catalogDelay: Math.max(0, Number(options.catalogDelayMs) || 0), refuseModelTurn: String(options.refuseModelTurn || ''), defaultModelStatus: Number(options.defaultModelStatus) || 200, defaultModelNull: !!options.defaultModelNull, defaultModelDelay: Math.max(0, Number(options.defaultModelDelayMs) || 0), modelPostDelay: Math.max(0, Number(options.modelPostDelayMs) || 0)};
  const requests = [];
  const sessions = new Map();
  const mcp = new Map();
  const integrations = (options.integrations || DEFAULT_INTEGRATIONS).map((item) => ({...item, methods: Array.isArray(item.methods) ? item.methods : []}));
  const connections = {};
  for (const [id, list] of Object.entries(options.connections || {})) connections[id] = Array.isArray(list) ? [...list] : [];
  const attempts = new Map();
  const auth = {oauthOutcome: options.oauthOutcome || 'complete', oauthPolls: options.oauthPolls ?? 1, oauthMode: options.oauthMode || 'auto', keyOutcome: options.keyOutcome || 'accept', loginModels: Array.isArray(options.loginModels) ? options.loginModels : []};
  const authModels = new Map();
  /* O `serve` real anuncia o modelo no `message.updated` antes de fechar o
     passo; sem isso o rodapé vivo não tem modelo para mostrar. Os testes que
     conferem o rodapé ligam esta opção. */
  /* O `/api/model` real pode vir vazio ou parcial antes de os plugins de
     provedor assentarem (#528). O teste escolhe quantas leituras iniciais são
     vazias e quantas omitem `catalogHiddenModels`. */
  let integrationEmptyReads = Math.max(0, Number(options.emptyIntegrationReads) || 0);
  const warmup = {
    emptyReads: Math.max(0, Number(options.emptyCatalogReads) || 0),
    partialReads: Math.max(0, Number(options.partialCatalogReads) || 0),
    hidden: new Set(Array.isArray(options.catalogHiddenModels) ? options.catalogHiddenModels : []),
  };
  let catalogReads = 0;
  const streams = new Set();
  const pendingAsk = new Map();
  const json = (res, status, payload) => { res.writeHead(status, {'content-type': 'application/json'}); res.end(status === 204 ? '' : JSON.stringify(payload)); };
  const authorized = (req) => !password || req.headers.authorization === `Basic ${Buffer.from(`opencode:${password}`).toString('base64')}`;
  const emit = (type, data) => { const block = `data: ${JSON.stringify({id: `evt_${Math.random().toString(36).slice(2)}`, type, data})}\n\n`; for (const res of streams) res.write(block); };
  const mcpKey = (directory, name) => `${directory}\0${name}`;

  /* Turnos em voo: o log da fila precisa saber se o prompt chegou com o motor
     ocupado, e o steer derruba o turno anterior (como o servidor real). */
  function clearTurn(session) {
    for (const timer of session.timers || []) clearTimeout(timer);
    session.timers = [];
  }
  function later(session, ms, fn) {
    const timer = setTimeout(() => {
      session.timers = (session.timers || []).filter((item) => item !== timer);
      fn();
    }, ms);
    session.timers = [...(session.timers || []), timer];
    return timer;
  }
  function beginTurn(session) {
    session.busy = true;
    session.turn = `${Date.now()}`;
  }
  /* Variante da #599: a compactação automática falha DURANTE o turno, antes
     de `session.busy` cair, para a janela exercitar o cartão com o turno vivo. */
  function autoCompactBeforeEnd(session) {
    if (!autoCompact || !autoCompactDuring || session.autoCompacted) return;
    if (session.turns !== autoCompactAfter) return;
    session.autoCompacted = true;
    emit('session.compaction.started', {sessionID: session.id, reason: 'threshold'});
    if (autoCompact === 'failed') {
      emit('session.compaction.failed', {sessionID: session.id, reason: 'threshold', error: autoCompactMessage ? {message: autoCompactMessage} : {}});
      return;
    }
    emit('session.compaction.ended', {sessionID: session.id, reason: 'threshold', text: autoCompactText});
  }
  function endTurn(session) {
    /* Um incremento por turno (#623): `autoCompactBeforeEnd` e
       `scheduleAutoCompact` só conferem `session.turns` — com DURING e
       AFTER>1, contar duas vezes disparava a compactação no turno errado. */
    session.turns = (session.turns || 0) + 1;
    autoCompactBeforeEnd(session);
    clearTurn(session);
    session.busy = false;
    session.turn = '';
    scheduleAutoCompact(session);
  }

  /* Compactação automática (#77): o `opencode serve` compacta sozinho quando o
     contexto enche. O fake emite UMA por sessão, sem POST nosso, depois do
     turno `autoCompactAfter` terminar; `failed` leva a frase do provedor. */
  function scheduleAutoCompact(session) {
    if (!autoCompact || session.autoCompacted || session.turns !== autoCompactAfter) return;
    session.autoCompacted = true;
    setTimeout(() => {
      emit('session.compaction.started', {sessionID: session.id, reason: 'threshold'});
      if (autoCompact === 'failed') {
        emit('session.compaction.failed', {sessionID: session.id, reason: 'threshold', error: autoCompactMessage ? {message: autoCompactMessage} : {}});
        return;
      }
      emit('session.compaction.ended', {sessionID: session.id, reason: 'threshold', text: autoCompactText});
      session.messages.push({id: `msg_ac${Date.now()}`, type: 'compaction', status: 'completed', text: autoCompactText});
    }, autoCompactDelayMs).unref?.();
  }

  /* Revert por fronteira (#164), conferido no `opencode serve` 2.2.4 real em
     2026-11-10: o stage NÃO esconde a pergunta nem o que veio depois no GET de
     mensagens; ele só grava `revert` na sessão (o GET da sessão o expõe). O
     prompt comita cortando dali antes de gravar a fala nova; o DELETE limpa o
     revert pendente. A recusa HTTP antes do aceite deixa o revert pendente. */
  function revertIndex(session) {
    if (!session.revert) return -1;
    return session.messages.findIndex((item) => item.id === session.revert);
  }
  function commitRevert(session) {
    const at = revertIndex(session);
    session.revert = null;
    if (at >= 0) session.messages.splice(at);
  }

  /* A chamada de ferramenta fica na mensagem do assistente como o servidor v2
     a grava (`SessionMessageAssistantTool` do SDK oficial): `{type:'tool', id,
     name, state:{status, input, content}}`. Sem isso o histórico do fake não
     teria o que o histórico real tem. */
  function modelKeyOf(session) {
    const ref = session.model;
    return ref && typeof ref === 'object' ? `${ref.providerID}/${ref.id}` : '';
  }

  function modelTurnRefused(session) {
    return state.refuseModelTurn && (state.refuseModelTurn === '*' || modelKeyOf(session) === state.refuseModelTurn);
  }

  function failModelTurn(session, assistantID) {
    const error = {type: 'provider.no-route', message: `Model unavailable: ${modelKeyOf(session)}`};
    failProviderTurn(session, assistantID, error);
  }

  /* O mesmo caminho do SSE para os erros reais do provedor (#577). */
  function failProviderTurn(session, assistantID, error) {
    emit('session.step.started', {sessionID: session.id, assistantMessageID: assistantID});
    emit('session.step.failed', {sessionID: session.id, assistantMessageID: assistantID, error});
    emit('session.execution.failed', {sessionID: session.id, error});
    endTurn(session);
  }

  /* A recusa de modelo que o servidor manda como `session.error`, sem
     `execution.failed` (#577, revisão): o leitor precisa tratá-la igual. */
  function failModelSessionError(session, assistantID) {
    emit('session.step.started', {sessionID: session.id, assistantMessageID: assistantID});
    emit('session.error', {sessionID: session.id, error: MODEL_NOT_FOUND_400});
    endTurn(session);
  }

  function announceModel(session, assistantID) {
    if (!state.announceModel) return;
    emit('message.updated', {sessionID: session.id, info: {id: assistantID, role: 'assistant', model: session.model || null}});
  }

  function finishTurn(session, text, assistantID, toolPart = null) {
    if (modelTurnRefused(session)) { failModelTurn(session, assistantID); return; }
    const answer = reply(text);
    announceModel(session, assistantID);
    emit('session.text.delta', {sessionID: session.id, assistantMessageID: assistantID, delta: answer.slice(0, 8)});
    emit('session.text.ended', {sessionID: session.id, assistantMessageID: assistantID, text: answer});
    const content = [...(toolPart ? [toolPart] : []), {type: 'text', text: answer}];
    session.messages.push({id: assistantID, type: 'assistant', content, time: {created: Date.now()}, tokens: state.tokens, model: session.model || {id: models[0]?.id, providerID: 'opencode'}});
    /* Steer que chegou durante a resposta: entra agora, na mesma execução. */
    const pending = session.pendingSteer;
    if (pending) {
      session.pendingSteer = null;
      later(session, 80, () => finishTurn(session, pending, `msg_a${Math.random().toString(36).slice(2, 10)}`));
      return;
    }
    endTurn(session);
    emit('session.execution.succeeded', {sessionID: session.id});
  }

  /** Fala simples do assistente: um passo com texto e o fim do turno. */
  function answer(session, text, assistantID) {
    if (modelTurnRefused(session)) { failModelTurn(session, assistantID); return; }
    emit('session.step.started', {sessionID: session.id, assistantMessageID: assistantID});
    announceModel(session, assistantID);
    emit('session.text.started', {sessionID: session.id, assistantMessageID: assistantID});
    emit('session.text.delta', {sessionID: session.id, assistantMessageID: assistantID, delta: text.slice(0, 8)});
    emit('session.text.ended', {sessionID: session.id, assistantMessageID: assistantID, text});
    session.messages.push({id: assistantID, type: 'assistant', content: [{type: 'text', text}], time: {created: Date.now()}, tokens: state.tokens, model: session.model || {id: models[0]?.id, providerID: 'opencode'}});
    emit('session.step.ended', {sessionID: session.id, assistantMessageID: assistantID});
    endTurn(session);
    emit('session.execution.succeeded', {sessionID: session.id});
  }

  /* Turno longo do item 15 (chat-follow): pensamento recolhido + ferramenta +
     texto que passa da vista, com uma imagem opcional que carrega depois. */
  function longTurn(session, text, assistantID) {
    const image = process.env.FAKE_OPENCODE_LONG_IMAGE ? `\n\n![Figura de teste](${process.env.FAKE_OPENCODE_LONG_IMAGE})` : '';
    const body = Array.from({length: 60}, (_, i) => `Parágrafo ${i + 1}: a resposta longa continua para provar que a conversa acompanha o fim do turno.`).join('\n\n') + image;
    const thought = 'Vou montar uma resposta longa com uma ferramenta no meio.';
    const callID = 'long-tool';
    emit('session.step.started', {sessionID: session.id, assistantMessageID: assistantID});
    emit('session.reasoning.delta', {sessionID: session.id, assistantMessageID: assistantID, delta: thought});
    emit('session.reasoning.ended', {sessionID: session.id, assistantMessageID: assistantID, text: thought});
    emit('session.tool.input.started', {sessionID: session.id, assistantMessageID: assistantID, id: callID, name: 'web_search'});
    emit('session.tool.called', {sessionID: session.id, assistantMessageID: assistantID, id: callID, input: {query: 'resposta longa'}});
    emit('session.tool.success', {sessionID: session.id, assistantMessageID: assistantID, id: callID, content: [{type: 'text', text: 'resultado de teste'}]});
    emit('session.step.ended', {sessionID: session.id, assistantMessageID: assistantID});
    const finish = () => {
      const toolPart = {type: 'tool', id: callID, name: 'web_search', state: {status: 'completed', input: {query: 'resposta longa'}, content: [{type: 'text', text: 'resultado de teste'}], structured: {}}, time: {created: Date.now(), completed: Date.now()}};
      const finalID = `${assistantID}b`;
      emit('session.step.started', {sessionID: session.id, assistantMessageID: finalID});
      emit('session.text.delta', {sessionID: session.id, assistantMessageID: finalID, delta: body.slice(0, 8)});
      emit('session.text.ended', {sessionID: session.id, assistantMessageID: finalID, text: body});
      session.messages.push({id: finalID, type: 'assistant', content: [toolPart, {type: 'text', text: body}], time: {created: Date.now()}, tokens: state.tokens, model: session.model || {id: models[0]?.id, providerID: 'opencode'}});
      emit('session.step.ended', {sessionID: session.id, assistantMessageID: finalID});
      endTurn(session);
      emit('session.execution.succeeded', {sessionID: session.id});
    };
    const hold = Number(process.env.FAKE_OPENCODE_LONG_HOLD_MS || 0);
    if (hold) later(session, hold, finish); else finish();
  }

  /* Diário com pensamento e busca, como o Pi de teste do hunt-chat. */
  function worklogTurn(session, assistantID) {
    const thought = 'Vou considerar a pergunta com calma.';
    const callID = 'search-pensar';
    emit('session.step.started', {sessionID: session.id, assistantMessageID: assistantID});
    emit('session.reasoning.delta', {sessionID: session.id, assistantMessageID: assistantID, delta: thought});
    emit('session.reasoning.ended', {sessionID: session.id, assistantMessageID: assistantID, text: thought});
    emit('session.tool.input.started', {sessionID: session.id, assistantMessageID: assistantID, id: callID, name: 'web_search'});
    emit('session.tool.called', {sessionID: session.id, assistantMessageID: assistantID, id: callID, input: {query: 'kojima xbox'}});
    const output = [{type: 'text', text: '1. [OD](https://example.com/od)'}];
    emit('session.tool.success', {sessionID: session.id, assistantMessageID: assistantID, id: callID, content: output});
    emit('session.step.ended', {sessionID: session.id, assistantMessageID: assistantID});
    const text = 'É o OD.';
    const finalID = `${assistantID}b`;
    emit('session.step.started', {sessionID: session.id, assistantMessageID: finalID});
    emit('session.text.delta', {sessionID: session.id, assistantMessageID: finalID, delta: text});
    emit('session.text.ended', {sessionID: session.id, assistantMessageID: finalID, text});
    emit('session.step.ended', {sessionID: session.id, assistantMessageID: finalID});
    session.messages.push({id: finalID, type: 'assistant', content: [{type: 'thinking', thinking: thought}, {type: 'tool', id: callID, name: 'web_search', state: {status: 'completed', input: {query: 'kojima xbox'}, content: output, structured: {}}, time: {created: Date.now(), completed: Date.now()}}, {type: 'text', text}], time: {created: Date.now()}, tokens: state.tokens, model: session.model || {id: models[0]?.id, providerID: 'opencode'}});
    endTurn(session);
    emit('session.execution.succeeded', {sessionID: session.id});
  }

  function failFreeTier(session, assistantID) {
    emit('session.step.started', {sessionID: session.id, assistantMessageID: assistantID});
    emit('session.step.failed', {sessionID: session.id, assistantMessageID: assistantID, error: FREE_TIER_403});
    emit('session.execution.failed', {sessionID: session.id, error: FREE_TIER_403});
  }

  /* Sem rede (auditoria rodada 4, sem-conexão): o fetch do provedor morre no
     DNS, como o Node real (`fetch failed` com causa `EAI_AGAIN`). */
  function failNetwork(session, assistantID) {
    const error = {message: 'fetch failed', cause: {code: 'EAI_AGAIN', message: 'getaddrinfo EAI_AGAIN api.openai.com'}};
    emit('session.step.started', {sessionID: session.id, assistantMessageID: assistantID});
    emit('session.step.failed', {sessionID: session.id, assistantMessageID: assistantID, error});
    emit('session.execution.failed', {sessionID: session.id, error});
  }

  /* O limite do grátis só vale para modelo grátis (medido no 2.2.4 real: o
     pago responde): com outro modelo na sessão, o turno responde normal. Sem
     modelo na sessão (padrão do servidor), vale como grátis. */
  function isFreeSessionModel(session) {
    const ref = session.model || null;
    if (!ref || typeof ref !== 'object') return true;
    const found = models.find((model) => String(model.providerID) === String(ref.providerID || '') && String(model.id) === String(ref.id || ''));
    if (!found) return /free/i.test(String(ref.id || ''));
    const cost = Array.isArray(found.cost) ? found.cost[0] : found.cost;
    return Number(cost?.input) === 0 && Number(cost?.output) === 0;
  }

  function failFreeLimit(session, text, assistantID) {
    if (!isFreeSessionModel(session)) { finishTurn(session, text, assistantID); return; }
    /* "429 depois de eventos": um passo de pensamento antes da falha, para o
       teste provar que o diário que já tinha trabalho também ganha o passo de
       erro (#145). */
    if (state.chaos.has('free-limit-thinking')) {
      state.chaos.delete('free-limit-thinking');
      emit('session.step.started', {sessionID: session.id, assistantMessageID: assistantID});
      emit('session.reasoning.delta', {sessionID: session.id, assistantMessageID: assistantID, delta: 'Vou responder.'});
      emit('session.reasoning.ended', {sessionID: session.id, assistantMessageID: assistantID, text: 'Vou responder.'});
      emit('session.step.ended', {sessionID: session.id, assistantMessageID: assistantID});
    }
    emit('session.step.started', {sessionID: session.id, assistantMessageID: assistantID});
    emit('session.step.failed', {sessionID: session.id, assistantMessageID: assistantID, error: FREE_LIMIT_429});
    emit('session.execution.failed', {sessionID: session.id, error: FREE_LIMIT_429});
  }

  /* Resposta em VÁRIOS passos (#112), como o 2.2.4 real: cada passo do modelo
     tem o seu `assistantMessageID`, com texto → ferramenta → texto. O teste de
     janela usa este roteiro para provar que a fala do passo anterior não
     reaparece no fim do turno. `think` entra no começo do passo, no MESMO
     `assistantMessageID` da fala (#104: pensamento e texto no mesmo passo). */
  function runSteps(session, steps, index = 0) {
    if (index >= steps.length) { endTurn(session); emit('session.execution.succeeded', {sessionID: session.id}); return; }
    const step = steps[index];
    const assistantID = `msg_s${index}${Math.random().toString(36).slice(2, 10)}`;
    emit('session.step.started', {sessionID: session.id, assistantMessageID: assistantID});
    if (step.think) {
      emit('session.reasoning.delta', {sessionID: session.id, assistantMessageID: assistantID, delta: step.think});
      emit('session.reasoning.ended', {sessionID: session.id, assistantMessageID: assistantID, text: step.think});
    }
    if (step.text) {
      emit('session.text.started', {sessionID: session.id, assistantMessageID: assistantID});
      emit('session.text.delta', {sessionID: session.id, assistantMessageID: assistantID, delta: step.text.slice(0, 8)});
      emit('session.text.ended', {sessionID: session.id, assistantMessageID: assistantID, text: step.text});
    }
    let toolPart = null;
    if (step.tool) {
      const callID = String(step.tool.id || `call_${Math.random().toString(36).slice(2, 8)}`);
      const output = Array.isArray(step.tool.content) ? step.tool.content : [{type: 'text', text: step.tool.output || 'ok'}];
      emit('session.tool.input.started', {sessionID: session.id, assistantMessageID: assistantID, id: callID, name: step.tool.name});
      emit('session.tool.called', {sessionID: session.id, assistantMessageID: assistantID, id: callID, input: step.tool.input || {}});
      emit('session.tool.success', {sessionID: session.id, assistantMessageID: assistantID, id: callID, content: output});
      toolPart = {type: 'tool', id: callID, name: step.tool.name, state: {status: 'completed', input: step.tool.input || {}, content: output, structured: {}}, time: {created: Date.now(), completed: Date.now()}};
    }
    session.messages.push({id: assistantID, type: 'assistant', content: [...(step.think ? [{type: 'thinking', thinking: step.think}] : []), ...(step.text ? [{type: 'text', text: step.text}] : []), ...(toolPart ? [toolPart] : [])], time: {created: Date.now()}, tokens: state.tokens, model: session.model || {id: models[0]?.id, providerID: 'opencode'}});
    emit('session.step.ended', {sessionID: session.id, assistantMessageID: assistantID});
    later(session, state.turnDelay, () => runSteps(session, steps, index + 1));
  }

  /* Ferramenta do MCP `mesa` (#70), como o 2.0.32 faz: sem `codemode: false`
     no registro, o modelo só a alcança por dentro da `execute` (é o nome que o
     SSE mostra); com ele, o nome é `mesa_<ferramenta>`. A chamada vai de
     verdade ao servidor registrado, depois do `tool.called`. */
  /* `previaId: "$last"`/`activityId: "$last"` no input de um teste resolve para
     o id que a chamada MCP anterior devolveu (#62: prévia e a revisão dela). */
  function mcpInputOf(input) {
    if (!input || typeof input !== 'object') return input;
    const next = {...input};
    const preview = /previaId\s+"(prv-[a-z0-9]{8,24})"/.exec(state.lastMcpResult);
    const activity = /Quadro publicado: (act-[a-z0-9][a-z0-9-]{2,63}) v\d+/.exec(state.lastMcpResult);
    const piece = /pecaId\s+"(act-[a-z0-9][a-z0-9-]{2,63})"/.exec(state.lastMcpResult);
    if (next.previaId === '$last' && preview) next.previaId = preview[1];
    if (next.activityId === '$last' && activity) next.activityId = activity[1];
    if (next.pecaId === '$last' && piece) next.pecaId = piece[1];
    return next;
  }

  async function mcpTurn(session, text, assistantID, call = state.mcpCall) {
    const {name} = call;
    const input = mcpInputOf(call.input);
    /* Sem `connected` o servidor real tira as ferramentas da sessão (#63):
       o turno vira só texto, como o modelo sem `mesa_*`. */
    if (state.mcpStatus !== 'connected' && state.mcpStatus !== 'ready') {
      answer(session, 'As ferramentas da Summa não estão disponíveis nesta sessão.', assistantID);
      return;
    }
    /* Texto antes e depois da ferramenta (#42): o quadro precisa achar o lugar
       dele no meio da fala do tutor, não só no fim da mensagem. */
    const beforeID = state.mcpBefore ? `${assistantID}b` : '';
    const afterID = state.mcpBefore ? `${assistantID}a` : assistantID;
    if (state.mcpBefore) {
      emit('session.step.started', {sessionID: session.id, assistantMessageID: beforeID});
      emit('session.text.started', {sessionID: session.id, assistantMessageID: beforeID});
      emit('session.text.ended', {sessionID: session.id, assistantMessageID: beforeID, text: state.mcpBefore});
      emit('session.step.ended', {sessionID: session.id, assistantMessageID: beforeID});
    }
    /* O MCP é POR PASTA no servidor real: o mesmo nome `mesa` convive entre a
       sessão principal e o chat lateral. Chave sem a pasta fazia o cartão do
       lateral cair na conversa principal (#74). */
    const config = mcp.get(mcpKey(session.location?.directory || '', 'mesa'));
    const direct = config?.codemode === false;
    const callID = String(call.id || `call_${Math.random().toString(36).slice(2, 8)}`);
    const toolName = direct ? `mesa_${name}` : 'execute';
    const toolInput = direct ? input : {code: `await tools.mesa.${name}(${JSON.stringify(input)})`};
    emit('session.tool.input.started', {sessionID: session.id, id: callID, name: toolName});
    emit('session.tool.called', {sessionID: session.id, id: callID, input: toolInput});
    const toolContent = config ? await callMcpTool(config, name, input) : [{type: 'text', text: 'MCP mesa não registrado.'}];
    const result = toolContent.map((part) => part.text || '').join('\n');
    state.lastMcpResult = result;
    const images = toolContent.filter((part) => part.type === 'image').map((part) => ({mimeType: part.mimeType, data: part.data}));
    if (process.env.FAKE_OPENCODE_MCP_LOG) { try { fs.appendFileSync(process.env.FAKE_OPENCODE_MCP_LOG, `${JSON.stringify({name, result, ...(images.length ? {images} : {})})}\n`); } catch { /* log opcional */ } }
    const output = toolContent;
    emit('session.tool.success', {sessionID: session.id, id: callID, content: output});
    const toolPart = {type: 'tool', id: callID, name: toolName, state: {status: 'completed', input: toolInput, content: output, structured: {}}, time: {created: Date.now(), completed: Date.now()}};
    const answerText = state.mcpAfter || reply(text);
    emit('session.step.started', {sessionID: session.id, assistantMessageID: afterID});
    emit('session.text.started', {sessionID: session.id, assistantMessageID: afterID});
    emit('session.text.delta', {sessionID: session.id, assistantMessageID: afterID, delta: answerText.slice(0, 8)});
    emit('session.text.ended', {sessionID: session.id, assistantMessageID: afterID, text: answerText});
    emit('session.step.ended', {sessionID: session.id, assistantMessageID: afterID});
    const content = [...(state.mcpBefore ? [{type: 'text', text: state.mcpBefore}] : []), toolPart, {type: 'text', text: answerText}];
    session.messages.push({id: assistantID, type: 'assistant', content, time: {created: Date.now()}, tokens: state.tokens, model: session.model || {id: models[0]?.id, providerID: 'opencode'}});
    /* Steer que chegou durante a resposta: entra agora, na mesma execução. */
    const pending = session.pendingSteer;
    if (pending) {
      session.pendingSteer = null;
      later(session, 80, () => finishTurn(session, pending, `msg_a${Math.random().toString(36).slice(2, 10)}`));
      return;
    }
    endTurn(session);
    emit('session.execution.succeeded', {sessionID: session.id});
  }

  /* Resposta longa token a token, como o `opencode serve` real emite
     `session.text.delta`: a sonda mede a repintura da conversa durante o
     stream. O `session.text.ended` fecha com o texto inteiro (o leitor só
     entrega o sufixo que faltar). */
  function streamTurn(session, assistantID) {
    const full = longStreamText();
    const chunks = Math.max(1, Number(state.stream?.deltas) || 240);
    const step = Math.max(1, Math.ceil(full.length / chunks));
    const delay = Math.max(0, Number(state.stream?.delayMs) || 25);
    emit('session.step.started', {sessionID: session.id, assistantMessageID: assistantID});
    emit('session.text.started', {sessionID: session.id, assistantMessageID: assistantID});
    let at = 0;
    const timer = setInterval(() => {
      if (at >= full.length) {
        clearInterval(timer);
        emit('session.text.ended', {sessionID: session.id, assistantMessageID: assistantID, text: full});
        session.messages.push({id: assistantID, type: 'assistant', content: [{type: 'text', text: full}], time: {created: Date.now()}, tokens: state.tokens, model: session.model || {id: models[0]?.id, providerID: 'opencode'}});
        emit('session.step.ended', {sessionID: session.id, assistantMessageID: assistantID});
        endTurn(session);
        emit('session.execution.succeeded', {sessionID: session.id});
        return;
      }
      emit('session.text.delta', {sessionID: session.id, assistantMessageID: assistantID, delta: full.slice(at, at + step)});
      at += step;
    }, delay);
    /* O Parar também cala a resposta que está chegando. */
    session.timers = [...(session.timers || []), timer];
  }

  function runTurn(session, text) {
    const assistantID = `msg_a${Math.random().toString(36).slice(2, 10)}`;
    /* Rodada da prova: o contexto em JSON dos estágios vence os ramos por
       palavra-chave abaixo (a questão antiga do teorema, p. ex., caía no
       ramo do Pitágoras e nunca chegava ao reply). */
    if (respostaEstagioProva(text, extrairJsonProva(text))) { later(session, state.turnDelay, () => finishTurn(session, text, assistantID)); return; }
    if (state.stream && /stream longo/i.test(text)) { later(session, state.turnDelay, () => streamTurn(session, assistantID)); return; }
    const chaos = (name) => {
      if (!state.chaos.has(name)) return false;
      state.chaos.delete(name);
      return true;
    };
    if (/^\[Resultado do cartão:/.test(text)) { later(session, state.turnDelay, () => answer(session, 'Recebi o resultado do cartão.', assistantID)); return; }
    /* Rascunho de revisão (#93): o contexto do diálogo chega como JSON; a
       sessão temporária não tem MCP e a resposta é só o JSON do rascunho. */
    if (state.reviewDraft && /^\{"question"/.test(text)) { later(session, state.reviewDelay, () => answer(session, state.reviewDraft, assistantID)); return; }
    const mcpCall = state.mcpCalls ? state.mcpCalls.shift() : state.mcpCall;
    if (mcpCall) { later(session, state.turnDelay, () => mcpTurn(session, text, assistantID, mcpCall)); return; }
    if (state.dropAfterAccept) { later(session, 15, () => { for (const res of streams) res.destroy(); }); return; }
    if (state.failTurn === 'free-tier') { later(session, state.turnDelay, () => failFreeTier(session, assistantID)); return; }
    if (state.failTurn === 'free-limit') { later(session, state.turnDelay, () => failFreeLimit(session, text, assistantID)); return; }
    if (state.failTurn === 'network') { later(session, state.turnDelay, () => failNetwork(session, assistantID)); return; }
    if (state.failTurn === 'unreachable') { later(session, state.turnDelay, () => failProviderTurn(session, assistantID, PROVIDER_TRANSPORT_ECONNREFUSED)); return; }
    if (state.failTurn === 'model-not-found') { later(session, state.turnDelay, () => failProviderTurn(session, assistantID, MODEL_NOT_FOUND_400)); return; }
    if (state.failTurn === 'model-not-found-session-error') { later(session, state.turnDelay, () => failModelSessionError(session, assistantID)); return; }
    if (state.failTurn === 'auth-invalid-grant') { later(session, state.turnDelay, () => failProviderTurn(session, assistantID, INVALID_GRANT_400)); return; }
    if (chaos('stream-abort')) {
      later(session, state.turnDelay, () => {
        emit('session.text.delta', {sessionID: session.id, assistantMessageID: assistantID, delta: 'A resposta começou e vai'});
        for (const res of streams) res.destroy();
      });
      return;
    }
    if (chaos('desk-error')) {
      later(session, state.turnDelay, () => {
        emit('session.step.started', {sessionID: session.id, assistantMessageID: assistantID});
        emit('session.text.delta', {sessionID: session.id, assistantMessageID: assistantID, delta: 'Começou a responder…'});
        const error = {message: 'Falha de teste no meio da resposta.'};
        emit('session.step.failed', {sessionID: session.id, assistantMessageID: assistantID, error});
        emit('session.execution.failed', {sessionID: session.id, error});
        endTurn(session);
      });
      return;
    }
    if (chaos('stall')) {
      later(session, state.turnDelay, () => {
        emit('session.step.started', {sessionID: session.id, assistantMessageID: assistantID});
        emit('session.text.delta', {sessionID: session.id, assistantMessageID: assistantID, delta: 'Vou travar agora…'});
      });
      return;
    }
    if (state.steps) { later(session, state.turnDelay, () => runSteps(session, state.steps)); return; }
    if (/falha do provedor/i.test(text)) {
      later(session, state.turnDelay, () => {
        emit('session.step.started', {sessionID: session.id, assistantMessageID: assistantID});
        const error = {message: 'Erro de teste do provedor.'};
        emit('session.step.failed', {sessionID: session.id, assistantMessageID: assistantID, error});
        emit('session.execution.failed', {sessionID: session.id, error});
        endTurn(session);
      });
      return;
    }
    if (/resposta longa/i.test(text)) { later(session, state.turnDelay, () => longTurn(session, text, assistantID)); return; }
    if (/pensar profundo/i.test(text)) { later(session, state.turnDelay, () => worklogTurn(session, assistantID)); return; }
    if (/teorema/i.test(text)) { later(session, state.turnDelay, () => answer(session, 'A identidade de Pitágoras: $a^2 + b^2 = c^2$ vale em triângulos retângulos.\n\n$$E = mc^2$$', assistantID)); return; }
    let toolPart = null;
    if (state.tool) {
      const callID = String(state.tool.id || `call_${Math.random().toString(36).slice(2, 8)}`);
      const output = [{type: 'text', text: state.tool.output}];
      emit('session.tool.input.started', {sessionID: session.id, id: callID, name: state.tool.name});
      emit('session.tool.called', {sessionID: session.id, id: callID, input: state.tool.input});
      emit('session.tool.success', {sessionID: session.id, id: callID, content: output});
      toolPart = {type: 'tool', id: callID, name: state.tool.name, state: {status: 'completed', input: state.tool.input, content: output, structured: {}}, time: {created: Date.now(), completed: Date.now()}};
    }
    if (state.permission) {
      const id = `per_${Math.random().toString(36).slice(2, 8)}`;
      pendingAsk.set(id, () => finishTurn(session, text, assistantID, toolPart));
      emit(state.permissionEvent === 'v2' ? 'permission.v2.asked' : 'permission.asked', {sessionID: session.id, id, ...state.permission});
      return;
    }
    if (state.ask) {
      const id = `per_${Math.random().toString(36).slice(2, 8)}`;
      pendingAsk.set(id, () => finishTurn(session, text, assistantID, toolPart));
      emit('permission.asked', {sessionID: session.id, id, action: 'read', resources: ['/fora/x.pdf']});
      return;
    }
    later(session, state.turnDelay, () => finishTurn(session, text, assistantID, toolPart));
  }

  function sessionRoute(req, res, body, session, tail) {
    if (req.method === 'GET' && tail === '') return json(res, 200, {data: {id: session.id, model: session.model, ...(session.revert ? {revert: {messageID: session.revert, files: []}} : {})}});
    /* O 2.2.4 real só encontra a sessão com `?location[directory]=…`; sem a
       query o DELETE responde 404 e a sessão fica (#93). O fake cobra o mesmo
       contrato para o teste provar a chamada certa. */
    if (req.method === 'DELETE' && tail.startsWith('?')) {
      const location = new URLSearchParams(tail.slice(1)).get('location[directory]');
      if (!location) return json(res, 404, {_tag: 'SessionNotFound'});
      sessions.delete(session.id);
      return json(res, 204);
    }
    if (req.method === 'PATCH' && tail === '') return json(res, 204);
    if (req.method === 'POST' && tail === '/model') {
      /* O 2.3.2/2.4.5 aceitam qualquer ref na escrita; a recusa vem no turno
         (`provider.no-route`). O fake não inventa validação aqui (#528).
         `modelPostDelayMs` segura a escrita (§657): o envio novo cai entre o
         pedido e a resposta, como na rede real. */
      const apply = () => {
        session.model = body?.model;
        return json(res, 204);
      };
      if (state.modelPostDelay) setTimeout(apply, state.modelPostDelay).unref?.();
      else apply();
      return;
    }
    if (req.method === 'GET' && tail.startsWith('/message')) {
      const reply = () => {
        /* O 2.2.4 não esconde o histórico no GET durante o revert pendente. */
        const list = tail.includes('order=desc') ? [...session.messages].reverse() : session.messages;
        if (!state.pageSize) return json(res, 200, {data: list, cursor: {previous: null, next: null}});
        /* Paginado como o servidor real: o cursor aqui é só o índice. */
        const start = Number(new URLSearchParams(tail.split('?')[1] || '').get('cursor') || 0);
        const end = start + state.pageSize;
        return json(res, 200, {data: list.slice(start, end), cursor: {previous: null, next: end < list.length ? String(end) : null}});
      };
      /* Reabrir antes de religar (#66): o teste segura o histórico do servidor
         enquanto confere a pintura que veio do descritor local. */
      if (!state.historyHoldFile || !fs.existsSync(state.historyHoldFile)) { reply(); return; }
      const started = Date.now();
      const timer = setInterval(() => {
        if (fs.existsSync(state.historyHoldFile) && Date.now() - started < 60000) return;
        clearInterval(timer);
        reply();
      }, 25);
      timer.unref?.();
      return;
    }
    if (req.method === 'POST' && tail.startsWith('/interrupt?') && new URLSearchParams(tail.split('?')[1]).get('resume') === 'true') {
      /* Interrupt com retomada (2.2.7): para a execução em voo e segue com o
         steer pendente; sem steer pendente, só para. */
      const wasBusy = !!session.busy;
      clearTurn(session);
      if (wasBusy) emit('session.execution.interrupted', {sessionID: session.id, reason: 'user'});
      const pending = session.pendingSteer;
      session.pendingSteer = null;
      if (wasBusy && pending) {
        emit('session.execution.started', {sessionID: session.id});
        later(session, 80, () => finishTurn(session, pending, `msg_a${Math.random().toString(36).slice(2, 10)}`));
      } else {
        session.busy = false;
        session.turn = '';
      }
      return json(res, 200, {data: {interrupted: wasBusy}});
    }
    if (req.method === 'POST' && tail === '/interrupt') {
      /* Interromper cancela o turno em voo de verdade: sem isso o timer longo
         do fake (fila) respondia depois do Parar e sujava a janela. */
      clearTurn(session);
      session.busy = false;
      session.turn = '';
      session.pendingSteer = null;
      emit('session.execution.interrupted', {sessionID: session.id});
      return json(res, 204);
    }
    if (req.method === 'POST' && tail === '/revert/stage') {
      if (state.revertStatus !== 200) return json(res, state.revertStatus, {_tag: 'Refused'});
      const messageID = String(body?.messageID || '');
      const found = session.messages.some((item) => item.id === messageID && item.type === 'user');
      if (!found) return json(res, 404, {_tag: 'MessageNotFoundError', sessionID: session.id, messageID, message: `Message not found: ${messageID}`});
      session.revert = messageID;
      return json(res, 200, {data: {messageID, files: []}});
    }
    if (req.method === 'DELETE' && tail === '/revert') {
      session.revert = null;
      return json(res, 204);
    }
    if (req.method === 'POST' && tail === '/revert/commit') {
      commitRevert(session);
      return json(res, 204);
    }
    if (req.method === 'POST' && tail === '/prompt') {
      const text = String(body?.text || '');
      if (state.promptStatus !== 200) return json(res, state.promptStatus, {_tag: 'Refused'});
      /* Recusa de teste ANTES do aceite, como o servidor recusa modelo/chave. */
      if (state.refusePrefix && text.startsWith(state.refusePrefix)) {
        refusalLog({at: Date.now(), message: text});
        return json(res, 409, {_tag: 'Refused', message: 'Recusa de teste antes do aceite'});
      }
      /* Aceite: o prompt comita o revert pendente antes de gravar a fala nova. */
      commitRevert(session);
      const id = String(body?.id || `msg_${Date.now()}`);
      queueLog({message: text, streamingBehavior: body?.delivery === 'steer' ? 'steer' : 'followUp', inFlight: !!session.busy, images: Array.isArray(body?.files) ? body.files.length : 0});
      const steer = body?.delivery === 'steer' && session.busy;
      session.messages.push({id, type: 'user', text, time: {created: Date.now()}});
      json(res, 200, {data: {type: 'user', id, sessionID: session.id, delivery: body?.delivery || 'queue'}});
      if (steer) {
        /* Como o 2.2.7: o steer NÃO corta a resposta; entra "antes da próxima
           chamada do modelo" (fim da resposta em voo) ou num
           `interrupt?resume=true`, que é o que o "Enviar agora" da Mesa pede. */
        session.pendingSteer = text;
        return;
      }
      beginTurn(session);
      runTurn(session, text);
      return;
    }
    if (req.method === 'POST' && tail === '/message') {
      /* O `coletarTextoTutor` do porte posta as partes pela rota de
         mensagem do serve real; sem ela a coleta dos estágios (quiz,
         dicas, prova) morria em 404 (B.11 fatia 6). O texto é a junção
         das partes `text`, como o turno do `/prompt`. */
      const textoPartes = Array.isArray(body?.parts)
        ? body.parts.filter((parte) => parte?.type === 'text').map((parte) => String(parte.text || '')).join('')
        : String(body?.text || '');
      const idMensagem = String(body?.id || `msg_${Date.now()}`);
      session.messages.push({id: idMensagem, type: 'user', text: textoPartes, time: {created: Date.now()}});
      json(res, 200, {data: {type: 'user', id: idMensagem, sessionID: session.id}});
      beginTurn(session);
      runTurn(session, textoPartes);
      return;
    }
    if (req.method === 'POST' && tail === '/command') {
      if (!commands.some((item) => item.name === body?.name)) return json(res, 404, {_tag: 'CommandNotFound'});
      json(res, 204);
      beginTurn(session);
      runTurn(session, `/${body.name} ${body.text || ''}`);
      return;
    }
    if (req.method === 'POST' && tail === '/compact') {
      json(res, 200, {data: {type: 'compaction', id: String(body?.id || 'msg_c'), sessionID: session.id}});
      setTimeout(() => {
        emit('session.compaction.started', {sessionID: session.id, inputID: body?.id, reason: 'manual'});
        if (manualCompact === 'failed') {
          emit('session.compaction.failed', {sessionID: session.id, inputID: body?.id, reason: 'manual', error: manualCompactMessage ? {message: manualCompactMessage} : {}});
          return;
        }
        emit('session.compaction.ended', {sessionID: session.id, reason: 'manual', text: 'Resumo falso da conversa.'});
        session.messages.push({id: `msg_k${Date.now()}`, type: 'compaction', status: 'completed', text: 'Resumo falso da conversa.'});
      }, 10);
      return;
    }
    const permission = /^\/permission\/([^/]+)\/reply$/.exec(tail);
    if (req.method === 'POST' && permission) {
      /* O 1.19.5 (v2) só entende `reply`; o 2.0.32 usa `decision`. */
      if (state.permissionReply === 'reply' && typeof body?.reply !== 'string') return json(res, 400, {_tag: 'InvalidRequestError'});
      const resume = pendingAsk.get(decodeURIComponent(permission[1]));
      if (!resume) return json(res, 404, {_tag: 'NotFound'});
      pendingAsk.delete(decodeURIComponent(permission[1]));
      json(res, 204);
      if ((body?.decision || body?.reply) === 'reject') emit('session.execution.failed', {sessionID: session.id, error: {message: 'rejected'}});
      else resume();
      return;
    }
    json(res, 404, {_tag: 'RouteNotFound'});
  }

  function instructionValue(body) {
    if (typeof body?.value === 'string') return body.value;
    if (body?.value && typeof body.value.text === 'string') return body.value.text;
    return '';
  }

  /* Canal experimental de instruções (v2). `instructionsStatus` simula o binário
     2.0.32, que não tem a rota. */
  function instructionsRoute(req, res, body) {
    const match = /^\/api\/experimental\/session\/([^/]+)\/instructions\/entries(?:\/([^/?]+))?$/.exec(String(req.url || '').split('?')[0]);
    if (!match) return false;
    if (state.instructionsStatus) { json(res, state.instructionsStatus, {_tag: 'RouteNotFound'}); return true; }
    const session = sessions.get(decodeURIComponent(match[1]));
    if (!session) { json(res, 404, {_tag: 'SessionNotFoundError'}); return true; }
    if (!session.instructions) session.instructions = new Map();
    const key = match[2] ? decodeURIComponent(match[2]) : '';
    if (req.method === 'GET' && !key) {
      json(res, 200, {data: [...session.instructions].map(([entryKey, value]) => ({key: entryKey, value}))});
      return true;
    }
    if (req.method === 'PUT' && key) {
      const value = instructionValue(body);
      const bytes = Buffer.byteLength(value);
      if (state.instructionMaxBytes && bytes > state.instructionMaxBytes) {
        json(res, 413, {_tag: 'InstructionEntryValueTooLargeError', actualBytes: bytes, maxBytes: state.instructionMaxBytes});
        return true;
      }
      session.instructions.set(key, value);
      promptLog(value);
      json(res, 204);
      return true;
    }
    if (req.method === 'DELETE' && key) { session.instructions.delete(key); json(res, 204); return true; }
    json(res, 404, {_tag: 'RouteNotFound'});
    return true;
  }

  function authModelsFor() {
    const out = [...models];
    for (const list of authModels.values()) out.push(...list);
    return out;
  }

  /* A primeira leitura vazia e as seguintes parciais reproduzem o servidor
     logo depois de subir; depois disso a lista é a completa. */
  function catalogForRead() {
    catalogReads += 1;
    const all = authModelsFor();
    if (catalogReads <= warmup.emptyReads) return [];
    if (catalogReads <= warmup.emptyReads + warmup.partialReads) {
      return all.filter((model) => !warmup.hidden.has(`${model.providerID}/${model.id}`));
    }
    return all;
  }

  function defaultModelFor() {
    const first = models[0] || null;
    return first ? {id: first.id, providerID: first.providerID, name: first.name || first.id} : null;
  }

  function addConnection(id) {
    connections[id] = [...(connections[id] || []), {type: 'credential', id: `cred_${id}`, label: 'Fake account', method: 'oauth'}];
    if (auth.loginModels.length) authModels.set(id, auth.loginModels);
  }

  function integrationRoute(req, res, body, bare) {
    if (req.method === 'GET' && bare === '/api/integration') {
      /* O serve real recém-subido devolve a lista vazia até o catálogo
         assentar; o teste escolhe quantas leituras iniciais são vazias. */
      if (integrationEmptyReads > 0) { integrationEmptyReads--; return json(res, 200, {location: {directory: process.cwd()}, data: []}); }
      return json(res, 200, {location: {directory: process.cwd()}, data: integrations.map((item) => ({...item, connections: connections[item.id] || []}))});
    }
    const key = /^\/api\/integration\/([^/]+)\/connect\/key$/.exec(bare);
    if (req.method === 'POST' && key) {
      const id = decodeURIComponent(key[1]);
      if (!integrations.some((item) => item.id === id)) return json(res, 404, {_tag: 'IntegrationNotFoundError'});
      if (auth.keyOutcome === 'reject') return json(res, 401, {_tag: 'InvalidCredentialError', message: 'invalid api key sk-fake-secret-123456'});
      connections[id] = [...(connections[id] || []), {type: 'credential', id: `cred_${id}_key`, label: body?.label || 'API key', method: 'key'}];
      if (auth.loginModels.length) authModels.set(id, auth.loginModels);
      return json(res, 200, {data: {id: `cred_${id}_key`, integrationID: id, label: body?.label || 'API key', active: true, value: {type: 'key', key: '[oculto]'}}});
    }
    const oauth = /^\/api\/integration\/([^/]+)\/connect\/oauth$/.exec(bare);
    if (req.method === 'POST' && oauth) {
      const id = decodeURIComponent(oauth[1]);
      const item = integrations.find((entry) => entry.id === id);
      const method = item?.methods.find((entry) => entry.id === body?.methodID && entry.type === 'oauth');
      if (!method) return json(res, 400, {_tag: 'InvalidRequestError', message: 'unknown method'});
      const attemptID = `con_${Math.random().toString(36).slice(2)}`;
      const now = Date.now();
      const expires = auth.oauthOutcome === 'short' ? now + 900 : now + 10 * 60 * 1000;
      attempts.set(attemptID, {integrationID: id, polls: 0, expires, time: {created: now, expires}});
      return json(res, 200, {location: {directory: process.cwd()}, data: {
        attemptID,
        url: `https://auth.example.test/${id}?code=FAKE-${attemptID}`,
        instructions: `Enter code FAKE-${attemptID}`,
        mode: auth.oauthMode,
        time: {created: now, expires},
      }});
    }
    const attempt = /^\/api\/integration\/([^/]+)\/connect\/oauth\/([^/]+)(\/complete)?$/.exec(bare);
    if (!attempt) return false;
    const id = decodeURIComponent(attempt[1]);
    const attemptID = decodeURIComponent(attempt[2]);
    const found = attempts.get(attemptID);
    if (!found) return json(res, 404, {_tag: 'AttemptNotFoundError'});
    if (req.method === 'DELETE' && !attempt[3]) { attempts.delete(attemptID); return json(res, 204); }
    if (req.method === 'POST' && attempt[3] === '/complete') {
      attempts.delete(attemptID);
      addConnection(id);
      return json(res, 200, {data: {status: 'complete', time: found.time}});
    }
    if (req.method !== 'GET') return json(res, 405, {_tag: 'MethodNotAllowed'});
    if (auth.oauthOutcome === 'failed') return json(res, 200, {data: {status: 'failed', message: 'invalid key sk-fake-secret-123456', time: found.time}});
    if (auth.oauthOutcome === 'expired' || Date.now() > found.expires) return json(res, 200, {data: {status: 'expired', time: found.time}});
    if (auth.oauthOutcome === 'pending') return json(res, 200, {data: {status: 'pending', time: found.time}});
    found.polls += 1;
    if (found.polls < auth.oauthPolls) return json(res, 200, {data: {status: 'pending', time: found.time}});
    attempts.delete(attemptID);
    addConnection(id);
    return json(res, 200, {data: {status: 'complete', time: found.time}});
  }

  function route(req, res, body) {
    if (instructionsRoute(req, res, body)) return;
    const url = String(req.url || '');
    if (req.method === 'GET' && url === '/api/event') {
      res.writeHead(200, {'content-type': 'text/event-stream', 'cache-control': 'no-cache'});
      res.write(`data: ${JSON.stringify({type: 'server.connected', data: {}})}\n\n`);
      streams.add(res);
      res.on('close', () => streams.delete(res));
      return;
    }
    /* As rotas por pasta aceitam `?location[directory]=…` (deepObject). */
    const bare = url.split('?')[0];
    if (integrationRoute(req, res, body, bare) !== false) return;
    if (req.method === 'GET' && bare === '/api/model') {
      const send = () => json(res, 200, {location: {directory: process.cwd()}, data: catalogForRead()});
      if (state.catalogDelay) setTimeout(send, state.catalogDelay).unref?.(); else send();
      return;
    }
    if (req.method === 'GET' && bare === '/api/model/default') {
      const send = () => {
        if (state.defaultModelStatus !== 200) return json(res, state.defaultModelStatus, {_tag: 'Refused'});
        return json(res, 200, {location: {directory: process.cwd()}, data: state.defaultModelNull ? null : defaultModelFor()});
      };
      if (state.defaultModelDelay) setTimeout(send, state.defaultModelDelay).unref?.(); else send();
      return;
    }
    if (req.method === 'GET' && bare === '/api/command') return json(res, 200, {location: {directory: process.cwd()}, data: commands});
    if (req.method === 'GET' && bare === '/api/mcp') {
      const pending = state.mcpPendingFile && fs.existsSync(state.mcpPendingFile);
      const directory = new URLSearchParams(url.split('?')[1] || '').get('location[directory]') || '';
      const names = directory
        ? (mcp.has(mcpKey(directory, 'mesa')) ? ['mesa'] : [])
        : [...new Set([...mcp.keys()].map((key) => key.split('\0')[1]))];
      return json(res, 200, {data: names.map((name) => ({name, status: {status: pending ? 'pending' : state.mcpStatus}}))});
    }
    const mcpPut = /^\/api\/experimental\/mcp\/([^/?]+)/.exec(url);
    if (req.method === 'DELETE' && mcpPut) {
      const directory = new URLSearchParams(url.split('?')[1] || '').get('location[directory]') || '';
      mcp.delete(mcpKey(directory, decodeURIComponent(mcpPut[1])));
      state.mcpDeleted = true;
      return json(res, 204, {});
    }
    if (req.method === 'PUT' && mcpPut) {
      const directory = new URLSearchParams(url.split('?')[1] || '').get('location[directory]') || '';
      mcp.set(mcpKey(directory, decodeURIComponent(mcpPut[1])), body?.config);
      /* O PUT num servidor `failed` não o revive (#63); só o DELETE + PUT,
         como o fake da recuperação. */
      if (state.mcpDeleted && state.mcpReplaceRecovers) state.mcpStatus = 'connected';
      state.mcpDeleted = false;
      return json(res, 200, {data: {}});
    }
    if (req.method === 'POST' && url === '/api/session') {
      const id = String(body?.id || `ses_${Math.random().toString(36).slice(2)}`);
      if (!sessions.has(id)) sessions.set(id, {id, model: body?.model || null, location: body?.location || null, permissions: body?.permissions || null, messages: [], instructions: new Map(), revert: null});
      return json(res, 200, {data: {id, model: sessions.get(id).model}});
    }
    const session = /^\/api\/session\/([^/?]+)(.*)$/.exec(url);
    if (session) {
      const found = sessions.get(decodeURIComponent(session[1]));
      if (!found) return json(res, 404, {_tag: 'SessionNotFound'});
      return sessionRoute(req, res, body, found, session[2] || '');
    }
    json(res, 404, {_tag: 'RouteNotFound'});
  }

  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      let body = null;
      if (raw) { try { body = JSON.parse(raw); } catch { body = raw; } }
      const entry = {method: req.method, url: req.url, body, authorized: authorized(req)};
      requests.push(entry);
      log(entry);
      if (!entry.authorized) return json(res, 401, {_tag: 'UnauthorizedError'});
      route(req, res, body);
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  server.unref();
  const {port} = /** @type {import('node:net').AddressInfo} */ (server.address());
  return {
    url: `http://127.0.0.1:${port}`, requests, sessions, mcp, state, emit, integrations, connections, attempts,
    close: () => new Promise((resolve) => { for (const res of streams) res.destroy(); server.closeAllConnections?.(); server.close(() => resolve()); }),
  };
}

/**
 * Chama uma ferramenta do MCP registrado como o OpenCode faz: por HTTP
 * Streamable quando `type === 'remote'` (com `url`/`headers`), ou subindo o
 * comando stdio quando `type === 'local'`.
 * @param {{type?: string, url?: string, headers?: Record<string, string>, command?: string[], environment?: Record<string, string>}} config
 * @param {string} name @param {object} input
 * @returns {Promise<Array<{type: string, text?: string, data?: string, mimeType?: string}>>} o conteúdo da resposta (ou do erro)
 */
function callMcpTool(config, name, input) {
  if (config?.type === 'remote' || (typeof config?.url === 'string' && config.url)) {
    return (async () => {
      const headers = {'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(config.headers || {})};
      const post = async (rpc) => {
        const res = await fetch(config.url, {method: 'POST', headers, body: JSON.stringify({jsonrpc: '2.0', ...rpc}), signal: AbortSignal.timeout(20000)});
        if (res.status === 202) return null;
        return res.json();
      };
      try {
        await post({id: 1, method: 'initialize', params: {protocolVersion: '2025-06-18', capabilities: {}, clientInfo: {name: 'fake-opencode', version: '1'}}});
        await post({method: 'notifications/initialized'});
        const rpc = await post({id: 2, method: 'tools/call', params: {name, arguments: input}});
        if (rpc?.error) return [{type: 'text', text: `erro ${rpc.error.message}`}];
        return Array.isArray(rpc?.result?.content) ? rpc.result.content : [];
      } catch (error) {
        return [{type: 'text', text: `MCP HTTP falhou: ${error?.message || error}`}];
      }
    })();
  }
  return new Promise((resolve) => {
    const child = spawn(config.command[0], config.command.slice(1), {env: {...process.env, ...config.environment}, stdio: ['pipe', 'pipe', 'ignore']});
    let buffer = '';
    const done = (content) => { child.kill(); resolve(Array.isArray(content) ? content : [{type: 'text', text: String(content)}]); };
    const timer = setTimeout(() => done([{type: 'text', text: 'MCP sem resposta em 20 s.'}]), 20000);
    child.on('error', (error) => { clearTimeout(timer); done([{type: 'text', text: `MCP não subiu: ${error.message}`}]); });
    child.stdout.on('data', (chunk) => {
      buffer += chunk;
      for (let end = buffer.indexOf('\n'); end >= 0; end = buffer.indexOf('\n')) {
        const line = buffer.slice(0, end); buffer = buffer.slice(end + 1);
        let rpc; try { rpc = JSON.parse(line); } catch { continue; }
        if (rpc.id !== 2) continue;
        clearTimeout(timer);
        done(rpc.error ? [{type: 'text', text: `erro ${rpc.error.message}`}] : (rpc.result?.content || []));
      }
    });
    const send = (rpc) => child.stdin.write(JSON.stringify({jsonrpc: '2.0', ...rpc}) + '\n');
    send({id: 1, method: 'initialize', params: {protocolVersion: '2025-06-18', capabilities: {}, clientInfo: {name: 'fake-opencode', version: '1'}}});
    send({id: 2, method: 'tools/call', params: {name, arguments: input}});
  });
}

/* Sessões e conexões semeadas para o teste de histórico (#115) e o estado
   "Conectado" do Host OpenCode (item 11): o arquivo apontado por
   FAKE_OPENCODE_SEED tem `{sessions:{<ses_…>:{messages:[…]}}}` e, opcional,
   `connections:{<integrationId>:[{type:'credential'|'env', id, label, method}]}`
   — o mesmo formato da opção `connections` e do `GET /api/integration`; só
   sintético, sem token real (`type:'credential'` basta para o `statusOf` do
   desk marcar connected: desk/src/opencode-providers-state.mjs:90-96). Sem
   `sessions`, o servidor falso só conhece a sessão depois do primeiro
   `POST /api/session`, e não dá para comparar cache do descritor × histórico
   nativo na abertura. */
function seedServe(serve, file) {
  if (!file) return;
  const seed = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const [id, entry] of Object.entries(seed.sessions || {})) {
    const messages = Array.isArray(entry) ? entry : entry?.messages || [];
    serve.sessions.set(id, {id, model: entry?.model || null, location: null, permissions: null, messages, instructions: new Map(), revert: null});
  }
  for (const [id, list] of Object.entries(seed.connections || {})) {
    serve.connections[id] = Array.isArray(list) ? list.filter((item) => item && typeof item === 'object').map((item) => ({...item})) : [];
  }
}

/* Modo executável: `fake-opencode.mjs serve --hostname 127.0.0.1 --port 0`,
   como a Mesa lança o binário. FAKE_OPENCODE_LOG grava os pedidos (JSONL) e o
   ambiente que importa — se a chave chegou, NUNCA o valor dela. */
async function runAsBinary(argv) {
  /* A triagem chama o CLI como a pessoa: `--version` e `models`. A guarda só
     nasce no modo `serve`: um timer aqui seguraria esses comandos curtos
     abertos para sempre. */
  if (argv[0] === '--version') {
    /* Atraso de teste na leitura da versão: mantém o envio na fase anterior à
       admissão, onde o `composer-box-ui` prova o Parar (#1). */
    const delay = Number(process.env.FAKE_OPENCODE_VERSION_DELAY_MS || 0);
    if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
    process.stdout.write('2.2.4\n');
    return;
  }
  if (argv[0] === 'models') {
    const models = process.env.FAKE_OPENCODE_EMPTY_MODELS === '1' ? [] : modelsFromEnv();
    for (const model of models) process.stdout.write(`${model.providerID}/${model.id}\n`);
    return;
  }
  if (argv[0] !== 'serve') { process.stderr.write(`fake-opencode: subcomando ${JSON.stringify(argv[0])} não existe; esperado "serve"\n`); process.exit(2); }
  /* Uma linha por processo `serve` iniciado: o teste da #538 prova que a troca
     de matéria reaproveita a subida (um só), em vez de abrir outra. */
  if (process.env.FAKE_OPENCODE_STARTS) fs.appendFileSync(process.env.FAKE_OPENCODE_STARTS, `${process.pid}\n`);
  /* Defesa do harness (#105): servo órfão depois que o app/teste morre não
     pode ficar vivo. O `opencode serve` real não faz isto; o fake faz para o
     teste não depender da guarda de quem o subiu. `FAKE_OPENCODE_IGNORE_PARENT_DEATH`
     desliga só no teste que encena a queda do dono de propósito. */
  const parentPid = process.ppid;
  const ownerPid = Number(process.env.MESA_TEST_OWNER_PID || 0);
  const ownerAlive = () => {
    try { process.kill(ownerPid, 0); return true; } catch (error) { return error?.code === 'EPERM'; }
  };
  if (process.env.FAKE_OPENCODE_IGNORE_PARENT_DEATH !== '1') {
    setInterval(() => {
      if (process.ppid !== parentPid || (ownerPid > 0 && !ownerAlive())) process.exit(0);
    }, 500);
  }
  const logFile = process.env.FAKE_OPENCODE_LOG || '';
  const write = (entry) => { if (logFile) fs.appendFileSync(logFile, JSON.stringify(entry) + '\n'); };
  write({start: true, argv, cwd: process.cwd(), keyPresent: !!process.env.OPENCODE_API_KEY, serverPasswordInherited: 'OPENCODE_SERVER_PASSWORD' in process.env});
  /* O host exige o sinal de carga do plugin da jaula (#89); o servidor falso
     faz o papel do plugin para os testes de janela não rodarem sem jaula. */
  const append = (file, entry) => {
    if (!file) return;
    try { fs.appendFileSync(file, `${JSON.stringify(entry)}\n`); } catch { /* o log do teste não derruba o motor */ }
  };
  const replyText = process.env.FAKE_OPENCODE_REPLY || '';
  const replyList = process.env.FAKE_OPENCODE_REPLIES ? JSON.parse(process.env.FAKE_OPENCODE_REPLIES) : null;
  let replyIndex = 0;
  const roundReplies = process.env.FAKE_OPENCODE_EXAM_ROUND ? JSON.parse(process.env.FAKE_OPENCODE_EXAM_ROUND) : null;
  const serve = await createFakeOpencodeServe({password: process.env.OPENCODE_PASSWORD || '', log: write,
    oauthOutcome: process.env.FAKE_OPENCODE_OAUTH || 'complete',
    oauthPolls: Number(process.env.FAKE_OPENCODE_OAUTH_POLLS || 1),
    oauthMode: process.env.FAKE_OPENCODE_OAUTH_MODE || 'auto',
    keyOutcome: process.env.FAKE_OPENCODE_KEY || 'accept',
    loginModels: process.env.FAKE_OPENCODE_LOGIN_MODELS ? JSON.parse(process.env.FAKE_OPENCODE_LOGIN_MODELS) : [],
    ...(process.env.FAKE_OPENCODE_EMPTY_MODELS === '1' ? {models: []} : process.env.FAKE_OPENCODE_MANY_MODELS || process.env.FAKE_OPENCODE_SECOND_MODEL || process.env.FAKE_OPENCODE_TEXT_ONLY || process.env.FAKE_OPENCODE_FAIL ? {models: modelsFromEnv()} : {}),
    emptyCatalogReads: Number(process.env.FAKE_OPENCODE_EMPTY_CATALOG_READS || 0),
    emptyIntegrationReads: Number(process.env.FAKE_OPENCODE_EMPTY_INTEGRATION_READS || 0),
    partialCatalogReads: Number(process.env.FAKE_OPENCODE_PARTIAL_CATALOG_READS || 0),
    catalogHiddenModels: String(process.env.FAKE_OPENCODE_CATALOG_HIDE || '').split(',').map((item) => item.trim()).filter(Boolean),
    announceModel: process.env.FAKE_OPENCODE_ANNOUNCE_MODEL === '1',
    catalogDelayMs: Number(process.env.FAKE_OPENCODE_CATALOG_DELAY_MS || 0),
    refuseModelTurn: process.env.FAKE_OPENCODE_REFUSE_MODEL_TURN || '',
    defaultModelStatus: Number(process.env.FAKE_OPENCODE_DEFAULT_MODEL_STATUS || 200),
    defaultModelNull: process.env.FAKE_OPENCODE_DEFAULT_MODEL_NULL === '1',
    defaultModelDelayMs: Number(process.env.FAKE_OPENCODE_DEFAULT_MODEL_DELAY_MS || 0),
    ...(replyList ? {reply: () => replyList[Math.min(replyIndex++, replyList.length - 1)]} : roundReplies ? {reply: (text) => {
      const request = JSON.parse(text);
      return JSON.stringify(roundReplies[request.key ? 'grade' : request.questions ? 'key' : 'questions']);
    }} : replyText ? {reply: (text) => process.env.FAKE_OPENCODE_REPLY_ECHO === '1' ? `${replyText}${text.slice(-40)}` : replyText} : {}),
    ask: process.env.FAKE_OPENCODE_ASK === '1', mcpCall: process.env.FAKE_OPENCODE_MCP_CALL ? JSON.parse(process.env.FAKE_OPENCODE_MCP_CALL) : null, mcpCalls: process.env.FAKE_OPENCODE_MCP_CALLS ? JSON.parse(process.env.FAKE_OPENCODE_MCP_CALLS) : null, failTurn: ['free-tier', 'free-limit', 'network', 'unreachable', 'model-not-found', 'model-not-found-session-error', 'auth-invalid-grant'].includes(process.env.FAKE_OPENCODE_FAIL) ? process.env.FAKE_OPENCODE_FAIL : undefined, promptStatus: Number(process.env.FAKE_OPENCODE_PROMPT_STATUS || 200),
    revertStatus: Number(process.env.FAKE_OPENCODE_REVERT_STATUS || 200),
    turnDelayMs: Number(process.env.FAKE_OPENCODE_QUEUE_HOLD_MS || 0) || undefined,
    chaos: String(process.env.FAKE_OPENCODE_CHAOS || '').split(',').map((item) => item.trim()).filter(Boolean),
    refusePrefix: process.env.FAKE_OPENCODE_REFUSAL_LOG ? 'falhar' : '',
    queueLog: (entry) => append(process.env.FAKE_OPENCODE_QUEUE_LOG, entry),
    refusalLog: (entry) => append(process.env.FAKE_OPENCODE_REFUSAL_LOG, entry),
    promptLog: (value) => { if (process.env.FAKE_OPENCODE_PROMPT_LOG) fs.writeFileSync(process.env.FAKE_OPENCODE_PROMPT_LOG, value); },
    reviewDraft: process.env.FAKE_OPENCODE_REVIEW_DRAFT || '', reviewDelayMs: Number(process.env.FAKE_OPENCODE_REVIEW_DELAY || 0),
    mcpBefore: process.env.FAKE_OPENCODE_MCP_BEFORE || '', mcpAfter: process.env.FAKE_OPENCODE_MCP_AFTER || '',
    mcpPendingFile: process.env.FAKE_OPENCODE_MCP_PENDING_FILE || '',
    historyHoldFile: process.env.FAKE_OPENCODE_HISTORY_HOLD_FILE || '',
    mcpStatus: process.env.FAKE_OPENCODE_MCP_STATUS || undefined,
    stream: process.env.FAKE_OPENCODE_STREAM === 'long' ? {deltas: Number(process.env.FAKE_OPENCODE_STREAM_DELTAS || 240), delayMs: Number(process.env.FAKE_OPENCODE_STREAM_DELTA_MS || 25)} : null,
    steps: process.env.FAKE_OPENCODE_STEPS ? JSON.parse(process.env.FAKE_OPENCODE_STEPS) : null,
    autoCompact: process.env.FAKE_OPENCODE_AUTO_COMPACT || '', autoCompactAfter: Number(process.env.FAKE_OPENCODE_AUTO_COMPACT_AFTER || 1),
    autoCompactDelayMs: Number(process.env.FAKE_OPENCODE_AUTO_COMPACT_DELAY_MS || 50),
    autoCompactText: process.env.FAKE_OPENCODE_AUTO_COMPACT_TEXT || undefined,
    autoCompactMessage: process.env.FAKE_OPENCODE_AUTO_COMPACT_MESSAGE || '',
    autoCompactDuring: process.env.FAKE_OPENCODE_AUTO_COMPACT_DURING === '1',
    manualCompact: process.env.FAKE_OPENCODE_MANUAL_COMPACT || '',
    manualCompactMessage: process.env.FAKE_OPENCODE_MANUAL_COMPACT_MESSAGE || ''});
  seedServe(serve, process.env.FAKE_OPENCODE_SEED || '');
  /* Subida lenta de propósito (#538): a janela fica em "Chamando…" enquanto o
     teste troca de matéria, como na primeira subida do OpenCode real. */
  const startDelay = Number(process.env.FAKE_OPENCODE_START_DELAY_MS || 0);
  if (startDelay > 0) await new Promise((resolve) => setTimeout(resolve, startDelay));
  process.stdout.write(`server listening on ${serve.url}\n`);
  setInterval(() => {}, 1 << 30);
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(0));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) runAsBinary(process.argv.slice(2));
