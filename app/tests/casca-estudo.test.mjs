// @ts-check
/* B.7: Livros (estante/leitura/exercício), tinta do leitor, Caderno/agenda,
   busca, estatísticas, notas do curso, cartões e atividades — sobre invoke
   fake em memória (a loja isolada inteira num Map), com os núcleos Bend e os
   ajudantes reais do renderer via nucleos-casca. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarMetodosLivros} from '../casca-real/livros-shim.mjs';
import {criarMetodosEstudo, sha1Hex} from '../casca-real/estudo-shim.mjs';
import {criarMetodosCartaoAtividades, sha256HexTexto} from '../casca-real/cartao-atividades-shim.mjs';
import {criarLojaAtividadesFake} from './apoio-loja-atividades-fake.mjs';
import {gravarCartaoFake} from './apoio-cartoes.mjs';

const AGORA = Date.parse('2026-12-11T12:00:00-03:00');
const b64 = (texto) => Buffer.from(texto, 'utf8').toString('base64');
const tituloDeRel = (rel) => rel.split('/').pop().replace(/\.md$/i, '');

function criarMundo() {
  const estudo = new Map();
  const loja = criarLojaAtividadesFake();
  const livros = new Map();
  const notas = new Map();
  const documentos = new Map();
  const reveladas = [];
  const invoke = async (comando, args = {}) => {
    switch (comando) {
      case 'casca_estudo_ler': return estudo.get(args.nome) ?? null;
      case 'casca_cartao_gravar': return gravarCartaoFake(estudo, args);
      case 'casca_estudo_gravar': estudo.set(args.nome, args.texto); return null;
      /* Fake nomeado da quarentena Rust: renomeia no Map com o carimbo. */
      case 'casca_estudo_quarentenar': {
        const bruto = estudo.get(args.nome);
        if (bruto == null) return null;
        const bak = args.nome.replace(/\.json$/, `.corrupt-${args.carimbo}.json`);
        estudo.set(bak, bruto);
        estudo.delete(args.nome);
        return bak;
      }
      case 'casca_livros_listar': return [...new Set([...livros.keys()].map((k) => k.split('/')[0]))];
      case 'casca_livro_ler': return livros.get(`${args.id}/${args.nome}`) ?? null;
      case 'casca_livro_gravar': livros.set(`${args.id}/${args.nome}`, args.base64); return null;
      case 'casca_livro_bak': {
        const chave = `${args.id}/${args.nome}`;
        if (!livros.has(chave)) return false;
        livros.set(`${chave}.bak`, livros.get(chave));
        livros.delete(chave);
        return true;
      }
      case 'casca_curso_notas_listar':
        return [...notas.entries()].map(([rel, nota]) => ({rel, title: tituloDeRel(rel), mtime: nota.mtime}));
      case 'casca_curso_notas_ler': {
        const nota = notas.get(args.rel);
        if (!nota) throw new Error(`NOTA_CAMINHO ${args.rel}`);
        return {
          title: tituloDeRel(args.rel), rel: args.rel, path: `/isolado/${args.rel}`,
          displayPath: args.rel, content: nota.conteudo, mtime: nota.mtime, revision: nota.rev,
        };
      }
      case 'casca_curso_notas_criar': {
        if (notas.has(args.rel)) throw new Error(`NOTA_EXISTE ${args.rel}`);
        notas.set(args.rel, {conteudo: args.conteudo, mtime: AGORA, rev: 1});
        return {
          title: tituloDeRel(args.rel), rel: args.rel, path: `/isolado/${args.rel}`,
          mtime: AGORA, revision: 1,
        };
      }
      case 'casca_curso_notas_gravar': {
        const nota = notas.get(args.rel);
        if (!nota) throw new Error(`NOTA_CAMINHO ${args.rel}`);
        if (args.revisao != null && nota.rev !== args.revisao) throw new Error('NOTA_MUDOU');
        nota.conteudo = args.conteudo;
        nota.rev++;
        return {
          title: tituloDeRel(args.rel), rel: args.rel, path: `/isolado/${args.rel}`,
          mtime: AGORA, revision: nota.rev,
        };
      }
      case 'casca_curso_revelar': reveladas.push(args.rel); return null;
      case 'casca_curso_obsidian': return false;
      case 'casca_curso_abrir_obsidian': return null;
      case 'casca_atividade_doc_gravar':
        documentos.set(`${args.id}-v${args.versao}`, args.html);
        return null;
      default:
        if (comando && comando.startsWith('casca_atividade_loja_')) return loja.invoke(comando, args);
        throw new Error(`invoke fake sem dono: ${comando} ${JSON.stringify(args)}`);
    }
  };
  return {estudo, livros, notas, documentos, reveladas, invoke};
}

const CURSO = {id: 'curso-b1', name: 'Estudo (B.1)', pastaCurso: ''};
const PLANO = {
  tasks: [{id: 't1', text: 'Ler capítulo 1', done: false, pdf: '/iso/livro.pdf', page: 1}],
  notes: '',
  exams: [{id: 'prova-1', date: '2026-12-20', name: 'Simulado B.7'}],
  examDismissedOn: '',
};

function depsEstudo(mundo) {
  return {
    invoke: mundo.invoke, nucleos, ajudantes,
    agora: () => AGORA,
    cursoAtual: () => CURSO,
    sessaoAtual: () => ({sessionId: 'sessao-teste', conversationId: 'sessao-teste'}),
    planoAtual: () => PLANO,
    salvarSimulado: async () => ({path: '/iso/simulado.pdf', name: 'simulado.pdf'}),
    coletarTutor: async (_contexto, {instrucoes: texto = ''} = {}) => {
      if (texto.includes('Generate 3 distinct exam questions')) return '{"questions":["Calcule a derivada de x^2.","Enuncie o teorema do valor intermediário."]}';
      if (texto.includes('Solve the frozen questions')) return '{"key":["2x","ver enunciado"]}';
      if (texto.includes('Compare the image of the student submission')) return '{"grade":[{"correct":true,"feedback":"certo","errorKind":"none"},{"correct":false,"feedback":"rever","errorKind":"concept"}]}';
      return '[{"question":"Q?","answer":"A"}]';
    },
    caminhosAutorizados: () => ['/iso/livro.pdf', 'livro:livro-teste'],
    livrosIds: async () => ['livro-teste'],
    dadosIniciais: () => null,

    capturarTela: async () => { throw new Error('exam.round.captureUnavailable'); },
  };
}

function depsLivros(mundo, extras = {}) {
  return {
    invoke: mundo.invoke, nucleos, ajudantes,
    coletarTutor: async (pedido) => {
      if (String(pedido?.text || '').length > 80) {
        return JSON.stringify({
          question: 'Quanto é 2+2?',
          options: [{label: '3'}, {label: '4'}],
          correctAnswer: '4',
        });
      }
      return JSON.stringify({correct: true, text: 'Correto.', hint: ''});
    },
    enviarTextoTutor: async () => 'Resposta do tutor fake.',
    pararTutor: async () => null,
    emitirTutorLivro: () => null,
    escolherPdf: async () => null,
    ...extras,
  };
}

const LIVRO_TESTE_ID = 'b'.repeat(64);

/** Índice persistido de um livro de teste (o aluno o teria importado). */
function indiceLivroDeTeste() {
  const frases = [
    'Seja f uma funcao continua no intervalo fechado [a, b].',
    'O teorema garante a existencia de um ponto c tal que f(c) = 0.',
    'Considere a serie de potencias centrada na origem.',
    'A matriz A e diagonalizavel se possui n autovetores independentes.',
    'Pela regra da cadeia, a derivada da composta e o produto das derivadas.',
    'O fluxo do campo atraves da superficie fechada e igual ao divergente integrado.',
    'Uma sequencia limitada e monotona converge.',
    'O determinante muda de sinal ao trocar duas linhas.',
    'A integral definida acumula a area sob a curva.',
    'O limite da sequencia eh o numero para o qual ela converge.',
    'Uma tabela organiza os proximos elementos um a um.',
    'A soma dos angulos internos do triangulo eh pi radianos.',
  ];
  const blocos = [];
  for (let pagina = 1; pagina <= 12; pagina++) {
    const linhas = [0, 1, 2, 3].map((i) => ({
      texto: frases[(pagina * 3 + i * 5) % frases.length],
      caixa: [56, 700 - i * 16, 480, 12],
    }));
    blocos.push({
      pagina, passo: 1, tipo: 'texto',
      texto: linhas.map((l) => l.texto).join(' '),
      caixa: [56, 652, 480, 64], linhas,
    });
    blocos.push({pagina, passo: 2, tipo: 'figura', caixa: [120, 120 + (pagina % 5) * 30, 200, 90]});
    if (pagina === 3) {
      blocos.push({
        pagina, passo: 3, tipo: 'texto',
        texto: '1.2 Seja f(x) = x^2. Qual e o valor de f(3)?',
        caixa: [56, 560, 480, 16],
        linhas: [{texto: '1.2 Seja f(x) = x^2. Qual e o valor de f(3)?', caixa: [56, 560, 480, 12]}],
        exercicio: '1.2', exercicioId: '3:3',
      });
    }
    if (pagina === 7) {
      blocos.push({
        pagina, passo: 3, tipo: 'texto',
        texto: '2.1 Uma tabela tem 3 linhas. Quantas celulas tem se cada linha tem 4 colunas?',
        caixa: [56, 560, 480, 16],
        linhas: [{texto: '2.1 Uma tabela tem 3 linhas. Quantas celulas tem se cada linha tem 4 colunas?', caixa: [56, 560, 480, 12]}],
        exercicio: '2.1', exercicioId: '7:3',
      });
    }
  }
  return {
    versao: 2,
    titulo: 'Livro de teste — funções e limites',
    paginas: 12,
    secoes: [
      {titulo: 'Capítulo 1 — Funções', pagina: 1, nivel: 1},
      {titulo: 'Limites e continuidade', pagina: 2, nivel: 2},
      {titulo: 'Derivadas', pagina: 3, nivel: 2},
      {titulo: 'Capítulo 2 — Matrizes e séries', pagina: 5, nivel: 1},
      {titulo: 'Séries de potências', pagina: 6, nivel: 2},
      {titulo: 'Capítulo 3 — Integrais', pagina: 9, nivel: 1},
      {titulo: 'Respostas dos exercícios', pagina: 12, nivel: 1},
    ],
    capitulos: 3,
    blocos,
    semTexto: [],
    paginasRespostas: [12],
    origemSumario: 'titulos',
    operacoes: [],
    respostas: {
      '3:3': {texto: '2. 9', pagina: 12},
      '7:3': {texto: '2. 12', pagina: 12},
    },
  };
}

function publicarLivroDeTeste(mundo, indice = indiceLivroDeTeste()) {
  mundo.livros.set(`${LIVRO_TESTE_ID}/livro.pdf`, b64('%PDF-livro-de-teste'));
  mundo.livros.set(`${LIVRO_TESTE_ID}/indice.json`, b64(`${JSON.stringify(indice)}\n`));
  mundo.livros.set(`${LIVRO_TESTE_ID}/capa.png`, b64('capa-de-teste'));
  return LIVRO_TESTE_ID;
}

async function livrosComLivroDeTeste(mundo, extras = {}) {
  const id = publicarLivroDeTeste(mundo);
  const livros = criarMetodosLivros(depsLivros(mundo, extras));
  const {livros: [resumo]} = await livros.metodos.livrosListar();
  return {livros, resumo, id};
}

function gravarStatsDeTeste(mundo) {
  const desloc = new Date(AGORA).getTimezoneOffset();
  const hoje = Number(nucleos.studystats.dayNumber(Math.floor(AGORA / 1000), Math.abs(desloc), desloc > 0));
  const activity = {};
  const usage = {};
  const segundos = [1800, 2700, 1200, 3600, 900, 2400];
  for (let i = 0; i < 6; i++) {
    const dia = String(hoje - i);
    activity[dia] = {'curso-b1': {seconds: segundos[i], sessions: 1 + (i % 3)}};
    usage[dia] = {'curso-b1': {
      input: 12000 + i * 3000, output: 3000 + i * 700, cache: 800,
      engine: 'opencode', model: 'fake-opencode', engines: ['opencode'], models: ['fake-opencode'],
    }};
  }
  const prompts = Array.from({length: 4}, (_, i) => ({
    id: `prompt-estudo-${i}`, day: hoje - i, courseId: 'curso-b1',
    engine: 'opencode', model: 'fake-opencode', attempt: 1,
  }));
  const store = {
    version: 1,
    activity,
    prompts,
    usage,
    meta: {
      createdAt: Math.floor((AGORA - 6 * 24 * 60 * 60 * 1000) / 1000),
      activeAt: Math.floor(AGORA / 1000),
      resetAt: 0,
      frozen: false,
      beats: {},
      timer: {running: false, idle: false, held: false, courseId: '', startedAt: 0, seconds: 0, lastSession: null},
      boot: {id: '', at: 0},
      seen: [],
      seenStable: [],
    },
  };
  mundo.estudo.set('study-stats.json', `${JSON.stringify(store, null, 1)}\n`);
  return store;
}

/* ---- SHA-256 do shim (vetor conhecido) ---- */

test('sha256HexTexto confere o vetor "abc"', () => {
  assert.equal(
    sha256HexTexto('abc'),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  );
});

/* ---- Livros ---- */

test('runtime limpo com matéria não semeia dados', async (t) => {
  await t.test('estante vazia', async () => {
    const mundo = criarMundo();
    const livros = criarMetodosLivros(depsLivros(mundo));
    assert.deepEqual((await livros.metodos.livrosListar()).livros, []);
    assert.equal(mundo.livros.size, 0);
  });
  await t.test('revisão vazia', async () => {
    const mundo = criarMundo();
    const estudo = criarMetodosEstudo(depsEstudo(mundo));
    assert.deepEqual((await estudo.metodos.studyReviewToday()).items, []);
    assert.deepEqual(await estudo.lerItensReview(CURSO.id), []);
  });
  await t.test('estatísticas zeradas', async () => {
    const mundo = criarMundo();
    const estudo = criarMetodosEstudo(depsEstudo(mundo));
    const {totals} = await estudo.metodos.studyStatsSummary({period: '7'});
    assert.deepEqual([totals.seconds, totals.sessions, totals.attempts], [0, 0, 0]);
    assert.equal(mundo.estudo.size, 0);
  });
});

test('livros: livro salvo pelo aluno entra na estante com capa e progresso', async () => {
  const mundo = criarMundo();
  publicarLivroDeTeste(mundo);
  const livros = criarMetodosLivros(depsLivros(mundo));
  const {livros: lista} = await livros.metodos.livrosListar();
  assert.equal(lista.length, 1);
  assert.equal(lista[0].paginas, 12);
  assert.match(lista[0].titulo, /Livro de teste/);
  assert.match(lista[0].capa, /^data:image\/png;base64,/);
  const livro = await livros.metodos.livrosAbrir(lista[0].id);
  assert.equal(livro.indice.titulo, lista[0].titulo);
  assert.ok(livro.indice.blocos.length >= 12);
});

/* Contrato real do leitor (`leitor.mjs` salvar): manda {pagina, passo, ...}
   e nunca `leuAte` — o ponto máximo é do host, que soma o exibido ao gravado. */
const lerLeituraJsonBruta = (mundo, id) =>
  JSON.parse(Buffer.from(mundo.livros.get(`${id}/leitura.json`), 'base64').toString('utf8'));

/** @param {any} mundo @param {string} id */
async function semearPaginaOitoPassoTres(mundo, id) {
  const indice = indiceLivroDeTeste();
  indice.blocos.push({
    pagina: 8, passo: 3, tipo: 'texto',
    texto: 'O trecho lido da pagina oito fica guardado.',
    caixa: [56, 560, 480, 16],
    linhas: [{texto: 'O trecho lido da pagina oito fica guardado.', caixa: [56, 560, 480, 12]}],
  });
  mundo.livros.set(`${id}/indice.json`, b64(`${JSON.stringify(indice)}\n`));
  return indice;
}

test('livros: leitura salva persiste entre fábricas (reabertura)', async () => {
  const mundo = criarMundo();
  publicarLivroDeTeste(mundo);
  const antes = criarMetodosLivros(depsLivros(mundo));
  const {livros: [resumo]} = await antes.metodos.livrosListar();
  await antes.metodos.livrosAbrir(resumo.id);
  await antes.metodos.livrosSalvarLeitura(resumo.id, {pagina: 3, passo: 1});
  const depois = criarMetodosLivros(depsLivros(mundo));
  const livro = await depois.metodos.livrosAbrir(resumo.id);
  assert.equal(livro.leitura?.pagina, 3);
  assert.deepEqual(livro.leitura?.leuAte, {pagina: 3, passo: 1});
});

test('livros: salvar na página 5 conserva leuAte 8/3, grava a página atual e devolve a leitura fiel', async () => {
  const mundo = criarMundo();
  const {livros, resumo} = await livrosComLivroDeTeste(mundo);
  await semearPaginaOitoPassoTres(mundo, resumo.id);
  await livros.metodos.livrosAbrir(resumo.id);
  await livros.metodos.livrosSalvarLeitura(resumo.id, {pagina: 8, passo: 3});
  assert.deepEqual(lerLeituraJsonBruta(mundo, resumo.id).leuAte, {pagina: 8, passo: 3});
  const retorno = await livros.metodos.livrosSalvarLeitura(resumo.id, {pagina: 5, passo: 1});
  assert.deepEqual(retorno, {
    pagina: 5, leuAte: {pagina: 8, passo: 3},
    inverter: false, largura: false, zoom: 1, texto: false, ativa: true,
  });
  const gravado = lerLeituraJsonBruta(mundo, resumo.id);
  assert.equal(gravado.pagina, 5);
  assert.deepEqual(gravado.leuAte, {pagina: 8, passo: 3});
  /* Fechar e reabrir: fábrica nova sobre o mesmo mundo conserva o ponto. */
  const depois = criarMetodosLivros(depsLivros(mundo));
  const reaberto = await depois.metodos.livrosAbrir(resumo.id);
  assert.equal(reaberto.leitura?.pagina, 5);
  assert.deepEqual(reaberto.leitura?.leuAte, {pagina: 8, passo: 3});
});

test('livros: dois salvamentos ao mesmo tempo não perdem o ponto mais avançado', async () => {
  const mundo = criarMundo();
  const {livros, resumo} = await livrosComLivroDeTeste(mundo);
  await semearPaginaOitoPassoTres(mundo, resumo.id);
  await livros.metodos.livrosAbrir(resumo.id);
  await Promise.all([
    livros.metodos.livrosSalvarLeitura(resumo.id, {pagina: 8, passo: 3}),
    livros.metodos.livrosSalvarLeitura(resumo.id, {pagina: 5, passo: 1}),
  ]);
  const gravado = lerLeituraJsonBruta(mundo, resumo.id);
  assert.equal(gravado.pagina, 5);
  assert.deepEqual(gravado.leuAte, {pagina: 8, passo: 3});
});

test('livros: salvar além do ponto avança; só zoom, inverter, largura ou texto não muda leuAte', async () => {
  const mundo = criarMundo();
  const {livros, resumo} = await livrosComLivroDeTeste(mundo);
  await semearPaginaOitoPassoTres(mundo, resumo.id);
  await livros.metodos.livrosAbrir(resumo.id);
  await livros.metodos.livrosSalvarLeitura(resumo.id, {pagina: 8, passo: 3});
  await livros.metodos.livrosSalvarLeitura(resumo.id, {
    pagina: 5, passo: 0, zoom: 2, inverter: true, largura: true, texto: true,
  });
  let gravado = lerLeituraJsonBruta(mundo, resumo.id);
  assert.deepEqual(gravado.leuAte, {pagina: 8, passo: 3});
  assert.deepEqual(
    [gravado.zoom, gravado.inverter, gravado.largura, gravado.texto],
    [2, true, true, true],
  );
  await livros.metodos.livrosSalvarLeitura(resumo.id, {pagina: 5, zoom: 1.25});
  gravado = lerLeituraJsonBruta(mundo, resumo.id);
  assert.deepEqual(gravado.leuAte, {pagina: 8, passo: 3});
  assert.equal(gravado.zoom, 1.25);
  await livros.metodos.livrosSalvarLeitura(resumo.id, {pagina: 9, passo: 2});
  gravado = lerLeituraJsonBruta(mundo, resumo.id);
  assert.equal(gravado.pagina, 9);
  assert.deepEqual(gravado.leuAte, {pagina: 9, passo: 2});
});

test('livros: a página branca no escuro é a única exceção guardada, e some quando a pessoa volta', async () => {
  const mundo = criarMundo();
  const {livros, resumo} = await livrosComLivroDeTeste(mundo);
  const abrir = async () => (await livros.metodos.livrosAbrir(resumo.id)).leitura;
  assert.equal('papel' in (await abrir()), false);
  await livros.metodos.livrosSalvarLeitura(resumo.id, {pagina: 2, inverter: false, papel: 'light'});
  assert.equal((await abrir()).papel, 'light');
  await livros.metodos.livrosSalvarLeitura(resumo.id, {pagina: 2, inverter: true, papel: 'qualquer'});
  assert.equal('papel' in (await abrir()), false);
  assert.equal(lerLeituraJsonBruta(mundo, resumo.id).inverter, true, 'a 1.5.3 continua lendo o campo dela');
});

test('livros: leitura.json gravado pela 1.5.3 é lido sem perda e o salvar conserva o ponto', async () => {
  const mundo = criarMundo();
  const {livros, resumo} = await livrosComLivroDeTeste(mundo);
  await semearPaginaOitoPassoTres(mundo, resumo.id);
  /* Forma fiel de `leitura.json` (leitura-host.cjs salvar): sem passo, com revisao omitida. */
  mundo.livros.set(`${resumo.id}/leitura.json`, b64(`${JSON.stringify({
    pagina: 4, leuAte: {pagina: 8, passo: 3},
    inverter: true, largura: false, zoom: 1.5, texto: false, ativa: true,
  })}\n`));
  const aberto = await livros.metodos.livrosAbrir(resumo.id);
  assert.equal(aberto.leitura?.pagina, 4);
  assert.deepEqual(aberto.leitura?.leuAte, {pagina: 8, passo: 3});
  assert.equal(aberto.leitura?.zoom, 1.5);
  await livros.metodos.livrosSalvarLeitura(resumo.id, {pagina: 5, passo: 1});
  const gravado = lerLeituraJsonBruta(mundo, resumo.id);
  assert.equal(gravado.pagina, 5);
  assert.deepEqual(gravado.leuAte, {pagina: 8, passo: 3});
});

test('livros: marca em trecho lido na página 8 continua aceita depois de salvar na página 5; futuro recusa', async () => {
  const mundo = criarMundo();
  const {livros, resumo} = await livrosComLivroDeTeste(mundo);
  await semearPaginaOitoPassoTres(mundo, resumo.id);
  await livros.metodos.livrosAbrir(resumo.id);
  await livros.metodos.livrosSalvarLeitura(resumo.id, {pagina: 8, passo: 3});
  await livros.metodos.livrosSalvarLeitura(resumo.id, {pagina: 5, passo: 1});
  const comTrecho = await livros.metodos.livrosMarcar(resumo.id, {
    tipo: 'trecho', pagina: 8, passo: 3, nota: 'trecho lido',
  });
  assert.equal(comTrecho.trechos.length, 1);
  assert.match(comTrecho.trechos[0].texto, /trecho lido da pagina oito/);
  await assert.rejects(
    livros.metodos.livrosMarcar(resumo.id, {tipo: 'trecho', pagina: 9, passo: 1}),
    /trecho além do que já foi lido/,
  );
});

test('livros: o ponto continua depois de corrigir blocos e da regeneração do índice', async () => {
  const mundo = criarMundo();
  const {livros, resumo} = await livrosComLivroDeTeste(mundo);
  const indiceBase = await semearPaginaOitoPassoTres(mundo, resumo.id);
  await livros.metodos.livrosAbrir(resumo.id);
  await livros.metodos.livrosSalvarLeitura(resumo.id, {pagina: 8, passo: 3});
  await livros.metodos.livrosAbrir(resumo.id);
  await livros.metodos.livrosCorrigirBlocos(resumo.id, [{
    pagina: 5, tipo: 'tirar', alvos: [{tipo: 'figura', caixa: [120, 120, 200, 90]}],
  }]);
  const depoisDaCorrecao = await criarMetodosLivros(depsLivros(mundo)).metodos.livrosAbrir(resumo.id);
  assert.deepEqual(depoisDaCorrecao.leitura?.leuAte, {pagina: 8, passo: 3});
  /* Regeneração: o índice em disco volta à versão antiga e a abertura refaz dos bytes. */
  const indiceNoDisco = JSON.parse(
    Buffer.from(mundo.livros.get(`${resumo.id}/indice.json`), 'base64').toString('utf8'),
  );
  indiceNoDisco.versao = 1;
  mundo.livros.set(`${resumo.id}/indice.json`, b64(`${JSON.stringify(indiceNoDisco)}\n`));
  const gerado = JSON.parse(JSON.stringify(indiceBase));
  const comIndexador = criarMetodosLivros(depsLivros(mundo, {
    indexar: async () => ({indice: gerado, capa: null}),
  }));
  const regenerado = await comIndexador.metodos.livrosAbrir(resumo.id);
  assert.deepEqual(regenerado.leitura?.leuAte, {pagina: 8, passo: 3});
  const indiceFinal = JSON.parse(
    Buffer.from(mundo.livros.get(`${resumo.id}/indice.json`), 'base64').toString('utf8'),
  );
  assert.equal(indiceFinal.versao, 2);
  assert.equal(indiceFinal.operacoes.length, 1);
});

/* O leitor real (src/livros/leitor.mjs:362) usa `salvo.indice` e
   `salvo.leitura.leuAte`; com outro formato a tela quebrava depois de gravar. */
test('livros: corrigir blocos devolve o índice corrigido e a leitura, como a 1.5.3', async () => {
  const mundo = criarMundo();
  const {livros, resumo} = await livrosComLivroDeTeste(mundo);
  await semearPaginaOitoPassoTres(mundo, resumo.id);
  await livros.metodos.livrosAbrir(resumo.id);
  await livros.metodos.livrosSalvarLeitura(resumo.id, {pagina: 8, passo: 3});
  const {indice: antes} = await livros.metodos.livrosAbrir(resumo.id);
  const figura = antes.blocos.find((b) => b.pagina === 5 && b.tipo === 'figura');
  const salvo = await livros.metodos.livrosCorrigirBlocos(resumo.id, [{
    pagina: 5, tipo: 'tirar', alvos: [{tipo: figura.tipo, caixa: figura.caixa}],
  }]);
  assert.equal(salvo.indice.blocos.some((b) => b.pagina === 5 && b.tipo === 'figura'), false);
  assert.deepEqual(salvo.leitura.leuAte, {pagina: 8, passo: 3});
  const reaberto = await livros.metodos.livrosAbrir(resumo.id);
  assert.deepEqual(reaberto.indice.blocos, salvo.indice.blocos);
  assert.deepEqual(reaberto.leitura, salvo.leitura);
});

/* Contrato fiel (leitura-host.cjs corrigir): sem `abrir` antes, a correção
   lança 'livros: livro não aberto' — mesmo com operações válidas ou id
   inexistente — e não grava o índice. */
test('livros: corrigir blocos sem abrir o livro recusa como a 1.5.3 e não grava', async () => {
  const mundo = criarMundo();
  const {livros, resumo} = await livrosComLivroDeTeste(mundo);
  await semearPaginaOitoPassoTres(mundo, resumo.id);
  const operacao = [{
    pagina: 5, tipo: 'tirar', alvos: [{tipo: 'figura', caixa: [120, 120, 200, 90]}],
  }];
  const gravado = mundo.livros.get(`${resumo.id}/indice.json`);
  await assert.rejects(
    livros.metodos.livrosCorrigirBlocos(resumo.id, operacao),
    /livros: livro não aberto/,
  );
  assert.equal(mundo.livros.get(`${resumo.id}/indice.json`), gravado);
  await assert.rejects(
    livros.metodos.livrosCorrigirBlocos('f'.repeat(64), operacao),
    /livros: livro não aberto/,
  );
  await livros.metodos.livrosAbrir(resumo.id);
  const salvo = await livros.metodos.livrosCorrigirBlocos(resumo.id, operacao);
  assert.equal(salvo.indice.blocos.some((b) => b.pagina === 5 && b.tipo === 'figura'), false);
});

/* Contrato fiel (leitura-host.cjs salvar/estado; marcas-host.mts ler →
   estado): salvar a leitura e listar/marcar marcas exigem livro aberto
   via `abrir` — sem isso lançam 'livros: livro não aberto' e não gravam,
   também para id inexistente. Depois de abrir, os três caminhos valem. */
test('livros: salvar leitura e marcas sem abrir o livro recusam como a 1.5.3 e não gravam', async () => {
  const mundo = criarMundo();
  const {livros, resumo} = await livrosComLivroDeTeste(mundo);
  await semearPaginaOitoPassoTres(mundo, resumo.id);
  const naoAberto = /livros: livro não aberto/;
  await assert.rejects(
    livros.metodos.livrosSalvarLeitura(resumo.id, {pagina: 8, passo: 3}),
    naoAberto,
  );
  assert.equal(mundo.livros.get(`${resumo.id}/leitura.json`), undefined);
  await assert.rejects(livros.metodos.livrosMarcas(resumo.id), naoAberto);
  await assert.rejects(
    livros.metodos.livrosMarcar(resumo.id, {tipo: 'pagina', pagina: 2, marcar: true}),
    naoAberto,
  );
  await assert.rejects(
    livros.metodos.livrosMarcar(resumo.id, {tipo: 'trecho', pagina: 8, passo: 3}),
    naoAberto,
  );
  assert.equal(mundo.livros.get(`${resumo.id}/marcas.json`), undefined);
  const inexistente = 'f'.repeat(64);
  await assert.rejects(
    livros.metodos.livrosSalvarLeitura(inexistente, {pagina: 8, passo: 3}),
    naoAberto,
  );
  await assert.rejects(livros.metodos.livrosMarcas(inexistente), naoAberto);
  await livros.metodos.livrosAbrir(resumo.id);
  const salvo = await livros.metodos.livrosSalvarLeitura(resumo.id, {pagina: 8, passo: 3});
  assert.deepEqual(salvo.leuAte, {pagina: 8, passo: 3});
  const comPagina = await livros.metodos.livrosMarcar(resumo.id, {tipo: 'pagina', pagina: 2, marcar: true});
  assert.deepEqual(comPagina.paginas, [{pagina: 2}]);
});

test('livros: correção inválida ou sem efeito é recusada por inteiro e não grava nada', async () => {
  const mundo = criarMundo();
  const {livros, resumo} = await livrosComLivroDeTeste(mundo);
  const caixaAusente = [1, 2, 3, 4];
  const boa = {pagina: 5, tipo: 'tirar', alvos: [{tipo: 'figura', caixa: [120, 120, 200, 90]}]};
  await livros.metodos.livrosAbrir(resumo.id);
  const gravado = mundo.livros.get(`${resumo.id}/indice.json`);
  for (const [operacoes, erro] of [
    [[], /correção inválida/],
    [null, /correção inválida/],
    [[{...boa, pagina: 9999}], /correção inválida/],
    [[boa, {...boa, tipo: 'girar'}], /correção inválida/],
    [[boa, {...boa, pagina: 4}], /correção inválida/],
    [[{...boa, alvos: [{tipo: 'figura', caixa: caixaAusente}]}], /bloco não encontrado/],
  ]) {
    await assert.rejects(livros.metodos.livrosCorrigirBlocos(resumo.id, operacoes), erro);
  }
  assert.equal(mundo.livros.get(`${resumo.id}/indice.json`), gravado);
});

test('livros: salvar a leitura durante a correção não volta o ponto lido', async () => {
  const mundo = criarMundo();
  const {livros, resumo} = await livrosComLivroDeTeste(mundo);
  await semearPaginaOitoPassoTres(mundo, resumo.id);
  await livros.metodos.livrosAbrir(resumo.id);
  await Promise.all([
    livros.metodos.livrosSalvarLeitura(resumo.id, {pagina: 8, passo: 3}),
    livros.metodos.livrosCorrigirBlocos(resumo.id, [{
      pagina: 5, tipo: 'tirar', alvos: [{tipo: 'figura', caixa: [120, 120, 200, 90]}],
    }]),
    livros.metodos.livrosSalvarLeitura(resumo.id, {pagina: 5, passo: 1}),
  ]);
  const {leitura} = await livros.metodos.livrosAbrir(resumo.id);
  assert.equal(leitura.pagina, 5);
  assert.deepEqual(leitura.leuAte, {pagina: 8, passo: 3});
});

test('livros: marcas do leitor {paginas, trechos} — pagina, trecho lido, remover; trecho futuro recusa', async () => {
  const mundo = criarMundo();
  const {livros, resumo} = await livrosComLivroDeTeste(mundo);
  const {id} = resumo;
  await livros.metodos.livrosAbrir(id);
  await livros.metodos.livrosSalvarLeitura(id, {pagina: 2, passo: 2});
  const vazias = await livros.metodos.livrosMarcas(id);
  assert.deepEqual(vazias, {paginas: [], trechos: []});
  const comPagina = await livros.metodos.livrosMarcar(id, {tipo: 'pagina', pagina: 2, marcar: true});
  assert.deepEqual(comPagina.paginas, [{pagina: 2}]);
  // Trecho além do que já foi lido (leuAte) é recusado pelo nome (porta do host #346).
  await assert.rejects(
    livros.metodos.livrosMarcar(id, {tipo: 'trecho', pagina: 6, passo: 1}),
    /trecho além do que já foi lido/,
  );
  // Trecho já lido: o texto vem do índice, nunca do cliente.
  const comTrecho = await livros.metodos.livrosMarcar(id, {tipo: 'trecho', pagina: 1, passo: 1, nota: 'confira'});
  assert.equal(comTrecho.trechos.length, 1);
  assert.match(comTrecho.trechos[0].id, /^[a-f0-9-]{36}$/);
  assert.ok(comTrecho.trechos[0].texto.length > 0);
  assert.equal(comTrecho.trechos[0].nota, 'confira');
  const semPagina = await livros.metodos.livrosMarcar(id, {tipo: 'pagina', pagina: 2, marcar: false});
  assert.deepEqual(semPagina.paginas, []);
  const semTrecho = await livros.metodos.livrosMarcar(id, {tipo: 'remover', id: comTrecho.trechos[0].id});
  assert.deepEqual(semTrecho.trechos, []);
  await assert.rejects(livros.metodos.livrosMarcar(id, {tipo: 'outro'}), /marca inválida/);
});

test('livros: exercício abre cartão; quiz da seção usa o tutor fake', async () => {
  const mundo = criarMundo();
  const {livros, resumo} = await livrosComLivroDeTeste(mundo);
  const aberto = await livros.metodos.livrosExercicio(resumo.id, '3:3', 'abrir');
  assert.ok(aberto.card);
  const quiz = await livros.metodos.livrosQuizAbrir(resumo.id, 1);
  assert.equal(quiz.question, 'Quanto é 2+2?');
});

/* ---- Tinta do leitor (anotações) ---- */

test('tinta: anotar, persistir isolado e reabrir com a anotação; desfazer volta', async () => {
  const mundo = criarMundo();
  const estudo = criarMetodosEstudo(depsEstudo(mundo));
  const item = {
    ref: {name: 'livro.pdf', page: 2, path: '/iso/livro.pdf'},
    quote: 'f contínua em [a, b]',
    note: 'rever o teorema',
    kind: 'note',
  };
  const salvo = await estudo.metodos.studyNotesSave({mode: 'add', item});
  assert.equal(salvo.items.length, 1);
  assert.equal(salvo.items[0].quote, 'f contínua em [a, b]');
  /* Fábrica nova sobre o mesmo mundo: a tinta sobrevive à reabertura. */
  const reaberto = criarMetodosEstudo(depsEstudo(mundo));
  const lido = await reaberto.metodos.studyNotesRead();
  assert.ok(lido.items.some((n) => n.quote === 'f contínua em [a, b]'));
  const removido = await reaberto.metodos.studyNotesSave({
    mode: 'remove', key: {id: salvo.items[0].id},
  });
  assert.ok(removido.undoToken);
  /* O aviso da tela manda `{token}`. */
  const desfeito = await reaberto.metodos.studyNotesUndo({token: removido.undoToken});
  assert.equal(desfeito.ok, true);
  assert.ok(desfeito.items.some((n) => n.quote === 'f contínua em [a, b]'));
});

test('tinta: caminho fora da lista autorizada é recusado com o valor recebido', async () => {
  const mundo = criarMundo();
  const estudo = criarMetodosEstudo(depsEstudo(mundo));
  await assert.rejects(
    estudo.metodos.studyNotesSave({
      mode: 'add',
      item: {ref: {name: 'x.pdf', page: 1, path: '/fora/do/cofre.pdf'}, quote: 'q', note: 'n', kind: 'note'},
    }),
    /não está na biblioteca autorizada/,
  );
});

/* ---- Caderno de revisão e agenda ---- */

test('tinta: salvar sem painel (ref.path vazio) salva com a ref vazia, como na 1.5.3, mesmo com autorizados', async () => {
  /* Achado 4/P1 do editor: a fiel salva a ref como veio (`isAuthorizedRef`
     true para alvo vazio); o porte injetava o primeiro autorizado. */
  const mundo = criarMundo();
  const estudo = criarMetodosEstudo(depsEstudo(mundo));
  const salvo = await estudo.metodos.studyNotesSave({
    mode: 'add',
    item: {ref: {name: '', page: 1, path: ''}, quote: '', note: 'Nota sem painel aberto.', kind: 'note'},
  });
  assert.equal(salvo.items.length, 1);
  assert.equal(salvo.items[0].ref.path, '');
  assert.equal(salvo.items[0].ref.name, '');
  const relido = await estudo.metodos.studyNotesRead({});
  assert.deepEqual(relido.items.map((i) => i.note), ['Nota sem painel aberto.']);
});

test('tinta: sem material autorizado, salvar sem caminho salva com ref vazia, como na 1.5.3', async () => {
  /* Correção da fatia seleção/tinta (B.11): a fiel salva — isAuthorizedRef
     devolve true para alvo vazio (annotations.cjs) e saveNote persiste a
     nota sem material; verificado chamando o saveNote fiel isolado. O teste
     anterior exigia a recusa annotUnauthorized do porte antigo. */
  const mundo = criarMundo();
  const deps = {...depsEstudo(mundo), caminhosAutorizados: () => []};
  const estudo = criarMetodosEstudo(deps);
  const salvo = await estudo.metodos.studyNotesSave({
    mode: 'add',
    item: {ref: {name: '', page: 1, path: ''}, quote: '', note: 'Sem material.', kind: 'note'},
  });
  assert.equal(salvo.items.length, 1);
  assert.equal(salvo.items[0].ref.path, '');
});

test('revisão: item salvo entra na fila, graduar agenda a próxima data', async () => {
  /* O shim não semeia Caderno (a fiel nasce vazio): o item da fila é o que
     o aluno salvou (`reviewSave`), não mais um sintético da costura. */
  const mundo = criarMundo();
  const estudo = criarMetodosEstudo(depsEstudo(mundo));
  await estudo.metodos.reviewSave({
    courseId: 'curso-b1', mode: 'add',
    item: {
      question: 'Qual é a derivada de x^2?', attempt: '2x', solution: '2x', difficulty: '',
      ref: {name: 'livro.pdf', page: 3, path: '/iso/livro.pdf'},
    },
  });
  const hoje = await estudo.metodos.studyReviewToday();
  assert.ok(hoje.items.length >= 1);
  const primeiro = hoje.items[0];
  assert.equal(typeof primeiro.nextLabel, 'string');
  const graduado = await estudo.metodos.studyReviewGrade({id: primeiro.id, result: 'bom'});
  assert.equal(graduado.item.lastResult, 'bom');
  assert.equal(typeof graduado.explain, 'string');
  assert.ok(graduado.item.reps >= 1);
  assert.ok(graduado.nextDue > primeiro.due);
});

test('revisão: corrigir o enunciado leva a data e o histórico do cartão', async () => {
  const estudo = criarMetodosEstudo(depsEstudo(criarMundo()));
  const item = {question: 'Derive x^2', attempt: '2x', difficulty: '', ref: {name: 'livro.pdf', page: 3, path: '/iso/livro.pdf'}};
  await estudo.metodos.reviewSave({courseId: 'curso-b1', mode: 'add', item});
  const [antes] = (await estudo.metodos.studyReviewToday()).items;
  const {nextDue} = await estudo.metodos.studyReviewGrade({id: antes.id, result: 'bom'});
  await estudo.metodos.reviewSave({courseId: 'curso-b1', mode: 'edit', key: item, item: {...item, question: 'Derive x^2 e simplifique'}});
  const ativos = (await estudo.metodos.studyReviewToday()).all.filter((/** @type {any} */ one) => one.active);
  assert.deepEqual(ativos.map((/** @type {any} */ one) => [one.question, one.due, one.history.length]), [['Derive x^2 e simplifique', nextDue, 1]]);
});

test('revisão: salvar item novo e remover com desfazer', async () => {
  const mundo = criarMundo();
  const estudo = criarMetodosEstudo(depsEstudo(mundo));
  const itens = await estudo.metodos.reviewSave({
    courseId: 'curso-b1', mode: 'add',
    item: {
      question: 'Derivada de x^2?', attempt: '2x', solution: '2x', difficulty: '',
      ref: {name: 'livro.pdf', page: 3, path: '/iso/livro.pdf'},
    },
  });
  assert.ok(Array.isArray(itens) || itens.items);
  const lista = Array.isArray(itens) ? itens : itens.items;
  assert.ok(lista.some((n) => n.question === 'Derivada de x^2?'));
  const removido = await estudo.metodos.reviewRemove({key: lista[lista.length - 1]});
  assert.ok(removido.undoToken || removido.ok !== false);
  if (removido.undoToken) {
    const desfeito = await estudo.metodos.reviewUndoRemoved(removido.undoToken);
    assert.ok(desfeito.items?.length >= 1 || desfeito.ok === true);
  }
  /* Contrato fiel do renderer (R12): reviewSave remove responde
     {items, undoToken, undoExpiresAt} e desk.reviewUndo({token, courseId})
     restaura uma vez só — sem isto o aviso de Desfazer nunca aparece. */
  const removidoSave = await estudo.metodos.reviewSave({
    courseId: 'curso-b1', mode: 'remove', key: lista[lista.length - 1],
  });
  assert.equal(typeof removidoSave.undoToken, 'string');
  assert.ok(removidoSave.undoExpiresAt > Date.now());
  assert.ok(!removidoSave.items.some((n) => n.question === 'Derivada de x^2?'));
  const desfeitoFiel = await estudo.metodos.reviewUndo({token: removidoSave.undoToken, courseId: 'curso-b1'});
  assert.equal(desfeitoFiel.ok, true);
  assert.ok(desfeitoFiel.items.some((n) => n.question === 'Derivada de x^2?'));
  const deNovo = await estudo.metodos.reviewUndo({token: removidoSave.undoToken, courseId: 'curso-b1'});
  assert.equal(deNovo.ok, false);
});

/* ---- Estatísticas ---- */

test('estatísticas: resumo lê o estudo salvo pelo aluno com série de 7 dias, totais e cursos', async () => {
  const mundo = criarMundo();
  gravarStatsDeTeste(mundo);
  const estudo = criarMetodosEstudo(depsEstudo(mundo));
  const resumo = await estudo.metodos.studyStatsSummary({period: '7'});
  assert.equal(resumo.series.length, 7);
  assert.ok(resumo.totals.seconds > 0);
  assert.ok(resumo.courses.some((c) => c.courseId === 'curso-b1'));
  assert.equal(typeof resumo.labels.active, 'string');
  /* Segunda leitura é estável (a leitura não altera a loja). */
  const deNovo = await estudo.metodos.studyStatsSummary({period: '7'});
  assert.equal(deNovo.totals.seconds, resumo.totals.seconds);
  /* Loja na forma da fiel: 4 perguntas com captura (`attempt: 1`)
     contam no total, sem exercício nomeado a seção fica vazia. */
  assert.equal(resumo.totals.attempts, 4);
  assert.deepEqual(resumo.attempts, []);
});

test('estatísticas: tentativas contam só attempt 1, agrupadas pelo exercício (≥2)', async () => {
  const mundo = criarMundo();
  gravarStatsDeTeste(mundo);
  const estudo = criarMetodosEstudo(depsEstudo(mundo));
  const bruto = JSON.parse(mundo.estudo.get('study-stats.json'));
  const dia = bruto.prompts[0].day;
  const base = {day: dia, courseId: 'curso-b1', engine: 'opencode', model: 'fake-opencode'};
  bruto.prompts = [
    {...base, id: 't1', attempt: 1, exercise: 'Lista 1 · Q5'},
    {...base, id: 't2', attempt: true, exercise: '  Lista 1 · Q5  '},
    {...base, id: 't3', attempt: 1, exercise: 'Lista 2 · Q1'},
    /* Forma de revisão (resposta do aluno): não é tentativa do Conferir. */
    {...base, id: 't4', attempt: '2x', question: 'Derivada de x^2?', correct: true},
  ];
  mundo.estudo.set('study-stats.json', JSON.stringify(bruto));
  const resumo = await estudo.metodos.studyStatsSummary({period: '7'});
  assert.equal(resumo.totals.attempts, 3);
  assert.deepEqual(resumo.attempts, [{courseId: 'curso-b1', exercise: 'Lista 1 · Q5', attempts: 2}]);
  assert.equal(resumo.courses.find((c) => c.courseId === 'curso-b1').attempts, 3);
});

/* Fatia pacote-estudo: o teto de prompts da fiel é 20000
   (`statistics.cjs:51`) — 6000 prompts gravados contam todos. */
test('estatísticas: arquivo com 6000 prompts conta todos (teto 20000 da fiel)', async () => {
  const mundo = criarMundo();
  gravarStatsDeTeste(mundo);
  const estudo = criarMetodosEstudo(depsEstudo(mundo));
  const bruto = JSON.parse(mundo.estudo.get('study-stats.json'));
  const dia = bruto.prompts[0].day;
  bruto.prompts = Array.from({length: 6000}, (_, i) => ({
    id: `p${i}`, day: dia, courseId: 'curso-b1', engine: 'opencode', model: 'fake-opencode',
  }));
  mundo.estudo.set('study-stats.json', JSON.stringify(bruto));
  const resumo = await estudo.metodos.studyStatsSummary({period: '7'});
  assert.equal(resumo.totals.prompts, 6000);
});

/* Fatia pacote-estudo: com 6000 gravados, registrar pergunta nova não pode
   apagar os mais antigos (o `slice(-MAX_PROMPTS)` fiel usa 20000). */
test('estatísticas: prompt novo com 6000 gravados preserva os antigos e entra', async () => {
  const mundo = criarMundo();
  gravarStatsDeTeste(mundo);
  const estudo = criarMetodosEstudo(depsEstudo(mundo));
  const bruto = JSON.parse(mundo.estudo.get('study-stats.json'));
  const dia = bruto.prompts[0].day;
  bruto.prompts = Array.from({length: 6000}, (_, i) => ({
    id: `p${i}`, day: dia, courseId: 'curso-b1', engine: 'opencode', model: 'fake-opencode',
  }));
  mundo.estudo.set('study-stats.json', JSON.stringify(bruto));
  await estudo.registrarPromptAceito({id: 'nova-pergunta', courseId: 'curso-b1', engine: 'opencode', model: 'fake-opencode'});
  const gravado = JSON.parse(mundo.estudo.get('study-stats.json'));
  assert.equal(gravado.prompts.length, 6001);
  assert.equal(gravado.prompts[0].id, 'p0');
  assert.equal(gravado.prompts.at(-1).id, 'nova-pergunta');
});

/* Fatia pacote-estudo: arquivo acima do teto — a leitura fiel guarda os
   PRIMEIROS 20000 da ordem do array (`break` em `readStore`), como o porte. */
test('estatísticas: leitura acima de 20000 guarda os primeiros 20000 do arquivo', async () => {
  const mundo = criarMundo();
  gravarStatsDeTeste(mundo);
  const estudo = criarMetodosEstudo(depsEstudo(mundo));
  const bruto = JSON.parse(mundo.estudo.get('study-stats.json'));
  const dia = bruto.prompts[0].day;
  bruto.prompts = Array.from({length: 20001}, (_, i) => ({
    id: `p${i}`, day: dia, courseId: 'curso-b1', engine: 'opencode', model: 'fake-opencode',
  }));
  mundo.estudo.set('study-stats.json', JSON.stringify(bruto));
  await estudo.metodos.studyStatsEvent({kind: 'activity'}); // regrava a loja normalizada
  const gravado = JSON.parse(mundo.estudo.get('study-stats.json'));
  assert.equal(gravado.prompts.length, 20000);
  assert.equal(gravado.prompts[0].id, 'p0');
  assert.equal(gravado.prompts.at(-1).id, 'p19999');
});

/* Fatia pacote-estudo: balde de uso no formato da fiel
   (`{input:{available,count},...}`, `normalizeCount` em statistics.cjs)
   não pode zerar as contagens legadas/migradas. */
test('estatísticas: contagens de uso no formato {available,count} da fiel somam', async () => {
  const mundo = criarMundo();
  gravarStatsDeTeste(mundo);
  const estudo = criarMetodosEstudo(depsEstudo(mundo));
  const bruto = JSON.parse(mundo.estudo.get('study-stats.json'));
  const dia = bruto.prompts[0].day;
  bruto.usage = {[dia]: {'curso-b1': {
    input: {available: true, count: 10},
    output: {available: true, count: 4},
    cache: {available: false, count: 0},
    engine: 'pi', model: 'modelo-m', engines: ['pi'], models: ['modelo-m'],
  }}};
  mundo.estudo.set('study-stats.json', JSON.stringify(bruto));
  const resumo = await estudo.metodos.studyStatsSummary({period: '7'});
  assert.deepEqual(resumo.usage, {
    input: {available: true, count: 10}, output: {available: true, count: 4}, cache: {available: false, count: 0},
  });
  assert.notEqual(resumo.labels.cache, '0', 'contador que o programa não informou não vira zero');
  assert.deepEqual(resumo.engines, ['pi']);
  assert.deepEqual(resumo.models, ['modelo-m']);
});

/* Fatia estudo-gaps: tetos de dedupe da fiel (`statistics.cjs:49-50`):
   `seen` 4000 e `seenStable` 8000, cortando os mais antigos na leitura. */
test('estatísticas: leitura corta seen em 4000 e seenStable em 8000 (últimos)', async () => {
  const mundo = criarMundo();
  gravarStatsDeTeste(mundo);
  const estudo = criarMetodosEstudo(depsEstudo(mundo));
  const bruto = JSON.parse(mundo.estudo.get('study-stats.json'));
  const marca = (i) => i.toString(16).padStart(16, '0');
  bruto.meta.seen = Array.from({length: 4500}, (_, i) => `v${i}`);
  bruto.meta.seenStable = Array.from({length: 8500}, (_, i) => marca(i));
  mundo.estudo.set('study-stats.json', JSON.stringify(bruto));
  await estudo.metodos.studyStatsControl({action: 'pause'}); // regrava a loja normalizada sem acrescentar seen (control fiel)
  const gravado = JSON.parse(mundo.estudo.get('study-stats.json'));
  assert.equal(gravado.meta.seen.length, 4000);
  assert.equal(gravado.meta.seen[0], 'v500');
  assert.equal(gravado.meta.seen.at(-1), 'v4499');
  assert.equal(gravado.meta.seenStable.length, 8000);
  assert.equal(gravado.meta.seenStable[0], marca(500));
  assert.equal(gravado.meta.seenStable.at(-1), marca(8499));
});

/* Fatia estudo-gaps: a gravação de prompt aceito corta `seenStable` nos
   últimos 8000 (`addStableSeen` fiel, `statistics.cjs:284-285`). */
test('estatísticas: prompt novo com 8000 seenStable mantém 8000 e entra no fim', async () => {
  const mundo = criarMundo();
  gravarStatsDeTeste(mundo);
  const estudo = criarMetodosEstudo(depsEstudo(mundo));
  const bruto = JSON.parse(mundo.estudo.get('study-stats.json'));
  const marca = (i) => i.toString(16).padStart(16, '0');
  bruto.meta.seenStable = Array.from({length: 8000}, (_, i) => marca(i));
  mundo.estudo.set('study-stats.json', JSON.stringify(bruto));
  await estudo.registrarPromptAceito({id: 'nova-pergunta', courseId: 'curso-b1', engine: 'opencode', model: 'fake-opencode'});
  const gravado = JSON.parse(mundo.estudo.get('study-stats.json'));
  assert.equal(gravado.meta.seenStable.length, 8000);
  assert.equal(gravado.meta.seenStable[0], marca(1));
  assert.equal(gravado.meta.seenStable.at(-1), sha1Hex('nova-pergunta').slice(0, 16));
});

/* Fatia estudo-gaps: o reset da fiel preserva o dedupe cortado nos tetos
   (`statistics.cjs:773-774`) em vez de apagá-lo junto com as estatísticas. */
test('estatísticas: reset preserva seen/seenStable nos tetos da fiel', async () => {
  const mundo = criarMundo();
  const estudo = criarMetodosEstudo(depsEstudo(mundo));
  const marca = (i) => i.toString(16).padStart(16, '0');
  mundo.estudo.set('study-stats.json', JSON.stringify({
    activity: {}, prompts: [{id: 'p0', day: 1, courseId: 'curso-b1'}], usage: {},
    meta: {
      createdAt: 123456789,
      seen: Array.from({length: 4500}, (_, i) => `v${i}`),
      seenStable: Array.from({length: 8500}, (_, i) => marca(i)),
    },
  }));
  await estudo.metodos.studyStatsReset();
  const gravado = JSON.parse(mundo.estudo.get('study-stats.json'));
  assert.equal(gravado.meta.seen.length, 4000);
  assert.equal(gravado.meta.seen[0], 'v500');
  assert.equal(gravado.meta.seenStable.length, 8000);
  assert.equal(gravado.meta.seenStable[0], marca(500));
  assert.equal(gravado.meta.createdAt, 123456789);
  assert.ok(gravado.meta.resetAt > 0);
});

/* Fatia estudo-gaps: rótulos `engines`/`models` da fiel cortam em 8
   (`MAX_LABELS`, `statistics.cjs:55,134`) na leitura do arquivo migrado. */
test('estatísticas: engines/models do arquivo cortam em 8 na leitura', async () => {
  const mundo = criarMundo();
  gravarStatsDeTeste(mundo);
  const estudo = criarMetodosEstudo(depsEstudo(mundo));
  const bruto = JSON.parse(mundo.estudo.get('study-stats.json'));
  const dia = bruto.prompts[0].day;
  bruto.usage = {[dia]: {'curso-b1': {
    input: 10, output: 4, cache: 0, engine: 'e0', model: 'm0',
    engines: Array.from({length: 12}, (_, i) => `e${i}`),
    models: Array.from({length: 12}, (_, i) => `m${i}`),
  }}};
  mundo.estudo.set('study-stats.json', JSON.stringify(bruto));
  await estudo.metodos.studyStatsEvent({kind: 'activity'}); // regrava a loja normalizada
  const gravado = JSON.parse(mundo.estudo.get('study-stats.json'));
  const balde = gravado.usage[dia]['curso-b1'];
  assert.deepEqual(balde.engines, ['e0', 'e1', 'e2', 'e3', 'e4', 'e5', 'e6', 'e7']);
  assert.deepEqual(balde.models, ['m0', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7']);
});

/* Fatia estudo-gaps: poda de escrita da fiel (`writeStore`,
   `statistics.cjs:241-255`): JSON > 4 MiB -> prompts nos últimos 10000;
   se o compacto ainda passa, seen/seenStable nas metades (2000/4000). */
test('estatísticas: escrita >4MiB poda prompts para os últimos 10000', async () => {
  const mundo = criarMundo();
  gravarStatsDeTeste(mundo);
  const estudo = criarMetodosEstudo(depsEstudo(mundo));
  const bruto = JSON.parse(mundo.estudo.get('study-stats.json'));
  const dia = bruto.prompts[0].day;
  const marca = (i) => i.toString(16).padStart(16, '0');
  /* `question` não é campo de prompt na fiel (`cleanAttempt` só guarda
     attempt/exercise); o volume vem de campos preservados (engine). */
  bruto.prompts = Array.from({length: 20000}, (_, i) => ({
    id: `p${i}`, day: dia, courseId: 'curso-b1', engine: 'e'.repeat(200), model: 'fake-opencode',
  }));
  bruto.meta.seen = Array.from({length: 3000}, (_, i) => `v${i}`);
  bruto.meta.seenStable = Array.from({length: 5000}, (_, i) => marca(i));
  mundo.estudo.set('study-stats.json', JSON.stringify(bruto));
  await estudo.registrarPromptAceito({id: 'nova-pergunta', courseId: 'curso-b1', engine: 'opencode', model: 'fake-opencode'});
  const gravado = JSON.parse(mundo.estudo.get('study-stats.json'));
  assert.equal(gravado.prompts.length, 10000);
  assert.equal(gravado.prompts[0].id, 'p10001');
  assert.equal(gravado.prompts.at(-1).id, 'nova-pergunta');
  /* Depois da poda de prompts o compacto cabe: dedupe fica intocado. */
  assert.equal(gravado.meta.seen.length, 3000);
  assert.equal(gravado.meta.seenStable.length, 5001);
});

test('estatísticas: escrita ainda >4MiB após prompts corta seen/seenStable ao meio', async () => {
  const mundo = criarMundo();
  gravarStatsDeTeste(mundo);
  const estudo = criarMetodosEstudo(depsEstudo(mundo));
  const bruto = JSON.parse(mundo.estudo.get('study-stats.json'));
  const dia = bruto.prompts[0].day;
  const marca = (i) => i.toString(16).padStart(16, '0');
  bruto.prompts = Array.from({length: 20000}, (_, i) => ({
    id: `p${i}`, day: dia, courseId: 'curso-b1', engine: 'e'.repeat(200), model: 'm'.repeat(200),
  }));
  bruto.meta.seen = Array.from({length: 4000}, (_, i) => `v${i}`);
  bruto.meta.seenStable = Array.from({length: 8000}, (_, i) => marca(i));
  mundo.estudo.set('study-stats.json', JSON.stringify(bruto));
  await estudo.registrarPromptAceito({id: 'nova-pergunta', courseId: 'curso-b1', engine: 'opencode', model: 'fake-opencode'});
  const gravado = JSON.parse(mundo.estudo.get('study-stats.json'));
  assert.equal(gravado.prompts.length, 10000);
  assert.equal(gravado.meta.seen.length, 2000);
  assert.equal(gravado.meta.seen[0], 'v2000');
  /* 8000 + marca do prompt novo cortam em 8000 (sai o 1º), depois na metade. */
  assert.equal(gravado.meta.seenStable.length, 4000);
  assert.equal(gravado.meta.seenStable[0], marca(4001));
});

test('revisão: seis Errei com um tipo dominante viram o padrão da matéria; empate ou poucos, não', async () => {
  const estudo = criarMetodosEstudo(depsEstudo(criarMundo()));
  const errar = async (/** @type {number} */ n, /** @type {string} */ kind) => {
    await estudo.metodos.reviewSave({courseId: 'curso-b1', mode: 'add', item: {question: `Questão ${n}`, attempt: '', solution: '', difficulty: '', ref: {name: 'livro.pdf', page: n, path: '/iso/livro.pdf'}}});
    const item = (await estudo.metodos.studyReviewToday()).all.find((/** @type {any} */ one) => one.question === `Questão ${n}`);
    const nota = await estudo.metodos.studyReviewGrade({id: item.id, result: 'errei'});
    await estudo.metodos.studyReviewKind({id: item.id, at: nota.item.history[0].at, kind});
  };
  for (const [n, kind] of /** @type {[number, string][]} */ ([[1, 'concept'], [2, 'concept'], [3, 'concept'], [4, 'reading'], [5, 'reading']])) await errar(n, kind);
  assert.equal((await estudo.metodos.studyReviewToday()).errorPattern, null);
  await errar(6, 'reading');
  assert.equal((await estudo.metodos.studyReviewToday()).errorPattern, null, 'empate');
  await errar(7, 'concept');
  const {errorPattern: padrao} = await estudo.metodos.studyReviewToday();
  assert.deepEqual([padrao.kind, padrao.count, padrao.total], ['concept', 4, 7]);
  assert.match(padrao.text, /review\.pattern/);
});

test('estatísticas: batimento liga o cronômetro do curso; pausa do usuário segura (held)', async () => {
  const mundo = criarMundo();
  const estudo = criarMetodosEstudo(depsEstudo(mundo));
  await estudo.metodos.studyStatsSummary({period: '7'});
  await estudo.metodos.studyStatsEvent({kind: 'activity'});
  let resumo = await estudo.metodos.studyStatsSummary({period: '7'});
  assert.equal(resumo.timer.running, true);
  assert.equal(resumo.timer.courseId, 'curso-b1');
  assert.equal(typeof resumo.timer.label, 'string');
  await estudo.metodos.studyStatsControl({action: 'pause'});
  await estudo.metodos.studyStatsEvent({kind: 'activity'});
  resumo = await estudo.metodos.studyStatsSummary({period: '7'});
  assert.equal(resumo.timer.running, false);
  assert.equal(resumo.timer.held, true);
  await estudo.metodos.studyStatsControl({action: 'resume'});
  resumo = await estudo.metodos.studyStatsSummary({period: '7'});
  assert.equal(resumo.timer.running, true);
  assert.equal(resumo.timer.held, false);
});

/* ---- Busca ---- */

test('busca não indexa o texto do livro semeado (md: ausente como na 1.5.3)', async () => {
  const mundo = criarMundo();
  const estudo = criarMetodosEstudo(depsEstudo(mundo));
  await estudo.metodos.studyReviewToday();
  /* 1.5.3: `search-sources.cjs:384-469` (`gather`) só junta conversas, lateral,
     Caderno, anotações, Livre, materiais e PDFs; `KNOWN_SOURCES`
     (`search-text.cjs:37`) não inclui o livro semeado. */
  const resultado = await estudo.metodos.studySearch({query: 'funções contínuas', limit: 10});
  assert.equal(resultado.hits.filter((/** @type {any} */ h) => h.id.startsWith('md:') || h.id.startsWith('nc:')).length, 0, 'livro fora da busca');
  assert.equal(resultado.hits.length, 0, 'consulta só do livro não devolve resultados');
});

/* ---- Notas do curso ---- */

test('nota nova do Caderno: nasce pelo funil da nota do cartão, com o título, e só na matéria aberta', async () => {
  const mundo = criarMundo();
  /** @type {any[]} */ const pedidos = [];
  const estudo = criarMetodosEstudo({...depsEstudo(mundo), gravarNotaCurso: async (/** @type {string} */ titulo, /** @type {string} */ conteudo) => {
    pedidos.push([titulo, conteudo]);
    return {rel: 'Notas/Regra da cadeia-2.md', title: 'Regra da cadeia-2', path: '/x'};
  }});
  assert.deepEqual(await estudo.metodos.courseNotesCreate({courseId: CURSO.id, title: 'Regra da cadeia'}), {rel: 'Notas/Regra da cadeia-2.md', title: 'Regra da cadeia-2'});
  assert.deepEqual(pedidos, [['Regra da cadeia', '# Regra da cadeia\n\n']]);
  await assert.rejects(estudo.metodos.courseNotesCreate({courseId: 'outra', title: 'X'}), /note\.error\.badPath/);
});

test('notas do curso: virgem lista vazio; criada à mão, ler, gravar com revisão e conflito nomeado', async () => {
  /* Achado 3/P1 do editor: sem a costura de prova, o Caderno virgem é
     vazio como na fiel — a lista só ganha a nota criada de verdade. */
  const mundo = criarMundo();
  const estudo = criarMetodosEstudo(depsEstudo(mundo));
  assert.deepEqual(await estudo.metodos.courseNotesList(CURSO.id), []);
  await mundo.invoke('casca_curso_notas_criar', {courseId: CURSO.id, rel: 'Notas/Aula 1.md', conteudo: '# Aula 1\n\nFunções contínuas.\n'});
  const lista = await estudo.metodos.courseNotesList(CURSO.id);
  assert.ok(lista.length >= 1);
  const primeira = await estudo.metodos.courseNotesRead({courseId: CURSO.id, rel: lista[0].rel});
  assert.match(primeira.content, /./);
  const gravada = await estudo.metodos.courseNotesWrite({
    courseId: CURSO.id, rel: primeira.rel, content: `${primeira.content}\nNota nova B.7.\n`,
    mtime: primeira.mtime, revision: primeira.revision,
  });
  assert.ok(gravada.revision > primeira.revision);
  await assert.rejects(
    estudo.metodos.courseNotesWrite({courseId: CURSO.id, rel: primeira.rel, content: 'velha', mtime: primeira.mtime, revision: primeira.revision}),
    /note\.error\.changed/,
  );
  const revelado = await estudo.metodos.courseNotesReveal({courseId: CURSO.id, rel: primeira.rel});
  assert.equal(revelado, undefined);
  assert.deepEqual(mundo.reveladas, [primeira.rel]);
});

/* ---- Prova sem dicas ---- */

test('prova: gerar sem registro cria a rodada da primeira prova do plano', async () => {
  const mundo = criarMundo();
  const estudo = criarMetodosEstudo(depsEstudo(mundo));
  const visao = await estudo.metodos.examRound('generate');
  assert.equal(visao.phase, 'Tentando');
  assert.equal(visao.exam.id, 'prova-1');
  assert.ok(Array.isArray(visao.questions) && visao.questions.length >= 1);
});

/* ---- Cartões do tutor ---- */

function depsCartao(mundo, extras = {}) {
  return {
    invoke: mundo.invoke, nucleos, ajudantes,
    agora: () => AGORA,
    sessaoAtual: () => ({sessionId: 'sessao-teste', conversationId: 'sessao-teste'}),
    cursoAtual: () => CURSO,
    enviarTextoTutor: async () => ({sent: true, streaming: false}),
    gravarNotaCurso: async (titulo, conteudo) => mundo.invoke('casca_curso_notas_criar', {
      rel: `Notas/${titulo}.md`, conteudo,
    }),
    temaAtual: () => 'light',
    ...extras,
  };
}

test('cartão quiz: mostrar, responder certo, concluir envia uma vez e persiste', async () => {
  const mundo = criarMundo();
  const cartao = criarMetodosCartaoAtividades(depsCartao(mundo));
  const eventos = [];
  cartao.assinarCartao((carga) => eventos.push(carga.type));
  const {id, card} = await cartao.mostrarCartao({
    kind: 'quiz',
    args: {
      question: 'Quanto é 2+2?',
      options: [{label: '3'}, {label: '4'}],
      correctAnswer: '4',
    },
  });
  assert.equal(card.answered, false);
  assert.equal(card.correctIndices, undefined);
  const respondido = await cartao.metodos.cardAnswer({id, answer: {selected: [2]}});
  assert.equal(respondido.answered, true);
  assert.equal(respondido.correct, true);
  assert.deepEqual(respondido.correctIndices, [2]);
  const concluido = await cartao.metodos.cardConclude({id});
  assert.equal(concluido.ok, true);
  /* Segunda conclusão não reenvia (o núcleo barra). */
  const deNovo = await cartao.metodos.cardConclude({id});
  assert.equal(deNovo.ok, false);
  const reaberto = criarMetodosCartaoAtividades(depsCartao(mundo));
  const lista = await reaberto.metodos.cardList();
  assert.equal(lista.length, 1);
  assert.equal(lista[0].sendState, 'sent');
  assert.ok(eventos.includes('shown'));
});

test('cartão de nota: guardar grava no Caderno isolado uma vez só', async () => {
  const mundo = criarMundo();
  const cartao = criarMetodosCartaoAtividades(depsCartao(mundo));
  const {id} = await cartao.mostrarCartaoNota({
    titulo: 'Limites revistos',
    conteudo: '# Limites\n\nRever o teorema do valor intermediário.',
  });
  const salvo = await cartao.metodos.cardSaveNote({id});
  assert.equal(salvo.status, 'saved');
  assert.equal(salvo.saved.rel, 'Notas/Limites revistos.md');
  assert.ok(mundo.notas.has('Notas/Limites revistos.md'));
  const deNovo = await cartao.metodos.cardSaveNote({id});
  assert.equal(deNovo.status, 'saved');
  assert.equal(mundo.notas.size, 1);
  /* R12: o renderer chama desk.noteCardSave({id}) (preload note-card-save);
     o alias fiel grava pela mesma porta, uma vez só. */
  const {id: idFiel} = await cartao.mostrarCartaoNota({
    titulo: 'Séries revisadas',
    conteudo: '# Séries\n\nRever o critério da razão.',
  });
  const salvoFiel = await cartao.metodos.noteCardSave({id: idFiel});
  assert.equal(salvoFiel.status, 'saved');
  assert.ok(mundo.notas.has('Notas/Séries revisadas.md'));
  const deNovoFiel = await cartao.metodos.noteCardSave({id: idFiel});
  assert.equal(deNovoFiel.status, 'saved');
  assert.equal(mundo.notas.size, 2);
});

/* ---- Atividades ---- */

const SPEC_PREVIA_ESTUDO = {
  title: 'Contador sintético B.7',
  objective: 'Contar cliques e guardar o total no estado da atividade.',
  alternativeMarkdown: 'Botão "Contar" que soma 1 a cada clique. O total aparece no texto "Total: N" e fica guardado no estado da atividade.',
  html: '<p><button id="contar" type="button">Contar</button></p><p>Total: <strong id="total">0</strong></p>',
  css: 'button { font: inherit; padding: 6px 14px; }',
  js: '(function(){var total=0;function pintar(){var el=document.getElementById("total");if(el)el.textContent=String(total);try{window.mesa.state({value:total});}catch(e){}}var botao=document.getElementById("contar");if(botao)botao.addEventListener("click",function(){total++;pintar();});pintar();try{window.mesa.ready();}catch(e){}})();',
};

test('atividade: publicar a prévia medida, ler, salvar e reler o estado', async () => {
  const mundo = criarMundo();
  const cartao = criarMetodosCartaoAtividades(depsCartao(mundo));
  const publicados = [];
  cartao.assinarAtividade((carga) => publicados.push(carga));
  const escopo = await cartao.metodos.activityScope();
  /* A prévia nasce do caminho real da fiel: a medição guarda o rascunho no
     mapa em memória da conversa (`desk/activity-preview-drafts.cjs:24-45,70-120`;
     `desk/activity-preview.cjs:268` → `registrarPreviaMedida`). */
  assert.equal(cartao.registrarPreviaMedida(escopo, 'prv-contador01', SPEC_PREVIA_ESTUDO), true);
  const item = await cartao.metodos.activityPublishPreview({
    scopeRef: escopo.scopeRef, previaId: 'prv-contador01',
  });
  assert.match(item.id, /^act-[0-9a-f]+$/);
  assert.equal(item.version, 1);
  assert.equal(publicados.length, 1);
  assert.equal(publicados[0].status, 'published');
  /* Documento gravado no protocolo mesa-activity (lockdown + runtime + meta). */
  const documento = mundo.documentos.get(`${item.id}-v1`);
  assert.match(documento, /__MESA_ACTIVITY__/);
  assert.match(documento, /Contador sintético B\.7/);
  assert.match(documento, /Content-Security-Policy/);
  const lista = await cartao.metodos.activityList();
  assert.equal(lista.items.length, 1);
  const lida = await cartao.metodos.activityRead({
    id: item.id, version: item.version, scopeRef: item.scopeRef,
  });
  assert.equal(lida.spec.title, 'Contador sintético B.7');
  await cartao.metodos.activityStateSave({
    id: item.id, version: item.version, hash: item.hash, scopeRef: item.scopeRef,
    state: {values: {value: 3}, attempt: null},
  });
  const estado = await cartao.metodos.activityStateGet({
    id: item.id, version: item.version, hash: item.hash, scopeRef: item.scopeRef,
  });
  assert.deepEqual(estado.state, {values: {value: 3}, attempt: null});
});

test('atividade: prévia desconhecida e escopo velho são recusados pelo nome', async () => {
  const mundo = criarMundo();
  const cartao = criarMetodosCartaoAtividades(depsCartao(mundo));
  const escopo = await cartao.metodos.activityScope();
  /* Rascunho criado pela API real da medição (`desk/activity-preview-drafts.cjs:24-45,70-120`;
     `desk/activity-preview.cjs:268`): só existe na conversa e tem TTL. */
  assert.equal(cartao.registrarPreviaMedida(escopo, 'prv-conhecida1', SPEC_PREVIA_ESTUDO), true);
  await assert.rejects(
    cartao.metodos.activityPublishPreview({scopeRef: escopo.scopeRef, previaId: 'prv-naoexiste12'}),
    /não existe mais/,
  );
  await assert.rejects(
    cartao.metodos.activityPublishPreview({scopeRef: 'escopo-velho', previaId: 'prv-conhecida1'}),
    /sessão mudou/,
  );
});

/* ---- Adendo B.10: B7a id fiel da agenda, B7b .bak do quiz ---- */

test('agenda (B7a): o id é sha1(keySource fiel) — a 1.5.3 reconhece o mesmo runtime', async () => {
  const mundo = criarMundo();
  const estudo = criarMetodosEstudo(depsEstudo(mundo));
  const item = {
    question: 'Derivada de x^3?', attempt: '3x^2', solution: '3x^2', difficulty: 'facil',
    ref: {name: 'livro.pdf', page: 4, path: '/iso/livro.pdf', exercise: 'ex-7'},
  };
  await estudo.metodos.reviewSave({courseId: 'curso-b1', mode: 'add', item});
  const hoje = await estudo.metodos.studyReviewToday();
  const achado = hoje.items.find((n) => n.question === item.question);
  assert.ok(achado, 'o item salvo está na fila de hoje');
  /* O esperado sai dos campos normalizados do próprio item (a ref de
     curso perde o `exercise` pela regra fiel do normalizador). */
  const fonteFiel = nucleos.reviewschedule.keySource(
    achado.question, achado.ref.name, achado.ref.page, achado.ref.path, achado.ref.exercise || '',
  );
  assert.equal(achado.id, sha1Hex(fonteFiel).slice(0, 16));
  /* A junção antiga (com tentativa/dificuldade) NÃO pode coincidir. */
  const fonteAntiga = [achado.question, achado.attempt, achado.difficulty, '',
    achado.ref.name, achado.ref.page, achado.ref.path, achado.ref.exercise || ''].join('\u0000');
  assert.notEqual(achado.id, sha1Hex(fonteAntiga).slice(0, 16));
});

test('quiz (B7b): loja corrompida vira .bak com o conteúdo e recomeça vazia com aviso', async () => {
  const mundo = criarMundo();
  const {resumo} = await livrosComLivroDeTeste(mundo);
  const chave = `${resumo.id}/quiz-secoes.json`;
  mundo.livros.set(chave, btoa('{corrompido'));
  const livros = criarMetodosLivros(depsLivros(mundo));
  const quiz = await livros.metodos.livrosQuizAbrir(resumo.id, 1);
  assert.equal(quiz.recuperado, true, 'o aviso de recuperação é observável na abertura');
  assert.equal(quiz.question, 'Quanto é 2+2?', 'depois do .bak o quiz abre do vazio');
  assert.equal(atob(mundo.livros.get(`${chave}.bak`)), '{corrompido', 'o .bak preserva o conteúdo');
  assert.equal(mundo.livros.has(chave), false, 'o corrompido saiu do caminho');
  const deNovo = await criarMetodosLivros(depsLivros(mundo)).metodos.livrosQuizAbrir(resumo.id, 2);
  assert.equal(deNovo.recuperado, undefined, 'sem corrupção, sem aviso');
});

/* Nº3 espaços livres (fatias seguintes): na mesa livre o Caderno de curso é
   vazio como no fiel (`reviewPayload` devolve [] nela) — a semente sintética
   de demos não pode vazar para o escopo `mesa-free` e pintar "Caderno 1". */
test('revisão na mesa livre: sem semente, fila vazia e escopo de curso fora do resumo', async () => {
  const mundo = criarMundo();
  const deps = depsEstudo(mundo);
  deps.cursoAtual = () => ({id: 'mesa-free', name: 'Sessão livre', pastaCurso: ''});
  const estudo = criarMetodosEstudo(deps);
  const hoje = await estudo.metodos.studyReviewToday();
  assert.deepEqual(hoje.items, []);
  assert.equal(hoje.summary.due, 0);
  assert.equal([...mundo.estudo.keys()].some((k) => k.includes('review.json')), false);
});

test('revisão: o tipo do erro volta marcado, fica no último registro e não vale para um registro antigo', async () => {
  const mundo = criarMundo();
  const estudo = criarMetodosEstudo(depsEstudo(mundo));
  await estudo.metodos.reviewSave({courseId: 'curso-b1', mode: 'add', item: {question: 'Q', attempt: '', solution: '', difficulty: '', ref: {name: 'livro.pdf', page: 1, path: '/iso/livro.pdf'}}});
  const item = (await estudo.metodos.studyReviewToday()).all[0];
  const {at} = (await estudo.metodos.studyReviewGrade({id: item.id, result: 'errei'})).item.history[0];
  assert.deepEqual(await estudo.metodos.studyReviewKind({id: item.id, at, kind: 'method'}), {kind: 'method'});
  assert.equal(await estudo.metodos.studyReviewKind({id: item.id, at: at - 1, kind: 'reading'}), null);
  assert.equal((await estudo.metodos.studyReviewToday()).all[0].history[0].kind, 'method');
});

test('simulado: o registro único antigo fica com a primeira sessão e não trava as outras', async () => {
  const mundo = criarMundo();
  mundo.estudo.set('exam-rounds.json', JSON.stringify({phase: 'Tentando', exam: {id: 'e1', name: 'Prova'}, questions: ['Q']}));
  let sessao = 'antiga';
  const estudo = criarMetodosEstudo({...depsEstudo(mundo), sessaoAtual: () => ({sessionId: sessao, conversationId: sessao})});
  assert.equal(await estudo.rodadaTravada(), true);
  await estudo.metodos.examRound('abandon');
  sessao = 'outra';
  assert.equal(await estudo.rodadaTravada(), false);
});

test('estatísticas: revisão de livro conta no total e não vira linha da tabela de matérias', async () => {
  const mundo = criarMundo();
  gravarStatsDeTeste(mundo);
  const estudo = criarMetodosEstudo(depsEstudo(mundo));
  const antes = await estudo.metodos.studyStatsSummary({period: '7'});
  const at = JSON.parse(mundo.estudo.get('study-stats.json')).prompts[0].day;
  const livro = `livro:${'a'.repeat(64)}`;
  mundo.estudo.set('review-schedule.json', JSON.stringify({version: 1, meta: {}, courses: {[livro]: {items: [
    {id: 'q1', question: 'Q1', due: at, history: [{day: at, at: 1, result: 'bom'}]},
  ]}}}));
  const depois = await estudo.metodos.studyStatsSummary({period: '7'});
  assert.equal(depois.review.total, 1);
  assert.deepEqual(depois.courses.map((c) => c.courseId), antes.courses.map((c) => c.courseId));
});

/* ---- Disco cheio na hora de desfazer ---- */

test('Desfazer que não conseguiu gravar continua valendo e não perde o item', async () => {
  const mundo = criarMundo(), deps = depsEstudo(mundo);
  let cheio = false;
  const estudo = criarMetodosEstudo({...deps, invoke: async (comando, args) => {
    if (cheio && comando === 'casca_estudo_gravar') throw new Error('No space left on device (os error 28)');
    return mundo.invoke(comando, args);
  }});
  const salvos = await estudo.metodos.reviewSave({courseId: 'curso-b1', mode: 'add',
    item: {question: 'Q1?', attempt: '', solution: 'A', difficulty: '', ref: {name: 'livro.pdf', page: 3, path: '/iso/livro.pdf'}}});
  const lista = Array.isArray(salvos) ? salvos : salvos.items;
  const {undoToken: token} = await estudo.metodos.reviewSave({courseId: 'curso-b1', mode: 'remove', key: lista.at(-1)});
  cheio = true;
  await assert.rejects(estudo.metodos.reviewUndo({token, courseId: 'curso-b1'}));
  cheio = false;
  const desfeito = await estudo.metodos.reviewUndo({token, courseId: 'curso-b1'});
  assert.equal(desfeito.ok, true);
  assert.ok(desfeito.items.some((n) => n.question === 'Q1?'));
});
