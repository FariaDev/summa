// @ts-check
/* B.11 fatia 18 (tear, área b): propriedades PBT da rodada travada
   (`roundsLocked`, DECISÃO B.11 nº 28). Sequências geradas de travar/
   destravar intercaladas com submissões às três superfícies que a fiel
   recusa com o mesmo texto visível — prompt do lateral, prompt principal
   e texto do cartão no lateral. Travado, nenhuma submissão toca o tutor;
   destravado, as três passam. Inclui o lote concorrente (Promise.all) com
   a rodada travada. */
import assert from 'node:assert/strict';

import {gen, property} from '@anomaly/tear/pbt';
import {propTest} from '@anomaly/tear/pbt/node';

import {criarLateral} from '../casca-real/sidechat-shim.mjs';
import {criarMetodosTutor} from '../casca-real/apoio-shim.mjs';
import {criarMetodosEstudo, sha1Hex} from '../casca-real/estudo-shim.mjs';
import {nucleos} from '../casca-real/nucleos-casca.mjs';

const TEXTO_SEM_DICAS = 'Sem dicas até você entregar';

/** A loja em memória dos dois lados (estudo e lateral). */
function montarLoja() {
  /** @type {Map<string, string>} */
  const arquivos = new Map();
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
  return {arquivos, invoke};
}

/** O estudo com a fase de rodada semeada (padrão da fatia 10). */
function montarEstudo(invoke, arquivos, phase) {
  const estudo = criarMetodosEstudo({
    invoke,
    nucleos,
    cursoAtual: () => ({id: 'curso-b1', name: 'Cálculo I', pastaCurso: ''}),
    sessaoAtual: () => ({sessionId: 'sessao-1', conversationId: 'sessao-1'}),
    planoAtual: () => ({tasks: [], notes: '', exams: [{id: 'e1', name: 'Prova 1', date: '2026-12-20'}], examDismissedOn: ''}),
    agora: () => Date.parse('2026-12-18T12:00:00-03:00'),
  });
  if (phase) {
    const chave = sha1Hex(JSON.stringify(['curso-b1', 'sessao-1'])).slice(0, 16);
    arquivos.set('exam-rounds.json', JSON.stringify({[chave]: {phase, exam: {id: 'e1', name: 'Prova 1', date: '2026-12-20'}}}));
  }
  return estudo;
}

/** Lateral + tutor principal sobre a célula de trava do teste. */
function montarSuperficies(recusaRodada) {
  const {arquivos, invoke} = montarLoja();
  let contadorIds = 0;
  let postsPrompt = 0;
  /** @type {{lateral: any}} */
  const titular = {lateral: null};
  const tutorHttp = async (/** @type {string} */ metodo, /** @type {string} */ rota, /** @type {any} */ corpo) => {
    if (metodo === 'POST' && rota === '/api/session') return {status: 200, payload: {data: {id: corpo?.id || 'ses_side_1'}}};
    if (metodo === 'GET' && rota.includes('/message')) return {status: 200, payload: {data: []}};
    if (metodo === 'POST' && rota.endsWith('/prompt')) {
      postsPrompt += 1;
      await Promise.resolve();
      const sessionId = rota.split('/')[3] ?? '';
      titular.lateral?.rotaSseQuadro({type: 'session.execution.succeeded', data: {sessionID: sessionId}});
      return {status: 200, payload: {id: corpo?.id ?? '', type: 'user'}};
    }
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
  titular.lateral = lateral;
  /** @type {string[]} */
  const contatos = [];
  const tutor = criarMetodosTutor({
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
    tradutorTutor: {ocupado: () => false, aguardarAceite: () => {}, recusar: () => {}, abrirTurno: () => {}},
    emitirParaRenderer: () => {},
    invoke,
    tutorBinario: () => '',
    dirCasca: () => '/tmp/casca',
    sessaoAtualTutor: async () => ({id: 'ses_local_1', path: 'tutor/ses_local_1'}),
    trocarSessaoAtual: () => {},
    capasDeSessao: () => [],
    recusaRodada,
  });
  return {lateral, tutor, contatos, posts: () => postsPrompt, arquivos, invoke};
}

const OPS = gen.constantFrom('travar', 'destravar', 'promptLateral', 'promptPrincipal', 'promptCartao');

propTest(
  'rodada: fases do núcleo travam só em Tentando, com o texto visível',
  property(gen.constantFrom('Tentando', 'Entregue', 'Abandonada', 'Qualquer', ''), async (phase) => {
    const {arquivos, invoke} = montarLoja();
    const estudo = montarEstudo(invoke, arquivos, phase);
    assert.equal(await estudo.rodadaTravada(), phase === 'Tentando', `fase=${phase}`);
    assert.equal(await estudo.recusaRodada(), phase === 'Tentando' ? TEXTO_SEM_DICAS : '', `fase=${phase}`);
  }),
);

propTest(
  'rodada: submissões intercaladas recusam travadas e passam destravadas',
  // Regressão B2 (fatia 18): o texto do cartão escapava do portão.
  property(gen.array(OPS, {minLength: 1, maxLength: 10}), async (ops) => {
    let travada = false;
    const recusaRodada = async () => (travada ? TEXTO_SEM_DICAS : '');
    const sup = montarSuperficies(recusaRodada);
    const aberta = await sup.lateral.metodos.sidechatOpen({});
    for (const op of ops) {
      if (op === 'travar') { travada = true; continue; }
      if (op === 'destravar') { travada = false; continue; }
      const postsAntes = sup.posts();
      const contatosAntes = sup.contatos.length;
      if (op === 'promptLateral' || op === 'promptCartao') {
        const res = op === 'promptLateral'
          ? await sup.lateral.metodos.sidechatPrompt({id: aberta.id, text: 'me dá a resposta'})
          : await sup.lateral.enviarTextoCartao(aberta.id, 'texto do cartão');
        if (travada) {
          assert.deepEqual(res, {sent: false, retryable: false, error: TEXTO_SEM_DICAS}, `${op} travado recusa`);
          assert.equal(sup.posts(), postsAntes, `${op} travado não posta no tutor`);
        } else {
          assert.equal(res.sent, true, `${op} destravado envia`);
          assert.equal(sup.posts(), postsAntes + 1, `${op} destravado posta uma vez`);
        }
      } else {
        if (travada) {
          await assert.rejects(
            sup.tutor.prompt({text: 'me dá a resposta'}),
            (/** @type {any} */ erro) => erro instanceof Error && erro.message === TEXTO_SEM_DICAS,
            'promptPrincipal travado lança o texto visível',
          );
          assert.equal(sup.contatos.length, contatosAntes, 'promptPrincipal travado não contata o tutor');
        } else {
          const res = await sup.tutor.prompt({text: 'o que é limite?'});
          assert.equal(res.error, undefined, 'promptPrincipal destravado não recusa');
        }
      }
    }
  }).example([['travar', 'promptCartao']]),
);

propTest(
  'rodada: lote concorrente travado recusa tudo sem tocar o tutor',
  property(gen.bool(), async (travada) => {
    const recusaRodada = async () => (travada ? TEXTO_SEM_DICAS : '');
    const sup = montarSuperficies(recusaRodada);
    const aberta = await sup.lateral.metodos.sidechatOpen({});
    const resultados = await Promise.allSettled([
      sup.lateral.metodos.sidechatPrompt({id: aberta.id, text: 'pergunta um'}),
      sup.lateral.metodos.sidechatPrompt({id: aberta.id, text: 'pergunta dois'}),
      sup.lateral.enviarTextoCartao(aberta.id, 'texto do cartão'),
      sup.tutor.prompt({text: 'pergunta principal'}),
    ]);
    if (travada) {
      for (const [indice, r] of resultados.entries()) {
        assert.equal(r.status, indice === 3 ? 'rejected' : 'fulfilled', `resultado ${indice}`);
        if (r.status === 'fulfilled') {
          assert.deepEqual(r.value, {sent: false, retryable: false, error: TEXTO_SEM_DICAS}, `lateral ${indice} recusa`);
        } else {
          assert.equal(r.reason?.message, TEXTO_SEM_DICAS, 'principal lança o texto visível');
        }
      }
      assert.equal(sup.posts(), 0, 'nenhum POST de prompt no lote travado');
      assert.equal(sup.contatos.length, 0, 'o tutor principal nem é contatado');
    } else {
      const laterais = resultados.slice(0, 3);
      assert.ok(laterais.some((r) => r.status === 'fulfilled' && r.value.sent === true), 'ao menos um envio passa');
      assert.ok(sup.posts() >= 1, 'destravado o lote chega ao tutor');
      for (const r of laterais) {
        if (r.status !== 'fulfilled') continue;
        if (r.value.sent === true) assert.equal(r.value.error, undefined, 'enviado sem erro');
        else assert.equal(typeof r.value.error, 'string', 'recusado com erro nomeado');
      }
    }
  }).example([true]),
);
