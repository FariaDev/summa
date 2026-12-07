import test from 'node:test';
import assert from 'node:assert/strict';
import {aroundHistoryLayout, isHistoryAnchorActive, noteHistoryOwnScroll, pinnedAtTop, setHistoryAnchorScroller, setHistoryAnchorWanted, stopHistoryAnchor} from '../src/history/history-scroll-anchor.mjs';

/* #293: no topo do histórico, formatar a primeira bolha fazia a âncora ser a
   bolha seguinte (#149) e o crescimento da primeira virava rolagem: quem subia
   até o topo parava 8px abaixo. Um #messages de mentira com bolhas empilhadas
   (padding de 8px, como o da Mesa) basta para medir a conta, sem janela. */

function historicoFalso(alturas, scrollTop) {
  const scroller = {scrollTop, clientHeight: 600, style: {}, getBoundingClientRect: () => ({top: 0, bottom: 600})};
  const bolhas = alturas.map(altura => ({altura, isConnected: true}));
  for (const [i, bolha] of bolhas.entries()) {
    bolha.getBoundingClientRect = () => {
      const top = 8 + bolhas.slice(0, i).reduce((soma, b) => soma + b.altura, 0) - scroller.scrollTop;
      return {top, bottom: top + bolha.altura};
    };
  }
  Object.defineProperty(scroller, 'scrollHeight', {get: () => 16 + bolhas.reduce((soma, b) => soma + b.altura, 0)});
  return {scroller, bolhas, raiz: {children: bolhas}};
}

function comDocumento(raiz, run) {
  const anterior = {document: globalThis.document, raf: globalThis.requestAnimationFrame, caf: globalThis.cancelAnimationFrame};
  globalThis.document = {querySelector: seletor => (seletor === '#messages' ? raiz : null)};
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => {};
  try {
    setHistoryAnchorWanted(true);
    run();
  } finally {
    stopHistoryAnchor();
    setHistoryAnchorWanted(false);
    globalThis.document = anterior.document;
    globalThis.requestAnimationFrame = anterior.raf;
    globalThis.cancelAnimationFrame = anterior.caf;
  }
}

test('no topo, formatar a primeira bolha não tira o aluno do topo (#293)', () => {
  const {scroller, bolhas, raiz} = historicoFalso([120, 452, 84, 300, 300], 0);
  comDocumento(raiz, () => aroundHistoryLayout(scroller, () => { bolhas[0].altura = 128; }, bolhas[0]));
  assert.equal(scroller.scrollTop, 0, 'a primeira bolha cresceu 8px e o topo continua em 0');
});

test('no meio do histórico, a âncora continua segurando o que o aluno lê (#149)', () => {
  const {scroller, bolhas, raiz} = historicoFalso([120, 452, 84, 300, 300], 200);
  comDocumento(raiz, () => aroundHistoryLayout(scroller, () => { bolhas[0].altura = 128; }, bolhas[0]));
  assert.equal(scroller.scrollTop, 208, 'a bolha acima cresceu 8px e a vista desce junto');
});

test('retarget mantém a leitura dentro da última bolha quando todas começam acima da vista', () => {
  const {scroller, bolhas, raiz} = historicoFalso([120, 300, 1200], 40);
  comDocumento(raiz, () => {
    let nextFrame;
    globalThis.requestAnimationFrame = callback => { nextFrame = callback; return 1; };
    setHistoryAnchorScroller(() => scroller);
    try {
      aroundHistoryLayout(scroller, () => {}, bolhas[0]);
      scroller.scrollTop = 500;
      noteHistoryOwnScroll(scroller.scrollTop);
      nextFrame();
      bolhas[1].altura += 40;
      nextFrame();
      assert.equal(scroller.scrollTop, 540, 'o crescimento adiado acima da última bolha não desloca o texto');
      for (let i = 0; i < 5 && isHistoryAnchorActive(); i++) nextFrame();
      assert.equal(isHistoryAnchorActive(), false, 'o acompanhamento para quando o layout assenta');
    } finally {
      setHistoryAnchorScroller(null);
    }
  });
});

test('pinnedAtTop só vale com a rolagem parada no topo', () => {
  assert.equal(pinnedAtTop(0, 0), true);
  assert.equal(pinnedAtTop(0.4, 0), true);
  assert.equal(pinnedAtTop(0, 120), false, 'o aluno acabou de chegar ao topo rolando: a âncora decide');
  assert.equal(pinnedAtTop(120, 120), false);
});
