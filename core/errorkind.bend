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
