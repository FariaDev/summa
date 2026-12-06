# Cadernos e o Xournal++

A biblioteca de cadernos, a busca neles, o índice de escrita à mão e o plugin
MesaPagina saíram da Summa para um Xournal++ modificado. O código está
preservado na tag `cadernos-antes-do-xournal` (commit `5a98aa2c`). Continua na
Summa a ferramenta `ler_caderno` do tutor e o Caderno de revisão.

## A ponte com o Ambitus

A leitura da tinta voltou como serviço para o Ambitus, o Xournal++ modificado:
`desk/ambitus-bridge-host.cjs` e `desk/ambitus-bridge-wiring.cjs`. É a ponte
da #159 sem o SVG: o Ambitus manda o PNG da página (`POST /ler-tinta`, porta
e token em `runtime/ambitus-bridge.json`) e a Summa devolve o texto lido pelo
modelo de visão da pessoa (`notebook-ink-bridge.cjs`, `notebook-ink-model.cjs`
e `ink-bridge-lifecycle.cjs`, de volta da tag). A ponte fica no ar com a Summa
aberta; a leitura só acontece com `inkReading` ligado (desligado por padrão).
O que ler e onde guardar é do Ambitus.

## Recuperar

Ver um arquivo como era:

```sh
git show cadernos-antes-do-xournal:desk/src/notebooks.mjs
```

Trazer um arquivo ou pasta de volta:

```sh
git checkout cadernos-antes-do-xournal -- desk/src/notebooks.mjs
git checkout cadernos-antes-do-xournal -- desk/src/xournal-plugins
```

O código recuperado depende dos canais IPC, chaves de catálogo e leis Bend
removidos no mesmo commit; confira o diff do commit que tirou os cadernos da
Summa antes de religar qualquer parte.

## Resultado da #134

Nenhum modelo local lê bem escrita à mão hoje:

- Pix2Text MFR-1.5 INT8 (32 MB): 3–5 acertos exatos em 100 equações do
  MathWriting;
- modelo treinado no MathWriting: 3/4, mas 371 MB e sem licença;
- modelo de visão grátis do Zen: 4/38, 44 s por equação;
- sem rede neural, só símbolo isolado.
