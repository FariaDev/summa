import AppKit
import ApplicationServices
import Foundation

// Clica um item da barra de menus do SO via Accessibility (AXPress no
// item real do NSMenu), em vez de CGEvent por coordenadas: medido na
// fatia pixels (12/12) o clique sintético de coordenadas não abre
// mais menu algum nesta máquina (nem no porte nem no T3 Code),
// enquanto o AXPress aciona o menu do sistema de verdade.
// Uso: clicar-menu-ax.swift <pid> "<tituloDoSubmenu>" "<tituloDoItem>"
// Aceita os títulos em pt ou en ("Estudar|Study", separados por |).

func atributo(_ elemento: AXUIElement, _ nome: String) -> AnyObject? {
    var valor: AnyObject?
    guard AXUIElementCopyAttributeValue(elemento, nome as CFString, &valor) == .success else { return nil }
    return valor
}

func tituloDe(_ elemento: AXUIElement) -> String {
    (atributo(elemento, kAXTitleAttribute) as? String) ?? ""
}

func listaDe(_ elemento: AXUIElement, _ nome: String) -> [AXUIElement] {
    (atributo(elemento, nome) as? [AXUIElement]) ?? []
}

func casaTitulo(_ acessivel: String, _ alvo: String) -> Bool {
    alvo.split(separator: "|").contains { trecho in
        acessivel.localizedCaseInsensitiveContains(String(trecho))
    }
}

guard CommandLine.arguments.count > 3, let pid = Int32(CommandLine.arguments[1]) else {
    fputs("uso: clicar-menu-ax.swift <pid> <submenu> <item>\n", stderr)
    exit(2)
}
let submenuAlvo = CommandLine.arguments[2]
let itemAlvo = CommandLine.arguments[3]
_ = NSRunningApplication(processIdentifier: pid)?.activate(options: [.activateAllWindows])
Thread.sleep(forTimeInterval: 0.5)
/* O menu do SO só rastreia com o app ativo de verdade: sem esperar a
   ativação vencer (outro app em frente rouba o foco), o AXPress abre e
   fecha o menu sem deixar AXMenu para sondar. */
if let alvoApp = NSRunningApplication(processIdentifier: pid) {
    for _ in 0..<20 {
        if alvoApp.isActive { break }
        Thread.sleep(forTimeInterval: 0.25)
        _ = alvoApp.activate(options: [.activateAllWindows])
    }
}
let app = AXUIElementCreateApplication(pid)
guard let barraValor = atributo(app, kAXMenuBarAttribute) else {
    fputs("sem barra de menus (AX nao alcancou o app)\n", stderr)
    exit(1)
}
let barra = barraValor as! AXUIElement
let titulos = listaDe(barra, kAXChildrenAttribute).map(tituloDe)
guard let submenu = listaDe(barra, kAXChildrenAttribute).first(where: { casaTitulo(tituloDe($0), submenuAlvo) }) else {
    fputs("submenu nao achado; titulos: \(titulos.joined(separator: " | "))\n", stderr)
    exit(1)
}
// O mouse sobre o título antes do AXPress (o rastreamento do menu
// do SO acompanha a posição) e espera vigiada pelo AXMenu: o porte
// sob disco externo disputado abre o menu com atraso medido.
if let frameValor = atributo(submenu, "AXFrame") {
    var frame = CGRect.zero
    AXValueGetValue(frameValor as! AXValue, .cgRect, &frame)
    let centro = CGPoint(x: frame.origin.x + frame.size.width / 2, y: frame.origin.y + frame.size.height / 2)
    let fonte = CGEventSource(stateID: .hidSystemState)
    CGEvent(mouseEventSource: fonte, mouseType: .mouseMoved, mouseCursorPosition: centro, mouseButton: .left)?.post(tap: .cghidEventTap)
    Thread.sleep(forTimeInterval: 0.3)
}
let abrir = AXUIElementPerformAction(submenu, kAXPressAction as CFString)
var menuValor: AnyObject?
for _ in 0..<10 {
    Thread.sleep(forTimeInterval: 0.3)
    if let achado = atributo(submenu, "AXMenu") { menuValor = achado; break }
}
guard let menuValor else {
    // Diagnóstico da árvore AX do item de menu (nomes de atributos
    // e filhos) para achar onde o NSMenu aparece nesta versão do SO.
    var nomes: CFArray?
    AXUIElementCopyAttributeNames(submenu, &nomes)
    let nomesTxt = (nomes as? [String])?.joined(separator: ",") ?? "?"
    let filhosTxt = listaDe(submenu, kAXChildrenAttribute).map(tituloDe).joined(separator: ",")
    fputs("submenu \(tituloDe(submenu)) sem menu apos AXPress (abrir=\(abrir.rawValue)); attrs: \(nomesTxt); filhos: \(filhosTxt)\n", stderr)
    exit(1)
}
let menu = menuValor as! AXUIElement
let itensMenu = listaDe(menu, kAXChildrenAttribute)
let titulosMenu = itensMenu.map(tituloDe)
guard let item = itensMenu.first(where: { casaTitulo(tituloDe($0), itemAlvo) }) else {
    fputs("item nao achado no menu; itens: \(titulosMenu.joined(separator: " | "))\n", stderr)
    exit(1)
}
let clicar = AXUIElementPerformAction(item, kAXPressAction as CFString)
print("ax submenu=\(tituloDe(submenu)) item=\(tituloDe(item)) abrir=\(abrir.rawValue) clicar=\(clicar.rawValue) itens=\(titulosMenu.joined(separator: ","))")
if abrir != .success || clicar != .success { exit(1) }
