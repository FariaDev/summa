// @ts-check
/* Dívida B de sementes, lote A: os presets/funções do módulo travado
   gravam exatamente os arquivos que os 9 roteiros gravavam antes da
   migração (fixtures geradas do código antigo) e o mesmo dado/hash nos
   dois lados do par. */
import assert from 'node:assert/strict';
import {existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

import {normalizarCaminhoDeFixture} from './caminho-de-fixture.mjs';
import {
  INSTANTE_CONGELADO_MS, hashEstadoDados, montarEspelhoPorteG4,
  montarRuntimeConfigPorteB6, montarRuntimeEstudoB1, montarRuntimeEstudoB1Chat,
  montarRuntimeEstudoB9, montarRuntimeVirgemPorteB6, prepararPdfPorteB6,
  prepararRuntimeB7Porte,
} from '../scripts/semente-estado-travado.mjs';

const RAIZ_TAURI = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const FIXTURES = JSON.parse(readFileSync(path.join(RAIZ_TAURI, 'tests', 'fixtures', 'divida-sementes-a', 'fixtures.json'), 'utf8'));
const PDF_TESTE = '%PDF-1.4\n% fixture sintetica divida-sementes-a\n%%EOF\n';
const ID_SESSAO = '00000000-0000-4000-8000-000000000001';
const INSTANTE = INSTANTE_CONGELADO_MS;

function comBase(usar) {
  const base = mkdtempSync(path.join(tmpdir(), 'divida-sementes-a-'));
  try {
    return usar(base);
  } finally {
    rmSync(base, {recursive: true, force: true});
  }
}

function sessaoDeterministica({runtime, courseId, engine}) {
  const dir = path.join(runtime, 'conversations');
  mkdirSync(dir, {recursive: true});
  const arquivo = path.join(dir, `opencode-${ID_SESSAO}.json`);
  writeFileSync(arquivo, JSON.stringify({
    schemaVersion: 1, engine, id: ID_SESSAO, nativeSessionId: null, nativeEstablished: false,
    courseId, started: INSTANTE, preview: '',
  }));
  return arquivo;
}

function listar(raiz) {
  const arquivos = {};
  const dirs = [];
  if (!existsSync(raiz)) return {arquivos, dirs};
  const pilha = [raiz];
  while (pilha.length) {
    const atual = pilha.pop();
    for (const e of readdirSync(atual, {withFileTypes: true}).sort((x, y) => x.name.localeCompare(y.name))) {
      const abs = path.join(atual, e.name);
      const rel = normalizarCaminhoDeFixture(path.relative(raiz, abs), [], {valorDeCaminho: true});
      if (e.isDirectory()) { dirs.push(rel); pilha.push(abs); }
      else if (e.isFile()) arquivos[rel] = readFileSync(abs, 'utf8');
    }
  }
  return {arquivos, dirs: dirs.sort()};
}

function capturar(raiz, substituicoes) {
  const {arquivos, dirs} = listar(raiz);
  const norm = {};
  for (const [rel, conteudo] of Object.entries(arquivos)) norm[rel] = normalizarCaminhoDeFixture(conteudo, substituicoes);
  return {arquivos: norm, dirs};
}

function conferirFixture(nome, raiz, substituicoes) {
  const esperado = FIXTURES[nome];
  assert.ok(esperado, `fixture ${nome} presente`);
  const obtido = capturar(raiz, substituicoes);
  assert.deepEqual(obtido.arquivos, esperado.arquivos, `${nome}: arquivos byte a byte`);
  assert.deepEqual(obtido.dirs, esperado.dirs, `${nome}: diretórios`);
}

function criarPdfOrigem(base) {
  const origem = path.join(base, 'origem', 'sintetico-1000.pdf');
  mkdirSync(path.dirname(origem), {recursive: true});
  writeFileSync(origem, PDF_TESTE);
  return origem;
}

test('B.3/B.4/B.6/G4 fiel: montarRuntimeEstudoB1 grava byte a byte o runtime antigo', () => {
  for (const nome of ['b3-claro', 'b4-escuro', 'b6-claro-pt', 'b6-escuro-en', 'g4-claro-novidades', 'g4-escuro-paleta']) {
    const entrada = FIXTURES[nome].entrada;
    comBase((base) => {
      const raiz = path.join(base, 'runtime');
      if (nome.startsWith('g4-')) mkdirSync(raiz, {recursive: true});
      if (nome.startsWith('g4-')) writeFileSync(path.join(raiz, 'lixo.txt'), 'velho\n');
      const pdfOrigem = entrada.pdfExiste === false ? path.join(base, 'origem', 'sintetico-1000.pdf') : criarPdfOrigem(base);
      const opcoes = {
        raiz, tema: entrada.tema, pdfOrigem,
        pdfObrigatorio: nome.startsWith('b3-') || nome.startsWith('b4-'),
        criarSessao: sessaoDeterministica,
      };
      if (entrada.idioma) opcoes.idioma = entrada.idioma;
      if (nome.startsWith('g4-')) {
        opcoes.limparRaiz = true;
        opcoes.releaseNotesSeen = entrada.cenario === 'novidades' ? '1.4.0' : '1.5.3';
      }
      montarRuntimeEstudoB1(opcoes);
      if (nome.startsWith('g4-')) assert.equal(existsSync(path.join(raiz, 'lixo.txt')), false, `${nome}: limparRaiz repõe o runtime`);
      conferirFixture(nome, raiz, [[raiz, '<RAIZ>'], [base, '<BASE>']]);
    });
  }
});

test('B.5: montarRuntimeEstudoB1Chat grava byte a byte e respeita o runtime já semeado', () => {
  comBase((base) => {
    const raiz = path.join(base, 'runtime');
    const resultado = montarRuntimeEstudoB1Chat({raiz, tema: 'claro', criarSessao: sessaoDeterministica});
    assert.equal(resultado.montado, true);
    conferirFixture('b5-claro', raiz, [[raiz, '<RAIZ>'], [base, '<BASE>']]);
    const antes = readFileSync(path.join(raiz, 'desk.json'), 'utf8');
    const segunda = montarRuntimeEstudoB1Chat({raiz, tema: 'escuro', criarSessao: sessaoDeterministica});
    assert.equal(segunda.montado, false);
    assert.equal(readFileSync(path.join(raiz, 'desk.json'), 'utf8'), antes, 'desk.json existente não muda');
  });
});

test('B.9: montarRuntimeEstudoB9 grava byte a byte config/desk/PDFs e solta o PDF na base', () => {
  for (const nome of ['b9-novidades-claro', 'b9-janela-escuro']) {
    const entrada = FIXTURES[nome].entrada;
    comBase((base) => {
      const raiz = path.join(base, 'runtime');
      mkdirSync(raiz, {recursive: true});
      montarRuntimeEstudoB9({
        raiz, base, tema: entrada.tema, cenario: entrada.cenario,
        criarSessao: sessaoDeterministica,
      });
      conferirFixture(nome, raiz, [[raiz, '<RAIZ>'], [base, '<BASE>']]);
      const soltado = normalizarCaminhoDeFixture(readFileSync(path.join(base, 'soltado-b9.pdf'), 'utf8'), [[raiz, '<RAIZ>'], [base, '<BASE>']]);
      assert.equal(soltado, FIXTURES[nome].soltado, `${nome}: soltado-b9.pdf byte a byte`);
    });
  }
});

test('porte B.6: virgem e config (mínimo e espelho da fiel) gravam byte a byte', () => {
  comBase((base) => {
    const raiz = path.join(base, 'virgem');
    const pdfOrigem = criarPdfOrigem(base);
    prepararPdfPorteB6({raiz, pdfOrigem});
    montarRuntimeVirgemPorteB6({raiz, largura: 1100});
    conferirFixture('b6-porte-virgem', raiz, [[raiz, '<RAIZ>'], [base, '<BASE>']]);
  });
  comBase((base) => {
    const raiz = path.join(base, 'virgem');
    const pdfOrigem = criarPdfOrigem(base);
    prepararPdfPorteB6({raiz, pdfOrigem});
    montarRuntimeConfigPorteB6({raiz, tema: 'escuro', origem: '', marcador: 'Estudo (B.1)'});
    conferirFixture('b6-porte-config-minimo', raiz, [[raiz, '<RAIZ>'], [base, '<BASE>']]);
  });
  comBase((baseDestino) => comBase((baseOrigem) => {
    const origem = path.join(baseOrigem, 'runtime');
    const pdfFiel = criarPdfOrigem(baseOrigem);
    montarRuntimeEstudoB1({
      raiz: origem, tema: 'claro', idioma: 'pt', pdfOrigem: pdfFiel, criarSessao: sessaoDeterministica,
    });
    const raiz = path.join(baseDestino, 'virgem');
    const pdfSintetico = criarPdfOrigem(baseDestino);
    prepararPdfPorteB6({raiz, pdfOrigem: pdfSintetico});
    montarRuntimeConfigPorteB6({raiz, tema: 'claro', origem, marcador: 'Estudo (B.1)'});
    conferirFixture('b6-porte-config-origem', raiz, [[origem, '<ORIGEM>'], [raiz, '<RAIZ>'], [baseDestino, '<BASE>']]);
    const desk = JSON.parse(readFileSync(path.join(raiz, 'desk.json'), 'utf8'));
    const estado = JSON.parse(readFileSync(path.join(raiz, 'estado.json'), 'utf8'));
    assert.equal(hashEstadoDados(desk), hashEstadoDados(estado), 'espelho B.6: mesmo hash do desk no estado');
  }));
  comBase((baseDestino) => comBase((baseOrigem) => {
    const origem = path.join(baseOrigem, 'runtime');
    mkdirSync(origem, {recursive: true});
    writeFileSync(path.join(origem, 'config.json'), '{"marca":"sem-desk"}\n');
    const raiz = path.join(baseDestino, 'virgem');
    prepararPdfPorteB6({raiz, pdfOrigem: path.join(baseDestino, 'origem', 'nao-existe.pdf')});
    montarRuntimeConfigPorteB6({raiz, tema: 'claro', origem, marcador: 'Estudo (B.1)'});
    conferirFixture('b6-porte-config-origem-sem-desk', raiz, [[origem, '<ORIGEM>'], [raiz, '<RAIZ>'], [baseDestino, '<BASE>']]);
  }));
});

function criarOrigemB8(base) {
  const origem = path.join(base, 'virgem');
  mkdirSync(path.join(origem, 'livros'), {recursive: true});
  mkdirSync(path.join(origem, 'estudo'), {recursive: true});
  writeFileSync(path.join(origem, 'config.json'), '{"origem":"b7"}\n');
  writeFileSync(path.join(origem, 'estado.json'), '{"uiLanguage":"pt-BR"}\n');
  writeFileSync(path.join(origem, 'estudo', 'review.json'), '{}\n');
  writeFileSync(path.join(origem, 'livros', 'a.txt'), 'livro\n');
  return origem;
}

test('porte B.8: prepararRuntimeB7Porte repõe, copia e preserva como o reset antigo', () => {
  comBase((base) => {
    const origem = criarOrigemB8(base);
    const destino = path.join(base, 'semente-reset');
    mkdirSync(destino, {recursive: true});
    writeFileSync(path.join(destino, 'lixo.txt'), 'velho\n');
    const r = prepararRuntimeB7Porte({origem, destino, forcar: true});
    assert.deepEqual(r, {resetou: true, copiou: false});
    conferirFixture('b8-reset', destino, [[origem, '<ORIGEM>'], [destino, '<RAIZ>'], [base, '<BASE>']]);
  });
  comBase((base) => {
    const origem = criarOrigemB8(base);
    const destino = path.join(base, 'semente-nova');
    const r = prepararRuntimeB7Porte({origem, destino, forcar: false});
    assert.deepEqual(r, {resetou: false, copiou: true});
    conferirFixture('b8-copia-inicial', destino, [[origem, '<ORIGEM>'], [destino, '<RAIZ>'], [base, '<BASE>']]);
  });
  comBase((base) => {
    const origem = criarOrigemB8(base);
    const destino = path.join(base, 'semente-propria');
    mkdirSync(destino, {recursive: true});
    writeFileSync(path.join(destino, 'config.json'), '{"proprio":true}\n');
    const r = prepararRuntimeB7Porte({origem, destino, forcar: false});
    assert.deepEqual(r, {resetou: false, copiou: false});
    conferirFixture('b8-sem-copia', destino, [[origem, '<ORIGEM>'], [destino, '<RAIZ>'], [base, '<BASE>']]);
  });
  assert.throws(
    () => prepararRuntimeB7Porte({origem: '/nao/existe-b7', destino: '/tmp/nao-usado-b7', forcar: false}),
    /nao\/existe-b7/,
    'origem ausente falha nomeando o caminho recebido',
  );
});

test('porte G4: montarEspelhoPorteG4 copia a fiel e espelha desk→estado byte a byte com o mesmo hash de dados', () => {
  for (const nome of ['g4-porte-novidades-escuro', 'g4-porte-paleta-claro']) {
    const entrada = FIXTURES[nome].entrada;
    comBase((baseOrigem) => comBase((baseDestino) => {
      const origem = path.join(baseOrigem, 'runtime');
      const pdfFiel = criarPdfOrigem(baseOrigem);
      const cenarioFiel = entrada.cenario;
      montarRuntimeEstudoB1({
        raiz: origem, tema: cenarioFiel === 'novidades' ? 'claro' : 'escuro',
        pdfOrigem: pdfFiel, limparRaiz: true,
        releaseNotesSeen: cenarioFiel === 'novidades' ? '1.4.0' : '1.5.3',
        criarSessao: sessaoDeterministica,
      });
      const destino = path.join(baseDestino, 'virgem');
      montarEspelhoPorteG4({origem, destino, tema: entrada.tema, cenario: cenarioFiel});
      conferirFixture(nome, destino, [[origem, '<ORIGEM>'], [destino, '<RAIZ>'], [baseDestino, '<BASE>']]);
      const desk = JSON.parse(readFileSync(path.join(origem, 'desk.json'), 'utf8'));
      const estado = JSON.parse(readFileSync(path.join(destino, 'estado.json'), 'utf8'));
      const projetar = (x) => ({
        courseId: x.courseId, session: x.session, courseStates: x.courseStates,
        uiLanguage: x.uiLanguage, releaseNotesSeen: x.releaseNotesSeen, pdfs: x.pdfs,
      });
      assert.equal(hashEstadoDados(projetar(desk)), hashEstadoDados(projetar(estado)), `${nome}: mesmo hash de dados fiel x porte`);
    }));
  }
});

test('instante por parâmetro: sessão determinística sem callback usa instanteMs', () => {
  comBase((base) => {
    const criar = (nome, instanteMs) => {
      const raiz = path.join(base, nome);
      mkdirSync(raiz, {recursive: true});
      const pdfOrigem = criarPdfOrigem(raiz);
      montarRuntimeEstudoB1({raiz, tema: 'claro', pdfOrigem, pdfObrigatorio: true, instanteMs});
      return JSON.parse(readFileSync(path.join(raiz, 'conversations', `opencode-${ID_SESSAO}.json`), 'utf8'));
    };
    const a = criar('a', INSTANTE);
    const b = criar('b', INSTANTE + 5 * 60 * 1000);
    assert.equal(a.started, INSTANTE);
    assert.equal(b.started, INSTANTE + 5 * 60 * 1000);
    assert.equal(a.courseId, 'curso-estudo-b1');
    assert.equal(a.engine, 'opencode');
  });
});
