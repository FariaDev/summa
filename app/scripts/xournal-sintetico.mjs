// @ts-check
/* Xournal++ sintético das provas xournal-e2e: gera um `.xopp` mínimo
   (XML compactado em gzip, formato 4 do Xournal++) com o texto-token
   da prova e lança o Xournal++ REAL instalado com HOME/XDG/TMPDIR
   temporários próprios (perfil vazio, nunca os dados reais do Lucas).
   Só as provas locais (fora do CI) usam este ajudante. */
import {execFile, spawn} from 'node:child_process';
import {existsSync, mkdirSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {gzipSync} from 'node:zlib';

import {ambienteIsolado, criarBaseIsolada} from './isolamento-captura.mjs';

/** Binário do Xournal++ instalado nesta máquina (prova local). */
export const BINARIO_XOURNAL = '/Applications/Xournal++.app/Contents/MacOS/xournalpp';
/** Texto-token sintético: só existe dentro da janela capturada. */
export const TEXTO_XOURNAL_SINTETICO = 'QUATERNIAO 7429';
/* fileURLToPath (não .pathname): a worktree tem espaço no caminho
   ("Hd 1tb") e o pathname percent-encoded quebrava o swift das sondas. */
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));

/**
 * Gera o `.xopp` sintético da prova (página A4 em branco com o
 * texto-token em fonte grande) e devolve o caminho.
 * @param {string} caminho destino `.xopp`
 * @param {string} [texto] texto visível da página
 * @returns {string}
 */
export function gerarXoppSintetico(caminho, texto = TEXTO_XOURNAL_SINTETICO) {
  const xml = `<?xml version="1.0" standalone="no"?>
<xournal creator="Summa xournal-e2e" fileversion="4">
<page width="595.276" height="841.890">
<background type="solid" color="#ffffff" style="plain"/>
<layer>
<text font="Sans" size="30" x="70" y="130" color="#000000">${texto}</text>
</layer>
</page>
</xournal>
`;
  mkdirSync(path.dirname(caminho), {recursive: true});
  writeFileSync(caminho, gzipSync(Buffer.from(xml, 'utf8')));
  return caminho;
}

/**
 * Base temporária própria do Xournal++ da prova (filha da base
 * isolada do roteiro): perfil GTK vazio sob ela.
 * @param {ReturnType<typeof criarBaseIsolada>} iso base do roteiro
 * @returns {{homeIso: string, xdgConfig: string, xdgData: string, tmpDir: string}}
 */
export function baseXournalDaProva(iso) {
  const raiz = path.join(iso.base, 'xournal-iso');
  const dirs = {
    homeIso: path.join(raiz, 'home'),
    xdgConfig: path.join(raiz, 'xdg-config'),
    xdgData: path.join(raiz, 'xdg-data'),
    tmpDir: path.join(raiz, 'tmp'),
  };
  for (const dir of Object.values(dirs)) mkdirSync(dir, {recursive: true});
  return dirs;
}

/**
 * Lança o Xournal++ real com o `.xopp` sintético, com ambiente 100%
 * temporário construído por `ambienteIsolado` sobre a base do
 * roteiro (HOME/TMPDIR/XDG sob a base; o perfil nasce vazio).
 * @param {ReturnType<typeof criarBaseIsolada>} iso base do roteiro
 * @param {string} arquivoXopp `.xopp` sintético gerado
 * @returns {import('node:child_process').ChildProcess}
 */
export function lancarXournalIsolado(iso, arquivoXopp) {
  if (!existsSync(BINARIO_XOURNAL)) {
    throw new Error(`Xournal++ real não achado em ${BINARIO_XOURNAL}; esperado o app instalado em /Applications`);
  }
  const perfil = baseXournalDaProva(iso);
  const env = ambienteIsolado(iso, {
    LANG: 'pt_BR.UTF-8', LC_ALL: 'pt_BR.UTF-8', OPENCODE_DISABLE_AUTOUPDATE: '1',
  });
  env.HOME = perfil.homeIso;
  env.XDG_CONFIG_HOME = perfil.xdgConfig;
  env.XDG_DATA_HOME = perfil.xdgData;
  env.TMPDIR = perfil.tmpDir;
  env.TEMP = perfil.tmpDir;
  env.TMP = perfil.tmpDir;
  delete env.LEARNING_DESK_RUNTIME;
  delete env.SUMMA_NATIVO_CASCA_DIR;
  return spawn(BINARIO_XOURNAL, [arquivoXopp], {env, stdio: ['ignore', 'pipe', 'pipe']});
}

/**
 * Encerra SÓ o Xournal++ iniciado pela prova (SIGTERM com espera,
 * SIGKILL se insistir). Nunca mata outro processo.
 * @param {import('node:child_process').ChildProcess} filho
 * @returns {Promise<void>}
 */
export async function encerrarXournalDaProva(filho) {
  if (filho.exitCode !== null) return;
  try { filho.kill('SIGTERM'); } catch { /* já saiu */ }
  for (let tentativa = 0; tentativa < 30 && filho.exitCode === null; tentativa++) {
    await new Promise((r) => setTimeout(r, 100));
  }
  if (filho.exitCode !== null) return;
  try { filho.kill('SIGKILL'); } catch { /* já saiu */ }
  for (let tentativa = 0; tentativa < 20 && filho.exitCode === null; tentativa++) {
    await new Promise((r) => setTimeout(r, 100));
  }
}

/**
 * Geometria da janela do pid (`"wid x,y,w,h"`, janela.swift).
 * @param {number} pid @returns {Promise<string>}
 */
export function geometriaJanela(pid) {
  return new Promise((resolve, reject) => {
    execFile('swift', [path.join(RAIZ_SCRIPTS, 'janela.swift'), String(pid)],
      (erro, texto) => (erro || !String(texto).trim()
        ? reject(new Error('janela.swift: nenhuma janela do pid'))
        : resolve(String(texto).trim())));
  });
}

/**
 * Ativa o app do pid e fotografa só a janela dele (screencapture -l).
 * @param {number} pid @param {string} destino PNG @returns {Promise<void>}
 */
export async function fotografarJanela(pid, destino) {
  const [wid] = (await esperarJanela(pid)).split(/\s+/);
  await new Promise((resolve) => {
    execFile('swift', [path.join(RAIZ_SCRIPTS, 'ativar-app.swift'), String(pid)], () => resolve(undefined));
  });
  await new Promise((resolve, reject) => {
    execFile('screencapture', ['-x', '-o', '-l', wid, destino], (erro) => (erro ? reject(erro) : resolve(undefined)));
  });
  console.log(`foto: ${destino}`);
}

/**
 * Espera a janela do pid aparecer (o app sob contenção demora).
 * @param {number} pid @param {number} [limiteMs] @returns {Promise<string>} geometria
 */
export async function esperarJanela(pid, limiteMs = 120_000) {
  const limite = Date.now() + limiteMs;
  for (;;) {
    try { return await geometriaJanela(pid); } catch { /* ainda abrindo */ }
    if (Date.now() > limite) throw new Error(`janela do pid ${pid} não apareceu em ${limiteMs} ms`);
    await new Promise((r) => setTimeout(r, 500));
  }
}

/**
 * Sanitiza texto de prova para o repo: a casa real vira `~`
 * (nenhum caminho do Lucas em log/despjo commitado).
 * @param {string} texto @returns {string}
 */
export function sanitizarTextoProva(texto) {
  const casa = process.env.HOME || '';
  return casa ? texto.split(casa).join('~') : texto;
}
