// @ts-check
/* Compara dois despejos estruturais (fiel x porte) e grava o relatório
   textual da varredura; sai 1 com falhas. Bases isoladas diferentes
   entre os lados são apagadas dos textos antes da comparação. Avisos
   estritos do comparador (ex.: display flow-root × -webkit-box do
   `.conv-preview` com texto e caixa iguais) entram em `avisos`, não em
   `falhas`.
   Antes de comparar, exige o metadado do estado travado do par: os dois
   hashes têm de ser iguais ao hash declarado; senão recusa e FALHA sem
   gerar o relatório (RESULTADO). O relatório imprime o estado e o hash
   para o [x] citar.
   Uso: node scripts/estrutural-comparar.mjs <fiel.json> <porte.json>
        <relatorio.txt> [baseFiel] [basePorte] <estado.json> */
import {readFileSync, writeFileSync} from 'node:fs';

import {validarMetadadoPar} from './estado-par-captura.mjs';
import {compararEstruturas, filtrarEscopo, filtrarLinhasIsentas, normalizarColecao} from './estrutural.mjs';

const [caminhoFiel, caminhoPorte, relatorio, baseFiel = '', basePorte = '', caminhoEstadoArg = ''] =
  process.argv.slice(2);
if (!caminhoFiel || !caminhoPorte || !relatorio) {
  throw new Error('uso: estrutural-comparar.mjs <fiel.json> <porte.json> <relatorio.txt> [baseFiel] [basePorte] <estado.json> (recebido: argumentos insuficientes)');
}

function lerIsencaoFiel() {
  const bruto = process.env.ESTRUTURA_ISENCAO_FIEL;
  if (!bruto) return [];
  let lido;
  try {
    lido = JSON.parse(bruto);
  } catch (erro) {
    throw new Error(`ESTRUTURA_ISENCAO_FIEL inválido: recebido ${JSON.stringify(bruto)}; esperado JSON array (${erro.message})`);
  }
  if (!Array.isArray(lido)) {
    throw new Error(`ESTRUTURA_ISENCAO_FIEL inválido: recebido ${JSON.stringify(lido)}; esperado JSON array de regras {tag?, texto?, id?}`);
  }
  return lido;
}

function validarEstadoTravado(caminhoEstado) {
  const validado = validarMetadadoPar(caminhoEstado);
  if (!validado.ok) {
    console.error(`ERRO_ESTADO_TRAVADO: ${validado.mensagem}`);
    process.exit(1);
  }
  return {...validado};
}

const caminhoEstado = caminhoEstadoArg || process.env.ESTADO_PAR_METADADOS || '';
const metadado = validarEstadoTravado(caminhoEstado);

/**
 * @param {string} caminho @returns {{locale: string, linhas: object[]}}
 */
const lerDespejo = (caminho) => JSON.parse(readFileSync(caminho, 'utf8'));
const fiel = lerDespejo(caminhoFiel);
const porte = lerDespejo(caminhoPorte);
const bases = [baseFiel, basePorte].filter(Boolean);
const escopo = process.env.ESTRUTURA_ESCOPO || '';
const isencaoFiel = lerIsencaoFiel();
const resultado = compararEstruturas(
  filtrarEscopo(filtrarLinhasIsentas(normalizarColecao(fiel, bases), isencaoFiel), escopo),
  filtrarEscopo(normalizarColecao(porte, bases), escopo),
);
const linhasPosGesto = metadado.tipo === 'pos-gesto' ? [
  'tipo: pos-gesto',
  `roteiro: ${metadado.roteiro.id} (hash ${metadado.roteiro.hash})`,
  `hashSementeFiel: ${metadado.sementeDeclarada.fiel}`,
  `hashSementePorte: ${metadado.sementeDeclarada.porte}`,
  `hashAntesFiel: ${metadado.antes.fiel}`,
  `hashAntesPorte: ${metadado.antes.porte}`,
  `hashDepoisFiel: ${metadado.depois.fiel}`,
  `hashDepoisPorte: ${metadado.depois.porte}`,
] : [];
const texto = [
  `estado: ${metadado.estado}`,
  ...linhasPosGesto,
  `hashEstado: ${metadado.hashDeclarado}`,
  `hashFiel: ${metadado.hashFiel}`,
  `hashPorte: ${metadado.hashPorte}`,
  `fiel: ${caminhoFiel} (locale ${fiel.locale}, ${fiel.linhas.length} linhas)`,
  `porte: ${caminhoPorte} (locale ${porte.locale}, ${porte.linhas.length} linhas)`,
  `falhas: ${resultado.falhas.length}`,
  ...resultado.falhas,
  `avisos de métrica: ${resultado.avisos.length}`,
  ...resultado.avisos,
  '',
].join('\n');
writeFileSync(relatorio, texto);
console.log(`estado=${metadado.estado} hashEstado=${metadado.hashDeclarado} falhas=${resultado.falhas.length} avisos=${resultado.avisos.length} -> ${relatorio}`);
if (resultado.falhas.length) process.exit(1);
