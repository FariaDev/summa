// @ts-check
/* Caminho do cofre determinístico nas telas `materias-cofre` e
   `opencode-host`: a semente grava `vaultPath` em
   `<base isolada>/runtime/<PASTA_COFRE>` nos dois lados, e a
   base continua única e isolada por lado (`criarBaseIsolada`,
   `scripts/isolamento-captura.mjs:183`). O nome final é longo de propósito:
   o `shortenPath` corta em 36+18 chars (`casca-real/src/link-confirm.mjs:19-22`), então o sufixo aleatório do
   `mkdtemp` (que difere entre fiel e porte por desenho) fica dentro do trecho
   escondido e o texto exibido é igual nos dois lados. Um caminho realmente
   diferente — outra pasta final ou fora da base conhecida — continua
   reprovando no comparador. Não abre app nem toca dados reais. */
import assert from 'node:assert/strict';
import {existsSync, mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {shortenPath} from '../casca-real/src/link-confirm.mjs';
import * as nucleo from '../scripts/estado-travado/nucleo.mjs';
import {compararEstruturas, normalizarColecao} from '../scripts/estrutural.mjs';
import {INSTANTE_CONGELADO_MS, montarEstadoTravado} from '../scripts/semente-estado-travado.mjs';

const PASTA_COFRE = 'cofre-sintetico-do-par';
const CAMPO_VAULT = 'body>dialog:nth-of-type(8)>input:nth-of-type(1)';

function comBase(usar) {
  const base = mkdtempSync(path.join(tmpdir(), 'cofre-caminho-'));
  try {
    return usar(base);
  } finally {
    rmSync(base, {recursive: true, force: true});
  }
}

/** Raiz isolada no formato de `criarBaseIsolada`: mkdtemp `iso-<rótulo>-` + `runtime`. */
function raizIsolada(base, rotulo) {
  return path.join(mkdtempSync(path.join(base, `iso-${rotulo}-`)), 'runtime');
}

/** Linha do campo `#cfg-vault` como o despejo estrutural grava (attrs completos + value encurtado). */
function linhaDoCampo(vault) {
  return {
    caminho: CAMPO_VAULT, tag: 'input', texto: '',
    attrs: {
      id: 'cfg-vault',
      'aria-label': vault,
      title: vault,
      value: shortenPath(vault),
    },
    rect: [621, 121, 336, 40], estilo: {},
  };
}

test('semente cofre: vaultPath na pasta final determinística, longa, nos dois estados e lados', () => {
  assert.equal(nucleo.COFRE_PASTA_DETERMINISTICA, PASTA_COFRE,
    'constante exportada da pasta final determinística do cofre');
  comBase((base) => {
    for (const estado of ['materias-cofre', 'opencode-host']) {
      /** @type {Record<string, {raiz: string, vault: string, hash: string}>} */
      const lados = {};
      for (const lado of ['fiel', 'porte']) {
        const raiz = raizIsolada(base, `${estado}-${lado}`);
        const montado = montarEstadoTravado(estado, {lado, raiz, tema: 'claro', instanteMs: INSTANTE_CONGELADO_MS});
        const config = JSON.parse(readFileSync(path.join(raiz, 'config.json'), 'utf8'));
        const vault = path.join(raiz, PASTA_COFRE);
        assert.equal(config.vaultPath, vault, `${estado} ${lado}: vaultPath na pasta final determinística (sem o sufixo mkdtemp da base)`);
        assert.equal(existsSync(vault), true, `${estado} ${lado}: pasta do cofre criada dentro da base isolada`);
        assert.ok(path.basename(config.vaultPath).length >= 18,
          `${estado} ${lado}: pasta final longa (${path.basename(config.vaultPath).length} chars) para o encurtamento esconder o mkdtemp`);
        lados[lado] = {raiz, vault, hash: montado.hash};
      }
      assert.equal(lados.fiel.hash, lados.porte.hash, `${estado}: hash do estado igual com bases isoladas distintas`);
      assert.notEqual(lados.fiel.vault, lados.porte.vault, `${estado}: bases isoladas continuam distintas por lado`);
      assert.equal(shortenPath(lados.fiel.vault), shortenPath(lados.porte.vault),
        `${estado}: shortenPath 1.5.3 igual no fiel e no porte`);
      const fiel = normalizarColecao([linhaDoCampo(lados.fiel.vault)], [lados.fiel.raiz]);
      const porte = normalizarColecao([linhaDoCampo(lados.porte.vault)], [lados.porte.raiz]);
      assert.deepEqual(compararEstruturas(fiel, porte).falhas, [],
        `${estado}: campo #cfg-vault (attrs completos + value encurtado) compara limpo`);
    }
  });
});

test('negativo: pasta final diferente no cofre continua reprovando no comparador', () => {
  const raizFiel = '/Users/aluno/Library/Caches/summa-nativo/iso-cofre-fiel-A1b2C3/runtime';
  const raizPorte = '/Users/aluno/Library/Caches/summa-nativo/iso-cofre-porte-D4e5F6/runtime';
  const vaultFiel = path.join(raizFiel, PASTA_COFRE);
  const vaultPorte = path.join(raizPorte, 'outro-cofre-sintetico');
  assert.notEqual(shortenPath(vaultFiel), shortenPath(vaultPorte),
    'caminho realmente diferente continua com texto diferente');
  const fiel = normalizarColecao([linhaDoCampo(vaultFiel)], [raizFiel]);
  const porte = normalizarColecao([linhaDoCampo(vaultPorte)], [raizPorte]);
  const falhas = compararEstruturas(fiel, porte).falhas;
  for (const atributo of ['aria-label', 'title', 'value']) {
    assert.ok(falhas.some((falha) => falha.startsWith(`ATTR ${CAMPO_VAULT} ${atributo}:`)),
      `ATTR ${atributo} reprova quando a pasta final difere; recebido ${JSON.stringify(falhas)}`);
  }
});

test('negativo: caminho fora da base isolada conhecida continua reprovando', () => {
  const raizFiel = '/Users/aluno/Library/Caches/summa-nativo/iso-cofre-fiel-A1b2C3/runtime';
  const raizPorte = '/Users/aluno/Library/Caches/summa-nativo/iso-cofre-porte-D4e5F6/runtime';
  const vaultPorte = `/Users/aluno/Documents/${PASTA_COFRE}`;
  const fiel = normalizarColecao([linhaDoCampo(path.join(raizFiel, PASTA_COFRE))], [raizFiel]);
  const porte = normalizarColecao([linhaDoCampo(vaultPorte)], [raizPorte]);
  const falhas = compararEstruturas(fiel, porte).falhas;
  assert.ok(falhas.some((falha) => falha.startsWith(`ATTR ${CAMPO_VAULT} aria-label:`)),
    `caminho fora da base reprova; recebido ${JSON.stringify(falhas)}`);
  assert.ok(falhas.some((falha) => falha.startsWith(`ATTR ${CAMPO_VAULT} value:`)),
    `value de caminho realmente diferente reprova; recebido ${JSON.stringify(falhas)}`);
});

test('semente cofre: vaultPath fora da raiz isolada vira só texto do config.json, sem criar pasta', () => {
  comBase((base) => {
    for (const lado of ['fiel', 'porte']) {
      const fora = path.join(base, `fora-${lado}`, 'cofre');
      const {raiz} = montarEstadoTravado('caderno-vazio', {
        lado, raiz: raizIsolada(base, lado), instanteMs: INSTANTE_CONGELADO_MS, vaultPath: fora,
      });
      const config = JSON.parse(readFileSync(path.join(raiz, 'config.json'), 'utf8'));
      assert.equal(config.vaultPath, fora, `${lado}: o texto do caminho segue no config.json`);
      assert.equal(existsSync(path.dirname(fora)), false, `${lado}: a semente criou pasta fora da raiz isolada: ${fora}`);
    }
  });
});
