// @ts-check
/* Par pós-gesto (Duet 17/12 07:22): o estado ANTES do gesto confere com a
   semente declarada nos dois lados, o gesto é o mesmo roteiro, o hash
   pós-gesto do porte é igual ao do fiel e, no B7#2, o conjunto de arquivos
   de livros/ (nomes e bytes) é igual nos dois lados. Qualquer descompasso
   deixa o par inválido nomeando o item, os valores dos dois lados e o
   esperado (mesmo estilo de ERRO_ESTADO_TRAVADO/camposDeBoot). */
import {createHash} from 'node:crypto';
import {existsSync, readFileSync, readdirSync} from 'node:fs';
import path from 'node:path';

export const TIPO_PAR_POS_GESTO = 'pos-gesto';

function sha256Hex(texto) {
  return createHash('sha256').update(texto).digest('hex');
}

function canonizar(valor) {
  if (valor === null || typeof valor !== 'object') {
    if (valor === undefined) return 'null';
    if (typeof valor === 'number' && !Number.isFinite(valor)) return 'null';
    return JSON.stringify(valor);
  }
  if (Array.isArray(valor)) return `[${valor.map((item) => canonizar(item === undefined ? null : item)).join(',')}]`;
  const chaves = Object.keys(valor).filter((chave) => valor[chave] !== undefined).sort();
  return `{${chaves.map((chave) => `${JSON.stringify(chave)}:${canonizar(valor[chave])}`).join(',')}}`;
}

function arquivosSobLivros(raiz) {
  if (!existsSync(raiz)) return [];
  const encontrados = [];
  const pilha = [raiz];
  while (pilha.length) {
    const atual = pilha.pop();
    for (const entrada of readdirSync(atual, {withFileTypes: true}).sort((a, b) => a.name.localeCompare(b.name))) {
      const abs = path.join(atual, entrada.name);
      if (entrada.isDirectory()) pilha.push(abs);
      else if (entrada.isFile()) encontrados.push(path.relative(raiz, abs).split(path.sep).join('/'));
    }
  }
  return encontrados.sort();
}

/** Conjunto de arquivos de `livros/` (nomes relativos, tamanho e sha256 dos bytes). */
export function lerConjuntoLivros(raiz) {
  const dir = path.join(raiz, 'livros');
  const arquivos = arquivosSobLivros(dir).map((caminho) => {
    const bytes = readFileSync(path.join(dir, ...caminho.split('/')));
    return {caminho, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex')};
  });
  return {arquivos};
}

function normalizarRoteiro(roteiro, rotulo) {
  if (roteiro === null || roteiro === undefined) return null;
  if (typeof roteiro === 'string' && roteiro !== '') return {id: roteiro, hash: sha256Hex(roteiro)};
  if (roteiro && typeof roteiro === 'object' && !Array.isArray(roteiro)
    && typeof roteiro.id === 'string' && roteiro.id !== '') {
    const hash = roteiro.hash === undefined ? sha256Hex(roteiro.id) : roteiro.hash;
    if (typeof hash === 'string' && /^[0-9a-f]{64}$/.test(hash)) return {id: roteiro.id, hash};
    throw new Error(`metadadoDoParPosGesto: roteiro.${rotulo}.hash=${JSON.stringify(roteiro.hash)}; esperado sha256 hex de 64 caracteres`);
  }
  throw new Error(`metadadoDoParPosGesto: roteiro.${rotulo}=${JSON.stringify(roteiro)}; esperado texto não vazio ou {id, hash}`);
}

function lerLadoPosGesto(lado, rotulo) {
  if (!lado || typeof lado !== 'object' || Array.isArray(lado)) {
    return {
      hashSemente: null, roteiro: null,
      antes: {hash: null, ok: false, divergencias: []},
      depois: null, livros: null,
    };
  }
  const antes = lado.antes && typeof lado.antes === 'object' ? lado.antes : {};
  return {
    hashSemente: typeof lado.hashSemente === 'string' && lado.hashSemente !== '' ? lado.hashSemente : null,
    roteiro: normalizarRoteiro(lado.roteiro, rotulo),
    antes: {
      hash: typeof antes.hash === 'string' && antes.hash !== '' ? antes.hash : null,
      ok: antes.ok === true,
      divergencias: Array.isArray(antes.divergencias) ? antes.divergencias.map(String) : [],
    },
    depois: typeof lado.depois?.hash === 'string' && lado.depois.hash !== '' ? lado.depois.hash : null,
    livros: lado.livros && typeof lado.livros === 'object' && Array.isArray(lado.livros.arquivos) ? lado.livros : null,
  };
}

function textoAntes(lado) {
  const conferencia = lado.antes.ok ? '' : ' (conferencia inválida)';
  const detalhe = lado.antes.divergencias.length ? ` [${lado.antes.divergencias.join('; ')}]` : '';
  return `${JSON.stringify(lado.antes.hash)}${conferencia}${detalhe}`;
}

/**
 * Monta o metadado do par capturado depois de um gesto. Cada lado traz
 * `{hashSemente, roteiro, antes:{hash, ok, divergencias}, depois:{hash}, livros?}`.
 * @param {string} estado
 * @param {Record<string, any> | null} ladoFiel
 * @param {Record<string, any> | null} ladoPorte
 * @param {{exigirLivros?: boolean}} [opcoes]
 */
export function metadadoDoParPosGesto(estado, ladoFiel, ladoPorte, opcoes = {}) {
  if (typeof estado !== 'string' || estado === '') {
    throw new Error(`metadadoDoParPosGesto: estado=${JSON.stringify(estado)}; esperado texto não vazio`);
  }
  const fiel = lerLadoPosGesto(ladoFiel, 'fiel');
  const porte = lerLadoPosGesto(ladoPorte, 'porte');
  const divergencias = [];
  const antesCerto = fiel.hashSemente !== null && porte.hashSemente !== null
    && fiel.hashSemente === porte.hashSemente
    && fiel.antes.ok && porte.antes.ok
    && fiel.antes.hash !== null && porte.antes.hash !== null
    && fiel.antes.hash === porte.antes.hash
    && fiel.antes.hash === fiel.hashSemente && porte.antes.hash === porte.hashSemente;
  if (!antesCerto) {
    divergencias.push(`antes: fiel=${textoAntes(fiel)} (semente=${JSON.stringify(fiel.hashSemente)}) `
      + `porte=${textoAntes(porte)} (semente=${JSON.stringify(porte.hashSemente)}); `
      + 'esperado sementes declaradas iguais (fiel===porte), antes.fiel === antes.porte e ambos === sementeDeclarada com conferência ok nos dois lados');
  }
  const roteiroIgual = fiel.roteiro !== null && porte.roteiro !== null
    && fiel.roteiro.id === porte.roteiro.id && fiel.roteiro.hash === porte.roteiro.hash;
  if (!roteiroIgual) {
    divergencias.push(`roteiro: fiel=${JSON.stringify(fiel.roteiro)} porte=${JSON.stringify(porte.roteiro)}; `
      + 'esperado mesmo identificador e hash do roteiro');
  }
  const depoisIgual = fiel.depois !== null && porte.depois !== null && fiel.depois === porte.depois;
  if (!depoisIgual) {
    divergencias.push(`depois: fiel=${JSON.stringify(fiel.depois)} porte=${JSON.stringify(porte.depois)}; `
      + 'esperado depois.porte === depois.fiel');
  }
  const exigirLivros = opcoes.exigirLivros === true || fiel.livros !== null || porte.livros !== null;
  if (exigirLivros) {
    const livrosIguais = fiel.livros !== null && porte.livros !== null
      && canonizar(fiel.livros) === canonizar(porte.livros);
    if (!livrosIguais) {
      divergencias.push(`livros: fiel=${JSON.stringify(fiel.livros)} porte=${JSON.stringify(porte.livros)}; `
        + 'esperado mesmo conjunto de arquivos em livros/ (nomes e bytes)');
    }
  }
  return {
    tipo: TIPO_PAR_POS_GESTO,
    estado,
    roteiro: {fiel: fiel.roteiro, porte: porte.roteiro},
    sementeDeclarada: {fiel: fiel.hashSemente, porte: porte.hashSemente},
    antes: {fiel: fiel.antes.hash, porte: porte.antes.hash},
    conferenciaAntes: {
      fiel: {ok: fiel.antes.ok, divergencias: fiel.antes.divergencias},
      porte: {ok: porte.antes.ok, divergencias: porte.antes.divergencias},
    },
    depois: {fiel: fiel.depois, porte: porte.depois},
    ...(exigirLivros ? {exigirLivros: true, livros: {fiel: fiel.livros, porte: porte.livros}} : {}),
    divergencias,
    valido: divergencias.length === 0,
  };
}

/** Valida de novo um metadado pós-gesto lido do disco (não confia em `valido`). */
export function validarMetadadoPosGesto(meta) {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) {
    return {ok: false, mensagem: `metadado pós-gesto recebido ${JSON.stringify(meta)}; esperado objeto {tipo:'pos-gesto', estado, roteiro, sementeDeclarada, antes, depois, valido}`};
  }
  const conferencia = meta.conferenciaAntes && typeof meta.conferenciaAntes === 'object' ? meta.conferenciaAntes : {};
  const reconstruir = (lado) => ({
    hashSemente: meta.sementeDeclarada?.[lado] ?? null,
    roteiro: meta.roteiro?.[lado] ?? null,
    antes: {
      hash: meta.antes?.[lado] ?? null,
      ok: conferencia?.[lado]?.ok === true,
      divergencias: Array.isArray(conferencia?.[lado]?.divergencias) ? conferencia[lado].divergencias : [],
    },
    depois: {hash: meta.depois?.[lado] ?? null},
    ...(meta.livros ? {livros: meta.livros[lado] ?? null} : {}),
  });
  const exigirLivros = meta.exigirLivros === true || meta.livros !== undefined;
  const recalculo = metadadoDoParPosGesto(meta.estado, reconstruir('fiel'), reconstruir('porte'), {exigirLivros});
  const divergencias = [...recalculo.divergencias];
  if (meta.valido !== true) divergencias.push(`valido=${JSON.stringify(meta.valido)}; esperado valido=true`);
  if (divergencias.length === 0 && Array.isArray(meta.divergencias) && meta.divergencias.length > 0) {
    divergencias.push(...meta.divergencias.map(String));
  }
  return {
    ok: divergencias.length === 0,
    estado: recalculo.estado,
    mensagem: divergencias.join('; ') || 'par pós-gesto inválido',
    meta: recalculo,
  };
}
