// @ts-check
/* Lojas do boot no test:janela (suite-boot-bytes): semeia o estado travado
   `plano-congelado` na pasta isolada da casca (montarEstadoTravado do módulo
   compartilhado — semente nunca aqui) e compara os bytes antes/depois do app.
   `review-schedule.json` tem de ficar byte a byte igual (a fiel não regrava
   no boot); `study-stats.json` igual salvo o que a fiel grava a cada boot:
   `CAMPOS_DE_BOOT` do módulo e os voláteis de processo listados abaixo com a
   origem na fiel (arquivo:linha). O teste seco (tests/lojas-boot.test.mjs)
   prova a comparação: igual passa; mudança fora da lista falha nomeando o
   campo e os dois valores. */
import {readFileSync, rmSync} from 'node:fs';
import {join} from 'node:path';

import {conferirSementeSintetica} from '../scripts/isolamento-captura.mjs';
import {
  CAMPOS_DE_BOOT, INSTANTE_CONGELADO_MS, montarEstadoTravado,
} from '../scripts/semente-estado-travado.mjs';

export const MARCADOR_CURSO_BOOT = 'Estudo (B.1)';
export const LOJAS_DO_BOOT = Object.freeze(['review-schedule.json', 'study-stats.json']);

/* Voláteis que a fiel regrava a cada processo no boot (RESULTADO-BOOT-SEM-
   REGRAVAR.md §1, arquivo vendorizado casca-real/src/study-data/statistics.cjs
   = desk/src/study-data/statistics.cjs v1.5.3):
   - meta.boot: `claimBoot` troca por {id: PROCESS.id, at: PROCESS.at}
     (statistics.cjs:292), gravado no `show` (:495) e no batimento (:392).
   - meta.seen: um id aleatório por evento (`addSeen`, :265-269), no `show`
     (:496) e no batimento (:393).
   - meta.beats: a régua do batimento anda para o agora no `show` (:491) e
     quando a sessão roda no batimento (:390).
   - meta.lifecycle: o `show` do boot grava {kind, at} (:494), mas o
     primeiro batimento relê a loja em `readStore` (freshStore sem lifecycle,
     :97-115 e :151-237) e `recordActivity` grava em :394 sem esse campo —
     depois do batimento a fiel não tem `meta.lifecycle`; a comparação exige
     ausente.
   `meta.frozen` NÃO é volátil: é `CAMPOS_DE_BOOT` do módulo (o `show` grava
   false, statistics.cjs:493; o batimento preserva, :391). */
export const VOLATEIS_STUDY_STATS = Object.freeze([
  'meta.boot',
  'meta.seen',
  'meta.beats',
  'meta.lifecycle',
]);

/** Valor que a fiel deixa em cada campo de `CAMPOS_DE_BOOT` depois do boot. */
export const VALORES_DE_BOOT_ESPERADOS = Object.freeze({
  'meta.frozen': false,
});

/** Lê os bytes das lojas do boot na pasta isolada da casca. @param {string} dir */
export function bytesLojasBoot(dir) {
  /** @type {Record<string, string>} */
  const bytes = {};
  for (const nome of LOJAS_DO_BOOT) bytes[nome] = readFileSync(join(dir, 'estudo', nome), 'utf8');
  return bytes;
}

/**
 * Semeia o preset `plano-congelado` na pasta isolada (via montarEstadoTravado,
 * sem copiar dado) e devolve os bytes das lojas antes do app subir.
 * @param {string} dir
 * @returns {Record<string, string>}
 */
export function semearLojasBoot(dir) {
  rmSync(dir, {recursive: true, force: true});
  montarEstadoTravado('plano-congelado', {
    lado: 'porte', raiz: dir, tema: 'claro', instanteMs: INSTANTE_CONGELADO_MS,
  });
  conferirSementeSintetica(dir, MARCADOR_CURSO_BOOT);
  return bytesLojasBoot(dir);
}

/** Erro nomeado da comparação das lojas do boot. */
export class ErroLojasBoot extends Error {}

/** @param {string} campo @returns {string} */
function caminhoLocalDoCampoDeBoot(campo) {
  if (!campo.startsWith('studyStats.')) {
    throw new ErroLojasBoot(`CAMPOS_DE_BOOT: campo ${JSON.stringify(campo)}; esperado prefixo "studyStats."`);
  }
  return campo.slice('studyStats.'.length);
}

/** @param {any} valor @param {string} caminho @returns {any} */
function lerCaminho(valor, caminho) {
  return caminho.split('.').reduce((no, parte) => (no && typeof no === 'object' ? no[parte] : undefined), valor);
}

/** Apaga o caminho pontilhado de uma cópia parseada (some da comparação). @param {any} alvo @param {string} caminho */
function apagarCaminho(alvo, caminho) {
  const partes = caminho.split('.');
  let no = alvo;
  for (const parte of partes.slice(0, -1)) {
    if (!no || typeof no !== 'object') return;
    no = no[parte];
  }
  if (no && typeof no === 'object') delete no[partes[partes.length - 1]];
}

/** Valor para a mensagem de erro: JSON ou `<ausente>` (JSON.stringify(undefined) não é texto). @param {unknown} valor */
function valorLegivel(valor) {
  return valor === undefined ? '<ausente>' : JSON.stringify(valor);
}

/** @param {string} antes @param {string} depois @returns {string} */
function trechoDiferenca(antes, depois) {
  let i = 0;
  while (i < antes.length && i < depois.length && antes[i] === depois[i]) i++;
  const inicio = Math.max(0, i - 30);
  return `antes=${JSON.stringify(antes.slice(inicio, i + 60))} depois=${JSON.stringify(depois.slice(inicio, i + 60))} (1ª diferença no byte ${i})`;
}

/**
 * Primeira diferença entre dois valores JSON (ordem de chaves inclusa).
 * @param {any} antes @param {any} depois @param {string} caminho
 * @returns {{caminho: string, antes: unknown, depois: unknown}}
 */
function primeiraDivergencia(antes, depois, caminho) {
  const ambosObjetos = antes !== null && depois !== null && typeof antes === 'object' && typeof depois === 'object';
  if (!ambosObjetos) {
    if (JSON.stringify(antes) !== JSON.stringify(depois)) return {caminho: caminho || '<raiz>', antes, depois};
    return {caminho: '', antes: undefined, depois: undefined};
  }
  if (Array.isArray(antes) !== Array.isArray(depois)) return {caminho: caminho || '<raiz>', antes, depois};
  if (Array.isArray(antes)) {
    const n = Math.max(antes.length, depois.length);
    for (let i = 0; i < n; i++) {
      const filho = `${caminho}[${i}]`;
      if (i >= antes.length || i >= depois.length) return {caminho: filho, antes: antes[i], depois: depois[i]};
      const achado = primeiraDivergencia(antes[i], depois[i], filho);
      if (achado.caminho) return achado;
    }
    return {caminho: '', antes: undefined, depois: undefined};
  }
  const chavesAntes = Object.keys(antes);
  const chavesDepois = Object.keys(depois);
  for (const chave of new Set([...chavesAntes, ...chavesDepois])) {
    const filho = caminho ? `${caminho}.${chave}` : chave;
    if (!(chave in antes) || !(chave in depois)) return {caminho: filho, antes: antes[chave], depois: depois[chave]};
  }
  if (chavesAntes.join('\n') !== chavesDepois.join('\n')) {
    return {caminho: `${caminho || '<raiz>'} (ordem das chaves)`, antes: chavesAntes, depois: chavesDepois};
  }
  for (const chave of chavesAntes) {
    const achado = primeiraDivergencia(antes[chave], depois[chave], caminho ? `${caminho}.${chave}` : chave);
    if (achado.caminho) return achado;
  }
  return {caminho: '', antes: undefined, depois: undefined};
}

/**
 * Confere as lojas depois do boot contra os bytes semeados.
 * @param {Record<string, string>} antes
 * @param {string} dir
 * @returns {{detalhe: string}}
 */
export function compararLojasBoot(antes, dir) {
  const depois = bytesLojasBoot(dir);
  if (depois['review-schedule.json'] !== antes['review-schedule.json']) {
    throw new ErroLojasBoot(
      `review-schedule.json: recebido ${trechoDiferenca(antes['review-schedule.json'], depois['review-schedule.json'])}; esperado byte a byte igual ao semeado (a fiel não regrava no boot)`,
    );
  }
  const antesStats = JSON.parse(/** @type {string} */ (antes['study-stats.json']));
  const depoisStats = JSON.parse(/** @type {string} */ (depois['study-stats.json']));
  /* Só os campos de boot de `study-stats.json` entram nesta comparação: os
     demais de `CAMPOS_DE_BOOT` (conversations/free) vivem em outros arquivos
     e são cobertos pela projeção do estado travado. */
  const camposDeBootStats = CAMPOS_DE_BOOT.filter((campo) => campo.startsWith('studyStats.'));
  for (const campo of camposDeBootStats) {
    const caminho = caminhoLocalDoCampoDeBoot(campo);
    if (!(caminho in VALORES_DE_BOOT_ESPERADOS)) {
      throw new ErroLojasBoot(`CAMPOS_DE_BOOT: campo ${JSON.stringify(campo)} sem valor esperado em lojas-boot.mjs; esperado entrada em VALORES_DE_BOOT_ESPERADOS`);
    }
    const esperado = VALORES_DE_BOOT_ESPERADOS[/** @type {keyof typeof VALORES_DE_BOOT_ESPERADOS} */ (caminho)];
    const recebido = lerCaminho(depoisStats, caminho);
    if (recebido !== esperado) {
      throw new ErroLojasBoot(`study-stats.json: campo ${caminho}: recebido ${valorLegivel(recebido)}; esperado ${valorLegivel(esperado)} (${campo} de CAMPOS_DE_BOOT: o show do boot grava false como a fiel, statistics.cjs:493)`);
    }
    apagarCaminho(antesStats, caminho);
    apagarCaminho(depoisStats, caminho);
  }
  if ('lifecycle' in depoisStats.meta) {
    throw new ErroLojasBoot(`study-stats.json: campo meta.lifecycle: recebido ${valorLegivel(depoisStats.meta.lifecycle)}; esperado <ausente> (depois do primeiro batimento a fiel regrava a loja sem meta.lifecycle: readStore não o restaura, statistics.cjs:151-237, e recordActivity grava em :394)`);
  }
  for (const caminho of VOLATEIS_STUDY_STATS) {
    apagarCaminho(antesStats, caminho);
    apagarCaminho(depoisStats, caminho);
  }
  if (`${JSON.stringify(antesStats, null, 1)}\n` !== `${JSON.stringify(depoisStats, null, 1)}\n`) {
    const divergencia = primeiraDivergencia(antesStats, depoisStats, '');
    throw new ErroLojasBoot(
      `study-stats.json: campo ${divergencia.caminho}: recebido ${valorLegivel(divergencia.depois)}; esperado ${valorLegivel(divergencia.antes)} (igual ao preset salvo CAMPOS_DE_BOOT e voláteis de boot)`,
    );
  }
  return {
    detalhe: `lojas do boot: review-schedule inalterado (${depois['review-schedule.json'].length} B), study-stats igual salvo voláteis (${depois['study-stats.json'].length} B)`,
  };
}
