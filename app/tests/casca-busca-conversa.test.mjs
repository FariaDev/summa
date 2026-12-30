// @ts-check
/* Busca de estudos — conversas principais (search-sources.cjs claudeCandidates,
 * :214-245, e rótulos chat-library.json, :286-350) com a fiação real do shim. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {montarFixtureBusca, subirCascaBusca} from './ajuda-busca-corpus-fiel.mjs';

test('conversa: descritores de todas as matérias com rótulos, sem duplicar lateral e com filtro de fonte', async (t) => {
  const fx = montarFixtureBusca();
  t.after(() => fx.limpar());
  const casca = await subirCascaBusca(fx, 'conversa');
  await casca.desk.init();

  const porTexto = await casca.desk.studySearch({query: 'integrais', scope: {sources: ['conversa']}, limit: 20});
  assert.ok(porTexto.hits.length >= 1, 'acha a conversa principal pelo texto');
  const calc = porTexto.hits.find((/** @type {any} */ h) => h.source === 'conversa');
  assert.ok(calc, 'fonte conversa');
  assert.equal(calc.title, 'Integração por partes');
  assert.equal(calc.topic, 'Cálculo integral');
  assert.equal(calc.favorite, true);
  assert.match(calc.chatId, /^chat-[a-f0-9]{32}$/);
  assert.equal(calc.courseId, 'calculo');
  assert.equal(calc.kind, 'claude');
  assert.ok(calc.id.startsWith('cv:'));
  assert.equal(porTexto.hits.every((/** @type {any} */ h) => h.source === 'conversa'), true, 'filtro de fonte devolve só conversa');

  const outraMateria = await casca.desk.studySearch({query: 'Newton', scope: {sources: ['conversa']}, limit: 20});
  const fisica = outraMateria.hits.find((/** @type {any} */ h) => h.source === 'conversa' && h.courseId === 'fisica');
  assert.ok(fisica, 'acha conversa de outra matéria');
  assert.equal(fisica.title, 'Leis de Newton', 'sem o contexto que vai junto da pergunta');
  assert.equal(fisica.courseName, 'Física I');
  assert.equal(fisica.topic, 'Dinâmica');
  assert.equal(fisica.fileName, 'claude-22222222-2222-4222-8222-222222222222.json');
  assert.deepEqual(outraMateria.courses, [
    {id: 'mesa-free', name: 'Livre'},
    {id: 'calculo', name: 'Cálculo I'},
    {id: 'fisica', name: 'Física I'},
  ]);
  const catalogo = await casca.desk.studySearchCatalog();
  assert.deepEqual(catalogo.courses.find((/** @type {any} */ c) => c.id === 'fisica'), {id: 'fisica', name: 'Física I'});

  const lateral = await casca.desk.studySearch({query: 'telescópios orbitais', limit: 20});
  assert.equal(lateral.hits.some((/** @type {any} */ h) => h.source === 'conversa'), false, 'descritor nativo do lateral não entra como conversa');
  assert.ok(lateral.hits.length >= 1);
  assert.ok(lateral.hits.every((/** @type {any} */ h) => h.source === 'lateral'), 'lateral aparece só como lateral');
  const soConversa = await casca.desk.studySearch({query: 'telescópios orbitais', scope: {sources: ['conversa']}, limit: 20});
  assert.deepEqual(soConversa.hits, [], 'filtro de fonte esconde o lateral');
  const semFontes = await casca.desk.studySearch({query: 'Newton', scope: {sources: []}, limit: 20});
  assert.deepEqual(semFontes.hits, [], 'lista explícita vazia de fontes não busca nada');

  fs.writeFileSync(path.join(fx.runtime, 'chat-library.json'), '{quebrado');
  const semRotulo = await casca.desk.studySearch({query: 'rampa', scope: {sources: ['conversa']}, limit: 20});
  assert.ok(semRotulo.hits.some((/** @type {any} */ h) => h.source === 'conversa' && h.courseId === 'fisica'), 'chat-library ilegível não derruba a busca');
});

test('conversa: abrir resultado de outra matéria troca de matéria pelo caminho existente', async (t) => {
  const fx = montarFixtureBusca();
  t.after(() => fx.limpar());
  const casca = await subirCascaBusca(fx, 'conversa-abrir', {tutorFake: true});
  await casca.desk.init();
  const busca = await casca.desk.studySearch({query: 'Newton', scope: {sources: ['conversa']}, limit: 20});
  const hit = busca.hits.find((/** @type {any} */ h) => h.source === 'conversa' && h.courseId === 'fisica');
  assert.ok(hit);
  const resolvido = await casca.desk.studySearchResolve({id: hit.id});
  assert.equal(resolvido.ok, true);
  assert.equal(resolvido.kind, 'conversation');
  assert.equal(resolvido.courseId, 'fisica');
  assert.equal(resolvido.sessionPath, path.join(fx.runtime, 'conversations', 'claude-22222222-2222-4222-8222-222222222222.json'));
  assert.equal(resolvido.chatId, hit.chatId);
  const aberto = await casca.desk.studySearchOpen({id: hit.id});
  assert.equal(aberto.destination.kind, 'conversation');
  assert.equal(aberto.destination.courseId, 'fisica');
  assert.equal(aberto.data.courseId, 'fisica');
  assert.equal(casca.estadoAtual().courseId, 'fisica');
});


test('conversa: sessões do estado não geram candidato pi; descritor aparece uma vez e resolve engine claude', async (t) => {
  const fx = montarFixtureBusca();
  t.after(() => fx.limpar());
  const casca = await subirCascaBusca(fx, 'conversa-sem-pi-estado');
  await casca.desk.init();
  const antesDaBusca = casca.comandos.length;

  const busca = await casca.desk.studySearch({query: 'Integração por partes', scope: {sources: ['conversa']}, limit: 20});
  assert.equal(busca.hits.length, 1, 'a conversa aparece só pelo descritor nativo (sem o candidato pi do estado)');
  assert.deepEqual(busca.hits.map((/** @type {any} */ h) => h.kind), ['claude']);
  assert.equal(busca.hits[0].source, 'conversa');
  assert.equal(busca.hits[0].title, 'Integração por partes');
  assert.equal(busca.hits[0].topic, 'Cálculo integral');
  assert.equal(busca.hits[0].favorite, true);
  assert.match(busca.hits[0].chatId, /^chat-[a-f0-9]{32}$/);
  assert.equal(busca.truncated, false);
  assert.deepEqual(busca.index, {reused: 0, added: 13, removed: 0, total: 13, incomplete: false});

  const limite = await casca.desk.studySearch({query: 'Integração por partes', scope: {sources: ['conversa']}, limit: 1});
  assert.equal(limite.hits.length, 1);
  assert.equal(limite.hits[0].kind, 'claude');
  assert.equal(limite.truncated, false, 'sem duplicata pi não trunca');
  assert.deepEqual(limite.index, {reused: 13, added: 0, removed: 0, total: 13, incomplete: false});

  const resolvido = await casca.desk.studySearchResolve({id: busca.hits[0].id});
  assert.equal(resolvido.ok, true);
  assert.equal(resolvido.kind, 'conversation');
  assert.equal(resolvido.engine, 'claude');
  assert.equal(resolvido.scope, 'course');
  assert.equal(resolvido.courseId, 'calculo');
  assert.equal(resolvido.title, 'Conversa sobre integrais');
  assert.equal(resolvido.sessionPath, fx.sessaoA);
  assert.equal(resolvido.chatId, busca.hits[0].chatId);
  const durante = casca.comandos.slice(antesDaBusca);
  assert.equal(durante.some((/** @type {string} */ c) => /gravar|quarentenar/.test(c)), false, 'busca e resolve não gravam nada');
});

test('conversa: pi JSONL sintético no corpus não é indexado nem lido (Pi antigo cortado 18/12)', async (t) => {
  const fx = montarFixtureBusca();
  t.after(() => fx.limpar());
  const piFile = path.join(fx.runtime, 'conversations', 'pi-1700000099999.jsonl');
  fs.writeFileSync(piFile, [
    JSON.stringify({type: 'session', id: 's1'}),
    JSON.stringify({type: 'message', message: {role: 'user', content: [{type: 'text', text: 'Pergunta sobre orbitais sintéticos'}], timestamp: 1700000010000}}),
    JSON.stringify({type: 'message', message: {role: 'assistant', content: [{type: 'text', text: 'Resposta sobre orbitais sintéticos'}], timestamp: 1700000011000}}),
  ].join('\n') + '\n');

  const casca = await subirCascaBusca(fx, 'conversa-pi-jsonl-cortado');
  await casca.desk.init();

  const jsonl = await casca.desk.studySearch({query: 'orbitais sintéticos', scope: {sources: ['conversa']}, limit: 20});
  assert.deepEqual(jsonl.hits, [], 'pi-*.jsonl não gera hit de busca');
  assert.equal(jsonl.hits.some((/** @type {any} */ h) => h.kind === 'pi'), false);
  assert.equal(casca.chamadasComArgs.some(({comando, args}) => (comando === 'casca_legado_ler' || comando === 'casca_legado_ler_base64')
    && String(args?.relativo || '').includes('pi-1700000099999.jsonl')), false, 'busca não lê o .jsonl pi antigo');
});

test('conversa: o contexto que vai junto com a fala não entra na busca', async (t) => {
  const fx = montarFixtureBusca();
  t.after(() => fx.limpar());
  const arquivo = path.join(fx.runtime, 'conversations', 'claude-22222222-2222-4222-8222-222222222222.json');
  const descritor = JSON.parse(fs.readFileSync(arquivo, 'utf8'));
  descritor.messages.push({role: 'user', content: [{type: 'text', text: 'O bloco desce o plano?\n\n[Contexto da Mesa]\n- matéria: Física I\n- leitor 1: Formulário-inventado.pdf, p. 2'}]});
  fs.writeFileSync(arquivo, JSON.stringify(descritor));
  const casca = await subirCascaBusca(fx, 'conversa-contexto');
  await casca.desk.init();
  const buscar = async (/** @type {string} */ query) => (await casca.desk.studySearch({query, scope: {sources: ['conversa']}, limit: 20})).hits;
  assert.deepEqual(await buscar('Formulário-inventado'), []);
  const [fala] = await buscar('bloco desce');
  assert.equal(fala.snippet.includes('Contexto da Mesa'), false);
});
