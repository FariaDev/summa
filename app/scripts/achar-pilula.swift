import AppKit
import Foundation

// Acha a pílula escura da linha destacada da folha "Ir para a pasta"
// (NSOpenPanel) numa foto da tela e imprime o centro em pontos de
// tela ("<x> <y>"). Os bounds da janela da folha incluem área
// invisível e variam com a animação (B.11 fatia 7, corridas 2-5), então
// a mira vem dos pixels: a pílula é a única faixa horizontal longa e
// sólida de cinza escuro na região dada. Uso:
//   swift achar-pilula.swift <foto.png> <minX> <minY> <maxX> <maxY> <escalaPxPorPt>
guard CommandLine.arguments.count == 7,
      let caminho = Optional(CommandLine.arguments[1]),
      let minX = Double(CommandLine.arguments[2]),
      let minY = Double(CommandLine.arguments[3]),
      let maxX = Double(CommandLine.arguments[4]),
      let maxY = Double(CommandLine.arguments[5]),
      let escala = Double(CommandLine.arguments[6]), escala > 0,
      let imagem = NSImage(contentsOfFile: caminho),
      let cg = imagem.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
    fputs("uso: achar-pilula.swift <foto.png> <minX> <minY> <maxX> <maxY> <escala>\n", stderr)
    exit(2)
}
let larguraPx = cg.width
let alturaPx = cg.height
guard let dados = cg.dataProvider?.data, let ponteiro = CFDataGetBytePtr(dados) else { exit(1) }
let bytesPorPixel = cg.bitsPerPixel / 8
func ehPilula(_ x: Int, _ y: Int) -> Bool {
    let indice = (y * larguraPx + x) * bytesPorPixel
    guard indice + 2 < CFDataGetLength(dados) else { return false }
    let r = Int(ponteiro[indice]), g = Int(ponteiro[indice + 1]), b = Int(ponteiro[indice + 2])
    // Pílula medida em rgb(117,117,117); fundo 35/39 e tons >=119 têm
    // corridas curtas (<200 px), então o teto 140 dá folga sem falso positivo.
    return r > 40 && r < 140 && abs(r - g) < 18 && abs(g - b) < 18 && abs(r - b) < 18
}
// Melhor corrida horizontal sólida por linha; a pílula tem >=10 linhas
// seguidas com corrida longa na mesma faixa de x.
var melhor: (y0: Int, y1: Int, x0: Int, x1: Int, soma: Int)?
var linhaAtual: (y0: Int, ultimaY: Int, x0: Int, x1: Int, soma: Int)?
let pxMinX = max(0, Int(minX * escala)), pxMaxX = min(larguraPx - 1, Int(maxX * escala))
let pxMinY = max(0, Int(minY * escala)), pxMaxY = min(alturaPx - 1, Int(maxY * escala))
for y in pxMinY...pxMaxY {
    var corrida = 0, inicioCorrida = 0, melhorCorrida = 0, melhorInicio = 0
    for x in pxMinX...pxMaxX {
        if ehPilula(x, y) {
            if corrida == 0 { inicioCorrida = x }
            corrida += 1
            if corrida > melhorCorrida { melhorCorrida = corrida; melhorInicio = inicioCorrida }
        } else { corrida = 0 }
    }
    if melhorCorrida >= 200 {
        if var atual = linhaAtual, abs(atual.x0 - melhorInicio) < 30, y - atual.ultimaY <= 2 {
            atual.ultimaY = y; atual.x1 = melhorInicio + melhorCorrida; atual.soma += melhorCorrida
            linhaAtual = atual
        } else {
            if let atual = linhaAtual, atual.ultimaY - atual.y0 >= 10, melhor == nil || atual.soma > melhor!.soma {
                melhor = (atual.y0, atual.ultimaY, atual.x0, atual.x1, atual.soma)
            }
            linhaAtual = (y, y, melhorInicio, melhorInicio + melhorCorrida, melhorCorrida)
        }
    }
}
if let atual = linhaAtual, atual.ultimaY - atual.y0 >= 10, melhor == nil || atual.soma > melhor!.soma {
    melhor = (atual.y0, atual.ultimaY, atual.x0, atual.x1, atual.soma)
}
guard let pilula = melhor else { exit(1) }
let centroX = Double(pilula.x0 + pilula.x1) / 2 / escala
let centroY = Double(pilula.y0 + pilula.y1) / 2 / escala
print("\(Int(centroX)) \(Int(centroY))")
