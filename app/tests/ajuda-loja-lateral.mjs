// @ts-check
/* Ajuda de teste para os comandos `casca_lateral_*` sobre um Map em memória
   (chaves novas `sidechats/<nome>` e antiga `chaveAntiga`), espelhando o
   contrato do Rust `lateral.rs` sem tocar o disco. */

/**
 * @param {string} comando
 * @param {Record<string, any>} [args]
 * @param {{mapa: Map<string, string>, chaveAntiga?: string, base?: string}} opcoes
 * @returns {any}
 */
export function tratarComandoLateral(comando, args = {}, opcoes) {
  const {mapa, chaveAntiga = 'sidechats.json', base = '/tmp/casca'} = opcoes;
  if (comando === 'casca_lateral_listar') {
    return [...mapa.keys()]
      .filter((chave) => chave.startsWith('sidechats/') && !chave.slice('sidechats/'.length).includes('/'))
      .map((chave) => chave.slice('sidechats/'.length))
      .sort();
  }
  if (comando === 'casca_lateral_ler') return mapa.get(`sidechats/${String(args.nome || '')}`) ?? null;
  if (comando === 'casca_lateral_gravar') {
    const nome = String(args.nome || '');
    if (!/^(index|sc-[0-9a-f-]{36})\.json$/.test(nome)) {
      throw Error(`casca_lateral_gravar: recebido nome ${JSON.stringify(nome)}; esperado index.json ou sc-<uuid>.json.`);
    }
    mapa.set(`sidechats/${nome}`, String(args.texto));
    return `${base}/sidechats/${nome}`;
  }
  if (comando === 'casca_lateral_antiga_ler') return mapa.get(chaveAntiga) ?? null;
  if (comando === 'casca_lateral_antiga_remover') {
    if (!mapa.has(chaveAntiga)) return false;
    mapa.delete(chaveAntiga);
    return true;
  }
  return undefined;
}

/** @param {Map<string, string>} mapa @param {string} id @returns {any} */
export function lerLateralDoMapa(mapa, id) {
  const texto = mapa.get(`sidechats/${id}.json`);
  return texto ? JSON.parse(texto) : null;
}

/** @param {Map<string, string>} mapa @returns {any} */
export function lerIndiceLateralDoMapa(mapa) {
  const texto = mapa.get('sidechats/index.json');
  return texto ? JSON.parse(texto) : null;
}

/** @param {Map<string, string>} mapa @returns {{mapping: Record<string, string>, descriptors: Record<string, any>}} */
export function lerLojaLateralDoMapa(mapa) {
  /** @type {Record<string, any>} */
  const descriptors = {};
  for (const chave of mapa.keys()) {
    if (!chave.startsWith('sidechats/sc-') || !chave.endsWith('.json')) continue;
    const id = chave.slice('sidechats/'.length, -'.json'.length);
    descriptors[id] = JSON.parse(mapa.get(chave) || '{}');
  }
  return {mapping: lerIndiceLateralDoMapa(mapa)?.mapping || {}, descriptors};
}
