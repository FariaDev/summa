import Foundation
import ImageIO

// Estatísticas de luminância por região de um PNG (a captura da janela).
// Uso: swift pixel.swift <png> <nome:x,y,w,h;nome2:x,y,w,h>   (frações 0...1)
// Saída: uma linha JSON por região: {"nome":..., "media":0..255, "desvio":0..255}
// O harness usa isto para provar pintura por fora do processo (página
// branca desenhada, barra clara × escura, grade do applet) sem decodificar
// PNG em Node nem depender de pacote novo.
guard CommandLine.arguments.count > 2 else {
    fputs("uso: swift pixel.swift <png> <nome:x,y,w,h;...>\n", stderr); exit(2)
}
let url = URL(fileURLWithPath: CommandLine.arguments[1])
guard let fonte = CGImageSourceCreateWithURL(url as CFURL, nil),
      let imagem = CGImageSourceCreateImageAtIndex(fonte, 0, nil) else {
    fputs("pixel: nao consegui ler \(CommandLine.arguments[1])\n", stderr); exit(1)
}
let largura = imagem.width, altura = imagem.height
let bytesPorPixel = 4, bytesPorLinha = largura * bytesPorPixel
var pixels = [UInt8](repeating: 0, count: bytesPorLinha * altura)
guard let contexto = CGContext(data: &pixels, width: largura, height: altura, bitsPerComponent: 8,
                               bytesPerRow: bytesPorLinha,
                               space: CGColorSpaceCreateDeviceRGB(),
                               bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else {
    fputs("pixel: sem contexto de desenho\n", stderr); exit(1)
}
contexto.draw(imagem, in: CGRect(x: 0, y: 0, width: largura, height: altura))

func estatisticas(x0: Double, y0: Double, x1: Double, y1: Double) -> (Double, Double) {
    let xa = max(0, min(largura - 1, Int(x0 * Double(largura))))
    let xb = max(xa + 1, min(largura, Int(x1 * Double(largura))))
    let ya = max(0, min(altura - 1, Int(y0 * Double(altura))))
    let yb = max(ya + 1, min(altura, Int(y1 * Double(altura))))
    var soma = 0.0, somaQuad = 0.0, n = 0
    var linha = ya
    while linha < yb {
        var col = xa
        while col < xb {
            let base = linha * bytesPorLinha + col * bytesPorPixel
            let lum = 0.2126 * Double(pixels[base]) + 0.7152 * Double(pixels[base + 1]) + 0.0722 * Double(pixels[base + 2])
            soma += lum; somaQuad += lum * lum; n += 1
            col += 4 // amostra 1 de cada 4 colunas: basta para média/desvio
        }
        linha += 4
    }
    let media = n > 0 ? soma / Double(n) : 0
    let variancia = n > 0 ? max(0, somaQuad / Double(n) - media * media) : 0
    return (media, variancia.squareRoot())
}

for trecho in CommandLine.arguments[2].split(separator: ";") {
    let partes = trecho.split(separator: ":")
    guard partes.count == 2 else { continue }
    let coords = partes[1].split(separator: ",").compactMap { Double($0) }
    guard coords.count == 4 else { continue }
    let (media, desvio) = estatisticas(x0: coords[0], y0: coords[1],
                                       x1: coords[0] + coords[2], y1: coords[1] + coords[3])
    let nome = String(partes[0]).replacingOccurrences(of: "\"", with: "")
    print("{\"nome\":\"\(nome)\",\"media\":\(Int(media.rounded())),\"desvio\":\(Int(desvio.rounded()))}")
}
