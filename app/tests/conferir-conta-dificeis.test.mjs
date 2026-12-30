// @ts-check
/* Contas escolhidas para enganar o conferidor. O que não pode acontecer é
   "bate" numa conta errada; por isso cada linha diz o desfecho esperado. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {conferirDerivada as D, conferirIgualdade as I, conferirIntegral as N, conferirPrimitiva as P, conferirSolucao as S} from '../src-tauri/src/conferir-conta.mjs';

/** @type {Array<[string, string, import('../src-tauri/src/conferir-conta.mjs').Desfecho]>} */
const CASOS = [
  ['nao_bate','x+1e-7 pequeno',I('x','x+0,0000001')],
  ['bate','sen(x+2pi)',I('\\sen(x+2\\pi)','\\sen x')],
  ['bate','x-1000pi',I('\\cos(x-1000\\pi)','\\cos x')],
  ['nao_bate','x^2 vs |x|x',I('x^2','x|x|')],
  ['nao_bate','arctan(tan x) vs x',I('\\arctan(\\tan x)','x')],
  ['bate','arctan(tan) no domínio',I('\\arctan(\\tan x)','x',{dominio:{x:[-1.57,1.57]}})],
  ['nao_bate','só difere em x>30',I('|x-30|','30-x')],
  ['nao_bate','só difere longe: |x-5000|',I('|x-5000|','5000-x')],
  ['nao_bate','só difere em faixa fina',I('|x-0,111|+|x-0,112|-|2x-0,223|','0')],
  ['bate','gauss',I('e^{-x^2/2}','\\frac{1}{e^{x^2/2}}')],
  ['nao_bate','cancelamento 1-cos',I('\\frac{1-\\cos x}{x^2}','1/2')],
  ['bate','1-cos ident',I('1-\\cos x','2\\sen^2(\\frac{x}{2})')],
  ['bate','binômio',I('(a+b)^3','a^3+3a^2b+3ab^2+b^3')],
  ['nao_bate','a+b troca',I('(a-b)^3','a^3-3a^2b+3ab^2+b^3')],
  ['bate','física constantes',I('6,67*10^{-11} m/r^2','\\frac{6,67*10^{-11}m}{r^2}')],
  ['nao_bate','física expoente',I('6,67*10^{-11}','6,67*10^{-10}')],
  ['bate','log base e 10',I('\\log 1000','3')],
  ['nao_bate','ln vs log',I('\\log x','\\ln x')],
  ['bate','deriv arcsen',D('\\arcsen(x)','\\frac{1}{\\sqrt{1-x^2}}')],
  ['bate','deriv ln|x|',D('\\ln|x|','1/x')],
  ['nao_bate','quociente trocado',D('\\frac{x}{x+1}','\\frac{-1}{(x+1)^2}')],
  ['bate','quociente',D('\\frac{x}{x+1}','\\frac{1}{(x+1)^2}')],
  ['nao_bate','cadeia esquecida',D('(x^2+1)^{10}','10(x^2+1)^9')],
  ['nao_bate','a^x',D('2^x','x2^{x-1}')],
  ['bate','a^x certo',D('2^x','2^x\\ln 2')],
  ['nao_bate','produto',D('x\\ln x','1/x')],
  ['bate','parcial y',D('x^2y^3','3x^2y^2',{variavel:'y'})],
  ['nao_deu','duas letras sem x',D('a^2b','2ab')],
  ['bate','derivada const',D('5','0')],
  ['bate','por partes',P('x e^x','(x-1)e^x+C')],
  ['bate','sec',P('\\sec x','\\ln|\\sec x+\\tan x|+C')],
  ['bate','outra forma de sen cos',P('\\sen x\\cos x','-\\frac{\\cos 2x}{4}+C')],
  ['bate','outra forma 2',P('\\sen x\\cos x','\\frac{\\sen^2 x}{2}+C')],
  ['nao_bate','sinal',P('\\sen x','\\cos x+C')],
  ['bate','raiz no extremo',N('\\sqrt x','0','1','2/3')],
  ['bate','impropria 1/sqrt x',N('1/\\sqrt{x}','0','1','2')],
  ['bate','oscila',N('\\sen(50x)','0','1','\\frac{1-\\cos 50}{50}')],
  ['nao_bate','pico fino',N('\\frac{1}{(x-0,5)^2+10^{-6}}','0','1','0')],
  ['bate','abs',N('|x|','-1','2','5/2')],
  ['bate','raiz dupla',S('x^2-2x+1=0',['1'],{todas:true})],
  ['nao_bate','raiz dupla errada',S('x^2-2x+1=0',['1,1'])],
  ['bate','trig',S('\\sen x=0',['\\pi'])],
  ['nao_bate','trig falta',S('\\sen x=0',['0'],{todas:true})],
  ['bate','decimal',S('x^2=2',['1,41'])],
  ['nao_bate','decimal ruim',S('x^2=2',['1,4'])],
  ['bate','identidade',S('x+y=2',[{x:'1+t',y:'1-t'}])],
  ['nao_deu','matriz',I('\\begin{pmatrix}1\\end{pmatrix}','1')],
  ['nao_deu','texto',I('não sei','x')],
  ['nao_deu','injeção',I('constructor','__proto__')],
  ['bate','toString é produto?',I('toString','S n r t^2 o g i',{variaveis:['i']})],
];

test('casos difíceis', () => {
  for (const [esperado, nome, desfecho] of CASOS) assert.equal(desfecho.resultado, esperado, `${nome}: ${JSON.stringify(desfecho)}`);
});
