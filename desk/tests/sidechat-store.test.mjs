// Store dos descritores do chat lateral (sidechat-store.cjs): validação do
// descritor, leitura/gravação do índice, refs do IPC e projeção da lista de
// conversas. Testes comportamentais sobre a superfície pública do módulo;
// a integração com o gerenciador fica em sidechat.test.mjs.
import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const store = require('../sidechat-store.cjs');

const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'mesa-sidechat-store-'));
after(() => fs.rmSync(runtime, {recursive: true, force: true}));

const ID = 'sc-0123abcd-1234-1234-1234-1234567890ab';
const ID2 = 'sc-ffffffff-ffff-ffff-ffff-ffffffffffff';

function contexto(over = {}) {
  return {
    mainSession: 'sess-main',
    refs: [{path: '/livro.pdf', page: 3}],
    study: {title: 'Título', xopp: '/caderno.xopp'},
    at: 1500,
    digest: 'resumo',
    key: 'chave-1',
    ...over,
  };
}

/** Descritor válido de engine claude; `over` troca campos para o caso. */
function descritor(over = {}) {
  return {
    schemaVersion: 1,
    id: ID,
    engine: 'claude',
    mainSession: 'sess-main',
    courseId: 'curso-1',
    createdAt: 1000,
    updatedAt: 2000,
    draft: 'rascunho',
    messages: [],
    context: contexto(),
    contextDeliveredKey: 'chave-1',
    nativePath: 'sessao-claude',
    session: null,
    delivery: null,
    ...over,
  };
}

test('ID_RE aceita o formato sc-… em hex minúsculo e recusa o resto', () => {
  assert.equal(store.ID_RE.test(ID), true);
  assert.equal(store.ID_RE.test(ID2), true);
  assert.equal(store.ID_RE.test('sc-0123ABCD-1234-1234-1234-1234567890AB'), false, 'hex maiúsculo não vale');
  assert.equal(store.ID_RE.test('0123abcd-1234-1234-1234-1234567890ab'), false, 'sem o prefixo sc- não vale');
  assert.equal(store.ID_RE.test('sc-0123abcd-1234-1234-1234-1234567890a'), false, 'último grupo curto não vale');
  assert.equal(store.ID_RE.test('qualquer-coisa.json'), false);
});

test('validDescriptor aceita claude, opencode e pi (legado) bem-formados', () => {
  assert.equal(store.validDescriptor(descritor(), ID), true);
  assert.equal(store.validDescriptor(descritor({engine: 'opencode'}), ID), true);
  assert.equal(store.validDescriptor(descritor({engine: 'pi', session: 'sess-pi', nativePath: null}), ID), true);
  assert.equal(store.validDescriptor(descritor({delivery: {id: 'm1', status: 'settled', at: 5}}), ID), true);
  assert.equal(store.validDescriptor(descritor({delivery: undefined}), ID), true, 'delivery ausente é aceito');
});

test('validDescriptor recusa cada campo fora do schema, sem adivinhar', () => {
  const invalidos = [
    ['não é objeto', null],
    ['texto solto', 'descritor'],
    ['lista', []],
    ['schemaVersion errada', descritor({schemaVersion: 2})],
    ['id diferente do nome do arquivo', descritor({id: ID2})],
    ['engine desconhecida', descritor({engine: 'gemini'})],
    ['mainSession vazia', descritor({mainSession: ''})],
    ['mainSession não-texto', descritor({mainSession: 42})],
    ['courseId não-texto', descritor({courseId: 42})],
    ['createdAt negativo', descritor({createdAt: -1})],
    ['createdAt não-número', descritor({createdAt: 'ontem'})],
    ['updatedAt NaN', descritor({updatedAt: NaN})],
    ['draft acima do teto do núcleo', descritor({draft: 'x'.repeat(100001)})],
    ['draft não-texto', descritor({draft: null})],
    ['messages não-lista', descritor({messages: {}})],
    ['context nulo', descritor({context: null})],
    ['contextDeliveredKey não-texto', descritor({contextDeliveredKey: 42})],
    ['pi com nativePath preenchido', descritor({engine: 'pi', session: 'sess-pi', nativePath: 'sessao-claude'})],
    ['pi sem session', descritor({engine: 'pi', session: '', nativePath: null})],
    ['pi sem session (nula)', descritor({engine: 'pi', session: null, nativePath: null})],
    ['nativePath sem id', descritor({nativePath: ''})],
    ['nativo com session do pi', descritor({session: 'sess-pi'})],
    ['delivery com status fora do conjunto', descritor({delivery: {id: 'm1', status: 'voando', at: 1}})],
    ['delivery sem id', descritor({delivery: {id: '', status: 'idle', at: 1}})],
    ['delivery com id acima do teto', descritor({delivery: {id: 'x'.repeat(201), status: 'idle', at: 1}})],
    ['delivery texto solto', descritor({delivery: 'enviando'})],
  ];
  for (const [nome, bruto] of invalidos) {
    assert.equal(store.validDescriptor(bruto, ID), false, nome);
  }
});

test('validDescriptor recusa contexto fora dos limites (refs, digest, chave)', () => {
  const contextosInvalidos = [
    ['context não-objeto', 'texto'],
    ['mainSession do contexto não-texto', contexto({mainSession: 7})],
    ['refs não-lista', contexto({refs: 'nenhuma'})],
    ['refs acima de 2', contexto({refs: [{path: '/a.pdf', page: 1}, {path: '/b.pdf', page: 1}, {path: '/c.pdf', page: 1}]})],
    ['ref item não-objeto', contexto({refs: ['/a.pdf']})],
    ['ref path não-texto', contexto({refs: [{path: 42, page: 1}]})],
    ['ref path vazio', contexto({refs: [{path: '', page: 1}]})],
    ['ref path acima de 4096', contexto({refs: [{path: 'x'.repeat(4097), page: 1}]})],
    ['ref page zero', contexto({refs: [{path: '/a.pdf', page: 0}]})],
    ['ref page acima de 100000', contexto({refs: [{path: '/a.pdf', page: 100001}]})],
    ['ref page não-número', contexto({refs: [{path: '/a.pdf', page: 'abc'}]})],
    ['study não-objeto', contexto({study: 'texto'})],
    ['digest acima de 200000', contexto({digest: 'd'.repeat(200001)})],
    ['digest não-texto', contexto({digest: null})],
    ['key acima de 4000', contexto({key: 'k'.repeat(4001)})],
    ['key não-texto', contexto({key: 42})],
  ];
  for (const [nome, ctx] of contextosInvalidos) {
    assert.equal(store.validDescriptor(descritor({context: ctx}), ID), false, nome);
  }
  assert.equal(store.validDescriptor(descritor({context: contexto({refs: [{path: '/a.pdf'}]})}), ID), true, 'page ausente vale como 1');
  assert.equal(store.validDescriptor(descritor({context: contexto({refs: [{path: '/a.pdf', page: null}]})}), ID), true, 'page nula vale como 1');
  assert.equal(store.validDescriptor(descritor({context: contexto({refs: [{path: 'x'.repeat(4096), page: 100000}]})}), ID), true, 'nos limites exatos ainda vale');
});

test('saveDescriptor/readDescriptorRaw: ida e volta normaliza contexto e delivery', () => {
  const bruto = descritor({
    context: contexto({refs: [{path: '/a.pdf'}], study: {title: 'T'.repeat(300), xopp: '/x.xopp'}, at: 'não-número'}),
    delivery: {id: 'm1', status: 'idle', at: 'também-não'},
  });
  store.saveDescriptor(runtime, bruto);
  const lido = store.readDescriptorRaw(runtime, ID);
  assert.equal(lido.id, ID);
  assert.deepEqual(lido.context.refs, [{path: '/a.pdf', page: 1}], 'page ausente vira 1');
  assert.equal(lido.context.study.title.length, 240, 'título do estudo corta em 240');
  assert.ok(Number.isFinite(lido.context.at) && lido.context.at > 0, 'at inválido ganha a hora atual');
  assert.ok(Number.isFinite(lido.delivery.at) && lido.delivery.at > 0, 'at do delivery inválido ganha a hora atual');
  assert.equal(lido.delivery.status, 'idle');
});

test('readDescriptorRaw recusa id fora do formato, arquivo ausente, ilegível ou grande demais', () => {
  assert.equal(store.readDescriptorRaw(runtime, 'não-é-um-id'), null);
  assert.equal(store.readDescriptorRaw(runtime, ID2), null, 'nunca gravado');
  const dir = path.join(runtime, 'sidechats');
  fs.mkdirSync(dir, {recursive: true});
  fs.writeFileSync(path.join(dir, `${ID2}.json`), '{quebrado');
  assert.equal(store.readDescriptorRaw(runtime, ID2), null, 'JSON ilegível vira null, sem lançar');
  fs.writeFileSync(path.join(dir, `${ID2}.json`), JSON.stringify(descritor({id: ID})));
  assert.equal(store.readDescriptorRaw(runtime, ID2), null, 'id interno diferente do nome do arquivo recusa');
  const grande = Buffer.alloc(20 * 1024 * 1024 + 1, 120);
  fs.writeFileSync(path.join(dir, `${ID2}.json`), grande);
  assert.equal(store.readDescriptorRaw(runtime, ID2), null, 'acima de 20 MiB recusa sem ler');
});

test('saveDescriptor com rename falho remove o temporário e propaga o erro', (t) => {
  t.mock.method(fs, 'renameSync', () => { throw Object.assign(new Error('EPERM ao renomear'), {code: 'EPERM'}); });
  assert.throws(() => store.saveDescriptor(runtime, descritor()), /EPERM ao renomear/);
  const dir = path.join(runtime, 'sidechats');
  assert.deepEqual(fs.readdirSync(dir).filter((name) => name.includes('.tmp-')), [], 'temporário removido');
});

test('índice: ida e volta, filtro de ids inválidos e arquivo ausente', () => {
  assert.deepEqual(store.readIndex(runtime), {}, 'sem índice vale mapa vazio');
  store.writeIndex(runtime, {s1: ID, s2: ID2});
  assert.deepEqual(store.readIndex(runtime), {s1: ID, s2: ID2});
  const indexFile = path.join(runtime, 'sidechats', 'index.json');
  fs.writeFileSync(indexFile, JSON.stringify({
    version: 1,
    mapping: {boa: ID, 'id-ruim': 'não-é-id', 'valor-número': 42, 'id-maiusculo': 'sc-AAAAAAAA-AAAA-AAAA-AAAA-AAAAAAAAAAAA'},
  }));
  assert.deepEqual(store.readIndex(runtime), {boa: ID}, 'só pares com id no formato ficam');
  fs.writeFileSync(indexFile, JSON.stringify({version: 1, mapping: 'texto'}));
  assert.deepEqual(store.readIndex(runtime), {}, 'mapping não-objeto vale mapa vazio');
});

test('normalizeRefs: vazia, limites exatos e erros do IPC', () => {
  assert.deepEqual(store.normalizeRefs(null), []);
  assert.deepEqual(store.normalizeRefs(undefined), []);
  assert.deepEqual(store.normalizeRefs([]), []);
  assert.deepEqual(store.normalizeRefs([{path: '/a.pdf'}]), [{path: '/a.pdf', page: 1}]);
  assert.deepEqual(store.normalizeRefs([{path: '/a.pdf', page: null}]), [{path: '/a.pdf', page: 1}]);
  assert.deepEqual(store.normalizeRefs([{path: '/a.pdf', page: 2.9}]), [{path: '/a.pdf', page: 2}], 'page fracionária trunca');
  assert.deepEqual(store.normalizeRefs([{path: '/a.pdf', page: '3'}]), [{path: '/a.pdf', page: 3}]);
  assert.deepEqual(store.normalizeRefs([{path: 'x'.repeat(4096), page: 100000}]), [{path: 'x'.repeat(4096), page: 100000}], 'nos limites exatos');
  assert.throws(() => store.normalizeRefs('texto'), /envie uma lista de páginas/);
  assert.throws(() => store.normalizeRefs([{path: '/a.pdf'}, {path: '/b.pdf'}, {path: '/c.pdf'}]), Error, 'acima de 2 refs');
  assert.throws(() => store.normalizeRefs(['texto']), Error, 'item não-objeto');
  assert.throws(() => store.normalizeRefs([{path: ''}]), Error, 'path vazio');
  assert.throws(() => store.normalizeRefs([{path: 42}]), Error, 'path não-texto');
  assert.throws(() => store.normalizeRefs([{path: 'x'.repeat(4097)}]), /caminho grande demais/);
  assert.throws(() => store.normalizeRefs([{path: '/a.pdf', page: 0}]), Error, 'page zero');
  assert.throws(() => store.normalizeRefs([{path: '/a.pdf', page: -2}]), Error, 'page negativa');
  assert.throws(() => store.normalizeRefs([{path: '/a.pdf', page: 100001}]), Error, 'page acima do teto');
  assert.throws(() => store.normalizeRefs([{path: '/a.pdf', page: 'abc'}]), Error, 'page não-número');
});

test('appendMessage: só papéis de exibição entram, repetidas ficam, lista ausente nasce', () => {
  const desc = {messages: []};
  assert.equal(store.appendMessage(desc, 'texto solto'), false);
  assert.equal(store.appendMessage(desc, {role: 'system', content: 'x'}), false);
  assert.equal(store.appendMessage(desc, {role: 'developer', content: 'x'}), false);
  assert.deepEqual(desc.messages, [], 'recusadas não entram');
  const fala = {role: 'user', content: 'a mesma pergunta'};
  assert.equal(store.appendMessage(desc, fala), true);
  assert.equal(store.appendMessage(desc, {...fala}), true, 'a mesma fala repetida é legítima');
  assert.equal(store.appendMessage(desc, {role: 'assistant', content: 'resposta'}), true);
  assert.equal(store.appendMessage(desc, {role: 'toolResult', content: 'resultado'}), true);
  assert.equal(desc.messages.length, 4);
  assert.deepEqual(desc.messages[0], fala);
  const semLista = {};
  assert.equal(store.appendMessage(semLista, fala), true);
  assert.deepEqual(semLista.messages, [fala]);
});

test('conversationList projeta o contrato da UI sem inventar campo', () => {
  assert.deepEqual(store.conversationList('não-lista'), []);
  assert.deepEqual(store.conversationList(null), []);
  const completa = {path: '/s1.jsonl', label: 'Título', preview: 'prévia', started: 123, engine: 'claude', origin: 'livro', model: 'prov/modelo'};
  assert.deepEqual(store.conversationList([completa]), [
    {id: '/s1.jsonl', title: 'Título', preview: 'prévia', at: 123, engine: 'claude', origin: 'livro', model: 'prov/modelo'},
  ]);
  const [piLida] = store.conversationList([{path: '/s2.jsonl', engine: 'pi'}]);
  assert.equal(piLida.engine, 'pi', 'pi continua pi (só leitura)');
  const [semMotor] = store.conversationList([{path: '/s3.jsonl', engine: 'outro-motor'}]);
  assert.equal(semMotor.engine, 'opencode', 'motor desconhecido vira opencode');
  const [minima] = store.conversationList([{path: '/s4.jsonl'}]);
  assert.equal('origin' in minima, false, 'sem origin a chave não nasce');
  assert.equal('model' in minima, false, 'sem model a chave não nasce');
  assert.equal(minima.at, 0, 'started ausente vale 0');
  const [longa] = store.conversationList([{path: '/s5.jsonl', preview: 'p'.repeat(250), model: 'm'.repeat(200), started: 12.9}]);
  assert.equal(longa.preview.length, 200);
  assert.equal(longa.model.length, 120);
  assert.equal(longa.at, 12, 'started fracionário trunca');
  const [modelVazio] = store.conversationList([{path: '/s6.jsonl', model: ''}]);
  assert.equal('model' in modelVazio, false, 'model vazio não nasce');
  const [modelNumero] = store.conversationList([{path: '/s7.jsonl', model: 42}]);
  assert.equal('model' in modelNumero, false, 'model não-texto não nasce');
  assert.deepEqual(store.conversationList([{path: ''}, null, {}, completa]), [
    {id: '/s1.jsonl', title: 'Título', preview: 'prévia', at: 123, engine: 'claude', origin: 'livro', model: 'prov/modelo'},
  ], 'sem path a entrada sai');
  assert.equal(store.conversationList([completa, completa, completa], {max: 2}).length, 2, 'max corta');
  assert.deepEqual(store.conversationList([completa], {max: 0}), [], 'max zero esvazia');
});

test('displayUserText/displayMessages: envelope sai, não-texto e outros papéis ficam intactos', () => {
  assert.equal(store.displayUserText(42), 42);
  assert.equal(store.displayUserText(null), null);
  const objeto = {texto: 'x'};
  assert.equal(store.displayUserText(objeto), objeto);
  const comEnvelope = `${store.CONTEXT_START} bloco interno ${store.CONTEXT_END_MARKER}Fala do aluno`;
  assert.equal(store.displayUserText(comEnvelope), 'Fala do aluno');
  assert.deepEqual(store.displayMessages('não-lista'), []);
  assert.deepEqual(store.displayMessages(null), []);
  const solta = 'mensagem solta';
  assert.equal(store.displayMessages([solta])[0], solta);
  const doAssistente = {role: 'assistant', content: [{type: 'text', text: 'eu disse'}]};
  assert.equal(store.displayMessages([doAssistente])[0], doAssistente, 'assistente volta intacto');
  const imagem = {type: 'image', data: 'AAAA'};
  const doUsuario = {role: 'user', content: [imagem, {type: 'text', text: comEnvelope}, {type: 'text', text: 42}]};
  const projetada = store.displayMessages([doUsuario])[0];
  assert.equal(projetada.content[0], imagem, 'parte não-texto fica intacta');
  assert.equal(projetada.content[1].text, 'Fala do aluno', 'parte de texto perde o envelope');
  assert.equal(projetada.content[2].text, 42, 'texto não-string fica intacto');
  const textoDireto = {role: 'user', content: 'olá'};
  assert.equal(store.displayMessages([textoDireto])[0], textoDireto, 'conteúdo em texto volta intacto (sem bloco de caderno)');
  const parteLista = ['não', 'objeto'];
  const comParteLista = store.displayMessages([{role: 'user', content: [parteLista]}])[0];
  assert.equal(comParteLista.content[0], parteLista, 'parte que não é objeto fica intacta');
});

test('fronteiras exatas valem: digest, chave, createdAt zero, duas refs e grupos do id', () => {
  assert.equal(store.validDescriptor(descritor({createdAt: 0, updatedAt: 0}), ID), true, 'zero é instante válido');
  assert.equal(store.validDescriptor(descritor({context: contexto({digest: 'd'.repeat(200000)})}), ID), true, 'digest no teto exato');
  assert.equal(store.validDescriptor(descritor({context: contexto({key: 'k'.repeat(4000)})}), ID), true, 'chave no teto exato');
  assert.equal(store.validDescriptor(descritor({
    context: contexto({refs: [{path: '/a.pdf', page: 1}, {path: '/b.pdf', page: 2}]}),
  }), ID), true, 'exatamente duas refs');
  assert.deepEqual(store.normalizeRefs([{path: '/a.pdf'}, {path: '/b.pdf'}]).length, 2, 'normalizeRefs aceita duas');
  assert.equal(store.ID_RE.test('sc-0123abcd-123-1234-1234-1234567890ab'), false, 'grupo do meio curto recusa');
  assert.equal(store.ID_RE.test('sc-0123abcd-1234-1234-1234-1234567890abc'), false, 'último grupo longo recusa');
  assert.equal(store.validDescriptor(descritor({updatedAt: 'texto'}), ID), false);
  assert.equal(store.validDescriptor(descritor({delivery: {id: 'm1', at: 1}}), ID), false, 'delivery sem status recusa');
  assert.equal(store.validDescriptor(descritor({delivery: ['m1']}), ID), false, 'delivery lista recusa');
  assert.equal(store.validDescriptor(descritor({engine: 'pi', session: 42, nativePath: null}), ID), false, 'session do pi não-texto recusa');
  assert.equal(store.validDescriptor(descritor({nativePath: 42}), ID), false, 'id do nativePath não-texto recusa');
});

test('normalização do contexto converte estudo não-texto; lista mínima tem título e prévia vazios', () => {
  const bruto = descritor({context: contexto({study: {title: 42, xopp: null}})});
  store.saveDescriptor(runtime, bruto);
  const lido = store.readDescriptorRaw(runtime, ID);
  assert.equal(lido.context.study.title, '42');
  assert.equal(lido.context.study.xopp, '');
  assert.equal(store.readDescriptorRaw(runtime, 42), null, 'id não-texto recusa');
  const ID3 = 'sc-00000000-0000-0000-0000-000000000000';
  const dir = path.join(runtime, 'sidechats');
  fs.mkdirSync(path.join(dir, `${ID3}.json`), {recursive: true});
  assert.equal(store.readDescriptorRaw(runtime, ID3), null, 'pasta com nome de descritor recusa');
  const [minima] = store.conversationList([{path: '/s.jsonl'}]);
  assert.equal(minima.title, '');
  assert.equal(minima.preview, '');
});

test('displayUserText troca o resultado do cartão pelo rótulo da Mesa', () => {
  for (const corpo of ['Quiz: quanto é 2+2?', 'Pergunta: quanto é 2+2?']) {
    const entrada = `[Resultado do cartão: Cartão 1]\n${corpo}`;
    const saida = store.displayUserText(entrada);
    assert.notEqual(saida, entrada);
    assert.equal(saida.includes('Resultado do cartão'), false, 'o marcador interno não vaza para a bolha');
    assert.ok(typeof saida === 'string' && saida.length > 0);
  }
});
