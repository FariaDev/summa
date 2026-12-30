import ApplicationServices
import Foundation

// Pressiona um botão AX pelo título (ou trecho dele) nas provas do
// WKWebView, onde cliques por fração da janela erram o alvo entre
// boots (opencode-paridade-estrutural, medido no diálogo de
// Configurações). Uso:
//   swift ax-pressionar.swift <pid> <trechoDoTitulo>
// Casa título/descrição exatos primeiro e trecho depois; pressiona o
// primeiro visível (largura > 0). Sai 0 com "ok ..." e ≠0 se não achar.
// Terceiro argumento opcional: índice (0-based) entre os casados —
// para o popover de modelos, onde o chip e o item da lista dividem o
// mesmo trecho do nome (opencode-paridade-estrutural).
// Modo alerta AX (diálogo nativo da UserNotificationCenter, que é
// .accessory e ignora NSRunningApplication.activate — tecla HID cega
// não chega; DECISÃO nº 35 da B.11):
//   swift ax-pressionar.swift <pid> --default-title [--quadro x,y,w,h]
//     imprime o AXTitle do AXDefaultButton da janela de alerta (a prova
//     confere que é "Cancelar" antes de qualquer Enter);
//   swift ax-pressionar.swift <pid> --default <tituloEsperado> [--quadro x,y,w,h]
//     confere o AXDefaultButton e dispara AXPress nele;
//   swift ax-pressionar.swift <pid> --cancel [--quadro x,y,w,h]
//     dispara kAXCancelAction (AXCancel, o Esc) na janela de alerta.
// --quadro escolhe, entre as janelas AX do pid, a mais próxima do
// retângulo CGWindow do diálogo (o retângulo pode incluir sombra; o
// centro decide e o tamanho desempata).
guard CommandLine.arguments.count > 2, let pid = Int32(CommandLine.arguments[1]) else {
    fputs("uso: swift ax-pressionar.swift <pid> <trechoDoTitulo> [indice|contar|retangulo [indice]] | <pid> --default-title|--default <titulo>|--cancel [--quadro x,y,w,h]\n", stderr)
    exit(2)
}
let trecho = CommandLine.arguments[2]
let indice = CommandLine.arguments.count > 3 ? (Int(CommandLine.arguments[3]) ?? 0) : 0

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

func buscarTodos() -> [AXUIElement] {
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
    /* Exato antes do trecho: "Configurações" também vive no rótulo
       "Nova matéria (abre as Configurações)" — medido, o primeiro
       visível da lista era o botão errado. */
    var exatos: [AXUIElement] = []
    var parciais: [AXUIElement] = []
    var visitados = 0
    while !fila.isEmpty && visitados < 6000 {
        let el = fila.removeFirst()
        visitados += 1
        let titulo = atributo(el, kAXTitleAttribute as String)
        let descricao = atributo(el, kAXDescriptionAttribute as String)
        if titulo == trecho || descricao == trecho {
            exatos.append(el)
        } else if titulo.localizedCaseInsensitiveContains(trecho)
            || descricao.localizedCaseInsensitiveContains(trecho) {
            parciais.append(el)
        }
        fila.append(contentsOf: filhos(el))
    }
    return exatos + parciais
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

func retanguloDe(_ el: AXUIElement) -> (Double, Double, Double, Double)? {
    var refPos: CFTypeRef?
    var refTam: CFTypeRef?
    guard AXUIElementCopyAttributeValue(el, kAXPositionAttribute as CFString, &refPos) == .success,
          AXUIElementCopyAttributeValue(el, kAXSizeAttribute as CFString, &refTam) == .success,
          let brutoPos = refPos, let brutoTam = refTam else { return nil }
    let valorPos = unsafeBitCast(brutoPos, to: AXValue.self)
    let valorTam = unsafeBitCast(brutoTam, to: AXValue.self)
    guard AXValueGetType(valorPos) == .cgPoint, AXValueGetType(valorTam) == .cgSize else { return nil }
    var ponto = CGPoint.zero
    var tamanho = CGSize.zero
    AXValueGetValue(valorPos, .cgPoint, &ponto)
    AXValueGetValue(valorTam, .cgSize, &tamanho)
    return (ponto.x, ponto.y, tamanho.width, tamanho.height)
}

/* Alerta nativo da UserNotificationCenter: a árvore AX da janela traz
   AXDefaultButton (o botão de Enter — na DECISÃO nº 35, "Cancelar") e
   aceita AXCancel (o Esc). As janelas vêm de kAXWindowsAttribute;
   --quadro x,y,w,h (retângulo do CGWindow do diálogo) escolhe a mais
   próxima do alerta desta prova quando há mais de uma janela AX. */
func janelasAlertaAX(_ pid: Int32) -> [AXUIElement] {
    let app = AXUIElementCreateApplication(pid)
    var tocado: CFTypeRef?
    _ = AXUIElementCopyAttributeValue(app, kAXFocusedUIElementAttribute as CFString, &tocado)
    var valor: CFTypeRef?
    var janelas: [AXUIElement] = []
    if AXUIElementCopyAttributeValue(app, kAXWindowsAttribute as CFString, &valor) == .success,
       let lista = valor as? [AXUIElement] {
        janelas = lista
    }
    if janelas.isEmpty {
        janelas = filhos(app)
    }
    let soJanelas = janelas.filter { atributo($0, kAXRoleAttribute as String) == "AXWindow" }
    let candidatas = soJanelas.isEmpty ? janelas : soJanelas
    for janela in candidatas {
        _ = AXUIElementCopyAttributeValue(janela, kAXFocusedUIElementAttribute as CFString, &tocado)
    }
    Thread.sleep(forTimeInterval: 0.2)
    return candidatas
}

func escolherJanelaAlerta(_ candidatas: [AXUIElement], quadro: (Double, Double, Double, Double)?) -> AXUIElement? {
    guard let primeira = candidatas.first else { return nil }
    guard let q = quadro, candidatas.count > 1 else { return primeira }
    let qcx = q.0 + q.2 / 2
    let qcy = q.1 + q.3 / 2
    var melhor = primeira
    var melhorNota = Double.greatestFiniteMagnitude
    for janela in candidatas {
        guard let r = retanguloDe(janela) else { continue }
        let cx = r.0 + r.2 / 2
        let cy = r.1 + r.3 / 2
        let nota = abs(cx - qcx) + abs(cy - qcy) + 0.25 * (abs(r.2 - q.2) + abs(r.3 - q.3))
        if nota < melhorNota {
            melhorNota = nota
            melhor = janela
        }
    }
    return melhor
}

let modoAlertaAX = CommandLine.arguments.count > 2
    && (CommandLine.arguments[2] == "--default-title"
        || CommandLine.arguments[2] == "--default"
        || CommandLine.arguments[2] == "--cancel")
if modoAlertaAX {
    let modo = CommandLine.arguments[2]
    var resto = Array(CommandLine.arguments.dropFirst(3))
    var quadro: (Double, Double, Double, Double)? = nil
    if let i = resto.firstIndex(of: "--quadro") {
        guard i + 1 < resto.count else {
            fputs("ax-pressionar: --quadro esperado x,y,w,h\n", stderr)
            exit(2)
        }
        let partes = resto[i + 1].split(separator: ",").map { Double(String($0)) ?? .nan }
        guard partes.count == 4, partes.allSatisfy({ $0.isFinite }) else {
            fputs("ax-pressionar: --quadro esperado x,y,w,h; recebido '\(resto[i + 1])'\n", stderr)
            exit(2)
        }
        quadro = (partes[0], partes[1], partes[2], partes[3])
        resto.removeSubrange(i...(i + 1))
    }
    let candidatas = janelasAlertaAX(pid)
    guard let janela = escolherJanelaAlerta(candidatas, quadro: quadro) else {
        fputs("ax-pressionar: janela de alerta não achada no pid \(pid)\n", stderr)
        exit(1)
    }
    if modo == "--cancel" {
        let erroCancelar = AXUIElementPerformAction(janela, kAXCancelAction as CFString)
        guard erroCancelar == .success else {
            fputs("ax-pressionar: AXCancel na janela de alerta falhou (AXError \(erroCancelar.rawValue))\n", stderr)
            exit(1)
        }
        print("ok cancel janela=\(atributo(janela, kAXTitleAttribute as String))")
        exit(0)
    }
    var brutoDefault: CFTypeRef?
    let erroLeitura = AXUIElementCopyAttributeValue(janela, "AXDefaultButton" as CFString, &brutoDefault)
    guard erroLeitura == .success, let valorDefault = brutoDefault else {
        fputs("ax-pressionar: AXDefaultButton ausente na janela de alerta (AXError \(erroLeitura.rawValue))\n", stderr)
        exit(1)
    }
    let botaoPadrao = unsafeBitCast(valorDefault, to: AXUIElement.self)
    let tituloPadrao = atributo(botaoPadrao, kAXTitleAttribute as String)
    guard !tituloPadrao.isEmpty else {
        fputs("ax-pressionar: AXDefaultButton sem AXTitle na janela de alerta\n", stderr)
        exit(1)
    }
    if modo == "--default-title" {
        print(tituloPadrao)
        exit(0)
    }
    guard let esperado = resto.first else {
        fputs("uso: swift ax-pressionar.swift <pid> --default <tituloEsperado> [--quadro x,y,w,h]\n", stderr)
        exit(2)
    }
    guard tituloPadrao == esperado else {
        fputs("ax-pressionar: AXDefaultButton='\(tituloPadrao)'; esperado '\(esperado)'\n", stderr)
        exit(1)
    }
    let erroPress = AXUIElementPerformAction(botaoPadrao, kAXPressAction as CFString)
    guard erroPress == .success else {
        fputs("ax-pressionar: AXPress no AXDefaultButton falhou (AXError \(erroPress.rawValue))\n", stderr)
        exit(1)
    }
    print("ok default='\(tituloPadrao)'")
    exit(0)
}

let achados = buscarTodos()
guard !achados.isEmpty else {
    fputs("ax-pressionar: '\(trecho)' não achado na árvore AX\n", stderr)
    exit(1)
}
/* Modo contar (3º argumento "contar"): só imprime quantos casados
   estão visíveis, sem pressionar — para o harness saber se o
   popover já está aberto antes de decidir se pressiona o chip. */
if CommandLine.arguments.count > 3 && CommandLine.arguments[3] == "contar" {
    let visiveisContar = achados.filter { larguraDe($0) > 0 }
    print(visiveisContar.isEmpty ? achados.count : visiveisContar.count)
    exit(0)
}
/* Modo retangulo (3º argumento "retangulo", 4º o índice): imprime
   "x y w h" do casado em coordenadas de tela, sem pressionar — o
   harness converte para fração da janela e clica com mouse real
   (o AXPress não dispara o handler de pick do item no WKWebView). */
if CommandLine.arguments.count > 3 && CommandLine.arguments[3] == "retangulo" {
    let indiceRet = CommandLine.arguments.count > 4 ? (Int(CommandLine.arguments[4]) ?? 0) : 0
    let visiveisRet = achados.filter { larguraDe($0) > 0 }
    let candidatosRet = visiveisRet.isEmpty ? achados : visiveisRet
    guard indiceRet < candidatosRet.count, let r = retanguloDe(candidatosRet[indiceRet]) else {
        fputs("ax-pressionar: retângulo indisponível para '\(trecho)'#\(indiceRet)\n", stderr)
        exit(1)
    }
    print("\(r.0) \(r.1) \(r.2) \(r.3)")
    exit(0)
}
let visiveis = achados.filter { larguraDe($0) > 0 }
let candidatos = visiveis.isEmpty ? achados : visiveis
guard indice < candidatos.count else {
    fputs("ax-pressionar: índice \(indice) fora dos \(candidatos.count) casados de '\(trecho)'\n", stderr)
    exit(1)
}
let alvo = candidatos[indice]
let erro = AXUIElementPerformAction(alvo, kAXPressAction as CFString)
guard erro == .success else {
    fputs("ax-pressionar: pressionar '\(trecho)' falhou (AXError \(erro.rawValue))\n", stderr)
    exit(1)
}
print("ok pressionado='\(atributo(alvo, kAXTitleAttribute as String))' total=\(achados.count)")
