// @ts-check
/** Fake de `casca_cartao_gravar` (`estudo.rs`) sobre o Map do estudo.
 * @param {Map<string, string>} estudo
 * @param {{chave: string, sessao: string, cartao: string, maximo: number}} args */
export function gravarCartaoFake(estudo, {chave, sessao, cartao, maximo}) {
  const loja = JSON.parse(estudo.get('cards.json') ?? '{"sessions":{}}');
  const card = JSON.parse(cartao);
  const cards = loja.sessions[chave]?.cards ?? [];
  const i = cards.findIndex((/** @type {any} */ c) => c.id === card.id);
  if (i < 0) cards.push(card);
  else cards[i] = card;
  loja.sessions[chave] = {session: sessao, cards: cards.slice(-maximo)};
  estudo.set('cards.json', JSON.stringify(loja));
  return null;
}
