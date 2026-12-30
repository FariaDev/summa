// @ts-check
/* Relógio congelado da prova no renderer (relogio-prova-src): o preload do
   Rust publica `SUMMA_NATIVO_RELOGIO_PROVA` validado em
   `globalThis.__SUMMA_NATIVO_RELOGIO_PROVA_MS__` (só quando a env está
   presente e é um instante plausível). Com o global, `Date.now()` e
   `new Date()` dos módulos do renderer devolvem o instante congelado — o
   mesmo que a fiel 1.5.3 enxerga com `Date.now` trocado por CDP — e os
   caminhos citados (`course-conversations`, `chat/chat-conferir`,
   `chat-events`, `chat-turn`, `worklog/*`) ficam determinísticos. Sem o
   global (produção e testes sem prova), nada é alterado: a costura é inerte.
   O shim clássico (`casca.html`, gerado) sombreia o `Date` real no seu IIFE
   para que os waits/sondas dele sigam no relógio real. */
export const GLOBAL_RELOGIO_PROVA = '__SUMMA_NATIVO_RELOGIO_PROVA_MS__';

/** @param {unknown} valor @returns {number | null} */
export function instanteRelogioProva(valor = /** @type {any} */ (globalThis)[GLOBAL_RELOGIO_PROVA]) {
  return typeof valor === 'number' && Number.isSafeInteger(valor) && valor > 0 ? valor : null;
}

/**
 * Troca `alvo.Date` por um Proxy que congela `Date.now`, `new Date()` sem
 * argumento e `Date()` sem `new`; argumentos explícitos, `parse`, `UTC` e
 * `instanceof` seguem o Date real. Devolve a função que restaura o original.
 * @param {number} instanteMs @param {any} [alvo] @returns {() => void}
 */
export function congelarDataDoRenderizador(instanteMs, alvo = globalThis) {
  const DataReal = alvo.Date;
  const agoraCongelado = () => instanteMs;
  const DataCongelada = new Proxy(DataReal, {
    construct(Alvo, args, novoAlvo) {
      return Reflect.construct(Alvo, args.length === 0 ? [instanteMs] : args, novoAlvo);
    },
    apply() {
      return new DataReal(instanteMs).toString();
    },
    get(Alvo, prop) {
      if (prop === 'now') return agoraCongelado;
      return Reflect.get(Alvo, prop, Alvo);
    },
  });
  alvo.Date = DataCongelada;
  return () => { alvo.Date = DataReal; };
}

const instante = instanteRelogioProva();
if (instante !== null) congelarDataDoRenderizador(instante);
