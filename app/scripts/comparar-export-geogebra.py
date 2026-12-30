#!/usr/bin/env python3
"""Diff pixel a pixel de dois exports PNG do GeoGebra (mesmo método das
evidências da fatia janela): RGB achatado sobre branco via ImageMagick,
delta = maior diferença absoluta entre canais. Conta pixels diferentes
(delta>0), bandas de delta e terços por coluna; overlay opcional com a
primeira imagem esmaecida, vermelho onde delta>32 e magenta onde 1..32.
Uso: comparar-export-geogebra.py A.png B.png [--overlay saida.png]"""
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
    esperado = largura * altura * 3
    if len(bruto) != esperado:
        raise SystemExit(f"{caminho}: rgb cru tem {len(bruto)} bytes, esperado {esperado}")
    return largura, altura, bruto


def main() -> int:
    argv = sys.argv[1:]
    overlay = None
    if "--overlay" in argv:
        posicao = argv.index("--overlay")
        overlay = argv[posicao + 1]
        argv = argv[:posicao] + argv[posicao + 2:]
    args = argv
    if len(args) != 2:
        raise SystemExit("uso: comparar-export-geogebra.py A.png B.png [--overlay saida.png]")
    caminho_a, caminho_b = args
    larg_a, alt_a, pixels_a = rgb_achatado(caminho_a)
    larg_b, alt_b, pixels_b = rgb_achatado(caminho_b)
    if (larg_a, alt_a) != (larg_b, alt_b):
        raise SystemExit(f"tamanhos diferentes: {caminho_a} {larg_a}x{alt_a} x {caminho_b} {larg_b}x{alt_b}")
    largura, altura = larg_a, alt_a
    total = largura * altura
    diferentes = 0
    bandas = [0, 0, 0, 0]  # 1-8, 9-32, 33-128, 129-255
    tercos = [0, 0, 0]
    painel = 0  # x < 440, a região do painel Álgebra das evidências
    sobreposicao = bytearray(total * 3) if overlay else None
    for i in range(total):
        base = i * 3
        delta = max(
            abs(pixels_a[base] - pixels_b[base]),
            abs(pixels_a[base + 1] - pixels_b[base + 1]),
            abs(pixels_a[base + 2] - pixels_b[base + 2]),
        )
        if sobreposicao is not None:
            if delta > 32:
                sobreposicao[base:base + 3] = b"\xff\x00\x00"
            elif delta > 0:
                sobreposicao[base:base + 3] = b"\xff\x00\xff"
            else:
                sobreposicao[base] = pixels_a[base] // 2 + 127
                sobreposicao[base + 1] = pixels_a[base + 1] // 2 + 127
                sobreposicao[base + 2] = pixels_a[base + 2] // 2 + 127
        if delta == 0:
            continue
        diferentes += 1
        if delta <= 8:
            bandas[0] += 1
        elif delta <= 32:
            bandas[1] += 1
        elif delta <= 128:
            bandas[2] += 1
        else:
            bandas[3] += 1
        x = i % largura
        tercos[min(2, (x * 3) // largura)] += 1
        if x < 440:
            painel += 1
    print(f"A={caminho_a} B={caminho_b} {largura}x{altura} total={total}")
    print(f"diferentes={diferentes} ({diferentes * 100 / total:.3f}%) identicos={total - diferentes} ({(total - diferentes) * 100 / total:.3f}%)")
    print(f"bandas 1-8={bandas[0]} 9-32={bandas[1]} 33-128={bandas[2]} 129-255={bandas[3]} fortes>32={bandas[2] + bandas[3]} tol8>8={bandas[1] + bandas[2] + bandas[3]}")
    for indice, nome in enumerate(("esquerdo", "meio", "direito")):
        colunas = sum(1 for x in range(largura) if min(2, (x * 3) // largura) == indice)
        print(f"terco-{nome}={tercos[indice]} ({tercos[indice] * 100 / (colunas * altura):.3f}% da regiao)")
    print(f"painel-x<440={painel} ({painel * 100 / (440 * altura):.3f}% da regiao) resto={diferentes - painel}")
    if overlay:
        processo = subprocess.run(
            ["magick", "-size", f"{largura}x{altura}", "-depth", "8", "rgb:-", overlay],
            input=bytes(sobreposicao), capture_output=True, check=True,
        )
        print(f"overlay={overlay} bytes={len(sobreposicao)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
