// @ts-check
/* Foco no botão de envio sob o WKWebView do macOS (fatia b11sel-send-focus):
   na fiel 1.5.3 (Chromium), o `mousedown` do botão principal num `<button>`
   foca o botão; quando o envio desabilita o botão (`state.mjs:328` no
   `#send`, `sidechat.mjs:731` no `#sidechat-send`), o foco cai para
   `document.body` (somem o caret e o anel `:focus-within::after` de
   `readers.css:128`). No WKWebView do macOS um `<button>` sem `tabindex` não
   é mouse-focável: o default de `mousedown` do WebKit
   (`EventHandler::handleMousePressEventSingleClick`) roda depois dos ouvintes
   JS, vê `isMouseFocusable() === false` e sobe a cadeia até
   `#chat[tabindex="-1"]`, que rouba o foco. O shim repõe o passo do Chromium:
   no `mousedown` principal (sem Ctrl+click) sobre um botão de envio
   habilitado, marca `tabindex="-1"` temporário (sem sobrescrever um
   `tabindex` numérico já explícito) para o walk síncrono do WebKit parar no
   botão, chama `focus({preventScroll: true})` se ainda não focado e, em
   `setTimeout(0)`, restaura o `tabindex` original (nunca deixa `-1` fixo) e
   limpa o caret fantasma com `getSelection().removeAllRanges()` quando o
   foco saiu mesmo do composer e a seleção é um único range colapsado (o
   WebKit pinta o caret de `contenteditable` sem consultar
   `document.activeElement` e o CodeMirror com `hasFocus=false` não reescreve
   a seleção DOM no `setState`). O `click`, o `Enter` no composer e o
   `preventDefault` do próprio evento ficam intactos; em captura de `click`,
   se o botão terminou desabilitado ainda com foco, um `blur()` em
   `setTimeout(0)` garante a saída para o body. O focus fixup de elemento que
   deixou de ser focável é o bug 237273 (WebKit 260067@main); os bugs
   309544/309371 são a regressão corrigida em 308991@main e a limpeza roda de
   forma assíncrona no rendering update (`Page::updateRendering`). O gate é só
   `darwin`: no `linux` (WebKitGTK) `isMouseFocusable()` já segue
   `HTMLElement::isMouseFocusable()` (igual ao Chromium/GTK) e no `win32`
   (WebView2) o motor é Chromium; nesses é no-op. Os testes de Node cobrem o
   contrato dos ouvintes e o gate; a prova de foco no WKWebView real vem da
   recaptura. */
import {plataformaUsaCorrecoesWebKit} from './pre-mono-shim.mjs';

/** Documentos que já receberam os ouvintes (idempotência). */
const DOCUMENTOS_COM_OUVINTE = new WeakSet();

/** Seletores dos botões de envio do composer principal e do lateral. */
export const SELETOR_BOTOES_ENVIO = '#send, #sidechat-send';

/**
 * Diz se a plataforma precisa da correção: só o WKWebView do macOS
 * (`darwin`); `win32` e `linux` ficam de fora. A validação de plataforma é a
 * mesma dos outros shims WebKit (`plataformaUsaCorrecoesWebKit`).
 * @param {string} plataforma resultado de `plataformaAtual()`
 * @returns {boolean}
 */
export function plataformaUsaFocoEnvioWebKit(plataforma) {
  return plataformaUsaCorrecoesWebKit(plataforma) && plataforma === 'darwin';
}

/**
 * Diz se o elemento é (ou está dentro de) um campo editável do composer: o
 * host `<summa-composer>` ou o contenteditable do CodeMirror.
 * @param {any} elemento
 * @returns {boolean}
 */
function ehFocoDoComposer(elemento) {
  if (!elemento) return false;
  if (elemento.isContentEditable === true) return true;
  if (typeof elemento.closest !== 'function') return false;
  return Boolean(elemento.closest('summa-composer') || elemento.closest('[contenteditable="true"]'));
}

/**
 * Lê o `tabindex` corrente do botão (`null` quando ausente).
 * @param {any} botao
 * @returns {string | null}
 */
function lerTabindex(botao) {
  if (typeof botao.getAttribute !== 'function') return null;
  const valor = botao.getAttribute('tabindex');
  return valor === null || valor === undefined ? null : String(valor);
}

/**
 * `tabindex` numérico explícito (inclusive `-1`) já torna o botão
 * mouse-focável no WebKit; nesse caso o atributo não é sobrescrito.
 * @param {string | null} valor
 * @returns {boolean}
 */
function tabindexNumerico(valor) {
  return valor !== null && /^-?\d+$/.test(valor.trim());
}

/**
 * Restaura o `tabindex` original do botão e limpa o caret fantasma do
 * composer no próximo tick: só remove a seleção quando o foco saiu mesmo do
 * composer e a seleção é um único range colapsado.
 * @param {Document} documento
 * @param {any} botao
 * @param {string | null} anterior
 * @param {boolean} marcarTabindex
 * @param {any} focoAnterior
 */
function agendarLimpezaDeFocoEnvio(documento, botao, anterior, marcarTabindex, focoAnterior) {
  setTimeout(() => {
    if (marcarTabindex) {
      if (anterior === null) {
        if (typeof botao.removeAttribute === 'function') botao.removeAttribute('tabindex');
      } else if (typeof botao.setAttribute === 'function') {
        botao.setAttribute('tabindex', anterior);
      }
    }
    if (!ehFocoDoComposer(focoAnterior)) return;
    if (documento.activeElement === focoAnterior) return;
    const sel = typeof documento.getSelection === 'function' ? documento.getSelection() : null;
    if (!sel || sel.rangeCount !== 1 || !sel.isCollapsed) return;
    if (typeof sel.removeAllRanges === 'function') sel.removeAllRanges();
  }, 0);
}

/**
 * Foca o botão de envio no `mousedown` principal, como o Chromium faz.
 * Marca `tabindex="-1"` temporário para o walk síncrono do WebKit parar no
 * botão (sem cair em `#chat`), foca sem rolar a página e agenda a restauração
 * do atributo e a limpeza do caret fantasma do composer. Não chama
 * `preventDefault`/`stopPropagation` (o `click` e o envio por `Enter` seguem
 * intactos), ignora Ctrl+click (menu de contexto no macOS) e respeita um
 * `preventDefault` já chamado antes.
 * @param {Document} documento
 * @param {any} evento
 * @returns {boolean} `true` se o mousedown foi tratado
 */
function focarBotaoEnvioNoMousedown(documento, evento) {
  if (!evento || evento.button !== 0 || evento.defaultPrevented || evento.ctrlKey) return false;
  const alvo = evento.target;
  if (!alvo || typeof alvo.closest !== 'function') return false;
  const botao = alvo.closest(SELETOR_BOTOES_ENVIO);
  if (!botao || botao.disabled) return false;
  const jaFocado = documento.activeElement === botao;
  if (!jaFocado && typeof botao.focus !== 'function') return false;
  const focoAnterior = documento.activeElement;
  const anterior = lerTabindex(botao);
  const marcarTabindex = !tabindexNumerico(anterior) && typeof botao.setAttribute === 'function';
  if (marcarTabindex) botao.setAttribute('tabindex', '-1');
  if (!jaFocado) botao.focus({preventScroll: true});
  agendarLimpezaDeFocoEnvio(documento, botao, anterior, marcarTabindex, focoAnterior);
  return true;
}

/**
 * Se o `click` saiu de um botão de envio que estava habilitado na captura,
 * garante no próximo tick um `blur()` quando o envio desabilitou o botão
 * ainda focado, independente da revisão assíncrona do WebKit.
 * @param {Document} documento
 * @param {any} evento
 * @returns {boolean} `true` se o clique estava num botão de envio habilitado
 */
function agendarBlurBotaoEnvio(documento, evento) {
  if (!evento) return false;
  const alvo = evento.target;
  if (!alvo || typeof alvo.closest !== 'function') return false;
  const botao = alvo.closest(SELETOR_BOTOES_ENVIO);
  if (!botao || botao.disabled) return false;
  setTimeout(() => {
    if (botao.disabled && documento.activeElement === botao && typeof botao.blur === 'function') {
      botao.blur();
    }
  }, 0);
  return true;
}

/**
 * Instala a correção de foco dos botões de envio no documento, uma vez, só
 * em `darwin`; nas demais plataformas (e sem documento) é no-op.
 * @param {Document | null} documento
 * @param {string} plataforma resultado de `plataformaAtual()`
 * @param {(metodo: string, detalhe?: unknown) => void} registrarReal
 * @returns {boolean} `true` se instalou; `false` quando pulado
 */
export function aplicarCorrecaoFocoEnvioWebKit(documento, plataforma, registrarReal = () => {}) {
  if (!plataformaUsaFocoEnvioWebKit(plataforma)) return false;
  if (!documento || typeof documento.addEventListener !== 'function') return false;
  if (DOCUMENTOS_COM_OUVINTE.has(documento)) return false;
  DOCUMENTOS_COM_OUVINTE.add(documento);
  documento.addEventListener('mousedown', (evento) => {
    focarBotaoEnvioNoMousedown(documento, evento);
  });
  documento.addEventListener('click', (evento) => {
    agendarBlurBotaoEnvio(documento, evento);
  }, true);
  registrarReal('focoEnvio', 'mousedown em #send/#sidechat-send foca o botão e click desabilitado solta o foco (WKWebView macOS)');
  return true;
}
