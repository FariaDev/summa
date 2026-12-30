// @ts-check
/* Abre o build do redesenho para usar à vontade, só com material inventado:
   pasta temporária nova a cada vez, sem ler nem gravar os dados da Summa
   instalada, sem rede e com o tutor de mentira dos testes.

   node scripts/abrir-redesenho.mjs <binário do app> [claro|escuro] [pt|en] */
import {existsSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {ambienteIsolado, conferirSementeSintetica, criarBaseIsolada, lancarAppIsolado} from './isolamento-captura.mjs';
import {semearAbrirRedesenho} from './semente-estado-travado.mjs';
import {TELAS} from './par-telas/index.mjs';

const RAIZ_TAURI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function principal() {
  const [informado, tema = 'claro', lingua = 'pt'] = process.argv.slice(2);
  const binario = informado ? path.resolve(informado) : '';
  if (!binario || !existsSync(binario) || !['claro', 'escuro'].includes(tema) || !['pt', 'en'].includes(lingua)) {
    console.error(`abrir-redesenho: recebido ${JSON.stringify(process.argv.slice(2))}; esperado <binário do app que exista> [claro|escuro] [pt|en]`);
    process.exit(1);
  }
  const iso = criarBaseIsolada('abrir-redesenho');
  const tela = /** @type {any} */ (TELAS)['tutor-sessao'];
  const materia = semearAbrirRedesenho(iso, tela, /** @type {'claro'|'escuro'} */ (tema), /** @type {'pt'|'en'} */ (lingua));
  conferirSementeSintetica(iso.runtimeDir, materia);
  const local = lingua === 'en' ? 'en_US.UTF-8' : 'pt_BR.UTF-8';
  const app = /** @type {import('node:child_process').ChildProcess} */ (lancarAppIsolado(iso, binario, ['-AppleLanguages', lingua === 'en' ? '(en)' : '(pt-BR)'], {
    env: ambienteIsolado(iso, {
      SUMMA_NATIVO_CASCA: '1', SUMMA_NATIVO_CASCA_DIR: iso.runtimeDir, SUMMA_NATIVO_TEMA: tema,
      SUMMA_NATIVO_TUTOR_FAKE: '1', SUMMA_NATIVO_FAKE_OPENCODE: path.join(RAIZ_TAURI, 'testes-fakes', 'fake-opencode.mjs'),
      SUMMA_NATIVO_DEBUG: '0', LANG: local, LC_ALL: local,
    }),
    stdio: 'ignore',
  }));
  console.log(`Summa do redesenho aberta com material inventado em ${iso.base}`);
  console.log('Feche o app, ou Ctrl+C aqui, para terminar. Cada abertura começa do zero.');
  for (const sinal of /** @type {const} */ (['SIGINT', 'SIGTERM'])) process.on(sinal, () => app.kill('SIGTERM'));
  app.on('exit', (codigo) => process.exit(codigo ?? 0));
}

principal();
