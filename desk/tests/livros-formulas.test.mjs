import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import leitura from '../src/livros/tutor-leitura.cjs';
import sinais from '../src/livros/sinais-formula.cjs';
import {livroText} from '../src/extensions/mesa-livro/guide.mjs';

test('sinais de fórmula: símbolos, caracteres privados e igualdades; prosa comum fica de fora', () => {
  const {temSinaisDeFormula} = sinais;
  assert.equal(temSinaisDeFormula('A função cresce devagar e o aluno vê o gráfico.'), false);
  assert.equal(temSinaisDeFormula('Se x = 2, então a soma é 4.'), false);
  assert.equal(temSinaisDeFormula('lim ∑ a_n ≤ ∞'), true);
  assert.equal(temSinaisDeFormula('f(x)   �'), true);
  assert.equal(temSinaisDeFormula('a = b\nc = d\ne = f\ng = h'), true);
  assert.equal(temSinaisDeFormula('π r = 3 e r = 2'), true);
  assert.equal(temSinaisDeFormula(''), false);
});

test('ler_livro marca só a página lida que tem fórmulas e pede o recorte do "Perguntar aqui"', async t => {
  const runtime = await fs.mkdtemp(path.join(os.tmpdir(), 'livros-formulas-')), id = 'c'.repeat(64), dir = path.join(runtime, 'livros', id);
  t.after(() => fs.rm(runtime, {recursive: true, force: true}));
  await fs.mkdir(dir, {recursive: true});
  const indice = {paginas: 5, secoes: [{titulo: 'Cap', pagina: 1, nivel: 1}], paginasRespostas: [], respostas: {},
    blocos: [{pagina: 1, passo: 1, texto: 'Prosa sem fórmula.'}, {pagina: 2, passo: 1, texto: 'lim ∑ a_n ≤ ∞ e π ≈ 3'}, {pagina: 3, passo: 1, texto: 'a = b = c = d = e ∑'}]};
  await fs.writeFile(path.join(dir, 'indice.json'), JSON.stringify(indice));
  await fs.writeFile(path.join(dir, 'leitura.json'), JSON.stringify({leuAte: {pagina: 2, passo: 1}}));
  const ler = leitura.criarLeituraTutor({runtime});
  const prosa = await ler(id, {pagina: 1});
  const formula = await ler(id, {pagina: 2});
  const adiantada = await ler(id, {pagina: 3});
  assert.equal(prosa.formulas, undefined);
  assert.equal(formula.formulas, true);
  assert.equal(adiantada.motivo, 'adiantada');
  assert.equal(adiantada.formulas, undefined, 'página fechada não ganha aviso');
  assert.doesNotMatch(livroText(prosa, 'pt-BR'), /Perguntar aqui/);
  const aviso = livroText(formula, 'pt-BR');
  assert.match(aviso, /lim ∑ a_n/);
  assert.match(aviso, /página 2 tem fórmulas|Esta página tem fórmulas/);
  assert.match(aviso, /Perguntar aqui/);
  assert.match(livroText(formula, 'en'), /Ask here/);
  assert.doesNotMatch(livroText(adiantada, 'pt-BR'), /Perguntar aqui/);
});

test('propriedade: sinais de fórmula só contam depois de ler o bloco (#369)', async t => {
  const runtime = await fs.mkdtemp(path.join(os.tmpdir(), 'livros-formula-passos-'));
  t.after(() => fs.rm(runtime, {recursive: true, force: true}));
  const id = 'a'.repeat(64), dir = path.join(runtime, 'livros', id);
  await fs.mkdir(dir, {recursive: true});
  const ler = leitura.criarLeituraTutor({runtime});
  for (const texto of ['∑ √ ∞', 'x = y = a = b = c', 'π = 2 e r = 1']) {
    for (const passo of [2, 3, 5]) {
      const indice = {paginas: 2, secoes: [{titulo: 'Cap', pagina: 1, nivel: 1}], paginasRespostas: [], respostas: {},
        blocos: [{pagina: 1, passo: 1, texto: 'Prosa.'}, {pagina: 2, passo: 1, texto: 'Introdução.'}, {pagina: 2, passo, texto}]};
      await fs.writeFile(path.join(dir, 'indice.json'), JSON.stringify(indice));
      for (const lido of [1, passo]) {
        await fs.writeFile(path.join(dir, 'leitura.json'), JSON.stringify({leuAte: {pagina: 2, passo: lido}}));
        const result = await ler(id, {pagina: 2});
        assert.equal(result.formulas, lido === passo ? true : undefined, JSON.stringify({texto, passo, lido}));
      }
    }
  }
});
