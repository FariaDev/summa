# Fixtures do comparador de capturas

PNGs minúsculos e determinísticos para `scripts/comparar-capturas.mjs`,
gerados por `scripts/gerar-fixtures-capturas.mjs` (regenerar:
`node scripts/gerar-fixtures-capturas.mjs` a partir de `app/`).

- `iguais-a.png` × `iguais-b.png` (10×10): pixels idênticos → 0%.
- `dif-a.png` × `dif-b.png` (10×10): bloco preto 2×2 em (3,2)..(4,3)
  em `dif-b.png` → 4 de 100 = 4,000%, bbox `3,2..4,3`.
- `tamanho-menor.png` (5×5): par com qualquer 10×10 →
  `ERRO_TAMANHOS_DIFERENTES`.

Os testes comparam pixels decodificados, nunca bytes do arquivo
(a compressão PNG pode variar entre versões do zlib).

## Metadado de estado das fixtures (`estado-fixture-ci.json`)

Os pares `iguais-a.png` × `iguais-b.png` e `dif-a.png` × `dif-b.png` são
comparados na CI com `--estado fixtures-capturas/estado-fixture-ci.json`.
O metadado é marcado `origem: "fixture-ci"` e representa o preset travado
`mesa-limpa` no instante congelado `INSTANTE_CONGELADO_MS`
(`2026-12-14T15:00:00.000Z` = `1797260400000`), montado nos dois lados
(`fiel` e `porte`) pelo módulo `scripts/semente-estado-travado.mjs`; o hash
sha256 do estado é o mesmo dos dois lados (`e97d482afcf79fc2d7964417373d48973141182b2e49e89be39a62ee62ad8639`).

Recalcular (a partir de `app/`):

```sh
node scripts/gerar-estado-fixtures-ci.mjs
```

O gerador monta `mesa-limpa` (fiel e porte) pelo módulo travado, confere os
hashes no disco e reescreve `estado-fixture-ci.json`. O par marcado
`origem: "fixture-ci"` só serve ao comparador de capturas da CI: nunca
sustenta `[x]` nem entra na contagem de paridade — `validarMetadadoPar` e o
comparador estrutural recusam esse metadado; sem metadado, o comparador
continua falhando com `ERRO_ESTADO_TRAVADO`.
