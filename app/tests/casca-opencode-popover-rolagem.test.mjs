// @ts-check
/* Rolagem do popover de modelos (fatia opencode-popover-rolagem, rodada 2):
   - gate de motor reaproveitado de pre-mono-shim: em win32 (WebView2 =
     Chromium) nenhum <style> entra e `.model-row[data-row]` segue com
     content-visibility:auto como na fiel; em darwin/linux o estilo entra
     uma vez (idempotente);
   - materialização por proximidade (150% do viewport, como o Chromium)
     em lote sobre o layout pré-lote, com correção se o WebKit já tiver
     desbloqueado linha visível sozinho;
   - a sonda `modelosrolagem` mede as mesmas posições da fiel e o recorte
     visível usa a caixa do listbox. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';

import * as modelos from '../casca-real/modelos-rolagem-shim.mjs';
import {resolverPlataforma} from '../casca-real/config-shim.mjs';
import {POSICOES_ROLAGEM, caixaDoListbox, linhasNaCaixa, rectCruza} from '../scripts/modelos-rolagem.mjs';

const ler = (/** @type {string} */ rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

/** Documento mínimo com head e computed style do token --fs-xs. */
function criarDocumentoFalso(/** @type {string} */ fsXs = '11px') {
  /** @type {any[]} */
  const estilos = [];
  const doc = {
    head: {appendChild: (/** @type {any} */ el) => { estilos.push(el); }},
    body: null,
    documentElement: {tagName: 'HTML'},
    defaultView: {
      innerWidth: 1100,
      innerHeight: 668,
      addEventListener: () => {},
      getComputedStyle: () => ({getPropertyValue: (/** @type {string} */ p) => (p === '--fs-xs' ? fsXs : '')}),
    },
    createElement: (/** @type {string} */ tag) => {
      if (tag !== 'style') throw new Error(`tag=${JSON.stringify(tag)}; esperado 'style'`);
      return {tagName: 'STYLE', id: '', textContent: ''};
    },
    getElementById: (/** @type {string} */ id) => estilos.find((el) => el.id === id) || null,
  };
  return {doc, estilos};
}

test('gate de motor: win32 não insere nada e mantém content-visibility:auto; darwin/linux inserem uma vez', () => {
  const cssVendor = ler('../casca-real/src/model-picker.css');
  assert.ok(cssVendor.includes('.model-row[data-row]{content-visibility:auto;contain-intrinsic-size:auto 36px}'),
    'CSS vendorizado da fiel mantém a virtualização auto (intacto)');
  assert.equal(modelos.aplicarCorrecoesModelosRolagem(criarDocumentoFalso().doc, 'win32'), false, 'win32 fica fora pelo gate');
  assert.equal(modelos.aplicarCorrecoesModelosRolagem(criarDocumentoFalso().doc, resolverPlataforma('windows', 'MacIntel')), false,
    'Rust windows resolve win32 e fica fora');
  const win = criarDocumentoFalso();
  const eventosWin = [];
  modelos.aplicarCorrecoesModelosRolagem(win.doc, 'win32', (/** @type {string} */ m) => eventosWin.push(m));
  assert.equal(win.estilos.length, 0, 'win32: nenhum <style> inserido');
  assert.deepEqual(eventosWin, [], 'win32: não registra aplicação');
  for (const plataforma of ['darwin', 'linux']) {
    const alvo = criarDocumentoFalso();
    const eventos = [];
    const aplicou = modelos.aplicarCorrecoesModelosRolagem(alvo.doc, plataforma, (/** @type {string} */ m) => eventos.push(m));
    assert.equal(aplicou, true, `${plataforma}: aplica`);
    assert.equal(alvo.estilos.length, 1, `${plataforma}: um <style> inserido`);
    const estilo = alvo.doc.getElementById('shim-modelos-rolagem');
    assert.ok(estilo, `${plataforma}: style com id próprio`);
    assert.ok(estilo.textContent.includes('.model-row[data-row].shim-modelo-materializado{content-visibility:visible;contain-intrinsic-size:none}'),
      `${plataforma}: só a linha materializada vira visible; a regra base auto da fiel fica intacta`);
    if (plataforma === 'darwin') {
      assert.ok(estilo.textContent.includes('.model-pop .model-list{padding-right:4px}'),
        'darwin: compensa os 2px a mais da barra thin do WebKit (13px × 11px do Chromium) para a linha medir 293px como na fiel');
      assert.ok(!estilo.textContent.includes('.pdf-viewport') && !estilo.textContent.includes('padding-right:16px'),
        'darwin: sem regra Linux (.pdf-viewport/16px)');
    } else {
      assert.ok(!estilo.textContent.includes('.model-pop .model-list{padding-right:4px}'),
        'linux: padding-right:4px do macOS não aplica');
      assert.ok(estilo.textContent.includes('.model-pop .model-list{padding-right:16px}'),
        'linux: padding-right 16px fecha linha 294px com a fiel Linux medida no dispatch 50637284811 (fiel=294, barra=10, paddingH=10)');
    }
    assert.ok(!estilo.textContent.includes('.model-row[data-row]{content-visibility:visible'),
      'não sobrescreve a regra base .model-row[data-row] do CSS vendorizado');
    assert.deepEqual(eventos, ['modelosRolagemEstilo'], `${plataforma}: registra uma vez`);
    modelos.aplicarCorrecoesModelosRolagem(alvo.doc, plataforma);
    assert.equal(alvo.estilos.length, 1, `${plataforma}: idempotente (não duplica style)`);
  }
  assert.throws(() => modelos.aplicarCorrecoesModelosRolagem(criarDocumentoFalso().doc, ''), /plataforma=.*esperado/,
    'gate recusa plataforma vazia nomeado');
});

test('medirTextoLinhasModelos lê o padding horizontal computado do .model-list', () => {
  const lista = {
    getBoundingClientRect: () => ({x: 773, y: 133, width: 314, height: 298, right: 1087, bottom: 431}),
    querySelectorAll: () => [],
  };
  const doc = {
    querySelector: (/** @type {string} */ sel) => (sel === '#model-pop .model-list' ? lista : null),
    defaultView: {getComputedStyle: () => ({paddingLeft: '4px', paddingRight: '16px'}), NodeFilter: {SHOW_TEXT: 4}},
  };
  const m = modelos.medirTextoLinhasModelos(doc);
  assert.deepEqual(m.caixaLista, [773, 133, 314, 298]);
  assert.equal(m.paddingLeft, 4);
  assert.equal(m.paddingRight, 16);
  assert.equal(m.paddingHorizontal, 20, '4 + 16 do shim Linux (medido nos dois lados pelo mesmo helper)');
  assert.deepEqual(m.linhas, []);
  const semLista = modelos.medirTextoLinhasModelos({querySelector: () => null});
  assert.equal(semLista.paddingHorizontal, null);
  assert.deepEqual(semLista.linhas, []);
});

test('materialização replica a proximidade do Chromium em lote e corrige desbloqueio prévio do WebKit', () => {
  const caixaLista = {esq: 773, topo: 133, largura: 314, altura: 321};
  const viewport = {largura: 1100, altura: 668};
  const linha = (/** @type {number} */ topo, /** @type {object} */ extra = {}) => ({
    esq: 777, topo, largura: 304, altura: 48, materializada: false, ...extra,
  });
  // 150% do viewport (668) = 1002 px: a linha entra se topo - 1002 < base da
  // lista (454), ou seja topo < 1456; a de topo 1456+ não entra.
  const pendentes = modelos.calcularMaterializacaoModelos(
    [linha(1455, {materializada: true}), linha(1400), linha(1456), linha(2000)],
    caixaLista, viewport,
  );
  assert.deepEqual(pendentes, [1], 'só a linha dentro da margem de 150% do viewport (e ainda não materializada)');
  const ambas = modelos.calcularMaterializacaoModelos(
    [linha(1400), linha(1420), linha(1500)],
    caixaLista, viewport,
  );
  assert.deepEqual(ambas, [0, 1], 'lote usa o layout anterior: as duas elegíveis entram juntas');
  // WebKit desbloqueou sozinho uma linha visível fora da nossa classe (64px):
  // na conta pré-lote da fiel ela teria 48px; a linha seguinte sobe 16px.
  const comAuto = modelos.calcularMaterializacaoModelos(
    [linha(-2000, {altura: 64}), linha(1460)],
    caixaLista, viewport,
  );
  assert.deepEqual(comAuto, [1], 'correção de 16px pelo desbloqueio prévio do WebKit');
  assert.deepEqual(modelos.calcularMaterializacaoModelos([], caixaLista, viewport), [], 'sem linhas não materializa');
  assert.deepEqual(modelos.calcularMaterializacaoModelos([linha(200)], {esq: 0, topo: 0, largura: 0, altura: 0}, viewport), [],
    'lista sem caixa não materializa');
});

test('materializarLinhasProximasModelos marca classes no DOM uma vez e é idempotente', () => {
  const criarNo = (/** @type {any} */ rect) => {
    const classes = new Set();
    return {
      rect,
      classList: {
        contains: (/** @type {string} */ c) => classes.has(c),
        add: (/** @type {string} */ c) => { classes.add(c); },
      },
      getBoundingClientRect: () => rect,
      classes,
    };
  };
  const linha1 = criarNo({left: 777, top: 1400, width: 304, height: 48, right: 1081, bottom: 1448});
  const linha2 = criarNo({left: 777, top: 1500, width: 304, height: 48, right: 1081, bottom: 1548});
  const lista = {
    getBoundingClientRect: () => ({left: 773, top: 133, width: 314, height: 321, right: 1087, bottom: 454}),
    querySelectorAll: () => [linha1, linha2],
  };
  const doc = {querySelector: () => lista, documentElement: {clientWidth: 1100, clientHeight: 668}};
  assert.equal(modelos.materializarLinhasProximasModelos(doc, {innerWidth: 1100, innerHeight: 668}), 1,
    'materializa a linha na faixa de proximidade');
  assert.equal(linha1.classes.has(modelos.CLASSE_LINHA_MATERIALIZADA), true, 'linha dentro ganha a classe');
  assert.equal(linha2.classes.has(modelos.CLASSE_LINHA_MATERIALIZADA), false, 'linha fora continua auto (48px)');
  assert.equal(modelos.materializarLinhasProximasModelos(doc, {innerWidth: 1100, innerHeight: 668}), 0,
    'segunda chamada não rematerializa nada');
});

test('ciclo do popover: fechado não tem observer nem listener de rolagem/resize; abrir liga, fechar desliga sem vazar', () => {
  /** @type {Array<{alvo: any, desconectado: boolean}>} */
  const observadores = [];
  const ouvintes = {scroll: 0, resize: 0};
  class ObservadorFalso {
    /** @param {Function} cb */
    constructor(cb) {
      this.cb = cb;
      this.alvo = null;
      this.desconectado = false;
      observadores.push(this);
    }
    /** @param {any} alvo */
    observe(alvo) { this.alvo = alvo; }
    disconnect() { this.desconectado = true; }
  }
  const janela = {
    innerWidth: 1100,
    innerHeight: 668,
    MutationObserver: ObservadorFalso,
    getComputedStyle: () => ({getPropertyValue: (/** @type {string} */ p) => (p === '--fs-xs' ? '11px' : '')}),
    addEventListener: (/** @type {string} */ tipo) => { if (tipo === 'resize') ouvintes.resize += 1; },
    removeEventListener: (/** @type {string} */ tipo) => { if (tipo === 'resize') ouvintes.resize -= 1; },
    requestAnimationFrame: (/** @type {Function} */ cb) => { cb(); return 1; },
    cancelAnimationFrame: () => {},
  };
  const estilos = [];
  const lista = {
    getBoundingClientRect: () => ({left: 773, top: 133, width: 314, height: 321, right: 1087, bottom: 454}),
    querySelectorAll: () => [],
    addEventListener: (/** @type {string} */ tipo) => { if (tipo === 'scroll') ouvintes.scroll += 1; },
    removeEventListener: (/** @type {string} */ tipo) => { if (tipo === 'scroll') ouvintes.scroll -= 1; },
  };
  const pop = {id: 'model-pop', hidden: true};
  const doc = {
    head: {appendChild: (/** @type {any} */ el) => { estilos.push(el); }},
    documentElement: {tagName: 'HTML'},
    defaultView: janela,
    createElement: () => ({tagName: 'STYLE', id: '', textContent: ''}),
    getElementById: (/** @type {string} */ id) => (id === 'shim-modelos-rolagem' ? estilos.find((el) => el.id === id) || null : id === 'model-pop' ? pop : null),
    querySelector: (/** @type {string} */ sel) => {
      if (sel === '#model-pop') return pop;
      if (sel === '#model-pop .model-list') return pop.hidden ? null : lista;
      return null;
    },
  };
  modelos.aplicarCorrecoesModelosRolagem(doc, 'darwin');
  assert.equal(observadores.length, 0, 'fechado: nenhum MutationObserver ativo');
  assert.deepEqual(ouvintes, {scroll: 0, resize: 0}, 'fechado: nenhum listener de scroll/resize');
  for (let ciclo = 1; ciclo <= 3; ciclo++) {
    pop.hidden = false;
    const ativos = observadores.filter((o) => !o.desconectado);
    assert.equal(ativos.length, 1, `abertura ${ciclo}: exatamente um observer ativo`);
    assert.equal(ativos[0].alvo, lista, 'observer observa o nó da lista, não o body');
    assert.deepEqual(ouvintes, {scroll: 1, resize: 1}, `abertura ${ciclo}: listeners ligados uma vez`);
    pop.hidden = true;
    assert.equal(observadores.filter((o) => !o.desconectado).length, 0, `fechamento ${ciclo}: observer desconectado`);
    assert.deepEqual(ouvintes, {scroll: 0, resize: 0}, `fechamento ${ciclo}: listeners desligados`);
  }
  assert.equal(observadores.length, 3, 'cada abertura cria um observer novo, sem reaproveitar o desconectado');
  pop.hidden = false;
  pop.hidden = false;
  assert.equal(observadores.filter((o) => !o.desconectado).length, 1, 'abrir de novo já aberto não duplica observer');
  assert.deepEqual(ouvintes, {scroll: 1, resize: 1}, 'abrir de novo já aberto não duplica listeners');
});

test('sonda modelosrolagem: allowlist do Rust, despacho no shim e mesma lista de posições', () => {
  const janelaRs = ler('../src-tauri/src/janela.rs');
  assert.match(janelaRs, /"modelosrolagem"/, 'lado_prova_de aceita modelosrolagem');
  const shim = ler('../casca-real/shim-boot.mjs');
  assert.match(shim, /modo === 'modelosrolagem'\) await sondarProvaRolagem\(\)/, 'o despacho chama a sonda da rolagem');
  assert.match(shim, /async function sondarProvaRolagem\(\)/, 'a sonda da rolagem está definida');
  for (const posicao of POSICOES_ROLAGEM) {
    assert.match(shim, new RegExp(`\\['${posicao.nome}', ${posicao.alvo === null ? -1 : posicao.alvo}\\]`),
      `a sonda usa a posição ${posicao.nome}`);
  }
});

test('prova do Zen: grafo de features com prova-zen leaf e build da prova pela meta-feature prova-harness', () => {
  const cargo = ler('../src-tauri/Cargo.toml');
  const inicio = cargo.indexOf('[features]');
  const features = cargo.slice(inicio, cargo.indexOf('[dependencies]', inicio));
  assert.match(features, /^prova-zen = \[\]$/m, 'prova-zen continua leaf sem dependências');
  assert.match(features, /^prova-motores = \["prova-zen"\]$/m, 'prova-motores puxa a leaf prova-zen');
  assert.match(features, /^prova-harness = \[/m, 'meta-feature prova-harness declarada');
  assert.ok(!/^\s*default\s*=/m.test(features), 'nenhuma feature default liga prova no build normal');
  const assinado = ler('../scripts/build-macos-assinado.sh');
  assert.ok(!assinado.includes('--features prova-zen') && !assinado.includes('--features prova-harness'),
    'build-macos-assinado.sh não fixa feature de prova (só repassa SUMMA_TAURI_FEATURES do operador)');
  const instaladores = ler('../../.github/workflows/app-instaladores.yml');
  assert.ok(!instaladores.includes('prova-harness') && !instaladores.includes('prova-zen'),
    'workflow de instaladores nunca nomeia feature de prova');
  const prova = ler('../scripts/provar-tauri-opencode-popover-rolagem.mjs');
  assert.ok(prova.includes('construir-prova-opencode-popover-rolagem.sh') && prova.includes('prova-harness'),
    'script de captura documenta o build da prova com a meta-feature');
  const construtor = ler('../scripts/construir-prova-opencode-popover-rolagem.sh');
  assert.ok(construtor.includes('construir-prova-harness.sh') && !construtor.includes('--features prova-zen'),
    'build da prova virou wrapper fino do ponto único de harness');
  const pontoUnico = ler('../scripts/construir-prova-harness.sh');
  assert.ok(pontoUnico.includes('SUMMA_TAURI_FEATURES=prova-harness') && pontoUnico.includes('SUMMA_SHIM_PROVA=1'),
    'ponto único fixa a meta-feature e o shim de prova');
  const tutor = ler('../src-tauri/src/tutor.rs');
  assert.match(tutor, /#\[cfg\(feature = "prova-zen"\)\]\s*pub fn zen_ao_vivo_do_arquivo_prova/,
    'leitura do arquivo de prova só existe com a feature');
});

test('recorte visível: só as linhas que cruzam a caixa do listbox entram em cada posição', () => {
  const caixa = [773, 133, 314, 321];
  assert.equal(rectCruza([777, 137, 304, 48], caixa), true, 'linha no topo da lista está visível');
  assert.equal(rectCruza([777, 1009, 304, 48], caixa), false, 'linha abaixo da dobra não está visível');
  assert.equal(rectCruza([777, -100, 304, 48], caixa), false, 'linha acima da vista não está visível');
  const despejo = [
    {caminho: 'body', attrs: {}, rect: [0, 0, 1100, 668]},
    {caminho: 'body>div:nth-of-type(1)', attrs: {role: 'listbox'}, rect: caixa},
    {caminho: 'body>div:nth-of-type(1)>div:nth-of-type(1)', attrs: {role: 'option'}, rect: [777, 137, 304, 48]},
    {caminho: 'body>div:nth-of-type(1)>div:nth-of-type(2)', attrs: {role: 'option'}, rect: [777, 1201, 304, 64]},
  ];
  assert.deepEqual(caixaDoListbox(despejo), caixa);
  const opcoesVisiveis = linhasNaCaixa(despejo, caixa)
    .filter((linha) => linha.attrs?.role === 'option')
    .map((linha) => linha.caminho);
  assert.deepEqual(opcoesVisiveis, ['body>div:nth-of-type(1)>div:nth-of-type(1)']);
});
