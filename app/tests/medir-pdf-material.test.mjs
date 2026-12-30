// Medidor do PDF do material (fatia pdf-escala): o comportamento é o
// que se lê do PDF de verdade — quebra por folha, título sozinho no
// pé, largura útil e passo por classe de linhas. Entradas são o XML
// do pdftotext -bbox-layout sobre texto sintético conhecido.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';

import {analisarBbox, analisarMedicao, conferirContraReferencia} from '../scripts/medir-pdf-material.mjs';

/** @param {string} texto @param {number} x @param {number} y @param {number} largura @param {number} [altura] @returns {string} */
function palavra(texto, x, y, largura, altura = 10) {
  return `<word xMin="${x}" yMin="${y}" xMax="${x + largura}" yMax="${y + altura}">${texto}</word>`;
}

/** Linha sintética de palavras curtas a partir de x=45. @param {string[]} textos @param {number} y @returns {string} */
function linha(textos, y) {
  return textos.map((texto, i) => palavra(texto, 45 + i * 52, y, 40)).join('');
}

function bloco(inner) {
  return `<flow><block xMin="45" yMin="0" xMax="550" yMax="800">${inner}</block></flow>`;
}

function pagina(inner) {
  return `<page width="594.96" height="841.92">${bloco(inner)}</page>`;
}

/**
 * XML com os três níveis reais da sonda: h1Titulo "Aula de óptica" (título
 * do campo, único <h1>), h2 "Aula de prova: óptica geométrica" (heading `#`
 * do Markdown após o deslocamento +1 do template) e h3 "Parte 2" (heading
 * `##`, também +1, sozinho no pé). Folha 1 = (1) de 1 linha, (2) de 2
 * linhas; folha 2 = (3) de 3 linhas.
 */
function xmlSintetico(comTituloNoPe = true, comTituloMateria = true) {
  const folha1 = [
    ...(comTituloMateria
      ? [`<line xMin="45" yMin="10" xMax="130" yMax="28">${palavra('Aula', 45, 10, 28, 18)}${palavra('de', 76, 10, 12, 18)}${palavra('óptica', 91, 10, 39, 18)}</line>`]
      : []),
    `<line xMin="45" yMin="34" xMax="345" yMax="46">${palavra('Aula', 45, 34, 50, 12)}${palavra('de', 100, 34, 25, 12)}${palavra('prova:', 130, 34, 55, 12)}${palavra('óptica', 190, 34, 60, 12)}${palavra('geométrica', 255, 34, 90, 12)}</line>`,
    `<line xMin="45" yMin="60" xMax="550" yMax="70">${linha(['ótima', '(1)'], 60)}</line>`,
    `<line xMin="45" yMin="76" xMax="500" yMax="86">${linha(['ótima'], 76)}</line>`,
    `<line xMin="45" yMin="93" xMax="200" yMax="103">${linha(['(2)'], 93)}</line>`,
    ...(comTituloNoPe
      ? [`<line xMin="45" yMin="760" xMax="150" yMax="775">${palavra('Parte', 45, 760, 40)}${palavra('2', 90, 760, 12)}</line>`]
      : []),
  ].join('');
  const folha2 = [
    `<line xMin="45" yMin="50" xMax="500" yMax="60">${linha(['ótima'], 50)}</line>`,
    `<line xMin="45" yMin="67" xMax="500" yMax="77">${linha(['ótima'], 67)}</line>`,
    `<line xMin="45" yMin="84" xMax="200" yMax="94">${linha(['(3)'], 84)}</line>`,
  ].join('');
  return `<?xml version="1.0" encoding="UTF-8"?><doc>${pagina(folha1)}${pagina(folha2)}</doc>`;
}

/** Referência mínima comum que aprova a medição sintética (títulos à parte). @param {ReturnType<typeof analisarMedicao>} medicao */
function referenciaBase(medicao) {
  return {
    ultimoPorFolha: medicao.ultimoPorFolha,
    toleranciaPassoRelativa: 0.02,
    toleranciaLarguraPt: 1000,
    toleranciaInicioXPt: 1000,
    passosPorLinhasPt: {},
    pitchInternoPorLinhasPt: {},
    larguraUtilPt: medicao.larguraUtilPt,
    inicioXMedianoPt: medicao.inicioXMedianoPt,
  };
}

test('medidor: ultimo por folha, título sozinho no pé e faltando/duplicado', () => {
  const medicao = analisarMedicao(analisarBbox(xmlSintetico()), [1, 2, 3, 4]);
  assert.equal(medicao.folhas, 2);
  assert.deepEqual(medicao.ultimoPorFolha, [2, 3]);
  assert.deepEqual(medicao.quebrasDos60, [2, 3]);
  assert.deepEqual(medicao.titulosSozinhosNoPe, [{folha: 1, titulo: 'Parte 2'}]);
  assert.deepEqual(medicao.faltando, [4]);
  assert.deepEqual(medicao.duplicados, []);
});

test('medidor: passo por classe e pitch interno por classe', () => {
  const medicao = analisarMedicao(analisarBbox(xmlSintetico()), [1, 2, 3]);
  assert.equal(medicao.passosPorLinhasPt['1'], 16);
  assert.equal(medicao.pitchInternoPorLinhasPt['2'], 17);
  assert.equal(medicao.inicioXMedianoPt, 45);
});

test('medidor: conferir reprova quebra diferente, título sozinho e escala fora', () => {
  const medicao = analisarMedicao(analisarBbox(xmlSintetico()), [1, 2, 3, 4]);
  const referencia = {
    ultimoPorFolha: [2, 9],
    quebrasDos60: [2, 9],
    toleranciaPassoRelativa: 0.01,
    toleranciaLarguraPt: 5,
    toleranciaInicioXPt: 5,
    passosPorLinhasPt: {'1': 20},
    pitchInternoPorLinhasPt: {'2': 17},
    larguraUtilPt: 505,
    inicioXMedianoPt: 45,
  };
  const violacoes = conferirContraReferencia(medicao, referencia);
  assert.ok(violacoes.some((v) => v.includes('quebra folha 2')), violacoes.join(';'));
  assert.ok(violacoes.some((v) => v.includes('quebras dos 60 paragrafos')), violacoes.join(';'));
  assert.ok(violacoes.some((v) => v.includes('titulo sozinho')), violacoes.join(';'));
  assert.ok(violacoes.some((v) => v.includes('passo 1 linhas')), violacoes.join(';'));
  assert.ok(violacoes.some((v) => v.includes('marcadores faltando')), violacoes.join(';'));
});

test('medidor: mede as caixas dos títulos h1Titulo, h2 e h3 reais', () => {
  const medicao = analisarMedicao(analisarBbox(xmlSintetico()), [1, 2, 3]);
  assert.deepEqual(medicao.titulosMedidos, {
    h1Titulo: {ocorrencias: 1, larguraPt: 85, alturaPt: 18},
    h2: {ocorrencias: 1, larguraPt: 300, alturaPt: 12},
    h3: {ocorrencias: 1, larguraPt: 57, alturaPt: 10},
  });
  assert.deepEqual(medicao.titulosOcorrencias.map((t) => t.tipo), ['h1Titulo', 'h2', 'h3']);
  assert.deepEqual(medicao.titulosOcorrencias.map((t) => t.texto), [
    'Aula de óptica',
    'Aula de prova: óptica geométrica',
    'Parte 2',
  ]);
});

test('medidor: conferir reprova título fora da referência e aprova dentro', () => {
  const medicao = analisarMedicao(analisarBbox(xmlSintetico()), [1, 2, 3]);
  const base = referenciaBase(medicao);
  const fora = conferirContraReferencia(medicao, {
    ...base,
    titulosPt: {
      h1Titulo: {larguraPt: 80, alturaPt: 18},
      h2: {larguraPt: 280, alturaPt: 12},
      h3: {larguraPt: 57, alturaPt: 9},
    },
  });
  assert.ok(fora.some((v) => v.includes('titulo h1Titulo largura')), fora.join(';'));
  assert.ok(fora.some((v) => v.includes('titulo h2 largura')), fora.join(';'));
  assert.ok(fora.some((v) => v.includes('titulo h3 altura')), fora.join(';'));
  const dentro = conferirContraReferencia(medicao, {
    ...base,
    titulosPt: {
      h1Titulo: {larguraPt: 85, alturaPt: 18},
      h2: {larguraPt: 300, alturaPt: 12},
      h3: {larguraPt: 57, alturaPt: 10},
    },
  });
  assert.deepEqual(dentro.filter((v) => v.includes('titulo h')), []);
});

test('medidor: h1Titulo pendente exige presença sem comparar número', () => {
  const medicao = analisarMedicao(analisarBbox(xmlSintetico()), [1, 2, 3]);
  const referencia = {
    ...referenciaBase(medicao),
    titulosPendentes: {h1Titulo: 'medir no runner Linux e na fiel'},
  };
  assert.deepEqual(conferirContraReferencia(medicao, referencia).filter((v) => v.includes('titulo h1Titulo')), []);
  const semTitulo = analisarMedicao(analisarBbox(xmlSintetico(true, false)), [1, 2, 3]);
  const violacoes = conferirContraReferencia(semTitulo, referencia);
  assert.ok(violacoes.some((v) => v.includes('titulo h1Titulo: ausente')), violacoes.join(';'));
});

test('referência: h1Titulo, h2 e h3 reais trazem a baseline medida sem chaves antigas', () => {
  const referencia = JSON.parse(readFileSync(new URL('../scripts/pdf-escala-referencia.json', import.meta.url), 'utf8'));
  assert.deepEqual(referencia.titulosPt, {
    h1Titulo: {larguraPt: 131.03, alturaPt: 31.45},
    h2: {larguraPt: 217.54, alturaPt: 22.8},
    h3: {larguraPt: 39.54, alturaPt: 19.65},
  });
  assert.deepEqual(referencia.porSO.macos.titulosPt, {
    h1Titulo: {larguraPt: 131.07, alturaPt: 20},
    h2: {larguraPt: 217.58, alturaPt: 14.5},
    h3: {larguraPt: 39.55, alturaPt: 12.5},
  });
  assert.deepEqual(referencia.porSO.windows.titulosPt, {
    h1Titulo: {larguraPt: 130.99, alturaPt: 19.99},
    h2: {larguraPt: 217.46, alturaPt: 14.49},
    h3: {larguraPt: 39.52, alturaPt: 12.49},
  });
  for (const secao of [referencia.titulosPt, referencia.porSO.macos.titulosPt, referencia.porSO.windows.titulosPt]) {
    assert.ok(!('h1' in secao), 'chave antiga h1 não pode ficar no titulosPt');
    assert.ok(!('h2Parte' in secao), 'chave antiga h2Parte não pode ficar no titulosPt');
  }
  assert.equal(referencia.titulosPendentes, undefined);
});

test('sonda: título, # e ## viram h1/h2/h3 reais após o deslocamento +1 do template', () => {
  const ler = (relativo) => readFileSync(new URL(relativo, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const shim = ler('../casca-real/shim-boot.mjs');
  const fiel = ler('../scripts/sondar-fiel-material-pdf.cjs');
  for (const fonte of [shim, fiel]) {
    assert.match(fonte, /title:\s*'Aula de óptica'/);
    assert.match(fonte, /# Aula de prova: óptica geométrica/);
    assert.match(fonte, /## Parte \$\{Math\.ceil\(i \/ 15\)\}/);
  }
  const template = ler('../casca-real/src/materials/template.mjs');
  assert.match(template, /Number\(token\.depth\) \+ 1/);
});

test('medidor: conferir aprova medição dentro da referência', () => {
  const medicao = analisarMedicao(analisarBbox(xmlSintetico(false)), [1, 2, 3]);
  const referencia = {
    ultimoPorFolha: [2, 3],
    toleranciaPassoRelativa: 0.01,
    toleranciaLarguraPt: 1000,
    toleranciaInicioXPt: 1000,
    passosPorLinhasPt: {'1': medicao.passosPorLinhasPt['1']},
    pitchInternoPorLinhasPt: {'2': medicao.pitchInternoPorLinhasPt['2']},
    larguraUtilPt: medicao.larguraUtilPt,
    inicioXMedianoPt: medicao.inicioXMedianoPt,
  };
  assert.deepEqual(conferirContraReferencia(medicao, referencia), []);
});
