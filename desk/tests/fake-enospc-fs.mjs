// Fake nomeado de I/O para falha de disco (#falhas, cenário ENOSPC):
// simula o disco cheio no meio de uma gravação direta — o arquivo alvo fica
// truncado com escrita parcial e o erro sobe com code ENOSPC, como no disco
// real. Gravações por descritor (fd numérico, caminho do atomicWrite) e
// temporários passam pela escrita real: é o comportamento que separa a
// gravação direta (corrompe) da atômica (preserva o arquivo antigo).
import fs from 'node:fs';

/**
 * Devolve um `writeFileSync` falso que falha com ENOSPC só nos caminhos que
 * `shouldFail` apontar; nesses, deixa escrita parcial antes de lançar.
 * @param {typeof fs.writeFileSync} originalWriteFileSync a escrita real
 * @param {(target: string) => boolean} shouldFail caminhos que sofrem a falha
 * @returns {typeof fs.writeFileSync}
 * @example const fake = fakeEnospcWriteFileSync(fs.writeFileSync, (p) => p === file);
 * t.mock.method(fs, 'writeFileSync', fake);
 */
export function fakeEnospcWriteFileSync(originalWriteFileSync, shouldFail) {
  return function enospcWriteFileSync(target, data, options) {
    if (typeof target === 'string' && shouldFail(target)) {
      originalWriteFileSync(target, 'PARCIAL');
      const error = new Error(`ENOSPC: no space left on device, write '${target}'`);
      error.code = 'ENOSPC';
      throw error;
    }
    return originalWriteFileSync(target, data, options);
  };
}

/**
 * `fsyncSync` falso de disco cheio: a descarga no disco falha com ENOSPC.
 * @returns {never}
 * @example t.mock.method(fs, 'fsyncSync', fakeEnospcFsyncSync);
 */
export function fakeEnospcFsyncSync() {
  const error = new Error('ENOSPC: no space left on device, fsync');
  error.code = 'ENOSPC';
  throw error;
}
