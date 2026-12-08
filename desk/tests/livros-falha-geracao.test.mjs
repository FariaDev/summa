// A falha de geração (#519) é a mesma no quiz da seção e na prova do capítulo:
// o texto do motor não se duplica e cada tela mantém a sua frase curta.
import test from 'node:test';
import assert from 'node:assert/strict';
import {textoDaFalha} from '../src/livros/falha-geracao.mjs';
import {message} from '../src/i18n.mjs';

const quiz={curto:'livros.quiz.curto',falhou:'livros.quiz.falhou'};
const prova={curto:'livros.prova.curto',falhou:'livros.prova.falhou'};

test('a falha de geração vira o mesmo texto nas duas telas',()=>{
 assert.equal(textoDaFalha({tipo:'curto'},quiz),'Esta seção tem pouco texto para uma pergunta.');
 assert.equal(textoDaFalha({tipo:'curto'},prova),'Este capítulo tem pouco texto para uma prova.');
 assert.equal(textoDaFalha({tipo:'formato'},quiz),'O modelo devolveu uma pergunta incompleta; tente de novo.');
 assert.equal(textoDaFalha({tipo:'formato'},prova),'O modelo devolveu uma pergunta incompleta; tente de novo.');
 assert.equal(textoDaFalha({tipo:'grande'},quiz),'A pergunta do motor veio grande demais. Tente de novo.');
 assert.equal(textoDaFalha({tipo:'multiSelect'},quiz),'A pergunta pediu mais de uma resposta; tente de novo.');
 assert.equal(textoDaFalha({tipo:'motor',detalhe:'fetch failed'},quiz),'O motor não respondeu: fetch failed');
 assert.equal(textoDaFalha({tipo:'motor',detalhe:'fetch failed'},prova),'O motor não respondeu: fetch failed');
 assert.equal(textoDaFalha({tipo:'motor',detalhe:message('opencode.event.network')},quiz),
  'Sem conexão para alcançar o modelo. Confira sua internet e tente de novo.');
 assert.equal(textoDaFalha({tipo:'motor',detalhe:message('opencode.event.network')},prova),
  'Sem conexão para alcançar o modelo. Confira sua internet e tente de novo.');
 assert.equal(textoDaFalha({tipo:'motor',detalhe:message('review.error.timeout')},quiz),
  'A pergunta demorou demais para chegar. Tente de novo.');
 assert.equal(textoDaFalha({tipo:'motor',detalhe:message('review.error.tooBig')},quiz),
  'A pergunta do motor veio grande demais. Tente de novo.');
 assert.equal(textoDaFalha({tipo:'motor',detalhe:message('review.error.notStarted')},quiz),
  'O motor não iniciou a pergunta. Tente de novo.');
 assert.equal(textoDaFalha({tipo:'arquivo'},quiz),
  'Não foi possível ler o estado do quiz deste livro. Reabra e tente de novo.');
 assert.equal(textoDaFalha(null,quiz),'Não deu para preparar a pergunta agora. Tente de novo mais tarde.');
 assert.equal(textoDaFalha({tipo:'motor'},prova),'Não deu para preparar a prova agora. Tente de novo mais tarde.');
});
