import Base
import msg.bend as M

type ErrorKind is Data:
  KindConcept{}
  KindMethod{}
  KindExecution{}
  KindReading{}
  KindRecall{}
  KindNone{}

def kindTag(kind: ErrorKind) -> String:
  match kind:
    case KindConcept{}:
      "concept"
    case KindMethod{}:
      "method"
    case KindExecution{}:
      "execution"
    case KindReading{}:
      "reading"
    case KindRecall{}:
      "recall"
    case KindNone{}:
      "none"

def kindLabel(kind: ErrorKind) -> String:
  match kind:
    case KindConcept{}:
      M.msg("review.kind.concept")
    case KindMethod{}:
      M.msg("review.kind.method")
    case KindExecution{}:
      M.msg("review.kind.execution")
    case KindReading{}:
      M.msg("review.kind.reading")
    case KindRecall{}:
      M.msg("review.kind.recall")
    case KindNone{}:
      M.msg("review.kind.none")

def kindsOrder() -> List<&2, ErrorKind>:
  [KindConcept{}, KindMethod{}, KindExecution{}, KindReading{}, KindRecall{}, KindNone{}]

def findKind.match(found: Bool, kind: ErrorKind, rest: ErrorKind) -> ErrorKind:
  match found:
    case True{}:
      kind
    case False{}:
      rest

def findKind(kinds: List<&2, ErrorKind>, +tag: String) -> ErrorKind:
  match kinds:
    case Nil{}:
      KindNone{}
    case Con{+kind, rest}:
      findKind.match(String.eq(kindTag(kind), tag), kind, findKind(rest, tag))

def kindFromTag(tag: String) -> ErrorKind:
  findKind(kindsOrder(), tag)

type KindCount is Data:
  KindCount{kind: ErrorKind, count: Nat}

type ErrorPattern is Data:
  ErrorPattern{kind: ErrorKind, count: Nat, total: Nat}

type TopKind is Data:
  TopKind{kind: ErrorKind, count: Nat, tied: Bool}

def patternDays() -> Nat:
  14n

def inPatternWindow(+today: Nat, +day: Nat) -> Bool:
  Bool.and(Nat.is_le(day, today), Nat.is_lt(Nat.sub(today, day), patternDays()))

def patternKindAt.inside(inside: Bool, kind: ErrorKind) -> ErrorKind:
  match inside:
    case True{}:
      kind
    case False{}:
      KindNone{}

def patternKindAt(kind: ErrorKind, today: Nat, day: Nat) -> ErrorKind:
  patternKindAt.inside(inPatternWindow(today, day), kind)

def topKind.choose(higher: Bool, kind: ErrorKind, count: Nat, previous: ErrorKind, +best: Nat, tied: Bool) -> TopKind:
  match higher:
    case True{}:
      TopKind{kind, count, False{}}
    case False{}:
      TopKind{previous, best, Bool.or(tied, Nat.is_eq(count, best))}

def topKind.compare(kind: ErrorKind, +count: Nat, top: TopKind) -> TopKind:
  match top:
    case TopKind{previous, +best, tied}:
      topKind.choose(Nat.is_gt(count, best), kind, count, previous, best, tied)

def topKind.take(kind: ErrorKind, count: Nat, top: TopKind) -> TopKind:
  match kind:
    case KindNone{}:
      top
    case _:
      topKind.compare(kind, count, top)

def topKind(counts: List<&2, KindCount>) -> TopKind:
  match counts:
    case Nil{}:
      TopKind{KindNone{}, 0n, False{}}
    case Con{KindCount{kind, count}, rest}:
      topKind.take(kind, count, topKind(rest))

def patternOf.majority(supported: Bool, kind: ErrorKind, count: Nat, total: Nat) -> Maybe<&2, ErrorPattern>:
  match supported:
    case True{}:
      Some{ErrorPattern{kind, count, total}}
    case False{}:
      None{}

def patternOf.top(top: TopKind, +total: Nat) -> Maybe<&2, ErrorPattern>:
  match top:
    case TopKind{kind, +count, tied}:
      patternOf.majority(Bool.and(Bool.not(tied), Nat.is_le(total, Nat.add(count, count))), kind, count, total)

def patternOf.enough(enough: Bool, top: TopKind, total: Nat) -> Maybe<&2, ErrorPattern>:
  match enough:
    case True{}:
      patternOf.top(top, total)
    case False{}:
      None{}

def patternOf(counts: List<&2, KindCount>, +total: Nat) -> Maybe<&2, ErrorPattern>:
  patternOf.enough(Nat.is_le(6n, total), topKind(counts), total)

def patternKey(kind: ErrorKind) -> String:
  match kind:
    case KindConcept{}:
      "review.pattern.kind.concept"
    case KindMethod{}:
      "review.pattern.kind.method"
    case KindExecution{}:
      "review.pattern.kind.execution"
    case KindReading{}:
      "review.pattern.kind.reading"
    case KindRecall{}:
      "review.pattern.kind.recall"
    case KindNone{}:
      ""

def patternText(pattern: ErrorPattern, course: String) -> String:
  match pattern:
    case ErrorPattern{kind, count, total}:
      M.pack(["review.pattern", "days", Nat.show(patternDays()), "n", Nat.show(count), "total", Nat.show(total), "course", course, "kind", patternKey(kind)])
