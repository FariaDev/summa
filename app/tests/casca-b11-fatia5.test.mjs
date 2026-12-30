// @ts-check
/* B.11 fatia 5 (sidechat + passividade): as costuras do host do lateral
   (`sidechat-shim.mjs`) e da passividade (`passividade-shim.mjs`) contra um
   tutorHttp roteirizado em memória — abrir/atualizar o lateral copia o
   contexto da principal uma vez, o turno anda na sessão própria do fake e
   liquida sem tocar a principal, cartão do lateral fica no escopo dele, e o
   limite da passividade calibra pelas dispensas (4 → 6). A prova de GUI mora
   em scripts/provar-tauri-b11f5.mjs; aqui é o contrato das funções. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  criarLateral, escopoConfere, podeEnviarLateral, contextoMudou,
  statusRecuperadoLateral, textoVisivelLateral, refsLimpasLateral, CONTEXT_START, CONTEXT_END_MARKER,
} from '../casca-real/sidechat-shim.mjs';
import {parseMessage} from '../casca-real/src/i18n.mjs';
import {
  criarPassividade, diaCivilLocal, limparDispensacoes, limitePassividade, registrarDispensacao,
} from '../casca-real/passividade-shim.mjs';
import {gravarCartaoFake} from './apoio-cartoes.mjs';

/* ---------- espelhos puros ---------- */

test('fatias 5: passividade calibra 4→6 dentro das janelas do núcleo', () => {
  const hoje = diaCivilLocal(Date.UTC(2026, 0, 20, 12));
  assert.equal(limitePassividade({}, hoje, false), 4);
  assert.equal(limitePassividade({exercise: {day: hoje - 3, raised: true}}, hoje, false), 6);
  assert.equal(limitePassividade({exercise: {day: hoje - 31, raised: true}}, hoje, false), 4);
  assert.equal(limitePassividade({exercise: {day: hoje - 3, raised: false}}, hoje, false), 4);
  /* o contexto da refação tem a própria linha */
  assert.equal(limitePassividade({reviewRedo: {day: hoje - 3, raised: true}}, hoje, false), 4);
  assert.equal(limitePassividade({reviewRedo: {day: hoje - 3, raised: true}}, hoje, true), 6);
});

test('fatias 5: registrar dispensa espelha o recordDismissal (14/30 dias)', () => {
  const dia0 = diaCivilLocal(Date.UTC(2026, 0, 1, 12));
  const uma = registrarDispensacao({}, dia0, false);
  assert.deepEqual(uma.exercise, {day: dia0, raised: false});
  /* segunda dispensa dentro de 14 dias eleva */
  const duas = registrarDispensacao(uma, dia0 + 10, false);
  assert.equal(duas.exercise.raised, true);
  /* depois de 14 dias sem raised, volta a false */
  const tardia = registrarDispensacao(uma, dia0 + 20, false);
  assert.equal(tardia.exercise.raised, false);
  /* com raised, dentro de 30 dias mantém */
  const mantem = registrarDispensacao(duas, dia0 + 25, false);
  assert.equal(mantem.exercise.raised, true);
  /* linhas ruins são limpas, como o cleanDismissals fiel */
  assert.deepEqual(limparDispensacoes({exercise: {day: -1, raised: true}, reviewRedo: 'x'}), {});
});

test('fatias 5: fatos e dispensa da passividade com o escopo conferido', async () => {
  /** @type {any} */
  let dispensacoes = {};
  /** @type {any[]} */
  const gravacoes = [];
  let relogio = Date.UTC(2026, 0, 10, 12);
  const passividade = criarPassividade({
    tutorLigado: () => true,
    estado: () => ({
      avisoDesligado: false, contextoDesligado: false, titulo: 'Lista 1',
      xopp: '', cursoId: 'curso-b1', sessao: 'tutor/ses_local_1', dispensacoes,
    }),
    agora: () => relogio,
    gravarDispensacoes: async (d) => { dispensacoes = d; gravacoes.push(d); },
  });
  assert.deepEqual(await passividade.fatosPassividade(false), {mtime: null, limit: 4});
  /* dispensa de outra sessão não vale nem grava */
  const errada = await passividade.dispensarPassividade({courseId: 'curso-b1', session: 'outra', redo: false});
  assert.equal(errada.ok, false);
  assert.equal(gravacoes.length, 0);
  await passividade.dispensarPassividade({courseId: 'curso-b1', session: 'tutor/ses_local_1', redo: false});
  relogio = Date.UTC(2026, 0, 13, 12);
  await passividade.dispensarPassividade({courseId: 'curso-b1', session: 'tutor/ses_local_1', redo: false});
  assert.equal(gravacoes.length, 2);
  assert.equal((await passividade.fatosPassividade(false))?.limit, 6);
  /* sem título do estudo não há fatos */
  const semTitulo = criarPassividade({
    tutorLigado: () => true,
    estado: () => ({
      avisoDesligado: false, contextoDesligado: false, titulo: '',
      xopp: '', cursoId: 'curso-b1', sessao: 's', dispensacoes: {},
    }),
    gravarDispensacoes: async () => {},
  });
  assert.equal(await semTitulo.fatosPassividade(false), null);
});

test('fatias 5: dispensa com cursoId vazio recusa sem gravar', async () => {
  /** @type {any[]} */
  const gravacoes = [];
  const passividade = criarPassividade({
    tutorLigado: () => true,
    estado: () => ({
      avisoDesligado: false, contextoDesligado: false, titulo: 'Lista 1',
      xopp: '', cursoId: '', sessao: 'tutor/ses_local_1', dispensacoes: {},
    }),
    agora: () => Date.UTC(2026, 0, 10, 12),
    gravarDispensacoes: async (d) => { gravacoes.push(d); },
  });
  const resultado = await passividade.dispensarPassividade({courseId: '', session: 'tutor/ses_local_1', redo: false});
  assert.equal(resultado.ok, false, 'cursoId vazio recusa a dispensa');
  assert.equal(gravacoes.length, 0, 'cursoId vazio não grava dispensa');
});

test('fatias 5: espelhos do núcleo sidechat e a projeção de exibição', () => {
  assert.equal(escopoConfere('a', 'a', 'c', 'c'), true);
  assert.equal(escopoConfere('a', 'b', 'c', 'c'), false);
  assert.equal(escopoConfere('a', 'a', 'c', 'd'), false);
  assert.equal(podeEnviarLateral(false, false), true);
  assert.equal(podeEnviarLateral(true, false), false);
  assert.equal(podeEnviarLateral(false, true), false);
  assert.equal(contextoMudou('x', 'y'), true);
  assert.equal(contextoMudou('x', 'x'), false);
  assert.equal(statusRecuperadoLateral('transmitting'), 'uncertain');
  assert.equal(statusRecuperadoLateral('accepted'), 'accepted');
  const comEnvelope = `${CONTEXT_START}\n- conversa principal: s\n${CONTEXT_END_MARKER}oi`;
  assert.equal(textoVisivelLateral(comEnvelope, 'pt-BR'), 'oi');
  assert.equal(textoVisivelLateral('Responda de acordo com a imagem que mandei.', 'pt-BR'), '');
  assert.equal(textoVisivelLateral('[Resultado do cartão: Q]\nQuiz:\n1+1?', 'pt-BR'), 'Resultado do quiz enviado ao tutor.');
  assert.equal(textoVisivelLateral('[Resultado do cartão: Q]\nPergunta: 1+1?', 'pt-BR'), 'Resultado do quiz enviado ao tutor.');
  assert.equal(textoVisivelLateral('[Resultado do cartão: Q]\nsó o texto da resposta', 'pt-BR'), 'Respostas enviadas ao tutor.');
  /* refs: teto, página e forma */
  const t = (/** @type {string} */ chave) => chave;
  assert.deepEqual(refsLimpasLateral(undefined, t), []);
  assert.throws(() => refsLimpasLateral([{path: 'a', page: 1}, {path: 'b', page: 1}, {path: 'c', page: 1}], t), /refsMax/);
  assert.throws(() => refsLimpasLateral([{path: 'a', page: 0}], t), /refRange/);
  assert.throws(() => refsLimpasLateral([{path: ''}], t), /ref\.reselect/);
});

/* ---------- o manager contra o fake roteirizado ---------- */

/**
 * @param {{erroPrompt?: boolean, recusaPrompt?: boolean}} cenario o roteiro do fake em memória
 */
function montarLateral(cenario = {}) {
  /** @type {Map<string, string>} */
  const arquivos = new Map();
  /** @type {Array<{metodo: string, rota: string, corpo: any}>} */
  const http = [];
  let caminhoPrincipal = 'tutor/ses_local_1';
  let tituloEstudo = 'Lista 3 — Limites';
  /** @type {Array<{sessaoForcada: string | null, metodo: string}>} */
  const cartaoChamadas = [];
  /** @type {any[]} */
  const eventosLateral = [];
  let sessaoForcada = null;
  let contadorIds = 0;
  /** @type {any} o executador de cartões mínimo, pela mesma porta da fábrica B.7 */
  const cartaoFalso = {
    metodos: {
      cardList: async () => [],
      cardAnswer: async (/** @type {any} */ payload) => {
        cartaoChamadas.push({sessaoForcada, metodo: 'cardAnswer'});
        return {id: payload.id, state: 'answered'};
      },
      cardDraft: async (/** @type {any} */ payload) => {
        cartaoChamadas.push({sessaoForcada, metodo: 'cardDraft'});
        return {id: payload.id, state: 'draft'};
      },
      cardDismiss: async (/** @type {any} */ payload) => {
        cartaoChamadas.push({sessaoForcada, metodo: 'cardDismiss'});
        return {id: payload.id, state: 'dismissed'};
      },
      cardConclude: async (/** @type {any} */ payload) => {
        cartaoChamadas.push({sessaoForcada, metodo: 'cardConclude'});
        return {ok: true, card: {id: payload.id, state: 'sent'}, streaming: false};
      },
    },
    mostrarCartao: async (/** @type {any} */ _bruto, /** @type {string} */ sessao) => {
      cartaoChamadas.push({sessaoForcada: sessao, metodo: 'mostrarCartao'});
      return {id: 'card-novo', card: {id: 'card-novo', kind: 'quiz'}};
    },
  };
  const invoke = async (comando, args = {}) => {
    if (comando === 'casca_estudo_ler') return arquivos.get(args.nome) ?? null;
    if (comando === 'casca_cartao_gravar') return gravarCartaoFake(arquivos, args);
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
  const tutorHttp = async (metodo, rota, corpo) => {
    http.push({metodo, rota, corpo});
    if (metodo === 'POST' && rota === '/api/session') return {status: 200, payload: {data: {id: corpo?.id || 'ses_side_1'}}};
    if (metodo === 'GET' && rota === '/api/model') {
      return {status: 200, payload: {data: [
        {id: 'fake-1', providerID: 'opencode', name: 'Fake 1', capabilities: {input: ['text']}, variants: [], cost: [{input: 0, output: 0}], limit: {context: 200000}},
        {id: 'free-modelo', providerID: 'opencode', name: 'Free', capabilities: {input: ['text']}, variants: [], cost: [{input: 0, output: 0}], limit: {context: 200000}},
      ]}};
    }
    if (metodo === 'POST' && rota.endsWith('/model')) return {status: 204, payload: null};
    if (metodo === 'GET' && rota.includes('/message')) return {status: 200, payload: {data: []}};
    if (metodo === 'POST' && rota.endsWith('/prompt')) {
      if (cenario.erroPrompt) throw Error('fake fora do ar');
      if (cenario.recusaPrompt) return {status: 400, payload: {}};
      return {status: 200, payload: {id: corpo.id, type: 'user'}};
    }
    if (metodo === 'POST' && rota.endsWith('/interrupt')) return {status: 200, payload: {}};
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
    sessaoPrincipal: () => ({id: 'ses_local_1', path: caminhoPrincipal, courseId: 'curso-b1'}),
    historicoPrincipal: async () => ([
      {role: 'user', content: [{type: 'text', text: 'qual é o limite de x→0 de sen x/x?'}]},
      {role: 'assistant', content: [{type: 'text', text: 'O limite é 1.'}]},
    ]),
    estudoAtual: () => ({title: tituloEstudo, xopp: ''}),
    estudoDesligado: () => false,
    nomeCurso: () => 'Cálculo I',
    caminhosAutorizados: () => ['/curso/limites.pdf'],
    xoppPermitido: () => false,
    idioma: () => 'pt-BR',
    modeloPrincipal: () => 'opencode/fake-1',
    tradutorPrincipalOcupado: () => false,
    cartao: () => cartaoFalso,
    definirSessaoCartaoForcada: (sessao) => { sessaoForcada = sessao; },
    uuid: () => `00000000-0000-4000-8000-${String(++contadorIds).padStart(12, '0')}`,
  });
  lateral.assinar((carga) => eventosLateral.push(carga));
  return {
    lateral, http, arquivos, eventosLateral, cartaoChamadas,
    trocarPrincipal: (/** @type {string} */ caminho) => { caminhoPrincipal = caminho; },
    trocarTitulo: (/** @type {string} */ titulo) => { tituloEstudo = titulo; },
    /** @param {string} serverId @param {string} texto */
    turnoCompleto: (serverId, texto) => {
      lateral.rotaSseQuadro({type: 'session.step.started', data: {sessionID: serverId, assistantMessageID: 'msg_a1'}});
      lateral.rotaSseQuadro({type: 'session.text.ended', data: {sessionID: serverId, assistantMessageID: 'msg_a1', text: texto}});
      lateral.rotaSseQuadro({type: 'session.execution.succeeded', data: {sessionID: serverId}});
    },
  };
}

test('fatias 5: abrir copia o contexto uma vez e o turno não toca a principal', async () => {
  const ambiente = montarLateral();
  const aberta = await ambiente.lateral.metodos.sidechatOpen({refs: [{path: '/curso/limites.pdf', page: 3}]});
  assert.match(aberta.id, /^sc-[0-9a-f-]+$/);
  assert.equal(aberta.engine, 'opencode');
  assert.equal(aberta.context.mainSession, 'tutor/ses_local_1');
  assert.deepEqual(aberta.context.refs, [{path: '/curso/limites.pdf', page: 3}]);
  assert.deepEqual(aberta.messages, []);
  assert.equal(aberta.model, 'opencode/fake-1');

  const envio = await ambiente.lateral.metodos.sidechatPrompt({id: aberta.id, text: 'e por que vale 1?'});
  assert.equal(envio.sent, true);
  const corpoPrompt = ambiente.http.find((/** @type {any} */ chamada) => chamada.rota.endsWith('/prompt'))?.corpo;
  assert.ok(corpoPrompt.text.startsWith(CONTEXT_START), 'o primeiro envio leva o envelope');
  assert.ok(corpoPrompt.text.includes('[Chat principal até aqui]'), 'o digest copia a principal');
  assert.ok(corpoPrompt.text.includes('você: qual é o limite'), 'a fala da principal entra no digest');
  assert.ok(corpoPrompt.text.includes('- matéria: Cálculo I'), 'o bloco de estudo entra');
  assert.ok(corpoPrompt.text.includes('/curso/limites.pdf (p. 3)'), 'a referência entra');
  assert.ok(corpoPrompt.text.endsWith('e por que vale 1?'), 'a fala do aluno fecha a mensagem');
  /* a sessão HTTP do turno é a própria do lateral */
  assert.ok(ambiente.http.some((c) => c.rota === '/api/session/ses_side_1/prompt'), 'prompt na sessão lateral');
  assert.ok(!ambiente.http.some((c) => c.rota === '/api/session/ses_local_1/prompt'), 'principal intocada');

  ambiente.turnoCompleto('ses_side_1', 'Porque sen x/x tende a 1 quando x tende a 0.');
  const lida = await ambiente.lateral.metodos.sidechatRead({id: aberta.id});
  assert.equal(lida.messages.length, 2);
  assert.equal(lida.messages[0].content[0].text, 'e por que vale 1?', 'a bolha mostra a fala sem o envelope');
  assert.equal(lida.messages[1].role, 'assistant');
  assert.match(lida.messages[1].content[0].text, /tende a 1/);
  assert.equal(lida.busy, false);
  assert.equal(lida.delivery.status, 'settled');

  /* o evento do turno saiu embrulhado {id, engine, event} para o renderer */
  const liquidados = ambiente.eventosLateral.filter((c) => c.event?.type === 'agent_settled');
  assert.equal(liquidados.length, 1);
  assert.equal(liquidados[0].id, aberta.id);
  assert.equal(liquidados[0].engine, 'opencode');
});

test('fatias 5: MCP falho no lateral emite desk_warn OPENCODE_MCP_FAILED uma vez, como o adaptador fiel', async () => {
  const ambiente = montarLateral();
  const aberta = await ambiente.lateral.metodos.sidechatOpen({});
  await ambiente.lateral.metodos.sidechatPrompt({id: aberta.id, text: 'oi com mcp falho'});
  const avisos = ambiente.eventosLateral.filter((c) => c.event?.type === 'desk_warn' && c.event?.code === 'OPENCODE_MCP_FAILED');
  assert.equal(avisos.length, 1, 'abrir o canal com MCP falho avisa uma vez; envio com MCP já indisponível não repete');
  assert.equal(avisos[0].id, aberta.id);
  assert.equal(parseMessage(String(avisos[0].event.message || ''))?.key, 'opencode.mcp.failed');
});

test('fatias 5: o segundo envio não repete o contexto; renovar repete uma vez', async () => {
  const ambiente = montarLateral();
  const aberta = await ambiente.lateral.metodos.sidechatOpen({refs: []});
  await ambiente.lateral.metodos.sidechatPrompt({id: aberta.id, text: 'um'});
  ambiente.turnoCompleto('ses_side_1', 'resposta um');
  await ambiente.lateral.metodos.sidechatPrompt({id: aberta.id, text: 'dois'});
  const corpos = ambiente.http.filter((c) => c.rota.endsWith('/prompt')).map((c) => c.corpo.text);
  assert.equal(corpos[1], 'dois', 'sem envelope no segundo envio');
  ambiente.turnoCompleto('ses_side_1', 'resposta dois');
  ambiente.trocarTitulo('Lista 4 — Derivadas');
  await ambiente.lateral.metodos.sidechatContext({id: aberta.id, refs: []});
  await ambiente.lateral.metodos.sidechatPrompt({id: aberta.id, text: 'três'});
  const terceiro = ambiente.http.filter((c) => c.rota.endsWith('/prompt')).at(-1)?.corpo.text;
  assert.ok(terceiro.startsWith(CONTEXT_START), 'a renovação explícita volta a incluir o contexto');
  assert.ok(terceiro.includes('Lista 4 — Derivadas'), 'o digest novo carrega o estudo novo');
});

test('fatias 5: escopo errado, ocupado, recusado e incerto nomeiam o destino', async () => {
  const ambiente = montarLateral();
  const aberta = await ambiente.lateral.metodos.sidechatOpen({refs: []});
  ambiente.trocarPrincipal('tutor/ses_local_2');
  await assert.rejects(
    () => ambiente.lateral.metodos.sidechatRead({id: aberta.id}),
    (/** @type {any} */ erro) => {
      /* Fiel `sidechat-manager.cjs:149` + `pt-BR.json:1047`: uiMsg('err.sidechat.wrongSession'). */
      assert.deepEqual(parseMessage(erro.message), {key: 'err.sidechat.wrongSession', args: {}});
      return true;
    },
  );
  ambiente.trocarPrincipal('tutor/ses_local_1');

  /* turno ocupado: o segundo envio recusa sem fila */
  await ambiente.lateral.metodos.sidechatPrompt({id: aberta.id, text: 'primeiro'});
  const ocupado = await ambiente.lateral.metodos.sidechatPrompt({id: aberta.id, text: 'segundo'});
  assert.equal(ocupado.sent, false);
  assert.equal(ocupado.retryable, true);
  /* Fiel `sidechat-manager.cjs:585` + `pt-BR.json:1046`: uiMsg('err.sidechat.waitTurn'). */
  assert.deepEqual(parseMessage(ocupado.error), {key: 'err.sidechat.waitTurn', args: {}});
  ambiente.turnoCompleto('ses_side_1', 'resposta');

  /* referência fora da biblioteca recusa a abertura */
  await assert.rejects(
    () => ambiente.lateral.metodos.sidechatOpen({refs: [{path: '/fora/arquivo.pdf', page: 1}], fresh: true}),
    /Referência inválida: \/fora\/arquivo\.pdf/,
  );
});

test('fatias 5: HTTP 400 tira a bolha; exceção vira incerto que trava o próximo', async () => {
  const recusado = montarLateral({recusaPrompt: true});
  const abertaRec = await recusado.lateral.metodos.sidechatOpen({refs: []});
  const envioRec = await recusado.lateral.metodos.sidechatPrompt({id: abertaRec.id, text: 'vai falhar'});
  assert.equal(envioRec.sent, false);
  assert.equal(envioRec.retryable, true);
  assert.equal(envioRec.uncertain, false);
  assert.deepEqual(parseMessage(envioRec.error), {key: 'err.opencode.refused', args: {action: 'opencode.action.prompt'}});
  const lidaRec = await recusado.lateral.metodos.sidechatRead({id: abertaRec.id});
  assert.equal(lidaRec.messages.length, 0, 'a bolha recusada sai da coluna');
  assert.equal(lidaRec.delivery.status, 'refused');

  const incerto = montarLateral({erroPrompt: true});
  const abertaInc = await incerto.lateral.metodos.sidechatOpen({refs: []});
  const envioInc = await incerto.lateral.metodos.sidechatPrompt({id: abertaInc.id, text: 'talvez tenha ido'});
  assert.equal(envioInc.uncertain, true);
  const lidaInc = await incerto.lateral.metodos.sidechatRead({id: abertaInc.id});
  assert.equal(lidaInc.uncertain, true);
  const proximo = await incerto.lateral.metodos.sidechatPrompt({id: abertaInc.id, text: 'de novo'});
  assert.equal(proximo.appended, false);
  /* Fiel `sidechat-manager.cjs:559` + `pt-BR.json:1045`: uiMsg('err.sidechat.uncertain'). */
  assert.deepEqual(parseMessage(proximo.error), {key: 'err.sidechat.uncertain', args: {}});
});

test('fatias 5: rascunho tem teto, modelo do lateral vai por /model, abortar só interrompe o lateral', async () => {
  const ambiente = montarLateral();
  const aberta = await ambiente.lateral.metodos.sidechatOpen({refs: []});
  await ambiente.lateral.metodos.sidechatSave({id: aberta.id, draft: 'x'.repeat(150000)});
  const lida = await ambiente.lateral.metodos.sidechatRead({id: aberta.id});
  assert.equal(lida.draft.length, 100000);
  const comModelo = await ambiente.lateral.metodos.sidechatSetModel({
    id: aberta.id, model: {provider: 'opencode', id: 'free-modelo'},
  });
  assert.equal(comModelo.model, 'opencode/free-modelo');
  /* A troca do lateral vai por POST /api/session/<ses>/model na 1.5.3
     (opencode-adapter-controls.mts:178-181), não no corpo do prompt. */
  const trocaModelo = ambiente.http.filter((c) => c.metodo === 'POST' && c.rota === '/api/session/ses_side_1/model').at(-1);
  assert.ok(trocaModelo, 'modelo do lateral aplicado por POST /model (opencode-adapter-controls.mts:178-181)');
  assert.deepEqual(trocaModelo.corpo, {model: {providerID: 'opencode', id: 'free-modelo'}});
  await ambiente.lateral.metodos.sidechatPrompt({id: aberta.id, text: 'com modelo'});
  const corpo = ambiente.http.filter((c) => c.rota.endsWith('/prompt')).at(-1)?.corpo;
  /* O corpo do /prompt não leva `model` (opencode-adapter.cjs:396). */
  assert.equal(Object.hasOwn(corpo, 'model'), false, 'prompt do lateral sem model no corpo (opencode-adapter.cjs:396)');

  const aborto = await ambiente.lateral.metodos.sidechatAbort({id: aberta.id});
  assert.equal(aborto.aborted, true);
  assert.ok(ambiente.http.some((c) => c.rota === '/api/session/ses_side_1/interrupt'), 'interrupt na sessão lateral');
  ambiente.lateral.rotaSseQuadro({type: 'session.execution.interrupted', data: {sessionID: 'ses_side_1'}});
  const liquidada = await ambiente.lateral.metodos.sidechatRead({id: aberta.id});
  assert.equal(liquidada.busy, false);
});

test('fatias 5: trocar de conversa suspende o lateral e o envio em voo vira incerto', async () => {
  const ambiente = montarLateral();
  const aberta = await ambiente.lateral.metodos.sidechatOpen({refs: []});
  await ambiente.lateral.metodos.sidechatPrompt({id: aberta.id, text: 'em voo'});
  const suspenso = ambiente.lateral.suspender();
  assert.equal(suspenso.closed, 1);
  /* retomada na mesma principal: o aceite órfão aparece como incerto */
  const lida = await ambiente.lateral.metodos.sidechatRead({id: aberta.id});
  assert.equal(lida.uncertain, true);
});

test('fatias 5: cartões do lateral rodam no escopo dele e notificam a coluna lateral', async () => {
  const ambiente = montarLateral();
  const aberta = await ambiente.lateral.metodos.sidechatOpen({refs: []});
  await ambiente.lateral.metodos.sidechatWarm({id: aberta.id});
  const respondido = await ambiente.lateral.metodos.sidechatCardAnswer({id: aberta.id, cardId: 'card-1', answer: '2'});
  assert.equal(respondido.id, 'card-1');
  assert.equal(ambiente.cartaoChamadas.at(-1)?.sessaoForcada, aberta.id, 'a fábrica viu a sessão do lateral');
  const concluid = await ambiente.lateral.metodos.sidechatCardConclude({id: aberta.id, cardId: 'card-1'});
  assert.equal(concluid.ok, true);
  const tipos = ambiente.eventosLateral.filter((c) => c.event?.type === 'card').map((c) => c.event.cardType);
  assert.ok(tipos.includes('update'), 'a coluna lateral recebeu a atualização do cartão');

  /* o cartão do tutor do lateral nasce na sessão dele */
  await ambiente.lateral.metodos.sidechatPrompt({id: aberta.id, text: 'mostre um quiz'});
  const dono = {id: aberta.id, mainSession: aberta.context.mainSession, courseId: 'curso-b1'};
  assert.equal(await ambiente.lateral.mostrarCartaoDe({...dono, mainSession: 'tutor/ses_2'}, {kind: 'quiz', args: {}}), null, 'lateral de outra conversa');
  await ambiente.lateral.mostrarCartaoDe(dono, {kind: 'quiz', args: {}});
  assert.equal(ambiente.cartaoChamadas.at(-1)?.metodo, 'mostrarCartao');
  assert.equal(ambiente.cartaoChamadas.at(-1)?.sessaoForcada, aberta.id);
  const mostrados = ambiente.eventosLateral.filter((c) => c.event?.cardType === 'shown');
  assert.deepEqual(mostrados.map((c) => c.event.card.kind), ['quiz'], 'a janela recebe o cartão, não o embrulho');
  ambiente.turnoCompleto('ses_side_1', 'quiz mostrado');
});
