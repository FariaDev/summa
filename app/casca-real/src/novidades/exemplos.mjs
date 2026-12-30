// @ts-check
/* O estudo inventado que aparece dentro das cenas. Fica fora dos catálogos: só
   é lido quando a experiência abre, e o que é texto do app vem de `t()`. */

const v = (/** @type {string} */ x) => `<i class="n-var">${x}</i>`;
const nq = (/** @type {string} */ x) => `<span class="n-nq">${x}</span>`;

const PT = {
  materias: ['Cálculo', 'Física', 'Álgebra'],
  doc: {titulo: 'Regra do produto', texto: 'A derivada do produto não é o produto das derivadas. Cada fator varia enquanto o outro fica parado, e as duas variações se somam.', lista: 'Lista 3'},
  livro: {
    titulo: 'A reta que quase toca',
    abre: 'Imagine um carro que atravessa uma ponte. O velocímetro marca um número em cada instante, mas um instante não tem duração. Como pode haver velocidade onde não passa tempo nenhum?',
    secante: 'A inclinação da secante',
    define: 'Dois pontos do gráfico de uma função determinam uma reta, chamada secante. A inclinação dela é a variação da altura dividida pela variação da distância:',
    encolhe: 'Quando <i>h</i> encolhe, o segundo ponto desliza pela curva em direção ao primeiro. A secante gira aos poucos e se aproxima de uma posição limite.',
    figura: 'Figura 4.1. A secante gira em torno do ponto <i>a</i> e se aproxima da tangente.',
    instante: 'Do intervalo ao instante',
    derivada: 'Damos um nome ao valor para onde a inclinação caminha. Ele se chama derivada de <i>f</i> no ponto <i>a</i>.',
    com: ', com ',
  },
  pergunta: `Por que ${v('h')} não pode valer zero, se depois ele some da conta?`,
  resposta: `Porque a inclinação da secante é uma divisão por ${v('h')}. Com ${nq(`${v('h')} = 0`)}, a conta vira ${nq('0 ÷ 0')}, que não tem valor.`,
  folha: 'Vou mandar a folha do exercício 2.', mande: 'Pode mandar.',
  erros: [
    ['concept', 'A normal é sempre igual ao peso? Justifique.', 'Lista 4, p. 2'],
    ['method', 'Bloco que desce um plano inclinado com atrito.', 'Lista 4, p. 5'],
    ['concept', 'Quando a energia mecânica não se conserva?', 'Lista 5, p. 1'],
    ['execution', `Período de um pêndulo de 2 m, com ${v('g')} = 9,8 m/s².`, 'Lista 6, p. 3'],
    ['method', 'Colisão elástica entre dois carrinhos.', 'Lista 5, p. 4'],
    ['concept', 'Por que a tensão na corda é maior embaixo?', 'Lista 4, p. 7'],
  ],
  baralhos: ['Álgebra', 'Matrizes sem pressa'],
  cartoes: [
    [0, 'O que é um subespaço?'],
    [1, `Projete ${v('v')} sobre o plano ${nq(`${v('x')} + ${v('y')} + ${v('z')} = 0`)}.`],
    [0, 'Toda matriz simétrica é diagonalizável?'],
    [0, `Ache o núcleo de ${nq(`${v('T')}(${v('x')}, ${v('y')}) = (${v('x')} − ${v('y')}, 0)`)}.`],
    [1, 'Autovetores de autovalores distintos são independentes?'],
    [0, `Quando det ${v('A')} = 0?`],
  ],
  confere: {arquivo: 'derivadas.xopp', pede: 'Confere para mim?', olha: `Em ${v('v')}′ o sinal trocou. Olhe de novo antes de juntar tudo.`, sen: 'sen'},
};

/** @type {typeof PT} */
const EN = {
  materias: ['Calculus', 'Physics', 'Algebra'],
  doc: {titulo: 'The product rule', texto: 'The derivative of a product is not the product of the derivatives. Each factor changes while the other stays put, and the two changes add up.', lista: 'Set 3'},
  livro: {
    titulo: 'The line that almost touches',
    abre: 'Picture a car crossing a bridge. The speedometer shows a number at every instant, but an instant has no duration. How can there be speed where no time goes by?',
    secante: 'The slope of the secant',
    define: 'Two points on the graph of a function determine a line, called a secant. Its slope is the change in height divided by the change in distance:',
    encolhe: 'As <i>h</i> shrinks, the second point slides along the curve toward the first. The secant slowly turns and approaches a limiting position.',
    figura: 'Figure 4.1. The secant turns around the point <i>a</i> and approaches the tangent.',
    instante: 'From interval to instant',
    derivada: 'We give a name to the value the slope is heading to. It is called the derivative of <i>f</i> at the point <i>a</i>.',
    com: ', as ',
  },
  pergunta: `Why can’t ${v('h')} be zero, if it cancels out later?`,
  resposta: `Because the slope of the secant is a division by ${v('h')}. With ${nq(`${v('h')} = 0`)}, it becomes ${nq('0 ÷ 0')}, which has no value.`,
  folha: 'I’ll send my page for exercise 2.', mande: 'Go ahead.',
  erros: [
    ['concept', 'Is the normal force always equal to the weight? Explain.', 'Set 4, p. 2'],
    ['method', 'Block sliding down an incline with friction.', 'Set 4, p. 5'],
    ['concept', 'When is mechanical energy not conserved?', 'Set 5, p. 1'],
    ['execution', `Period of a 2 m pendulum, with ${v('g')} = 9.8 m/s².`, 'Set 6, p. 3'],
    ['method', 'Elastic collision between two carts.', 'Set 5, p. 4'],
    ['concept', 'Why is the tension greater at the bottom?', 'Set 4, p. 7'],
  ],
  baralhos: ['Algebra', 'Matrices, unhurried'],
  cartoes: [
    [0, 'What is a subspace?'],
    [1, `Project ${v('v')} onto the plane ${nq(`${v('x')} + ${v('y')} + ${v('z')} = 0`)}.`],
    [0, 'Is every symmetric matrix diagonalizable?'],
    [0, `Find the kernel of ${nq(`${v('T')}(${v('x')}, ${v('y')}) = (${v('x')} − ${v('y')}, 0)`)}.`],
    [1, 'Are eigenvectors of distinct eigenvalues independent?'],
    [0, `When is det ${v('A')} = 0?`],
  ],
  confere: {arquivo: 'derivatives.xopp', pede: 'Can you check this?', olha: `The sign flipped in ${v('v')}′. Look at it again before putting it all together.`, sen: 'sin'},
};

/** @param {string} idioma @example exemplos('en').materias[0] // 'Calculus' */
export const exemplos = (idioma) => (idioma === 'en' ? EN : PT);
