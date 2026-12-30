// @ts-check
/* Aviso estrito do `.conv-preview` no comparador estrutural: o despejo
   não guarda `class` nem `-webkit-line-clamp` (as propriedades computadas
   são a lista fixa de `despejarEstrutura`), então o candidato é
   `tag === 'span'`, texto próprio não vazio e um ancestral com
   `attrs.id` `conversations-pop` ou `conv-list` nos dois despejos — o
   `span.conv-preview` mora no `button.conv-row` dentro de `#conv-list`
   em `#conversations-pop`. Só o par exato `display: flow-root` (fiel) ×
   `-webkit-box` (porte), com texto igual, caixa dentro da tolerância
   normal e nenhuma outra propriedade divergente no nó, vira aviso;
   qualquer outro caso continua falha. */
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

import {gravarEstadoLado} from '../scripts/estado-par-captura.mjs';
import {compararEstruturas} from '../scripts/estrutural.mjs';
import {INSTANTE_CONGELADO_MS, montarEstadoTravado} from '../scripts/semente-estado-travado.mjs';

const RAIZ_TAURI = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const COMPARADOR = path.join(RAIZ_TAURI, 'scripts', 'estrutural-comparar.mjs');

/* Caminhos reais do despejo de `tutor-sessao-clamp` (porte): o popup
   `#conversations-pop` é `div:nth-of-type(4)`, a lista `#conv-list` é
   `div:nth-of-type(2)` e o `.conv-preview` é `span:nth-of-type(3)` do
   `button` da linha (`id: conv-row-2`). */
const POP = 'body>main:nth-of-type(1)>aside:nth-of-type(1)>section:nth-of-type(1)>div:nth-of-type(2)>div:nth-of-type(4)';
const LISTA = `${POP}>div:nth-of-type(2)`;
const LINHA_BOTAO = `${LISTA}>button:nth-of-type(2)`;
const PREVIEW = `${LINHA_BOTAO}>span:nth-of-type(3)`;
const TEXTO_PREVIEW = 'Calcule MW_MATRIZ_OMEGA(M,W,O,Q,G,D)=MW_m*w+OQ_MW+GD_mW e soma_MW_OQGD(M,W,m,w,O,Q,G,D)+norma_MW_OM';
const ESTILO_BASE = {color: 'rgb(117, 117, 117)', 'font-size': '12px', display: 'flow-root'};

/**
 * @param {string} caminho @param {string} tag @param {string} texto
 * @param {Record<string, string>} attrs @param {number[]} rect
 * @param {Record<string, string>} estilo
 */
function linha(caminho, tag, texto, attrs, rect, estilo) {
  return {caminho, tag, texto, attrs, rect, estilo};
}

/**
 * Despejo realista com o popup de sessões e o `.conv-preview`; o par
 * fiel × porte difere só no `display` do span por padrão.
 */
function despejo({
  textoFiel = TEXTO_PREVIEW,
  textoPorte = TEXTO_PREVIEW,
  displayFiel = 'flow-root',
  displayPorte = '-webkit-box',
  rectFiel = [330, 256, 530, 32],
  rectPorte = [330, 256, 530, 32],
  estiloFielExtra = {},
  estiloPorteExtra = {},
  dentroDoPopup = true,
  tagPreview = 'span',
} = {}) {
  const pop = dentroDoPopup ? POP : 'body>main:nth-of-type(1)>section:nth-of-type(9)';
  const lista = dentroDoPopup ? LISTA : `${pop}>div:nth-of-type(1)`;
  const botao = dentroDoPopup ? LINHA_BOTAO : `${lista}>button:nth-of-type(1)`;
  const preview = dentroDoPopup ? PREVIEW : `${botao}>span:nth-of-type(1)`;
  const comuns = [
    linha(pop, 'div', '', dentroDoPopup ? {id: 'conversations-pop', role: 'dialog', 'aria-label': 'Sessões da matéria'} : {}, [315, 88, 560, 253], {display: 'flex'}),
    linha(lista, 'div', '', dentroDoPopup ? {id: 'conv-list', role: 'listbox', 'aria-label': 'Sessões da matéria'} : {}, [316, 177, 558, 125], {display: 'flex'}),
    linha(botao, 'button', '', dentroDoPopup ? {id: 'conv-row-2', role: 'option'} : {}, [322, 229, 546, 67], {display: 'grid'}),
  ];
  const copiarComuns = () => comuns.map((item) => ({...item, attrs: {...item.attrs}, rect: [...item.rect], estilo: {...item.estilo}}));
  return {
    fiel: [
      ...copiarComuns(),
      linha(preview, tagPreview, textoFiel, {}, rectFiel, {...ESTILO_BASE, display: displayFiel, ...estiloFielExtra}),
    ],
    porte: [
      ...copiarComuns(),
      linha(preview, tagPreview, textoPorte, {}, rectPorte, {...ESTILO_BASE, display: displayPorte, ...estiloPorteExtra}),
    ],
  };
}

/** @param {{falhas: string[], avisos: string[]}} resultado */
function avisosConvPreview(resultado) {
  return resultado.avisos.filter((aviso) => /conv-preview/i.test(aviso) && /display/i.test(aviso));
}

test('positivo: .conv-preview em #conversations-pop/#conv-list com flow-root × -webkit-box, texto e caixa iguais vira aviso', () => {
  const {fiel, porte} = despejo();
  const resultado = compararEstruturas(fiel, porte);
  assert.deepEqual(resultado.falhas, [], `sem falhas no par; recebido ${JSON.stringify(resultado.falhas)}`);
  assert.ok(resultado.avisos.length >= 1, `esperado >= 1 aviso; recebido ${JSON.stringify(resultado.avisos)}`);
  const avisos = avisosConvPreview(resultado);
  assert.equal(avisos.length, 1, `aviso nomeia conv-preview e display; recebido ${JSON.stringify(resultado.avisos)}`);
  assert.match(avisos[0], /display: fiel=flow-root porte=-webkit-box/);
  const umPx = despejo({rectPorte: [330, 257, 530, 32]});
  const resultadoUmPx = compararEstruturas(umPx.fiel, umPx.porte);
  assert.deepEqual(resultadoUmPx.falhas, [], '1 px de caixa está dentro da tolerância normal');
  assert.equal(avisosConvPreview(resultadoUmPx).length, 1);
});

test('negativo: display invertido (-webkit-box × flow-root) continua falha', () => {
  const {fiel, porte} = despejo({displayFiel: '-webkit-box', displayPorte: 'flow-root'});
  const resultado = compararEstruturas(fiel, porte);
  assert.ok(
    resultado.falhas.some((falha) => /^ESTILO .* display: fiel=-webkit-box porte=flow-root/.test(falha)),
    `display invertido falha; recebido ${JSON.stringify(resultado.falhas)}`,
  );
  assert.equal(avisosConvPreview(resultado).length, 0);
});

test('negativo: outro valor de display (block × -webkit-box) continua falha', () => {
  const {fiel, porte} = despejo({displayFiel: 'block', displayPorte: '-webkit-box'});
  const resultado = compararEstruturas(fiel, porte);
  assert.ok(
    resultado.falhas.some((falha) => /^ESTILO .* display: fiel=block porte=-webkit-box/.test(falha)),
    `block × -webkit-box falha; recebido ${JSON.stringify(resultado.falhas)}`,
  );
  assert.equal(avisosConvPreview(resultado).length, 0);
  for (const [displayFiel, displayPorte] of [['flex', '-webkit-box'], ['flow-root', 'block'], ['inline', '-webkit-box']]) {
    const outro = despejo({displayFiel, displayPorte});
    const r = compararEstruturas(outro.fiel, outro.porte);
    assert.ok(r.falhas.some((falha) => /^ESTILO .* display:/.test(falha)), `${displayFiel} × ${displayPorte} falha`);
    assert.equal(avisosConvPreview(r).length, 0);
  }
});

test('negativo: span fora de #conversations-pop/#conv-list ou fora de span continua falha', () => {
  const fora = despejo({dentroDoPopup: false});
  const resultado = compararEstruturas(fora.fiel, fora.porte);
  assert.ok(
    resultado.falhas.some((falha) => /^ESTILO .* display: fiel=flow-root porte=-webkit-box/.test(falha)),
    `fora do popup falha; recebido ${JSON.stringify(resultado.falhas)}`,
  );
  assert.equal(avisosConvPreview(resultado).length, 0);
  const naoSpan = despejo({tagPreview: 'div'});
  const resultadoNaoSpan = compararEstruturas(naoSpan.fiel, naoSpan.porte);
  assert.ok(resultadoNaoSpan.falhas.some((falha) => /^ESTILO .* display:/.test(falha)), 'fora de span falha');
  assert.equal(avisosConvPreview(resultadoNaoSpan).length, 0);
});

test('negativo: texto diferente continua falha', () => {
  const {fiel, porte} = despejo({textoPorte: 'Outro texto de prévia'});
  const resultado = compararEstruturas(fiel, porte);
  assert.ok(resultado.falhas.some((falha) => /^TEXTO /.test(falha)), `TEXTO falha; recebido ${JSON.stringify(resultado.falhas)}`);
  assert.ok(resultado.falhas.some((falha) => /^ESTILO .* display: fiel=flow-root porte=-webkit-box/.test(falha)), 'display também permanece falha');
  assert.equal(avisosConvPreview(resultado).length, 0);
});

test('negativo: caixa diferente (h: 32 × 48 ou w: 530 × 520) continua falha', () => {
  for (const rectPorte of [[330, 256, 530, 48], [330, 256, 520, 32], [330, 258, 530, 32]]) {
    const {fiel, porte} = despejo({rectPorte});
    const resultado = compararEstruturas(fiel, porte);
    assert.ok(resultado.falhas.some((falha) => /^CAIXA /.test(falha)), `CAIXA falha para ${JSON.stringify(rectPorte)}`);
    assert.ok(resultado.falhas.some((falha) => /^ESTILO .* display:/.test(falha)), 'display também permanece falha');
    assert.equal(avisosConvPreview(resultado).length, 0);
  }
});

test('negativo: outra propriedade divergente (color ou line-height) continua falha', () => {
  for (const [propriedade, valorFiel, valorPorte] of [
    ['color', 'rgb(117, 117, 117)', 'rgb(0, 0, 0)'],
    ['line-height', '16px', '14px'],
  ]) {
    const {fiel, porte} = despejo({
      estiloFielExtra: {[propriedade]: valorFiel},
      estiloPorteExtra: {[propriedade]: valorPorte},
    });
    const resultado = compararEstruturas(fiel, porte);
    assert.ok(
      resultado.falhas.some((falha) => falha.includes(` ${propriedade}: fiel=${valorFiel} porte=${valorPorte}`)),
      `${propriedade} falha; recebido ${JSON.stringify(resultado.falhas)}`,
    );
    assert.equal(avisosConvPreview(resultado).length, 0);
  }
});

function comBase(usar) {
  const base = mkdtempSync(path.join(tmpdir(), 'conv-preview-display-'));
  try {
    return usar(base);
  } finally {
    rmSync(base, {recursive: true, force: true});
  }
}

test('CLI estrutural-comparar: aviso estrito sai no relatório sem derrubar o par; negativo sai 1', () => {
  comBase((base) => {
    const fiel = montarEstadoTravado('mesa-limpa', {lado: 'fiel', raiz: path.join(base, 'fiel'), instanteMs: INSTANTE_CONGELADO_MS});
    const porte = montarEstadoTravado('mesa-limpa', {lado: 'porte', raiz: path.join(base, 'porte'), instanteMs: INSTANTE_CONGELADO_MS});
    const caminhoPar = path.join(base, 'estado-claro.json');
    gravarEstadoLado({estado: 'mesa-limpa', lado: 'fiel', raiz: fiel.raiz, hashDeclarado: fiel.hash, caminhoPar});
    gravarEstadoLado({estado: 'mesa-limpa', lado: 'porte', raiz: porte.raiz, hashDeclarado: porte.hash, caminhoPar});
    const fielJson = path.join(base, 'fiel.json');
    const porteJson = path.join(base, 'porte.json');
    const relatorio = path.join(base, 'resultado.txt');
    const positivo = despejo();
    writeFileSync(fielJson, JSON.stringify({locale: 'pt-BR', linhas: positivo.fiel}));
    writeFileSync(porteJson, JSON.stringify({locale: 'pt-BR', linhas: positivo.porte}));
    const r = spawnSync(process.execPath, [COMPARADOR, fielJson, porteJson, relatorio, '', '', caminhoPar], {encoding: 'utf8'});
    assert.equal(r.status, 0, `aviso não derruba o par (stderr: ${r.stderr})`);
    const texto = readFileSync(relatorio, 'utf8');
    assert.match(texto, /^falhas: 0$/m);
    assert.match(texto, /^avisos de métrica: 1$/m);
    assert.match(texto, /ESTRITO .* display: fiel=flow-root porte=-webkit-box .*conv-preview/);
    assert.match(r.stdout, /falhas=0 avisos=1/);
    const negativo = despejo({displayFiel: '-webkit-box', displayPorte: 'flow-root'});
    writeFileSync(fielJson, JSON.stringify({locale: 'pt-BR', linhas: negativo.fiel}));
    writeFileSync(porteJson, JSON.stringify({locale: 'pt-BR', linhas: negativo.porte}));
    rmSync(relatorio, {force: true});
    const rNeg = spawnSync(process.execPath, [COMPARADOR, fielJson, porteJson, relatorio, '', '', caminhoPar], {encoding: 'utf8'});
    assert.equal(rNeg.status, 1, 'display invertido derruba o par');
    const textoNeg = readFileSync(relatorio, 'utf8');
    assert.match(textoNeg, /^falhas: 1$/m);
    assert.match(textoNeg, /ESTILO .* display: fiel=-webkit-box porte=flow-root/);
  });
});
