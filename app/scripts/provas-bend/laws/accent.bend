import Base
import ../accent.bend as A

# Contrato da cor de destaque: "subject" e "graphite" valem; "violet", que
# saiu, é lido como a cor da matéria; qualquer outra coisa (ausente, tipo
# errado, caixa diferente, espaço, nome desconhecido) cai no fallback. Os nomes
# são concretos porque String.eq não reduz em String livre.

law accent_default_is_subject:
  {A.accentDefault() == A.AccentSubject{} : A.Accent}

law accent_graphite:
  for fallback: A.Accent
  {A.parseAccent("graphite", fallback) == A.AccentGraphite{} : A.Accent}

law accent_subject:
  for fallback: A.Accent
  {A.parseAccent("subject", fallback) == A.AccentSubject{} : A.Accent}

# Migração: Violeta salvo vira a cor da matéria, qualquer que seja o fallback.
law accent_violet_becomes_subject:
  for fallback: A.Accent
  {A.parseAccent("violet", fallback) == A.AccentSubject{} : A.Accent}

law accent_blue_falls_back:
  for fallback: A.Accent
  {A.parseAccent("blue", fallback) == fallback : A.Accent}

law accent_unknown_falls_back:
  for fallback: A.Accent
  {A.parseAccent("rouge", fallback) == fallback : A.Accent}

law accent_case_sensitive:
  for fallback: A.Accent
  {A.parseAccent("GRAPHITE", fallback) == fallback : A.Accent}

law accent_padded_falls_back:
  for fallback: A.Accent
  {A.parseAccent("graphite ", fallback) == fallback : A.Accent}

law accent_empty_falls_back:
  for fallback: A.Accent
  {A.parseAccent("", fallback) == fallback : A.Accent}

law accent_missing_uses_fallback:
  for fallback: A.Accent
  {A.accentOrDefault(None{}, fallback) == fallback : A.Accent}

law accent_present_is_parsed:
  for fallback: A.Accent
  {A.accentOrDefault(Some{"graphite"}, fallback) == A.AccentGraphite{} : A.Accent}

law accent_never_chosen_is_subject:
  {A.normalizeAccent(None{}) == A.AccentSubject{} : A.Accent}

law accent_garbage_is_subject:
  {A.normalizeAccent(Some{"roxo"}) == A.AccentSubject{} : A.Accent}

law accent_saved_violet_is_subject:
  {A.normalizeAccent(Some{"violet"}) == A.AccentSubject{} : A.Accent}

# Quem usa Grafite continua com Grafite.
law accent_saved_graphite_is_kept:
  {A.normalizeAccent(Some{"graphite"}) == A.AccentGraphite{} : A.Accent}

law accent_saved_subject_is_kept:
  {A.normalizeAccent(Some{"subject"}) == A.AccentSubject{} : A.Accent}
