// @ts-check
/* Marcas de tempo da partida e dos PDFs (#teto-tempo): o próprio app diz
   quando cada etapa acontece, e o teste `tempo-medicao.mjs` compara a
   mediana na CI com o teto. Registrar marca é barato e não muda
   comportamento: sem `SUMMA_TEMPO=1` no main, nada vai para o console. */

/** @type {{name: string, epochMs: number, relMs: number, detail?: string}[]} */
const records = [];

/** @returns {boolean} o main pediu o log linha a linha (`--summa-tempo=1`) */
export function tempoLogEnabled() {
  return typeof window !== 'undefined' && window.desk?.tempoEnabled === true;
}

/**
 * Marca um instante na linha do tempo do renderer (e, com o log ligado, uma
 * linha JSON no console que o harness de medição recolhe).
 * @param {string} name nome estável da etapa (ex.: `summa:interactive`)
 * @param {string} [detail] fato curto junto (ex.: o painel ou a matéria)
 * @returns {void}
 * @example tempoMark('summa:interactive');
 */
export function tempoMark(name, detail) {
  const record = {name, epochMs: Date.now(), relMs: performance.now()};
  if (typeof detail === 'string' && detail) record.detail = detail;
  records.push(record);
  try {
    performance.mark(name);
  } catch {
    /* nome repetido ou ambiente sem timeline: a lista `records` continua valendo */
  }
  if (tempoLogEnabled()) console.info(JSON.stringify({summaTempo: record}));
}

/**
 * Mede entre duas marcas já registradas (a segunda pode ser uma marca nova).
 * @param {string} name nome da medida (ex.: `summa:partida`)
 * @param {string} fromName marca de saída
 * @param {string} toName marca de chegada
 * @returns {number|null} duração em ms, ou `null` sem as duas marcas
 * @example tempoMeasure('summa:pdf-abrir', 'summa:pdf-request', 'summa:pdf-page-rendered');
 */
export function tempoMeasure(name, fromName, toName) {
  try {
    performance.measure(name, fromName, toName);
    const entries = performance.getEntriesByType('measure').filter(entry => entry.name === name);
    const last = entries[entries.length - 1];
    return last ? last.duration : null;
  } catch {
    const from = [...records].reverse().find(record => record.name === fromName);
    const to = [...records].reverse().find(record => record.name === toName);
    return from && to ? to.epochMs - from.epochMs : null;
  }
}

/**
 * Cópia serializável das marcas registradas nesta sessão do renderer.
 * @returns {{name: string, epochMs: number, relMs: number, detail?: string}[]}
 * @example summaTempoSnapshot().map(m => m.name)
 */
export function summaTempoSnapshot() {
  return records.map(record => ({...record}));
}

tempoMark('summa:renderer-boot');
