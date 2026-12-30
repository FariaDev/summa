// @ts-check
/* Cache em disco do applet do GeoGebra por matéria (`<casca>/ggb/<id>.b64`),
   porte de `desk/ggb-cache.cjs` da 1.5.3 sobre os comandos Rust confinados
   `casca_ggb_cache_ler/gravar/apagar`: `written` lembra o último valor
   gravado para não regravar o mesmo base64 a cada persistência; `clear()`
   limpa só a memória e o disco continua legível por `read(id)`.
   Aceita todo id não vazio que a 1.5.3 aceita (`desk/ggb-cache.cjs:22,29`:
   espaços, acentos, `.`, `..` e `:` no nome do arquivo — no Windows `a:b`
   vira ADS `b.b64` do arquivo `a` dentro de `<casca>/ggb`, grava e relê como
   a fiel). Só recusa NUL e `..` que sairia de `<casca>/ggb` ao normalizar o
   caminho com os separadores do SO (endurecimento invisível: a 1.5.3
   deixaria escapar). A mesma regra está em `src-tauri/src/ggb_cache.rs`. */
const FORMATO_ID_CACHE_GGB = 'id texto não vazio, sem NUL e sem ".." que saia de <casca>/ggb';

/** `true` no Windows, onde `\` também separa caminho (na 1.5.3 vira subpasta). */
function ehWindowsCacheGgb() {
  if (typeof process !== 'undefined' && process && typeof process.platform === 'string') {
    return process.platform === 'win32';
  }
  const navegador = typeof navigator !== 'undefined' ? navigator : null;
  return /win/i.test(`${navegador?.platform || ''} ${navegador?.userAgent || ''}`);
}

/**
 * Valida o id pela mesma regra do Rust: não vazio, sem NUL e sem `..` que
 * saia de `<casca>/ggb` ao normalizar `${id}.b64` com os separadores do SO
 * (como o `path.join(dir, `${id}.b64`)` da 1.5.3, mas confinado à pasta).
 * @param {unknown} id
 * @returns {boolean}
 */
function idCacheGgbValido(id) {
  if (typeof id !== 'string' || !id || id.includes('\0')) return false;
  const windows = ehWindowsCacheGgb();
  const separadores = windows ? /[\\/]/ : /\//;
  /** @type {string[]} */
  const pilha = [];
  for (const segmento of `${id}.b64`.split(separadores)) {
    if (!segmento) continue;
    if (windows) {
      if (segmento === '.') continue;
      if (segmento === '..') {
        if (!pilha.length) return false;
        pilha.pop();
        continue;
      }
      /* No Windows o SO apara espaços/pontos finais do componente; não
         transformar ".." em vazio (era a fuga que o CI windows pegou).
         `:` num componente depois de `<casca>/ggb` é ADS do NTFS (ou nome
         inválido), nunca troca de unidade: fica dentro da pasta como na
         1.5.3. */
      const nome = segmento.replace(/[ .]+$/, '');
      if (!nome || nome === '.' || nome === '..') return false;
      pilha.push(nome);
      continue;
    }
    if (segmento === '.') continue;
    if (segmento === '..') {
      if (!pilha.length) return false;
      pilha.pop();
      continue;
    }
    pilha.push(segmento);
  }
  return true;
}

/**
 * Cria o cache do applet sobre o transporte `invoke` do Rust.
 * @param {{invoke: (comando: string, args?: Record<string, unknown>) => Promise<unknown>,
 *   log?: (linha: string) => void, logFiel?: (linha: string) => void}} deps
 * @returns {{persist: (id: string, value: string) => Promise<void>,
 *   read: (id: string) => Promise<string>,
 *   remember: (id: string, value: string) => void,
 *   clear: () => void}}
 */
export function criarCacheGgb({invoke, log = () => {}, logFiel = () => {}}) {
  /** @type {Map<string, string>} */
  const written = new Map();
  /** @type {Map<string, Promise<void>>} */
  const filas = new Map();
  /** @param {string} id @param {() => Promise<void>} acao @returns {Promise<void>} */
  function naVez(id, acao) {
    const vez = (filas.get(id) || Promise.resolve()).then(acao);
    const guardada = vez.catch(() => {});
    filas.set(id, guardada);
    guardada.then(() => { if (filas.get(id) === guardada) filas.delete(id); });
    return vez;
  }
  /** @param {string} id @param {string} value @returns {Promise<void>} */
  function persist(id, value) {
    if (!id) return Promise.resolve();
    return naVez(id, async () => {
      if (!value) {
        if (written.has(id)) {
          if (idCacheGgbValido(id)) {
            try { await invoke('casca_ggb_cache_apagar', {id}); } catch { /* disco: ficar para trás é inofensivo */ }
          }
          written.delete(id);
        }
        return;
      }
      if (!idCacheGgbValido(id)) {
        log(`cache do applet não gravado: recebido id ${JSON.stringify(id)}; esperado ${FORMATO_ID_CACHE_GGB}.`);
        return;
      }
      if (written.get(id) === value) return;
      try {
        await invoke('casca_ggb_cache_gravar', {id, valor: value});
        written.set(id, value);
      } catch (error) {
        const linha = `cache do applet não gravado: ${error instanceof Error ? error.message : String(error)}`;
        log(linha);
        /* ggb-cache.cjs:26 (geogebra-host.cjs:294): a gravação que falha vai ao log fiel. */
        logFiel(linha);
      }
    });
  }
  /** @param {string} id @returns {Promise<string>} */
  async function read(id) {
    if (!id || !idCacheGgbValido(id)) return '';
    try {
      const text = await invoke('casca_ggb_cache_ler', {id});
      return typeof text === 'string' ? text : '';
    } catch {
      return '';
    }
  }
  return {
    persist,
    read,
    /* Vazio lembrado é "nada carregado", não um desenho apagado pela pessoa:
       marcá-lo como gravado fazia o save seguinte remover o arquivo. */
    remember: (id, value) => { if (value) written.set(id, value); else written.delete(id); },
    clear: () => { written.clear(); },
  };
}
