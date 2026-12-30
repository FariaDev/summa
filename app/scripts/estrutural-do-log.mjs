// @ts-check
/* Decodifica o despejo estrutural do porte. Canal principal: o
   `sonda-estrutura.kept.json` das construções guardadas (um item com o
   JSON inteiro em base64). Reserva: o despejo compacto inteiro em
   pedaços base64 do índice 0 no desk.log (com o `desk.log.1` da
   rotação antes); logs antigos no formato por linha (índices > 0)
   continuam decodificando. A saída preserva o formato do despejo
   (compacto ou legado) — quem expande é o comparador. Uso:
   node scripts/estrutural-do-log.mjs <kept.json|desk.log> <saida.json> */
import {existsSync, readFileSync, writeFileSync} from 'node:fs';

const args = process.argv.slice(2);
const idxLocale = args.indexOf('--locale');
const prefixoLocale = (idxLocale >= 0 && args[idxLocale + 1]) ? String(args[idxLocale + 1]).toLowerCase() : 'pt';
const pos = args.filter((_, i) => i !== idxLocale && i !== (idxLocale >= 0 ? idxLocale + 1 : -1));
const [caminhoLog, saida] = pos;
if (!caminhoLog || !saida) {
  throw new Error('uso: estrutural-do-log.mjs <desk.log> <saida.json> [--locale <prefixo>] (recebido: sem <desk.log> e/ou <saida.json>)');
}
/* O desk.log rotaciona durante despejos grandes: o começo fica no
   `desk.log.1` (mais antigo) e a cauda no `desk.log`. */
/**
 * Trava de estado: sem o locale esperado (padrão pt-BR) o despejo é recusado
 * (exit ≠ 0) — par com locale divergente não recebe veredito.
 * @param {string} locale @param {string} origem @returns {void}
 */
function exigirLocalePt(locale, origem) {
  if (!String(locale || '').toLowerCase().startsWith(prefixoLocale)) {
    throw new Error(`locale do porte ≠ ${prefixoLocale} em ${origem} (recebido: ${JSON.stringify(locale)}; esperado: ${prefixoLocale}*; despejo recusado)`);
  }
}

if (caminhoLog.endsWith('.kept.json')) {
  const itens = JSON.parse(readFileSync(caminhoLog, 'utf8'));
  const despejo = JSON.parse(Buffer.from(String(itens?.[0]?.b64 || ''), 'base64').toString('utf8'));
  exigirLocalePt(String(despejo.locale || ''), caminhoLog);
  writeFileSync(saida, `${JSON.stringify(despejo, null, 2)}\n`);
  console.log(`despejo das guardadas: locale=${despejo.locale} linhas=${(despejo.linhas || []).length} -> ${saida}`);
} else {
const log = (existsSync(`${caminhoLog}.1`) ? readFileSync(`${caminhoLog}.1`, 'utf8') : '')
  + readFileSync(caminhoLog, 'utf8');
const locale = (/desk\.estrutura \"locale=([^ ]+) linhas=(\d+)\"/.exec(log) || [])[1] || '';
exigirLocalePt(locale, caminhoLog);
/** @type {Map<number, string[]>} */
const pedacos = new Map();
for (const achado of log.matchAll(/estruturaB64 \"(\d+):(\d+):([A-Za-z0-9+/=]+)\"/g)) {
  const indice = Number(achado[1]);
  if (!pedacos.has(indice)) pedacos.set(indice, []);
  /** @type {string[]} */ (pedacos.get(indice))[Number(achado[2])] = achado[3];
}
/* Fluxo único (índice 0 só): o miolo é o despejo compacto inteiro.
   Formato antigo (vários índices): um JSON por linha de elemento. */
const indices = [...pedacos.keys()];
if (indices.length === 1 && indices[0] === 0) {
  const despejo = JSON.parse(Buffer.from((pedacos.get(0) || []).join(''), 'base64').toString('utf8'));
  exigirLocalePt(String(despejo.locale || ''), caminhoLog);
  writeFileSync(saida, `${JSON.stringify(despejo, null, 2)}\n`);
  console.log(`despejo do log: locale=${despejo.locale} linhas=${(despejo.linhas || []).length} -> ${saida}`);
} else {
  const linhas = indices
    .sort((a, b) => a - b)
    .map((indice) => JSON.parse(Buffer.from((pedacos.get(indice) || []).join(''), 'base64').toString('utf8')));
  writeFileSync(saida, `${JSON.stringify({locale, linhas}, null, 2)}\n`);
  console.log(`despejo do log: locale=${locale} linhas=${linhas.length} -> ${saida}`);
}
}
