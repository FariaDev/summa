// @ts-check
/* Serialização de motor no comparador estrutural, aceita só como aviso:
   - display flow-root (fiel) × -webkit-box (porte) com texto e caixa iguais e
     uma única propriedade divergente, ancorado em:
       * `.model-row-note`: span dentro de #model-pop (1.5.3
         desk/src/model-picker.css:142, -webkit-box + line-clamp:2);
       * `<q>` das Marcas: form das Marcas com o textarea "Nota (opcional)"
         (o form real não tem attrs; o escopo recorta no próprio form) ou
         descendente de role=region/aria-label=Marcas (marcas lista), 1.5.3
         desk/src/livros/leitor.css:60 (-webkit-box + line-clamp:3);
   - cor oklab/oklch com mesma cor efetiva em sRGB 8 bits e alfa
     (delta 0 por canal; regra do Duet 16/12 20:25, comparar-cor-efetiva.mjs);
     color-mix nunca é aceito.
   Qualquer outro caso (fora da âncora, texto/caixa/outra propriedade
   divergente, ordem invertida, delta ≠ 0, rgb sem token) continua falha. */
import assert from 'node:assert/strict';
import test from 'node:test';

import {compararEstruturas} from '../scripts/estrutural.mjs';

const OKLAB_FIEL = 'oklab(0.640712 0.185871 -0.0035786 / 0.16)';
const OKLAB_PORTE = 'oklab(0.64071 0.185849 -0.003597 / 0.16)';
const FONTE = '"IBM Plex Sans", system-ui, sans-serif';
const ESTILO_BASE = {'font-family': FONTE, 'font-size': '13px', color: 'rgb(22, 22, 22)', 'background-color': 'rgba(0, 0, 0, 0)', display: 'flex'};

function linha(caminho, tag, texto, attrs, rect, estilo) {
  return {caminho, tag, texto, attrs, rect, estilo};
}

function parDe(caminhoRaiz, attrsRaiz, caminhoNo, opcoes = {}) {
  const {
    tagNo = 'span', textoFiel = '200 mil · visão · US$ 1/2 por milhão de tokens', textoPorte = textoFiel,
    displayFiel = 'flow-root', displayPorte = '-webkit-box',
    rectFiel = [100, 200, 200, 18], rectPorte = rectFiel,
    estiloFielExtra = {}, estiloPorteExtra = {},
  } = opcoes;
  const raiz = [linha(caminhoRaiz, 'div', '', attrsRaiz, [100, 100, 300, 200], {...ESTILO_BASE})];
  const copiar = (lista) => lista.map((item) => ({...item, attrs: {...item.attrs}, rect: [...item.rect], estilo: {...item.estilo}}));
  return {
    fiel: [...copiar(raiz), linha(caminhoNo, tagNo, textoFiel, {}, rectFiel,
      {...ESTILO_BASE, display: displayFiel, ...estiloFielExtra})],
    porte: [...copiar(raiz), linha(caminhoNo, tagNo, textoPorte, {}, rectPorte,
      {...ESTILO_BASE, display: displayPorte, ...estiloPorteExtra})],
  };
}

const POP = 'body>main:nth-of-type(1)>aside:nth-of-type(1)>div:nth-of-type(8)';
const NOTA = `${POP}>div:nth-of-type(2)>div:nth-of-type(1)>div:nth-of-type(2)>span:nth-of-type(1)>span:nth-of-type(1)`;
const REGIAO_MARCAS = 'body>main:nth-of-type(1)>section:nth-of-type(1)>div:nth-of-type(6)';
const Q_LISTA = `${REGIAO_MARCAS}>div:nth-of-type(2)>button:nth-of-type(1)>q:nth-of-type(1)`;
const FORM_MARCAS = `${REGIAO_MARCAS}>form:nth-of-type(1)`;
const Q_FORM = `${FORM_MARCAS}>q:nth-of-type(1)`;

function avisosDe(resultado, padrao) {
  return resultado.avisos.filter((aviso) => padrao.test(aviso));
}

function falhasDe(resultado, padrao) {
  return resultado.falhas.filter((falha) => padrao.test(falha));
}

test('model-row-note em #model-pop: flow-root × -webkit-box vira aviso (81 nós reais do lote Q)', () => {
  const {fiel, porte} = parDe(POP, {id: 'model-pop', role: 'dialog'}, NOTA);
  const resultado = compararEstruturas(fiel, porte);
  assert.deepEqual(resultado.falhas, [], `sem falhas; recebido ${JSON.stringify(resultado.falhas)}`);
  assert.equal(avisosDe(resultado, /model-row-note/).length, 1, `aviso nomeia model-row-note; recebido ${JSON.stringify(resultado.avisos)}`);
  assert.match(resultado.avisos[0], /display: fiel=flow-root porte=-webkit-box/);
  /* 1 px de caixa segue a tolerância normal do comparador */
  const umPx = parDe(POP, {id: 'model-pop'}, NOTA, {rectPorte: [100, 201, 200, 18]});
  assert.deepEqual(compararEstruturas(umPx.fiel, umPx.porte).falhas, []);
  assert.equal(avisosDe(compararEstruturas(umPx.fiel, umPx.porte), /model-row-note/).length, 1);
});

test('model-row-note: negativos continuam falha (fora do #model-pop, tag, texto, caixa, outra props ou ordem invertida)', () => {
  const fora = parDe(POP, {id: 'outro-pop'}, NOTA);
  const rFora = compararEstruturas(fora.fiel, fora.porte);
  assert.ok(falhasDe(rFora, /^ESTILO .* display: fiel=flow-root porte=-webkit-box/).length === 1, 'fora do #model-pop falha');
  assert.equal(avisosDe(rFora, /model-row-note/).length, 0);

  const naoSpan = parDe(POP, {id: 'model-pop'}, NOTA, {tagNo: 'div'});
  assert.ok(falhasDe(compararEstruturas(naoSpan.fiel, naoSpan.porte), /^ESTILO .* display:/).length === 1, 'div falha');

  const texto = parDe(POP, {id: 'model-pop'}, NOTA, {textoPorte: 'Outro texto'});
  const rTexto = compararEstruturas(texto.fiel, texto.porte);
  assert.ok(falhasDe(rTexto, /^TEXTO /).length === 1, 'texto diferente falha');
  assert.ok(falhasDe(rTexto, /^ESTILO .* display:/).length === 1, 'display também falha com texto diferente');
  assert.equal(avisosDe(rTexto, /model-row-note/).length, 0);

  const caixa = parDe(POP, {id: 'model-pop'}, NOTA, {rectPorte: [100, 200, 200, 40]});
  const rCaixa = compararEstruturas(caixa.fiel, caixa.porte);
  assert.ok(falhasDe(rCaixa, /^CAIXA /).length === 1, 'caixa diferente falha');
  assert.ok(falhasDe(rCaixa, /^ESTILO .* display:/).length === 1, 'display também falha com caixa diferente');
  assert.equal(avisosDe(rCaixa, /model-row-note/).length, 0);

  const outra = parDe(POP, {id: 'model-pop'}, NOTA, {estiloPorteExtra: {color: 'rgb(0, 0, 0)'}});
  const rOutra = compararEstruturas(outra.fiel, outra.porte);
  assert.ok(falhasDe(rOutra, / color: fiel=rgb\(22, 22, 22\) porte=rgb\(0, 0, 0\)/).length === 1, 'outra propriedade falha');
  assert.ok(falhasDe(rOutra, /^ESTILO .* display:/).length === 1, 'display não é aceito quando outra propriedade diverge');
  assert.equal(avisosDe(rOutra, /model-row-note/).length, 0);

  const invertido = parDe(POP, {id: 'model-pop'}, NOTA, {displayFiel: '-webkit-box', displayPorte: 'flow-root'});
  const rInv = compararEstruturas(invertido.fiel, invertido.porte);
  assert.ok(falhasDe(rInv, /^ESTILO .* display: fiel=-webkit-box porte=flow-root/).length === 1, 'ordem invertida falha');
  assert.equal(avisosDe(rInv, /model-row-note/).length, 0);

  for (const [df, dp] of [['block', '-webkit-box'], ['flow-root', 'block']]) {
    const outro = parDe(POP, {id: 'model-pop'}, NOTA, {displayFiel: df, displayPorte: dp});
    assert.ok(falhasDe(compararEstruturas(outro.fiel, outro.porte), /^ESTILO .* display:/).length === 1, `${df} × ${dp} falha`);
  }
});

test('q das Marcas (lista em region e form com a nota) com flow-root × -webkit-box vira aviso; fora da âncora falha', () => {
  const raizLista = [linha(REGIAO_MARCAS, 'div', '', {role: 'region', 'aria-label': 'Marcas'}, [100, 100, 300, 200], ESTILO_BASE),
    linha(`${REGIAO_MARCAS}>div:nth-of-type(2)`, 'div', '', {}, [100, 120, 300, 100], ESTILO_BASE),
    linha(`${REGIAO_MARCAS}>div:nth-of-type(2)>button:nth-of-type(1)`, 'button', '', {}, [100, 120, 300, 60], ESTILO_BASE)];
  const texto = 'A matriz A e diagonalizavel'.repeat(3).slice(0, 120);
  const copiar = (lista) => lista.map((item) => ({...item, attrs: {...item.attrs}, rect: [...item.rect], estilo: {...item.estilo}}));
  const fiel = [...copiar(raizLista), linha(Q_LISTA, 'q', texto, {}, [104, 144, 280, 50], {...ESTILO_BASE, display: 'flow-root'})];
  const porte = [...copiar(raizLista), linha(Q_LISTA, 'q', texto, {}, [104, 144, 280, 50], {...ESTILO_BASE, display: '-webkit-box'})];
  const r = compararEstruturas(fiel, porte);
  assert.deepEqual(r.falhas, [], `sem falhas; recebido ${JSON.stringify(r.falhas)}`);
  assert.equal(avisosDe(r, /marcas q/).length, 1, `aviso nomeia marcas q; recebido ${JSON.stringify(r.avisos)}`);

  /* Form real (marcas-form-claro|escuro): attrs={} e, como o escopo recorta
     no próprio form, a âncora que sobra é o textarea "Nota (opcional)". */
  const raizForm = [
    linha(FORM_MARCAS, 'form', '', {}, [100, 100, 300, 200], ESTILO_BASE),
    linha(`${FORM_MARCAS}>textarea:nth-of-type(1)`, 'textarea', '', {'aria-label': 'Nota (opcional)', placeholder: 'Nota (opcional)'}, [104, 160, 280, 60], ESTILO_BASE),
  ];
  const ff = [...copiar(raizForm), linha(Q_FORM, 'q', texto, {}, [104, 144, 280, 50], {...ESTILO_BASE, display: 'flow-root'})];
  const fp = [...copiar(raizForm), linha(Q_FORM, 'q', texto, {}, [104, 144, 280, 50], {...ESTILO_BASE, display: '-webkit-box'})];
  const rf = compararEstruturas(ff, fp);
  assert.deepEqual(rf.falhas, [], `form sem falhas; recebido ${JSON.stringify(rf.falhas)}`);
  assert.equal(avisosDe(rf, /marcas q/).length, 1);

  const semAncora = parDe('body>main:nth-of-type(1)>section:nth-of-type(1)>div:nth-of-type(9)', {}, Q_LISTA, {tagNo: 'q', textoFiel: texto});
  const rSem = compararEstruturas(semAncora.fiel, semAncora.porte);
  assert.ok(falhasDe(rSem, /^ESTILO .* display:/).length === 1, 'q fora da region/form falha');
  assert.equal(avisosDe(rSem, /marcas q/).length, 0);

  const tagErrada = parDe(REGIAO_MARCAS, {role: 'region', 'aria-label': 'Marcas'}, Q_LISTA, {tagNo: 'span', textoFiel: texto});
  assert.ok(falhasDe(compararEstruturas(tagErrada.fiel, tagErrada.porte), /^ESTILO .* display:/).length === 1, 'span no lugar do q falha');

  const regiaoOutra = parDe(REGIAO_MARCAS, {role: 'region', 'aria-label': 'Sumário'}, Q_LISTA, {tagNo: 'q', textoFiel: texto});
  assert.ok(falhasDe(compararEstruturas(regiaoOutra.fiel, regiaoOutra.porte), /^ESTILO .* display:/).length === 1, 'region de outro aria não aceita');

  const formGenerico = [linha(FORM_MARCAS, 'form', '', {}, [100, 100, 300, 200], ESTILO_BASE)];
  const gf = [...copiar(formGenerico), linha(Q_FORM, 'q', texto, {}, [104, 144, 280, 50], {...ESTILO_BASE, display: 'flow-root'})];
  const gp = [...copiar(formGenerico), linha(Q_FORM, 'q', texto, {}, [104, 144, 280, 50], {...ESTILO_BASE, display: '-webkit-box'})];
  const rg = compararEstruturas(gf, gp);
  assert.ok(falhasDe(rg, /^ESTILO .* display:/).length === 1, 'q em form genérico fora de Marcas falha');
  assert.equal(avisosDe(rg, /marcas q/).length, 0);

  const formOutraNota = [
    linha(FORM_MARCAS, 'form', '', {}, [100, 100, 300, 200], ESTILO_BASE),
    linha(`${FORM_MARCAS}>textarea:nth-of-type(1)`, 'textarea', '', {placeholder: 'Comentário'}, [104, 160, 280, 60], ESTILO_BASE),
  ];
  const nf = [...copiar(formOutraNota), linha(Q_FORM, 'q', texto, {}, [104, 144, 280, 50], {...ESTILO_BASE, display: 'flow-root'})];
  const np = [...copiar(formOutraNota), linha(Q_FORM, 'q', texto, {}, [104, 144, 280, 50], {...ESTILO_BASE, display: '-webkit-box'})];
  const rn = compararEstruturas(nf, np);
  assert.ok(falhasDe(rn, /^ESTILO .* display:/).length === 1, 'form com textarea de outro placeholder falha');
  assert.equal(avisosDe(rn, /marcas q/).length, 0);

  const outraPropriedade = [
    linha(FORM_MARCAS, 'form', '', {}, [100, 100, 300, 200], ESTILO_BASE),
    linha(`${FORM_MARCAS}>textarea:nth-of-type(1)`, 'textarea', '', {placeholder: 'Nota (opcional)'}, [104, 160, 280, 60], ESTILO_BASE),
  ];
  const of = [...copiar(outraPropriedade), linha(Q_FORM, 'q', texto, {}, [104, 144, 280, 50], {...ESTILO_BASE, display: 'flow-root'})];
  const op = [...copiar(outraPropriedade), linha(Q_FORM, 'q', texto, {}, [104, 144, 280, 50], {...ESTILO_BASE, display: '-webkit-box', color: 'rgb(0, 0, 0)'})];
  const ro = compararEstruturas(of, op);
  assert.ok(falhasDe(ro, /^ESTILO .* display:/).length === 1, 'display não é aceito quando outra propriedade diverge');
  assert.ok(falhasDe(ro, / color: fiel=rgb\(22, 22, 22\) porte=rgb\(0, 0, 0\)/).length === 1, 'outra propriedade falha');
  assert.equal(avisosDe(ro, /marcas q/).length, 0);
});

test('oklab/oklch: aviso só com delta 0 por canal e alfa; delta 1, sufixo, color-mix ou rgb sem token falha', () => {
  const base = [linha('body>main:nth-of-type(1)', 'main', '', {}, [0, 0, 500, 400], ESTILO_BASE)];
  const no = 'body>main:nth-of-type(1)>span:nth-of-type(1)';
  const montar = (corFiel, corPorte, prop = 'background-color', tag = 'span') => ({
    fiel: [...base.map((l) => ({...l, estilo: {...l.estilo}})), linha(no, tag, 'MP', {}, [100, 100, 24, 24], {...ESTILO_BASE, [prop]: corFiel})],
    porte: [...base.map((l) => ({...l, estilo: {...l.estilo}})), linha(no, tag, 'MP', {}, [100, 100, 24, 24], {...ESTILO_BASE, [prop]: corPorte})],
  });
  const avisosDaProp = (resultado, prop) => resultado.avisos.filter((aviso) => aviso.startsWith('SERIALIZACAO ') && aviso.includes(` ${prop}:`));

  const zero = montar(OKLAB_FIEL, OKLAB_PORTE);
  const rZero = compararEstruturas(zero.fiel, zero.porte);
  assert.deepEqual(rZero.falhas, [], `delta 0 sem falhas; recebido ${JSON.stringify(rZero.falhas)}`);
  assert.equal(avisosDe(rZero, /^SERIALIZACAO .*background-color/).length, 1, `aviso SERIALIZACAO; recebido ${JSON.stringify(rZero.avisos)}`);
  assert.match(rZero.avisos[rZero.avisos.length - 1], /rgb\(224, 80, 138\) alfa 40\.80\/255; delta 0/);

  const delta = montar(OKLAB_FIEL, 'oklab(0.66 0.185849 -0.003597 / 0.16)');
  const rDelta = compararEstruturas(delta.fiel, delta.porte);
  assert.ok(falhasDe(rDelta, /^ESTILO .* background-color: fiel=oklab\(/).length === 1, 'delta != 0 continua falha');
  assert.equal(avisosDe(rDelta, /SERIALIZACAO/).length, 0);

  const deltaUmCanal = montar(OKLAB_FIEL, 'oklab(0.642112 0.185871 -0.0035786 / 0.16)');
  const rCanal = compararEstruturas(deltaUmCanal.fiel, deltaUmCanal.porte);
  assert.ok(falhasDe(rCanal, /^ESTILO .* background-color:/).length === 1, 'delta exatamente 1 em r (225 × 224) falha');
  assert.equal(avisosDe(rCanal, /SERIALIZACAO/).length, 0);

  const alfa = montar(OKLAB_FIEL, 'oklab(0.64071 0.185849 -0.003597 / 0.2)');
  const rAlfa = compararEstruturas(alfa.fiel, alfa.porte);
  assert.ok(falhasDe(rAlfa, /^ESTILO .* background-color:/).length === 1, 'alfa diferente continua falha');
  assert.equal(avisosDe(rAlfa, /SERIALIZACAO/).length, 0);

  const alfaUm = montar(OKLAB_FIEL, 'oklab(0.640712 0.185871 -0.0035786 / 0.16392156862745098)');
  const rAlfaUm = compararEstruturas(alfaUm.fiel, alfaUm.porte);
  assert.ok(falhasDe(rAlfaUm, /^ESTILO .* background-color:/).length === 1, 'alfa8 com delta 1 falha');
  assert.equal(avisosDe(rAlfaUm, /SERIALIZACAO/).length, 0);

  const sufixoComponente = montar(OKLAB_FIEL, 'oklab(0.64071x 0.185849 -0.003597 / 0.16)');
  const rSufixoComponente = compararEstruturas(sufixoComponente.fiel, sufixoComponente.porte);
  assert.ok(falhasDe(rSufixoComponente, /^ESTILO .* background-color:/).length === 1, 'componente com sufixo (0.64071x) falha');
  assert.equal(avisosDe(rSufixoComponente, /SERIALIZACAO/).length, 0);

  const sufixoAlfa = montar(OKLAB_FIEL, 'oklab(0.64071 0.185849 -0.003597 / 0.16 lixo)');
  const rSufixoAlfa = compararEstruturas(sufixoAlfa.fiel, sufixoAlfa.porte);
  assert.ok(falhasDe(rSufixoAlfa, /^ESTILO .* background-color:/).length === 1, 'alfa com sufixo (0.16 lixo) falha');
  assert.equal(avisosDe(rSufixoAlfa, /SERIALIZACAO/).length, 0);

  /* color-mix não é aceito no comparador: a mistura pré-multiplica o alfa,
     então `red × transparent` é rgba(255,0,0,0.5), não rgba(127,0,0,0.5). */
  const colorMix = montar('color-mix(in srgb, rgb(255, 0, 0), transparent)', 'rgba(127, 0, 0, 0.5)');
  const rMix = compararEstruturas(colorMix.fiel, colorMix.porte);
  assert.ok(falhasDe(rMix, /^ESTILO .* background-color:/).length === 1, 'color-mix × rgba(127,...) falha');
  assert.equal(avisosDe(rMix, /SERIALIZACAO/).length, 0);

  const rgbSemToken = montar('rgb(224, 80, 138)', 'rgb(225, 80, 138)');
  const rRgb = compararEstruturas(rgbSemToken.fiel, rgbSemToken.porte);
  assert.ok(falhasDe(rRgb, /^ESTILO .* background-color:/).length === 1, 'rgb sem oklab/oklch continua falha');
  assert.equal(avisosDe(rRgb, /SERIALIZACAO/).length, 0);

  const invalido = montar(OKLAB_FIEL, 'oklab(valor-ruim)');
  const rInvalido = compararEstruturas(invalido.fiel, invalido.porte);
  assert.ok(falhasDe(rInvalido, /^ESTILO .* background-color:/).length === 1, 'oklab inválido continua falha (não lança)');
  assert.equal(avisosDe(rInvalido, /SERIALIZACAO/).length, 0);

  const propNaoCor = montar(OKLAB_FIEL, OKLAB_PORTE, 'border-top-style');
  const rNaoCor = compararEstruturas(propNaoCor.fiel, propNaoCor.porte);
  assert.ok(falhasDe(rNaoCor, /^ESTILO .* border-top-style:/).length === 1, 'propriedade não-cor não aceita');
  assert.equal(avisosDe(rNaoCor, /SERIALIZACAO/).length, 0);

  for (const prop of ['color', '::placeholder-color', 'border-top-color']) {
    const par = montar(OKLAB_FIEL, OKLAB_PORTE, prop);
    const resultado = compararEstruturas(par.fiel, par.porte);
    assert.deepEqual(resultado.falhas, [], `${prop} com delta 0 vira aviso`);
    assert.equal(avisosDaProp(resultado, prop).length, 1, `aviso SERIALIZACAO nomeia ${prop}; recebido ${JSON.stringify(resultado.avisos)}`);
  }
});
