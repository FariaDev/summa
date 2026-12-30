// @ts-check
/* Regressões de desempenho e correção na troca de sessão (`loja-sessoes.mjs`
   e `apoio-shim.mjs`):
   1. `openSession` em curso com 40 sessões não lê 6N arquivos nem `.turn` para
      sessões inalteradas: cold faz <= N+1 leituras e 1 `.turn`; warm faz 1
      leitura e 1 `.turn`.
   2. Cache de metadados invalida tanto quando `(mtimeMs, tamanho)` muda no
      disco quanto quando há gravação no mesmo processo no mesmo milissegundo e
      com o mesmo tamanho (`versaoEscritaConversa`).
   3. Sem `casca_stat_simples` (ou com `null` em fakes virtuais), `listaDoCurso`
      faz apenas 1 leitura por sessão (0 `.turn`) e preserva os erros exatos de
      arquivo ausente e descritor corrompido no `openSession`.
   4. `publicoDeCaminho` lê o descritor 1 vez (não 2). */
import test from 'node:test';
import assert from 'node:assert/strict';

import {criarMetodosTutor} from '../casca-real/apoio-shim.mjs';
import {criarConversaNativa} from '../casca-real/loja-conversa.mjs';
import {criarLojaDeSessoes, rotuloDaSessao} from '../casca-real/loja-sessoes.mjs';

const DIR = '/tmp/casca-teste-troca-sessao';
const CURSO = 'calculo-1';

/** @param {number} i */
function uuidDe(i) {
  return `33333333-3333-4333-8333-${i.toString(16).padStart(12, '0')}`;
}

/** @param {number} qtd @param {{comStat?: boolean}} [opcoes] */
function criarMundoSessoes(qtd, {comStat = true} = {}) {
  /** @type {Map<string, {texto: string, mtimeMs: number}>} */
  const arquivos = new Map();
  const sessoesEstado = [];
  for (let i = 0; i < qtd; i += 1) {
    const id = uuidDe(i + 1);
    const nome = `opencode-${id}.json`;
    const caminho = `${DIR}/conversations/${nome}`;
    const descritor = {
      ...criarConversaNativa({id, engine: 'opencode', courseId: CURSO, started: 1700000000000 + i * 60000, preview: `Aula ${i + 1} de séries`}),
      nativeSessionId: `ses_${i + 1}`,
      nativeEstablished: true,
      messages: [
        {role: 'user', content: [{type: 'text', text: `Pergunta da aula ${i + 1}`}], timestamp: 1700000001000 + i * 60000},
        {role: 'assistant', content: [{type: 'text', text: `Resposta da aula ${i + 1}`}], timestamp: 1700000002000 + i * 60000},
      ],
    };
    arquivos.set(nome, {texto: JSON.stringify(descritor), mtimeMs: 1700000000000 + i});
    sessoesEstado.push({path: caminho, started: descritor.started, preview: descritor.preview});
  }
  /** @type {Record<string, any>} */
  const estado = {
    courseId: CURSO,
    activeCourseId: CURSO,
    session: sessoesEstado[0].path,
    courseStates: {[CURSO]: {session: sessoesEstado[0].path, sessions: sessoesEstado}},
  };
  const io = {ler: 0, turn: 0, stat: 0, gravar: 0};
  const zerarIo = () => { io.ler = 0; io.turn = 0; io.stat = 0; io.gravar = 0; };

  async function invoke(/** @type {string} */ comando, /** @type {any} */ args = {}) {
    if (comando === 'casca_stat_simples') {
      io.stat += 1;
      if (!comStat) return undefined;
      const nome = String(args.caminho || '').split('/').pop() || '';
      const entry = arquivos.get(nome);
      return entry ? {tamanho: Buffer.byteLength(entry.texto), mtimeMs: entry.mtimeMs, ehArquivo: true} : null;
    }
    if (comando === 'casca_conversa_ler') {
      const nome = String(args.nome || '');
      if (nome.endsWith('.turn')) { io.turn += 1; return null; }
      io.ler += 1;
      return arquivos.get(nome)?.texto ?? null;
    }
    if (comando === 'casca_conversa_gravar') {
      io.gravar += 1;
      const nome = String(args.nome || '');
      const anterior = arquivos.get(nome);
      arquivos.set(nome, {texto: String(args.texto || ''), mtimeMs: anterior?.mtimeMs ?? Date.now()});
      return `${DIR}/conversations/${nome}`;
    }
    if (comando === 'casca_conversa_turno_remover') return false;
    if (comando === 'casca_tutor_pasta_conversa') return `${DIR}/runtime/opencode-workspaces/${String(args.id || '')}`;
    return undefined;
  }

  let sessaoAtual = null;
  const metodos = criarMetodosTutor({
    tutorLigado: () => false,
    registrarReal: () => {},
    registrarChamada: () => {},
    stubNomeado: () => async () => undefined,
    garantirTutor: async () => { throw new Error('não deveria subir tutor'); },
    tutorHttp: async () => { throw new Error('não deveria chamar HTTP'); },
    lerCatalogoTutor: async () => [],
    selecaoCorrenteTutor: async () => null,
    definirSelecaoTutor: async () => {},
    niveisTutor: () => [],
    estadoTutor: () => ({}),
    usoTutor: async () => null,
    metaTutor: () => ({}),
    tradutorTutor: {ocupado: () => false},
    emitirParaRenderer: () => {},
    invoke,
    tutorBinario: () => '',
    dirCasca: () => DIR,
    cursoDoPrompt: () => CURSO,
    lerEstado: () => estado,
    aplicarEstado: (/** @type {Record<string, any>} */ patch) => { Object.assign(estado, patch); },
    gravarEstado: async () => {},
    sessaoAtualTutor: async () => sessaoAtual,
    trocarSessaoAtual: (/** @type {any} */ d) => { sessaoAtual = d; },
    capasDeSessao: () => [],
  });

  const loja = criarLojaDeSessoes({
    invoke,
    dirCasca: () => DIR,
    lerEstado: () => estado,
    aplicarEstado: (/** @type {Record<string, any>} */ patch) => { Object.assign(estado, patch); },
    gravarEstado: async () => {},
  });

  return {arquivos, sessoesEstado, estado, io, zerarIo, metodos, loja};
}

test('openSession em curso com 40 sessões lê cada descritor no máximo 1x no frio e só 1 no quente', async () => {
  const m = criarMundoSessoes(40, {comStat: true});

  m.zerarIo();
  const r1 = await m.metodos.openSession(m.sessoesEstado[10].path);
  assert.equal(r1.session, m.sessoesEstado[10].path);
  assert.equal(r1.sessions.length, 40);
  assert.equal(m.io.ler, 41, `frio esperado 40 metadados + 1 alvo, veio ${m.io.ler}`);
  assert.equal(m.io.turn, 1, `frio esperado 1 .turn (só o alvo), veio ${m.io.turn}`);

  m.zerarIo();
  const r2 = await m.metodos.openSession(m.sessoesEstado[25].path);
  assert.equal(r2.session, m.sessoesEstado[25].path);
  assert.equal(r2.sessions.length, 40);
  assert.equal(m.io.ler, 1, `quente esperado apenas 1 leitura do alvo, veio ${m.io.ler}`);
  assert.equal(m.io.turn, 1, `quente esperado apenas 1 .turn do alvo, veio ${m.io.turn}`);
  assert.equal(m.io.stat, 40, 'stat leve confere todas as sessões sem abrir os arquivos');
});

test('cache de metadados invalida tanto por mtime/tamanho externo quanto por gravação no mesmo ms', async () => {
  const m = criarMundoSessoes(5, {comStat: true});
  const alvo = m.sessoesEstado[2].path;
  const nome = alvo.split('/').pop() || '';

  const l1 = await m.loja.listaDoCurso(CURSO);
  assert.equal(l1.find((s) => s.path === alvo)?.preview, 'Aula 3 de séries');

  /* 1) Mudança externa no disco (mtime diferente). */
  const atual = JSON.parse(m.arquivos.get(nome).texto);
  atual.preview = 'Prévia externa nova';
  m.arquivos.set(nome, {texto: JSON.stringify(atual), mtimeMs: m.arquivos.get(nome).mtimeMs + 1000});

  m.zerarIo();
  const l2 = await m.loja.listaDoCurso(CURSO);
  assert.equal(l2.find((s) => s.path === alvo)?.preview, 'Prévia externa nova');
  assert.equal(m.io.ler, 1, 'só o arquivo alterado é relido');

  /* 2) Gravação neste processo mantendo exatamente o mesmo mtimeMs e mesmo tamanho em bytes. */
  const mesmoTamanho = 'Prévia interna nova';
  assert.equal(Buffer.byteLength(mesmoTamanho), Buffer.byteLength('Prévia externa nova'));
  await m.loja.atualizarDescritor(alvo, {preview: mesmoTamanho});

  m.zerarIo();
  const l3 = await m.loja.listaDoCurso(CURSO);
  assert.equal(l3.find((s) => s.path === alvo)?.preview, mesmoTamanho, 'versaoEscritaConversa invalida mesmo com mtime/tamanho iguais');
  assert.equal(m.io.ler, 1);
});

test('sem casca_stat_simples: 1 leitura por sessão, 0 .turn na lista e erros exatos para ausente/corrompido', async () => {
  const m = criarMundoSessoes(6, {comStat: false});
  m.zerarIo();
  const lista = await m.loja.listaDoCurso(CURSO);
  assert.equal(lista.length, 6);
  assert.equal(m.io.ler, 6, 'sem stat, lê cada sessão uma única vez (não duas)');
  assert.equal(m.io.turn, 0, 'listaDoCurso não lê sidecar .turn');

  /* Descritor corrompido no disco: openSession devolve o erro de descritor inválido. */
  const corrompido = m.sessoesEstado[3].path;
  const nomeCorrompido = corrompido.split('/').pop() || '';
  m.arquivos.set(nomeCorrompido, {texto: '{invalido', mtimeMs: 1});
  await assert.rejects(
    () => m.metodos.openSession(corrompido),
    /err\.opencode\.badSession/,
  );

  /* Arquivo removido entre a listagem e a leitura: devolve o erro de arquivo ausente. */
  const sumido = m.sessoesEstado[4].path;
  const nomeSumido = sumido.split('/').pop() || '';
  let leiturasDoSumido = 0;
  const m2 = criarMundoSessoes(3, {comStat: false});
  const alvo2 = m2.sessoesEstado[1].path;
  const nome2 = alvo2.split('/').pop() || '';
  const origGet = m2.arquivos.get.bind(m2.arquivos);
  m2.arquivos.get = (/** @type {string} */ k) => {
    if (k === nome2) {
      leiturasDoSumido += 1;
      if (leiturasDoSumido > 1) return undefined;
    }
    return origGet(k);
  };
  await assert.rejects(() => m2.metodos.openSession(alvo2), /err\.session\.fileGone/);
  assert.ok(nomeSumido.endsWith('.json'));
});

test('publicoDeCaminho lê o descritor uma única vez e rotuloDaSessao preserva a formatação', async () => {
  const m = criarMundoSessoes(2, {comStat: false});
  m.zerarIo();
  const pub = await m.loja.publicoDeCaminho(m.sessoesEstado[0].path);
  assert.equal(pub?.preview, 'Aula 1 de séries');
  assert.equal(m.io.ler, 1, 'publicoDeCaminho lê o descritor uma única vez');

  const d1 = new Date(2026, 11, 16, 15, 14).getTime();
  const d2 = new Date(2026, 11, 17, 9, 5).getTime();
  assert.equal(rotuloDaSessao({started: d1, preview: 'Cálculo'}), rotuloDaSessao({started: d1, preview: 'Cálculo'}));
  assert.notEqual(rotuloDaSessao({started: d1, preview: 'Cálculo'}), rotuloDaSessao({started: d2, preview: 'Cálculo'}));
});

test('conversa criada enquanto outra abria não some da lista gravada', async () => {
  const m = criarMundoSessoes(4);
  const listaBase = await m.loja.listaDoCurso(CURSO);
  /* Chega uma quinta conversa entre a leitura da lista e a gravação. */
  const novo = criarMundoSessoes(5);
  const extra = novo.sessoesEstado[4];
  const nome = extra.path.split('/').pop() || '';
  m.arquivos.set(nome, /** @type {any} */ (novo.arquivos.get(nome)));
  m.estado.courseStates[CURSO].sessions = [...m.estado.courseStates[CURSO].sessions, extra];

  const alvo = m.sessoesEstado[1].path;
  const lista = await m.loja.definirCorrenteDoCurso(CURSO, alvo, {listaBase});
  assert.ok(lista.some((s) => s.path === extra.path), 'a lista devolvida traz a conversa nova');
  assert.ok(m.estado.courseStates[CURSO].sessions.some((/** @type {any} */ s) => s.path === extra.path), 'e a gravada também');
});
