/* Casca da Mesa para o fast-check (#545). Só este arquivo importa a
   biblioteca: as propriedades falam `propriedade`/`propriedadeAsync`, com seed
   e número de execuções fixos por padrão, para o CI ser determinístico.
   `FC_SEED` reproduz uma falha e `FC_RUNS` aumenta a rodada local; quando a
   propriedade falha, a seed aparece na mensagem mesmo que o fast-check mude o
   formato do relatório. */
import fc from 'fast-check';

export {fc};

/* Fixos de propósito: rodada determinística no CI. Trocar a seed aqui é uma
   decisão de teste, não um ajuste para "passar". */
const SEED_PADRAO = 20261208;
const EXECUCOES_PADRAO = 60;

/** @param {string} name @param {number} fallback @returns {number} */
function inteiroDoAmbiente(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new Error(`${name} deveria ser inteiro positivo, veio ${JSON.stringify(raw)}`);
  }
  return value;
}

/** @param {{seed?: number, numRuns?: number}} [options] */
function opcoes(options = {}) {
  const explicito = options.numRuns ?? EXECUCOES_PADRAO;
  const doAmbiente = inteiroDoAmbiente('FC_RUNS', explicito);
  return {
    seed: options.seed ?? inteiroDoAmbiente('FC_SEED', SEED_PADRAO),
    /* FC_RUNS eleva também o numRuns explícito: a rodada local de exploração
       não pode pular as propriedades que já pedem mais execuções. */
    numRuns: Math.max(explicito, doAmbiente),
  };
}

/**
 * Roda uma propriedade e devolve a falha com nome e seed no começo.
 * @param {string} name
 * @param {import('fast-check').IProperty<any>} property
 * @param {{seed?: number, numRuns?: number}} [options]
 * @returns {Promise<void>}
 */
async function executar(name, property, options) {
  const {seed, numRuns} = opcoes(options);
  try {
    await fc.assert(property, {seed, numRuns});
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    const failure = new Error(`propriedade "${name}" falhou (seed ${seed}, ${numRuns} execuções; reproduza com FC_SEED=${seed})\n${detail}`);
    failure.cause = error;
    throw failure;
  }
}

/**
 * Propriedade síncrona: `verificar` devolve `true` ou lança.
 * @param {string} name
 * @param {import('fast-check').Arbitrary<any>} arbitrary
 * @param {(value: any) => boolean} verificar
 * @param {{seed?: number, numRuns?: number}} [options]
 * @returns {Promise<void>}
 * @example await propriedade('soma comuta', fc.tuple(fc.nat(), fc.nat()), ([a, b]) => a + b === b + a);
 */
export function propriedade(name, arbitrary, verificar, options) {
  return executar(name, fc.property(arbitrary, verificar), options);
}

/**
 * Propriedade assíncrona (hosts e promessas).
 * @param {string} name
 * @param {import('fast-check').Arbitrary<any>} arbitrary
 * @param {(value: any) => Promise<boolean>} verificar
 * @param {{seed?: number, numRuns?: number}} [options]
 * @returns {Promise<void>}
 * @example await propriedadeAsync('host responde', fc.string(), async (texto) => Boolean(texto));
 */
export function propriedadeAsync(name, arbitrary, verificar, options) {
  return executar(name, fc.asyncProperty(arbitrary, verificar), options);
}
