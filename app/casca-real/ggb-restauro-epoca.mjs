// @ts-check
/* Restauro da construção do GeoGebra por época (porte de
   `desk/geogebra-host.cjs:70,82-111,493-496`): um restauro em voo por
   época numa fila (`restaurando`), a releitura do snapshot na hora de
   aplicar e o re-carimbo da época corrente na página quando a matéria ou a
   sessão Livre muda no meio. Sem DOM aqui: o iframe, a ponte e o snapshot
   entram por parâmetro. */
/**
 * Cria a máquina de época do restauro do quadro.
 * @param {{registrarReal: (metodo: string, detalhe?: unknown) => void,
 *   snapshotParaRestaurar: () => string,
 *   quadroPronto: () => boolean,
 *   ponteAtual: () => ReturnType<typeof import('./ggb-shim.mjs')['criarPonteQuadro']> | null}} deps
 */
export function criarRestauroPorEpoca(deps) {
  const {registrarReal, snapshotParaRestaurar, quadroPronto, ponteAtual} = deps;
  /* Época do restauro (`restoreEpoch`/`restoreInFlightEpoch`/`restoring`,
     `geogebra-host.cjs:70,84,92-109`): sobe no documento novo (`:134`) e em
     `resetRestored` (`:493`); o carimbo vive na página (`window.__ggbEpoch`) e
     a captura o lê (`:206`) para descartar leitura de outra época (`:218`). O
     restauro entra numa fila (`restaurando`): a época trocada no meio
     re-carimba a página e restauro de época morta não marca a nova. */
  let epoca = 0;
  let restaurandoEmVooNaEpoca = -1;
  let restaurando = Promise.resolve(false);
  let restaurado = false;

  /** @returns {number} a época corrente do restauro/captura */
  function epocaAtual() {
    return epoca;
  }

  /** O `restoreGgbConstruction` fiel (`geogebra-host.cjs:82-111`): um restauro por época, em fila; o snapshot é lido de novo na aplicação e a época re-carimbada se mudou. */
  function restaurarConstrucao() {
    if (!quadroPronto() || !ponteAtual()) return restaurando;
    if (restaurado || restaurandoEmVooNaEpoca === epoca) return restaurando;
    const alvo = snapshotParaRestaurar();
    if (!alvo) { restaurado = true; return restaurando; }
    const epocaDoRestauro = epoca;
    restaurandoEmVooNaEpoca = epocaDoRestauro;
    restaurando = restaurando.catch(() => false).then(async () => {
      const ponte = ponteAtual();
      if (epocaDoRestauro !== epoca || !ponte) return false;
      /* O snapshot é lido na hora de aplicar: a matéria pode ter mudado na fila (`geogebra-host.cjs:96-98`). */
      const b64 = snapshotParaRestaurar();
      if (!b64) return true;
      try {
        await ponte.chamar('restaurar', {b64, epoca: epocaDoRestauro}, 15000);
        registrarReal('ggbRestoreSnapshot', `desenho restaurado (${b64.length} caracteres)`);
        return true;
      } catch (erro) {
        registrarReal('ggbRestoreSnapshot', `falha ao restaurar: ${erro instanceof Error ? erro.message : String(erro)}`);
        return false;
      }
    }).then((ok) => {
      if (epocaDoRestauro !== epoca) {
        /* O restauro velho não pode deixar a página com a época morta (`geogebra-host.cjs:101-105`). */
        const ponte = ponteAtual();
        if (ponte) void ponte.chamar('epoca', {epoca}, 15000).catch(() => {});
        return false;
      }
      restaurandoEmVooNaEpoca = -1;
      if (ok) restaurado = true;
      return ok;
    });
    return restaurando;
  }

  /** O documento do applet (re)carregou: época nova e restauro pendente de novo (`geogebra-host.cjs:131-141`). */
  function reiniciarNoDocumento() {
    epoca += 1;
    restaurado = false;
  }

  /** O `resetRestored` fiel (`geogebra-host.cjs:493-496`): zera o restaurado, soma a época e re-carimba a página. @returns {number} a época nova */
  function reiniciarEpoca() {
    restaurado = false;
    epoca += 1;
    const ponte = ponteAtual();
    if (ponte) void ponte.chamar('epoca', {epoca}, 15000).catch(() => {});
    return epoca;
  }

  /** Diz se há restauro pendente ou em andamento na época corrente. */
  function pendente() {
    return restaurandoEmVooNaEpoca !== -1 || !restaurado;
  }

  /** Prepara o estado para reabrir o iframe após fechamento ocioso. */
  function reiniciarParaReabertura() {
    restaurado = false;
    restaurandoEmVooNaEpoca = -1;
  }

  return {epocaAtual, restaurarConstrucao, reiniciarNoDocumento, reiniciarEpoca, pendente, reiniciarParaReabertura};
}
