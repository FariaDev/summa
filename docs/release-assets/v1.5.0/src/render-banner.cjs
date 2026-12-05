/* Banner do README (1.5.0; nasceu na 1.3.0, #21), na arte aprovada da marca
   (`docs/design/marca/divulgacao.html`, prancheta D: marca + lema + app). A
   arte é a mesma; só a janela do app troca pela captura nova desta pasta
   (`app-{claro,escuro}-{pt,en}.png`, do `shoot-app.mjs`), sem mexer nas
   imagens da marca. No inglês o lema dá lugar à frase aprovada em inglês do
   mesmo HTML. Rasteriza no Chromium do Electron. Rode a partir de `desk/`,
   depois do `shoot-app.mjs`:
     node_modules/.bin/electron ../docs/release-assets/v1.5.0/src/render-banner.cjs
   Os arquivos ficam em `docs/release-assets/v1.5.0/`. */
const {app, BrowserWindow} = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');

const SRC = __dirname;
const ROOT = path.resolve(SRC, '..', '..', '..', '..');
const HTML = path.join(ROOT, 'docs', 'design', 'marca', 'divulgacao.html');
const OUT = path.resolve(SRC, '..');
const WIDTH = 1280;
const HEIGHT = 640;

const source = fs.readFileSync(HTML, 'utf8');
const lineEn = /const LINE_EN='([^']*)';/.exec(source)?.[1];
if (!lineEn) throw new Error(`sem LINE_EN em ${HTML}; esperado const LINE_EN='...'`);

/* Troca a janela da prancheta D pela captura nova e, no inglês, o lema pela
   frase aprovada. O lema é latino e vale nas duas línguas, mas o README em
   inglês já usava a frase desde a 1.3.0. */
function boardScript(shot, english) {
  return `(()=>{
   const img=document.querySelector('.shot img');
   if(!img)throw new Error('prancheta D sem .shot img; esperado ?board=D-claro ou D-escuro');
   img.src=${JSON.stringify(pathToFileURL(shot).href)};
   if(${english}){
    const motto=document.querySelector('.motto');
    if(!motto)throw new Error('prancheta D sem .motto');
    motto.className='line';
    motto.textContent=${JSON.stringify(lineEn)};
   }
  })()`;
}

async function settle(win) {
  const ok = await win.webContents.executeJavaScript(`(async()=>{
   await document.fonts.ready;
   await Promise.all([...document.images].map(image=>image.decode()));
   await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
   return document.fonts.check('500 20px "STIX Two Text"');
  })()`);
  if (!ok) throw new Error('STIX Two Text não carregou; confira docs/design/carbon-r2/fonts');
}

async function capture(win, file, scale) {
  const dbg = win.webContents.debugger;
  if (!dbg.isAttached()) dbg.attach('1.3');
  await dbg.sendCommand('Emulation.setDeviceMetricsOverride', {width: WIDTH, height: HEIGHT, deviceScaleFactor: scale, mobile: false});
  const shot = await dbg.sendCommand('Page.captureScreenshot', {format: 'png', clip: {x: 0, y: 0, width: WIDTH, height: HEIGHT, scale: 1}});
  dbg.detach();
  fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
  console.log(JSON.stringify({file: path.basename(file), width: WIDTH * scale, height: HEIGHT * scale}));
}

async function render(win, theme, lang) {
  const shot = path.join(OUT, `app-${theme}-${lang}.png`);
  if (!fs.existsSync(shot)) throw new Error(`falta ${path.relative(ROOT, shot)}; rode antes o shoot-app.mjs`);
  await win.loadURL(`${pathToFileURL(HTML).href}?board=D-${theme}`);
  await win.webContents.executeJavaScript(boardScript(shot, lang === 'en'));
  await settle(win);
  const name = lang === 'en' ? `banner-readme-en-${theme}.png` : `banner-readme-${theme}.png`;
  await capture(win, path.join(OUT, name), 2);
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({show: false, width: WIDTH, height: HEIGHT, webPreferences: {sandbox: true, contextIsolation: true}});
  try {
    for (const lang of ['pt', 'en']) for (const theme of ['claro', 'escuro']) await render(win, theme, lang);
  } finally {
    win.destroy();
  }
  app.exit(0);
}).catch((error) => { console.error(error); app.exit(1); });
