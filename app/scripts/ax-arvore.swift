import ApplicationServices
import Foundation

// Árvore AX da janela de um pid (auditoria B.11 fatia 16): imprime, por
// linha, papel, título, descrição e ajuda de cada elemento até um teto
// de nós, para comparar o que o VoiceOver lê no WKWebView x Chromium
// sem executar um leitor de tela. Exige que o processo tenha
// acessibilidade (TCC); sem ela, sai com código 3 e o erro da API.
// Uso: swift ax-arvore.swift <pid> [maxNos]
guard CommandLine.arguments.count > 2, let pid = Int32(CommandLine.arguments[1]) else {
    fputs("uso: ax-arvore.swift <pid> [maxNos]\n", stderr)
    exit(2)
}
let maxNos = CommandLine.arguments.count > 2 ? (Int(CommandLine.arguments[2]) ?? 400) : 400
var restantes = maxNos

/// O valor string/numérico de um atributo AX, truncado ("" em erro).
func texto(_ el: AXUIElement, _ attr: String) -> String {
    var valor: CFTypeRef?
    guard AXUIElementCopyAttributeValue(el, attr as CFString, &valor) == .success, let v = valor else { return "" }
    if let s = v as? String {
        return String(s.replacingOccurrences(of: "\n", with: " ").prefix(90))
    }
    if let n = v as? NSNumber { return n.stringValue }
    return ""
}

/// Os filhos AX do elemento ([] em erro).
func filhos(_ el: AXUIElement) -> [AXUIElement] {
    var valor: CFTypeRef?
    guard AXUIElementCopyAttributeValue(el, kAXChildrenAttribute as CFString, &valor) == .success,
          let lista = valor as? [AXUIElement] else { return [] }
    return lista
}

func vazar(_ el: AXUIElement, _ prof: Int) {
    guard restantes > 0 else { return }
    restantes -= 1
    let papel = texto(el, kAXRoleAttribute)
    print("\(String(repeating: "  ", count: prof))\(papel) titulo=\(texto(el, kAXTitleAttribute)) desc=\(texto(el, kAXDescriptionAttribute)) ajuda=\(texto(el, kAXHelpAttribute))")
    for filho in filhos(el) {
        vazar(filho, prof + 1)
        guard restantes > 0 else { return }
    }
}

/* O WKWebView só monta a subárvore web depois que um cliente AX lhe
   pede o elemento focado; sem este toque a árvore para na casca da
   janela (medido na fatia 16: Chromium expõe direto, WKWebView não). */
func tocarFoco(_ el: AXUIElement) {
    var valor: CFTypeRef?
    _ = AXUIElementCopyAttributeValue(el, kAXFocusedUIElementAttribute as CFString, &valor)
}

let app = AXUIElementCreateApplication(pid)
tocarFoco(app)
var sonda: CFTypeRef?
let erroSonda = AXUIElementCopyAttributeValue(app, kAXWindowsAttribute as CFString, &sonda)
if erroSonda != .success {
    fputs("AX indisponivel erro=\(erroSonda.rawValue) (esperado processo com acessibilidade concedida)\n", stderr)
    exit(3)
}
let janelas = filhos(app)
print("JANELAS=\(janelas.count)")
for (indice, janela) in janelas.enumerated() {
    print("JANELA \(indice) papel=\(texto(janela, kAXRoleAttribute)) titulo=\(texto(janela, kAXTitleAttribute))")
    tocarFoco(janela)
    Thread.sleep(forTimeInterval: 0.3)
    vazar(janela, 0)
    guard restantes > 0 else { break }
}
print("NOS=\(maxNos - restantes)")
