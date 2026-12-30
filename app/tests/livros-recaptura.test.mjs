// @ts-check
/* Recaptura da aba Livros sem semente B.7 (item 8 do plano-14): a semente
   travada `livros-recaptura` monta plano vazio (sem Plano · agora nem
   Simulado ... B.7), sem review/review-schedule (sem Caderno 1), study-stats
   vazio e o livro sintético coerente (PDF de 12 páginas, índice com caixas
   alinhadas à página, leitura ativa na página 1 passo 1, marca, tutor e
   capa; id = sha256 do PDF). As telas livros-estante, livros-leitura,
   livros-indice e livros-arxiv do par-tela têm o mesmo hash nos dois lados
   e validadores que aceitam o despejo esperado e recusam ausências ou
   marcadores B.7; marcas/marcas-form passam a usar a mesma semente. Não abre
   o app nem roda captura. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {pathToFileURL} from 'node:url';

import {VERSAO_INDICE} from '../casca-real/src/livros/indice-versao.mjs';
import {derivarSecoes} from '../casca-real/src/livros/secao-capitulo.mjs';
import {TELAS} from '../scripts/par-telas/index.mjs';
import {
  LIMITE_TEXTO_DESPEJO, TEXTO_FORM, TEXTO_LISTA, TEXTO_LISTA_DESPEJO, escopoMarcasForm, escopoMarcasLista,
} from '../scripts/par-telas/livros-apoio.mjs';
import * as estadoTravado from '../scripts/semente-estado-travado.mjs';

const require = createRequire(import.meta.url);
const estatisticasFiel = require('../casca-real/src/study-data/statistics.cjs');

const ESTADO = 'livros-recaptura';
const TELAS_LIVROS = ['livros-estante', 'livros-leitura', 'livros-indice', 'livros-arxiv'];
const TITULO = 'Cálculo sintético — funções e limites';
const PLACEHOLDER = 'Link ou número, como 1706.03762';
const FRASES = [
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
const EXERCICIOS = Object.freeze({
  3: Object.freeze({numero: '1.2', texto: '1.2 Seja f(x) = x^2. Qual e o valor de f(3)?'}),
  7: Object.freeze({numero: '2.1', texto: '2.1 Uma tabela tem 3 linhas. Quantas celulas tem se cada linha tem 4 colunas e cada coluna tem 2 linhas?'}),
});
const SECOES = [
  {titulo: 'Capítulo 1 — Funções', pagina: 1, nivel: 1},
  {titulo: 'Limites e continuidade', pagina: 2, nivel: 2},
  {titulo: 'Derivadas', pagina: 3, nivel: 2},
  {titulo: 'Capítulo 2 — Matrizes e séries', pagina: 5, nivel: 1},
  {titulo: 'Séries de potências', pagina: 6, nivel: 2},
  {titulo: 'Capítulo 3 — Integrais', pagina: 9, nivel: 1},
  {titulo: 'Respostas dos exercícios', pagina: 12, nivel: 1},
];
const MARCADORES_B7 = [/·\s*agora/, /B\.7/, /Simulado sintético/, /Plano sintético/,
  /Fazer o exercício 1\.2|Revisar limites e continuidade/, /semente-b7/i];

function comBase(usar) {
  const base = mkdtempSync(path.join(tmpdir(), 'livros-recaptura-'));
  try {
    return usar(base);
  } finally {
    rmSync(base, {recursive: true, force: true});
  }
}

function lerJson(caminho) {
  return JSON.parse(readFileSync(caminho, 'utf8'));
}

function linhasDaPagina(pagina) {
  return Array.from({length: 4}, (_, i) => FRASES[(pagina * 3 + i * 5) % FRASES.length]);
}

function opcoesDaTela(nome) {
  const def = TELAS[nome];
  assert.ok(def, `${nome}: tela ausente em scripts/par-telas/index.mjs; esperado definicao registrada`);
  const opcoes = typeof def.opcoesEstado === 'function' ? def.opcoesEstado({tema: 'claro'}) : def.opcoesEstado;
  assert.ok(opcoes && typeof opcoes === 'object', `${nome}: opcoesEstado=${JSON.stringify(opcoes)}; esperado objeto de opcoes`);
  return {def, opcoes};
}

function montarPar(base, nome, tema = 'claro') {
  const {def, opcoes} = opcoesDaTela(nome);
  const fiel = estadoTravado.montarEstadoTravado(def.estado, {
    ...opcoes, lado: 'fiel', raiz: path.join(base, 'fiel'), tema, instanteMs: estadoTravado.INSTANTE_CONGELADO_MS,
  });
  const porte = estadoTravado.montarEstadoTravado(def.estado, {
    ...opcoes, lado: 'porte', raiz: path.join(base, 'porte'), tema, instanteMs: estadoTravado.INSTANTE_CONGELADO_MS,
  });
  return {def, fiel, porte};
}

function conferirPar(nome, fiel, porte) {
  assert.match(fiel.hash, /^[0-9a-f]{64}$/, `${nome}: hash fiel`);
  assert.equal(fiel.hash, porte.hash, `${nome}: hash fiel x porte`);
  for (const [lado, montado] of [['fiel', fiel], ['porte', porte]]) {
    const conf = estadoTravado.conferirEstadoTravado({nome: montado.nome, lado, raiz: montado.raiz, hashDeclarado: fiel.hash});
    assert.equal(conf.ok, true, `${nome} (${lado}): confere (${conf.divergencias.join('; ')})`);
  }
}

test('definicoes: telas de Livros e marcas usam o estado travado livros-recaptura com escopo, fiel, porte e validadores', () => {
  assert.ok(estadoTravado.NOMES_ESTADO_TRAVADO.includes(ESTADO), `NOMES_ESTADO_TRAVADO sem ${ESTADO}`);
  assert.equal(typeof estadoTravado.gerarPdfLivroRecaptura, 'function', 'gerarPdfLivroRecaptura exportada');
  assert.equal(typeof estadoTravado.indiceLivroRecaptura, 'function', 'indiceLivroRecaptura exportada');
  assert.equal(typeof estadoTravado.leituraLivroRecaptura, 'function', 'leituraLivroRecaptura exportada');
  assert.equal(typeof estadoTravado.marcasLivroRecaptura, 'function', 'marcasLivroRecaptura exportada');
  for (const nome of TELAS_LIVROS) {
    const def = TELAS[nome];
    assert.ok(def, `${nome}: tela ausente em scripts/par-telas/index.mjs; esperado definicao registrada`);
    assert.equal(def.id, nome, `${nome}: id`);
    assert.equal(def.estado, ESTADO, `${nome}: estado`);
    assert.equal(typeof def.escopo?.descricao, 'string', `${nome}: escopo.descricao`);
    assert.equal(typeof def.escopo?.achar, 'function', `${nome}: escopo.achar`);
    assert.equal(typeof def.fiel, 'function', `${nome}: fluxo fiel`);
    assert.ok(Array.isArray(def.porte?.ops), `${nome}: porte.ops`);
    assert.ok(!def.porte.ops.includes('moveabs'), `${nome}: o runner move o ponteiro no fim`);
    for (let i = 0; i < def.porte.ops.length; i++) {
      if (def.porte.ops[i] !== 'wait') continue;
      const ms = Number(def.porte.ops[i + 1]);
      assert.ok(Number.isFinite(ms) && ms > 0 && ms <= 2000, `${nome}: pausa ${def.porte.ops[i + 1]} ms; esperado ate 2000 ms`);
    }
    assert.equal(typeof def.validar, 'function', `${nome}: validar`);
    assert.throws(() => def.validar([], {lado: 'fiel'}), (erro) => {
      assert.match(erro.message, /recebido/);
      assert.match(erro.message, /esperado/);
      return true;
    }, `${nome}: validar recusa despejo vazio nomeando recebido/esperado`);
  }
  assert.equal(TELAS['livros-estante'].escopo.descricao, '#livros-shelf', 'escopo da estante');
  assert.match(TELAS['livros-leitura'].escopo.descricao, /Leitor|livros-leitor/, 'escopo do leitor');
  assert.match(TELAS['livros-indice'].escopo.descricao, /Sumário/, 'escopo do sumário');
  assert.match(TELAS['livros-arxiv'].escopo.descricao, /arXiv/, 'escopo do formulário do arXiv');
  for (const nome of ['marcas', 'marcas-form']) {
    assert.equal(TELAS[nome]?.estado, ESTADO, `${nome}: migrada para ${ESTADO} (sem semente B.7)`);
  }
});

test('semente livros-recaptura: mesmo hash nos dois lados nos dois temas, sem B.7 e com livro/estante/índice coerentes', () => {
  for (const nome of TELAS_LIVROS) {
    for (const tema of ['claro', 'escuro']) {
      comBase((base) => {
        const {fiel, porte} = montarPar(base, nome, tema);
        conferirPar(nome, fiel, porte);
        for (const [lado, montado] of [['fiel', fiel], ['porte', porte]]) {
          const estado = montado.estado;
          assert.deepEqual(estado.studyPlan, {tasks: [], notes: '', exams: [], examDismissedOn: ''},
            `${nome} (${lado}): plano vazio sem tarefa pendente/prova B.7`);
          assert.equal(estado.review, null, `${nome} (${lado}): sem review.json (sem Caderno 1)`);
          assert.equal(estado.reviewSchedule, null, `${nome} (${lado}): sem review-schedule.json`);
          const dirEstudo = lado === 'fiel' ? montado.raiz : path.join(montado.raiz, 'estudo');
          assert.equal(existsSync(path.join(dirEstudo, 'review.json')), false, `${nome} (${lado}): sem review.json no disco`);
          assert.equal(existsSync(path.join(dirEstudo, 'review-schedule.json')), false, `${nome} (${lado}): sem review-schedule.json no disco`);
          const stats = lerJson(path.join(dirEstudo, 'study-stats.json'));
          assert.equal(stats.prompts.length, 4, `${nome} (${lado}): study-stats congelado com 4 prompts`);
          assert.ok(stats.prompts.every((p) => p.id.startsWith('semente-livros-')),
            `${nome} (${lado}): ids dos prompts sem B.7 (semente-livros-*)`);
          assert.equal(stats.meta.frozen, true, `${nome} (${lado}): meta.frozen true como o store congelado`);
          assert.equal(stats.meta.timer.running, true, `${nome} (${lado}): timer congelado rodando (batimento não muda o hash)`);
          assert.equal(stats.meta.timer.seconds, 120, `${nome} (${lado}): timer congelado com 120 s`);
          const arquivoEstado = lado === 'fiel' ? path.join(montado.raiz, 'desk.json') : path.join(montado.raiz, 'estado.json');
          assert.equal(lerJson(arquivoEstado).theme, tema === 'escuro' ? 'dark' : 'light', `${nome} (${lado}): tema congelado`);
          const conversas = path.join(montado.raiz, 'conversations');
          const sessao = readdirSync(conversas).find((f) => /^opencode-[0-9a-f-]{36}\.json$/.test(f));
          assert.ok(sessao, `${nome} (${lado}): sessão sintética em conversations/`);
          assert.equal(lerJson(path.join(conversas, sessao)).started, estadoTravado.INSTANTE_CONGELADO_MS,
            `${nome} (${lado}): instante congelado na sessão`);

          const dirLivros = path.join(montado.raiz, 'livros');
          const ids = readdirSync(dirLivros).filter((d) => /^[a-f0-9]{64}$/.test(d));
          assert.equal(ids.length, 1, `${nome} (${lado}): um livro sintético em livros/`);
          const pasta = path.join(dirLivros, ids[0]);
          const pdf = readFileSync(path.join(pasta, 'livro.pdf'));
          assert.equal(createHash('sha256').update(pdf).digest('hex'), ids[0], `${nome} (${lado}): id = sha256 do livro.pdf`);
          assert.equal(pdf.toString('latin1').includes('B.7'), false, `${nome} (${lado}): PDF sem rótulo B.7`);
          const indice = lerJson(path.join(pasta, 'indice.json'));
          assert.equal(indice.versao, VERSAO_INDICE, `${nome} (${lado}): índice na versão atual`);
          assert.equal(indice.titulo, TITULO, `${nome} (${lado}): título do índice`);
          assert.equal(indice.paginas, 12, `${nome} (${lado}): 12 páginas`);
          assert.deepEqual(indice.secoes, SECOES, `${nome} (${lado}): seções do índice`);
          assert.equal(indice.blocos.filter((b) => b.tipo === 'figura').length, 12, `${nome} (${lado}): 12 figuras`);
          assert.deepEqual(indice.blocos.filter((b) => b.exercicio).map((b) => [b.exercicio, b.exercicioId]),
            [['1.2', '3:3'], ['2.1', '7:3']], `${nome} (${lado}): exercícios 1.2/2.1 da página 3/7`);
          const derivado = derivarSecoes(indice);
          assert.equal(indice.capitulos, 3, `${nome} (${lado}): 3 capítulos`);
          assert.equal(derivado.capitulos, indice.capitulos, `${nome} (${lado}): capítulos derivados conferem`);
          assert.deepEqual(indice.paginasRespostas, [12], `${nome} (${lado}): página 12 de respostas`);
          assert.deepEqual(derivado.paginasRespostas, indice.paginasRespostas, `${nome} (${lado}): respostas derivadas conferem`);
          for (let pagina = 1; pagina <= 12; pagina++) {
            const daPagina = indice.blocos.filter((b) => b.pagina === pagina);
            const texto = daPagina.find((b) => b.passo === 1 && b.tipo === 'texto');
            assert.ok(texto, `${nome} (${lado}): bloco de texto passo 1 da página ${pagina}`);
            assert.equal(texto.texto, linhasDaPagina(pagina).join(' '), `${nome} (${lado}): texto do índice da página ${pagina}`);
            assert.deepEqual(texto.linhas.map((l) => l.texto), linhasDaPagina(pagina), `${nome} (${lado}): linhas em ordem de leitura da página ${pagina}`);
            const figura = daPagina.find((b) => b.passo === 2 && b.tipo === 'figura');
            assert.ok(figura, `${nome} (${lado}): figura passo 2 da página ${pagina}`);
            assert.deepEqual(figura.caixa, [120, 632 - (pagina % 5) * 30, 200, 90], `${nome} (${lado}): caixa da figura da página ${pagina}`);
            if (EXERCICIOS[pagina]) {
              const ex = daPagina.find((b) => b.passo === 3);
              assert.equal(ex?.texto, EXERCICIOS[pagina].texto, `${nome} (${lado}): exercício da página ${pagina}`);
              assert.equal(ex.exercicioId, `${pagina}:3`, `${nome} (${lado}): id do exercício da página ${pagina}`);
            }
          }
          assert.deepEqual(lerJson(path.join(pasta, 'leitura.json')),
            {pagina: 1, leuAte: {pagina: 1, passo: 1}, inverter: false, largura: false, zoom: 1, texto: false, ativa: true},
            `${nome} (${lado}): leitura ativa na página 1 com passo 1 lido`);
          const passosPagina = new Map();
          for (const bloco of indice.blocos) passosPagina.set(bloco.pagina, Math.max(passosPagina.get(bloco.pagina) || 0, bloco.passo));
          const total = [...passosPagina.values()].reduce((soma, n) => soma + n, 0);
          assert.equal(total, 26, `${nome} (${lado}): soma dos passos das páginas = 26`);
          assert.equal(new Intl.NumberFormat('pt-BR', {style: 'percent'}).format(1 / total), '4%', `${nome} (${lado}): progresso 4%`);
          assert.deepEqual(lerJson(path.join(pasta, 'marcas.json')), {
            paginas: [{pagina: 1}],
            trechos: [{id: '11111111-2222-4333-8444-555555555555', pagina: 1, passo: 1, texto: linhasDaPagina(1).join(' '), nota: 'Rever antes da prova'}],
          }, `${nome} (${lado}): marca sintética na página 1 com o texto do passo 1 lido`);
          assert.ok(FRASES[1].includes('O teorema garante') && linhasDaPagina(1).join(' ').includes(FRASES[1]),
            `${nome} (${lado}): texto da marca é o texto do passo 1 (contém TEXTO_LISTA)`);
          assert.deepEqual(lerJson(path.join(pasta, 'tutor.json')),
            {id: '22222222-3333-4444-8555-666666666666', engine: 'opencode'}, `${nome} (${lado}): tutor.json fixo`);
          const capa = readFileSync(path.join(pasta, 'capa.png'));
          assert.deepEqual([...capa.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], `${nome} (${lado}): capa PNG`);
          assert.equal(capa.readUInt32BE(16), 240, `${nome} (${lado}): capa 240 px`);
          assert.equal(capa.readUInt32BE(20), 320, `${nome} (${lado}): capa 320 px`);
          const arquivos = [
            arquivoEstado, path.join(montado.raiz, 'config.json'), path.join(pasta, 'indice.json'),
            path.join(pasta, 'leitura.json'), path.join(pasta, 'marcas.json'), path.join(pasta, 'tutor.json'),
            path.join(dirEstudo, 'study-stats.json'),
          ].filter((caminho) => existsSync(caminho)).map((caminho) => readFileSync(caminho, 'utf8'));
          const texto = [JSON.stringify(estado), ...arquivos].join('\n');
          for (const marcador of MARCADORES_B7) {
            assert.equal(marcador.test(texto), false,
              `${nome} (${lado}): recebido ${JSON.stringify(marcador.exec(texto)?.[0])}; esperado estado sem semente B.7`);
          }
        }
      });
    }
  }
});

test('livro sintético: PDF de 12 páginas coerente com o índice (pdf.js) e sem B.7', async () => {
  assert.equal(typeof estadoTravado.gerarPdfLivroRecaptura, 'function', 'gerarPdfLivroRecaptura exportada');
  assert.equal(typeof estadoTravado.indiceLivroRecaptura, 'function', 'indiceLivroRecaptura exportada');
  const pdf = estadoTravado.gerarPdfLivroRecaptura();
  const indice = estadoTravado.indiceLivroRecaptura();
  assert.ok(Buffer.isBuffer(pdf) && pdf.length > 0, 'PDF sintético não vazio');
  assert.equal((pdf.toString('latin1').match(/ 200 90 re S/g) || []).length, 12, 'uma figura desenhada por página');
  const pdfjs = await import(pathToFileURL(require.resolve('pdfjs-dist/legacy/build/pdf.mjs')).href);
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(pdf), useSystemFonts: false, disableFontFace: true,
    standardFontDataUrl: pathToFileURL(require.resolve('pdfjs-dist/package.json').replace('package.json', 'standard_fonts/')).href,
  }).promise;
  assert.equal(doc.numPages, 12, '12 páginas no PDF');
  for (let pagina = 1; pagina <= 12; pagina++) {
    const pg = await doc.getPage(pagina);
    const vp = pg.getViewport({scale: 1});
    const tc = await pg.getTextContent();
    const itens = tc.items.filter((item) => String(item.str || '').trim() !== '');
    const textoPagina = itens.map((item) => item.str).join('\n');
    assert.equal(textoPagina.includes('B.7'), false, `página ${pagina}: texto sem B.7`);
    assert.ok(textoPagina.includes(`${TITULO} - página ${pagina}`), `página ${pagina}: cabeçalho com o título do livro`);
    const bloco = indice.blocos.find((b) => b.pagina === pagina && b.passo === 1 && b.tipo === 'texto');
    assert.ok(bloco, `página ${pagina}: bloco de texto no índice`);
    for (const linha of bloco.linhas) {
      const item = itens.find((i) => i.str === linha.texto);
      assert.ok(item, `página ${pagina}: linha ${JSON.stringify(linha.texto.slice(0, 40))} no texto do PDF`);
      const topo = vp.height - item.transform[5];
      assert.ok(topo >= linha.caixa[1] && topo <= linha.caixa[1] + linha.caixa[3],
        `página ${pagina}: base ${Math.round(topo)} dentro da caixa [${linha.caixa[1]}, ${linha.caixa[1] + linha.caixa[3]}] da linha ${JSON.stringify(linha.texto.slice(0, 30))}`);
    }
    if (EXERCICIOS[pagina]) {
      const ex = indice.blocos.find((b) => b.pagina === pagina && b.passo === 3);
      const item = itens.find((i) => i.str === EXERCICIOS[pagina].texto);
      assert.ok(item, `página ${pagina}: linha do exercício no PDF`);
      const topo = vp.height - item.transform[5];
      assert.ok(topo >= ex.caixa[1] && topo <= ex.caixa[1] + ex.caixa[3],
        `página ${pagina}: exercício na caixa do índice [${ex.caixa[1]}, ${ex.caixa[1] + ex.caixa[3]}]`);
    }
  }
});

test('semente livros-recaptura: show e batimento do boot não mudam o hash (timer congelado nos dois lados)', () => {
  comBase((base) => {
    const {fiel, porte} = montarPar(base, 'livros-estante', 'claro');
    estatisticasFiel.recordLifecycle(fiel.raiz, {
      id: '11111111-1111-4111-8111-111111111111', at: estadoTravado.INSTANTE_CONGELADO_MS, kind: 'show',
    });
    estatisticasFiel.recordActivity(fiel.raiz, {
      id: '33333333-3333-4333-8333-333333333333', courseId: 'curso-b1', running: true, visible: true,
      at: estadoTravado.INSTANTE_CONGELADO_MS, now: estadoTravado.INSTANTE_CONGELADO_MS,
    });
    const statsFiel = lerJson(path.join(fiel.raiz, 'study-stats.json'));
    assert.equal(statsFiel.meta.frozen, false, 'show grava meta.frozen:false no fiel');
    const cf = estadoTravado.conferirEstadoTravado({nome: fiel.nome, lado: 'fiel', raiz: fiel.raiz, hashDeclarado: fiel.hash});
    assert.equal(cf.ok, true, `fiel confere depois do show/batimento (${cf.divergencias.join('; ')})`);
    const statsPorte = path.join(porte.raiz, 'estudo', 'study-stats.json');
    const bruto = lerJson(statsPorte);
    bruto.meta.frozen = false;
    bruto.meta.beats = {'curso-b1': estadoTravado.INSTANTE_CONGELADO_MS};
    bruto.meta.lifecycle = {kind: 'show', at: estadoTravado.INSTANTE_CONGELADO_MS};
    bruto.meta.boot = {id: '22222222-2222-4222-8222-222222222222', at: estadoTravado.INSTANTE_CONGELADO_MS};
    bruto.meta.seen.push('22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333');
    writeFileSync(statsPorte, `${JSON.stringify(bruto, null, 1)}\n`);
    const cp = estadoTravado.conferirEstadoTravado({nome: porte.nome, lado: 'porte', raiz: porte.raiz, hashDeclarado: porte.hash});
    assert.equal(cp.ok, true, `porte confere depois do show/batimento (${cp.divergencias.join('; ')})`);
    assert.equal(cf.hash, cp.hash, 'hash fiel x porte se mantém depois do show/batimento');
  });
});

function linha(caminho, tag, texto, attrs = {}) {
  return {caminho, tag, texto, attrs};
}

function linhasCabecalho() {
  const base = 'body>header:nth-of-type(1)>div:nth-of-type(1)';
  const tabs = `${base}>div:nth-of-type(2)`;
  const plano = `${base}>div:nth-of-type(3)`;
  return [
    linha(tabs, 'div', '', {id: 'course-tabs', role: 'tablist', 'aria-label': 'Matérias'}),
    linha(`${tabs}>button:nth-of-type(4)`, 'button', 'Caderno', {id: 'review-tab', role: 'tab', 'aria-label': 'Abrir o Caderno de revisão', title: 'Abrir o Caderno de revisão'}),
    linha(`${tabs}>button:nth-of-type(6)`, 'button', '', {role: 'tab'}),
    linha(`${tabs}>button:nth-of-type(6)>span:nth-of-type(1)`, 'span', 'Livros', {}),
    linha(plano, 'div', '', {id: 'study-plan-menu'}),
    linha(`${plano}>button:nth-of-type(1)`, 'button', '', {title: 'Plano de estudo'}),
    linha(`${plano}>button:nth-of-type(1)>span:nth-of-type(2)`, 'span', 'Plano', {}),
  ];
}

function linhasEstante() {
  const shelf = 'body>main:nth-of-type(1)>section:nth-of-type(1)';
  const grid = `${shelf}>div:nth-of-type(1)`;
  const card = `${grid}>article:nth-of-type(1)`;
  const corpo = `${card}>div:nth-of-type(1)`;
  const rodape = `${card}>div:nth-of-type(2)`;
  const novo = `${grid}>div:nth-of-type(1)`;
  const form = `${novo}>form:nth-of-type(1)`;
  return [
    linha(shelf, 'section', '', {id: 'livros-shelf', role: 'tabpanel'}),
    linha(grid, 'div', '', {id: 'livros-grid'}),
    linha(card, 'article', '', {}),
    linha(`${card}>img:nth-of-type(1)`, 'img', '', {alt: ''}),
    linha(corpo, 'div', '', {}),
    linha(`${corpo}>h2:nth-of-type(1)`, 'h2', TITULO, {}),
    linha(`${corpo}>div:nth-of-type(1)`, 'div', '', {}),
    linha(`${corpo}>div:nth-of-type(1)>span:nth-of-type(1)`, 'span', 'Cap. 1 · Capítulo 1 — Funções', {}),
    linha(`${corpo}>div:nth-of-type(1)>span:nth-of-type(2)`, 'span', '4%', {}),
    linha(`${corpo}>progress:nth-of-type(1)`, 'progress', '', {'aria-label': 'Progresso de leitura'}),
    linha(`${corpo}>dl:nth-of-type(1)`, 'dl', '', {}),
    linha(`${corpo}>dl:nth-of-type(1)>dt:nth-of-type(1)`, 'dt', 'Páginas', {}),
    linha(`${corpo}>dl:nth-of-type(1)>dd:nth-of-type(1)`, 'dd', '12', {}),
    linha(`${corpo}>dl:nth-of-type(1)>dt:nth-of-type(2)`, 'dt', 'Capítulos', {}),
    linha(`${corpo}>dl:nth-of-type(1)>dd:nth-of-type(2)`, 'dd', '3', {}),
    linha(rodape, 'div', '', {}),
    linha(`${rodape}>button:nth-of-type(1)`, 'button', 'Continuar', {}),
    linha(`${rodape}>span:nth-of-type(1)`, 'span', '0 no Caderno', {}),
    linha(novo, 'div', '', {}),
    linha(`${novo}>button:nth-of-type(1)`, 'button', 'Adicionar livro', {}),
    linha(form, 'form', '', {}),
    linha(`${form}>label:nth-of-type(1)`, 'label', 'Paper do arXiv', {}),
    linha(`${form}>div:nth-of-type(1)`, 'div', '', {}),
    linha(`${form}>div:nth-of-type(1)>input:nth-of-type(1)`, 'input', '', {id: 'livros-arxiv-link', placeholder: PLACEHOLDER, value: ''}),
    linha(`${form}>div:nth-of-type(1)>button:nth-of-type(1)`, 'button', 'Baixar', {}),
  ];
}

function linhasLeitura() {
  const shelf = 'body>main:nth-of-type(1)>section:nth-of-type(1)';
  const layout = `${shelf}>div:nth-of-type(1)`;
  const leitor = `${layout}>section:nth-of-type(1)`;
  const cab = `${leitor}>div:nth-of-type(1)`;
  const vista = `${leitor}>div:nth-of-type(2)`;
  const barra = `${leitor}>div:nth-of-type(3)`;
  const tutor = `${layout}>aside:nth-of-type(1)`;
  return [
    linha(shelf, 'section', '', {id: 'livros-shelf', role: 'tabpanel'}),
    linha(layout, 'div', '', {}),
    linha(leitor, 'section', '', {}),
    linha(cab, 'div', '', {}),
    linha(`${cab}>button:nth-of-type(1)`, 'button', '', {'aria-label': 'Voltar à estante'}),
    linha(`${cab}>button:nth-of-type(2)`, 'button', '1 · Capítulo 1 — Funções', {title: '1 · Capítulo 1 — Funções'}),
    linha(`${cab}>button:nth-of-type(3)`, 'button', '', {'aria-label': 'Página anterior'}),
    linha(`${cab}>span:nth-of-type(1)`, 'span', 'p. 1 / 12', {title: 'Página 1 de 12'}),
    linha(`${cab}>button:nth-of-type(4)`, 'button', '', {'aria-label': 'Próxima página'}),
    linha(`${cab}>div:nth-of-type(1)`, 'div', '', {role: 'group', 'aria-label': 'Zoom da página'}),
    linha(`${cab}>div:nth-of-type(1)>button:nth-of-type(1)`, 'button', '', {'aria-label': 'Diminuir o zoom'}),
    linha(`${cab}>div:nth-of-type(1)>button:nth-of-type(2)`, 'button', '100%', {'aria-label': 'Zoom em 100%. Voltar a 100%'}),
    linha(`${cab}>div:nth-of-type(1)>button:nth-of-type(3)`, 'button', '', {'aria-label': 'Aumentar o zoom'}),
    linha(`${cab}>label:nth-of-type(1)`, 'label', 'Leitura ativa', {}),
    linha(`${cab}>label:nth-of-type(1)>input:nth-of-type(1)`, 'input', '', {role: 'switch', value: 'on'}),
    linha(`${cab}>label:nth-of-type(1)>span:nth-of-type(1)`, 'span', 'Leitura ativa', {}),
    linha(`${cab}>button:nth-of-type(5)`, 'button', '', {'aria-label': 'Marcas'}),
    linha(`${cab}>button:nth-of-type(6)`, 'button', '', {'aria-label': 'Mais opções do livro'}),
    linha(vista, 'div', '', {}),
    linha(`${vista}>canvas:nth-of-type(1)`, 'canvas', '', {}),
    linha(barra, 'div', '', {}),
    linha(`${barra}>button:nth-of-type(1)`, 'button', '', {}),
    linha(`${barra}>button:nth-of-type(1)>span:nth-of-type(1)`, 'span', 'Revelar', {}),
    linha(`${barra}>span:nth-of-type(1)`, 'span', '', {'aria-label': 'Seções do capítulo'}),
    linha(`${barra}>span:nth-of-type(2)`, 'span', '1 / 2', {title: 'Passo 1 de 2 nesta seção'}),
    linha(`${barra}>button:nth-of-type(2)`, 'button', 'Guardar trecho', {}),
    linha(`${barra}>button:nth-of-type(3)`, 'button', 'Perguntar aqui', {}),
    linha(tutor, 'aside', '', {'aria-label': 'Tutor do livro'}),
    linha(`${tutor}>header:nth-of-type(1)`, 'header', '', {}),
    linha(`${tutor}>header:nth-of-type(1)>h2:nth-of-type(1)`, 'h2', TITULO, {}),
  ];
}

function linhasIndice() {
  const leitor = 'body>main:nth-of-type(1)>section:nth-of-type(1)>div:nth-of-type(1)>section:nth-of-type(1)';
  const pop = `${leitor}>div:nth-of-type(4)`;
  const linhas = [linha(pop, 'div', '', {role: 'region', 'aria-label': 'Sumário'})];
  const entradas = [
    {marca: '●', titulo: SECOES[0].titulo, pagina: '1', title: 'Leu até a página 1, passo 1'},
    {marca: '', titulo: SECOES[1].titulo, pagina: '2'},
    {marca: '', titulo: SECOES[2].titulo, pagina: '3'},
    {marca: '2', titulo: SECOES[3].titulo, pagina: '5'},
    {marca: '', titulo: SECOES[4].titulo, pagina: '6'},
    {marca: '3', titulo: SECOES[5].titulo, pagina: '9'},
    {marca: '', titulo: SECOES[6].titulo, pagina: '12'},
  ];
  entradas.forEach((entrada, i) => {
    const n = i + 1;
    const botao = `${pop}>button:nth-of-type(${n})`;
    linhas.push(linha(botao, 'button', '', entrada.title ? {title: entrada.title} : {}));
    linhas.push(linha(`${botao}>span:nth-of-type(1)`, 'span', entrada.marca, {}));
    linhas.push(linha(`${botao}>span:nth-of-type(2)`, 'span', entrada.titulo, {}));
    linhas.push(linha(`${botao}>span:nth-of-type(3)`, 'span', entrada.pagina, {}));
  });
  return linhas;
}

test('validadores marcas/marcas-form: aceitam o <q> com o inicio de 120 chars do despejo e recusam trecho divergente', () => {
  const marcas = TELAS.marcas;
  const marcasForm = TELAS['marcas-form'];
  assert.ok(marcas && marcasForm, 'telas marcas/marcas-form ausentes');
  const marcaTexto = estadoTravado.marcasLivroRecaptura().trechos[0].texto;
  assert.equal(LIMITE_TEXTO_DESPEJO, 120, 'limite do texto proprio no despejo (shim-boot.mjs textoProprio)');
  assert.equal(TEXTO_LISTA_DESPEJO, marcaTexto.slice(0, LIMITE_TEXTO_DESPEJO),
    'TEXTO_LISTA_DESPEJO e exatamente o inicio de 120 chars do trecho semeado');
  assert.equal(TEXTO_LISTA_DESPEJO.length, LIMITE_TEXTO_DESPEJO, 'inicio do trecho tem 120 chars');
  assert.equal(TEXTO_LISTA_DESPEJO.startsWith(TEXTO_FORM), true, 'primeiro trecho e TEXTO_FORM');
  assert.equal(marcaTexto.includes(TEXTO_LISTA), true, 'trecho completo contem TEXTO_LISTA');
  const regiao = 'body>main:nth-of-type(1)>section:nth-of-type(1)>div:nth-of-type(2)>section:nth-of-type(1)>div:nth-of-type(6)';
  const lista = [
    linha(regiao, 'div', '', {role: 'region', 'aria-label': 'Marcas'}),
    linha(`${regiao}>button:nth-of-type(1)`, 'button', 'Marcar esta página', {}),
    linha(`${regiao}>h3:nth-of-type(1)`, 'h3', 'Páginas', {}),
    linha(`${regiao}>h3:nth-of-type(2)`, 'h3', 'Trechos', {}),
    linha(`${regiao}>div:nth-of-type(2)`, 'div', '', {}),
    linha(`${regiao}>div:nth-of-type(2)>button:nth-of-type(1)`, 'button', '', {}),
    linha(`${regiao}>div:nth-of-type(2)>button:nth-of-type(1)>q:nth-of-type(1)`, 'q', TEXTO_LISTA_DESPEJO, {}),
    linha(`${regiao}>div:nth-of-type(2)>button:nth-of-type(1)>span:nth-of-type(1)`, 'span', 'Rever antes da prova', {}),
    linha(`${regiao}>div:nth-of-type(2)>button:nth-of-type(1)>span:nth-of-type(2)`, 'span', 'p. 1', {}),
  ];
  marcas.validar(lista, {lado: 'fiel', todas: lista});
  marcas.validar(lista, {lado: 'porte', todas: lista});
  assert.equal(escopoMarcasLista().achar(lista), regiao, 'escopo da lista acha a region das Marcas');
  esperaErro(() => marcas.validar(lista.filter((l) => l.tag !== 'q'), {lado: 'fiel', todas: lista.filter((l) => l.tag !== 'q')}),
    [/120/, /trecho guardado/], 'marcas: recusa q ausente');
  esperaErro(() => marcas.validar(lista.map((l) => (l.tag === 'q' ? {...l, texto: 'Outro trecho qualquer'} : l)), {lado: 'fiel', todas: lista}),
    [/120/, /esperado/], 'marcas: recusa trecho divergente');
  const comB7 = [...lista, linha('body>header', 'span', 'Simulado sintético B.7', {})];
  esperaErro(() => marcas.validar(lista, {lado: 'fiel', todas: comB7}), [/B\.7/], 'marcas: recusa marcador B.7');

  const form = `${regiao}>form:nth-of-type(1)`;
  const formulario = [
    linha(regiao, 'div', '', {role: 'region', 'aria-label': 'Marcas'}),
    linha(form, 'form', '', {}),
    linha(`${form}>q:nth-of-type(1)`, 'q', TEXTO_LISTA_DESPEJO, {}),
    linha(`${form}>textarea:nth-of-type(1)`, 'textarea', '', {placeholder: 'Nota (opcional)'}),
    linha(`${form}>div:nth-of-type(1)>button:nth-of-type(1)`, 'button', 'Cancelar', {}),
    linha(`${form}>div:nth-of-type(1)>button:nth-of-type(2)`, 'button', 'Guardar', {}),
  ];
  marcasForm.validar(formulario.filter((l) => l.tag !== 'div' || l.attrs?.role === 'region'), {lado: 'fiel', todas: formulario});
  marcasForm.validar(formulario.filter((l) => l.tag !== 'div' || l.attrs?.role === 'region'), {lado: 'porte', todas: formulario});
  assert.equal(escopoMarcasForm().achar(formulario), form, 'escopo do formulario acha o form');
  esperaErro(() => marcasForm.validar(formulario.map((l) => (l.tag === 'q' ? {...l, texto: 'Outro trecho'} : l)), {lado: 'fiel', todas: formulario}),
    [/Outro trecho|trecho/, /esperado/], 'marcas-form: recusa trecho divergente');
  const semTextarea = formulario.filter((l) => l.tag !== 'textarea');
  esperaErro(() => marcasForm.validar(semTextarea, {lado: 'porte', todas: semTextarea}),
    [/textarea|Nota \(opcional\)/], 'marcas-form: recusa textarea ausente');
});

function linhasArxiv() {
  const novo = 'body>main:nth-of-type(1)>section:nth-of-type(1)>div:nth-of-type(1)>div:nth-of-type(1)';
  const form = `${novo}>form:nth-of-type(1)`;
  return [
    linha(form, 'form', '', {}),
    linha(`${form}>label:nth-of-type(1)`, 'label', 'Paper do arXiv', {}),
    linha(`${form}>div:nth-of-type(1)`, 'div', '', {}),
    linha(`${form}>div:nth-of-type(1)>input:nth-of-type(1)`, 'input', '', {id: 'livros-arxiv-link', placeholder: PLACEHOLDER, value: ''}),
    linha(`${form}>div:nth-of-type(1)>button:nth-of-type(1)`, 'button', 'Baixar', {}),
  ];
}

function esperaErro(fn, padroes, rotulo) {
  assert.throws(fn, (erro) => {
    assert.match(erro.message, /recebido/, `${rotulo}: mensagem nomeia recebido`);
    assert.match(erro.message, /esperado/, `${rotulo}: mensagem nomeia esperado`);
    for (const padrao of padroes) assert.match(erro.message, padrao, `${rotulo}: mensagem confere ${padrao}`);
    return true;
  }, rotulo);
}

test('validador livros-estante: aceita a estante da semente e recusa ausências, vazio, leitor aberto e marcadores B.7', () => {
  const def = TELAS['livros-estante'];
  assert.ok(def, 'tela livros-estante ausente');
  const escopo = linhasEstante();
  const todas = [...linhasCabecalho(), ...escopo];
  def.validar(escopo, {lado: 'fiel', todas});
  def.validar(escopo, {lado: 'porte'});
  esperaErro(() => def.validar(escopo.filter((l) => l.attrs?.id !== 'livros-grid'), {lado: 'fiel', todas}), [/livros-grid/], 'estante: recusa grade ausente');
  esperaErro(() => def.validar(escopo.filter((l) => l.texto !== 'Continuar'), {lado: 'fiel', todas}), [/Continuar/], 'estante: recusa botão Continuar ausente');
  esperaErro(() => def.validar(escopo.filter((l) => l.texto !== '4%'), {lado: 'fiel', todas}), [/4%/], 'estante: recusa progresso ausente');
  esperaErro(() => def.validar(escopo.filter((l) => l.attrs?.id !== 'livros-arxiv-link'), {lado: 'fiel', todas}), [/livros-arxiv-link/], 'estante: recusa campo arXiv ausente');
  const comPlaceholderCortado = escopo.map((l) => (l.attrs?.id === 'livros-arxiv-link' ? {...l, attrs: {...l.attrs, placeholder: 'Link ou número, como 1706.0376'}} : l));
  esperaErro(() => def.validar(comPlaceholderCortado, {lado: 'fiel', todas}), [/1706\.03762/], 'estante: recusa placeholder cortado');
  const vazio = [...escopo.filter((l) => !String(l.caminho).includes('article')),
    linha('body>main:nth-of-type(1)>section:nth-of-type(1)>div:nth-of-type(1)>div:nth-of-type(1)', 'div', 'Nenhum livro ainda', {})];
  esperaErro(() => def.validar(vazio, {lado: 'fiel', todas: [...linhasCabecalho(), ...vazio]}), [/Nenhum livro ainda|article/], 'estante: recusa estante vazia');
  const comLeitor = [...escopo, linha('body>main:nth-of-type(1)>section:nth-of-type(1)>div:nth-of-type(2)>section:nth-of-type(1)>div:nth-of-type(1)>button:nth-of-type(1)', 'button', '', {'aria-label': 'Voltar à estante'})];
  esperaErro(() => def.validar(comLeitor, {lado: 'fiel', todas: [...linhasCabecalho(), ...comLeitor]}), [/Voltar à estante|leitor/], 'estante: recusa leitor aberto');
  const comCaderno1 = todas.map((l) => (l.attrs?.id === 'review-tab' ? {...l, attrs: {...l.attrs, 'aria-label': 'Abrir o Caderno de revisão — 1 item', title: 'Abrir o Caderno de revisão — 1 item'}} : l));
  esperaErro(() => def.validar(escopo, {lado: 'fiel', todas: comCaderno1}), [/Caderno/], 'estante: recusa Caderno 1 no rótulo da aba');
  const comSelo = [...todas, linha('body>header:nth-of-type(1)>div:nth-of-type(1)>div:nth-of-type(2)>button:nth-of-type(4)>span:nth-of-type(1)', 'span', '1', {id: 'review-count'})];
  esperaErro(() => def.validar(escopo, {lado: 'porte', todas: comSelo}), [/selo|Caderno/], 'estante: recusa selo Caderno 1');
  const comAgora = [...todas, linha('body>header:nth-of-type(1)>div:nth-of-type(1)>div:nth-of-type(3)>button:nth-of-type(1)>span:nth-of-type(3)', 'span', '· agora: Fazer o exercício 1.2 (f(3))', {})];
  esperaErro(() => def.validar(escopo, {lado: 'fiel', todas: comAgora}), [/agora/], 'estante: recusa Plano · agora');
  const comB7 = [...todas, linha('body>header', 'span', 'Simulado sintético B.7', {})];
  esperaErro(() => def.validar(escopo, {lado: 'fiel', todas: comB7}), [/B\.7/], 'estante: recusa marcador B.7');
});

test('validador livros-leitura: aceita o leitor da semente e recusa ausências, página errada e marcadores B.7', () => {
  const def = TELAS['livros-leitura'];
  assert.ok(def, 'tela livros-leitura ausente');
  const escopo = linhasLeitura().filter((l) => !String(l.caminho).includes('aside'));
  const todas = [...linhasCabecalho(), ...linhasLeitura()];
  def.validar(escopo, {lado: 'fiel', todas});
  def.validar(escopo, {lado: 'porte'});
  esperaErro(() => def.validar(escopo.filter((l) => l.tag !== 'canvas'), {lado: 'fiel', todas}), [/canvas/], 'leitura: recusa canvas ausente');
  esperaErro(() => def.validar(escopo.filter((l) => l.texto !== 'Guardar trecho'), {lado: 'fiel', todas}), [/Guardar trecho/], 'leitura: recusa Guardar trecho ausente');
  esperaErro(() => def.validar(escopo.filter((l) => l.texto !== '1 / 2'), {lado: 'fiel', todas}), [/1 \/ 2/], 'leitura: recusa contagem da seção ausente');
  esperaErro(() => def.validar(escopo.filter((l) => l.attrs?.['aria-label'] !== 'Voltar à estante'), {lado: 'fiel', todas}), [/Voltar à estante/], 'leitura: recusa botão Voltar ausente');
  esperaErro(() => def.validar(escopo.filter((l) => l.texto !== '1 · Capítulo 1 — Funções'), {lado: 'fiel', todas}), [/Capítulo 1 — Funções/], 'leitura: recusa título do capítulo ausente');
  esperaErro(() => def.validar(escopo.map((l) => (l.texto === 'p. 1 / 12' ? {...l, texto: 'p. 2 / 12'} : l)), {lado: 'fiel', todas}), [/p\. 1 \/ 12/], 'leitura: recusa página 2 no lugar da 1');
  const comCaderno1 = todas.map((l) => (l.attrs?.id === 'review-tab' ? {...l, attrs: {...l.attrs, 'aria-label': 'Abrir o Caderno de revisão — 1 item'}} : l));
  esperaErro(() => def.validar(escopo, {lado: 'fiel', todas: comCaderno1}), [/Caderno/], 'leitura: recusa Caderno 1');
  const comB7 = [...todas, linha('body>header', 'span', 'Plano sintético da prova B.7.', {})];
  esperaErro(() => def.validar(escopo, {lado: 'porte', todas: comB7}), [/B\.7/], 'leitura: recusa marcador B.7');
});

test('validador livros-indice: aceita o sumário de 7 seções do índice e recusa seção ausente, contagem errada e B.7', () => {
  const def = TELAS['livros-indice'];
  assert.ok(def, 'tela livros-indice ausente');
  const escopo = linhasIndice();
  const todas = [...linhasCabecalho(), ...escopo];
  def.validar(escopo, {lado: 'fiel', todas});
  def.validar(escopo, {lado: 'porte'});
  esperaErro(() => def.validar(escopo.filter((l) => l.attrs?.role !== 'region' || l.attrs?.['aria-label'] !== 'Sumário'), {lado: 'fiel', todas}), [/Sumário/], 'índice: recusa popover do sumário ausente');
  esperaErro(() => def.validar(escopo.filter((l) => l.texto !== 'Respostas dos exercícios'), {lado: 'fiel', todas}), [/Respostas dos exercícios/], 'índice: recusa última seção ausente');
  const semTitulo = escopo.map((l) => (l.attrs?.title === 'Leu até a página 1, passo 1' ? {...l, attrs: {}} : l));
  esperaErro(() => def.validar(semTitulo, {lado: 'fiel', todas: [...linhasCabecalho(), ...semTitulo]}), [/Leu até a página 1, passo 1/], 'índice: recusa marcação da leitura ausente');
  const comSeis = escopo.filter((l) => !String(l.caminho).includes('button:nth-of-type(7)') && l.texto !== SECOES[6].titulo && l.texto !== '12');
  esperaErro(() => def.validar(comSeis, {lado: 'fiel', todas: [...linhasCabecalho(), ...comSeis]}), [/recebido 6|7/], 'índice: recusa 6 entradas');
  const comB7 = [...todas, linha('body>header', 'span', 'Simulado sintético B.7', {})];
  esperaErro(() => def.validar(escopo, {lado: 'fiel', todas: comB7}), [/B\.7/], 'índice: recusa marcador B.7');
});

test('validador livros-arxiv: aceita o formulário do arXiv e recusa placeholder cortado, erro visível e B.7', () => {
  const def = TELAS['livros-arxiv'];
  assert.ok(def, 'tela livros-arxiv ausente');
  const escopo = linhasArxiv();
  const todas = [...linhasCabecalho(), ...escopo];
  def.validar(escopo, {lado: 'fiel', todas});
  def.validar(escopo, {lado: 'porte'});
  esperaErro(() => def.validar(escopo.filter((l) => l.attrs?.id !== 'livros-arxiv-link'), {lado: 'fiel', todas}), [/livros-arxiv-link/], 'arxiv: recusa campo ausente');
  const cortado = escopo.map((l) => (l.attrs?.id === 'livros-arxiv-link' ? {...l, attrs: {...l.attrs, placeholder: 'Link ou número, como 1706.0376'}} : l));
  esperaErro(() => def.validar(cortado, {lado: 'fiel', todas}), [/1706\.03762/], 'arxiv: recusa placeholder cortado');
  esperaErro(() => def.validar(escopo.filter((l) => l.texto !== 'Paper do arXiv'), {lado: 'fiel', todas}), [/Paper do arXiv/], 'arxiv: recusa rótulo ausente');
  const comErro = [...escopo, linha('body>main:nth-of-type(1)>section:nth-of-type(1)>div:nth-of-type(2)', 'p', 'Não é um link do arXiv. Cole o endereço (arxiv.org/abs/…) ou o número.', {role: 'alert'})];
  esperaErro(() => def.validar(comErro, {lado: 'fiel', todas: [...linhasCabecalho(), ...comErro]}), [/arxiv/], 'arxiv: recusa erro visível');
  const comB7 = [...todas, linha('body>header', 'span', 'Plano sintético B.7', {})];
  esperaErro(() => def.validar(escopo, {lado: 'porte', todas: comB7}), [/B\.7/], 'arxiv: recusa marcador B.7');
});

test('escopos do sumário e do arXiv acham o popover/form e recusam despejo sem eles nomeando recebido e esperado', () => {
  const defIndice = TELAS['livros-indice'];
  const defArxiv = TELAS['livros-arxiv'];
  assert.ok(defIndice && defArxiv, 'telas do índice/arXiv presentes');
  const linhasInd = linhasIndice();
  const pop = 'body>main:nth-of-type(1)>section:nth-of-type(1)>div:nth-of-type(1)>section:nth-of-type(1)>div:nth-of-type(4)';
  assert.equal(defIndice.escopo.achar(linhasInd), pop, 'escopo do sumário acha o popover');
  assert.throws(() => defIndice.escopo.achar([linha('body', 'body', '', {})]), (erro) => {
    assert.match(erro.message, /recebido/);
    assert.match(erro.message, /esperado/);
    return true;
  });
  const linhasArx = linhasArxiv();
  const form = 'body>main:nth-of-type(1)>section:nth-of-type(1)>div:nth-of-type(1)>div:nth-of-type(1)>form:nth-of-type(1)';
  assert.equal(defArxiv.escopo.achar(linhasArx), form, 'escopo do arXiv acha o form');
  assert.throws(() => defArxiv.escopo.achar([linha('body', 'body', '', {})]), (erro) => {
    assert.match(erro.message, /recebido/);
    assert.match(erro.message, /esperado/);
    return true;
  });
});
