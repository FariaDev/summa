// @ts-check
/* Conferidor de contas do tutor. Responde uma de três coisas: bate, não bate
   (com um valor em que as duas diferem) ou não deu para checar (com o motivo).

   Ele testa em muitos valores, não demonstra. Por isso:
   - "não bate" vem com um contraexemplo que qualquer pessoa refaz à mão;
   - "bate" só sai com pontos suficientes e bem medidos; faltou ponto, a
     resposta é "não deu para checar", nunca "bate" por falta de prova.
   Os valores são sempre os mesmos: a mesma conta tem sempre a mesma resposta. */
import {
  ErroDeLeitura, ESTOURO, INDEFINIDO, avaliar, derivar, lerJuntas, nomeDeVariavel, numerosDe, substituir, variaveisDe,
} from './expressao.mjs';
import nucleo from './contaconferida.core.mjs';

/** @typedef {import('./expressao.mjs').No} No */
/** @typedef {import('./expressao.mjs').Valor} Valor */
/** @typedef {import('./expressao.mjs').Cabeca} Cabeca */
/** @typedef {Record<string, number>} Ponto */
/**
 * @typedef {{codigo: string, em?: Ponto, valor?: number, trecho?: string}} Aviso
 * @typedef {{resultado: 'bate', avisos: Aviso[]}
 *   | {resultado: 'nao_bate', exemplo: {em: Ponto, certo: number | null, recebido: number | null}, avisos: Aviso[]}
 *   | {resultado: 'nao_deu', motivo: string, trecho?: string, avisos: Aviso[]}} Desfecho
 * @typedef {Record<string, [number | null, number | null]>} Dominio
 * @typedef {{dominio?: Dominio, inteiras?: readonly string[], variaveis?: readonly string[]}} Opcoes
 */

/* Quantos valores iguais o núcleo exige, e o que se conclui deles
   (`scripts/provas-bend/contaconferida.bend`, com leis): aqui só se mede. */
const PONTOS_MINIMOS = Number(nucleo.minimo(true));
/** @param {{diferente: boolean, temLetra: boolean, iguais: number, duvidas: number}} medida @returns {'bate' | 'nao_bate' | 'nao_deu'} */
function decidir({diferente, temLetra, iguais, duvidas}) {
  const {$} = nucleo.decidir(diferente, temLetra, iguais, duvidas);
  return $ === 'Conta.Bate' ? 'bate' : $ === 'Conta.NaoBate' ? 'nao_bate' : 'nao_deu';
}
/* Valores que a pessoa refaz de cabeça vêm primeiro: são os do contraexemplo. */
const REDONDOS = [2, 3, 1, -1, 0, -2, 4, 0.5, -3, 5, -0.5];
const INTEIROS = [1, 2, 3, 4, 5, 6, 7, 0, 8, 9, 10, 11, 12, -1, -2, -3, -5, -13, 25, 100];

/** @param {string} motivo @param {string} [trecho] @returns {Desfecho} */
const naoDeu = (motivo, trecho) => ({resultado: 'nao_deu', motivo, ...(trecho ? {trecho} : {}), avisos: []});

/** Sorteio com semente fixa. */
function sorteio(semente = 20261223) {
  let s = semente >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Os pontos do teste: redondos primeiro, depois espalhados em escalas diferentes.
 * @param {string[]} nomes @param {Opcoes} opcoes @param {ReadonlySet<string>} inteiras @param {number} alcance
 * @param {No[]} contas os números escritos nelas também viram lugar de teste: `|x − 5000|` só muda ali
 * @returns {Ponto[]}
 */
function pontos(nomes, {dominio = {}}, inteiras, alcance, contas) {
  if (!nomes.length) return [{}];
  const acaso = sorteio();
  const lista = [];
  const cabe = (/** @type {string} */ nome, /** @type {number} */ v) => {
    const [min, max] = dominio[nome] || [null, null];
    return (min === null || v > min) && (max === null || v < max);
  };
  /* `n > 50` deixa quase todos os inteiros de fora: entram os vizinhos do limite. */
  const inteirosDe = Object.fromEntries(nomes.filter((nome) => inteiras.has(nome)).map((nome) => {
    const [min, max] = dominio[nome] || [null, null];
    const passos = INTEIROS.slice(0, 7);
    const vizinhos = [...(min === null ? [] : passos.map((k) => Math.floor(min) + k)), ...(max === null ? [] : passos.map((k) => Math.ceil(max) - k))];
    const cabem = [...new Set([...INTEIROS, ...vizinhos])].filter((v) => cabe(nome, v));
    return [nome, cabem.length ? cabem : INTEIROS];
  }));
  const inteiro = (/** @type {string} */ nome) => inteirosDe[nome][Math.floor(acaso() * inteirosDe[nome].length)];
  const espalhado = (/** @type {string} */ nome, /** @type {number} */ escala) => {
    const [min, max] = dominio[nome] || [null, null];
    if (min !== null && max !== null) return min + (max - min) * (0.001 + 0.998 * acaso());
    if (min !== null) return min + escala * (0.001 + acaso());
    if (max !== null) return max - escala * (0.001 + acaso());
    return escala * (2 * acaso() - 1);
  };
  for (let i = 0; i < REDONDOS.length; i += 1) {
    /* Letras diferentes recebem valores diferentes: `x·y` e `x²` se confundem em x = y. */
    const ponto = Object.fromEntries(nomes.map((nome, j) => {
      const fila = inteiras.has(nome) ? INTEIROS : REDONDOS;
      return [nome, fila[(i + j * 3) % fila.length]];
    }));
    if (nomes.every((nome) => cabe(nome, ponto[nome]))) lista.push(ponto);
  }
  for (const escala of [1, 1, 1, 5, 5, 5, 5, 20, 20, alcance, alcance]) {
    for (let k = 0; k < 6; k += 1) {
      lista.push(Object.fromEntries(nomes.map((nome) => [nome, inteiras.has(nome)
        ? inteiro(nome) : espalhado(nome, escala)])));
    }
  }
  const escritos = [...new Set(contas.flatMap(numerosDe).map(({v}) => v))].sort((a, b) => a - b).slice(0, 24);
  const marcos = escritos.flatMap((v, i) => [v * 1.03, -v * 1.03, v * 0.97, ...(i ? [(v + escritos[i - 1]) / 2] : [])]);
  const marcosInteiros = [...new Set(escritos.flatMap((v) => [Math.floor(v) + 1, Math.ceil(v) - 1, -Math.floor(v) - 1]))];
  for (const nome of nomes) {
    for (const marco of inteiras.has(nome) ? marcosInteiros : marcos) {
      const ponto = Object.fromEntries(nomes.map((item) => [item, inteiras.has(item) ? inteiro(item) : espalhado(item, 5)]));
      lista.push({...ponto, [nome]: marco});
    }
  }
  const cabem = lista.filter((ponto) => nomes.every((nome) => cabe(nome, ponto[nome])));
  /* Só com inteiros os valores se repetem, e o mesmo ponto dez vezes não são dez provas. */
  return nomes.every((nome) => inteiras.has(nome)) ? [...new Map(cabem.map((ponto) => [JSON.stringify(ponto), ponto])).values()] : cabem;
}

/** `quase`: a diferença passa do erro da conta, mas é pequena demais para apontar. @param {Valor} a @param {Valor} b @returns {'igual' | 'difere' | 'quase' | 'nada'} */
function comparar(a, b) {
  const distancia = Math.abs(a.v - b.v);
  const tamanho = Math.max(Math.abs(a.v), Math.abs(b.v));
  const limite = 1000 * (a.erro + b.erro);
  if (distancia > limite && distancia > 1e-9 * tamanho) return 'difere';
  if (distancia > limite / 50) return 'quase';
  /* Erro grande demais perto do valor: o ponto não distingue nada. */
  const regua = Math.max(tamanho, Math.min(1, a.maior, b.maior || a.maior));
  return limite <= 1e-7 * regua || distancia === 0 && limite === 0 ? 'igual' : 'nada';
}

const existe = (/** @type {Valor} */ a) => a !== INDEFINIDO && a !== ESTOURO;

/**
 * Um ponto isolado que difere pode ser só um tropeço numérico: os vizinhos confirmam.
 * @param {No} certo @param {No} recebido @param {Ponto} ponto @param {ReadonlySet<string>} inteiras
 */
function difereEmVolta(certo, recebido, ponto, inteiras) {
  const nomes = Object.keys(ponto).filter((nome) => !inteiras.has(nome));
  if (!nomes.length) return true;
  return [1e-3, -1e-3, 2.3e-3].some((passo) => {
    const vizinho = {...ponto};
    for (const nome of nomes) vizinho[nome] = ponto[nome] === 0 ? passo : ponto[nome] * (1 + passo);
    const a = avaliar(certo, vizinho);
    const b = avaliar(recebido, vizinho);
    return existe(a) && existe(b) && comparar(a, b) === 'difere';
  });
}

/**
 * @param {No} certo @param {No} recebido
 * @param {{opcoes: Opcoes, inteiras: ReadonlySet<string>, onde?: No}} como `onde`: só valem pontos em que ela existe
 */
function varrer(certo, recebido, {opcoes, inteiras, onde}) {
  const nomes = [...new Set([...variaveisDe(certo), ...variaveisDe(recebido), ...(onde ? variaveisDe(onde) : [])])].sort();
  const soma = {nomes, iguais: 0, igualEm: /** @type {Ponto | null} */ (null), diferente: /** @type {{em: Ponto, a: Valor, b: Valor} | null} */ (null),
    soCerto: /** @type {Ponto | null} */ (null), soRecebido: /** @type {Ponto | null} */ (null), duvidas: 0, quase: 0, juntos: 0,
    razoes: /** @type {number[]} */ ([]), sobras: /** @type {number[]} */ ([])};
  for (const alcance of [100, 10000]) {
    for (const ponto of pontos(nomes, opcoes, inteiras, alcance, [certo, recebido])) {
      if (onde && !existe(avaliar(onde, ponto))) continue;
      const a = avaliar(certo, ponto);
      const b = avaliar(recebido, ponto);
      if (a === ESTOURO || b === ESTOURO) continue;
      if (a === INDEFINIDO || b === INDEFINIDO) {
        if (a !== b && a === INDEFINIDO) soma.soRecebido ||= ponto;
        if (a !== b && b === INDEFINIDO) soma.soCerto ||= ponto;
        continue;
      }
      soma.juntos += 1;
      const veredito = comparar(a, b);
      if (veredito === 'quase') soma.quase += 1;
      if (veredito === 'igual') { soma.iguais += 1; soma.igualEm ||= ponto; }
      else if (veredito === 'difere' && difereEmVolta(certo, recebido, ponto, inteiras)) soma.diferente ||= {em: ponto, a, b};
      else soma.duvidas += 1;
      if (Math.abs(a.v) > 1e-6) soma.razoes.push(b.v / a.v);
      soma.sobras.push(b.v - a.v);
    }
    if (!nomes.length || soma.diferente || soma.iguais >= PONTOS_MINIMOS) break;
  }
  return soma;
}

/** O valor que se repete em quase todos os pontos, se houver. @param {number[]} valores */
function constanteDe(valores) {
  if (valores.length < 8) return null;
  const meio = [...valores].sort((a, b) => a - b)[Math.floor(valores.length / 2)];
  const perto = valores.filter((v) => Math.abs(v - meio) <= 1e-7 * Math.max(1e-3, Math.abs(meio))).length;
  return perto >= valores.length - 1 ? Number(meio.toPrecision(10)) : null;
}

/**
 * Bate se os decimais escritos (0,33) forem arredondamento? A folga vale para um lado de
 * cada vez: nos dois juntos, `0,50` e `0,51` se encontrariam no meio.
 * @param {No} certo @param {No} recebido @param {Opcoes} opcoes @param {ReadonlySet<string>} inteiras
 * @param {{onde?: No, soltos?: No[], dados?: No[]}} como `soltos`: os únicos que podem estar arredondados, fora os que também são `dados`
 */
function bateArredondado(certo, recebido, opcoes, inteiras, {onde, soltos, dados}) {
  return soltos ? bateComFolga(soltos, dados || []) : bateComFolga([recebido], [certo]) || bateComFolga([certo], [recebido]);

  /** @param {No[]} arredondados @param {No[]} exatos */
  function bateComFolga(arredondados, exatos) {
    const chaves = (/** @type {No[]} */ nos) => new Set(nos.flatMap(numerosDe).filter(({casas}) => casas >= 2).map(({v}) => v));
    /* Decimal que aparece dos dois lados é dado do problema (g = 9,81), não arredondamento. */
    const dado = chaves(exatos);
    const livres = chaves(arredondados);
    for (const v of dado) livres.delete(v);
    if (!livres.size) return false;
    const folga = (/** @type {{v: number, casas: number}} */ d) => d.casas >= 2 && livres.has(d.v) ? 0.5 * 10 ** -d.casas : 0;
    const nomes = [...new Set([...variaveisDe(certo), ...variaveisDe(recebido)])].sort();
    let iguais = 0;
    for (const ponto of pontos(nomes, opcoes, inteiras, 100, [certo, recebido])) {
      if (onde && !existe(avaliar(onde, ponto))) continue;
      const a = avaliar(certo, ponto, folga);
      const b = avaliar(recebido, ponto, folga);
      if (!existe(a) || !existe(b)) continue;
      const distancia = Math.abs(a.v - b.v);
      if (distancia > 1.02 * (a.erro + b.erro) || distancia > 0.02 * Math.max(Math.abs(a.v), Math.abs(b.v))) return false;
      iguais += 1;
    }
    return decidir({diferente: false, temLetra: nomes.length > 0, iguais, duvidas: 0}) === 'bate';
  }
}

/**
 * Compara a conta certa com a recebida e monta o desfecho.
 * @param {No} certo @param {No} recebido @param {Opcoes} opcoes
 * @param {{onde?: No, dominios?: boolean, fator?: boolean, soltos?: No[], dados?: No[]}} [como]
 * @returns {Desfecho}
 */
function confrontar(certo, recebido, opcoes, {onde, dominios = true, fator = true, soltos, dados} = {}) {
  const declaradas = new Set(opcoes.inteiras || []);
  let inteiras = declaradas;
  let soma = varrer(certo, recebido, {opcoes, inteiras, onde});
  /** @type {Aviso[]} */
  const avisos = [];
  /* `cos(nπ) = (-1)^n` só vale para n inteiro, e o tutor nem sempre lembra de dizer. */
  const comCaraDeInteiro = soma.nomes.filter((nome) => /^[nkm]$/.test(nome) && !declaradas.has(nome));
  if (comCaraDeInteiro.length && (soma.diferente || soma.soCerto || soma.soRecebido || soma.iguais < PONTOS_MINIMOS)) {
    const comInteiros = new Set([...declaradas, ...comCaraDeInteiro]);
    let outra = varrer(certo, recebido, {opcoes, inteiras: comInteiros, onde});
    const limpa = () => !outra.diferente && !outra.quase && !outra.soCerto && !outra.soRecebido && outra.iguais >= PONTOS_MINIMOS;
    let trecho = comCaraDeInteiro.join(', ');
    if (!limpa() && !outra.diferente) {
      /* `(n+1)! = (n+1)n!` só falha em n = −1, onde n! não existe. `|n| = n` não entra aqui: lá os valores diferem. */
      const dominio = Object.fromEntries(comCaraDeInteiro.map((nome) => {
        const [min, max] = opcoes.dominio?.[nome] || [null, null];
        return [nome, /** @type {[number, number | null]} */ ([Math.max(min ?? -0.5, -0.5), max])];
      }));
      outra = varrer(certo, recebido, {opcoes: {...opcoes, dominio: {...opcoes.dominio, ...dominio}}, inteiras: comInteiros, onde});
      trecho = comCaraDeInteiro.map((nome) => `${nome} ≥ 0`).join(', ');
    }
    if (limpa()) avisos.push({codigo: 'soParaInteiros', trecho});
    /* `(-1)^n` não existe fora dos inteiros: é neles que a diferença aparece. */
    if (limpa() || outra.diferente && !soma.diferente) {
      soma = outra;
      inteiras = comInteiros;
    }
  }
  const temLetra = soma.nomes.length > 0;
  if ((soma.diferente || soma.quase) && bateArredondado(certo, recebido, opcoes, inteiras, {onde, soltos, dados})) {
    return {resultado: 'bate', avisos: [...avisos, {codigo: 'arredondado'}]};
  }
  const decisao = decidir({diferente: soma.diferente !== null, temLetra, iguais: soma.iguais, duvidas: soma.duvidas});
  if (decisao === 'nao_bate' && soma.diferente) {
    const {em, a, b} = soma.diferente;
    const razao = fator ? constanteDe(soma.razoes) : null;
    const sobra = constanteDe(soma.sobras);
    if (razao === -1) avisos.push({codigo: 'sinalTrocado'});
    else if (razao !== null && razao !== 0 && razao !== 1) avisos.push({codigo: 'fatorConstante', valor: razao});
    else if (sobra !== null && sobra !== 0 && temLetra) avisos.push({codigo: 'sobraConstante', valor: sobra});
    if (soma.iguais >= PONTOS_MINIMOS && soma.igualEm) avisos.push({codigo: 'bateEmParte', em: soma.igualEm});
    return {resultado: 'nao_bate', exemplo: {em, certo: a.v, recebido: b.v}, avisos};
  }
  if (decisao === 'bate' && soma.quase) return naoDeu('contaInstavel');
  if (decisao !== 'bate') {
    /* Existe um lado e nunca o outro: não é falta de ponto, é conta sem sentido. */
    if (!temLetra && !soma.iguais && (soma.soCerto || soma.soRecebido)) return naoDeu('naoExiste');
    return naoDeu(soma.duvidas ? 'contaInstavel' : 'poucosPontos');
  }
  if (dominios && soma.soCerto) avisos.push({codigo: 'recebidoNaoExiste', em: soma.soCerto});
  if (dominios && soma.soRecebido && !onde) avisos.push({codigo: 'certoNaoExiste', em: soma.soRecebido});
  return {resultado: 'bate', avisos};
}

/** @param {() => Desfecho} conferir @returns {Desfecho} */
function semEstourar(conferir) {
  try { return conferir(); }
  catch (erro) {
    if (erro instanceof ErroDeLeitura) return naoDeu(erro.codigo, erro.trecho);
    throw erro;
  }
}

/** @param {No[]} nos @param {string | undefined} pedida @param {(Cabeca | null)[]} [cabecas] `dy/dt` e `f(t)` já dizem a letra @returns {string} */
function variavelDaConta(nos, pedida, cabecas = []) {
  const ditas = [...new Set([pedida ? nomeDeVariavel(pedida) : '', ...cabecas.map((cabeca) => cabeca?.variavel || '')].filter(Boolean))];
  if (ditas.length > 1) throw new ErroDeLeitura('qualVariavel', ditas.join(', '));
  if (ditas.length) return ditas[0];
  const nomes = [...new Set(nos.flatMap(variaveisDe))];
  if (nomes.length === 1) return nomes[0];
  const usual = ['x', 't', 'theta'].find((nome) => nomes.includes(nome));
  if (usual || !nomes.length) return usual || 'x';
  throw new ErroDeLeitura('qualVariavel', nomes.join(', '));
}

/**
 * As duas expressões são a mesma?
 * @param {string} certo @param {string} recebido @param {Opcoes} [opcoes]
 * @returns {Desfecho}
 * @example conferirIgualdade('\\sen(2x)', '2\\sen x\\cos x').resultado // 'bate'
 */
export function conferirIgualdade(certo, recebido, opcoes = {}) {
  return semEstourar(() => {
    const [a, b] = lerJuntas([certo, recebido], opcoes);
    /* `y = x²` e `z = x²`, ou `f(x)` e `f'(x)`, não são a mesma coisa. */
    if (a.cabeca && b.cabeca && (a.cabeca.nome !== b.cabeca.nome || a.cabeca.ordem !== b.cabeca.ordem
      || a.cabeca.variavel && b.cabeca.variavel && a.cabeca.variavel !== b.cabeca.variavel)) return naoDeu('igualdadeDentro');
    return confrontar(a.no, b.no, opcoes);
  });
}

/**
 * A derivada proposta é a derivada da função?
 * @param {string} funcao @param {string} derivada @param {Opcoes & {variavel?: string, ordem?: number}} [opcoes]
 * @returns {Desfecho}
 * @example conferirDerivada('x \\cos x', '\\cos x + x \\sen x') // não bate, com o x em que difere
 */
export function conferirDerivada(funcao, derivada, opcoes = {}) {
  return semEstourar(() => {
    const [{no: f, cabeca: antes}, {no: proposta, cabeca: depois}] = lerJuntas([funcao, derivada], opcoes);
    /* `f''(x) = …` pede a segunda derivada de `f(x) = …`, e a primeira de `f'(x) = …`. */
    const ordem = opcoes.ordem ?? (depois?.ordem ? depois.ordem - (antes?.ordem || 0) : 1);
    if (!Number.isInteger(ordem) || ordem < 1 || ordem > 4) return naoDeu('ordem');
    const x = variavelDaConta([f, proposta], opcoes.variavel, [antes, depois]);
    let certa = f;
    for (let k = 0; k < ordem; k += 1) certa = derivar(certa, x);
    /* A fórmula 1/x existe em x < 0, mas ali ln x não existe: esses pontos não contam. */
    return confrontar(certa, proposta, opcoes, {onde: f});
  });
}

/**
 * `2x dx`: o diferencial do fim diz a variável e sai da conta. Lido como letra, o `d` fazia
 * uma primitiva certa dar "não bate". Se a resposta também tem `d`, ele é um parâmetro e fica.
 * @param {string} texto @param {string} [resposta] @returns {{texto: string, variavel: string}}
 */
function semDiferencial(texto, resposta = '') {
  if (/(?<![A-Za-z\\])d/.test(resposta)) return {texto, variavel: ''};
  const m = /^(.*?)(?<![A-Za-z\\]d|\\[A-Za-z]*)(?:\\mathrm\s*\{\s*d\s*\}|\\?d)\s*([A-Za-zα-ω]|\\[a-z]+)\s*\$*\s*$/s.exec(texto);
  return m ? {texto: m[1].replace(/(?:\\[,;:! ]|\\q?quad|\s)+$/, '').trim() || '1', variavel: nomeDeVariavel(m[2])} : {texto, variavel: ''};
}

/** Sobrou um `d` que a resposta não tem, como em `\frac{dx}{x}`? @param {No} f @param {No[]} resto */
const sobrouDiferencial = (f, resto) => variaveisDe(f).includes('d') && !resto.some((no) => variaveisDe(no).includes('d'));

/**
 * A primitiva proposta serve? Confere derivando.
 * @param {string} integrando @param {string} primitiva @param {Opcoes & {variavel?: string}} [opcoes]
 * @returns {Desfecho}
 * @example conferirPrimitiva('2x', 'x^2 + C').resultado // 'bate'
 */
export function conferirPrimitiva(integrando, primitiva, opcoes = {}) {
  return semEstourar(() => {
    const {texto, variavel} = semDiferencial(integrando, primitiva);
    const [{no: f, cabeca: antes}, {no: F, cabeca: depois}] = lerJuntas([texto, primitiva], opcoes);
    if (sobrouDiferencial(f, [F])) return naoDeu('semSuporte', 'dx');
    const x = variavelDaConta([f], opcoes.variavel || variavel, [antes, depois]);
    const desfecho = confrontar(f, derivar(F, x), opcoes, {dominios: false});
    if (desfecho.resultado !== 'bate') return desfecho;
    const constantes = variaveisDe(F).filter((nome) => !variaveisDe(f).includes(nome) && nome !== x && /^[CcKk](_\w+)?$/.test(nome));
    /* Um valor qualquer para a constante: em `ln|Cx|`, C = 0 não é defeito da primitiva. */
    const comValor = constantes.reduce((no, nome) => substituir(no, nome, {t: 'n', v: 1.37, casas: 0}), F);
    const {soCerto: falta, juntos} = varrer(f, comValor, {opcoes, inteiras: new Set(opcoes.inteiras || [])});
    /* Derivar apaga `1/0` e `√−1`: a derivada existe e a primitiva, em lugar nenhum. */
    if (!juntos) return naoDeu('naoExiste');
    /* ∫1/x = ln x perde os negativos: é o módulo que falta. */
    if (falta) desfecho.avisos.push({codigo: 'primitivaNaoExiste', em: falta});
    if (!constantes.length) desfecho.avisos.push({codigo: 'semConstante'});
    return desfecho;
  });
}

/* ---- integral definida ---- */

const NOS_DE_KRONROD = [0.991455371120813, 0.949107912342759, 0.864864423359769, 0.741531185599394, 0.586087235467691, 0.405845151377397, 0.207784955007898, 0];
const PESOS_DE_KRONROD = [0.022935322010529, 0.063092092629979, 0.104790010322250, 0.140653259715525, 0.169004726639267, 0.190350578064785, 0.204432940075298, 0.209482141084728];
const PESOS_DE_GAUSS = [0.129484966168870, 0.279705391489277, 0.381830050505119, 0.417959183673469];

/** @param {(x: number) => number} f @param {number} a @param {number} b */
function trecho(f, a, b) {
  const meio = (a + b) / 2;
  const metade = (b - a) / 2;
  let kronrod = 0;
  let gauss = 0;
  let tamanho = 0;
  NOS_DE_KRONROD.forEach((no, i) => {
    const lados = no === 0 ? [f(meio)] : [f(meio - metade * no), f(meio + metade * no)];
    for (const y of lados) {
      kronrod += PESOS_DE_KRONROD[i] * y;
      tamanho += PESOS_DE_KRONROD[i] * Math.abs(y);
      if (i % 2 === 1) gauss += PESOS_DE_GAUSS[(i - 1) / 2] * y;
    }
  });
  return {a, b, valor: kronrod * metade, erro: Math.abs(kronrod - gauss) * Math.abs(metade), tamanho: tamanho * Math.abs(metade)};
}

/** Integra dividindo onde o erro é maior; `null` quando não converge (a integral pode nem existir). @param {(x: number) => number} f @param {number} a @param {number} b */
function integrar(f, a, b) {
  /* Cortes tortos: cortar no meio cancelaria os dois lados de 1/x em [-1, 1]. */
  const cortes = [a, a + 0.2718 * (b - a), a + 0.6137 * (b - a), b];
  const trechos = [0, 1, 2].map((i) => trecho(f, cortes[i], cortes[i + 1]));
  for (let passo = 0; passo < 400; passo += 1) {
    const valor = trechos.reduce((s, t) => s + t.valor, 0);
    const erro = trechos.reduce((s, t) => s + t.erro, 0);
    const tamanho = trechos.reduce((s, t) => s + t.tamanho, 0);
    if (![valor, erro, tamanho].every(Number.isFinite)) return null;
    if (erro <= 1e-10 * tamanho) return {valor, erro: erro + 1e-13 * tamanho, tamanho};
    trechos.sort((m, n) => n.erro - m.erro);
    const pior = /** @type {{a: number, b: number}} */ (trechos.shift());
    const corte = pior.a + 0.4783 * (pior.b - pior.a);
    if (corte <= Math.min(pior.a, pior.b) || corte >= Math.max(pior.a, pior.b)) return null;
    trechos.push(trecho(f, pior.a, corte), trecho(f, corte, pior.b));
  }
  return null;
}

/**
 * O valor de uma integral definida, com limites finitos.
 * @param {string} integrando @param {string} de @param {string} ate @param {string} valor @param {Opcoes & {variavel?: string}} [opcoes]
 * @returns {Desfecho}
 * @example conferirIntegral('x^2', '0', '1', '1/3').resultado // 'bate'
 */
export function conferirIntegral(integrando, de, ate, valor, opcoes = {}) {
  return semEstourar(() => {
    const {texto, variavel} = semDiferencial(integrando);
    const [{no: f, cabeca}, ...resto] = lerJuntas([texto, de, ate, valor], opcoes);
    if (sobrouDiferencial(f, [])) return naoDeu('semSuporte', 'dx');
    const nos = resto.map(({no}) => no);
    const letra = nos.flatMap(variaveisDe)[0];
    if (letra) return naoDeu('limiteComLetra', letra);
    const x = variavelDaConta([f], opcoes.variavel || variavel, [cabeca]);
    const outra = variaveisDe(f).find((nome) => nome !== x);
    if (outra) return naoDeu('limiteComLetra', outra);
    const [a, b, proposto] = nos.map((no) => avaliar(no, {}));
    if (![a, b, proposto].every(existe)) return naoDeu('naoExiste');
    let furou = false;
    const y = (/** @type {number} */ em) => { const v = avaliar(f, {[x]: em}); if (!existe(v)) furou = true; return existe(v) ? v.v : NaN; };
    /* Limites iguais dão zero, mas só se a função existir ali. */
    const conta = a.v === b.v ? {valor: 0 * y(a.v), erro: 0, tamanho: 0} : integrar(y, a.v, b.v);
    if (furou || !conta) return naoDeu('integralNaoConverge');
    const distancia = Math.abs(conta.valor - proposto.v);
    const tamanho = Math.max(Math.abs(conta.valor), Math.abs(proposto.v));
    /* Perto de zero, quem dá a escala é a própria conta: um piso fixo engoliria G = 6,67·10⁻¹¹. */
    const zero = Math.abs(proposto.v) <= 10 * proposto.erro;
    if (distancia <= 1e-8 * tamanho || zero && distancia <= 10 * (conta.erro + proposto.erro)) return {resultado: 'bate', avisos: []};
    const comFolga = avaliar(nos[2], {}, (d) => d.casas >= 2 ? 0.5 * 10 ** -d.casas : 0);
    if (distancia <= 1.02 * comFolga.erro && distancia <= 0.02 * tamanho) return {resultado: 'bate', avisos: [{codigo: 'arredondado'}]};
    if (distancia <= Math.max(1e-8 * conta.tamanho, 10 * conta.erro)) return naoDeu('contaInstavel');
    const avisos = Math.abs(conta.valor + proposto.v) <= 1e-8 * tamanho ? [{codigo: 'sinalTrocado'}] : [];
    return {resultado: 'nao_bate', exemplo: {em: {}, certo: Number(conta.valor.toPrecision(10)), recebido: proposto.v}, avisos};
  });
}

/* ---- solução de equação ---- */

/** @param {string} equacao @returns {string[]} */
function lados(equacao) {
  const partes = String(equacao ?? '').split('=');
  if (partes.length !== 2) throw new ErroDeLeitura('faltaIgual', equacao);
  return partes;
}

/** Procura raízes que ninguém citou, por troca de sinal. @param {No} diferenca @param {string} x @param {number[]} citadas @param {Opcoes} opcoes */
function outrasRaizes(diferenca, x, citadas, {dominio = {}}) {
  const [min, max] = dominio[x] || [null, null];
  const inicio = Math.max(-50, min ?? -50) + 0.00137;
  const fim = Math.min(50, max ?? 50);
  const y = (/** @type {number} */ em) => { const v = avaliar(diferenca, {[x]: em}); return existe(v) ? v.v : NaN; };
  const passo = 0.0373;
  const achadas = [];
  for (let a = inicio; a < fim && achadas.length < 3; a += passo) {
    let [e, d] = [a, Math.min(a + passo, fim)];
    let ye = y(e);
    const yd = y(d);
    if (!(ye * yd < 0)) continue;
    const menor = Math.min(Math.abs(ye), Math.abs(yd));
    for (let k = 0; k < 60; k += 1) {
      const m = (e + d) / 2;
      const ym = y(m);
      if (ye * ym <= 0) d = m; else { e = m; ye = ym; }
    }
    const raiz = (e + d) / 2;
    /* Troca de sinal num polo (1/x) ou num salto (x/|x|) não é raiz: ali o valor não some. */
    if (!(Math.abs(y(raiz)) < 1e-4 * menor)) continue;
    if (citadas.every((v) => Math.abs(v - raiz) > 1e-5 * (1 + Math.abs(v)))) achadas.push(Number(raiz.toPrecision(8)));
  }
  return achadas;
}

/**
 * As soluções propostas satisfazem a equação, ou o sistema? Com `todas`, faltar uma é erro.
 * Não prova que não existem outras: procura entre -50 e 50.
 * @param {string | string[]} equacoes @param {Array<string | Record<string, string>>} solucoes valores, ou `{x: '1', y: '2'}` num sistema
 * @param {Opcoes & {variavel?: string, todas?: boolean}} [opcoes]
 * @returns {Desfecho}
 * @example conferirSolucao('x^2 = 4', ['2', '-2'], {todas: true}).resultado // 'bate'
 */
export function conferirSolucao(equacoes, solucoes, opcoes = {}) {
  return semEstourar(() => {
    const equacoesLidas = (Array.isArray(equacoes) ? equacoes : [equacoes]).map(lados);
    if (!equacoesLidas.length || !solucoes.length) return naoDeu('vazia');
    const valoresEscritos = solucoes.map((s) => typeof s === 'string' ? [/** @type {[string, string]} */ (['', s])] : Object.entries(s));
    /* Tudo numa leitura só: `acos x` na equação e `a` na solução tornam o nome ambíguo. */
    const nos = lerJuntas([...equacoesLidas.flat(), ...valoresEscritos.flat().map(([, texto]) => texto)], opcoes).map(({no}) => no);
    const pares = equacoesLidas.map(() => /** @type {[No, No]} */ (nos.splice(0, 2)));
    const letras = new Set(pares.flat().flatMap(variaveisDe));
    const solta = solucoes.some((s) => typeof s === 'string');
    /* "2; 1" num sistema não diz qual é o x. */
    if (solta && pares.length > 1 && letras.size > 1 && !opcoes.variavel) return naoDeu('solucaoConfusa');
    const daConta = solta ? variavelDaConta(pares.flat(), opcoes.variavel) : '';
    const atribuidas = valoresEscritos.map((uma) => uma.map(([nome, texto]) => ({nome: nome ? nomeDeVariavel(nome) : daConta, texto, no: /** @type {No} */ (nos.shift())})));
    if (atribuidas.some((uma) => new Set(uma.map(({nome}) => nome)).size < uma.length)) return naoDeu('solucaoConfusa');
    /** @type {Aviso[]} */
    const avisos = [];
    /** @type {{nome: string, v: number}[]} */
    const citadas = [];
    for (const valores of atribuidas) {
      /* O valor pode citar outra letra (`x = -b/a`): troca-se a letra antes de comparar. */
      const trocar = (/** @type {No} */ no) => valores.reduce((atual, {nome, no: valor}) => substituir(atual, nome, valor), no);
      const qual = valores.map(({nome, texto}) => `${nome} = ${texto}`).join(', ');
      const citam = valores.flatMap(({nome, no}) => [nome, ...variaveisDe(no)]);
      for (const [esquerda, direita] of pares) {
        const desfecho = confrontar(trocar(esquerda), trocar(direita), opcoes, {dominios: false, fator: false, soltos: valores.map(({no}) => no), dados: pares.flat()});
        if (desfecho.resultado === 'nao_deu') return {...desfecho, trecho: desfecho.trecho || qual};
        if (desfecho.resultado === 'nao_bate') {
          /* `x = 2` num sistema em x e y pode estar certo e só incompleto. */
          const falta = pares.length > 1 && [...letras].find((letra) => !citam.includes(letra));
          return falta ? naoDeu('semValor', falta) : {...desfecho, avisos: [{codigo: 'naoEhSolucao', trecho: qual}]};
        }
        avisos.push(...desfecho.avisos);
      }
      if (valores.length === 1 && !variaveisDe(valores[0].no).length) citadas.push({nome: valores[0].nome, v: avaliar(valores[0].no, {}).v});
    }
    const [par] = pares;
    const [x] = letras;
    if (pares.length === 1 && letras.size === 1 && citadas.length === solucoes.length && citadas.every(({nome}) => nome === x)) {
      const [falta] = outrasRaizes({t: '-', a: par[0], b: par[1]}, x, citadas.map(({v}) => v), opcoes);
      if (falta !== undefined) {
        if (opcoes.todas) return {resultado: 'nao_bate', exemplo: {em: {[x]: falta}, certo: null, recebido: null}, avisos: [{codigo: 'faltaSolucao', valor: falta}]};
        avisos.push({codigo: 'haOutraSolucao', valor: falta});
      } else if (opcoes.todas) avisos.push({codigo: 'todasSemProva'});
    } else if (opcoes.todas) avisos.push({codigo: 'todasSemProva'});
    return {resultado: 'bate', avisos};
  });
}
