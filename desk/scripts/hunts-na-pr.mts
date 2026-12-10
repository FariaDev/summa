/* Hunts na PR: quais hunts uma PR precisa rodar.
   O workflow "Hunts e janelas no macOS" (.github/workflows/hunts.yml) só
   rodava no push para a main. A #837 mudou o texto de `err.opencode.refused`
   nos catálogos e a PR passou verde; o `hunt-queue` esperava o texto antigo
   e ficou vermelho no main por 3 commits, até a #859. O bloco 4b (#840/#845)
   teve o mesmo destino. Mudança que quebra hunt precisa ficar vermelha na PR.

   Critério (o mais simples que pega os dois casos reais, sem mapa por
   caminho que envelhece):
   - a PR toca área sensível (`desk/src/locales/`, `desk/src/chat/`,
     `desk/src/agents/`) → roda a suíte leve inteira (`npm run hunts`):
     texto de locale e turnos do agente são afirmados por hunts de várias
     áreas, então hunt nenhum dá para adivinhar barato;
   - a PR toca só hunt(s) (`desk/tests/hunt-*.mjs`) → roda só esses, com
     nomes exatos (`--files`, o mesmo caminho do "vermelho sem o conserto");
   - fora isso → nenhum hunt roda e o job fecha verde sem instalar nada.
   Os hunts com dependência externa (binário do OpenCode, `SUMMA_HUNT_PECAS`)
   seguem pulando sozinhos (exit 77) dentro da suíte, como hoje no main.

   Uso no CI (em `desk/`, arquivos do diff da PR na entrada padrão, um por
   linha, caminhos da raiz do repo):
     git diff --name-only <base>...HEAD | node scripts/hunts-na-pr.mts
   A saída é uma linha só, para o shell do workflow decidir:
   `todos`, `exatos:<csv de nomes>` ou `nenhum`. O motivo vai para o stderr. */

import path from 'node:path';
import {fileURLToPath} from 'node:url';

/** Prefixos (raiz do repo) cuja mudança pode quebrar hunt de outra área. */
export const SENSIVEIS_NA_PR: readonly string[] = [
  'desk/src/locales/',
  'desk/src/chat/',
  'desk/src/agents/',
];

/* Hunt de verdade é `hunt-<nome>.mjs`; `hunt-<nome>.test.mjs` seria teste de
   unidade e não sobe Electron, então não entra na seleção. */
const HUNT_DA_PR = /^desk\/tests\/hunt-[^/]+\.mjs$/;
const ehHuntQueRoda = (arquivo: string): boolean =>
  HUNT_DA_PR.test(arquivo) && !arquivo.endsWith('.test.mjs');

export type SelecaoHuntsNaPr = {
  modo: 'todos' | 'exatos' | 'nenhum';
  hunts: string[];
  sensiveis: string[];
};

/**
 * Decide a rodada de hunts da PR a partir dos arquivos que ela alterou.
 * @example selecaoHuntsNaPr(['desk/src/locales/pt-BR.json']).modo // 'todos'
 * @example selecaoHuntsNaPr(['desk/tests/hunt-queue.mjs']).hunts // ['hunt-queue.mjs']
 */
export function selecaoHuntsNaPr(arquivosAlterados: string[]): SelecaoHuntsNaPr {
  const sensiveis = arquivosAlterados.filter((arquivo) =>
    SENSIVEIS_NA_PR.some((prefixo) => arquivo.startsWith(prefixo)));
  if (sensiveis.length > 0) return {modo: 'todos', hunts: [], sensiveis};
  const hunts = [...new Set(
    arquivosAlterados.filter(ehHuntQueRoda)
      .map((arquivo) => path.basename(arquivo)))].sort();
  if (hunts.length > 0) return {modo: 'exatos', hunts, sensiveis};
  return {modo: 'nenhum', hunts, sensiveis};
}

/** Linha única que o workflow consome: `todos`, `exatos:<csv>` ou `nenhum`. */
export function linhaSelecao(selecao: SelecaoHuntsNaPr): string {
  if (selecao.modo === 'exatos') return `exatos:${selecao.hunts.join(',')}`;
  return selecao.modo;
}

async function main(): Promise<void> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  const arquivos = Buffer.concat(chunks).toString('utf8')
    .split('\n').map((linha) => linha.trim()).filter(Boolean);
  const selecao = selecaoHuntsNaPr(arquivos);
  const motivo = selecao.modo === 'todos'
    ? `área sensível tocada: ${selecao.sensiveis.join(', ')} (esperado: suíte leve inteira)`
    : selecao.modo === 'exatos'
      ? `hunt(s) tocado(s): ${selecao.hunts.join(', ')} (esperado: só esses)`
      : 'nenhum hunt afetado (esperado: nenhum arquivo em locales/, chat/, agents/ nem hunt-*.mjs)';
  console.error(`hunts na PR: ${linhaSelecao(selecao)} — ${motivo}`);
  console.log(linhaSelecao(selecao));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
