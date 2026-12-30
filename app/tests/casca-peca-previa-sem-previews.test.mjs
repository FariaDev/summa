// @ts-check
/* Publicar a prévia medida não pode gravar a chave `previews` em
   `activities.json` nem na loja em diretório: a 1.5.3 guarda a prévia só em
   memória (`desk/activity-preview-drafts.cjs:22-30,70-120`) e a loja de
   atividades é a de diretório (`desk/activity-store.cjs:6-10,396-398,499`). */
import test from 'node:test';
import assert from 'node:assert/strict';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarMetodosCartaoAtividades} from '../casca-real/cartao-atividades-shim.mjs';
import {criarLojaAtividadesFake} from './apoio-loja-atividades-fake.mjs';

const SPEC_COMUM = {
  title: 'Contador', objective: 'Contar', alternativeMarkdown: 'some', html: '<p>1</p>', css: '', js: '',
};

function criarMundo() {
  const estudo = new Map();
  const documentos = new Map();
  const loja = criarLojaAtividadesFake();
  const invoke = async (comando, args = {}) => {
    if (comando === 'casca_estudo_ler') return estudo.get(args.nome) ?? null;
    if (comando === 'casca_estudo_gravar') { estudo.set(args.nome, args.texto); return null; }
    if (comando === 'casca_atividade_doc_gravar') { documentos.set(`${args.id}-v${args.versao}`, args.html); return null; }
    if (comando && comando.startsWith('casca_atividade_loja_')) return loja.invoke(comando, args);
    return null;
  };
  const cartao = criarMetodosCartaoAtividades({
    invoke, nucleos, ajudantes,
    sessaoAtual: () => ({sessionId: 'sess-1', conversationId: 'sess-1'}),
    cursoAtual: () => ({id: 'curso-b1'}),
    temaAtual: () => 'light',
    idiomaAtividade: () => 'pt-BR',
    montarCorpoPeca: () => '',
    cssRoteiroPeca: () => '',
    emNavegacao: () => false,
    agora: () => 1000,
    comMutacao: async (_rotulo, fn) => fn(),
  });
  return {cartao, estudo, documentos, loja};
}

test('publicar a prévia medida não grava a chave previews em activities.json nem na loja fiel', async () => {
  const mundo = criarMundo();
  const legado = `${JSON.stringify({items: [], states: {}, generations: {}})}
`;
  mundo.estudo.set('activities.json', legado);
  const escopo = await mundo.cartao.capturarEscopoAtividade();
  /* Prévia real: o rascunho nasce da medição no mapa em memória da conversa
     (`desk/activity-preview-drafts.cjs:22-30,70-120`; `activity-preview.cjs:268`). */
  assert.equal(mundo.cartao.registrarPreviaMedida(escopo, 'prv-semprev01', SPEC_COMUM), true);
  const publicado = await mundo.cartao.metodos.activityPublishPreview({
    scopeRef: escopo.scopeRef,
    previaId: 'prv-semprev01',
  });
  assert.ok(publicado && publicado.id, 'atividade publicada');
  assert.equal(publicado.toolCallId, 'previa:prv-semprev01');
  assert.equal(mundo.estudo.get('activities.json'), legado,
    'activities.json legado não é escrito: a loja é a de diretório (desk/activity-store.cjs:6-10)');
  const indices = [...mundo.loja.arquivos.keys()].filter((chave) => chave.endsWith('/index.json'));
  assert.equal(indices.length, 1, 'index.json da loja fiel foi gravado');
  const bruto = String(mundo.loja.arquivos.get(indices[0]));
  const indice = JSON.parse(bruto);
  assert.equal(indice.items.length, 1);
  assert.equal(Object.hasOwn(indice, 'previews'), false,
    'index.json não pode ganhar a chave previews (a prévia fica só em memória na 1.5.3, desk/activity-preview-drafts.cjs:22-30)');
  for (const [caminho, texto] of mundo.loja.arquivos) {
    assert.equal(texto.includes('"previews"'), false, `chave previews não entra em ${caminho}`);
  }
  const item = indice.items[0];
  assert.ok(mundo.loja.doc(item.conversationId, item.id, item.version), 'docs/<id>-v<versao>.json gravado (desk/activity-store.cjs:499)');
});
