// O que os testes de navegador dividem: o site montado num servidor local e o Chromium do desk/.
// SUMMA_DESK_DIR aponta para outro desk/ com node_modules; CHROMIUM_PATH, para outro Chromium.
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname, extname, join, normalize} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from '../build.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff': 'font/woff', '.woff2': 'font/woff2', '.png': 'image/png'};

// Módulos ES não carregam de file://; um servidor estático mínimo basta.
function serve(root) {
  const server = createServer(async (req, res) => {
    let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (path.endsWith('/')) path += 'index.html';
    try {
      const body = await readFile(join(root, path));
      res.writeHead(200, {'content-type': TYPES[extname(path)] || 'application/octet-stream'});
      res.end(body);
    } catch { res.writeHead(404); res.end(); }
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

/**
 * Monta o site, abre o Chromium, roda os cenários e soma as falhas no código de saída.
 * @param {(ctx: {browser: any, base: string, check: (ok: unknown, msg: string) => void}) => Promise<void>} cenarios
 * @example await comSite(async ({browser, base, check}) => { … check(true, 'abriu'); })
 */
export async function comSite(cenarios) {
  const {chromium} = createRequire(join(process.env.SUMMA_DESK_DIR || join(here, '../../desk'), 'package.json'))('playwright');
  const fails = [];
  const check = (ok, msg) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg); if (!ok) fails.push(msg); };
  const out = await mkdtemp(join(tmpdir(), 'summa-site-ui-'));
  await build({out, releases: join(here, 'fixtures/releases.json'), offline: false});
  const server = await serve(out);
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {});
  try {
    await cenarios({browser, base: `http://127.0.0.1:${server.address().port}/`, check});
  } finally {
    await browser.close();
    server.close();
    await rm(out, {recursive: true, force: true});
  }
  console.log(fails.length ? `\n${fails.length} falha(s)` : '\ntudo ok');
  process.exitCode = fails.length ? 1 : 0;
}
