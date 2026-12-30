// @ts-check
/* B.11 fatia 13 (plano §B1/§B3/§B4, arquivos xopp-shim): o conjunto de
   cadernos autorizados nasce vazio e só admite caminho com extensão
   `.xopp` e canônico resolvido (o `authorizeXopp` + `cleanStudy` fiéis);
   o restore limpa antes de autorizar; a bandeja volta à lista; o save
   cerca o estudo ao conjunto. O canônico de I/O é o fake nomeado abaixo
   (mapa caminho cru -> canônico, como o `realpath` do SO). */
import assert from 'node:assert/strict';
import {test} from 'node:test';

import {
  adicionarAutorizado, caminhosDeCadernosPendentes, criarConjuntoXopp, extensaoXoppOk,
} from '../casca-real/xopp-shim.mjs';

/** O `realpath` falso: só resolve os caminhos do mapa, como o SO resolve os existentes. */
class CanonicoXoppFalso {
  /** @param {Map<string, string>} existentes cru -> canônico */
  constructor(existentes) {
    this.existentes = existentes;
    /** @type {string[]} */
    this.chamadas = [];
  }

  /** @param {string} caminho @returns {Promise<string | null>} */
  async canonico(caminho) {
    this.chamadas.push(caminho);
    return this.existentes.get(caminho) ?? null;
  }

  /** @param {string} caminho @param {string} canonico */
  comArquivo(caminho, canonico) {
    this.existentes.set(caminho, canonico);
    return this;
  }
}

/** O conjunto sobre o fake, com o log de admissões recolhido. */
function montarConjunto(canonicoFalso) {
  /** @type {string[]} */
  const registros = [];
  const conjunto = criarConjuntoXopp({
    canonico: (caminho) => canonicoFalso.canonico(caminho),
    registrarReal: (nome, detalhe) => { registros.push(`${nome}:${String(detalhe)}`); },
  });
  return {conjunto, registros};
}

test('fatia13: extensão .xopp aparada e sem distinguir caixa', () => {
  assert.equal(extensaoXoppOk('/fake/a.xopp'), true);
  assert.equal(extensaoXoppOk('  /fake/A.XOPP '), true);
  assert.equal(extensaoXoppOk('/fake/a.pdf'), false);
  assert.equal(extensaoXoppOk('/fake/a.xopp.pdf'), false);
  assert.equal(extensaoXoppOk(''), false);
  assert.equal(extensaoXoppOk(undefined), false);
  assert.equal(extensaoXoppOk(42), false);
});

test('fatia13: adicionarAutorizado guarda cru e canônico (transcrição pura)', () => {
  const conjunto = new Set();
  adicionarAutorizado(conjunto, '/fake/cru.xopp', '/real/cru.xopp');
  adicionarAutorizado(conjunto, '/fake/sem-canonico.xopp', null);
  adicionarAutorizado(conjunto, '', '/real/vazio.xopp');
  adicionarAutorizado(conjunto, 42, '/real/numero.xopp');
  assert.deepEqual([...conjunto].sort(), ['/fake/cru.xopp', '/fake/sem-canonico.xopp', '/real/cru.xopp', '/real/vazio.xopp', '/real/numero.xopp'].sort());
});

test('fatia13: o conjunto nasce vazio e autorizar admite cru+canônico', async () => {
  const falso = new CanonicoXoppFalso(new Map([['/fake/caderno.xopp', '/real/caderno.xopp']]));
  const {conjunto, registros} = montarConjunto(falso);
  assert.equal(conjunto.tem('/fake/caderno.xopp'), false, 'nada autorizado antes da admissão (sem semente)');
  const canonico = await conjunto.autorizar('  /fake/caderno.xopp  ');
  assert.equal(canonico, '/real/caderno.xopp');
  assert.equal(conjunto.tem('/fake/caderno.xopp'), true, 'o cru aparado entra');
  assert.equal(conjunto.tem('/real/caderno.xopp'), true, 'o canônico entra');
  assert.equal(conjunto.tem('/fake/outro.xopp'), false);
  assert.ok(registros.some((r) => r.startsWith('xoppAutorizar:')), 'a admissão é registrada');
});

test('fatia13: canônico que nega não autoriza nada; extensão errada nem chama o canônico', async () => {
  const falso = new CanonicoXoppFalso(new Map());
  const {conjunto} = montarConjunto(falso);
  assert.equal(await conjunto.autorizar('/fake/ausente.xopp'), null);
  assert.equal(conjunto.tem('/fake/ausente.xopp'), false);
  const chamadasAntes = falso.chamadas.length;
  assert.equal(await conjunto.autorizar('/fake/material.pdf'), null);
  assert.equal(await conjunto.autorizar(''), null);
  assert.equal(falso.chamadas.length, chamadasAntes, 'sem extensão certa, o canônico nem é consultado');
});

test('fatia13: restore limpa o conjunto e autoriza o estudo restaurado', async () => {
  const falso = new CanonicoXoppFalso(new Map([
    ['/fake/a.xopp', '/real/a.xopp'],
    ['/fake/b.xopp', '/real/b.xopp'],
  ]));
  const {conjunto} = montarConjunto(falso);
  await conjunto.autorizar('/fake/a.xopp');
  const restaurado = await conjunto.limparEAutorizarRestaurado({title: '  Integral  ', xopp: '/fake/b.xopp'});
  assert.deepEqual(restaurado, {title: 'Integral', xopp: '/fake/b.xopp'});
  assert.equal(conjunto.tem('/fake/a.xopp'), false, 'o clear do restore esvazia a lista viva');
  assert.equal(conjunto.tem('/fake/b.xopp'), true);
  /* Caminho restaurado inexistente: o estudo sai limpo e o conjunto, vazio. */
  const sumido = await conjunto.limparEAutorizarRestaurado({title: 'Derivada', xopp: '/fake/sumiu.xopp'});
  assert.deepEqual(sumido, {title: 'Derivada', xopp: ''});
  assert.equal(conjunto.autorizados().length, 0);
});

test('fatia13: limparEstudo apara e corta o título em 240, exige arquivo .xopp', async () => {
  const falso = new CanonicoXoppFalso(new Map([['/fake/Caderno.XOPP', '/real/Caderno.XOPP']]));
  const {conjunto} = montarConjunto(falso);
  const limpo = await conjunto.limparEstudo({title: `  ${'t'.repeat(300)}  `, xopp: ' /fake/Caderno.XOPP '});
  assert.equal(limpo.title, 't'.repeat(240));
  assert.equal(limpo.xopp, '/fake/Caderno.XOPP', 'a extensão maiúscula vale');
  assert.deepEqual(await conjunto.limparEstudo({title: 42, xopp: '/fake/Caderno.XOPP.pdf'}), {title: '', xopp: ''});
  assert.deepEqual(await conjunto.limparEstudo(null), {title: '', xopp: ''});
  assert.deepEqual(await conjunto.limparEstudo('texto cru'), {title: '', xopp: ''});
});

test('fatia13: a bandeja guardada volta à lista viva (notebooks e items)', async () => {
  const falso = new CanonicoXoppFalso(new Map([
    ['/fake/pendente.xopp', '/real/pendente.xopp'],
    ['/fake/item.xopp', '/real/item.xopp'],
  ]));
  const {conjunto} = montarConjunto(falso);
  const pendentes = {
    notebooks: [{caminho: '/fake/pendente.xopp'}],
    items: [{notebooks: [{caminho: '/fake/item.xopp'}, {caminho: '/fake/ausente.xopp'}]}, {semNotebooks: true}],
  };
  assert.deepEqual(
    caminhosDeCadernosPendentes(pendentes),
    ['/fake/pendente.xopp', '/fake/item.xopp', '/fake/ausente.xopp'],
  );
  await conjunto.autorizarPendentes(pendentes);
  assert.equal(conjunto.tem('/fake/pendente.xopp'), true);
  assert.equal(conjunto.tem('/real/item.xopp'), true);
  assert.equal(conjunto.tem('/fake/ausente.xopp'), false, 'o ausente não entra, sem lançar');
  await conjunto.autorizarPendentes(null);
  await conjunto.autorizarPendentes({});
});

test('fatia13: o cerco do save zera o xopp fora do conjunto e mantém o título limpo', async () => {
  const falso = new CanonicoXoppFalso(new Map([
    ['/fake/autorizado.xopp', '/real/autorizado.xopp'],
    ['/fake/fora.xopp', '/real/fora.xopp'],
    /* Como no SO: a forma já canônica resolve para ela mesma. */
    ['/real/autorizado.xopp', '/real/autorizado.xopp'],
  ]));
  const {conjunto} = montarConjunto(falso);
  await conjunto.autorizar('/fake/autorizado.xopp');
  const dentro = await conjunto.cercearNaoAutorizado({title: '  Limites  ', xopp: '/fake/autorizado.xopp'});
  assert.deepEqual(dentro, {title: 'Limites', xopp: '/fake/autorizado.xopp'});
  const fora = await conjunto.cercearNaoAutorizado({title: 'Limites', xopp: '/fake/fora.xopp'});
  assert.deepEqual(fora, {title: 'Limites', xopp: ''}, 'arquivo existente mas não autorizado não persiste como estudo');
  const canonicoDireto = await conjunto.cercearNaoAutorizado({title: 'Limites', xopp: '/real/autorizado.xopp'});
  assert.equal(canonicoDireto.xopp, '/real/autorizado.xopp', 'a forma canônica autorizada também vale');
});

test('fatia13: limpar esvazia e tem rejeita não-string', async () => {
  const falso = new CanonicoXoppFalso(new Map([['/fake/a.xopp', '/real/a.xopp']]));
  const {conjunto} = montarConjunto(falso);
  await conjunto.autorizar('/fake/a.xopp');
  assert.equal(conjunto.tem(undefined), false);
  assert.equal(conjunto.tem(42), false);
  conjunto.limpar();
  assert.deepEqual(conjunto.autorizados(), []);
});
