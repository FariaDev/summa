// @ts-check
/* Construtores mínimos de DOM do editor de leitores (`layout-settings.mjs`
   e `layout-readers-count.mjs`): criam pelo documento do mount, para o
   editor seguir montável sobre o DOM mínimo dos testes de unidade. */

/**
 * Cria um elemento com atributos (e os casos `value`/`checked`/`hidden` como
 * propriedade, como antes) e filhos.
 * `make(doc, 'span', {class: 'x'}, [textNode(doc, 'oi')])`
 * @param {Document} doc @param {string} tag @param {Record<string, unknown>} [attrs] @param {(Node | string)[]} [kids]
 * @returns {HTMLElement}
 * @example make(document, 'span', {class: 'set-group-label'}, [])
 */
export function make(doc, tag, attrs, kids) {
  const el = /** @type {HTMLElement} */ (doc.createElement(tag));
  if (attrs) for (const name of Object.keys(attrs)) {
    const value = attrs[name];
    if (value == null || value === false) continue;
    if (name === 'value') { /** @type {HTMLInputElement} */ (el).value = value == null ? '' : String(value); continue; }
    if (name === 'checked') { /** @type {HTMLInputElement} */ (el).checked = !!value; continue; }
    if (name === 'hidden') { el.hidden = !!value; continue; }
    el.setAttribute(name, String(value));
  }
  if (kids) for (const kid of kids) el.append(/** @type {Node} */ (kid));
  return el;
}

/** @param {Document} doc @param {string} value @returns {Text} */
export function textNode(doc, value) {
  return doc.createTextNode(value);
}

/** @param {Document} doc @param {string} label @returns {HTMLElement} */
export function legend(doc, label) {
  const el = make(doc, 'legend', {}, [textNode(doc, label)]);
  el.setAttribute('style', 'font-size:var(--fs-sm);font-weight:600;color:var(--muted);padding:0 4px');
  return el;
}
