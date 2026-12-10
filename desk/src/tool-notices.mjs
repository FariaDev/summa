// @ts-check
import {renderComponentRows} from './dialogs.mjs';
import {S} from './state.mjs';

/* Linhas do painel "O que a Mesa usa" no Sobre: o host manda as linhas
   prontas (Node, Xournal++) e aqui só se desenha. Nenhuma linha roda
   comando: os componentes são informativos (versão, estado, link). */

let lastRows = [];

/** Contexto que o painel de componentes precisa para desenhar a linha. */
export function toolContext() {
  return {busy: !!S.busy, runs: new Map()};
}

/** Desenha as linhas do painel com os cliques do Sobre. */
export function showRows(rows, handlers = {}) {
  lastRows = Array.isArray(rows) ? rows : [];
  renderComponentRows(lastRows, handlers, toolContext());
}
