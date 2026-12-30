// @ts-check
/* Espelho puro de `desk/src/agents/turn-marks.mts` (campos, ordem e tetos). */

const MARCAS_TURNO_MAX_MARCAS = 200, MARCAS_TURNO_MAX_CHAVE = 200, MARCAS_TURNO_MAX_TEXTO = 400;
const MARCAS_TURNO_ESTADOS = ['pending', 'fallback', 'pick'];
const marcasTurnoObjeto = (/** @type {unknown} */ valor) => !!valor && typeof valor === 'object' && !Array.isArray(valor);

export function normalizarMarcasTurno(/** @type {unknown} */ valor) {
  const saida = [];
  for (const bruta of Array.isArray(valor) ? valor : []) {
    if (!marcasTurnoObjeto(bruta)) continue;
    const {turnKey: rawKey, text: rawText, state: rawState, at: rawAt} = /** @type {any} */ (bruta);
    const turnKey = typeof rawKey === 'string' ? rawKey.trim() : '';
    const text = typeof rawText === 'string' ? rawText.trim() : '';
    const at = Number(rawAt);
    if (!turnKey || turnKey.length > MARCAS_TURNO_MAX_CHAVE || !text || text.length > MARCAS_TURNO_MAX_TEXTO) continue;
    if (!Number.isFinite(at) || at <= 0) continue;
    const state = MARCAS_TURNO_ESTADOS.includes(String(rawState)) ? rawState : 'pending';
    const limpa = {turnKey, text, state, at};
    const indice = saida.findIndex((item) => item.turnKey === turnKey);
    if (indice >= 0) saida[indice] = limpa;
    else if (saida.length < MARCAS_TURNO_MAX_MARCAS) saida.push(limpa);
  }
  return saida;
}

export function atualizarMarcaTurno(/** @type {unknown} */ atual, /** @type {any} */ marca) {
  const lista = normalizarMarcasTurno(atual);
  const anterior = lista.find((item) => item.turnKey === marca?.turnKey);
  return normalizarMarcasTurno([...lista, anterior && anterior.at > 0 ? {...marca, at: anterior.at} : marca]);
}

export function podarMarcasTurno(/** @type {unknown} */ marcas, /** @type {unknown} */ mensagens) {
  const limpas = normalizarMarcasTurno(marcas);
  const usuarios = (Array.isArray(mensagens) ? mensagens : []).filter((mensagem) => mensagem?.role === 'user');
  if (!usuarios.length) return limpas;
  const chaves = new Set();
  for (const usuario of usuarios) for (const chave of [usuario.uuid, usuario.serverId]) if (typeof chave === 'string' && chave) chaves.add(chave);
  return chaves.size ? limpas.filter((marca) => chaves.has(marca.turnKey)) : limpas;
}

export function injetarMarcasTurno(/** @type {unknown} */ mensagens, /** @type {unknown} */ marcas) {
  const porChave = new Map(normalizarMarcasTurno(marcas).map((marca) => [marca.turnKey, marca]));
  const saida = [];
  for (const mensagem of Array.isArray(mensagens) ? mensagens : []) {
    saida.push(mensagem);
    const chaves = mensagem?.role === 'user' ? [mensagem.uuid, mensagem.serverId].filter((chave) => typeof chave === 'string' && chave) : [];
    const encontrada = chaves.map((chave) => porChave.get(chave)).find(Boolean);
    if (!encontrada) continue;
    saida.push({role: 'assistant', content: [], timestamp: encontrada.at, turnMark: {...encontrada}});
    for (const chave of chaves) porChave.delete(chave);
  }
  return saida;
}
