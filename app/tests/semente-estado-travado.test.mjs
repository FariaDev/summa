// @ts-check
/* Estado travado compartilhado (prova sem semente): o mesmo preset dá o
   mesmo hash nos dois lados; mudar dado muda o hash; ordem de chaves não
   muda; o comparador de par recusa e falha nomeando os dois hashes sem
   gerar RESULTADO quando os hashes não batem com o declarado. */
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

import {
  CAMPOS_DE_BOOT, INSTANTE_CONGELADO_MS, NOMES_ESTADO_TRAVADO, TEXTO_PDF_NOTES_VAZIO,
  conferirEstadoTravado, hashEstadoAtual, hashEstadoDados, metadadoDoPar, montarEstadoTravado,
} from '../scripts/semente-estado-travado.mjs';

const RAIZ_TAURI = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const COMPARADOR = path.join(RAIZ_TAURI, 'scripts', 'estrutural-comparar.mjs');
const INSTANTE = INSTANTE_CONGELADO_MS;

function comBase(usar) {
  const base = mkdtempSync(path.join(tmpdir(), 'estado-travado-'));
  try {
    return usar(base);
  } finally {
    rmSync(base, {recursive: true, force: true});
  }
}

test('preset produz o mesmo hash nos dois lados e confere no disco', () => {
  for (const nome of NOMES_ESTADO_TRAVADO) {
    comBase((base) => {
      const fiel = montarEstadoTravado(nome, {lado: 'fiel', raiz: path.join(base, 'fiel'), tema: 'claro', instanteMs: INSTANTE});
      const porte = montarEstadoTravado(nome, {lado: 'porte', raiz: path.join(base, 'porte'), tema: 'escuro', instanteMs: INSTANTE});
      assert.equal(fiel.hash, porte.hash, `${nome}: hash fiel x porte`);
      assert.match(fiel.hash, /^[0-9a-f]{64}$/, `${nome}: sha256 hex`);
      const cf = conferirEstadoTravado({nome, lado: 'fiel', raiz: fiel.raiz, hashDeclarado: fiel.hash});
      const cp = conferirEstadoTravado({nome, lado: 'porte', raiz: porte.raiz, hashDeclarado: porte.hash});
      assert.equal(cf.ok, true, `${nome}: fiel confere (${cf.divergencias.join('; ')})`);
      assert.equal(cp.ok, true, `${nome}: porte confere (${cp.divergencias.join('; ')})`);
    });
  }
});

test('instante fixo por parâmetro: mesmo instante repete; instante diferente muda o hash', () => {
  comBase((base) => {
    const a = montarEstadoTravado('revisao-b7a', {lado: 'fiel', raiz: path.join(base, 'a'), instanteMs: INSTANTE});
    const b = montarEstadoTravado('revisao-b7a', {lado: 'fiel', raiz: path.join(base, 'b'), instanteMs: INSTANTE});
    const c = montarEstadoTravado('revisao-b7a', {lado: 'fiel', raiz: path.join(base, 'c'), instanteMs: INSTANTE + 24 * 60 * 60 * 1000});
    assert.equal(a.hash, b.hash);
    assert.notEqual(a.hash, c.hash);
  });
});

test('mudar um dado muda o hash e reprova a conferência', () => {
  comBase((base) => {
    const montado = montarEstadoTravado('plano-congelado', {lado: 'fiel', raiz: path.join(base, 'fiel'), instanteMs: INSTANTE});
    const caminhoDesk = path.join(montado.raiz, 'desk.json');
    const desk = JSON.parse(readFileSync(caminhoDesk, 'utf8'));
    desk.studyPlan.tasks[1].text = 'Outra tarefa';
    writeFileSync(caminhoDesk, `${JSON.stringify(desk, null, 2)}\n`);
    const conferido = conferirEstadoTravado({nome: 'plano-congelado', lado: 'fiel', raiz: montado.raiz, hashDeclarado: montado.hash});
    assert.equal(conferido.ok, false);
    assert.notEqual(conferido.hash, montado.hash);
    assert.ok(conferido.divergencias.some((d) => d.includes(conferido.hash) && d.includes(montado.hash)));
  });
});

test('ordem de chaves não muda o hash', () => {
  const a = {versao: 1, cursoId: 'curso-b1', studyPlan: {tasks: [{id: 'a', text: 'b'}], notes: ''}};
  const b = {studyPlan: {notes: '', tasks: [{text: 'b', id: 'a'}]}, cursoId: 'curso-b1', versao: 1};
  assert.equal(hashEstadoDados(a), hashEstadoDados(b));
  assert.notEqual(hashEstadoDados(a), hashEstadoDados({...b, cursoId: 'outro'}));
  comBase((base) => {
    const montado = montarEstadoTravado('plano-congelado', {lado: 'porte', raiz: path.join(base, 'porte'), instanteMs: INSTANTE});
    const caminhoEstado = path.join(montado.raiz, 'estado.json');
    const estado = JSON.parse(readFileSync(caminhoEstado, 'utf8'));
    const invertido = Object.fromEntries(Object.entries(estado).reverse());
    writeFileSync(caminhoEstado, `${JSON.stringify(invertido, null, 2)}\n`);
    const conferido = conferirEstadoTravado({nome: 'plano-congelado', lado: 'porte', raiz: montado.raiz, hashDeclarado: montado.hash});
    assert.equal(conferido.ok, true);
    assert.equal(conferido.hash, montado.hash);
  });
});

test('pdf-notes.json vazio tem um formato só nos dois lados', () => {
  comBase((base) => {
    const fiel = montarEstadoTravado('mesa-limpa', {lado: 'fiel', raiz: path.join(base, 'fiel'), instanteMs: INSTANTE});
    const porte = montarEstadoTravado('mesa-limpa', {lado: 'porte', raiz: path.join(base, 'porte'), instanteMs: INSTANTE});
    assert.equal(readFileSync(path.join(fiel.raiz, 'pdf-notes.json'), 'utf8'), TEXTO_PDF_NOTES_VAZIO);
    assert.equal(readFileSync(path.join(porte.raiz, 'estudo', 'pdf-notes.json'), 'utf8'), TEXTO_PDF_NOTES_VAZIO);
  });
});

test('comparador de par: hash diferente do declarado FALHA nomeando os dois hashes e não gera RESULTADO', () => {
  comBase((base) => {
    const fiel = path.join(base, 'fiel.json');
    const porte = path.join(base, 'porte.json');
    const relatorio = path.join(base, 'resultado.txt');
    const estado = path.join(base, 'estado.json');
    const despejo = {locale: 'pt-BR', linhas: []};
    writeFileSync(fiel, JSON.stringify(despejo));
    writeFileSync(porte, JSON.stringify(despejo));
    const hashBom = 'a'.repeat(64);
    const hashRuim = 'b'.repeat(64);
    writeFileSync(estado, JSON.stringify({
      estado: 'plano-congelado', hashDeclarado: hashBom, hashFiel: hashBom, hashPorte: hashRuim, valido: false,
    }));
    const r = spawnSync(process.execPath, [COMPARADOR, fiel, porte, relatorio, '', '', estado], {encoding: 'utf8'});
    assert.equal(r.status, 1);
    assert.match(r.stderr, /ERRO_ESTADO_TRAVADO/);
    assert.ok(r.stderr.includes(hashBom), 'stderr nomeia o hash declarado');
    assert.ok(r.stderr.includes(hashRuim), 'stderr nomeia o hash divergente');
    assert.equal(existsSync(relatorio), false, 'sem RESULTADO quando o estado não confere');
  });
});

test('comparador de par: sem metadado recusa; com hashes iguais gera relatório com o hash', () => {
  comBase((base) => {
    const fiel = path.join(base, 'fiel.json');
    const porte = path.join(base, 'porte.json');
    const relatorio = path.join(base, 'resultado.txt');
    const estado = path.join(base, 'estado.json');
    const despejo = {locale: 'pt-BR', linhas: []};
    writeFileSync(fiel, JSON.stringify(despejo));
    writeFileSync(porte, JSON.stringify(despejo));
    const sem = spawnSync(process.execPath, [COMPARADOR, fiel, porte, relatorio], {encoding: 'utf8'});
    assert.equal(sem.status, 1);
    assert.match(sem.stderr, /ERRO_ESTADO_TRAVADO/);
    assert.equal(existsSync(relatorio), false);
    const hash = 'c'.repeat(64);
    writeFileSync(estado, JSON.stringify({
      estado: 'plano-congelado', hashDeclarado: hash, hashFiel: hash, hashPorte: hash, valido: true,
    }));
    const ok = spawnSync(process.execPath, [COMPARADOR, fiel, porte, relatorio, '', '', estado], {encoding: 'utf8'});
    assert.equal(ok.status, 0, ok.stderr);
    const texto = readFileSync(relatorio, 'utf8');
    assert.match(texto, /^estado: plano-congelado/m);
    assert.ok(texto.includes(`hashEstado: ${hash}`), 'relatório imprime o hash do estado');
  });
});

test('preset plano-com-prova-b11f6 declara a tarefa e a prova em +3 dias do instante', () => {
  comBase((base) => {
    const montado = montarEstadoTravado('plano-com-prova-b11f6', {lado: 'fiel', raiz: path.join(base, 'fiel'), instanteMs: INSTANTE});
    const plano = montado.estado.studyPlan;
    assert.equal(plano.tasks.length, 1);
    assert.equal(plano.exams.length, 1);
    assert.equal(plano.exams[0].id, 'prova-b11f6');
    const d = new Date(INSTANTE + 3 * 24 * 60 * 60 * 1000);
    const esperado = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    assert.equal(plano.exams[0].date, esperado);
  });
});

test('par com dado alterado no porte: metadado sai inválido, o comparador FALHA com os dois hashes e não grava RESULTADO', () => {
  comBase((base) => {
    const nome = 'plano-congelado';
    const fiel = montarEstadoTravado(nome, {lado: 'fiel', raiz: path.join(base, 'fiel'), instanteMs: INSTANTE});
    const porte = montarEstadoTravado(nome, {lado: 'porte', raiz: path.join(base, 'porte'), instanteMs: INSTANTE});
    const caminhoPorte = path.join(porte.raiz, 'estado.json');
    const estadoPorte = JSON.parse(readFileSync(caminhoPorte, 'utf8'));
    estadoPorte.studyPlan.tasks[0].text = 'tarefa mexida depois do preset';
    writeFileSync(caminhoPorte, JSON.stringify(estadoPorte));
    const ladoFiel = {hashDeclarado: fiel.hash, conferencia: conferirEstadoTravado({nome, lado: 'fiel', raiz: fiel.raiz, hashDeclarado: fiel.hash})};
    const ladoPorte = {conferencia: conferirEstadoTravado({nome, lado: 'porte', raiz: porte.raiz, hashDeclarado: porte.hash})};
    const meta = metadadoDoPar(nome, ladoFiel, ladoPorte);
    assert.equal(meta.valido, false);
    assert.equal(meta.hashFiel, fiel.hash);
    assert.notEqual(meta.hashPorte, fiel.hash);
    const despejo = path.join(base, 'despejo.json');
    writeFileSync(despejo, JSON.stringify({locale: 'pt-BR', linhas: []}));
    const caminhoEstado = path.join(base, 'estado-par.json');
    writeFileSync(caminhoEstado, JSON.stringify(meta));
    const relatorio = path.join(base, 'resultado.txt');
    const r = spawnSync(process.execPath, [COMPARADOR, despejo, despejo, relatorio, '', '', caminhoEstado], {encoding: 'utf8'});
    assert.equal(r.status, 1);
    assert.match(r.stderr, /ERRO_ESTADO_TRAVADO/);
    assert.ok(r.stderr.includes(meta.hashFiel) && r.stderr.includes(meta.hashPorte), r.stderr);
    assert.equal(existsSync(relatorio), false, 'sem RESULTADO quando um lado mudou de dado');
  });
});

test('regressão (captura real 17/12): pasta livros/ no porte entra no hash sem estourar e muda o hash', () => {
  comBase((base) => {
    const nome = 'plano-congelado';
    const porte = montarEstadoTravado(nome, {lado: 'porte', raiz: path.join(base, 'porte'), instanteMs: INSTANTE});
    mkdirSync(path.join(porte.raiz, 'livros', 'livro-1'), {recursive: true});
    writeFileSync(path.join(porte.raiz, 'livros', 'livro-1', 'indice.json'), '{"titulo":"Sintético"}\n');
    const c = conferirEstadoTravado({nome, lado: 'porte', raiz: porte.raiz, hashDeclarado: porte.hash});
    assert.match(c.hash, /^[0-9a-f]{64}$/);
    assert.notEqual(c.hash, porte.hash, 'livro novo no disco muda o hash');
  });
});

/** Simula a gravação de boot do fiel (`statistics.cjs:359`): `meta.frozen` no `study-stats.json` do lado. */
function gravarFrozenDeBoot(raiz, frozen) {
  /* Busca em node, não `find`: no Windows `find` é outro programa (CI 50009766198). */
  const achado = readdirSync(raiz, {recursive: true}).map(String).filter((rel) => path.basename(rel) === 'study-stats.json')
    .map((rel) => path.join(raiz, rel))[0];
  assert.ok(achado, `study-stats.json ausente sob ${raiz}`);
  const stats = JSON.parse(readFileSync(achado, 'utf8'));
  stats.meta.frozen = frozen;
  writeFileSync(achado, JSON.stringify(stats));
}

function parDepoisDoBoot(base, frozenFiel, frozenPorte) {
  const nome = 'plano-congelado';
  const fiel = montarEstadoTravado(nome, {lado: 'fiel', raiz: path.join(base, 'fiel'), instanteMs: INSTANTE});
  const porte = montarEstadoTravado(nome, {lado: 'porte', raiz: path.join(base, 'porte'), instanteMs: INSTANTE});
  gravarFrozenDeBoot(fiel.raiz, frozenFiel);
  gravarFrozenDeBoot(porte.raiz, frozenPorte);
  const ladoFiel = {hashDeclarado: fiel.hash, conferencia: conferirEstadoTravado({nome, lado: 'fiel', raiz: fiel.raiz, hashDeclarado: fiel.hash})};
  const ladoPorte = {conferencia: conferirEstadoTravado({nome, lado: 'porte', raiz: porte.raiz, hashDeclarado: porte.hash})};
  return {fiel, meta: metadadoDoPar(nome, ladoFiel, ladoPorte)};
}

test('campo de boot (Duet 17/12 04:25): meta.frozen gravado igual nos dois lados não muda o hash declarado', () => {
  assert.deepEqual([...CAMPOS_DE_BOOT], ['studyStats.meta.frozen', 'conversations[].delivery',
    'conversations[].messages', 'conversations[].nativeEstablished', 'conversations[].nativeTurns',
    'free.workspaces[].nativePath', 'free.workspaces[].rev', 'free.workspaces[].updatedAt']);
  comBase((base) => {
    const {fiel, meta} = parDepoisDoBoot(base, false, false);
    assert.equal(meta.hashFiel, fiel.hash);
    assert.equal(meta.hashPorte, fiel.hash);
    assert.deepEqual(meta.divergenciaBoot, []);
    assert.equal(meta.valido, true);
  });
});

test('campo de boot: porte grava meta.frozen diferente do fiel, o par sai inválido e o comparador nomeia o campo', () => {
  comBase((base) => {
    const {fiel, meta} = parDepoisDoBoot(base, false, true);
    assert.equal(meta.hashPorte, fiel.hash, 'o campo de boot fica fora do hash declarado');
    assert.equal(meta.valido, false);
    assert.deepEqual(meta.divergenciaBoot, ['studyStats.meta.frozen: fiel=false porte=true']);
    const despejo = path.join(base, 'despejo.json');
    writeFileSync(despejo, JSON.stringify({locale: 'pt-BR', linhas: []}));
    const caminhoEstado = path.join(base, 'estado-par.json');
    writeFileSync(caminhoEstado, JSON.stringify(meta));
    const relatorio = path.join(base, 'resultado.txt');
    const r = spawnSync(process.execPath, [COMPARADOR, despejo, despejo, relatorio, '', '', caminhoEstado], {encoding: 'utf8'});
    assert.equal(r.status, 1);
    assert.match(r.stderr, /ERRO_ESTADO_TRAVADO/);
    assert.match(r.stderr, /camposDeBoot=.*studyStats\.meta\.frozen/);
    assert.equal(existsSync(relatorio), false);
  });
});

test('preset plano-congelado: tarefa sem pdf vai com page 0, como os dois apps gravam no boot', () => {
  comBase((base) => {
    const fiel = montarEstadoTravado('plano-congelado', {lado: 'fiel', raiz: path.join(base, 'fiel'), instanteMs: INSTANTE});
    const tarefas = fiel.estado.studyPlan.tasks.filter((tarefa) => !tarefa.pdf);
    assert.ok(tarefas.length > 0);
    assert.deepEqual(tarefas.map((tarefa) => tarefa.page), tarefas.map(() => 0));
  });
});

function caminhoStatsDe(montado) {
  return path.join(montado.raiz, montado.lado === 'fiel' ? 'study-stats.json' : 'estudo/study-stats.json');
}

function gravarPromptsStats(montado, prompts) {
  const caminho = caminhoStatsDe(montado);
  const stats = JSON.parse(readFileSync(caminho, 'utf8'));
  stats.prompts = prompts;
  writeFileSync(caminho, `${JSON.stringify(stats, null, 1)}\n`);
}

function promptsProjetados(montado) {
  return conferirEstadoTravado({nome: montado.nome, lado: montado.lado, raiz: montado.raiz, hashDeclarado: montado.hash})
    .projecao.studyStats.prompts;
}

test('plano-congelado: ids determinísticos semente-b7-0..3 preservados e hash declarado de volta a 0c821cea…', () => {
  comBase((base) => {
    const fiel = montarEstadoTravado('plano-congelado', {lado: 'fiel', raiz: path.join(base, 'fiel'), instanteMs: INSTANTE});
    const porte = montarEstadoTravado('plano-congelado', {lado: 'porte', raiz: path.join(base, 'porte'), instanteMs: INSTANTE});
    assert.equal(fiel.hash, porte.hash, 'plano-congelado: hash fiel x porte');
    const ids = ['semente-b7-0', 'semente-b7-1', 'semente-b7-2', 'semente-b7-3'];
    assert.deepEqual(fiel.estado.studyStats.prompts.map((/** @type {any} */ p) => p.id), ids, 'ids determinísticos preservados no fiel');
    assert.deepEqual(porte.estado.studyStats.prompts.map((/** @type {any} */ p) => p.id), ids, 'ids determinísticos preservados no porte');
    assert.equal(fiel.hash, '0c821ceaf968a361632bb3af6dd8047316e9596c64cf3a22a28d0dfcd959de45',
      'hash declarado de plano-congelado volta a 0c821cea…');
  });
});

test('studyStats.prompts[].id: UUID aleatório dos dois lados normaliza no hash e prompts: [] fica idêntico', () => {
  comBase((base) => {
    const opcoes = {instanteMs: INSTANTE, estudoStats: 'iniciado-congelado'};
    const fiel = montarEstadoTravado('mesa-limpa', {...opcoes, lado: 'fiel', raiz: path.join(base, 'fiel')});
    const porte = montarEstadoTravado('mesa-limpa', {...opcoes, lado: 'porte', raiz: path.join(base, 'porte')});
    assert.equal(fiel.hash, porte.hash);
    assert.deepEqual(fiel.estado.studyStats.prompts, [], 'prompts: [] continua idêntico no fiel');
    assert.deepEqual(porte.estado.studyStats.prompts, [], 'prompts: [] continua idêntico no porte');
    const hf0 = hashEstadoAtual({nome: 'mesa-limpa', lado: 'fiel', raiz: fiel.raiz});
    const hp0 = hashEstadoAtual({nome: 'mesa-limpa', lado: 'porte', raiz: porte.raiz});
    assert.equal(hf0, fiel.hash, 'prompts: [] preserva o hash declarado no fiel');
    assert.equal(hp0, porte.hash, 'prompts: [] preserva o hash declarado no porte');
    const basePrompt = {day: 20800, courseId: 'curso-b1', engine: 'opencode', model: 'fake', attempt: 1};
    gravarPromptsStats(fiel, [{...basePrompt, id: '11111111-1111-4111-8111-111111111111'}]);
    gravarPromptsStats(porte, [{...basePrompt, id: '22222222-2222-4222-8222-222222222222'}]);
    const hf1 = hashEstadoAtual({nome: 'mesa-limpa', lado: 'fiel', raiz: fiel.raiz});
    const hp1 = hashEstadoAtual({nome: 'mesa-limpa', lado: 'porte', raiz: porte.raiz});
    assert.equal(hf1, hp1, 'UUIDs diferentes nos dois lados → mesmo hash');
    assert.deepEqual(promptsProjetados(fiel).map((/** @type {any} */ p) => p.id), ['<uuid>'], 'UUID vira marcador fixo');
    assert.notEqual(hf1, fiel.hash, 'prompt novo muda o hash');
    assert.equal(conferirEstadoTravado({nome: 'mesa-limpa', lado: 'fiel', raiz: fiel.raiz, hashDeclarado: fiel.hash}).ok, false,
      'hash declarado da semente não confere mais depois do gesto');
    gravarPromptsStats(porte, [{...basePrompt, id: '33333333-3333-4333-8333-333333333333', model: 'outro-modelo'}]);
    assert.notEqual(
      hashEstadoAtual({nome: 'mesa-limpa', lado: 'fiel', raiz: fiel.raiz}),
      hashEstadoAtual({nome: 'mesa-limpa', lado: 'porte', raiz: porte.raiz}),
      'só o id normaliza; outro campo do prompt continua mudando o hash',
    );
    gravarPromptsStats(porte, [{...basePrompt, id: 'AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA'}]);
    assert.equal(
      hashEstadoAtual({nome: 'mesa-limpa', lado: 'fiel', raiz: fiel.raiz}),
      hashEstadoAtual({nome: 'mesa-limpa', lado: 'porte', raiz: porte.raiz}),
      'UUID maiúsculo também normaliza (regex /i)',
    );
  });
});

test('studyStats.prompts[].id não-UUID: preservado, diverge entre os lados e entra no hash', () => {
  comBase((base) => {
    const opcoes = {instanteMs: INSTANTE, estudoStats: 'iniciado-congelado'};
    const fiel = montarEstadoTravado('mesa-limpa', {...opcoes, lado: 'fiel', raiz: path.join(base, 'fiel')});
    const porte = montarEstadoTravado('mesa-limpa', {...opcoes, lado: 'porte', raiz: path.join(base, 'porte')});
    const basePrompt = {day: 20800, courseId: 'curso-b1', engine: 'opencode', model: 'fake', attempt: 1};
    gravarPromptsStats(fiel, [{...basePrompt, id: 'semente-b7-0'}]);
    gravarPromptsStats(porte, [{...basePrompt, id: 'semente-b7-0'}]);
    assert.deepEqual(promptsProjetados(fiel).map((/** @type {any} */ p) => p.id), ['semente-b7-0'],
      'ID determinístico não é substituído por <uuid>');
    assert.equal(
      hashEstadoAtual({nome: 'mesa-limpa', lado: 'fiel', raiz: fiel.raiz}),
      hashEstadoAtual({nome: 'mesa-limpa', lado: 'porte', raiz: porte.raiz}),
      'mesmo ID determinístico nos dois lados → mesmo hash',
    );
    gravarPromptsStats(porte, [{...basePrompt, id: 'semente-b7-1'}]);
    assert.notEqual(
      hashEstadoAtual({nome: 'mesa-limpa', lado: 'fiel', raiz: fiel.raiz}),
      hashEstadoAtual({nome: 'mesa-limpa', lado: 'porte', raiz: porte.raiz}),
      'IDs não-UUID diferentes divergem no hash',
    );
  });
});

test('studyStats.prompts: ordem e quantidade entram no hash', () => {
  comBase((base) => {
    const opcoes = {instanteMs: INSTANTE, estudoStats: 'iniciado-congelado'};
    const fiel = montarEstadoTravado('mesa-limpa', {...opcoes, lado: 'fiel', raiz: path.join(base, 'fiel')});
    const porte = montarEstadoTravado('mesa-limpa', {...opcoes, lado: 'porte', raiz: path.join(base, 'porte')});
    const p1 = {id: '11111111-1111-4111-8111-111111111111', day: 20800, courseId: 'curso-b1', engine: 'opencode', model: 'fake', attempt: 1};
    const p2 = {id: '22222222-2222-4222-8222-222222222222', day: 20799, courseId: 'curso-b1', engine: 'opencode', model: 'fake', attempt: 2};
    const p3 = {id: '33333333-3333-4333-8333-333333333333', day: 20798, courseId: 'curso-b1', engine: 'opencode', model: 'fake', attempt: 3};
    gravarPromptsStats(fiel, [p1, p2]);
    gravarPromptsStats(porte, [
      {...p1, id: '44444444-4444-4444-8444-444444444444'},
      {...p2, id: '55555555-5555-4555-8555-555555555555'},
    ]);
    const hf = hashEstadoAtual({nome: 'mesa-limpa', lado: 'fiel', raiz: fiel.raiz});
    const hp = hashEstadoAtual({nome: 'mesa-limpa', lado: 'porte', raiz: porte.raiz});
    assert.equal(hf, hp, 'mesma ordem e quantidade com UUIDs diferentes → mesmo hash');
    assert.deepEqual(promptsProjetados(fiel).map((/** @type {any} */ p) => p.day), [20800, 20799],
      'ordem dos prompts preservada');
    gravarPromptsStats(porte, [
      {...p2, id: '55555555-5555-4555-8555-555555555555'},
      {...p1, id: '44444444-4444-4444-8444-444444444444'},
    ]);
    assert.notEqual(hashEstadoAtual({nome: 'mesa-limpa', lado: 'porte', raiz: porte.raiz}), hf, 'trocar a ordem muda o hash');
    gravarPromptsStats(porte, [
      {...p1, id: '44444444-4444-4444-8444-444444444444'},
      {...p2, id: '55555555-5555-4555-8555-555555555555'},
      {...p3, id: '66666666-6666-4666-8666-666666666666'},
    ]);
    assert.notEqual(hashEstadoAtual({nome: 'mesa-limpa', lado: 'porte', raiz: porte.raiz}), hf,
      'acrescentar prompt muda o hash (quantidade conta)');
  });
});

test('studyStats.prompts malformado (não-array) não vira [] e diverge', () => {
  comBase((base) => {
    const opcoes = {instanteMs: INSTANTE, estudoStats: 'iniciado-congelado'};
    const fiel = montarEstadoTravado('mesa-limpa', {...opcoes, lado: 'fiel', raiz: path.join(base, 'fiel')});
    const porte = montarEstadoTravado('mesa-limpa', {...opcoes, lado: 'porte', raiz: path.join(base, 'porte')});
    gravarPromptsStats(fiel, 'não é lista');
    gravarPromptsStats(porte, 'não é lista');
    assert.deepEqual(promptsProjetados(fiel), 'não é lista', 'prompts string não é coagido a []');
    assert.deepEqual(promptsProjetados(porte), 'não é lista');
    const hfString = hashEstadoAtual({nome: 'mesa-limpa', lado: 'fiel', raiz: fiel.raiz});
    const hpString = hashEstadoAtual({nome: 'mesa-limpa', lado: 'porte', raiz: porte.raiz});
    assert.equal(hfString, hpString, 'mesmo prompts malformado nos dois lados → mesmo hash');
    gravarPromptsStats(porte, []);
    assert.notEqual(hfString, hashEstadoAtual({nome: 'mesa-limpa', lado: 'porte', raiz: porte.raiz}),
      'prompts malformado diverge de prompts: []');
    gravarPromptsStats(porte, {quebrado: true});
    assert.deepEqual(promptsProjetados(porte), {quebrado: true}, 'prompts objeto não é coagido a []');
    assert.notEqual(hfString, hashEstadoAtual({nome: 'mesa-limpa', lado: 'porte', raiz: porte.raiz}));
  });
});
