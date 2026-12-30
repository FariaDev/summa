// @ts-check
/* A resposta entre as linhas: perguntar sobre um trecho do PDF e ler a resposta
   ali mesmo, numa faixa que abre a página logo abaixo dele. A pergunta segue
   pela conversa de sempre (`send`), com o trecho citado e só a página dele: o
   histórico, o modelo e a rodada sem dicas valem igual. A faixa é uma vista da
   conversa: copia o que o tutor escreve em `#messages`. */
import {$, S, revealInChat} from '../state.mjs';
import {icon} from '../../icons.mjs';
import {t} from '../ui-text.mjs';
import {roundLocked} from '../study/no-hints-round.mjs';
import {installMessageLinks} from '../chat/message-links.mjs';
import {foldAt, unfold} from '../pdf/page-fold.mjs';
import {thinkingLine} from '../thinking-mark.mjs';
import {inlinePrompt} from '../pdf/pdf-quote.mjs';

/**
 * @typedef {{text: string, images: {dataUrl: string}[]}} Passage o trecho citado, como no Citar
 * @typedef {{panel: any, page: number, range: Range, passage: () => Promise<Passage>}} Spot
 * @typedef {(text: string, images: {dataUrl: string}[], options: {refs: {path: string, page: number}[], pdfs: [], notebooks: [], mentions: [], pieceAsk: null, onBubble: (el: Element) => void}) => Promise<boolean>} Send
 * @typedef {{bubble: Element|null, question: string, el: HTMLElement, thinking?: HTMLElement}} Turn
 */

/** Pode perguntar no trecho? Na rodada sem dicas, não. @returns {boolean} @example canAskHere() */
export function canAskHere() {
  return !roundLocked();
}

/** @param {Element} bubble @returns {Element[]} o que o tutor escreveu até a pergunta seguinte */
function answersTo(bubble) {
  const out = [];
  for (let next = bubble.nextElementSibling; next && !next.matches('.message.user'); next = next.nextElementSibling) out.push(next);
  return out;
}

/** Uma cópia só para ler: sem botões, ids nem o que responde a clique. @param {Element} body @returns {Element} */
function readingCopy(body) {
  const copy = /** @type {Element} */ (body.cloneNode(true));
  for (const item of copy.querySelectorAll('button,.message-actions')) item.remove();
  for (const item of copy.querySelectorAll('[id]')) item.removeAttribute('id');
  return copy;
}

/** @param {string} label @param {string} name @returns {HTMLButtonElement} */
function iconButton(label, name) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'icon-btn';
  button.title = label;
  button.setAttribute('aria-label', label);
  button.innerHTML = icon(name);
  return button;
}

/** A faixa aberta. @type {{close: () => void, last: () => Element|null|undefined}|null} */
let current = null;

/** Fecha a faixa aberta. @returns {void} @example closeInlineAnswer() */
export function closeInlineAnswer() {
  current?.close();
}

/**
 * A última pergunta da conversa está sendo respondida na página? Aí o tutor
 * recolhido não precisa reabrir a coluna.
 * @returns {boolean} @example readingInline()
 */
export function readingInline() {
  const bubble = current?.last();
  return !!bubble && [...document.querySelectorAll('#messages>.message.user')].at(-1) === bubble;
}

/**
 * Abre a faixa no trecho e espera a pergunta.
 * @param {Spot} spot @param {Send} send
 * @returns {boolean} false sem página desenhada
 * @example openInlineAnswer({panel, page, range, passage}, send)
 */
export function openInlineAnswer(spot, send) {
  closeInlineAnswer();
  const {panel, page} = spot;
  const path = panel.path;
  const node = document.createElement('section');
  node.className = 'inline-answer';
  node.setAttribute('aria-label', t('inline.aria'));
  const inside = document.createElement('div');
  inside.className = 'inline-in';
  const head = document.createElement('header');
  const title = document.createElement('strong');
  const more = iconButton(t('inline.more'), 'panelRightClose');
  const close = iconButton(t('common.close'), 'close');
  more.hidden = true;
  head.append(title, more, close);
  const list = document.createElement('div');
  list.className = 'inline-turns';
  const form = document.createElement('form');
  const field = document.createElement('textarea');
  field.rows = 1;
  field.placeholder = t('inline.ask');
  field.setAttribute('aria-label', t('inline.ask'));
  const go = iconButton(t('composer.sendAria'), 'arrowUp');
  form.append(field, go);
  inside.append(head, list, form);
  node.append(inside);
  installMessageLinks(list);

  /** @type {Turn[]} */
  const turns = [];
  let sending = false;
  let frame = 0;
  const waiting = () => sending || (!!S.busy && !!turns.at(-1)?.bubble?.isConnected);

  const paintGo = () => {
    const stop = waiting();
    const label = t(stop ? 'composer.stopTitle' : 'composer.sendAria');
    go.innerHTML = icon(stop ? 'stop' : 'arrowUp');
    go.title = label;
    go.setAttribute('aria-label', label);
    go.disabled = !stop && (!!S.busy || !field.value.trim());
  };
  /* Só a última pergunta ainda muda; as de cima ficam como estavam. */
  const paint = () => {
    frame = 0;
    const turn = turns.at(-1);
    if (turn?.bubble?.isConnected) {
      const answers = answersTo(turn.bubble);
      const bodies = answers.filter((el) => el.matches('.message:not(.quiz)')).map((el) => el.querySelector('.body')).filter((body) => body?.textContent?.trim() || body?.querySelector('img,svg'));
      const elsewhere = answers.some((el) => el.matches('.quiz'));
      const parts = bodies.map((body) => readingCopy(/** @type {Element} */ (body)));
      const live = waiting();
      if (elsewhere || (!parts.length && !live)) parts.push(note(t(elsewhere ? 'inline.card' : 'inline.none')));
      else if (!parts.length) {
        /* A mesma linha até a resposta chegar: tirar e pôr recomeça a animação. */
        turn.thinking ??= thinkingLine();
        parts.push(turn.thinking);
      }
      turn.el.setAttribute('aria-busy', String(live));
      /* Como na conversa: o leitor de tela lê a resposta pronta, uma vez. */
      turn.el.setAttribute('aria-live', live ? 'off' : 'polite');
      if (parts.length !== 1 || turn.el.childNodes.length !== 1 || turn.el.firstChild !== parts[0]) turn.el.replaceChildren(...parts);
    }
    paintGo();
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(paint);
  };
  /** @param {string} text @returns {HTMLElement} */
  const note = (text) => {
    const line = document.createElement('p');
    line.className = 'inline-note';
    line.textContent = text;
    return line;
  };
  /** @param {string} question @returns {Turn} */
  const addTurn = (question) => {
    if (turns.length) {
      const mine = document.createElement('p');
      mine.className = 'inline-mine';
      mine.textContent = question;
      list.append(mine);
    } else {
      title.textContent = question;
      node.dataset.asked = '';
      more.hidden = false;
      field.placeholder = t('inline.reply');
      field.setAttribute('aria-label', t('inline.reply'));
    }
    const el = document.createElement('div');
    el.className = 'message';
    el.setAttribute('aria-live', 'off');
    list.append(el);
    const turn = {bubble: null, question, el};
    turns.push(turn);
    return turn;
  };
  const watch = new MutationObserver(schedule);
  const fit = () => {
    field.style.height = 'auto';
    field.style.height = `${Math.min(field.scrollHeight, 132)}px`;
  };

  async function ask() {
    const question = field.value.trim();
    if (!question || S.busy || sending) return;
    sending = true;
    paintGo();
    let added = false;
    const started = () => list.children.length;
    const before = started();
    try {
      const passage = turns.length ? {text: '', images: []} : await spot.passage();
      const sent = await send(inlinePrompt(passage.text, question), passage.images, {
        refs: [{path, page}], pdfs: [], notebooks: [], mentions: [], pieceAsk: null,
        onBubble(el) {
          added = true;
          addTurn(question).bubble = el;
          field.value = '';
          fit();
          schedule();
        },
      });
      /* Recusado antes de sair (sem conexão, modelo sem imagem): a pergunta volta ao campo. */
      if (!sent && added && !turns.at(-1)?.bubble?.isConnected) {
        turns.pop();
        while (started() > before) list.lastElementChild?.remove();
        if (!turns.length) {
          delete node.dataset.asked;
          title.textContent = '';
          more.hidden = true;
        }
        if (!field.value) field.value = question;
        fit();
      }
    } finally {
      sending = false;
      schedule();
    }
  }

  /* A largura à vista do leitor, só para esta faixa (`.inline-in`). */
  const room = typeof ResizeObserver === 'function' ? new ResizeObserver(([entry]) => {
    if (entry.contentRect.width > 0) inside.style.setProperty('--view-w', `${entry.contentRect.width}px`);
  }) : null;
  const shut = () => {
    if (current !== mine) return;
    current = null;
    watch.disconnect();
    room?.disconnect();
    cancelAnimationFrame(frame);
    window.removeEventListener('desk-tabs-lock', schedule);
    window.removeEventListener('desk-conversation-changed', left);
    if (panel.fold?.node === node) unfold(panel);
  };
  const session = S.currentSession;
  /* A sessão nova só ganha caminho no primeiro envio; trocar de conversa fecha. */
  const left = () => {
    if (session && S.currentSession !== session) shut();
  };
  const mine = {close: shut, last: () => turns.at(-1)?.bubble};

  if (!foldAt(panel, page, spot.range, node)) return false;
  current = mine;
  const viewport = /** @type {HTMLElement} */ (node.closest('.pdf-viewport'));
  if (viewport) room?.observe(viewport);
  watch.observe($('#messages'), {childList: true, subtree: true, characterData: true});
  window.addEventListener('desk-tabs-lock', schedule);
  window.addEventListener('desk-conversation-changed', left);
  node.addEventListener('unfold', shut);
  field.addEventListener('input', () => {
    fit();
    paintGo();
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void ask();
  });
  go.addEventListener('click', () => {
    if (waiting()) $('#stop')?.click();
    else void ask();
  });
  close.addEventListener('click', () => {
    shut();
    viewport?.focus?.({preventScroll: true});
  });
  more.addEventListener('click', () => {
    const bubble = turns.at(-1)?.bubble;
    shut();
    if (document.body.classList.contains('chat-collapsed')) $('#chat-restore')?.click();
    if (bubble?.isConnected) requestAnimationFrame(() => revealInChat(bubble));
    $('#prompt')?.focus({preventScroll: true});
  });
  node.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close.click();
      return;
    }
    if (event.target === field && event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      void ask();
    }
    /* As setas e o espaço do leitor não valem dentro da faixa. */
    if (!event.metaKey && !event.ctrlKey) event.stopPropagation();
  });
  paintGo();
  field.focus({preventScroll: true});
  const hidden = node.getBoundingClientRect().bottom + 16 - viewport.getBoundingClientRect().bottom;
  if (hidden > 0) viewport.scrollBy({top: hidden});
  return true;
}
