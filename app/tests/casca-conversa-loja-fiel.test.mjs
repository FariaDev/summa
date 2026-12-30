// @ts-check
/* Conversa principal na mesma loja da fiel 1.5.3 (`conversations/` +
   `estado.json`, equivalente ao `desk.json`): lista e corrente em
   `session`/`courseStates[curso].sessions`, como `course-state-host.cjs:63-96,146-164`
   e `boot-host.mts:111-134,223-225`; `tutor-sessoes.json` fica parado, sem
   leitura nem escrita nova. Prova: boot escolhe a corrente do estado,
   conversa nova grava descritor + estado, troca de matéria restaura a
   corrente de cada matéria, export e retomada continuam. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {INSTANTE_CONGELADO_MS} from '../scripts/semente-estado-travado.mjs';

const RAIZ_TESTE = fs.mkdtempSync(path.join(os.tmpdir(), 'casca-conversa-loja-fiel-'));
const T = (s) => 1700000000000 + s * 1000;
const UUID_A = '11111111-1111-4111-8111-111111111111';
const UUID_B = '22222222-2222-4222-8222-222222222222';
const MODELOS_HTTP = {data: [
  {id: 'deepseek-v4.1-flash-free', providerID: 'opencode', name: 'DeepSeek V4.1 Flash Free', capabilities: {input: ['text']}, variants: [{id: 'low'}], cost: [{input: 0, output: 0}], limit: {context: 200000}},
]};

test.after(() => fs.rmSync(RAIZ_TESTE, {recursive: true, force: true}));

/** Um ambiente de disco isolado com fake de invoke para uma instância do shim. */
function ambiente(rotulo, {estadoInicial, descritores = {}, relogioProvaMs = null}) {
  const dir = path.join(RAIZ_TESTE, rotulo);
  const conversas = path.join(dir, 'conversations');
  fs.mkdirSync(conversas, {recursive: true});
  for (const [nome, conteudo] of Object.entries(descritores)) {
    fs.writeFileSync(path.join(conversas, nome), typeof conteudo === 'string' ? conteudo : JSON.stringify(conteudo));
  }
  let estadoJson = estadoInicial ? JSON.stringify(estadoInicial) : null;
  const estudo = new Map([['tutor-sessoes.json', JSON.stringify({
    counter: 7, current: 'current-nao-usar',
    sessions: [{id: 'current-nao-usar', path: 'tutor/current-nao-usar', label: 'Loja parada',
      preview: 'Não pode ser lida', started: T(99), engine: 'opencode', origin: 'mesa', model: ''}],
    selecao: null, resumos: {},
  })]]);
  const tutorSessoesInicial = estudo.get('tutor-sessoes.json');
  const gravacoesEstado = [];
  const chamadas = [];
  const servidor = new Map();
  const exportados = [];

  function tutorHttpFake(metodo, rota, corpoTexto) {
    let corpo = null;
    try { corpo = corpoTexto ? JSON.parse(corpoTexto) : null; } catch { corpo = null; }
    chamadas.push({comando: 'http', metodo, rota, corpo});
    if (metodo === 'POST' && rota === '/api/session') {
      const id = typeof corpo?.id === 'string' && corpo.id ? corpo.id : `ses_fake_${servidor.size + 1}`;
      if (!servidor.has(id)) servidor.set(id, {id, messages: []});
      return {status: 200, payload: {data: {id}}};
    }
    if (metodo === 'GET' && rota === '/api/model') return {status: 200, payload: MODELOS_HTTP};
    if (metodo === 'GET' && rota === '/api/model/default') return {status: 200, payload: {data: {id: 'deepseek-v4.1-flash-free', providerID: 'opencode'}}};
    if (metodo === 'GET' && rota.startsWith('/api/integration')) return {status: 200, payload: {data: []}};
    if (metodo === 'GET' && rota.startsWith('/api/command')) return {status: 200, payload: {data: []}};
    if (metodo === 'GET' && rota.startsWith('/api/mcp')) return {status: 200, payload: {data: [{name: 'mesa', status: 'connected'}]}};
    if (metodo === 'PUT' && rota.includes('/instructions/entries/')) return {status: 204, payload: null};
    const casa = /^\/api\/session\/([^/]+)(\/.*)?$/.exec(rota.split('?')[0]);
    if (casa) {
      const id = decodeURIComponent(casa[1]);
      const cauda = casa[2] || '';
      const sessao = servidor.get(id);
      if (!sessao) return {status: 404, payload: {_tag: 'SessionNotFound'}};
      if (metodo === 'GET' && cauda === '') return {status: 200, payload: {data: {id}}};
      if (metodo === 'GET' && cauda === '/message') return {status: 200, payload: {data: sessao.messages}};
      if (metodo === 'POST' && cauda === '/prompt') {
        const msg = {id: String(corpo?.id || `msg_${Date.now()}`), type: 'user', text: String(corpo?.text || ''), time: {created: Date.now()}};
        sessao.messages.push(msg);
        return {status: 200, payload: {data: {type: 'user', id: msg.id, sessionID: id}}};
      }
      if (metodo === 'POST' && cauda === '/model') return {status: 204, payload: null};
      if (metodo === 'POST' && cauda.startsWith('/interrupt')) return {status: 200, payload: {data: {interrupted: false}}};
      return {status: 404, payload: null};
    }
    return {status: 404, payload: null};
  }

  async function invoke(comando, args = {}) {
    chamadas.push({comando, args});
    if (comando === 'casca_config') {
      return {dir, estadoJson, pdf: null, medir: false, tutorFake: true, tutorReal: false,
        tutorBinario: '', capturarDisponivel: false};
    }
    if (comando === 'casca_config_ler') {
      return {existe: true, vault_existe: false, config: {
        vaultPath: '', runtimePath: '', piPath: '', claudePath: '', xournalPath: '', opencodePath: '',
        courses: [
          {id: 'curso-a', name: 'Cálculo', path: path.join(dir, 'curso-a')},
          {id: 'curso-b', name: 'Física', path: path.join(dir, 'curso-b')},
        ],
        hiddenCourses: [], desk: {panels: {}},
      }};
    }
    if (comando === 'casca_gravar_estado') {
      estadoJson = String(args.estadoJson || '');
      gravacoesEstado.push(JSON.parse(estadoJson));
      return undefined;
    }
    if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
    if (comando === 'casca_mesa_mcp_registrar') return {status: 200, connected: true};
    if (comando === 'casca_tutor_http') return tutorHttpFake(String(args.metodo || ''), String(args.rota || ''), args.corpo ?? null);
    if (comando === 'casca_estudo_ler') return estudo.get(String(args.nome || '')) ?? null;
    if (comando === 'casca_estudo_gravar') { estudo.set(String(args.nome || ''), String(args.texto || '')); return undefined; }
    if (comando === 'casca_conversa_ler') {
      const arquivo = path.join(conversas, String(args.nome || ''));
      return fs.existsSync(arquivo) ? fs.readFileSync(arquivo, 'utf8') : null;
    }
    if (comando === 'casca_conversa_gravar') {
      fs.mkdirSync(conversas, {recursive: true});
      const arquivo = path.join(conversas, String(args.nome || ''));
      fs.writeFileSync(arquivo, String(args.texto || ''));
      return arquivo;
    }
    if (comando === 'casca_conversa_turno_remover') {
      const arquivo = path.join(conversas, `${String(args.nome || '')}.turn`);
      if (!fs.existsSync(arquivo)) return false;
      fs.unlinkSync(arquivo);
      return true;
    }
    if (comando === 'casca_tutor_pasta_conversa') {
      const pasta = path.join(dir, 'runtime', 'opencode-workspaces', String(args.id ?? ''));
      fs.mkdirSync(pasta, {recursive: true});
      return pasta;
    }
    if (comando === 'casca_exportar_chat') {
      const alvo = path.join(dir, String(args.nome || 'exportado.md'));
      fs.writeFileSync(alvo, String(args.texto || ''));
      exportados.push(alvo);
      return {saved: true, file: alvo};
    }
    if (comando === 'casca_lateral_listar' || comando === 'casca_lateral_antiga_ler') return [];
    if (comando === 'casca_lateral_ler') return null;
    if (comando === 'casca_legado_listar') return [];
    if (comando === 'casca_legado_ler' || comando === 'casca_legado_ler_base64') return null;
    if (comando === 'casca_listar_pdfs' || comando === 'casca_curso_pdfs_listar') return [];
    if (comando === 'casca_bookmarks_ler') return {};
    if (comando === 'casca_relogio_prova') return relogioProvaMs;
    return undefined;
  }

  /** Importa uma instância fresca do shim com o invoke deste ambiente. */
  async function carregar(sufixo) {
    globalThis.window = globalThis;
    globalThis.__summaB7 = {ajudantes, nucleos};
    Object.defineProperty(globalThis, 'navigator', {value: {language: 'pt-BR', languages: ['pt-BR']}, configurable: true});
    globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
    globalThis.__TAURI_INTERNALS__ = {invoke};
    await import(`../casca-real/shim-boot.mjs?conversa-loja-fiel-${sufixo}`);
    return {desk: globalThis.window.desk};
  }

  return {
    dir, conversas, carregar,
    estado: () => (estadoJson ? JSON.parse(estadoJson) : null),
    estudo,
    tutorSessoesInicial,
    gravacoesEstado,
    chamadas,
    descritor: (id) => JSON.parse(fs.readFileSync(path.join(conversas, `opencode-${id}.json`), 'utf8')),
    arquivoDescritor: (id) => path.join(conversas, `opencode-${id}.json`),
    nomesDescritores: () => fs.readdirSync(conversas).filter((n) => /^opencode-[0-9a-f-]{36}\.json$/.test(n)).sort(),
    exportados,
  };
}

const descritorA = {
  schemaVersion: 1, engine: 'opencode', id: UUID_A, nativeSessionId: 'ses_legado_a',
  nativeEstablished: true, courseId: 'curso-a', started: T(1), preview: 'Conversa salva A',
  messages: [
    {role: 'user', content: [{type: 'text', text: 'Pergunta A'}]},
    {role: 'assistant', content: [{type: 'text', text: 'Resposta A'}]},
  ],
};
const descritorB = {
  schemaVersion: 1, engine: 'opencode', id: UUID_B, nativeSessionId: 'ses_legado_b',
  nativeEstablished: true, courseId: 'curso-b', started: T(2), preview: 'Conversa salva B',
  messages: [{role: 'user', content: [{type: 'text', text: 'Pergunta B'}]}],
};

test('boot escolhe a corrente do estado como a fiel e ignora tutor-sessoes.json', async () => {
  const caminhoA = path.join(RAIZ_TESTE, 'boot-valido', 'conversations', `opencode-${UUID_A}.json`);
  const amb = ambiente('boot-valido', {
    estadoInicial: {
      courseId: 'curso-a', activeCourseId: 'curso-a', session: caminhoA,
      courseStates: {
        'curso-a': {session: caminhoA, sessions: [{path: caminhoA, started: T(1), preview: 'Conversa salva A'}]},
        'curso-b': {session: '', sessions: []},
      },
    },
    descritores: {[`opencode-${UUID_A}.json`]: descritorA, [`opencode-${UUID_B}.json`]: descritorB},
  });
  const textoA = fs.readFileSync(amb.arquivoDescritor(UUID_A), 'utf8');
  const {desk} = await amb.carregar('boot-valido');
  const dados = await desk.init();
  assert.equal(dados.courseId, 'curso-a');
  assert.equal(dados.session, caminhoA, 'boot lê state.session (desk.json) e valida pelo resumeSession fiel');
  assert.deepEqual(dados.sessions.map((s) => s.path), [caminhoA]);
  assert.match(String(dados.sessions[0].label), / · Conversa salva A$/);
  const carga = await desk.connect();
  assert.equal(carga.session, caminhoA);
  assert.deepEqual(amb.nomesDescritores(), [`opencode-${UUID_A}.json`, `opencode-${UUID_B}.json`]);
  assert.equal(fs.readFileSync(amb.arquivoDescritor(UUID_A), 'utf8'), textoA, 'descritor válido não é reescrito ao abrir');
  assert.equal(amb.estudo.get('tutor-sessoes.json'), amb.tutorSessoesInicial,
    'tutor-sessoes.json fica parado, sem escrita nova');
  assert.ok(!amb.chamadas.some((c) => c.comando === 'casca_estudo_gravar' && c.args?.nome === 'tutor-sessoes.json'),
    'o porte não grava tutor-sessoes.json');
});

test('boot sem sessão válida cria descritor novo e grava session/courseStates no estado', async () => {
  const caminhoAntigo = path.join(RAIZ_TESTE, 'boot-invalido', 'conversations', `opencode-${UUID_B}.json`);
  const amb = ambiente('boot-invalido', {
    estadoInicial: {courseId: 'curso-a', activeCourseId: 'curso-a', session: 'tutor/inexistente'},
    descritores: {[`opencode-${UUID_B}.json`]: descritorB},
  });
  const {desk} = await amb.carregar('boot-invalido');
  const dados = await desk.init();
  assert.equal(path.dirname(String(dados.session)), path.join(RAIZ_TESTE, 'boot-invalido', 'conversations'),
    'sessão nova usa o caminho do descritor em conversations/, como a fiel');
  assert.match(path.basename(String(dados.session)), /^opencode-[0-9a-f-]{36}\.json$/,
    'sessão nova usa o caminho do descritor em conversations/, como a fiel');
  assert.notEqual(dados.session, caminhoAntigo);
  const idNovo = /opencode-([0-9a-f-]{36})\.json$/.exec(String(dados.session))?.[1] || '';
  const descritor = amb.descritor(idNovo);
  assert.equal(descritor.courseId, 'curso-a');
  assert.equal(descritor.nativeEstablished, false);
  const estado = amb.estado();
  assert.equal(estado.session, dados.session, 'desk.json recebe session da corrente');
  assert.equal(estado.courseStates['curso-a'].session, dados.session);
  assert.deepEqual(estado.courseStates['curso-a'].sessions.map((s) => s.path), [dados.session]);
  assert.deepEqual(Object.keys(estado.courseStates['curso-a'].sessions[0]).sort(), ['path', 'preview', 'started']);
  assert.equal(amb.estudo.get('tutor-sessoes.json'), amb.tutorSessoesInicial);
  const carga = await desk.connect();
  assert.equal(carga.session, dados.session, 'connect continua na mesma sessão do boot');
});

test('nova conversa entra na loja fiel e mantém a anterior na lista; export e retomada continuam', async () => {
  const caminhoA = path.join(RAIZ_TESTE, 'fluxo', 'conversations', `opencode-${UUID_A}.json`);
  const amb = ambiente('fluxo', {
    estadoInicial: {
      courseId: 'curso-a', activeCourseId: 'curso-a', session: caminhoA,
      courseStates: {'curso-a': {session: caminhoA, sessions: [{path: caminhoA, started: T(1), preview: 'Conversa salva A'}]}},
    },
    descritores: {[`opencode-${UUID_A}.json`]: descritorA, [`opencode-${UUID_B}.json`]: descritorB},
  });
  const textoA = fs.readFileSync(amb.arquivoDescritor(UUID_A), 'utf8');
  const {desk} = await amb.carregar('fluxo');
  await desk.init();
  await desk.connect();
  const nova = await desk.newSession();
  assert.equal(path.dirname(String(nova.session)), path.join(RAIZ_TESTE, 'fluxo', 'conversations'));
  assert.match(path.basename(String(nova.session)), /^opencode-[0-9a-f-]{36}\.json$/);
  const idNovo = /opencode-([0-9a-f-]{36})\.json$/.exec(String(nova.session))?.[1] || '';
  assert.ok(fs.existsSync(amb.arquivoDescritor(idNovo)), 'descritor novo em conversations/opencode-<uuid>.json');
  const estado = amb.estado();
  assert.equal(estado.session, nova.session);
  assert.equal(estado.courseStates['curso-a'].session, nova.session);
  assert.deepEqual(estado.courseStates['curso-a'].sessions.map((s) => s.path), [nova.session, caminhoA],
    'lista do curso guarda a corrente e a anterior em {path,started,preview}');
  assert.deepEqual(Object.keys(estado.courseStates['curso-a'].sessions[0]).sort(), ['path', 'preview', 'started']);
  assert.equal(nova.sessions.length, 2);
  assert.ok(nova.sessions.some((s) => s.path === caminhoA));
  assert.equal(fs.readFileSync(amb.arquivoDescritor(UUID_A), 'utf8'), textoA, 'descritor anterior intacto');
  assert.equal(amb.estudo.get('tutor-sessoes.json'), amb.tutorSessoesInicial, 'tutor-sessoes.json continua parado');

  /* Export lê o descritor da corrente. */
  const descritorNovo = amb.descritor(idNovo);
  descritorNovo.messages = [
    {role: 'user', content: [{type: 'text', text: 'Pergunta nova'}]},
    {role: 'assistant', content: [{type: 'text', text: 'Resposta nova'}]},
  ];
  fs.writeFileSync(amb.arquivoDescritor(idNovo), JSON.stringify(descritorNovo));
  const exportado = await desk.exportChat();
  assert.equal(exportado.saved, true);
  const markdown = fs.readFileSync(exportado.file, 'utf8');
  assert.match(markdown, /Pergunta nova/);
  assert.match(markdown, /Resposta nova/);

  /* Retomada de uma conversa da lista da matéria: openSession(path) */
  const aberta = await desk.openSession(caminhoA);
  assert.equal(aberta.session, caminhoA);
  assert.deepEqual(aberta.messages.map((m) => m.content[0].text), ['Pergunta A', 'Resposta A']);
  const estadoDepois = amb.estado();
  assert.equal(estadoDepois.session, caminhoA);
  assert.equal(estadoDepois.courseStates['curso-a'].session, caminhoA);
  assert.ok(estadoDepois.courseStates['curso-a'].sessions.some((s) => s.path === nova.session),
    'conversa nova continua na lista ao retomar a anterior');
});

test('troca de matéria escolhe a corrente de cada matéria pelo estado', async () => {
  const dir = path.join(RAIZ_TESTE, 'materias');
  const caminhoA = path.join(dir, 'conversations', `opencode-${UUID_A}.json`);
  const caminhoB = path.join(dir, 'conversations', `opencode-${UUID_B}.json`);
  const amb = ambiente('materias', {
    estadoInicial: {
      courseId: 'curso-a', activeCourseId: 'curso-a', session: caminhoA,
      courseStates: {
        'curso-a': {session: caminhoA, sessions: [{path: caminhoA, started: T(1), preview: 'Conversa salva A'}]},
        'curso-b': {session: caminhoB, sessions: [{path: caminhoB, started: T(2), preview: 'Conversa salva B'}]},
      },
    },
    descritores: {[`opencode-${UUID_A}.json`]: descritorA, [`opencode-${UUID_B}.json`]: descritorB},
  });
  const {desk} = await amb.carregar('materias');
  const inicio = await desk.init();
  assert.equal(inicio.session, caminhoA);
  const paraB = await desk.switchCourse('curso-b');
  assert.equal(paraB.courseId, 'curso-b');
  assert.equal(paraB.session, caminhoB, 'applyCourse lê courseStates[curso].session');
  assert.deepEqual(paraB.sessions.map((s) => s.path), [caminhoB]);
  let estado = amb.estado();
  assert.equal(estado.session, caminhoB);
  assert.equal(estado.courseStates['curso-b'].session, caminhoB);
  assert.equal(estado.courseStates['curso-a'].session, caminhoA, 'corrente da matéria anterior preservada');
  const paraA = await desk.switchCourse('curso-a');
  assert.equal(paraA.session, caminhoA, 'voltar para a matéria restaura a corrente dela');
  assert.deepEqual(paraA.sessions.map((s) => s.path), [caminhoA]);
  estado = amb.estado();
  assert.equal(estado.session, caminhoA);
  assert.equal(estado.courseStates['curso-a'].session, caminhoA);
  await assert.rejects(desk.openSession(caminhoB), /err\.session\.notFound/,
    'conversa de outra matéria não abre pela matéria corrente');
  const deVoltaB = await desk.switchCourse('curso-b');
  assert.equal(deVoltaB.session, caminhoB);
  const cargaB = await desk.openSession(caminhoB);
  assert.equal(cargaB.session, caminhoB);
});

test('conversa nova com SUMMA_NATIVO_RELOGIO_PROVA usa o instante congelado (boot e newSession)', async () => {
  const amb = ambiente('relogio-congelado', {
    estadoInicial: {courseId: 'curso-a', activeCourseId: 'curso-a', session: 'tutor/inexistente'},
    relogioProvaMs: INSTANTE_CONGELADO_MS,
  });
  const {desk} = await amb.carregar('relogio-congelado');
  const dados = await desk.init();
  const idBoot = /opencode-([0-9a-f-]{36})\.json$/.exec(String(dados.session))?.[1] || '';
  assert.ok(idBoot, `sessão nova do boot em conversations/opencode-<uuid>.json: ${dados.session}`);
  assert.equal(amb.descritor(idBoot).started, INSTANTE_CONGELADO_MS,
    'descritor da primeira conversa criada no boot nasce com o instante congelado');
  assert.equal(amb.estado().courseStates['curso-a'].sessions[0].started, INSTANTE_CONGELADO_MS,
    'lista do curso guarda o started congelado da conversa nova');
  const ordem = amb.chamadas.map((c) => c.comando);
  assert.ok(ordem.indexOf('casca_relogio_prova') >= 0
    && ordem.indexOf('casca_relogio_prova') < ordem.indexOf('casca_conversa_gravar'),
  'relogioProvaMs já foi lido antes de o boot gravar a primeira conversa');
  await desk.connect();
  const nova = await desk.newSession();
  const idNova = /opencode-([0-9a-f-]{36})\.json$/.exec(String(nova.session))?.[1] || '';
  assert.ok(idNova, `conversa nova em conversations/opencode-<uuid>.json: ${nova.session}`);
  assert.equal(amb.descritor(idNova).started, INSTANTE_CONGELADO_MS, 'descritor da conversa nova com started congelado');
  assert.equal(amb.estado().courseStates['curso-a'].sessions[0].started, INSTANTE_CONGELADO_MS,
    'newSession também grava started congelado na lista do curso');
});

test('conversa nova sem relógio de prova usa a hora real entre o antes e o depois da criação', async () => {
  const amb = ambiente('relogio-real', {
    estadoInicial: {courseId: 'curso-a', activeCourseId: 'curso-a', session: 'tutor/inexistente'},
  });
  const {desk} = await amb.carregar('relogio-real');
  const antesBoot = Date.now();
  const dados = await desk.init();
  const depoisBoot = Date.now();
  const idBoot = /opencode-([0-9a-f-]{36})\.json$/.exec(String(dados.session))?.[1] || '';
  assert.ok(idBoot, `sessão nova do boot em conversations/opencode-<uuid>.json: ${dados.session}`);
  const startedBoot = amb.descritor(idBoot).started;
  assert.ok(startedBoot >= antesBoot && startedBoot <= depoisBoot,
    `descritor do boot com started=${startedBoot}; esperado entre Date.now() antes=${antesBoot} e depois=${depoisBoot}`);
  assert.equal(amb.estado().courseStates['curso-a'].sessions[0].started, startedBoot,
    'lista do curso guarda o started real da conversa nova');
  await desk.connect();
  const antesNova = Date.now();
  const nova = await desk.newSession();
  const depoisNova = Date.now();
  const idNova = /opencode-([0-9a-f-]{36})\.json$/.exec(String(nova.session))?.[1] || '';
  assert.ok(idNova, `conversa nova em conversations/opencode-<uuid>.json: ${nova.session}`);
  const startedNova = amb.descritor(idNova).started;
  assert.ok(startedNova >= antesNova && startedNova <= depoisNova,
    `descritor de newSession com started=${startedNova}; esperado entre Date.now() antes=${antesNova} e depois=${depoisNova}`);
  assert.equal(amb.estado().courseStates['curso-a'].sessions[0].started, startedNova,
    'newSession sem relógio de prova grava started real');
});
