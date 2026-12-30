// Os instaladores que o site oferece, tirados das Releases do GitHub.
// A 1.5.4, última versão do app antigo (Electron), fica para sempre como `releases/latest`,
// e os instaladores dela têm os mesmos nomes dos novos. Por isso o site só aceita a versão 2
// em diante, escolhe a de maior número (não a primeira da lista nem a marcada como latest) e,
// sem nenhuma, manda à lista de Releases.

export const RELEASES_PAGE = 'https://github.com/FariaDev/summa/releases';

/** A primeira versão do app novo. */
const PRIMEIRA = 2;

/** O nome de cada instalador, como o release.md manda anexar. */
export const INSTALLERS = {
  mac: /^Summa-(\d+\.\d+\.\d+)\.dmg$/,
  win: /^Summa-Setup-(\d+\.\d+\.\d+)\.exe$/,
  linux: /^Summa-(\d+\.\d+\.\d+)-x86_64\.AppImage$/,
};

/**
 * @typedef {{name: string, browser_download_url: string, size?: number}} ReleaseAsset
 * @typedef {{tag_name: string, draft?: boolean, prerelease?: boolean, assets: ReleaseAsset[]}} Release
 * @typedef {{version: string, file: string, url: string, size?: number} | null} Download
 */

/**
 * Para cada sistema, o instalador de maior versão (2 em diante) numa Release publicada.
 * `latest` é a tag da maior versão oferecida, ou vazia.
 *
 * @param {Release[]} releases a lista de `GET /repos/{owner}/{repo}/releases`, em qualquer ordem
 * @returns {{latest: string, mac: Download, win: Download, linux: Download}}
 * @example
 * pickDownloads([{tag_name: 'v2.0.0', assets: [{name: 'Summa-2.0.0.dmg', browser_download_url: 'https://x/a.dmg'}]}])
 * // → {latest: 'v2.0.0', mac: {version: '2.0.0', file: 'Summa-2.0.0.dmg', url: 'https://x/a.dmg'}, win: null, linux: null}
 */
export function pickDownloads(releases) {
  if (!Array.isArray(releases)) throw new TypeError(`releases: esperava a lista da API do GitHub, veio ${typeof releases}`);
  const published = releases.filter((release) => !release.draft && !release.prerelease);
  const out = {latest: '', mac: null, win: null, linux: null};
  let maior = null;
  for (const [os, pattern] of Object.entries(INSTALLERS)) {
    const found = newestInstaller(published, pattern);
    if (!found) continue;
    out[os] = found.download;
    if (!maior || compara(found.download.version, maior.download.version) > 0) maior = found;
  }
  out.latest = maior?.tag || '';
  return out;
}

/** Compara `X.Y.Z` número a número. @param {string} a @param {string} b @returns {number} */
function compara(a, b) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

/** @param {Release[]} releases @param {RegExp} pattern @returns {{tag: string, download: NonNullable<Download>} | null} */
function newestInstaller(releases, pattern) {
  let best = null;
  for (const release of releases) {
    for (const asset of release.assets || []) {
      const match = pattern.exec(asset.name);
      if (!match || Number(match[1].split('.')[0]) < PRIMEIRA) continue;
      if (best && compara(match[1], best.download.version) <= 0) continue;
      best = {tag: release.tag_name, download: {version: match[1], file: asset.name, url: asset.browser_download_url, ...(asset.size ? {size: asset.size} : {})}};
    }
  }
  return best;
}
