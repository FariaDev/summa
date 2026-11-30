import Base
import ../laws/errorkind.bend as Laws
import ../errorkind.bend as K

def Laws.errorkind_order():
  {==}

def Laws.errorkind_concept():
  {==}

def Laws.errorkind_method():
  {==}

def Laws.errorkind_execution():
  {==}

def Laws.errorkind_reading():
  {==}

def Laws.errorkind_recall():
  {==}

def Laws.errorkind_none():
  {==}

def Laws.errorkind_unknown():
  {==}

def Laws.pattern_below_minimum(counts, total, below):
  %Equal.sym(Bool, Nat.is_le(6n, total), False{}, below) : {K.patternOf.enough(_, K.topKind(counts), total) == None{} : Maybe<&2, K.ErrorPattern>}
  {==}

def Laws.pattern_ignores_unclassified(counts, unclassified, total):
  {==}

def Laws.pattern_ignores_outside(kind, today, day, outside):
  %Equal.sym(Bool, K.inPatternWindow(today, day), False{}, outside) : {K.patternKindAt.inside(_, kind) == K.KindNone{} : K.ErrorKind}
  {==}

def Laws.pattern_window_days():
  {==}

def Laws.pattern_window_older():
  {==}

def Laws.pattern_window_future():
  {==}

def Laws.pattern_at_half():
  {==}

def Laws.pattern_tie():
  {==}
