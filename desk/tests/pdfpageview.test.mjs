import test from 'node:test';
import {ptText, enText} from './pt-text.mjs';
import assert from 'node:assert/strict';
import pdfPage from '../src/generated/pdfpageview.core.js';
import {
  panelShellNode, rotateBtnNode, dividerNode, viewportNode, highlightSegmentNodes, highlightNode,
  failReason, failText, pdfFailKind, pdfFailText, prepareFailText, renderFailText, pageAria, rotateToast,
  printedStatusText, printedSavedOffsetText, printedCurrentText, printedRowNode,
  printedOwnHint, printedNoApiHint, printedInvalidText, printedNotFoundText, printedBadOffsetText, printedFoundText,
  dropHintText, dropOpeningText, dropOpenedText, dropUnavailableText, dropInvalidText,
  optionNodes, collapseBtnNode,
} from '../src/pdf/pdf-page-view.mjs';
import {build, childrenOf, renderChildren, renderInto} from '../src/view-host.mjs';

/* Domínio no núcleo Bend (#720/ADR 0003): rotação e segmentos de destaque
   como dado. Markup (a moldura do leitor): aplicador JS
   (`src/pdf/pdf-page-view.mjs`), pinado aqui por assert de DOM e, na árvore
   inteira, por `pdfpageview-caracterizacao.test.mjs`. */

/* DOM falso mínimo: só o que o aplicador usa (o fragmento "puxa" os filhos
   do holder, como no DOM de verdade). Mesmo desenho do `pdfview.test.mjs`. */
class FakeNode {
  constructor(tag) {
    this.tag = tag;
    this.children = [];
    this.attrs = new Map();
    this.dataset = {};
    this.listeners = new Map();
    this.text = '';
  }
  append(...nodes) {
    for (const node of nodes) {
      if (node.tag === '#frag') {
        this.append(...node.children);
        continue;
      }
      this.children.push(node);
    }
  }
  setAttribute(name, value) {
    this.attrs.set(name, String(value));
  }
  replaceChildren(...nodes) {
    this.children = [];
    this.append(...nodes);
  }
  addEventListener(event, fn) {
    this.listeners.set(event, fn);
  }
}

globalThis.document = {
  createElement: (tag) => new FakeNode(tag),
  createTextNode: (text) => Object.assign(new FakeNode('#text'), {text: String(text)}),
  createDocumentFragment: () => new FakeNode('#frag'),
};

const attr = (node, name) => node.attrs.get(name);
// Attr do nó cru (o `build` transforma `on:*` em listener, não em atributo).
const rawAttr = (node, name) => {
  for (let cur = node.attrs; cur && cur.$ === 'Con'; cur = cur.tail) {
    if (cur.head.name === name) return ptText(cur.head.value);
  }
  return undefined;
};
const shell = (patch = {}) => ({
  label: 'Enunciado',
  options: [{name: 'Limites.pdf', path: '/x/Limites.pdf'}],
  path: '/x/Limites.pdf',
  minimized: false,
  findOpen: false,
  rotation: 0,
  ...patch,
});
const kidsOf = (node) => childrenOf(node.kids);
const tituloCru = (patch) => kidsOf(panelShellNode(shell(patch)))[0];

test('panelShell monta a section: barra única, palco, busca, menu e faixa recolhida', () => {
  const node = panelShellNode(shell());
  assert.equal(node.$, 'ViewEl');
  assert.equal(node.tag, 'section');
  const built = build(node, {});
  assert.equal(attr(built, 'class'), 'pdf-panel');
  assert.equal(attr(built, 'aria-label'), 'Enunciado');
  assert.equal(attr(built, 'tabindex'), '0');
  const classes = built.children.map((kid) => attr(kid, 'class'));
  assert.deepEqual(classes, ['pdf-title', 'pdf-stage', 'pdf-find', 'pdf-more-pop', 'pdf-restore']);
});

test('titleBar: uma linha com rótulo, material, voltar, pager, busca e mais opções', () => {
  const built = build(tituloCru(), {});
  assert.equal(attr(built, 'class'), 'pdf-title');
  assert.equal(built.children.length, 7);
  assert.deepEqual(built.children.map((kid) => attr(kid, 'class')), [
    undefined, 'pdf-select', 'back icon-btn', 'pager', 'page-number',
    'find-toggle icon-btn', 'more icon-btn',
  ]);
  assert.equal(built.children[0].tag, 'strong');
  assert.equal(built.children[0].children[0].text, 'Enunciado');
  const [, select, back, pager, page, toggle, more] = built.children;
  assert.equal(attr(select, 'aria-label'), 'Documento de Enunciado');
  assert.equal(attr(back, 'data-icon'), 'chevronLeft');
  assert.equal(attr(back, 'title'), 'Voltar à página anterior');
  assert.equal(attr(back, 'aria-label'), 'Voltar à página anterior de Enunciado');
  assert.equal(attr(back, 'hidden'), '');
  assert.equal(rawAttr(kidsOf(tituloCru())[3], 'on:click'), 'OpenPager');
  assert.equal(attr(pager, 'aria-label'), 'Página 1 de 1');
  assert.deepEqual(pager.children.map((kid) => attr(kid, 'class')), ['pager-current', 'page-total']);
  assert.equal(attr(page, 'type'), 'number');
  assert.equal(attr(page, 'min'), '1');
  assert.equal(attr(page, 'value'), '1');
  assert.equal(attr(page, 'aria-label'), 'Página 1 de 1');
  assert.equal(attr(page, 'hidden'), '');
  assert.equal(attr(toggle, 'data-icon'), 'search');
  assert.equal(attr(toggle, 'aria-pressed'), 'false');
  assert.equal(attr(more, 'data-icon'), 'more');
  assert.equal(attr(more, 'title'), 'Mais opções');
  assert.equal(attr(more, 'aria-label'), 'Mais opções de Enunciado');
  assert.equal(attr(more, 'aria-expanded'), 'false');
  assert.equal(rawAttr(kidsOf(tituloCru())[6], 'on:click'), 'ToggleMore');
  const searching = build(tituloCru({findOpen: true}), {});
  assert.equal(attr(searching.children[5], 'aria-pressed'), 'true');
});

test('moreMenu: seis itens, com zoom e marcadores; nasce fechado', () => {
  const built = build(kidsOf(panelShellNode(shell()))[3], {});
  assert.equal(attr(built, 'class'), 'pdf-more-pop');
  assert.equal(attr(built, 'hidden'), '');
  assert.equal(attr(built, 'aria-label'), 'Mais opções de Enunciado');
  assert.deepEqual(built.children.map((kid) => attr(kid, 'class')), [
    'page-shot more-item', 'more-zoom', 'invert more-item',
    'rotate more-item', 'nav more-item', 'collapse more-item',
  ]);
  const text = (node) => node.children.map((kid) => ptText(kid.text ?? '')).join('');
  assert.equal(text(built.children[0]), 'Capturar página');
  assert.equal(attr(built.children[0], 'data-icon'), 'camera');
  assert.equal(text(built.children[2]), 'Página escura');
  assert.equal(attr(built.children[2], 'aria-label'), 'Página escura');
  assert.equal(text(built.children[3]), 'Girar');
  assert.equal(text(built.children[4]), 'Sumário e favoritos');
  assert.equal(attr(built.children[4], 'data-icon'), 'bookmark');
  assert.equal(text(built.children[5]), 'Minimizar este leitor');
  const zoom = built.children[1].children[1];
  assert.deepEqual(zoom.children.map((kid) => attr(kid, 'class')), ['out icon-btn', 'zoom-label', 'in icon-btn', 'fit more-zoom-fit']);
  assert.equal(attr(zoom.children[0], 'aria-label'), 'Diminuir zoom');
  assert.equal(attr(zoom.children[2], 'aria-label'), 'Aumentar zoom');
  assert.equal(attr(zoom.children[3], 'aria-label'), 'Ajustar à largura');
  assert.equal(ptText(zoom.children[3].children[0].text), 'Largura');
  assert.equal(zoom.children[1].children.length, 0);
  const minimized = build(kidsOf(panelShellNode(shell({minimized: true})))[3], {});
  assert.equal(attr(minimized.children[5], 'aria-pressed'), 'true');
  assert.equal(attr(minimized.children[5], 'data-icon'), 'chevronUp');
  assert.equal(text(minimized.children[5]), 'Restaurar este leitor');
});

test('restoreBtn: a faixa do leitor recolhido mostra o rótulo e reabre', () => {
  const raw = kidsOf(panelShellNode(shell({label: 'Formulário & apoio'})))[4];
  const built = build(raw, {});
  assert.equal(attr(built, 'class'), 'pdf-restore');
  assert.equal(attr(built, 'aria-label'), 'Abrir o leitor Formulário & apoio');
  assert.equal(attr(built.children[0], 'data-icon'), 'chevronLeft');
  assert.equal(built.children[1].children[0].text, 'Formulário & apoio');
  assert.equal(rawAttr(raw, 'on:click'), 'ToggleCollapse');
});

test('rotateBtn: um botão por leitor, com a orientação corrente no title/aria', () => {
  const built = build(rotateBtnNode('Enunciado', 90), {});
  assert.equal(attr(built, 'class'), 'rotate more-item');
  assert.equal(attr(built, 'data-icon'), 'rotateCw');
  assert.equal(attr(built, 'title'), 'Girar 90° — orientação atual: 90°');
  assert.equal(attr(built, 'aria-label'), 'Girar página de Enunciado (atual: 90°)');
  assert.equal(rawAttr(rotateBtnNode('Enunciado', 0), 'on:click'), 'Rotate');
});

test('rotação: ciclo 0→90→180→270→0, validação e normalização do núcleo', () => {
  assert.equal(pdfPage.rotationStep(), 90);
  assert.equal(pdfPage.rotationNext(0), 90);
  assert.equal(pdfPage.rotationNext(90), 180);
  assert.equal(pdfPage.rotationNext(180), 270);
  assert.equal(pdfPage.rotationNext(270), 0);
  for (const ok of [0, 90, 180, 270]) assert.equal(pdfPage.rotationValid(ok), true);
  for (const bad of [45, 360]) assert.equal(pdfPage.rotationValid(bad), false);
  assert.equal(pdfPage.rotationNormalize(270), 270);
  assert.equal(pdfPage.rotationNormalize(45), 0);
  assert.equal(ptText(rotateToast(180)), 'Orientação: 180°');
});

test('select da biblioteca: opção vazia, nome/path, selected e "Abrir PDF…" no fim', () => {
  const built = build(kidsOf(tituloCru())[1], {});
  assert.equal(built.children.length, 3);
  assert.equal(attr(built.children[0], 'value'), '');
  assert.equal(built.children[0].children[0].text, 'Nenhum material');
  assert.equal(attr(built.children[1], 'value'), '/x/Limites.pdf');
  assert.equal(attr(built.children[1], 'selected'), '');
  assert.equal(built.children[1].children[0].text, 'Limites.pdf');
  assert.equal(attr(built.children[2], 'value'), '__open__');
  assert.equal(built.children[2].children[0].text, 'Abrir PDF…');
  const other = build(kidsOf(tituloCru({path: '/y/Outro.pdf'}))[1], {});
  assert.equal(attr(other.children[1], 'selected'), undefined);
});

test('findForm: form escondido, input e contador escondido', () => {
  const raw = kidsOf(panelShellNode(shell()))[2];
  const built = build(raw, {});
  assert.equal(built.tag, 'form');
  assert.equal(attr(built, 'class'), 'pdf-find');
  assert.equal(attr(built, 'hidden'), '');
  assert.equal(rawAttr(raw, 'on:submit'), 'Find');
  const input = built.children[0], count = built.children[1], button = built.children[2];
  assert.equal(attr(input, 'placeholder'), 'Buscar neste PDF…');
  assert.equal(attr(input, 'aria-label'), 'Buscar em Enunciado');
  assert.equal(attr(count, 'class'), 'find-count');
  assert.equal(attr(count, 'hidden'), '');
  assert.equal(button.children[0].text, 'Buscar');
});

test('stage e divider preservam o contrato do smoke (sem rodapé)', () => {
  const stage = build(kidsOf(panelShellNode(shell()))[1], {});
  assert.deepEqual(stage.children.map((kid) => attr(kid, 'class')), ['pdf-viewport']);
  const div = build(dividerNode(), {});
  assert.equal(attr(div, 'class'), 'pdf-divider');
  assert.equal(attr(div, 'role'), 'separator');
  assert.equal(attr(div, 'tabindex'), '0');
  assert.equal(attr(div, 'aria-label'), 'Redimensionar leitores de PDF');
});

test('viewport: vazio mostra o placeholder, pronto monta o documento', () => {
  const page = {n: 2, width: '612px', height: '792px'};
  const doc = build(viewportNode({$: 'PdfReady'}, [page]), {});
  assert.equal(attr(doc, 'class'), 'pdf-document');
  assert.equal(doc.children.length, 1);
  assert.equal(attr(doc.children[0], 'class'), 'pdf-page');
  assert.equal(attr(doc.children[0], 'data-page'), '2');
  assert.equal(attr(doc.children[0], 'style'), 'width:612px;height:792px');
  assert.equal(attr(build(viewportNode({$: 'PdfEmpty'}), {}), 'class'), 'pdf-placeholder');
  assert.equal(viewportNode({$: 'PdfLoading'}), null);
  const calls = [];
  const panel = build(viewportNode({$: 'PdfFailed', reason: 'arquivo removido'}), {OpenFile: () => calls.push('OpenFile')});
  assert.equal(attr(panel, 'class'), 'pdf-failed');
  assert.equal(attr(panel, 'role'), 'alert');
  assert.equal(panel.children[0].tag, 'p');
  assert.match(panel.children[0].children[0].text, /arquivo removido/);
  const retry = panel.children[1];
  assert.equal(retry.tag, 'button');
  assert.equal(attr(retry, 'class'), 'pdf-failed-open');
  assert.match(retry.children[0].text, /Abrir outro/);
  retry.listeners.get('click')();
  assert.deepEqual(calls, ['OpenFile']);
});

test('erro de abertura: motivo curto e mensagem dentro de 80 caracteres', () => {
  assert.equal(ptText(failReason('  Invalid PDF structure.  ')), 'Invalid PDF structure.');
  const message = ptText(failText('x'.repeat(200)));
  assert.ok([...message].length <= 80, `mensagem com ${[...message].length} caracteres`);
  assert.match(message, /^Não foi possível abrir: /);
});

/* Falha de abertura classificada (#falhas, cenário 4): a tela mostra a frase
   do catálogo com a saída (abrir outro material), nunca o erro cru do
   pdf.js/Node — senha, arquivo sumido, PDF inválido ou vazio, e o resto. */
test('pdfFailKind classifica senha, arquivo sumido, inválido e desconhecido', () => {
  const named = (name, message) => Object.assign(new Error(message), {name});
  assert.equal(pdfFailKind(named('PasswordException', 'No password given')), 'password');
  assert.equal(pdfFailKind(new Error('Incorrect password')), 'password');
  assert.equal(pdfFailKind(new Error("ENOENT: no such file or directory, stat '/Users/ana/curso/a.pdf'")), 'missing');
  assert.equal(pdfFailKind(named('InvalidPDFException', 'Invalid PDF structure.')), 'invalid');
  assert.equal(pdfFailKind(new Error('Missing PDF header.')), 'invalid');
  assert.equal(pdfFailKind(new Error('something else entirely')), 'unknown');
  assert.equal(pdfFailKind(null), 'unknown');
});

test('pdfFailText diz o que aconteceu e o que fazer, em PT e EN, sem o erro cru', () => {
  const senha = new Error('No password given');
  assert.match(ptText(pdfFailText(senha)), /senha/, 'PT nomeia a senha');
  assert.match(enText(pdfFailText(senha)), /password/i, 'EN nomeia a senha');
  assert.doesNotMatch(ptText(pdfFailText(senha)), /No password given/, 'o cru não aparece');
  const sumido = new Error("ENOENT: no such file or directory, stat '/Users/ana/curso/a.pdf'");
  assert.match(ptText(pdfFailText(sumido)), /Não encontrei/, 'PT diz que sumiu');
  assert.match(enText(pdfFailText(sumido)), /not found/i, 'EN diz que sumiu');
  assert.doesNotMatch(ptText(pdfFailText(sumido)), /ENOENT|\/Users/, 'sem código cru nem caminho');
  const invalido = Object.assign(new Error('Invalid PDF structure.'), {name: 'InvalidPDFException'});
  assert.match(ptText(pdfFailText(invalido)), /não é um PDF válido/, 'PT diz que não é PDF válido');
  assert.match(ptText(pdfFailText(invalido)), /abra outro material/, 'PT diz o que fazer');
  assert.doesNotMatch(ptText(pdfFailText(invalido)), /Invalid PDF structure/, 'o cru do pdf.js não aparece');
  const outro = new Error('boom inesperado');
  assert.match(ptText(pdfFailText(outro)), /abra outro material/, 'o genérico também orienta');
  assert.doesNotMatch(ptText(pdfFailText(outro)), /boom inesperado/, 'o cru fica no log, não na tela');
});

test('failText passa adiante a mensagem já classificada', () => {
  const classified = pdfFailText(new Error('No password given'));
  assert.equal(failText(classified), classified, 'a view não embrulha a frase pronta de novo');
  assert.match(ptText(failText(classified)), /senha/);
});

/* Erro ao preparar/renderizar página (#falhas item 3): mesma regra da abertura
   — frase do catálogo com a saída, cru só no log; cancelamento segue mudo. */
test('prepareFailText e renderFailText dizem a saída sem o cru, em PT e EN', () => {
  const boom = new Error("Page dictionary kid reference points to wrong type of object. '/Users/ana/x.pdf'");
  assert.match(ptText(prepareFailText(boom)), /preparar este PDF/, 'PT orienta a abrir outro');
  assert.match(enText(prepareFailText(boom)), /prepare this PDF/i, 'EN orienta a abrir outro');
  assert.doesNotMatch(ptText(prepareFailText(boom)), /Page dictionary|\/Users/, 'o cru não aparece');
  const rendered = ptText(renderFailText(boom, 12));
  assert.match(rendered, /página 12/, 'PT nomeia a página');
  assert.match(rendered, /outra página|outro material/, 'PT dá a saída');
  assert.match(enText(renderFailText(boom, 12)), /page 12/i, 'EN nomeia a página');
  assert.doesNotMatch(rendered, /Page dictionary/, 'o cru fica no log');
});

test('cancelamento de renderização continua mudo nos dois helpers', () => {
  const cancelled = Object.assign(new Error('Rendering cancelled'), {name: 'RenderingCancelledException'});
  assert.equal(prepareFailText(cancelled), null);
  assert.equal(renderFailText(cancelled, 3), null);
});

test('pageAria: o pager e o campo dizem a página real, não o rótulo', () => {
  assert.equal(ptText(pageAria(2, 5)), 'Página 2 de 5');
});

const segmentos = (texto, dobrado, termo) => childrenOf(pdfPage.hlSegments(texto, dobrado, termo))
  .map((seg) => ({text: seg.text, hit: seg.hit}));

test('hlSegments: o núcleo devolve segmentos como dado, na ordem do texto', () => {
  assert.deepEqual(segmentos('abcabc', 'abcabc', 'ab'), [
    {text: 'ab', hit: true}, {text: 'c', hit: false}, {text: 'ab', hit: true}, {text: 'c', hit: false},
  ]);
  assert.deepEqual(segmentos('aaa', 'aaa', 'aa'), [{text: 'aa', hit: true}, {text: 'a', hit: false}]);
  assert.deepEqual(segmentos('Ação', 'acao', 'ca'), [
    {text: 'A', hit: false}, {text: 'çã', hit: true}, {text: 'o', hit: false},
  ]);
  assert.deepEqual(segmentos('abc', 'abc', 'zz'), [{text: 'abc', hit: false}]);
  assert.deepEqual(segmentos('abc', 'abc', ''), [{text: 'abc', hit: false}]);
});

test('segmentos viram nós do span: hit é <i class="pdf-hl">, o resto é texto', () => {
  // O host monta os filhos do span com `renderChildren` (nós DOM).
  const span = (text, folded, term) => {
    const el = new FakeNode('span');
    renderChildren(el, highlightSegmentNodes(pdfPage.hlSegments(text, folded, term)), {});
    return el;
  };
  const shape = (el) => el.children.map((kid) => kid.tag === '#text' ? kid.text : `[${attr(kid, 'class')}]${kid.children[0].text}`);
  assert.deepEqual(shape(span('abcabc', 'abcabc', 'ab')), ['[pdf-hl]ab', 'c', '[pdf-hl]ab', 'c']);
  assert.deepEqual(shape(span('aaa', 'aaa', 'aa')), ['[pdf-hl]aa', 'a']);
  assert.deepEqual(shape(span('Ação', 'acao', 'ca')), ['A', '[pdf-hl]çã', 'o']);
});

test('sem casamento, o span continua um nó de texto único', () => {
  for (const segs of [pdfPage.hlSegments('abc', 'abc', 'zz'), pdfPage.hlSegments('abc', 'abc', '')]) {
    const built = build({$: 'ViewEl', tag: 'div', attrs: {$: 'Nil'}, kids: {$: 'Con', head: highlightSegmentNodes(segs)[0], tail: {$: 'Nil'}}}, {});
    assert.equal(built.children.length, 1);
    assert.equal(built.children[0].tag, '#text');
    assert.equal(built.children[0].text, 'abc');
  }
});

test('renderInto aplica a moldura no viewport como o host faz', () => {
  const viewport = new FakeNode('div');
  renderInto(viewport, viewportNode({$: 'PdfReady'}, [
    {n: 1, width: '10px', height: '20px'},
    {n: 2, width: '10px', height: '20px'},
  ]));
  assert.equal(viewport.children.length, 1);
  assert.deepEqual(viewport.children[0].children.map((kid) => attr(kid, 'data-page')), ['1', '2']);
  renderInto(viewport, viewportNode({$: 'PdfEmpty'}));
  assert.equal(attr(viewport.children[0], 'class'), 'pdf-placeholder');
});

test('os handlers do painel vêm ligados na árvore (tabela do host)', () => {
  const handlers = {
    OpenFile() {}, ToggleFind() {}, PageShot() {}, ToggleCollapse() {}, ToggleInvert() {}, Rotate() {},
    NavBack() {}, ToggleNav() {}, ToggleMore() {},
    OpenDoc() {}, OpenPager() {}, GotoPage() {}, Prev() {}, Next() {}, ZoomOut() {}, ZoomIn() {},
    Fit() {}, Find() {},
  };
  const panel = build(panelShellNode(shell()), handlers);
  const [title, , form, menu, strip] = panel.children;
  assert.equal(title.children[1].listeners.get('change'), handlers.OpenDoc);
  assert.equal(title.children[2].listeners.get('click'), handlers.NavBack);
  assert.equal(title.children[3].listeners.get('click'), handlers.OpenPager);
  assert.equal(title.children[4].listeners.get('change'), handlers.GotoPage);
  assert.equal(title.children[5].listeners.get('click'), handlers.ToggleFind);
  assert.equal(title.children[6].listeners.get('click'), handlers.ToggleMore);
  const zoom = menu.children[1].children[1];
  assert.equal(menu.children[0].listeners.get('click'), handlers.PageShot);
  assert.equal(zoom.children[0].listeners.get('click'), handlers.ZoomOut);
  assert.equal(zoom.children[2].listeners.get('click'), handlers.ZoomIn);
  assert.equal(zoom.children[3].listeners.get('click'), handlers.Fit);
  assert.equal(menu.children[2].listeners.get('click'), handlers.ToggleInvert);
  assert.equal(menu.children[3].listeners.get('click'), handlers.Rotate);
  assert.equal(menu.children[4].listeners.get('click'), handlers.ToggleNav);
  assert.equal(menu.children[5].listeners.get('click'), handlers.ToggleCollapse);
  assert.equal(strip.listeners.get('click'), handlers.ToggleCollapse);
  assert.equal(form.listeners.get('submit'), handlers.Find);
});

/* Mutantes (#546): fronteiras do corte do motivo. */
test('failReason corta em 56 pontos de código, contando o emoji como um', () => {
  assert.equal(failReason('x'.repeat(55)).length, 55);
  assert.equal(failReason('x'.repeat(56)).length, 56);
  assert.equal(failReason('x'.repeat(57)), 'x'.repeat(56));
  const withEmoji = failReason(`${'a'.repeat(55)}😀bcdef`);
  assert.equal(withEmoji, `${'a'.repeat(55)}😀`, 'o code point 56 é o emoji inteiro');
  assert.equal(failReason(null), '');
  assert.equal(failReason(undefined), '');
  assert.equal(failReason(42), '42');
});

/* Mutantes (#546): a precedência da classe e as entradas que não são Error. */
test('pdfFailKind: senha vence sumiço, nome sozinho não classifica, texto cru classifica', () => {
  const named = (name, message) => Object.assign(new Error(message), {name});
  assert.equal(pdfFailKind(new Error('ENOENT: password protected')), 'password', 'senha é lida antes do sumiço');
  assert.equal(pdfFailKind(named('ENOENT', 'falhou ao abrir')), 'unknown', 'o nome não é lido para sumiço');
  assert.equal(pdfFailKind(named('MissingPDFException', 'estrutura')), 'invalid', 'MissingPDF pelo nome');
  assert.equal(pdfFailKind('ENOENT: no such file'), 'missing', 'string crua também classifica');
  assert.equal(pdfFailKind(undefined), 'unknown');
  assert.equal(pdfFailKind(42), 'unknown');
  assert.equal(pdfFailKind({name: 'PasswordException'}), 'password', 'objeto com nome de senha');
});

/* Mutantes (#546): os três modos do ajuste de numeração impressa. */
test('printedStatusText: rótulo do PDF vence, sinal do offset formata, resto é automático', () => {
  assert.equal(ptText(printedStatusText(true, {$: 'OffsetValue', negative: true, magnitude: 3})), 'Numeração do PDF');
  assert.equal(ptText(printedStatusText(false, {$: 'OffsetValue', negative: true, magnitude: 3})), 'Impressa = física - 3');
  assert.equal(ptText(printedStatusText(false, {$: 'OffsetValue', negative: false, magnitude: 2})), 'Impressa = física + 2');
  assert.equal(ptText(printedStatusText(false, {$: 'OffsetAuto'})), 'Sem ajuste (impressa = física)');
  assert.equal(ptText(printedStatusText(false, null)), 'Sem ajuste (impressa = física)');
  assert.equal(ptText(printedStatusText(false, undefined)), 'Sem ajuste (impressa = física)');
});

test('printedSavedOffsetText e printedCurrentText nomeiam o que foi salvo e a página', () => {
  assert.equal(ptText(printedSavedOffsetText({$: 'OffsetValue', negative: true, magnitude: 4})), 'Deslocamento -4 salvo.');
  assert.equal(ptText(printedSavedOffsetText({$: 'OffsetValue', negative: false, magnitude: 4})), 'Deslocamento +4 salvo.');
  assert.equal(ptText(printedSavedOffsetText({$: 'OffsetAuto'})), 'Numeração impressa no automático.');
  assert.equal(ptText(printedSavedOffsetText(null)), 'Numeração impressa no automático.');
  assert.equal(ptText(printedCurrentText('7')), 'Impressa: 7');
  assert.equal(ptText(printedCurrentText('')), 'Esta página não tem número impresso.');
});

/* Mutantes (#546): o miolo por estado, fora dos caminhos já pinados. */
test('viewportNode: estado desconhecido ou nulo é null; pronta monta as caixas', () => {
  assert.equal(viewportNode({$: 'OutraCoisa'}), null);
  assert.equal(viewportNode(null), null);
  assert.equal(viewportNode(undefined), null);
  const ready = viewportNode({$: 'PdfReady'}, [{n: 1, width: '612px', height: '792px'}, {n: 2, width: '612px', height: '792px'}]);
  const pages = kidsOf(ready);
  assert.equal(pages.length, 2);
  assert.equal(rawAttr(pages[0], 'data-page'), '1');
  assert.equal(rawAttr(pages[0], 'style'), 'width:612px;height:792px');
  assert.equal(rawAttr(pages[1], 'data-page'), '2');
  const noBoxes = viewportNode({$: 'PdfReady'}, null);
  assert.equal(kidsOf(noBoxes).length, 0, 'sem caixas a pronta é documento vazio');
  const failed = build(viewportNode({$: 'PdfFailed', reason: 'Invalid PDF structure.'}));
  assert.equal(attr(failed, 'role'), 'alert');
  assert.equal(failed.children[0].attrs.get('class'), 'pdf-failed-text');
});

/* Mutantes (#546): segmento vira nó nos dois formatos do núcleo. */
test('highlightNode e isHitSeg: hit booleano ou True do núcleo vira <i>, o resto é texto', () => {
  const hit = highlightNode('termo', true);
  assert.equal(hit.$, 'ViewEl');
  assert.equal(hit.tag, 'i');
  assert.equal(rawAttr(hit, 'class'), 'pdf-hl');
  const plain = highlightNode('termo', false);
  assert.equal(plain.$, 'ViewText');
  assert.equal(plain.text, 'termo');
  const nodes = highlightSegmentNodes({$: 'Con', head: {text: 'a', hit: true}, tail: {$:'Con', head: {text: 'b', hit: {$: 'True'}}, tail: { $: 'Con', head: {text: 'c', hit: {$: 'False'}}, tail: {$: 'Nil'}}}});
  assert.deepEqual(nodes.map((node) => node.$), ['ViewEl', 'ViewEl', 'ViewText']);
});

/* Mutantes (#546): opções da biblioteca sem lista e com seleção. */
test('optionNodes: sem biblioteca ficam a vazia e o Abrir no fim; seleção marca só a corrente', () => {
  const bare = optionNodes(null, '/x');
  assert.equal(bare.length, 2, 'vazia + abrir, nada no meio');
  const nodes = optionNodes([{name: 'A.pdf', path: '/a.pdf'}, {name: 'B.pdf', path: '/b.pdf'}], '/b.pdf');
  assert.equal(nodes.length, 4);
  assert.equal(rawAttr(nodes[1], 'selected'), undefined, 'A não é a corrente');
  assert.equal(rawAttr(nodes[2], 'selected'), '', 'B é a corrente');
  assert.equal(rawAttr(nodes[3], 'value'), '__open__', 'o Abrir fecha a lista');
  assert.equal(ptText(kidsOf(nodes[3])[0].text), 'Abrir PDF…');
});

test('collapseBtnNode: minimizado troca ícone e aria-pressed', () => {
  const open = collapseBtnNode(false);
  assert.equal(rawAttr(open, 'data-icon'), 'chevronDown');
  assert.equal(rawAttr(open, 'aria-pressed'), 'false');
  const shut = collapseBtnNode(true);
  assert.equal(rawAttr(shut, 'data-icon'), 'chevronUp');
  assert.equal(rawAttr(shut, 'aria-pressed'), 'true');
});

test('printedRowNode nasce escondida e aberta perde o hidden', () => {
  assert.equal(rawAttr(printedRowNode('Enunciado', false), 'hidden'), '');
  assert.equal(rawAttr(printedRowNode('Enunciado', true), 'hidden'), undefined);
});

/* Mutantes (#546): motivo ausente embrulha com o motivo vazio, sem texto inventado. */
test('failText sem motivo embrulha o vazio, nunca um texto substituto', () => {
  for (const missing of [null, undefined]) {
    const text = ptText(failText(missing));
    assert.match(text, /^Não foi possível abrir: /);
    assert.doesNotMatch(text, /Stryker/);
  }
});

/* Mutantes (#546): os avisos do controle de numeração e da soltura, um a um. */
test('rótulos da numeração impressa e da soltura são os do catálogo', () => {
  assert.equal(ptText(printedOwnHint()), 'Este PDF traz a própria numeração; o ajuste fica desligado.');
  assert.equal(ptText(printedNoApiHint()), 'Esta versão da Summa não guarda ajuste de numeração.');
  assert.equal(ptText(printedInvalidText()), 'Digite um rótulo ou número impresso.');
  assert.equal(ptText(printedNotFoundText()), 'Rótulo não encontrado neste PDF.');
  assert.equal(ptText(printedBadOffsetText()), 'Use um inteiro entre -1000000 e 1000000.');
  assert.equal(ptText(dropHintText('Enunciado')), 'Solte para abrir em Enunciado');
  assert.equal(ptText(dropOpeningText()), 'Abrindo o PDF…');
  assert.equal(ptText(dropOpenedText('Aula.pdf', 'Enunciado')), '“Aula.pdf” aberto em Enunciado.');
  assert.equal(ptText(dropUnavailableText()), 'Esta versão da Summa ainda não aceita PDF solto no leitor.');
  assert.equal(ptText(dropInvalidText()), 'Solte um arquivo PDF neste leitor.');
});

/* Mutantes (#546): opção sem nome nasce com texto vazio; não selecionada não ganha atributo. */
test('optionNodes: nome ausente é texto vazio e não selecionada só tem value', () => {
  const nodes = optionNodes([{path: '/x.pdf'}], '/outro.pdf');
  const option = nodes[1];
  assert.equal(kidsOf(option)[0].text, '', 'sem nome o texto é vazio');
  let attrCount = 0;
  for (let cur = option.attrs; cur && cur.$ === 'Con'; cur = cur.tail) attrCount += 1;
  assert.equal(attrCount, 1, 'só o value, nenhum selected inventado');
});

/* Mutantes (#546): as classes da moldura que a caracterização não conferia. */
test('moldura: barra, palco, busca e menu com as classes do contrato', () => {
  const panel = build(panelShellNode(shell({findOpen: true})));
  const [title, stage, form, menu] = panel.children;
  assert.equal(attr(title, 'class'), 'pdf-title');
  assert.equal(attr(stage, 'class'), 'pdf-stage');
  assert.equal(attr(stage.children[0], 'class'), 'pdf-viewport');
  assert.equal(attr(form, 'class'), 'pdf-find');
  assert.equal(attr(menu, 'class'), 'pdf-more-pop');
  assert.equal(attr(menu, 'role'), 'group');
  const zoom = menu.children[1];
  assert.equal(attr(zoom, 'class'), 'more-zoom');
  assert.equal(attr(zoom.children[0], 'class'), 'more-zoom-title');
  const pager = title.children[3];
  assert.equal(attr(pager.children[0], 'class'), 'pager-current');
  assert.equal(attr(pager.children[1], 'class'), 'page-total');
});

/* Mutantes (#546): a frase do achado, o divisor focável e os estados sem dado. */
test('printedFoundText nomeia o rótulo e a página física', () => {
  assert.equal(ptText(printedFoundText('7', 42)), 'Impressa 7 → página 42.');
});

test('dividerNode é separador focável com tabindex 0', () => {
  const divider = dividerNode();
  assert.equal(rawAttr(divider, 'tabindex'), '0');
  assert.equal(rawAttr(divider, 'role'), 'separator');
  assert.equal(rawAttr(divider, 'class'), 'pdf-divider');
});

test('viewportNode sem caixas, sem matéria e sem motivo nasce vazio de cada um', () => {
  assert.equal(kidsOf(viewportNode({$: 'PdfReady'})).length, 0, 'sem o argumento, nenhuma página');
  assert.doesNotMatch(JSON.stringify(viewportNode({$: 'PdfSheet'})), /Stryker/, 'matéria ausente não vira nome inventado');
  assert.doesNotMatch(JSON.stringify(viewportNode({$: 'PdfFailed'})), /Stryker/, 'motivo ausente não vira motivo inventado');
});

/* Mutantes (#546): segmento sem hit, sem texto ou nulo vira texto, nada quebra. */
test('highlightSegmentNodes tolera segmento sem hit, sem texto e nulo', () => {
  const list = (head, tail) => ({$: 'Con', head, tail});
  const nodes = highlightSegmentNodes(list({text: 'sem hit'}, list({}, list(null, {$: 'Nil'}))));
  assert.deepEqual(nodes.map((node) => node.$), ['ViewText', 'ViewText', 'ViewText']);
  assert.deepEqual(nodes.map((node) => node.text), ['sem hit', '', '']);
});
