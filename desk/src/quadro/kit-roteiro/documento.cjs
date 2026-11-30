// @ts-check
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {estruturas} = require('./estruturas.mjs');
const {gravador} = require('./gravar.mjs');
const {inspecionar} = require('./inspecionar.mjs');
const {palco} = require('./palco.mjs');
const {pergunta} = require('./pergunta.mjs');
const {transporte} = require('./transporte.mjs');
const {jsonSize, MAX_STATE_BYTES} = require('../../activity-messages.mjs');
const ptBR = require('../../locales/pt-BR.json');
const en = require('../../locales/en.json');

const LIB_ROTEIRO = 'quadro-roteiro.js';
const ROTULOS = ['rodar', 'pausar', 'anterior', 'proximo', 'scrub', 'codigo', 'aplicar', 'visual', 'leitura', 'passo',
  'erroEntrada', 'tamanhoEstado', 'pilhaTitulo', 'vazia', 'campo', 'texto', 'objeto', 'valor', 'lista', 'inteiro', 'noId', 'raiz', 'lado', 'pilha', 'umaPilha', 'sincrono', 'naoDeterminista',
  'avisoSemNota', 'avisoNotaLonga', 'avisoLinhaFora', 'avisoPassoIgual', 'avisoVetor', 'avisoArvoreNiveis', 'avisoArvoreLargura', 'avisoPilha', 'avisoItemPilha', 'avisoPassos', 'folhaPassos', 'folhaPasso',
  'perguntar', 'perguntaRotulo', 'perguntaRotuloRamo', 'perguntaLinha', 'perguntaVariaveis', 'perguntaPilha', 'perguntaTopo', 'perguntaVetor', 'perguntaArvore',
  'perguntaEntrada', 'perguntaPasso', 'perguntaPassoNota', 'perguntaRamo', 'perguntaRamoNota', 'perguntaFaixa', 'perguntaMarca', 'perguntaAtual'];
let lib, css;

/** Rótulos do kit, resolvidos pelo host para o idioma deste documento.
 * @param {string} language
 * @example textosRoteiro('en').rodar
 */
function textosRoteiro(language) {
  const catalog = language === 'en' ? en : ptBR;
  return Object.fromEntries(ROTULOS.map(key => [key, catalog[`quadro.roteiro.${key}`]]));
}

/** Gera o script clássico a partir das fábricas autocontidas e do núcleo Bend.
 * @example libRoteiro().includes('summaQuadroRoteiro')
 */
function libRoteiro() {
  if (lib) return lib;
  const core = fs.readFileSync(path.join(__dirname, '../../generated/quadroview.core.js'), 'utf8');
  const exportDefault = /\bexport\s*\{\s*(\w+)\s+as default\s*\};\s*$/;
  if (!exportDefault.test(core)) throw new Error('quadroview.core.js: expected a default export');
  const classicCore = core.replace(exportDefault, 'return $1;');
  const factories = [estruturas, gravador, inspecionar, palco, pergunta, transporte, jsonSize].map(factory => factory.toString()).join('\n');
  lib = `(() => {
  'use strict';
  ${factories}
  const core = (() => { ${classicCore} })();
  window.summaQuadroRoteiro = (def, roteiro, textos) => {
    const elementos = estruturas(textos);
    const stage = palco();
    const gravar = gravador(elementos, stage.medidas, textos);
    transporte(document.getElementById('mesa-activity-root'), {...def, roteiro}, {
      gravar, palco: stage, inspecionar: inspecionar(gravar, stage.medirArvore, textos, elementos.mensagem),
      clampStep: core.clampStep, pergunta: pergunta(elementos.mensagem, core.askStep), textos, mensagem: elementos.mensagem, mesa: window.mesa,
      jsonSize, maxStateBytes: ${MAX_STATE_BYTES}
    });
  };
})();`;
  return lib;
}

/** Lê a folha local do palco; não inclui CSS fornecido pelo modelo.
 * @example cssRoteiro().includes('prefers-reduced-motion')
 */
function cssRoteiro() {
  return css ??= fs.readFileSync(path.join(__dirname, 'roteiro.css'), 'utf8');
}

/** A casca contém apenas marcação do host e rótulos de catálogo escapados.
 * @param {Record<string, string>} t
 * @param {(value: string) => string} esc
 * @example markupRoteiro(textosRoteiro('pt-BR'), escapeHtml)
 */
function markupRoteiro(t, esc) {
  return `<section class="qr" aria-labelledby="qr-titulo">
  <header class="qr-head"><h1 id="qr-titulo" data-r="titulo"></h1><small data-r="arquivo"></small></header>
  <div class="qr-transporte">
    <button type="button" data-r="play">${esc(t.rodar)}</button>
    <button type="button" data-r="prev" aria-label="${esc(t.anterior)}" title="${esc(t.anterior)}">←</button>
    <button type="button" data-r="next" aria-label="${esc(t.proximo)}" title="${esc(t.proximo)}">→</button>
    <div class="qr-scrub" data-r="scrub" role="slider" aria-valuemin="1" tabindex="0" aria-label="${esc(t.scrub)}"></div>
    <span class="qr-read" data-r="read"></span>
    <button type="button" class="qr-ask" data-r="ask">${esc(t.perguntar)}</button>
  </div>
  <div class="qr-grid">
    <div class="qr-code" data-r="code" aria-label="${esc(t.codigo)}"></div>
    <div class="qr-col">
      <svg class="qr-stage" data-r="stage" role="img"><g data-camada="0"></g><g data-camada="1"></g><g data-camada="2"></g></svg>
      <div class="qr-row">
        <div class="qr-pilha" data-r="pilha" hidden></div>
        <div class="qr-vars" data-r="vars"></div>
      </div>
      <p class="qr-nota" data-r="nota" aria-live="polite"></p>
      <div class="qr-entradas" data-r="entradas"><button type="button" data-primary data-r="fork">${esc(t.aplicar)}</button></div>
    </div>
  </div>
</section>`;
}

module.exports = {LIB_ROTEIRO, textosRoteiro, libRoteiro, cssRoteiro, markupRoteiro};
