// Modelo e esforço do tutor do livro (#521): a conversa nova nasce com o
// padrão do tutor principal, a troca fica no descritor e o erro do turno chega
// ao estado do painel. O canal falso faz o papel do serviço OpenCode.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const {registrarTutorLivro} = require('../src/livros/tutor-host.cjs');
const conversas = require('../src/agents/conversations.cjs');

const ID = 'c'.repeat(64);
const DEFAULT_SELECTION = {model: 'opencode/deepseek-v4.1-flash-free', effort: 'high'};

/** Livro mínimo no runtime: só o índice que o tutor lê. */
async function livro(runtime) {
  const dir = path.join(runtime, 'livros', ID);
  await fs.mkdir(dir, {recursive: true});
  await fs.writeFile(path.join(dir, 'indice.json'), JSON.stringify({
    versao: 5, paginas: 4, secoes: [], origemSumario: null, semTexto: [],
    blocos: [{pagina: 2, passo: 1, tipo: 'texto', caixa: [0, 0, 10, 10], texto: 'Trecho'}],
    paginasRespostas: [], respostas: {}, capitulos: 0, figuras: 0,
    leituraBase: {revisao: 'teste', pagina: 1, leuAte: {pagina: 2, passo: 1}, inverter: false, largura: false, zoom: 1, texto: false, ativa: true},
  }) + '\n');
}

/** Canal falso que grava a troca no descritor, como o `onSelection` do serviço. */
function canalFalso({runtime, descriptor, onEvent}) {
  const mensagens = [];
  let busy = false;
  return {
    calls: [],
    descriptor,
    async prompt({text}) {
      busy = true;
      onEvent({type: 'agent_start'});
      mensagens.push({role: 'user', content: [{type: 'text', text}]});
      mensagens.push({role: 'assistant', timestamp: Date.now(), content: [{type: 'text', text: 'Resposta do tutor.'}]});
      onEvent({type: 'message_end', message: mensagens.at(-1)});
      onEvent({type: 'agent_settled', isError: false});
      busy = false;
    },
    async abort() {},
    close() {},
    isBusy() { return busy; },
    setBusy(value) { busy = value; },
    isUncertain() { return false; },
    messages() { return mensagens; },
    /** Evento do motor, como o SSE entrega ao host. */
    emitir(evento) { onEvent(evento); },
    async setSelection(change) {
      this.calls.push(change);
      if (change.model && change.model.id === 'fora-do-catalogo') throw Error('Modelo fora do catálogo');
      const record = conversas.readNativeConversation(descriptor, {runtime});
      const selection = {model: record.model || null, effort: record.effort || null};
      if (Object.hasOwn(change, 'model')) {
        selection.model = `${change.model.provider}/${change.model.id}`;
        selection.effort = null;
      }
      if (Object.hasOwn(change, 'level')) selection.effort = change.level === 'default' ? null : change.level;
      conversas.updateNativeConversation(descriptor, selection, {runtime});
      return selection;
    },
  };
}

async function montar() {
  const runtime = await fs.mkdtemp(path.join(os.tmpdir(), 'livros-selecao-'));
  await livro(runtime);
  const handlers = new Map(), canais = [], estados = [];
  const host = registrarTutorLivro({
    runtime,
    registrar: {handle: (name, fn) => handlers.set(name, fn)},
    allowSender: () => true,
    engine: () => 'opencode',
    openCodeDefault: () => DEFAULT_SELECTION,
    connect: (options) => {
      const canal = canalFalso({runtime, ...options});
      canais.push(canal);
      return canal;
    },
    emit: (id, estado) => estados.push({id, estado}),
    promptImages: () => [],
    ler: async () => ({texto: 'Trecho'}),
    t: (key) => key,
  });
  const invocar = (name, payload) => handlers.get(name)({sender: {}}, ID, payload);
  return {runtime, host, invocar, canais, estados, limpar: () => fs.rm(runtime, {recursive: true, force: true})};
}

const vinculo = async (runtime) => JSON.parse(await fs.readFile(path.join(runtime, 'livros', ID, 'tutor.json'), 'utf8'));
const descritor = (runtime, alvo) => conversas.readNativeConversation(conversas.descriptorPath(runtime, alvo.id, alvo.engine), {runtime});

test('conversa nova do livro nasce com o modelo e o esforço padrão do tutor (#521)', async (t) => {
  const {runtime, invocar, limpar} = await montar();
  t.after(limpar);
  const inicial = await invocar('livros-tutor-abrir');
  assert.equal(inicial.modelo, DEFAULT_SELECTION.model, 'o painel mostra o padrão que a conversa nova vai receber');
  assert.equal(inicial.esforco, DEFAULT_SELECTION.effort);
  assert.equal(await fs.readFile(path.join(runtime, 'livros', ID, 'tutor.json'), 'utf8').then(() => true, () => false), false, 'abrir não cria a conversa');
  const estado = await invocar('livros-tutor-enviar', {text: 'O que é isto?'});
  const alvo = await vinculo(runtime);
  const record = descritor(runtime, alvo);
  assert.equal(record.model, DEFAULT_SELECTION.model);
  assert.equal(record.effort, DEFAULT_SELECTION.effort);
  assert.equal(estado.modelo, DEFAULT_SELECTION.model);
  assert.equal(estado.esforco, DEFAULT_SELECTION.effort);
});

test('a troca de modelo e esforço fica na conversa e volta ao reabrir (#521)', async (t) => {
  const {runtime, invocar, limpar} = await montar();
  t.after(limpar);
  await invocar('livros-tutor-enviar', {text: 'Primeira pergunta'});
  const alvo = await vinculo(runtime);
  const trocado = await invocar('livros-tutor-selecao', {model: {provider: 'opencode', id: 'gpt-5.5'}});
  assert.equal(trocado.modelo, 'opencode/gpt-5.5');
  assert.equal(descritor(runtime, alvo).model, 'opencode/gpt-5.5');
  const nivel = await invocar('livros-tutor-selecao', {level: 'max'});
  assert.equal(nivel.esforco, 'max');
  assert.equal(descritor(runtime, alvo).effort, 'max');
  const reaberto = await invocar('livros-tutor-abrir');
  assert.equal(reaberto.modelo, 'opencode/gpt-5.5', 'o painel reabre com o modelo da conversa');
  assert.equal(reaberto.esforco, 'max');
});

test('a sessão nova volta ao padrão, sem herdar a escolha da anterior (#521)', async (t) => {
  const {runtime, invocar, limpar} = await montar();
  t.after(limpar);
  await invocar('livros-tutor-enviar', {text: 'Primeira pergunta'});
  const antigo = await vinculo(runtime);
  await invocar('livros-tutor-selecao', {model: {provider: 'opencode', id: 'gpt-5.5'}});
  await invocar('livros-tutor-abrir', {fresh: true});
  const novo = await vinculo(runtime);
  assert.notEqual(novo.id, antigo.id);
  const record = descritor(runtime, novo);
  assert.equal(record.model, DEFAULT_SELECTION.model);
  assert.equal(record.effort, DEFAULT_SELECTION.effort);
});

test('o erro do turno chega ao estado e some quando o turno seguinte começa (#521)', async (t) => {
  const {invocar, canais, estados, limpar} = await montar();
  t.after(limpar);
  await invocar('livros-tutor-enviar', {text: 'Primeira pergunta'});
  const canal = canais.at(-1);
  canal.emitir({type: 'message_end', message: {role: 'assistant', errorMessage: 'Falha do provedor'}});
  assert.equal(estados.at(-1).estado.erro, 'Falha do provedor');
  canal.emitir({type: 'agent_start'});
  assert.equal(estados.at(-1).estado.erro, '', 'o turno novo limpa o erro do anterior');
  canal.emitir({type: 'desk_error', message: 'Sem chave'});
  assert.equal(estados.at(-1).estado.erro, 'Sem chave');
  await invocar('livros-tutor-enviar', {text: 'Outra pergunta'});
  assert.equal(estados.at(-1).estado.erro, '');
  await invocar('livros-tutor-abrir', {fresh: true});
  assert.equal(estados.at(-1).estado.erro, '', 'a sessão nova não herda o erro');
});

test('a troca recusada pelo motor aparece no estado e não altera a conversa (#521)', async (t) => {
  const {runtime, invocar, estados, limpar} = await montar();
  t.after(limpar);
  await invocar('livros-tutor-enviar', {text: 'Primeira pergunta'});
  await assert.rejects(invocar('livros-tutor-selecao', {model: {provider: 'opencode', id: 'fora-do-catalogo'}}), /fora do catálogo/);
  assert.equal(estados.at(-1).estado.erro, 'Modelo fora do catálogo');
  const alvo = await vinculo(runtime);
  assert.equal(descritor(runtime, alvo).model, DEFAULT_SELECTION.model);
});

test('a troca espera o turno acabar, como no tutor principal (#521)', async (t) => {
  const {invocar, canais, limpar} = await montar();
  t.after(limpar);
  await invocar('livros-tutor-enviar', {text: 'Primeira pergunta'});
  canais.at(-1).setBusy(true);
  await assert.rejects(invocar('livros-tutor-selecao', {level: 'high'}), /livros\.tutor\.ocupado/);
});
