import Base
import ../errorkind.bend as K

law errorkind_order:
  {K.kindsOrder() == [K.KindConcept{}, K.KindMethod{}, K.KindExecution{}, K.KindReading{}, K.KindRecall{}, K.KindNone{}] : List<&2, K.ErrorKind>}

law errorkind_concept:
  {K.kindFromTag(K.kindTag(K.KindConcept{})) == K.KindConcept{} : K.ErrorKind}

law errorkind_method:
  {K.kindFromTag(K.kindTag(K.KindMethod{})) == K.KindMethod{} : K.ErrorKind}

law errorkind_execution:
  {K.kindFromTag(K.kindTag(K.KindExecution{})) == K.KindExecution{} : K.ErrorKind}

law errorkind_reading:
  {K.kindFromTag(K.kindTag(K.KindReading{})) == K.KindReading{} : K.ErrorKind}

law errorkind_recall:
  {K.kindFromTag(K.kindTag(K.KindRecall{})) == K.KindRecall{} : K.ErrorKind}

law errorkind_none:
  {K.kindFromTag(K.kindTag(K.KindNone{})) == K.KindNone{} : K.ErrorKind}

law errorkind_unknown:
  {K.kindFromTag("other") == K.KindNone{} : K.ErrorKind}

law pattern_below_minimum:
  for counts: List<&2, K.KindCount>
  for +total: Nat
  for below: {Nat.is_le(6n, total) == False{} : Bool}
  {K.patternOf(counts, total) == None{} : Maybe<&2, K.ErrorPattern>}

law pattern_ignores_unclassified:
  for +counts: List<&2, K.KindCount>
  for unclassified: Nat
  for +total: Nat
  {K.patternOf(Con{K.KindCount{K.KindNone{}, unclassified}, counts}, total) == K.patternOf(counts, total) : Maybe<&2, K.ErrorPattern>}

law pattern_ignores_outside:
  for +kind: K.ErrorKind
  for +today: Nat
  for +day: Nat
  for outside: {K.inPatternWindow(today, day) == False{} : Bool}
  {K.patternKindAt(kind, today, day) == K.KindNone{} : K.ErrorKind}

law pattern_window_days:
  {K.inPatternWindow(30n, 17n) == True{} : Bool}

law pattern_window_older:
  {K.inPatternWindow(30n, 16n) == False{} : Bool}

law pattern_window_future:
  {K.inPatternWindow(30n, 31n) == False{} : Bool}

law pattern_at_half:
  {K.patternOf([K.KindCount{K.KindExecution{}, 3n}, K.KindCount{K.KindMethod{}, 2n}, K.KindCount{K.KindReading{}, 1n}], 6n) == Some{K.ErrorPattern{K.KindExecution{}, 3n, 6n}} : Maybe<&2, K.ErrorPattern>}

law pattern_tie:
  {K.patternOf([K.KindCount{K.KindExecution{}, 3n}, K.KindCount{K.KindMethod{}, 3n}], 6n) == None{} : Maybe<&2, K.ErrorPattern>}
