// @ts-check
/* B.11 fatia 11 (#60): publica o `markup` do chat fiel para o executor da
   mesa desenhar a figura (`ver_figura`) com o mesmo sanitizador da
   conversa. Fica fora do `nucleos-casca` porque `src/markdown.mjs` importa
   DOMPurify/marked por caminhos que só o vite resolve — em Node puro (os
   testes do estudo) esse import nem monta. O `renderer.mjs` importa este
   módulo logo depois dos núcleos, antes do `main`. */
import {markup} from './src/markdown.mjs';

/** @type {any} */
const publicado = globalThis.__summaFigura || {};
publicado.markup = markup;
globalThis.__summaFigura = publicado;
