import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {launchDesk, newRuntime, screenshotDirectory, seedCourse, seedNativeSession, writeConfigJson, writeDeskJson} from './helpers.mjs';
import {closeApp} from './proc-tree.mjs';

test('copiar figura do tutor avisa quando a conversão não consegue abrir o canvas', async () => {
  const runtime = newRuntime('chat-assets');
  const courseId = 'Synthetic';
  const course = seedCourse(runtime, courseId);
  const figure = path.join(course, 'curva.svg');
  fs.writeFileSync(figure, '<svg xmlns="http://www.w3.org/2000/svg" width="191" height="113"><rect width="191" height="113" fill="#edf4ff"/><path d="M10 100 Q100 0 181 28" fill="none" stroke="#2454a4" stroke-width="3"/></svg>');
  const session = seedNativeSession(runtime, [
    {role: 'assistant', content: [{type: 'text', text: `Curva de demonstração:\n\n![Curva sintética](${pathToFileURL(figure).href})`}]},
  ], {courseId});
  writeConfigJson(runtime, {vaultPath: runtime, courses: [{id: courseId, name: 'Matéria sintética', path: course}]});
  writeDeskJson(runtime, {courseId, session});

  const app = await launchDesk({runtime});
  try {
    const page = await app.firstWindow();
    await page.waitForLoadState('domcontentloaded');
    await page.waitForFunction(async expected => {
      const {S} = await import('./src/state.mjs');
      return S.connected && !S.connecting && S.currentSession === expected;
    }, session);
    const image = page.locator('#messages .img-wrap img[alt="Curva sintética"]');
    assert.match(await image.evaluate(async img => { await img.decode(); return img.src; }), /^data:image\/svg\+xml;/);
    await image.click();
    const dialog = page.locator('#image-dialog');
    await dialog.locator('#image-preview').evaluate(img => img.decode());

    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {write: async function writeImage(items) {
          await items[0].getType('image/png');
        }},
      });
      const prototype = HTMLCanvasElement.prototype;
      const getContext = prototype.getContext;
      prototype.getContext = function unavailableContext(kind, ...args) {
        if (kind === '2d' && this.width === 191 && this.height === 113) {
          prototype.getContext = getContext;
          return null;
        }
        return getContext.call(this, kind, ...args);
      };
    });
    await dialog.locator('#image-copy').click();
    const notice = page.locator('#toast .toast-item');
    const feedback = await notice.textContent();
    if (process.env.MESA_REVIEW_SHOTS) {
      const shot = path.join(screenshotDirectory('chat-assets-canvas'), 'estado.png');
      await page.screenshot({path: shot, animations: 'disabled'});
      console.log('captura: ' + shot);
    }
    assert.equal(feedback, 'Não foi possível converter a imagem.');
  } finally {
    await closeApp(app);
  }
});
