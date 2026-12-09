/* Gate do `open-external` (#635), fora do `update-host.cjs`: o updater não
   precisa conhecer a lista de destinos, a checagem de remetente nem o diálogo
   nativo. Toda dependência entra por parâmetro, no padrão dos `*-host.cjs`:
   o main entrega `dialog`, `allowSender` (`trustedMainSender`) e o tradutor
   resolvido (`t`); `win` é acessor porque o main reatribui a janela. */

export type OpenExternalDeps = {
  registrar: {handle: (channel: string, fn: (event: any, ...args: any[]) => unknown) => void};
  shell: {openExternal: (url: string) => unknown};
  dialog?: {showMessageBox?: (...args: any[]) => Promise<{response: number}>} | null;
  win?: () => any;
  allowSender?: ((event: any) => boolean) | null;
  t?: ((key: string, args?: any) => string) | null;
  message: (key: string, args?: Record<string, unknown>) => string;
  testMode?: boolean;
  openCourseNote?: ((event: any, request: any) => Promise<void>) | null;
};

/* Destinos que a própria Mesa abre pelo `open-external` (#635): as notas da
   Release do Summa e o link do Xournal++ no painel de componentes, a página de
   cadastro do OpenCode Go e a ajuda do OpenCode na primeira abertura. Qualquer
   outro `https:` pede confirmação nativa no main antes de abrir. */
const KNOWN_EXTERNAL_URLS = new Set([
  'https://github.com/xournalpp/xournalpp/releases/latest',
  'https://opencode.ai/console',
  'https://opencode.ai/v2/docs/',
]);

/**
 * Destino conhecido da Mesa (sem confirmação); o resto confirma no main.
 * @param url valor recebido pelo handler `open-external`
 * @example isKnownExternalUrl('https://github.com/FariaDev/summa/releases/tag/v1') // true
 */
export function isKnownExternalUrl(url: unknown): boolean {
  if (typeof url !== 'string') return false;
  let parsed: URL;
  try { parsed = new URL(url); } catch { return false; }
  if (parsed.protocol !== 'https:') return false;
  /* Caminho codificado não ganha atalho: `%2f`/`%5c`/`%2e` escondem separador
     ou ponto que o prefixo cru não vê (ex.: `releases/..%2f..%2fevil`). */
  if (/%(2f|5c|2e)/i.test(parsed.pathname)) return false;
  if (KNOWN_EXTERNAL_URLS.has(parsed.href)) return true;
  return parsed.host === 'github.com' && parsed.pathname.startsWith('/FariaDev/summa/releases/');
}

/**
 * Texto do link para o detalhe do diálogo nativo: sem controles C0/C1 nem
 * direção bidi, para nenhum caractere invisível fingir outro destino.
 * @param label valor recebido no payload `external-link`
 * @example sanitizeLinkLabel('guia\u202E da matéria') // 'guia da matéria'
 */
export function sanitizeLinkLabel(label: unknown): string {
  if (typeof label !== 'string') return '';
  /* eslint-disable-next-line no-control-regex -- remover os controles é o objetivo */
  return label.replace(/[\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim().slice(0, 200);
}

/**
 * Cria o gate do `open-external`: remetente conferido (fail-closed), recusa a
 * não-`https:`, atalho só para destino conhecido e confirmação nativa no main
 * para o resto. O ramo `course-note` continua delegado ao host das notas.
 * @param deps dependências injetadas pelo main (ou pelo `update-host.cjs`)
 * @example const gate = createOpenExternalHost({registrar, shell, dialog, allowSender, t, message}); gate.register();
 */
export function createOpenExternalHost({registrar, shell, dialog = null, win, allowSender = null, t = null, message, testMode = false, openCourseNote = null}: OpenExternalDeps): {register: () => void; handle: (event: any, url: any) => Promise<unknown>} {
  /* #635: a confirmação mora no main. Destino conhecido abre direto; qualquer
     outro `https:` pergunta no diálogo nativo, com o domínio visível — um
     renderer comprometido não forja o "Abrir". Sem diálogo entregue, não abre.
     O `label` é só contexto no detalhe: o domínio mostrado vem da URL
     conferida aqui, nunca do rótulo. */
  async function confirmExternalNative(url: string, label = ''): Promise<boolean> {
    if (!dialog || typeof dialog.showMessageBox !== 'function') return false;
    /* O diálogo nativo não passa pelo renderer: o texto precisa vir resolvido
       (`t` do languageHost); o `message` cru é a chave marcada para o renderer. */
    const nativeText = (key: string, args?: Record<string, unknown>): string => typeof t === 'function' ? t(key, args) : message(key, args);
    const parsed = new URL(url);
    const shownPath = `${parsed.pathname}${parsed.search}`.slice(0, 200);
    const lines = [parsed.host, shownPath];
    if (label) lines.push(label);
    const target = typeof win === 'function' ? win() : null;
    const options = {type: 'question', message: nativeText('link.confirm.title'), detail: lines.join('\n'), buttons: [nativeText('common.cancel'), nativeText('link.confirm.open')], defaultId: 0, cancelId: 0};
    const result = target ? await dialog.showMessageBox(target, options) : await dialog.showMessageBox(options);
    return result?.response === 1;
  }

  async function handle(event: any, url: any): Promise<unknown> {
    if (openCourseNote && url?.kind === 'course-note') return openCourseNote(event, url);
    /* Fail-closed: sem `allowSender` entregue pelo main, recusa — o default
       nunca libera. */
    if (typeof allowSender !== 'function' || !allowSender(event)) throw Error(message('err.ipc.senderDenied', {channel: 'open-external'}));
    /* Link do tutor/atividade: `{kind:'external-link', url, label}` montado no
       renderer; string crua (chamadores conhecidos) segue valendo. */
    let target: unknown = url;
    let label = '';
    if (url && typeof url === 'object' && url.kind === 'external-link') {
      target = url.url;
      label = sanitizeLinkLabel(url.label);
    }
    if (typeof target !== 'string' || !/^https:\/\//.test(target)) throw Error(message('err.update.badLink'));
    /* TEST_MODE vem de `DESK_TEST=1` no ambiente do processo main ao lançar
       (main.cjs); o renderer não tem IPC que o ligue — `test-mode` no preload é
       só leitura. Fora de teste, o diálogo nativo sempre pergunta. */
    if (testMode || isKnownExternalUrl(target)) return shell.openExternal(target);
    if (!await confirmExternalNative(target, label)) return false;
    return shell.openExternal(target);
  }

  return {
    register: () => registrar.handle('open-external', handle),
    handle,
  };
}
