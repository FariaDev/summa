// @ts-check
/* A lateral (redesenho, fatia 5): o estado salvo aceita só o que conhece e os
   itens que eram dos menus Estudar e Ajustes têm um botão com ação ligada. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {navStateOf, railShown, toggleOf} from '../casca-real/src/side-nav-state.mjs';

const ler = (/** @type {string} */ rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

test('disposição salva: valor torto ou de outra versão volta à lateral', () => {
  const padrao = {layout: 'side', all: false, auto: true};
  for (const torto of [null, '', '{', '[]', '"minimal"', '{"layout":"topo","all":"sim"}']) assert.deepEqual(navStateOf(torto), padrao, String(torto));
  assert.deepEqual(navStateOf('{"layout":"minimal","all":true}'), {layout: 'minimal', all: true, auto: true});
  assert.deepEqual(navStateOf('{"layout":"compact","auto":false}'), {layout: 'compact', all: false, auto: false});
});

test('janela pequena mostra só os ícones, e quem abre a lateral ali fica com ela aberta', () => {
  const novo = navStateOf('');
  assert.equal(railShown(novo, 1440), false);
  assert.equal(railShown(novo, 1231), true);
  const aberta = {...novo, ...toggleOf(novo, 1231).patch};
  assert.equal(railShown(aberta, 1231), false);
  assert.equal(railShown(aberta, 900), true, 'abaixo de 900 px ela não cabe');
  assert.equal(railShown({...aberta, ...toggleOf(aberta, 1231).patch}, 1231), true, 'o mesmo botão encolhe de volta');
});

test('na janela larga o botão esconde e mostra; escolher só ícones vale em qualquer largura', () => {
  const novo = navStateOf('');
  assert.deepEqual(toggleOf(novo, 1440), {act: 'hide', patch: {layout: 'minimal'}});
  assert.equal(toggleOf({...novo, layout: 'minimal'}, 1231).act, 'keep');
  assert.equal(railShown({...novo, layout: 'compact', auto: false}, 1900), true);
  assert.equal(toggleOf({...novo, layout: 'compact'}, 1900).act, 'open');
  assert.equal(railShown({...novo, layout: 'minimal'}, 700), false);
});

test('todo item que saiu dos menus tem um botão, e toda ação de botão está ligada', () => {
  const telas = ler('casca.html').slice(0, ler('casca.html').indexOf('</main>')) + ler('casca-real/src/study/study-plan-view.mjs') + ler('casca-real/src/review.mjs');
  const pedidas = new Set([...telas.matchAll(/data-menu(?:="|': '|=')(\w+)|dataset\.menu='(\w+)'/g)].map((m) => m[1] || m[2]));
  assert.ok(pedidas.has('OpenPdfNotes'));
  // Backup, Compartilhar, Atalhos, Novidades, Relatar e Sobre moram nas Configurações.
  for (const id of ['cfg-backup', 'cfg-import-course', 'keys-panel', 'about-news', 'about-report', 'settings-sec-sobre']) assert.ok(telas.includes(`id="${id}"`), id);
  // As Estatísticas são a segunda parte do Plano.
  assert.match(ler('casca-real/src/study/study-plan-view.mjs'), /\['plan', 'stats'\]/);
  const acoes = ler('casca-real/src/main.mjs') + ler('casca-real/src/study/study-tools.mjs');
  for (const acao of pedidas) assert.match(acoes, new RegExp(`\\b${acao}\\b`), acao);
});
