import ApplicationServices
import Foundation

// Escreve num campo AX pelo título e/opcionalmente pressiona um botão AX
// pelo título (provas no WKWebView, onde o teclado sintético nem sempre
// chega ao campo). Uso:
//   swift ax-definir-valor.swift <pid> <tituloDoCampo> <valor> [tituloDoBotao]
// Sai 0 com "ok campo=... botao=..." e ≠0 com o erro nomeado se o elemento
// não for achado ou a escrita/pressão falhar.
guard CommandLine.arguments.count > 3, let pid = Int32(CommandLine.arguments[1]) else {
    fputs("uso: swift ax-definir-valor.swift <pid> <tituloDoCampo> <valor> [tituloDoBotao]\n", stderr)
    exit(2)
}
let tituloCampo = CommandLine.arguments[2]
let valor = CommandLine.arguments[3]
let tituloBotao = CommandLine.arguments.count > 4 ? CommandLine.arguments[4] : ""

func atributo(_ el: AXUIElement, _ nome: String) -> String {
    var v: CFTypeRef?
    guard AXUIElementCopyAttributeValue(el, nome as CFString, &v) == .success, let valor = v else { return "" }
    if let s = valor as? String { return s }
    if let n = valor as? NSNumber { return n.stringValue }
    return ""
}

func filhos(_ el: AXUIElement) -> [AXUIElement] {
    var v: CFTypeRef?
    guard AXUIElementCopyAttributeValue(el, kAXChildrenAttribute as CFString, &v) == .success,
          let lista = v as? [AXUIElement] else { return [] }
    return lista
}

func buscarTodos(titulo: String) -> [AXUIElement] {
    let app = AXUIElementCreateApplication(pid)
    /* O WKWebView só monta a subárvore web depois do toque de foco
       (mesma sonda do ax-arvore.swift, fatia 16). */
    var tocado: CFTypeRef?
    _ = AXUIElementCopyAttributeValue(app, kAXFocusedUIElementAttribute as CFString, &tocado)
    var fila: [AXUIElement] = []
    for janela in filhos(app) {
        _ = AXUIElementCopyAttributeValue(janela, kAXFocusedUIElementAttribute as CFString, &tocado)
        Thread.sleep(forTimeInterval: 0.3)
        fila.append(contentsOf: filhos(janela))
    }
    var achados: [AXUIElement] = []
    var visitados = 0
    while !fila.isEmpty && visitados < 4000 {
        let el = fila.removeFirst()
        visitados += 1
        if atributo(el, kAXTitleAttribute as String) == titulo
            || atributo(el, kAXDescriptionAttribute as String) == titulo {
            achados.append(el)
        }
        fila.append(contentsOf: filhos(el))
    }
    return achados
}

func larguraDe(_ el: AXUIElement) -> Double {
    var ref: CFTypeRef?
    guard AXUIElementCopyAttributeValue(el, kAXSizeAttribute as CFString, &ref) == .success,
          let bruto = ref else { return -1 }
    let valorTamanho = unsafeBitCast(bruto, to: AXValue.self)
    guard AXValueGetType(valorTamanho) == .cgSize else { return -1 }
    var tamanho = CGSize.zero
    AXValueGetValue(valorTamanho, .cgSize, &tamanho)
    return tamanho.width
}

let campos = buscarTodos(titulo: tituloCampo)
guard !campos.isEmpty else {
    fputs("ax-definir-valor: campo '\(tituloCampo)' não achado na árvore AX\n", stderr)
    exit(1)
}
var relatorios: [String] = []
var escritos = 0
for campo in campos {
    let largura = larguraDe(campo)
    let erroFoco = AXUIElementSetAttributeValue(campo, kAXFocusedAttribute as CFString, kCFBooleanTrue)
    let erroValor = AXUIElementSetAttributeValue(campo, kAXValueAttribute as CFString, valor as CFTypeRef)
    let lido = atributo(campo, kAXValueAttribute as String)
    relatorios.append("largura=\(Int(largura)) foco=\(erroFoco.rawValue) erro=\(erroValor.rawValue) lido=\(lido.isEmpty ? "(vazio)" : lido)")
    if erroValor == .success && largura > 10 { escritos += 1 }
}
guard escritos > 0 else {
    fputs("ax-definir-valor: nenhum campo visível aceitou o valor: \(relatorios.joined(separator: "; "))\n", stderr)
    exit(3)
}
var botaoFeito = ""
if !tituloBotao.isEmpty {
    let botoes = buscarTodos(titulo: tituloBotao)
    guard let botao = botoes.first(where: { larguraDe($0) > 0 }) ?? botoes.first else {
        fputs("ax-definir-valor: botão '\(tituloBotao)' não achado na árvore AX\n", stderr)
        exit(1)
    }
    let erro = AXUIElementPerformAction(botao, kAXPressAction as CFString)
    if erro != .success {
        fputs("ax-definir-valor: pressionar o botão falhou (AXError \(erro.rawValue))\n", stderr)
        exit(1)
    }
    botaoFeito = " botao=pressionado(total=\(botoes.count))"
}
print("ok campos=\(campos.count) escritos=\(escritos)\(botaoFeito) [\(relatorios.joined(separator: "; ")))]")
