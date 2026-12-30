// @ts-check
/* Comportamento do cálculo puro da prova Linux de dois monitores:
   espelho do `placeWindow`/`titleBarVisible` da 1.5.3
   (`desk/lib.cjs:50-77`). */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CENARIOS_DOIS_MONITORES, interpretarListaXrandr, placeWindow, titleBarVisible,
  validarLayoutDoisMonitores,
} from '../scripts/geometria-dois-monitores.mjs';

const SAIDA_XRANDR = [
  'Monitors: 2',
  ' 0: *esquerdo 1920/508x1080/286+0+0 screen',
  ' 1: direito 1280/339x800/212+1920+0 screen',
  '',
].join('\n');

const MONITORES = interpretarListaXrandr(SAIDA_XRANDR);
const PRIMARIO = MONITORES.find((m) => m.primario)?.nome ?? '';
const TELAS = MONITORES.map((m) => ({id: m.nome, workArea: m.area}));

/** @param {string} nome */
function cenarioPorNome(nome) {
  const achado = CENARIOS_DOIS_MONITORES.find((c) => c.nome === nome);
  assert.ok(achado, `cenário ${nome} definido em CENARIOS_DOIS_MONITORES`);
  return achado;
}

test('xrandr --listmonitors vira dois monitores: primário à esquerda e segundo à direita', () => {
  assert.deepEqual(MONITORES, [
    {nome: 'esquerdo', primario: true, area: {x: 0, y: 0, width: 1920, height: 1080}},
    {nome: 'direito', primario: false, area: {x: 1920, y: 0, width: 1280, height: 800}},
  ]);
});

test('xrandr --listmonitors aceita o + automático e coordenada negativa', () => {
  const saida = [
    'Monitors: 2',
    ' 0: +*eDP-1 1920/344x1080/193+0+0  eDP-1',
    ' 1: +HDMI-1 1920/480x1080/270+-1920+0  HDMI-1',
    '',
  ].join('\n');
  assert.deepEqual(interpretarListaXrandr(saida), [
    {nome: 'eDP-1', primario: true, area: {x: 0, y: 0, width: 1920, height: 1080}},
    {nome: 'HDMI-1', primario: false, area: {x: -1920, y: 0, width: 1920, height: 1080}},
  ]);
});

test('cenário segunda: bounds inteiros no 2º monitor ficam iguais aos semeados', () => {
  const cenario = cenarioPorNome('segunda');
  const esperado = placeWindow(TELAS, PRIMARIO, cenario.bounds);
  assert.deepEqual(esperado, {x: 2000, y: 80, width: 1100, height: 700});
  assert.notDeepEqual(esperado, {});
});

test('cenário fora: cai no 2º monitor 20 px da borda com o tamanho adaptado', () => {
  const cenario = cenarioPorNome('fora');
  const esperado = placeWindow(TELAS, PRIMARIO, cenario.bounds);
  assert.deepEqual(esperado, {x: 1940, y: 20, width: 1100, height: 700});
  assert.notDeepEqual(esperado, {});
});

test('regra fiel: faixa de título só conta com metade visível e o alvo externo manda', () => {
  const segundo = {x: 1920, y: 0, width: 1280, height: 800};
  assert.equal(titleBarVisible({x: 2000, y: 80, width: 1100, height: 700}, segundo), true);
  assert.equal(titleBarVisible({x: 5000, y: 5000, width: 1100, height: 700}, segundo), false);
  assert.equal(titleBarVisible({x: 1400, y: 80, width: 900, height: 700}, segundo), false);
  const comMarca = TELAS.map((t) => ({...t, internal: t.id === 'esquerdo'}));
  assert.deepEqual(
    placeWindow(comMarca, PRIMARIO, {x: 5000, y: 5000, width: 1100, height: 700}),
    {x: 1940, y: 20, width: 1100, height: 700});
});

test('regra fiel: na tela mais estreita o tamanho encolhe até a área menos 40', () => {
  const salvo = {x: 0, y: 0, width: 1600, height: 900};
  assert.deepEqual(placeWindow(TELAS, PRIMARIO, salvo), {x: 1940, y: 20, width: 1240, height: 760});
  assert.deepEqual(placeWindow([], 'sem-monitor', null), {width: 1200, height: 800});
});

test('layout da prova: aceita a saída capturada de 2 monitores e mantém o primário à esquerda', () => {
  assert.deepEqual(validarLayoutDoisMonitores(interpretarListaXrandr(SAIDA_XRANDR), SAIDA_XRANDR), [
    {nome: 'esquerdo', primario: true, area: {x: 0, y: 0, width: 1920, height: 1080}},
    {nome: 'direito', primario: false, area: {x: 1920, y: 0, width: 1280, height: 800}},
  ]);
});

test('layout da prova: reprova a saída real da rodada 1 (CI 50089847297) com recebido × esperado', () => {
  const brutoRodada1 = [
    'Monitors: 1',
    ' 0: +screen 3200/847x1080/286+0+0  screen',
    '',
  ].join('\n');
  assert.throws(
    () => validarLayoutDoisMonitores(interpretarListaXrandr(brutoRodada1), brutoRodada1),
    (erro) => {
      assert.match(erro.message, /recebido \[.*"nome":"screen".*"width":3200/);
      assert.match(erro.message, /esperado 2 monitores RandR com primário 1920x1080 em \(0,0\) e segundo 1280x800 em \(1920,0\)/);
      return true;
    },
  );
});

test('layout da prova: reprova segundo monitor fora de (1920,0) sem afrouxar posição', () => {
  const brutoErrado = [
    'Monitors: 2',
    ' 0: *esquerdo 1920/508x1080/286+0+0  screen',
    ' 1: direito 1280/339x800/212+1920+100  screen',
    '',
  ].join('\n');
  assert.throws(
    () => validarLayoutDoisMonitores(interpretarListaXrandr(brutoErrado), brutoErrado),
    /recebido \[.*"y":100.*; esperado 2 monitores RandR com primário 1920x1080 em \(0,0\) e segundo 1280x800 em \(1920,0\)/,
  );
});
