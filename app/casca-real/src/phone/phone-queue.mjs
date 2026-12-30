// @ts-check

/* Fila das fotos do celular (#36) no renderer: uma de cada vez, na ordem em que
   chegaram. Antes, cada foto que chegava abria outro laço de entrega enquanto o
   anterior ainda desenhava a sua foto em pé; a PNG pequena passava na frente da
   JPEG girada e a bandeja ficava fora de ordem (achado no `phone-photo-ui`
   da #66). Aqui só um laço roda por vez. */

/**
 * @template T
 * @typedef {Record<string, any>} PhoneQueue
 * @property {(item: T) => Promise<void>} push guarda e entrega (se um laço já roda, ele leva o item e esta promessa resolve logo)
 * @property {() => Promise<void>} release retoma depois que `canRun` voltou a valer
 * @property {() => number} size quantas esperam
 */

/**
 * Cria a fila. `run` entrega um item (`false` = não entrou, volta ao começo da
 * fila); `canRun` diz se aquele item pode entrar agora (com a bandeja cheia, ou de
 * outra conversa, não: ele espera o `release` sem segurar os de trás); `changed` avisa que mudou o número dos que esperam.
 * @template T
 * @param {{run: (item: T) => Promise<boolean | void>, canRun?: (item: T) => boolean, changed?: () => void}} options
 * @returns {PhoneQueue<T>}
 * @example const queue=createPhoneQueue({run:attachPhoto,canRun:hasRoom});queue.push(photo);
 */
export function createPhoneQueue({run, canRun = () => true, changed = () => {}}) {
  /** @type {T[]} */
  const held = [];
  /* Liga e desliga no mesmo tique da checagem: um item que chega durante o
     `await` é visto pelo laço que já roda, sem janela para ficar parado. */
  let running = false;

  async function release() {
    if (running) return;
    running = true;
    try {
      for (let item; (item = held.find((one) => canRun(one))) !== undefined;) {
        if (await run(item) !== false) held.splice(held.indexOf(item), 1);
      }
    } finally { running = false; changed(); }
  }

  return {
    push(item) { held.push(item); return release(); },
    release,
    size: () => held.length,
  };
}
