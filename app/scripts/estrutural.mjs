// @ts-check
/* Comparação estrutural da varredura de paridade: extrai a fonte do
   despejo (`despejarEstrutura`, entre marcadores no shim-boot — a mesma
   função roda no porte pela sonda `estrutura` e na fiel via CDP),
   normaliza o que é base/relógio da captura e compara os dois despejos
   registro a registro: texto, atributos, presença e estilos exatos;
   caixa com tolerância de 1 px; métrica de fonte só como aviso quando
   texto e caixa do pai são iguais; display flow-root × -webkit-box só
   como aviso estrito quando texto e caixa do nó são iguais e o nó é um
   dos elementos cujo CSS da 1.5.3 usa display:-webkit-box (`.conv-preview`
   em #conversations-pop/#conv-list, `.model-row-note` em #model-pop e os
   `<q>` das Marcas); cor `oklab`/`oklch` só como aviso quando a cor
   efetiva em sRGB 8 bits e alfa é idêntica (delta 0 por canal, regra do
   Duet 16/12 20:25; `comparar-cor-efetiva.mjs`). `color-mix` não é aceito:
   os despejos reais não trazem esse literal e a mistura CSS pré-multiplica
   o alfa, conta que o comparador não reproduz. Sem lançamento
   de app aqui — quem sobe cada lado é o script de captura da tela (fiel
   via CDP, porte pela sonda), e este módulo só lê os despejos. */
import {compararCorEfetiva} from './comparar-cor-efetiva.mjs';

const INICIO = '/* INICIO-ESTRUTURAL */';
const FIM = '/* FIM-ESTRUTURAL */';

/**
 * Extrai a fonte autônoma do despejo de entre os marcadores do shim.
 * @param {string} fonteShim texto integral de casca-real/shim-boot.mjs
 * @returns {string} fonte da função, pronta para avaliar na fiel via CDP
 */
export function extrairFonteDespejo(fonteShim) {
  const inicio = fonteShim.indexOf(INICIO);
  const fim = fonteShim.indexOf(FIM);
  if (inicio < 0 || fim <= inicio) {
    throw new Error(
      `marcadores do despejo estrutural ausentes ou fora de ordem no shim (recebido: inicio=${inicio}, fim=${fim}; esperado: ${INICIO} antes de ${FIM})`,
    );
  }
  return fonteShim.slice(inicio + INICIO.length, fim).trim();
}

const INICIO_MEDICAO_PRE_MONO = '/* INICIO-MEDICAO-PRE-MONO */';
const FIM_MEDICAO_PRE_MONO = '/* FIM-MEDICAO-PRE-MONO */';

/**
 * Extrai a fonte autônoma da medição pré/código/KaTeX (fatia
 * tutor-pre-mono) de entre os marcadores do shim.
 * @param {string} fonteShim texto integral de casca-real/shim-boot.mjs
 * @returns {string} código de `medirPreMono`, pronto para avaliar na fiel via CDP
 */
export function extrairFonteMedicaoPreMono(fonteShim) {
  const inicio = fonteShim.indexOf(INICIO_MEDICAO_PRE_MONO);
  const fim = fonteShim.indexOf(FIM_MEDICAO_PRE_MONO);
  if (inicio < 0 || fim <= inicio) {
    throw new Error(
      `marcadores da medição pré-mono ausentes ou fora de ordem no shim (recebido: inicio=${inicio}, fim=${fim}; esperado: ${INICIO_MEDICAO_PRE_MONO} antes de ${FIM_MEDICAO_PRE_MONO})`,
    );
  }
  return fonteShim.slice(inicio + INICIO_MEDICAO_PRE_MONO.length, fim).trim();
}

const INICIO_SONDA_FONTE_POPOVER = '/* INICIO-SONDA-FONTE-POPOVER */';
const FIM_SONDA_FONTE_POPOVER = '/* FIM-SONDA-FONTE-POPOVER */';

/**
 * Extrai a fonte autônoma da sonda de fonte do popover do QR (fatia
 * phone-sonda-fonte) de entre os marcadores do shim.
 * @param {string} fonteShim texto integral de casca-real/shim-boot.mjs
 * @returns {string} código de `medirFontePopover`, pronto para avaliar na fiel via CDP
 */
export function extrairFonteSondaFontePopover(fonteShim) {
  const inicio = fonteShim.indexOf(INICIO_SONDA_FONTE_POPOVER);
  const fim = fonteShim.indexOf(FIM_SONDA_FONTE_POPOVER);
  if (inicio < 0 || fim <= inicio) {
    throw new Error(
      `marcadores da sonda de fonte ausentes ou fora de ordem no shim (recebido: inicio=${inicio}, fim=${fim}; esperado: ${INICIO_SONDA_FONTE_POPOVER} antes de ${FIM_SONDA_FONTE_POPOVER})`,
    );
  }
  return fonteShim.slice(inicio + INICIO_SONDA_FONTE_POPOVER.length, fim).trim();
}

/**
 * Relógio e durações ao vivo não são paridade: viram um token só.
 * @param {string} texto @returns {string}
 */
function apagarRelogio(texto) {
  return texto
    .replace(/\b\d{1,2}\s*h\s*\d{0,2}\s*min\b/g, '<DURACAO>')
    .replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g, '<HORA>');
}

/**
 * @param {string} texto @returns {string}
 */
function normalizarTexto(texto) {
  return apagarRelogio(texto.replace(/\s+/g, ' ').trim());
}

/* ERROVISIVEL: erro de comando/IPC ou de JS vazado como texto visível
   no porte é bug funcional, não diferença visual — o toast do bug
   `casca_curso_notas_ler` ("invalid args ... expected a string") abriu
   a nota Markdown vazia e passou como TEXTO/SOBRA genéricos. Cada
   padrão nomeia uma família desse vazamento: desserialização de args
   do comando, TypeError de JS, fetch/IPC caído, e `invoke` junto de
   erro/falha (sozinho, "invoke" aparece em texto legítimo). Texto
   igual nos dois lados nunca reprova aqui: pode ser texto da fiel. */
const PADROES_ERRO_VISIVEL = [
  /invalid args/i,
  /expected a string/i,
  /TypeError/,
  /failed to fetch/i,
  /invoke[^.]*\b(erros?|errors?|falh\w*)/i,
  /\b(erros?|errors?|falh\w*)[^.]*invoke\b/i,
];

/**
 * @param {string} texto @returns {boolean}
 */
function textoEhErroVisivel(texto) {
  return PADROES_ERRO_VISIVEL.some((padrao) => padrao.test(texto));
}

/**
 * Expande um despejo para o formato legado de linhas completas. Aceita
 * o formato legado (`{linhas: [registros]}` ou o array puro) e o
 * compacto (tabelas `propriedades`/`estilos`/`tags` + linhas
 * posicionais `[pai, tag, nth, texto, attrs, rect, estilo]`), cuja
 * reconstrução de `caminho` segue a cadeia de pais — a mesma função
 * dos dois lados produz os mesmos caminhos, sem o teto de 14 níveis
 * do `caminhoDe` legado. Valor vazio de estilo some da expansão: é o
 * `::placeholder-color` ausente, que no legado nem entrava no registro.
 * @param {{locale?: string, linhas?: unknown, propriedades?: string[], estilos?: string[][], tags?: string[]}|unknown[]|null|undefined} despejo
 * @returns {{locale: string, linhas: Array<Record<string, unknown>>}}
 */
export function expandirDespejo(despejo) {
  if (Array.isArray(despejo)) {
    return {locale: '', linhas: /** @type {Array<Record<string, unknown>>} */ (despejo)};
  }
  const bruto = /** @type {{locale?: string, linhas?: unknown, propriedades?: string[], estilos?: string[][], tags?: string[]}|null|undefined} */ (despejo);
  const linhasBrutas = Array.isArray(bruto?.linhas) ? bruto.linhas : [];
  if (!linhasBrutas.length || !Array.isArray(linhasBrutas[0])) {
    return {
      locale: String(bruto?.locale || ''),
      linhas: /** @type {Array<Record<string, unknown>>} */ (linhasBrutas),
    };
  }
  const propriedades = bruto?.propriedades || [];
  const estilos = bruto?.estilos || [];
  const tags = bruto?.tags || [];
  /** @type {string[]} */
  const caminhos = [];
  const linhas = linhasBrutas.map((bruta) => {
    const [pai, indiceTag, nth, texto, attrs, rect, indiceEstilo] = /** @type {[number, number, number, string, object, number[], number]} */ (bruta);
    const tag = String(tags[indiceTag] || '');
    const caminho = pai < 0 ? 'body' : `${caminhos[pai]}>${tag}:nth-of-type(${nth})`;
    caminhos.push(caminho);
    /** @type {Record<string, string>} */
    const estilo = {};
    const valores = estilos[indiceEstilo] || [];
    propriedades.forEach((nome, i) => {
      if (valores[i] !== '') estilo[nome] = String(valores[i] ?? '');
    });
    return {caminho, tag, texto, attrs, rect, estilo};
  });
  return {locale: String(bruto?.locale || ''), linhas};
}

/**
 * Normaliza um despejo para comparação: caminhos das bases isoladas
 * (diferentes por desenho entre os lados) viram `<BASE>`, relógio sai,
 * família de fonte perde aspas e caixa. Aceita o legado (array de
 * registros) e o despejo inteiro (legado ou compacto — expande antes).
 * @param {Array<object>|object} colecao @param {string[]} bases raízes a apagar
 * @returns {Array<Record<string, unknown>>}
 */
export function normalizarColecao(colecao, bases) {
  const linhas = Array.isArray(colecao) ? colecao : expandirDespejo(colecao).linhas;
  const apagarBases = (/** @type {string} */ valor) => {
    let saida = valor;
    for (const base of bases) if (base) saida = saida.split(base).join('<BASE>');
    return saida;
  };
  return linhas.map((linha) => {
    const registro = /** @type {Record<string, unknown>} */ (linha);
    /** @type {Record<string, string>} */
    const attrs = {};
    for (const [nome, valor] of Object.entries(/** @type {Record<string, string>} */ (registro.attrs || {}))) {
      attrs[nome] = apagarBases(String(valor));
    }
    /** @type {Record<string, string>} */
    const estilo = {};
    for (const [nome, valor] of Object.entries(/** @type {Record<string, string>} */ (registro.estilo || {}))) {
      estilo[nome] = nome === 'font-family'
        ? String(valor).replace(/["']/g, '').replace(/\s+/g, ' ').trim().toLowerCase()
        : String(valor);
    }
    return {
      caminho: String(registro.caminho || ''),
      tag: String(registro.tag || ''),
      texto: normalizarTexto(apagarBases(String(registro.texto || ''))),
      attrs,
      rect: /** @type {number[]} */ (registro.rect || []).map((n) => Math.round(Number(n))),
      estilo,
    };
  });
}

/**
 * @param {number[]} a @param {number[]} b @param {number} tolerancia
 * @returns {boolean}
 */
function caixaIgual(a, b, tolerancia) {
  return a.length === b.length && a.every((valor, i) => Math.abs(valor - b[i]) <= tolerancia);
}

/**
 * Recorta um despejo à subárvore de um caminho (ex.: o diálogo da
 * tela): o fundo pode divergir por mecânica de semente fora do escopo
 * do par, e o recorte deixa isso explícito em vez de escondido.
 * @param {Array<Record<string, unknown>>} linhas @param {string} prefixo
 * @returns {Array<Record<string, unknown>>}
 */
export function filtrarEscopo(linhas, prefixo) {
  if (!prefixo) return linhas;
  return linhas.filter((linha) => {
    const caminho = String(linha.caminho || '');
    return caminho === prefixo || caminho.startsWith(`${prefixo}>`);
  });
}

/**
 * Remove do despejo fiel apenas as linhas explicitamente isentas pelo
 * definidor da tela (ex.: corte Git 18/12 no Backup). Cada regra casa por
 * `tag`, `texto` (trim) e/ou `id` de attrs; lista vazia devolve o despejo igual.
 * @param {Array<Record<string, unknown>>} linhas
 * @param {Array<{tag?: string, texto?: string, id?: string}>} [isencao]
 * @returns {Array<Record<string, unknown>>}
 */
export function filtrarLinhasIsentas(linhas, isencao = []) {
  const regras = Array.isArray(isencao) ? isencao : [];
  if (!regras.length) return linhas;
  return linhas.filter((linha) => !regras.some((regra) => {
    if (!regra || typeof regra !== 'object') return false;
    if (regra.tag !== undefined && linha?.tag !== regra.tag) return false;
    if (regra.texto !== undefined && String(linha?.texto ?? '').trim() !== regra.texto) return false;
    if (regra.id !== undefined && String(/** @type {any} */ (linha?.attrs)?.id ?? '') !== regra.id) return false;
    return true;
  }));
}

const IDS_POPUP_CONVERSAS = new Set(['conversations-pop', 'conv-list']);

/* Isenção do checkbox do Backup que a folha `#shim-checkbox-backup` estiliza
   (Duet 19/12 14:2x): o shim pinta em CSS o que a 1.5.3 pinta no UA, então o
   computado diverge por construção nesse nó. Só valem o seletor exato
   `#mesa-backup-panel .mesa-bkp-check>input[type=checkbox]`
   (casca-real/shim-boot.mjs:2048, aplicado em :2166-2176; os inputs das linhas
   em casca-real/src/backup-panel.mjs:248,520,539) e as propriedades da lista
   literal do Duet: appearance, background-color, color, border-*-width,
   border-*-style e os 4 border-*-radius, mais `border-top-color` (Duet 19/12
   15:2x: mesma causa). As outras três cores de borda o despejo não mede e
   continuam reprovando se um dia aparecerem. Caixa, texto,
   atributo, pixel e qualquer outro checkbox também continuam reprovando. */
const IDS_CHECKBOX_BACKUP_SHIM = new Set(['mesa-bkp-conv', 'mesa-bkp-remap', 'mesa-bkp-restore-config']);
const PROPRIEDADES_ISENTAS_CHECKBOX_BACKUP = new Set(['appearance', 'background-color', 'color', 'border-top-color']);
const RE_BORDA_ISENTA_CHECKBOX_BACKUP = /^border-(?:top|right|bottom|left)-(?:width|style)$/;
const RE_RAIO_ISENTO_CHECKBOX_BACKUP = /^border-(?:top|bottom)-(?:left|right)-radius$/;

/** @param {string} nome */
function propriedadeIsentaCheckboxBackup(nome) {
  return PROPRIEDADES_ISENTAS_CHECKBOX_BACKUP.has(nome)
    || RE_BORDA_ISENTA_CHECKBOX_BACKUP.test(nome)
    || RE_RAIO_ISENTO_CHECKBOX_BACKUP.test(nome);
}

/**
 * Identifica o checkbox do Backup que o shim estiliza sem depender de `class`
 * (o despejo não guarda): `input` nos dois lados, mesmo `attrs.id` entre os três
 * inputs de `.mesa-bkp-check` (backup-panel.mjs:248,520,539) e um ancestral com
 * `attrs.id` `mesa-backup-panel` nos dois despejos. Fora dessas condições, nenhum
 * input é o alvo.
 * @param {string} caminho
 * @param {Record<string, unknown>} registroFiel
 * @param {Record<string, unknown>} registroPorte
 * @param {Map<string, Record<string, unknown>>} mapaFiel
 * @param {Map<string, Record<string, unknown>>} mapaPorte
 * @returns {boolean}
 */
function ehCheckboxBackupDoShim(caminho, registroFiel, registroPorte, mapaFiel, mapaPorte) {
  if (registroFiel.tag !== 'input' || registroPorte.tag !== 'input') return false;
  const id = idDosAttrs(registroFiel);
  if (!IDS_CHECKBOX_BACKUP_SHIM.has(id) || idDosAttrs(registroPorte) !== id) return false;
  for (let corte = caminho.indexOf('>'); corte !== -1; corte = caminho.indexOf('>', corte + 1)) {
    const ancestral = caminho.slice(0, corte);
    if (idDosAttrs(mapaFiel.get(ancestral)) === 'mesa-backup-panel'
      && idDosAttrs(mapaPorte.get(ancestral)) === 'mesa-backup-panel') return true;
  }
  return false;
}

/**
 * @param {Record<string, unknown> | undefined} registro
 * @returns {string}
 */
function idDosAttrs(registro) {
  const attrs = /** @type {Record<string, unknown> | undefined} */ (registro?.attrs);
  return typeof attrs?.id === 'string' ? attrs.id : '';
}

/**
 * Identifica o candidato a `.conv-preview` no despejo estrutural. O
 * despejo (`despejarEstrutura`) não guarda `class` nem computa
 * `-webkit-line-clamp`; o que há é `caminho`, `tag`, `texto` e `attrs`
 * (id/role/aria-label/title/placeholder/alt). O `span.conv-preview` é
 * filho do `button.conv-row` dentro de `#conv-list` em
 * `#conversations-pop`, sem atributos próprios e com texto não vazio,
 * então o critério estrito é: `tag === 'span'` e texto próprio não
 * vazio nos dois lados, mais um ancestral (prefixo do caminho)
 * registrado com o mesmo `attrs.id` `conversations-pop` ou `conv-list`
 * nos dois despejos. Sem essa âncora, nenhum span da app é candidato.
 * @param {string} caminho
 * @param {Record<string, unknown>} registroFiel
 * @param {Record<string, unknown>} registroPorte
 * @param {Map<string, Record<string, unknown>>} mapaFiel
 * @param {Map<string, Record<string, unknown>>} mapaPorte
 * @returns {boolean}
 */
function ehConvPreview(caminho, registroFiel, registroPorte, mapaFiel, mapaPorte) {
  if (registroFiel.tag !== 'span' || registroPorte.tag !== 'span') return false;
  if (!String(registroFiel.texto || '').trim() || !String(registroPorte.texto || '').trim()) return false;
  for (let corte = caminho.indexOf('>'); corte !== -1; corte = caminho.indexOf('>', corte + 1)) {
    const ancestral = caminho.slice(0, corte);
    const idFiel = idDosAttrs(mapaFiel.get(ancestral));
    const idPorte = idDosAttrs(mapaPorte.get(ancestral));
    if (idFiel === idPorte && IDS_POPUP_CONVERSAS.has(idFiel)) return true;
  }
  return false;
}

/**
 * @param {string} caminho @param {string} id
 * @param {Map<string, Record<string, unknown>>} mapaFiel
 * @param {Map<string, Record<string, unknown>>} mapaPorte
 * @returns {boolean}
 */
function ancestralComIdIgual(caminho, id, mapaFiel, mapaPorte) {
  for (let corte = caminho.indexOf('>'); corte !== -1; corte = caminho.indexOf('>', corte + 1)) {
    const ancestral = caminho.slice(0, corte);
    if (idDosAttrs(mapaFiel.get(ancestral)) === id && idDosAttrs(mapaPorte.get(ancestral)) === id) return true;
  }
  return false;
}

/**
 * Identifica a `.model-row-note` dentro do popover de modelos: o despejo não
 * guarda `class`, então o candidato é `span` com texto próprio não vazio nos
 * dois lados e um ancestral com o mesmo `attrs.id` `model-pop` nos dois
 * despejos (1.5.3 `desk/src/model-picker.css:142`: `display:-webkit-box` +
 * `-webkit-line-clamp:2`).
 */
function ehNotaModelo(caminho, registroFiel, registroPorte, mapaFiel, mapaPorte) {
  if (registroFiel.tag !== 'span' || registroPorte.tag !== 'span') return false;
  if (!String(registroFiel.texto || '').trim() || !String(registroPorte.texto || '').trim()) return false;
  return ancestralComIdIgual(caminho, 'model-pop', mapaFiel, mapaPorte);
}

/**
 * Identifica o formulário das Marcas no escopo recortado. O `<form>` real
 * não tem atributos próprios (`marcas-form-{claro,escuro}-{fiel,porte}`:
 * `attrs={}`) e o escopo do comparador corta no próprio form, então o
 * `role="region"`/`aria-label="Marcas"` fica fora. A âncora real que sobra
 * é o `textarea` filho com `aria-label`/`placeholder` "Nota (opcional)"
 * nos dois despejos (1.5.3 `desk/src/livros/marcas-view.mjs`). Sem esse
 * textarea, um `<form>` qualquer com `<q>` não casa.
 * @param {string} caminho @param {Map<string, Record<string, unknown>>} mapaFiel
 * @param {Map<string, Record<string, unknown>>} mapaPorte @returns {boolean}
 */
function formDeMarcas(caminho, mapaFiel, mapaPorte) {
  const pai = caminho.slice(0, caminho.lastIndexOf('>'));
  if (mapaFiel.get(pai)?.tag !== 'form' || mapaPorte.get(pai)?.tag !== 'form') return false;
  const temNotaOpcional = (/** @type {Map<string, Record<string, unknown>>} */ mapa) =>
    [...mapa.values()].some((registro) => {
      if (registro.tag !== 'textarea' || !String(registro.caminho || '').startsWith(`${pai}>`)) return false;
      const attrs = /** @type {Record<string, unknown> | undefined} */ (registro.attrs);
      return attrs?.['aria-label'] === 'Nota (opcional)' || attrs?.placeholder === 'Nota (opcional)';
    });
  return temNotaOpcional(mapaFiel) && temNotaOpcional(mapaPorte);
}

/**
 * Identifica os `<q>` das Marcas (`.livros-marcas-ir q` na lista e
 * `.livros-marcas-form q` no formulário; 1.5.3 `desk/src/livros/leitor.css:60`:
 * `display:-webkit-box` + `-webkit-line-clamp:3`). Âncoras estritas: form das
 * Marcas com a nota opcional nos dois lados (`formDeMarcas`) ou ancestral
 * `role="region"` com `aria-label="Marcas"` nos dois despejos (lista; o popover
 * é a region).
 */
function ehTrechoMarcas(caminho, registroFiel, registroPorte, mapaFiel, mapaPorte) {
  if (registroFiel.tag !== 'q' || registroPorte.tag !== 'q') return false;
  if (!String(registroFiel.texto || '').trim() || registroFiel.texto !== registroPorte.texto) return false;
  if (formDeMarcas(caminho, mapaFiel, mapaPorte)) return true;
  for (let corte = caminho.indexOf('>'); corte !== -1; corte = caminho.indexOf('>', corte + 1)) {
    const ancestral = caminho.slice(0, corte);
    const attrsFiel = /** @type {Record<string, unknown> | undefined} */ (mapaFiel.get(ancestral)?.attrs);
    const attrsPorte = /** @type {Record<string, unknown> | undefined} */ (mapaPorte.get(ancestral)?.attrs);
    if (attrsFiel?.role === 'region' && attrsFiel?.['aria-label'] === 'Marcas'
      && attrsPorte?.role === 'region' && attrsPorte?.['aria-label'] === 'Marcas') return true;
  }
  return false;
}

const PROPRIEDADES_DE_COR = new Set(['color', 'background-color', 'border-top-color', '::placeholder-color']);
const TOKEN_COR_SERIALIZADA = /oklab|oklch/i;

/**
 * Aceita valor de cor divergente só quando os dois lados têm a mesma cor
 * efetiva em sRGB 8 bits e alfa (delta 0 por canal) e ao menos um usa
 * oklab/oklch — a serialização de motor aceita pelo Duet (16/12 20:25,
 * `RESULTADO-PROVA-OKLAB.md`; prova em `comparar-cor-efetiva.mjs`).
 * `color-mix` nunca é aceito: a mistura pré-multiplica o alfa e nenhum
 * despejo real traz o literal. Valor fora dos formatos, delta ≠ 0 ou
 * propriedade que não é de cor segue falha normal.
 * @param {string} nome @param {string} valorFiel @param {string} valorPorte */
function corSerializadaDeltaZero(nome, valorFiel, valorPorte) {
  if (!PROPRIEDADES_DE_COR.has(nome)) return null;
  if (!TOKEN_COR_SERIALIZADA.test(`${valorFiel} ${valorPorte}`)) return null;
  try {
    const comparacao = compararCorEfetiva(valorFiel, valorPorte);
    const zero = comparacao.deltas.r === 0 && comparacao.deltas.g === 0 && comparacao.deltas.b === 0
      && Math.abs(comparacao.deltas.alfa8) <= 1e-9;
    return comparacao.classe === 'serializacao' && zero ? comparacao : null;
  } catch {
    return null;
  }
}

/**
 * Compara dois despejos já normalizados, por caminho DOM.
 * @param {Array<Record<string, unknown>>} fiel
 * @param {Array<Record<string, unknown>>} porte
 * @param {{toleranciaPx?: number}} [opcoes]
 * @returns {{falhas: string[], avisos: string[]}}
 */
export function compararEstruturas(fiel, porte, opcoes = {}) {
  const tolerancia = opcoes.toleranciaPx ?? 1;
  const porCaminho = (/** @type {Array<Record<string, unknown>>} */ colecao) =>
    new Map(colecao.map((linha) => [String(linha.caminho), linha]));
  const mapaFiel = porCaminho(fiel);
  const mapaPorte = porCaminho(porte);
  /** @type {string[]} */
  const falhas = [];
  /** @type {string[]} */
  const avisos = [];
  for (const [caminho, registroFiel] of mapaFiel) {
    const registroPorte = mapaPorte.get(caminho);
    if (!registroPorte) {
      falhas.push(`FALTA-NO-PORTE ${caminho} <${registroFiel.tag}> "${String(registroFiel.texto || '').slice(0, 60)}"`);
      continue;
    }
    if (registroFiel.texto !== registroPorte.texto) {
      falhas.push(`TEXTO ${caminho}: fiel="${String(registroFiel.texto).slice(0, 80)}" porte="${String(registroPorte.texto).slice(0, 80)}"`);
    }
    const attrsFiel = /** @type {Record<string, string>} */ (registroFiel.attrs);
    const attrsPorte = /** @type {Record<string, string>} */ (registroPorte.attrs);
    for (const nome of new Set([...Object.keys(attrsFiel), ...Object.keys(attrsPorte)])) {
      if (attrsFiel[nome] !== attrsPorte[nome]) {
        falhas.push(`ATTR ${caminho} ${nome}: fiel=${JSON.stringify(attrsFiel[nome] ?? null)} porte=${JSON.stringify(attrsPorte[nome] ?? null)}`);
      }
    }
    const caixaDoNoIgual = caixaIgual(/** @type {number[]} */ (registroFiel.rect), /** @type {number[]} */ (registroPorte.rect), tolerancia);
    if (!caixaDoNoIgual) {
      falhas.push(`CAIXA ${caminho}: fiel=${JSON.stringify(registroFiel.rect)} porte=${JSON.stringify(registroPorte.rect)}`);
    }
    const pai = caminho.slice(0, caminho.lastIndexOf('>'));
    const paiFiel = mapaFiel.get(pai);
    const paiPorte = mapaPorte.get(pai);
    const paiIgual = paiFiel && paiPorte
      && caixaIgual(/** @type {number[]} */ (paiFiel.rect), /** @type {number[]} */ (paiPorte.rect), tolerancia);
    const estiloFiel = /** @type {Record<string, string>} */ (registroFiel.estilo);
    const estiloPorte = /** @type {Record<string, string>} */ (registroPorte.estilo);
    const nomesDeEstilo = [...new Set([...Object.keys(estiloFiel), ...Object.keys(estiloPorte)])];
    const apenasDisplayDivergente = nomesDeEstilo.filter((nome) => estiloFiel[nome] !== estiloPorte[nome]).length === 1;
    const displaySerializado = apenasDisplayDivergente
      && estiloFiel.display === 'flow-root'
      && estiloPorte.display === '-webkit-box'
      && registroFiel.texto === registroPorte.texto
      && caixaDoNoIgual;
    for (const nome of nomesDeEstilo) {
      if (estiloFiel[nome] === estiloPorte[nome]) continue;
      const metricaDeFonte = nome === 'font-size' || nome === 'font-family';
      const corSerializada = corSerializadaDeltaZero(nome, estiloFiel[nome], estiloPorte[nome]);
      if (metricaDeFonte && registroFiel.texto === registroPorte.texto && paiIgual) {
        avisos.push(`METRICA ${caminho} ${nome}: fiel=${estiloFiel[nome]} porte=${estiloPorte[nome]} (texto e caixa do pai iguais)`);
      } else if (
        nome === 'display'
        && displaySerializado
        && ehConvPreview(caminho, registroFiel, registroPorte, mapaFiel, mapaPorte)
      ) {
        avisos.push(`ESTRITO ${caminho} ${nome}: fiel=${estiloFiel[nome]} porte=${estiloPorte[nome]} (conv-preview; texto e caixa iguais)`);
      } else if (
        nome === 'display'
        && displaySerializado
        && ehNotaModelo(caminho, registroFiel, registroPorte, mapaFiel, mapaPorte)
      ) {
        avisos.push(`ESTRITO ${caminho} ${nome}: fiel=${estiloFiel[nome]} porte=${estiloPorte[nome]} (model-row-note; texto e caixa iguais)`);
      } else if (
        nome === 'display'
        && displaySerializado
        && ehTrechoMarcas(caminho, registroFiel, registroPorte, mapaFiel, mapaPorte)
      ) {
        avisos.push(`ESTRITO ${caminho} ${nome}: fiel=${estiloFiel[nome]} porte=${estiloPorte[nome]} (marcas q; texto e caixa iguais)`);
      } else if (
        propriedadeIsentaCheckboxBackup(nome)
        && ehCheckboxBackupDoShim(caminho, registroFiel, registroPorte, mapaFiel, mapaPorte)
      ) {
        avisos.push(`ISENTO ${caminho} ${nome}: fiel=${estiloFiel[nome]} porte=${estiloPorte[nome]} (checkbox do Backup do #shim-checkbox-backup)`);
      } else if (corSerializada) {
        avisos.push(`SERIALIZACAO ${caminho} ${nome}: fiel=${estiloFiel[nome]} porte=${estiloPorte[nome]} `
          + `(mesma cor efetiva rgb(${corSerializada.fiel.r}, ${corSerializada.fiel.g}, ${corSerializada.fiel.b}) alfa ${corSerializada.fiel.alfa8.toFixed(2)}/255; delta 0)`);
      } else {
        falhas.push(`ESTILO ${caminho} ${nome}: fiel=${estiloFiel[nome]} porte=${estiloPorte[nome]}`);
      }
    }
  }
  /* ERROVISIVEL: texto de erro visível só no porte (normalizado fora
     do lado fiel) reprova o par com nome próprio, mesmo quando o
     caminho nem existe na fiel. Um aviso por texto distinto. */
  const textosFiel = new Set(
    [...mapaFiel.values()].map((registro) => normalizarTexto(String(registro.texto || ''))),
  );
  const errosJaCitados = new Set();
  for (const [caminho, registroPorte] of mapaPorte) {
    const texto = normalizarTexto(String(registroPorte.texto || ''));
    if (!texto || textosFiel.has(texto) || errosJaCitados.has(texto)) continue;
    if (!textoEhErroVisivel(texto)) continue;
    errosJaCitados.add(texto);
    falhas.push(`ERROVISIVEL ${caminho}: "${texto.slice(0, 80)}"`);
  }
  for (const caminho of mapaPorte.keys()) {
    if (!mapaFiel.has(caminho)) {
      const registro = mapaPorte.get(caminho);
      falhas.push(`SOBRA-NO-PORTE ${caminho} <${registro.tag}> "${String(registro.texto || '').slice(0, 60)}"`);
    }
  }
  return {falhas, avisos};
}

/* Textos de tempo/duração que o diálogo de Estatísticas exibe: a
   guarda de paridade do harness compara estes textos dos dois
   despejos — divergência aqui é relógio divergente, não estilo. */
const RE_TEMPO = /de estudo|neste bloco|melhor dia|minutos|menos de 1 min|\b\d{1,2}\s*min\b|\b\d+\s*h\b/i;

/**
 * Recolhe, em ordem e sem repetir, os textos/atributos de tempo de
 * um despejo estrutural (`linhas` de `despejarEstrutura`).
 * @param {Array<{texto?: string, attrs?: Record<string, string>}>} linhas
 * @returns {string[]}
 */
export function extrairTextosDeTempo(linhas) {
  const vistos = new Set();
  const textos = [];
  const recolher = (valor) => {
    const texto = String(valor || '').replace(/\s+/g, ' ').trim();
    if (!texto || vistos.has(texto)) return;
    if (RE_TEMPO.test(texto) || texto === '<1') {
      vistos.add(texto);
      textos.push(texto);
    }
  };
  for (const linha of linhas || []) {
    recolher(linha.texto);
    for (const valor of Object.values(linha.attrs || {})) recolher(valor);
  }
  return textos;
}
