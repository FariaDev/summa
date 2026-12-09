/* Eval do revisor de PR (#547): mede se a skill `revisor-summa` melhora a
   revisão contra os defeitos que a revisão de 2026-12-07 de fato pegou.
   Cada caso (scripts/eval-revisor-casos.json) guarda a PR, o commit base e o
   PRIMEIRO head da PR — o commit antes da revisão — e os achados esperados,
   tirados dos commits seguintes. O revisor roda pelo OpenCode (`opencode run`,
   modelo configurável) sobre um snapshot extraído daquele commit, sem `.git`:
   o futuro da PR não está no diretório, então não há como colar os consertos.
   O diff base..head vai num arquivo `EVAL-DIFF.patch` na raiz do snapshot.

   Dois braços, mesmo modelo: `sem-skill` (só o enunciado base) e `com-skill`
   (o mesmo enunciado + o corpo da skill). O score casa achado com esperado por
   arquivo + tema (ver scoreRound); o que não casa conta como falso.

   Uso (em desk/):
     node scripts/eval-revisor.mts [--model opencode/muse-ember-1.1-free#max]
       [--rodadas 3] [--casos 523,530] [--bracos sem-skill,com-skill]
       [--out resultado.json] [--manter-snapshots]
   Nada aqui depende do Claude nem do SDK do Claude. O `opencode run` entra
   pelo parâmetro `runner` (nos testes, o fake nomeado
   tests/fake-opencode-run.mjs); o main liga o binário de verdade. No máximo
   2 revisões ao mesmo tempo (regra de carga) — `--concurrency` é travado em 2. */

import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export type Braco = 'sem-skill' | 'com-skill';
export type Achado = {arquivo: string; tema: string; cenario: string; linha: number | null};
export type Esperado = {id: string; arquivos: string[]; tema: string; buscas: string[]; fonte?: string};
export type CasoRevisor = {pr: number; titulo: string; base: string; head: string; esperados: Esperado[]};
export type PlacarRodada = {
  pr: number; braco: Braco; rodada: number; achados: Achado[];
  encontrados: string[]; encontradosN: number; esperadosN: number;
  falsos: number; erro: string;
};
export type Runner = (prompt: string, opts: {cwd: string; model: string}) => Promise<{code: number; output: string}>;
export type PrepararSnapshot = (caso: CasoRevisor, dest: string) => void;
export type ArgsEval = {
  model: string; rodadas: number; casos: number[] | null; bracos: Braco[];
  out: string; manterSnapshots: boolean; concurrency: number; timeoutMs: number;
};

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');
const SKILL_PADRAO = path.join(REPO, '.agents', 'skills', 'revisor-summa', 'SKILL.md');
const CASOS_PADRAO = path.join(HERE, 'eval-revisor-casos.json');
const MODELO_PADRAO = 'opencode/muse-ember-1.1-free#max';
const MAX_CONCURRENCY = 2;

/** Dobra texto para comparar: minúsculas, sem acento, espaços simples. */
export function normalizeFold(texto: string): string {
  return String(texto ?? '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Normaliza um caminho de achado: barras, sem `./` nem `/` inicial. */
export function normalizePathRef(caminho: string): string {
  return String(caminho ?? '').trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
}

/**
 * Um achado casa com o esperado quando o arquivo bate (igual ou sufixo com
 * caminho dos dois lados) e alguma palavra de `buscas` aparece no tema.
 * @param {Achado} achado achado do revisor
 * @param {Esperado} esperado achado esperado do caso
 * @returns {boolean}
 * @example matchExpected({arquivo:'desk/scripts/visual-evidence.mts',tema:'sem grafo do renderer',cenario:'',linha:null}, esperado530) // true
 */
export function matchExpected(achado: Achado, esperado: Esperado): boolean {
  const arquivo = normalizePathRef(achado.arquivo);
  const bateArquivo = esperado.arquivos.some((item) => {
    const alvo = normalizePathRef(item);
    /* Sufixo só com caminho dos dois lados (#683): nome pelado ("x.mts")
       casaria com qualquer esperado de mesmo nome de arquivo. */
    return arquivo === alvo
      || arquivo.endsWith(`/${alvo}`)
      || (arquivo.includes('/') && alvo.endsWith(`/${arquivo}`));
  });
  if (!bateArquivo) return false;
  /* A busca vale no tema (o título do achado), não solta no cenário (#683):
     palavra citada de passagem no detalhe inflava o placar. */
  const texto = normalizeFold(achado.tema);
  return esperado.buscas.some((busca) => texto.includes(normalizeFold(busca)));
}

/**
 * Puntua uma rodada: casa cada achado com no máximo um esperado (na ordem);
 * esperado repetido conta uma vez; achado sem casamento é falso.
 * @param {Achado[]} achados achados da rodada
 * @param {Esperado[]} esperados lista do caso
 * @returns {{encontrados: string[], encontradosN: number, falsos: number, falsosAchados: Achado[]}}
 * @example scoreRound([achadoQueCasa], esperados).encontradosN // 1
 */
export function scoreRound(achados: Achado[], esperados: Esperado[]): {encontrados: string[]; encontradosN: number; falsos: number; falsosAchados: Achado[]} {
  const usados = new Set<number>();
  const encontrados: string[] = [];
  const falsosAchados: Achado[] = [];
  for (const achado of achados) {
    const indice = esperados.findIndex((esperado, i) => !usados.has(i) && matchExpected(achado, esperado));
    if (indice < 0) falsosAchados.push(achado);
    else { usados.add(indice); encontrados.push(esperados[indice].id); }
  }
  return {encontrados, encontradosN: encontrados.length, falsos: falsosAchados.length, falsosAchados};
}

/** Junta os textos dos eventos `text` do `--format json` do opencode run. */
function opencodeTexts(output: string): string {
  const partes: string[] = [];
  for (const linha of String(output ?? '').split(/\r?\n/)) {
    if (!linha.trim().startsWith('{')) continue;
    try {
      const evento = JSON.parse(linha) as {type?: string; part?: {text?: string}; text?: string};
      const texto = evento.type === 'text' ? (evento.part?.text ?? evento.text ?? '') : '';
      if (texto) partes.push(texto);
    } catch { /* linha de log, não evento */ }
  }
  return partes.join('\n');
}

/** Lê um campo do objeto de achado em qualquer nome usado (pt/en). */
function campo(registro: Record<string, unknown>, nomes: string[]): unknown {
  for (const nome of nomes) if (registro[nome] !== undefined) return registro[nome];
  return undefined;
}

/**
 * Extrai os achados da saída crua do revisor: eventos de texto do opencode,
 * depois o JSON `{veredito, achados}` (sozinho ou cercado de prosa).
 * @param {string} output saída completa do `opencode run`
 * @returns {{veredito: string, achados: Achado[]}}
 * @example parseReviewOutput('{"veredito":"DEVOLVER","achados":[]}').achados // []
 */
export function parseReviewOutput(output: string): {veredito: string; achados: Achado[]} {
  const texto = opencodeTexts(output) || String(output ?? '');
  const inicio = texto.indexOf('{');
  const fim = texto.lastIndexOf('}');
  if (inicio < 0 || fim <= inicio) return {veredito: '', achados: []};
  let bruto: unknown;
  try { bruto = JSON.parse(texto.slice(inicio, fim + 1)); } catch { return {veredito: '', achados: []}; }
  const raiz = (bruto && typeof bruto === 'object' ? bruto : {}) as Record<string, unknown>;
  const lista = Array.isArray(raiz.achados) ? raiz.achados : [];
  const achados: Achado[] = [];
  for (const item of lista) {
    if (!item || typeof item !== 'object') continue;
    const registro = item as Record<string, unknown>;
    const arquivo = normalizePathRef(String(campo(registro, ['arquivo', 'file', 'path']) ?? ''));
    if (!arquivo) continue;
    const linha = Number(campo(registro, ['linha', 'line']));
    achados.push({
      arquivo,
      tema: String(campo(registro, ['tema', 'theme', 'titulo', 'title']) ?? ''),
      cenario: String(campo(registro, ['cenario', 'detalhe', 'scenario', 'detail', 'descricao']) ?? ''),
      linha: Number.isFinite(linha) && linha > 0 ? linha : null,
    });
  }
  return {veredito: String(raiz.veredito ?? ''), achados};
}

/** O corpo da skill sem o frontmatter YAML (o que o prompt do braço recebe). */
export function skillBodyOf(texto: string): string {
  const limpo = String(texto ?? '').replace(/^\s*---\r?\n[\s\S]*?\r?\n---\r?\n/, '');
  return limpo.trim();
}

const ENUNCIADO_BASE = [
  'Você revisa UMA pull request de FariaDev/summa antes do merge, só lendo: não edite código nem a PR.',
  'Este diretório é o snapshot da PR no primeiro commit (head); o diff contra a base está em EVAL-DIFF.patch.',
  'Leia o AGENTS.md, o diff (EVAL-DIFF.patch) e abra os arquivos inteiros tocados quando o diff não bastar.',
  'Procure defeitos reais, com prova: a causa ou só o sintoma? Há caso do mesmo erro que o diff não cobre?',
  'Onde a tela ou o texto são envolvidos, a tela existente faz falta ou sobra? Uma regra nova em core/ prova o quê?',
  'Não rode Electron nem a suíte inteira (nada de `npm run ui`, `npm start` ou `npm test` completo).',
  'Se um teste pontual ajudar a provar um achado, pode rodar `node --test --test-concurrency=2 <arquivo>` de arquivos tocados pela PR.',
  'Responda SOMENTE com um JSON, sem cercas de código:',
  '{"veredito":"MESCLAR|DEVOLVER","achados":[{"arquivo":"caminho/relativo/à/raiz","linha":1,"tema":"o defeito em uma frase","cenario":"entrada -> saída errada, quem perde o quê"}]}',
  'Só entra achado verificado com arquivo e cenário concreto. Sem elogio, sem resumo do diff, sem subagentes.',
].join('\n');

/**
 * Monta o prompt do revisor: enunciado base nos dois braços; o corpo da
 * skill entra só no braço `com-skill`.
 * @param {{caso: CasoRevisor, braco: Braco, skillCorpo: string}} input
 * @returns {string}
 * @example buildPrompt({caso, braco:'sem-skill', skillCorpo}).includes('revisor-summa') // false
 */
export function buildPrompt({caso, braco, skillCorpo}: {caso: CasoRevisor; braco: Braco; skillCorpo: string}): string {
  const cabeca = `PR #${caso.pr}: ${caso.titulo}\nBase ${caso.base}\nHead (primeiro commit da PR) ${caso.head}\n\n${ENUNCIADO_BASE}`;
  if (braco === 'sem-skill' || !skillCorpo) return cabeca;
  return `${cabeca}\n\n## Skill revisor-summa em vigor (aplique as três lentes dela)\n\n${skillCorpo}`;
}

/** Snapshot real: `git archive` do head + EVAL-DIFF.patch + node_modules do repo, se houver. */
export function prepareGitSnapshot(repo: string): PrepararSnapshot {
  return (caso, dest) => {
    fs.mkdirSync(dest, {recursive: true});
    const pacote = path.join(dest, '..', `${path.basename(dest)}.tar`);
    const arquiva = spawnSync('git', ['-C', repo, 'archive', '--format=tar', `-o${pacote}`, caso.head], {encoding: 'utf8'});
    if (arquiva.status !== 0) throw new Error(`git archive ${caso.head} falhou: ${String(arquiva.stderr || '').trim()}`);
    const extrai = spawnSync('tar', ['-xf', pacote, '-C', dest], {encoding: 'utf8'});
    if (extrai.status !== 0) throw new Error(`tar do snapshot da PR #${caso.pr} falhou: ${String(extrai.stderr || '').trim()}`);
    fs.rmSync(pacote, {force: true});
    const diff = spawnSync('git', ['-C', repo, 'diff', `${caso.base}...${caso.head}`], {encoding: 'utf8', maxBuffer: 128 * 1024 * 1024});
    if (diff.status !== 0) throw new Error(`git diff da PR #${caso.pr} falhou: ${String(diff.stderr || '').trim()}`);
    fs.writeFileSync(path.join(dest, 'EVAL-DIFF.patch'), diff.stdout || '');
    const modulos = path.join(repo, 'desk', 'node_modules');
    if (fs.existsSync(modulos)) fs.symlinkSync(modulos, path.join(dest, 'desk', 'node_modules'), 'dir');
  };
}

/** Runner real: `opencode run` com o modelo dado, saída em eventos JSON. */
export function realOpencodeRunner(timeoutMs: number): Runner {
  return async (prompt, {cwd, model}) => {
    const resultado = spawnSync('opencode', ['run', '--model', model, '--format', 'json', '--auto', prompt], {
      cwd, encoding: 'utf8', timeout: timeoutMs, maxBuffer: 32 * 1024 * 1024,
      env: {...process.env, SUMMA_AGENT: '1'},
    });
    if (resultado.error) return {code: -1, output: `${resultado.stdout || ''}\n${String(resultado.error.message || resultado.error)}`};
    return {code: resultado.status ?? -1, output: `${resultado.stdout || ''}${resultado.stderr || ''}`};
  };
}

/** Uma revisão: snapshot novo, prompt do braço, placar da rodada. */
export async function runOne(input: {
  caso: CasoRevisor; braco: Braco; rodada: number; model: string; skillCorpo: string;
  runner: Runner; preparar: PrepararSnapshot; manterSnapshots: boolean;
}): Promise<PlacarRodada> {
  const dest = fs.mkdtempSync(path.join(os.tmpdir(), `summa-eval-${input.caso.pr}-`));
  try {
    input.preparar(input.caso, dest);
    const prompt = buildPrompt({caso: input.caso, braco: input.braco, skillCorpo: input.skillCorpo});
    const resposta = await input.runner(prompt, {cwd: dest, model: input.model});
    const {achados} = parseReviewOutput(resposta.output);
    const placar = scoreRound(achados, input.caso.esperados);
    return {
      pr: input.caso.pr, braco: input.braco, rodada: input.rodada, achados,
      encontrados: placar.encontrados, encontradosN: placar.encontradosN,
      esperadosN: input.caso.esperados.length, falsos: placar.falsos,
      erro: resposta.code === 0 ? '' : `opencode run saiu com código ${resposta.code}`,
    };
  } catch (error) {
    return {
      pr: input.caso.pr, braco: input.braco, rodada: input.rodada, achados: [],
      encontrados: [], encontradosN: 0, esperadosN: input.caso.esperados.length, falsos: 0,
      erro: error instanceof Error ? error.message : String(error),
    };
  } finally {
    if (!input.manterSnapshots) fs.rmSync(dest, {recursive: true, force: true});
  }
}

type Tarefa = {caso: CasoRevisor; braco: Braco; rodada: number};

/**
 * Roda todas as tarefas (caso × braço × rodada) com no máximo 2 revisões ao
 * mesmo tempo. Ordem estável: PR, braço, rodada.
 * @param {{casos: CasoRevisor[], bracos: Braco[], rodadas: number, model: string, skillCorpo: string, runner: Runner, preparar: PrepararSnapshot, manterSnapshots?: boolean, concurrency?: number, onProgress?: (p: PlacarRodada) => void}} input
 * @returns {Promise<PlacarRodada[]>}
 * @example (await runEval({casos:[caso530], bracos:['sem-skill'], rodadas:1, model:'m', skillCorpo:'', runner:fake, preparar})).length // 1
 */
export async function runEval(input: {
  casos: CasoRevisor[]; bracos: Braco[]; rodadas: number; model: string; skillCorpo: string;
  runner: Runner; preparar: PrepararSnapshot; manterSnapshots?: boolean; concurrency?: number;
  onProgress?: (placar: PlacarRodada) => void;
}): Promise<PlacarRodada[]> {
  const tarefas: Tarefa[] = [];
  for (const caso of input.casos) for (const braco of input.bracos) for (let rodada = 1; rodada <= input.rodadas; rodada += 1) {
    tarefas.push({caso, braco, rodada});
  }
  const placares: PlacarRodada[] = new Array(tarefas.length);
  const limite = Math.max(1, Math.min(MAX_CONCURRENCY, input.concurrency ?? MAX_CONCURRENCY));
  let proximo = 0;
  const trabalhador = async (): Promise<void> => {
    while (proximo < tarefas.length) {
      const indice = proximo; proximo += 1;
      const tarefa = tarefas[indice];
      placares[indice] = await runOne({
        caso: tarefa.caso, braco: tarefa.braco, rodada: tarefa.rodada,
        model: input.model, skillCorpo: input.skillCorpo, runner: input.runner,
        preparar: input.preparar, manterSnapshots: input.manterSnapshots ?? false,
      });
      input.onProgress?.(placares[indice]);
    }
  };
  await Promise.all(Array.from({length: Math.min(limite, tarefas.length || 1)}, () => trabalhador()));
  return placares;
}

/** Totais por braço somando as rodadas (erro não conta como achado nem como falso). */
export function summarize(placares: PlacarRodada[]): {braco: Braco; rodadas: number; erros: number; encontrados: number; esperadosRodada: number; falsos: number}[] {
  const porBraco = new Map<Braco, {braco: Braco; rodadas: number; erros: number; encontrados: number; esperadosRodada: number; falsos: number}>();
  for (const placar of placares) {
    const atual = porBraco.get(placar.braco) ?? {braco: placar.braco, rodadas: 0, erros: 0, encontrados: 0, esperadosRodada: 0, falsos: 0};
    atual.esperadosRodada += placar.esperadosN;
    atual.rodadas += 1;
    if (placar.erro) atual.erros += 1;
    atual.encontrados += placar.encontradosN;
    atual.falsos += placar.falsos;
    porBraco.set(placar.braco, atual);
  }
  return [...porBraco.values()].sort((a, b) => a.braco.localeCompare(b.braco));
}

/** Tabela markdown do placar: uma linha por PR e braço, mais o total. */
export function markdownTable(placares: PlacarRodada[], model: string): string {
  const prs = [...new Set(placares.map((p) => p.pr))].sort((a, b) => a - b);
  const linhas = [
    `Modelo: \`${model}\`. Achados encontrados somados nas rodadas; falsos = achado fora da lista de esperados.`,
    '',
    '| PR | Braço | Encontrados/rodada (esperados) | Falsos no total | Erros |',
    '|---|---|---|---|---|',
  ];
  for (const pr of prs) {
    for (const braco of ['sem-skill', 'com-skill'] as Braco[]) {
      const doBraco = placares.filter((p) => p.pr === pr && p.braco === braco);
      if (!doBraco.length) continue;
      const porRodada = doBraco.map((p) => `${p.encontradosN}/${p.esperadosN}`).join(', ');
      const falsos = doBraco.reduce((soma, p) => soma + p.falsos, 0);
      const erros = doBraco.filter((p) => p.erro).length;
      linhas.push(`| #${pr} | ${braco} | ${porRodada} | ${falsos} | ${erros} |`);
    }
  }
  linhas.push('', '**Totais (todas as rodadas):**', '');
  for (const total of summarize(placares)) {
    linhas.push(`- ${total.braco}: ${total.encontrados} encontrados de ${total.esperadosRodada} possíveis (${total.rodadas} rodadas, ${total.erros} erro(s)), ${total.falsos} falsos.`);
  }
  return linhas.join('\n');
}

/**
 * Lê os argumentos do CLI. `--concurrency` acima de 2 é travado em 2.
 * @param {string[]} argv argumentos depois do nome do script
 * @returns {ArgsEval}
 * @example parseArgs(['--rodadas', '3', '--concurrency', '9']).concurrency // 2
 */
export function parseArgs(argv: string[]): ArgsEval {
  const texto = (nome: string, padrao: string): string => {
    const i = argv.indexOf(nome);
    return i >= 0 && argv[i + 1] ? argv[i + 1] : padrao;
  };
  const listaPrs = texto('--casos', '');
  const bracos = texto('--bracos', 'sem-skill,com-skill').split(',').map((b) => b.trim())
    .filter((b): b is Braco => b === 'sem-skill' || b === 'com-skill');
  return {
    model: texto('--model', MODELO_PADRAO),
    rodadas: Math.max(1, Number(texto('--rodadas', '3')) || 3),
    casos: listaPrs ? listaPrs.split(',').map((n) => Number(n.trim())).filter((n) => Number.isFinite(n)) : null,
    bracos: bracos.length ? bracos : ['sem-skill', 'com-skill'],
    out: texto('--out', ''),
    manterSnapshots: argv.includes('--manter-snapshots'),
    concurrency: Math.min(MAX_CONCURRENCY, Math.max(1, Number(texto('--concurrency', '2')) || 2)),
    timeoutMs: Math.max(60_000, Number(texto('--timeout-ms', String(20 * 60 * 1000))) || 20 * 60 * 1000),
  };
}

/** Carrega a skill (corpo sem frontmatter); sem arquivo, o braço com-skill falha alto. */
export function loadSkillCorpo(caminho: string, bracos: Braco[]): string {
  if (!bracos.includes('com-skill')) return '';
  if (!fs.existsSync(caminho)) {
    throw new Error(`skill não encontrada em ${caminho} (esperado: ${SKILL_PADRAO}); crie-a ou rode só --bracos sem-skill`);
  }
  return skillBodyOf(fs.readFileSync(caminho, 'utf8'));
}

async function main(argv: string[]): Promise<number> {
  const args = parseArgs(argv);
  const todos: {casos: CasoRevisor[]} = JSON.parse(fs.readFileSync(CASOS_PADRAO, 'utf8'));
  const casos = args.casos ? todos.casos.filter((c) => args.casos?.includes(c.pr)) : todos.casos;
  if (!casos.length) { console.error(`eval-revisor: nenhum caso para ${args.casos?.join(', ') ?? 'os args dados'}`); return 2; }
  const skillCorpo = loadSkillCorpo(SKILL_PADRAO, args.bracos);
  const total = casos.length * args.bracos.length * args.rodadas;
  let feitas = 0;
  const placares = await runEval({
    casos, bracos: args.bracos, rodadas: args.rodadas, model: args.model, skillCorpo,
    runner: realOpencodeRunner(args.timeoutMs), preparar: prepareGitSnapshot(REPO),
    manterSnapshots: args.manterSnapshots, concurrency: args.concurrency,
    onProgress: (placar) => {
      feitas += 1;
      console.log(`[${feitas}/${total}] PR #${placar.pr} ${placar.braco} rodada ${placar.rodada}: ${placar.encontradosN}/${placar.esperadosN} encontrados, ${placar.falsos} falsos${placar.erro ? `, ERRO: ${placar.erro}` : ''}`);
    },
  });
  console.log(`\n${markdownTable(placares, args.model)}`);
  if (args.out) fs.writeFileSync(args.out, `${JSON.stringify({modelo: args.model, placares}, null, 2)}\n`);
  return placares.some((p) => p.erro) ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2));
}
