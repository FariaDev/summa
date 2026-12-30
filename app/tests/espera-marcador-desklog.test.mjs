// @ts-check
/* Espera por marcador no desk.log do porte (usada antes dos gestos das telas
   que abrem diálogo/menu no renderer — notas e phone-stopped): sucesso quando
   o marcador aparece, recusa nomeando recebido/esperado no timeout e validação
   dos argumentos. Não abre app nem usa dados reais. */
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {esperarMarcadorDeskLog} from '../scripts/par-estrutural.mjs';

async function comBase(usar) {
  const base = mkdtempSync(path.join(tmpdir(), 'espera-marcador-desklog-'));
  try {
    return await usar(base);
  } finally {
    rmSync(base, {recursive: true, force: true});
  }
}

const dormir = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('esperarMarcadorDeskLog: devolve o texto quando o marcador aparece no desk.log', async () => {
  await comBase(async (casca) => {
    mkdirSync(casca, {recursive: true});
    const log = path.join(casca, 'desk.log');
    writeFileSync(log, '{"msg":"SUMMA_CASCA REAL desk.sessaoBoot \\"curso=curso-b1\\""}\n');
    let ativou = false;
    const timer = setTimeout(() => {
      ativou = true;
      const atual = readFileSync(log, 'utf8');
      writeFileSync(log, `${atual}`
        + '{"msg":"SUMMA_CASCA REAL desk.midiaHistorico \\"0 mídia(s)\\"}\n');
    }, 40);
    try {
      const texto = await esperarMarcadorDeskLog({
        casca, padrao: /desk\.midiaHistorico/, rotulo: 'boot do porte (midiaHistorico)', limiteMs: 2000, aguardar: dormir,
      });
      assert.equal(ativou, true, 'esperou o marcador aparecer');
      assert.match(texto, /desk\.midiaHistorico/);
    } finally {
      clearTimeout(timer);
    }
  });
});

test('esperarMarcadorDeskLog: timeout recusa nomeando recebido e esperado', async () => {
  await comBase(async (casca) => {
    mkdirSync(casca, {recursive: true});
    writeFileSync(path.join(casca, 'desk.log'), '{"msg":"SUMMA_CASCA REAL desk.sessaoBoot \\"curso=curso-b1\\""}\n');
    await assert.rejects(
      () => esperarMarcadorDeskLog({
        casca, padrao: /desk\.midiaHistorico/, rotulo: 'boot do porte (midiaHistorico)', limiteMs: 120, aguardar: (ms) => dormir(Math.min(ms, 20)),
      }),
      (erro) => {
        assert.match(erro.message, /desk\.log sem boot do porte \(midiaHistorico\)/);
        assert.match(erro.message, /recebido cauda/);
        assert.match(erro.message, /esperado/);
        return true;
      },
    );
  });
});

test('esperarMarcadorDeskLog: argumentos invalidos recusam com recebido/esperado', async () => {
  await assert.rejects(() => esperarMarcadorDeskLog({casca: '', padrao: /x/}), /recebido/);
  await assert.rejects(() => esperarMarcadorDeskLog({casca: '/tmp/x', padrao: 'texto'}), /recebido/);
});
