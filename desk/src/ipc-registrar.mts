/* Registrador único de canais IPC (#633): todo `ipcMain.handle`/`ipcMain.on`
   da Mesa passa por aqui, e o remetente é conferido antes do ouvinte do host.
   Fail-closed: sem `allowSender` entregue pelo main (`trustedMainSender` em
   main.cjs), ou com ele recusando, nenhum canal responde — o default nunca
   libera. Canal de janela escondida (render de PDF, índice de livro, print)
   registra com `{allowSender}` próprio, explícito no ponto de registro: é a
   exceção nomeada, não um caminho paralelo. Teste estrutural em
   tests/ipc-registrar.test.mjs reprova `ipcMain.handle`/`ipcMain.on` cru fora
   deste módulo (e da lista de exceções justificadas). */

export type SenderGuard = (event: any) => boolean;

export type IpcRegistrarDeps = {
  ipcMain: {
    handle: (channel: string, fn: (event: any, ...args: any[]) => unknown) => void;
    on?: (channel: string, fn: (event: any, ...args: any[]) => unknown) => void;
    removeListener?: (channel: string, fn: (event: any, ...args: any[]) => unknown) => void;
  };
  allowSender?: SenderGuard | null;
  message: (key: string, args?: Record<string, unknown>) => string;
};

export type RegistrarOptions = {allowSender?: SenderGuard};

export type RegisteredChannel = {channel: string; kind: 'handle' | 'on'};

export type IpcRegistrar = {
  handle: (channel: string, listener: (event: any, ...args: any[]) => unknown, options?: RegistrarOptions) => void;
  on: (channel: string, listener: (event: any, ...args: any[]) => unknown, options?: RegistrarOptions) => (event: any, ...args: any[]) => unknown;
  removeListener: (channel: string, listener: (event: any, ...args: any[]) => unknown) => void;
  channels: () => RegisteredChannel[];
};

/**
 * Cria o registrador que o main entrega aos hosts no lugar do `ipcMain` cru.
 * @param deps `ipcMain` do Electron, a guarda da janela principal e o tradutor de erro
 * @example const registrar = createIpcRegistrar({ipcMain, allowSender: trustedMainSender, message}); registrar.handle('save-config', listener);
 */
export function electronIpcAvailable(electronModule: any): boolean {
  return !!electronModule && typeof electronModule === 'object' && !!electronModule.ipcMain && typeof electronModule.ipcMain.handle === 'function';
}

/**
 * Registrador a partir do módulo do Electron já carregado, para o código que
 * não recebe o `ipcMain` do main por parâmetro (a janela de print do
 * material-pdf, que monta o Electron sozinha). A única menção ao `ipcMain`
 * cru fica aqui dentro — o arquivo do chamador nem o nomeia.
 * @param electronModule o objeto devolvido por `require('electron')`
 * @param message tradutor de erro, como em createIpcRegistrar
 * @example const registrar = createElectronRegistrar(electron, uiMsg);
 */
export function createElectronRegistrar(electronModule: any, message: (key: string, args?: Record<string, unknown>) => string): IpcRegistrar {
  return createIpcRegistrar({ipcMain: electronModule?.ipcMain, message});
}

export function createIpcRegistrar({ipcMain, allowSender = null, message}: IpcRegistrarDeps): IpcRegistrar {
  const registered: RegisteredChannel[] = [];
  const guardOf = (options?: RegistrarOptions): SenderGuard | null => options?.allowSender ?? allowSender ?? null;
  const senderAllowed = (channel: string, event: any, options?: RegistrarOptions): boolean => {
    const guard = guardOf(options);
    if (typeof guard !== 'function' || !guard(event)) throw Error(message('err.ipc.senderDenied', {channel}));
    return true;
  };

  function handle(channel: string, listener: (event: any, ...args: any[]) => unknown, options?: RegistrarOptions): void {
    registered.push({channel, kind: 'handle'});
    ipcMain.handle(channel, (event: any, ...args: any[]) => {
      senderAllowed(channel, event, options);
      return listener(event, ...args);
    });
  }

  /* `on` não tem retorno ao chamador: remetente estranho é porque não ouviu
     nada, sem erro cru no processo. Devolve o ouvinte embrulhado para o
     chamador removê-lo com `removeListener`. */
  function on(channel: string, listener: (event: any, ...args: any[]) => unknown, options?: RegistrarOptions): (event: any, ...args: any[]) => unknown {
    registered.push({channel, kind: 'on'});
    const wrapped = (event: any, ...args: any[]): unknown => {
      const guard = guardOf(options);
      if (typeof guard !== 'function' || !guard(event)) return undefined;
      return listener(event, ...args);
    };
    if (typeof ipcMain.on === 'function') ipcMain.on(channel, wrapped);
    return wrapped;
  }

  function removeListener(channel: string, listener: (event: any, ...args: any[]) => unknown): void {
    if (typeof ipcMain.removeListener === 'function') ipcMain.removeListener(channel, listener);
  }

  return {handle, on, removeListener, channels: () => [...registered]};
}
