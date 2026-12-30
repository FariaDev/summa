// @ts-check
/* O cartão do caderno na bolha: só é botão com o caderno salvo, nunca mostra o
   caminho e diz o que houve quando o Ambitus não abre. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {instalarDeskFake, instalarDomRenderer, registrarGanchoNodeModules} from './ajuda-renderer-prova-dom.mjs';

registrarGanchoNodeModules();
const doc = instalarDomRenderer();
const avisos = doc.createElement('div');
const procurar = doc.querySelector.bind(doc);
doc.querySelector = (/** @type {string} */ seletor) => (seletor === '#toast' ? avisos : procurar(seletor));
const host = {resposta: /** @type {any} */ ({ok: true, caminho: '/novo/a.xopp', pagina: 3, exata: true}), pedidos: /** @type {any[]} */ ([])};
instalarDeskFake({onSaveFlush() {}, ambitusOpenPage: async (/** @type {any} */ pagina) => { host.pedidos.push(pagina); return host.resposta; }});
const {notebookChipNode} = await import('../casca-real/src/notebook-card.mjs');
const {openNotebookPage} = await import('../casca-real/src/notebook-open.mjs');
const {S} = await import('../casca-real/src/state.mjs');
const {t} = await import('../casca-real/src/ui-text.mjs');
const FATO = {nome: 'Limites', pagina: 3, caminho: '/c/segredo/a.xopp', paginaId: '0123456789abcdef'};

test('com o caderno salvo o cartão é botão e não mostra o caminho; sem caminho é só rótulo', () => {
  const botao = /** @type {any} */ (notebookChipNode({...FATO}).children[0]);
  assert.equal(String(botao.tagName).toLowerCase(), 'button');
  assert.equal(botao.title, t('ambitus.open.action'));
  assert.doesNotMatch(`${botao.textContent} ${botao.title} ${botao.getAttribute('aria-label')}`, /segredo/);
  const rotulo = /** @type {any} */ (notebookChipNode({nome: 'Limites', pagina: 3}).children[0]);
  assert.equal(String(rotulo.tagName).toLowerCase(), 'div');
});

test('o clique pede a página, guarda o caminho novo e não repete enquanto espera', async () => {
  S.ambitusLink = true;
  const fato = {...FATO}, botao = doc.createElement('button');
  const primeiro = openNotebookPage(fato, botao);
  await openNotebookPage(fato, botao);
  await primeiro;
  assert.equal(host.pedidos.length, 1);
  assert.equal(host.pedidos[0].caminho, FATO.caminho);
  assert.equal(host.pedidos[0].paginaId, FATO.paginaId);
  assert.equal(fato.caminho, '/novo/a.xopp');
  assert.equal(botao.getAttribute('aria-busy') ?? null, null);
});

test('cada recusa vira a frase dela', async () => {
  for (const [reason, chave] of [['not-launched', 'ambitus.open.notFound'], ['outdated', 'ambitus.open.outdated'],
    ['caderno-nao-encontrado', 'ambitus.open.noNotebook'], ['pagina-nao-encontrada', 'ambitus.open.noPage'], ['nao-abriu', 'ambitus.open.failed'], ['timeout', 'err.ambitus.noAnswer']]) {
    host.resposta = {ok: false, reason};
    await openNotebookPage({...FATO}, doc.createElement('button'));
    assert.equal(avisos.children.at(-1)?.textContent, t(chave), reason);
  }
});
