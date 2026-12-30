// @ts-check
/* Gera o metadado do par de fixtures PNG da CI
   (fixtures-capturas/estado-fixture-ci.json): marcado origem fixture-ci e
   com hash calculado pelo módulo travado para o preset mesa-limpa no
   instante congelado, nos dois lados (fiel e porte). O par fixture só serve
   ao comparador de capturas da CI; validarMetadadoPar (evidência de
   paridade/[x]) recusa origem fixture-ci.
   Uso: node scripts/gerar-estado-fixtures-ci.mjs [arquivo-destino] */
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path, {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

import {INSTANTE_CONGELADO_MS, montarEstadoTravado} from './semente-estado-travado.mjs';
import {ORIGEM_FIXTURE_CI, gravarEstadoLado} from './estado-par-captura.mjs';

const DIR_TAURI = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DESTINO_PADRAO = path.join(DIR_TAURI, 'fixtures-capturas', 'estado-fixture-ci.json');
const PRESET_FIXTURE = 'mesa-limpa';

/**
 * Monta o par mesa-limpa (fiel e porte) pelo módulo, confere os hashes no
 * disco e grava o metadado marcado origem fixture-ci.
 * @param {string} destino @returns {Record<string, unknown>}
 */
export function gerarMetadadoFixtureCi(destino = DESTINO_PADRAO) {
  const base = mkdtempSync(path.join(tmpdir(), 'fixtures-ci-estado-'));
  try {
    const caminhoPar = path.join(base, 'estado-par.json');
    const fiel = montarEstadoTravado(PRESET_FIXTURE, {
      lado: 'fiel', raiz: path.join(base, 'fiel'), instanteMs: INSTANTE_CONGELADO_MS,
    });
    const porte = montarEstadoTravado(PRESET_FIXTURE, {
      lado: 'porte', raiz: path.join(base, 'porte'), instanteMs: INSTANTE_CONGELADO_MS,
    });
    gravarEstadoLado({estado: PRESET_FIXTURE, lado: 'fiel', raiz: fiel.raiz, hashDeclarado: fiel.hash, caminhoPar});
    gravarEstadoLado({estado: PRESET_FIXTURE, lado: 'porte', raiz: porte.raiz, hashDeclarado: fiel.hash, caminhoPar});
    const par = JSON.parse(readFileSync(caminhoPar, 'utf8'));
    const metadado = {
      origem: ORIGEM_FIXTURE_CI,
      estado: PRESET_FIXTURE,
      preset: PRESET_FIXTURE,
      instanteMs: INSTANTE_CONGELADO_MS,
      hashDeclarado: par.hashDeclarado,
      hashFiel: par.hashFiel,
      hashPorte: par.hashPorte,
      camposDeBoot: par.camposDeBoot,
      divergenciaBoot: par.divergenciaBoot,
      valido: par.valido,
    };
    mkdirSync(dirname(destino), {recursive: true});
    writeFileSync(destino, `${JSON.stringify(metadado, null, 2)}\n`);
    console.log(`fixture-ci: origem=${metadado.origem} estado=${metadado.estado} `
      + `hash=${metadado.hashDeclarado} valido=${metadado.valido} -> ${destino}`);
    return metadado;
  } finally {
    rmSync(base, {recursive: true, force: true});
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  gerarMetadadoFixtureCi(process.argv[2] ? resolve(process.argv[2]) : DESTINO_PADRAO);
}
