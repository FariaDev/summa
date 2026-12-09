import Base

# ---------------------------------------------------------------------------
# Leitor de PDF da Mesa: só o domínio que custaria algo ao aluno se quebrasse
# (ADR 0003, #720) — o ciclo de rotação por documento, a numeração impressa
# (rótulo da página física e resolução do que o usuário digitou) e os
# segmentos de destaque da busca como dado (`PdfHlSeg`: o texto original e
# se é hit, na ordem do texto).
#
# A moldura é markup: elemento, classe, `role`, `tabindex`, `aria-label`,
# ordem de nós e texto de rótulo moram no aplicador
# (`desk/src/pdf/pdf-page-view.mjs`), com a mesma árvore de antes pinada por
# teste. Aqui a lei prova a regra; lá o teste pina a tela.
#
# Puro: entra fato (Bool/Nat/String já resolvidos pelo host), sai dado.
# O host fica com o mundo: PDF.js (viewport/medição de texto), biblioteca,
# zoom, página atual, scroll, virtualização, canvas/textLayer, goto, IPC —
# e com a rotação nativa da página somada à volta do usuário na hora do
# viewport.
# ---------------------------------------------------------------------------

# Um trecho de texto de um `span` do textLayer: `hit=True` é destaque.
type PdfHlSeg is Data:
  PdfHlSeg{text: String, hit: Bool}

# ---------- rotação do leitor (ciclo de 90° por documento) ----------

# Passo do ciclo e próxima orientação: 0→90→180→270→0. A volta é do usuário,
# somada à rotação nativa da página pelo host (viewport do PDF.js).
def rotationStep() -> Nat:
  90n

def rotationNext(+rotation: Nat) -> Nat:
  Nat.mod(Nat.add(rotation, rotationStep()), 360n)

# Só as quatro orientações do ciclo são válidas. Qualquer outra coisa (dado
# antigo, corrompido ou editado à mão) não vira rotação: normaliza para 0 —
# o documento nasce em pé, como os PDFs legados.
def rotationValid(+rotation: Nat) -> Bool:
  match rotation:
    case 0n:
      True{}
    case 90n:
      True{}
    case 180n:
      True{}
    case 270n:
      True{}
    case _:
      False{}

def rotationNormalize.if(+rotation: Nat, valid: Bool) -> Nat:
  match valid:
    case True{}:
      rotation
    case False{}:
      0n

def rotationNormalize(+rotation: Nat) -> Nat:
  rotationNormalize.if(rotation, rotationValid(rotation))

# ---------- numeração impressa (rótulos do PDF e ajuste pessoal) ----------
#
# A página FÍSICA (1-based, a mesma do state, das citações e do IPC) nunca
# muda aqui: o que entra é só o que MOSTRAR e o alvo de navegação por número
# impresso. Os rótulos próprios do PDF (`getPageLabels` do PDF.js) vencem o
# ajuste pessoal; o ajuste (`impressa = física + offset`) é o recurso para
# PDFs sem rótulo. Página física que não tem número impresso (capa, front
# matter romano fora do alcance do ajuste) devolve "" e não vira alvo.

# Ausência de ajuste NÃO é zero: zero é um ajuste válido (impressa = física).
type PrintedOffset is Data:
  OffsetAuto{}
  OffsetValue{negative: Bool, magnitude: Nat}

# Já validado pelo main (inteiro, |offset| <= 1.000.000); aqui só decide.
def printedOffsetLabel.positive(n: Nat) -> String:
  match n:
    case 0n:
      ""
    case 1n+p:
      Nat.show(n)

# Nat.sub satura em 0: impressa <= 0 não é rótulo (front matter).
def printedOffsetLabel.signed(negative: Bool, magnitude: Nat, physical: Nat) -> String:
  match negative:
    case True{}:
      printedOffsetLabel.positive(Nat.sub(physical, magnitude))
    case False{}:
      Nat.show(Nat.add(physical, magnitude))

def printedOffsetLabel(offset: PrintedOffset, physical: Nat) -> String:
  match offset:
    case OffsetAuto{}:
      ""
    case OffsetValue{negative, magnitude}:
      printedOffsetLabel.signed(negative, magnitude, physical)

def printedLabel.own.if(label: String, offset: PrintedOffset, physical: Nat, empty: Bool) -> String:
  match empty:
    case True{}:
      printedOffsetLabel(offset, physical)
    case False{}:
      label

def printedLabel.own(+label: String, offset: PrintedOffset, physical: Nat) -> String:
  printedLabel.own.if(label, offset, physical, String.is_empty(label))

def printedLabel.go(+own: List<&2, String>, offset: PrintedOffset, original: Nat, +i: Nat) -> String:
  match own i:
    case Nil{} _:
      printedOffsetLabel(offset, original)
    case Con{h, t} 0n:
      printedLabel.own(h, offset, original)
    case Con{h, t} 1n+p:
      printedLabel.go(t, offset, original, p)

# Rótulo impresso de uma página física. "" = sem número impresso visível.
def printedLabel(+own: List<&2, String>, offset: PrintedOffset, +physical: Nat) -> String:
  printedLabel.go(own, offset, physical, Nat.sub(physical, 1n))

# ---------- resolver o que o usuário digitou no campo impresso ----------

def isDigitChar(c: Char) -> Bool:
  +u = Char.to_u32(c)
  Bool.and(U32.is_ge(u, 48), U32.is_le(u, 57))

def printedDigits.go(+s: String, ok: Bool) -> Bool:
  match s:
    case SNil{}:
      ok
    case SCon{h, t}:
      printedDigits.go(t, Bool.and(ok, isDigitChar(h)))

def printedDigits(text: String) -> Bool:
  printedDigits.go(text, True{})

# Só dígitos viram número impresso (o `U32.read` do Base aceita lixo).
def printedNumber.parsed(parsed: Maybe<&2, U32>) -> Maybe<&2, Nat>:
  match parsed:
    case Some{n}:
      Some{U32.to_nat(n)}
    case None{}:
      None{}

def printedNumber.if(text: String, empty: Bool, digits: Bool) -> Maybe<&2, Nat>:
  match empty:
    case True{}:
      None{}
    case False{}:
      match digits:
        case False{}:
          None{}
        case True{}:
          printedNumber.parsed(U32.read(text))

def printedNumber(+text: String) -> Maybe<&2, Nat>:
  printedNumber.if(text, String.is_empty(text), printedDigits(text))

# Todas as páginas cujo rótulo próprio casa (na ordem das páginas).
def printedMatches.cmp(candidate: String, +text: String, fold: Bool) -> Bool:
  match fold:
    case False{}:
      String.eq(candidate, text)
    case True{}:
      String.eq(String.to_lower(candidate), String.to_lower(text))

def printedMatches.push(out: List<&2, Nat>, n: Nat, same: Bool) -> List<&2, Nat>:
  match same:
    case True{}:
      List.append(&2, Nat, out, Con{n, Nil{}})
    case False{}:
      out

def printedMatches.go(+own: List<&2, String>, +text: String, +fold: Bool, +n: Nat, +out: List<&2, Nat>) -> List<&2, Nat>:
  match own:
    case Nil{}:
      out
    case Con{h, t}:
      printedMatches.go(t, text, fold, Nat.add(n, 1n), printedMatches.push(out, n, printedMatches.cmp(h, text, fold)))

# Rótulo repetido anda em ciclo a partir da página atual: o primeiro alvo
# DEPOIS dela, senão o primeiro da lista.
def printedPick.first.if(first: Nat, candidate: Nat, zero: Bool) -> Nat:
  match zero:
    case True{}:
      candidate
    case False{}:
      first

def printedPick.first(+first: Nat, candidate: Nat) -> Nat:
  printedPick.first.if(first, candidate, Nat.is_eq(first, 0n))

def printedPick.best.min.if(candidate: Nat, best: Nat, lt: Bool) -> Nat:
  match lt:
    case True{}:
      candidate
    case False{}:
      best

def printedPick.best.min(+candidate: Nat, +best: Nat) -> Nat:
  printedPick.best.min.if(candidate, best, Nat.is_lt(candidate, best))

def printedPick.best.none(best: Nat, candidate: Nat, zero: Bool) -> Nat:
  match zero:
    case True{}:
      candidate
    case False{}:
      printedPick.best.min(candidate, best)

def printedPick.best.if(+best: Nat, candidate: Nat, current: Nat, gt: Bool) -> Nat:
  match gt:
    case False{}:
      best
    case True{}:
      printedPick.best.none(best, candidate, Nat.is_eq(best, 0n))

def printedPick.best(+best: Nat, +candidate: Nat, +current: Nat) -> Nat:
  printedPick.best.if(best, candidate, current, Nat.is_gt(candidate, current))

def printedPick.fin.if(first: Nat, best: Nat, zero: Bool) -> Nat:
  match zero:
    case True{}:
      first
    case False{}:
      best

def printedPick.fin(first: Nat, +best: Nat) -> Nat:
  printedPick.fin.if(first, best, Nat.is_eq(best, 0n))

def printedPick.go(+matches: List<&2, Nat>, +current: Nat, first: Nat, best: Nat) -> Nat:
  match matches:
    case Nil{}:
      printedPick.fin(first, best)
    case Con{h, t}:
      printedPick.go(t, current, printedPick.first(first, h), printedPick.best(best, h, current))

# Página física dentro do documento (o alvo nunca sai de 1..total).
def resolvePrinted.inBounds.if(page: Nat, total: Nat, ok: Bool) -> Maybe<&2, Nat>:
  match ok:
    case True{}:
      Some{page}
    case False{}:
      None{}

def resolvePrinted.inBounds(+page: Nat, +total: Nat) -> Maybe<&2, Nat>:
  resolvePrinted.inBounds.if(page, total, Bool.and(Nat.is_ge(page, 1n), Nat.is_le(page, total)))

def resolvePrinted.shift(negative: Bool, magnitude: Nat, printed: Nat, total: Nat) -> Maybe<&2, Nat>:
  match negative:
    case True{}:
      resolvePrinted.inBounds(Nat.add(printed, magnitude), total)
    case False{}:
      resolvePrinted.inBounds(Nat.sub(printed, magnitude), total)

# Sem rótulos próprios: o texto é a impressa e o ajuste desfaz o deslocamento.
def resolvePrinted.byOffset.value(offset: PrintedOffset, printed: Nat, total: Nat) -> Maybe<&2, Nat>:
  match offset:
    case OffsetAuto{}:
      resolvePrinted.inBounds(printed, total)
    case OffsetValue{negative, magnitude}:
      resolvePrinted.shift(negative, magnitude, printed, total)

def resolvePrinted.byOffset.parsed(offset: PrintedOffset, total: Nat, parsed: Maybe<&2, Nat>) -> Maybe<&2, Nat>:
  match parsed:
    case None{}:
      None{}
    case Some{printed}:
      resolvePrinted.byOffset.value(offset, printed, total)

def resolvePrinted.byOffset(offset: PrintedOffset, text: String, total: Nat) -> Maybe<&2, Nat>:
  resolvePrinted.byOffset.parsed(offset, total, printedNumber(text))

def resolvePrinted.folded.matches(+text: String, total: Nat, current: Nat, matches: List<&2, Nat>) -> Maybe<&2, Nat>:
  match matches:
    case Nil{}:
      None{}
    case Con{h, t}:
      resolvePrinted.inBounds(printedPick.go(Con{h, t}, current, 0n, 0n), total)

def resolvePrinted.folded(+own: List<&2, String>, +text: String, total: Nat, current: Nat) -> Maybe<&2, Nat>:
  resolvePrinted.folded.matches(text, total, current, printedMatches.go(own, text, True{}, 1n, Nil{}))

def resolvePrinted.own.matches(+own: List<&2, String>, +text: String, total: Nat, current: Nat, matches: List<&2, Nat>) -> Maybe<&2, Nat>:
  match matches:
    case Nil{}:
      resolvePrinted.folded(own, text, total, current)
    case Con{h, t}:
      resolvePrinted.inBounds(printedPick.go(Con{h, t}, current, 0n, 0n), total)

def resolvePrinted.own(+own: List<&2, String>, +text: String, total: Nat, current: Nat) -> Maybe<&2, Nat>:
  resolvePrinted.own.matches(own, text, total, current, printedMatches.go(own, text, False{}, 1n, Nil{}))

def resolvePrinted.if(+own: List<&2, String>, offset: PrintedOffset, total: Nat, current: Nat, +text: String) -> Maybe<&2, Nat>:
  match own:
    case Nil{}:
      resolvePrinted.byOffset(offset, text, total)
    case Con{h, t}:
      resolvePrinted.own(own, text, total, current)

def resolvePrinted.empty(own: List<&2, String>, offset: PrintedOffset, total: Nat, current: Nat, text: String, empty: Bool) -> Maybe<&2, Nat>:
  match empty:
    case True{}:
      None{}
    case False{}:
      resolvePrinted.if(own, offset, total, current, text)

# Página FÍSICA para o que foi digitado no campo de numeração impressa.
def resolvePrinted(own: List<&2, String>, offset: PrintedOffset, total: Nat, current: Nat, text: String) -> Maybe<&2, Nat>:
  +trimmed = String.trim(text)
  resolvePrinted.empty(own, offset, total, current, trimmed, String.is_empty(trimmed))

# ---------- destaques da busca (`.pdf-hl`) ----------
# O host dobra (`foldSearch`, mesma largura) e garante `text`/`folded` do mesmo
# tamanho; a varredura anda os dois lado a lado, um char por vez, e o hit é o
# pedaço do texto **original** (índice da dobra = índice do original). Mesma
# semântica do `indexOf` do Electron: casamento à esquerda, sem sobreposição —
# `rem` é o resto do termo que ainda está sendo consumido (`SNil` = fora de
# hit) e o hit já entra em `out` com o texto inteiro, medido por `n`.

def hlPush(seg: PdfHlSeg, out: List<&2, PdfHlSeg>) -> List<&2, PdfHlSeg>:
  Con{seg, out}

# `pend` é o texto fora de hits, ao contrário; desvira ao fechar o trecho.
def hlFlush.if(+pend: String, out: List<&2, PdfHlSeg>, empty: Bool) -> List<&2, PdfHlSeg>:
  match empty:
    case True{}:
      out
    case False{}:
      hlPush(PdfHlSeg{String.reverse(pend), False{}}, out)

def hlFlush(+pend: String, out: List<&2, PdfHlSeg>) -> List<&2, PdfHlSeg>:
  hlFlush.if(pend, out, String.is_empty(pend))

def hlScan(+text: String, +folded: String, +term: String, +n: Nat, rem: String, fact: Bool, +pend: String, out: List<&2, PdfHlSeg>) -> List<&2, PdfHlSeg>:
  match text rem fact:
    case SNil{} _ _:
      hlFlush(pend, out)
    case SCon{_, t} SNil{} True{}:
      hlScan(t, String.drop(folded, 1n), term, n, String.drop(term, 1n), String.starts_with(String.drop(folded, 1n), term), "", hlPush(PdfHlSeg{String.take(text, n), True{}}, hlFlush(pend, out)))
    case SCon{_, t} SNil{} False{}:
      hlScan(t, String.drop(folded, 1n), term, n, "", String.starts_with(String.drop(folded, 1n), term), String.append(String.take(text, 1n), pend), out)
    case SCon{_, t} SCon{_, rs} _:
      hlScan(t, String.drop(folded, 1n), term, n, rs, String.starts_with(String.drop(folded, 1n), term), pend, out)

# `hlScan` fecha os segmentos ao contrário; prependendo um a um, o acumulado
# já sai na ordem do texto (nada de reverter no fim) — como dado, sem nós.
def hlSegs.go(+segs: List<&2, PdfHlSeg>, acc: List<&2, PdfHlSeg>) -> List<&2, PdfHlSeg>:
  match segs:
    case Nil{}:
      acc
    case Con{h, t}:
      hlSegs.go(t, Con{h, acc})

def hlSegments.if(+text: String, +folded: String, +term: String, empty: Bool) -> List<&2, PdfHlSeg>:
  match empty:
    case True{}:
      Con{PdfHlSeg{text, False{}}, Nil{}}
    case False{}:
      hlSegs.go(hlScan(text, folded, term, String.length(term), "", String.starts_with(folded, term), "", Nil{}), Nil{})

# Segmentos de um `span` do textLayer. Sem termo (ou sem casamento) o span
# continua um trecho só, como no Electron.
def hlSegments(+text: String, +folded: String, +term: String) -> List<&2, PdfHlSeg>:
  hlSegments.if(text, folded, term, String.is_empty(term))
