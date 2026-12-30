// @ts-check
/* A Summa 1.5.x só aceita um manifesto de release com `zipSha256/zipBytes`, e
   quem instalou pelo zip baixa esse arquivo ao ver a 2.0.0. A Summa 2 não se
   aplica por cima de uma pasta de código: o zip leva só um aviso, e o
   atualizador antigo o recusa antes de gravar (não há `desk/package.json`),
   continuando na versão instalada.
   Uso: node scripts/gerar-zip-ponte.mjs <pasta-de-saída> */

import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {crc32} from 'node:zlib';

const RAIZ_TAURI = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Zip de uma entrada sem compressão, com data fixa: mesmos bytes a cada geração. */
export function zipDeUmArquivo(nome, dados) {
  const nomeBytes = Buffer.from(nome, 'utf8');
  const comum = Buffer.alloc(26);
  comum.writeUInt16LE(20, 0); // versão necessária
  comum.writeUInt16LE(0x0800, 2); // nome em UTF-8
  comum.writeUInt32LE(0x00210000, 6); // 1980-01-01 00:00
  comum.writeUInt32LE(crc32(dados), 10);
  comum.writeUInt32LE(dados.length, 14);
  comum.writeUInt32LE(dados.length, 18);
  comum.writeUInt16LE(nomeBytes.length, 22);
  const local = Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), comum, nomeBytes, dados]);
  const central = Buffer.concat([Buffer.from('PK\x01\x02\x14\x00', 'latin1'), comum, Buffer.alloc(14), nomeBytes]);
  const fim = Buffer.alloc(22);
  fim.write('PK\x05\x06', 0, 'latin1');
  fim.writeUInt16LE(1, 8);
  fim.writeUInt16LE(1, 10);
  fim.writeUInt32LE(central.length, 12);
  fim.writeUInt32LE(local.length, 16);
  return Buffer.concat([local, central, fim]);
}

/** @param {{versao: string, destino: string}} entrada @returns {string} caminho do zip */
export function gerarZipPonte({versao, destino}) {
  const aviso = `A Summa ${versao} é um app instalado e não se atualiza por zip.
Baixe o instalador em https://github.com/FariaDev/summa/releases/latest
Seus estudos ficam onde estão.

Summa ${versao} is an installed app and does not update from a zip.
Download the installer from the address above. Your studies stay where they are.
`;
  mkdirSync(destino, {recursive: true});
  const arquivo = join(destino, `mesa-estudos-${versao}.zip`);
  writeFileSync(arquivo, zipDeUmArquivo(`summa-${versao}/LEIA-ME.txt`, Buffer.from(aviso)));
  return arquivo;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const versao = JSON.parse(readFileSync(join(RAIZ_TAURI, 'src-tauri/tauri.conf.json'), 'utf8')).version;
  if (!process.argv[2]) throw new Error('gerar-zip-ponte: pasta de saída ausente');
  console.log(gerarZipPonte({versao, destino: process.argv[2]}));
}
