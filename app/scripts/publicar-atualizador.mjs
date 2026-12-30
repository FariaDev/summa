// @ts-check
/* Publicar o atualizador (passo final do Lucas, item 15 da PARIDADE):
   UM comando só, sem credencial nem endpoint embutidos — tudo vem do
   ambiente. Builda a produção assinada pela trava (`--features
   atualizador` + overlay montado na hora com o endpoint e a chave
   pública do ambiente), gera o `latest.json` estático do plugin e
   copia manifesto + `.app.tar.gz` + `.sig` para o destino do ambiente
   (pasta local ou montada/sincronizada pelo Lucas; subir é o rsync/
   rclone dele sobre essa pasta, se o destino for remoto).
   Uso:
     SUMMA_ATUALIZADOR_ENDPOINT=https://HOST/summa-nativo/latest.json \
     SUMMA_ATUALIZADOR_PUBKEY_FILE=$HOME/.config/summa-nativo/atualizador.pub \
     TAURI_SIGNING_PRIVATE_KEY=$HOME/.config/summa-nativo/atualizador.key \
     SUMMA_ATUALIZADOR_DESTINO_DIR=/caminho/de/transferencia \
     npm run publicar-atualizador [-- --simular]
   Opcional: SUMMA_ATUALIZADOR_NOTAS (notas da versão; default genérico),
   TAURI_SIGNING_PRIVATE_KEY_PASSWORD (só se a chave tiver senha). */

import {spawnSync} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {homedir, tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const RAIZ_TAURI = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Valida o ambiente recebido (só formato; existência de arquivo é do
 * chamador, que lê os dois arquivos antes). Cada erro nomeia a variável,
 * o valor recebido e o formato esperado.
 * @param {{endpoint: string, destinoDir: string, chavePrivada: string, pubkeyFile: string}} ambiente
 * @returns {string[]}
 */
export function validarAmbientePublicacao(ambiente) {
  const erros = [];
  const endpoint = ambiente.endpoint?.trim() ?? '';
  if (!endpoint) {
    erros.push('SUMMA_ATUALIZADOR_ENDPOINT vazio; esperado a URL https do latest.json publicado (ex.: https://HOST/summa-nativo/latest.json)');
  } else {
    let url = null;
    try { url = new URL(endpoint); } catch { url = null; }
    if (!url || url.protocol !== 'https:') {
      erros.push(`SUMMA_ATUALIZADOR_ENDPOINT=${JSON.stringify(endpoint)}; esperado URL https:// do latest.json (produção nunca anda em http)`);
    }
  }
  if (!ambiente.destinoDir?.trim()) {
    erros.push('SUMMA_ATUALIZADOR_DESTINO_DIR vazio; esperado a pasta local que recebe latest.json + artefatos (montada/sincronizada por você)');
  }
  if (!ambiente.chavePrivada?.trim()) {
    erros.push('TAURI_SIGNING_PRIVATE_KEY vazio; esperado o caminho da chave privada de produção (fora do repo, ex.: ~/.config/summa-nativo/atualizador.key)');
  }
  if (!ambiente.pubkeyFile?.trim()) {
    erros.push('SUMMA_ATUALIZADOR_PUBKEY_FILE vazio; esperado o caminho do .pub correspondente (ex.: ~/.config/summa-nativo/atualizador.pub)');
  }
  return erros;
}

/**
 * Overlay de produção montado na hora: endpoint e pubkey do ambiente,
 * artefato de updater ligado, nenhuma flag insegura (produção é https).
 * @param {{endpoint: string, pubkey: string}} entrada
 */
export function montarOverlayPublicacao(entrada) {
  return {
    plugins: {
      updater: {
        endpoints: [entrada.endpoint],
        pubkey: entrada.pubkey,
      },
    },
    bundle: {createUpdaterArtifacts: true},
  };
}

/**
 * `latest.json` estático (formato Static do plugin 2.14.1, o mesmo do
 * harness A.4): versão, notas, data e os dois alvos darwin com a mesma
 * url e a assinatura integral do `.sig`.
 * @param {{versao: string, notas: string, pubDateIso: string, urlTar: string, assinatura: string}} entrada
 */
export function montarLatestPublicacao(entrada) {
  const plataforma = {signature: entrada.assinatura, url: entrada.urlTar};
  return {
    version: entrada.versao,
    notes: entrada.notas,
    pub_date: entrada.pubDateIso,
    platforms: {
      'darwin-aarch64': plataforma,
      'darwin-aarch64-app': plataforma,
    },
  };
}

/** @param {string} caminho @returns {string} */
function lerObrigatorio(caminho, rotulo) {
  if (!existsSync(caminho)) {
    throw new Error(`${rotulo} não achado: ${caminho}; esperado o arquivo gerado pelo \`tauri signer generate\``);
  }
  return readFileSync(caminho, 'utf8');
}

/**
 * O passo final de verdade: valida, builda pela trava, gera o manifesto
 * e copia os três arquivos ao destino. Lança erro nomeado em qualquer
 * etapa; o overlay temporário sai sempre.
 * @param {NodeJS.ProcessEnv} ambiente
 * @param {boolean} simular
 */
function executarPublicacao(ambiente, simular) {
  const planoAmbiente = {
    endpoint: ambiente.SUMMA_ATUALIZADOR_ENDPOINT ?? '',
    destinoDir: ambiente.SUMMA_ATUALIZADOR_DESTINO_DIR ?? '',
    chavePrivada: ambiente.TAURI_SIGNING_PRIVATE_KEY ?? '',
    pubkeyFile: ambiente.SUMMA_ATUALIZADOR_PUBKEY_FILE ?? '',
  };
  const erros = validarAmbientePublicacao(planoAmbiente);
  if (erros.length > 0) {
    throw new Error(`ambiente incompleto:\n${erros.map((e) => `  - ${e}`).join('\n')}`);
  }
  if (ambiente.SUMMA_SHIM_PROVA === '1') {
    throw new Error('SUMMA_SHIM_PROVA recebido "1"; esperado "0" ou ausente na publicação de produção (shim de prova nunca é publicado)');
  }
  const destinoDir = resolve(planoAmbiente.destinoDir.replace(/^~(?=$|\/)/, homedir()));
  const pubkey = lerObrigatorio(planoAmbiente.pubkeyFile, 'chave pública').trim();
  const chavePrivada = resolve(planoAmbiente.chavePrivada.replace(/^~(?=$|\/)/, homedir()));
  if (!existsSync(chavePrivada)) {
    throw new Error(`chave privada não achada: ${chavePrivada}; esperado o arquivo fora do repo (nunca commite)`);
  }
  const configBase = JSON.parse(readFileSync(join(RAIZ_TAURI, 'src-tauri/tauri.conf.json'), 'utf8'));
  const versao = String(configBase.version);
  const notas = ambiente.SUMMA_ATUALIZADOR_NOTAS?.trim() || `Summa ${versao}.`;
  const nomeTar = `summa-nativo-tauri_${versao}_aarch64.app.tar.gz`;
  const urlBase = planoAmbiente.endpoint.slice(0, planoAmbiente.endpoint.lastIndexOf('/') + 1);
  const plano = {
    versao,
    endpoint: planoAmbiente.endpoint,
    destinoDir,
    artefatos: ['latest.json', nomeTar, `${nomeTar}.sig`],
    build: '--features atualizador (overlay temporário do ambiente, pela trava comum/pesado.sh)',
  };
  if (simular) {
    console.log(JSON.stringify({simulado: true, plano}, null, 2));
    return;
  }

  const dirTemp = mkdtempSync(join(tmpdir(), 'summa-publicar-atualizador-'));
  try {
    const caminhoOverlay = join(dirTemp, 'tauri.publicar.conf.json');
    writeFileSync(caminhoOverlay, JSON.stringify(montarOverlayPublicacao({
      endpoint: planoAmbiente.endpoint, pubkey,
    }), null, 2) + '\n');
    const pesado = join(RAIZ_TAURI, './comum/pesado.sh');
    const resultado = spawnSync(pesado, ['./node_modules/.bin/tauri', 'build', '--features', 'atualizador', '--config', caminhoOverlay, '--bundles', 'app'], {
      cwd: RAIZ_TAURI,
      stdio: 'inherit',
      env: {...ambiente, TAURI_SIGNING_PRIVATE_KEY: chavePrivada},
    });
    if (resultado.status !== 0) {
      throw new Error(`build de produção falhou (código ${resultado.status}); esperado exit 0 do tauri build pela trava`);
    }
    const targetDir = ambiente.CARGO_TARGET_DIR ?? join(homedir(), 'Library/Caches/summa-nativo/target-tauri');
    const pastaBundle = join(targetDir, 'release/bundle/macos');
    const executavel = join(pastaBundle, 'Summa.app', 'Contents', 'MacOS', 'summa-nativo-tauri');
    const scanner = join(RAIZ_TAURI, 'scripts', 'verificar-release-sem-harness.mjs');
    const scan = spawnSync(process.execPath, [scanner, '--binario', executavel, '--dist', join(RAIZ_TAURI, 'dist')], {
      cwd: RAIZ_TAURI,
      stdio: 'inherit',
    });
    if (scan.error) {
      throw new Error(`scanner release não executou; recebido ${scan.error.message}; esperado node verificar-release-sem-harness.mjs concluído`);
    }
    if (scan.status !== 0) {
      throw new Error(`scanner release reprovou o artefato (código ${scan.status}); esperado executável e dist sem harness antes de copiar latest.json/.app.tar.gz`);
    }
    const caminhoTar = join(pastaBundle, nomeTar);
    const caminhoSig = `${caminhoTar}.sig`;
    const assinatura = lerObrigatorio(caminhoSig, 'assinatura').trim();
    lerObrigatorio(caminhoTar, 'artefato');
    const latest = montarLatestPublicacao({
      versao,
      notas,
      pubDateIso: new Date().toISOString().replace(/\.\d+Z$/, 'Z'),
      urlTar: `${urlBase}${nomeTar}`,
      assinatura,
    });
    mkdirSync(destinoDir, {recursive: true});
    writeFileSync(join(destinoDir, 'latest.json'), JSON.stringify(latest, null, 2) + '\n');
    cpSync(caminhoTar, join(destinoDir, nomeTar));
    cpSync(caminhoSig, join(destinoDir, `${nomeTar}.sig`));
    console.log(`publicado em ${destinoDir}: latest.json, ${nomeTar}, ${nomeTar}.sig (versão ${versao})`);
  } finally {
    rmSync(dirTemp, {recursive: true, force: true});
  }
}

const ehPrincipal = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (ehPrincipal) {
  try {
    executarPublicacao(process.env, process.argv.includes('--simular'));
  } catch (erro) {
    console.error(`publicar-atualizador falhou: ${erro?.message ?? erro}`);
    process.exitCode = 1;
  }
}
