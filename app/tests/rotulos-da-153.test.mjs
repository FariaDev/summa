// @ts-check
/* Ensaio da troca da 1.5.3 pela versão nova: a migração copia
   `chat-library.json` como estava, com a conversa pelo caminho relativo à
   pasta de dados (`chat-library.cjs:13-19`). O porte procurava pelo caminho
   completo, e o título, o assunto e a estrela das conversas sumiam da tela. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {criarBiblioteca} from '../casca-real/biblioteca-shim.mjs';

const NOVA = '/Users/ana/Library/Application Support/Summa Nativo';
const REL = 'conversations/opencode-22222222-2222-4222-8222-222222222222.json';
const chat = (/** @type {string} */ chave) => `chat-${createHash('sha256').update(chave).digest('hex').slice(0, 32)}`;

/** Biblioteca com uma conversa da pasta nova e os rótulos dados. */
function montarBiblioteca(/** @type {Record<string, any>} */ itens) {
  const disco = {texto: JSON.stringify({version: 1, items: itens})};
  /** @type {string[]} */
  const abertas = [];
  const biblioteca = criarBiblioteca({
    autorizadas: async () => [{session: `${NOVA}/${REL}`, courseId: 'Cálculo I', courseName: 'Cálculo I',
      engine: 'opencode', preview: 'Como integro?', title: '', at: 1, started: 1, current: true}],
    lerTextoRotulos: async () => disco.texto,
    gravarTextoRotulos: async (texto) => { disco.texto = texto; },
    abrirEntrada: async (alvo) => { abertas.push(alvo.session); return {session: alvo.session, messages: []}; },
    idioma: () => 'pt-BR',
  });
  return {biblioteca, disco, abertas};
}

test('título, assunto e estrela da 1.5.3 aparecem e continuam na mesma chave', async () => {
  const chave153 = JSON.stringify(['Cálculo I', REL]);
  const {biblioteca, disco, abertas} = montarBiblioteca({
    [chave153]: {title: 'Integrais: primeira conversa', topic: 'Integração', favorite: true},
  });
  const [linha] = await biblioteca.libraryChats();
  assert.deepEqual([linha.title, linha.topic, linha.favorite], ['Integrais: primeira conversa', 'Integração', true]);
  assert.equal(linha.id, chat(chave153), 'o id é o da 1.5.3; a busca monta o mesmo a partir do arquivo');
  await biblioteca.libraryChatOpen(linha.id);
  assert.deepEqual(abertas, [`${NOVA}/${REL}`]);
  await biblioteca.libraryChatUpdate({id: linha.id, patch: {topic: 'Revisão'}});
  assert.deepEqual(JSON.parse(disco.texto).items,
    {[chave153]: {title: 'Integrais: primeira conversa', topic: 'Revisão', favorite: true}});
});

test('rótulo que a versão nova já gravou pelo caminho completo não some nem fica em dobro', async () => {
  const chaveNova = JSON.stringify(['Cálculo I', `${NOVA}/${REL}`]);
  const {biblioteca, disco} = montarBiblioteca({[chaveNova]: {title: 'Título posto na nova', topic: '', favorite: false}});
  const [linha] = await biblioteca.libraryChats();
  assert.equal(linha.title, 'Título posto na nova');
  await biblioteca.libraryChatOpen(chat(chaveNova));
  await biblioteca.libraryChatUpdate({id: linha.id, patch: {favorite: true}});
  assert.deepEqual(JSON.parse(disco.texto).items,
    {[JSON.stringify(['Cálculo I', REL])]: {title: 'Título posto na nova', topic: '', favorite: true}});
});
