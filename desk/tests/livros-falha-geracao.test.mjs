// A falha de geração (#519) é a mesma no quiz da seção e na prova do capítulo:
// o texto do motor não se duplica e cada tela mantém a sua frase curta.
import test from 'node:test';
import assert from 'node:assert/strict';
import {textoDaFalha,podeTentarDeNovo} from '../src/livros/falha-geracao.mjs';
import {createI18n,message} from '../src/i18n.mjs';
import ptBR from '../src/locales/pt-BR.json' with {type: 'json'};
import en from '../src/locales/en.json' with {type: 'json'};

const quiz={curto:'livros.quiz.curto',falhou:'livros.quiz.falhou'};
const prova={curto:'livros.prova.curto',falhou:'livros.prova.falhou'};

test('a falha de geração vira o mesmo texto nas duas telas',()=>{
 assert.equal(textoDaFalha({tipo:'curto'},quiz),'Esta seção tem pouco texto para uma pergunta.');
 assert.equal(textoDaFalha({tipo:'curto'},prova),'Este capítulo tem pouco texto para uma prova.');
 assert.equal(textoDaFalha({tipo:'formato'},quiz),'O modelo devolveu uma pergunta incompleta.');
 assert.equal(textoDaFalha({tipo:'formato'},prova),'O modelo devolveu uma pergunta incompleta.');
 assert.equal(textoDaFalha({tipo:'grande'},quiz),'A pergunta do motor veio grande demais.');
 assert.equal(textoDaFalha({tipo:'multiSelect'},quiz),'A pergunta pediu mais de uma resposta.');
 assert.equal(textoDaFalha({tipo:'motor',detalhe:'fetch failed'},quiz),'O motor não respondeu: fetch failed');
 assert.equal(textoDaFalha({tipo:'motor',detalhe:'fetch failed'},prova),'O motor não respondeu: fetch failed');
 assert.equal(textoDaFalha({tipo:'motor',detalhe:message('opencode.event.network')},quiz),
  'Sem conexão para alcançar o modelo. Confira sua internet.');
 assert.equal(textoDaFalha({tipo:'motor',detalhe:message('opencode.event.network')},prova),
  'Sem conexão para alcançar o modelo. Confira sua internet.');
 assert.equal(textoDaFalha({tipo:'motor',detalhe:message('review.error.timeout')},quiz),
  'A pergunta demorou demais para chegar.');
 assert.equal(textoDaFalha({tipo:'motor',detalhe:message('review.error.tooBig')},quiz),
  'A pergunta do motor veio grande demais.');
 assert.equal(textoDaFalha({tipo:'motor',detalhe:message('review.error.notStarted')},quiz),
  'O motor não iniciou a pergunta.');
 assert.equal(textoDaFalha({tipo:'arquivo'},quiz),
  'Não foi possível ler o estado do quiz deste livro. Reabra o livro.');
 assert.equal(textoDaFalha(null,quiz),'Não deu para preparar a pergunta agora.');
 assert.equal(textoDaFalha({tipo:'motor'},prova),'Não deu para preparar a prova agora.');
});

test('só a falha transitória oferece "Tentar de novo" (#581)',()=>{
 for(const tipo of ['curto','formato','grande','multiSelect','arquivo'])
  assert.equal(podeTentarDeNovo({tipo}),false,tipo+' não muda ao repetir');
 for(const tipo of ['motor',undefined])
  assert.equal(podeTentarDeNovo(tipo?{tipo}:null),true,String(tipo)+' pode mudar ao repetir');
});

test('o aviso da prova concorda com uma pergunta faltando',()=>{
 const pt=createI18n({catalogs: {'pt-BR':ptBR,en},language:'pt-BR'}).t;
 const ingles=createI18n({catalogs: {'pt-BR':ptBR,en},language:'en'}).t;
 assert.equal(pt('livros.prova.aviso',{count:1,total:3}),
  'Prova parcial: faltou 1 de 3 perguntas; sigo com as demais.');
 assert.equal(pt('livros.prova.aviso',{count:2,total:3}),
  'Prova parcial: faltaram 2 de 3 perguntas; sigo com as demais.');
 assert.equal(ingles('livros.prova.aviso',{count:1,total:3}),
  'Partial test: 1 of 3 questions missing; the rest follows.');
});
