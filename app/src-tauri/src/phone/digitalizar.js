/* As contas de cortar e "digitalizar" a foto, na página do celular. Entra no
   script da página (`pagina.rs`); sem DOM, para o teste rodar no node.
   Os cantos vão em pixels da imagem, na ordem: alto-esquerda, alto-direita,
   baixo-direita, baixo-esquerda. */

const areaDoQuadro = (q) => Math.abs(q.reduce((soma, [x, y], i) => soma + x * q[(i + 1) % 4][1] - q[(i + 1) % 4][0] * y, 0)) / 2;

/** O quadro dá para endireitar: sem lado cruzado nem canto para dentro, e não é um risco fino. */
function quadroValido(q, w, h) {
  for (let i = 0; i < 4; i++) {
    const [a, b, c] = [q[i], q[(i + 1) % 4], q[(i + 2) % 4]];
    if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) <= 0) return false;
  }
  return areaDoQuadro(q) >= w * h * 0.01;
}

/** Acha a folha clara sobre um fundo mais escuro. `null` quando não há certeza: aí a pessoa ajusta. */
function acharCantos({data, width: w, height: h}) {
  /* O menor canal separa o papel da madeira e da pele melhor que a luz. */
  const cru = new Uint8Array(w * h), liso = new Uint8Array(w * h), conta = new Uint32Array(256);
  for (let i = 0; i < cru.length; i++) cru[i] = Math.min(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let soma = 0, n = 0;
    for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++) { soma += cru[v * w + u]; n++; }
    conta[liso[y * w + x] = Math.round(soma / n)]++;
  }
  /* Uma sombra sobre a folha a parte em duas claridades. O corte de baixo pega as
     duas; vale o maior quadro que ainda tem forma de folha. */
  const cima = separar(conta, 256), baixo = separar(conta, cima.corte + 1);
  let melhor = null;
  for (const {corte, distancia} of [cima, baixo]) {
    const quadro = distancia < 35 ? null : maiorMancha(liso, w, h, corte);
    if (quadro && (!melhor || areaDoQuadro(quadro) > areaDoQuadro(melhor))) melhor = quadro;
  }
  return melhor;
}

/** Otsu: o corte que mais separa claro de escuro entre os tons abaixo de `teto`. */
function separar(conta, teto) {
  let n = 0, total = 0;
  for (let v = 0; v < teto; v++) { n += conta[v]; total += v * conta[v]; }
  let corte = 0, melhor = -1, distancia = 0, nEscuro = 0, somaEscuro = 0;
  for (let v = 0; v < teto - 1; v++) {
    nEscuro += conta[v]; somaEscuro += v * conta[v];
    const nClaro = n - nEscuro;
    if (!nEscuro || !nClaro) continue;
    const dif = (total - somaEscuro) / nClaro - somaEscuro / nEscuro, nota = nEscuro * nClaro * dif * dif;
    if (nota > melhor) { melhor = nota; corte = v; distancia = dif; }
  }
  return {corte, distancia};
}

/** O quadro da maior mancha acima do corte, se ela tem forma de folha. */
function maiorMancha(liso, w, h, corte) {
  const visto = new Uint8Array(w * h), pilha = new Int32Array(w * h);
  let maior = null;
  for (let inicio = 0; inicio < visto.length; inicio++) {
    if (visto[inicio] || liso[inicio] <= corte) continue;
    let topo = 0, area = 0;
    const somaMin = [Infinity], somaMax = [-Infinity], difMin = [Infinity], difMax = [-Infinity];
    visto[inicio] = 1; pilha[topo++] = inicio;
    while (topo) {
      const at = pilha[--topo], x = at % w, y = (at - x) / w;
      area++;
      if (x + y < somaMin[0]) somaMin.splice(0, 3, x + y, x, y);
      if (x + y > somaMax[0]) somaMax.splice(0, 3, x + y, x, y);
      if (x - y < difMin[0]) difMin.splice(0, 3, x - y, x, y);
      if (x - y > difMax[0]) difMax.splice(0, 3, x - y, x, y);
      for (const [perto, ok] of [[at - 1, x > 0], [at + 1, x < w - 1], [at - w, y > 0], [at + w, y < h - 1]]) {
        if (ok && !visto[perto] && liso[perto] > corte) { visto[perto] = 1; pilha[topo++] = perto; }
      }
    }
    if (!maior || area > maior.area) maior = {area, quadro: [somaMin, difMax, somaMax, difMin].map(([, x, y]) => [x, y])};
  }
  if (!maior || !quadroValido(maior.quadro, w, h)) return null;
  const quadro = maior.quadro.map(([x, y]) => [x + (x > w / 2 ? 1 : 0), y + (y > h / 2 ? 1 : 0)]);
  const area = areaDoQuadro(quadro), parte = area / (w * h);
  return parte > 0.15 && parte < 0.97 && maior.area / area > 0.85 ? quadro : null;
}

/** Tamanho da folha em pé, sem inventar pixel e com teto no lado maior. */
function tamanhoDaFolha(q, teto) {
  const lado = (a, b) => Math.hypot(q[a][0] - q[b][0], q[a][1] - q[b][1]);
  const w = Math.max(lado(0, 1), lado(3, 2)), h = Math.max(lado(0, 3), lado(1, 2)), escala = Math.min(1, teto / Math.max(w, h));
  return {width: Math.max(1, Math.round(w * escala)), height: Math.max(1, Math.round(h * escala))};
}

/** Projeção que leva o quadrado unitário ao quadro: (u, v) → ((a·u+b·v+c)/(g·u+h·v+1), (d·u+e·v+f)/(…)). */
function projecao([[x0, y0], [x1, y1], [x2, y2], [x3, y3]]) {
  const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3;
  const det = dx1 * dy2 - dx2 * dy1, g = (sx * dy2 - dx2 * sy) / det, h = (dx1 * sy - sx * dy1) / det;
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h];
}

/** Recorta o quadro e endireita a perspectiva. */
function endireitar({data, width: sw, height: sh}, quadro, teto) {
  const {width, height} = tamanhoDaFolha(quadro, teto), [a, b, c, d, e, f, g, h] = projecao(quadro);
  const out = new Uint8ClampedArray(width * height * 4);
  for (let y = 0, at = 0; y < height; y++) {
    const v = (y + 0.5) / height;
    for (let x = 0; x < width; x++, at += 4) {
      const u = (x + 0.5) / width, z = g * u + h * v + 1;
      const px = Math.min(sw - 1, Math.max(0, (a * u + b * v + c) / z - 0.5)), py = Math.min(sh - 1, Math.max(0, (d * u + e * v + f) / z - 0.5));
      const ix = Math.min(sw - 2, px | 0), iy = Math.min(sh - 2, py | 0), fx = px - ix, fy = py - iy;
      const p = (iy * sw + ix) * 4, q = p + sw * 4;
      for (let k = 0; k < 3; k++) {
        out[at + k] = (data[p + k] * (1 - fx) + data[p + 4 + k] * fx) * (1 - fy) + (data[q + k] * (1 - fx) + data[q + 4 + k] * fx) * fy;
      }
      out[at + 3] = 255;
    }
  }
  return {data: out, width, height};
}

/* O tom de um ponto, com o papel valendo 1. Perto do branco a curva é íngreme: o
   lápis claro (0,95 do papel) sai mais forte do que entrou, nunca some. A cor da
   caneta fica, porque longe do branco o tom quase não muda. */
const reforcar = (r) => {
  const t = Math.min(1, r / 0.985);
  return Math.max(0, t - 1.2 * (1 - t) * t ** 6 - 0.06) / 0.94;
};

/** Papel branco e tinta forte: divide cada ponto pela luz do papel em volta dele, o que também tira a sombra. */
function clarear({data, width: w, height: h}) {
  const passo = Math.max(16, Math.ceil(Math.max(w, h) / 64)), gw = Math.ceil(w / passo), gh = Math.ceil(h / passo);
  const luz = (grade, i) => grade[i] * 0.3 + grade[i + 1] * 0.59 + grade[i + 2] * 0.11;
  let papel = new Float32Array(gw * gh * 3);
  for (let by = 0; by < gh; by++) for (let bx = 0; bx < gw; bx++) for (let k = 0; k < 3; k++) {
    const conta = new Uint16Array(256);
    let n = 0;
    for (let y = by * passo; y < Math.min(h, (by + 1) * passo); y += 2) for (let x = bx * passo; x < Math.min(w, (bx + 1) * passo); x += 2) { conta[data[(y * w + x) * 4 + k]]++; n++; }
    let v = 255;
    for (let acima = conta[255]; v > 1 && acima < n * 0.15; acima += conta[--v]);
    papel[(by * gw + bx) * 3 + k] = v;
  }
  /* Bloco muito mais escuro que os de perto é figura ou rabisco cheio, não papel:
     vale a luz do papel vizinho, que avança a cada volta até o meio da figura. */
  const vizinhos = (bx, by, raio, ver) => {
    for (let y = Math.max(0, by - raio); y <= Math.min(gh - 1, by + raio); y++) for (let x = Math.max(0, bx - raio); x <= Math.min(gw - 1, bx + raio); x++) ver((y * gw + x) * 3);
  };
  const liso = new Float32Array(papel.length);
  let cheio = papel;
  for (let volta = 0, mudou = true; mudou && volta < 12; volta++) {
    const antes = cheio;
    mudou = false;
    cheio = antes.slice();
    for (let by = 0; by < gh; by++) for (let bx = 0; bx < gw; bx++) {
      const i = (by * gw + bx) * 3;
      let claro = i;
      vizinhos(bx, by, 3, (j) => { if (luz(antes, j) > luz(antes, claro)) claro = j; });
      if (luz(antes, i) >= luz(antes, claro) * 0.5) continue;
      mudou = true;
      for (let k = 0; k < 3; k++) cheio[i + k] = antes[claro + k];
    }
  }
  for (let by = 0; by < gh; by++) for (let bx = 0; bx < gw; bx++) {
    let n = 0;
    const soma = [0, 0, 0];
    vizinhos(bx, by, 1, (j) => { n++; for (let k = 0; k < 3; k++) soma[k] += cheio[j + k]; });
    for (let k = 0; k < 3; k++) liso[(by * gw + bx) * 3 + k] = soma[k] / n;
  }
  papel = liso;
  const tons = Uint8ClampedArray.from({length: 1025}, (_, i) => reforcar(i / 1024) * 255);
  const out = new Uint8ClampedArray(data.length);
  for (let y = 0, at = 0; y < h; y++) {
    const gy = Math.min(gh - 1, Math.max(0, (y + 0.5) / passo - 0.5)), iy = gy | 0, fy = gy - iy, abaixo = iy < gh - 1 ? gw * 3 : 0;
    for (let x = 0; x < w; x++, at += 4) {
      const gx = Math.min(gw - 1, Math.max(0, (x + 0.5) / passo - 0.5)), ix = gx | 0, fx = gx - ix, lado = ix < gw - 1 ? 3 : 0, p = (iy * gw + ix) * 3;
      for (let k = 0; k < 3; k++) {
        const j = p + k;
        const branco = (papel[j] * (1 - fx) + papel[j + lado] * fx) * (1 - fy) + (papel[j + abaixo] * (1 - fx) + papel[j + abaixo + lado] * fx) * fy;
        out[at + k] = tons[Math.min(1024, Math.round(data[at + k] / branco * 1024))];
      }
      out[at + 3] = 255;
    }
  }
  return {data: out, width: w, height: h};
}
