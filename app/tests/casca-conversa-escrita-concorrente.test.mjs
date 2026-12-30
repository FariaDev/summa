// @ts-check
/* O `updateNativeConversation` fiel (`src/agents/conversations.cjs:281`) é
   síncrono: duas atualizações da mesma conversa nunca se cruzam. No porte o
   I/O é assíncrono, e a gravação do turno apagava o modelo recém-trocado
   (caso de janela `modelo-recusado` na suíte do Mac em 75774589). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {acrescentarMarcaTurno, atualizarConversaNativa, criarConversaNativa, lerConversaNativa} from '../casca-real/loja-conversa.mjs';
import {anexarMensagemPendenteTurno, escreverMetadadosTurno, lerLadoTurno} from '../casca-real/turno-sidecar.mjs';

const volta = () => new Promise((resolver) => { setImmediate(resolver); });

/** `conversations/` em memória em que cada comando demora uma volta do laço, como o IPC. */
class ConversasComLatencia {
  constructor() {
    /** @type {Map<string, string>} */
    this.arquivos = new Map();
    /** Nome cuja próxima gravação falha. */
    this.falharGravacaoDe = '';
    this.invoke = this.invoke.bind(this);
  }

  /** @returns {string} nome do descritor plantado */
  plantar() {
    const descritor = criarConversaNativa({courseId: 'curso', model: 'openai/recusado'});
    const nome = `opencode-${descritor.id}.json`;
    this.arquivos.set(nome, JSON.stringify(descritor));
    return nome;
  }

  /** @param {string} comando @param {Record<string, any>} [args] */
  async invoke(comando, args = {}) {
    await volta();
    const nome = String(args.nome);
    if (comando === 'casca_conversa_ler') return this.arquivos.get(nome) ?? null;
    if (comando === 'casca_conversa_turno_remover') return this.arquivos.delete(`${nome}.turn`);
    if (comando !== 'casca_conversa_gravar') throw Error(`recebido comando ${comando}; esperado casca_conversa_*.`);
    if (this.falharGravacaoDe === nome) { this.falharGravacaoDe = ''; throw Error('disco cheio'); }
    this.arquivos.set(nome, String(args.texto));
    return nome;
  }
}

test('troca de modelo e gravação do turno ao mesmo tempo: as duas ficam no descritor', async () => {
  const disco = new ConversasComLatencia();
  const nome = disco.plantar();
  await Promise.all([
    atualizarConversaNativa(disco.invoke, nome, {model: 'opencode/padrao'}),
    atualizarConversaNativa(disco.invoke, nome, {preview: 'fala do turno'}),
    acrescentarMarcaTurno(disco.invoke, nome, {turnId: 't1', state: 'fallback'}),
  ]);
  const lido = await lerConversaNativa(disco.invoke, nome);
  assert.equal(lido?.model, 'opencode/padrao');
  assert.equal(lido?.preview, 'fala do turno');
});

test('fala pendente e entrega ao mesmo tempo que a troca de modelo: nada se perde', async () => {
  const disco = new ConversasComLatencia();
  const nome = disco.plantar();
  const fala = {role: 'user', content: [{type: 'text', text: 'pergunta'}]};
  await Promise.all([
    anexarMensagemPendenteTurno(disco.invoke, nome, fala),
    atualizarConversaNativa(disco.invoke, nome, {model: 'opencode/padrao'}),
    escreverMetadadosTurno(disco.invoke, nome, {delivery: {id: 'e1', status: 'accepted'}}),
  ]);
  const lido = await lerConversaNativa(disco.invoke, nome);
  assert.equal(lido?.model, 'opencode/padrao');
  assert.deepEqual(lido?.delivery, {id: 'e1', status: 'accepted'});
  assert.equal((await lerLadoTurno(disco.invoke, nome))?.pendingMessages?.length, 1, 'a fala aceita segue guardada');
});

test('gravação que falha rejeita só a dela e não prende as seguintes', async () => {
  const disco = new ConversasComLatencia();
  const nome = disco.plantar();
  disco.falharGravacaoDe = nome;
  const falha = atualizarConversaNativa(disco.invoke, nome, {preview: 'perdida'});
  const seguinte = atualizarConversaNativa(disco.invoke, nome, {model: 'opencode/padrao'});
  await assert.rejects(falha, /disco cheio/);
  assert.equal((await seguinte)?.model, 'opencode/padrao');
});
