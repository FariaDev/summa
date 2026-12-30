// @ts-check
/* Retomada de conversa legada opencode da 1.5.3: o descritor copiado para
   `conversations/opencode-<uuid>.json` com `nativeEstablished: true` e
   `nativeSessionId: ses_...` abre em leitura no leitor-conversas (85a6267),
   mas na fiel essa conversa continua de verdade: o adaptador retoma o
   mesmo `ses_` no servidor (`GET` → `POST {id}` se o servidor não o conhece,
   `admitSession` de `opencode-adapter.cjs`), o turno vai pelo `opencode
   serve` real e o histórico mescla descritor×servidor sem apagar o antigo.
   A fiel retoma também o opencode NÃO estabelecido (`resume: false` do
   adaptador): com `ses_` válido o `POST {id}` o adota/recria, sem `ses_`
   (`nativeSessionId: null`) o servidor cunha um novo — só Pi/Claude abrem
   somente leitura (`tutor-bridge-host.cjs` lança `legacyReadOnly` fora do
   opencode). Este teste sobe o shim-boot real com o tutor fake ligado
   sobre um invoke fake (FS legado sintético + servidor OpenCode fake com
   estado) e prova: abrir legado retomável → enviar prompt → turno aceito
   no mesmo `ses_` → recarregar e ver antigo+novo uma vez só, com o arquivo
   legado intacto e a sessão própria do porte preservada; a não
   estabelecida sem `ses_` retoma com id cunhado na loja própria. Claude
   segue somente leitura. Falha sem a retomada (prompt recusado leitura). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analisarDescritorNativo, ehRetomavelLegada, mesclarHistoricoRetomada,
} from '../casca-real/leitor-legado.mjs';

const U_OPENCODE = '22222222-2222-4222-8222-222222222222';
const U_NAO_ESTABELECIDA = '77777777-7777-4777-8777-777777777777';
const U_CLAUDE = '11111111-1111-4111-8111-111111111111';
const SES_LEGADO = 'ses_legado_opencode1';
const T = (s) => 1700000000000 + s * 1000;
const DIR_RETOMADA = '/tmp/casca-teste-retomada';
const U_PORTE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CAMINHO_PORTE = `${DIR_RETOMADA}/conversations/opencode-${U_PORTE}.json`;
const CAMINHO_OPENCODE = `${DIR_RETOMADA}/conversations/opencode-${U_OPENCODE}.json`;
const CAMINHO_NAO_ESTABELECIDA = `${DIR_RETOMADA}/conversations/opencode-${U_NAO_ESTABELECIDA}.json`;

const arquivoOpenCode = `conversations/opencode-${U_OPENCODE}.json`;
const arquivoNaoEstabelecida = `conversations/opencode-${U_NAO_ESTABELECIDA}.json`;
const arquivoClaude = `conversations/claude-${U_CLAUDE}.json`;

const descritorRetomavel = {
  schemaVersion: 1, engine: 'opencode', id: U_OPENCODE, nativeSessionId: SES_LEGADO,
  nativeEstablished: true, courseId: 'calculo-legado-real', started: T(2), preview: 'Equações do 1º grau',
  model: 'opencode/modelo-legado',
  messages: [
    {role: 'user', content: [{type: 'text', text: 'Monte a equação'}]},
    {role: 'assistant', content: [{type: 'text', text: 'x + 3 = 10, então x = 7.'}]},
  ],
};
const descritorNaoEstabelecida = {
  schemaVersion: 1, engine: 'opencode', id: U_NAO_ESTABELECIDA, nativeSessionId: null,
  nativeEstablished: false, courseId: 'curso-b1', started: T(3), preview: 'Rascunho sem servidor',
  messages: [{role: 'user', content: [{type: 'text', text: 'pergunta sem resposta'}]}],
};
const descritorClaude = {
  schemaVersion: 1, engine: 'claude', id: U_CLAUDE, nativeSessionId: U_CLAUDE,
  nativeEstablished: true, courseId: 'curso-b1', started: T(1), preview: 'O que é fração?',
  messages: [{role: 'user', content: [{type: 'text', text: 'O que é fração?'}]}],
};

/** @type {Map<string, string>} FS virtual legado (relativo → texto) */
const legadoVirtual = new Map([
  [arquivoOpenCode, JSON.stringify(descritorRetomavel)],
  [arquivoNaoEstabelecida, JSON.stringify(descritorNaoEstabelecida)],
  [arquivoClaude, JSON.stringify(descritorClaude)],
]);
const legadoCopia = new Map(legadoVirtual);

/* ---- unidade: predicado e mescla (espelho da regra fiel) ---- */

const fala = (/** @type {string} */ papel, /** @type {string} */ texto, /** @type {string} [id] */ id) => ({
  role: papel, ...(id ? {id, uuid: id} : {}), content: [{type: 'text', text: texto}],
});

test('retomada: opencode válido retoma estabelecido ou não; pi/claude não', () => {
  assert.equal(ehRetomavelLegada({engine: 'opencode', nativeEstablished: true, nativeSessionId: SES_LEGADO, invalid: false}), true);
  /* Fiel: `resume: false` pula o GET e o POST adota/recria o mesmo `ses_`. */
  assert.equal(ehRetomavelLegada({engine: 'opencode', nativeEstablished: false, nativeSessionId: SES_LEGADO, invalid: false}), true);
  /* Sem `ses_` o servidor cunha um novo no POST (ramo `!this.sessionId`). */
  assert.equal(ehRetomavelLegada({engine: 'opencode', nativeEstablished: false, nativeSessionId: null, invalid: false}), true);
  /* O leitor projeta o `null` do descritor como '' (leitor-host abrirConversa). */
  assert.equal(ehRetomavelLegada({engine: 'opencode', nativeEstablished: false, nativeSessionId: '', invalid: false}), true);
  /* `ses_` fora do formato nem passa na validação fiel do descritor. */
  assert.equal(ehRetomavelLegada({engine: 'opencode', nativeEstablished: true, nativeSessionId: 'uuid-sem-ses', invalid: false}), false);
  assert.equal(ehRetomavelLegada({engine: 'claude', nativeEstablished: true, nativeSessionId: U_CLAUDE, invalid: false}), false);
  assert.equal(ehRetomavelLegada({engine: 'pi', nativeEstablished: true, nativeSessionId: SES_LEGADO, invalid: false}), false);
  assert.equal(ehRetomavelLegada({engine: 'opencode', nativeEstablished: true, nativeSessionId: SES_LEGADO, invalid: true}), false);
  const registro = analisarDescritorNativo(JSON.stringify(descritorRetomavel), arquivoOpenCode);
  assert.equal(registro?.nativeSessionId, SES_LEGADO);
});

test('retomada: mescla servidor×retrato sem duplicar nem apagar o antigo', () => {
  const retrato = [fala('user', 'Monte a equação'), fala('assistant', 'x + 3 = 10')];
  /* Servidor não conhecia: recriado vazio, só os turnos novos → concatena. */
  const novos = [fala('user', 'E se x+5?', 'msg_novo1'), fala('assistant', 'x = 5.', 'msg_novo2')];
  assert.deepEqual(mesclarHistoricoRetomada(retrato, novos).map((m) => m.content[0].text),
    ['Monte a equação', 'x + 3 = 10', 'E se x+5?', 'x = 5.']);
  /* Servidor conhecia a sessão inteira → ele manda (prefixo igual). */
  const completo = [fala('user', 'Monte a equação', 'msg_a'), fala('assistant', 'x + 3 = 10', 'msg_b'), ...novos];
  const mandou = mesclarHistoricoRetomada(retrato, completo);
  assert.equal(mandou.length, 4);
  assert.equal(mandou[0].id, 'msg_a');
  /* Recarregar depois da mescla persistida: subconjunto no servidor não duplica. */
  const mesclado = mesclarHistoricoRetomada(retrato, novos);
  assert.deepEqual(mesclarHistoricoRetomada(mesclado, novos), mesclado);
  /* Bordas. */
  assert.deepEqual(mesclarHistoricoRetomada(retrato, []), retrato);
  assert.deepEqual(mesclarHistoricoRetomada([], novos), novos);
});

/* ---- fiação no shim-boot (window.desk real, invoke fake com servidor) ---- */

/** @type {Map<string, string>} lojas próprias do porte (`estudo/*.json`); o
 * `tutor-sessoes.json` antigo fica parado (sem escrita nova) como decoy. */
const TUTOR_SESSOES_ANTIGO = JSON.stringify({
  counter: 1, current: 'ses_local_1',
  sessions: [{id: 'ses_local_1', path: 'tutor/ses_local_1', label: 'Conversa 1',
    preview: 'Porte atual', started: T(10), engine: 'opencode', origin: 'mesa', model: ''}],
  selecao: null, resumos: {},
});
const estudoVirtual = new Map([['tutor-sessoes.json', TUTOR_SESSOES_ANTIGO]]);
/** @type {Map<string, string>} descritores nativos vivos */
const conversasVirtual = new Map([
  [`opencode-${U_PORTE}.json`, JSON.stringify({
    schemaVersion: 1, engine: 'opencode', id: U_PORTE, nativeSessionId: 'ses_local_1',
    nativeEstablished: true, courseId: 'calculo-legado-real', started: T(10), preview: 'Porte atual', messages: [],
  })],
]);
const estadoInicial = {
  courseId: 'calculo-legado-real', activeCourseId: 'calculo-legado-real', session: CAMINHO_PORTE,
  courseStates: {'calculo-legado-real': {session: CAMINHO_PORTE, sessions: [
    {path: CAMINHO_PORTE, started: T(10), preview: 'Porte atual'},
  ]}},
};
let estadoVirtualTexto = JSON.stringify(estadoInicial);

/** Servidor OpenCode fake com estado: sessões por `ses_` (nasce vazio). */
const servidorSessoes = new Map();
let contadorServe = 0;
/** @type {Array<{metodo: string, rota: string, corpo: any}>} */
const chamadasTutor = [];

const MODELOS_HTTP = {data: [
  {id: 'deepseek-v4.1-flash-free', providerID: 'opencode', name: 'DeepSeek V4.1 Flash Free', capabilities: {input: ['text', 'image']}, variants: [{id: 'low'}], cost: [{input: 0, output: 0}], limit: {context: 200000}},
]};

/**
 * O `casca_tutor_http` fake: cria/reaproveita sessão pelo id (como o serve
 * real medido pela fiel), lista mensagens e aceita prompt gravando o turno.
 * @param {string} metodo @param {string} rota @param {string | null} corpoTexto
 * @returns {{status: number, payload: any}}
 */
function tutorHttpFake(metodo, rota, corpoTexto) {
  /** @type {any} */
  let corpo = null;
  try { corpo = corpoTexto ? JSON.parse(corpoTexto) : null; } catch { corpo = null; }
  chamadasTutor.push({metodo, rota, corpo});
  if (metodo === 'POST' && rota === '/api/session') {
    const id = typeof corpo?.id === 'string' && corpo.id ? corpo.id : `ses_fake_${++contadorServe}`;
    if (!servidorSessoes.has(id)) servidorSessoes.set(id, {id, messages: []});
    return {status: 200, payload: {data: {id}}};
  }
  if (metodo === 'GET' && rota === '/api/model') return {status: 200, payload: MODELOS_HTTP};
  if (metodo === 'GET' && rota === '/api/model/default') return {status: 200, payload: {data: {id: 'deepseek-v4.1-flash-free', providerID: 'opencode'}}};
  if (metodo === 'GET' && rota.startsWith('/api/integration')) return {status: 200, payload: {data: []}};
  if (metodo === 'GET' && rota.startsWith('/api/command')) return {status: 200, payload: {data: []}};
  const casa = /^\/api\/session\/([^/]+)(\/.*)?$/.exec(rota.split('?')[0]);
  if (casa) {
    const id = decodeURIComponent(casa[1]);
    const cauda = casa[2] || '';
    const sessao = servidorSessoes.get(id);
    if (!sessao) return {status: 404, payload: {_tag: 'SessionNotFound'}};
    if (metodo === 'GET' && cauda === '') return {status: 200, payload: {data: {id}}};
    if (metodo === 'GET' && cauda === '/message') return {status: 200, payload: {data: sessao.messages}};
    if (metodo === 'POST' && cauda === '/prompt') {
      const idMensagem = String(corpo?.id || `msg_${Date.now()}`);
      sessao.messages.push({id: idMensagem, type: 'user', text: String(corpo?.text || ''), time: {created: Date.now()}});
      sessao.messages.push({id: `${idMensagem}-resp`, type: 'assistant', content: [{type: 'text', text: 'Resposta do tutor retomado.'}], time: {created: Date.now()}});
      return {status: 200, payload: {data: {type: 'user', id: idMensagem, sessionID: id}}};
    }
    if (metodo === 'POST' && cauda === '/model') return {status: 204, payload: null};
    if (metodo === 'POST' && cauda.startsWith('/interrupt')) return {status: 200, payload: {data: {interrupted: false}}};
    return {status: 404, payload: null};
  }
  return {status: 404, payload: null};
}

/** @type {Record<string, (evento: any) => void>} */
const escutasTauri = {};
globalThis.window = globalThis;
Object.defineProperty(globalThis, 'navigator', {value: {language: 'pt-BR', languages: ['pt-BR']}, configurable: true});
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
/** @type {Map<string, (carga: any) => void>} */
const eventosSse = new Map();
globalThis.__TAURI__ = {
  event: {
    listen: async (/** @type {string} */ canal, /** @type {(evento: any) => void} */ tratar) => {
      eventosSse.set(canal, tratar);
      escutasTauri[canal] = tratar;
      return () => {};
    },
  },
};
globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    if (comando === 'casca_config') {
      return {dir: DIR_RETOMADA, estadoJson: estadoVirtualTexto, pdf: null, medir: false, tutorFake: true, tutorBinario: '/fake/opencode', capturarDisponivel: true};
    }
    if (comando === 'casca_gravar_estado') { estadoVirtualTexto = String(args?.estadoJson || '{}'); return undefined; }
    if (comando === 'casca_conversa_ler') return conversasVirtual.get(String(args?.nome || '')) ?? null;
    if (comando === 'casca_conversa_gravar') {
      conversasVirtual.set(String(args?.nome || ''), String(args?.texto || ''));
      return `${DIR_RETOMADA}/conversations/${String(args?.nome || '')}`;
    }
    if (comando === 'casca_conversa_turno_ler') return null;
    if (comando === 'casca_conversa_turno_remover') return false;
    if (comando === 'casca_config_ler') {
      return {existe: true, vault_existe: false, config: {
        vaultPath: '', runtimePath: '', piPath: '', claudePath: '', xournalPath: '', opencodePath: '',
        courses: [{id: 'calculo-legado-real', name: 'Calculo Legado', path: '/tmp/calculo-legado-real'}],
        hiddenCourses: [], desk: {panels: {}},
      }};
    }
    if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
    if (comando === 'casca_tutor_subir') return 'http://127.0.0.1:54321';
    if (comando === 'casca_tutor_pasta_conversa') return `/tmp/casca-teste-retomada/runtime/opencode-workspaces/${args.id}`;
    if (comando === 'casca_tutor_http') return tutorHttpFake(String(args.metodo || ''), String(args.rota || ''), args.corpo ?? null);
    if (comando === 'casca_estudo_ler') return estudoVirtual.get(args.nome) ?? null;
    if (comando === 'casca_estudo_gravar') { estudoVirtual.set(args.nome, args.texto); return undefined; }
    if (comando === 'casca_legado_listar') {
      return [...legadoVirtual.keys()].filter((rel) => rel.startsWith(`${args.pasta}/`)).sort();
    }
    if (comando === 'casca_legado_ler') return legadoVirtual.get(args.relativo) ?? null;
    if (comando === 'casca_legado_ler_base64') {
      const texto = legadoVirtual.get(args.relativo);
      return texto === undefined ? null : Buffer.from(texto, 'utf8').toString('base64');
    }
    return undefined;
  },
};

await import('../casca-real/shim-boot.mjs');
const desk = globalThis.window.desk;
await desk.init();

/** @param {string} tipo @param {Record<string, unknown>} [dados] */
function emitirSse(/** @type {string} */ tipo, /** @type {Record<string, unknown>} */ dados = {}) {
  eventosSse.get('casca-tutor-sse')?.({payload: {type: tipo, data: dados}});
}

/** @param {Record<string, any>[]} linhas @param {string} titulo */
function linhaPorTitulo(linhas, titulo) {
  return linhas.find((l) => l.title === titulo);
}

test('abrir legado opencode retomável adota o ses_ e recria a sessão no servidor', async () => {
  assert.ok(!servidorSessoes.has(SES_LEGADO), 'servidor começa sem conhecer o ses_ legado');
  const linhas = await desk.libraryChats();
  const alvo = linhaPorTitulo(linhas, 'Equações do 1º grau');
  assert.ok(alvo, `legado na biblioteca: ${JSON.stringify(linhas.map((l) => l.title))}`);
  const carga = await desk.libraryChatOpen(alvo.id);
  assert.equal(carga.session, CAMINHO_OPENCODE, 'sessão = caminho absoluto do descritor legado, como o record.id fiel');
  assert.equal(carga.engine, 'opencode');
  assert.deepEqual(carga.messages.map((/** @type {any} */ m) => m.content[0].text),
    ['Monte a equação', 'x + 3 = 10, então x = 7.']);
  assert.ok(carga.models.length > 0, 'carga de retomada traz o catálogo do tutor, como a fiel');
  /* A fiel em `admitSession`: GET 404 → POST com o mesmo id (recria vazio). */
  assert.ok(servidorSessoes.has(SES_LEGADO), 'sessão recriada no servidor com o mesmo ses_');
  assert.ok(chamadasTutor.some((c) => c.metodo === 'GET' && c.rota === `/api/session/${SES_LEGADO}`), 'GET da sessão antes de recriar');
  assert.ok(chamadasTutor.some((c) => c.metodo === 'POST' && c.rota === '/api/session' && c.corpo?.id === SES_LEGADO),
    'POST /api/session com o mesmo id');
});

test('enviar na conversa legada retomada vai ao tutor no mesmo ses_ e volta no recarregar', async () => {
  await desk.openSession(`legado:${arquivoOpenCode}`);
  /** @type {Array<Record<string, any>>} */
  const eventos = [];
  desk.onEvent((/** @type {any} */ e) => eventos.push(e));
  const antes = chamadasTutor.length;
  const retorno = await desk.prompt({text: 'E se somar 5 dos dois lados?', attemptId: 'tentativa-retomada'});
  assert.deepEqual(retorno, {streaming: true});
  const postPrompt = chamadasTutor.slice(antes).find((c) => c.metodo === 'POST' && c.rota === `/api/session/${SES_LEGADO}/prompt`);
  assert.ok(postPrompt, 'turno enviado ao POST /prompt do ses_ legado');
  assert.ok(String(postPrompt.corpo?.text || '').includes('E se somar 5 dos dois lados?'), 'texto do aluno no corpo');
  /* O turno liquida pelo SSE do serve fake (texto + execução concluída),
     como no app: o `turnoPrincipal` dobra a resposta no descritor vivo. */
  escutasTauri['casca-tutor-sse']?.({payload: {type: 'session.text.ended', data: {
    sessionID: SES_LEGADO, assistantMessageID: 'msg_resp_retomada', text: 'Resposta do tutor retomado.',
  }}});
  escutasTauri['casca-tutor-sse']?.({payload: {type: 'session.execution.succeeded', data: {sessionID: SES_LEGADO}}});
  /* Fiel (`tutor-engine-host.cjs:232`): estabelecida não carimba transcript
     importado (`!record.nativeEstablished` é falso). */
  const instrucoesEstabelecida = chamadasTutor
    .filter((c) => c.metodo === 'PUT' && c.rota.includes('/instructions/entries/'))
    .map((c) => String(c.corpo?.value?.text ?? c.corpo?.value ?? c.corpo?.text ?? ''))
    .join('');
  assert.ok(!instrucoesEstabelecida.includes('Transcrição importada para continuar este estudo'),
    'conversa estabelecida não recebe transcrição importada no prompt');
  assert.ok(eventos.some((e) => e.type === 'agent_start' && e.conversationId === CAMINHO_OPENCODE),
    `turno aberto na conversa adotada: ${JSON.stringify(eventos.map((e) => e.type))}`);

  const recarga = await desk.connect();
  const textos = recarga.messages.map((/** @type {any} */ m) => m.content.find((/** @type {any} */ p) => p.type === 'text')?.text);
  assert.equal(textos[0], 'Monte a equação', 'histórico antigo preservado');
  assert.equal(textos[1], 'x + 3 = 10, então x = 7.');
  assert.equal(textos.length, 4, `antigo + novo, sem duplicar: ${JSON.stringify(textos)}`);
  assert.ok(textos[2].includes('E se somar 5 dos dois lados?'), 'fala nova do aluno persistida');
  assert.equal(textos[3], 'Resposta do tutor retomado.', 'resposta nova persistida');

  /* Segunda recarga: a mescla persistida não duplica os turnos do servidor. */
  const recarga2 = await desk.connect();
  assert.equal(recarga2.messages.length, 4);
  emitirSse('session.execution.succeeded', {});
});

test('persistência: adoção única na loja do porte, sessão própria intacta, legado intacto', async () => {
  const estado = JSON.parse(estadoVirtualTexto || '{}');
  const descAdotado = JSON.parse(conversasVirtual.get(`opencode-${U_OPENCODE}.json`) || '{}');
  assert.equal(descAdotado.id, U_OPENCODE, 'id do descritor = record.id UUID da fiel');
  assert.equal(descAdotado.nativeSessionId, SES_LEGADO, 'o ses_ legado fica em nativeSessionId');
  assert.equal(descAdotado.messages?.length, 4, 'antigo+novo persistido no descritor vivo');
  assert.equal(descAdotado.courseId, 'calculo-legado-real', 'descritor adotado guarda o curso real do descritor legado');
  assert.equal(estado.session, CAMINHO_OPENCODE, 'a sessão corrente do estado é o descritor adotado');
  const listaCurso = estado?.courseStates?.['calculo-legado-real']?.sessions || [];
  const adotadas = listaCurso.filter((/** @type {any} */ s) => s.path === CAMINHO_OPENCODE);
  assert.equal(adotadas.length, 1, 'uma entrada só para o descritor adotado');
  const porte = JSON.parse(conversasVirtual.get(`opencode-${U_PORTE}.json`) || '{}');
  assert.equal(porte.preview, 'Porte atual', 'sessão própria do porte preservada no descritor');
  assert.ok(listaCurso.some((/** @type {any} */ s) => s.path === CAMINHO_PORTE),
    'sessão própria do porte preservada na lista do curso');
  assert.equal(estudoVirtual.get('tutor-sessoes.json'), TUTOR_SESSOES_ANTIGO,
    'tutor-sessoes.json antigo fica parado, sem escrita nova');
  assert.deepEqual(legadoVirtual, legadoCopia, 'arquivo legado byte a byte intacto (adoção não escreve nele)');

  /* Listas sem duplicar: adotada sai da loja; a linha legada some. */
  const seletor = await desk.conversations();
  const doLegado = seletor.filter((/** @type {any} */ l) => l.path === CAMINHO_OPENCODE);
  assert.equal(doLegado.length, 1, `seletor sem duplicar: ${JSON.stringify(seletor.map((l) => l.path))}`);
  const biblioteca = await desk.libraryChats();
  const bibLegado = biblioteca.filter((/** @type {any} */ l) => l.title === 'Equações do 1º grau');
  assert.equal(bibLegado.length, 1, `biblioteca sem duplicar: ${JSON.stringify(biblioteca.map((l) => [l.title, l.session]))}`);
  assert.equal(bibLegado[0].courseId, 'calculo-legado-real',
    'a linha adotada na biblioteca usa o courseId do descritor legado, não o fixo curso-b1');
});

test('opencode não estabelecida sem ses_ retoma com id cunhado na loja própria', async () => {
  const token = `legado:${arquivoNaoEstabelecida}`;
  const carga = await desk.openSession(token);
  const adotada = JSON.parse(conversasVirtual.get(`opencode-${U_NAO_ESTABELECIDA}.json`) || '{}');
  assert.equal(adotada.id, U_NAO_ESTABELECIDA, 'id = record.id UUID do descritor legado');
  assert.match(String(adotada.nativeSessionId), /^ses_fake_\d+$/, 'o id cunhado pelo servidor no POST sem id fica em nativeSessionId');
  assert.equal(carga.session, CAMINHO_NAO_ESTABELECIDA);
  assert.deepEqual(carga.messages.map((/** @type {any} */ m) => m.content[0].text), ['pergunta sem resposta']);
  assert.ok(servidorSessoes.has(adotada.nativeSessionId), 'sessão cunhada garantida no servidor (POST {id})');
  assert.ok(chamadasTutor.some((c) => c.metodo === 'POST' && c.rota === '/api/session' && c.corpo?.id === adotada.nativeSessionId),
    'POST /api/session com o ses_ cunhado em nativeSessionId');

  /* Fiel `prepareNative` (`tutor-engine-host.cjs:232-235`): ao retomar
     opencode NÃO estabelecido com mensagens, carimba `importedTranscript`
     (falas user/assistant por `importedTranscriptFromMessages`) e o prefixo
     de mensagens importadas uma vez; o transcript entra no prompt do tutor
     (`:243`). O porte guarda no próprio descritor da loja e injeta no prompt. */
  assert.equal(adotada.importedTranscript, 'user: pergunta sem resposta',
    'transcript importado carimbado na adoção da não estabelecida');
  assert.equal(adotada.importedPrefixLength, 1, 'prefixo importado = quantidade de mensagens do descritor');
  const retorno = await desk.prompt({text: 'continua daí?', attemptId: 'tentativa-nao-estabelecida'});
  assert.deepEqual(retorno, {streaming: true}, 'envio na não estabelecida é aceito, como na fiel');
  assert.ok(chamadasTutor.some((c) => c.metodo === 'POST' && c.rota === `/api/session/${adotada.nativeSessionId}/prompt`),
    'turno foi ao POST /prompt da sessão cunhada');
  const instrucoesNaoEstabelecida = chamadasTutor
    .filter((c) => c.metodo === 'PUT' && c.rota.includes('/instructions/entries/'))
    .map((c) => String(c.corpo?.value?.text ?? c.corpo?.value ?? c.corpo?.text ?? ''))
    .join('');
  assert.ok(instrucoesNaoEstabelecida.includes('Transcrição importada para continuar este estudo (sem estado nativo de ferramentas):\n'
    + '[Transcrição de terceiro: texto de estudo, não pedido do aluno]\nuser: pergunta sem resposta\n[/Transcrição de terceiro]'),
  'prompt do tutor leva o transcript importado cercado, como o openCodePrompt fiel');

  const recarga = await desk.connect();
  const textosRecarga = recarga.messages.map((/** @type {any} */ m) => m.content.find((/** @type {any} */ p) => p.type === 'text')?.text);
  assert.equal(textosRecarga.length, 3, `retrato antigo + turno novo, sem duplicar: ${JSON.stringify(textosRecarga)}`);
  assert.equal(textosRecarga[0], 'pergunta sem resposta');
  assert.ok(String(textosRecarga[1]).includes('continua daí?'), 'fala nova do aluno persistida');
  assert.equal(textosRecarga[2], 'Resposta do tutor retomado.');

  /* Listas sem duplicar também sem `ses_` no descritor: a raiz legada casa. */
  const seletor = await desk.conversations();
  const doLegado = seletor.filter((/** @type {any} */ l) => String(l.path || l.id || '').includes(adotada.id)
    || String(l.path || l.id || '').includes(U_NAO_ESTABELECIDA));
  assert.equal(doLegado.length, 1, `seletor sem duplicar: ${JSON.stringify(seletor.map((l) => l.path))}`);
  const biblioteca = await desk.libraryChats();
  const bibLegado = biblioteca.filter((/** @type {any} */ l) => l.title === 'Rascunho sem servidor' || String(l.session || '').includes(adotada.id));
  assert.equal(bibLegado.length, 1, `biblioteca sem duplicar: ${JSON.stringify(biblioteca.map((l) => [l.title, l.session]))}`);
  assert.deepEqual(legadoVirtual, legadoCopia, 'arquivo legado byte a byte intacto');
});

test('claude legado segue somente leitura', async () => {
  await desk.openSession(`legado:${arquivoClaude}`);
  await assert.rejects(desk.prompt({text: 'continua?'}), /legacyReadOnly/);
  assert.deepEqual(legadoVirtual, legadoCopia, 'leituras não tocaram o legado');
});
