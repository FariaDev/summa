/* Verificação de fluxo no app real (#522): o agente abre a Mesa de verdade,
   isolada num runtime temporário e contra o OpenCode falso dos testes, executa
   um fluxo nomeado e leva capturas no claro e no escuro para olhar antes de
   dizer "pronto". O harness é o mesmo dos testes de janela (`tests/helpers.mjs`,
   `fake-opencode.mjs`, fixtures), não uma segunda cópia.

   Uso (em desk/):
     npm run verify:flow -- --list
     npm run verify:flow -- configuracoes
     npm run verify:flow -- livros
     npm run verify:flow -- chat

   Cada execução fica em `desk/.runtime/verify-flow/<data>-<fluxo>/` com
   `claro.png`, `escuro.png`, `desk.log.txt` e o runtime. Para acrescentar um
   fluxo, entre em `FLOWS`: `prepare` semeia o runtime antes do launch e `run`
   navega pela janela. O harness entra por `loadHarness()` (import dinâmico)
   para o typecheck não arrastar a dívida de tipos dos testes para cá. */

import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import type {ElectronApplication, Page} from '@playwright/test';

const DESK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WINDOW = {width: 900, height: 650};
const LOG_LINES = 20;

/** As funções do harness de testes de janela que o verify:flow reaproveita. */
export type VerifyHarness = {
  launchDesk(options: {runtime: string; env?: NodeJS.ProcessEnv}): Promise<ElectronApplication>;
  closeApp(app: ElectronApplication, options?: {ledgerDir?: string}): Promise<void>;
  resizeWindow(app: ElectronApplication, page: Page, width: number, height: number): Promise<unknown>;
  freezeMotion(page: Page): Promise<void>;
  setTheme(page: Page, theme: 'light' | 'dark' | 'auto'): Promise<void>;
  statusOnline(page: Page, options?: {timeout?: number}): Promise<unknown>;
  nextFrames(page: Page, count?: number): Promise<void>;
  seedCourse(runtime: string, id: string): string;
  seedNativeSession(runtime: string, messages: unknown[], options: Record<string, unknown>): string;
  writeConfigJson(runtime: string, data: unknown): void;
  writeDeskJson(runtime: string, data: unknown): void;
  tinyPdf(text: string, repeat?: number): Buffer;
  escolherLivros(app: ElectronApplication, files: string[]): Promise<unknown>;
  gerarLivroPdf(options?: {paginas?: number}): Buffer;
};

export type VerifyFlowContext = {app: ElectronApplication; page: Page; runtime: string; harness: VerifyHarness};
export type VerifyFlow = {
  name: string;
  description: string;
  env?: NodeJS.ProcessEnv;
  /* Pasta do `LEARNING_VAULT` desta execução; o padrão é o runtime inteiro. */
  vault?: (runtime: string) => string;
  prepare?: (runtime: string, harness: VerifyHarness) => void;
  run: (context: VerifyFlowContext) => Promise<void>;
};
export type VerifyArgs = {flow: string; list: boolean; help: boolean};

/** Carrega o harness de `tests/` em runtime; a URL evita o typecheck do desk. */
export async function loadHarness(): Promise<VerifyHarness> {
  const [helpers, proc, waits, picker, livros] = await Promise.all([
    import(new URL('../tests/helpers.mjs', import.meta.url).href),
    import(new URL('../tests/proc-tree.mjs', import.meta.url).href),
    import(new URL('../tests/waits.mjs', import.meta.url).href),
    import(new URL('../tests/fixtures/fake-livros-picker.mjs', import.meta.url).href),
    import(new URL('../tests/fixtures/livros-pdf.mjs', import.meta.url).href),
  ]);
  return {
    ...helpers,
    closeApp: proc.closeApp,
    nextFrames: waits.nextFrames,
    escolherLivros: picker.escolherLivros,
    gerarLivroPdf: livros.gerarLivroPdf,
  };
}

/** @param {string[]} argv argumentos depois do `--` do npm */
export function parseVerifyArgs(argv: string[]): VerifyArgs {
  const args = (argv || []).filter((arg) => arg !== '--');
  return {
    flow: args.find((arg) => !arg.startsWith('-')) || '',
    list: args.includes('--list') || args.includes('-l'),
    help: args.includes('--help') || args.includes('-h'),
  };
}

/** @param {VerifyFlow[]} [flows] */
export function flowNames(flows: VerifyFlow[] = FLOWS): string[] {
  return flows.map((flow) => flow.name);
}

/**
 * Acha o fluxo pelo nome; erro cita o nome recebido e a lista aceita.
 * @param {string} name
 * @param {VerifyFlow[]} [flows]
 * @returns {VerifyFlow}
 * @example resolveFlow('chat').name // 'chat'
 */
export function resolveFlow(name: string, flows: VerifyFlow[] = FLOWS): VerifyFlow {
  const found = flows.find((flow) => flow.name === name);
  if (found) return found;
  const received = name ? `"${name}"` : '(nenhum)';
  throw new Error(`fluxo desconhecido: ${received}. Fluxos disponíveis: ${flowNames(flows).join(', ')}.`);
}

/** @param {string} text @param {number} [count] */
export function tailLines(text: string, count = LOG_LINES): string {
  const lines = String(text ?? '').replace(/\n$/, '').split(/\r?\n/);
  return lines.slice(-Math.max(0, count)).join('\n');
}

/**
 * Linhas de erro do `desk.log` (JSON por linha). O fluxo não pode dizer
 * "pronto" com erro registrado, mesmo que a janela tenha aberto.
 * @param {string} text conteúdo do desk.log
 * @returns {string[]} linhas com level error/fatal
 * @example logErrors('{"level":"error","msg":"x"}\n') // ['{"level":"error","msg":"x"}']
 */
export function logErrors(text: string): string[] {
  const errors: string[] = [];
  for (const line of String(text ?? '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const entry = JSON.parse(line);
      if (entry?.level === 'error' || entry?.level === 'fatal') errors.push(line);
    } catch {
      /* linha que não é JSON não é erro estruturado do desk.log */
    }
  }
  return errors;
}

function prepararCursoBasico(runtime: string, harness: VerifyHarness): void {
  const curso = harness.seedCourse(runtime, 'calc');
  fs.writeFileSync(path.join(curso, '_state.md'), '# Cálculo I\n');
  harness.writeConfigJson(runtime, {vaultPath: runtime, courses: [{id: 'calc', name: 'Cálculo I', path: curso}]});
  harness.writeDeskJson(runtime, {courseId: 'calc', theme: 'light'});
}

/** Curso com uma conversa cuja escolha salva é o modelo recusado (#577). */
function prepararConversaRecusada(runtime: string, harness: VerifyHarness, model: string): void {
  prepararCursoBasico(runtime, harness);
  const session = harness.seedNativeSession(runtime, [], {courseId: 'calc', model});
  harness.writeDeskJson(runtime, {
    courseId: 'calc',
    theme: 'light',
    session,
    courseStates: {calc: {session, sessions: [{path: session, started: Date.now()}], pdfs: [], study: {title: '', xopp: ''}}},
  });
}

function prepararAcervo(runtime: string, harness: VerifyHarness): void {
  prepararCursoBasico(runtime, harness);
  const acervo = path.join(runtime, 'acervo');
  fs.mkdirSync(acervo, {recursive: true});
  fs.writeFileSync(path.join(acervo, 'Algorithms.pdf'), harness.gerarLivroPdf({paginas: 6}));
}

async function abrirConfiguracoes({page, harness}: VerifyFlowContext): Promise<void> {
  await harness.statusOnline(page);
  await page.keyboard.press('ControlOrMeta+,');
  await page.waitForSelector('#settings-dialog[open]', {timeout: 15000});
  await page.locator('#settings-tab-avisos').click();
  await page.locator('#settings-sec-avisos').waitFor({state: 'visible', timeout: 15000});
}

async function abrirLivro({app, page, runtime, harness}: VerifyFlowContext): Promise<void> {
  await harness.statusOnline(page);
  await page.locator('#livros-tab').click();
  const adicionar = page.getByRole('button', {name: 'Adicionar livro'});
  await adicionar.waitFor({state: 'visible', timeout: 15000});
  await harness.escolherLivros(app, [path.join(runtime, 'acervo', 'Algorithms.pdf')]);
  await adicionar.click();
  const cartao = page.locator('.livros-card:not(.livros-montagem)').filter({
    has: page.getByRole('heading', {name: 'Algorithms', exact: true}),
  });
  await cartao.waitFor({state: 'visible', timeout: 60000});
  await cartao.getByRole('button', {name: /^(Continuar|Começar)$/}).click();
  await page.locator('.livros-folha canvas').waitFor({state: 'visible', timeout: 30000});
}

/* #584: primeira abertura com um cofre do Obsidian fake no HOME. A sugestão
   continua sendo ~/Documents/Summa e o cofre aparece como opção. */
function prepararPrimeiraAbertura(runtime: string, harness: VerifyHarness): void {
  const obsidian = path.join(runtime, 'Documents', 'Obsidian Vault');
  fs.mkdirSync(path.join(obsidian, 'Courses', 'Cálculo'), {recursive: true});
  fs.writeFileSync(path.join(obsidian, 'Courses', 'Cálculo', '_state.md'), '---\ncourse: Cálculo\n---\n');
  const pdfs = path.join(runtime, 'pdfs');
  fs.mkdirSync(pdfs, {recursive: true});
  fs.writeFileSync(path.join(pdfs, 'Lista 1.pdf'), harness.tinyPdf('Lista 1', 2));
}

async function primeiraAbertura({app, page, runtime}: VerifyFlowContext): Promise<void> {
  await page.waitForSelector('body[data-first-run="true"]', {timeout: 30000});
  await page.locator('#setup-next').click();
  await page.locator('#setup-skip-tour').click();
  await page.locator('#first-run-name').fill('Cálculo I');
  await page.locator('#setup-next').click();
  await app.evaluate(({dialog}, folder) => {
    dialog.showOpenDialog = async () => ({canceled: false, filePaths: [folder]});
  }, path.join(runtime, 'pdfs'));
  await page.locator('#first-run-pick').click();
  await page.waitForFunction(() => !(document.querySelector('#setup-next') as HTMLButtonElement | null)?.disabled);
  await page.locator('#setup-next').click();
  await page.locator('#setup-next').click();
  await page.locator('#setup-next').click();
  await page.waitForFunction(() => document.querySelector('#setup-card')?.dataset.step === 'ready');
  const shown = await page.locator('#setup-data .setup-path').textContent();
  const wanted = path.join(runtime, 'Documents', 'Summa');
  if (shown !== wanted) throw new Error(`pasta das notas: recebido "${shown}"; esperado "${wanted}"`);
  await page.locator('#first-run-data-obsidian').waitFor();
}

async function mandarMensagem({page, harness}: VerifyFlowContext): Promise<void> {
  await harness.statusOnline(page);
  await page.locator('#prompt').fill('Olá, verificação de fluxo');
  await page.locator('#send').click();
  await page.waitForFunction(
    () => [...document.querySelectorAll('.message.assistant .body')].some((el) => el.textContent?.includes('Resposta de verificação do fluxo.')),
    undefined,
    {timeout: 60000},
  );
  await page.waitForFunction(() => document.querySelector('#stop')?.hidden, undefined, {timeout: 60000});
}

/** Espera o turno recusado com a frase que deve aparecer no diário (#577). */
async function esperarTurnoRecusado({page, harness}: VerifyFlowContext, frase: string, prompt: string = 'Responda apenas ok.'): Promise<void> {
  await harness.statusOnline(page);
  await page.locator('#prompt').fill(prompt);
  await page.locator('#send').click();
  await page.waitForFunction(
    (text) => {
      const work = [...document.querySelectorAll('article.work')].at(-1);
      return /Turno interrompido/.test(work?.querySelector('.work-title')?.textContent || '')
        && work?.textContent?.includes(text);
    },
    frase,
    {timeout: 60000},
  );
  await page.waitForFunction(() => document.querySelector('#stop')?.hidden, undefined, {timeout: 60000});
}

/** Espera a compactação automática que falhou depois de um turno bom (#577):
 * a frase fica só na linha do diário e já diz a saída (#599). */
async function esperarFalhaDeCompactacao({page, harness}: VerifyFlowContext, frase: string): Promise<void> {
  await harness.statusOnline(page);
  /* O toast some sozinho; o observador guarda cada um para provar que a frase
     não apareceu lá, mesmo que já tenha saído da tela. */
  await page.evaluate(() => {
    const scope = window as unknown as {__flowToasts: string[]};
    scope.__flowToasts = [];
    new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node.nodeType === 1 && (node as Element).classList?.contains('toast-item')) {
            scope.__flowToasts.push((node as Element).textContent || '');
          }
        }
      }
    }).observe(document.querySelector('#toast') as Element, {childList: true});
  });
  await page.locator('#prompt').fill('Olá, verificação de fluxo');
  await page.locator('#send').click();
  await page.waitForFunction(
    () => [...document.querySelectorAll('.message.assistant .body')].some((el) => el.textContent?.includes('Resposta de verificação de fluxo.')),
    undefined,
    {timeout: 60000},
  );
  await page.waitForFunction(
    (text) => [...document.querySelectorAll('article.work')].some((el) => el.textContent?.includes(text)),
    frase,
    {timeout: 60000},
  );
  await page.waitForFunction(() => document.querySelector('#stop')?.hidden, undefined, {timeout: 60000});
  const toasts = await page.evaluate(() => (window as unknown as {__flowToasts?: string[]}).__flowToasts || []);
  if (toasts.some((text: string) => text.includes(frase))) {
    throw new Error(`a compactação falhou e a frase também foi para o toast: ${JSON.stringify(toasts)}`);
  }
  const raw = 'insufficient credits zzz';
  if ((await page.locator('#messages').innerText()).includes(raw)) {
    throw new Error(`o texto cru do provedor apareceu no histórico: ${raw}`);
  }
}

export const FLOWS: VerifyFlow[] = [
  {
    name: 'primeira-abertura',
    description: 'primeira abertura com a pasta das notas e o cofre do Obsidian como opção',
    vault: (runtime) => path.join(runtime, 'Documents', 'Summa'),
    prepare: prepararPrimeiraAbertura,
    run: primeiraAbertura,
  },
  {
    name: 'configuracoes',
    description: 'abre a Mesa e as Configurações',
    prepare: prepararCursoBasico,
    run: abrirConfiguracoes,
  },
  {
    name: 'livros',
    description: 'importa um livro sintético e abre o leitor',
    prepare: prepararAcervo,
    run: abrirLivro,
  },
  {
    name: 'chat',
    description: 'manda uma mensagem e espera a resposta do OpenCode falso',
    prepare: prepararCursoBasico,
    env: {FAKE_OPENCODE_REPLY: 'Resposta de verificação do fluxo.'},
    run: mandarMensagem,
  },
  {
    name: 'modelo-recusado',
    description: 'turno recusado pelo modelo da conta (model_not_found)',
    prepare: (runtime, harness) => prepararConversaRecusada(runtime, harness, 'openai/gpt-6.2-astra'),
    env: {FAKE_OPENCODE_FAIL: 'model-not-found'},
    run: (context) => esperarTurnoRecusado(context, 'Modelo indisponível; troquei para o padrão. Envie de novo.'),
  },
  {
    name: 'conta-recusada',
    description: 'turno recusado pela conta xAI (invalid_grant)',
    prepare: (runtime, harness) => prepararConversaRecusada(runtime, harness, 'xai/grok-4.7'),
    env: {FAKE_OPENCODE_FAIL: 'auth-invalid-grant'},
    run: (context) => esperarTurnoRecusado(context, 'Reconecte o Grok em Configurações → Pastas e programas e envie de novo.'),
  },
  {
    name: 'erro-generico',
    description: 'falha do provedor sem classe conhecida, sem texto cru na tela (#577)',
    prepare: prepararCursoBasico,
    run: (context) => esperarTurnoRecusado(context, 'O OpenCode não respondeu neste turno.', 'falha do provedor'),
  },
  {
    name: 'compactacao-falha',
    description: 'compactação automática falhou: uma linha com a saída, sem toast (#599)',
    prepare: prepararCursoBasico,
    env: {FAKE_OPENCODE_AUTO_COMPACT: 'failed', FAKE_OPENCODE_AUTO_COMPACT_AFTER: '1', FAKE_OPENCODE_AUTO_COMPACT_MESSAGE: 'insufficient credits zzz', FAKE_OPENCODE_REPLY: 'Resposta de verificação de fluxo.'},
    run: (context) => esperarFalhaDeCompactacao(context, 'O OpenCode não conseguiu compactar o contexto. Abra uma sessão nova para continuar.'),
  },
];

function runDirectory(name: string): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').replace('T', '-').replace('Z', '');
  const base = path.join(DESK, '.runtime', 'verify-flow', `${stamp}-${name}`);
  fs.mkdirSync(base, {recursive: true});
  return base;
}

function readDeskLog(runtime: string): string {
  try {
    return fs.readFileSync(path.join(runtime, 'desk.log'), 'utf8');
  } catch {
    return '';
  }
}

async function captureThemes(page: Page, base: string, harness: VerifyHarness): Promise<string[]> {
  const paths: string[] = [];
  for (const [theme, file] of [['light', 'claro.png'], ['dark', 'escuro.png']] as const) {
    await harness.setTheme(page, theme);
    await harness.nextFrames(page, 2);
    const target = path.join(base, file);
    await page.screenshot({path: target});
    paths.push(target);
  }
  return paths;
}

function printFlowList(): void {
  console.log('Fluxos de verificação (npm run verify:flow -- <fluxo>):');
  for (const flow of FLOWS) console.log(`  ${flow.name}\t${flow.description}`);
}

function printReport(flow: VerifyFlow, base: string, shots: string[], logTail: string, errors: string[]): void {
  console.log(`fluxo: ${flow.name} — ${flow.description}`);
  console.log(`capturas:\n  claro: ${shots[0]}\n  escuro: ${shots[1]}`);
  console.log(`runtime: ${path.join(base, 'runtime')}`);
  if (errors.length) console.error(`log com erro (${errors.length} linha(s) em desk.log)`);
  console.log(`desk.log (últimas ${LOG_LINES} linhas):\n${logTail || '(desk.log ausente)'}`);
}

/**
 * Decisão final do fluxo, separada do Electron para o teste quebrar se o
 * `if (errors.length)` desaparecer.
 * @param {{failure?: unknown, closeFailure?: unknown, errors: string[]}} input
 * @returns {{ok: boolean, message: string}}
 * @example flowOutcome({errors: []}).ok // true
 */
export function flowOutcome({failure, closeFailure, errors}: {failure?: unknown; closeFailure?: unknown; errors: string[]}): {ok: boolean; message: string} {
  if (failure) return {ok: false, message: `fluxo falhou: ${failure instanceof Error ? failure.message : String(failure)}`};
  if (closeFailure) return {ok: false, message: `o app não fechou: ${closeFailure instanceof Error ? closeFailure.message : String(closeFailure)}`};
  if (errors.length) return {ok: false, message: `log com erro (${errors.length} linha(s) em desk.log)`};
  return {ok: true, message: ''};
}

async function execute(flow: VerifyFlow, base: string, harness: VerifyHarness): Promise<boolean> {
  const runtime = path.join(base, 'runtime');
  fs.mkdirSync(path.join(runtime, 'learning', 'Courses'), {recursive: true});
  flow.prepare?.(runtime, harness);
  let app: ElectronApplication | undefined;
  let page: Page | undefined;
  let failure: unknown;
  let closeFailure: unknown;
  let shots: string[] = [];
  try {
    app = await harness.launchDesk({runtime, env: {LEARNING_VAULT: flow.vault ? flow.vault(runtime) : runtime, ...flow.env}});
    page = await app.firstWindow();
    await page.waitForLoadState('load', {timeout: 30000}).catch(() => {});
    await harness.resizeWindow(app, page, WINDOW.width, WINDOW.height);
    await harness.freezeMotion(page);
    await flow.run({app, page, runtime, harness});
    shots = await captureThemes(page, base, harness);
  } catch (error) {
    failure = error;
    if (page) await page.screenshot({path: path.join(base, 'falha.png')}).catch(() => {});
  } finally {
    if (app) {
      await harness.closeApp(app, {ledgerDir: runtime}).catch((error) => {
        closeFailure = error;
      });
    }
  }
  const log = readDeskLog(runtime);
  const logTail = tailLines(log, LOG_LINES);
  const errors = logErrors(log);
  const outcome = flowOutcome({failure, closeFailure, errors});
  fs.writeFileSync(path.join(base, 'desk.log.txt'), log || logTail);
  if (shots.length) printReport(flow, base, shots, logTail, errors);
  else console.error(`fluxo: ${flow.name} — falhou; runtime: ${runtime}\ndesk.log (últimas ${LOG_LINES} linhas):\n${logTail || '(desk.log ausente)'}${errors.length ? `\nlog com erro (${errors.length} linha(s) em desk.log)` : ''}`);
  if (!outcome.ok) {
    console.error(`fluxo: ${flow.name} — ${outcome.message}; runtime: ${runtime}`);
    if (failure instanceof Error && failure.stack) console.error(failure.stack);
    return false;
  }
  return true;
}

async function main(): Promise<void> {
  const args = parseVerifyArgs(process.argv.slice(2));
  if (args.help) {
    console.log('uso: npm run verify:flow -- <fluxo> (ou --list)');
    return;
  }
  if (args.list) {
    printFlowList();
    return;
  }
  let flow: VerifyFlow;
  try {
    flow = resolveFlow(args.flow);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 2;
    return;
  }
  const base = runDirectory(flow.name);
  const ok = await execute(flow, base, await loadHarness());
  if (!ok) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
