// @ts-check
/* Os pedidos isolados ao tutor contra o servidor falso, por HTTP e SSE: o que
   chega nele traz instruções, enunciado e tentativa, e a resposta ruim nunca
   vira veredito. Não provado com o OpenCode de verdade. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createFakeOpencodeServe} from '../testes-fakes/fake-opencode.mjs';
import {TAGS_DE_ERRO, TEXTOS_PEDIDO, criarPedidoIsolado, instrucoesExercicio, instrucoesQuiz, instrucoesRascunho, instrucoesSimulado} from '../casca-real/pedido-isolado.mjs';
import {publicarInstrucoesTutor} from '../casca-real/apoio-shim.mjs';
import {idDoFioDeMensagem, textosDoAssistente} from '../casca-real/tutor-fake.mjs';
import {admitirSessaoDaResposta} from '../casca-real/tutor-mcp-shim.mjs';
import {markTutorPrompt} from '../casca-real/src/agents/tutor-prompt-text.mjs';
import {REVIEW_KIND_TAGS} from '../casca-real/src/extensions/mesa-review/guide.mjs';
import {criarMetodosLivros} from '../casca-real/livros-shim.mjs';
import {criarMetodosEstudo} from '../casca-real/estudo-shim.mjs';
import {textoDaFalha} from '../casca-real/src/livros/falha-geracao.mjs';
import {t} from '../casca-real/src/ui-text.mjs';
import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';

const LIVRO = 'c'.repeat(64);
const GABARITO = 'Uma lista encadeada';

const b64 = (valor) => Buffer.from(JSON.stringify(valor)).toString('base64');

function indice() {
  return {
    titulo: 'Estruturas inventadas', paginas: 4, capitulos: 1, paginasRespostas: [4],
    secoes: [{titulo: '1 Listas', pagina: 1, nivel: 1}, {titulo: '1.1 Pilhas', pagina: 2, nivel: 2}, {titulo: 'Respostas', pagina: 4, nivel: 1}],
    blocos: [
      {pagina: 1, passo: 1, tipo: 'texto', texto: 'Uma lista guarda itens em ordem.'},
      {pagina: 2, passo: 1, tipo: 'texto', texto: 'A pilha devolve o último item que entrou.'},
      {pagina: 3, passo: 1, tipo: 'texto', texto: '2.4 Que estrutura guarda os próximos itens?', exercicio: '2.4', exercicioId: '2:4'},
      {pagina: 4, passo: 1, tipo: 'texto', texto: `2.4 ${GABARITO}`},
    ],
    respostas: {'2:4': {texto: `2.4 ${GABARITO}`, pagina: 4}},
  };
}

async function mundo(t, {idioma = 'pt-BR', instructionsStatus, limiteMs} = /** @type {any} */ ({})) {
  const serve = await createFakeOpencodeServe({password: 'segredo-de-teste', instructionsStatus});
  const cabecalhos = {authorization: `Basic ${Buffer.from('opencode:segredo-de-teste').toString('base64')}`, 'content-type': 'application/json'};
  /** @type {{metodo: string, rota: string, corpo: any}[]} */
  const fio = [];
  const http = async (metodo, rota, corpo) => {
    fio.push({metodo, rota, corpo});
    const r = await fetch(serve.url + rota, {method: metodo, headers: cabecalhos, ...(corpo === undefined ? {} : {body: JSON.stringify(corpo)})});
    return {status: r.status, payload: await r.json().catch(() => null)};
  };
  const isolado = criarPedidoIsolado({
    tutorHttp: http, garantirTutor: async () => {}, pasta: async () => '/iso/neutra',
    admitirSessao: (r) => admitirSessaoDaResposta(r),
    publicarInstrucoes: (serverId, texto) => publicarInstrucoesTutor({tutorHttp: http, serverId, texto}),
    marcarInstrucoes: markTutorPrompt, idMensagem: () => idDoFioDeMensagem(crypto.randomUUID()), titulo: () => 'Summa',
    textosDoAssistente, texto: (chave) => TEXTOS_PEDIDO['pt-BR'][chave],
  });
  const corte = new AbortController();
  const eventos = await fetch(`${serve.url}/api/event`, {headers: cabecalhos, signal: corte.signal});
  assert.equal(eventos.status, 200);
  void (async () => {
    let resto = '';
    try {
      for await (const pedaco of eventos.body.pipeThrough(new TextDecoderStream())) {
        const linhas = (resto + pedaco).split('\n');
        resto = linhas.pop() || '';
        for (const linha of linhas) if (linha.startsWith('data:')) isolado.receberSse(JSON.parse(linha.slice(5)));
      }
    } catch { /* fim do teste */ }
  })();
  t.after(async () => { corte.abort(); await serve.close(); });
  const coletarTutor = (contexto, opcoes) => isolado.pedir({contexto, ...opcoes, ...(limiteMs ? {limiteMs} : {})});
  const loja = new Map();
  const invoke = async (comando, args = {}) => {
    const nome = comando.startsWith('casca_livro_') ? `${args.id}/${args.nome}` : args.nome;
    if (/_ler$/.test(comando)) return loja.get(nome) ?? null;
    if (/_gravar$/.test(comando)) { loja.set(nome, args.texto ?? args.base64); return null; }
    return null;
  };
  const estudo = criarMetodosEstudo({
    invoke, nucleos, ajudantes, agora: () => Date.UTC(2026, 11, 14, 15), coletarTutor, idiomaTutor: () => idioma,
    cursoAtual: () => ({id: 'curso-x', name: 'Algoritmos'}), sessaoAtual: () => ({sessionId: 's', conversationId: 's'}),
    planoAtual: () => ({exams: [{id: 'p1', name: 'Prova 1', date: '2026-12-17'}], tasks: [], notes: '', examDismissedOn: ''}),
    salvarSimulado: async () => ({path: '/iso/simulado.pdf', name: 'simulado.pdf'}), dadosIniciais: () => null, caminhosAutorizados: () => [], livrosIds: async () => [LIVRO],
    capturarTela: async () => 'data:image/png;base64,Zm90bw==',
  });
  loja.set(`${LIVRO}/indice.json`, b64(indice()));
  const livros = criarMetodosLivros({
    invoke, nucleos, ajudantes, coletarTutor, idiomaUi: () => idioma, emitirTutorLivro: () => null,
    lerItensLivro: (id) => estudo.lerItensReview(`livro:${id}`), salvarReview: (p) => estudo.salvarReview(p), revisaoAtual: () => estudo.payloadReview(),
  });
  const instrucoes = () => fio.filter((p) => p.metodo === 'PUT').map((p) => p.corpo.value);
  const contextos = () => fio.filter((p) => p.rota.endsWith('/prompt')).map((p) => p.corpo);
  return {fio, livros, estudo, loja, isolado, instrucoes, contextos};
}

test('conferir manda enunciado, gabarito, tentativa e instruções, numa sessão que é apagada', async (t) => {
  const m = await mundo(t);
  const r = await m.livros.metodos.livrosExercicio(LIVRO, '2:4', 'conferir', 'Uma tabela');
  assert.equal(r.card.attempts[0].correct, true);
  assert.deepEqual(m.instrucoes(), [instrucoesExercicio('pt-BR')]);
  assert.deepEqual(JSON.parse(m.contextos()[0].text), {
    action: 'check', question: 'Que estrutura guarda os próximos itens?', answer: GABARITO, hints: [], attempt: 'Uma tabela',
  });
  const criada = m.fio.find((p) => p.metodo === 'POST' && p.rota === '/api/session');
  assert.equal(criada.corpo.id, undefined);
  assert.equal(m.fio.filter((p) => p.metodo === 'DELETE' && /^\/api\/session\/[^/]+\?/.test(p.rota)).length, 1);
});

test('dica que entrega a resposta é pedida de novo, em outra sessão', async (t) => {
  const m = await mundo(t);
  const r = await m.livros.metodos.livrosExercicio(LIVRO, '2:4', 'dica');
  assert.equal(r.card.hints.length, 1);
  assert.ok(!r.card.hints[0].includes(GABARITO));
  assert.equal(r.card.answer, undefined);
  assert.equal(m.contextos().length, 2);
  assert.match(JSON.parse(m.contextos()[1].text).rejected, /contained the answer/);
  assert.equal(new Set(m.fio.filter((p) => p.rota.endsWith('/prompt')).map((p) => p.rota)).size, 2);
});

test('exercício errado vai ao Caderno do livro com nome e página reais', async (t) => {
  const m = await mundo(t);
  const r = await m.livros.metodos.livrosExercicio(LIVRO, '2:4', 'conferir', 'Um vetor');
  const guardado = JSON.parse(m.loja.get('review.json'));
  assert.deepEqual(Object.keys(guardado), [`livro:${LIVRO}`]);
  assert.deepEqual(guardado[`livro:${LIVRO}`][0].ref, {name: 'Estruturas inventadas', page: 3, path: `livro:${LIVRO}`, exercise: '2:4'});
  assert.equal(r.review[0].attempt, 'Um vetor');
});

test('o quiz manda a seção certa e as instruções, e não mostra o gabarito', async (t) => {
  const m = await mundo(t, {idioma: 'en'});
  const r = await m.livros.metodos.livrosQuizAbrir(LIVRO, 2);
  assert.deepEqual(Object.keys(r), ['question', 'options']);
  assert.deepEqual(m.instrucoes(), [instrucoesQuiz('en')]);
  const contexto = JSON.parse(m.contextos()[0].text);
  assert.equal(contexto.section, '1.1 Pilhas');
  assert.match(contexto.text, /último item/);
  assert.ok(!contexto.text.includes(GABARITO), 'a página de respostas fica fora do trecho');
});

test('a prova do capítulo pede uma pergunta por seção e uma que liga as seções', async (t) => {
  const m = await mundo(t);
  const r = await m.livros.metodos.livrosProvaAbrir(LIVRO, 1);
  assert.equal(r.perguntas.length, 3);
  assert.deepEqual(m.instrucoes().sort(), [instrucoesQuiz('pt-BR'), instrucoesQuiz('pt-BR'), instrucoesQuiz('pt-BR', 'capitulo')].sort());
  assert.ok(!m.contextos().some((c) => c.text.includes(GABARITO)));
});

test('a última resposta da prova do capítulo pode ser dada de novo se a nota não gravou', async () => {
  const loja = new Map([[`${LIVRO}/indice.json`, b64(indice())]]);
  let cheio = true;
  const livros = criarMetodosLivros({
    invoke: async (c, a) => {
      const nome = `${a?.id}/${a?.nome}`;
      if (/_ler$/.test(c)) return loja.get(nome) ?? null;
      if (cheio && a?.nome === 'provas-capitulos.json') throw Error('No space left on device (os error 28)');
      if (/_gravar$/.test(c)) loja.set(nome, a.base64);
      return null;
    }, nucleos, ajudantes,
    coletarTutor: async () => JSON.stringify({question: 'Quanto é 2+2?', options: [{label: '3'}, {label: '4'}], correctAnswer: '4'}),
  });
  const {perguntas} = await livros.metodos.livrosProvaAbrir(LIVRO, 1), ultima = perguntas.length - 1;
  const certa = (i) => perguntas[i].options.indexOf('4') + 1;
  for (let i = 0; i < ultima; i++) await livros.metodos.livrosProvaConcluir(LIVRO, 1, i, certa(i));
  await assert.rejects(livros.metodos.livrosProvaConcluir(LIVRO, 1, ultima, certa(ultima)));
  cheio = false;
  const fim = await livros.metodos.livrosProvaConcluir(LIVRO, 1, ultima, certa(ultima));
  assert.deepEqual(fim.final, {certas: perguntas.length, total: perguntas.length});
});

test('sem o canal de instruções, elas vão no começo da mensagem', async (t) => {
  const m = await mundo(t, {instructionsStatus: 404});
  await m.livros.metodos.livrosExercicio(LIVRO, '2:4', 'conferir', 'Uma tabela').catch(() => null);
  assert.ok(m.contextos()[0].text.includes(instrucoesExercicio('pt-BR')));
  assert.ok(m.contextos()[0].text.includes('Uma tabela'));
});

test('resposta vazia ou fora do formato vira "tentar de novo", sem gravar tentativa', async () => {
  const pedir = async (fala) => {
    const loja = new Map([[`${LIVRO}/indice.json`, b64(indice())]]);
    const livros = criarMetodosLivros({
      invoke: async (c, a) => (/_ler$/.test(c) ? loja.get(`${a.id}/${a.nome}`) ?? null : null), nucleos, ajudantes, coletarTutor: async () => fala,
    });
    return [await livros.metodos.livrosExercicio(LIVRO, '2:4', 'conferir', 'Uma tabela'), await livros.metodos.livrosQuizAbrir(LIVRO, 2)];
  };
  for (const fala of ['', 'Está certo!', '{"text":"sem veredito"}', '{"correct":true,"text":""}']) {
    const [exercicio, quiz] = await pedir(fala);
    assert.equal(exercicio.status, 'retry');
    assert.deepEqual(exercicio.card.attempts, []);
    assert.equal(quiz.falha.tipo, 'formato');
  }
});

test('o rascunho leva as instruções e o cancelamento encerra a sessão', async (t) => {
  const m = await mundo(t);
  const pedido = m.estudo.metodos.reviewDraft({id: 'r1', question: 'Derive x²', attempt: 'x', answer: 'É 2x.'});
  const recusa = assert.rejects(pedido, /Sugestão cancelada/);
  while (!m.contextos().length) await new Promise((r) => setTimeout(r, 2));
  await m.estudo.metodos.reviewDraftCancel('r1');
  await recusa;
  assert.deepEqual(m.instrucoes(), [instrucoesRascunho('pt-BR')]);
  assert.deepEqual(JSON.parse(m.contextos()[0].text), {question: 'Derive x²', attempt: 'x', answer: 'É 2x.', selection: ''});
  assert.ok(m.fio.some((p) => p.rota.endsWith('/interrupt')));
  assert.ok(m.fio.some((p) => p.metodo === 'DELETE' && /^\/api\/session\//.test(p.rota)));
});

test('passou do tempo: erro, e a sessão é apagada', async (t) => {
  const m = await mundo(t, {limiteMs: 1});
  await assert.rejects(m.estudo.metodos.reviewDraft({id: 'r2', answer: 'É 2x.'}), /demorou demais/);
});

test('o simulado manda as instruções de cada etapa e a foto da resolução', async (t) => {
  const m = await mundo(t);
  await m.estudo.abrirRodada('p1');
  for (const acao of ['generate', 'capture', 'submit', 'grade']) await m.estudo.metodos.examRound(acao);
  assert.deepEqual(m.instrucoes(), ['questions', 'key', 'grade'].map((e) => instrucoesSimulado('pt-BR', /** @type {any} */ (e))));
  const [perguntas, gabarito, notas] = m.contextos();
  assert.deepEqual(JSON.parse(perguntas.text), {subject: 'Algoritmos', exam: 'Prova 1'});
  assert.deepEqual(Object.keys(JSON.parse(gabarito.text)), ['questions']);
  assert.deepEqual(notas.files, [{type: 'file', mime: 'image/png', uri: 'data:image/png;base64,Zm90bw=='}]);
});

test('os textos de erro são os do catálogo', () => {
  assert.deepEqual(TAGS_DE_ERRO, REVIEW_KIND_TAGS);
  for (const idioma of ['pt-BR', 'en']) {
    const catalogo = JSON.parse(fs.readFileSync(new URL(`../casca-real/src/locales/${idioma}.json`, import.meta.url), 'utf8'));
    for (const [chave, texto] of Object.entries(TEXTOS_PEDIDO[idioma])) assert.equal(texto, catalogo[`review.error.${chave}`]);
  }
});

test('erro técnico não chega à pessoa: vai ao registro, e a tela recebe uma frase do catálogo', async () => {
  const registros = [];
  for (const idioma of ['pt-BR', 'en']) {
    const isolado = criarPedidoIsolado(/** @type {any} */ ({
      tutorHttp: async () => { throw Error('HTTP 500 at /api/session {"code":"E_INTERNAL"}'); },
      garantirTutor: async () => {}, pasta: async () => '/iso', admitirSessao: () => '', idMensagem: () => 'm', titulo: () => 'Summa',
      texto: (chave) => TEXTOS_PEDIDO[idioma][chave], registrar: (detalhe) => registros.push(detalhe),
    }));
    const coletarTutor = (contexto, opcoes) => isolado.pedir({contexto, ...opcoes});
    const livros = criarMetodosLivros({
      invoke: async (c, a) => (/_ler$/.test(c) && a.nome === 'indice.json' ? b64(indice()) : null), nucleos, ajudantes, coletarTutor, idiomaUi: () => idioma,
    });
    const chaves = {curto: 'livros.quiz.curto', falhou: 'livros.quiz.falhou'};
    const quiz = await livros.metodos.livrosQuizAbrir(LIVRO, 2);
    const prova = await livros.metodos.livrosProvaAbrir(LIVRO, 1);
    for (const {falha} of [quiz, prova]) assert.equal(textoDaFalha(falha, chaves), t(chaves.falhou));
    assert.equal((await livros.metodos.livrosExercicio(LIVRO, '2:4', 'dica')).status, 'retry');
    const estudo = criarMetodosEstudo({
      invoke: async () => null, nucleos, ajudantes, agora: () => 0, coletarTutor, idiomaUi: () => idioma, idiomaTutor: () => idioma,
      cursoAtual: () => ({id: 'c'}), sessaoAtual: () => ({}), dadosIniciais: () => null,
    });
    await assert.rejects(estudo.metodos.reviewDraft({id: 'r', answer: 'x'}), {message: TEXTOS_PEDIDO[idioma].failed});
  }
  assert.ok(registros.length >= 8 && registros.every((r) => r.includes('HTTP 500')));
  assert.equal(textoDaFalha({tipo: 'formato'}, {curto: '', falhou: ''}), 'A pergunta não veio completa.');
});
