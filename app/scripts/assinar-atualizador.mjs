// @ts-check
/* Na máquina do Lucas: assina os três pacotes que o app novo baixa e escreve o
   `latest.json` das releases de FariaDev/summa.
   Uso:
     TAURI_SIGNING_PRIVATE_KEY_PASSWORD=... node scripts/assinar-atualizador.mjs \
       <pasta-com-os-pacotes> <chave-privada> ["notas da versão"]
   A pasta recebe os `.sig` e o `latest.json`. Cada assinatura é conferida com a
   chave pública do app: assinado com outra chave, ninguém receberia a versão. */

import {spawnSync} from 'node:child_process';
import {createHash, createPublicKey, verify} from 'node:crypto';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {basename, dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const RAIZ_TAURI = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const REPOSITORIO = 'https://github.com/FariaDev/summa';

/* Só as chaves com o formato de instalação no nome no Windows e no Linux: um
   deb ou msi não pode receber o AppImage nem o Setup por cima. */
export function pacotes(versao) {
  return [
    {arquivo: `Summa-${versao}.app.tar.gz`, alvos: ['darwin-aarch64', 'darwin-aarch64-app']},
    {arquivo: `Summa-Setup-${versao}.exe`, alvos: ['windows-x86_64-nsis']},
    {arquivo: `Summa-${versao}-x86_64.AppImage`, alvos: ['linux-x86_64-appimage']},
  ];
}

const linhaDoMinisign = (texto) => Buffer.from(Buffer.from(texto, 'base64').toString('utf8').split('\n')[1] ?? '', 'base64');

/**
 * A assinatura do Tauri (minisign) é deste arquivo e desta chave?
 * @param {{conteudo: Buffer, assinatura: string, chavePublica: string}} entrada
 */
export function assinaturaConfere({conteudo, assinatura, chavePublica}) {
  const chave = linhaDoMinisign(chavePublica), assinado = linhaDoMinisign(assinatura);
  if (chave.length !== 42 || assinado.length !== 74 || !chave.subarray(2, 10).equals(assinado.subarray(2, 10))) return false;
  const jwk = {kty: 'OKP', crv: 'Ed25519', x: chave.subarray(10).toString('base64url')};
  const dados = assinado.subarray(0, 2).toString() === 'ED' ? createHash('blake2b512').update(conteudo).digest() : conteudo;
  return verify(null, dados, createPublicKey({key: jwk, format: 'jwk'}), assinado.subarray(10));
}

/**
 * @param {{versao: string, pasta: string, notas: string, data: Date, assinar: (arquivo: string) => void}} entrada
 * @returns {object} o conteúdo gravado em `latest.json`
 */
export function montarLatest({versao, pasta, notas, data, assinar}) {
  const faltando = pacotes(versao).filter(({arquivo}) => !existsSync(join(pasta, arquivo)));
  if (faltando.length) {
    throw new Error(`faltam em ${pasta}: ${faltando.map((p) => p.arquivo).join(', ')}`);
  }
  const platforms = {};
  for (const {arquivo, alvos} of pacotes(versao)) {
    assinar(join(pasta, arquivo));
    const signature = readFileSync(join(pasta, `${arquivo}.sig`), 'utf8').trim();
    const url = `${REPOSITORIO}/releases/download/v${versao}/${arquivo}`;
    for (const alvo of alvos) platforms[alvo] = {signature, url};
  }
  const latest = {version: versao, notes: notas, pub_date: data.toISOString().replace(/\.\d+Z$/, 'Z'), platforms};
  writeFileSync(join(pasta, 'latest.json'), `${JSON.stringify(latest, null, 2)}\n`);
  return latest;
}

/** Assina com o `tauri signer sign` do projeto. */
export function assinarComTauri(chave, ambiente = process.env) {
  return (arquivo) => {
    /* `-f` recebe o caminho; a env de mesmo fim levaria o conteúdo e conflita. */
    const {TAURI_SIGNING_PRIVATE_KEY: _ignorada, ...env} = ambiente;
    const r = spawnSync(process.execPath, [join(RAIZ_TAURI, 'node_modules/@tauri-apps/cli/tauri.js'), 'signer', 'sign',
      '-f', chave, '-p', ambiente.TAURI_SIGNING_PRIVATE_KEY_PASSWORD ?? '', arquivo], {env, encoding: 'utf8'});
    if (r.status !== 0) throw new Error(`tauri signer sign falhou (${r.status}): ${r.stderr}`);
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [pasta, chave, notas] = process.argv.slice(2);
  if (!pasta || !chave) throw new Error('uso: assinar-atualizador.mjs <pasta> <chave-privada> [notas]');
  const ler = (arquivo) => JSON.parse(readFileSync(join(RAIZ_TAURI, 'src-tauri', arquivo), 'utf8'));
  const versao = ler('tauri.conf.json').version, chavePublica = ler('tauri.updater.conf.json').plugins.updater.pubkey;
  const comTauri = assinarComTauri(resolve(chave));
  const assinar = (arquivo) => {
    comTauri(arquivo);
    if (!assinaturaConfere({conteudo: readFileSync(arquivo), assinatura: readFileSync(`${arquivo}.sig`, 'utf8'), chavePublica})) {
      throw new Error('esta chave não é a do app: a pública dela é outra. Não publique estes arquivos');
    }
    console.log(`assinado e conferido: ${basename(arquivo)}`);
  };
  try {
    montarLatest({versao, pasta: resolve(pasta), notas: notas ?? `Summa ${versao}.`, data: new Date(), assinar});
    console.log(`Pronto: ${join(resolve(pasta), 'latest.json')}`);
  } catch (erro) {
    console.error(`NÃO ASSINOU: ${erro.message}`);
    process.exit(1);
  }
}
