// @ts-check
/* Barra do menu com Alt no Windows/Linux (B.11 N36), porte do
   `autoHideMenuBar` da 1.5.3 (`desk-menu.cjs:122` + `main.cjs:181` +
   `sidechat-window-host.cjs:121,198`): no Electron a barra nascia escondida
   fora do macOS e o Alt isolado (apertado e solto sem outra tecla no meio)
   mostrava/escondia, com os accelerators valendo com ela escondida. O Tauri
   não entrega teclado ao Rust (`WindowEvent` sem variante de tecla), então
   este shim escuta `keydown`/`keyup` do Alt e o clique no conteúdo do
   webview e chama `casca_menu_alt`; a decisão é a máquina de estados pura
   `AltMenu` (`src-tauri/src/menu.rs`); perder o foco chega pelo evento de
   janela do Rust. Aqui só o recorte do evento: Alt com repetição não
   rearma, Alt com Ctrl/Shift/Meta não arma (o AltGr do Windows vem com
   Ctrl) e outra tecla apertada com o Alt em curso desarma. */

const TECLA_MENU_ALT = 'Alt';
const COMANDO_MENU_ALT = 'casca_menu_alt';

/**
 * Diz se o keydown é um Alt isolado e limpo: tecla Alt, sem repetição de
 * segurar e sem Ctrl/Shift/Meta junto.
 * @param {unknown} evento o KeyboardEvent (ou falso equivalente)
 * @returns {boolean}
 * @example ehAltSemRepetir({key: 'Alt', repeat: false}) // true
 */
export function ehAltSemRepetir(evento) {
  if (!evento || typeof evento !== 'object') return false;
  const teclado = /** @type {{key?: unknown, repeat?: unknown, ctrlKey?: unknown, shiftKey?: unknown, metaKey?: unknown}} */ (evento);
  return teclado.key === TECLA_MENU_ALT
    && teclado.repeat !== true
    && teclado.ctrlKey !== true
    && teclado.shiftKey !== true
    && teclado.metaKey !== true;
}

/**
 * Liga os eventos do Alt (apertar/soltar) e o clique no conteúdo ao comando
 * do Rust. Sem `addEventListener` no alvo (teste Node, contexto mínimo), vira
 * stub nomeado como o resto do shim — nunca silêncio, nunca exceção no boot.
 * @param {{
 *   invocar: (comando: string, args: Record<string, unknown>) => Promise<any>,
 *   alvo: {addEventListener?: unknown} | null | undefined,
 *   modoBarra?: () => string,
 *   janelaLateral?: boolean,
 *   registrarReal?: (nome: string, detalhe: unknown) => void,
 *   registrarChamada?: (nome: string, detalhe: unknown) => void,
 * }} deps
 * @returns {boolean} true quando a escuta foi registrada
 * @example instalarMenuAlt({invocar: invoke, alvo: window, registrarReal});
 */
export function instalarMenuAlt(deps) {
  const alvo = deps.alvo;
  if (!alvo || typeof alvo.addEventListener !== 'function') {
    deps.registrarChamada?.('menuAlt', 'STUB sem addEventListener: Alt sem escuta até o boot no webview');
    return false;
  }
  /* No macOS o menu é global do app (topo da tela) e fica sempre visível:
     nada de escutar Alt/clique — o comportamento da 1.5.3 fica intacto. */
  const navegador = /** @type {{navigator?: {platform?: unknown}}} */ (alvo);
  const plataforma = navegador.navigator?.platform;
  if (typeof plataforma === 'string' && /mac/i.test(plataforma)) {
    return true;
  }
  /** Última visibilidade conhecida (retorno do Rust): evita mandar clique
   * quando a barra já está escondida; começa visível para o primeiro clique
   * sempre perguntar ao Rust. */
  let visivel = true;
  /** Alt foi apertado limpo e ainda não teve outra tecla nem soltou. */
  let altAbaixo = false;
  /**
   * @param {'keydown' | 'keyup' | 'click'} evento
   * @param {string} [tecla]
   */
  const enviar = (evento, tecla) => {
    /* Na barra própria o Alt já abre o menu do ≡ (`title-bar.mjs`): pedir
       também a barra do sistema abria os dois. */
    if (!deps.janelaLateral && deps.modoBarra?.() === 'overlay') return;
    const args = tecla === undefined ? {evento} : {evento, tecla};
    return deps.invocar(COMANDO_MENU_ALT, args)
      .then((resultado) => {
        visivel = resultado === true;
        deps.registrarReal?.('menuAlt', `${evento}${tecla === undefined ? '' : ` tecla=${tecla}`} visivel=${visivel}`);
      })
      .catch((erro) => deps.registrarChamada?.('menuAlt', `falha ao tratar o menu com Alt (${evento}): ${erro}`));
  };
  /** @param {{key?: unknown, repeat?: unknown, ctrlKey?: unknown, shiftKey?: unknown, metaKey?: unknown}} evento */
  const tratarKeydown = (evento) => {
    if (!evento || typeof evento !== 'object') return;
    if (evento.key !== TECLA_MENU_ALT) {
      if (!altAbaixo) return;
      altAbaixo = false;
      void enviar('keydown', String(evento.key || 'Outra'));
      return;
    }
    if (evento.repeat === true) return;
    const limpo = ehAltSemRepetir(evento);
    altAbaixo = limpo;
    /* Alt sujo (com Ctrl/Shift/Meta) manda o desarme mesmo sem Alt local em
       curso: o estado armado só existe no Rust e pode ter sobrevivido a uma
       troca de foco que o shim não viu. */
    void enviar('keydown', limpo ? TECLA_MENU_ALT : 'AltModificado');
  };
  /** @param {{key?: unknown}} evento */
  const tratarKeyup = (evento) => {
    if (!evento || typeof evento !== 'object' || evento.key !== TECLA_MENU_ALT) return;
    altAbaixo = false;
    void enviar('keyup', TECLA_MENU_ALT);
  };
  const tratarClique = () => {
    const armado = altAbaixo;
    altAbaixo = false;
    if (!visivel && !armado) return;
    void enviar('click');
  };
  const tratarBlur = () => {
    altAbaixo = false;
  };
  alvo.addEventListener('keydown', tratarKeydown, true);
  alvo.addEventListener('keyup', tratarKeyup, true);
  alvo.addEventListener('mousedown', tratarClique, true);
  alvo.addEventListener('blur', tratarBlur);
  return true;
}
