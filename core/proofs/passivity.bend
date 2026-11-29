import Base
import ../laws/passivity.bend as Laws

def Laws.gate_closed(streak, limit, warned, silenced):
  {==}

def Laws.attempt_resets(streak):
  {==}

def Laws.already_warned(streak, limit, gate, silenced):
  match gate:
    case True{}:
      {==}
    case False{}:
      {==}

def Laws.silenced_session(streak, limit, gate, warned):
  match gate warned:
    case True{} True{}:
      {==}
    case True{} False{}:
      {==}
    case False{} _:
      {==}

def Laws.threshold_at_least_four(raised):
  match raised:
    case True{}:
      {==}
    case False{}:
      {==}

def Laws.dismissal_raises_in_context():
  {==}

def Laws.dismissal_expires():
  {==}
