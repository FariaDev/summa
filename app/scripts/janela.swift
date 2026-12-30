import CoreGraphics
import Foundation

// Maior janela na tela do pid dado: "<numero> <x>,<y>,<largura>,<altura>".
// O AppleScript para o System Events está bloqueado por TCC nesta sessão;
// o CoreGraphics lista as janelas sem ele. Uso: swift janela.swift <pid>
guard CommandLine.arguments.count > 1, let pid = Int32(CommandLine.arguments[1]) else {
    fputs("uso: janela.swift <pid>\n", stderr)
    exit(2)
}
guard let lista = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] else {
    exit(1)
}
var melhor: (numero: Int32, texto: String, area: Double)?
for janela in lista {
    guard (janela[kCGWindowOwnerPID as String] as? Int32) == pid else { continue }
    guard let numero = janela[kCGWindowNumber as String] as? Int32 else { continue }
    let limites = janela[kCGWindowBounds as String] as? [String: Any] ?? [:]
    let x = limites["X"] as? Double ?? 0
    let y = limites["Y"] as? Double ?? 0
    let largura = limites["Width"] as? Double ?? 0
    let altura = limites["Height"] as? Double ?? 0
    let area = largura * altura
    if melhor == nil || area > melhor!.area {
        melhor = (numero, "\(numero) \(Int(x)),\(Int(y)),\(Int(largura)),\(Int(altura))", area)
    }
}
if let melhor {
    print(melhor.texto)
}
