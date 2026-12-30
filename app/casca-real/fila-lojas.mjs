// @ts-check
/**
 * Ler, mudar e gravar um arquivo, uma ação por vez. Na 1.5.3 isso é síncrono;
 * aqui há esperas no meio, e de duas ações juntas a segunda apagava a primeira.
 * A ação não pode pedir a vez da própria loja: esperaria por si mesma.
 * @returns {<T>(loja: string, acao: () => Promise<T>) => Promise<T>}
 * @example
 * const naVez = criarFilaDeLojas();
 * naVez('bookmarks.json', async () => gravar(mudar(await ler())));
 */
export function criarFilaDeLojas() {
  /** @type {Map<string, Promise<unknown>>} */
  const filas = new Map();
  return (loja, acao) => {
    const vez = (filas.get(loja) || Promise.resolve()).then(acao);
    filas.set(loja, vez.catch(() => {}));
    return vez;
  };
}
