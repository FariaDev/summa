// @ts-check
/* Atalhos de teclado (B.6): o transdutor de remap e o gravador de combos do
   preload fiel (`desk/preload.cjs`, a parte de teclas) morando no shim da
   casca Tauri. O renderer copiado escuta os combos PADRÃO (os handlers de
   `main.mjs`/`keys.mjs`); quando a pessoa remapeia em Configurações ›
   Atalhos, o combo novo re-dispara o padrão e o padrão, sozinho, é
   engolido — exatamente como o preload fazia. O menu nativo (barras e
   aceleradores do macOS) continua dono do boot/casca final: aqui entram só
   o remap e a captura do editor, prováveis por teclado de verdade.
   O registro nomeado continua em `registrarReal`/`registrarChamada`. */

/**
 * @typedef {{key: string, code: string, metaKey: boolean, ctrlKey: boolean, altKey: boolean, shiftKey: boolean}} InitTecla
 * @typedef {{id: string, current: InitTecla, defaults: InitTecla[], loose: boolean}} EntradaTecla
 * @typedef {{
 *   registrarReal: (metodo: string, detalhe?: unknown) => void,
 *   registrarChamada: (metodo: string, detalhe?: unknown) => void,
 *   textoErroMapa?: () => string,
 *   textoErroAtalho?: () => string,
 * }} DepsAtalhos
 */

/**
 * Normaliza um `init` vindo do renderer (espelho do `normalizeInit` fiel):
 * texto cortado, modificadores só booleanos e, sem tecla ou sem modificador
 * de sistema, não vale.
 * @param {unknown} bruto
 * @returns {InitTecla | null}
 */
export function normalizarInitTecla(bruto) {
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return null;
  const registro = /** @type {Record<string, unknown>} */ (bruto);
  const init = {
    key: typeof registro.key === 'string' ? registro.key.slice(0, 24) : '',
    code: typeof registro.code === 'string' ? registro.code.slice(0, 24) : '',
    metaKey: registro.metaKey === true,
    ctrlKey: registro.ctrlKey === true,
    altKey: registro.altKey === true,
    shiftKey: registro.shiftKey === true,
  };
  if (!init.key && !init.code) return null;
  if (!init.metaKey && !init.ctrlKey && !init.altKey) return null;
  return init;
}

/**
 * Normaliza uma entrada do mapa (`normalizeEntry` fiel): id no formato do
 * catálogo, `current` válido e ao menos um padrão válido.
 * @param {unknown} bruto
 * @returns {EntradaTecla | null}
 */
export function normalizarEntradaTecla(bruto) {
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return null;
  const registro = /** @type {Record<string, unknown>} */ (bruto);
  const id = typeof registro.id === 'string' ? registro.id : '';
  if (!/^[a-z][a-z0-9-]{0,23}$/.test(id)) return null;
  const current = normalizarInitTecla(registro.current);
  if (!current) return null;
  const defaults = (Array.isArray(registro.defaults) ? registro.defaults : [])
    .slice(0, 4)
    .map(normalizarInitTecla)
    .filter(Boolean);
  if (!defaults.length) return null;
  return {id, current, defaults, loose: registro.loose === true};
}

/**
 * O `init` de um evento de teclado (o `comboOf` fiel).
 * @param {KeyboardEvent} evento
 * @returns {InitTecla}
 */
export function initDoEvento(evento) {
  return {
    key: String(evento.key || ''),
    code: String(evento.code || ''),
    metaKey: !!evento.metaKey,
    ctrlKey: !!evento.ctrlKey,
    altKey: !!evento.altKey,
    shiftKey: !!evento.shiftKey,
  };
}

/**
 * Dois `init` são o mesmo combo (o `sameInit` fiel): modificadores iguais
 * (Shift ignorado nas ações loose) e tecla física ou nome iguais.
 * @param {InitTecla} esquerdo
 * @param {InitTecla} direito
 * @param {boolean} loose
 * @returns {boolean}
 */
export function mesmoInitTecla(esquerdo, direito, loose) {
  if (!esquerdo || !direito) return false;
  if (!loose && esquerdo.shiftKey !== direito.shiftKey) return false;
  if (esquerdo.metaKey !== direito.metaKey || esquerdo.ctrlKey !== direito.ctrlKey || esquerdo.altKey !== direito.altKey) return false;
  const porCodigo = !!esquerdo.code && !!direito.code && esquerdo.code === direito.code;
  const porNome = !!esquerdo.key && !!direito.key && esquerdo.key.toLowerCase() === direito.key.toLowerCase();
  return porCodigo || porNome;
}

/**
 * Decide o que um combo faz (o `matchKey` fiel): remapeado dispara o
 * padrão; padrão de ação remapeada é engolido; o resto passa.
 * @param {InitTecla} combo
 * @param {EntradaTecla[]} entradas
 * @param {boolean} capturando
 * @returns {{replay: InitTecla | null} | null}
 */
export function decidirTecla(combo, entradas, capturando) {
  if (capturando) return null;
  for (const entrada of entradas) {
    if (!mesmoInitTecla(combo, entrada.current, entrada.loose)) continue;
    if (entrada.defaults.some((padrao) => mesmoInitTecla(padrao, entrada.current, entrada.loose))) return null;
    return {replay: entrada.defaults[0]};
  }
  for (const entrada of entradas) {
    if (entrada.defaults.some((padrao) => mesmoInitTecla(padrao, entrada.current, entrada.loose))) continue;
    if (entrada.defaults.some((padrao) => mesmoInitTecla(combo, padrao, entrada.loose))) return {replay: null};
  }
  return null;
}

/* Os ids remapeáveis do menu (o `MENU_ACCEL` fiel): só eles passam pelo
   corte de comprimento do preload (P2-9); o resto é ignorado na validação
   e filtrado no host, como antes. */
const IDS_MENU_ATALHO = new Set(['palette', 'fullscreen', 'stop', 'tutor', 'check', 'checkGeogebra', 'conferir']);

/**
 * A intenção de zoom de janela de um `keydown` (P2-3): o `zoomIntent`
 * fiel do leitor (`pdf-zoom.mjs`) estendido ao reset — Mod+=/+ aumenta,
 * Mod+- diminui, Mod+0 reseta; Alt ou sem Mod não é zoom. Quem chama
 * (o shim-boot) só aplica quando o renderer não consumiu a tecla (sem
 * painel de PDF selecionado), que é quando na fiel o Chromium zoava a
 * janela inteira.
 * @param {{key?: unknown, metaKey?: unknown, ctrlKey?: unknown, altKey?: unknown}} evento
 * @returns {'aumentar' | 'diminuir' | 'resetar' | null}
 */
export function intencaoZoomJanela(evento) {
  if (!evento || evento.altKey) return null;
  if (!evento.metaKey && !evento.ctrlKey) return null;
  const tecla = String(evento.key ?? '');
  if (tecla === '=' || tecla === '+') return 'aumentar';
  if (tecla === '-') return 'diminuir';
  if (tecla === '0') return 'resetar';
  return null;
}

/**
 * No WebKitGTK, a busca vazia ainda impede Esc de cancelar o modal.
 * `requestClose` preserva o veto de `cancel` em Configurações; antes do
 * WebKitGTK 2.48 ele não existe, e o mesmo pedido sai à mão.
 * @param {KeyboardEvent} evento
 */
function cancelarModalDaBusca(evento) {
  if (evento.key !== 'Escape' || evento.defaultPrevented || evento.isComposing) return;
  const campo = /** @type {HTMLInputElement | null} */ (evento.target);
  if (!campo?.matches?.('input[type="search"]') || campo.value !== '') return;
  const dialogo = /** @type {HTMLDialogElement | null} */ (campo.closest('dialog:modal'));
  if (!dialogo) return;
  evento.preventDefault();
  if (typeof dialogo.requestClose === 'function') dialogo.requestClose();
  else if (dialogo.dispatchEvent(new Event('cancel', {cancelable: true}))) dialogo.close();
}

/** @param {KeyboardEvent} evento */
function normalizarTabInverso(evento) {
  if (evento.key !== 'Unidentified' || evento.code !== 'Tab' ||
      !evento.ctrlKey || !evento.shiftKey || evento.altKey || evento.metaKey ||
      evento.defaultPrevented || evento.isComposing) return;
  Object.defineProperty(evento, 'key', {value: 'Tab'});
}

/**
 * Cria os três métodos do mapa de atalhos mais a instalação dos ouvintes da
 * janela (uma vez por boot; sem `window`, vira só o estado, para os testes
 * Node puros).
 * @param {DepsAtalhos} deps
 */
export function criarMetodosAtalhos(deps) {
  /** @type {EntradaTecla[]} */
  let entradas = [];
  /** @type {Record<string, string | null>} */
  let menu = {};
  let capturando = false;
  let repetindo = false;
  /** @type {Set<(init: InitTecla) => void>} */
  const ouvintesCaptura = new Set();
  /* Erros dos tetos do preload fiel (P2-9), nos textos do catálogo: o
     shim-boot injeta-os no idioma corrente; o padrão é o PT. */
  const textoErroMapa = typeof deps.textoErroMapa === 'function'
    ? deps.textoErroMapa
    : () => 'O mapa de atalhos excede o limite de 40 entradas.';
  const textoErroAtalho = typeof deps.textoErroAtalho === 'function'
    ? deps.textoErroAtalho
    : () => 'Um atalho excede o limite de 40 caracteres.';

  /**
   * Re-dispara um `init` ao elemento focado (o `dispatchKey` fiel): os
   * handlers que ignoram atalhos dentro de diálogos continuam valendo.
   * @param {InitTecla} init
   * @param {unknown} alvo
   */
  function redisparar(init, alvo) {
    if (!init || repetindo) return;
    repetindo = true;
    try {
      const evento = new KeyboardEvent('keydown', {
        key: init.key,
        code: init.code,
        metaKey: init.metaKey,
        ctrlKey: init.ctrlKey,
        altKey: init.altKey,
        shiftKey: init.shiftKey,
        bubbles: true,
        cancelable: true,
      });
      const ativo = typeof document !== 'undefined' ? document.activeElement : null;
      const no = alvo && typeof (/** @type {any} */ (alvo).dispatchEvent) === 'function'
        ? /** @type {EventTarget} */ (alvo)
        : ativo && ativo !== document.body && typeof ativo.dispatchEvent === 'function'
          ? ativo
          : window;
      no.dispatchEvent(evento);
    } catch { /* o re-disparo nunca derruba a página */ }
    repetindo = false;
  }

  /** O ouvinte da janela (capture): gravador, depois o transdutor. @param {KeyboardEvent} evento */
  function aoTecla(evento) {
    if (repetindo) return;
    if (capturando) {
      if (evento.key !== 'Tab') evento.preventDefault();
      evento.stopImmediatePropagation();
      const init = initDoEvento(evento);
      for (const fn of [...ouvintesCaptura]) {
        try { fn(init); } catch { /* ouvinte do editor não derruba a página */ }
      }
      return;
    }
    if (evento.isComposing) return;
    const hit = decidirTecla(initDoEvento(evento), entradas, false);
    if (!hit) return;
    evento.preventDefault();
    evento.stopImmediatePropagation();
    if (hit.replay && !evento.repeat) {
      deps.registrarReal('atalhoRemap', `${hit.replay.key}/${hit.replay.code}`);
      redisparar(hit.replay, evento.target);
    } else {
      deps.registrarReal('atalhoEngolido', `${evento.key}/${evento.code}`);
    }
  }

  const temJanela = typeof window !== 'undefined' && typeof window.addEventListener === 'function';
  if (temJanela) {
    const linux = /^Linux\b/.test(window.navigator?.platform ?? '');
    if (linux) window.addEventListener('keydown', normalizarTabInverso, true);
    window.addEventListener('keydown', aoTecla, true);
    if (linux) window.addEventListener('keydown', cancelarModalDaBusca);
  }

  return {
    /** O mapa do renderer (`apply()` de `keys.mjs`): menu guardado para o
     *  boot final e entradas do transdutor já normalizadas. */
    // B.9: cada setKeymap (boot do renderer e save no editor de atalhos)
    // alimenta o menu nativo com os accelerators remapeados.
    setKeymap: async (/** @type {any} */ mapa) => {
      const brutoMenu = mapa && typeof mapa === 'object' && mapa.menu && typeof mapa.menu === 'object' ? mapa.menu : {};
      const brutoKeys = mapa && typeof mapa === 'object' && Array.isArray(mapa.keys) ? mapa.keys : [];
      /* Tetos do preload fiel (P2-9): acima de 40 entradas (menu ou keys),
         id válido longo ou accelerator longo, o `setKeymap` lança o erro
         do catálogo e nada se instala — valida tudo antes de tocar o
         estado (antes, o mapa cru entrava sem teto nem erro). */
      if (Object.keys(brutoMenu).length > 40 || brutoKeys.length > 40) {
        throw new Error(textoErroMapa());
      }
      for (const [id, valor] of Object.entries(brutoMenu)) {
        if (!IDS_MENU_ATALHO.has(id)) continue;
        if (id.length > 40) throw new Error(textoErroMapa());
        if (typeof valor === 'string' && valor.length > 40) throw new Error(textoErroAtalho());
      }
      for (const entrada of brutoKeys) {
        const normalizada = normalizarEntradaTecla(entrada);
        if (normalizada && normalizada.id.length > 40) throw new Error(textoErroMapa());
      }
      if (typeof deps.aoMudarMenu === 'function') deps.aoMudarMenu(mapa?.menu ?? null);
      menu = {...brutoMenu};
      entradas = brutoKeys.map(normalizarEntradaTecla).filter(Boolean);
      deps.registrarReal('setKeymap', `${entradas.length} entradas, ${Object.keys(menu).length} de menu`);
      return undefined;
    },
    /** Liga/desliga o gravador do editor de atalhos (a página fica surda). */
    setKeyCapture: async (/** @type {any} */ ativo) => {
      capturando = ativo === true;
      deps.registrarReal('setKeyCapture', capturando ? 'ligado' : 'desligado');
      return undefined;
    },
    /** Regista quem recebe cada tecla durante a gravação (o editor). */
    onCaptureKey: (/** @type {(init: InitTecla) => void} */ fn) => {
      deps.registrarReal('onCaptureKey', 'ouvindo (dispara na gravação)');
      if (typeof fn === 'function') ouvintesCaptura.add(fn);
      return () => { ouvintesCaptura.delete(fn); };
    },
    /* Só para os testes: o mapa já normalizado e o estado de captura. */
    __atalhosParaTeste: () => ({entradas: entradas.map((e) => e.id), menu: {...menu}, capturando}),
  };
}
