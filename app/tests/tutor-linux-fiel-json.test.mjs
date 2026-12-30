// @ts-check
/* Guardas da fatia tutor-linux-fiel-json (716 px): a fiel 1.5.3 medida no
   mesmo run Linux gera o JSON estrutural, a medição e a foto do mesmo
   tamanho do porte; o comparador lista sumindo/sobrando/andando >2 px e a
   linha yDevice=716 (yCss 358 na foto = 326 no conteúdo); o hover do
   harness do porte mira a resposta (não o centro da janela, que cai nos
   PDFs); o workflow só liga tudo no dispatch manual `medir_tutor_linux`. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';

import {
  acharPreEPai, carregarTema, compararFaixa, compararTema, elementosNaFaixa,
  formatarTexto, lerArgumentosComparador, resumirRolagem, resumirSemRolagem,
  resumoMedicao, validarMedicaoSemRolagem,
} from '../scripts/comparar-fiel-porte-linux.mjs';
import {
  DPR_FIEL, ESPERA_WCO_MS, EXPRESSAO_ESTADO_WCO, RESERVA_FALLBACK_WCO,
  diagnosticoWcoFallback, erroWcoFallback, esperarWcoFiel, lerArgumentosFielLinux,
  normalizarEstadoWco, resumirMedicaoFiel, validarDespejoFiel, validarMedicaoFiel, wcoPronto,
} from '../scripts/capturar-153-tutormesa-linux.mjs';
import {
  ALVO_HOVER_RESPOSTA_CSS, LIMITES_FIEL_CONTEUDO, pontoHoverResposta,
} from '../scripts/provar-tauri-tutormesa-linux.mjs';

const RAIZ = new URL('..', import.meta.url);
const RAIZ_REPO = new URL('../../', import.meta.url);
const ler = (/** @type {string} */ relativo) => readFileSync(new URL(relativo, RAIZ), 'utf8').replace(/\r\n/g, '\n');
const fonteFiel = ler('scripts/capturar-153-tutormesa-linux.mjs');
const fonteComparador = ler('scripts/comparar-fiel-porte-linux.mjs');
const fonteHarness = ler('scripts/provar-tauri-tutormesa-linux.mjs');
const workflow = readFileSync(new URL('.github/workflows/app-testes.yml', RAIZ_REPO), 'utf8').replace(/\r\n/g, '\n');

/**
 * Compila uma árvore {tag, texto?, attrs?, rect, filhos?} no despejo
 * compacto do `despejarEstrutura` (pais, nth-of-type por tag, estilos).
 * @param {any} raiz
 * @param {{locale?: string, propriedades?: string[], estilos?: string[][]}} [opcoes]
 */
function compilar(raiz, opcoes = {}) {
  const tags = [];
  const linhas = [];
  /** @param {any} no @param {number} pai @param {any[]} irmaos */
  const visitar = (no, pai, irmaos) => {
    const tag = no.tag || 'div';
    let ti = tags.indexOf(tag);
    if (ti < 0) { tags.push(tag); ti = tags.length - 1; }
    const nth = irmaos.filter((s) => (s.tag || 'div') === tag).length + 1;
    irmaos.push(no);
    const indice = linhas.length;
    linhas.push([pai, ti, nth, no.texto || '', no.attrs || {}, no.rect, 0]);
    const irmaosDosFilhos = [];
    for (const filho of no.filhos || []) visitar(filho, indice, irmaosDosFilhos);
    return indice;
  };
  visitar(raiz, -1, []);
  return {
    locale: opcoes.locale ?? 'pt-BR',
    propriedades: opcoes.propriedades ?? ['color'],
    estilos: opcoes.estilos ?? [['rgb(0, 0, 0)']],
    tags,
    linhas,
  };
}

/** @param {any[]} filhos */
const corpo = (filhos) => ({tag: 'body', rect: [0, 0, 1190, 731], filhos});

/** Árvore da fiel (macOS/Linux): codeblock em y=327, pre em y=357, rótulo 360. */
const arvoreFiel = () => corpo([
  {tag: 'main', rect: [0, 44, 1190, 687], filhos: [
    {tag: 'aside', rect: [800, 44, 390, 687], filhos: [
      {tag: 'article', rect: [812, 1, 366, 460], filhos: [
        {tag: 'div', rect: [812, 327, 366, 103], filhos: [
          {tag: 'pre', rect: [813, 357, 364, 72]},
        ]},
        {tag: 'div', rect: [812, 430, 366, 30], filhos: [
          {tag: 'span', texto: '15:34', rect: [812, 440, 33, 18]},
          {tag: 'span', texto: 'Limite', rect: [900, 440, 50, 18]},
          {tag: 'span', texto: '2px', rect: [950, 440, 30, 18]},
        ]},
        {tag: 'button', attrs: {title: 'Copiar'}, rect: [1098, 437, 24, 24]},
      ]},
      {tag: 'button', rect: [766, 44, 33, 687], filhos: [
        {tag: 'span', texto: 'Formulário & apoio', rect: [775, 360, 16, 106]},
      ]},
    ]},
    {tag: 'span', texto: 'Só na fiel', rect: [10, 50, 40, 12]},
  ]},
]);

/** Árvore do porte Linux: codeblock 326, pre 356, rótulo 358/109, sobra caption. */
const arvorePorte = () => corpo([
  {tag: 'main', rect: [0, 44, 1190, 687], filhos: [
    {tag: 'aside', rect: [800, 44, 390, 687], filhos: [
      {tag: 'article', rect: [812, 1, 366, 460], filhos: [
        {tag: 'div', rect: [812, 326, 366, 103], filhos: [
          {tag: 'pre', rect: [813, 356, 364, 72]},
        ]},
        {tag: 'div', rect: [812, 430, 366, 30], filhos: [
          {tag: 'span', texto: '17:02', rect: [812, 440, 33, 18]},
          {tag: 'span', texto: 'Limite X', rect: [900, 440, 50, 18]},
          {tag: 'span', texto: '2px', rect: [952, 440, 30, 18]},
        ]},
        {tag: 'button', attrs: {title: 'Copiar'}, rect: [1098, 437, 24, 24]},
      ]},
      {tag: 'button', rect: [766, 44, 33, 687], filhos: [
        {tag: 'span', texto: 'Formulário & apoio', rect: [775, 358, 16, 109]},
      ]},
    ]},
  ]},
  {tag: 'div', attrs: {id: 'summa-caption-controls'}, rect: [1052, 0, 138, 43], filhos: [
    {tag: 'button', texto: '–', attrs: {title: 'Minimizar'}, rect: [1052, 0, 46, 43]},
  ]},
]);

const medicaoFiel = {
  dom: {
    pre: {rect: [813, 356.6484375, 364, 71.5], lineHeight: '23.25px', padding: ['12px', '12px', '12px', '12px']},
    codePre: {rect: [825, 370.1484375, 270, 43.25], lineHeight: '23.25px'},
    constSpan: {rect: [825, 370.1484375, 45, 19.5]},
    preTexto: [[825, 370.1484375, 45, 19.5], [825, 393.8984375, 72, 19.5]],
  },
  katex: [{}, {}, {}, {}, {}, {}, {}],
};
const medicaoPorte = {
  dom: {
    pre: {rect: [813, 356, 364, 71.5], lineHeight: '23.25px', padding: ['11.75px', '12px', '11.75px', '12px']},
    codePre: {rect: [825, 369.75, 270, 43], lineHeight: '24px'},
    constSpan: {rect: [825, 369.75, 45, 19]},
    preTexto: [[825, 369.75, 45, 19], [825, 393.75, 153, 19]],
  },
  katex: [{}, {}, {}, {}, {}, {}, {}],
};

test('fiel Linux: argumentos, despejo, medição e fonte do harness (puro)', () => {
  const opcoes = lerArgumentosFielLinux(['--desk', '/tmp/ref153', '--tema', 'escuro', '--saida', 'saida-fiel']);
  assert.equal(opcoes.desk, path.resolve('/tmp/ref153'));
  assert.equal(opcoes.tema, 'escuro');
  assert.equal(opcoes.saida, path.resolve('saida-fiel'));
  assert.equal(opcoes.timeoutMs, 240000);
  assert.equal(lerArgumentosFielLinux(['--desk', '/tmp/ref153']).tema, 'claro', 'tema padrão claro');
  assert.throws(() => lerArgumentosFielLinux([]), /--desk=null; esperado a cópia isolada da 1\.5\.3/);
  assert.throws(() => lerArgumentosFielLinux(['--desk', '/tmp/ref153', '--tema', 'azul']), /--tema="azul"; esperado claro\|escuro/);
  assert.throws(() => lerArgumentosFielLinux(['--desk', '/tmp/ref153', '--timeout-ms', '0']), /--timeout-ms="0"; esperado número de ms > 0/);

  const dump = compilar(arvoreFiel());
  assert.equal(validarDespejoFiel(dump), true);
  assert.throws(() => validarDespejoFiel(compilar(arvoreFiel(), {locale: 'C'})), /locale da fiel ≠ pt-BR/);
  const corpo763 = compilar(corpo([{tag: 'span', rect: [0, 0, 10, 10]}]));
  corpo763.linhas[0][5] = [0, 0, 1190, 763];
  assert.throws(() => validarDespejoFiel(corpo763), /esperado body \[0,0,1190,731\]/);
  assert.throws(() => validarDespejoFiel({}), /sem linhas/);

  assert.equal(validarMedicaoFiel(medicaoFiel), true);
  assert.throws(() => validarMedicaoFiel({dom: {}}), /sem dom\.pre/);
  const resumo = resumirMedicaoFiel(medicaoFiel);
  assert.deepEqual(resumo.preRect, [813, 356.6484375, 364, 71.5]);
  assert.equal(resumo.linhaPre, '23.25px');
  assert.equal(resumo.alturaPre, 71.5);
  assert.equal(resumo.linhasPre, 2);
  assert.equal(resumo.katex, 7);
  assert.equal(DPR_FIEL, 2);

  assert.match(fonteFiel, /process\.platform !== 'linux'/, 'recusa fora do Linux');
  assert.match(fonteFiel, /DISPLAY ausente/, 'exige Xvfb/DISPLAY');
  assert.match(fonteFiel, /Emulation\.setDeviceMetricsOverride/, 'viewport lógico por CDP');
  assert.match(fonteFiel, /deviceScaleFactor: DPR_FIEL/, 'DPR 2 como o par');
  assert.match(fonteFiel, /LIMITES_FIEL_CONTEUDO\.width, height: LIMITES_FIEL_CONTEUDO\.height/, '1190×731 CSS (conteúdo)');
  assert.match(fonteFiel, /extrairFonteDespejo/, 'mesmo despejo estrutural do porte via CDP');
  assert.match(fonteFiel, /extrairFonteMedicaoPreMono/, 'mesma medição pré-mono do porte via CDP');
  assert.match(fonteFiel, /exigirMateriaSintetica/, 'guarda da matéria sintética');
  assert.match(fonteFiel, /fiel-mesa-\$\{tema\}\.json/, 'grava o JSON estrutural da fiel');
  assert.match(fonteFiel, /fiel-mesa-\$\{tema\}\.png/, 'grava a foto da fiel');
  assert.match(fonteFiel, /medicao-fiel-\$\{tema\}\.json/, 'grava a medição da fiel');
  assert.match(fonteFiel, /preencherBarraTitulo/, 'faixa de 32 px CSS como o par');
  assert.match(fonteFiel, /Page\.captureScreenshot/, 'foto pelo CDP (sem ImageMagick)');
  assert.match(fonteFiel, /criarBaseIsolada/, 'base isolada comum');
  assert.match(fonteFiel, /lancarAppIsolado/, 'lançamento pela função única');
  assert.match(fonteFiel, /argumentosElectronIsolados/, '--user-data-dir temporário obrigatório');
  assert.match(fonteFiel, /encerrarArvoreDoFilho/, 'encerra só a árvore do pid lançado');
  const inicioAmbiente = fonteFiel.indexOf('function ambienteDaFiel(');
  const fimAmbiente = fonteFiel.indexOf('\n}', inicioAmbiente);
  const blocoAmbiente = fonteFiel.slice(inicioAmbiente, fimAmbiente);
  assert.ok(inicioAmbiente > 0 && fimAmbiente > inicioAmbiente, 'ambienteDaFiel localizado');
  assert.match(blocoAmbiente, /delete\s+ambiente\.SUMMA_SYSTEM_TITLEBAR/,
    'env da fiel não herda SUMMA_SYSTEM_TITLEBAR do shell (não desliga o WCO silenciosamente)');
  assert.ok(!/SUMMA_SYSTEM_TITLEBAR\s*:/.test(blocoAmbiente), 'não liga SUMMA_SYSTEM_TITLEBAR no env da fiel');
  assert.match(fonteFiel, /montarEstadoTravado\('plano-congelado', \{\n\s+lado: 'fiel'/, 'semente pelo módulo travado, lado fiel (a mesma do porte)');
  assert.match(fonteFiel, /conferirSementeSintetica\(runtime, CURSO_NOME\)/, 'guarda da semente sintética antes do spawn');
  assert.match(fonteFiel, /INSTANTE_CONGELADO_MS/, 'instante congelado igual ao do porte');
  assert.match(fonteFiel, /medirLarguraMensagensSemRolagem/, 'mede o estado SEM overflow com a mesma função da sonda do porte');
  assert.match(fonteFiel, /validarMedicaoSemRolagem\(semRolagem, 'fiel'\)/, 'valida transborda=false antes de gravar');
  assert.match(fonteFiel, /sem-rolagem-fiel-\$\{tema\}\.json/, 'grava o estado sem rolagem da fiel no mesmo run');
  assert.match(fonteFiel, /antes do turno/, 'medição sem rolagem ocorre antes de o turno encher a conversa');
  assert.ok(!/writeFileSync\([^)]*(desk|config|estado|review|tutor-sessoes)\.json/.test(fonteFiel), 'harness não escreve estado de estudo no próprio roteiro');
  assert.ok(!/\bswift\b|screencapture|pbpaste|pbcopy/.test(fonteFiel), 'sem ferramenta só-macOS no harness Linux');
  assert.ok(!/\bpkill\b|\bkillall\b|pgrep\s+-f/.test(fonteFiel), 'sem kill por nome/pattern');
});

test('fiel Linux: espera o windowControlsOverlay e a reserva real antes do despejo (ERRO_WCO_FALLBACK)', async () => {
  const overlayOk = {
    existe: true, visible: true,
    rect: {x: 0, y: 0, width: 1077, height: 43}, innerWidth: 1190, titlebarReserve: '113px',
  };
  const fallback = {existe: true, visible: false, rect: null, titlebarReserve: '138px'};
  const rAF = {
    existe: true, visible: true,
    rect: {x: 0, y: 0, width: 1077, height: 43}, innerWidth: 1190, titlebarReserve: '138px',
  };

  assert.equal(wcoPronto(overlayOk), true, 'innerWidth 1190 − (0 + 1077) = 113px');
  assert.equal(wcoPronto({...overlayOk, titlebarReserve: ' 113px '}), true, 'reserva aparada');
  assert.equal(wcoPronto({
    ...overlayOk, rect: {x: 0, y: 0, width: 1052, height: 43}, titlebarReserve: '138px',
  }), true, 'reserva legítima de 138 px (1190 − 1052) passa, não é o fallback');
  assert.equal(wcoPronto(fallback), false, 'overlay ainda invisível com fallback 138px');
  assert.equal(wcoPronto(rAF), false, 'sync em rAF gravou 138px antes de o overlay atualizar (esperado 113px)');
  assert.equal(wcoPronto({
    ...overlayOk, rect: {x: 0, y: 0, width: 1190, height: 43}, titlebarReserve: '0px',
  }), false, 'reserva real 0px recusada');
  assert.equal(wcoPronto({...overlayOk, rect: {x: 0, y: 0, width: 0, height: 43}, titlebarReserve: '1190px'}),
    false, 'rect com width 0 recusado');
  assert.equal(wcoPronto({...overlayOk, rect: null}), false, 'rect nulo recusado');
  assert.equal(wcoPronto({...overlayOk, rect: {x: 0, y: 0, width: 1077}}), false, 'rect incompleto recusado');
  assert.equal(wcoPronto({...overlayOk, innerWidth: undefined}), false, 'sem innerWidth não confirma a reserva');
  assert.equal(wcoPronto({...overlayOk, titlebarReserve: '112px'}), false, 'reserva CSS diferente da esperada recusada');
  assert.equal(wcoPronto({...overlayOk, titlebarReserve: ''}), false, 'reserva vazia recusada');
  assert.equal(wcoPronto({...overlayOk, visible: 'true'}), false, 'visible precisa ser booleano true');
  assert.equal(wcoPronto(null), false);

  assert.deepEqual(normalizarEstadoWco(overlayOk),
    {visible: true, rect: {x: 0, y: 0, width: 1077, height: 43}, titlebarReserve: '113px'});
  assert.deepEqual(normalizarEstadoWco({visible: false, rect: null, titlebarReserve: '138px'}),
    {visible: false, rect: null, titlebarReserve: '138px'});
  assert.deepEqual(normalizarEstadoWco({visible: true, rect: {x: 1}, titlebarReserve: '113px'}),
    {visible: true, rect: null, titlebarReserve: '113px'}, 'rect incompleto vira null');
  assert.deepEqual(
    normalizarEstadoWco({visible: false, rect: null, titlebarReserve: '', erroCdp: 'CDP avaliar falhou: alvo fechado'}),
    {visible: false, rect: null, titlebarReserve: '', erroCdp: 'CDP avaliar falhou: alvo fechado'},
    'erroCdp preservado no estado normalizado');

  const diagnostico = diagnosticoWcoFallback('claro', fallback);
  assert.equal(diagnostico.erro, 'ERRO_WCO_FALLBACK');
  assert.equal(diagnostico.tema, 'claro');
  assert.equal(diagnostico.visible, false);
  assert.equal(diagnostico.rect, null);
  assert.equal(diagnostico.titlebarReserve, '138px');

  const diagnosticoCdp = diagnosticoWcoFallback('claro', {
    visible: false, rect: null, titlebarReserve: '', erroCdp: 'CDP avaliar falhou: alvo fechado',
  });
  assert.deepEqual(diagnosticoCdp, {
    erro: 'ERRO_WCO_FALLBACK', tema: 'claro', visible: false, rect: null, titlebarReserve: '',
    erroCdp: 'CDP avaliar falhou: alvo fechado',
  }, 'diagnóstico mantém erroCdp para não reportar CDP quebrado como corrida de boot');

  const erro = erroWcoFallback('claro', rAF, 5000);
  assert.equal(erro.codigo, 'ERRO_WCO_FALLBACK');
  assert.match(erro.message, /^ERRO_WCO_FALLBACK: tema=claro .*5000 ms/);
  assert.match(erro.message, /visible=true/);
  assert.match(erro.message, /--titlebar-reserve="138px"/);
  assert.match(erro.message, /rect=\{"x":0/);
  assert.match(erro.message, /rect válido com width > 0/);

  const erroCdp = erroWcoFallback('claro', {
    visible: false, rect: null, titlebarReserve: '', erroCdp: 'CDP avaliar falhou: alvo fechado',
  }, 5000);
  assert.equal(erroCdp.codigo, 'ERRO_WCO_FALLBACK');
  assert.match(erroCdp.message, /erroCdp="CDP avaliar falhou: alvo fechado"/);
  assert.match(erroCdp.message, /CDP falhou ao ler o windowControlsOverlay/);
  assert.ok(!/sync\(\) da barra/.test(erroCdp.message), 'CDP quebrado não é reportado como corrida de boot');

  let chamadas = 0;
  const cdp = {
    avaliar: async (expressao) => {
      chamadas += 1;
      assert.equal(expressao, EXPRESSAO_ESTADO_WCO);
      return chamadas === 1 ? rAF : overlayOk;
    },
  };
  const espera = await esperarWcoFiel(cdp, {esperaMs: ESPERA_WCO_MS, intervaloMs: 1});
  assert.equal(espera.pronto, true);
  assert.equal(chamadas, 2, 'repete até sair do fallback');
  assert.equal(espera.estado.titlebarReserve, '113px');

  const cdpFalho = {avaliar: async () => ({existe: true, visible: false, rect: null, titlebarReserve: '138px'})};
  const semWco = await esperarWcoFiel(cdpFalho, {esperaMs: 12, intervaloMs: 2});
  assert.equal(semWco.pronto, false, 'sem WCO visível após timeout não silencia');
  assert.equal(semWco.estado.titlebarReserve, '138px');
  assert.deepEqual(diagnosticoWcoFallback('escuro', semWco.estado), {
    erro: 'ERRO_WCO_FALLBACK', tema: 'escuro', visible: false, rect: null, titlebarReserve: '138px',
  });

  const cdpAusente = {avaliar: async () => { throw new Error('CDP avaliar falhou: alvo fechado'); }};
  const ausente = await esperarWcoFiel(cdpAusente, {esperaMs: 8, intervaloMs: 2});
  assert.equal(ausente.pronto, false);
  assert.equal(ausente.estado.visible, false);
  assert.equal(ausente.estado.rect, null);
  assert.equal(ausente.estado.erroCdp, 'CDP avaliar falhou: alvo fechado');
  assert.equal(diagnosticoWcoFallback('claro', ausente.estado).erroCdp, 'CDP avaliar falhou: alvo fechado',
    'CDP quebrado preservado no diagnóstico');
  assert.match(erroWcoFallback('claro', ausente.estado).message,
    /erroCdp="CDP avaliar falhou: alvo fechado"/, 'erro nomeado inclui o erro CDP no log');

  assert.equal(ESPERA_WCO_MS, 5000);
  assert.equal(RESERVA_FALLBACK_WCO, 138);
  assert.match(EXPRESSAO_ESTADO_WCO, /navigator\.windowControlsOverlay/);
  assert.match(EXPRESSAO_ESTADO_WCO, /getTitlebarAreaRect/);
  assert.match(EXPRESSAO_ESTADO_WCO, /innerWidth/);
  assert.match(EXPRESSAO_ESTADO_WCO, /getComputedStyle\(document\.documentElement\)/);
  assert.match(EXPRESSAO_ESTADO_WCO, /--titlebar-reserve/);
  assert.match(EXPRESSAO_ESTADO_WCO, /overlay\?\.visible === true/);

  const posEspera = fonteFiel.indexOf('esperarWcoFiel(cdp');
  const posDespejo = fonteFiel.indexOf('const despejo = await cdp.avaliar');
  assert.ok(posEspera > 0 && posDespejo > posEspera, 'espera o WCO antes do despejo de cada tema');
  assert.match(fonteFiel, /ERRO_WCO_FALLBACK/, 'falha nomeada quando o WCO fica no fallback');
  const inicioFallback = fonteFiel.indexOf('if (!esperaWco.pronto)');
  const fimFallback = fonteFiel.indexOf('const wco = normalizarEstadoWco', inicioFallback);
  const blocoFallback = fonteFiel.slice(inicioFallback, fimFallback);
  assert.ok(inicioFallback > 0 && fimFallback > inicioFallback, 'bloco do ERRO_WCO_FALLBACK localizado');
  assert.match(blocoFallback, /writeFileSync\(path\.join\(saida, `wco-fallback-fiel-\$\{tema\}\.json`\)/,
    'diagnóstico gravado em arquivo próprio wco-fallback-fiel-<tema>.json');
  assert.match(blocoFallback, /JSON\.stringify\(diagnostico, null, 2\)/, 'grava o diagnóstico completo (com erroCdp)');
  assert.ok(!blocoFallback.includes('medicao-fiel-'), 'ERRO_WCO_FALLBACK não sobrescreve medicao-fiel-<tema>.json');
  assert.match(fonteFiel, /wco=\$\{JSON\.stringify\(wco\)\}/, 'log registra o WCO final');
});

test('comparador fiel Linux × porte: sumindo/sobrando/>2 px, texto e linha yCss=358', () => {
  const opcoes = lerArgumentosComparador(['--dir', 'provas-x', '--json']);
  assert.equal(opcoes.dir, path.resolve('provas-x'));
  assert.equal(opcoes.json, true);
  assert.throws(() => lerArgumentosComparador(['--dir']), /--dir sem valor/);
  assert.throws(() => lerArgumentosComparador(['--talvez']), /flag desconhecida --talvez/);

  const fiel = compilar(arvoreFiel());
  const porte = compilar(arvorePorte(), {locale: 'C'});
  const r = compararTema(fiel, porte, {medicaoFiel, medicaoPorte});
  assert.equal(r.fielLinhas, fiel.linhas.length);
  assert.equal(r.porteLinhas, porte.linhas.length);
  assert.equal(r.fielLocale, 'pt-BR');
  assert.equal(r.porteLocale, 'C');

  assert.equal(r.grupos.sumindo.length, 1, 'a span "Só na fiel" sumiu no porte');
  assert.match(r.grupos.sumindo[0], /^FALTA-NO-PORTE .* "Só na fiel"/);
  assert.equal(r.grupos.sobrando.length, 2, 'div dos controles de legenda + botão sobram no porte');
  assert.ok(r.grupos.sobrando.some((linha) => /^SOBRA-NO-PORTE .*<button>/.test(linha)));

  assert.equal(r.grupos.andouMaisDe2px.length, 1, 'só o rótulo lateral andou >2 px (Δy=2, Δh=3)');
  assert.match(r.grupos.andouMaisDe2px[0], /^CAIXA .*: fiel=\[775,360,16,106\] porte=\[775,358,16,109\]/);
  assert.ok(!r.grupos.andouMaisDe2px.some((linha) => linha.includes('2px')), 'Δx=2 px está dentro da tolerância');

  assert.equal(r.grupos.textoDiferente.length, 1, 'só "Limite" × "Limite X"; a hora vira <HORA>');
  assert.match(r.grupos.textoDiferente[0], /^TEXTO .*fiel="Limite".*porte="Limite X"/);
  assert.ok(!r.grupos.textoDiferente.some((linha) => linha.includes('15:34')), 'relógio normalizado');
  assert.equal(r.grupos.attrsDiferentes.length, 0);
  assert.equal(r.grupos.estilosDiferentes.length, 0);
  assert.equal(r.totalFalhas, 5);

  assert.equal(r.y.yDevice, 716);
  assert.equal(r.y.yImagemCss, 358);
  assert.equal(r.y.padTituloCss, 32);
  assert.equal(r.y.yConteudoCss, 326);
  const codeblock = r.y.linhaDaFoto.find((item) => item.fiel && item.fiel[0] === 812 && item.fiel[2] === 366);
  assert.ok(codeblock, 'a faixa y=326 do conteúdo contém o codeblock');
  assert.deepEqual(codeblock?.fiel, [812, 327, 366, 103]);
  assert.deepEqual(codeblock?.porte, [812, 326, 366, 103]);
  assert.deepEqual(codeblock?.delta, [0, 1, 0, 0]);
  const rotulo = r.y.linhaDoDespejo.find((item) => item.texto === 'Formulário & apoio');
  assert.ok(rotulo, 'a faixa y=358 do despejo contém o rótulo lateral');
  assert.deepEqual(rotulo?.fiel, [775, 360, 16, 106]);
  assert.deepEqual(rotulo?.porte, [775, 358, 16, 109]);
  assert.deepEqual(rotulo?.delta, [0, 2, 0, 3]);
  assert.deepEqual(r.y.preECodeblock.pre.fiel?.rect, [813, 357, 364, 72]);
  assert.deepEqual(r.y.preECodeblock.pre.porte?.rect, [813, 356, 364, 72]);
  assert.deepEqual(r.y.preECodeblock.pre.delta, [0, 1, 0, 0]);
  assert.deepEqual(r.y.preECodeblock.pai.delta, [0, 1, 0, 0]);

  assert.deepEqual(r.medicao?.fiel, resumoMedicao(medicaoFiel));
  assert.deepEqual(r.medicao?.deltaPre, [0, 0.6484, 0, 0]);
  assert.deepEqual(r.medicao?.deltaCodePre, [0, 0.3984, 0, 0.25]);
  assert.deepEqual(r.medicao?.deltaConst, [0, 0.3984, 0, 0.5]);
  assert.equal(r.medicao?.fiel?.katex, 7);

  const expandidoFiel = {locale: 'pt-BR', linhas: [{caminho: 'body>pre:nth-of-type(1)', tag: 'pre', texto: '', attrs: {}, rect: [813, 357, 364, 72], estilo: {}}]};
  assert.equal(elementosNaFaixa(expandidoFiel, 358, 2).length, 1, 'topo a 1 px da linha entra pela margem 2');
  assert.equal(elementosNaFaixa(expandidoFiel, 354, 2).length, 0, 'topo a 3 px fica fora da margem 2');
  assert.deepEqual(compararFaixa(expandidoFiel, expandidoFiel, 358)[0]?.delta, [0, 0, 0, 0]);
  assert.deepEqual(acharPreEPai({locale: 'pt-BR', linhas: [
    {caminho: 'body>div:nth-of-type(1)', tag: 'div', texto: '', attrs: {}, rect: [812, 327, 366, 103], estilo: {}},
    {caminho: 'body>div:nth-of-type(1)>pre:nth-of-type(1)', tag: 'pre', texto: '', attrs: {}, rect: [813, 357, 364, 72], estilo: {}},
  ]}).pai?.rect, [812, 327, 366, 103]);

  const texto = formatarTexto({claro: r});
  assert.match(texto, /yDevice=716 \(yCss da foto=358; .*yCss=326\)/);
  assert.match(texto, /faixa yCss=326 no conteúdo/);
  assert.match(texto, /faixa yCss=358 no despejo/);
  assert.match(texto, /sumindo \(fiel sem porte\) \(1\):/);
  assert.match(texto, /andou mais de 2 px \(CAIXA\) \(1\):/);
  assert.match(texto, /delta=\[0,1,0,0\]/);

  assert.throws(() => carregarTema(path.resolve('/tmp/pasta-que-nao-existe-fiel'), 'claro'), /ausente; esperado o despejo fiel-mesa-claro\.json/);
  assert.match(fonteComparador, /toleranciaPx: LIMIAR_PX/, 'tolerância da fase 1 (2 px)');
  assert.match(fonteComparador, /compararEstruturas/, 'reusa o comparador estrutural do par');
  assert.match(fonteComparador, /Y_DEVICE_FIEL = 716/, 'linha do yDevice=716');
  assert.ok(!/\bpkill\b|\bkillall\b/.test(fonteComparador), 'sem kill por nome/pattern');
});

test('comparador: rolagem com overflow (356/354/356, Δ=0) e estado sem overflow (390 − 24 = 366)', () => {
  /** @param {number} artigo @param {number} codeblock @param {number} pre */
  const arvore = (artigo, codeblock, pre) => corpo([
    {tag: 'main', rect: [0, 44, 1190, 687], filhos: [
      {tag: 'aside', rect: [800, 44, 390, 687], filhos: [
        {tag: 'div', attrs: {id: 'messages'}, rect: [800, 84, 390, 403], filhos: [
          {tag: 'article', rect: [812, 1, artigo, 460], filhos: [
            {tag: 'div', rect: [812, 1, artigo, 428], filhos: [
              {tag: 'div', rect: [812, 326, codeblock, 104], filhos: [
                {tag: 'pre', rect: [813, 356, pre, 73]},
              ]},
            ]},
          ]},
        ]},
      ]},
    ]},
  ]);
  /** @param {number} b4 */
  const medicao = (b4) => ({
    dom: {pre: {rect: [813, 356, 354, 73], lineHeight: '23.25px', padding: ['12px', '12px', '12px', '12px']}},
    katex: [{}, {}, {}, {}, {rect: [812, 120, b4, 29]}, {}, {}],
  });

  const antes = compararTema(
    compilar(arvore(356, 356, 354)),
    compilar(arvore(366, 366, 364), {locale: 'C'}),
    {medicaoFiel: medicao(356), medicaoPorte: medicao(366)},
  );
  assert.equal(antes.rolagem.fiel.paddingH, 12, 'offset esquerdo do artigo = padding horizontal (--space-5)');
  assert.equal(antes.rolagem.fiel.barra, 10, 'fiel Linux/Chromium: 390 − 24 − 356 = 10');
  assert.equal(antes.rolagem.porte.barra, 0, 'porte WebKitGTK overlay sem o shim: 390 − 24 − 366 = 0');
  assert.equal(antes.rolagem.delta.barra, 10);
  assert.equal(antes.rolagem.fiel.b4?.[2], 356, 'b4 = katex[4] (wrapper de largura de coluna)');
  assert.deepEqual([antes.rolagem.delta.codeblock, antes.rolagem.delta.pre, antes.rolagem.delta.b4], [10, 10, 10]);

  const comReserva = compararTema(
    compilar(arvore(356, 356, 354)),
    compilar(arvore(356, 356, 354), {locale: 'C'}),
    {medicaoFiel: medicao(356), medicaoPorte: medicao(356)},
  );
  assert.equal(comReserva.rolagem.porte.barra, 10,
    'porte com a reserva Linux de 10px (padding-right 22px, overlay 0): 390 − 24 − 356 = 10');
  assert.deepEqual([
    comReserva.rolagem.delta.barra, comReserva.rolagem.delta.codeblock,
    comReserva.rolagem.delta.pre, comReserva.rolagem.delta.b4,
  ], [0, 0, 0, 0], 'condição 1 COM overflow: 356/354/356, Δ=0');

  const semRolagemFiel = {
    transborda: false, scrollHeight: 403, clientHeight: 403, offsetWidth: 390, clientWidth: 390,
    rect: [800, 84, 390, 403], paddingLeft: 12, paddingRight: 12, inlinePaddingRight: '',
    bordas: 0, barra: 0, larguraUtil: 366, filhos: 0,
  };
  const semRolagemPorte = {...semRolagemFiel};
  const sem = compararTema(
    compilar(arvore(356, 356, 354)),
    compilar(arvore(356, 356, 354), {locale: 'C'}),
    {semRolagemFiel, semRolagemPorte},
  );
  assert.equal(sem.semRolagem.fiel.transborda, false);
  assert.equal(sem.semRolagem.porte.transborda, false);
  assert.equal(sem.semRolagem.fiel.larguraUtil, 366, 'sem overflow: 390 − 12 − 12 = 366 (sem a reserva de 10px)');
  assert.deepEqual([sem.semRolagem.delta.barra, sem.semRolagem.delta.larguraUtil, sem.semRolagem.delta.paddingRight], [0, 0, 0]);
  assert.equal(sem.semRolagem.porte.inlinePaddingRight, '', 'o shim Linux não deixa inline no estado sem overflow');

  const texto = formatarTexto({claro: comReserva});
  assert.match(texto, /rolagem \(#messages\): fiel=\[800,84,390,403\] porte=\[800,84,390,403\] paddingH fiel=12 porte=12 barra fiel=10 porte=10 delta=0/);
  assert.match(texto, /larguras: codeblock fiel=356 porte=356 delta=0; pre fiel=354 porte=354 delta=0; b4 \(katex\[4\]\) fiel=356 porte=356 delta=0/);
  const textoSem = formatarTexto({claro: sem});
  assert.match(textoSem, /sem rolagem \(#messages, antes do turno\): transborda fiel=false porte=false; barra fiel=0 porte=0 delta=0; larguraUtil fiel=366 porte=366 delta=0; paddingRight fiel=12 porte=12 inline porte=""/);

  const expandido = {locale: 'pt-BR', linhas: []};
  const vazio = resumirRolagem(expandido, expandido, {}, {});
  assert.equal(vazio.fiel.barra, null, 'sem #messages não inventa barra');
  assert.equal(vazio.fiel.b4, null, 'sem katex[4] não inventa b4');
  assert.equal(resumirSemRolagem(null, null), null, 'sem as medições sem rolagem não inventa');
  assert.equal(compararTema(compilar(arvore(356, 356, 354)), compilar(arvore(356, 356, 354), {locale: 'C'})).semRolagem, null,
    'compararTema sem opções sem-rolagem devolve semRolagem null');

  assert.equal(validarMedicaoSemRolagem(semRolagemPorte, 'porte'), true);
  assert.throws(() => validarMedicaoSemRolagem({...semRolagemPorte, transborda: true}, 'porte'),
    /medição sem rolagem do porte com transborda=true/);
  assert.throws(() => validarMedicaoSemRolagem({...semRolagemPorte, larguraUtil: null}, 'fiel'),
    /medição sem rolagem do fiel sem os campos esperados/);
});

test('harness do porte: hover mira a resposta (não o centro da janela)', () => {
  const geometria = {x: 40, y: 50, width: 2380, height: 1462};
  const alvo = pontoHoverResposta(geometria);
  assert.deepEqual(alvo, {x: 40 + 995 * 2, y: 50 + 250 * 2});
  assert.ok(ALVO_HOVER_RESPOSTA_CSS.x > LIMITES_FIEL_CONTEUDO.width / 2, 'x=995 está no aside (800..1190), não no PDF');
  assert.ok(ALVO_HOVER_RESPOSTA_CSS.x < LIMITES_FIEL_CONTEUDO.width, 'x dentro da largura de conteúdo');
  assert.ok(ALVO_HOVER_RESPOSTA_CSS.y > 84 && ALVO_HOVER_RESPOSTA_CSS.y < 429, 'y no markdown visível (84..429)');
  assert.ok(alvo.x < geometria.x + geometria.width && alvo.y < geometria.y + geometria.height, 'ponto físico dentro da janela 2380×1462');
  assert.match(fonteHarness, /const \{x, y\} = pontoHoverResposta\(geometria\)/, 'estacionarMouse usa o alvo da resposta');
  assert.ok(!/geometria\.width \/ 2/.test(fonteHarness), 'não volta a centralizar na janela inteira');
  assert.match(fonteHarness, /ALVO_HOVER_RESPOSTA_CSS/, 'constante documentada do alvo');
});

test('workflow: fiel do mesmo run só no dispatch manual, sem token e sem afrouxar', () => {
  const inicioJob = workflow.indexOf('dois-monitores-linux:');
  const fimJob = workflow.indexOf('Artefato medição Tutor Linux', inicioJob);
  const job = workflow.slice(inicioJob, fimJob > inicioJob ? fimJob : undefined);
  assert.ok(inicioJob > 0 && fimJob > inicioJob, 'job dois-monitores-linux localizado');

  assert.match(job, /- name: Checkout da fiel 1\.5\.3 \(somente leitura\)\n\s+if: \$\{\{ github\.event_name == 'workflow_dispatch' && \(inputs\.medir_tutor_linux == true \|\| inputs\.medir_rolagem_linux == true\) \}\}\n\s+continue-on-error: true\n\s+uses: actions\/checkout@v4\n\s+with:\n\s+repository: FariaDev\/summa\n\s+ref: v1\.5\.3\n\s+path: ref153-src\n\s+fetch-depth: 1/,
    'checkout da fiel 1.5.3 público no gate manual (tutor ou popover de modelos, uma cópia só)');
  assert.match(job, /- name: Preparar a fiel 1\.5\.3 para CDP \(Linux\)\n\s+if: \$\{\{ github\.event_name == 'workflow_dispatch' && \(inputs\.medir_tutor_linux == true \|\| inputs\.medir_rolagem_linux == true\) \}\}/);
  assert.match(job, /node scripts\/preparar-fiel-cdp\.mjs --origem "\$GITHUB_WORKSPACE\/ref153-src\/desk" --destino "\$GITHUB_WORKSPACE\/ref153"/);
  assert.match(job, /- name: Medir fiel 1\.5\.3 no Linux\/WebKitGTK \(Xvfb \+ DPR 2\)\n\s+if: \$\{\{ github\.event_name == 'workflow_dispatch' && inputs\.medir_tutor_linux == true \}\}/);
  assert.match(job, /Xvfb :97 -screen 0 2600x1800x24/, 'Xvfb próprio da fiel (:97)');
  assert.match(job, /for tema in claro escuro; do\n\s+node scripts\/capturar-153-tutormesa-linux\.mjs --desk "\$DESK" --tema "\$tema" --saida provas-tutor-linux/,
    'dois temas da fiel pelo harness Linux');
  assert.match(job, /- name: Comparar fiel 1\.5\.3 Linux × porte \(mesmo run\)\n\s+if: \$\{\{ success\(\) && github\.event_name == 'workflow_dispatch' && inputs\.medir_tutor_linux == true \}\}/);
  assert.match(job, /node scripts\/analisar-tutormesa-katex-codigo\.mjs --dir "\$D" --json > "\$D\/analise-katex-codigo-fiel-linux\.json"/);
  assert.match(job, /node scripts\/comparar-fiel-porte-linux\.mjs --dir "\$D" --json > "\$D\/comparacao-fiel-linux\.json"/);
  assert.match(job, /node scripts\/comparar-fiel-porte-linux\.mjs --dir "\$D" \| tee "\$D\/comparacao-fiel-linux\.txt"/);
  assert.match(job, /fiel-mesa-\$tema\.json/, 'falha nomeada se o JSON da fiel não saiu');
  assert.match(job, /"sem-rolagem-fiel-\$tema\.json" "sem-rolagem-porte-\$tema\.json"/,
    'falha nomeada se a medição SEM overflow dos dois lados não saiu (condição 1)');

  const blocoNovo = job.slice(job.indexOf('Checkout da fiel 1.5.3'));
  assert.ok(!/continue-on-error/.test(blocoNovo.replace('continue-on-error: true\n        uses: actions/checkout@v4', 'uses: actions/checkout@v4')),
    'só o checkout da fiel usa continue-on-error; medição/comparação são hard-fail');
  assert.ok(!/secrets\.|\$\{\{ github\.token \}\}|GH_TOKEN|GITHUB_TOKEN/.test(blocoNovo), 'sem token no fluxo da fiel (repo público)');
  assert.match(workflow, /name: tutor-linux-webkitgtk\n\s+path: app\/provas-tutor-linux\//, 'artefato único com fiel+porte');
});
