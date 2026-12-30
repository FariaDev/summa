import Base
import ../passivity.bend as P

law gate_closed:
  for streak: Nat
  for limit: Nat
  for warned: Bool
  for silenced: Bool
  {P.shouldWarn(streak, limit, False{}, warned, silenced) == False{} : Bool}

law attempt_resets:
  for streak: Nat
  {P.nextStreak(streak, True{}) == 0n : Nat}

law already_warned:
  for streak: Nat
  for limit: Nat
  for gate: Bool
  for silenced: Bool
  {P.shouldWarn(streak, limit, gate, True{}, silenced) == False{} : Bool}

law silenced_session:
  for streak: Nat
  for limit: Nat
  for gate: Bool
  for warned: Bool
  {P.shouldWarn(streak, limit, gate, warned, True{}) == False{} : Bool}

law threshold_at_least_four:
  for raised: Bool
  {Nat.is_le(4n, P.threshold.value(raised)) == True{} : Bool}

law dismissal_raises_in_context:
  {P.threshold(P.RecentDismissals{26n, P.recordDismissal(26n, P.recordDismissal(13n, P.NoDismissal{})), P.NoDismissal{}}, P.Exercise{}) == 6n : Nat}

law dismissal_expires:
  {P.threshold(P.RecentDismissals{56n, P.recordDismissal(26n, P.recordDismissal(13n, P.NoDismissal{})), P.NoDismissal{}}, P.Exercise{}) == 4n : Nat}
