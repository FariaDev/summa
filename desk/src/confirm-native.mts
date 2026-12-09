/* Confirmação nativa de ação destrutiva (#634), no padrão do gate do
   `open-external` (#635): mora no processo principal, com o texto resolvido
   (`text` do host, nunca chave crua), e um renderer comprometido não a forja
   nem a pula. Fail-closed: sem `dialog` entregue, não confirma — e o chamador
   devolve a recusa como resultado, nunca como erro cru. Em `testMode`
   (`DESK_TEST=1`, o mesmo sinal do `open-external`), a pergunta é pulada: os
   testes de janela imitariam o clique sem a pessoa. */

export type NativeConfirmDeps = {
  dialog?: {showMessageBox?: (...args: any[]) => Promise<{response: number}>} | null;
  win?: (() => any) | null;
  testMode?: boolean;
};

export type DestructiveConfirmText = {
  title: string;
  detail: string;
  confirm: string;
  cancel: string;
  kind?: 'warning' | 'question';
};

/**
 * Pergunta no diálogo nativo se a ação destrutiva pode seguir.
 * @param deps `dialog`/`win` do Electron entregues pelo main e o sinal de teste
 * @param text título, detalhe e rótulos já resolvidos no idioma da interface
 * @example await confirmDestructive({dialog, win: () => win}, {title, detail, confirm, cancel})
 */
export async function confirmDestructive({dialog = null, win, testMode = false}: NativeConfirmDeps, text: DestructiveConfirmText): Promise<boolean> {
  if (testMode) return true;
  if (!dialog || typeof dialog.showMessageBox !== 'function') return false;
  const target = typeof win === 'function' ? win() : null;
  const options = {
    type: text.kind || 'question',
    message: text.title,
    detail: text.detail,
    buttons: [text.cancel, text.confirm],
    defaultId: 0,
    cancelId: 0,
  };
  /* Revisão da #735: se o diálogo falha ao abrir (janela destruída, erro do
     SO), a resposta é a recusa — o chamador devolve `cancelled`, não um erro. */
  try {
    const result = target ? await dialog.showMessageBox(target, options) : await dialog.showMessageBox(options);
    return result?.response === 1;
  } catch {
    return false;
  }
}
