import AppKit
import ApplicationServices
import CoreGraphics
import Foundation

// Sonda AX do macOS para a fatia acessibilidade-mac: lê a árvore de
// acessibilidade real (AXUIElement) sem depender de ouvir o VoiceOver.
// Imprime uma linha JSON por nó/elemento, com papel, subpapel, nome
// (título/descrição/ajuda), identificador DOM, AXExpanded (se está
// listado em AXAttributeNames e o valor lido direto), AXHasPopup,
// AXPopupValue, AXFocused, valor e moldura na tela.
// Uso:
//   ax-detalhe-mac foco <pid>
//   ax-detalhe-mac arvore <pid> [maxNos]
//   ax-detalhe-mac pressionar <pid> <domId|titulo>
//   ax-detalhe-mac listar-janelas <pid>

func jsonEscapar(_ texto: String) -> String {
    var saida = ""
    for escalar in texto.unicodeScalars {
        switch escalar {
        case "\"": saida += "\\\""
        case "\\": saida += "\\\\"
        case "\n": saida += "\\n"
        case "\r": saida += "\\r"
        case "\t": saida += "\\t"
        default:
            if escalar.value < 0x20 {
                saida += String(format: "\\u%04x", escalar.value)
            } else {
                saida.unicodeScalars.append(escalar)
            }
        }
    }
    return saida
}

func texto(_ el: AXUIElement, _ attr: String) -> String {
    var valor: CFTypeRef?
    guard AXUIElementCopyAttributeValue(el, attr as CFString, &valor) == .success, let v = valor else { return "" }
    if let s = v as? String {
        return String(s.replacingOccurrences(of: "\n", with: " ").prefix(180))
    }
    if let n = v as? NSNumber { return n.stringValue }
    return ""
}

func nomesDeAtributos(_ el: AXUIElement) -> [String] {
    var nomes: CFArray?
    guard AXUIElementCopyAttributeNames(el, &nomes) == .success, let lista = nomes as? [String] else { return [] }
    return lista
}

func valorCru(_ el: AXUIElement, _ attr: String) -> (Bool, String) {
    var valor: CFTypeRef?
    let erro = AXUIElementCopyAttributeValue(el, attr as CFString, &valor)
    if erro != .success {
        return (false, "erro:\(erro.rawValue)")
    }
    guard let v = valor else { return (true, "") }
    if let s = v as? String {
        return (true, String(s.replacingOccurrences(of: "\n", with: " ").prefix(120)))
    }
    if let n = v as? NSNumber { return (true, n.stringValue) }
    if let b = v as? Bool { return (true, b ? "1" : "0") }
    return (true, String(String(describing: v).prefix(80)))
}

func moldura(_ el: AXUIElement) -> String {
    var posValor: CFTypeRef?
    var tamValor: CFTypeRef?
    guard AXUIElementCopyAttributeValue(el, kAXPositionAttribute as CFString, &posValor) == .success,
          AXUIElementCopyAttributeValue(el, kAXSizeAttribute as CFString, &tamValor) == .success,
          let p = posValor, let t = tamValor else { return "" }
    var ponto = CGPoint.zero
    var tamanho = CGSize.zero
    AXValueGetValue(p as! AXValue, .cgPoint, &ponto)
    AXValueGetValue(t as! AXValue, .cgSize, &tamanho)
    return "\(Int(ponto.x.rounded())),\(Int(ponto.y.rounded())),\(Int(tamanho.width.rounded())),\(Int(tamanho.height.rounded()))"
}

func filhos(_ el: AXUIElement) -> [AXUIElement] {
    var valor: CFTypeRef?
    guard AXUIElementCopyAttributeValue(el, kAXChildrenAttribute as CFString, &valor) == .success,
          let lista = valor as? [AXUIElement] else { return [] }
    return lista
}

func tocarFoco(_ el: AXUIElement) {
    var valor: CFTypeRef?
    _ = AXUIElementCopyAttributeValue(el, kAXFocusedUIElementAttribute as CFString, &valor)
}

func appEstaNaFrente(_ pid: Int32) -> Bool {
    NSWorkspace.shared.frontmostApplication?.processIdentifier == pid
}

func ativarApp(_ pid: Int32) {
    _ = NSRunningApplication(processIdentifier: pid)?.activate(options: [.activateAllWindows])
    for _ in 0..<20 {
        if appEstaNaFrente(pid) { break }
        Thread.sleep(forTimeInterval: 0.03)
    }
}

func descrever(_ el: AXUIElement, profundidade: Int) -> String {
    let nomes = nomesDeAtributos(el)
    let (_, expandido) = valorCru(el, "AXExpanded")
    let (_, hasPopup) = valorCru(el, "AXHasPopup")
    let (_, popupValue) = valorCru(el, "AXPopupValue")
    let (_, focado) = valorCru(el, "AXFocused")
    let (_, valor) = valorCru(el, kAXValueAttribute as String)
    let campos: [(String, String)] = [
        ("tipo", "no"),
        ("prof", String(profundidade)),
        ("papel", texto(el, kAXRoleAttribute as String)),
        ("subpapel", texto(el, kAXSubroleAttribute as String)),
        ("papelDesc", texto(el, kAXRoleDescriptionAttribute as String)),
        ("titulo", texto(el, kAXTitleAttribute as String)),
        ("descricao", texto(el, kAXDescriptionAttribute as String)),
        ("ajuda", texto(el, kAXHelpAttribute as String)),
        ("identificador", texto(el, kAXIdentifierAttribute as String)),
        ("domId", texto(el, "AXDOMIdentifier")),
        ("expandido", expandido),
        ("expandidoEmNomes", nomes.contains("AXExpanded") ? "1" : "0"),
        ("hasPopup", hasPopup),
        ("popupValue", popupValue),
        ("focado", focado),
        ("frente", appEstaNaFrente(pidGlobal) ? "1" : "0"),
        ("valor", valor),
        ("moldura", moldura(el)),
    ]
    return "{" + campos.map { "\"\($0.0)\":\"\(jsonEscapar($0.1))\"" }.joined(separator: ",") + "}"
}

func vazar(_ el: AXUIElement, _ prof: Int, _ restantes: inout Int, _ maxNos: Int) {
    guard restantes > 0 else { return }
    restantes -= 1
    print(descrever(el, profundidade: prof))
    for filho in filhos(el) {
        vazar(filho, prof + 1, &restantes, maxNos)
        guard restantes > 0 else { return }
    }
}

func janelasDe(_ app: AXUIElement) -> [AXUIElement] {
    var valor: CFTypeRef?
    guard AXUIElementCopyAttributeValue(app, kAXWindowsAttribute as CFString, &valor) == .success,
          let lista = valor as? [AXUIElement] else { return [] }
    return lista
}

func imprimirFoco(_ app: AXUIElement, _ prefixo: String) -> AXUIElement? {
    var valor: CFTypeRef?
    let erro = AXUIElementCopyAttributeValue(app, kAXFocusedUIElementAttribute as CFString, &valor)
    guard erro == .success, let v = valor else {
        print("{\"tipo\":\"\(prefixo)\",\"erro\":\"\(erro.rawValue)\"}")
        return nil
    }
    let el = v as! AXUIElement
    var linha = descrever(el, profundidade: 0)
    linha.removeLast()
    print("\(linha),\"tipo\":\"\(prefixo)\"}")
    return el
}

guard CommandLine.arguments.count > 2, let pid = Int32(CommandLine.arguments[2]) else {
    fputs("uso: ax-detalhe-mac <foco|arvore|pressionar|listar-janelas|tabs|clicarabs|ativar> <pid> [argumento]\n", stderr)
    exit(2)
}
let comando = CommandLine.arguments[1]
let pidGlobal = pid
let app = AXUIElementCreateApplication(pid)

if comando == "listar-janelas" {
    for (indice, janela) in janelasDe(app).enumerated() {
        print("{\"tipo\":\"janela\",\"indice\":\(indice),\"titulo\":\"\(jsonEscapar(texto(janela, kAXTitleAttribute as String)))\",\"papel\":\"\(jsonEscapar(texto(janela, kAXRoleAttribute as String)))\"}")
    }
    exit(0)
}

if comando == "ativar" {
    ativarApp(pid)
    print("{\"tipo\":\"ativar\",\"frente\":\(appEstaNaFrente(pid) ? 1 : 0)}")
    exit(0)
}

if comando == "foco" || comando == "arvore" {
    let passivo = (comando == "foco" && CommandLine.arguments.count > 3 && CommandLine.arguments[3] == "passivo")
        || (comando == "arvore" && CommandLine.arguments.count > 4 && CommandLine.arguments[4] == "passivo")
    if !passivo {
        ativarApp(pid)
        Thread.sleep(forTimeInterval: 0.15)
    }
}

if comando == "clicarabs" {
    guard CommandLine.arguments.count > 4,
          let x = Double(CommandLine.arguments[3]), let y = Double(CommandLine.arguments[4]) else {
        fputs("uso: ax-detalhe-mac clicarabs <pid> <x> <y> [esperaMs]\n", stderr)
        exit(2)
    }
    let esperaMs = CommandLine.arguments.count > 5 ? (Double(CommandLine.arguments[5]) ?? 350) : 350
    let fonte = CGEventSource(stateID: .hidSystemState)
    let ponto = CGPoint(x: x, y: y)
    CGEvent(mouseEventSource: fonte, mouseType: .mouseMoved, mouseCursorPosition: ponto, mouseButton: .left)?.post(tap: .cghidEventTap)
    Thread.sleep(forTimeInterval: 0.05)
    CGEvent(mouseEventSource: fonte, mouseType: .leftMouseDown, mouseCursorPosition: ponto, mouseButton: .left)?.post(tap: .cghidEventTap)
    Thread.sleep(forTimeInterval: 0.08)
    CGEvent(mouseEventSource: fonte, mouseType: .leftMouseUp, mouseCursorPosition: ponto, mouseButton: .left)?.post(tap: .cghidEventTap)
    Thread.sleep(forTimeInterval: esperaMs / 1000.0)
    print("{\"tipo\":\"clicarabs\",\"x\":\(Int(x)),\"y\":\(Int(y))}")
    exit(0)
}

tocarFoco(app)

if comando == "foco" {
    guard let focado = imprimirFoco(app, "foco") else { exit(0) }
    var atual = focado
    for nivel in 1...8 {
        var paiValor: CFTypeRef?
        guard AXUIElementCopyAttributeValue(atual, kAXParentAttribute as CFString, &paiValor) == .success,
              let pai = paiValor else { break }
        let elPai = pai as! AXUIElement
        var linha = descrever(elPai, profundidade: nivel)
        linha.removeLast()
        print("\(linha),\"tipo\":\"pai\"}")
        atual = elPai
    }
    exit(0)
}

if comando == "tabs" {
    guard CommandLine.arguments.count > 4,
          let quantos = Int(CommandLine.arguments[3]),
          let pausaMs = Double(CommandLine.arguments[4]), quantos > 0, pausaMs >= 0 else {
        fputs("uso: ax-detalhe-mac tabs <pid> <n> <pausaMs> [shift]\n", stderr)
        exit(2)
    }
    let comShift = CommandLine.arguments.count > 5 && CommandLine.arguments[5] == "shift"
    for indice in 1...quantos {
        /* GUI compartilhada: outro app pode roubar a frente entre Tabs.
           Reativa o alvo antes de cada tecla para não perder a parada. */
        if !appEstaNaFrente(pid) {
            ativarApp(pid)
            Thread.sleep(forTimeInterval: 0.12)
        }
        let baixo = CGEvent(keyboardEventSource: nil, virtualKey: 48, keyDown: true)
        baixo?.flags = comShift ? .maskShift : []
        baixo?.post(tap: .cghidEventTap)
        Thread.sleep(forTimeInterval: 0.05)
        let cima = CGEvent(keyboardEventSource: nil, virtualKey: 48, keyDown: false)
        cima?.flags = comShift ? .maskShift : []
        cima?.post(tap: .cghidEventTap)
        Thread.sleep(forTimeInterval: pausaMs / 1000.0)
        if !appEstaNaFrente(pid) {
            ativarApp(pid)
            Thread.sleep(forTimeInterval: 0.08)
        }
        var valor: CFTypeRef?
        let erro = AXUIElementCopyAttributeValue(app, kAXFocusedUIElementAttribute as CFString, &valor)
        if erro == .success, let v = valor {
            var linha = descrever(v as! AXUIElement, profundidade: 0)
            linha.removeLast()
            print("\(linha),\"tipo\":\"tab\",\"indice\":\"\(indice)\"}")
        } else {
            print("{\"tipo\":\"tab\",\"indice\":\"\(indice)\",\"erro\":\"\(erro.rawValue)\",\"frente\":\"\(appEstaNaFrente(pid) ? 1 : 0)\"}")
        }
    }
    exit(0)
}

if comando == "arvore" {
    let maxNos = CommandLine.arguments.count > 3 ? (Int(CommandLine.arguments[3]) ?? 500) : 500
    var restantes = maxNos
    let janelas = janelasDe(app)
    print("{\"tipo\":\"janelas\",\"total\":\(janelas.count)}")
    for (indice, janela) in janelas.enumerated() {
        print("{\"tipo\":\"janela\",\"indice\":\(indice),\"titulo\":\"\(jsonEscapar(texto(janela, kAXTitleAttribute as String)))\",\"papel\":\"\(jsonEscapar(texto(janela, kAXRoleAttribute as String)))\"}")
        tocarFoco(janela)
        Thread.sleep(forTimeInterval: 0.25)
        vazar(janela, 0, &restantes, maxNos)
        guard restantes > 0 else { break }
    }
    print("{\"tipo\":\"fim\",\"nos\":\(maxNos - restantes)}")
    exit(0)
}

if comando == "pressionar" {
    guard CommandLine.arguments.count > 3 else {
        fputs("uso: ax-detalhe-mac pressionar <pid> <domId|titulo>\n", stderr)
        exit(2)
    }
    let alvo = CommandLine.arguments[3]
    _ = NSRunningApplication(processIdentifier: pid)?.activate(options: [.activateAllWindows])
    Thread.sleep(forTimeInterval: 0.35)
    var achado: AXUIElement?
    var candidatos: [String] = []
    func procurar(_ el: AXUIElement, _ prof: Int) {
        guard achado == nil, prof < 42 else { return }
        let papel = texto(el, kAXRoleAttribute as String)
        let domId = texto(el, "AXDOMIdentifier")
        let titulo = texto(el, kAXTitleAttribute as String)
        let descricao = texto(el, kAXDescriptionAttribute as String)
        if papel == "AXPopUpButton" || papel == "AXButton" || papel == "AXMenuButton" || papel == "AXCheckBox" || papel == "AXRadioButton" || papel == "AXMenuItem" {
            let rotulo = titulo.isEmpty ? descricao : titulo
            candidatos.append("\(papel):\(domId.isEmpty ? rotulo : domId)")
            if (!domId.isEmpty && domId == alvo) || (domId.isEmpty && rotulo == alvo) || (!domId.isEmpty && rotulo == alvo) {
                achado = el
                return
            }
        }
        for filho in filhos(el) {
            procurar(filho, prof + 1)
            guard achado == nil else { return }
        }
    }
    for janela in janelasDe(app) {
        tocarFoco(janela)
        Thread.sleep(forTimeInterval: 0.15)
        procurar(janela, 0)
        guard achado == nil else { break }
    }
    guard let botao = achado else {
        print("{\"tipo\":\"pressionar\",\"achou\":false,\"alvo\":\"\(jsonEscapar(alvo))\",\"candidatos\":\"\(jsonEscapar(candidatos.prefix(40).joined(separator: " | ")))\"}")
        exit(1)
    }
    let papel = texto(botao, kAXRoleAttribute as String)
    let domId = texto(botao, "AXDOMIdentifier")
    let titulo = texto(botao, kAXTitleAttribute as String)
    let acao = AXUIElementPerformAction(botao, kAXPressAction as CFString)
    print("{\"tipo\":\"pressionar\",\"achou\":true,\"papel\":\"\(jsonEscapar(papel))\",\"domId\":\"\(jsonEscapar(domId))\",\"titulo\":\"\(jsonEscapar(titulo))\",\"acao\":\(acao.rawValue)}")
    exit(acao == .success ? 0 : 1)
}

fputs("comando desconhecido: \(comando)\n", stderr)
exit(2)
