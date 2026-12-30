// @ts-check
/* Loja de atividades da 1.5.3 no porte: layout de diretório
   `activities/<sha256(portableId)[0:24]>/{index.json, docs/<id>-v<versao>.json, state.json}`
   (`desk/activity-store.cjs:5-10,311,338-347,396-410,437-446,452-568`),
   hash `sha256:` + 64 hex do spec canônico (`:162-164`), validação de
   `activityId` no store (`:471-473`), de `previaId` `prv-[a-z0-9]{8,24}`
   (`desk/activity-bridge.cjs:29,104-106`; `desk/activity-preview-drafts.cjs:24,33-34`)
   e `documentInvalid` do `read` sem documento/spec (`desk/activity-host.cjs:171-172`;
   `desk/activity-runtime.cjs:49-66`). O porte não lê nem grava mais
   `activities.json`: o arquivo legado fica intacto no disco. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarMetodosCartaoAtividades, criarRascunhosPreviaAtividade, normalizarSpecAtividade, sha256HexTexto} from '../casca-real/cartao-atividades-shim.mjs';
import {criarMetodosPeca} from '../casca-real/peca-shim.mjs';
import {criarLojaAtividadesFake, caminhoDoc, caminhoIndice, caminhoEstado, pastaDaConversa} from './apoio-loja-atividades-fake.mjs';

const SPEC = {
  title: 'Contador', objective: 'Contar', alternativeMarkdown: 'some',
  html: '<p>1</p>', css: '', js: '',
};
const PECA_OK = {
  kit: 'roteiro', titulo: 'Busca linear', arquivo: 'busca.js', linguagem: 'JavaScript',
  codigo: ['function busca(v, alvo) {', '  for (var i = 0; i < v.length; i++) {', '  }', '}'],
  entradas: {alvo: {valor: '5', rotulo: 'alvo'}},
  roteiro: 'function (k, e) { var v = k.vetor("v", [3, 1, 4]); k.linha(1, "comeca"); v.marcar(0, "atual"); k.linha(2, "compara"); }',
};
const SPEC_PECA = {
  title: 'Busca linear', objective: 'Achar o passo', alternativeMarkdown: 'Busca linear.',
  html: '', css: '', js: '', katex: false, peca: PECA_OK,
};
const HASH_SPEC = 'sha256:' + sha256HexTexto(JSON.stringify(normalizarSpecAtividade(SPEC)));
const HASH_SPEC_PECA = 'sha256:' + sha256HexTexto(JSON.stringify(normalizarSpecAtividade(SPEC_PECA)));

function criarMundo({idioma = 'pt-BR', deps = {}, conversa = 'sess-1'} = {}) {
  const estudo = new Map();
  const loja = criarLojaAtividadesFake();
  const documentos = new Map();
  const lidosEstudo = [];
  const gravadosEstudo = [];
  const invoke = async (comando, args = {}) => {
    if (comando === 'casca_estudo_ler') {
      lidosEstudo.push(args.nome);
      return estudo.get(args.nome) ?? null;
    }
    if (comando === 'casca_estudo_gravar') {
      gravadosEstudo.push(args.nome);
      estudo.set(args.nome, args.texto);
      return null;
    }
    if (comando === 'casca_atividade_doc_gravar') {
      documentos.set(`${args.id}-v${args.versao}`, args.html);
      return null;
    }
    if (comando.startsWith('casca_atividade_loja_')) return loja.invoke(comando, args);
    return null;
  };
  const peca = criarMetodosPeca({idioma: () => idioma});
  const cartao = criarMetodosCartaoAtividades({
    invoke, nucleos, ajudantes,
    sessaoAtual: () => ({sessionId: conversa, conversationId: conversa}),
    cursoAtual: () => ({id: 'curso-b1'}),
    temaAtual: () => 'light',
    idiomaAtividade: () => idioma,
    montarCorpoPeca: (definicao) => `<div id="mesa-activity-root">${definicao.titulo}</div>`,
    cssRoteiroPeca: () => '',
    agora: () => 1000,
    checkPiece: async (spec, entradas) => peca.verificarRoteiro(spec.peca, entradas || {}),
    ...deps,
  });
  return {
    cartao, estudo, loja, documentos, lidosEstudo, gravadosEstudo, peca,
    escopo: () => cartao.capturarEscopoAtividade(),
  };
}

test('publicar grava a loja fiel em activities/<hash>/ e não toca em activities.json', async () => {
  const mundo = criarMundo();
  mundo.estudo.set('activities.json', JSON.stringify({items: [], states: {}, previews: [], generations: {}}));
  const escopo = await mundo.escopo();
  const item = await mundo.cartao.publicarAtividadeDaPonte({
    scopeRef: escopo.scopeRef, spec: SPEC, toolCallId: 'call-1', callRef: 'ref-1',
  });
  assert.match(item.id, /^act-[a-z0-9][a-z0-9-]{2,63}$/);
  assert.equal(item.version, 1);
  assert.equal(item.hash, HASH_SPEC, 'hash fiel: sha256: + 64 hex do spec canônico (activity-store.cjs:162-164,455)');
  assert.equal(item.bytes, Buffer.byteLength(JSON.stringify(normalizarSpecAtividade(SPEC)), 'utf8'));
  assert.equal(item.katex, false);
  assert.equal(item.kind, 'activity');
  assert.equal(item.callRef, 'ref-1');
  assert.equal(item.scopeRef, escopo.scopeRef, 'scopeRef é do host (activity-host.cjs:48,132), não do índice');

  const pasta = pastaDaConversa('sess-1');
  assert.ok(mundo.loja.arquivos.has(caminhoIndice('sess-1')), 'index.json em activities/<24-hex>/index.json (activity-store.cjs:311,338-347)');
  assert.equal(pasta.length, 24);
  const indice = mundo.loja.indice('sess-1');
  assert.equal(indice.schema, 1);
  assert.equal(indice.conversationId, 'sess-1');
  assert.equal(indice.portableId, 'id:sess-1');
  assert.equal(indice.items.length, 1);
  const salvo = indice.items[0];
  assert.equal(salvo.id, item.id);
  assert.equal(salvo.version, 1);
  assert.equal(salvo.hash, HASH_SPEC);
  assert.equal(salvo.title, SPEC.title);
  assert.equal(salvo.objective, SPEC.objective);
  assert.equal(salvo.createdAt, 1000);
  assert.equal('spec' in salvo, false, 'o spec mora em docs/<id>-v<versao>.json, não no índice (activity-store.cjs:8-9,477-483,499)');
  assert.equal('scopeRef' in salvo, false);
  assert.equal('courseId' in salvo, false);

  const doc = mundo.loja.doc('sess-1', item.id, 1);
  assert.deepEqual(doc, {schema: 1, hash: HASH_SPEC, spec: normalizarSpecAtividade(SPEC)},
    'docs/<id>-v<versao>.json {schema, hash, spec} (activity-store.cjs:9,400,499)');
  assert.equal(mundo.loja.arquivos.has(caminhoDoc('sess-1', item.id, 1)), true);

  const lida = await mundo.cartao.metodos.activityRead({id: item.id, version: 1, scopeRef: escopo.scopeRef});
  assert.deepEqual(lida.spec, normalizarSpecAtividade(SPEC));
  assert.equal(lida.item.id, item.id);
  assert.equal(lida.item.scopeRef, escopo.scopeRef);

  assert.equal(mundo.estudo.get('activities.json'), JSON.stringify({items: [], states: {}, previews: [], generations: {}}),
    'activities.json antigo nunca é regravado');
  assert.equal(mundo.lidosEstudo.includes('activities.json'), false, 'o porte não lê mais activities.json');
  assert.equal(mundo.gravadosEstudo.includes('activities.json'), false, 'o porte não grava mais activities.json');
  assert.equal(mundo.documentos.has(`${item.id}-v1`), true, 'documento HTML também é gravado no protocolo');
});

test('estado fica em state.json com {state, updatedAt} por id@versao@hash e stateGet devolve {item, state, updatedAt} (activity-store.cjs:533-542,556)', async () => {
  const mundo = criarMundo();
  const escopo = await mundo.escopo();
  const item = await mundo.cartao.publicarAtividadeDaPonte({scopeRef: escopo.scopeRef, spec: SPEC, toolCallId: 'call-1'});
  const vazio = await mundo.cartao.metodos.activityStateGet({
    id: item.id, version: 1, hash: item.hash, scopeRef: escopo.scopeRef,
  });
  assert.deepEqual(Object.keys(vazio).sort(), ['item', 'state', 'updatedAt'],
    'stateGet devolve {item, state, updatedAt} como o store fiel (desk/activity-store.cjs:533-542; desk/activity-host.cjs:175); o renderer lê result.state (desk/src/activity.mjs:281-284)');
  assert.equal(vazio.item.id, item.id);
  assert.equal(vazio.state, null);
  assert.equal(vazio.updatedAt, 0);
  const salvo = await mundo.cartao.metodos.activityStateSave({
    id: item.id, version: 1, hash: item.hash, scopeRef: escopo.scopeRef,
    state: {values: {value: 3}, attempt: null},
  });
  assert.deepEqual(salvo, {saved: true, updatedAt: 1000},
    'stateSave devolve {saved:true, updatedAt} como o store fiel (desk/activity-store.cjs:546-568,566; desk/activity-host.cjs:176-181); o renderer fiel só espera resolver/rejeitar (desk/src/activity-frame.mjs:107-113)');
  const arquivo = JSON.parse(String(mundo.loja.arquivos.get(caminhoEstado('sess-1'))));
  assert.equal(arquivo.schema, 1);
  const chave = `${item.id}@1@${item.hash}`;
  assert.deepEqual(arquivo.items[chave].state, {values: {value: 3}, attempt: null},
    'state.json guarda {items:{chave:{state,updatedAt}}} (activity-store.cjs:10,541-542,556)');
  assert.equal(arquivo.items[chave].updatedAt, 1000);
  const lido = await mundo.cartao.metodos.activityStateGet({
    id: item.id, version: 1, hash: item.hash, scopeRef: escopo.scopeRef,
  });
  assert.deepEqual(Object.keys(lido).sort(), ['item', 'state', 'updatedAt'],
    'stateGet do store fiel devolve {item, state, updatedAt} (desk/activity-store.cjs:533-542; desk/activity-host.cjs:175)');
  assert.deepEqual(lido.state, {values: {value: 3}, attempt: null});
  assert.equal(lido.updatedAt, 1000);
  assert.equal(lido.item.id, item.id);
  assert.equal(lido.item.hash, item.hash);
  assert.equal('scopeRef' in lido.item, false, 'item do store não leva scopeRef (desk/activity-store.cjs:538-542)');
});

test('revisão grava docs v2 separado, preserva v1 e leva o estado revisado ao state.json', async () => {
  const mundo = criarMundo();
  const escopo = await mundo.escopo();
  const v1 = await mundo.cartao.publicarAtividadeDaPonte({
    scopeRef: escopo.scopeRef, spec: SPEC_PECA, toolCallId: 'piece-1',
  });
  assert.equal(v1.hash, HASH_SPEC_PECA);
  await mundo.cartao.metodos.activityStateSave({
    id: v1.id, version: 1, hash: v1.hash, scopeRef: escopo.scopeRef,
    state: {values: {passo: 5, entradas: {alvo: '5', removida: 'x'}}, attempt: null},
  });
  mundo.loja.definirEstado('sess-1', `${v1.id}@1@${v1.hash}`, {
    state: {values: {passo: 5, entradas: {alvo: '5', removida: 'x'}}}, updatedAt: 200,
  });
  const v2 = await mundo.cartao.publicarAtividadeDaPonte({
    scopeRef: escopo.scopeRef,
    spec: {...SPEC_PECA, title: 'Revisão', activityId: v1.id},
    toolCallId: 'piece-2',
  });
  assert.equal(v2.id, v1.id);
  assert.equal(v2.version, 2);
  assert.notEqual(v2.hash, v1.hash);
  assert.equal(v2.pieceCallId, 'piece-1');
  const indice = mundo.loja.indice('sess-1');
  assert.deepEqual(indice.items.map((/** @type {any} */ n) => [n.id, n.version]), [[v1.id, 1], [v1.id, 2]]);
  assert.deepEqual(mundo.loja.doc('sess-1', v1.id, 1).spec, normalizarSpecAtividade(SPEC_PECA),
    'a versão 1 do documento nunca muda (activity-store.cjs:8,437-446)');
  assert.equal(mundo.loja.doc('sess-1', v1.id, 2).spec.title, 'Revisão');
  const estados = mundo.loja.estadoItens('sess-1');
  assert.deepEqual(estados[`${v1.id}@2@${v2.hash}`], {
    state: {values: {passo: 1, entradas: {alvo: '5'}}}, updatedAt: 200,
  }, 'estado revisado {values:{passo,entradas}} com updatedAt anterior (activity-store.cjs:492-496)');
  assert.deepEqual(estados[`${v1.id}@1@${v1.hash}`], {
    state: {values: {passo: 5, entradas: {alvo: '5', removida: 'x'}}}, updatedAt: 200,
  }, 'estado da versão anterior intacto');
});

test('alternativeMarkdown não leva trim: ler o spec cru com quebra de linha e publicar preservam texto e hash (normalizeSpec 1.5.3)', async () => {
  const mundo = criarMundo();
  const escopo = await mundo.escopo();
  const rawSpec = {
    title: 'Contador cru', objective: 'Conferir quebra de linha',
    alternativeMarkdown: 'Linha 1\nLinha 2\n', html: '<p>1</p>', css: '', js: '', katex: false,
  };
  const hashCru = 'sha256:' + sha256HexTexto(JSON.stringify(rawSpec));
  assert.equal(hashCru, 'sha256:' + sha256HexTexto(JSON.stringify({...rawSpec})), 'hash calculado sobre o texto cru');
  mundo.loja.semear('sess-1', {
    items: [{id: 'act-cru1', version: 1, hash: hashCru, title: rawSpec.title, objective: rawSpec.objective,
      conversationId: 'sess-1', generation: 1, kind: 'activity', toolCallId: 'call-cru', createdAt: 1, spec: rawSpec}],
  });
  const lida = await mundo.cartao.metodos.activityRead({id: 'act-cru1', version: 1, scopeRef: escopo.scopeRef});
  assert.deepEqual(lida.spec, rawSpec, 'activityRead abre o spec da 1.5.3 com o alternativeMarkdown intacto');
  assert.equal(lida.item.hash, hashCru);
  const publicada = await mundo.cartao.publicarAtividadeDaPonte({scopeRef: escopo.scopeRef, spec: rawSpec, toolCallId: 'call-cru-novo'});
  assert.equal(publicada.hash, hashCru, 'publicar grava o hash sobre o texto cru (sem trim)');
  assert.deepEqual(mundo.loja.doc('sess-1', publicada.id, 1).spec, rawSpec, 'docs guarda o alternativeMarkdown cru');
  assert.equal(normalizarSpecAtividade(rawSpec).alternativeMarkdown, rawSpec.alternativeMarkdown);
});

test('activityRead: doc ausente vira docMissing do store, doc sem spec vira fieldError e hash do spec errado vira documentInvalid (pt/en)', async () => {
  for (const idioma of ['pt-BR', 'en']) {
    const mundo = criarMundo({idioma});
    const escopo = await mundo.escopo();
    const id = 'act-semdoc1';
    mundo.loja.semearIndice('sess-1', [{
      id, version: 1, hash: HASH_SPEC, title: SPEC.title, objective: SPEC.objective,
      conversationId: 'sess-1', generation: 1, kind: 'activity', toolCallId: 'call-1', createdAt: 1,
    }]);
    const docMissing = idioma === 'en'
      ? `The document for activity ${id} (version 1) was not found.`
      : `O documento da atividade ${id} (versão 1) não foi encontrado.`;
    await assert.rejects(
      () => mundo.cartao.metodos.activityRead({id, version: 1, scopeRef: escopo.scopeRef}),
      (erro) => erro instanceof Error && erro.message === docMissing && erro.code === 'CORRUPT',
      `doc ausente é CORRUPT docMissing no store.read (desk/activity-store.cjs:442) [${idioma}]`,
    );

    const semSpec = 'act-semspec1';
    mundo.loja.semear('sess-1', {
      items: [{id: semSpec, version: 1, hash: HASH_SPEC, title: SPEC.title, objective: SPEC.objective}],
      docs: false,
    });
    mundo.loja.arquivos.set(caminhoDoc('sess-1', semSpec, 1), JSON.stringify({schema: 1, hash: HASH_SPEC, spec: null}));
    const campoSpec = idioma === 'en'
      ? 'Activity: spec received null; expected object.'
      : 'Atividade: spec recebeu null; esperado object.';
    await assert.rejects(
      () => mundo.cartao.metodos.activityRead({id: semSpec, version: 1, scopeRef: escopo.scopeRef}),
      (erro) => erro instanceof Error && erro.message === campoSpec && erro.code === 'BAD_SPEC',
      `doc sem spec é normalizeSpec(doc.spec) do store.read (desk/activity-store.cjs:445,116-117) [${idioma}]`,
    );

    const docMismatch = 'act-docmismatch1';
    mundo.loja.semear('sess-1', {
      items: [{id: docMismatch, version: 1, hash: HASH_SPEC, spec: SPEC}],
    });
    mundo.loja.arquivos.set(caminhoDoc('sess-1', docMismatch, 1), JSON.stringify({schema: 1, hash: 'sha256:' + '0'.repeat(64), spec: SPEC}));
    const mismatchMsg = idioma === 'en'
      ? `The document for activity ${docMismatch} (version 1) does not match the index.`
      : `O documento da atividade ${docMismatch} (versão 1) não confere com o índice.`;
    await assert.rejects(
      () => mundo.cartao.metodos.activityRead({id: docMismatch, version: 1, scopeRef: escopo.scopeRef}),
      (erro) => erro instanceof Error && erro.message === mismatchMsg && erro.code === 'CORRUPT',
      `hash do doc diferente do índice é docMismatch (desk/activity-store.cjs:444) [${idioma}]`,
    );

    const hashRuim = 'act-hashruim1';
    mundo.loja.semear('sess-1', {
      items: [{id: hashRuim, version: 1, hash: 'sha256:' + '0'.repeat(64), spec: SPEC}],
    });
    const documentInvalid = idioma === 'en'
      ? `The document for activity ${hashRuim} (version 1) could not be opened.`
      : `O documento da atividade ${hashRuim} (versão 1) não pôde ser aberto.`;
    await assert.rejects(
      () => mundo.cartao.metodos.activityRead({id: hashRuim, version: 1, scopeRef: escopo.scopeRef}),
      (erro) => erro instanceof Error && erro.message === documentInvalid,
      `spec com hash diferente do índice passa pelo store e vira documentInvalid no remember (desk/activity-host.cjs:171-172) [${idioma}]`,
    );
  }
});

test('publicarCopiaAtividade valida activityId como o store fiel (fieldError) e recusa revisão ausente', async () => {
  const mundo = criarMundo();
  await assert.rejects(
    () => mundo.cartao.lojaAtividades.publicarCopia({
      conversationId: 'free:1', courseId: 'mesa-free', toolCallId: 'quadro-open:act-1',
      activityId: '../etc', spec: SPEC, heights: null,
    }),
    (erro) => erro instanceof Error
      && erro.message === 'Atividade: activityId recebeu "../etc"; esperado act-[a-z0-9-]{3,64}.',
    'activityId inválido no store (activity-store.cjs:471-473)',
  );
  await assert.rejects(
    () => mundo.cartao.lojaAtividades.publicarCopia({
      conversationId: 'free:1', courseId: 'mesa-free', toolCallId: 'quadro-open:act-1',
      activityId: 'act-naoexiste1', spec: SPEC, heights: null,
    }),
    (erro) => erro instanceof Error && erro.message === 'atividade de revisão não encontrada nesta sessão.',
    'revisão ausente (activity-store.cjs:473)',
  );
  const copia = await mundo.cartao.lojaAtividades.publicarCopia({
    conversationId: 'free:1', courseId: 'mesa-free', toolCallId: 'quadro-open:act-1',
    activityId: '', spec: SPEC, heights: [[360, 400]],
  });
  assert.equal(copia.version, 1);
  assert.deepEqual(copia.heights, [[360, 400]]);
  assert.equal(mundo.loja.itens('free:1').length, 1);
});

test('previaId valida prv-[a-z0-9]{8,24} com o texto do catálogo fiel (pt/en) e a prévia válida publica e revisa', async () => {
  const valido = 'prv-0123456789ab';
  for (const idioma of ['pt-BR', 'en']) {
    const mundo = criarMundo({idioma});
    const escopo = await mundo.escopo();
    /* Prévia criada pelo caminho real da medição, não por semente: o rascunho
       vive só na memória da conversa (`desk/activity-preview-drafts.cjs:24-45,70-120`;
       `desk/activity-preview.cjs:268`). */
    assert.equal(mundo.cartao.registrarPreviaMedida(escopo, valido, SPEC), true);
    const invalido = 'previa-ruim';
    const esperado = idioma === 'en'
      ? 'Preview: previaId received "previa-ruim"; expected a preview id from this conversation (prv-…).'
      : 'Prévia: previaId recebeu "previa-ruim"; esperado um id de prévia desta conversa (prv-…).';
    await assert.rejects(
      () => mundo.cartao.publicarAtividadeDaPonte({
        scopeRef: escopo.scopeRef, spec: {...SPEC, previaId: invalido}, toolCallId: 'call-1',
      }),
      (erro) => erro instanceof Error && erro.message === esperado,
      `previaId no publish (activity-bridge.cjs:29,102-107) [${idioma}]`,
    );
    const previaAusente = idioma === 'en'
      ? 'Preview "previa-ruim" no longer exists or belongs to another conversation; send the full html/css/js or run the preview again.'
      : 'A prévia "previa-ruim" não existe mais ou é de outra conversa; envie html/css/js completos ou rode a prévia de novo.';
    await assert.rejects(
      () => mundo.cartao.metodos.activityPublishPreview({scopeRef: escopo.scopeRef, previaId: invalido}),
      (erro) => erro instanceof Error && erro.message === previaAusente,
      `previaId malformado no publishPreview vira previewMissing (desk/activity-host.cjs:141-148; locales:653) [${idioma}]`,
    );
    assert.equal(mundo.loja.itens('sess-1').length, 0, 'inválido não grava nada');
    const textos = {title: SPEC.title, objective: SPEC.objective, alternativeMarkdown: SPEC.alternativeMarkdown};
    const publicado = await mundo.cartao.publicarAtividadeDaPonte({
      scopeRef: escopo.scopeRef, spec: {...textos, previaId: valido}, toolCallId: `previa:${valido}`,
    });
    assert.equal(publicado.toolCallId, `previa:${valido}`);
    assert.equal(publicado.version, 1);
    assert.equal(mundo.loja.doc('sess-1', publicado.id, 1).spec.html, SPEC.html,
      'conteúdo vem do rascunho da prévia (desk/activity-preview.cjs:315-322; desk/activity-host.cjs:57-64)');
    const revisado = await mundo.cartao.publicarAtividadeDaPonte({
      scopeRef: escopo.scopeRef, spec: {...textos, title: 'Contador v2', previaId: valido}, toolCallId: 'call-revisao',
    });
    assert.equal(revisado.id, publicado.id);
    assert.equal(revisado.version, 2);
    assert.equal(revisado.previaId, valido, 'prévia publicada revisa o mesmo quadro e devolve previaId (activity-host.cjs:83-84,132)');
    assert.equal(revisado.toolCallId, `previa:${valido}`);
    assert.equal(mundo.loja.doc('sess-1', revisado.id, 2).spec.title, 'Contador v2');
  }
});

test('activityPublishPreview exige previaId e publica só o rascunho, como preload/host fiéis (preload.cjs:51-56; activity-host.cjs:141-148)', async () => {
  const mundo = criarMundo();
  const escopo = await mundo.escopo();
  /* O rascunho nasce da medição real e fica só em memória, com TTL e escopo da
     conversa (`desk/activity-preview-drafts.cjs:24-45,70-120`). */
  assert.equal(mundo.cartao.registrarPreviaMedida(escopo, 'prv-publica01', SPEC), true);
  await assert.rejects(
    () => mundo.cartao.metodos.activityPublishPreview({scopeRef: escopo.scopeRef, spec: SPEC, toolCallId: 'call-direto'}),
    (erro) => erro instanceof Error && erro.message === 'A prévia "" não existe mais ou é de outra conversa; envie html/css/js completos ou rode a prévia de novo.',
    'spec direto sem previaId não publica: o preload exige previaId e o host resolve o rascunho (desk/preload.cjs:51-56; desk/activity-host.cjs:141-148)',
  );
  assert.equal(mundo.loja.itens('sess-1').length, 0, 'spec direto recusado não grava nada');
  const item = await mundo.cartao.metodos.activityPublishPreview({scopeRef: escopo.scopeRef, previaId: 'prv-publica01'});
  assert.equal(item.version, 1);
  assert.equal(item.toolCallId, 'previa:prv-publica01', 'id sintético previa:<previaId> (desk/activity-host.cjs:147)');
  assert.equal(mundo.loja.doc('sess-1', item.id, 1).spec.html, SPEC.html,
    'conteúdo vem do rascunho (desk/activity-preview.cjs:315-322; desk/activity-host.cjs:141-148)');
});

test('rascunhos de prévia fiéis: TTL 30 min, teto 32, escopo por conversa e conteúdo separado dos textos (activity-preview-drafts.cjs:22-30,70-120)', () => {
  let relogio = 1000;
  const rascunhos = criarRascunhosPreviaAtividade({now: () => relogio});
  const spec = {...SPEC, katex: true, kind: 'visualizacao', charts: true, peca: PECA_OK};
  const id = rascunhos.remember({conversationId: 'conversa-a'}, spec);
  assert.match(id, /^prv-[a-z0-9]{8,24}$/, 'id prv- + 12 hex (activity-preview-drafts.cjs:24,103-105)');
  assert.deepEqual(rascunhos.resolve({conversationId: 'conversa-a'}, id), {
    html: spec.html, css: spec.css, js: spec.js, katex: true, kind: 'visualizacao', charts: true,
  }, 'resolve devolve só o conteúdo sem peca (activity-preview-drafts.cjs:25,39-45,114-116); a peça chega ao kit pelo spec direto (activity-preview.cjs:67-81; activity-document.cjs:66-97)');
  assert.equal(rascunhos.resolve({conversationId: 'conversa-b'}, id), null, 'não cruza conversa (activity-preview-drafts.cjs:91)');
  assert.deepEqual(rascunhos.draftSpec({conversationId: 'conversa-a'}, id), {
    html: spec.html, css: spec.css, js: spec.js, katex: true, kind: 'visualizacao', charts: true,
    title: SPEC.title, objective: SPEC.objective, alternativeMarkdown: SPEC.alternativeMarkdown,
  }, 'draftSpec leva conteúdo e textos (activity-preview-drafts.cjs:30,47-53,117-119)');
  const copia = rascunhos.resolve({conversationId: 'conversa-a'}, id);
  copia.html = '<p>mudou</p>';
  assert.equal(rascunhos.resolve({conversationId: 'conversa-a'}, id).html, spec.html, 'cópia não muda o guardado (activity-preview-drafts.cjs:115)');
  relogio += 30 * 60 * 1000;
  assert.notEqual(rascunhos.resolve({conversationId: 'conversa-a'}, id), null, 'vale até o limite de 30 min (activity-preview-drafts.cjs:22,90)');
  relogio += 1;
  assert.equal(rascunhos.resolve({conversationId: 'conversa-a'}, id), null, 'passou de 30 min vence (activity-preview-drafts.cjs:22,89-91)');

  const pequeno = criarRascunhosPreviaAtividade({ttlMs: 100, max: 2, now: () => relogio});
  const primeiro = pequeno.remember({conversationId: 'c'}, SPEC);
  relogio += 50;
  const segundo = pequeno.remember({conversationId: 'c'}, SPEC);
  relogio += 50;
  const terceiro = pequeno.remember({conversationId: 'c'}, SPEC);
  assert.equal(pequeno.resolve({conversationId: 'c'}, primeiro), null, 'o mais antigo sai primeiro no teto (activity-preview-drafts.cjs:80)');
  assert.notEqual(pequeno.resolve({conversationId: 'c'}, segundo), null);
  assert.notEqual(pequeno.resolve({conversationId: 'c'}, terceiro), null);
  assert.throws(() => rascunhos.remember({}, SPEC), /conversationId inválido/, 'sem conversa não há rascunho (activity-preview-drafts.cjs:101-102)');
});

test('prévias no porte seguem TTL 30 min, teto 32, escopo e conflito da ponte (activity-preview-drafts.cjs:22-23,70-120; activity-bridge.cjs:140-153)', async () => {
  for (const idioma of ['pt-BR', 'en']) {
    const mundo = criarMundo({idioma});
    const escopo = await mundo.escopo();
    /* Prévia real da conversa (`desk/activity-preview-drafts.cjs:24-45,70-120`):
       o conflito com html/css/js acontece antes de qualquer resolução. */
    assert.equal(mundo.cartao.registrarPreviaMedida(escopo, 'prv-conflito1', SPEC), true);
    const conflito = idioma === 'en'
      ? 'Send previaId alone or the full html/css/js, not both: the preview already carries the content. Nothing was published.'
      : 'Mande previaId sozinho ou html/css/js completos, não os dois: a prévia já carrega o conteúdo. Nada foi publicado.';
    await assert.rejects(
      () => mundo.cartao.publicarAtividadeDaPonte({
        scopeRef: escopo.scopeRef, spec: {...SPEC, previaId: 'prv-conflito1'}, toolCallId: 'call-conflito',
      }),
      (erro) => erro instanceof Error && erro.message === conflito && erro.code === 'BAD_INPUT',
      `previaId + html/css/js é previewConflict na ponte (desk/activity-bridge.cjs:140-150) [${idioma}]`,
    );
    assert.equal(mundo.loja.itens('sess-1').length, 0, 'conflito não publica nada');
  }

  let relogio = 5000;
  const mundo = criarMundo({deps: {agora: () => relogio}});
  const escopo = await mundo.escopo();
  /* O rascunho nasce da medição real e vence em 30 min, como na fiel
     (`desk/activity-preview-drafts.cjs:24-45,70-120`). */
  assert.equal(mundo.cartao.registrarPreviaMedida(escopo, 'prv-ttl00001', SPEC), true);
  const publicado = await mundo.cartao.publicarAtividadeDaPonte({
    scopeRef: escopo.scopeRef, previaId: 'prv-ttl00001', toolCallId: 'call-ttl-1',
  });
  assert.equal(publicado.version, 1);
  relogio += 30 * 60 * 1000 + 1;
  await assert.rejects(
    () => mundo.cartao.metodos.activityPublishPreview({scopeRef: escopo.scopeRef, previaId: 'prv-ttl00001'}),
    /não existe mais ou é de outra conversa/,
    'rascunho vencido em 30 min não publica (desk/activity-preview-drafts.cjs:22,89-91; desk/activity-host.cjs:144-145)',
  );

  const cheio = criarMundo();
  const escopoCheio = await cheio.escopo();
  /* 33 medições reais seguidas: o teto de 32 descarta o rascunho mais antigo
     (`desk/activity-preview-drafts.cjs:24-45,70-120`). */
  for (let indice = 0; indice < 33; indice += 1) {
    assert.equal(cheio.cartao.registrarPreviaMedida(escopoCheio, `prv-${String(indice).padStart(8, '0')}`, SPEC), true);
  }
  await assert.rejects(
    () => cheio.cartao.publicarAtividadeDaPonte({scopeRef: escopoCheio.scopeRef, previaId: 'prv-00000000', toolCallId: 'call-velho'}),
    /não existe mais ou é de outra conversa/,
    'teto 32 descarta o mais antigo (desk/activity-preview-drafts.cjs:23,78-80,106)',
  );
  const novo = await cheio.cartao.publicarAtividadeDaPonte({
    scopeRef: escopoCheio.scopeRef, previaId: 'prv-00000032', toolCallId: 'call-novo',
  });
  assert.equal(novo.version, 1);

  let conversa = 'sess-1';
  const trocado = criarMundo({deps: {
    sessaoAtual: () => ({sessionId: conversa, conversationId: conversa}),
  }});
  const escopoOriginal = await trocado.escopo();
  /* O rascunho é da conversa que pediu a prévia ("sess-1"), não da atual
     (`desk/activity-preview-drafts.cjs:24-45,70-120`). */
  assert.equal(trocado.cartao.registrarPreviaMedida(escopoOriginal, 'prv-escopo01', SPEC), true);
  conversa = 'sess-2';
  const escopoOutro = await trocado.escopo();
  await assert.rejects(
    () => trocado.cartao.metodos.activityPublishPreview({scopeRef: escopoOutro.scopeRef, previaId: 'prv-escopo01'}),
    /não existe mais ou é de outra conversa/,
    'rascunho é da conversa que pediu a prévia (desk/activity-preview-drafts.cjs:8,91; desk/activity-host.cjs:144-145)',
  );
});

test('localizarPastaAtividade: varredura acha índice sem portableId em pasta que não é canônica nem legada (locateDir 1.5.3)', async () => {
  const conversaAntiga = '/outro-runtime/conversations/opencode-11111111-2222-4333-8444-555555555555.json';
  const mundo = criarMundo({conversa: conversaAntiga, deps: {diretorioCasca: '/runtime-novo'}});
  const escopo = await mundo.escopo();
  const pasta = 'c'.repeat(24);
  const item = {id: 'act-varre1', version: 1, hash: HASH_SPEC, conversationId: conversaAntiga,
    generation: 1, toolCallId: 'call-varre', kind: 'activity', title: SPEC.title, objective: SPEC.objective, createdAt: 1};
  mundo.loja.arquivos.set(`activities/${pasta}/index.json`, JSON.stringify({schema: 1, conversationId: conversaAntiga, items: [item]}));
  mundo.loja.arquivos.set(`activities/${pasta}/docs/act-varre1-v1.json`, JSON.stringify({schema: 1, hash: HASH_SPEC, spec: SPEC}));
  const lista = await mundo.cartao.metodos.activityList();
  assert.equal(lista.items.length, 1, 'activityList acha o índice relocado sem portableId');
  assert.equal(lista.items[0].id, 'act-varre1');
  const lida = await mundo.cartao.metodos.activityRead({id: 'act-varre1', version: 1, scopeRef: escopo.scopeRef});
  assert.equal(lida.spec.title, SPEC.title, 'activityRead lê o doc da pasta encontrada na varredura');
});

test('normalizeState: teto 21504 mede o JSON inteiro do estado, não values+attempt (activity-store.cjs:208-236)', async () => {
  const mundo = criarMundo();
  const escopo = await mundo.escopo();
  const item = await mundo.cartao.publicarAtividadeDaPonte({scopeRef: escopo.scopeRef, spec: SPEC, toolCallId: 'call-estado-envelope'});
  const values = 'v'.repeat(16000);
  const attempt = 'a'.repeat(4000);
  const state = {values, attempt, extra: 'x'.repeat(2000)};
  const bytesValores = Buffer.byteLength(JSON.stringify(values), 'utf8');
  const bytesTentativa = Buffer.byteLength(JSON.stringify(attempt), 'utf8');
  const envelope = Buffer.byteLength(JSON.stringify(state), 'utf8');
  assert.ok(bytesValores <= 16384 && bytesTentativa <= 4096 && bytesValores + bytesTentativa <= 21504,
    'values e attempt cabem nos tetos parciais e na soma antiga');
  assert.ok(envelope > 21504, `envelope ${envelope} passa do teto de 21504`);
  await assert.rejects(
    () => mundo.cartao.metodos.activityStateSave({
      id: item.id, version: item.version, hash: item.hash, scopeRef: escopo.scopeRef, state,
    }),
    (erro) => erro instanceof Error && erro.message === `O estado da atividade tem ${envelope} bytes e passa do teto de 21504.`,
    'o teto do envelope é medido em bytes UTF-8 do JSON inteiro (activity-store.cjs:218-222)',
  );
});

test('activities.json é ignorado como loja: não alimenta list/read e fica preservado byte a byte', async () => {
  const mundo = criarMundo();
  const legado = JSON.stringify({
    items: [{
      id: 'act-antiga1', version: 1, hash: HASH_SPEC, conversationId: 'sess-1',
      generation: 1, createdAt: 1, toolCallId: 'call-velho', spec: SPEC,
    }],
    states: {}, previews: [], generations: {},
  });
  mundo.estudo.set('activities.json', legado);
  const escopo = await mundo.escopo();
  const lista = await mundo.cartao.metodos.activityList();
  assert.deepEqual(lista.items, [], 'o porte lê a loja fiel (vazia), não activities.json');
  await assert.rejects(
    () => mundo.cartao.metodos.activityRead({id: 'act-antiga1', version: 1, scopeRef: escopo.scopeRef}),
    (erro) => erro instanceof Error && erro.message === 'atividade ou versão não encontrada.',
  );
  const novo = await mundo.cartao.publicarAtividadeDaPonte({scopeRef: escopo.scopeRef, spec: SPEC, toolCallId: 'call-1'});
  assert.equal(mundo.estudo.get('activities.json'), legado, 'activities.json antigo não é migrado nem apagado');
  assert.equal(mundo.loja.itens('sess-1').length, 1);
  assert.match(mundo.loja.arquivos.get(caminhoIndice('sess-1')) || '', new RegExp(novo.id));
  assert.equal(mundo.lidosEstudo.includes('activities.json'), false);
  assert.equal(mundo.gravadosEstudo.includes('activities.json'), false);
});
