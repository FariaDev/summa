// @ts-check
/* B.11 fatia 10 (DECISÃOs nº 27 e nº 28):
   - nº 27: o contrato do shim de passividade com o mtime real do caderno
     — os fatos levam o valor do stat (fake determinístico em memória) e
     a mudança de mtime entre turnos liquidados conta como tentativa no
     tracker do renderer (zera a sequência e limpa o aviso).
   - nº 28: a superfície `roundsLocked` — o núcleo Bend gerado decide
     (`rodadasemdicas.recusaMensagem`), o estudo-shim expõe
     `rodadaTravada`/`recusaRodada`, o lateral recusa o prompt com o
     texto visível e o prompt principal lança o mesmo texto antes de
     tocar o tutor; destravado, os dois passam. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {criarPassividade} from '../casca-real/passividade-shim.mjs';
import {criarLateral} from '../casca-real/sidechat-shim.mjs';
import {criarMetodosTutor} from '../casca-real/apoio-shim.mjs';
import {criarMetodosEstudo, sha1Hex} from '../casca-real/estudo-shim.mjs';
import {nucleos} from '../casca-real/nucleos-casca.mjs';
import {createPassivityTracker} from '../casca-real/src/chat/passivity.mjs';

const TEXTO_SEM_DICAS = 'Sem dicas até você entregar';

/* ---------- nº 27: mtime real conta tentativa ---------- */

test('fatia 10 nº 27: fatos levam o mtime do stat e null quando ausente', async () => {
  /** @type {number | null} */
  let mtimeAtual = 1700000000000;
  const passividade = criarPassividade({
    tutorLigado: () => true,
    estado: () => ({
      avisoDesligado: false, contextoDesligado: false, titulo: 'Lista 1',
      xopp: '/curso/caderno.xopp', cursoId: 'curso-b1', sessao: 's1', dispensacoes: {},
    }),
    mtimeXopp: async () => mtimeAtual,
    gravarDispensacoes: async () => {},
  });
  assert.deepEqual(await passividade.fatosPassividade(false), {mtime: 1700000000000, limit: 4});
  mtimeAtual = null;
  assert.deepEqual(await passividade.fatosPassividade(false), {mtime: null, limit: 4});
});

test('fatia 10 nº 27: mudança de mtime zera a sequência no tracker do renderer', async () => {
  /** @type {number | null} */
  let mtimeAtual = 1000;
  const passividade = criarPassividade({
    tutorLigado: () => true,
    estado: () => ({
      avisoDesligado: false, contextoDesligado: false, titulo: 'Lista 1',
      xopp: '/curso/caderno.xopp', cursoId: 'curso-b1', sessao: 's1', dispensacoes: {},
    }),
    mtimeXopp: async () => mtimeAtual,
    gravarDispensacoes: async () => {},
  });
  const tracker = createPassivityTracker(() => {});
  const chave = JSON.stringify(['curso-b1', 's1']);
  /** Um turno "e agora?" liquidado com os fatos correntes do shim. */
  async function turno() {
    const resolver = tracker.start({
      text: 'e agora?', key: chave, question: 'Lista 1', notebook: '/curso/caderno.xopp', redo: false,
    });
    resolver(await passividade.fatosPassividade(false));
    tracker.settle(true);
  }
  for (let vez = 0; vez < 5; vez += 1) await turno();
  assert.deepEqual(
    tracker.notice(chave, 'Lista 1'),
    {question: 'Lista 1', redo: false, limit: 4},
    '5 respostas sem tentativa disparam o aviso (limite 4)',
  );
  /* O caderno mudou entre as respostas: a virada seguinte conta como
     tentativa e limpa o aviso exibido. */
  mtimeAtual = 2000;
  await turno();
  assert.equal(tracker.notice(chave, 'Lista 1'), null);
  /* O `warned` fiel é por contexto: tracker novo, 3 viradas (limite 4
     ainda não atingido), toque no caderno — a virada seguinte NÃO
     dispara porque contou como tentativa e zerou a sequência. */
  const tracker2 = createPassivityTracker(() => {});
  const turno2 = async () => {
    const resolver = tracker2.start({
      text: 'e agora?', key: chave, question: 'Lista 1', notebook: '/curso/caderno.xopp', redo: false,
    });
    resolver(await passividade.fatosPassividade(false));
    tracker2.settle(true);
  };
  mtimeAtual = 3000;
  for (let vez = 0; vez < 3; vez += 1) await turno2();
  assert.equal(tracker2.notice(chave, 'Lista 1'), null);
  mtimeAtual = 4000;
  await turno2();
  assert.equal(tracker2.notice(chave, 'Lista 1'), null, 'a virada do toque conta como tentativa');
  for (let vez = 0; vez < 3; vez += 1) await turno2();
  assert.equal(tracker2.notice(chave, 'Lista 1'), null, 'a sequência recomeçou do zero');
  await turno2();
  assert.deepEqual(tracker2.notice(chave, 'Lista 1'), {question: 'Lista 1', redo: false, limit: 4});
});

/* ---------- nº 28: roundsLocked ---------- */

/** @param {{phase?: string}} semente o registro de rodada semeado na loja em memória */
function montarEstudo(semente) {
  /** @type {Map<string, string>} */
  const arquivos = new Map();
  const invoke = async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    if (comando === 'casca_estudo_ler') return arquivos.get(args.nome) ?? null;
    if (comando === 'casca_estudo_gravar') {
      arquivos.set(String(args.nome), String(args.texto));
      return null;
    }
    return null;
  };
  const estudo = criarMetodosEstudo({
    invoke,
    nucleos,
    cursoAtual: () => ({id: 'curso-b1', name: 'Cálculo I', pastaCurso: ''}),
    sessaoAtual: () => ({sessionId: 'sessao-1', conversationId: 'sessao-1'}),
    planoAtual: () => ({tasks: [], notes: '', exams: [{id: 'e1', name: 'Prova 1', date: '2026-12-20'}], examDismissedOn: ''}),
    agora: () => Date.parse('2026-12-18T12:00:00-03:00'),
  });
  if (semente.phase) {
    const chave = sha1Hex(JSON.stringify(['curso-b1', 'sessao-1'])).slice(0, 16);
    const mapa = {[chave]: {phase: semente.phase, exam: {id: 'e1', name: 'Prova 1', date: '2026-12-20'}}};
    arquivos.set('exam-rounds.json', JSON.stringify(mapa));
  }
  return estudo;
}

test('fatia 10 nº 28: rodada Tentando trava e recusa com o texto visível', async () => {
  const travado = montarEstudo({phase: 'Tentando'});
  assert.equal(await travado.rodadaTravada(), true);
  assert.equal(await travado.recusaRodada(), TEXTO_SEM_DICAS);
  const entregue = montarEstudo({phase: 'Entregue'});
  assert.equal(await entregue.rodadaTravada(), false);
  assert.equal(await entregue.recusaRodada(), '');
  const semRodada = montarEstudo({});
  assert.equal(await semRodada.rodadaTravada(), false);
  assert.equal(await semRodada.recusaRodada(), '');
  const abandonada = montarEstudo({phase: 'Abandonada'});
  assert.equal(await abandonada.rodadaTravada(), false);
  assert.equal(await abandonada.recusaRodada(), '');
});

/** O lateral mínimo (mesmo fake roteirizado da fatia 5) com recusa injetável. */
function montarLateralComRecusa(/** @type {() => string | Promise<string>} */ recusaRodada) {
  /** @type {Map<string, string>} */
  const arquivos = new Map();
  /** @type {Array<{metodo: string, rota: string}>} */
  const http = [];
  let contadorIds = 0;
  const invoke = async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    if (comando === 'casca_estudo_ler') return arquivos.get(args.nome) ?? null;
    if (comando === 'casca_estudo_gravar') {
      arquivos.set(String(args.nome), String(args.texto));
      return null;
    }
    if (comando === 'casca_conversa_ler') return arquivos.get(`conversations/${args.nome}`) ?? null;
    if (comando === 'casca_conversa_gravar') {
      arquivos.set(`conversations/${args.nome}`, String(args.texto));
      return `/tmp/casca/conversations/${args.nome}`;
    }
    if (comando === 'casca_tutor_pasta_conversa') return `/tmp/casca/runtime/opencode-workspaces/${args.id}`;
    return null;
  };
  const tutorHttp = async (/** @type {string} */ metodo, /** @type {string} */ rota, /** @type {any} */ corpo) => {
    http.push({metodo, rota});
    if (metodo === 'POST' && rota === '/api/session') return {status: 200, payload: {data: {id: corpo?.id || 'ses_side_1'}}};
    if (metodo === 'GET' && rota.includes('/message')) return {status: 200, payload: {data: []}};
    if (metodo === 'POST' && rota.endsWith('/prompt')) return {status: 200, payload: {id: corpo.id, type: 'user'}};
    return {status: 200, payload: {}};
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
    historicoPrincipal: async () => [],
    estudoAtual: () => ({title: 'Lista 3', xopp: ''}),
    estudoDesligado: () => false,
    nomeCurso: () => 'Cálculo I',
    caminhosAutorizados: () => [],
    xoppPermitido: () => false,
    idioma: () => 'pt-BR',
    modeloPrincipal: () => 'opencode/fake-1',
    tradutorPrincipalOcupado: () => false,
    cartao: () => null,
    definirSessaoCartaoForcada: () => {},
    recusaRodada,
    uuid: () => `00000000-0000-4000-8000-${String(++contadorIds).padStart(12, '0')}`,
  });
  return {lateral, http};
}

test('fatia 10 nº 28: travado recusa o prompt do lateral; destravado passa', async () => {
  const travado = montarLateralComRecusa(async () => TEXTO_SEM_DICAS);
  const abertaTravada = await travado.lateral.metodos.sidechatOpen({});
  const recusado = await travado.lateral.metodos.sidechatPrompt({id: abertaTravada.id, text: 'me dá a resposta'});
  assert.deepEqual(recusado, {sent: false, retryable: false, error: TEXTO_SEM_DICAS});
  assert.equal(
    travado.http.some((c) => c.rota.endsWith('/prompt')), false,
    'a recusa acontece antes de qualquer envio ao tutor',
  );
  const livre = montarLateralComRecusa(async () => '');
  const abertaLivre = await livre.lateral.metodos.sidechatOpen({});
  const aceito = await livre.lateral.metodos.sidechatPrompt({id: abertaLivre.id, text: 'o que é limite?'});
  assert.notEqual(aceito.sent, false);
  assert.notEqual(aceito.error, TEXTO_SEM_DICAS);
  assert.equal(livre.http.some((c) => c.rota.endsWith('/prompt')), true, 'destravado o prompt chega ao tutor');
});

test('fatia 10 nº 28: prompt principal recusa travado e passa destravado', async () => {
  /** @type {string[]} */
  const contatos = [];
  const montarTutor = (/** @type {() => string | Promise<string>} */ recusaRodada) => criarMetodosTutor({
    tutorLigado: () => true,
    registrarReal: () => {},
    registrarChamada: () => {},
    stubNomeado: () => async () => ({}),
    garantirTutor: async () => { contatos.push('garantirTutor'); },
    tutorHttp: async (/** @type {string} */ metodo, /** @type {string} */ rota, /** @type {any} */ corpo) => {
      if (metodo === 'POST' && rota === '/api/session') return {status: 200, payload: {data: {id: corpo?.id || 'ses_local_1'}}};
      return {status: 200, payload: {data: {id: 'm1', type: 'user'}}};
    },
    lerCatalogoTutor: async () => [],
    selecaoCorrenteTutor: async () => null,
    definirSelecaoTutor: async () => {},
    niveisTutor: () => [],
    estadoTutor: () => ({}),
    usoTutor: async () => null,
    metaTutor: () => ({}),
    tradutorTutor: {
      ocupado: () => false, aguardarAceite: () => {}, recusar: () => {}, abrirTurno: () => {},
    },
    emitirParaRenderer: () => {},
    invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
      if (comando === 'casca_tutor_pasta_conversa') return `/tmp/casca/runtime/opencode-workspaces/${args.id}`;
      return null;
    },
    tutorBinario: () => '',
    dirCasca: () => '/tmp/casca',
    sessaoAtualTutor: async () => ({id: 'ses_local_1', path: 'tutor/ses_local_1'}),
    trocarSessaoAtual: () => {},
    capasDeSessao: () => [],
    recusaRodada,
  });
  const travado = montarTutor(async () => TEXTO_SEM_DICAS);
  await assert.rejects(
    travado.prompt({text: 'me dá a resposta'}),
    (/** @type {any} */ erro) => erro instanceof Error && erro.message === TEXTO_SEM_DICAS,
  );
  assert.deepEqual(contatos, [], 'o tutor nem é contatado com a rodada travada');
  const livre = montarTutor(async () => '');
  const aceito = await livre.prompt({text: 'o que é limite?'});
  assert.equal(aceito.error, undefined, 'destravado o prompt não recusa');
  assert.deepEqual(contatos, ['garantirTutor'], 'destravado o tutor é contatado');
});
