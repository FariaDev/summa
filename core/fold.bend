import Base

# ---------- dobra de acentos pt-BR + caixa ----------

# Um caractere como string de um caractere.
def charStr(c: Char) -> String:
  SCon{c, SNil{}}

def asciiUpper(+code: U32) -> Bool:
  Bool.and(U32.is_ge(code, 65), U32.is_le(code, 90))

# A-Z viram a-z; combinantes não têm caixa.
def foldChar.ascii(code: U32) -> String:
  charStr(Char.from_u32(U32.add(code, 32)))

# Latin-1: NFD (base + marca) seguido de toLowerCase, como o JS faz com
# `normalize("NFD").toLowerCase()` — â = "a" + U+0302, ç = "c" + U+0327 etc.
# Caracteres sem decomposição (×, æ, ß, ð, ÷, ø, þ) passam iguais.
def foldChar.latin(c: Char, code: U32) -> String:
  match code:
    case 192:
      "a\u{0300}"
    case 193:
      "a\u{0301}"
    case 194:
      "a\u{0302}"
    case 195:
      "a\u{0303}"
    case 196:
      "a\u{0308}"
    case 197:
      "a\u{030A}"
    case 198:
      "æ"
    case 199:
      "c\u{0327}"
    case 200:
      "e\u{0300}"
    case 201:
      "e\u{0301}"
    case 202:
      "e\u{0302}"
    case 203:
      "e\u{0308}"
    case 204:
      "i\u{0300}"
    case 205:
      "i\u{0301}"
    case 206:
      "i\u{0302}"
    case 207:
      "i\u{0308}"
    case 208:
      "ð"
    case 209:
      "n\u{0303}"
    case 210:
      "o\u{0300}"
    case 211:
      "o\u{0301}"
    case 212:
      "o\u{0302}"
    case 213:
      "o\u{0303}"
    case 214:
      "o\u{0308}"
    case 216:
      "ø"
    case 217:
      "u\u{0300}"
    case 218:
      "u\u{0301}"
    case 219:
      "u\u{0302}"
    case 220:
      "u\u{0308}"
    case 221:
      "y\u{0301}"
    case 222:
      "þ"
    case 224:
      "a\u{0300}"
    case 225:
      "a\u{0301}"
    case 226:
      "a\u{0302}"
    case 227:
      "a\u{0303}"
    case 228:
      "a\u{0308}"
    case 229:
      "a\u{030A}"
    case 231:
      "c\u{0327}"
    case 232:
      "e\u{0300}"
    case 233:
      "e\u{0301}"
    case 234:
      "e\u{0302}"
    case 235:
      "e\u{0308}"
    case 236:
      "i\u{0300}"
    case 237:
      "i\u{0301}"
    case 238:
      "i\u{0302}"
    case 239:
      "i\u{0308}"
    case 241:
      "n\u{0303}"
    case 242:
      "o\u{0300}"
    case 243:
      "o\u{0301}"
    case 244:
      "o\u{0302}"
    case 245:
      "o\u{0303}"
    case 246:
      "o\u{0308}"
    case 249:
      "u\u{0300}"
    case 250:
      "u\u{0301}"
    case 251:
      "u\u{0302}"
    case 252:
      "u\u{0308}"
    case 253:
      "y\u{0301}"
    case 255:
      "y\u{0308}"
    # Casos gregos/cirílicos gerados por desk/scripts/gerar-casos-dobra.mts — regenerar, não editar à mão.
    case 880:
      "ͱ"
    case 882:
      "ͳ"
    case 886:
      "ͷ"
    case 895:
      "ϳ"
    case 902:
      "α\u{0301}"
    case 904:
      "ε\u{0301}"
    case 905:
      "η\u{0301}"
    case 906:
      "ι\u{0301}"
    case 908:
      "ο\u{0301}"
    case 910:
      "υ\u{0301}"
    case 911:
      "ω\u{0301}"
    case 912:
      "ι\u{0308}\u{0301}"
    case 938:
      "ι\u{0308}"
    case 939:
      "υ\u{0308}"
    case 940:
      "α\u{0301}"
    case 941:
      "ε\u{0301}"
    case 942:
      "η\u{0301}"
    case 943:
      "ι\u{0301}"
    case 944:
      "υ\u{0308}\u{0301}"
    case 962:
      "σ"
    case 970:
      "ι\u{0308}"
    case 971:
      "υ\u{0308}"
    case 972:
      "ο\u{0301}"
    case 973:
      "υ\u{0301}"
    case 974:
      "ω\u{0301}"
    case 975:
      "ϗ"
    case 984:
      "ϙ"
    case 986:
      "ϛ"
    case 988:
      "ϝ"
    case 990:
      "ϟ"
    case 992:
      "ϡ"
    case 994:
      "ϣ"
    case 996:
      "ϥ"
    case 998:
      "ϧ"
    case 1000:
      "ϩ"
    case 1002:
      "ϫ"
    case 1004:
      "ϭ"
    case 1006:
      "ϯ"
    case 1012:
      "θ"
    case 1015:
      "ϸ"
    case 1017:
      "ϲ"
    case 1018:
      "ϻ"
    case 1021:
      "ͻ"
    case 1022:
      "ͼ"
    case 1023:
      "ͽ"
    case 1024:
      "е\u{0300}"
    case 1025:
      "е\u{0308}"
    case 1026:
      "ђ"
    case 1027:
      "г\u{0301}"
    case 1028:
      "є"
    case 1029:
      "ѕ"
    case 1030:
      "і"
    case 1031:
      "і\u{0308}"
    case 1032:
      "ј"
    case 1033:
      "љ"
    case 1034:
      "њ"
    case 1035:
      "ћ"
    case 1036:
      "к\u{0301}"
    case 1037:
      "и\u{0300}"
    case 1038:
      "у\u{0306}"
    case 1039:
      "џ"
    case 1049:
      "и\u{0306}"
    case 1081:
      "и\u{0306}"
    case 1104:
      "е\u{0300}"
    case 1105:
      "е\u{0308}"
    case 1107:
      "г\u{0301}"
    case 1111:
      "і\u{0308}"
    case 1116:
      "к\u{0301}"
    case 1117:
      "и\u{0300}"
    case 1118:
      "у\u{0306}"
    case 1120:
      "ѡ"
    case 1122:
      "ѣ"
    case 1124:
      "ѥ"
    case 1126:
      "ѧ"
    case 1128:
      "ѩ"
    case 1130:
      "ѫ"
    case 1132:
      "ѭ"
    case 1134:
      "ѯ"
    case 1136:
      "ѱ"
    case 1138:
      "ѳ"
    case 1140:
      "ѵ"
    case 1142:
      "ѵ\u{030F}"
    case 1143:
      "ѵ\u{030F}"
    case 1144:
      "ѹ"
    case 1146:
      "ѻ"
    case 1148:
      "ѽ"
    case 1150:
      "ѿ"
    case 1152:
      "ҁ"
    case 1162:
      "ҋ"
    case 1164:
      "ҍ"
    case 1166:
      "ҏ"
    case 1168:
      "ґ"
    case 1170:
      "ғ"
    case 1172:
      "ҕ"
    case 1174:
      "җ"
    case 1176:
      "ҙ"
    case 1178:
      "қ"
    case 1180:
      "ҝ"
    case 1182:
      "ҟ"
    case 1184:
      "ҡ"
    case 1186:
      "ң"
    case 1188:
      "ҥ"
    case 1190:
      "ҧ"
    case 1192:
      "ҩ"
    case 1194:
      "ҫ"
    case 1196:
      "ҭ"
    case 1198:
      "ү"
    case 1200:
      "ұ"
    case 1202:
      "ҳ"
    case 1204:
      "ҵ"
    case 1206:
      "ҷ"
    case 1208:
      "ҹ"
    case 1210:
      "һ"
    case 1212:
      "ҽ"
    case 1214:
      "ҿ"
    case 1216:
      "ӏ"
    case 1217:
      "ж\u{0306}"
    case 1218:
      "ж\u{0306}"
    case 1219:
      "ӄ"
    case 1221:
      "ӆ"
    case 1223:
      "ӈ"
    case 1225:
      "ӊ"
    case 1227:
      "ӌ"
    case 1229:
      "ӎ"
    case 1232:
      "а\u{0306}"
    case 1233:
      "а\u{0306}"
    case 1234:
      "а\u{0308}"
    case 1235:
      "а\u{0308}"
    case 1236:
      "ӕ"
    case 1238:
      "е\u{0306}"
    case 1239:
      "е\u{0306}"
    case 1240:
      "ә"
    case 1242:
      "ә\u{0308}"
    case 1243:
      "ә\u{0308}"
    case 1244:
      "ж\u{0308}"
    case 1245:
      "ж\u{0308}"
    case 1246:
      "з\u{0308}"
    case 1247:
      "з\u{0308}"
    case 1248:
      "ӡ"
    case 1250:
      "и\u{0304}"
    case 1251:
      "и\u{0304}"
    case 1252:
      "и\u{0308}"
    case 1253:
      "и\u{0308}"
    case 1254:
      "о\u{0308}"
    case 1255:
      "о\u{0308}"
    case 1256:
      "ө"
    case 1258:
      "ө\u{0308}"
    case 1259:
      "ө\u{0308}"
    case 1260:
      "э\u{0308}"
    case 1261:
      "э\u{0308}"
    case 1262:
      "у\u{0304}"
    case 1263:
      "у\u{0304}"
    case 1264:
      "у\u{0308}"
    case 1265:
      "у\u{0308}"
    case 1266:
      "у\u{030B}"
    case 1267:
      "у\u{030B}"
    case 1268:
      "ч\u{0308}"
    case 1269:
      "ч\u{0308}"
    case 1270:
      "ӷ"
    case 1272:
      "ы\u{0308}"
    case 1273:
      "ы\u{0308}"
    case 1274:
      "ӻ"
    case 1276:
      "ӽ"
    case 1278:
      "ӿ"
    case _:
      charStr(c)

def foldChar.greekUpper(+code: U32) -> Bool:
  Bool.or(
    Bool.and(U32.is_ge(code, 913), U32.is_le(code, 929)),
    Bool.and(U32.is_ge(code, 931), U32.is_le(code, 937))
  )

def foldChar.cyrillicUpper(+code: U32) -> Bool:
  Bool.or(
    Bool.and(U32.is_ge(code, 1040), U32.is_le(code, 1048)),
    Bool.and(U32.is_ge(code, 1050), U32.is_le(code, 1071))
  )

def foldChar.cyrillic(+c: Char, +code: U32, upper: Bool) -> String:
  match upper:
    case True{}:
      charStr(Char.from_u32(U32.add(code, 32)))
    case False{}:
      foldChar.latin(c, code)

def foldChar.greek(+c: Char, +code: U32, upper: Bool) -> String:
  match upper:
    case True{}:
      charStr(Char.from_u32(U32.add(code, 32)))
    case False{}:
      foldChar.cyrillic(c, code, foldChar.cyrillicUpper(code))

def foldChar.if(+c: Char, +code: U32, upper: Bool) -> String:
  match upper:
    case True{}:
      foldChar.ascii(code)
    case False{}:
      foldChar.greek(c, code, foldChar.greekUpper(code))

def foldChar.go(c: Char, +code: U32) -> String:
  foldChar.if(c, code, asciiUpper(code))

# Um caractere dobrado para a forma NFD + minúscula.
def foldChar(+c: Char) -> String:
  foldChar.go(c, Char.to_u32(c))

# NFD + minúscula, como `name.normalize("NFD").toLowerCase()` do host.
def normalize(s: String) -> String:
  match s:
    case SNil{}:
      SNil{}
    case SCon{h, t}:
      String.append(foldChar(h), normalize(t))

# A agulha (não vazia) aparece no nome? O host de hoje ignora agulha vazia.
def matchesAny.hit(n: String, +needle: String) -> Bool:
  Bool.and(Bool.not(String.is_empty(needle)), String.contains(n, needle))

def matchesAny.any(+n: String, needles: List<String>) -> Bool:
  match needles:
    case Nil{}:
      False{}
    case Con{h, t}:
      Bool.or(matchesAny.hit(n, normalize(h)), matchesAny.any(n, t))

def matchesAny(name: String, needles: List<String>) -> Bool:
  matchesAny.any(normalize(name), needles)

# Branco é mais que o espaço ASCII do String.trim (#662): o núcleo sozinho
# lia pergunta só de NBSP/espaços Unicode como texto. O conjunto é o do
# trim do JavaScript, que as fronteiras JS já aplicam.
def ehBranco.faixa(+code: U32, +lo: U32, +hi: U32) -> Bool:
  Bool.and(U32.is_ge(code, lo), U32.is_le(code, hi))

def ehBranco.contiguos(+code: U32) -> Bool:
  Bool.or(
    ehBranco.faixa(code, 9, 13),
    ehBranco.faixa(code, 8192, 8202)
  )

def ehBranco(+c: Char) -> Bool:
  +u = Char.to_u32(c)
  Bool.or(
    ehBranco.contiguos(u),
    Bool.or(
      Bool.or(U32.is_eq(u, 32), U32.is_eq(u, 160)),
      Bool.or(
        Bool.or(U32.is_eq(u, 5760), U32.is_eq(u, 8232)),
        Bool.or(
          Bool.or(U32.is_eq(u, 8233), U32.is_eq(u, 8239)),
          Bool.or(U32.is_eq(u, 8287), Bool.or(U32.is_eq(u, 12288), U32.is_eq(u, 65279)))
        )
      )
    )
  )

def soBrancos(s: String) -> Bool:
  match s:
    case SNil{}:
      True{}
    case SCon{h, t}:
      Bool.and(ehBranco(h), soBrancos(t))
