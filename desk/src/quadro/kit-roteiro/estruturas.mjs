// @ts-check

/**
 * Cria as estruturas mutáveis e seus instantâneos para uma gravação.
 * @param {Record<string, string>} textos
 * @example estruturas(textos).vetor('a', [1, 2])
 */
export function estruturas(textos) {
  const mostrar = value => {
    try { return String(JSON.stringify(value) ?? value).slice(0, 140); }
    catch { return Object.prototype.toString.call(value); }
  };
  const mensagem = (key, args) => textos[key].replace(/\{(\w+)\}/g, (_, name) => args[name]);
  const exigir = (ok, campo, valor, formato) => {
    if (!ok) throw new Error(mensagem('campo', {campo, valor: mostrar(valor), formato}));
    return valor;
  };
  const texto = (v, campo) => exigir(typeof v === 'string' && v.trim() !== '', campo, v, textos.texto);
  const objeto = (v, campo) => exigir(v !== null && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v)), campo, v, textos.objeto);
  const valor = v => exigir(v === null || ['string', 'boolean'].includes(typeof v) || Number.isFinite(v), 'valor', v, textos.valor);
  const estado = (v, ...opcoes) => exigir(opcoes.includes(v), 'estado', v, opcoes.join(' | '));
  const snapshot = (s, api) => ({api: Object.freeze(api), snap: () => structuredClone(s)});

  function vetor(nome, valores) {
    texto(nome, 'nome');
    exigir(Array.isArray(valores), 'valores', valores, textos.lista);
    const s = {tipo: 'vetor', nome, valores: Array.from(valores, valor), faixa: /** @type {[number, number] | null} */ (null), ponteiros: {}, marcas: {}, cores: Object.create(null)};
    const inteiro = (i, campo) => exigir(Number.isInteger(i), campo, i, textos.inteiro);
    const indice = i => exigir(Number.isInteger(i) && i >= 0 && i < s.valores.length, 'i', i, `0..${s.valores.length - 1}`);
    return snapshot(s, {
      faixa(lo, hi) { s.faixa = [inteiro(lo, 'lo'), inteiro(hi, 'hi')]; },
      ponteiros(p) {
        const pares = Object.entries(objeto(p, 'ponteiros'));
        for (const [n, i] of pares) inteiro(i, n);
        for (const [n] of pares) if (!Object.hasOwn(s.cores, n)) s.cores[n] = Object.keys(s.cores).length % 4;
        s.ponteiros = Object.fromEntries(pares);
      },
      marcar(i, v) { s.marcas[indice(i)] = estado(v, 'atual', 'achado'); },
      definir(i, v) { s.valores[indice(i)] = valor(v); },
      limpar() { s.marcas = {}; },
    });
  }

  function arvore(nome) {
    texto(nome, 'nome');
    /** @type {{tipo: string, nome: string, nos: {id: string, v: any, pai: string | null, lado: string | null, estado: string}[]}} */
    const s = {tipo: 'arvore', nome, nos: []};
    const no = id => {
      const found = s.nos.find(n => n.id === id);
      if (!found) throw new Error(mensagem('campo', {campo: 'id', valor: mostrar(id), formato: textos.noId}));
      return found;
    };
    const criar = (v, pai, lado) => {
      const id = `n${s.nos.length + 1}`;
      s.nos.push({id, v: valor(v), pai, lado, estado: ''});
      return id;
    };
    return snapshot(s, {
      raiz(v) {
        exigir(!s.nos.length, 'raiz', v, textos.raiz);
        return criar(v, null, null);
      },
      filho(pai, lado, v) {
        no(pai);
        exigir(lado === 'esq' || lado === 'dir', 'lado', lado, "'esq' | 'dir'");
        exigir(!s.nos.some(n => n.pai === pai && n.lado === lado), 'lado', lado, textos.lado);
        return criar(v, pai, lado);
      },
      marcar(id, marca) {
        const alvo = no(id);
        estado(marca, 'atual', 'novo', 'caminho');
        if (marca === 'atual') for (const n of s.nos) if (n.estado === 'atual') n.estado = 'caminho';
        alvo.estado = marca;
      },
      limpar() { for (const n of s.nos) n.estado = ''; },
    });
  }

  function pilha(nome) {
    const s = {nome: texto(nome, 'nome'), itens: /** @type {string[]} */ ([])};
    return snapshot(s, {
      empilhar(t) { s.itens.push(texto(t, 'texto')); },
      desempilhar() {
        exigir(s.itens.length > 0, 'desempilhar()', s.itens, textos.pilha);
        s.itens.pop();
      },
    });
  }

  return {vetor, arvore, pilha, exigir, objeto, texto, mensagem};
}
