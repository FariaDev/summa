/* Disco falso do ensaio de atualização: um sistema de arquivos em memória
   com a superfície mínima que a lógica pura do ensaio usa (ler, escrever,
   mkdir recursivo, existir) — sem tocar o disco real do teste. Caminhos são
   tratados como cadeias com `/`, como nos helpers do ensaio. */

/**
 * Sistema de arquivos em memória para a lógica pura do ensaio.
 * @param {Record<string, string>} [initialFiles] caminho → conteúdo
 * @returns {{readFileSync: Function, writeFileSync: Function, mkdirSync: Function, existsSync: Function, files: Map<string, string>}}
 * @example const fsPort = createFakeEnsaioFs({'/payload/package.json': '{"version":"1.5.1"}'})
 */
export function createFakeEnsaioFs(initialFiles = {}) {
  const files = new Map(Object.entries(initialFiles));
  const dirs = new Set(['/']);
  const ancestorsOf = (file) => {
    const parts = String(file).split('/').filter(Boolean);
    const out = [];
    for (let i = 1; i < parts.length; i++) out.push('/' + parts.slice(0, i).join('/'));
    return out;
  };
  return {
    files,
    readFileSync(file) {
      const key = String(file);
      if (!files.has(key)) {
        const error = new Error(`ENOENT: ${key}`);
        error.code = 'ENOENT';
        throw error;
      }
      return files.get(key);
    },
    writeFileSync(file, content) {
      const key = String(file);
      for (const dir of ancestorsOf(key)) dirs.add(dir);
      files.set(key, String(content));
    },
    mkdirSync(dir) {
      const key = String(dir);
      dirs.add(key);
      for (const ancestor of ancestorsOf(key + '/')) dirs.add(ancestor);
    },
    existsSync(file) {
      const key = String(file);
      return files.has(key) || dirs.has(key);
    },
  };
}

/**
 * Arquivos de um payload instalado falso (package.json + marcador de release).
 * @param {string} payloadDir pasta do payload (`Contents/Resources/app` ou `resources/app`)
 * @param {string} version versão instalada combinada
 * @returns {Record<string, string>}
 * @example fakeEnsaioPayloadFiles('/app/resources/app', '1.5.1')
 */
export function fakeEnsaioPayloadFiles(payloadDir, version) {
  return {
    [`${payloadDir}/package.json`]: JSON.stringify({name: 'summa', version}) + '\n',
    [`${payloadDir}/release-install.json`]: JSON.stringify({kind: 'macos-dmg', version}) + '\n',
  };
}
