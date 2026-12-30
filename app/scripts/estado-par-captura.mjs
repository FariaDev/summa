// @ts-check
/* Esqueleto comum dos pares travados com captura em dois scripts (fiel e
   porte separados): cada lado monta o estado pelo módulo, confere o hash
   do disco no momento da foto, grava o metadado do lado e recompõe o
   metadado do par `{estado, hashDeclarado, hashFiel, hashPorte, valido}`;
   os comparadores recusam o metadado inválido nomeando os dois hashes,
   sem gerar relatório. `executarModoSeco` roda o roteiro sem app para
   provar que o estado monta e que um par divergente é recusado. */
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';

import {caminhoRealResolvido, caminhosDeDadosReais} from './isolamento-captura.mjs';
import {
  CAMPOS_DE_BOOT, TIPO_PAR_POS_GESTO, conferirEstadoTravado, hashEstadoAtual, lerConjuntoLivros,
  metadadoDoParPosGesto, montarEstadoTravado, validarMetadadoPosGesto,
} from './semente-estado-travado.mjs';

export const ORIGEM_FIXTURE_CI = 'fixture-ci';
export const TIPO_PAR_RUNTIME_VIRGEM = 'runtime-virgem';

function validarCaminhoRuntimeVirgem(caminho, base, rotulo, opcoes) {
  if (typeof caminho !== 'string' || caminho.trim() === '') {
    return `${rotulo} ausente`;
  }
  if (typeof base !== 'string' || base.trim() === '') {
    return `${rotulo}: base isolada ausente`;
  }
  const real = caminhoRealResolvido(caminho);
  const baseReal = caminhoRealResolvido(base);
  const proibidos = caminhosDeDadosReais({incluirRuntimeDoConfig: true, ...opcoes}).map((p) => caminhoRealResolvido(p));
  if (proibidos.some((proibido) => real === proibido || real.startsWith(`${proibido}${path.sep}`))) {
    return `${rotulo}=${JSON.stringify(real)} bate em pasta de dados real`;
  }
  if (real !== baseReal && !real.startsWith(`${baseReal}${path.sep}`)) {
    return `${rotulo}=${JSON.stringify(real)} fora da base isolada ${JSON.stringify(baseReal)}`;
  }
  return '';
}

function lerJsonSeExistir(caminho) {
  if (!existsSync(caminho)) return null;
  try {
    return JSON.parse(readFileSync(caminho, 'utf8'));
  } catch {
    return null;
  }
}

function caminhosDoMetadado(caminhoPar) {
  if (typeof caminhoPar !== 'string' || caminhoPar === '') {
    throw new Error(`caminho do metadado recebido ${JSON.stringify(caminhoPar)}; esperado caminho .json não vazio`);
  }
  const base = caminhoPar.replace(/\.json$/i, '');
  return {fiel: `${base}-fiel.json`, porte: `${base}-porte.json`};
}

function comporMetadado(estado, ladoFiel, ladoPorte) {
  const hashDeclarado = ladoFiel?.hashDeclarado ?? ladoPorte?.hashDeclarado ?? null;
  const hashFiel = ladoFiel?.hash ?? null;
  const hashPorte = ladoPorte?.hash ?? null;
  const bootFiel = ladoFiel?.valoresDeBoot ?? null;
  const bootPorte = ladoPorte?.valoresDeBoot ?? null;
  const divergenciaBoot = CAMPOS_DE_BOOT
    .filter((campo) => JSON.stringify(bootFiel?.[campo] ?? null) !== JSON.stringify(bootPorte?.[campo] ?? null))
    .map((campo) => `${campo}: fiel=${JSON.stringify(bootFiel?.[campo] ?? null)} porte=${JSON.stringify(bootPorte?.[campo] ?? null)}`);
  const valido = Boolean(
    ladoFiel?.ok && ladoPorte?.ok
    && hashDeclarado
    && ladoFiel.hashDeclarado === ladoPorte.hashDeclarado
    && hashFiel === hashDeclarado && hashPorte === hashDeclarado
    && divergenciaBoot.length === 0,
  );
  return {estado, hashDeclarado, hashFiel, hashPorte, camposDeBoot: {fiel: bootFiel, porte: bootPorte}, divergenciaBoot, valido};
}

function gravarJson(caminho, valor) {
  mkdirSync(path.dirname(caminho), {recursive: true});
  writeFileSync(caminho, `${JSON.stringify(valor, null, 2)}\n`);
}

/**
 * Confere o estado do lado no momento da foto, grava o metadado do lado e
 * recompõe o metadado do par (fiel + porte). Falha nomeando os dois hashes
 * quando o hash do lado não confere com o declarado.
 * @param {{estado: string, lado: 'fiel'|'porte', raiz: string, hashDeclarado: string, caminhoPar: string}} opcoes
 */
export function gravarEstadoLado({estado, lado, raiz, hashDeclarado, caminhoPar}) {
  if (lado !== 'fiel' && lado !== 'porte') {
    throw new Error(`gravarEstadoLado: lado=${JSON.stringify(lado)}; esperado 'fiel' ou 'porte'`);
  }
  const caminhos = caminhosDoMetadado(caminhoPar);
  const conferencia = conferirEstadoTravado({nome: estado, lado, raiz, hashDeclarado});
  const doLado = {
    estado, lado, hashDeclarado,
    hash: conferencia.hash, ok: conferencia.ok, divergencias: conferencia.divergencias,
    valoresDeBoot: conferencia.valoresDeBoot,
  };
  gravarJson(caminhos[lado], doLado);
  const outroLado = lado === 'fiel' ? 'porte' : 'fiel';
  const outro = lerJsonSeExistir(caminhos[outroLado]);
  const ladoFiel = lado === 'fiel' ? doLado : outro;
  const ladoPorte = lado === 'porte' ? doLado : outro;
  const metadado = comporMetadado(estado, ladoFiel, ladoPorte);
  gravarJson(caminhoPar, metadado);
  console.log(`estado travado (${estado} ${lado}): hashDeclarado=${hashDeclarado} hash=${conferencia.hash} valido=${metadado.valido}`);
  if (!conferencia.ok) {
    throw new Error(
      `ERRO_ESTADO_TRAVADO: estado=${estado} lado=${lado} hashDeclarado=${hashDeclarado} hash=${conferencia.hash}; `
      + `${conferencia.divergencias.join('; ') || 'hash do lado difere do declarado'}`,
    );
  }
  return {conferencia, metadado, caminhoPar, caminhos};
}

/**
 * Confere o estado ANTES do gesto contra a semente declarada; o resultado
 * vai para `gravarEstadoPosGestoLado` junto com o hash lido depois do gesto.
 * @param {{estado: string, lado: 'fiel'|'porte', raiz: string, hashSemente: string}} opcoes
 */
export function conferirAntesDoGesto({estado, lado, raiz, hashSemente}) {
  const conferencia = conferirEstadoTravado({nome: estado, lado, raiz, hashDeclarado: hashSemente});
  return {hash: conferencia.hash, ok: conferencia.ok, divergencias: conferencia.divergencias};
}

/**
 * Grava o metadado do lado e o metadado combinado do par pós-gesto. O hash
 * depois é lido do disco agora; o antes veio de `conferirAntesDoGesto`.
 * @param {{estado: string, lado: 'fiel'|'porte', raiz: string, hashSemente: string, roteiro: string | {id: string, hash?: string}, antes: {hash: string, ok: boolean, divergencias?: string[]}, caminhoPar: string, conferirLivros?: boolean}} opcoes
 */
export function gravarEstadoPosGestoLado({estado, lado, raiz, hashSemente, roteiro, antes, caminhoPar, conferirLivros = false}) {
  if (lado !== 'fiel' && lado !== 'porte') {
    throw new Error(`gravarEstadoPosGestoLado: lado=${JSON.stringify(lado)}; esperado 'fiel' ou 'porte'`);
  }
  if (typeof hashSemente !== 'string' || hashSemente === '') {
    throw new Error(`gravarEstadoPosGestoLado: hashSemente=${JSON.stringify(hashSemente)}; esperado sha256 hex de 64 caracteres`);
  }
  const caminhos = caminhosDoMetadado(caminhoPar);
  const depois = hashEstadoAtual({nome: estado, lado, raiz});
  const doLado = {
    tipo: TIPO_PAR_POS_GESTO, estado, lado, hashSemente, roteiro,
    antes: {
      hash: antes?.hash ?? null, ok: antes?.ok === true,
      divergencias: Array.isArray(antes?.divergencias) ? antes.divergencias : [],
    },
    depois: {hash: depois},
    ...(conferirLivros ? {livros: lerConjuntoLivros(raiz)} : {}),
  };
  gravarJson(caminhos[lado], doLado);
  const outroLado = lado === 'fiel' ? 'porte' : 'fiel';
  const outro = lerJsonSeExistir(caminhos[outroLado]);
  const ladoFiel = lado === 'fiel' ? doLado : outro;
  const ladoPorte = lado === 'porte' ? doLado : outro;
  const metadado = metadadoDoParPosGesto(estado, ladoFiel, ladoPorte, {exigirLivros: conferirLivros});
  gravarJson(caminhoPar, metadado);
  console.log(`estado travado pós-gesto (${estado} ${lado}): roteiro=${JSON.stringify(metadado.roteiro[lado]?.id ?? roteiro)} `
    + `hashSemente=${hashSemente} antes=${doLado.antes.hash} depois=${depois} valido=${metadado.valido}`);
  const antesRuim = !doLado.antes.ok || doLado.antes.hash !== hashSemente;
  if (antesRuim) {
    const linha = metadado.divergencias.find((d) => d.startsWith('antes:')) ?? metadado.divergencias.join('; ');
    throw new Error(`ERRO_ESTADO_TRAVADO: estado=${estado} lado=${lado} ${linha}`);
  }
  if (outro && !metadado.valido) {
    throw new Error(`ERRO_ESTADO_TRAVADO: estado=${estado} lado=${lado} ${metadado.divergencias.join('; ')}`);
  }
  return {metadado, caminhoPar, caminhos, depois};
}

/**
 * Valida o metadado combinado do par antes do comparador gerar relatório.
 * @param {string} caminhoEstado
 */
function validarMetadado(caminhoEstado, aceitarFixtureCi, opcoes = {}) {
  if (!caminhoEstado) {
    return {ok: false, mensagem: 'metadados do estado travado ausentes (recebido: ausente; esperado caminho JSON {estado, hashDeclarado, hashFiel, hashPorte, valido})'};
  }
  if (!existsSync(caminhoEstado)) {
    return {ok: false, mensagem: `metadados do estado travado não achados em ${caminhoEstado} (recebido: ausente; esperado JSON {estado, hashDeclarado, hashFiel, hashPorte, valido})`};
  }
  let meta;
  try {
    meta = JSON.parse(readFileSync(caminhoEstado, 'utf8'));
  } catch (erro) {
    return {ok: false, mensagem: `metadados do estado travado ilegíveis em ${caminhoEstado}: ${erro instanceof Error ? erro.message : String(erro)}`};
  }
  if (meta && typeof meta === 'object' && meta.tipo === TIPO_PAR_RUNTIME_VIRGEM) {
    const origemVirgem = meta.origem;
    if (origemVirgem !== undefined && origemVirgem !== ORIGEM_FIXTURE_CI) {
      return {ok: false, mensagem: `tipo="${TIPO_PAR_RUNTIME_VIRGEM}" origem=${JSON.stringify(origemVirgem)}; esperado ausência de origem ou origem="fixture-ci"`};
    }
    if (origemVirgem === ORIGEM_FIXTURE_CI && !aceitarFixtureCi) {
      return {ok: false, mensagem: `tipo="${TIPO_PAR_RUNTIME_VIRGEM}" origem="fixture-ci" recusado fora do comparador de capturas`};
    }
    const fiel = meta.fiel && typeof meta.fiel === 'object' ? meta.fiel : null;
    const porte = meta.porte && typeof meta.porte === 'object' ? meta.porte : null;
    const erros = [];
    if (meta.valido !== true) erros.push(`valido=${JSON.stringify(meta.valido)}`);
    if (fiel?.ok !== true) erros.push(`fiel.ok=${JSON.stringify(fiel?.ok ?? null)}`);
    if (porte?.ok !== true) erros.push(`porte.ok=${JSON.stringify(porte?.ok ?? null)}`);
    const erroFiel = validarCaminhoRuntimeVirgem(fiel?.runtimePath, fiel?.base, 'fiel.runtimePath', opcoes);
    const erroPorte = validarCaminhoRuntimeVirgem(porte?.runtimeDevolvido, porte?.base, 'porte.runtimeDevolvido', opcoes);
    if (erroFiel) erros.push(erroFiel);
    if (erroPorte) erros.push(erroPorte);
    if (erros.length) {
      return {
        ok: false,
        mensagem: `tipo="${TIPO_PAR_RUNTIME_VIRGEM}" recusado (${erros.join('; ')}); `
          + 'esperado fiel.ok=true, porte.ok=true, valido=true e os dois runtimes dentro da base isolada fora de dados reais',
      };
    }
    return {
      ok: true,
      tipo: TIPO_PAR_RUNTIME_VIRGEM,
      estado: TIPO_PAR_RUNTIME_VIRGEM,
      hashDeclarado: TIPO_PAR_RUNTIME_VIRGEM,
      hashFiel: TIPO_PAR_RUNTIME_VIRGEM,
      hashPorte: TIPO_PAR_RUNTIME_VIRGEM,
      fiel,
      porte,
    };
  }
  if (meta && typeof meta === 'object' && meta.tipo === TIPO_PAR_POS_GESTO) {
    const validado = validarMetadadoPosGesto(meta);
    if (!validado.ok) {
      return {
        ok: false,
        mensagem: `estado=${JSON.stringify(meta.estado)} pós-gesto ${validado.mensagem}; `
          + 'esperado antes===semente nos dois lados, mesmo roteiro, depois.fiel===depois.porte e livros/ iguais quando exigido',
      };
    }
    const origemPosGesto = meta.origem;
    if (origemPosGesto !== undefined && origemPosGesto !== ORIGEM_FIXTURE_CI) {
      return {ok: false, mensagem: `estado=${JSON.stringify(validado.estado)} origem=${JSON.stringify(origemPosGesto)}; esperado ausência de origem ou origem="fixture-ci"`};
    }
    if (origemPosGesto === ORIGEM_FIXTURE_CI && !aceitarFixtureCi) {
      return {
        ok: false,
        mensagem: `estado=${JSON.stringify(validado.estado)} origem="fixture-ci" hashDeclarado=${JSON.stringify(validado.meta.depois.fiel)}; `
          + 'par marcado como fixture-ci não sustenta [x] nem entra na contagem de paridade (esperado metadado de par real sem origem)',
      };
    }
    return {
      ok: true, tipo: TIPO_PAR_POS_GESTO, estado: validado.estado,
      hashDeclarado: validado.meta.depois.fiel,
      hashFiel: validado.meta.depois.fiel, hashPorte: validado.meta.depois.porte,
      roteiro: validado.meta.roteiro.fiel, sementeDeclarada: validado.meta.sementeDeclarada,
      antes: validado.meta.antes, depois: validado.meta.depois,
      ...(validado.meta.livros ? {livros: validado.meta.livros} : {}),
      ...(origemPosGesto ? {origem: origemPosGesto} : {}),
    };
  }
  const {estado, hashDeclarado, hashFiel, hashPorte, valido, divergenciaBoot, origem} = meta || {};
  const bootRuim = Array.isArray(divergenciaBoot) && divergenciaBoot.length > 0;
  if (valido !== true || !hashDeclarado || hashFiel !== hashDeclarado || hashPorte !== hashDeclarado || bootRuim) {
    return {
      ok: false,
      mensagem: `estado=${JSON.stringify(estado)} hashDeclarado=${JSON.stringify(hashDeclarado)} `
        + `hashFiel=${JSON.stringify(hashFiel)} hashPorte=${JSON.stringify(hashPorte)} valido=${JSON.stringify(valido)}`
        + `${bootRuim ? ` camposDeBoot=${JSON.stringify(divergenciaBoot)}` : ''}; `
        + 'esperado hashFiel === hashPorte === hashDeclarado com valido=true',
    };
  }
  if (origem !== undefined && origem !== ORIGEM_FIXTURE_CI) {
    return {ok: false, mensagem: `estado=${JSON.stringify(estado)} origem=${JSON.stringify(origem)}; esperado ausência de origem ou origem="fixture-ci"`};
  }
  if (origem === ORIGEM_FIXTURE_CI && !aceitarFixtureCi) {
    return {
      ok: false,
      mensagem: `estado=${JSON.stringify(estado)} origem="fixture-ci" hashDeclarado=${JSON.stringify(hashDeclarado)}; `
        + 'par marcado como fixture-ci não sustenta [x] nem entra na contagem de paridade (esperado metadado de par real sem origem)',
    };
  }
  return {ok: true, estado, hashDeclarado, hashFiel, hashPorte, ...(origem ? {origem} : {})};
}

/**
 * Valida o metadado combinado do par para evidência de paridade (relatório
 * estrutural/[x]); recusa par marcado origem fixture-ci.
 * @param {string} caminhoEstado
 */
export function validarMetadadoPar(caminhoEstado, opcoes = {}) {
  return validarMetadado(caminhoEstado, false, opcoes);
}

/**
 * Valida o metadado combinado para o comparador de capturas: aceita também
 * o par marcado origem fixture-ci (só para as fixtures PNG da CI, não como
 * evidência de paridade).
 * @param {string} caminhoEstado
 */
export function validarMetadadoParComparador(caminhoEstado, opcoes = {}) {
  return validarMetadado(caminhoEstado, true, opcoes);
}

function fixtureSintetica(base, fixture) {
  if (!fixture) return undefined;
  const saida = {...fixture};
  if (fixture.livros && !existsSync(fixture.livros)) {
    const dir = path.join(base, 'fixture', 'livros');
    mkdirSync(dir, {recursive: true});
    writeFileSync(path.join(dir, 'livro-seco.json'), '{}\n');
    saida.livros = dir;
  }
  if (fixture.notas && !existsSync(fixture.notas)) {
    const dir = path.join(base, 'fixture', 'notas');
    mkdirSync(path.join(dir, 'Notas'), {recursive: true});
    writeFileSync(path.join(dir, 'Notas', 'aula-seca.md'), '# nota seca\n');
    saida.notas = dir;
  }
  return saida;
}

/**
 * Modo seco (sem app): monta o estado do roteiro pelo módulo, confere no
 * disco, grava o metadado do lado e valida o par. Com
 * `SUMMA_SECO_HASH_DIVERGENTE=1` força hash declarado diferente e o
 * `gravarEstadoLado` recusa com ERRO_ESTADO_TRAVADO nomeando os dois hashes.
 * @param {{roteiro: string, estado: string, lado: 'fiel'|'porte', tema: string, montarOpcoes: (raiz: string, tema: string) => Record<string, any>}} opcoes
 */
export function executarModoSeco({roteiro, estado, lado, tema, montarOpcoes}) {
  const base = mkdtempSync(path.join(tmpdir(), 'seco-'));
  try {
    const raiz = path.join(base, lado);
    const opcoes = montarOpcoes(raiz, tema);
    opcoes.fixture = fixtureSintetica(base, opcoes.fixture);
    const montado = montarEstadoTravado(estado, {...opcoes, lado, raiz, tema});
    const divergente = process.env.SUMMA_SECO_HASH_DIVERGENTE === '1';
    const hashDeclarado = divergente
      ? montado.hash.replace(/^[0-9a-f]/, (c) => (c === '0' ? '1' : '0'))
      : montado.hash;
    const caminhoPar = path.join(base, `estado-${tema}.json`);
    const resultado = gravarEstadoLado({estado, lado, raiz, hashDeclarado, caminhoPar});
    if (!resultado.conferencia.ok) throw new Error(`ERRO_ESTADO_TRAVADO: ${resultado.conferencia.divergencias.join('; ')}`);
    const ladoGravado = JSON.parse(readFileSync(resultado.caminhos[lado], 'utf8'));
    if (ladoGravado.ok !== true || ladoGravado.hash !== montado.hash) {
      throw new Error(`ERRO_ESTADO_TRAVADO: metadado do lado ${lado} recebido ${JSON.stringify(ladoGravado)}; esperado ok=true e hash=${montado.hash}`);
    }
    const hashRuim = montado.hash.replace(/^[0-9a-f]/, (c) => (c === '0' ? '1' : '0'));
    const caminhoDivergente = path.join(base, 'estado-divergente.json');
    writeFileSync(caminhoDivergente, `${JSON.stringify({
      estado, hashDeclarado: montado.hash,
      hashFiel: lado === 'fiel' ? montado.hash : hashRuim,
      hashPorte: lado === 'porte' ? montado.hash : hashRuim, valido: false,
    })}\n`);
    if (validarMetadadoPar(caminhoDivergente).ok) {
      throw new Error(`ERRO_ESTADO_TRAVADO: par divergente aceito (hash ${montado.hash} x ${hashRuim}); esperado recusa`);
    }
    console.log(`SECO ${roteiro} estado=${estado} lado=${lado} tema=${tema} hash=${montado.hash} divergente_recusado=true`);
  } finally {
    rmSync(base, {recursive: true, force: true});
  }
}
