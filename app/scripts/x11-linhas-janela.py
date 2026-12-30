#!/usr/bin/env python3
"""Captura as linhas visíveis de uma janela X11 e devolve hashes por linha.

Usado pela prova ao vivo do menu Alt no CI Linux (Xvfb): lê a imagem da
janela via XGetImage (libX11, presente porque o app GTK linka nela) e
devolve, em JSON, dimensões e o hash de cada linha mais se a linha é
uniforme (todas as cores iguais), para medir o deslocamento do conteúdo
quando a barra do menu aparece/esconde sem depender de janela filha do
WebKitGTK.

Uso: python3 scripts/x11-linhas-janela.py <window-id> <width> <height>
"""
import ctypes
import hashlib
import json
import os
import sys


class XImage(ctypes.Structure):
    _fields_ = [
        ("width", ctypes.c_int),
        ("height", ctypes.c_int),
        ("xoffset", ctypes.c_int),
        ("format", ctypes.c_int),
        ("data", ctypes.c_void_p),
        ("byte_order", ctypes.c_int),
        ("bitmap_unit", ctypes.c_int),
        ("bitmap_bit_order", ctypes.c_int),
        ("bitmap_pad", ctypes.c_int),
        ("depth", ctypes.c_int),
        ("bytes_per_line", ctypes.c_int),
        ("bits_per_pixel", ctypes.c_int),
        ("red_mask", ctypes.c_ulong),
        ("green_mask", ctypes.c_ulong),
        ("blue_mask", ctypes.c_ulong),
    ]


def falhar(mensagem):
    sys.stderr.write("x11-linhas-janela: %s\n" % mensagem)
    sys.exit(1)


def main():
    modo_raiz = len(sys.argv) == 2 and sys.argv[1] == "root"
    if not modo_raiz and len(sys.argv) != 4:
        falhar("uso: x11-linhas-janela.py <window-id> <width> <height> | x11-linhas-janela.py root; recebido %r" % (sys.argv[1:],))

    lib = ctypes.CDLL("libX11.so.6")
    lib.XOpenDisplay.argtypes = [ctypes.c_char_p]
    lib.XOpenDisplay.restype = ctypes.c_void_p
    lib.XDefaultRootWindow.argtypes = [ctypes.c_void_p]
    lib.XDefaultRootWindow.restype = ctypes.c_ulong
    lib.XDefaultScreen.argtypes = [ctypes.c_void_p]
    lib.XDefaultScreen.restype = ctypes.c_int
    lib.XDisplayWidth.argtypes = [ctypes.c_void_p, ctypes.c_int]
    lib.XDisplayWidth.restype = ctypes.c_int
    lib.XDisplayHeight.argtypes = [ctypes.c_void_p, ctypes.c_int]
    lib.XDisplayHeight.restype = ctypes.c_int
    lib.XGetImage.argtypes = [
        ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int, ctypes.c_int,
        ctypes.c_uint, ctypes.c_uint, ctypes.c_ulong, ctypes.c_int,
    ]
    lib.XGetImage.restype = ctypes.c_void_p
    lib.XFree.argtypes = [ctypes.c_void_p]
    lib.XSetErrorHandler.argtypes = [ctypes.c_void_p]
    lib.XSetErrorHandler.restype = ctypes.c_void_p

    # Handler de erro que não mata o processo (Xlib chama exit por padrão);
    # mantido em variável para o ponteiro continuar válido durante a chamada.
    ignorar_erro_x = ctypes.CFUNCTYPE(ctypes.c_int, ctypes.c_void_p, ctypes.c_void_p)(lambda _d, _e: 0)

    display = lib.XOpenDisplay(None)
    if not display:
        falhar("XOpenDisplay(None) nulo (DISPLAY=%r); esperado display X11 do Xvfb" % os.environ.get("DISPLAY"))
    lib.XSetErrorHandler(ctypes.cast(ignorar_erro_x, ctypes.c_void_p))

    if modo_raiz:
        janela = lib.XDefaultRootWindow(display)
        tela = lib.XDefaultScreen(display)
        largura = lib.XDisplayWidth(display, tela)
        altura = lib.XDisplayHeight(display, tela)
    else:
        try:
            janela = int(sys.argv[1], 0)
            largura = int(sys.argv[2], 10)
            altura = int(sys.argv[3], 10)
        except ValueError as erro:
            falhar("argumentos inválidos: %s" % erro)
    if largura <= 0 or altura <= 0:
        falhar("tamanho inválido: %dx%d; esperado positivo" % (largura, altura))

    imagem_ptr = lib.XGetImage(display, janela, 0, 0, largura, altura, ctypes.c_ulong(-1), 2)
    if not imagem_ptr:
        falhar("XGetImage(0x%x, %dx%d) nulo; esperado janela viewable" % (janela, largura, altura))
    imagem = ctypes.cast(imagem_ptr, ctypes.POINTER(XImage)).contents
    largura_img = imagem.width
    altura_img = imagem.height
    bits_por_pixel = imagem.bits_per_pixel
    bpl = imagem.bytes_per_line
    if bpl < largura_img * 4 or bits_por_pixel not in (24, 32):
        lib.XFree(imagem_ptr)
        falhar("XImage inesperado: %dx%d bpp=%d bytes_per_line=%d" % (
            largura_img, altura_img, bits_por_pixel, bpl))
    total = bpl * altura_img
    bruto = ctypes.string_at(imagem.data, total)
    linhas = []
    for y in range(altura_img):
        linha = bruto[y * bpl:(y + 1) * bpl]
        pixel = linha[0:4]
        uniforme = linha == pixel * (bpl // 4)
        linhas.append({
            "h": hashlib.blake2b(linha, digest_size=8).hexdigest(),
            "u": uniforme,
        })
    lib.XFree(imagem_ptr)
    # Prévia ASCII (64x32, brilho mínimo da célula: texto escuro aparece como
    # '@' e o fundo claro como espaço) só para diagnóstico no log do CI.
    previa = []
    colunas = min(64, largura_img)
    linhas_prev = min(32, altura_img)
    if colunas > 0 and linhas_prev > 0:
        simb = " .:-=+*#%@"
        for gy in range(linhas_prev):
            y0 = int(gy * altura_img / linhas_prev)
            y1 = max(y0 + 1, int((gy + 1) * altura_img / linhas_prev))
            letras = []
            for gx in range(colunas):
                x0 = int(gx * largura_img / colunas)
                x1 = max(x0 + 1, int((gx + 1) * largura_img / colunas))
                min_lum = 255
                for yy in range(y0, y1, max(1, (y1 - y0) // 4)):
                    linha = bruto[yy * bpl:(yy + 1) * bpl]
                    for xx in (x0, (x0 + x1) // 2, x1 - 1):
                        off = xx * 4
                        b, g, r = linha[off], linha[off + 1], linha[off + 2]
                        lum = (r * 299 + g * 587 + b * 114) // 1000
                        if lum < min_lum:
                            min_lum = lum
                letras.append(simb[9 - min(9, min_lum * 10 // 256)])
            previa.append("".join(letras))
    print(json.dumps({
        "largura": largura_img,
        "altura": altura_img,
        "bitsPorPixel": bits_por_pixel,
        "bytesPorLinha": bpl,
        "linhas": linhas,
        "previa": previa,
    }))


if __name__ == "__main__":
    main()
