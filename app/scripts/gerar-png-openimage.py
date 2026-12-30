#!/usr/bin/env python3
"""PNG sintético do par visual openImage (B.11): gradiente azul->rosa com
texto bitmap legível, gerado só com a stdlib (sem PIL). Determinístico:
mesmos bytes para os dois lados do par, nos dois temas.

Uso: python3 gerar-png-openimage.py <destino.png> [largura altura]
"""
import struct
import sys
import zlib

# Fonte bitmap 5x7 (linhas de 5 bits) para A-Z, 0-9 e pontuação usada.
FONTE = {
    'A': ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
    'B': ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
    'C': ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
    'D': ['11100', '10010', '10001', '10001', '10001', '10010', '11100'],
    'E': ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
    'F': ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
    'G': ['01110', '10001', '10000', '10111', '10001', '10001', '01111'],
    'H': ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
    'I': ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
    'J': ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
    'K': ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
    'L': ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
    'M': ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
    'N': ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
    'O': ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
    'P': ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
    'Q': ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
    'R': ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
    'S': ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
    'T': ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
    'U': ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
    'V': ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
    'W': ['10001', '10001', '10001', '10101', '10101', '10101', '01010'],
    'X': ['10001', '01010', '00100', '00100', '00100', '01010', '10001'],
    'Y': ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
    'Z': ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
    '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
    '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
    '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
    '3': ['11111', '00010', '00100', '00010', '00001', '10001', '01110'],
    '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
    '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
    '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
    '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
    '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
    '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
    ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
    '-': ['00000', '00000', '00000', '01110', '00000', '00000', '00000'],
    '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
    '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
}


def desenhar_texto(px, largura, altura, texto, escala, y, cor):
    """Desenha texto centrado na linha y com a fonte bitmap escalada."""
    espaco = escala * 2  # vão entre glifos
    total = len(texto) * (5 * escala) + max(0, len(texto) - 1) * espaco
    x0 = (largura - total) // 2
    for i, ch in enumerate(texto):
        glifo = FONTE.get(ch.upper())
        if glifo is None:
            raise ValueError(f"glifo ausente para {ch!r} em {texto!r}")
        gx = x0 + i * (5 * escala + espaco)
        for dy, linha in enumerate(glifo):
            for dx, bit in enumerate(linha):
                if bit != '1':
                    continue
                for sy in range(escala):
                    for sx in range(escala):
                        x = gx + dx * escala + sx
                        yy = y + dy * escala + sy
                        if 0 <= x < largura and 0 <= yy < altura:
                            px[yy * largura + x] = cor


def gerar(destino, largura=1100, altura=700):
    """Gradiente horizontal azul->rosa + 3 linhas de texto branco."""
    # esquerda (37, 82, 212) ~ direita (219, 78, 181): par do gradiente
    # das capturas b11-imagem, agora com texto para a foto provar origem.
    px = []
    for _y in range(altura):
        for x in range(largura):
            t = x / max(1, largura - 1)
            px.append((round(37 + (219 - 37) * t),
                       round(82 + (78 - 82) * t),
                       round(212 + (181 - 212) * t)))
    branco = (255, 255, 255)
    desenhar_texto(px, largura, altura, 'OPENIMAGE PAR', 9, 200, branco)
    desenhar_texto(px, largura, altura, 'SINTETICO B11', 6, 320, branco)
    desenhar_texto(px, largura, altura, 'SUMMA-NATIVO-OPENIMAGE', 3, 430, branco)
    desenhar_texto(px, largura, altura, 'PNG GERADO POR SCRIPT', 3, 470, branco)
    # Faixas de prova visual: preto no topo, branco no rodapé.
    for y in range(altura):
        if y < 28 or y >= altura - 28:
            cor = (0, 0, 0) if y < 28 else branco
            base = y * largura
            for x in range(largura):
                px[base + x] = cor

    def chunk(tipo, dados):
        return (struct.pack('>I', len(dados)) + tipo + dados
                + struct.pack('>I', zlib.crc32(tipo + dados) & 0xffffffff))

    bruto = bytearray()
    for y in range(altura):
        bruto.append(0)  # filtro nenhum por linha
        for x in range(largura):
            bruto.extend(px[y * largura + x])
    png = (b'\x89PNG\r\n\x1a\n'
           + chunk(b'IHDR', struct.pack('>IIBBBBB', largura, altura, 8, 2, 0, 0, 0))
           + chunk(b'IDAT', zlib.compress(bytes(bruto), 9))
           + chunk(b'IEND', b''))
    with open(destino, 'wb') as f:
        f.write(png)
    return len(png)


def principal(argv):
    if len(argv) < 1 or len(argv) > 3:
        print('uso: gerar-png-openimage.py <destino.png> [largura altura]', file=sys.stderr)
        return 2
    largura = int(argv[1]) if len(argv) > 1 else 1100
    altura = int(argv[2]) if len(argv) > 2 else 700
    if largura < 800 or altura < 500:
        print(f'largura={largura} altura={altura}; esperado >= 800x500', file=sys.stderr)
        return 2
    n = gerar(argv[0], largura, altura)
    print(f'{argv[0]}: {largura}x{altura} {n} bytes')
    return 0


if __name__ == '__main__':
    sys.exit(principal(sys.argv[1:]))
