// @ts-check
/* Bloco pre/código/KaTeX da mesa do tutor (fatias tutor-pre-mono, rodada 2,
   e pre-linha-derivada):
   - gate de motor: em win32 (WebView2/Chromium) nenhum <style> dos overrides
     é inserido; em darwin/linux (WebKit) entram a face 600 do IBM Plex Mono
     e os overrides de pre/kw;
   - overrides medidos: pre com Plex Mono e line-height derivado das
     métricas do motor + line-height computado da fiel (23,75px a 15px, sem
     número fixo); token kw com -webkit-text-stroke de 0,5px (mesmo avanço
     e traço da fiel); paddings fracionários do KaTeX removidos (resíduo
     máximo 0,2734px, cascata 0,4453px ≤ 1px);
   - medição autônoma extraível e fiada nos dois harnesses; CSS vendorizado
     da fiel intocado. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

import * as apoioShim from '../casca-real/apoio-shim.mjs';
import {resolverPlataforma} from '../casca-real/config-shim.mjs';
import * as estrutural from '../scripts/estrutural.mjs';

const {absolutizarUrlsFonte} = apoioShim;
const {extrairFonteMedicaoPreMono} = estrutural;

const importacaoPreMono = await import('../casca-real/pre-mono-shim.mjs')
  .then((modulo) => ({modulo, erro: null}))
  .catch((erro) => ({modulo: null, erro}));

/** @returns {any} o módulo real de pre-mono-shim.mjs, ou falha nomeada no vermelho */
function exigirModuloPreMono() {
  assert.ok(importacaoPreMono.modulo, `módulo casca-real/pre-mono-shim.mjs ausente ou inválido: ${importacaoPreMono.erro?.message}`);
  return importacaoPreMono.modulo;
}

class RegraFonteFalsa {
  /** @param {string} familia @param {string} peso @param {string} src */
  constructor(familia, peso, src) {
    this.style = {
      getPropertyValue: (/** @type {string} */ propriedade) => ({
        'font-family': familia,
        'font-weight': peso,
        'src': src,
      }[propriedade] || ''),
    };
  }
}

/** Métricas arredondadas pelo motor a partir das tabelas das duas fontes. */
function metricasDaFonte(familia, px) {
  if (!Number.isFinite(px) || px <= 0) {
    throw new Error(`tamanhoFontePx=${JSON.stringify(px)}; esperado px positivo na sonda de métricas`);
  }
  if (familia === 'menlo') {
    return {ascent: Math.round(px * 1901 / 2048), descent: Math.round(px * 483 / 2048)};
  }
  return {ascent: Math.round(px * 1025 / 1000), descent: Math.round(px * 275 / 1000)};
}

/**
 * Documento mínimo que registra os <style> inseridos no head e simula o
 * que o motor devolve para a derivação: font-size/line-height computados
 * do `pre` da fiel (sonda oculta), fontes carregadas e métricas do canvas
 * em `fontBoundingBoxAscent/Descent` (inteiros iguais em Blink e WebKit).
 * A raiz `<html>` tem atributos data-reading-size/data-code-size e um
 * MutationObserver que avisa nas mudanças, como o navegador; o
 * getComputedStyle do `pre` segue a folha da fiel (font-size pela variável
 * e line-height 1.55) a não ser que o <style> do shim declare line-height.
 */
function criarDocumentoFalso(opcoes = {}) {
  const tamanhosLeitura = {small: 14, normal: 15, large: 16, larger: 17};
  /** @type {any[]} */
  const estilos = [];
  /** @type {any[]} */
  const corpo = [];
  const regras = [new RegraFonteFalsa('"IBM Plex Mono"', '500', 'url(fonts/IBMPlexMono-Medium.woff2) format("woff2")')];
  const atributos = new Map();
  const observadores = new Set();
  const avisar = (/** @type {string} */ nome) => {
    for (const observador of [...observadores]) {
      const filtro = observador.opcoes && observador.opcoes.attributeFilter;
      if (Array.isArray(filtro) && !filtro.includes(nome)) continue;
      queueMicrotask(() => observador.callback([{type: 'attributes', attributeName: nome, target: raiz}], observador));
    }
  };
  const raiz = {
    setAttribute: (/** @type {string} */ nome, /** @type {string} */ valor) => {
      atributos.set(nome, String(valor));
      avisar(nome);
    },
    removeAttribute: (/** @type {string} */ nome) => {
      if (!atributos.has(nome)) return;
      atributos.delete(nome);
      avisar(nome);
    },
    getAttribute: (/** @type {string} */ nome) => (atributos.has(nome) ? atributos.get(nome) : null),
  };
  class ObservadorMutacaoFalso {
    constructor(callback) {
      this.callback = callback;
      this.alvo = null;
      this.opcoes = null;
    }
    observe(alvo, opcoes) {
      this.alvo = alvo;
      this.opcoes = opcoes;
      observadores.add(this);
    }
    disconnect() { observadores.delete(this); }
  }
  const lerTamanhoCodigoPx = () => {
    const leitura = tamanhosLeitura[String(raiz.getAttribute('data-reading-size') || 'normal')] ?? 15;
    const codigo = raiz.getAttribute('data-code-size');
    if (codigo === 'small') return leitura - 2;
    if (codigo === 'large') return leitura + 2;
    return leitura;
  };
  const criarElemento = (/** @type {string} */ tag) => {
    if (tag === 'style') return {tagName: 'STYLE', id: '', textContent: ''};
    if (tag === 'canvas') {
      const contexto = {
        font: '',
        measureText: (/** @type {string} */ texto) => {
          const ehPlex = /IBM Plex Mono/.test(contexto.font);
          const ehMenlo = /Menlo/.test(contexto.font);
          if (!ehPlex && !ehMenlo) throw new Error(`fonte=${JSON.stringify(contexto.font)}; esperado Menlo ou IBM Plex Mono na sonda`);
          const px = Number.parseFloat((contexto.font.match(/([0-9.]+)px/) || [])[1]);
          const medida = opcoes.metricas
            ? (ehPlex ? opcoes.metricas.plex : opcoes.metricas.menlo)
            : metricasDaFonte(ehPlex ? 'plex' : 'menlo', px);
          return {texto, width: 45, fontBoundingBoxAscent: medida.ascent, fontBoundingBoxDescent: medida.descent};
        },
      };
      return {tagName: 'CANVAS', getContext: (/** @type {string} */ tipo) => (tipo === '2d' ? contexto : null)};
    }
    const elemento = {
      tagName: tag.toUpperCase(), className: '', children: /** @type {any[]} */ ([]),
      style: {cssText: ''},
      appendChild: (/** @type {any} */ filho) => { elemento.children.push(filho); return filho; },
      remove: () => {
        const i = corpo.indexOf(elemento);
        if (i >= 0) corpo.splice(i, 1);
      },
    };
    return elemento;
  };
  const doc = {
    documentElement: raiz,
    head: {
      appendChild: (/** @type {any} */ el) => { estilos.push(el); },
    },
    body: {
      appendChild: (/** @type {any} */ el) => { corpo.push(el); return el; },
    },
    styleSheets: [{href: 'tauri://localhost/assets/casca.css', cssRules: regras}],
    fonts: {
      load: async (/** @type {string} */ fonte) => {
        if (!/IBM Plex Mono/.test(fonte)) throw new Error(`fonte=${JSON.stringify(fonte)}; esperado IBM Plex Mono`);
        if (typeof opcoes.carregarFonte === 'function') return opcoes.carregarFonte(fonte);
        return [{}];
      },
    },
    defaultView: {
      MutationObserver: ObservadorMutacaoFalso,
      getComputedStyle: (/** @type {any} */ el) => {
        if (el.tagName !== 'PRE') return {fontSize: '', lineHeight: ''};
        const fontePx = opcoes.tamanhoFontePx ?? lerTamanhoCodigoPx();
        const estiloShim = estilos.find((item) => item.id === 'shim-pre-mono');
        const casamento = estiloShim && estiloShim.textContent.match(/\.message pre:has\(> code\),\.message \.codeblock pre\{[^}]*line-height:([0-9.]+)px/);
        const linhaFielPx = Number((fontePx * 1.55).toFixed(2));
        const linhaPx = casamento ? Number(casamento[1]) : (opcoes.linhaComputadaPx ?? linhaFielPx);
        return {fontSize: `${fontePx}px`, lineHeight: `${linhaPx}px`};
      },
    },
    createElement: criarElemento,
    getElementById: (/** @type {string} */ id) => estilos.find((el) => el.id === id) || null,
  };
  return {doc, estilos};
}

const shim = readFileSync(new URL('../casca-real/shim-boot.mjs', import.meta.url), 'utf8');
const casca = readFileSync(new URL('../casca.html', import.meta.url), 'utf8');
const cssChat = readFileSync(new URL('../casca-real/src/tutor/tutor-chat.css', import.meta.url), 'utf8');
const fontsCss = readFileSync(new URL('../casca-real/src/fonts.css', import.meta.url), 'utf8');
const capturaFiel = readFileSync(new URL('../scripts/capturar-153-tutormesa.mjs', import.meta.url), 'utf8');
const capturaPorte = readFileSync(new URL('../scripts/provar-tauri-tutormesa.mjs', import.meta.url), 'utf8');

const SELETOR_PRE = '.message pre:has(> code),.message .codeblock pre';
const REGRA_PRE = `${SELETOR_PRE}{font-family:var(--font-mono);line-height:23.75px}`;
const REGRA_KW = '.message [data-hl="kw"]{-webkit-text-stroke:0.5px currentColor}';
const REGRAS_PRE_MONO = [REGRA_PRE, REGRA_KW];

test('gate de motor: win32 não insere nenhum <style>; darwin e linux inserem face 600 e overrides', async () => {
  const modulo = exigirModuloPreMono();
  const original = globalThis.CSSFontFaceRule;
  globalThis.CSSFontFaceRule = /** @type {any} */ (RegraFonteFalsa);
  try {
    assert.equal(modulo.plataformaUsaCorrecoesWebKit('win32'), false, 'win32 fica fora (WebView2/Chromium)');
    assert.equal(modulo.plataformaUsaCorrecoesWebKit('darwin'), true, 'darwin (WKWebView) recebe overrides');
    assert.equal(modulo.plataformaUsaCorrecoesWebKit('linux'), true, 'linux (WebKitGTK) recebe overrides');
    assert.equal(modulo.plataformaUsaCorrecoesWebKit(resolverPlataforma('windows', 'MacIntel')), false, 'Rust→windows resolve win32 e fica fora');
    assert.equal(modulo.plataformaUsaCorrecoesWebKit(resolverPlataforma(undefined, 'Linux x86_64')), true, 'fallback Linux recebe overrides');

    const win = criarDocumentoFalso();
    const eventosWin = [];
    const aplicouWin = await modulo.aplicarCorrecoesPreMonoWebKit(win.doc, 'win32', (/** @type {string} */ m, /** @type {unknown} */ d) => eventosWin.push([m, d]));
    assert.equal(aplicouWin, false, 'win32 não aplica');
    assert.equal(win.estilos.length, 0, 'win32: nenhum dos dois <style> inserido');
    assert.equal(win.doc.getElementById('shim-fonte-mono-600'), null, 'win32: sem style da face 600');
    assert.equal(win.doc.getElementById('shim-pre-mono'), null, 'win32: sem style de pre/kw');
    assert.deepEqual(eventosWin, [], 'win32: não registra aplicação');

    for (const plataforma of ['darwin', 'linux']) {
      const alvo = criarDocumentoFalso();
      const eventos = [];
      const aplicou = await modulo.aplicarCorrecoesPreMonoWebKit(alvo.doc, plataforma, (/** @type {string} */ m, /** @type {unknown} */ d) => eventos.push([m, d]));
      assert.equal(aplicou, true, `${plataforma}: aplica`);
      assert.equal(alvo.estilos.length, 2, `${plataforma}: dois <style> inseridos`);
      const fonte = alvo.doc.getElementById('shim-fonte-mono-600');
      const pre = alvo.doc.getElementById('shim-pre-mono');
      assert.ok(fonte, `${plataforma}: style da face 600 presente`);
      assert.ok(pre, `${plataforma}: style de pre/kw presente`);
      assert.equal(
        fonte.textContent,
        '@font-face{font-family:"IBM Plex Mono";src:url("tauri://localhost/assets/fonts/IBMPlexMono-Medium.woff2") format("woff2");font-weight:600;font-style:normal;font-display:swap}',
        `${plataforma}: face 600 usa a Medium resolvida contra a folha`,
      );
      assert.ok(eventos.some(([m]) => m === 'fonteMono600'), `${plataforma}: registra fonteMono600`);
      assert.ok(eventos.some(([m]) => m === 'preMono'), `${plataforma}: registra preMono`);
      await modulo.aplicarCorrecoesPreMonoWebKit(alvo.doc, plataforma);
      assert.equal(alvo.estilos.length, 2, `${plataforma}: idempotente (não duplica style)`);
    }
    assert.throws(() => modulo.plataformaUsaCorrecoesWebKit(''), /plataforma=.*esperado 'darwin', 'linux' ou 'win32'/, 'plataforma vazia recusa nomeado');
  } finally {
    if (original === undefined) delete globalThis.CSSFontFaceRule;
    else globalThis.CSSFontFaceRule = original;
  }
});

test('overrides WebKit: pre Plex Mono/23.75px e kw com text-stroke 0.5px, sem paddings fracionários do KaTeX', async () => {
  const modulo = exigirModuloPreMono();
  const original = globalThis.CSSFontFaceRule;
  globalThis.CSSFontFaceRule = /** @type {any} */ (RegraFonteFalsa);
  try {
    const alvo = criarDocumentoFalso();
    await modulo.aplicarCorrecoesPreMonoWebKit(alvo.doc, 'darwin');
    const pre = alvo.doc.getElementById('shim-pre-mono');
    assert.ok(pre, 'style de pre/kw presente');
    assert.equal(pre.textContent, `${REGRA_PRE}${REGRA_KW}`, 'regras emitidas com os valores derivados');
    assert.ok(!pre.textContent.includes('0.296875px'), 'sem padding fracionário de 0,296875px no KaTeX');
    assert.ok(!pre.textContent.includes('0.1015625px'), 'sem padding fracionário de 0,1015625px no KaTeX display');
    assert.ok(!pre.textContent.includes('padding-bottom'), 'nenhum override de padding do KaTeX');
    assert.ok(!pre.textContent.includes('letter-spacing'), 'sem letter-spacing mágico no token');
  } finally {
    if (original === undefined) delete globalThis.CSSFontFaceRule;
    else globalThis.CSSFontFaceRule = original;
  }
});

test('seletor restrito: pre.note-content sem <code> filho fica fora do override de 23.75px; pre > code e .codeblock pre seguem cobertos', async () => {
  const modulo = exigirModuloPreMono();
  const original = globalThis.CSSFontFaceRule;
  globalThis.CSSFontFaceRule = /** @type {any} */ (RegraFonteFalsa);
  try {
    const alvo = criarDocumentoFalso();
    await modulo.aplicarCorrecoesPreMonoWebKit(alvo.doc, 'darwin');
    const estilo = alvo.doc.getElementById('shim-pre-mono');
    assert.ok(estilo, 'style de pre/kw presente');
    assert.equal(estilo.textContent, `${REGRA_PRE}${REGRA_KW}`, 'regra de pre restringida e mantida em 23,75px');
    const regraPre = estilo.textContent.slice(0, estilo.textContent.length - REGRA_KW.length);
    const seletores = regraPre.slice(0, regraPre.indexOf('{')).split(',').map((s) => s.trim());
    assert.deepEqual(seletores, ['.message pre:has(> code)', '.message .codeblock pre'], 'seletor cobre só pre com <code> filho e .codeblock pre');
    assert.ok(!seletores.includes('.message pre'), 'sem .message pre nu que alcançaria pre.note-content');

    /** Casa os seletores emitidos contra um pre mínimo: ancestrais em ordem e presença de <code> filho direto. */
    const alcancaPre = (ancestrais, temCodeFilho) => seletores.some((seletor) => {
      let resto = seletor;
      const exigeCodeFilho = resto.includes(':has(> code)');
      resto = resto.replace(/:has\(> code\)/g, '');
      const partes = resto.split(/\s+/);
      if (partes.pop() !== 'pre') return false;
      if (exigeCodeFilho && !temCodeFilho) return false;
      let cursor = 0;
      for (const parte of partes) {
        if (!parte.startsWith('.')) return false;
        const indice = ancestrais.indexOf(parte.slice(1), cursor);
        if (indice < 0) return false;
        cursor = indice + 1;
      }
      return true;
    });

    assert.equal(alcancaPre(['message'], false), false, 'pre.note-content (.message > pre sem <code> filho) fica fora do override de 23.75px');
    assert.equal(alcancaPre(['message'], true), true, 'pre > code dentro de .message continua coberto');
    assert.equal(alcancaPre(['message', 'codeblock'], false), true, '.message .codeblock pre continua coberto');
    assert.ok(cssChat.includes('.note-content{') && cssChat.includes('font:var(--fs-sm)/1.5 var(--font-mono)'), 'pre.note-content mantém a regra da fiel sem override do shim');
  } finally {
    if (original === undefined) delete globalThis.CSSFontFaceRule;
    else globalThis.CSSFontFaceRule = original;
  }
});

test('derivação da linha do pre: métricas do motor dão 23,75px a 15px e acompanham o degrau de leitura', async () => {
  const modulo = exigirModuloPreMono();
  const original = globalThis.CSSFontFaceRule;
  globalThis.CSSFontFaceRule = /** @type {any} */ (RegraFonteFalsa);
  try {
    assert.equal(typeof modulo.derivarLinhaPre, 'function', 'função de derivação exportada');
    assert.equal(modulo.derivarLinhaPre(23.25, {ascent: 14, descent: 4}, {ascent: 15, descent: 4}), 23.75, '15px: Menlo Δ10, Plex Mono Δ11 → 23,25 + 0,5 = 23,75');
    assert.equal(modulo.derivarLinhaPre(24.8, {ascent: 15, descent: 4}, {ascent: 16, descent: 4}), 25.3, '16px: Menlo Δ11, Plex Mono Δ12 → 24,8 + 0,5 = 25,3');
    assert.equal(modulo.derivarLinhaPre(21.7, {ascent: 13, descent: 3}, {ascent: 14, descent: 4}), 21.7, '14px: Δ iguais → fica o line-height computado');
    assert.throws(() => modulo.derivarLinhaPre(0, {ascent: 14, descent: 4}, {ascent: 15, descent: 4}),
      /linhaComputadaPx=0; esperado número > 0 em px/, 'linha inválida recusa nomeada');
    assert.throws(() => modulo.derivarLinhaPre(23.25, {ascent: 14, descent: 4}, {ascent: Number.NaN, descent: 4}),
      /metricasPlex=.*esperado \{ascent > 0, descent >= 0\}/, 'métrica inválida recusa nomeada');

    const alvo16 = criarDocumentoFalso({
      tamanhoFontePx: 16, linhaComputadaPx: 24.8,
      metricas: {menlo: {ascent: 15, descent: 4}, plex: {ascent: 16, descent: 4}},
    });
    await modulo.aplicarCorrecoesPreMonoWebKit(alvo16.doc, 'darwin');
    const pre16 = alvo16.doc.getElementById('shim-pre-mono');
    assert.ok(pre16, 'style de pre/kw presente no degrau de 16px');
    assert.equal(pre16.textContent, `${SELETOR_PRE}{font-family:var(--font-mono);line-height:25.3px}`
      + REGRA_KW, 'line-height vem das métricas do degrau, não de número fixo');
    assert.ok(!pre16.textContent.includes('23.75px'), '16px não herda um valor fixo de 15px');
  } finally {
    if (original === undefined) delete globalThis.CSSFontFaceRule;
    else globalThis.CSSFontFaceRule = original;
  }
});

/** Espera o MutationObserver assíncrono e a derivação (fontes assíncronas) gravarem. */
async function esperarAte(condicao, mensagem, tentativas = 40) {
  for (let i = 0; i < tentativas; i += 1) {
    if (condicao()) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  assert.ok(condicao(), mensagem);
}

test('regra derivada acompanha data-reading-size e data-code-size trocados na sessão', async () => {
  const modulo = exigirModuloPreMono();
  const original = globalThis.CSSFontFaceRule;
  globalThis.CSSFontFaceRule = /** @type {any} */ (RegraFonteFalsa);
  try {
    const alvo = criarDocumentoFalso();
    const eventos = [];
    await modulo.aplicarCorrecoesPreMonoWebKit(alvo.doc, 'darwin', (/** @type {string} */ m, /** @type {unknown} */ d) => eventos.push([m, d]));
    const estilo = alvo.doc.getElementById('shim-pre-mono');
    assert.ok(estilo, 'style de pre/kw presente');
    const regra = (/** @type {string} */ linhaPx) => `${SELETOR_PRE}{font-family:var(--font-mono);line-height:${linhaPx}px}`
      + REGRA_KW;
    assert.equal(estilo.textContent, regra('23.75'), 'boot em 15px segue 23,75px');

    const premono = () => eventos.filter(([m]) => m === 'preMono').length;
    const antesDasTrocas = premono();
    alvo.doc.documentElement.setAttribute('data-reading-size', 'large');
    await esperarAte(() => estilo.textContent === regra('25.3'), 'data-reading-size=large (16px) recalcula para 25,3px');
    alvo.doc.documentElement.setAttribute('data-code-size', 'small');
    await esperarAte(() => estilo.textContent === regra('21.7'), 'código menor com texto grande (16 − 2 = 14px) recalcula para 21,7px');
    alvo.doc.documentElement.setAttribute('data-reading-size', 'larger');
    alvo.doc.documentElement.setAttribute('data-code-size', 'large');
    await esperarAte(() => estilo.textContent === regra('29.45'), 'texto Maior (17px) com código maior (19px) recalcula para 29,45px');
    alvo.doc.documentElement.removeAttribute('data-code-size');
    alvo.doc.documentElement.removeAttribute('data-reading-size');
    await esperarAte(() => estilo.textContent === regra('23.75'), 'voltar ao padrão restaura 23,75px');
    assert.ok(premono() >= antesDasTrocas + 4, 'cada troca efetiva registra preMono no desk.log');

    const depoisDasTrocas = premono();
    alvo.doc.documentElement.setAttribute('data-reading-width', 'wide');
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(estilo.textContent, regra('23.75'), 'mudar a largura de leitura não recalcula a linha do pre');
    assert.equal(premono(), depoisDasTrocas, 'mudança de atributo fora do tamanho não registra preMono');
  } finally {
    if (original === undefined) delete globalThis.CSSFontFaceRule;
    else globalThis.CSSFontFaceRule = original;
  }
});

test('trocas seguidas de tamanho: só a última geração grava a regra derivada', async () => {
  const modulo = exigirModuloPreMono();
  const original = globalThis.CSSFontFaceRule;
  globalThis.CSSFontFaceRule = /** @type {any} */ (RegraFonteFalsa);
  try {
    /** @type {Array<() => void>} */
    const pendentes = [];
    const alvo = criarDocumentoFalso({
      carregarFonte: () => new Promise((resolve) => { pendentes.push(() => resolve([{}])); }),
    });
    const boot = modulo.aplicarCorrecoesPreMonoWebKit(alvo.doc, 'darwin');
    await esperarAte(() => pendentes.length === 1, 'boot pede a carga da IBM Plex Mono');
    const resolverBoot = pendentes.shift();
    resolverBoot();
    await boot;
    const estilo = alvo.doc.getElementById('shim-pre-mono');
    assert.ok(estilo && estilo.textContent.includes('line-height:23.75px'), 'boot em 15px deriva 23,75px');
    alvo.doc.documentElement.setAttribute('data-reading-size', 'large');
    await esperarAte(() => pendentes.length === 1, 'troca para 16px inicia a primeira derivação');
    alvo.doc.documentElement.setAttribute('data-reading-size', 'small');
    await esperarAte(() => pendentes.length === 2, 'troca para 14px inicia a segunda derivação');
    const resolverGrande = pendentes.shift();
    const resolverPequena = pendentes.shift();
    resolverPequena();
    await esperarAte(() => estilo.textContent.includes('line-height:21.7px'), 'última geração (14px) grava 21,7px');
    resolverGrande();
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.ok(estilo.textContent.includes('line-height:21.7px'), 'geração antiga não sobrescreve a linha da troca mais nova');
  } finally {
    if (original === undefined) delete globalThis.CSSFontFaceRule;
    else globalThis.CSSFontFaceRule = original;
  }
});

test('absolutizarUrlsFonte resolve url relativa contra a folha e preserva data/absolutas', () => {
  const href = 'tauri://localhost/assets/casca-abc.css';
  assert.equal(
    absolutizarUrlsFonte('url(./IBMPlexMono-Medium-CiYsa3y2.woff2)format("woff2")', href),
    'url("tauri://localhost/assets/IBMPlexMono-Medium-CiYsa3y2.woff2")format("woff2")',
    'url relativa vira absoluta contra a URL da folha de estilo',
  );
  assert.equal(
    absolutizarUrlsFonte('url("fonts/IBMPlexMono-Medium.woff2") format("woff2"), url(fonts/IBMPlexMono-Medium.woff) format("woff")', 'http://127.0.0.1:1420/casca-real/src/fonts.css'),
    'url("http://127.0.0.1:1420/casca-real/src/fonts/IBMPlexMono-Medium.woff2") format("woff2"), url("http://127.0.0.1:1420/casca-real/src/fonts/IBMPlexMono-Medium.woff") format("woff")',
    'múltiplos sources relativos são todos resolvidos',
  );
  const data = 'url(data:font/woff2;base64,d09GMgABAAAA) format("woff2")';
  assert.equal(absolutizarUrlsFonte(data, href), data, 'data URL fica intacta');
  const absoluta = 'url("https://exemplo.test/fonte.woff2") format("woff2")';
  assert.equal(absolutizarUrlsFonte(absoluta, href), absoluta, 'URL absoluta fica intacta');
  assert.equal(absolutizarUrlsFonte(data, ''), data, 'sem href mantém a declaração como veio');
  assert.throws(() => absolutizarUrlsFonte('  ', href), /src=.*esperado o descritor src de @font-face não vazio/, 'src vazio recusa nomeado');
});

test('linux (WebKitGTK): pre compensa floor inteiro (23.75->24, padding -0.25) e darwin emite a regra derivada', async () => {
  const modulo = exigirModuloPreMono();
  const original = globalThis.CSSFontFaceRule;
  globalThis.CSSFontFaceRule = /** @type {any} */ (RegraFonteFalsa);
  try {
    assert.deepEqual(modulo.derivarAjustePreWebKitGtk(23.25, 23.75), {
      linhaComputadaPx: 23.25,
      linhaInteiraPx: 24,
      deltaPaddingPx: -0.25,
    });
    assert.throws(() => modulo.derivarAjustePreWebKitGtk(0, 23.75), /linhaComputadaPx=0/);
    assert.throws(() => modulo.derivarAjustePreWebKitGtk(23.25, 0), /linhaUsadaPx=0/);

    const darwin = criarDocumentoFalso();
    await modulo.aplicarCorrecoesPreMonoWebKit(darwin.doc, 'darwin');
    assert.equal(darwin.doc.getElementById('shim-pre-mono').textContent, `${REGRA_PRE}${REGRA_KW}`, 'darwin emite a regra restrita com 23,75px');

    const linux = criarDocumentoFalso();
    const eventos = [];
    await modulo.aplicarCorrecoesPreMonoWebKit(linux.doc, 'linux', (/** @type {string} */ m, /** @type {unknown} */ d) => eventos.push([m, d]));
    const preLinux = linux.doc.getElementById('shim-pre-mono');
    assert.equal(
      preLinux.textContent,
      `${SELETOR_PRE}{font-family:var(--font-mono);line-height:23.25px;padding-top:calc(var(--space-5) - 0.25px);padding-bottom:calc(var(--space-5) - 0.25px)}`
      + '.message pre:has(> code) code{line-height:24px}'
      + REGRA_KW,
      'linux emite compensação exata de 2×24 + 2×11.75 = 71.5px',
    );
    assert.ok(eventos.some(([m, d]) => m === 'preMono' && String(d).includes('code 24px inteiro WebKitGTK; padding -0.25px')));
  } finally {
    if (original === undefined) delete globalThis.CSSFontFaceRule;
    else globalThis.CSSFontFaceRule = original;
  }
});

test('shim chama o módulo com plataformaAtual() no boot e casca.html gerado contém os overrides sem paddings mágicos', () => {
  assert.ok(shim.includes('await aplicarCorrecoesPreMonoWebKit(typeof document === \'undefined\' ? null : document, plataformaAtual(), registrarReal)'), 'gate fiado em plataformaAtual() no boot (aguardando a derivação)');
  assert.ok(!shim.includes('function aplicarFonteMonoPeso600()'), 'face 600 mora no módulo, não duplicada no shim');
  assert.ok(casca.includes('function aplicarCorrecoesPreMonoWebKit('), 'bloco gerado embute o módulo de gate');
  assert.ok(casca.includes('function derivarLinhaPre('), 'bloco gerado embute a derivação do line-height');
  assert.ok(casca.includes('function derivarAjustePreWebKitGtk('), 'bloco gerado embute a compensação Linux');
  assert.ok(casca.includes('shim-fonte-mono-600'), 'bloco gerado tem a face 600');
  assert.ok(casca.includes('shim-pre-mono'), 'bloco gerado tem o override de pre/kw');
  for (const regra of REGRAS_PRE_MONO) {
    const derivada = regra === REGRA_PRE
      ? regra.replace('line-height:23.75px', 'line-height:${derivacao.linhaUsadaPx}px')
      : regra;
    assert.ok(casca.includes(derivada), `regra presente no bloco gerado: ${derivada}`);
  }
  assert.ok(!casca.includes('line-height:23.75px'), 'casca gerada sem o número fixo 23,75px');
  assert.ok(!casca.includes('.message pre,.message .codeblock pre'), 'casca gerada sem o seletor nu .message pre,.message .codeblock pre');
  assert.ok(!casca.includes('padding-bottom:0.296875px') && !casca.includes('0.1015625px'), 'casca gerada sem os paddings fracionários do KaTeX');
  assert.ok(casca.includes('function medirPreMono()'), 'função de medição presente no bloco gerado');
  assert.ok(casca.includes('gravarMetricasPreMono'), 'sonda mesacorrecao grava a medição');
});

test('medição pré-mono é extraível do shim e fiada nos dois harnesses', () => {
  const fonte = extrairFonteMedicaoPreMono(shim);
  assert.ok(fonte.includes('async function medirPreMono()'), 'extração devolve a função autônoma');
  assert.ok(fonte.includes('document.fonts'), 'mede as fontes carregadas');
  assert.ok(fonte.includes('preTexto'), 'mede os retângulos de linha do pre');
  assert.ok(fonte.includes('htmlEstrutura'), 'mede a estrutura interna do KaTeX');
  assert.throws(() => extrairFonteMedicaoPreMono('sem marcadores'), /marcadores da medição pré-mono ausentes/, 'marcadores ausentes recusam nomeado');
  assert.ok(capturaFiel.includes('MEDICAO_SAIDA'), 'harness fiel aceita MEDICAO_SAIDA');
  assert.ok(capturaFiel.includes('medirPreMonoSePedido'), 'harness fiel chama a medição');
  assert.ok(capturaPorte.includes('MEDICAO_SAIDA'), 'harness porte aceita MEDICAO_SAIDA');
  assert.ok(capturaPorte.includes('sonda-pre-mono.kept.json'), 'harness porte decodifica a medição gravada pela sonda');
});

test('CSS vendorizado da fiel segue intocado (sem line-height 23,75px e Plex Mono só 400/500)', () => {
  assert.ok(!cssChat.includes('line-height:23.75px'), 'tutor-chat.css não ganhou o override');
  assert.ok(!/font-family:"IBM Plex Mono"[^}]*font-weight:600/.test(fontsCss), 'fonts.css segue só com as faces 400/500 do Plex Mono');
  assert.ok(!/font-weight:600[^}]*font-family:"IBM Plex Mono"/.test(fontsCss), 'nenhuma face 600 do Plex Mono no fonts.css');
  assert.ok(fontsCss.includes('font-family:"IBM Plex Mono";src:url("fonts/IBMPlexMono-Medium.woff2") format("woff2");font-weight:500'), 'face Medium 500 da fiel intacta');
});
