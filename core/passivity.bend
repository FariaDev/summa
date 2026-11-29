import Base

type AttemptFacts is Data:
  AttemptFacts{image: Bool, notebookChanged: Bool, quiz: Bool, math: Bool, words: Nat}

type Context is Data:
  Exercise{}
  ReviewRedo{}

type Dismissal is Data:
  NoDismissal{}
  Dismissed{day: Nat, raised: Bool}

type RecentDismissals is Data:
  RecentDismissals{today: Nat, exercise: Dismissal, reviewRedo: Dismissal}

def hasAttempt(facts: AttemptFacts) -> Bool:
  match facts:
    case AttemptFacts{image, notebookChanged, quiz, math, words}:
      Bool.or(image, Bool.or(notebookChanged, Bool.or(quiz, Bool.or(math, Nat.is_le(12n, words)))))

def nextStreak(streak: Nat, attempted: Bool) -> Nat:
  match attempted:
    case True{}:
      0n
    case False{}:
      Nat.add(streak, 1n)

def within(+today: Nat, +day: Nat, days: Nat) -> Bool:
  Bool.and(Nat.is_le(day, today), Nat.is_lt(Nat.sub(today, day), days))

def recordDismissal(+today: Nat, previous: Dismissal) -> Dismissal:
  match previous:
    case NoDismissal{}:
      Dismissed{today, False{}}
    case Dismissed{+day, raised}:
      Dismissed{today, Bool.or(within(today, day, 14n), Bool.and(raised, within(today, day, 30n)))}

def threshold.value(raised: Bool) -> Nat:
  match raised:
    case True{}:
      6n
    case False{}:
      4n

def threshold.at(today: Nat, dismissal: Dismissal) -> Nat:
  match dismissal:
    case NoDismissal{}:
      4n
    case Dismissed{day, raised}:
      threshold.value(Bool.and(raised, within(today, day, 30n)))

def threshold(recentDismissals: RecentDismissals, context: Context) -> Nat:
  match recentDismissals context:
    case RecentDismissals{today, exercise, _} Exercise{}:
      threshold.at(today, exercise)
    case RecentDismissals{today, _, redo} ReviewRedo{}:
      threshold.at(today, redo)

def shouldWarn(streak: Nat, limit: Nat, gateOpen: Bool, warnedThisSession: Bool, silenced: Bool) -> Bool:
  Bool.and(gateOpen, Bool.and(Bool.not(warnedThisSession), Bool.and(Bool.not(silenced), Nat.is_le(limit, streak))))
