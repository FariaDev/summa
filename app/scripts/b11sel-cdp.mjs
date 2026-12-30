// @ts-check
/* CDP mínimo do roteiro b11sel: leitura de DOM e reserva de clique nomeada. */

export class Cdp {
  /** @param {string} wsUrl */
  constructor(wsUrl) {
    this.wsUrl = wsUrl; this.id = 0;
    /** @type {Map<number, {res: (v: any) => void, rej: (e: Error) => void}>} */ this.pendentes = new Map();
    this.socket = null;
  }

  async conectar() {
    this.socket = new WebSocket(this.wsUrl);
    await new Promise((resolve, reject) => {
      this.socket.onopen = resolve; this.socket.onerror = reject;
    });
    this.socket.onmessage = (evento) => {
      const msg = JSON.parse(String(evento.data));
      if (!msg.id || !this.pendentes.has(msg.id)) return;
      const pendente = this.pendentes.get(msg.id);
      this.pendentes.delete(msg.id);
      if (msg.error) pendente.rej(new Error(JSON.stringify(msg.error)));
      else pendente.res(msg.result);
    };
  }

  /** @param {string} metodo @param {any} params */
  async enviar(metodo, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pendentes.set(id, {res: resolve, rej: reject});
      this.socket.send(JSON.stringify({id, method: metodo, params}));
      setTimeout(() => {
        if (this.pendentes.delete(id)) reject(new Error(`CDP ${metodo} sem resposta`));
      }, 30000);
    });
  }

  /** @param {string} expressao */
  async avaliar(expressao) {
    const r = await this.enviar('Runtime.evaluate', {expression: expressao, returnByValue: true, awaitPromise: true});
    if (r?.exceptionDetails) throw new Error(r.exceptionDetails.text || 'exceção no CDP');
    return r?.result?.value;
  }

  fechar() { try { this.socket?.close(); } catch { /* já fechou */ } }
}

/** @param {number} portaCdp @param {(ms: number) => Promise<unknown>} esperar @param {number} timeoutMs */
export async function esperarAlvoCdp(portaCdp, esperar, timeoutMs = 90000) {
  const fim = Date.now() + timeoutMs;
  while (Date.now() < fim) {
    try {
      const resposta = await fetch(`http://127.0.0.1:${portaCdp}/json/list`);
      const alvos = await resposta.json();
      const pagina = alvos.find((a) => a.type === 'page' && a.webSocketDebuggerUrl);
      if (pagina) return pagina.webSocketDebuggerUrl;
    } catch { /* porta ainda não abriu */ }
    await esperar(800);
  }
  throw new Error('CDP da fiel isolada não abriu');
}
