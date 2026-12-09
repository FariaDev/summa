// node tests/livros-tutor-model-mark-ui.mjs — o tutor dos Livros mostra a
// MESMA marca de turno recusado do chat principal (#653): a conversa do livro
// nasce com o modelo que o motor recusa no turno; o painel mostra a frase
// curta do aviso (#657) no lugar do erro, ao vivo e ao reabrir (a marca volta
// do descritor do livro), e o chip passa a mostrar a seleção recuperada.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {expect} from '@playwright/test';
import {gerarLivroPdf} from './fixtures/livros-pdf.mjs';
import {escolherLivros} from './fixtures/fake-livros-picker.mjs';
import {
  withArtifacts, launchDesk, newRuntime, seedCourse,
  writeConfigJson, writeDeskJson, statusOnline, resizeWindow, setTheme,
  reviewShot, screenshotDirectory,
} from './helpers.mjs';

const MARK_FALLBACK = 'Modelo indisponível; troquei para o padrão. Envie de novo.';
const shots = screenshotDirectory('marca-modelo-653-livros');

await withArtifacts('livros-tutor-model-mark', async ctx => {
  const runtime = ctx.runtime = newRuntime('livros-tutor-model-mark');
  const curso = seedCourse(runtime, 'calc');
  const arquivo = path.join(runtime, 'Algorithms in practice.pdf');
  const requestLog = path.join(runtime, 'requests.jsonl');
  writeConfigJson(runtime, {vaultPath: runtime, runtimePath: runtime, language: {ui: 'pt-BR', tutor: 'pt-BR'}, courses: [{id: 'calc', name: 'Cálculo', path: curso}]});
  writeDeskJson(runtime, {courseId: 'calc', theme: 'light', accent: 'violet', bounds: {width: 1400, height: 900},
    modelDefault: {provider: 'opencode', id: 'modelo-que-sumiu', effort: 'high'}});
  fs.writeFileSync(arquivo, gerarLivroPdf({paginas: 9}));
  const launch = env => launchDesk({runtime, env: {LEARNING_VAULT: runtime, FAKE_OPENCODE_LOG: requestLog, FAKE_OPENCODE_REPLY: 'Resposta do livro.', ...env}});

  const app = ctx.app = await launch({FAKE_OPENCODE_REFUSE_MODEL_TURN: 'opencode/modelo-que-sumiu', FAKE_OPENCODE_ANNOUNCE_MODEL: '1'});
  const page = await app.firstWindow();
  await statusOnline(page);
  await escolherLivros(app, [arquivo]);
  await page.locator('#livros-tab').click();
  await page.getByRole('button', {name: 'Adicionar livro'}).click();
  await page.getByRole('button', {name: /^(Continuar|Começar)$/}).click();
  await expect(page.locator('.livros-numero').first()).toHaveText('p. 1 / 9');
  const tutor = page.getByRole('complementary', {name: 'Tutor do livro'});
  const campo = tutor.getByRole('textbox');
  await campo.fill('Pergunta do livro recusada.');
  await tutor.getByRole('button', {name: 'Enviar'}).click();
  const avisoErro = tutor.locator('.livros-tutor-erro');
  /* A frase provisória da recusa ("Modelo indisponível.") chega antes do
     aviso atrasado da #657 trocá-la pela final: esperar o texto final. */
  try {
    await expect(avisoErro).toContainText(MARK_FALLBACK, {timeout: 30000});
  } catch { /* o texto lido abaixo entra na asserção com o valor que houver */ }
  const viva = (await avisoErro.textContent().catch(() => '')) || '';

  /* Capturas da marca nos dois tamanhos e temas (só com MESA_REVIEW_SHOTS). */
  await resizeWindow(app, page, 1400, 900);
  await reviewShot(page, shots, 'livros-1400-claro.png');
  await resizeWindow(app, page, 900, 700);
  await reviewShot(page, shots, 'livros-900-claro.png');
  await setTheme(page, 'dark');
  await resizeWindow(app, page, 1400, 900);
  await reviewShot(page, shots, 'livros-1400-escuro.png');
  await resizeWindow(app, page, 900, 700);
  await reviewShot(page, shots, 'livros-900-escuro.png');
  await setTheme(page, 'light');
  await resizeWindow(app, page, 1400, 900);

  assert.match(viva, new RegExp(MARK_FALLBACK.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), 'o painel do livro mostra a frase da marca, não a falha genérica');
  await expect(tutor.locator('.livros-tutor-modelo .mi-text')).toContainText('DeepSeek V4.1 Flash Free', {timeout: 30000});
  await app.close(); ctx.app = null;

  /* Reabrir: a marca volta do descritor do livro para o aviso do painel. */
  const reaberto = ctx.app = await launch({FAKE_OPENCODE_ANNOUNCE_MODEL: '1'});
  const novaPagina = await reaberto.firstWindow();
  await statusOnline(novaPagina);
  await novaPagina.locator('#livros-tab').click();
  await novaPagina.getByRole('button', {name: /^(Continuar|Começar)$/}).click();
  const novoTutor = novaPagina.getByRole('complementary', {name: 'Tutor do livro'});
  const novoErro = novoTutor.locator('.livros-tutor-erro');
  await expect(novoErro).toContainText(MARK_FALLBACK, {timeout: 30000});
  await expect(novoTutor.locator('.livros-tutor-modelo .mi-text')).toContainText('DeepSeek V4.1 Flash Free');
  const log = await novoTutor.getByRole('log').innerText();
  assert.equal(log.split('Pergunta do livro recusada.').length - 1, 1, 'a pergunta continua única no histórico reaberto');
  await reaberto.close(); ctx.app = null;
});
console.log('livros-tutor-model-mark: PASS — marca de recusa visível ao vivo e ao reabrir no tutor do livro');
