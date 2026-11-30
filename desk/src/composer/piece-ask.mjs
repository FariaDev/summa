// @ts-check
import {t} from '../ui-text.mjs';
import {composerField} from './composer-field.mjs';

/* "Perguntar aqui" do Quadro (#227): a peça manda o passo pintado e o composer
   guarda UM chip, anexo do rascunho que nunca envia sozinho. Abrir o chip mostra
   "Vai com a mensagem" com as linhas que seguem ao tutor junto com o id da peça. */

/** @typedef {{pecaId: string, rotulo: string, linhas: [string, string][], passo: number, ramo: boolean}} PieceAsk */

/** @type {PieceAsk|null} */
let current = null;
let open = false;

const box = () => document.querySelector('#piece-ask');
const prompt = () => composerField();

/** O chip do momento, para o envio. @returns {PieceAsk|null} */
export function pieceAskPayload() {
  return current;
}

/**
 * Põe o chip da peça no composer; "E se…" começa o rascunho com "E se ".
 * @param {PieceAsk} ask
 * @example setPieceAsk({pecaId: 'act-1', rotulo: 'Roteiro · linha 2 · passo 3 de 9', linhas: [['Linha', '2: x']], passo: 3, ramo: false})
 */
export function setPieceAsk(ask) {
  current = ask;
  open = false;
  renderPieceAsk();
  const field = prompt();
  if (!field) return;
  const start = t('quadro.ask.whatIf');
  if (ask.ramo && !field.value.startsWith(start.trim())) {
    field.value = start + field.value;
    field.dispatchEvent(new Event('input', {bubbles: true}));
  }
  field.focus();
  field.setSelectionRange(field.value.length, field.value.length);
}

/**
 * Tira o chip (enviado ou descartado). Com `sent`, só tira se o chip ainda for
 * o que foi enviado: um "Perguntar aqui" feito durante o envio fica (#317).
 * @param {PieceAsk|null} [sent]
 * @example clearPieceAsk(); clearPieceAsk(askQueFoiEnviado)
 */
export function clearPieceAsk(sent = null) {
  if (sent && current !== sent) return;
  current = null;
  open = false;
  renderPieceAsk();
}

function chipButton(ask) {
  const chip = document.createElement('button');
  chip.type = 'button';
  chip.className = 'piece-ask-chip';
  chip.dataset.ramo = String(ask.ramo);
  chip.textContent = ask.rotulo;
  chip.setAttribute('aria-expanded', String(open));
  chip.setAttribute('aria-controls', 'piece-ask-payload');
  chip.addEventListener('click', () => { open = !open; renderPieceAsk(); });
  return chip;
}

function removeButton() {
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'piece-ask-remove';
  remove.textContent = '×';
  remove.setAttribute('aria-label', t('quadro.ask.remove'));
  remove.addEventListener('click', () => { clearPieceAsk(); prompt()?.focus(); });
  return remove;
}

function payloadPanel(ask) {
  const panel = document.createElement('div');
  panel.id = 'piece-ask-payload';
  panel.className = 'piece-ask-payload';
  panel.hidden = !open;
  const title = document.createElement('p');
  title.className = 'piece-ask-title';
  title.textContent = t('quadro.ask.payload');
  const rows = document.createElement('dl');
  for (const [name, value] of ask.linhas) {
    const term = document.createElement('dt');
    term.textContent = name;
    const detail = document.createElement('dd');
    detail.textContent = value;
    rows.append(term, detail);
  }
  panel.append(title, rows);
  return panel;
}

function renderPieceAsk() {
  const root = box();
  if (!root) return;
  root.hidden = !current;
  root.replaceChildren();
  if (!current) return;
  const row = document.createElement('div');
  row.className = 'piece-ask-row';
  row.append(chipButton(current), removeButton());
  root.append(row, payloadPanel(current));
}
