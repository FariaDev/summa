// GERADO de core/treino.bend por `bun core/build.mjs` — não editar à mão.
// core/treino.bend
function cmp_new(a, b) {
  return { $: a < b ? "LT" : a === b ? "EQ" : "GT" };
}
function nat_divmod(a, b) {
  return b === 0 ? { $: "Tuple", fst: 0, snd: a } : { $: "Tuple", fst: Math.trunc(a / b), snd: a % b };
}
function nat_chk(n) {
  if (n > 281474976710655) {
    throw "bend: a Nat past the largest immediate 2^48-1";
  }
  return n;
}
function nat_in(n) {
  if (!Number.isInteger(n) || n < 0 || n > 2 ** 53) {
    throw "bend: expected a Nat host number: an integer from 0 to 2^53";
  }
  return n;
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
function $msg_mark() {
  return "";
}
function $msg_sep() {
  return "";
}
function $msg_esc() {
  return "";
}
function $msg_charStr(_c_0) {
  return _c_0 + "";
}
function $msg_escapeChar_go(_c_0, _code_0) {
  if (_code_0 == 57344) {
    const _x_0 = $$msg_esc();
    const _x_1 = $$msg_mark();
    return _x_0 + _x_1;
  } else if ((_code_0 & 3) == 0) {
    return $msg_charStr(_c_0);
  } else if (_code_0 == 57346) {
    const _x_2 = $$msg_esc();
    const _x_3 = $$msg_esc();
    return _x_2 + _x_3;
  } else if ((_code_0 & 3) == 2) {
    return $msg_charStr(_c_0);
  } else if (_code_0 == 57345) {
    const _x_4 = $$msg_esc();
    const _x_5 = $$msg_sep();
    return _x_4 + _x_5;
  } else {
    return $msg_charStr(_c_0);
  }
}
function $msg_escapeChar(_c_0) {
  return $msg_escapeChar_go(_c_0, $$Char_to_u32(_c_0));
}
function $msg_escapeGo($0, $1) {
  for (;; ) {
    {
      const _s_0 = $0;
      const _acc_0 = $1;
      if (_s_0 === "") {
        return $String_reverse(_acc_0);
      } else {
        const _h_0 = _s_0.slice(0, char_len(_s_0));
        const _t_0 = _s_0.slice(char_len(_s_0));
        const _x_0 = $$String_reverse($$msg_escapeChar(_h_0));
        $0 = _t_0;
        $1 = _x_0 + _acc_0;
        continue;
      }
    }
  }
}
function $msg_escape(_s_0) {
  return $msg_escapeGo(_s_0, "");
}
function $msg_escapeParts(_parts_0) {
  if (_parts_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _parts_0["head"];
    const _t_0 = _parts_0["tail"];
    return { $: "Con", head: $$msg_escape(_h_0), tail: $$msg_escapeParts(_t_0) };
  }
}
function $msg_pack(_parts_0) {
  const _x_0 = $$msg_mark();
  const _x_1 = $$String_join($$msg_escapeParts(_parts_0), $$msg_sep());
  return _x_0 + _x_1;
}
function $msg_msg(_key_0) {
  return $msg_pack({ $: "Con", head: _key_0, tail: { $: "Nil" } });
}
function $msg_msg1(_key_0, _n1_0, _v1_0) {
  return $msg_pack({ $: "Con", head: _key_0, tail: { $: "Con", head: _n1_0, tail: { $: "Con", head: _v1_0, tail: { $: "Nil" } } } });
}
function $msg_msg2(_key_0, _n1_0, _v1_0, _n2_0, _v2_0) {
  return $msg_pack({ $: "Con", head: _key_0, tail: { $: "Con", head: _n1_0, tail: { $: "Con", head: _v1_0, tail: { $: "Con", head: _n2_0, tail: { $: "Con", head: _v2_0, tail: { $: "Nil" } } } } } });
}
function $msg_msg3(_key_0, _n1_0, _v1_0, _n2_0, _v2_0, _n3_0, _v3_0) {
  return $msg_pack({ $: "Con", head: _key_0, tail: { $: "Con", head: _n1_0, tail: { $: "Con", head: _v1_0, tail: { $: "Con", head: _n2_0, tail: { $: "Con", head: _v2_0, tail: { $: "Con", head: _n3_0, tail: { $: "Con", head: _v3_0, tail: { $: "Nil" } } } } } } } });
}
function $msg_msg4(_key_0, _n1_0, _v1_0, _n2_0, _v2_0, _n3_0, _v3_0, _n4_0, _v4_0) {
  return $msg_pack({ $: "Con", head: _key_0, tail: { $: "Con", head: _n1_0, tail: { $: "Con", head: _v1_0, tail: { $: "Con", head: _n2_0, tail: { $: "Con", head: _v2_0, tail: { $: "Con", head: _n3_0, tail: { $: "Con", head: _v3_0, tail: { $: "Con", head: _n4_0, tail: { $: "Con", head: _v4_0, tail: { $: "Nil" } } } } } } } } } });
}
function $msg_isMsg(_s_0) {
  return $String_starts_with(_s_0, $$msg_mark());
}
function $errorkind_kindTag(_kind_0) {
  if (_kind_0.$ === "KindConcept") {
    return "concept";
  } else if (_kind_0.$ === "KindMethod") {
    return "method";
  } else if (_kind_0.$ === "KindExecution") {
    return "execution";
  } else if (_kind_0.$ === "KindReading") {
    return "reading";
  } else if (_kind_0.$ === "KindRecall") {
    return "recall";
  } else {
    return "none";
  }
}
function $errorkind_kindLabel(_kind_0) {
  if (_kind_0.$ === "KindConcept") {
    return $msg_msg("review.kind.concept");
  } else if (_kind_0.$ === "KindMethod") {
    return $msg_msg("review.kind.method");
  } else if (_kind_0.$ === "KindExecution") {
    return $msg_msg("review.kind.execution");
  } else if (_kind_0.$ === "KindReading") {
    return $msg_msg("review.kind.reading");
  } else if (_kind_0.$ === "KindRecall") {
    return $msg_msg("review.kind.recall");
  } else {
    return $msg_msg("review.kind.none");
  }
}
function $errorkind_kindsOrder() {
  return { $: "Con", head: { $: "KindConcept" }, tail: { $: "Con", head: { $: "KindMethod" }, tail: { $: "Con", head: { $: "KindExecution" }, tail: { $: "Con", head: { $: "KindReading" }, tail: { $: "Con", head: { $: "KindRecall" }, tail: { $: "Con", head: { $: "KindNone" }, tail: { $: "Nil" } } } } } } };
}
function $errorkind_findKind_match(_found_0, _kind_0, _rest_0) {
  if (_found_0) {
    return _kind_0;
  } else {
    return _rest_0;
  }
}
function $errorkind_findKind(_kinds_0, _tag_0) {
  if (_kinds_0.$ === "Nil") {
    return { $: "KindNone" };
  } else {
    const _kind_0 = _kinds_0["head"];
    const _rest_0 = _kinds_0["tail"];
    return $errorkind_findKind_match($$String_eq($$errorkind_kindTag(_kind_0), _tag_0), _kind_0, $$errorkind_findKind(_rest_0, _tag_0));
  }
}
function $errorkind_kindFromTag(_tag_0) {
  return $errorkind_findKind($$errorkind_kindsOrder(), _tag_0);
}
function $errorkind_patternDays() {
  return 14;
}
function $errorkind_inPatternWindow(_today_0, _day_0) {
  const _x_0 = _today_0 < _day_0 ? 0 : _today_0 - _day_0;
  const _x_1 = $$errorkind_patternDays();
  return $Bool_and($$Nat_is_le(_day_0, _today_0), _x_0 < _x_1);
}
function $errorkind_patternKindAt_inside(_inside_0, _kind_0) {
  if (_inside_0) {
    return _kind_0;
  } else {
    return { $: "KindNone" };
  }
}
function $errorkind_patternKindAt(_kind_0, _today_0, _day_0) {
  return $errorkind_patternKindAt_inside($$errorkind_inPatternWindow(_today_0, _day_0), _kind_0);
}
function $errorkind_topKind_choose(_higher_0, _kind_0, _count_0, _previous_0, _best_0, _tied_0) {
  if (_higher_0) {
    return { $: "TopKind", kind: _kind_0, count: _count_0, tied: false };
  } else {
    const _x_0 = $$Nat_is_eq(_count_0, _best_0);
    return { $: "TopKind", kind: _previous_0, count: _best_0, tied: _tied_0 || _x_0 };
  }
}
function $errorkind_topKind_compare(_kind_0, _count_0, _top_0) {
  const _previous_0 = _top_0["kind"];
  const _best_0 = _top_0["count"];
  const _tied_0 = _top_0["tied"];
  return $errorkind_topKind_choose($$Nat_is_gt(_count_0, _best_0), _kind_0, _count_0, _previous_0, _best_0, _tied_0);
}
function $errorkind_topKind_take(_kind_0, _count_0, _top_0) {
  if (_kind_0.$ === "KindNone") {
    return _top_0;
  } else {
    return $errorkind_topKind_compare(_kind_0, _count_0, _top_0);
  }
}
function $errorkind_topKind(_counts_0) {
  if (_counts_0.$ === "Nil") {
    return { $: "TopKind", kind: { $: "KindNone" }, count: 0, tied: false };
  } else {
    const _t_0 = _counts_0["head"];
    const _kind_0 = _t_0["kind"];
    const _count_0 = _t_0["count"];
    const _rest_0 = _counts_0["tail"];
    return $errorkind_topKind_take(_kind_0, _count_0, $$errorkind_topKind(_rest_0));
  }
}
function $errorkind_patternOf_majority(_supported_0, _kind_0, _count_0, _total_0) {
  if (_supported_0) {
    return { $: "Some", value: { $: "ErrorPattern", kind: _kind_0, count: _count_0, total: _total_0 } };
  } else {
    return { $: "None" };
  }
}
function $errorkind_patternOf_top(_top_0, _total_0) {
  const _kind_0 = _top_0["kind"];
  const _count_0 = _top_0["count"];
  const _tied_0 = _top_0["tied"];
  return $errorkind_patternOf_majority($$Bool_and($$Bool_not(_tied_0), $$Nat_is_le(_total_0, nat_chk(_count_0 + _count_0))), _kind_0, _count_0, _total_0);
}
function $errorkind_patternOf_enough(_enough_0, _top_0, _total_0) {
  if (_enough_0) {
    return $errorkind_patternOf_top(_top_0, _total_0);
  } else {
    return { $: "None" };
  }
}
function $errorkind_patternOf(_counts_0, _total_0) {
  return $errorkind_patternOf_enough($$Nat_is_le(6, _total_0), $$errorkind_topKind(_counts_0), _total_0);
}
function $errorkind_patternKey(_kind_0) {
  if (_kind_0.$ === "KindConcept") {
    return "review.pattern.kind.concept";
  } else if (_kind_0.$ === "KindMethod") {
    return "review.pattern.kind.method";
  } else if (_kind_0.$ === "KindExecution") {
    return "review.pattern.kind.execution";
  } else if (_kind_0.$ === "KindReading") {
    return "review.pattern.kind.reading";
  } else if (_kind_0.$ === "KindRecall") {
    return "review.pattern.kind.recall";
  } else {
    return "";
  }
}
function $errorkind_patternText(_pattern_0, _course_0) {
  const _kind_0 = _pattern_0["kind"];
  const _count_0 = _pattern_0["count"];
  const _total_0 = _pattern_0["total"];
  return $msg_pack({ $: "Con", head: "review.pattern", tail: { $: "Con", head: "days", tail: { $: "Con", head: $$Nat_show($$errorkind_patternDays()), tail: { $: "Con", head: "n", tail: { $: "Con", head: $$Nat_show(_count_0), tail: { $: "Con", head: "total", tail: { $: "Con", head: $$Nat_show(_total_0), tail: { $: "Con", head: "course", tail: { $: "Con", head: _course_0, tail: { $: "Con", head: "kind", tail: { $: "Con", head: $$errorkind_patternKey(_kind_0), tail: { $: "Nil" } } } } } } } } } } } });
}
function $reviewschedule_historyCap() {
  return 50;
}
function $reviewschedule_maxIntervalDays() {
  return 365;
}
function $reviewschedule_resultCount() {
  return 4;
}
function $reviewschedule_resultTag(_result_0) {
  if (_result_0.$ === "ResultErrei") {
    return "errei";
  } else if (_result_0.$ === "ResultDificil") {
    return "dificil";
  } else if (_result_0.$ === "ResultBom") {
    return "bom";
  } else {
    return "facil";
  }
}
function $reviewschedule_resultLabel(_result_0) {
  if (_result_0.$ === "ResultErrei") {
    return $msg_msg("review.result.missed");
  } else if (_result_0.$ === "ResultDificil") {
    return $msg_msg("review.result.hard");
  } else if (_result_0.$ === "ResultBom") {
    return $msg_msg("review.result.good");
  } else {
    return $msg_msg("review.result.easy");
  }
}
function $reviewschedule_resultsOrder() {
  return { $: "Con", head: { $: "ResultErrei" }, tail: { $: "Con", head: { $: "ResultDificil" }, tail: { $: "Con", head: { $: "ResultBom" }, tail: { $: "Con", head: { $: "ResultFacil" }, tail: { $: "Nil" } } } } };
}
function $reviewschedule_tagMatches(_result_0, _tag_0) {
  return $String_eq($$reviewschedule_resultTag(_result_0), _tag_0);
}
function $reviewschedule_firstInterval(_result_0) {
  if (_result_0.$ === "ResultErrei") {
    return 1;
  } else if (_result_0.$ === "ResultDificil") {
    return 1;
  } else if (_result_0.$ === "ResultBom") {
    return 1;
  } else {
    return 3;
  }
}
function $reviewschedule_growInterval(_prev_0, _result_0) {
  if (_result_0.$ === "ResultErrei") {
    return 1;
  } else if (_result_0.$ === "ResultDificil") {
    const _x_0 = $$Nat_div(nat_chk(_prev_0 * 6), 5);
    const _x_1 = $$reviewschedule_maxIntervalDays();
    return _x_0 < _x_1 ? _x_0 : _x_1;
  } else if (_result_0.$ === "ResultBom") {
    const _x_2 = $$Nat_div(nat_chk(_prev_0 * 5), 2);
    const _x_3 = $$reviewschedule_maxIntervalDays();
    return _x_2 < _x_3 ? _x_2 : _x_3;
  } else {
    const _x_4 = $$Nat_div(nat_chk(_prev_0 * 7), 2);
    const _x_5 = $$reviewschedule_maxIntervalDays();
    return _x_4 < _x_5 ? _x_4 : _x_5;
  }
}
function $reviewschedule_intervalZero(_prev_0, _result_0, _zero_0) {
  if (_zero_0) {
    return $reviewschedule_firstInterval(_result_0);
  } else {
    return $reviewschedule_growInterval(_prev_0, _result_0);
  }
}
function $reviewschedule_nextInterval(_prev_0, _result_0) {
  return $reviewschedule_intervalZero(_prev_0, _result_0, $$Nat_is_eq(_prev_0, 0));
}
function $reviewschedule_nextDue(_today_0, _prev_0, _result_0) {
  const _x_0 = $$reviewschedule_nextInterval(_prev_0, _result_0);
  return nat_chk(_today_0 + _x_0);
}
function $reviewschedule_isDue(_due_0, _today_0) {
  return $Nat_is_le(_due_0, _today_0);
}
function $reviewschedule_intervalLabel(_days_0) {
  return $msg_msg1("review.interval", "count", $$Nat_show(_days_0));
}
function $reviewschedule_returnLabel_if(_days_0, _tomorrow_0) {
  if (_tomorrow_0) {
    return $msg_msg("review.when.tomorrow");
  } else {
    return $msg_msg1("review.when.inDays", "count", $$Nat_show(_days_0));
  }
}
function $reviewschedule_returnLabel(_days_0) {
  return $reviewschedule_returnLabel_if(_days_0, $$Nat_is_le(_days_0, 1));
}
function $reviewschedule_returnsLabel_if(_days_0, _tomorrow_0) {
  if (_tomorrow_0) {
    return $msg_msg("review.returns.tomorrow");
  } else {
    return $msg_msg1("review.returns.inDays", "count", $$Nat_show(_days_0));
  }
}
function $reviewschedule_returnsLabel(_days_0) {
  return $reviewschedule_returnsLabel_if(_days_0, $$Nat_is_le(_days_0, 1));
}
function $reviewschedule_nextReps(_reps_0, _result_0) {
  if (_result_0.$ === "ResultErrei") {
    return 0;
  } else if (_result_0.$ === "ResultDificil") {
    return nat_chk(_reps_0 + 1);
  } else if (_result_0.$ === "ResultBom") {
    return nat_chk(_reps_0 + 1);
  } else {
    return nat_chk(_reps_0 + 1);
  }
}
function $reviewschedule_nextLapses(_lapses_0, _result_0) {
  if (_result_0.$ === "ResultErrei") {
    return nat_chk(_lapses_0 + 1);
  } else if (_result_0.$ === "ResultDificil") {
    return _lapses_0;
  } else if (_result_0.$ === "ResultBom") {
    return _lapses_0;
  } else {
    return _lapses_0;
  }
}
function $reviewschedule_stateAfter(_today_0, _state_0, _result_0) {
  const _interval_0 = _state_0["interval"];
  const _reps_0 = _state_0["reps"];
  const _lapses_0 = _state_0["lapses"];
  return { $: "ScheduleState", interval: $$reviewschedule_nextInterval(_interval_0, _result_0), reps: $$reviewschedule_nextReps(_reps_0, _result_0), lapses: $$reviewschedule_nextLapses(_lapses_0, _result_0), due: $$reviewschedule_nextDue(_today_0, _interval_0, _result_0) };
}
function $reviewschedule_migratedState(_today_0) {
  return { $: "ScheduleState", interval: 0, reps: 0, lapses: 0, due: _today_0 };
}
function $reviewschedule_resultKind(_result_0, _kind_0) {
  if (_result_0.$ === "ResultErrei") {
    return _kind_0;
  } else if (_result_0.$ === "ResultDificil") {
    return { $: "KindNone" };
  } else if (_result_0.$ === "ResultBom") {
    return { $: "KindNone" };
  } else {
    return { $: "KindNone" };
  }
}
function $reviewschedule_pushHistory(_history_0, _day_0, _result_0, _kind_0) {
  return $List_take({ $: "Con", head: { $: "ReviewLog", day: _day_0, result: _result_0, kind: $$reviewschedule_resultKind(_result_0, _kind_0) }, tail: _history_0 }, $$reviewschedule_historyCap());
}
function $reviewschedule_amendKind_head(_log_0, _kind_0) {
  const _day_0 = _log_0["day"];
  const _t_0 = _log_0["result"];
  if (_t_0.$ === "ResultErrei") {
    return { $: "ReviewLog", day: _day_0, result: { $: "ResultErrei" }, kind: _kind_0 };
  } else if (_t_0.$ === "ResultDificil") {
    const __1 = _log_0["kind"];
    return { $: "ReviewLog", day: _day_0, result: { $: "ResultDificil" }, kind: __1 };
  } else if (_t_0.$ === "ResultBom") {
    const __2 = _log_0["kind"];
    return { $: "ReviewLog", day: _day_0, result: { $: "ResultBom" }, kind: __2 };
  } else {
    const __3 = _log_0["kind"];
    return { $: "ReviewLog", day: _day_0, result: { $: "ResultFacil" }, kind: __3 };
  }
}
function $reviewschedule_amendKind(_history_0, _kind_0) {
  if (_history_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _log_0 = _history_0["head"];
    const _rest_0 = _history_0["tail"];
    return { $: "Con", head: $$reviewschedule_amendKind_head(_log_0, _kind_0), tail: _rest_0 };
  }
}
function $reviewschedule_keyExercise(_exercise_0, _empty_0) {
  if (_empty_0) {
    return { $: "Nil" };
  } else {
    return { $: "Con", head: _exercise_0, tail: { $: "Nil" } };
  }
}
function $reviewschedule_keyParts(_question_0, _name_0, _page_0, _path_0, _exercise_0) {
  return { $: "Con", head: $$String_trim(_question_0), tail: { $: "Con", head: $$String_trim(_name_0), tail: { $: "Con", head: $$Nat_show(_page_0), tail: { $: "Con", head: $$String_trim(_path_0), tail: $$reviewschedule_keyExercise(_exercise_0, $$String_is_empty(_exercise_0)) } } } };
}
function $reviewschedule_legacyKeySource(_question_0, _name_0, _page_0, _path_0, _exercise_0) {
  return $String_join($$reviewschedule_keyParts(_question_0, _name_0, _page_0, _path_0, _exercise_0), "|");
}
function $reviewschedule_keyHasPipe(_parts_0) {
  if (_parts_0.$ === "Nil") {
    return false;
  } else {
    const _head_0 = _parts_0["head"];
    const _tail_0 = _parts_0["tail"];
    const _x_0 = string_contains(_head_0, "|");
    const _x_1 = $$reviewschedule_keyHasPipe(_tail_0);
    return _x_0 || _x_1;
  }
}
function $reviewschedule_escapeKeyChar(_part_0, _char_0, _replacement_0) {
  return $String_join($$String_split(_part_0, _char_0), _replacement_0);
}
function $reviewschedule_escapeKeyPart(_part_0) {
  return $reviewschedule_escapeKeyChar($$reviewschedule_escapeKeyChar($$reviewschedule_escapeKeyChar(_part_0, "%", "%25"), ":", "%3A"), "|", "%7C");
}
function $reviewschedule_escapeKeyParts(_parts_0) {
  if (_parts_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _head_0 = _parts_0["head"];
    const _tail_0 = _parts_0["tail"];
    return { $: "Con", head: $$reviewschedule_escapeKeyPart(_head_0), tail: $$reviewschedule_escapeKeyParts(_tail_0) };
  }
}
function $reviewschedule_keySource_join(_parts_0, _hasPipe_0) {
  if (_hasPipe_0) {
    return $String_join($$reviewschedule_escapeKeyParts(_parts_0), ":");
  } else {
    return $String_join(_parts_0, "|");
  }
}
function $reviewschedule_keySource(_question_0, _name_0, _page_0, _path_0, _exercise_0) {
  const _parts_0 = $$reviewschedule_keyParts(_question_0, _name_0, _page_0, _path_0, _exercise_0);
  return $reviewschedule_keySource_join(_parts_0, $$reviewschedule_keyHasPipe(_parts_0));
}
function $reviewschedule_sameId(_a_0, _b_0) {
  return $String_eq(_a_0, _b_0);
}
function $reviewschedule_refState_lib(_inLibrary_0) {
  if (_inLibrary_0) {
    return { $: "RefOk" };
  } else {
    return { $: "RefOutside" };
  }
}
function $reviewschedule_refState_missing(_missing_0, _inLibrary_0) {
  if (_missing_0) {
    return { $: "RefMissing" };
  } else {
    return $reviewschedule_refState_lib(_inLibrary_0);
  }
}
function $reviewschedule_refState(_hasPath_0, _missing_0, _inLibrary_0) {
  if (!_hasPath_0) {
    return { $: "RefOk" };
  } else {
    return $reviewschedule_refState_missing(_missing_0, _inLibrary_0);
  }
}
function $reviewschedule_refNote(_state_0) {
  if (_state_0.$ === "RefOk") {
    return "";
  } else if (_state_0.$ === "RefMissing") {
    return $msg_msg("review.refNote.missing");
  } else {
    return $msg_msg("review.refNote.outside");
  }
}
function $reviewschedule_explainFirst(_result_0) {
  if (_result_0.$ === "ResultErrei") {
    return $msg_msg("review.explain.first.missed");
  } else if (_result_0.$ === "ResultDificil") {
    return $msg_msg("review.explain.first.hard");
  } else if (_result_0.$ === "ResultBom") {
    return $msg_msg("review.explain.first.good");
  } else {
    return $msg_msg("review.explain.first.easy");
  }
}
function $reviewschedule_explainGrow(_result_0, _next_0) {
  if (_result_0.$ === "ResultErrei") {
    return $msg_msg("review.explain.grow.missed");
  } else if (_result_0.$ === "ResultDificil") {
    return $msg_msg1("review.explain.grow.hard", "count", $$Nat_show(_next_0));
  } else if (_result_0.$ === "ResultBom") {
    return $msg_msg1("review.explain.grow.good", "count", $$Nat_show(_next_0));
  } else {
    return $msg_msg1("review.explain.grow.easy", "count", $$Nat_show(_next_0));
  }
}
function $reviewschedule_explainFrom(_prev_0, _result_0, _next_0, _first_0) {
  if (_first_0) {
    return $reviewschedule_explainFirst(_result_0);
  } else {
    return $reviewschedule_explainGrow(_result_0, _next_0);
  }
}
function $reviewschedule_explain(_prev_0, _result_0) {
  return $reviewschedule_explainFrom(_prev_0, _result_0, $$reviewschedule_nextInterval(_prev_0, _result_0), $$Nat_is_eq(_prev_0, 0));
}
function $reviewschedule_dayDiff(_due_0, _today_0) {
  return _due_0 < _today_0 ? 0 : _due_0 - _today_0;
}
function $reviewschedule_nextLabel_tomorrow(_due_0, _today_0, _tomorrow_0) {
  if (_tomorrow_0) {
    return $msg_msg("review.when.tomorrow");
  } else {
    return $msg_msg1("review.when.inDays", "count", $$Nat_show($$reviewschedule_dayDiff(_due_0, _today_0)));
  }
}
function $reviewschedule_nextLabel_due(_due_0, _today_0, _now_0) {
  if (_now_0) {
    return $msg_msg("review.when.today");
  } else {
    return $reviewschedule_nextLabel_tomorrow(_due_0, _today_0, $$Nat_is_eq($$reviewschedule_dayDiff(_due_0, _today_0), 1));
  }
}
function $reviewschedule_nextLabel(_due_0, _today_0) {
  return $reviewschedule_nextLabel_due(_due_0, _today_0, $$Nat_is_le(_due_0, _today_0));
}
function $reviewschedule_reviewTodayTitle() {
  return $msg_msg("review.today.title");
}
function $reviewschedule_filterLabel() {
  return $msg_msg("review.filter");
}
function $reviewschedule_allCoursesLabel() {
  return $msg_msg("common.allCourses");
}
function $reviewschedule_dueCount_some(_n_0) {
  return $msg_msg1("review.dueCount", "count", $$Nat_show(_n_0));
}
function $reviewschedule_dueCount_zero(_n_0, _zero_0) {
  if (_zero_0) {
    return $msg_msg("review.dueCount.none");
  } else {
    return $reviewschedule_dueCount_some(_n_0);
  }
}
function $reviewschedule_dueCount(_n_0) {
  return $reviewschedule_dueCount_zero(_n_0, $$Nat_is_eq(_n_0, 0));
}
function $reviewschedule_noDueText() {
  return $msg_msg("review.noDue");
}
function $reviewschedule_historyTitle() {
  return $msg_msg("review.history.title");
}
function $reviewschedule_historyEmpty() {
  return $msg_msg("review.history.empty");
}
function $reviewschedule_nextReviewPrefix() {
  return $msg_msg("review.next.prefix");
}
function $reviewschedule_notInNotebook() {
  return $msg_msg("review.notInNotebook");
}
function $reviewschedule_gradeNote(_result_0) {
  if (_result_0.$ === "ResultErrei") {
    return $msg_msg("review.gradeNote.missed");
  } else if (_result_0.$ === "ResultDificil") {
    return $msg_msg("review.gradeNote.hard");
  } else if (_result_0.$ === "ResultBom") {
    return $msg_msg("review.gradeNote.good");
  } else {
    return $msg_msg("review.gradeNote.easy");
  }
}
function $grava(_gesto_0) {
  if (_gesto_0.$ === "Gesto.Nota") {
    return false;
  } else {
    return true;
  }
}
function $amanha(_hoje_0, _due_0) {
  const _x_0 = nat_chk(_hoje_0 + 1);
  return _x_0 < _due_0 ? _x_0 : _due_0;
}
function $antecipar(_hoje_0, _registro_0) {
  const _t_0 = _registro_0["agenda"];
  const _interval_0 = _t_0["interval"];
  const _reps_0 = _t_0["reps"];
  const _lapses_0 = _t_0["lapses"];
  const _due_0 = _t_0["due"];
  const _historico_0 = _registro_0["historico"];
  return { $: "Registro", agenda: { $: "ScheduleState", interval: _interval_0, reps: _reps_0, lapses: _lapses_0, due: $$amanha(_hoje_0, _due_0) }, historico: _historico_0 };
}
function $depois(_hoje_0, _registro_0, _gesto_0) {
  if (_gesto_0.$ === "Gesto.Nota") {
    return _registro_0;
  } else {
    return $antecipar(_hoje_0, _registro_0);
  }
}
function $depoisDasNotas($0, $1, $2) {
  for (;; ) {
    {
      const _hoje_0 = $0;
      const _notas_0 = $1;
      const _registro_0 = $2;
      if (_notas_0.$ === "Nil") {
        return _registro_0;
      } else {
        const _errou_0 = _notas_0["head"];
        const _resto_0 = _notas_0["tail"];
        $0 = _hoje_0;
        $1 = _resto_0;
        $2 = $$depois(_hoje_0, _registro_0, { $: "Gesto.Nota", errou: _errou_0 });
        continue;
      }
    }
  }
}
function $ofereceAmanha(_hoje_0, _due_0) {
  return $Nat_is_gt(_due_0, nat_chk(_hoje_0 + 1));
}
function $itemId(_item_0) {
  const _id_0 = _item_0["id"];
  return _id_0;
}
function $jaErrou(_item_0) {
  const _errado_0 = _item_0["errado"];
  const _errou_0 = _item_0["errou"];
  return _errado_0 || _errou_0;
}
function $soErrados_passo(_item_0, _resto_0, _fica_0) {
  if (_fica_0) {
    return { $: "Con", head: _item_0, tail: _resto_0 };
  } else {
    return _resto_0;
  }
}
function $soErrados(_itens_0) {
  if (_itens_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _item_0 = _itens_0["head"];
    const _resto_0 = _itens_0["tail"];
    return $soErrados_passo(_item_0, $$soErrados(_resto_0), $$jaErrou(_item_0));
  }
}
function $desempata(_diferente_0, _vence_0, _resto_0) {
  if (_diferente_0) {
    return _vence_0;
  } else {
    return _resto_0;
  }
}
function $maisFragil(_a_0, _b_0) {
  const _errado_0 = _a_0["errado"];
  const _errou_0 = _a_0["errou"];
  const _lapsos_0 = _a_0["lapsos"];
  const _intervalo_0 = _a_0["intervalo"];
  const _errado2_0 = _b_0["errado"];
  const _errou2_0 = _b_0["errou"];
  const _lapsos2_0 = _b_0["lapsos"];
  const _intervalo2_0 = _b_0["intervalo"];
  return $desempata(_errado_0 !== _errado2_0, _errado_0, $$desempata(_errou_0 !== _errou2_0, _errou_0, $$desempata($$Bool_not($$Nat_is_eq(_lapsos_0, _lapsos2_0)), $$Nat_is_gt(_lapsos_0, _lapsos2_0), _intervalo_0 < _intervalo2_0)));
}
function $insere_passo(_item_0, _h_0, _t_0, _resto_0, _passa_0) {
  if (_passa_0) {
    return { $: "Con", head: _h_0, tail: _resto_0 };
  } else {
    return { $: "Con", head: _item_0, tail: { $: "Con", head: _h_0, tail: _t_0 } };
  }
}
function $insere(_item_0, _itens_0) {
  if (_itens_0.$ === "Nil") {
    return { $: "Con", head: _item_0, tail: { $: "Nil" } };
  } else {
    const _h_0 = _itens_0["head"];
    const _t_0 = _itens_0["tail"];
    return $insere_passo(_item_0, _h_0, _t_0, $$insere(_item_0, _t_0), $$maisFragil(_h_0, _item_0));
  }
}
function $ordenar(_itens_0) {
  if (_itens_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _item_0 = _itens_0["head"];
    const _resto_0 = _itens_0["tail"];
    return $insere(_item_0, $$ordenar(_resto_0));
  }
}
function $vezes(_itens_0) {
  if (_itens_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _item_0 = _itens_0["head"];
    const _resto_0 = _itens_0["tail"];
    return { $: "Con", head: { $: "Vez", id: $$itemId(_item_0), volta: false }, tail: $$vezes(_resto_0) };
  }
}
function $escolher(_itens_0, _tudo_0) {
  if (_tudo_0) {
    return _itens_0;
  } else {
    return $soErrados(_itens_0);
  }
}
function $comecar(_itens_0, _tudo_0) {
  return { $: "Rodada", fila: $$vezes($$ordenar($$escolher(_itens_0, _tudo_0))), acertos: 0, erros: { $: "Nil" } };
}
function $noFim(_xs_0, _vez_0) {
  if (_xs_0.$ === "Nil") {
    return { $: "Con", head: _vez_0, tail: { $: "Nil" } };
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    return { $: "Con", head: _h_0, tail: $$noFim(_t_0, _vez_0) };
  }
}
function $anota(_erros_0, _id_0) {
  if (_erros_0.$ === "Nil") {
    return { $: "Con", head: _id_0, tail: { $: "Nil" } };
  } else {
    const _h_0 = _erros_0["head"];
    const _t_0 = _erros_0["tail"];
    return { $: "Con", head: _h_0, tail: $$anota(_t_0, _id_0) };
  }
}
function $responder_primeira(_id_0, _resto_0, _acertos_0, _erros_0, _errou_0) {
  if (_errou_0) {
    return { $: "Rodada", fila: $$noFim(_resto_0, { $: "Vez", id: _id_0, volta: true }), acertos: _acertos_0, erros: $$anota(_erros_0, _id_0) };
  } else {
    return { $: "Rodada", fila: _resto_0, acertos: nat_chk(_acertos_0 + 1), erros: _erros_0 };
  }
}
function $responder_vez(_id_0, _volta_0, _resto_0, _acertos_0, _erros_0, _errou_0) {
  if (_volta_0) {
    return { $: "Rodada", fila: _resto_0, acertos: _acertos_0, erros: _erros_0 };
  } else {
    return $responder_primeira(_id_0, _resto_0, _acertos_0, _erros_0, _errou_0);
  }
}
function $responder(_rodada_0, _errou_0) {
  const _t_0 = _rodada_0["fila"];
  if (_t_0.$ === "Nil") {
    const _acertos_0 = _rodada_0["acertos"];
    const _erros_0 = _rodada_0["erros"];
    return { $: "Rodada", fila: { $: "Nil" }, acertos: _acertos_0, erros: _erros_0 };
  } else {
    const _t_1 = _t_0["head"];
    const _id_0 = _t_1["id"];
    const _volta_0 = _t_1["volta"];
    const _resto_0 = _t_0["tail"];
    const _acertos_1 = _rodada_0["acertos"];
    const _erros_1 = _rodada_0["erros"];
    return $responder_vez(_id_0, _volta_0, _resto_0, _acertos_1, _erros_1, _errou_0);
  }
}
function $Char_to_u32(_c_0) {
  const _x_0 = char_code(_c_0);
  return _x_0;
}
function $String_reverse(_s_0) {
  return $String_reverse_go(_s_0, "");
}
function $String_join(_xs_0, _sep_0) {
  if (_xs_0.$ === "Nil") {
    return "";
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    return $String_join_go(_t_0, _h_0, _sep_0);
  }
}
function $String_starts_with(_s_0, _p_0) {
  return $String_starts_with_go(_p_0, _s_0);
}
function $String_eq(_a_0, _b_0) {
  return $Cmp_is_eq($$String_order(_a_0, _b_0));
}
function $Bool_and(_a_0, _b_0) {
  if (!_a_0) {
    return false;
  } else {
    return _b_0;
  }
}
function $Nat_is_le(_a_0, _b_0) {
  return $Cmp_is_le(cmp_new(_a_0, _b_0));
}
function $Nat_is_eq(_a_0, _b_0) {
  return $Cmp_is_eq(cmp_new(_a_0, _b_0));
}
function $Nat_is_gt(_a_0, _b_0) {
  return $Cmp_is_gt(cmp_new(_a_0, _b_0));
}
function $Bool_not(_b_0) {
  if (!_b_0) {
    return true;
  } else {
    return false;
  }
}
function $Nat_show(_n_0) {
  const _m_0 = _n_0;
  return $Nat_show_fin(_m_0, "", $$Nat_show_put(nat_divmod(_m_0, 10)));
}
function $Nat_div(_a_0, _b_0) {
  return $Pair_fst(nat_divmod(_a_0, _b_0));
}
function $List_take(_xs_0, _n_0) {
  if (_xs_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    if (_n_0 == 0) {
      return { $: "Nil" };
    } else {
      const _p_0 = _n_0 - 1;
      return { $: "Con", head: _h_0, tail: $$List_take(_t_0, _p_0) };
    }
  }
}
function $String_trim(_s_0) {
  return $String_trim_end($$String_trim_start(_s_0));
}
function $String_is_empty(_s_0) {
  if (_s_0 === "") {
    return true;
  } else {
    return false;
  }
}
function $String_split(_s_0, _sep_0) {
  if (_s_0 === "") {
    return { $: "Con", head: "", tail: { $: "Nil" } };
  } else {
    const _h_0 = _s_0.slice(0, char_len(_s_0));
    const _t_0 = _s_0.slice(char_len(_s_0));
    return $String_split_fin(_h_0, $$String_split(_t_0, _sep_0), $$Char_is_eq(_h_0, _sep_0));
  }
}
function $String_reverse_go($0, $1) {
  for (;; ) {
    {
      const _s_0 = $0;
      const _acc_0 = $1;
      if (_s_0 === "") {
        return _acc_0;
      } else {
        const _h_0 = _s_0.slice(0, char_len(_s_0));
        const _t_0 = _s_0.slice(char_len(_s_0));
        $0 = _t_0;
        $1 = _h_0 + _acc_0;
        continue;
      }
    }
  }
}
function $String_join_go(_xs_0, _h_0, _sep_0) {
  if (_xs_0.$ === "Nil") {
    return _h_0;
  } else {
    const _h2_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    const _x_0 = $$String_join_go(_t_0, _h2_0, _sep_0);
    const _x_1 = _sep_0 + _x_0;
    return _h_0 + _x_1;
  }
}
function $String_starts_with_go($0, $1, $2) {
  let $pc = 0;
  for (;; )
    switch ($pc) {
      case 0: {
        const _p_0 = $0;
        const _s_0 = $1;
        if (_p_0 === "") {
          return true;
        } else {
          const _y_0 = _p_0.slice(0, char_len(_p_0));
          const _yt_0 = _p_0.slice(char_len(_p_0));
          if (_s_0 === "") {
            return false;
          } else {
            const _x_0 = _s_0.slice(0, char_len(_s_0));
            const _xt_0 = _s_0.slice(char_len(_s_0));
            $0 = _yt_0;
            $1 = _xt_0;
            $2 = $$Char_is_eq(_x_0, _y_0);
            $pc = 1;
            continue;
          }
        }
      }
      case 1: {
        const _pt_0 = $0;
        const _t_0 = $1;
        const _same_0 = $2;
        if (!_same_0) {
          return false;
        } else {
          $0 = _pt_0;
          $1 = _t_0;
          $pc = 0;
          continue;
        }
      }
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
function $Cmp_is_le(_c_0) {
  if (_c_0.$ === "GT") {
    return false;
  } else {
    return true;
  }
}
function $Cmp_is_gt(_c_0) {
  if (_c_0.$ === "GT") {
    return true;
  } else {
    return false;
  }
}
function $Nat_show_fin($0, $1, $2) {
  let $pc = 0;
  for (;; )
    switch ($pc) {
      case 0: {
        const _g_0 = $0;
        const _acc_0 = $1;
        const _dq_0 = $2;
        const _d_0 = _dq_0["fst"];
        const _t_0 = _dq_0["snd"];
        if (_t_0 == 0) {
          return _d_0 + _acc_0;
        } else {
          $0 = _g_0;
          $1 = _t_0;
          $2 = _d_0 + _acc_0;
          $pc = 1;
          continue;
        }
      }
      case 1: {
        const _f_0 = $0;
        const _n_0 = $1;
        const _acc_0 = $2;
        if (_f_0 == 0) {
          return _acc_0;
        } else {
          const _g_0 = _f_0 - 1;
          $0 = _g_0;
          $1 = _acc_0;
          $2 = $$Nat_show_put(nat_divmod(_n_0, 10));
          $pc = 0;
          continue;
        }
      }
    }
}
function $Nat_show_put(_qr_0) {
  const _q_0 = _qr_0["fst"];
  const _r_0 = _qr_0["snd"];
  const _x_0 = nat_chk(48 + _r_0);
  return { $: "Tuple", fst: char_new(_x_0 >>> 0), snd: _q_0 };
}
function $Pair_fst(_p_0) {
  const _a_0 = _p_0["fst"];
  return _a_0;
}
function $String_trim_end(_s_0) {
  return $String_reverse($$String_trim_start($$String_reverse(_s_0)));
}
function $String_trim_start($0, $1, $2) {
  let $pc = 0;
  for (;; )
    switch ($pc) {
      case 0: {
        const _s_0 = $0;
        if (_s_0 === "") {
          return "";
        } else {
          const _h_0 = _s_0.slice(0, char_len(_s_0));
          const _t_0 = _s_0.slice(char_len(_s_0));
          $0 = _t_0;
          $1 = _h_0;
          $2 = $$Char_is_space(_h_0);
          $pc = 1;
          continue;
        }
      }
      case 1: {
        const _t_0 = $0;
        const _h_0 = $1;
        const _space_0 = $2;
        if (!_space_0) {
          return _h_0 + _t_0;
        } else {
          $0 = _t_0;
          $pc = 0;
          continue;
        }
      }
    }
}
function $String_split_fin(_c_0, _r_0, _cut_0) {
  if (!_cut_0) {
    return $String_split_push(_c_0, _r_0);
  } else {
    return { $: "Con", head: "", tail: _r_0 };
  }
}
function $Char_is_eq(_a_0, _b_0) {
  const _x_0 = char_code(_a_0);
  const _y_0 = char_code(_b_0);
  return _x_0 === _y_0;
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
function $Char_is_space(_c_0) {
  const _x_0 = char_code(_c_0);
  const _x_1 = _x_0 === 32;
  const _x_2 = $$Bool_and(_x_0 >= 9, _x_0 <= 13);
  return _x_1 || _x_2;
}
function $String_split_push(_c_0, _ps_0) {
  if (_ps_0.$ === "Nil") {
    return { $: "Con", head: _c_0 + "", tail: { $: "Nil" } };
  } else {
    const _h_0 = _ps_0["head"];
    const _t_0 = _ps_0["tail"];
    return { $: "Con", head: _c_0 + _h_0, tail: _t_0 };
  }
}
var $$msg_esc = $msg_esc;
var $$msg_mark = $msg_mark;
var $$msg_sep = $msg_sep;
var $$Char_to_u32 = $Char_to_u32;
var $$msg_escapeChar = $msg_escapeChar;
var $$String_reverse = $String_reverse;
var $$msg_escape = $msg_escape;
var $$msg_escapeParts = $msg_escapeParts;
var $$String_join = $String_join;
var $$errorkind_kindTag = $errorkind_kindTag;
var $$String_eq = $String_eq;
var $$errorkind_findKind = $errorkind_findKind;
var $$errorkind_kindsOrder = $errorkind_kindsOrder;
var $$Nat_is_le = $Nat_is_le;
var $$errorkind_patternDays = $errorkind_patternDays;
var $$errorkind_inPatternWindow = $errorkind_inPatternWindow;
var $$Nat_is_eq = $Nat_is_eq;
var $$Nat_is_gt = $Nat_is_gt;
var $$errorkind_topKind = $errorkind_topKind;
var $$Bool_not = $Bool_not;
var $$Bool_and = $Bool_and;
var $$Nat_show = $Nat_show;
var $$errorkind_patternKey = $errorkind_patternKey;
var $$reviewschedule_resultTag = $reviewschedule_resultTag;
var $$Nat_div = $Nat_div;
var $$reviewschedule_maxIntervalDays = $reviewschedule_maxIntervalDays;
var $$reviewschedule_nextInterval = $reviewschedule_nextInterval;
var $$reviewschedule_nextReps = $reviewschedule_nextReps;
var $$reviewschedule_nextLapses = $reviewschedule_nextLapses;
var $$reviewschedule_nextDue = $reviewschedule_nextDue;
var $$reviewschedule_resultKind = $reviewschedule_resultKind;
var $$reviewschedule_historyCap = $reviewschedule_historyCap;
var $$reviewschedule_amendKind_head = $reviewschedule_amendKind_head;
var $$String_trim = $String_trim;
var $$String_is_empty = $String_is_empty;
var $$reviewschedule_keyExercise = $reviewschedule_keyExercise;
var $$reviewschedule_keyParts = $reviewschedule_keyParts;
var $$reviewschedule_keyHasPipe = $reviewschedule_keyHasPipe;
var $$String_split = $String_split;
var $$reviewschedule_escapeKeyChar = $reviewschedule_escapeKeyChar;
var $$reviewschedule_escapeKeyPart = $reviewschedule_escapeKeyPart;
var $$reviewschedule_escapeKeyParts = $reviewschedule_escapeKeyParts;
var $$reviewschedule_dayDiff = $reviewschedule_dayDiff;
var $$amanha = $amanha;
var $$depois = $depois;
var $$soErrados = $soErrados;
var $$jaErrou = $jaErrou;
var $$desempata = $desempata;
var $$insere = $insere;
var $$maisFragil = $maisFragil;
var $$ordenar = $ordenar;
var $$itemId = $itemId;
var $$vezes = $vezes;
var $$escolher = $escolher;
var $$noFim = $noFim;
var $$anota = $anota;
var $$String_order = $String_order;
var $$Nat_show_put = $Nat_show_put;
var $$List_take = $List_take;
var $$String_trim_start = $String_trim_start;
var $$Char_is_eq = $Char_is_eq;
var $$String_join_go = $String_join_go;
var $$Char_is_space = $Char_is_space;
var treino_default = {
  "msg:mark": run_lib(() => str_out(run_loop($msg_mark())), 0),
  "msg:sep": run_lib(() => str_out(run_loop($msg_sep())), 0),
  "msg:esc": run_lib(() => str_out(run_loop($msg_esc())), 0),
  "msg:charStr": run_lib((a0) => str_out(run_loop($msg_charStr(str_in(a0)))), 1),
  "msg:escapeChar.go": run_lib((a0, a1) => str_out(run_loop($msg_escapeChar_go(str_in(a0), a1))), 2),
  "msg:escapeChar": run_lib((a0) => str_out(run_loop($msg_escapeChar(str_in(a0)))), 1),
  "msg:escapeGo": run_lib((a0, a1) => str_out(run_loop($msg_escapeGo(str_in(a0), str_in(a1)))), 2),
  "msg:escape": run_lib((a0) => str_out(run_loop($msg_escape(str_in(a0)))), 1),
  "msg:escapeParts": run_lib((a0) => run_loop($msg_escapeParts(a0)), 1),
  "msg:pack": run_lib((a0) => str_out(run_loop($msg_pack(a0))), 1),
  "msg:msg": run_lib((a0) => str_out(run_loop($msg_msg(str_in(a0)))), 1),
  "msg:msg1": run_lib((a0, a1, a2) => str_out(run_loop($msg_msg1(str_in(a0), str_in(a1), str_in(a2)))), 3),
  "msg:msg2": run_lib((a0, a1, a2, a3, a4) => str_out(run_loop($msg_msg2(str_in(a0), str_in(a1), str_in(a2), str_in(a3), str_in(a4)))), 5),
  "msg:msg3": run_lib((a0, a1, a2, a3, a4, a5, a6) => str_out(run_loop($msg_msg3(str_in(a0), str_in(a1), str_in(a2), str_in(a3), str_in(a4), str_in(a5), str_in(a6)))), 7),
  "msg:msg4": run_lib((a0, a1, a2, a3, a4, a5, a6, a7, a8) => str_out(run_loop($msg_msg4(str_in(a0), str_in(a1), str_in(a2), str_in(a3), str_in(a4), str_in(a5), str_in(a6), str_in(a7), str_in(a8)))), 9),
  "msg:isMsg": run_lib((a0) => run_loop($msg_isMsg(str_in(a0))), 1),
  "errorkind:kindTag": run_lib((a0) => str_out(run_loop($errorkind_kindTag(a0))), 1),
  "errorkind:kindLabel": run_lib((a0) => str_out(run_loop($errorkind_kindLabel(a0))), 1),
  "errorkind:kindsOrder": run_lib(() => run_loop($errorkind_kindsOrder()), 0),
  "errorkind:findKind.match": run_lib((a0, a1, a2) => run_loop($errorkind_findKind_match(a0, a1, a2)), 3),
  "errorkind:findKind": run_lib((a0, a1) => run_loop($errorkind_findKind(a0, str_in(a1))), 2),
  "errorkind:kindFromTag": run_lib((a0) => run_loop($errorkind_kindFromTag(str_in(a0))), 1),
  "errorkind:patternDays": run_lib(() => run_loop($errorkind_patternDays()), 0),
  "errorkind:inPatternWindow": run_lib((a0, a1) => run_loop($errorkind_inPatternWindow(nat_in(a0), nat_in(a1))), 2),
  "errorkind:patternKindAt.inside": run_lib((a0, a1) => run_loop($errorkind_patternKindAt_inside(a0, a1)), 2),
  "errorkind:patternKindAt": run_lib((a0, a1, a2) => run_loop($errorkind_patternKindAt(a0, nat_in(a1), nat_in(a2))), 3),
  "errorkind:topKind.choose": run_lib((a0, a1, a2, a3, a4, a5) => run_loop($errorkind_topKind_choose(a0, a1, nat_in(a2), a3, nat_in(a4), a5)), 6),
  "errorkind:topKind.compare": run_lib((a0, a1, a2) => run_loop($errorkind_topKind_compare(a0, nat_in(a1), a2)), 3),
  "errorkind:topKind.take": run_lib((a0, a1, a2) => run_loop($errorkind_topKind_take(a0, nat_in(a1), a2)), 3),
  "errorkind:topKind": run_lib((a0) => run_loop($errorkind_topKind(a0)), 1),
  "errorkind:patternOf.majority": run_lib((a0, a1, a2, a3) => run_loop($errorkind_patternOf_majority(a0, a1, nat_in(a2), nat_in(a3))), 4),
  "errorkind:patternOf.top": run_lib((a0, a1) => run_loop($errorkind_patternOf_top(a0, nat_in(a1))), 2),
  "errorkind:patternOf.enough": run_lib((a0, a1, a2) => run_loop($errorkind_patternOf_enough(a0, a1, nat_in(a2))), 3),
  "errorkind:patternOf": run_lib((a0, a1) => run_loop($errorkind_patternOf(a0, nat_in(a1))), 2),
  "errorkind:patternKey": run_lib((a0) => str_out(run_loop($errorkind_patternKey(a0))), 1),
  "errorkind:patternText": run_lib((a0, a1) => str_out(run_loop($errorkind_patternText(a0, str_in(a1)))), 2),
  "reviewschedule:historyCap": run_lib(() => run_loop($reviewschedule_historyCap()), 0),
  "reviewschedule:maxIntervalDays": run_lib(() => run_loop($reviewschedule_maxIntervalDays()), 0),
  "reviewschedule:resultCount": run_lib(() => run_loop($reviewschedule_resultCount()), 0),
  "reviewschedule:resultTag": run_lib((a0) => str_out(run_loop($reviewschedule_resultTag(a0))), 1),
  "reviewschedule:resultLabel": run_lib((a0) => str_out(run_loop($reviewschedule_resultLabel(a0))), 1),
  "reviewschedule:resultsOrder": run_lib(() => run_loop($reviewschedule_resultsOrder()), 0),
  "reviewschedule:tagMatches": run_lib((a0, a1) => run_loop($reviewschedule_tagMatches(a0, str_in(a1))), 2),
  "reviewschedule:firstInterval": run_lib((a0) => run_loop($reviewschedule_firstInterval(a0)), 1),
  "reviewschedule:growInterval": run_lib((a0, a1) => run_loop($reviewschedule_growInterval(nat_in(a0), a1)), 2),
  "reviewschedule:intervalZero": run_lib((a0, a1, a2) => run_loop($reviewschedule_intervalZero(nat_in(a0), a1, a2)), 3),
  "reviewschedule:nextInterval": run_lib((a0, a1) => run_loop($reviewschedule_nextInterval(nat_in(a0), a1)), 2),
  "reviewschedule:nextDue": run_lib((a0, a1, a2) => run_loop($reviewschedule_nextDue(nat_in(a0), nat_in(a1), a2)), 3),
  "reviewschedule:isDue": run_lib((a0, a1) => run_loop($reviewschedule_isDue(nat_in(a0), nat_in(a1))), 2),
  "reviewschedule:intervalLabel": run_lib((a0) => str_out(run_loop($reviewschedule_intervalLabel(nat_in(a0)))), 1),
  "reviewschedule:returnLabel.if": run_lib((a0, a1) => str_out(run_loop($reviewschedule_returnLabel_if(nat_in(a0), a1))), 2),
  "reviewschedule:returnLabel": run_lib((a0) => str_out(run_loop($reviewschedule_returnLabel(nat_in(a0)))), 1),
  "reviewschedule:returnsLabel.if": run_lib((a0, a1) => str_out(run_loop($reviewschedule_returnsLabel_if(nat_in(a0), a1))), 2),
  "reviewschedule:returnsLabel": run_lib((a0) => str_out(run_loop($reviewschedule_returnsLabel(nat_in(a0)))), 1),
  "reviewschedule:nextReps": run_lib((a0, a1) => run_loop($reviewschedule_nextReps(nat_in(a0), a1)), 2),
  "reviewschedule:nextLapses": run_lib((a0, a1) => run_loop($reviewschedule_nextLapses(nat_in(a0), a1)), 2),
  "reviewschedule:stateAfter": run_lib((a0, a1, a2) => run_loop($reviewschedule_stateAfter(nat_in(a0), a1, a2)), 3),
  "reviewschedule:migratedState": run_lib((a0) => run_loop($reviewschedule_migratedState(nat_in(a0))), 1),
  "reviewschedule:resultKind": run_lib((a0, a1) => run_loop($reviewschedule_resultKind(a0, a1)), 2),
  "reviewschedule:pushHistory": run_lib((a0, a1, a2, a3) => run_loop($reviewschedule_pushHistory(a0, nat_in(a1), a2, a3)), 4),
  "reviewschedule:amendKind.head": run_lib((a0, a1) => run_loop($reviewschedule_amendKind_head(a0, a1)), 2),
  "reviewschedule:amendKind": run_lib((a0, a1) => run_loop($reviewschedule_amendKind(a0, a1)), 2),
  "reviewschedule:keyExercise": run_lib((a0, a1) => run_loop($reviewschedule_keyExercise(str_in(a0), a1)), 2),
  "reviewschedule:keyParts": run_lib((a0, a1, a2, a3, a4) => run_loop($reviewschedule_keyParts(str_in(a0), str_in(a1), nat_in(a2), str_in(a3), str_in(a4))), 5),
  "reviewschedule:legacyKeySource": run_lib((a0, a1, a2, a3, a4) => str_out(run_loop($reviewschedule_legacyKeySource(str_in(a0), str_in(a1), nat_in(a2), str_in(a3), str_in(a4)))), 5),
  "reviewschedule:keyHasPipe": run_lib((a0) => run_loop($reviewschedule_keyHasPipe(a0)), 1),
  "reviewschedule:escapeKeyChar": run_lib((a0, a1, a2) => str_out(run_loop($reviewschedule_escapeKeyChar(str_in(a0), str_in(a1), str_in(a2)))), 3),
  "reviewschedule:escapeKeyPart": run_lib((a0) => str_out(run_loop($reviewschedule_escapeKeyPart(str_in(a0)))), 1),
  "reviewschedule:escapeKeyParts": run_lib((a0) => run_loop($reviewschedule_escapeKeyParts(a0)), 1),
  "reviewschedule:keySource.join": run_lib((a0, a1) => str_out(run_loop($reviewschedule_keySource_join(a0, a1))), 2),
  "reviewschedule:keySource": run_lib((a0, a1, a2, a3, a4) => str_out(run_loop($reviewschedule_keySource(str_in(a0), str_in(a1), nat_in(a2), str_in(a3), str_in(a4)))), 5),
  "reviewschedule:sameId": run_lib((a0, a1) => run_loop($reviewschedule_sameId(str_in(a0), str_in(a1))), 2),
  "reviewschedule:refState.lib": run_lib((a0) => run_loop($reviewschedule_refState_lib(a0)), 1),
  "reviewschedule:refState.missing": run_lib((a0, a1) => run_loop($reviewschedule_refState_missing(a0, a1)), 2),
  "reviewschedule:refState": run_lib((a0, a1, a2) => run_loop($reviewschedule_refState(a0, a1, a2)), 3),
  "reviewschedule:refNote": run_lib((a0) => str_out(run_loop($reviewschedule_refNote(a0))), 1),
  "reviewschedule:explainFirst": run_lib((a0) => str_out(run_loop($reviewschedule_explainFirst(a0))), 1),
  "reviewschedule:explainGrow": run_lib((a0, a1) => str_out(run_loop($reviewschedule_explainGrow(a0, nat_in(a1)))), 2),
  "reviewschedule:explainFrom": run_lib((a0, a1, a2, a3) => str_out(run_loop($reviewschedule_explainFrom(nat_in(a0), a1, nat_in(a2), a3))), 4),
  "reviewschedule:explain": run_lib((a0, a1) => str_out(run_loop($reviewschedule_explain(nat_in(a0), a1))), 2),
  "reviewschedule:dayDiff": run_lib((a0, a1) => run_loop($reviewschedule_dayDiff(nat_in(a0), nat_in(a1))), 2),
  "reviewschedule:nextLabel.tomorrow": run_lib((a0, a1, a2) => str_out(run_loop($reviewschedule_nextLabel_tomorrow(nat_in(a0), nat_in(a1), a2))), 3),
  "reviewschedule:nextLabel.due": run_lib((a0, a1, a2) => str_out(run_loop($reviewschedule_nextLabel_due(nat_in(a0), nat_in(a1), a2))), 3),
  "reviewschedule:nextLabel": run_lib((a0, a1) => str_out(run_loop($reviewschedule_nextLabel(nat_in(a0), nat_in(a1)))), 2),
  "reviewschedule:reviewTodayTitle": run_lib(() => str_out(run_loop($reviewschedule_reviewTodayTitle())), 0),
  "reviewschedule:filterLabel": run_lib(() => str_out(run_loop($reviewschedule_filterLabel())), 0),
  "reviewschedule:allCoursesLabel": run_lib(() => str_out(run_loop($reviewschedule_allCoursesLabel())), 0),
  "reviewschedule:dueCount.some": run_lib((a0) => str_out(run_loop($reviewschedule_dueCount_some(nat_in(a0)))), 1),
  "reviewschedule:dueCount.zero": run_lib((a0, a1) => str_out(run_loop($reviewschedule_dueCount_zero(nat_in(a0), a1))), 2),
  "reviewschedule:dueCount": run_lib((a0) => str_out(run_loop($reviewschedule_dueCount(nat_in(a0)))), 1),
  "reviewschedule:noDueText": run_lib(() => str_out(run_loop($reviewschedule_noDueText())), 0),
  "reviewschedule:historyTitle": run_lib(() => str_out(run_loop($reviewschedule_historyTitle())), 0),
  "reviewschedule:historyEmpty": run_lib(() => str_out(run_loop($reviewschedule_historyEmpty())), 0),
  "reviewschedule:nextReviewPrefix": run_lib(() => str_out(run_loop($reviewschedule_nextReviewPrefix())), 0),
  "reviewschedule:notInNotebook": run_lib(() => str_out(run_loop($reviewschedule_notInNotebook())), 0),
  "reviewschedule:gradeNote": run_lib((a0) => str_out(run_loop($reviewschedule_gradeNote(a0))), 1),
  grava: run_lib((a0) => run_loop($grava(a0)), 1),
  amanha: run_lib((a0, a1) => run_loop($amanha(nat_in(a0), nat_in(a1))), 2),
  antecipar: run_lib((a0, a1) => run_loop($antecipar(nat_in(a0), a1)), 2),
  depois: run_lib((a0, a1, a2) => run_loop($depois(nat_in(a0), a1, a2)), 3),
  depoisDasNotas: run_lib((a0, a1, a2) => run_loop($depoisDasNotas(nat_in(a0), a1, a2)), 3),
  ofereceAmanha: run_lib((a0, a1) => run_loop($ofereceAmanha(nat_in(a0), nat_in(a1))), 2),
  itemId: run_lib((a0) => str_out(run_loop($itemId(a0))), 1),
  jaErrou: run_lib((a0) => run_loop($jaErrou(a0)), 1),
  "soErrados.passo": run_lib((a0, a1, a2) => run_loop($soErrados_passo(a0, a1, a2)), 3),
  soErrados: run_lib((a0) => run_loop($soErrados(a0)), 1),
  desempata: run_lib((a0, a1, a2) => run_loop($desempata(a0, a1, a2)), 3),
  maisFragil: run_lib((a0, a1) => run_loop($maisFragil(a0, a1)), 2),
  "insere.passo": run_lib((a0, a1, a2, a3, a4) => run_loop($insere_passo(a0, a1, a2, a3, a4)), 5),
  insere: run_lib((a0, a1) => run_loop($insere(a0, a1)), 2),
  ordenar: run_lib((a0) => run_loop($ordenar(a0)), 1),
  vezes: run_lib((a0) => run_loop($vezes(a0)), 1),
  escolher: run_lib((a0, a1) => run_loop($escolher(a0, a1)), 2),
  comecar: run_lib((a0, a1) => run_loop($comecar(a0, a1)), 2),
  noFim: run_lib((a0, a1) => run_loop($noFim(a0, a1)), 2),
  anota: run_lib((a0, a1) => run_loop($anota(a0, str_in(a1))), 2),
  "responder.primeira": run_lib((a0, a1, a2, a3, a4) => run_loop($responder_primeira(str_in(a0), a1, nat_in(a2), a3, a4)), 5),
  "responder.vez": run_lib((a0, a1, a2, a3, a4, a5) => run_loop($responder_vez(str_in(a0), a1, a2, nat_in(a3), a4, a5)), 6),
  responder: run_lib((a0, a1) => run_loop($responder(a0, a1)), 2)
};
export {
  treino_default as default
};
