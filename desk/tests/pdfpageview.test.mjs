import test from 'node:test';
import {ptText, enText} from './pt-text.mjs';
import assert from 'node:assert/strict';
import pdfPage from '../src/generated/pdfpageview.core.js';
import {
  panelShellNode, rotateBtnNode, dividerNode, viewportNode, highlightSegmentNodes,
  failReason, failText, pdfFailKind, pdfFailText, prepareFailText, renderFailText, pageAria, rotateToast,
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
