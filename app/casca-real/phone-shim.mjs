// @ts-check
/* B.11 phone (DECISÃO D23 da R12-followup: NÃO arquivar — a Foto do celular
   é função da 1.5.3 e o porte 1:1 precisa dela): os quatro métodos do
   preload fiel (`desk/preload.cjs:554-555`) sobre os comandos
   `casca_phone_*` do Rust (`src-tauri/src/phone.rs`, que sobe o servidor
   HTTP real, serve a página do QR code e recebe as fotos).
   `phoneStart({address})` valida o endereço como o preload fiel
   (não-string vira vazio; texto acima de 64 caracteres rejeita com o
   valor recebido e o formato esperado) e leva junto o idioma/tema/acento
   correntes, que compõem o look da página. Os eventos `{status}` e
   `{photo}` chegam pelo canal `phone-event` do Tauri, publicado só na
   janela principal — como o `send` da fiel, que nunca mandava para a
   solta. Por isso a lateral não comanda o host: start/stop nela rejeitam
   com erro nomeado, e o stop de boot (o equivalente ao
   `did-start-loading` fiel, que derrubava a recepção num reload) é
   pulado nela. */

/**
 * @param {{invoke: (comando: string, args?: any) => Promise<any>, registrarReal: (metodo: string, detalhe: string) => void, ehLateral: () => boolean, lookAtual: () => {lang: string, tema: string, acento: string}}} deps
 */
export function criarMetodosPhone({invoke, registrarReal, ehLateral, lookAtual}) {
  const erroLateral = (/** @type {string} */ metodo) =>
    new Error(`A janela lateral não comanda a Foto do celular: recebido ${metodo} na janela solta; esperado o popover da janela principal.`);

  const phoneStart = async (/** @type {any} */ pedido) => {
    const bruto = pedido?.address;
    let address = '';
    if (typeof bruto === 'string') {
      if (bruto.length > 64) {
        throw new Error(`Endereço do celular inválido: recebido ${JSON.stringify(bruto.slice(0, 80))} com ${bruto.length} caracteres; esperado texto de até 64 caracteres (o endereço da interface escolhida).`);
      }
      address = bruto;
    }
    if (ehLateral()) throw erroLateral('phoneStart({address})');
    const {lang, tema, acento} = lookAtual();
    const status = await invoke('casca_phone_start', {address, lang, tema, acento});
    registrarReal('phoneStart', `${String(status?.state ?? 'sem state')} ${String(status?.url ?? '')}`);
    return status;
  };

  const phoneStop = async () => {
    if (ehLateral()) throw erroLateral('phoneStop()');
    const status = await invoke('casca_phone_stop');
    registrarReal('phoneStop', `${String(status?.state ?? 'sem state')}`);
    return status;
  };

  const phoneStatus = async () => {
    const status = await invoke('casca_phone_status');
    registrarReal('phoneStatus', `${String(status?.state ?? 'sem state')}`);
    return status;
  };

  /* O nome e a cor da matéria aberta, tudo o que o celular mostra dos estudos. */
  const phoneSubject = async (/** @type {{name: string, figure: string, light: string, dark: string}|null} */ materia) => {
    if (ehLateral()) throw erroLateral('phoneSubject(materia)');
    await invoke('casca_phone_materia', {materia});
  };

  /* O `did-start-loading` fiel (`desk/main.cjs:188`): carregar a casca de
     novo derruba a recepção que seguia no ar (num reload o processo Rust
     continua, então quem derruba é este stop de boot, silencioso). */
  const pararNoBoot = () => {
    if (ehLateral()) {
      registrarReal('phoneBootStop', 'pulado na janela lateral');
      return false;
    }
    invoke('casca_phone_stop')?.catch?.(() => {});
    registrarReal('phoneBootStop', 'casca_phone_stop no boot');
    return true;
  };

  return {phoneStart, phoneStop, phoneStatus, phoneSubject, pararNoBoot};
}
