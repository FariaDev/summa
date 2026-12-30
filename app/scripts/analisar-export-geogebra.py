#!/usr/bin/env python3
"""Análise do diff fiel×porte de exports do GeoGebra (critério de motor):
(1) quantos pixels diferentes estão sobre borda de glifo/traço — vizinhança
3x3 com pixel não-branco nos dois lados — contra fundo banal (deslocamento);
(2) fileiras do painel Álgebra: faixas verticais de conteúdo no terço
esquerdo, em y/altura/centro, dos dois lados lado a lado.
Uso: analisar-export-geogebra.py A.png B.png"""
import subprocess
import sys


def rgb_achatado(caminho: str) -> tuple[int, int, bytes]:
    info = subprocess.run(
        ["magick", "identify", "-format", "%w %h", caminho],
        capture_output=True, text=True, check=True,
    ).stdout.split()
    largura, altura = int(info[0]), int(info[1])
    bruto = subprocess.run(
        ["magick", caminho, "-background", "white", "-flatten", "-depth", "8", "rgb:-"],
        capture_output=True, check=True,
    ).stdout
    if len(bruto) != largura * altura * 3:
        raise SystemExit(f"{caminho}: rgb cru inesperado ({len(bruto)} bytes)")
    return largura, altura, bruto


def nao_branco(pixels: bytes, indice: int) -> bool:
    return min(pixels[indice], pixels[indice + 1], pixels[indice + 2]) < 250


def tem_vizinho_nao_branco(pixels: bytes, x: int, y: int, largura: int, altura: int, raio: int = 1) -> bool:
    for dy in range(-raio, raio + 1):
        for dx in range(-raio, raio + 1):
            nx, ny = x + dx, y + dy
            if 0 <= nx < largura and 0 <= ny < altura and nao_branco(pixels, (ny * largura + nx) * 3):
                return True
    return False


def separadores(pixels: bytes, largura: int, altura: int, x0: int, x1: int) -> list[int]:
    # Linhas divisórias entre fileiras: quase toda a largura da lista em
    # cinza-claro uniforme (canais próximos, média 190..252).
    centros = []
    y = 0
    while y < altura:
        base = y * largura * 3
        cinza = 0
        for x in range(x0, x1):
            r, g, b = pixels[base + x * 3], pixels[base + x * 3 + 1], pixels[base + x * 3 + 2]
            if max(r, g, b) - min(r, g, b) < 15 and 190 <= (r + g + b) / 3 <= 252:
                cinza += 1
        if cinza >= 0.85 * (x1 - x0):
            inicio = y
            while y < altura:
                base = y * largura * 3
                cinza = sum(1 for x in range(x0, x1) if max(pixels[base + x * 3], pixels[base + x * 3 + 1], pixels[base + x * 3 + 2]) - min(pixels[base + x * 3], pixels[base + x * 3 + 1], pixels[base + x * 3 + 2]) < 15 and 190 <= (pixels[base + x * 3] + pixels[base + x * 3 + 1] + pixels[base + x * 3 + 2]) / 3 <= 252)
                if cinza < 0.85 * (x1 - x0):
                    break
                y += 1
            centros.append((inicio + y - 1) // 2)
        else:
            y += 1
    return centros


def conteudo_em(pixels: bytes, largura: int, y0: int, y1: int, x0: int, x1: int) -> list[int]:
    return [y for y in range(y0, y1 + 1) if sum(1 for x in range(x0, x1) if min(pixels[(y * largura + x) * 3], pixels[(y * largura + x) * 3 + 1], pixels[(y * largura + x) * 3 + 2]) < 240) >= 3]


def main() -> int:
    if len(sys.argv) != 3:
        raise SystemExit("uso: analisar-export-geogebra.py A.png B.png")
    caminho_a, caminho_b = sys.argv[1], sys.argv[2]
    larg_a, alt_a, pixels_a = rgb_achatado(caminho_a)
    larg_b, alt_b, pixels_b = rgb_achatado(caminho_b)
    if (larg_a, alt_a) != (larg_b, alt_b):
        raise SystemExit(f"tamanhos diferentes: {larg_a}x{alt_a} x {larg_b}x{alt_b}")
    largura, altura = larg_a, alt_a
    total = largura * altura
    por_raio = {raio: ({"ambos": 0, "um": 0, "nenhum": 0}, {"ambos": 0, "um": 0, "nenhum": 0}) for raio in (1, 2)}
    diferentes = 0
    for i in range(total):
        base = i * 3
        delta = max(abs(pixels_a[base] - pixels_b[base]), abs(pixels_a[base + 1] - pixels_b[base + 1]), abs(pixels_a[base + 2] - pixels_b[base + 2]))
        if delta == 0:
            continue
        diferentes += 1
        x, y = i % largura, i // largura
        for raio, (classes, fortes) in por_raio.items():
            em_a = tem_vizinho_nao_branco(pixels_a, x, y, largura, altura, raio)
            em_b = tem_vizinho_nao_branco(pixels_b, x, y, largura, altura, raio)
            classe = "ambos" if em_a and em_b else ("um" if em_a or em_b else "nenhum")
            classes[classe] += 1
            if delta > 32:
                fortes[classe] += 1
    print(f"A={caminho_a} B={caminho_b} {largura}x{altura} diferentes={diferentes} ({diferentes * 100 / total:.3f}%)")
    for raio, (classes, fortes) in por_raio.items():
        for nome in ("ambos", "um", "nenhum"):
            pct = classes[nome] * 100 / diferentes if diferentes else 0
            print(f"raio{raio} borda-{nome}={classes[nome]} ({pct:.1f}% dos diferentes) fortes>32={fortes[nome]}")
    x0, x1 = round(largura * 0.094), round(largura * 0.306)
    circulo_x0, circulo_x1 = round(largura * 0.106), round(largura * 0.163)
    seps_a = separadores(pixels_a, largura, altura, x0, x1)
    seps_b = separadores(pixels_b, largura, altura, x0, x1)
    print(f"lista de objetos x={x0}..{x1} (circulos x<{circulo_x1}): separadores A={seps_a} B={seps_b}")

    def fileiras(pixels: bytes, seps: list[int]) -> list[tuple[int, int, float]]:
        limites = [-1] + seps + [altura]
        resultado = []
        for indice in range(len(limites) - 1):
            linhas = conteudo_em(pixels, largura, limites[indice] + 1, limites[indice + 1] - 1, x0, x1)
            circulo = conteudo_em(pixels, largura, limites[indice] + 1, limites[indice + 1] - 1, circulo_x0, circulo_x1)
            if linhas:
                resultado.append((linhas[0], linhas[-1], (circulo[0] + circulo[-1]) / 2 if circulo else -1))
        return resultado

    rows_a, rows_b = fileiras(pixels_a, seps_a), fileiras(pixels_b, seps_b)
    for indice in range(min(len(rows_a), len(rows_b), 8)):
        a0, a1, ca = rows_a[indice]
        b0, b1, cb = rows_b[indice]
        print(f"fileira{indice + 1}: A topo={a0} base={a1} alt={a1 - a0 + 1} circulo={ca:.1f} | B topo={b0} base={b1} alt={b1 - b0 + 1} circulo={cb:.1f} | delta-topo={a0 - b0:+d} delta-base={a1 - b1:+d} delta-alt={(a1 - a0) - (b1 - b0):+d} delta-circulo={ca - cb:+.1f}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
