// @ts-check
/* Capturas e snapshot vivo do GeoGebra da casca (porte de
   `desk/geogebra-host.cjs:62-63,196-259`): o mapa `captures` por chave com
   `seq`/`settled`, o snapshot em memória (`snapshotVivo`) que guarda o
   desenho recusado ou acima do teto, a leitura da época da emissão e a
   suspensão de `withoutSnapshots`. Sem DOM aqui: o iframe, a ponte e a
   época entram por parâmetro. */
import {GGB_TETO_SNAPSHOT, snapshotValido} from './ggb-shim.mjs';

/** @typedef {{saved: boolean, reason?: string, size?: number}} ResultadoSnapshot */

/**
 * Cria o estado de capturas do quadro sobre os acessores da casca.
 * @param {{registrarReal: (metodo: string, detalhe?: unknown) => void,
 *   registrarLogFiel?: (area: string, level: string, mensagem: string, campos?: Record<string, unknown>) => void,
 *   alvoSnapshot: () => {chave: string, salvar: (b64: string) => Promise<boolean> | boolean},
 *   snapshotPersistido: () => string,
 *   epocaAtual: () => number,
 *   quadroPronto: () => boolean,
 *   ponteAtual: () => ReturnType<typeof import('./ggb-shim.mjs')['criarPonteQuadro']> | null}} deps
 */
export function criarCapturasGgb(deps) {
  const {registrarReal, alvoSnapshot, snapshotPersistido, epocaAtual, quadroPronto, ponteAtual} = deps;
  const registrarLogFiel = typeof deps.registrarLogFiel === 'function' ? deps.registrarLogFiel : () => {};
  let snapshotsSuspensos = false;
  /** @type {{chave: string, seq: number, dados: string} | null} desenho vivo que a persistência recusou ou o teto cortou */
  let snapshotVivo = null;
  /** @type {Map<string, {started: number, settled: number, pending: number}>} capturas por chave (o `captures` fiel, `geogebra-host.cjs:62-63`) */
  const capturas = new Map();

  /** @param {number} seq @returns {ResultadoSnapshot} captura velha descartada (`staleCapture` fiel) */
  function capturaVelha(seq) {
    registrarReal('ggbSnapshot', `captura ${seq} descartada: stale`);
    /* geogebra-host.cjs:191: descarte em debug vai ao log fiel com motivo e seq. */
    registrarLogFiel('ggb', 'debug', `captura ${seq} descartada: stale`, {reason: 'stale', seq});
    return {saved: false, reason: 'stale'};
  }

  /** A captura do host fiel (`geogebra-host.cjs:196-245`): alvo e época da emissão, `seq` no mapa por chave; só assenta a mais nova que leu a época da emissão.
   * @returns {Promise<ResultadoSnapshot>} */
  async function capturarSnapshot() {
    if (snapshotsSuspensos || !quadroPronto() || !ponteAtual()) return {saved: false, reason: 'unavailable'};
    const alvo = alvoSnapshot();
    const epocaNaEmissao = epocaAtual();
    const captura = capturas.get(alvo.chave) || {started: 0, settled: 0, pending: 0};
    capturas.set(alvo.chave, captura);
    const seq = ++captura.started;
    captura.pending += 1;
    const ponte = ponteAtual();
    try {
      /** @type {any} */
      let resposta = null;
      try { resposta = await ponte.chamar('base64', {epoca: epocaNaEmissao}, 15000); }
      catch (erro) {
        /* geogebra-host.cjs:241: a captura que lança vira debug fiel com o motivo. */
        registrarLogFiel('ggb', 'debug', `construção não capturada: ${erro && erro.message || erro}`, {reason: 'unavailable'});
        return {saved: false, reason: 'unavailable'};
      }
      if (capturas.get(alvo.chave) !== captura || seq <= captura.settled) return capturaVelha(seq);
      if (resposta && resposta.epoch !== epocaNaEmissao) return capturaVelha(seq);
      const dados = typeof resposta?.data === 'string' && resposta.data ? resposta.data : null;
      if (!dados) return {saved: false, reason: 'unavailable'};
      if (dados.length > GGB_TETO_SNAPSHOT) {
        captura.settled = seq;
        snapshotVivo = {chave: alvo.chave, seq, dados};
        registrarReal('ggbSnapshot', `grande demais (${dados.length} > ${GGB_TETO_SNAPSHOT} caracteres): fica só em memória`);
        /* geogebra-host.cjs:224: construção acima do teto vira warn fiel com campos. */
        registrarLogFiel('ggb', 'warn', `construção não salva: ${dados.length} caracteres passam do teto de ${GGB_TETO_SNAPSHOT}`, {
          reason: 'tooBig', size: dados.length, limit: GGB_TETO_SNAPSHOT,
        });
        return {saved: false, reason: 'tooBig', size: dados.length};
      }
      let gravou = false;
      try { gravou = await alvo.salvar(dados); } catch { gravou = false; }
      if (!gravou) {
        captura.settled = seq;
        snapshotVivo = {chave: alvo.chave, seq, dados};
        registrarReal('ggbSnapshot', `persistência recusada (${dados.length} caracteres): fica só em memória`);
        /* geogebra-host.cjs:231: destino recusou o snapshot vira warn fiel com campos. */
        registrarLogFiel('ggb', 'warn', `construção não salva: o destino recusou ${dados.length} caracteres`, {
          reason: 'saveRefused', size: dados.length,
        });
        return {saved: false, reason: 'saveRefused', size: dados.length};
      }
      captura.settled = seq;
      if (snapshotVivo && snapshotVivo.chave === alvo.chave && snapshotVivo.seq < seq) snapshotVivo = null;
      registrarReal('ggbSnapshot', `salvo (${dados.length} caracteres)`);
      return {saved: true, size: dados.length};
    } finally { if (--captura.pending === 0 && capturas.get(alvo.chave) === captura) capturas.delete(alvo.chave); }
  }

  /** O desenho a restaurar: o vivo guardado em memória para a mesma chave vale mais que o persistido (`snapshotToRestore` fiel, `geogebra-host.cjs:78-81`), inclusive o `tooBig` que só vive em memória (#689). */
  function snapshotParaRestaurar() {
    if (snapshotVivo && snapshotVivo.chave === alvoSnapshot().chave) return snapshotVivo.dados;
    return snapshotPersistido();
  }

  /** O `withoutSnapshots` fiel (`geogebra-host.cjs:253-259`): o restauro de backup roda com snapshots suspensos e capturas antigas não gravam depois. */
  async function withoutSnapshots(restaurar) {
    snapshotsSuspensos = true;
    capturas.clear();
    snapshotVivo = null;
    try { return await restaurar(); }
    finally { snapshotsSuspensos = false; }
  }

  /** Guarda a construção viva avisada pela página ao quase sair (`geogebra-host.cjs`). @param {string} b64 */
  function guardarAoQuaseSaindo(b64) {
    if (snapshotValido(b64)) snapshotVivo = {chave: alvoSnapshot().chave, seq: 0, dados: b64};
  }

  /** O `liveSnapshot=null` do `resetRestored`/`withoutSnapshots` fiel. */
  function limparSnapshotVivo() {
    snapshotVivo = null;
  }

  /** Diz se `withoutSnapshots` está ativo (restauro de backup em curso). */
  function suspenso() {
    return snapshotsSuspensos;
  }

  return {capturarSnapshot, snapshotParaRestaurar, withoutSnapshots, guardarAoQuaseSaindo, limparSnapshotVivo, suspenso};
}
