#!/usr/bin/env python3
"""Gera o PDF sintético da fase 0, só com a biblioteca padrão.

Uso: python3 -I gerar_pdf.py SAIDA.pdf [PAGINAS]

Formato (determinístico, mesmo arquivo a cada execução):
- PAGINAS páginas A4 (padrão 1000), texto em Helvetica e uma figura vetorial por página.
- Numeração impressa (/PageLabels): as 10 primeiras são i–x; da 11ª em diante, 1, 2, 3…
  Assim a página impressa 700 é a física 710, como num livro com prefácio.
- O termo de busca "quaterniao" aparece só nas páginas impressas 3, 350 e 700.
"""
import sys
import zlib

PREFACIO = 10
TERMO = "quaterniao"
PAGINAS_COM_TERMO = {3, 350, 700}
FRASES = [
    "Seja f uma funcao continua no intervalo fechado [a, b].",
    "O teorema garante a existencia de um ponto c tal que f(c) = 0.",
    "Considere a serie de potencias centrada na origem.",
    "A matriz A e diagonalizavel se possui n autovetores independentes.",
    "Pela regra da cadeia, a derivada da composta e o produto das derivadas.",
    "O fluxo do campo atraves da superficie fechada e igual ao divergente integrado.",
    "Uma sequencia limitada e monotona converge.",
    "O determinante muda de sinal ao trocar duas linhas.",
]


def romano(n: int) -> str:
    tabela = [(10, "x"), (9, "ix"), (5, "v"), (4, "iv"), (1, "i")]
    saida = ""
    for valor, simbolo in tabela:
        while n >= valor:
            saida += simbolo
            n -= valor
    return saida


def rotulo(fisica: int) -> str:
    return romano(fisica) if fisica <= PREFACIO else str(fisica - PREFACIO)


def escapar(texto: str) -> str:
    return texto.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def conteudo_da_pagina(fisica: int) -> bytes:
    impressa = fisica - PREFACIO
    linhas = [f"Capitulo {1 + fisica // 50}  -  pagina impressa {rotulo(fisica)}"]
    for i in range(38):
        linhas.append(FRASES[(fisica * 7 + i) % len(FRASES)])
    if impressa in PAGINAS_COM_TERMO:
        linhas[20] = f"Aqui aparece o {TERMO} de Hamilton, termo de busca da fase 0."
    ops = ["BT", "/F1 16 Tf", "56 790 Td", f"({escapar(linhas[0])}) Tj", "/F1 11 Tf", "0 -28 Td"]
    for linha in linhas[1:]:
        ops += [f"({escapar(linha)}) Tj", "0 -16 Td"]
    ops += ["ET"]
    # Figura vetorial simples: o renderizador tem trabalho além de texto.
    ops += ["0.2 0.4 0.8 RG 1.5 w", f"300 {60 + fisica % 40} 120 80 re S", "56 50 m 540 50 l S"]
    ops += ["BT /F1 10 Tf 290 30 Td", f"({rotulo(fisica)}) Tj", "ET"]
    return "\n".join(ops).encode("latin-1")


def gerar(paginas: int) -> bytes:
    objetos: list[bytes] = []

    def novo(corpo: bytes) -> int:
        objetos.append(corpo)
        return len(objetos)

    catalogo = novo(b"")
    arvore = novo(b"")
    fonte = novo(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>")
    filhos = []
    for fisica in range(1, paginas + 1):
        dados = zlib.compress(conteudo_da_pagina(fisica))
        fluxo = novo(b"<< /Length %d /Filter /FlateDecode >>\nstream\n" % len(dados) + dados + b"\nendstream")
        filhos.append(novo(
            b"<< /Type /Page /Parent %d 0 R /MediaBox [0 0 595 842] "
            b"/Resources << /Font << /F1 %d 0 R >> >> /Contents %d 0 R >>" % (arvore, fonte, fluxo)
        ))
    kids = b" ".join(b"%d 0 R" % f for f in filhos)
    objetos[arvore - 1] = b"<< /Type /Pages /Kids [%s] /Count %d >>" % (kids, paginas)
    labels = b"<< /Nums [0 << /S /r >> %d << /S /D /St 1 >>] >>" % PREFACIO
    objetos[catalogo - 1] = b"<< /Type /Catalog /Pages %d 0 R /PageLabels %s >>" % (arvore, labels)

    saida = bytearray(b"%PDF-1.7\n%\xe2\xe3\xcf\xd3\n")
    offsets = []
    for numero, corpo in enumerate(objetos, start=1):
        offsets.append(len(saida))
        saida += b"%d 0 obj\n" % numero + corpo + b"\nendobj\n"
    xref = len(saida)
    saida += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objetos) + 1)
    saida += b"".join(b"%010d 00000 n \n" % o for o in offsets)
    saida += b"trailer\n<< /Size %d /Root %d 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objetos) + 1, catalogo, xref)
    return bytes(saida)


def main() -> None:
    if len(sys.argv) not in (2, 3):
        sys.exit(f"uso: gerar_pdf.py SAIDA.pdf [PAGINAS]; recebi {sys.argv[1:]}")
    paginas = int(sys.argv[2]) if len(sys.argv) == 3 else 1000
    if paginas <= PREFACIO + max(PAGINAS_COM_TERMO):
        sys.exit(f"PAGINAS precisa passar de {PREFACIO + max(PAGINAS_COM_TERMO)}; recebi {paginas}")
    with open(sys.argv[1], "wb") as arquivo:
        arquivo.write(gerar(paginas))


if __name__ == "__main__":
    main()
