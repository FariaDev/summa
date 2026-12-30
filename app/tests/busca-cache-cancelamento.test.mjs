// @ts-check
/* Regressões de desempenho da busca de estudos:
   - não reler arquivos de conversa intactos a cada tecla;
   - cache de texto dobrado por documento com invalidação por mtime+tamanho e teto de memória;
   - cancelamento imediato de busca antiga quando outra começa;
   - fatiamento que cede o laço de eventos para não travar a tela > 16 ms. */
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {criarBuscaFontes} from '../casca-real/busca-fontes-shim.mjs';
import {nucleos} from '../casca-real/nucleos-casca.mjs';

const sha1Hex = (t) => crypto.createHash('sha1').update(String(t)).digest('hex');
const uuid = (i) => `22222222-2222-4222-8222-${i.toString(16).padStart(12, '0')}`;

function montarCorpus(qtdConversas = 24, msgsPorConversa = 12) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'summa-busca-cache-'));
  const convDir = path.join(dir, 'conversations');
  fs.mkdirSync(convDir, {recursive: true});
  const arquivos = [];
  for (let c = 0; c < qtdConversas; c++) {
    const id = uuid(c + 1);
    const nome = `opencode-${id}.json`;
    const messages = Array.from({length: msgsPorConversa}, (_, m) => ({
      role: m % 2 === 0 ? 'user' : 'assistant',
      content: [{type: 'text', text: `Conversa ${c} fala ${m}: demonstração de integral definida número ${c}_${m} com acentuação.`}],
      timestamp: 1700000000000 + c * 10000 + m * 100,
    }));
    const raw = JSON.stringify({
      schemaVersion: 1, engine: 'opencode', id, nativeSessionId: `ses_${c}`, nativeEstablished: true,
      courseId: 'calculo', started: 1700000000000 + c * 10000, preview: `Aula ${c}`, messages,
    });
    fs.writeFileSync(path.join(convDir, nome), raw);
    arquivos.push({nome, rel: `conversations/${nome}`, full: path.join(convDir, nome), id});
  }
  fs.writeFileSync(path.join(dir, 'chat-library.json'), JSON.stringify({version: 1, items: {}}));
  return {dir, convDir, arquivos, limpar: () => fs.rmSync(dir, {recursive: true, force: true})};
}

function criarMotorDeTeste(corpus, extraDeps = {}) {
  let leiturasConversa = 0;
  let leiturasStat = 0;
  let bloquearConversa = null;
  const invoke = async (cmd, args = {}) => {
    if (cmd === 'casca_legado_listar' && args.pasta === 'conversations') return corpus.arquivos.map((a) => a.rel);
    if (cmd === 'casca_conversa_ler') {
      leiturasConversa += 1;
      if (bloquearConversa) await bloquearConversa(args.nome);
      try { return fs.readFileSync(path.join(corpus.convDir, String(args.nome || '')), 'utf8'); } catch { return null; }
    }
    if (cmd === 'casca_estudo_ler') {
      try { return fs.readFileSync(path.join(corpus.dir, String(args.nome || '')), 'utf8'); } catch { return null; }
    }
    if (cmd === 'casca_stat_simples') {
      leiturasStat += 1;
      try {
        const st = fs.statSync(String(args.caminho || ''));
        return {tamanho: st.size, mtimeMs: st.mtimeMs, ehArquivo: st.isFile()};
      } catch { return null; }
    }
    return null;
  };
  const motor = criarBuscaFontes({
    invoke, nucleos, agora: () => Date.now(), sha1Hex,
    deps: {
      dirCasca: () => corpus.dir,
      lerRegistrosLivres: async () => [],
      lerLaterais: async () => [],
      lerBibliotecaCurso: async () => [],
      ...extraDeps,
    },
    cursos: async () => [{id: 'calculo', name: 'Cálculo I', path: ''}],
  });
  return {
    motor,
    leiturasConversa: () => leiturasConversa,
    leiturasStat: () => leiturasStat,
    zerarContadores: () => { leiturasConversa = 0; leiturasStat = 0; },
    setBloquearConversa: (fn) => { bloquearConversa = fn; },
  };
}

test('busca quente não relê arquivos de conversa intactos e invalida quando mtime/tamanho muda', async (t) => {
  const corpus = montarCorpus(12, 6);
  t.after(() => corpus.limpar());
  const env = criarMotorDeTeste(corpus);

  const r1 = await env.motor.search({query: 'inexistente_1', scope: {sources: ['conversa']}, limit: 20});
  assert.equal(r1.hits.length, 0);
  assert.equal(env.leiturasConversa(), 12, 'primeira busca lê cada conversa uma vez');
  assert.equal(env.motor.foldedCacheStats().entries, 12, 'texto dobrado guardado por documento');

  env.zerarContadores();
  const r2 = await env.motor.search({query: 'número 5_3', scope: {sources: ['conversa']}, limit: 20});
  assert.equal(r2.hits.length, 1);
  assert.equal(env.leiturasConversa(), 0, 'busca seguinte não relê nenhuma conversa intacta');
  assert.equal(env.leiturasStat(), 12, 'só confere stat (mtime+tamanho)');

  // Altera o arquivo da conversa 5: precisa invalidar cache e achar o texto novo
  const alvo = corpus.arquivos[5];
  const dados = JSON.parse(fs.readFileSync(alvo.full, 'utf8'));
  dados.messages.push({
    role: 'user',
    content: [{type: 'text', text: 'Fala recém-adicionada sobre teorema espectral inédito.'}],
    timestamp: 1700099999999,
  });
  fs.writeFileSync(alvo.full, JSON.stringify(dados));
  // Garante mtime distinto mesmo em sistemas de arquivos com granularidade grossa
  const futuro = new Date(Date.now() + 5000);
  fs.utimesSync(alvo.full, futuro, futuro);

  env.zerarContadores();
  const r3 = await env.motor.search({query: 'teorema espectral inedito', scope: {sources: ['conversa']}, limit: 20});
  assert.equal(r3.hits.length, 1, 'encontra o texto novo após alteração do documento');
  assert.equal(env.leiturasConversa(), 1, 'relê apenas o arquivo alterado');
});

test('cache de texto dobrado respeita o teto de memória (evicção LRU)', async (t) => {
  const corpus = montarCorpus(16, 10);
  t.after(() => corpus.limpar());
  const teto = 4096;
  const env = criarMotorDeTeste(corpus, {maxFoldedBytes: teto});

  const r = await env.motor.search({query: 'inexistente_teto', scope: {sources: ['conversa']}, limit: 20});
  assert.equal(r.hits.length, 0);
  const stats = env.motor.foldedCacheStats();
  assert.ok(stats.bytes <= teto, `bytes no cache (${stats.bytes}) excederam teto (${teto})`);
  assert.ok(stats.entries < 16, `esperada evicção LRU abaixo de 16 entradas, obtido ${stats.entries}`);

  // Mesmo após evicção, resultados continuam completos e exatos
  const achado = await env.motor.search({query: 'numero 0_0', scope: {sources: ['conversa']}, limit: 20});
  assert.equal(achado.hits.length, 1);
  assert.ok(env.motor.foldedCacheStats().bytes <= teto);
});

test('busca antiga é cancelada assim que outra consulta começa e cede fatias para não travar a tela', async (t) => {
  const corpus = montarCorpus(30, 8);
  t.after(() => corpus.limpar());
  let yields = 0;
  let soltarPrimeira;
  const primeiraPresa = new Promise((resolve) => { soltarPrimeira = resolve; });
  let pausouUmaVez = false;
  const env = criarMotorDeTeste(corpus, {
    sliceBudgetMs: 0.001,
    yieldFrame: async () => {
      yields += 1;
      await new Promise((resolve) => setTimeout(resolve, 0));
    },
  });

  // Aquece o índice primeiro
  await env.motor.search({query: 'aquecer_xyz', scope: {sources: ['conversa']}, limit: 20});
  assert.ok(yields > 0, 'busca longa cede fatias ao laço de eventos');

  // Dispara busca A (pausa na primeira fatia) e busca B logo em seguida
  let armarPausa = false;
  const envCancel = criarMotorDeTeste(corpus, {
    sliceBudgetMs: 0.001,
    yieldFrame: async () => {
      if (armarPausa && !pausouUmaVez) {
        pausouUmaVez = true;
        await primeiraPresa;
      }
      await new Promise((resolve) => setTimeout(resolve, 0));
    },
  });
  await envCancel.motor.search({query: 'aquecer_abc', scope: {sources: ['conversa']}, limit: 20});
  armarPausa = true;
  pausouUmaVez = false;

  const promessaAntiga = envCancel.motor.search({query: 'inexistente_antiga', scope: {sources: ['conversa']}, limit: 20});
  // Espera a busca antiga entrar na pausa da primeira fatia
  await new Promise((resolve) => setTimeout(resolve, 5));
  const promessaNova = envCancel.motor.search({query: 'numero 29_7', scope: {sources: ['conversa']}, limit: 20});
  soltarPrimeira();

  const [antiga, nova] = await Promise.all([promessaAntiga, promessaNova]);
  assert.equal(antiga.cancelled, true, 'busca antiga retorna marcada como cancelada em vez de varrer tudo');
  assert.equal(nova.cancelled, undefined);
  assert.equal(nova.hits.length, 1, 'busca nova termina normal e encontra o último documento');
});

test('buscas do tutor em paralelo na mesma matéria valem as duas', async (t) => {
  const corpus = montarCorpus(2, 2);
  t.after(() => corpus.limpar());
  const env = criarMotorDeTeste(corpus);
  const buscar = (/** @type {string} */ query) => env.motor.search({query, soCurso: 'calculo', scope: {sources: ['pdf'], courses: ['calculo']}, limit: 5});
  const respostas = await Promise.all([buscar('integral definida'), buscar('derivada parcial'), buscar('limite lateral')]);
  assert.deepEqual(respostas.map((r) => r.cancelled), [undefined, undefined, undefined], 'cada ferramenta espera a própria resposta');
});
