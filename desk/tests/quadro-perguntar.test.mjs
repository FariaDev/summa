/* "Perguntar aqui" e "E se…" do Quadro (#227): o chip montado no kit, a ponte
   `mesa/notifications/ask`, o bloco que segue ao tutor e o link `mesa-peca:`.
   A lei do passo exato é do núcleo (`core/quadroview.bend`, lei 3); a janela
   fica com `quadro-roteiro-ui.mjs`. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {roteiros} from './fixtures/quadro-roteiros.mjs';
import {estruturas} from '../src/quadro/kit-roteiro/estruturas.mjs';
import {gravador} from '../src/quadro/kit-roteiro/gravar.mjs';
import {palco} from '../src/quadro/kit-roteiro/palco.mjs';
import {pergunta} from '../src/quadro/kit-roteiro/pergunta.mjs';
import documento from '../src/quadro/kit-roteiro/documento.cjs';
import core from '../src/generated/quadroview.core.js';
import {parseRpc} from '../src/activity-messages.mjs';
import {messageLinkAction, pieceLinkTarget} from '../src/chat/message-links.mjs';
import {PIECE_DESCRIPTION} from '../src/extensions/mesa-peca/guide.mjs';
import {displayUserText} from '../text.mjs';
const require = createRequire(import.meta.url);
const {validPieceAsk, pieceAskBlock} = require('../piece-ask-host.cjs');

const textos = documento.textosRoteiro('pt-BR'), criar = estruturas(textos);
const gravar = gravador(criar, palco().medidas, textos);
const entradas = def => Object.fromEntries(Object.entries(def.entradas).map(([key, {valor}]) => [key, valor]));
const [busca, arvore] = roteiros;
const montar = pergunta(criar.mensagem, core.askStep).montar;

test('Perguntar aqui leva o passo pintado da árvore com linha, variáveis, pilha, árvore, entrada e nota', () => {
  const rec = gravar(arvore, entradas(arvore)), i = 9, frame = rec.frames[i];
  const ask = montar(arvore, rec, i, entradas(arvore), false);
  assert.equal(ask.passo, i + 1, 'o passo do chip é o pintado, nunca o seguinte');
  assert.equal(ask.ramo, false);
  assert.equal(ask.rotulo, `Roteiro · linha ${frame.linha} · passo ${i + 1} de ${rec.frames.length}`);
  const nomes = ask.linhas.map(([nome]) => nome);
  assert.deepEqual(nomes, ['Linha', 'Variáveis', ...(frame.pilha ? ['Pilha'] : []), 'Árvore', 'Entrada', 'Passo']);
  const valor = nome => ask.linhas.find(([n]) => n === nome)[1];
  assert.equal(valor('Linha'), `${frame.linha}: ${arvore.codigo[frame.linha - 1].trim()}`);
  assert.equal(valor('Passo'), `${i + 1} de ${rec.frames.length}: ${frame.nota}`);
  assert.match(valor('Árvore'), /^\S+ = \d/);
  assert.equal(valor('Entrada'), Object.entries(entradas(arvore)).map(([n, v]) => `${n} = ${v}`).join(' · '));
  console.log('quadro-perguntar:', JSON.stringify(ask));
});

test('Perguntar aqui no vetor resume valores, faixa e ponteiros; passo velho fica no último', () => {
  const rec = gravar(busca, entradas(busca)), ultimo = rec.frames.length - 1;
  const ask = montar(busca, rec, 40, entradas(busca), false);
  assert.equal(ask.passo, ultimo + 1);
  const vetor = ask.linhas.find(([nome]) => nome === 'Vetor')[1];
  assert.match(vetor, /^\S+ = \[[^\]]+\]/);
  console.log('quadro-perguntar vetor:', vetor);
});

test('E se… marca o ramo e leva a entrada nova sem mexer na gravação', () => {
  const rec = gravar(arvore, entradas(arvore)), antes = JSON.stringify(rec);
  const nova = {...entradas(arvore), ...Object.fromEntries(Object.keys(arvore.entradas).slice(0, 1).map(n => [n, '99']))};
  const ask = montar(arvore, rec, 3, nova, true);
  assert.equal(ask.ramo, true);
  assert.match(ask.rotulo, /^Ramo · linha \d+ · passo 4 de /);
  assert.deepEqual(ask.linhas.at(-1), ['Ramo', 'outra execução com a entrada nova; a sua não muda']);
  assert.match(ask.linhas.find(([n]) => n === 'Entrada')[1], /= 99/);
  assert.equal(JSON.stringify(rec), antes);
});

test('nota com quebra e entrada longa cabem no chip: até 12 linhas de uma linha só com 600 caracteres', () => {
  const vetor = n => ({tipo: 'vetor', nome: `v${n}`, valores: [n], faixa: null, ponteiros: {}, marcas: {}});
  const rec = {frames: [{linha: 1, vars: {i: 0}, pilha: {itens: ['f(1)']}, est: Array.from({length: 14}, (_, n) => vetor(n)), nota: 'primeira\nsegunda'}]};
  const ask = montar({codigo: ['  laco();']}, rec, 0, {valores: '9 '.repeat(400)}, true);
  assert.equal(ask.linhas.length, 12);
  assert.deepEqual(ask.linhas.slice(-3).map(([nome]) => nome), ['Entrada', 'Passo', 'Ramo'], 'o fim da pergunta nunca é cortado');
  assert.equal(ask.linhas.find(([n]) => n === 'Passo')[1], '1 de 1: primeira segunda');
  const entrada = ask.linhas.find(([n]) => n === 'Entrada')[1];
  assert.equal(entrada.length, 600);
  assert.ok(entrada.endsWith('…'));
  const parsed = parseRpc({jsonrpc: '2.0', method: 'mesa/notifications/ask', params: ask});
  assert.equal(parsed.type, 'ask', 'o composer aceita');
  assert.equal(validPieceAsk({...parsed.payload, pecaId: 'act-1'}).linhas.length, 12, 'e o envio aceita o mesmo chip');
});

test('espaços dentro de código e entrada chegam como o aluno os vê', () => {
  const rec = {frames: [{linha: 1, vars: {s: 'a  b'}, pilha: null, est: [], nota: ''}]};
  const ask = montar({codigo: ['x  =  1;']}, rec, 0, {texto: '  dois  espaços'}, true);
  assert.equal(ask.linhas.find(([n]) => n === 'Linha')[1], '1: x  =  1;');
  assert.match(ask.linhas.find(([n]) => n === 'Entrada')[1], /texto = {3}dois {2}espaços/);
});

test('o kit traz o botão Perguntar aqui e os textos nas duas línguas', () => {
  for (const language of ['pt-BR', 'en']) {
    const t = documento.textosRoteiro(language);
    for (const key of ['perguntar', 'perguntaRotulo', 'perguntaRotuloRamo', 'perguntaRamoNota', 'perguntaPassoNota']) assert.ok(t[key], `${language}.${key}`);
  }
  assert.equal(documento.textosRoteiro('en').perguntar, 'Ask here');
});

test('mesa/notifications/ask só aceita rótulo, linhas curtas e passo inteiro', () => {
  const params = {rotulo: 'Roteiro · linha 2 · passo 3 de 9', linhas: [['Linha', '2: x']], passo: 3, ramo: true};
  assert.deepEqual(parseRpc({jsonrpc: '2.0', method: 'mesa/notifications/ask', params}), {type: 'ask', payload: params});
  for (const bad of [{...params, passo: 0}, {...params, passo: 1.5}, {...params, rotulo: ''}, {...params, linhas: []},
    {...params, linhas: [['Linha']]}, {...params, linhas: [['Linha', 'x'.repeat(601)]]}, {...params, linhas: Array(13).fill(['a', 'b'])}, {...params, linhas: [['Passo', 'a\nb']]}]) {
    assert.equal(parseRpc({jsonrpc: '2.0', method: 'mesa/notifications/ask', params: bad}), null, JSON.stringify(bad).slice(0, 80));
  }
  assert.equal(parseRpc({jsonrpc: '2.0', method: 'mesa/notifications/ask', params: {...params, ramo: 'sim'}}).payload.ramo, false);
});

test('o tutor recebe as linhas com o id da peça; a bolha corta o bloco', () => {
  const ask = validPieceAsk({pecaId: 'act-abc', rotulo: 'Roteiro', linhas: [['Linha', '2: x'], ['Passo', '3 de 9: compara']], passo: 3, ramo: false});
  const block = pieceAskBlock(ask);
  assert.equal(block, '\n\n[Peça na Mesa: act-abc · passo 3]\nLinha: 2: x\nPasso: 3 de 9: compara');
  assert.equal(pieceAskBlock(validPieceAsk(undefined)), '');
  assert.equal(displayUserText(`Por que aqui?${block}`), 'Por que aqui?');
  assert.throws(() => validPieceAsk({pecaId: 'act-abc', linhas: [['Linha', 'a\nb']], passo: 3}), /Pergunta da peça inválida/);
  assert.throws(() => validPieceAsk({pecaId: '', linhas: [['Linha', 'x']], passo: 3}), /esperado \{pecaId, passo, linhas/);
});

test('link mesa-peca: leva à peça e ao passo; o guia ensina o formato', () => {
  assert.deepEqual(pieceLinkTarget('#mesa-peca:act-abc_1?passo=27'), {pecaId: 'act-abc_1', passo: 27});
  assert.equal(messageLinkAction('#mesa-peca:act-abc?passo=2'), 'piece');
  for (const href of ['#mesa-peca:act-abc?passo=0', '#mesa-peca:act-abc', '#mesa-peca:outro?passo=2', 'mesa-peca:act-abc?passo=2']) {
    assert.equal(pieceLinkTarget(href), null, href);
  }
  assert.match(PIECE_DESCRIPTION, /\[passo N\]\(mesa-peca:<pecaId>\?passo=N\)/);
  assert.match(PIECE_DESCRIPTION, /\[Peça na Mesa: <pecaId> · passo N\]/);
});
