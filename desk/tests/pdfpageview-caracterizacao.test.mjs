import test from 'node:test';
import assert from 'node:assert/strict';
import pdfPage from '../src/generated/pdfpageview.core.js';
import {build, renderChildren} from '../src/view-host.mjs';
import {ptText} from './pt-text.mjs';

/* Caracterização da árvore do leitor de PDF (#720): antes de mover o markup
   do núcleo Bend para o aplicador JS (ADR 0003), este arquivo pina a árvore
   montada hoje — elemento, classe, atributos na ordem, texto traduzido e
   handler ligado — serializando o DOM falso que o `build` monta. A troca de
   implementação só pode manter estas strings iguais. */

/* DOM falso mínimo: o mesmo desenho do `pdfpageview.test.mjs`. */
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

const NOMES_DE_HANDLER = [
  'OpenDoc', 'OpenFile', 'ToggleFind', 'PageShot', 'ToggleCollapse', 'ToggleInvert', 'Rotate',
  'NavBack', 'ToggleNav', 'ToggleMore', 'OpenPager', 'GotoPage', 'ZoomOut', 'ZoomIn', 'Fit',
  'Find', 'GoPrinted', 'PrintedOffsetSave', 'PrintedOffsetAuto', 'Prev', 'Next',
];
const handlers = Object.fromEntries(NOMES_DE_HANDLER.map((nome) => [nome, function nomeDoHandler() {}]));
const nomeDoHandler = (fn) => NOMES_DE_HANDLER.find((nome) => handlers[nome] === fn) ?? '?';

/** Serializa o DOM falso: tag, atributos na ordem em que o build os escreveu
 * (valor já traduzido para pt-BR), handler por evento e filhos. */
function arvore(node, profundidade = 0) {
  const recuo = '  '.repeat(profundidade);
  if (node.tag === '#text') return `${recuo}${JSON.stringify(ptText(node.text))}`;
  const attrs = [...node.attrs.entries()].map(([nome, valor]) => `${nome}=${JSON.stringify(ptText(valor))}`).join(' ');
  const ligados = [...node.listeners.entries()].map(([evento, fn]) => `on:${evento}=${nomeDoHandler(fn)}`).join(' ');
  const cabeca = `${recuo}<${node.tag}${attrs ? ' ' + attrs : ''}${ligados ? ' ' + ligados : ''}>`;
  if (!node.children.length) return cabeca;
  return [cabeca, ...node.children.map((filho) => arvore(filho, profundidade + 1))].join('\n');
}

const listaBend = (itens) => itens.reduceRight((tail, head) => ({$: 'Con', head, tail}), {$: 'Nil'});
const shellBend = (patch = {}) => ({
  $: 'PdfShell',
  label: 'Enunciado',
  options: listaBend([{$: 'PdfOption', name: 'Limites.pdf', path: '/x/Limites.pdf'}]),
  path: '/x/Limites.pdf',
  minimized: false,
  findOpen: false,
  rotation: 0,
  ...patch,
});
const painel = (patch = {}) => build(pdfPage.panelShell(shellBend(patch)), handlers);
const miolo = (estado, caixas = []) => {
  const frame = pdfPage.viewport(estado, listaBend(caixas.map((caixa) => ({$: 'PdfPageBox', ...caixa}))));
  return frame.$ === 'Some' ? build(frame.value, handlers) : null;
};
const destaque = (texto, dobrado, termo) => {
  const span = new FakeNode('span');
  renderChildren(span, pdfPage.hlSegments(texto, dobrado, termo), {});
  return span;
};

test('caracterização: o painel inteiro (barra, palco, busca, menu e faixa)', () => {
  assert.equal(arvore(painel()), `<section class="pdf-panel" aria-label="Enunciado" tabindex="0">
  <div class="pdf-title">
    <strong>
      "Enunciado"
    <select class="pdf-select" aria-label="Documento de Enunciado" on:change=OpenDoc>
      <option value="">
        "Nenhum material"
      <option value="/x/Limites.pdf" selected="">
        "Limites.pdf"
      <option value="__open__">
        "Abrir PDF…"
    <button class="back icon-btn" aria-label="Voltar à página anterior de Enunciado" data-icon="chevronLeft" title="Voltar à página anterior" hidden="" on:click=NavBack>
    <button type="button" class="pager" aria-label="Página 1 de 1" on:click=OpenPager>
      <span class="pager-current">
      <span class="page-total">
    <input class="page-number" type="number" min="1" value="1" aria-label="Página 1 de 1" hidden="" on:change=GotoPage>
    <button class="find-toggle icon-btn" aria-label="Buscar em Enunciado" data-icon="search" title="Buscar" aria-pressed="false" on:click=ToggleFind>
    <button class="more icon-btn" aria-label="Mais opções de Enunciado" data-icon="more" title="Mais opções" aria-expanded="false" on:click=ToggleMore>
  <div class="pdf-stage">
    <div class="pdf-viewport">
  <form class="pdf-find" hidden="" on:submit=Find>
    <input placeholder="Buscar neste PDF…" aria-label="Buscar em Enunciado">
    <span class="find-count" hidden="">
    <button>
      "Buscar"
  <div class="pdf-more-pop" role="group" aria-label="Mais opções de Enunciado" hidden="">
    <button class="page-shot more-item" aria-label="Mandar esta página como imagem para o tutor" data-icon="camera" title="Mandar esta página como imagem para o tutor" on:click=PageShot>
      "Capturar página"
    <div class="more-zoom">
      <span class="more-zoom-title">
        "Zoom"
      <span class="more-zoom-ctl">
        <button class="out icon-btn" aria-label="Diminuir zoom" data-icon="minus" on:click=ZoomOut>
        <span class="zoom-label">
        <button class="in icon-btn" aria-label="Aumentar zoom" data-icon="plus" on:click=ZoomIn>
        <button type="button" class="fit more-zoom-fit" aria-label="Ajustar à largura" title="Ajustar à largura" on:click=Fit>
          "Largura"
    <button class="invert more-item" aria-label="Página escura" data-icon="contrast" title="Página escura: inverte o papel e o texto (figuras podem distorcer)" on:click=ToggleInvert>
      "Página escura"
    <button class="rotate more-item" aria-label="Girar página de Enunciado (atual: 0°)" data-icon="rotateCw" title="Girar 90° — orientação atual: 0°" on:click=Rotate>
      "Girar"
    <button class="nav more-item" aria-label="Sumário e favoritos de Enunciado" data-icon="bookmark" title="Sumário e favoritos" aria-expanded="false" on:click=ToggleNav>
      "Sumário e favoritos"
    <button class="collapse more-item" aria-label="Minimizar este leitor" data-icon="chevronDown" title="Minimizar este leitor" aria-pressed="false" on:click=ToggleCollapse>
      "Minimizar este leitor"
  <button class="pdf-restore" aria-label="Abrir o leitor Enunciado" title="Abrir o leitor Enunciado" on:click=ToggleCollapse>
    <span class="pdf-restore-icon" data-icon="chevronLeft">
    <span class="pdf-restore-label">
      "Enunciado"`);
  assert.equal(arvore(painel({minimized: true, findOpen: true, options: {$: 'Nil'}, path: '', rotation: 90})), `<section class="pdf-panel minimized" aria-label="Enunciado" tabindex="0">
  <div class="pdf-title">
    <strong>
      "Enunciado"
    <select class="pdf-select" aria-label="Documento de Enunciado" on:change=OpenDoc>
      <option value="">
        "Nenhum material"
      <option value="__open__">
        "Abrir PDF…"
    <button class="back icon-btn" aria-label="Voltar à página anterior de Enunciado" data-icon="chevronLeft" title="Voltar à página anterior" hidden="" on:click=NavBack>
    <button type="button" class="pager" aria-label="Página 1 de 1" on:click=OpenPager>
      <span class="pager-current">
      <span class="page-total">
    <input class="page-number" type="number" min="1" value="1" aria-label="Página 1 de 1" hidden="" on:change=GotoPage>
    <button class="find-toggle icon-btn" aria-label="Buscar em Enunciado" data-icon="search" title="Buscar" aria-pressed="true" on:click=ToggleFind>
    <button class="more icon-btn" aria-label="Mais opções de Enunciado" data-icon="more" title="Mais opções" aria-expanded="false" on:click=ToggleMore>
  <div class="pdf-stage">
    <div class="pdf-viewport">
  <form class="pdf-find" hidden="" on:submit=Find>
    <input placeholder="Buscar neste PDF…" aria-label="Buscar em Enunciado">
    <span class="find-count" hidden="">
    <button>
      "Buscar"
  <div class="pdf-more-pop" role="group" aria-label="Mais opções de Enunciado" hidden="">
    <button class="page-shot more-item" aria-label="Mandar esta página como imagem para o tutor" data-icon="camera" title="Mandar esta página como imagem para o tutor" on:click=PageShot>
      "Capturar página"
    <div class="more-zoom">
      <span class="more-zoom-title">
        "Zoom"
      <span class="more-zoom-ctl">
        <button class="out icon-btn" aria-label="Diminuir zoom" data-icon="minus" on:click=ZoomOut>
        <span class="zoom-label">
        <button class="in icon-btn" aria-label="Aumentar zoom" data-icon="plus" on:click=ZoomIn>
        <button type="button" class="fit more-zoom-fit" aria-label="Ajustar à largura" title="Ajustar à largura" on:click=Fit>
          "Largura"
    <button class="invert more-item" aria-label="Página escura" data-icon="contrast" title="Página escura: inverte o papel e o texto (figuras podem distorcer)" on:click=ToggleInvert>
      "Página escura"
    <button class="rotate more-item" aria-label="Girar página de Enunciado (atual: 90°)" data-icon="rotateCw" title="Girar 90° — orientação atual: 90°" on:click=Rotate>
      "Girar"
    <button class="nav more-item" aria-label="Sumário e favoritos de Enunciado" data-icon="bookmark" title="Sumário e favoritos" aria-expanded="false" on:click=ToggleNav>
      "Sumário e favoritos"
    <button class="collapse more-item" aria-label="Restaurar este leitor" data-icon="chevronUp" title="Restaurar este leitor" aria-pressed="true" on:click=ToggleCollapse>
      "Restaurar este leitor"
  <button class="pdf-restore" aria-label="Abrir o leitor Enunciado" title="Abrir o leitor Enunciado" on:click=ToggleCollapse>
    <span class="pdf-restore-icon" data-icon="chevronLeft">
    <span class="pdf-restore-label">
      "Enunciado"`);
});

test('caracterização: linha da numeração impressa aberta e fechada, dica solta e divisor', () => {
  assert.equal(arvore(build(pdfPage.printedRow('Enunciado', true), handlers)), `<form class="pdf-printed" aria-label="Numeração impressa de Enunciado" on:submit=GoPrinted>
  <input class="printed-input" type="text" placeholder="ex.: 5, iv, A-2" autocomplete="off" aria-label="Ir para página impressa em Enunciado">
  <button class="printed-go" type="submit">
    "Ir"
  <span class="printed-status" aria-live="polite">
    "Sem ajuste (impressa = física)"
  <span class="printed-offset-editor" title="Deslocamento entre a página impressa e a física">
    <label class="printed-offset-label">
      "Deslocamento"
      <input class="printed-offset" type="number" step="1" min="-1000000" max="1000000" inputmode="numeric" aria-label="Deslocamento da numeração em Enunciado">
    <button class="printed-offset-save" type="button" on:click=PrintedOffsetSave>
      "Salvar ajuste"
    <button class="printed-offset-auto" type="button" on:click=PrintedOffsetAuto>
      "Automático"`);
  assert.equal(arvore(build(pdfPage.printedRow('Enunciado', false), handlers)), `<form class="pdf-printed" aria-label="Numeração impressa de Enunciado" hidden="" on:submit=GoPrinted>
  <input class="printed-input" type="text" placeholder="ex.: 5, iv, A-2" autocomplete="off" aria-label="Ir para página impressa em Enunciado">
  <button class="printed-go" type="submit">
    "Ir"
  <span class="printed-status" aria-live="polite">
    "Sem ajuste (impressa = física)"
  <span class="printed-offset-editor" title="Deslocamento entre a página impressa e a física">
    <label class="printed-offset-label">
      "Deslocamento"
      <input class="printed-offset" type="number" step="1" min="-1000000" max="1000000" inputmode="numeric" aria-label="Deslocamento da numeração em Enunciado">
    <button class="printed-offset-save" type="button" on:click=PrintedOffsetSave>
      "Salvar ajuste"
    <button class="printed-offset-auto" type="button" on:click=PrintedOffsetAuto>
      "Automático"`);
  assert.equal(arvore(build(pdfPage.dropHint('Enunciado'), {})), `<div class="pdf-drop-hint" hidden="">
  "Solte para abrir em Enunciado"`);
  assert.equal(arvore(build(pdfPage.divider(), {})), `<div class="pdf-divider" tabindex="0" role="separator" aria-label="Redimensionar leitores de PDF">`);
});

test('caracterização: botões trocados pelo host (girar e colapsar)', () => {
  assert.equal(arvore(build(pdfPage.rotateBtn('Enunciado', 90), handlers)), `<button class="rotate more-item" aria-label="Girar página de Enunciado (atual: 90°)" data-icon="rotateCw" title="Girar 90° — orientação atual: 90°" on:click=Rotate>
  "Girar"`);
  assert.equal(arvore(build(pdfPage.collapseBtn(true), handlers)), `<button class="collapse more-item" aria-label="Restaurar este leitor" data-icon="chevronUp" title="Restaurar este leitor" aria-pressed="true" on:click=ToggleCollapse>
  "Restaurar este leitor"`);
});

test('caracterização: o miolo de cada estado do leitor', () => {
  assert.equal(arvore(miolo({$: 'PdfEmpty'})), `<div class="pdf-placeholder">
  "Escolha um PDF da biblioteca ou abra um arquivo local."`);
  assert.equal(arvore(miolo({$: 'PdfSheet', course: 'Cálculo I'})), `<article class="reader-sheet" aria-label="Leitor de Cálculo I">
  <div class="sheet-drop">
    <span class="sheet-drop-icon" data-icon="download" aria-hidden="true">
    <strong>
      "Solte um PDF aqui"
  <div class="sheet-links">
    <button type="button" class="sheet-link" on:click=OpenFile>
      "Abrir"
    <span class="sheet-sep" aria-hidden="true">
      "·"
    <button type="button" class="sheet-link">
      "Pasta"
    <span class="sheet-sep" aria-hidden="true">
      "·"
    <button type="button" class="sheet-link">
      "Pedir ao tutor"`);
  assert.equal(arvore(miolo({$: 'PdfReady'}, [
    {n: 1, width: '612px', height: '792px'},
    {n: 2, width: '612.5px', height: '792px'},
  ])), `<div class="pdf-document">
  <div class="pdf-page" data-page="1" style="width:612px;height:792px">
  <div class="pdf-page" data-page="2" style="width:612.5px;height:792px">`);
  assert.equal(arvore(miolo({$: 'PdfFailed', reason: 'arquivo removido'})), `<div class="pdf-failed" role="alert">
  <p class="pdf-failed-text">
    "Não foi possível abrir: arquivo removido"
  <button type="button" class="pdf-failed-open" aria-label="Abrir outro PDF" on:click=OpenFile>
    "Abrir outro"`);
  assert.equal(miolo({$: 'PdfLoading'}), null);
});

test('caracterização: destaques da busca como nós do span', () => {
  assert.equal(arvore(destaque('abcabc', 'abcabc', 'ab')), `<span>
  <i class="pdf-hl">
    "ab"
  "c"
  <i class="pdf-hl">
    "ab"
  "c"`);
  assert.equal(arvore(destaque('Ação', 'acao', 'ca')), `<span>
  "A"
  <i class="pdf-hl">
    "çã"
  "o"`);
});
