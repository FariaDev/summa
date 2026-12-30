// @ts-check
/* Textos da instalação do OpenCode que a primeira abertura, as novidades e o
   painel de contas dividem. Puro: o tradutor vem de quem chama. */

/** @typedef {(key: string, args?: Record<string, unknown>) => string} Translate */

const ERROR_KIND = {network: 'network', integrity: 'integrity', unsupported: 'unsupported', busy: 'busy', permission: 'permission', space: 'space', symlink: 'symlink', version: 'version', verify: 'version'};

/** Os nove erros da instalação. Código desconhecido cai no genérico, nunca em
 * texto cru; a falha ao extrair já chega como frase.
 * @param {string} code @param {string} detail @param {Translate} t @returns {{title: string, body: string}} */
export function installErrorText(code, detail, t) {
  const kind = ERROR_KIND[/** @type {keyof typeof ERROR_KIND} */ (code)] || 'generic';
  if (code === 'extract' && detail) return {title: t('firstrun.install.error.generic.title'), body: detail};
  return {title: t(`firstrun.install.error.${kind}.title`), body: t(`firstrun.install.error.${kind}.body`)};
}

/** @param {string} phase @param {Translate} t @returns {string} */
export const installPhaseText = (phase, t) => t(`firstrun.install.phase.${phase || 'prepare'}`);

/**
 * O binário do OpenCode pronto para colar num shell. No Windows preserva a
 * extensão executável e usa `&` do PowerShell com aspas. Em macOS/Linux a pasta
 * pessoal pode virar `~` só quando o resto do caminho não tem espaço nem
 * metacaractere — assim o comando continua
 * colável sem aspas; com espaço, vai o caminho completo entre aspas.
 * @param {string} binary caminho detectado ou instalado
 * @param {string} [platform] `win32` para o PowerShell
 * @returns {string} caminho (com aspas quando precisa)
 * @example loginBinary('/home/ana/.opencode/bin/opencode', 'linux') // '~/.opencode/bin/opencode'
 * @example loginBinary('C:\\Users\\ana\\.opencode\\bin\\opencode', 'win32') // 'C:\\Users\\ana\\.opencode\\bin\\opencode.exe'
 */
export function loginBinary(binary,platform=''){
 const raw=String(binary||'').trim();
 if(!raw)return '';
 let file=platform==='win32'&&!/\.(cmd|bat|exe|com)$/i.test(raw)?`${raw}.exe`:raw;
 const homeAt=file.indexOf('/.opencode/bin/');
 if(platform!=='win32'&&homeAt>0&&!/\s/.test(file))file=`~${file.slice(homeAt)}`;
 return /\s/.test(file)?`${platform==='win32'?'& ':''}"${file}"`:file;
}
