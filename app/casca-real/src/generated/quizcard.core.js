// GERADO de core/quizcard.bend por `bun core/build.mjs` — não editar à mão.
// core/quizcard.bend
function cmp_new(a, b) {
  return { $: a < b ? "LT" : a === b ? "EQ" : "GT" };
}
var char_new = function char_new(c) {
  return c < 55296 || c >= 57344 && c <= 1114111 ? String.fromCodePoint(c) : String.fromCharCode(56320, c >>> 22, c >>> 11 & 2047, c & 2047);
};
function char_len(s, at = 0) {
  return s[at] === "\uDC00" ? 4 : s.codePointAt(at) > 65535 ? 2 : 1;
}
function char_code(s) {
  return s.length < 4 ? s.codePointAt(0) : (s.charCodeAt(1) << 22 | s.charCodeAt(2) << 11 | s.charCodeAt(3)) >>> 0;
}
function string_contains(s, p) {
  for (let at = 0;at <= s.length; at += char_len(s, at)) {
    if (s.startsWith(p, at)) {
      return true;
    }
  }
  return false;
}
function str_out(s) {
  return s.replace(/\uDC00[^]{3}/gu, "�");
}
function str_in(s) {
  return s.replace(/\p{Cs}/gu, "�");
}
function run_loop(r) {
  while (r !== null && typeof r === "object" && r.$ === "$JMP") {
    r = r.f(r.x);
  }
  return r;
}
function run_lib(f, n) {
  return (...a) => a.length < n ? run_lib((...b) => f(...a, ...b), n - a.length) : run_loop(f(...a));
}
var $0eff = Object.create(null);
var io_file_append = new Set;
function $fold_charStr(_c_0) {
  return _c_0 + "";
}
function $fold_asciiUpper(_code_0) {
  return $Bool_and(_code_0 >= 65, _code_0 <= 90);
}
function $fold_foldChar_ascii(_code_0) {
  return $fold_charStr($$Char_from_u32(_code_0 + 32 >>> 0));
}
function $fold_foldChar_latin(_c_0, _code_0) {
  if (_code_0 == 192) {
    return "à";
  } else if (_code_0 == 1216) {
    return "ӏ";
  } else if ((_code_0 & 127) == 64) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1024) {
    return "ѐ";
  } else if ((_code_0 & 255) == 0) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1152) {
    return "ҁ";
  } else if ((_code_0 & 255) == 128) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 224) {
    return "à";
  } else if (_code_0 == 1248) {
    return "ӡ";
  } else if ((_code_0 & 511) == 224) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 992) {
    return "ϡ";
  } else if ((_code_0 & 511) == 480) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1120) {
    return "ѡ";
  } else if ((_code_0 & 255) == 96) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1184) {
    return "ҡ";
  } else if ((_code_0 & 127) == 32) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 208) {
    return "ð";
  } else if (_code_0 == 1232) {
    return "ӑ";
  } else if ((_code_0 & 255) == 208) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1104) {
    return "ѐ";
  } else if ((_code_0 & 255) == 80) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 912) {
    return "ΐ";
  } else if (_code_0 == 1168) {
    return "ґ";
  } else if ((_code_0 & 127) == 16) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 880) {
    return "ͱ";
  } else if ((_code_0 & 511) == 368) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1136) {
    return "ѱ";
  } else if ((_code_0 & 511) == 112) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1264) {
    return "ӱ";
  } else if ((_code_0 & 255) == 240) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 944) {
    return "ΰ";
  } else if (_code_0 == 1200) {
    return "ұ";
  } else if ((_code_0 & 127) == 48) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 200) {
    return "è";
  } else if ((_code_0 & 127) == 72) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 904) {
    return "έ";
  } else if ((_code_0 & 255) == 136) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1032) {
    return "ј";
  } else if ((_code_0 & 255) == 8) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 232) {
    return "è";
  } else if (_code_0 == 1256) {
    return "ө";
  } else if ((_code_0 & 511) == 232) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1000) {
    return "ϩ";
  } else if ((_code_0 & 511) == 488) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1128) {
    return "ѩ";
  } else if ((_code_0 & 255) == 104) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1192) {
    return "ҩ";
  } else if ((_code_0 & 127) == 40) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 216) {
    return "ø";
  } else if (_code_0 == 1240) {
    return "ә";
  } else if (_code_0 == 984) {
    return "ϙ";
  } else if ((_code_0 & 127) == 88) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1176) {
    return "ҙ";
  } else if ((_code_0 & 127) == 24) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1144) {
    return "ѹ";
  } else if ((_code_0 & 255) == 120) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1272) {
    return "ӹ";
  } else if ((_code_0 & 255) == 248) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1208) {
    return "ҹ";
  } else if ((_code_0 & 127) == 56) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 196) {
    return "ä";
  } else if ((_code_0 & 127) == 68) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1028) {
    return "є";
  } else if ((_code_0 & 127) == 4) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 228) {
    return "ä";
  } else if (_code_0 == 1252) {
    return "ӥ";
  } else if ((_code_0 & 511) == 228) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 996) {
    return "ϥ";
  } else if ((_code_0 & 511) == 484) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1124) {
    return "ѥ";
  } else if ((_code_0 & 255) == 100) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1188) {
    return "ҥ";
  } else if ((_code_0 & 127) == 36) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 212) {
    return "ô";
  } else if (_code_0 == 1236) {
    return "ӕ";
  } else if ((_code_0 & 127) == 84) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1172) {
    return "ҕ";
  } else if ((_code_0 & 127) == 20) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 244) {
    return "ô";
  } else if (_code_0 == 1268) {
    return "ӵ";
  } else if ((_code_0 & 511) == 244) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1012) {
    return "θ";
  } else if ((_code_0 & 511) == 500) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1140) {
    return "ѵ";
  } else if ((_code_0 & 255) == 116) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1204) {
    return "ҵ";
  } else if ((_code_0 & 127) == 52) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 204) {
    return "ì";
  } else if (_code_0 == 972) {
    return "ό";
  } else if ((_code_0 & 127) == 76) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 908) {
    return "ό";
  } else if ((_code_0 & 511) == 396) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1164) {
    return "ҍ";
  } else if ((_code_0 & 511) == 140) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1036) {
    return "ќ";
  } else if ((_code_0 & 255) == 12) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 236) {
    return "ì";
  } else if (_code_0 == 1260) {
    return "ӭ";
  } else if ((_code_0 & 511) == 236) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1004) {
    return "ϭ";
  } else if ((_code_0 & 511) == 492) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1132) {
    return "ѭ";
  } else if ((_code_0 & 255) == 108) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 940) {
    return "ά";
  } else if (_code_0 == 1196) {
    return "ҭ";
  } else if ((_code_0 & 127) == 44) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 220) {
    return "ü";
  } else if (_code_0 == 1244) {
    return "ӝ";
  } else if ((_code_0 & 511) == 220) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 988) {
    return "ϝ";
  } else if ((_code_0 & 511) == 476) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1116) {
    return "ќ";
  } else if ((_code_0 & 255) == 92) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1180) {
    return "ҝ";
  } else if ((_code_0 & 127) == 28) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 252) {
    return "ü";
  } else if (_code_0 == 1276) {
    return "ӽ";
  } else if ((_code_0 & 255) == 252) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1148) {
    return "ѽ";
  } else if ((_code_0 & 255) == 124) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1212) {
    return "ҽ";
  } else if ((_code_0 & 127) == 60) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 194) {
    return "â";
  } else if (_code_0 == 1218) {
    return "ӂ";
  } else if (_code_0 == 962) {
    return "σ";
  } else if ((_code_0 & 127) == 66) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1026) {
    return "ђ";
  } else if ((_code_0 & 127) == 2) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 226) {
    return "â";
  } else if (_code_0 == 1250) {
    return "ӣ";
  } else if ((_code_0 & 511) == 226) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 994) {
    return "ϣ";
  } else if ((_code_0 & 511) == 482) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1122) {
    return "ѣ";
  } else if ((_code_0 & 255) == 98) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1186) {
    return "ң";
  } else if ((_code_0 & 127) == 34) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 210) {
    return "ò";
  } else if (_code_0 == 1234) {
    return "ӓ";
  } else if ((_code_0 & 127) == 82) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1170) {
    return "ғ";
  } else if ((_code_0 & 127) == 18) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 242) {
    return "ò";
  } else if (_code_0 == 1266) {
    return "ӳ";
  } else if ((_code_0 & 255) == 242) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 882) {
    return "ͳ";
  } else if ((_code_0 & 511) == 370) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1138) {
    return "ѳ";
  } else if ((_code_0 & 511) == 114) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1202) {
    return "ҳ";
  } else if ((_code_0 & 127) == 50) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 202) {
    return "ê";
  } else if (_code_0 == 970) {
    return "ϊ";
  } else if ((_code_0 & 127) == 74) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 906) {
    return "ί";
  } else if ((_code_0 & 511) == 394) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1162) {
    return "ҋ";
  } else if ((_code_0 & 511) == 138) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1034) {
    return "њ";
  } else if ((_code_0 & 255) == 10) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 234) {
    return "ê";
  } else if (_code_0 == 1258) {
    return "ӫ";
  } else if ((_code_0 & 511) == 234) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1002) {
    return "ϫ";
  } else if ((_code_0 & 511) == 490) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1130) {
    return "ѫ";
  } else if ((_code_0 & 255) == 106) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 938) {
    return "ϊ";
  } else if (_code_0 == 1194) {
    return "ҫ";
  } else if ((_code_0 & 127) == 42) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 218) {
    return "ú";
  } else if (_code_0 == 1242) {
    return "ӛ";
  } else if (_code_0 == 986) {
    return "ϛ";
  } else if ((_code_0 & 127) == 90) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1178) {
    return "қ";
  } else if ((_code_0 & 127) == 26) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 250) {
    return "ú";
  } else if (_code_0 == 1274) {
    return "ӻ";
  } else if ((_code_0 & 511) == 250) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1018) {
    return "ϻ";
  } else if ((_code_0 & 511) == 506) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1146) {
    return "ѻ";
  } else if ((_code_0 & 255) == 122) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1210) {
    return "һ";
  } else if ((_code_0 & 127) == 58) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 198) {
    return "æ";
  } else if ((_code_0 & 127) == 70) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 902) {
    return "ά";
  } else if ((_code_0 & 255) == 134) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1030) {
    return "і";
  } else if ((_code_0 & 255) == 6) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 998) {
    return "ϧ";
  } else if ((_code_0 & 511) == 486) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1254) {
    return "ӧ";
  } else if ((_code_0 & 511) == 230) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1126) {
    return "ѧ";
  } else if ((_code_0 & 255) == 102) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1190) {
    return "ҧ";
  } else if ((_code_0 & 127) == 38) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 214) {
    return "ö";
  } else if (_code_0 == 1238) {
    return "ӗ";
  } else if ((_code_0 & 127) == 86) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1174) {
    return "җ";
  } else if ((_code_0 & 127) == 22) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 246) {
    return "ö";
  } else if (_code_0 == 1270) {
    return "ӷ";
  } else if ((_code_0 & 255) == 246) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 886) {
    return "ͷ";
  } else if ((_code_0 & 511) == 374) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1142) {
    return "ѷ";
  } else if ((_code_0 & 511) == 118) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1206) {
    return "ҷ";
  } else if ((_code_0 & 127) == 54) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 206) {
    return "î";
  } else if (_code_0 == 974) {
    return "ώ";
  } else if ((_code_0 & 127) == 78) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 910) {
    return "ύ";
  } else if ((_code_0 & 511) == 398) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1166) {
    return "ҏ";
  } else if ((_code_0 & 511) == 142) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1038) {
    return "ў";
  } else if ((_code_0 & 255) == 14) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 238) {
    return "î";
  } else if (_code_0 == 1262) {
    return "ӯ";
  } else if ((_code_0 & 511) == 238) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1006) {
    return "ϯ";
  } else if ((_code_0 & 511) == 494) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1134) {
    return "ѯ";
  } else if ((_code_0 & 255) == 110) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 942) {
    return "ή";
  } else if (_code_0 == 1198) {
    return "ү";
  } else if ((_code_0 & 127) == 46) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 222) {
    return "þ";
  } else if (_code_0 == 1246) {
    return "ӟ";
  } else if ((_code_0 & 511) == 222) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 990) {
    return "ϟ";
  } else if ((_code_0 & 511) == 478) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1118) {
    return "ў";
  } else if ((_code_0 & 255) == 94) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1182) {
    return "ҟ";
  } else if ((_code_0 & 127) == 30) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1022) {
    return "ͼ";
  } else if ((_code_0 & 511) == 510) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1278) {
    return "ӿ";
  } else if ((_code_0 & 511) == 254) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1150) {
    return "ѿ";
  } else if ((_code_0 & 255) == 126) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1214) {
    return "ҿ";
  } else if ((_code_0 & 127) == 62) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 193) {
    return "á";
  } else if (_code_0 == 1217) {
    return "ӂ";
  } else if ((_code_0 & 127) == 65) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1025) {
    return "ё";
  } else if ((_code_0 & 127) == 1) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 225) {
    return "á";
  } else if ((_code_0 & 63) == 33) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 209) {
    return "ñ";
  } else if (_code_0 == 1233) {
    return "ӑ";
  } else if (_code_0 == 1105) {
    return "ё";
  } else if ((_code_0 & 63) == 17) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 241) {
    return "ñ";
  } else if (_code_0 == 1265) {
    return "ӱ";
  } else if ((_code_0 & 63) == 49) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 201) {
    return "é";
  } else if (_code_0 == 1225) {
    return "ӊ";
  } else if ((_code_0 & 127) == 73) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 905) {
    return "ή";
  } else if ((_code_0 & 255) == 137) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1033) {
    return "љ";
  } else if ((_code_0 & 255) == 9) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 233) {
    return "é";
  } else if ((_code_0 & 63) == 41) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 217) {
    return "ù";
  } else if ((_code_0 & 127) == 89) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1049) {
    return "й";
  } else if ((_code_0 & 127) == 25) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 249) {
    return "ù";
  } else if (_code_0 == 1273) {
    return "ӹ";
  } else if (_code_0 == 1017) {
    return "ϲ";
  } else if ((_code_0 & 127) == 121) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1081) {
    return "й";
  } else if ((_code_0 & 127) == 57) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 197) {
    return "å";
  } else if (_code_0 == 1221) {
    return "ӆ";
  } else if ((_code_0 & 127) == 69) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1029) {
    return "ѕ";
  } else if ((_code_0 & 127) == 5) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 229) {
    return "å";
  } else if (_code_0 == 1253) {
    return "ӥ";
  } else if ((_code_0 & 63) == 37) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 213) {
    return "õ";
  } else if ((_code_0 & 63) == 21) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 245) {
    return "õ";
  } else if (_code_0 == 1269) {
    return "ӵ";
  } else if ((_code_0 & 63) == 53) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 205) {
    return "í";
  } else if (_code_0 == 1229) {
    return "ӎ";
  } else if (_code_0 == 973) {
    return "ύ";
  } else if ((_code_0 & 127) == 77) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1037) {
    return "ѝ";
  } else if ((_code_0 & 127) == 13) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 237) {
    return "í";
  } else if (_code_0 == 1261) {
    return "ӭ";
  } else if ((_code_0 & 127) == 109) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 941) {
    return "έ";
  } else if ((_code_0 & 127) == 45) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 221) {
    return "ý";
  } else if (_code_0 == 1245) {
    return "ӝ";
  } else if (_code_0 == 1117) {
    return "ѝ";
  } else if ((_code_0 & 63) == 29) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 253) {
    return "ý";
  } else if (_code_0 == 1021) {
    return "ͻ";
  } else if ((_code_0 & 63) == 61) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 195) {
    return "ã";
  } else if (_code_0 == 1219) {
    return "ӄ";
  } else if ((_code_0 & 127) == 67) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1027) {
    return "ѓ";
  } else if ((_code_0 & 127) == 3) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 227) {
    return "ã";
  } else if (_code_0 == 1251) {
    return "ӣ";
  } else if ((_code_0 & 63) == 35) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 211) {
    return "ó";
  } else if (_code_0 == 1235) {
    return "ӓ";
  } else if (_code_0 == 1107) {
    return "ѓ";
  } else if ((_code_0 & 63) == 19) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 243) {
    return "ó";
  } else if (_code_0 == 1267) {
    return "ӳ";
  } else if ((_code_0 & 63) == 51) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 203) {
    return "ë";
  } else if (_code_0 == 1227) {
    return "ӌ";
  } else if (_code_0 == 971) {
    return "ϋ";
  } else if ((_code_0 & 127) == 75) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1035) {
    return "ћ";
  } else if ((_code_0 & 127) == 11) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 235) {
    return "ë";
  } else if (_code_0 == 1259) {
    return "ӫ";
  } else if ((_code_0 & 127) == 107) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 939) {
    return "ϋ";
  } else if ((_code_0 & 127) == 43) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 219) {
    return "û";
  } else if (_code_0 == 1243) {
    return "ӛ";
  } else if ((_code_0 & 63) == 27) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 251) {
    return "û";
  } else if ((_code_0 & 63) == 59) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 199) {
    return "ç";
  } else if (_code_0 == 1223) {
    return "ӈ";
  } else if ((_code_0 & 127) == 71) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1031) {
    return "ї";
  } else if ((_code_0 & 127) == 7) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 231) {
    return "ç";
  } else if (_code_0 == 1255) {
    return "ӧ";
  } else if ((_code_0 & 63) == 39) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1015) {
    return "ϸ";
  } else if (_code_0 == 1143) {
    return "ѷ";
  } else if ((_code_0 & 63) == 55) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1111) {
    return "ї";
  } else if (_code_0 == 1239) {
    return "ӗ";
  } else if ((_code_0 & 63) == 23) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 207) {
    return "ï";
  } else if (_code_0 == 975) {
    return "ϗ";
  } else if ((_code_0 & 127) == 79) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 911) {
    return "ώ";
  } else if ((_code_0 & 255) == 143) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1039) {
    return "џ";
  } else if ((_code_0 & 255) == 15) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 239) {
    return "ï";
  } else if (_code_0 == 1263) {
    return "ӯ";
  } else if ((_code_0 & 127) == 111) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 943) {
    return "ί";
  } else if ((_code_0 & 127) == 47) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 255) {
    return "ÿ";
  } else if (_code_0 == 1023) {
    return "ͽ";
  } else if (_code_0 == 895) {
    return "ϳ";
  } else if ((_code_0 & 63) == 63) {
    return $fold_charStr(_c_0);
  } else if (_code_0 == 1247) {
    return "ӟ";
  } else {
    return $fold_charStr(_c_0);
  }
}
function $fold_foldChar_greekUpper(_code_0) {
  const _x_0 = $$Bool_and(_code_0 >= 913, _code_0 <= 929);
  const _x_1 = $$Bool_and(_code_0 >= 931, _code_0 <= 937);
  return _x_0 || _x_1;
}
function $fold_foldChar_cyrillicUpper(_code_0) {
  const _x_0 = $$Bool_and(_code_0 >= 1040, _code_0 <= 1048);
  const _x_1 = $$Bool_and(_code_0 >= 1050, _code_0 <= 1071);
  return _x_0 || _x_1;
}
function $fold_foldChar_cyrillic(_c_0, _code_0, _upper_0) {
  if (_upper_0) {
    return $fold_charStr($$Char_from_u32(_code_0 + 32 >>> 0));
  } else {
    return $fold_foldChar_latin(_c_0, _code_0);
  }
}
function $fold_foldChar_greek(_c_0, _code_0, _upper_0) {
  if (_upper_0) {
    return $fold_charStr($$Char_from_u32(_code_0 + 32 >>> 0));
  } else {
    return $fold_foldChar_cyrillic(_c_0, _code_0, $$fold_foldChar_cyrillicUpper(_code_0));
  }
}
function $fold_foldChar_if(_c_0, _code_0, _upper_0) {
  if (_upper_0) {
    return $fold_foldChar_ascii(_code_0);
  } else {
    return $fold_foldChar_greek(_c_0, _code_0, $$fold_foldChar_greekUpper(_code_0));
  }
}
function $fold_foldChar_go(_c_0, _code_0) {
  return $fold_foldChar_if(_c_0, _code_0, $$fold_asciiUpper(_code_0));
}
function $fold_foldChar(_c_0) {
  return $fold_foldChar_go(_c_0, $$Char_to_u32(_c_0));
}
function $fold_normalize(_s_0) {
  if (_s_0 === "") {
    return "";
  } else {
    const _h_0 = _s_0.slice(0, char_len(_s_0));
    const _t_0 = _s_0.slice(char_len(_s_0));
    const _x_0 = $$fold_foldChar(_h_0);
    const _x_1 = $$fold_normalize(_t_0);
    return _x_0 + _x_1;
  }
}
function $fold_matchesAny_hit(_n_0, _needle_0) {
  return $Bool_and($$Bool_not($$String_is_empty(_needle_0)), string_contains(_n_0, _needle_0));
}
function $fold_matchesAny_any(_n_0, _needles_0) {
  if (_needles_0.$ === "Nil") {
    return false;
  } else {
    const _h_0 = _needles_0["head"];
    const _t_0 = _needles_0["tail"];
    const _x_0 = $$fold_matchesAny_hit(_n_0, $$fold_normalize(_h_0));
    const _x_1 = $$fold_matchesAny_any(_n_0, _t_0);
    return _x_0 || _x_1;
  }
}
function $fold_matchesAny(_name_0, _needles_0) {
  return $fold_matchesAny_any($$fold_normalize(_name_0), _needles_0);
}
function $fold_ehBranco_faixa(_code_0, _lo_0, _hi_0) {
  return $Bool_and(_code_0 >= _lo_0, _code_0 <= _hi_0);
}
function $fold_ehBranco_contiguos(_code_0) {
  const _x_0 = $$fold_ehBranco_faixa(_code_0, 9, 13);
  const _x_1 = $$fold_ehBranco_faixa(_code_0, 8192, 8202);
  return _x_0 || _x_1;
}
function $fold_ehBranco(_c_0) {
  const _u_0 = $$Char_to_u32(_c_0);
  const _x_0 = _u_0 === 32;
  const _x_1 = _u_0 === 160;
  const _x_2 = _u_0 === 5760;
  const _x_3 = _u_0 === 8232;
  const _x_4 = _u_0 === 8233;
  const _x_5 = _u_0 === 8239;
  const _x_6 = _u_0 === 12288;
  const _x_7 = _u_0 === 65279;
  const _x_8 = _u_0 === 8287;
  const _x_9 = _x_6 || _x_7;
  const _x_10 = _x_4 || _x_5;
  const _x_11 = _x_8 || _x_9;
  const _x_12 = _x_2 || _x_3;
  const _x_13 = _x_10 || _x_11;
  const _x_14 = _x_0 || _x_1;
  const _x_15 = _x_12 || _x_13;
  const _x_16 = $$fold_ehBranco_contiguos(_u_0);
  const _x_17 = _x_14 || _x_15;
  return _x_16 || _x_17;
}
function $fold_soBrancos(_s_0) {
  if (_s_0 === "") {
    return true;
  } else {
    const _h_0 = _s_0.slice(0, char_len(_s_0));
    const _t_0 = _s_0.slice(char_len(_s_0));
    return $Bool_and($$fold_ehBranco(_h_0), $$fold_soBrancos(_t_0));
  }
}
function $textoIgual(_a_0, _b_0) {
  return $String_eq($$String_to_lower(_a_0), $$String_to_lower(_b_0));
}
function $alternativaRepetida(_x_0, _xs_0) {
  if (_xs_0.$ === "Nil") {
    return false;
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    const _x_1 = $$textoIgual(_x_0, _h_0);
    const _x_2 = $$alternativaRepetida(_x_0, _t_0);
    return _x_1 || _x_2;
  }
}
function $alternativasValidas(_xs_0) {
  if (_xs_0.$ === "Nil") {
    return true;
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    return $Bool_and($$Bool_not($$fold_soBrancos(_h_0)), $$Bool_and($$Bool_not($$alternativaRepetida(_h_0, _t_0)), $$alternativasValidas(_t_0)));
  }
}
function $cartaoValido(_opcoes_0, _certa_0) {
  return $Bool_and($$alternativasValidas(_opcoes_0), $$alternativaRepetida(_certa_0, _opcoes_0));
}
function $alternativaExataRepetida(_x_0, _xs_0) {
  if (_xs_0.$ === "Nil") {
    return false;
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    const _x_1 = $$String_eq(_x_0, _h_0);
    const _x_2 = $$alternativaExataRepetida(_x_0, _t_0);
    return _x_1 || _x_2;
  }
}
function $alternativasExatasValidas(_xs_0) {
  if (_xs_0.$ === "Nil") {
    return true;
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    return $Bool_and($$Bool_not($$fold_soBrancos(_h_0)), $$Bool_and($$Bool_not($$alternativaExataRepetida(_h_0, _t_0)), $$alternativasExatasValidas(_t_0)));
  }
}
function $mesmoComprimento($0, $1) {
  for (;; ) {
    {
      const _xs_0 = $0;
      const _ys_0 = $1;
      if (_xs_0.$ === "Nil") {
        if (_ys_0.$ === "Nil") {
          return true;
        } else {
          return false;
        }
      } else {
        const _t_0 = _xs_0["tail"];
        if (_ys_0.$ === "Con") {
          const _fs_0 = _ys_0["tail"];
          $0 = _t_0;
          $1 = _fs_0;
          continue;
        } else {
          return false;
        }
      }
    }
  }
}
function $cartaoValidoComRotulos(_rotulos_0, _valores_0, _certa_0) {
  return $Bool_and($$mesmoComprimento(_rotulos_0, _valores_0), $$Bool_and($$alternativasExatasValidas(_rotulos_0), $$Bool_and($$alternativasExatasValidas(_valores_0), $$alternativaExataRepetida(_certa_0, _valores_0))));
}
function $newCard() {
  return { $: "Card", answered: false, correct: false, dismissed: false, send: { $: "SendState.NotSent" }, choice: "" };
}
function $sendIsSent(_send_0) {
  if (_send_0.$ === "SendState.Sent") {
    return true;
  } else if (_send_0.$ === "SendState.Sending") {
    return true;
  } else {
    return false;
  }
}
function $revealAllowed(_card_0) {
  const _answered_0 = _card_0["answered"];
  return _answered_0;
}
function $isSent(_card_0) {
  const _send_0 = _card_0["send"];
  return $sendIsSent(_send_0);
}
function $sendNameOf(_send_0) {
  if (_send_0.$ === "SendState.NotSent") {
    return "notSent";
  } else if (_send_0.$ === "SendState.Sending") {
    return "sending";
  } else {
    return "sent";
  }
}
function $sendName(_card_0) {
  const _send_0 = _card_0["send"];
  return $sendNameOf(_send_0);
}
function $answerBySend(_send_0, _answered_0, _correctOld_0, _dismissed_0, _choiceOld_0, _choice_0, _correct_0) {
  if (_send_0.$ === "SendState.Sent") {
    return { $: "Card", answered: _answered_0, correct: _correctOld_0, dismissed: _dismissed_0, send: { $: "SendState.Sent" }, choice: _choiceOld_0 };
  } else if (_send_0.$ === "SendState.Sending") {
    return { $: "Card", answered: _answered_0, correct: _correctOld_0, dismissed: _dismissed_0, send: { $: "SendState.Sending" }, choice: _choiceOld_0 };
  } else {
    if (_answered_0) {
      return { $: "Card", answered: true, correct: _correctOld_0, dismissed: _dismissed_0, send: { $: "SendState.NotSent" }, choice: _choiceOld_0 };
    } else {
      return { $: "Card", answered: true, correct: _correct_0, dismissed: _dismissed_0, send: { $: "SendState.NotSent" }, choice: _choice_0 };
    }
  }
}
function $answerCard(_card_0, _choice_0, _correct_0) {
  const _answered_0 = _card_0["answered"];
  const _correctOld_0 = _card_0["correct"];
  const _dismissed_0 = _card_0["dismissed"];
  const _send_0 = _card_0["send"];
  const _choiceOld_0 = _card_0["choice"];
  return $answerBySend(_send_0, _answered_0, _correctOld_0, _dismissed_0, _choiceOld_0, _choice_0, _correct_0);
}
function $concludeIfFree(_correct_0, _choice_0, _dismissed_0, _answered_0) {
  if (_dismissed_0) {
    return { $: "Conclude.Dismissed" };
  } else {
    if (!_answered_0) {
      return { $: "Conclude.NeedsAnswer" };
    } else {
      return { $: "Conclude.Start", card: { $: "Card", answered: true, correct: _correct_0, dismissed: false, send: { $: "SendState.Sending" }, choice: _choice_0 } };
    }
  }
}
function $concludeBySend(_send_0, _correct_0, _choice_0, _dismissed_0, _answered_0) {
  if (_send_0.$ === "SendState.Sent") {
    return { $: "Conclude.Already" };
  } else if (_send_0.$ === "SendState.Sending") {
    return { $: "Conclude.Already" };
  } else {
    return $concludeIfFree(_correct_0, _choice_0, _dismissed_0, _answered_0);
  }
}
function $concludeCard(_card_0) {
  const _answered_0 = _card_0["answered"];
  const _correct_0 = _card_0["correct"];
  const _dismissed_0 = _card_0["dismissed"];
  const _send_0 = _card_0["send"];
  const _choice_0 = _card_0["choice"];
  return $concludeBySend(_send_0, _correct_0, _choice_0, _dismissed_0, _answered_0);
}
function $confirmBySend(_send_0, _answered_0, _correct_0, _dismissed_0, _choice_0) {
  if (_send_0.$ === "SendState.Sending") {
    return { $: "Card", answered: _answered_0, correct: _correct_0, dismissed: _dismissed_0, send: { $: "SendState.Sent" }, choice: _choice_0 };
  } else if (_send_0.$ === "SendState.Sent") {
    return { $: "Card", answered: _answered_0, correct: _correct_0, dismissed: _dismissed_0, send: { $: "SendState.Sent" }, choice: _choice_0 };
  } else {
    return { $: "Card", answered: _answered_0, correct: _correct_0, dismissed: _dismissed_0, send: { $: "SendState.NotSent" }, choice: _choice_0 };
  }
}
function $confirmSend(_card_0) {
  const _answered_0 = _card_0["answered"];
  const _correct_0 = _card_0["correct"];
  const _dismissed_0 = _card_0["dismissed"];
  const _send_0 = _card_0["send"];
  const _choice_0 = _card_0["choice"];
  return $confirmBySend(_send_0, _answered_0, _correct_0, _dismissed_0, _choice_0);
}
function $abortIfProven(_answered_0, _correct_0, _dismissed_0, _choice_0, _provenNotSent_0) {
  if (_provenNotSent_0) {
    return { $: "Card", answered: _answered_0, correct: _correct_0, dismissed: _dismissed_0, send: { $: "SendState.NotSent" }, choice: _choice_0 };
  } else {
    return { $: "Card", answered: _answered_0, correct: _correct_0, dismissed: _dismissed_0, send: { $: "SendState.Sending" }, choice: _choice_0 };
  }
}
function $abortBySend(_send_0, _answered_0, _correct_0, _dismissed_0, _choice_0, _provenNotSent_0) {
  if (_send_0.$ === "SendState.Sending") {
    return $abortIfProven(_answered_0, _correct_0, _dismissed_0, _choice_0, _provenNotSent_0);
  } else if (_send_0.$ === "SendState.Sent") {
    return { $: "Card", answered: _answered_0, correct: _correct_0, dismissed: _dismissed_0, send: { $: "SendState.Sent" }, choice: _choice_0 };
  } else {
    return { $: "Card", answered: _answered_0, correct: _correct_0, dismissed: _dismissed_0, send: { $: "SendState.NotSent" }, choice: _choice_0 };
  }
}
function $abortSend(_card_0, _provenNotSent_0) {
  const _answered_0 = _card_0["answered"];
  const _correct_0 = _card_0["correct"];
  const _dismissed_0 = _card_0["dismissed"];
  const _send_0 = _card_0["send"];
  const _choice_0 = _card_0["choice"];
  return $abortBySend(_send_0, _answered_0, _correct_0, _dismissed_0, _choice_0, _provenNotSent_0);
}
function $dismissCard(_card_0) {
  const _answered_0 = _card_0["answered"];
  const _correct_0 = _card_0["correct"];
  const _send_0 = _card_0["send"];
  const _choice_0 = _card_0["choice"];
  return { $: "Card", answered: _answered_0, correct: _correct_0, dismissed: true, send: _send_0, choice: _choice_0 };
}
function $Bool_and(_a_0, _b_0) {
  if (!_a_0) {
    return false;
  } else {
    return _b_0;
  }
}
function $Char_from_u32(_x_0) {
  return char_new(_x_0);
}
function $Char_to_u32(_c_0) {
  const _x_0 = char_code(_c_0);
  return _x_0;
}
function $Bool_not(_b_0) {
  if (!_b_0) {
    return true;
  } else {
    return false;
  }
}
function $String_is_empty(_s_0) {
  if (_s_0 === "") {
    return true;
  } else {
    return false;
  }
}
function $String_eq(_a_0, _b_0) {
  return $Cmp_is_eq($$String_order(_a_0, _b_0));
}
function $String_to_lower(_s_0) {
  if (_s_0 === "") {
    return "";
  } else {
    const _h_0 = _s_0.slice(0, char_len(_s_0));
    const _t_0 = _s_0.slice(char_len(_s_0));
    return $$Char_to_lower(_h_0) + $$String_to_lower(_t_0);
  }
}
function $Cmp_is_eq(_c_0) {
  if (_c_0.$ === "EQ") {
    return true;
  } else {
    return false;
  }
}
function $String_order(_a_0, _b_0) {
  return $String_order_go(_a_0, _b_0, { $: "EQ" });
}
function $Char_to_lower(_c_0) {
  const _x_0 = char_code(_c_0);
  const _x_1 = $$Bool_to_u32($$Char_is_upper(_c_0));
  const _x_2 = Math.imul(_x_1, 32) >>> 0;
  return char_new(_x_0 + _x_2 >>> 0);
}
function $String_order_go($0, $1, $2) {
  for (;; ) {
    {
      const _a_0 = $0;
      const _b_0 = $1;
      const _c_0 = $2;
      if (_a_0 === "") {
        if (_b_0 !== "") {
          if (_c_0.$ === "EQ") {
            return { $: "LT" };
          } else {
            return _c_0;
          }
        } else {
          return _c_0;
        }
      } else {
        const _t_1 = _a_0.slice(0, char_len(_a_0));
        const _x_0 = char_code(_t_1);
        const _t_2 = _a_0.slice(char_len(_a_0));
        if (_b_0 === "") {
          if (_c_0.$ === "EQ") {
            return { $: "GT" };
          } else {
            return _c_0;
          }
        } else {
          const _t_3 = _b_0.slice(0, char_len(_b_0));
          const _y_0 = char_code(_t_3);
          const _t2_0 = _b_0.slice(char_len(_b_0));
          if (_c_0.$ === "EQ") {
            $0 = _t_2;
            $1 = _t2_0;
            $2 = cmp_new(_x_0, _y_0);
            continue;
          } else {
            return _c_0;
          }
        }
      }
    }
  }
}
function $Bool_to_u32(_b_0) {
  if (!_b_0) {
    return 0;
  } else {
    return 1;
  }
}
function $Char_is_upper(_c_0) {
  const _x_0 = char_code(_c_0);
  return $Bool_and(_x_0 >= 65, _x_0 <= 90);
}
var $$Char_from_u32 = $Char_from_u32;
var $$Bool_and = $Bool_and;
var $$fold_foldChar_cyrillicUpper = $fold_foldChar_cyrillicUpper;
var $$fold_foldChar_greekUpper = $fold_foldChar_greekUpper;
var $$fold_asciiUpper = $fold_asciiUpper;
var $$Char_to_u32 = $Char_to_u32;
var $$fold_foldChar = $fold_foldChar;
var $$fold_normalize = $fold_normalize;
var $$String_is_empty = $String_is_empty;
var $$Bool_not = $Bool_not;
var $$fold_matchesAny_hit = $fold_matchesAny_hit;
var $$fold_matchesAny_any = $fold_matchesAny_any;
var $$fold_ehBranco_faixa = $fold_ehBranco_faixa;
var $$fold_ehBranco_contiguos = $fold_ehBranco_contiguos;
var $$fold_ehBranco = $fold_ehBranco;
var $$fold_soBrancos = $fold_soBrancos;
var $$String_to_lower = $String_to_lower;
var $$textoIgual = $textoIgual;
var $$alternativaRepetida = $alternativaRepetida;
var $$alternativasValidas = $alternativasValidas;
var $$String_eq = $String_eq;
var $$alternativaExataRepetida = $alternativaExataRepetida;
var $$alternativasExatasValidas = $alternativasExatasValidas;
var $$mesmoComprimento = $mesmoComprimento;
var $$String_order = $String_order;
var $$Char_to_lower = $Char_to_lower;
var $$Char_is_upper = $Char_is_upper;
var $$Bool_to_u32 = $Bool_to_u32;
var quizcard_default = {
  "fold:charStr": run_lib((a0) => str_out(run_loop($fold_charStr(str_in(a0)))), 1),
  "fold:asciiUpper": run_lib((a0) => run_loop($fold_asciiUpper(a0)), 1),
  "fold:foldChar.ascii": run_lib((a0) => str_out(run_loop($fold_foldChar_ascii(a0))), 1),
  "fold:foldChar.latin": run_lib((a0, a1) => str_out(run_loop($fold_foldChar_latin(str_in(a0), a1))), 2),
  "fold:foldChar.greekUpper": run_lib((a0) => run_loop($fold_foldChar_greekUpper(a0)), 1),
  "fold:foldChar.cyrillicUpper": run_lib((a0) => run_loop($fold_foldChar_cyrillicUpper(a0)), 1),
  "fold:foldChar.cyrillic": run_lib((a0, a1, a2) => str_out(run_loop($fold_foldChar_cyrillic(str_in(a0), a1, a2))), 3),
  "fold:foldChar.greek": run_lib((a0, a1, a2) => str_out(run_loop($fold_foldChar_greek(str_in(a0), a1, a2))), 3),
  "fold:foldChar.if": run_lib((a0, a1, a2) => str_out(run_loop($fold_foldChar_if(str_in(a0), a1, a2))), 3),
  "fold:foldChar.go": run_lib((a0, a1) => str_out(run_loop($fold_foldChar_go(str_in(a0), a1))), 2),
  "fold:foldChar": run_lib((a0) => str_out(run_loop($fold_foldChar(str_in(a0)))), 1),
  "fold:normalize": run_lib((a0) => str_out(run_loop($fold_normalize(str_in(a0)))), 1),
  "fold:matchesAny.hit": run_lib((a0, a1) => run_loop($fold_matchesAny_hit(str_in(a0), str_in(a1))), 2),
  "fold:matchesAny.any": run_lib((a0, a1) => run_loop($fold_matchesAny_any(str_in(a0), a1)), 2),
  "fold:matchesAny": run_lib((a0, a1) => run_loop($fold_matchesAny(str_in(a0), a1)), 2),
  "fold:ehBranco.faixa": run_lib((a0, a1, a2) => run_loop($fold_ehBranco_faixa(a0, a1, a2)), 3),
  "fold:ehBranco.contiguos": run_lib((a0) => run_loop($fold_ehBranco_contiguos(a0)), 1),
  "fold:ehBranco": run_lib((a0) => run_loop($fold_ehBranco(str_in(a0))), 1),
  "fold:soBrancos": run_lib((a0) => run_loop($fold_soBrancos(str_in(a0))), 1),
  textoIgual: run_lib((a0, a1) => run_loop($textoIgual(str_in(a0), str_in(a1))), 2),
  alternativaRepetida: run_lib((a0, a1) => run_loop($alternativaRepetida(str_in(a0), a1)), 2),
  alternativasValidas: run_lib((a0) => run_loop($alternativasValidas(a0)), 1),
  cartaoValido: run_lib((a0, a1) => run_loop($cartaoValido(a0, str_in(a1))), 2),
  alternativaExataRepetida: run_lib((a0, a1) => run_loop($alternativaExataRepetida(str_in(a0), a1)), 2),
  alternativasExatasValidas: run_lib((a0) => run_loop($alternativasExatasValidas(a0)), 1),
  mesmoComprimento: run_lib((a0, a1) => run_loop($mesmoComprimento(a0, a1)), 2),
  cartaoValidoComRotulos: run_lib((a0, a1, a2) => run_loop($cartaoValidoComRotulos(a0, a1, str_in(a2))), 3),
  newCard: run_lib(() => run_loop($newCard()), 0),
  sendIsSent: run_lib((a0) => run_loop($sendIsSent(a0)), 1),
  revealAllowed: run_lib((a0) => run_loop($revealAllowed(a0)), 1),
  isSent: run_lib((a0) => run_loop($isSent(a0)), 1),
  sendNameOf: run_lib((a0) => str_out(run_loop($sendNameOf(a0))), 1),
  sendName: run_lib((a0) => str_out(run_loop($sendName(a0))), 1),
  answerBySend: run_lib((a0, a1, a2, a3, a4, a5, a6) => run_loop($answerBySend(a0, a1, a2, a3, str_in(a4), str_in(a5), a6)), 7),
  answerCard: run_lib((a0, a1, a2) => run_loop($answerCard(a0, str_in(a1), a2)), 3),
  concludeIfFree: run_lib((a0, a1, a2, a3) => run_loop($concludeIfFree(a0, str_in(a1), a2, a3)), 4),
  concludeBySend: run_lib((a0, a1, a2, a3, a4) => run_loop($concludeBySend(a0, a1, str_in(a2), a3, a4)), 5),
  concludeCard: run_lib((a0) => run_loop($concludeCard(a0)), 1),
  confirmBySend: run_lib((a0, a1, a2, a3, a4) => run_loop($confirmBySend(a0, a1, a2, a3, str_in(a4))), 5),
  confirmSend: run_lib((a0) => run_loop($confirmSend(a0)), 1),
  abortIfProven: run_lib((a0, a1, a2, a3, a4) => run_loop($abortIfProven(a0, a1, a2, str_in(a3), a4)), 5),
  abortBySend: run_lib((a0, a1, a2, a3, a4, a5) => run_loop($abortBySend(a0, a1, a2, a3, str_in(a4), a5)), 6),
  abortSend: run_lib((a0, a1) => run_loop($abortSend(a0, a1)), 2),
  dismissCard: run_lib((a0) => run_loop($dismissCard(a0)), 1)
};
export {
  quizcard_default as default
};
