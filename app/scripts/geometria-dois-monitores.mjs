// @ts-check
/* Módulo puro da prova Linux de dois monitores: espelha a decisão de
   `placeWindow`/`titleBarVisible` da Summa 1.5.3, lida só para consulta em
   `~/Developer/summa/desk/lib.cjs:50-77`. Não lança o app nem toca em disco:
   a expectativa da prova sai daqui e um teste Node fixa o cálculo. */

/** @typedef {{x: number, y: number, width: number, height: number}} Retangulo */
/** @typedef {{id: string, internal?: boolean, workArea?: Retangulo | null}} TelaPlaceWindow */
/** @typedef {{x?: number, y?: number, width: number, height: number}} ColocacaoPlaceWindow */
/** @typedef {{nome: string, primario: boolean, area: Retangulo}} MonitorXrandr */
/** @typedef {{nome: string, descricao: string, bounds: Retangulo}} CenarioDoisMonitores */

/** Layout RandR exigido da prova (posição não pode afrouxar). */
export const LAYOUT_ESPERADO_DOIS_MONITORES = '2 monitores RandR com primário 1920x1080 em (0,0) e segundo 1280x800 em (1920,0)';

/** Cenários da prova: bounds inteiros no 2º monitor e bounds fora de todos. @type {readonly CenarioDoisMonitores[]} */
export const CENARIOS_DOIS_MONITORES = Object.freeze([
  {nome: 'segunda', descricao: 'bounds inteiros no 2º monitor', bounds: {x: 2000, y: 80, width: 1100, height: 700}},
  {nome: 'fora', descricao: 'bounds fora de todos os monitores', bounds: {x: 5000, y: 5000, width: 1100, height: 700}},
]);

/**
 * Metade da faixa de título (32 px) visível na área útil — espelho de
 * `titleBarVisible` (`desk/lib.cjs:50-56`).
 * @param {Retangulo} bounds
 * @param {Retangulo} area
 * @returns {boolean}
 */
export function titleBarVisible(bounds, area) {
  const width = Math.max(0, bounds.width || 0);
  const height = Math.min(32, Math.max(0, bounds.height || 0));
  const visibleWidth = Math.max(0, Math.min(bounds.x + width, area.x + area.width) - Math.max(bounds.x, area.x));
  const visibleHeight = Math.max(0, Math.min(bounds.y + height, area.y + area.height) - Math.max(bounds.y, area.y));
  return width * height > 0 && visibleWidth * visibleHeight * 2 >= width * height;
}

/**
 * Regra da janela principal — espelho exato de `placeWindow`
 * (`desk/lib.cjs:64-77`): alvo externo primeiro (`internal === false`,
 * senão não primário, senão interno, primário, primeiro); sem workArea
 * devolve só tamanho; bounds com a faixa visível ficam intactos; senão
 * nasce 20 px dentro da área útil com o tamanho adaptado entre 900×650
 * e 1600×1020 (e a área menos 40 px).
 * @param {TelaPlaceWindow[] | null | undefined} displays
 * @param {string | null | undefined} primaryId
 * @param {Retangulo | null | undefined} savedBounds
 * @returns {ColocacaoPlaceWindow}
 */
export function placeWindow(displays, primaryId, savedBounds) {
  const list = displays || [];
  const external = list.find((d) => d.internal === false) || list.find((d) => d.id !== primaryId);
  const target = external
    || list.find((d) => d.internal === true)
    || list.find((d) => d.id === primaryId)
    || list[0];
  if (!target?.workArea) {
    return {
      width: Math.min(1600, savedBounds?.width || 1200),
      height: Math.min(1020, savedBounds?.height || 800),
    };
  }
  if (savedBounds && titleBarVisible(savedBounds, target.workArea)) return savedBounds;
  const wa = target.workArea;
  return {
    x: wa.x + 20,
    y: wa.y + 20,
    width: Math.max(900, Math.min(1600, savedBounds?.width || 1600, wa.width - 40)),
    height: Math.max(650, Math.min(1020, savedBounds?.height || 1020, wa.height - 40)),
  };
}

/**
 * Coordenada do formato do xrandr (`+1920`, `+-1920` quando negativa).
 * @param {string} sinal
 * @param {string} digitos
 * @returns {number}
 */
function coordenadaXrandr(sinal, digitos) {
  const negativo = sinal === '-' || digitos.startsWith('-');
  return negativo ? -Math.abs(Number(digitos)) : Number(digitos);
}

/**
 * Lê a saída de `xrandr --listmonitors` (formato
 * ` N: [+][*]nome W/mmWxH/mmH+X+Y [outputs]`), devolvendo nome, primário
 * e área física.
 * @param {string} texto
 * @returns {MonitorXrandr[]}
 */
export function interpretarListaXrandr(texto) {
  /** @type {MonitorXrandr[]} */
  const monitores = [];
  for (const linha of String(texto || '').split('\n')) {
    const cabeca = /^\s*(\d+):\s+(.*)$/.exec(linha);
    if (!cabeca) continue;
    const resto = cabeca[2];
    const geo = /(\d+)(?:\/\d+)?x(\d+)(?:\/\d+)?([+-])(-?\d+)([+-])(-?\d+)/.exec(resto);
    if (!geo) continue;
    const prefixo = resto.slice(0, geo.index).trim();
    const primeiro = prefixo.split(/\s+/)[0] ?? '';
    monitores.push({
      nome: primeiro.replace(/^[+*]+/, ''),
      primario: prefixo.includes('*'),
      area: {
        x: coordenadaXrandr(geo[3], geo[4]),
        y: coordenadaXrandr(geo[5], geo[6]),
        width: Number(geo[1]),
        height: Number(geo[2]),
      },
    });
  }
  return monitores;
}

/**
 * Valida o layout lido do Xvfb sem afrouxar: exatamente dois monitores,
 * primário 1920×1080 em (0,0) e segundo 1280×800 em (1920,0). Reprova
 * com recebido × esperado.
 * @param {MonitorXrandr[]} monitores
 * @param {string} bruto
 * @returns {MonitorXrandr[]}
 */
export function validarLayoutDoisMonitores(monitores, bruto) {
  const primario = monitores.find((m) => m.primario);
  const segundo = monitores.find((m) => !m.primario);
  const layoutOk = monitores.length === 2 && primario && segundo
    && primario.area.x === 0 && primario.area.y === 0
    && primario.area.width === 1920 && primario.area.height === 1080
    && segundo.area.x === 1920 && segundo.area.y === 0
    && segundo.area.width === 1280 && segundo.area.height === 800;
  if (!layoutOk) {
    throw new Error(`prova-dois-monitores-linux: xrandr --listmonitors recebido ${JSON.stringify(monitores)} (bruto ${JSON.stringify(bruto)}); esperado ${LAYOUT_ESPERADO_DOIS_MONITORES}.`);
  }
  return monitores;
}
