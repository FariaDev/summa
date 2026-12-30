// @ts-check
/* B.11 fatia própria de seleção de texto e tinta do leitor: o contrato
   testável sem GUI. Seleção → Citar: o snapshot do leitor real
   (`reader-selection.mjs`) normaliza o trecho e resolve página/caminho;
   o payload do Citar (`chat-quote.mjs`, pinado na fonte) anexa a origem
   `(arquivo, p. N)`, corta em 8000 e insere no rascunho do tutor como
   linhas `> ` (não envia). Tinta: a anotação digitada do diálogo
   (`pdf-notes.mjs`) sobre o shim real (`estudo-shim.mjs`) persiste na
   loja isolada e volta numa fábrica nova (matar e reabrir), com o
   caminho conferido contra a lista autorizada. O gesto real nos dois
   lados (1.5.3 isolada × porte, dois temas) se prova pelos scripts da
   fatia (`provar-tauri-b11sel.mjs`, `capturar-153-b11sel.mjs`) e a
   sonda `leitor-sel` do shim. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {readerSelectionSnapshot} from '../casca-real/src/pdf/reader-selection.mjs';
import {cropRect, formulaLike} from '../casca-real/src/pdf/pdf-quote.mjs';
import {criarMetodosEstudo} from '../casca-real/estudo-shim.mjs';
import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {modoDeProvaAceito} from './apoio-modos-prova.mjs';

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const ler = (/** @type {string} */ relativo) => readFileSync(path.join(RAIZ, relativo), 'utf8');
const PDF_PROVA = '/iso/material/livro-outline.pdf';
const OBSERVACAO = 'rever o teorema desta pagina';
const AGORA = Date.parse('2026-12-11T12:00:00-03:00');

/* ---- snapshot da seleção (DOM fake mínimo com a forma que o fiel lê) ---- */

/** @param {{texto: string, doRange?: string, colapsada?: boolean, dentro?: boolean}} opcoes */
function mundoSelecao({texto, doRange = texto, colapsada = false, dentro = true}) {
  const painel = {querySelector: (sel) => (sel === '.pdf-select' ? {value: PDF_PROVA} : null)};
  const paginaEl = {dataset: {page: '1'}};
  const camada = {
    closest: (sel) => (sel === '.pdf-panel' ? painel : sel === '.pdf-page' ? paginaEl : null),
  };
  const span = {closest: (sel) => (dentro && sel === '.textLayer' ? camada : null)};
  const noTexto = {nodeType: 3, parentElement: span};
  const range = {commonAncestorContainer: noTexto, toString: () => doRange};
  const selecao = {
    isCollapsed: colapsada, rangeCount: 1,
    getRangeAt: () => range, toString: () => texto,
  };
  return {defaultView: {getSelection: () => selecao}};
}

test('seleção: snapshot dentro do .textLayer normaliza espaços e resolve página, caminho e nome', () => {
  const doc = mundoSelecao({texto: 'Capitulo 1 Fundamentos\n- pagina   fisica 1'});
  assert.deepEqual(readerSelectionSnapshot(doc), {
    quote: 'Capitulo 1 Fundamentos - pagina fisica 1',
    page: 1, path: PDF_PROVA, name: 'livro-outline.pdf',
  });
});

test('seleção: linhas do PDF não se colam, e sem texto na seleção vale o range', () => {
  assert.equal(readerSelectionSnapshot(mundoSelecao({texto: 'no intervalo\nfechado', doRange: 'no intervalofechado'}))?.quote, 'no intervalo fechado');
  assert.equal(readerSelectionSnapshot(mundoSelecao({texto: '', doRange: 'trecho'}))?.quote, 'trecho');
});

test('seleção: colapsada, fora do textLayer ou só espaços devolve null', () => {
  assert.equal(readerSelectionSnapshot(mundoSelecao({texto: 'abc', colapsada: true})), null);
  assert.equal(readerSelectionSnapshot(mundoSelecao({texto: 'abc', dentro: false})), null);
  assert.equal(readerSelectionSnapshot(mundoSelecao({texto: '   \n  '})), null);
  assert.equal(readerSelectionSnapshot({defaultView: {getSelection: () => null}}), null);
});

/* ---- fórmula: o ramo que troca o texto pelo recorte da página ---- */

test('citar fórmula: formulaLike marca glifo matemático e retalhos; texto comum não', () => {
  assert.equal(formulaLike('Capitulo 1 Fundamentos - pagina fisica 1'), false);
  assert.equal(formulaLike('lim f(x) → 0'), true);
  assert.equal(formulaLike('f ( x ) ]\n= 1\n( x ) → 0'), true);
  assert.equal(formulaLike(''), false);
});

test('citar fórmula: cropRect recorta com folga na escala do canvas e recusa fora da página', () => {
  assert.deepEqual(
    cropRect({left: 110, top: 220, right: 310, bottom: 260}, {left: 100, top: 200, width: 600, height: 800}, 2),
    {x: 4, y: 24, width: 432, height: 112},
  );
  assert.equal(
    cropRect({left: 900, top: 220, right: 1000, bottom: 260}, {left: 100, top: 200, width: 600, height: 800}, 2),
    null,
  );
});

/* ---- payload do Citar no renderer fiel (a sonda/GUI prova o gesto) ---- */

test('citar: origem "(arquivo, p. N)", teto de 8000 e inserção como "> " no rascunho do tutor', () => {
  const fonte = ler('casca-real/src/chat/chat-quote.mjs');
  assert.ok(fonte.includes('(${file}, p. ${pdf.page})'), 'pdfQuote anexa a origem arquivo/página');
  assert.ok(fonte.includes('text.length>8000'), 'pdfQuote corta o texto em 8000');
  assert.ok(fonte.includes('`> ${line}`'), 'insertQuote prefixa cada linha com "> "');
  assert.ok(fonte.includes('replaceComposerRange(prompt,at,at,sep+text'), 'insertQuote escreve no fim do campo do composer, pelo editor');
  assert.ok(fonte.includes('composerField()'), 'o destino é o rascunho (composerField), não o envio');
  assert.ok(fonte.includes("addEventListener('mousedown'"), 'o mousedown captura a citação antes do clique');
  assert.ok(fonte.includes('quotePending=selectionQuoteOf'), 'a captura guarda o payload da seleção');
});

test('notas: o diálogo corta o trecho da seleção no teto do núcleo (maxQuote)', () => {
  const fonte = ler('casca-real/src/pdf/pdf-notes.mjs');
  assert.ok(
    fonte.includes('quote: info.quote.slice(0, Number(notesCore.maxQuote()))'),
    'selectionInfo fatia o snapshot no teto do núcleo',
  );
});

/* ---- tinta: anotação sobre o shim real, persistência após "reabrir" ---- */

/** Loja isolada em memória: o `pdf-notes.json` do runtime de prova. */
function criarMundoTinta() {
  const loja = new Map();
  const invoke = async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    if (comando === 'casca_estudo_ler') return loja.get(args.nome) ?? null;
    if (comando === 'casca_estudo_gravar') { loja.set(args.nome, args.texto); return null; }
    throw new Error(`invoke fake sem dono: ${comando} ${JSON.stringify(args)}`);
  };
  return {loja, invoke};
}

const depsTinta = (/** @type {ReturnType<typeof criarMundoTinta>} */ mundo) => ({
  invoke: mundo.invoke, nucleos, ajudantes,
  agora: () => AGORA,
  cursoAtual: () => ({id: 'curso-b1'}),
  sessaoAtual: () => ({conversationId: 'sessao-teste'}),
  caminhosAutorizados: () => [PDF_PROVA],
  pdfPartida: () => PDF_PROVA,
});

test('tinta: anotação com o trecho da seleção salva, persiste na loja e volta na reabertura', async () => {
  const mundo = criarMundoTinta();
  const estudo = criarMetodosEstudo(depsTinta(mundo));
  const selecao = readerSelectionSnapshot(mundoSelecao({texto: 'Capitulo 1 Fundamentos - pagina fisica 1'}));
  assert.ok(selecao);
  const salvo = await estudo.metodos.studyNotesSave({
    mode: 'add',
    item: {
      kind: 'note', quote: selecao.quote, note: OBSERVACAO,
      ref: {name: selecao.name, path: selecao.path, rel: selecao.name, page: selecao.page},
    },
  });
  assert.equal(salvo.items.length, 1);
  assert.equal(salvo.items[0].quote, 'Capitulo 1 Fundamentos - pagina fisica 1');
  assert.equal(salvo.items[0].note, OBSERVACAO);
  assert.equal(salvo.items[0].ref.path, PDF_PROVA);
  assert.equal(salvo.items[0].ref.page, 1);
  /* O arquivo isolado é a prova de disco do "matar e reabrir". */
  const bruto = JSON.parse(mundo.loja.get('pdf-notes.json'));
  assert.ok(Object.values(bruto).flat().some((item) => item.note === OBSERVACAO));
  /* Fábrica nova sobre a mesma loja: a tinta volta inteira. */
  const reaberto = criarMetodosEstudo(depsTinta(mundo));
  const lido = await reaberto.metodos.studyNotesRead({});
  assert.equal(lido.items.length, 1);
  assert.equal(lido.items[0].quote, salvo.items[0].quote);
  assert.equal(lido.items[0].note, OBSERVACAO);
  assert.equal(lido.items[0].id, salvo.items[0].id);
});

test('tinta: salvar sem painel (ref.path vazio) salva com a ref vazia, como na 1.5.3', async () => {
  /* Achado 4/P1 do editor: sem injeção do primeiro autorizado — a nota
     nasce sem material, como no `isAuthorizedRef` fiel. */
  const mundo = criarMundoTinta();
  const estudo = criarMetodosEstudo(depsTinta(mundo));
  const salvo = await estudo.metodos.studyNotesSave({
    mode: 'add',
    item: {kind: 'nota', quote: '', note: OBSERVACAO, ref: {name: '', rel: '', path: '', page: 1}},
  });
  assert.equal(salvo.items.length, 1);
  assert.equal(salvo.items[0].ref.path, '');
  assert.equal(salvo.items[0].ref.name, '');
});

test('tinta: ref vazia com lista vazia salva, como na fiel (isAuthorizedRef)', async () => {
  /* annotations.cjs: `if (!target) return true` — anotação sem material é
     válida; o shim recusava o vazio mesmo sem lista para injetar. */
  const mundo = criarMundoTinta();
  const estudo = criarMetodosEstudo({...depsTinta(mundo), caminhosAutorizados: () => []});
  const salvo = await estudo.metodos.studyNotesSave({
    mode: 'add',
    item: {kind: 'note', quote: '', note: OBSERVACAO, ref: {name: '', rel: '', path: '', page: 1}},
  });
  assert.equal(salvo.items.length, 1);
  assert.equal(salvo.items[0].ref.path, '');
});

test('tinta: caminho fora da lista autorizada é recusado pelo nome e nada grava', async () => {
  const mundo = criarMundoTinta();
  const estudo = criarMetodosEstudo(depsTinta(mundo));
  await assert.rejects(
    estudo.metodos.studyNotesSave({
      mode: 'add',
      item: {
        kind: 'note', quote: 'q', note: OBSERVACAO,
        ref: {name: 'cofre.pdf', rel: 'cofre.pdf', path: '/fora/do/cofre.pdf', page: 1},
      },
    }),
    /não está na biblioteca autorizada desta matéria/,
  );
  assert.equal(mundo.loja.has('pdf-notes.json'), false);
});

/* ---- costura da sonda de prova (o gesto real é dos scripts da fatia) ---- */

test('fiação: a factory do estudo recebe pdfs abertos + B.7, não só a lista B.7', () => {
  /* Regressão da fatia: `caminhosAutorizados: caminhosAutorizadosB7` deixava
     o material aberto fora da lista e o Salvar recusava annotUnauthorized;
     a fiel passa `allowed()` inteiro (services.cjs:118). */
  const shim = ler('casca-real/shim-boot.mjs');
  assert.ok(!shim.includes('caminhosAutorizados: caminhosAutorizadosB7,'), 'factory sem a lista estreita');
  const listaCheia = [...shim.matchAll(/caminhosAutorizados: \(\) => \[/g)];
  assert.ok(listaCheia.length >= 2, 'dep de config e factory com a lista cheia');
});

test('sonda leitor-sel: o Rust aceita o modo e o shim publica os marcos da seleção e da tinta', () => {
  assert.ok(modoDeProvaAceito('leitor-sel'), 'lado_prova_de aceita leitor-sel');
  const shim = ler('casca-real/shim-boot.mjs');
  assert.ok(shim.includes("modo === 'leitor-sel'"), 'a sonda despacha o modo leitor-sel');
  assert.ok(shim.includes('sondaLeitorSel'), 'a sonda se registra como sondaLeitorSel');
  for (const rotulo of ['sel-pronta', 'sel-botao', 'sel-draft', 'sel-enviou', 'tinta-dialogo', 'tinta-lista']) {
    assert.ok(shim.includes(rotulo), `payload ${rotulo} presente`);
  }
  for (const marco of ['sel-botao-ok', 'sel-citar-ok', 'sel-envio-ok', 'tinta-dialogo-ok', 'tinta-lista-ok']) {
    assert.ok(shim.includes(marco), `marco ${marco} presente`);
  }
});
