// @ts-check
/* Fatia acessibilidade-mac: a sonda inerte `acessmac` (shim + Rust), a
   semente sintética única dentro da base temporária e os helpers de
   leitura da sonda. A prova de campo (AX fiel×porte, Tab, foco da lateral)
   está em RESULTADO-ACESSIBILIDADE-MAC.md e nas saídas de
   capturas-prova-acessibilidade-mac/. */
import {describe, test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {extrairSondaMac, semearRuntime} from '../scripts/medir-acessibilidade-mac.mjs';
import {modoDeProvaAceito} from './apoio-modos-prova.mjs';

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ler = (/** @type {string} */ rel) => readFileSync(path.join(RAIZ, rel), 'utf8');

describe('sonda acessmac (inerte sem SUMMA_NATIVO_LADO_PROVA)', () => {
  test('o shim tem o ramo acessmac com snapshot, foco e mutações', () => {
    const shim = ler('casca-real/shim-boot.mjs');
    assert.ok(/if \(modo === 'acessmac'\) \{/.test(shim), 'shim sem o ramo if (modo === \'acessmac\')');
    assert.ok(shim.includes('sondaAcessMac'), 'shim sem o marcador sondaAcessMac');
    assert.ok(shim.includes('dom=${motivo}'), 'shim sem a linha dom=${motivo} do snapshot');
    assert.ok(shim.includes('foco ${descreverMac(document.activeElement)}'), 'shim sem a linha de foco da sonda');
    assert.ok(shim.includes("attributeFilter: ['aria-expanded', 'hidden', 'open'"), 'shim sem o filtro de mutações aria-expanded/hidden/open');
  });

  test('o Rust aceita acessmac na lista MODOS_PROVA de lado_prova_de', () => {
    assert.ok(modoDeProvaAceito('acessmac'), 'janela.rs: esperado "acessmac" na lista MODOS_PROVA de lado_prova_de');
  });

  test('casca.html gerado embute a sonda acessmac', () => {
    const html = ler('casca.html');
    assert.ok(html.includes("if (modo === 'acessmac')"), 'casca.html sem o ramo acessmac (rode gerar-shim-casca)');
    assert.ok(html.includes('desk.sondaAcessMac'), 'casca.html sem o marcador sondaAcessMac');
  });

  test('extrairSondaMac devolve só as linhas publicadas pela sonda', () => {
    const linhas = [
      'SUMMA_CASCA REAL desk.sondaA11y16 "foco=x"',
      'SUMMA_CASCA REAL desk.sondaAcessMac seq=1 pronto=1',
      'outra coisa',
      'SUMMA_CASCA REAL desk.sondaAcessMac seq=2 foco button#attach',
    ];
    assert.deepEqual(extrairSondaMac(linhas), [
      'seq=1 pronto=1',
      'seq=2 foco button#attach',
    ]);
  });

  test('semearRuntime põe a pasta Summa Nativo e os quatro JSONs dentro da base', () => {
    const base = mkdtempSync(path.join(tmpdir(), 'summa-acessmac-teste-'));
    try {
      const semente = semearRuntime(/** @type {any} */ ({base}), 'claro');
      assert.equal(semente.runtime, path.join(base, 'Summa Nativo'));
      assert.ok(semente.runtime.startsWith(base + path.sep));
      for (const nome of ['config.json', 'estado.json', 'desk.json', 'janela-limites.json']) {
        assert.ok(existsSync(path.join(semente.runtime, nome)), `${nome} ausente na semente`);
      }
      assert.match(readFileSync(path.join(semente.runtime, 'config.json'), 'utf8'), /Curso sintético B9/);
      assert.equal(semente.marcador, 'Curso sintético B9');
      assert.ok(existsSync(semente.pastaCurso));
      /* Mesa limpa dos dois lados: plano sem "agora" e revisão futura
         (senão o shim semeia B.7 e o nome do Plano diverge da fiel). */
      const estado = JSON.parse(readFileSync(path.join(semente.runtime, 'estado.json'), 'utf8'));
      assert.equal(estado.studyPlan?.tasks?.length, 1, 'tarefa única do plano limpo');
      assert.equal(estado.studyPlan.tasks[0].done, true);
      assert.equal(estado.studyPlan.tasks[0].text, '');
      assert.ok(existsSync(path.join(semente.runtime, 'estudo', 'review.json')));
      assert.ok(existsSync(path.join(semente.runtime, 'estudo', 'review-schedule.json')));
    } finally {
      rmSync(base, {recursive: true, force: true});
    }
  });
});
