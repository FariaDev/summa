// @ts-check
/* Semente e roteiros da lista/prévia do Backup (telas backup-restaurar e
   backup-previa): caderno-vazio + backupPrevia semeia mesa-backup.json,
   destino fora do runtime com dois snapshots válidos e ledger; os dois lados
   dão o mesmo hash mesmo com raízes temporárias diferentes; os validadores
   aceitam o despejo esperado e recusam ausências nomeando recebido/esperado.
   Não abre o app nem toca dados reais. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {INSTANTE_CONGELADO_MS, conferirEstadoTravado, montarEstadoTravado} from '../scripts/semente-estado-travado.mjs';
import {TELAS} from '../scripts/par-telas/index.mjs';

const SNAP_RECENTE = 'snap-20261214T145900000Z-a1b2c3';
const SNAP_ANTIGA = 'snap-20261213T120000000Z-b4c5d6';
const MATERIAL_RECENTE = 'courses/Estudo (B.1)/Aula-sintetica.md';
const MATERIAL_ORIGEM = '/sintetico/Estudo (B.1)';
const ENTRADAS_RECENTE = ['backup-sintetico/nota.txt', 'config.json', MATERIAL_RECENTE, 'mesa-backup.json'];
const ENTRADAS_ANTIGA = ['backup-sintetico/nota-antiga.txt', 'config.json'];
const REAIS = /\/Users\/|\/Volumes\/|FariaDev/i;

function comBase(usar) {
  const base = mkdtempSync(path.join(tmpdir(), 'backup-previa-'));
  try {
    return usar(base);
  } finally {
    rmSync(base, {recursive: true, force: true});
  }
}

function ler(caminho) {
  return JSON.parse(readFileSync(caminho, 'utf8'));
}

function montar(raiz, destino, lado, tema = 'claro') {
  return montarEstadoTravado('caderno-vazio', {
    backupPrevia: true, destinoBackup: destino, lado, raiz, tema, instanteMs: INSTANTE_CONGELADO_MS,
  });
}

test('definicoes: backup-restaurar e backup-previa existem com destino temporario, escopo e validadores', () => {
  for (const nome of ['backup-restaurar', 'backup-previa']) {
    const def = TELAS[nome];
    assert.ok(def, `${nome}: tela ausente em scripts/par-telas/index.mjs; esperado definicao registrada`);
    assert.equal(def.id, nome);
    assert.equal(def.estado, 'caderno-vazio', `${nome}: estado sem semente B.7 (caderno-vazio)`);
    assert.equal(def.precisaDestinoBackup, true, `${nome}: precisaDestinoBackup`);
    assert.equal(def.opcoesEstado?.backupPrevia, true, `${nome}: opcoesEstado.backupPrevia`);
    assert.equal(def.escopo?.descricao, '#mesa-backup-panel', `${nome}: escopo`);
    assert.equal(typeof def.fiel, 'function', `${nome}: fluxo fiel`);
    assert.equal(typeof def.validar, 'function', `${nome}: validar`);
    assert.ok(Array.isArray(def.porte?.ops) && def.porte.ops.length > 0, `${nome}: porte.ops`);
    assert.ok(!def.porte.ops.includes('moveabs'), `${nome}: o runner move o ponteiro no fim`);
  }
});

test('semente backupPrevia: destino fora do runtime, dois snapshots validos, ledger e mesmo hash nos dois lados', () => {
  comBase((base) => {
    const destinoFiel = path.join(base, 'area-fiel', 'backup-destino');
    const destinoPorte = path.join(base, 'area-porte', 'backup-destino');
    const fiel = montar(path.join(base, 'runtime-fiel'), destinoFiel, 'fiel');
    const porte = montar(path.join(base, 'runtime-porte'), destinoPorte, 'porte');
    assert.ok(fiel.estado.mesaBackup, 'fiel: projecao sem mesaBackup; esperado mesa-backup.json semeado');
    assert.ok(porte.estado.mesaBackup, 'porte: projecao sem mesaBackup; esperado mesa-backup.json semeado');
    assert.equal(fiel.hash, porte.hash, 'hash fiel x porte com destinos temporarios diferentes');
    assert.equal(fiel.estado.mesaBackup.destination, '<destino:backup-destino>');
    assert.equal(porte.estado.mesaBackup.destination, '<destino:backup-destino>');
    assert.match(String(fiel.estado.mesaBackup.destinoConteudo), /^[0-9a-f]{64}$/);
    assert.equal(fiel.estado.mesaBackup.destinoConteudo, porte.estado.mesaBackup.destinoConteudo);
    for (const [lado, montado, destino, guarda] of [['fiel', fiel, destinoFiel, destinoFiel], ['porte', porte, destinoPorte, path.join(destinoPorte, 'Summa Nativo')]]) {
      assert.equal(conferirEstadoTravado({nome: 'caderno-vazio', lado, raiz: montado.raiz, hashDeclarado: fiel.hash}).ok, true, `${lado}: confere`);
      const config = ler(path.join(montado.raiz, 'mesa-backup.json'));
      assert.equal(config.destination, destino, `${lado}: mesa-backup.json aponta o destino`);
      assert.equal(path.relative(montado.raiz, destino).startsWith('..'), true, `${lado}: destino fora do runtime`);
      assert.deepEqual(readdirSync(path.join(guarda, 'snapshots')).sort(), [SNAP_ANTIGA, SNAP_RECENTE], `${lado}: snapshots`);
      const ledger = ler(path.join(guarda, 'ledger.json'));
      assert.equal(ledger.lastSnapshotId, SNAP_RECENTE);
      assert.equal(ledger.lastBackupAt, '2026-12-14T14:59:00.000Z');
      assert.equal(ledger.lastError, '');
      assert.equal(ledger.lastResult.snapshotId, SNAP_RECENTE);
      assert.deepEqual(ledger.auto, {attemptedAt: '', snapshotId: '', error: ''});
      assert.equal(ledger.gitError, '');
      assert.equal(ledger.gitAt, '');
      for (const [id, esperadas, motivo, criado] of [
        [SNAP_RECENTE, ENTRADAS_RECENTE, 'manual', '2026-12-14T14:59:00.000Z'],
        [SNAP_ANTIGA, ENTRADAS_ANTIGA, 'auto', '2026-12-13T12:00:00.000Z'],
      ]) {
        const dir = path.join(guarda, 'snapshots', id);
        assert.equal(statSync(dir).isDirectory(), true, `${lado}: snapshot ${id}`);
        const manifesto = ler(path.join(dir, 'manifest.json'));
        assert.equal(manifesto.format, 1);
        assert.equal(manifesto.id, id);
        assert.equal(manifesto.created, criado);
        assert.equal(manifesto.reason, motivo);
        assert.equal(manifesto.policy.binaries, 'include');
        assert.equal(manifesto.policy.externalAllowlist, 0, `${lado}: sem allowlist externa (config dentro do runtime)`);
        assert.deepEqual(manifesto.entries.map((entrada) => entrada.path), esperadas);
        if (id === SNAP_RECENTE) {
          assert.equal(manifesto.materials.length, 1, `${lado}: manifesto lista a materia da versao`);
          assert.deepEqual(manifesto.materials[0], {
            courseId: 'curso-b1', name: 'Estudo (B.1)', archiveBase: 'courses/Estudo (B.1)',
            sourceDir: MATERIAL_ORIGEM, sourceReal: MATERIAL_ORIGEM,
          }, `${lado}: grupo de material da previa`);
          const materia = manifesto.entries.find((entrada) => entrada.path === MATERIAL_RECENTE);
          assert.equal(materia.kind, 'material', `${lado}: entrada de material`);
          assert.equal(materia.courseId, 'curso-b1', `${lado}: courseId da entrada de material`);
          assert.equal(path.extname(MATERIAL_RECENTE), '.md', `${lado}: material .md fora do passeio .pdf/.xopp da projecao`);
          const configSnapshot = readFileSync(path.join(dir, 'data', 'config.json'), 'utf8');
          assert.ok(configSnapshot.includes(MATERIAL_ORIGEM), `${lado}: config do snapshot cita a origem do material (materialsChanges)`);
        } else {
          assert.deepEqual(manifesto.materials, [], `${lado}: versao antiga sem materiais`);
        }
        assert.equal(manifesto.counts.entries, manifesto.entries.length);
        let total = 0;
        for (const entrada of manifesto.entries) {
          const arquivo = path.join(dir, 'data', ...entrada.path.split('/'));
          assert.equal(existsSync(arquivo), true, `${lado}: dado ${entrada.path}`);
          const bytes = readFileSync(arquivo);
          assert.equal(bytes.length, entrada.bytes, `${lado}: bytes de ${entrada.path}`);
          assert.equal(createHash('sha256').update(bytes).digest('hex'), entrada.sha256, `${lado}: sha256 de ${entrada.path}`);
          assert.equal(REAIS.exec(bytes.toString('utf8')), null, `${lado}: dado sintetico em ${entrada.path}`);
          total += entrada.bytes;
        }
        assert.equal(manifesto.counts.bytes, total);
        assert.deepEqual(ler(path.join(dir, 'excluded.json')), {excluded: [], warnings: []});
        assert.equal(REAIS.exec(readFileSync(path.join(dir, 'manifest.json'), 'utf8')), null, `${lado}: manifesto sem dado real`);
      }
      const recente = ler(path.join(guarda, 'snapshots', SNAP_RECENTE, 'manifest.json'));
      const existentes = recente.entries.filter((entrada) => existsSync(path.join(montado.raiz, ...entrada.path.split('/')))).map((entrada) => entrada.path);
      const novos = recente.entries.filter((entrada) => !existsSync(path.join(montado.raiz, ...entrada.path.split('/')))).map((entrada) => entrada.path);
      assert.deepEqual(existentes, ['config.json', 'mesa-backup.json'], `${lado}: substituidos da previa`);
      assert.deepEqual(novos, ['backup-sintetico/nota.txt', MATERIAL_RECENTE], `${lado}: novos da previa`);
    }
  });
});

test('validadores backup-restaurar e backup-previa: aceitam o despejo esperado e recusam ausencias com recebido/esperado', () => {
  comBase((base) => {
    const destino = path.join(base, 'backup-destino');
    montar(path.join(base, 'runtime-fiel'), destino, 'fiel');
    const restaurar = TELAS['backup-restaurar'];
    const previa = TELAS['backup-previa'];
    assert.ok(restaurar && previa, 'telas backup-restaurar/backup-previa ausentes');
    const recente = ler(path.join(destino, 'snapshots', SNAP_RECENTE, 'manifest.json'));
    const antiga = ler(path.join(destino, 'snapshots', SNAP_ANTIGA, 'manifest.json'));
    const fmt = (bytes) => `${bytes} B`;
    const metaRecente = `${SNAP_RECENTE} · manual · ${recente.counts.entries} arquivos · ${fmt(recente.counts.bytes)}`;
    const metaAntiga = `${SNAP_ANTIGA} · automático · ${antiga.counts.entries} arquivos · ${fmt(antiga.counts.bytes)}`;
    const dialogo = 'body>dialog:nth-of-type(1)';
    const secao = `${dialogo}>form:nth-of-type(1)>div:nth-of-type(2)>div:nth-of-type(2)>section:nth-of-type(2)`;
    const linhas = [
      {caminho: 'body', tag: 'body', texto: '', attrs: {}},
      {caminho: dialogo, tag: 'dialog', texto: '', attrs: {id: 'mesa-backup-panel'}},
      {caminho: `${dialogo}>form:nth-of-type(1)>div:nth-of-type(1)>h2:nth-of-type(1)`, tag: 'h2', texto: 'Backup e compartilhar', attrs: {}},
      {caminho: `${secao}>h3:nth-of-type(1)`, tag: 'h3', texto: 'Restaurar uma versão', attrs: {}},
      {caminho: `${secao}>p:nth-of-type(1)`, tag: 'p', texto: 'Confira os arquivos e materiais antes de restaurar. A Summa preserva uma cópia do estado anterior.', attrs: {}},
      {caminho: `${secao}>div:nth-of-type(1)>button:nth-of-type(1)`, tag: 'button', texto: 'Ver versões', attrs: {}},
      {caminho: `${secao}>ul:nth-of-type(1)`, tag: 'ul', texto: '', attrs: {'aria-label': 'Versões do backup'}},
      {caminho: `${secao}>ul:nth-of-type(1)>li:nth-of-type(1)>span:nth-of-type(1)>span:nth-of-type(1)`, tag: 'span', texto: metaRecente, attrs: {}},
      {caminho: `${secao}>ul:nth-of-type(1)>li:nth-of-type(2)>span:nth-of-type(1)>span:nth-of-type(1)`, tag: 'span', texto: metaAntiga, attrs: {}},
      {caminho: `${secao}>ul:nth-of-type(1)>li:nth-of-type(1)>button:nth-of-type(1)`, tag: 'button', texto: 'Conferir', attrs: {}},
      {caminho: `${secao}>ul:nth-of-type(1)>li:nth-of-type(1)>button:nth-of-type(2)`, tag: 'button', texto: 'Prévia', attrs: {}},
    ];
    restaurar.validar(linhas, {lado: 'fiel'});
    assert.throws(() => restaurar.validar([linhas[0]], {lado: 'fiel'}), (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message));
    const semLista = linhas.filter((linha) => linha.attrs?.['aria-label'] !== 'Versões do backup');
    assert.throws(() => restaurar.validar(semLista, {lado: 'porte'}), (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message));
    const caixa = `${secao}>div:nth-of-type(2)`;
    const comPrevia = [
      ...linhas,
      {caminho: caixa, tag: 'div', texto: '', attrs: {role: 'region', 'aria-label': 'Prévia da restauração'}},
      {caminho: `${caixa}>strong:nth-of-type(1)`, tag: 'strong', texto: 'Prévia de 14/12/2026, 14:59 (hoje)', attrs: {}},
      {caminho: `${caixa}>span:nth-of-type(1)`, tag: 'span', texto: `${recente.counts.entries} arquivos · ${fmt(recente.counts.bytes)} · 2 substituído(s) · 2 novo(s)`, attrs: {}},
      {caminho: `${caixa}>span:nth-of-type(2)`, tag: 'span', texto: 'Materiais da versão (as pastas originais são preservadas):', attrs: {}},
      {caminho: `${caixa}>ul:nth-of-type(1)>li:nth-of-type(1)>b:nth-of-type(1)`, tag: 'b', texto: 'Estudo (B.1)', attrs: {}},
      {caminho: `${caixa}>ul:nth-of-type(1)>li:nth-of-type(1)`, tag: 'li', texto: '· 1 arquivo · origem ausente', attrs: {}},
      {caminho: `${caixa}>label:nth-of-type(1)`, tag: 'label', texto: 'Usar as cópias restauradas (a pasta original não é tocada)', attrs: {}},
      {caminho: `${caixa}>label:nth-of-type(1)>input:nth-of-type(1)`, tag: 'input', texto: '', attrs: {id: 'mesa-bkp-remap', value: 'on'}},
      {caminho: `${caixa}>details:nth-of-type(1)>summary:nth-of-type(1)`, tag: 'summary', texto: 'Detalhes', attrs: {}},
      {caminho: `${caixa}>div:nth-of-type(1)>button:nth-of-type(1)`, tag: 'button', texto: 'Restaurar agora', attrs: {}},
      {caminho: `${dialogo}>form:nth-of-type(1)>div:nth-of-type(3)>span:nth-of-type(1)`, tag: 'span', texto: 'Confira a prévia antes de confirmar.', attrs: {}},
    ];
    previa.validar(comPrevia, {lado: 'porte'});
    assert.throws(() => previa.validar(linhas, {lado: 'fiel'}), (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message));
    const semAplicar = comPrevia.filter((linha) => linha.texto !== 'Restaurar agora');
    assert.throws(() => previa.validar(semAplicar, {lado: 'fiel'}), (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message));
    const semMateriais = comPrevia.filter((linha) => !String(linha.texto).includes('Materiais da versão') && !String(linha.texto).includes('Estudo (B.1)') && !String(linha.texto).includes('origem ausente') && linha.attrs?.id !== 'mesa-bkp-remap' && !String(linha.texto).includes('Usar as cópias restauradas'));
    assert.throws(() => previa.validar(semMateriais, {lado: 'porte'}), (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message));
    const semRemap = comPrevia.filter((linha) => linha.attrs?.id !== 'mesa-bkp-remap');
    assert.throws(() => previa.validar(semRemap, {lado: 'fiel'}), (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message));
    const comConfig = [...comPrevia, {caminho: `${caixa}>label:nth-of-type(2)`, tag: 'label', texto: 'Restaurar também minhas configurações e matérias', attrs: {}}];
    assert.throws(() => previa.validar(comConfig, {lado: 'fiel'}), (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message));
    const marcadores = ['Plano · agora', 'Caderno 1', 'Simulado sintético B.7'];
    for (const [tela, def, boas, lado] of [
      ['backup-restaurar', restaurar, linhas, 'fiel'],
      ['backup-previa', previa, comPrevia, 'porte'],
    ]) {
      for (const tema of ['claro', 'escuro']) {
        for (const marcador of marcadores) {
          const b7 = {caminho: 'body>header:nth-of-type(1)>div:nth-of-type(1)>span:nth-of-type(1)', tag: 'span', texto: marcador, attrs: {}};
          assert.throws(() => def.validar(boas, {lado, todas: [...boas, b7], tema}),
            (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message),
            `${tela}: recusa marcador B.7 ${JSON.stringify(marcador)} em todas (${tema})`);
        }
        const selo = {caminho: 'body>header:nth-of-type(1)>button:nth-of-type(2)', tag: 'button', texto: '1', attrs: {id: 'review-count'}};
        assert.throws(() => def.validar(boas, {lado, todas: [...boas, selo], tema}),
          (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message),
          `${tela}: recusa selo Caderno 1 (${tema})`);
      }
    }
  });
});
