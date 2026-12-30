import Base

# ---------------------------------------------------------------------------
# Cor de destaque: a da matéria aberta ou Grafite.
#
# Estado de interface, como o tema: mora no `desk.json` (nunca no
# `config.json`), vale na hora e é lembrado entre aberturas. O host entrega a
# string crua (ou ausência/tipo inválido como `None`) e o núcleo decide.
#
# Violeta saiu: quem o tinha salvo passa para a cor da matéria. Grafite salvo
# continua Grafite. Todo o resto cai no padrão, a cor da matéria.
#
# Os tons são papéis de cor do `style.css`; este núcleo só decide QUAL escolha
# está valendo.
# ---------------------------------------------------------------------------

type Accent is Data:
  AccentSubject{}
  AccentGraphite{}

def accentDefault() -> Accent:
  AccentSubject{}

def accentIf(hit: Bool, found: Accent, rest: Accent) -> Accent:
  match hit:
    case True{}:
      found
    case False{}:
      rest

# Nomes aceitos, em minúsculas e sem espaço. "violet" só se lê; não se grava mais.
def parseAccent(+raw: String, fallback: Accent) -> Accent:
  accentIf(
    String.eq(raw, "graphite"), AccentGraphite{},
    accentIf(
      String.eq(raw, "subject"), AccentSubject{},
      accentIf(String.eq(raw, "violet"), AccentSubject{}, fallback)
    )
  )

def accentOrDefault(value: Maybe<&2, String>, fallback: Accent) -> Accent:
  match value:
    case None{}:
      fallback
    case Some{raw}:
      parseAccent(raw, fallback)

# Quem nunca escolheu (ou tem estado antigo, sem o campo) vê a cor da matéria.
def normalizeAccent(value: Maybe<&2, String>) -> Accent:
  accentOrDefault(value, accentDefault())
