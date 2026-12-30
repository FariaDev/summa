/* A conversa de fundo com a Summa, só com a página à vista: um pedido que o
   servidor segura e responde quando a matéria muda ou quando para de receber.
   Com a Summa fechada ninguém responde: duas recusas na hora dizem que ela
   parou; duas esperas longas, ou o celular fora da rede, que falta conexão. */
function criarLigacao({pedir, materia, avisar, versao = 0, agora = () => Date.now(), esperar = (ms) => new Promise((ok) => setTimeout(ok, ms)), online = () => navigator.onLine !== false}) {
  let volta = 0, acabou = false, corte = null;

  async function girar(minha) {
    for (let falhas = 0; minha === volta && !acabou;) {
      const inicio = agora();
      corte = new AbortController();
      const resposta = await pedir(versao, corte.signal).catch(() => null);
      if (minha !== volta || acabou) return;
      if (resposta?.status === 404) { fim(); return; }
      if (resposta?.ok) {
        falhas = 0;
        avisar('');
        if (resposta.v !== versao) { versao = resposta.v; materia(resposta.subject); }
        await esperar(200);
        continue;
      }
      falhas += 1;
      if (falhas > 1) avisar(online() && agora() - inicio < 1500 ? 'parou' : 'rede');
      await esperar(Math.min(15000, 2000 * falhas));
    }
  }
  /** Este código não vale mais; só um novo, em outra página. */
  function fim() {
    acabou = true;
    corte?.abort();
    avisar('parou');
  }
  return {
    fim,
    ligar() { if (!acabou) { corte?.abort(); void girar(++volta); } },
    desligar() { volta += 1; corte?.abort(); },
  };
}
