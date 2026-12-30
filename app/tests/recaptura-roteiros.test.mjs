// @ts-check
/* Roteiros da recaptura sem semente (R5MENU, b11sel, b11f5/b11f8/b11f10,
   estante/Livros B.7, B7#2, B7a/Caderno, fullscreen): em modo seco (sem
   app) cada roteiro monta o estado pelo módulo travado, o par fiel/porte
   tem o mesmo hash e um par com hash divergente é recusado nomeando os
   dois hashes. Opções novas do módulo (idioma virgem, curso/kind,
   fixture livros/notas, rótulo de sessão) também são comportamento. */
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

import {INSTANTE_CONGELADO_MS, conferirEstadoTravado, montarEstadoTravado} from '../scripts/semente-estado-travado.mjs';
import {OPCOES_RODADA_TRAVADA, OPCOES_SIDECHAT_CHIP, OPCOES_SIDECHAT_LATERAL} from '../scripts/par-telas/sidechat-apoio.mjs';

const RAIZ_TAURI = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SCRIPTS = path.join(RAIZ_TAURI, 'scripts');

/** Pares roteiro fiel × roteiro porte (mesmo estado travado e mesmo hash). */
const PARES = [
  {nome: 'R5MENU', fiel: ['capturar-153-b11r5menu.mjs', 'claro'], porte: ['provar-tauri-b11r5menu.mjs', 'claro']},
  {nome: 'b11sel', fiel: ['capturar-153-b11sel.mjs', 'claro'], porte: ['provar-tauri-b11sel.mjs', 'claro']},
  {nome: 'b11f5', fiel: ['capturar-153-b11f5.mjs', 'lado', 'claro'], porte: ['provar-tauri-b11f5.mjs', 'lado', 'claro']},
  {nome: 'b11f8', fiel: ['capturar-153-b11f8.mjs', 'lado', 'claro'], porte: ['provar-tauri-b11f8.mjs', 'lado', 'claro']},
  {nome: 'b11f10', fiel: ['capturar-153-b11f10.mjs', 'passividade2', 'claro'], porte: ['provar-tauri-b11f10.mjs', 'passividade2', 'claro']},
  {nome: 'B7', fiel: ['capturar-153-b7.mjs', 'claro'], porte: ['provar-tauri-b7.mjs', 'livros', 'claro']},
  {nome: 'B7#2', fiel: ['capturar-153-b11f3.mjs', 'estante', 'claro'], porte: ['provar-tauri-b11f3.mjs', 'importar', 'claro']},
  {nome: 'B7a/Caderno', fiel: ['capturar-153-b11f3.mjs', 'caderno', 'claro'], porte: ['provar-tauri-b11f3.mjs', 'caderno', 'claro']},
  {nome: 'caderno-anotacoes', fiel: ['capturar-153-caderno-anotacoes.mjs', 'claro', 'todos'], porte: ['provar-tauri-caderno-anotacoes.mjs', 'claro', 'todos']},
  {nome: 'fullscreen', fiel: ['capturar-153-fullscreen.mjs', 'claro', '/tmp/seco-fullscreen.png'], porte: ['provar-tauri-b11f4.mjs', 'fullscreen', 'claro']},
];

/** @param {string[]} invocacao @param {Record<string, string>} [extras] */
function rodarSeco(invocacao, extras = {}) {
  const [script, ...args] = invocacao;
  return spawnSync(process.execPath, [path.join(SCRIPTS, script), ...args, '--seco'], {
    encoding: 'utf8',
    env: {...process.env, SUMMA_INSTANTE_ESTADO_MS: String(INSTANTE_CONGELADO_MS), ...extras},
  });
}

function hashDe(saida) {
  const achado = /SECO .* hash=([0-9a-f]{64}) divergente_recusado=true/.exec(saida);
  assert.ok(achado, `saída sem hash do modo seco: ${saida}`);
  return achado[1];
}

test('modo seco: cada roteiro monta o estado, fiel x porte dá o mesmo hash e diverge falha', () => {
  const vistos = new Set();
  for (const par of PARES) {
    const hf = rodarSeco(par.fiel);
    assert.equal(hf.status, 0, `${par.nome} fiel: ${hf.stderr}`);
    const hp = rodarSeco(par.porte);
    assert.equal(hp.status, 0, `${par.nome} porte: ${hp.stderr}`);
    const hashFiel = hashDe(hf.stdout);
    const hashPorte = hashDe(hp.stdout);
    assert.equal(hashFiel, hashPorte, `${par.nome}: hash fiel x porte`);
    for (const invocacao of [par.fiel, par.porte]) {
      const chave = invocacao.join(' ');
      if (vistos.has(chave)) continue;
      vistos.add(chave);
      const divergente = rodarSeco(invocacao, {SUMMA_SECO_HASH_DIVERGENTE: '1'});
      assert.equal(divergente.status, 1, `${chave}: par divergente deve falhar`);
      assert.match(divergente.stderr, /ERRO_ESTADO_TRAVADO/, `${chave}: erro nomeado`);
      const hashBom = hashDe(rodarSeco(invocacao).stdout);
      const hashRuim = hashBom.replace(/^[0-9a-f]/, (c) => (c === '0' ? '1' : '0'));
      assert.ok(divergente.stderr.includes(hashBom), `${chave}: nomeia o hash real`);
      assert.ok(divergente.stderr.includes(hashRuim), `${chave}: nomeia o hash declarado divergente`);
    }
  }
});

function comBase(usar) {
  const base = mkdtempSync(path.join(tmpdir(), 'recaptura-roteiros-'));
  try {
    return usar(base);
  } finally {
    rmSync(base, {recursive: true, force: true});
  }
}

test('módulo: semUiLanguage tira uiLanguage dos dois lados e mantém o mesmo hash', () => {
  comBase((base) => {
    const fiel = montarEstadoTravado('mesa-limpa', {
      lado: 'fiel', raiz: path.join(base, 'fiel'), tema: 'claro', instanteMs: INSTANTE_CONGELADO_MS, semUiLanguage: true,
    });
    const porte = montarEstadoTravado('mesa-limpa', {
      lado: 'porte', raiz: path.join(base, 'porte'), tema: 'claro', instanteMs: INSTANTE_CONGELADO_MS, semUiLanguage: true,
    });
    assert.equal(fiel.hash, porte.hash);
    assert.equal('uiLanguage' in JSON.parse(readFileSync(path.join(fiel.raiz, 'desk.json'), 'utf8')), false);
    assert.equal('uiLanguage' in JSON.parse(readFileSync(path.join(porte.raiz, 'estado.json'), 'utf8')), false);
    const comIdioma = montarEstadoTravado('mesa-limpa', {
      lado: 'fiel', raiz: path.join(base, 'fiel-pt'), tema: 'claro', instanteMs: INSTANTE_CONGELADO_MS,
    });
    assert.equal(JSON.parse(readFileSync(path.join(comIdioma.raiz, 'desk.json'), 'utf8')).uiLanguage, 'pt-BR');
  });
});

test('módulo: fixture de livros/notas entra no hash igual dos dois lados e mudar a nota muda o hash', () => {
  comBase((base) => {
    const fixture = path.join(base, 'fixture');
    mkdirSync(path.join(fixture, 'livros'), {recursive: true});
    mkdirSync(path.join(fixture, 'Notas'), {recursive: true});
    writeFileSync(path.join(fixture, 'livros', 'livro.json'), '{"paginas":2}\n');
    writeFileSync(path.join(fixture, 'Notas', 'aula.md'), '# Aula\n');
    const opcoes = {instanteMs: INSTANTE_CONGELADO_MS, fixture: {livros: path.join(fixture, 'livros'), notas: fixture}};
    const fiel = montarEstadoTravado('plano-congelado', {lado: 'fiel', raiz: path.join(base, 'fiel'), ...opcoes});
    const porte = montarEstadoTravado('plano-congelado', {lado: 'porte', raiz: path.join(base, 'porte'), ...opcoes});
    assert.equal(fiel.hash, porte.hash);
    assert.equal(existsSync(path.join(fiel.raiz, 'livros', 'livro.json')), true);
    assert.equal(existsSync(path.join(porte.raiz, 'livros', 'livro.json')), true);
    assert.equal(readFileSync(path.join(fiel.raiz, 'Estudo (B.1)', 'Notas', 'aula.md'), 'utf8'), '# Aula\n');
    assert.equal(readFileSync(path.join(porte.raiz, 'curso-b1', 'Notas', 'aula.md'), 'utf8'), '# Aula\n');
    writeFileSync(path.join(fixture, 'Notas', 'aula.md'), '# Aula alterada\n');
    const mudado = montarEstadoTravado('plano-congelado', {lado: 'fiel', raiz: path.join(base, 'fiel-mudado'), ...opcoes});
    assert.notEqual(mudado.hash, fiel.hash);
  });
});

test('módulo: kindCurso/extrasCurso ficam no curso da fiel e rotuloSessao no tutor do porte', () => {
  comBase((base) => {
    const fiel = montarEstadoTravado('mesa-limpa', {
      lado: 'fiel', raiz: path.join(base, 'fiel'), instanteMs: INSTANTE_CONGELADO_MS,
      kindCurso: 'course', extrasCurso: {study: {title: 'Lista de teste — limites', xopp: ''}},
    });
    const porte = montarEstadoTravado('mesa-limpa', {
      lado: 'porte', raiz: path.join(base, 'porte'), instanteMs: INSTANTE_CONGELADO_MS,
      extrasEstado: {study: {title: 'Lista de teste — limites', xopp: ''}},
      rotuloSessao: 'Sessão de 15/12, 14:32',
    });
    assert.equal(fiel.hash, porte.hash);
    const config = JSON.parse(readFileSync(path.join(fiel.raiz, 'config.json'), 'utf8'));
    assert.equal(config.courses[0].kind, 'course');
    const desk = JSON.parse(readFileSync(path.join(fiel.raiz, 'desk.json'), 'utf8'));
    assert.equal(desk.courseStates['curso-b1'].study.title, 'Lista de teste — limites');
    const sessoes = JSON.parse(readFileSync(path.join(porte.raiz, 'estudo', 'tutor-sessoes.json'), 'utf8'));
    assert.equal(sessoes.sessions[0].label, 'Sessão de 15/12, 14:32');
    assert.equal(conferirEstadoTravado({nome: 'mesa-limpa', lado: 'fiel', raiz: fiel.raiz, hashDeclarado: fiel.hash}).ok, true);
    assert.equal(conferirEstadoTravado({nome: 'mesa-limpa', lado: 'porte', raiz: porte.raiz, hashDeclarado: porte.hash}).ok, true);
  });
});

const ROTEIROS_POS_GESTO = [
  {nome: 'capturar-153-b11f5.mjs', opcoes: 'OPCOES_SIDECHAT_LATERAL'},
  {nome: 'provar-tauri-b11f5.mjs', opcoes: 'OPCOES_SIDECHAT_LATERAL'},
  {nome: 'capturar-153-b11f8.mjs', opcoes: 'OPCOES_SIDECHAT_CHIP'},
  {nome: 'provar-tauri-b11f8.mjs', opcoes: 'OPCOES_SIDECHAT_CHIP'},
  {nome: 'capturar-153-b11f10.mjs', opcoes: 'OPCOES_RODADA_TRAVADA'},
  {nome: 'provar-tauri-b11f10.mjs', opcoes: 'OPCOES_RODADA_TRAVADA'},
];

test('b11f5/b11f8/b11f10: semente OPCOES_* e par pós-gesto (conferirAntesDoGesto + gravarEstadoPosGestoLado)', () => {
  for (const {nome, opcoes} of ROTEIROS_POS_GESTO) {
    const fonte = readFileSync(path.join(SCRIPTS, nome), 'utf8');
    const importEstado = /import \{([^}]*)\} from '\.\/estado-par-captura\.mjs'/.exec(fonte);
    assert.ok(importEstado, `${nome}: importa estado-par-captura.mjs`);
    for (const nomeImport of ['conferirAntesDoGesto', 'gravarEstadoPosGestoLado']) {
      assert.ok(importEstado[1].includes(nomeImport), `${nome}: importa ${nomeImport}`);
    }
    assert.equal(importEstado[1].includes('gravarEstadoLado'), false, `${nome}: não importa gravarEstadoLado`);
    assert.equal(/\bgravarEstadoLado\s*\(/.test(fonte), false, `${nome}: não chama gravarEstadoLado`);
    assert.ok(fonte.includes(opcoes), `${nome}: semente pelo ${opcoes} de sidechat-apoio.mjs`);
    assert.ok(fonte.includes('conferirAntesDoGesto({'), `${nome}: confere o estado antes do gesto`);
    assert.ok(fonte.includes('gravarEstadoPosGestoLado({'), `${nome}: grava o metadado pós-gesto`);
    assert.ok(fonte.includes('antes: conferenciaAntes'), `${nome}: usa a conferência antes do gesto`);
    assert.ok(fonte.includes('roteiro: `b11f'), `${nome}: declara o roteiro do gesto`);
  }
});

test('b11f5/b11f8/b11f10: modo seco usa a mesma semente OPCOES_* (hash direto)', () => {
  const estudoB11f10 = Object.freeze({title: 'Lista de teste — limites', xopp: 'caderno-b11f10.xopp'});
  const casos = [
    {nome: 'b11f5', opcoes: OPCOES_SIDECHAT_LATERAL, extra: {},
      fiel: ['capturar-153-b11f5.mjs', 'lado', 'claro'], porte: ['provar-tauri-b11f5.mjs', 'lado', 'claro']},
    {nome: 'b11f8', opcoes: OPCOES_SIDECHAT_CHIP, extra: {},
      fiel: ['capturar-153-b11f8.mjs', 'lado', 'claro'], porte: ['provar-tauri-b11f8.mjs', 'lado', 'claro']},
    {nome: 'b11f10-passividade2', opcoes: OPCOES_RODADA_TRAVADA, extra: {rodada: null, estudo: estudoB11f10},
      fiel: ['capturar-153-b11f10.mjs', 'passividade2', 'claro'], porte: ['provar-tauri-b11f10.mjs', 'passividade2', 'claro']},
    {nome: 'b11f10-rodada', opcoes: OPCOES_RODADA_TRAVADA, extra: {estudo: estudoB11f10},
      fiel: ['capturar-153-b11f10.mjs', 'rodada', 'claro'], porte: ['provar-tauri-b11f10.mjs', 'rodada', 'claro']},
  ];
  for (const caso of casos) {
    comBase((base) => {
      for (const lado of ['fiel', 'porte']) {
        const esperado = montarEstadoTravado('mesa-limpa', {
          ...caso.opcoes, ...caso.extra, lado, raiz: path.join(base, `${caso.nome}-${lado}`), tema: 'claro',
          instanteMs: INSTANTE_CONGELADO_MS, cursoId: 'curso-b1', nomeCurso: 'Cálculo ILucas',
        });
        const r = rodarSeco(caso[lado]);
        assert.equal(r.status, 0, `${caso.nome} ${lado}: ${r.stderr}`);
        assert.equal(hashDe(r.stdout), esperado.hash, `${caso.nome} ${lado}: hash do modo seco = semente OPCOES_*`);
      }
    });
  }
});

test('b11f5/b11f8: espera pós-envio mede antesQtd e exige par novo, sem engolir timeout', () => {
  for (const nome of ['capturar-153-b11f5.mjs', 'capturar-153-b11f8.mjs']) {
    const fonte = readFileSync(path.join(SCRIPTS, nome), 'utf8');
    const idxAntes = fonte.indexOf('const antesQtd = Number(await cdp.avaliar(');
    const idxClique = fonte.indexOf("document.querySelector('#sidechat-send')?.click()");
    assert.ok(idxAntes >= 0, `${nome}: deve medir antesQtd`);
    assert.ok(idxAntes < idxClique, `${nome}: antesQtd é medido antes de clicar enviar`);
    assert.match(fonte, /msgs\.length >= \$\{antesQtd \+ 2\} && !ocupado/, `${nome}: exige o par novo de mensagens`);
    assert.doesNotMatch(fonte, /não em 45 s/, `${nome}: não engole timeout da espera pós-envio`);
    assert.match(fonte, /const liquidou = await cdp\.esperar\('turno do lateral liquidado'/, `${nome}: espera o turno do lateral liquidado sem .catch`);
  }
});

test('provar-tauri-b11f8: liquidação exige log da sonda e messages.length > antesQtd antes de fotografar/gravar', () => {
  const fonte = readFileSync(path.join(SCRIPTS, 'provar-tauri-b11f8.mjs'), 'utf8');
  assert.doesNotMatch(fonte, /d\.messages\.length >= 2/, 'sem a condição vacuosa da semente de 2 mensagens');
  assert.match(fonte, /\/turno do lateral liquidado\//, 'espera o log da sonda');
  const idxAntes = fonte.indexOf('const antesQtd = ');
  const idxSpawn = fonte.indexOf('const filho = lancarAppIsolado');
  assert.ok(idxAntes >= 0 && idxAntes < idxSpawn, 'antesQtd medido antes de lançar o app');
  assert.match(fonte, /mensagensLaterais\(\) > antesQtd/, 'exige messages.length > antesQtd');
  assert.match(fonte, /throw new Error\(`[^`]*não liquidou/, 'timeout falha alto, sem fotografar/gravar');
});

test('provar-tauri-b11f5: liquidação mede antesQtd real (> antesQtd), exige log da sonda e falha alto no timeout', () => {
  const fonte = readFileSync(path.join(SCRIPTS, 'provar-tauri-b11f5.mjs'), 'utf8');
  assert.doesNotMatch(fonte, /d\.messages\.length >= 2/, 'sem a condição vacuosa da semente de 2 mensagens');
  assert.doesNotMatch(fonte, /return false;/, 'timeout não devolve false em silêncio');
  assert.match(fonte, /\/turno do lateral liquidado\//, 'espera o log da sonda');
  assert.match(fonte, /clique de soltar/, 'mantém a espera do clique de soltar no detach');
  const idxAntes = fonte.indexOf('const antesQtd = mensagensLaterais();');
  const idxSpawn = fonte.indexOf('const filho = lancarAppIsolado');
  assert.ok(idxAntes >= 0 && idxAntes < idxSpawn, 'antesQtd medido antes de lançar o app');
  assert.match(fonte, /mensagensLaterais\(\) > antesQtd/, 'exige messages.length > antesQtd');
  assert.match(fonte, /throw new Error\(`[^`]*não liquidou/, 'timeout falha alto, sem fotografar/gravar');
});
