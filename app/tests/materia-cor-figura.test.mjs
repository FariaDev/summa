// @ts-check
/* A cor e a figura da matéria: sugestão pelo nome, cor livre legível, valor do
   config intacto e a troca de Violeta pela cor da matéria. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {normalizarMateriaConfig} from '../casca-real/config-shim.mjs';
import {ACCENT_IDS, applyAccentState, normalizeAccent} from '../casca-real/src/accent-state.mjs';
import {FIGURE_IDS, luminance, subjectOf, subjectTones, suggestFigure} from '../casca-real/src/subject.mjs';

const contraste = (/** @type {string} */ a, /** @type {string} */ b) => {
  const [maior, menor] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (maior + 0.05) / (menor + 0.05);
};

test('a figura vem do nome em português e inglês, e o campo figure vence', () => {
  const nomes = {
    'Cálculo I': 'calc', 'Real Analysis': 'calc', 'Física II': 'fis', 'Mecânica': 'fis', 'Álgebra Linear': 'alg',
    'Geometria Analítica': 'geo', 'Estatística': 'est', 'Probability': 'est', 'Estruturas de Dados': 'comp',
    'Bioquímica': 'qui', 'Chemistry': 'qui', 'História': '', 'Veterinária': '',
  };
  for (const [nome, figura] of Object.entries(nomes)) assert.equal(suggestFigure(nome), figura, nome);
  assert.equal(FIGURE_IDS.length, 7);
  assert.equal(subjectOf({name: 'Física II', figure: 'geo'}).figure, 'geo');
  assert.equal(subjectOf({name: 'Física II', figure: 'gato'}).figure, 'fis', 'figura desconhecida: vale a sugestão');
  assert.deepEqual(subjectOf({name: 'Cálculo livre', kind: 'free'}), {figure: '', tones: null});
});

test('cor livre só muda de luminosidade, e só quando falta contraste', () => {
  for (const cor of ['#ffff00', '#000000', '#ffffff', '#c02667', '#0f7b55', '#0000ff', '#ff0000', '#123456', '#808080']) {
    const tons = subjectTones(cor);
    assert.ok(tons, cor);
    for (const tom of [tons.light, tons.dark]) assert.ok(contraste('#161616', tom) >= 5, `#161616 sobre ${tom} (${cor})`);
    assert.ok(contraste(tons.light, '#f5f5f5') >= 3, `${tons.light} na lateral clara`);
    assert.ok(contraste(tons.dark, '#161616') >= 3, `${tons.dark} no fundo escuro`);
  }
  assert.equal(subjectTones('#8f7ddb')?.light, '#8f7ddb', 'a cor que já serve não muda');
  for (const lixo of ['red', '#12345', '#graphite', '', 42, null]) assert.equal(subjectTones(lixo), null);
});

test('a configuração guarda a cor e a figura como vieram', () => {
  const crua = {id: 'calc', name: 'Cálculo', path: '/v/calc', color: '#000000', figure: 'geo'};
  assert.deepEqual(normalizarMateriaConfig(crua), crua);
  const simples = normalizarMateriaConfig({id: 'calc', name: 'Cálculo', path: '/v/calc'});
  assert.deepEqual(simples, {id: 'calc', name: 'Cálculo', path: '/v/calc'}, 'sem os campos, nenhum é inventado');
});

test('Violeta vira a cor da matéria, Grafite fica e lixo mantém o corrente', () => {
  assert.deepEqual([...ACCENT_IDS], ['subject', 'graphite']);
  assert.equal(normalizeAccent('violet', 'graphite'), 'subject');
  assert.equal(normalizeAccent('graphite'), 'graphite');
  for (const lixo of ['roxo', 'Violet', '', undefined, 3]) {
    assert.equal(normalizeAccent(lixo), 'subject');
    assert.equal(normalizeAccent(lixo, 'graphite'), 'graphite');
  }
  const doc = /** @type {any} */ ({documentElement: {dataset: {}}, querySelectorAll: () => []});
  const S = /** @type {any} */ ({});
  applyAccentState(S, 'graphite', doc);
  assert.equal(doc.documentElement.dataset.accent, 'graphite');
  applyAccentState(S, 'violet', doc);
  assert.equal(S.currentAccent, 'subject');
  assert.equal('accent' in doc.documentElement.dataset, false);
});

test('sem cor de matéria, o botão principal contrasta com a letra e com o fundo', () => {
  const css = readFileSync(new URL('../casca-real/style.css', import.meta.url), 'utf8');
  const par = (/** @type {string} */ nome) => new RegExp(`--${nome}:light-dark\\((#\\w{6}),(#\\w{6})\\)`).exec(css)?.slice(1) || [];
  const fundo = par('sub-none'), letra = par('sub-none-fg');
  for (const [i, tela] of ['#ffffff', '#161616'].entries()) {
    assert.ok(contraste(fundo[i], letra[i]) >= 7, `letra ${letra[i]} sobre ${fundo[i]}`);
    assert.ok(contraste(fundo[i], tela) >= 7, `${fundo[i]} apagado sobre ${tela}`);
  }
  assert.match(css, /\n\[data-subject\]\{--subject-fg:#161616\}/, 'com cor de matéria a letra volta a ser escura');
});

test('a Livre e a matéria sem figura têm desenho, fora da lista de escolha', () => {
  const fonte = readFileSync(new URL('../casca-real/src/subject.mjs', import.meta.url), 'utf8');
  assert.match(fonte, /export function subjectMark/);
  assert.ok(!FIGURE_IDS.includes('free') && !FIGURE_IDS.includes('letter'));
  const css = readFileSync(new URL('../casca-real/style.css', import.meta.url), 'utf8');
  for (const id of ['free', 'letter']) assert.ok(css.includes(`[data-subject=${id}]{--subject:var(--sub-${id})}`), id);
});
