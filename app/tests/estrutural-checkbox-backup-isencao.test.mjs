// @ts-check
/* Isenção restrita do checkbox do Backup no comparador estrutural (Duet
   19/12 14:2x): só o input que a folha `#shim-checkbox-backup` estiliza
   (`#mesa-backup-panel .mesa-bkp-check>input[type=checkbox]`,
   casca-real/shim-boot.mjs:2048/2166-2176; inputs de
   casca-real/src/backup-panel.mjs:248,520,539) e só appearance,
   background-color, color, border-*-width, border-*-style e os 4
   border-*-radius, mais `border-top-color` (Duet 19/12 15:2x: mesma causa). As
   outras três cores de borda o despejo não mede: seguem reprovando. Caixa, texto,
   atributo, pixel e qualquer outro checkbox continuam reprovando. O despejo
   não guarda `class`: a identidade é o `attrs.id` entre os três inputs das
   linhas do Backup + ancestral `attrs.id` `mesa-backup-panel` nos dois lados.
   Não abre app; só compara despejos sintéticos. */
import assert from 'node:assert/strict';
import test from 'node:test';

import {compararEstruturas} from '../scripts/estrutural.mjs';

const PAINEL = 'body>dialog:nth-of-type(1)';
const SECAO = `${PAINEL}>form:nth-of-type(1)>div:nth-of-type(1)>section:nth-of-type(1)`;
const LABEL = `${SECAO}>label:nth-of-type(1)`;
const CHECKBOX = `${LABEL}>input:nth-of-type(1)`;
const RECT_PAINEL = [300, 100, 500, 500];
const RECT_LABEL = [320, 200, 200, 24];
const RECT_CHECKBOX = [320, 205, 13, 13];

const PROPRIEDADES_ISENTAS = [
  'appearance',
  'background-color',
  'color',
  'border-top-width',
  'border-top-style',
  'border-top-color',
  'border-right-width',
  'border-right-style',
  'border-bottom-width',
  'border-bottom-style',
  'border-left-width',
  'border-left-style',
  'border-top-left-radius',
  'border-top-right-radius',
  'border-bottom-left-radius',
  'border-bottom-right-radius',
];

const PROPRIEDADES_FORA_DA_LISTA = [
  'border-right-color',
  'border-bottom-color',
  'border-left-color',
  'font-family',
  'font-size',
  'font-weight',
  'display',
  'visibility',
  'opacity',
  '::placeholder-color',
];

/** Estilo do input com os 17 campos computados do despejo. */
function estiloBase() {
  return {
    color: 'rgb(22, 22, 22)',
    'background-color': 'rgb(255, 255, 255)',
    'border-top-color': 'rgb(22, 22, 22)',
    'border-top-width': '0px',
    'border-top-style': 'none',
    'font-family': 'IBM Plex Sans, system-ui, -apple-system, sans-serif',
    'font-size': '13px',
    'font-weight': '400',
    display: 'block',
    visibility: 'visible',
    opacity: '1',
    appearance: 'auto',
    'border-top-left-radius': '0px',
    'border-top-right-radius': '0px',
    'border-bottom-left-radius': '0px',
    'border-bottom-right-radius': '0px',
    '::placeholder-color': '',
  };
}

/** @param {string} caminho @param {string} tag @param {string} texto @param {Record<string, string>} attrs @param {number[]} rect @param {Record<string, string>} estilo */
function linha(caminho, tag, texto, attrs, rect, estilo) {
  return {caminho, tag, texto, attrs, rect, estilo};
}

/**
 * Par fiel × porte com o painel do Backup e o input alvo; por padrão os dois
 * lados são iguais e só o que os extras pedirem diverge.
 * @param {{idFiel?: string, idPorte?: string, ancestralComPainel?: boolean,
 *   tagCheckbox?: string, textoFiel?: string, textoPorte?: string,
 *   rectLabelPorte?: number[], attrsFielExtra?: Record<string, string>,
 *   attrsPorteExtra?: Record<string, string>,
 *   estiloFielExtra?: Record<string, string>, estiloPorteExtra?: Record<string, string>,
 *   rectFiel?: number[], rectPorte?: number[]}} [opcoes]
 */
function par(opcoes = {}) {
  const idFiel = opcoes.idFiel ?? 'mesa-bkp-conv';
  const idPorte = opcoes.idPorte ?? idFiel;
  const attrsPainel = opcoes.ancestralComPainel === false ? {} : {id: 'mesa-backup-panel'};
  const comuns = (rectLabel) => [
    linha(PAINEL, 'dialog', '', attrsPainel, RECT_PAINEL, {}),
    linha(SECAO, 'section', '', {}, [310, 120, 480, 300], {}),
    linha(LABEL, 'label', '', {}, rectLabel, {}),
  ];
  const checkbox = (texto, attrs, rect, estilo) => linha(CHECKBOX, opcoes.tagCheckbox ?? 'input', texto, attrs, rect, estilo);
  return {
    fiel: [
      ...comuns(RECT_LABEL),
      checkbox(opcoes.textoFiel ?? '', {id: idFiel, ...opcoes.attrsFielExtra},
        opcoes.rectFiel ?? RECT_CHECKBOX, {...estiloBase(), ...opcoes.estiloFielExtra}),
    ],
    porte: [
      ...comuns(opcoes.rectLabelPorte ?? RECT_LABEL),
      checkbox(opcoes.textoPorte ?? opcoes.textoFiel ?? '', {id: idPorte, ...opcoes.attrsPorteExtra},
        opcoes.rectPorte ?? RECT_CHECKBOX, {...estiloBase(), ...opcoes.estiloPorteExtra}),
    ],
  };
}

/** @param {{falhas: string[], avisos: string[]}} resultado */
function isentos(resultado) {
  return resultado.avisos.filter((aviso) => /^ISENTO /.test(aviso) && /checkbox do Backup/.test(aviso));
}

test('positivo: cada propriedade da lista isolada vira ISENTO no input exato do painel', () => {
  for (const propriedade of PROPRIEDADES_ISENTAS) {
    const {fiel, porte} = par({
      estiloFielExtra: {[propriedade]: 'valor-fiel'},
      estiloPorteExtra: {[propriedade]: 'valor-porte'},
    });
    const resultado = compararEstruturas(fiel, porte);
    assert.deepEqual(resultado.falhas, [], `${propriedade}: não reprova no checkbox do Backup; recebido ${JSON.stringify(resultado.falhas)}`);
    const daPropriedade = isentos(resultado);
    assert.equal(daPropriedade.length, 1, `${propriedade}: um aviso ISENTO`);
    assert.ok(daPropriedade[0].includes(` ${propriedade}:`), `${propriedade}: aviso nomeia a propriedade (${daPropriedade[0]})`);
    assert.match(daPropriedade[0], /^ISENTO .*input:nth-of-type\(1\) /, `${propriedade}: aviso no input do checkbox`);
  }
});

test('positivo: o nó real do backup-previa (9 propriedades isentas, com border-top-color) não deixa falha', () => {
  const {fiel, porte} = par({
    estiloFielExtra: {appearance: 'auto', 'background-color': 'rgb(255, 255, 255)', 'border-top-color': 'rgb(22, 22, 22)',
      'border-top-width': '0px', 'border-top-style': 'none', 'border-top-left-radius': '0px',
      'border-top-right-radius': '0px', 'border-bottom-left-radius': '0px', 'border-bottom-right-radius': '0px'},
    estiloPorteExtra: {appearance: 'none', 'background-color': 'rgb(48, 48, 48)', 'border-top-color': 'rgba(0, 0, 0, 0)',
      'border-top-width': '1px', 'border-top-style': 'solid', 'border-top-left-radius': '2px',
      'border-top-right-radius': '2px', 'border-bottom-left-radius': '2px', 'border-bottom-right-radius': '2px'},
  });
  const resultado = compararEstruturas(fiel, porte);
  assert.deepEqual(resultado.falhas, [], `nada reprova no nó; recebido ${JSON.stringify(resultado.falhas)}`);
  assert.equal(isentos(resultado).length, 9, 'as 9 propriedades da lista viram aviso');
});

test('negativo por propriedade fora da lista: continua ESTILO no mesmo input', () => {
  for (const propriedade of PROPRIEDADES_FORA_DA_LISTA) {
    const metrica = propriedade === 'font-size' || propriedade === 'font-family';
    const {fiel, porte} = par({
      rectLabelPorte: metrica ? [320, 200, 200, 40] : undefined,
      estiloFielExtra: {[propriedade]: 'valor-fiel'},
      estiloPorteExtra: {[propriedade]: 'valor-porte'},
    });
    const resultado = compararEstruturas(fiel, porte);
    assert.ok(
      resultado.falhas.includes(`ESTILO ${CHECKBOX} ${propriedade}: fiel=valor-fiel porte=valor-porte`),
      `${propriedade} fora da lista reprova; recebido ${JSON.stringify(resultado.falhas)}`,
    );
    assert.equal(isentos(resultado).length, 0, `${propriedade} não vira ISENTO`);
  }
});

test('negativo: o mesmo appearance em outro checkbox, sem o painel, fora de input ou com id divergente continua ESTILO', () => {
  const casos = [
    {rotulo: 'outro input do painel (toggle, não .mesa-bkp-check)', opcoes: {idFiel: 'mesa-bkp-auto'}},
    {rotulo: 'id do shim sem o ancestral do painel', opcoes: {ancestralComPainel: false}},
    {rotulo: 'tag diferente de input', opcoes: {tagCheckbox: 'div'}},
    {rotulo: 'id diferente entre os lados', opcoes: {idPorte: 'mesa-bkp-remap'}},
    {rotulo: 'id do shim em um lado só', opcoes: {idPorte: ''}},
  ];
  for (const caso of casos) {
    const {fiel, porte} = par({
      ...caso.opcoes,
      estiloFielExtra: {appearance: 'auto', 'border-top-color': 'rgb(22, 22, 22)'},
      estiloPorteExtra: {appearance: 'none', 'border-top-color': 'rgb(118, 118, 118)'},
    });
    const resultado = compararEstruturas(fiel, porte);
    for (const propriedade of ['appearance', 'border-top-color']) {
      assert.ok(
        resultado.falhas.some((falha) => falha.startsWith(`ESTILO ${CHECKBOX} ${propriedade}:`)),
        `${caso.rotulo}: ${propriedade} continua reprovando; recebido ${JSON.stringify(resultado.falhas)}`,
      );
    }
    assert.equal(isentos(resultado).length, 0, `${caso.rotulo}: nenhum ISENTO`);
  }
});

test('negativo: caixa (2 px), texto e atributo no checkbox do Backup continuam reprovando', () => {
  const permitida = {estiloFielExtra: {appearance: 'auto'}, estiloPorteExtra: {appearance: 'none'}};
  const caixa = par({...permitida, rectPorte: [320, 205, 15, 13]});
  const resultadoCaixa = compararEstruturas(caixa.fiel, caixa.porte);
  assert.ok(resultadoCaixa.falhas.some((falha) => falha.startsWith(`CAIXA ${CHECKBOX}:`)), '2 px de caixa reprovam');
  const texto = par({...permitida, textoFiel: 'Incluir sessões', textoPorte: 'Outro texto'});
  const resultadoTexto = compararEstruturas(texto.fiel, texto.porte);
  assert.ok(resultadoTexto.falhas.some((falha) => falha.startsWith(`TEXTO ${CHECKBOX}:`)), 'texto diferente reprova');
  const atributo = par({...permitida, attrsPorteExtra: {'aria-label': 'outro'}});
  const resultadoAtributo = compararEstruturas(atributo.fiel, atributo.porte);
  assert.ok(resultadoAtributo.falhas.some((falha) => falha.startsWith(`ATTR ${CHECKBOX} aria-label:`)), 'atributo diferente reprova');
  for (const resultado of [resultadoCaixa, resultadoTexto, resultadoAtributo]) {
    assert.equal(isentos(resultado).length, 1, 'a propriedade permitida continua isenta; o resto reprova');
  }
});
