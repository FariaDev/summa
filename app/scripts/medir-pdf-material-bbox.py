#!/usr/bin/env python3
# Extrator de bbox para o medidor do PDF do material quando o
# pdftotext do poppler não está disponível (no Windows o pacote do
# Chocolatey instala o pdftotext do Xpdf, sem -bbox-layout). Lê o PDF
# com pdfminer.six e imprime JSON na forma que o medidor consome:
# {paginas: [{largura, altura, palavras: [{texto, xMin, yMin, xMax, yMax}]}]}
# Coordenadas em pt, origem no topo (o pdfminer usa a base; converte).
# Uso: python3 medir-pdf-material-bbox.py <pdf>
import json
import sys

from pdfminer.high_level import extract_pages
from pdfminer.layout import LTChar, LTTextLine


def palavras_da_linha(linha):
    # Agrupa os caracteres por espaço (LTAnno com texto ' ' separa).
    palavras = []
    atual = []

    def fechar():
        if atual:
            palavras.append({
                "texto": "".join(c.get_text() for c in atual),
                "xMin": min(c.x0 for c in atual),
                "yMinLine": min(c.y0 for c in atual),
                "xMax": max(c.x1 for c in atual),
                "yMaxLine": max(c.y1 for c in atual),
            })
            atual.clear()

    for elemento in linha:
        if isinstance(elemento, LTChar):
            if elemento.get_text() == " ":
                fechar()
            else:
                atual.append(elemento)
        else:
            fechar()
    fechar()
    return palavras


def main():
    if len(sys.argv) != 2:
        print("medir-pdf-material-bbox: recebido argv inesperado; "
              "esperado o caminho do PDF (1 argumento).", file=sys.stderr)
        return 2
    paginas = []
    for pagina in extract_pages(sys.argv[1]):
        largura = float(pagina.width)
        altura = float(pagina.height)
        palavras = []
        for elemento in pagina:
            # As linhas vivem dentro de LTTextBoxHorizontal: desce a árvore.
            pilha = [elemento]
            linhas = []
            while pilha:
                atual = pilha.pop()
                if isinstance(atual, LTTextLine):
                    linhas.append(atual)
                elif hasattr(atual, "__iter__"):
                    pilha.extend(atual)
            for linha in linhas:
                for palavra in palavras_da_linha(linha):
                    palavras.append({
                        "texto": palavra["texto"],
                        "xMin": palavra["xMin"],
                        "yMin": altura - palavra["yMaxLine"],
                        "xMax": palavra["xMax"],
                        "yMax": altura - palavra["yMinLine"],
                    })
        paginas.append({"largura": largura, "altura": altura, "palavras": palavras})
    print(json.dumps({"paginas": paginas}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
