// @ts-check
/* Os erros da matéria num lugar só, para olhar antes da prova: a vista Erros do
   Caderno. Junta por tipo de erro o que o núcleo do treino já conta como erro,
   com a questão e a página de onde ela veio. Só lê: não chama o tutor, não
   grava nada e não muda data de revisão. */
import kindCore from './generated/errorkind.core.js';
import reviewCore from './generated/review.core.js';
import treinoCore from './generated/treino.core.js';
import {message} from './i18n.mjs';
import {entryOf} from './review-entry.mjs';
import {array, button, el, list, treinoItem} from './treino.mjs';

/** @typedef {import('./treino.mjs').ItemDoCaderno} ItemDoCaderno */

/** O tipo escolhido no último Errei; sem ele, o do dia em que a questão foi guardada.
 * @param {ItemDoCaderno} item @example kindOf({errorKind: 'method'}) // 'method' */
export function kindOf(item) {
  const history = /** @type {{result?: string, kind?: string}[]} */ (Array.isArray(item.history) ? item.history : []);
  return history.find((entry) => entry.result === 'errei' && entry.kind && entry.kind !== 'none')?.kind || item.errorKind || '';
}

/** Os erros por tipo: o tipo com mais itens primeiro, "Sem tipo" no fim, e
 * dentro de cada um a ordem do treino, do mais frágil ao mais firme.
 * @param {ItemDoCaderno[]} items os itens ativos da matéria
 * @returns {{kind: string, label: string, items: ItemDoCaderno[]}[]}
 * @example errosPorTipo([{id: 'a', lapses: 1, errorKind: 'method'}])[0].kind // 'method'
 */
export function errosPorTipo(items) {
  const byId = new Map(items.map((item) => [String(item.id || ''), item]));
  const missed = array(treinoCore.ordenar(treinoCore.soErrados(list(items.map(treinoItem)))));
  const groups = array(kindCore.kindsOrder()).map((kind) => ({
    kind: String(kindCore.kindTag(kind)), label: String(kindCore.kindLabel(kind)), items: /** @type {ItemDoCaderno[]} */ ([]),
  }));
  for (const {id} of missed) {
    const item = byId.get(id);
    if (!item) continue;
    const tag = String(kindCore.kindTag(kindCore.kindFromTag(kindOf(item))));
    groups.find((group) => group.kind === tag)?.items.push(item);
  }
  const last = (/** @type {{kind: string}} */ group) => Number(group.kind === 'none');
  return groups.filter((group) => group.items.length)
    .sort((a, b) => last(a) - last(b) || b.items.length - a.items.length);
}

/** @param {ItemDoCaderno} item */
function row(item) {
  const {question, ref, warn} = entryOf(item);
  return el('li', {class: 'erros-row'}, [
    el('p', {class: 'erros-question'}, [question]),
    ref.path && reviewCore.refNodeFrom(ref.name, ref.page, ref.path, warn),
  ]);
}

/** O conteúdo de `#review-view` na vista Erros.
 * @param {ItemDoCaderno[]|null} items null enquanto a agenda carrega
 * @param {boolean} canTrain falso com um treino no meio: a barra já leva de volta a ele
 * @example errosView([{id: 'a', question: 'Derive x²', lapses: 1}], true)
 */
export function errosView(items, canTrain) {
  if (!items) return [];
  const groups = errosPorTipo(items);
  if (!groups.length) {
    return [el('section', {class: 'review-empty-block'}, [
      el('h3', {class: 'review-empty-title', tabindex: '-1'}, [message('review.errors.emptyTitle')]),
      el('p', {class: 'review-empty'}, [message('review.errors.emptyBody')]),
    ])];
  }
  const total = groups.reduce((sum, group) => sum + group.items.length, 0);
  return [el('section', {class: 'review-main erros', 'aria-label': message('review.errors.title')}, [
    el('div', {class: 'erros-head'}, [
      el('h3', {class: 'review-question', tabindex: '-1'}, [message(total === 1 ? 'review.errors.count.one' : 'review.errors.count.other', {count: total})]),
      canTrain && button('review-kind-next primary erros-train', 'review.errors.train'),
    ]),
    ...groups.map((group) => el('section', {class: 'review-group'}, [
      el('h4', {class: 'review-group-title'}, [
        el('span', {}, [group.label]), ' ', el('span', {class: 'erros-count'}, [String(group.items.length)]),
      ]),
      el('ul', {class: 'erros-list'}, group.items.map(row)),
    ])),
  ])];
}
