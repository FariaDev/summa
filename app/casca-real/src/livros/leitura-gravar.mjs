// @ts-check
/* Guarda a posição e o zoom do livro. A pinça manda dezenas de passos por
   segundo, e só o último vai ao disco, quando o gesto para; fechar o livro ou o
   app grava na hora o que estava esperando. Uma falha avisa uma vez, até uma
   gravação dar certo, e nunca fecha o livro. */

/** O leitor aberto tem um gravador; o app, um ouvinte só para o fechamento.
 * @type {(() => Promise<void>)|null} */
let descarregarAberto = null, ligado = false;

/**
 * @param {{gravar: (leitura: any) => Promise<unknown>, falhou: () => void, espera?: number, desk?: any}} deps
 * @returns {{agora: (...leituras: any[]) => Promise<void>, depois: (leitura: any) => void, descarregar: () => Promise<void>, fechar: () => Promise<void>}}
 * @example const g = gravadorDeLeitura({gravar, falhou}); g.depois({pagina: 3, zoom: 1.4});
 */
export function gravadorDeLeitura({gravar, falhou, espera = 300, desk = globalThis.window?.desk}) {
  /** @type {any} */
  let pendente = null;
  /** @type {ReturnType<typeof setTimeout>|undefined} */
  let relogio;
  let avisou = false;
  /** @type {Set<Promise<void>>} */
  const noAr = new Set();

  /** @param {any[]} leituras */
  async function mandar(leituras) {
    try {
      /* Todas entram já na fila do livro, na ordem: a última é a que fica. */
      await Promise.all(leituras.map((leitura) => gravar(leitura)));
      avisou = false;
    } catch {
      if (!avisou) falhou();
      avisou = true;
    }
  }
  /** @param {...any} leituras */
  function agora(...leituras) {
    clearTimeout(relogio);
    pendente = null;
    const ida = mandar(leituras);
    noAr.add(ida);
    void ida.then(() => noAr.delete(ida));
    return ida;
  }
  /** @param {any} leitura */
  function depois(leitura) {
    pendente = leitura;
    clearTimeout(relogio);
    relogio = setTimeout(() => { if (pendente) void agora(pendente); }, espera);
  }
  async function descarregar() {
    if (pendente) void agora(pendente);
    await Promise.all(noAr);
  }
  function fechar() {
    if (descarregarAberto === descarregar) descarregarAberto = null;
    return descarregar();
  }

  descarregarAberto = descarregar;
  if (!ligado && typeof desk?.onSaveFlush === 'function') {
    ligado = true;
    desk.onSaveFlush(() => descarregarAberto?.());
  }
  return {agora, depois, descarregar, fechar};
}
