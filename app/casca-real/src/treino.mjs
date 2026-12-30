// @ts-check
/* Treinar para a prova: passar por todo o Caderno da matéria de uma vez, com o
   cartão e as teclas da revisão. Quem entra, a ordem, a volta do que errou e o
   que pode mudar a agenda são do núcleo (`treino.bend`): nota de treino não
   grava nada. A rodada vive só na memória; sair dela não deixa resto. */
import treinoCore from './generated/treino.core.js';
import reviewCore from './generated/review.core.js';
import {toNat, wholeNat} from './bend-nat.mjs';
import {message} from './i18n.mjs';
import {entryOf} from './review-entry.mjs';
import {localDayOf} from './study/study-stats-range.mjs';

/** @typedef {Record<string, any>} ItemDoCaderno o item da agenda, como o `studyReviewToday` entrega */
/** @typedef {{course: string, stage: 'choice'|'cards'|'end', aside: boolean, revealed: boolean, items: Map<string, ItemDoCaderno>, round: any, total: number}} Treino */

/** @param {any[]} array */
export const list = (array) => array.reduceRight((tail, head) => ({$: 'Con', head, tail}), {$: 'Nil'});
/** @param {any} bend @returns {any[]} */
export const array = (bend) => {
  const out = [];
  for (let node = bend; node?.$ === 'Con'; node = node.tail) out.push(node.head);
  return out;
};
/** @param {string} tag @param {Record<string, string>} attrs @param {any[]} [kids] texto já vem do `message` */
export const el = (tag, attrs, kids = []) => ({
  $: 'ViewEl', tag,
  attrs: list(Object.entries(attrs).map(([name, value]) => ({$: 'ViewAttr', name, value}))),
  kids: list(kids.filter(Boolean).map((kid) => (typeof kid === 'string' ? {$: 'ViewText', text: kid} : kid))),
});
/** @param {string} cls @param {string} key @param {Record<string, string>} [attrs] */
export const button = (cls, key, attrs = {}) => el('button', {type: 'button', class: cls, ...attrs}, [message(key)]);

/** O item no registro do núcleo. Conta como erro o Errei de uma revisão e o tipo
 * de erro que a pessoa marcou ao guardar.
 * @param {ItemDoCaderno} item @example treinoItem({id: 'a', lapses: 1, lastResult: 'errei', interval: 1})
 */
export function treinoItem(item) {
  return {
    $: 'Item', id: String(item.id || ''),
    errado: item.lastResult === 'errei',
    errou: wholeNat(item.lapses) > 0 || Boolean(item.errorKind && item.errorKind !== 'none'),
    lapsos: wholeNat(item.lapses), intervalo: wholeNat(item.interval),
  };
}

/** Quantos itens cada escolha leva.
 * @param {ItemDoCaderno[]} items @example treinoCounts([{id: 'a', lapses: 1}]) // {all: 1, missed: 1}
 */
export function treinoCounts(items) {
  const all = list(items.map(treinoItem));
  return {all: items.length, missed: array(treinoCore.soErrados(all)).length};
}

/**
 * @param {{course: () => string, items: () => ItemDoCaderno[]|null, tomorrow: (id: string) => Promise<unknown>, changed: () => void}} deps
 *   `items`: os itens ativos da matéria, ou null enquanto a agenda carrega; `changed` redesenha o Caderno
 * @example const treino = createTreino({course, items, tomorrow, changed}); treino.open();
 */
export function createTreino({course, items, tomorrow, changed}) {
  /** @type {Treino|null} */
  let live = null;
  const saving = new Set();

  const current = () => (live && live.course === course() ? live : null);
  const head = () => (live ? array(live.round?.fila)[0] : null);
  /** @param {string} id o item como está agora; se saiu do Caderno no meio, como estava no começo */
  const itemOf = (id) => items()?.find((item) => String(item.id) === id) || live?.items.get(id);

  function open() {
    live = {course: course(), stage: 'choice', aside: false, revealed: false, items: new Map(), round: null, total: 0};
    changed();
  }

  /** @param {boolean} all */
  function start(all) {
    const source = items();
    if (!current() || !live || !source) return;
    live.items = new Map(source.map((item) => [String(item.id), item]));
    live.round = treinoCore.comecar(list(source.map(treinoItem)), all);
    live.total = array(live.round.fila).length;
    live.stage = live.total ? 'cards' : 'choice';
    changed();
  }

  /** @param {boolean} missed */
  function answer(missed) {
    if (!live?.revealed || live.stage !== 'cards') return;
    void act(head().id, {$: 'Gesto.Nota', errou: missed});
    live.round = treinoCore.responder(live.round, missed);
    live.revealed = false;
    if (!head()) live.stage = 'end';
    changed();
  }

  /** Só chega à loja o gesto que o núcleo deixa gravar. @param {string} id @param {any} gesture */
  async function act(id, gesture) {
    if (!treinoCore.grava(gesture) || saving.has(id)) return;
    saving.add(id);
    try { await tomorrow(id); } finally { saving.delete(id); }
  }

  /** @param {string} id */
  const reviewTomorrow = (id) => act(id, {$: 'Gesto.ReverAmanha'});

  function choice() {
    const source = items();
    /* A contagem só vale com a agenda lida. */
    if (!source) return [];
    const counts = treinoCounts(source);
    const option = (/** @type {string} */ pick, /** @type {string} */ key, /** @type {number} */ count) => el('button', {
      type: 'button', class: 'review-grade treino-pick', 'data-pick': pick, ...(count ? {} : {disabled: ''}),
    }, [
      el('span', {class: 'review-grade-name'}, [message(key)]),
      el('span', {class: 'review-grade-when'}, [message('review.count', {count})]),
    ]);
    return [
      el('h3', {class: 'review-question', tabindex: '-1'}, [message('review.training.title')]),
      el('p', {class: 'treino-rule'}, [message('review.training.rule')]),
      el('div', {class: 'review-grade-row treino-row-two'}, [
        option('all', 'review.training.all', counts.all), option('missed', 'review.training.missed', counts.missed),
      ]),
      el('div', {class: 'review-keep'}, [button('treino-leave', 'common.cancel')]),
    ];
  }

  function progress() {
    const queue = array(live?.round.fila);
    const again = queue[0].volta;
    const total = again ? array(live?.round.erros).length : live?.total || 0;
    const left = again ? queue.length : queue.filter((turn) => !turn.volta).length;
    const label = message(again ? 'review.training.again' : 'review.training.progress', {shown: total - left + 1, total});
    return el('div', {class: 'review-progress'}, [
      el('span', {class: 'review-position'}, [label]),
      el('progress', {class: 'review-bar-track', max: String(total), value: String(total - left + 1), 'aria-label': label}),
    ]);
  }

  /** @param {'missed'|'right'} result @param {string} key as teclas; a primeira aparece @param {string} name @param {string} [note] */
  const grade = (result, key, name, note = '') => el('button', {
    type: 'button', class: 'review-grade treino-grade', 'data-result': result, 'data-key': key, 'aria-keyshortcuts': key,
  }, [
    el('span', {class: 'review-grade-name'}, [message(name)]),
    note && el('span', {class: 'review-grade-when'}, [message(note)]),
    el('kbd', {class: 'review-grade-key', 'aria-hidden': 'true'}, [key[0]]),
  ]);

  function card() {
    const turn = head();
    const entry = entryOf(live?.items.get(turn.id) || {});
    return [
      progress(),
      reviewCore.reviewCard(entry, Boolean(live?.revealed)),
      /* Sem data em jogo, Difícil, Bom e Fácil diriam a mesma coisa: ficam dois
         botões, e as teclas 3 e 4 continuam valendo como acerto. */
      live?.revealed ? el('section', {class: 'review-grades', 'aria-label': message('review.grades.title')}, [
        el('h3', {class: 'review-grades-title'}, [message('review.grades.title')]),
        el('div', {class: 'review-grade-row treino-row-two'}, [
          grade('missed', '1', 'review.result.missed', turn.volta ? '' : 'review.training.returns'),
          grade('right', '2 3 4', 'review.training.right'),
        ]),
      ]) : reviewCore.cardActions(entry),
      el('div', {class: 'review-keep'}, [button('treino-leave', 'review.training.leave')]),
    ];
  }

  /** @param {string} id */
  function missedRow(id) {
    const item = itemOf(id) || {};
    const offers = treinoCore.ofereceAmanha(toNat(localDayOf()), wholeNat(item.due));
    const source = item.ref?.path ? reviewCore.refLine(String(item.ref.name || ''), wholeNat(item.ref.page, 1)) : '';
    return [
      el('button', {type: 'button', class: 'review-row', 'data-id': id}, [
        el('span', {class: 'review-row-title'}, [String(item.question || '')]),
        el('span', {class: 'review-row-meta'}, [
          el('span', {class: 'review-row-src'}, [source]),
          el('span', {class: 'review-row-when'}, [String(item.nextLabel || '')]),
        ]),
      ]),
      offers && button('treino-tomorrow', 'review.training.tomorrow', {'data-id': id}),
    ];
  }

  function end() {
    const missed = array(live?.round.erros);
    const right = Number(live?.round.acertos) || 0;
    const title = message('review.training.score', {right, total: live?.total || 0});
    const done = button('review-kind-next primary treino-leave', 'review.kind.done');
    if (!missed.length) return [el('h3', {class: 'review-empty-title', tabindex: '-1'}, [title]), el('p', {class: 'review-empty'}, [message('review.training.rule')]), done];
    return [
      el('h3', {class: 'review-question', tabindex: '-1'}, [title]),
      el('p', {class: 'treino-rule'}, [message('review.training.ruleMissed')]),
      el('div', {class: 'review-group'}, [
        el('h4', {class: 'review-group-title'}, [message('review.training.missedTitle')]),
        el('div', {class: 'treino-missed'}, missed.flatMap(missedRow)),
      ]),
      done,
    ];
  }

  /** O conteúdo de `#review-view` durante o treino. */
  function view() {
    const stage = live?.stage || 'choice';
    const clean = stage === 'end' && !array(live?.round.erros).length;
    const kids = stage === 'choice' ? choice() : stage === 'cards' ? card() : end();
    return [el('section', {id: 'review-today', class: `review-main treino-${stage}${clean ? ' review-done' : ''}`, 'aria-label': message('review.training.title')}, kids)];
  }

  return {
    open, start, answer, reviewTomorrow, view,
    /** Há treino desta matéria, à vista ou de lado. */
    active: () => Boolean(current()),
    showing: () => Boolean(current() && !live?.aside),
    stage: () => current()?.stage || '',
    reveal() { if (live) live.revealed = true; changed(); },
    /** Abre outra coisa do Caderno sem perder a rodada; a escolha não começada só fecha. */
    setAside() { if (live?.stage === 'choice') live = null; else if (live) live.aside = true; },
    resume() { if (live) live.aside = false; changed(); },
    /** Sair: a rodada some inteira. */
    leave() { live = null; changed(); },
    /** A rodada é de uma matéria só: trocar de matéria a encerra. */
    keepScope() { if (live && !current()) live = null; },
  };
}
