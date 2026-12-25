// @ts-check
/* Manifesto da release da Summa 2. O `update-release.mjs sign` monta os ativos
   a partir do Electron deste repositório; os da 2 vêm prontos do CI do app
   nativo, então aqui só se confere, soma e assina.
   Uso: node scripts/sign-native.mts 2.0.0 --dir <pasta> --commit <sha> --private-key <pem> */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const require = createRequire(import.meta.url);
const signature = require('../updater-signature.cjs');
const DESK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Escreve `mesa-manifest-v{v}.json` e `.sig` e os confere com a chave pública.
 * @example signNative({version:'2.0.0',dir,commit,privateKey:fs.readFileSync(pem,'utf8')})
 */
export function signNative({version, dir, commit, privateKey, publicKey = signature.readUpdatePublicKey(path.join(DESK, 'update-signing-key.pub'))}:
  {version: string, dir: string, commit: string, privateKey: string, publicKey?: string}): {manifestFile: string, signatureFile: string} {
  if (!(Number(version.split('.')[0]) >= 2)) throw Error(`versão recebida ${version}; esperado 2.0.0 ou mais nova`);
  const assets = [
    ['zip', `mesa-estudos-${version}.zip`],
    ['exe', signature.installerAssetName(version)],
    ['appImage', signature.appImageAssetName(version)],
    ['dmg', signature.dmgAssetName(version)],
  ];
  const fields: Record<string, string | number> = {version, commit};
  for (const [prefix, name] of assets) {
    const bytes = fs.readFileSync(path.join(dir, name));
    fields[`${prefix}Sha256`] = crypto.createHash('sha256').update(bytes).digest('hex');
    fields[`${prefix}Bytes`] = bytes.length;
  }
  const manifestBytes = Buffer.from(JSON.stringify(fields, null, 2) + '\n');
  const signatureBytes = Buffer.from(crypto.sign(null, manifestBytes, privateKey).toString('base64') + '\n');
  /* Chave errada ou campo fora do formato falha aqui, antes de gravar. */
  signature.verifySignedManifest({manifestBytes, signatureBytes, publicKey, announcedVersion: version});
  const manifestFile = path.join(dir, `mesa-manifest-v${version}.json`);
  const signatureFile = path.join(dir, `mesa-manifest-v${version}.sig`);
  fs.writeFileSync(manifestFile, manifestBytes);
  fs.writeFileSync(signatureFile, signatureBytes);
  return {manifestFile, signatureFile};
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [version, ...args] = process.argv.slice(2);
  const flag = (name: string) => {
    const value = args[args.indexOf(name) + 1];
    if (!args.includes(name) || !value) throw Error(`falta ${name}`);
    return value;
  };
  console.log(signNative({version, dir: flag('--dir'), commit: flag('--commit'), privateKey: fs.readFileSync(flag('--private-key'), 'utf8')}));
}
