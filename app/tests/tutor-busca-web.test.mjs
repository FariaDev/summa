// @ts-check
/* "Busca na web do tutor" vale na mensagem seguinte (`settingsPrint`,
   `opencode-tutor-host.cjs:114`): o servidor troca de config, e a conversa
   segue a mesma. O que o config libera e a espera pelo turno em curso têm
   teste em `opencode_config.rs` e `tutor.rs`; aqui o fake faz o papel deles. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from './apoio-tutor-ferramentas.mjs';

let noAr = false, subidas = 0;
P.comandosExtras.casca_tutor_subir = () => {
  const pedida = JSON.parse(P.estado.salvo || '{}').webSearch === true;
  if (!subidas || pedida !== noAr) {
    subidas += 1;
    noAr = pedida;
    for (const registro of P.registrosMcp) P.estado.caiuMcp.add(registro.pasta);
  }
  return `${P.serve.url}#${subidas}`;
};
const {desk} = await P.abrirApp();
test.after(P.encerrar);

/** As instruções no ar na sessão do último envio. */
function instrucoes() {
  const sessao = P.envios().at(-1)?.url.match(/\/session\/([^/]+)\//)?.[1];
  const entradas = P.serve.requests.filter((/** @type {any} */ r) => r.method === 'PUT' && r.url.includes(`/session/${sessao}/instructions/entries/`));
  return {sessao, texto: String(/** @type {any} */ (entradas.at(-1))?.body?.value || '')};
}

test('ligar e desligar vale na mensagem seguinte, na mesma conversa e com as ferramentas da Mesa', async () => {
  await P.perguntar(desk, {text: 'um'});
  const antes = instrucoes(), pasta = P.ultimaPasta();
  assert.equal(noAr, false, 'nasce desligada');
  assert.doesNotMatch(antes.texto, /busca na web está ligada/);

  for (const ligada of [true, false]) {
    const registros = P.registrosMcp.length;
    await desk.webSearchPreference(ligada);
    await P.perguntar(desk, {text: `busca ${ligada}`});
    assert.equal(noAr, ligada, 'o servidor sobe com a escolha já gravada');
    assert.equal(P.registrosMcp.length, registros + 1, 'as ferramentas voltam ao servidor novo');
    assert.equal(P.ultimaPasta(), pasta);
    assert.equal(instrucoes().sessao, antes.sessao, 'a conversa é a mesma');
    assert.equal(/busca na web está ligada/.test(instrucoes().texto), ligada);
  }
  assert.equal(subidas, 3, 'uma subida por troca');
});
