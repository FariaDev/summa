// @ts-check
/* Sonda de fonte do popover do QR (fatia phone-sonda-fonte): a medição
   autônoma `medirFontePopover` no shim (extraída para rodar na fiel via
   CDP e no porte pelo modo de prova `phonesonda`), a allowlist Rust, o
   dispatch só no modo exato e a guarda de isolamento dos dois roteiros.
   O teste de fora de prova executa o shim de verdade num processo Node
   com `casca_lado_prova` vazio/desconhecido e confere que a sonda não
   mede, não grava guardadas e não liga o host de celular. */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath, pathToFileURL} from 'node:url';
import vm from 'node:vm';
import {extrairFonteSondaFontePopover} from '../scripts/estrutural.mjs';
import {modoDeProvaAceito} from './apoio-modos-prova.mjs';

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const shim = fs.readFileSync(path.join(RAIZ, 'casca-real/shim-boot.mjs'), 'utf8');
const casca = fs.readFileSync(path.join(RAIZ, 'casca.html'), 'utf8');

const PROPRIEDADES_ESPERADAS = [
  'font-family', 'font-size', 'font-weight', 'line-height',
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
  'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width',
  'vertical-align', 'display',
];

/** Ambiente mínimo com o popover do QR: fontes via @import (como desk-areas.css → fonts.css), span e pai. */
function criarAmbientePopover() {
  const caixaSpan = {x: 831.04, y: 439.56, width: 168.05, height: 14.55};
  const caixaPai = {x: 831, y: 439.56, width: 302, height: 52};
  const span = {
    textContent: 'Ou digite no navegador do celular:',
    getBoundingClientRect: () => caixaSpan,
    getClientRects: () => [caixaSpan],
  };
  const pai = {
    querySelectorAll: (/** @type {string} */ seletor) => (seletor === 'span' ? [span] : []),
    getBoundingClientRect: () => caixaPai,
  };
  const pop = {querySelector: (/** @type {string} */ seletor) => (seletor === '.phone-address' ? pai : null)};
  const faces = [
    {family: '"Wix Madefor Text"', weight: '400', style: 'normal', status: 'loaded'},
    {family: '"Wix Madefor Text"', weight: '500', style: 'normal', status: 'unloaded'},
    {family: '"IBM Plex Mono"', weight: '400', style: 'normal', status: 'loaded'},
  ];
  const faceCssom = {
    style: {
      getPropertyValue: (/** @type {string} */ nome) => ({
        'font-family': '"Wix Madefor Text"',
        'font-weight': '400',
        'font-style': 'normal',
        'src': 'url("fonts/IBMPlexSans-Regular.woff2") format("woff2")',
      })[nome] || '',
    },
    cssText: '',
  };
  const faceFallbackCssText = {
    style: {getPropertyValue: () => ''},
    cssText: '@font-face { font-family: "Wix Madefor Text"; src: url("fonts/IBMPlexSans-Medium.woff2") format("woff2"); font-weight: 500; font-style: normal; }',
  };
  const regraImportada = {styleSheet: {cssRules: [faceCssom, faceFallbackCssText]}};
  const computados = {
    span: {
      'font-family': '"Wix Madefor Text", system-ui, -apple-system, sans-serif',
      'font-size': '11px',
      'font-weight': '400',
      'line-height': '15.95px',
      'padding-top': '0px', 'padding-right': '0px', 'padding-bottom': '0px', 'padding-left': '0px',
      'margin-top': '0px', 'margin-right': '0px', 'margin-bottom': '0px', 'margin-left': '0px',
      'border-top-width': '0px', 'border-right-width': '0px', 'border-bottom-width': '0px', 'border-left-width': '0px',
      'vertical-align': 'baseline',
      'display': 'inline',
      'font-style': 'normal',
    },
    pai: {
      'font-family': '"Wix Madefor Text", system-ui, -apple-system, sans-serif',
      'font-size': '11px',
      'font-weight': '400',
      'line-height': '15.95px',
      'padding-top': '0px', 'padding-right': '0px', 'padding-bottom': '0px', 'padding-left': '0px',
      'margin-top': '0px', 'margin-right': '0px', 'margin-bottom': '0px', 'margin-left': '0px',
      'border-top-width': '0px', 'border-right-width': '0px', 'border-bottom-width': '0px', 'border-left-width': '0px',
      'vertical-align': 'baseline',
      'display': 'block',
      'font-style': 'normal',
    },
  };
  const document = {
    querySelector: (/** @type {string} */ seletor) => {
      if (seletor === '#phone-pop') return pop;
      if (seletor === '#phone-address-row') return pai;
      return null;
    },
    styleSheets: [{cssRules: [regraImportada]}],
    fonts: {
      status: 'loaded',
      ready: Promise.resolve(),
      check: (/** @type {string} */ consulta) => consulta === '400 13px "Wix Madefor Text"',
      forEach: (/** @type {(f: any) => void} */ cb) => faces.forEach(cb),
    },
  };
  const getComputedStyle = (/** @type {any} */ el) => ({
    getPropertyValue: (/** @type {string} */ nome) => {
      const mapa = el === span ? computados.span : computados.pai;
      return mapa[nome] || '';
    },
  });
  return {document, getComputedStyle, span, pai, computados};
}

/** @param {any} ambiente @param {string} fonte @returns {Promise<any>} */
async function rodarMedicao(ambiente, fonte) {
  const sandbox = {
    document: ambiente.document,
    getComputedStyle: ambiente.getComputedStyle,
    navigator: {language: 'pt-BR'},
    setTimeout,
  };
  const medicao = await vm.runInNewContext(`(${fonte})()`, sandbox, {timeout: 10000});
  return JSON.parse(JSON.stringify(medicao));
}

/**
 * Executa o shim real num processo Node com `casca_lado_prova` devolvendo
 * o modo dado ('' ou desconhecido = fora de prova) e devolve o que foi
 * invocado/logado.
 * @param {string} modoLidoDoRust
 */
function executarShimForaDeProva(modoLidoDoRust) {
  const script = `
    const modoLido = ${JSON.stringify(modoLidoDoRust)};
    const chamadas = [];
    globalThis.window = globalThis;
    globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
    globalThis.__TAURI_INTERNALS__ = {invoke: async (comando, args) => {
      chamadas.push([comando, args]);
      if (comando === 'casca_config') return {dir: '/tmp/casca-teste-sonda-fonte', estadoJson: null, pdf: null, medir: false, tutorFake: false, tutorBinario: '', capturarDisponivel: true};
      if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
      if (comando === 'casca_lado_prova') return modoLido;
      return undefined;
    }};
    globalThis.__TAURI__ = {event: {listen: async () => () => {}}};
    console.info = () => {};
    console.warn = () => {};
    await import(${JSON.stringify(pathToFileURL(path.join(RAIZ, 'casca-real/shim-boot.mjs')).href)});
    await new Promise((resolver) => setTimeout(resolver, 400));
    const mensagens = chamadas.filter(([comando]) => comando === 'registrar_log').map(([, args]) => args?.mensagem || '');
    process.stdout.write(JSON.stringify({
      mensagens,
      guardados: chamadas.filter(([comando]) => comando === 'casca_ggb_guardados_gravar').map(([, args]) => args?.chave),
      celular: chamadas.filter(([comando]) => String(comando).startsWith('casca_phone')).map(([comando]) => comando),
    }));
    process.exit(0);
  `;
  const saida = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
    cwd: RAIZ, encoding: 'utf8', timeout: 60000,
  });
  return JSON.parse(saida);
}

test('allowlist e despacho: phonesonda entra em MODOS_PROVA e só o modo exato chama a sonda', () => {
  assert.ok(modoDeProvaAceito('phonesonda'), 'lado_prova_de aceita phonesonda');
  assert.ok(casca.includes('medirFontePopover'), 'casca.html gerado embute a sonda de fonte');
  assert.ok(casca.includes('sondaPhoneFonte'), 'casca.html gerado embute o registro da sonda');
  assert.match(shim, /modo === 'phonesonda'\) await sondarProvaPhonePop\(false, true\)/, 'dispatch exato do modo phonesonda');
});

test('sonda de fonte é extraível do shim com marcadores nomeados', () => {
  const fonte = extrairFonteSondaFontePopover(shim);
  assert.ok(fonte.includes('async function medirFontePopover()'), 'extração devolve a função autônoma');
  assert.ok(fonte.includes('document.fonts.check'), 'mede document.fonts.check');
  assert.ok(fonte.includes('getClientRects'), 'mede getClientRects do span');
  assert.throws(() => extrairFonteSondaFontePopover('sem marcadores'), /marcadores da sonda de fonte ausentes/, 'marcadores ausentes recusam nomeado');
});

test('medição ao vivo: check, FontFace carregado com src, computados do span e do pai e retângulos', async () => {
  const ambiente = criarAmbientePopover();
  const fonte = extrairFonteSondaFontePopover(shim);
  const medicao = await rodarMedicao(ambiente, fonte);
  assert.equal(medicao.texto, 'Ou digite no navegador do celular:');
  assert.equal(medicao.locale, 'pt-BR');
  assert.equal(medicao.fontes.status, 'loaded');
  assert.equal(medicao.fontes.consulta, '400 13px "Wix Madefor Text"');
  assert.equal(medicao.fontes.check, true, 'document.fonts.check(400 13px Wix Madefor Text)');
  assert.deepEqual(medicao.fontes.efetiva, {
    family: '"Wix Madefor Text"',
    weight: '400',
    style: 'normal',
    status: 'loaded',
    src: 'url("fonts/IBMPlexSans-Regular.woff2") format("woff2")',
  });
  assert.equal(medicao.fontes.facesInterface.length, 2, 'as duas faces da interface declaradas');
  assert.equal(medicao.fontes.facesInterface[1].src, 'url("fonts/IBMPlexSans-Medium.woff2") format("woff2")', 'src lida do cssText quando o CSSOM não expõe');
  for (const nome of PROPRIEDADES_ESPERADAS) {
    assert.ok(nome in medicao.span.computados, `computado do span presente: ${nome}`);
    assert.ok(nome in medicao.pai.computados, `computado do pai presente: ${nome}`);
  }
  assert.equal(medicao.span.computados['font-family'], '"Wix Madefor Text", system-ui, -apple-system, sans-serif');
  assert.equal(medicao.span.computados['font-size'], '11px');
  assert.equal(medicao.span.computados['font-weight'], '400');
  assert.equal(medicao.span.computados['line-height'], '15.95px');
  assert.equal(medicao.span.computados['display'], 'inline');
  assert.equal(medicao.span.computados['vertical-align'], 'baseline');
  assert.equal(medicao.pai.computados['display'], 'block');
  assert.deepEqual(medicao.span.rects, [[831.04, 439.56, 168.05, 14.55]]);
  assert.deepEqual(medicao.span.rectsArredondados, [[831, 440, 168, 15]]);
  assert.deepEqual(medicao.span.caixaArredondada, [831, 440, 168, 15]);
  assert.deepEqual(medicao.pai.caixa, [831, 439.56, 302, 52]);
  assert.deepEqual(medicao.pai.caixaArredondada, [831, 440, 302, 52]);
});

test('medição falha nomeada quando o span do rótulo some do pai', async () => {
  const ambiente = criarAmbientePopover();
  ambiente.pai.querySelectorAll = () => [];
  await assert.rejects(
    () => rodarMedicao(ambiente, extrairFonteSondaFontePopover(shim)),
    /span do rótulo ausente em \.phone-address/,
  );
});

test('fora de prova a sonda não roda: shim real com casca_lado_prova vazio ou desconhecido', () => {
  for (const modo of ['', 'desconhecido']) {
    const resultado = executarShimForaDeProva(modo);
    const dispatch = resultado.mensagens.filter((/** @type {string} */ m) => m.includes('sondaDispatch'));
    assert.equal(dispatch.length, 1, `dispatch rodou e registrou uma vez (modo ${JSON.stringify(modo)})`);
    assert.ok(dispatch[0].includes(`modo=\\"${modo}\\"`) || dispatch[0].includes(`modo="${modo}"`), `dispatch viu modo ${JSON.stringify(modo)}: ${dispatch[0]}`);
    assert.equal(resultado.mensagens.filter((/** @type {string} */ m) => m.includes('sondaPhoneFonte')).length, 0, 'nenhum registro da sonda de fonte');
    assert.ok(!resultado.guardados.includes('sonda-phone-fonte'), 'nada gravado em guardadas da sonda');
    assert.ok(!resultado.celular.includes('casca_phone_start'), 'host de celular não foi ligado');
  }
});

test('roteiros fiel e porte da sonda usam a guarda de isolamento e o mesmo estado do par', () => {
  for (const nome of ['capturar-153-phone-sonda-fonte.mjs', 'provar-tauri-phone-sonda-fonte.mjs']) {
    const fonte = fs.readFileSync(path.join(RAIZ, 'scripts', nome), 'utf8');
    assert.match(fonte, /criarBaseIsolada\('(capturar-153-phone-sonda-fonte|provar-tauri-phone-sonda-fonte)'\)/, `${nome} cria base isolada`);
    assert.match(fonte, /ambienteIsolado\(/, `${nome} usa ambiente isolado`);
    assert.match(fonte, /lancarAppIsolado\(/, `${nome} lança pelo isolamento`);
    assert.match(fonte, /exigirMateriaSintetica/, `${nome} exige matéria sintética`);
    assert.match(fonte, /width: 1191, height: 763/, `${nome} semeia a janela do par (1191×763)`);
  }
  const fiel = fs.readFileSync(path.join(RAIZ, 'scripts/capturar-153-phone-sonda-fonte.mjs'), 'utf8');
  assert.ok(fiel.includes('extrairFonteSondaFontePopover'), 'fiel extrai a função do shim');
  const porte = fs.readFileSync(path.join(RAIZ, 'scripts/provar-tauri-phone-sonda-fonte.mjs'), 'utf8');
  assert.ok(porte.includes("SUMMA_NATIVO_LADO_PROVA: 'phonesonda'"), 'porte usa o modo phonesonda');
  assert.ok(porte.includes('sonda-phone-fonte.kept.json'), 'porte decodifica o kept da sonda');
});
