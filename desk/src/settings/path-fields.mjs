// @ts-check
import {shortenPath} from '../link-confirm.mjs';

/* Caminhos longos nas Configurações (achado 7 da rodada 3): o campo cortava
   sempre o fim (`text-overflow:ellipsis` do CSS, #753), então o aluno
   conferia o começo e nunca via onde a pasta terminava. Sem foco, o campo
   mostra o meio cortado — começo e fim visíveis, como o `shortenPath` do
   diálogo de link já fazia; com foco, o caminho inteiro volta para editar
   e copiar. O valor de verdade mora no `dataset.fullPath` enquanto o
   encurtado está na tela e quem lê o campo (leitura do formulário, fatos
   de validação, sync de pendência) pede `pathFieldValue`, nunca `.value`
   cru. O completo fica também no `title` (padrão #753) e no nome acessível
   enquanto encurtado — a tela mostra reticências, o leitor de tela não.
   `dataset.shownPath` guarda o texto exibido para uma escrita por programa
   por fora do helper (nunca via `setPathFieldValue`) ser reconhecida como
   valor novo, e não como o encurtado nosso. */

const PATH_SELECTOR = '#cfg-vault,#cfg-xournal,.cfg-path';
const ELLIPSIS = '…';

/* Duck-typing no `matches`, sem `instanceof HTMLInputElement`: os testes
   dos aplicadores rodam em Node com um DOM falso que não tem a classe. */
/** @param {any} el @returns {el is HTMLInputElement} */
export function isPathField(el) {
  return !!el && typeof el.matches === 'function' && el.matches(PATH_SELECTOR);
}

/** @param {HTMLInputElement} input */
function isShortened(input) {
  return input.dataset.shownPath !== undefined && input.value === input.dataset.shownPath;
}

/**
 * O caminho que o campo vale: o completo quando o encurtado está na tela,
 * o `.value` vivo nos outros casos (editando ou escrito por fora).
 * @param {HTMLInputElement | null | undefined} input
 * @returns {string}
 * @example pathFieldValue(document.querySelector('#cfg-vault')) // '/muito/longo/caminho'
 */
export function pathFieldValue(input) {
  if (!input) return '';
  return isShortened(input) ? input.dataset.fullPath || '' : input.value || '';
}

/**
 * Encurta pelo meio até caber em `maxWidth`, medindo com `measure`. Parte do
 * corte que o diálogo de link já usava (`shortenPath`) e só aperta mais —
 * mantendo a proporção começo:fim dele (2:1) — quando ainda não cabe.
 * @param {string} text @param {(text: string) => number} measure @param {number} maxWidth
 * @returns {string}
 * @example fitPathDisplay('/a/b/c/d/e/f', (s) => s.length * 10, 50) // '/a/…/f'
 */
export function fitPathDisplay(text, measure, maxWidth) {
  if (!text || maxWidth <= 0 || measure(text) <= maxWidth) return text;
  const baseline = shortenPath(text);
  if (measure(baseline) <= maxWidth) return baseline;
  const candidate = (/** @type {number} */ kept) => {
    const head = Math.ceil(kept * 2 / 3);
    const tail = kept - head;
    return `${text.slice(0, head)}${ELLIPSIS}${tail > 0 ? text.slice(-tail) : ''}`;
  };
  let best = candidate(2);
  let lo = 2;
  let hi = text.length - 1;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (measure(candidate(mid)) <= maxWidth) {
      best = candidate(mid);
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  /* O fim começa numa fronteira de pasta quando dá: `…/curso`, nunca
     `…aude Code` picado no meio do último segmento — voltar até a barra
     anterior estica o fim, então o começo cede até caber de novo. */
  const at = best.indexOf(ELLIPSIS);
  const tailText = at >= 0 ? best.slice(at + 1) : '';
  if (tailText) {
    const plain = best;
    let start = text.length - tailText.length;
    while (start > 0 && text[start - 1] !== '/' && text[start - 1] !== '\\') start -= 1;
    /* Fronteira que aperta o começo abaixo de 10 caracteres troca o começo
       visível pelo fim bonito: nesse caso fica o corte puro. */
    if (text.length - start - tailText.length > at - 10) return plain;
    best = `${best.slice(0, at + 1)}${text.slice(start)}`;
    while (measure(best) > maxWidth) {
      const cut = best.indexOf(ELLIPSIS);
      if (cut <= 0) break;
      best = best.slice(0, cut - 1) + best.slice(cut);
    }
    /* A fronteira sozinha já passa da largura: fica o corte puro, que cabe. */
    if (measure(best) > maxWidth && measure(plain) <= maxWidth) return plain;
  }
  return best;
}

/** @type {CanvasRenderingContext2D | null} */
let measureCtx = null;

/** @param {HTMLInputElement} input @returns {(text: string) => number} */
function measurerFor(input) {
  const style = getComputedStyle(input);
  if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
  if (measureCtx) measureCtx.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  return (text) => measureCtx?.measureText(text).width ?? text.length;
}

/** @param {HTMLInputElement} input @returns {number} */
function availableWidth(input) {
  const style = getComputedStyle(input);
  const padding = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
  return input.clientWidth - padding;
}

/* O nome acessível que o campo já tinha (o `aria-label` do Bend nas linhas
   de matéria, por exemplo) volta quando o completo aparece: o encurtado
   guarda o original e só o troca pelo caminho enquanto está na tela. */
/** @param {HTMLInputElement} input */
function restoreAriaLabel(input) {
  if (input.dataset.origAria === undefined) return;
  if (input.dataset.origAria) input.setAttribute('aria-label', input.dataset.origAria);
  else input.removeAttribute('aria-label');
}

/** @param {HTMLInputElement} input */
function showFull(input) {
  const full = pathFieldValue(input);
  delete input.dataset.fullPath;
  delete input.dataset.shownPath;
  /* Já está inteiro: não tocar no `.value` — recolocar o mesmo texto joga o
     cursor para o fim e apaga a seleção (quem chamou foi o foco, e o
     `fill` de quem testa seleciona logo depois). Restaurando do encurtado,
     o valor volta selecionado: digitar substitui o caminho em vez de
     grudar no fim dele. */
  if (input.value !== full) {
    input.value = full;
    input.select();
  }
  input.title = full;
  restoreAriaLabel(input);
  delete input.dataset.origAria;
}

/**
 * Repinta um campo: focado, mostra o caminho inteiro; sem foco, o meio
 * cortado quando não cabe. Campo em seção escondida (largura zero) fica
 * como está e é repintado quando a seção aparece.
 * @param {HTMLInputElement} input
 * @example paintPathField(document.querySelector('#cfg-vault'));
 */
export function paintPathField(input) {
  if (!isPathField(input)) return;
  /* Sem `document` (aplicadores sob o DOM falso dos testes em Node), o
     campo só ganha o title: foco e largura são coisas da janela real. */
  if (typeof document !== 'undefined' && document.activeElement === input) {
    showFull(input);
    return;
  }
  const full = pathFieldValue(input);
  input.title = full;
  if (!full || typeof document === 'undefined' || !input.clientWidth) return;
  const shown = fitPathDisplay(full, measurerFor(input), availableWidth(input));
  if (shown === full) {
    showFull(input);
    return;
  }
  if (input.dataset.origAria === undefined) input.dataset.origAria = input.getAttribute('aria-label') || '';
  input.dataset.fullPath = full;
  input.dataset.shownPath = shown;
  input.value = shown;
  input.setAttribute('aria-label', full);
}

/**
 * Põe um caminho no campo (abertura, diálogo de pasta, Limpar): guarda o
 * completo e repinta no formato de exibição do momento.
 * @param {HTMLInputElement | null | undefined} input @param {string} value
 * @example setPathFieldValue(document.querySelector('#cfg-vault'), folder);
 */
export function setPathFieldValue(input, value) {
  if (!input) return;
  const full = String(value ?? '');
  delete input.dataset.fullPath;
  delete input.dataset.shownPath;
  input.value = full;
  input.title = full;
  paintPathField(input);
}

/**
 * Repinta depois que quem chamou já pôs o valor no campo (abertura,
 * diálogo de pasta, Limpar): resolve um encurtado anterior pelo completo
 * e volta a mostrar no formato de exibição do momento.
 * @param {HTMLInputElement | null | undefined} input
 * @example syncPathTitle(document.querySelector('#cfg-vault'));
 */
export function syncPathTitle(input) {
  if (input) setPathFieldValue(input, pathFieldValue(input));
}

/** @param {ParentNode} [root] */
export function paintPathFields(root = document) {
  for (const input of root.querySelectorAll?.(PATH_SELECTOR) ?? []) paintPathField(/** @type {HTMLInputElement} */ (input));
}

/* Delegação no diálogo das Configurações: foco mostra o completo, sair do
   campo encurta de novo, digitar vale na hora. Redimensionar a janela
   repinta todos — o que cabia pode deixar de caber (e o inverso). */
export function initPathFields() {
  const dialog = /** @type {HTMLDialogElement | null} */ (document.querySelector('#settings-dialog'));
  if (!dialog || dialog.dataset.pathFieldsInit) return;
  dialog.dataset.pathFieldsInit = '1';
  dialog.addEventListener('focusin', (event) => {
    if (isPathField(event.target)) showFull(/** @type {HTMLInputElement} */ (event.target));
  });
  dialog.addEventListener('focusout', (event) => {
    if (isPathField(event.target)) paintPathField(/** @type {HTMLInputElement} */ (event.target));
  });
  dialog.addEventListener('input', (event) => {
    const input = /** @type {HTMLInputElement} */ (event.target);
    if (!isPathField(input)) return;
    delete input.dataset.fullPath;
    delete input.dataset.shownPath;
    delete input.dataset.origAria;
    input.title = input.value || '';
  });
  let raf = 0;
  window.addEventListener('resize', () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => paintPathFields(document));
  });
}
