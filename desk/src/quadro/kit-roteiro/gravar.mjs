// @ts-check

/**
 * Executa um roteiro síncrono uma vez e mede os instantâneos resultantes.
 * @param {ReturnType<typeof import('./estruturas.mjs').estruturas>} criar
 * @param {(frames: any[]) => object} medir
 * @param {Record<string, string>} textos
 * @example gravador(estruturas, palco.medidas, textos)(peca, {alvo: '23'})
 */
export function gravador(criar, medir, textos) {
  const maxPassos = 400;
  const instante = 1704067200000;

  function executar(roteiro, k, entradas) {
    const DateReal = globalThis.Date, random = Math.random;
    let seed = 0x224;
    function DataFixa(...args) {
      if (!new.target) return new DateReal(instante).toString();
      return Reflect.construct(DateReal, args.length ? args : [instante], new.target);
    }
    Object.setPrototypeOf(DataFixa, DateReal);
    DataFixa.prototype = DateReal.prototype;
    DataFixa.now = () => instante;
    DataFixa.parse = DateReal.parse;
    DataFixa.UTC = DateReal.UTC;
    try {
      globalThis.Date = /** @type {DateConstructor} */ (/** @type {unknown} */ (DataFixa));
      Math.random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32);
      const resultado = roteiro(k, {...entradas});
      criar.exigir(typeof resultado?.then !== 'function', 'roteiro', resultado, textos.sincrono);
    } finally {
      Math.random = random;
      globalThis.Date = DateReal;
    }
  }

  return function gravar(def, entradas, {permitirLinhaFora = false} = {}) {
    const frames = [], marcos = new Map(), est = [];
    /** @type {ReturnType<typeof criar.pilha> | null} */
    let pilha = null;
    let excedeu = false;
    const guardar = estrutura => { est.push(estrutura); return estrutura.api; };
    const limitar = () => criar.exigir(!excedeu, 'k.linha', maxPassos + 1, `1..${maxPassos}`);
    const k = Object.freeze({
      vetor: (nome, valores) => guardar(criar.vetor(nome, valores)),
      arvore: nome => guardar(criar.arvore(nome)),
      pilha(nome) {
        criar.exigir(!pilha, 'k.pilha', nome, textos.umaPilha);
        pilha = criar.pilha(nome);
        return pilha.api;
      },
      marco(label) { marcos.set(frames.length, criar.texto(label, 'rótulo')); },
      linha(n, nota, vars = {}) {
        excedeu ||= frames.length >= maxPassos;
        limitar();
        if (!permitirLinhaFora) criar.exigir(Number.isInteger(n) && n > 0 && n <= def.codigo.length, 'linha', n, `1..${def.codigo.length}`);
        criar.exigir(typeof nota === 'string', 'nota', nota, textos.texto);
        frames.push({linha: n, nota, vars: structuredClone(criar.objeto(vars, 'vars')), est: est.map(s => s.snap()), pilha: pilha?.snap() ?? null});
      },
    });
    executar(def.roteiro, k, entradas);
    limitar();
    criar.exigir(frames.length > 0, 'k.linha', frames.length, `1..${maxPassos}`);
    if (!marcos.has(0)) marcos.set(0, def.titulo);
    const trechos = [...marcos].filter(([t]) => t < frames.length).sort(([a], [b]) => a - b).map(([t, label]) => ({t, label}));
    return {frames, marcos: trechos, ...medir(frames)};
  };
}
