// GERADO de core/toolmentions.bend por `bun core/build.mjs` — não editar à mão.
// core/toolmentions.bend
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
function $view_attr(_name_0, _value_0) {
  return { $: "ViewAttr", name: _name_0, value: _value_0 };
}
function $view_classOn(_name_0, _on_0) {
  return { $: "ViewClass", name: _name_0, on: _on_0 };
}
function $view_viewEl(_tag_0, _attrs_0, _kids_0) {
  return { $: "ViewEl", tag: _tag_0, attrs: _attrs_0, kids: _kids_0 };
}
function $view_viewText(_s_0) {
  return { $: "ViewText", text: _s_0 };
}
function $view_viewKey(_tag_0, _key_0, _attrs_0, _kids_0) {
  return $view_viewEl(_tag_0, { $: "Con", head: { $: "ViewAttr", name: "key", value: _key_0 }, tail: _attrs_0 }, _kids_0);
}
function $view_tagOf(_n_0) {
  if (_n_0.$ === "ViewEl") {
    const _tag_0 = _n_0["tag"];
    return _tag_0;
  } else {
    return "";
  }
}
function $view_attrsOf(_n_0) {
  if (_n_0.$ === "ViewEl") {
    const _attrs_0 = _n_0["attrs"];
    return _attrs_0;
  } else {
    return { $: "Nil" };
  }
}
function $view_kidsOf(_n_0) {
  if (_n_0.$ === "ViewEl") {
    const _kids_0 = _n_0["kids"];
    return _kids_0;
  } else {
    return { $: "Nil" };
  }
}
function $view_textOf(_n_0) {
  if (_n_0.$ === "ViewEl") {
    return "";
  } else {
    const _text_0 = _n_0["text"];
    return _text_0;
  }
}
function $view_isText(_n_0) {
  if (_n_0.$ === "ViewEl") {
    return false;
  } else {
    return true;
  }
}
function $view_attrGet_choose(_av_0, _rest_0, _same_0) {
  if (_same_0) {
    return { $: "Some", value: _av_0 };
  } else {
    return _rest_0;
  }
}
function $view_attrGet_go(_attrs_0, _name_0) {
  if (_attrs_0.$ === "Nil") {
    return { $: "None" };
  } else {
    const _t_0 = _attrs_0["head"];
    const _an_0 = _t_0["name"];
    const _av_0 = _t_0["value"];
    const _t_1 = _attrs_0["tail"];
    return $view_attrGet_choose(_av_0, $$view_attrGet_go(_t_1, _name_0), $$String_eq(_an_0, _name_0));
  }
}
function $view_attrGet(_attrs_0, _name_0) {
  return $view_attrGet_go(_attrs_0, _name_0);
}
function $view_attrWhen(_cond_0, _a_0) {
  if (_cond_0) {
    return { $: "Con", head: _a_0, tail: { $: "Nil" } };
  } else {
    return { $: "Nil" };
  }
}
function $view_attrConcat(_xs_0, _ys_0) {
  return $List_append(_xs_0, _ys_0);
}
function $view_attrJoin(_xss_0) {
  return $List_concat(_xss_0);
}
function $view_attrId(_value_0) {
  return { $: "ViewAttr", name: "id", value: _value_0 };
}
function $view_attrClass(_value_0) {
  return { $: "ViewAttr", name: "class", value: _value_0 };
}
function $view_attrType(_value_0) {
  return { $: "ViewAttr", name: "type", value: _value_0 };
}
function $view_attrTitle(_value_0) {
  return { $: "ViewAttr", name: "title", value: _value_0 };
}
function $view_attrKey(_value_0) {
  return { $: "ViewAttr", name: "key", value: _value_0 };
}
function $view_attrOn(_event_0, _handler_0) {
  return { $: "ViewAttr", name: "on:" + _event_0, value: _handler_0 };
}
function $view_attrData(_name_0, _value_0) {
  return { $: "ViewAttr", name: "data-" + _name_0, value: _value_0 };
}
function $view_attrAria(_name_0, _value_0) {
  return { $: "ViewAttr", name: "aria-" + _name_0, value: _value_0 };
}
function $view_boolStr(_on_0) {
  if (_on_0) {
    return "true";
  } else {
    return "false";
  }
}
function $view_attrBool(_name_0, _on_0) {
  return { $: "ViewAttr", name: _name_0, value: $$view_boolStr(_on_0) };
}
function $view_classAppend_empty(_acc_0, _name_0, _empty_0) {
  if (_empty_0) {
    return _name_0;
  } else {
    const _x_0 = " " + _name_0;
    return _acc_0 + _x_0;
  }
}
function $view_classAppend(_acc_0, _name_0) {
  return $view_classAppend_empty(_acc_0, _name_0, $$String_is_empty(_acc_0));
}
function $view_classNext_emptyName(_name_0, _acc_0, _emptyName_0) {
  if (_emptyName_0) {
    return _acc_0;
  } else {
    return $view_classAppend(_acc_0, _name_0);
  }
}
function $view_classNext_on(_name_0, _on_0, _acc_0) {
  if (!_on_0) {
    return _acc_0;
  } else {
    return $view_classNext_emptyName(_name_0, _acc_0, $$String_is_empty(_name_0));
  }
}
function $view_classValue_go($0, $1) {
  for (;; ) {
    {
      const _xs_0 = $0;
      const _acc_0 = $1;
      if (_xs_0.$ === "Nil") {
        return _acc_0;
      } else {
        const _t_0 = _xs_0["head"];
        const _name_0 = _t_0["name"];
        const _on_0 = _t_0["on"];
        const _t_1 = _xs_0["tail"];
        $0 = _t_1;
        $1 = $$view_classNext_on(_name_0, _on_0, _acc_0);
        continue;
      }
    }
  }
}
function $view_classValue(_xs_0) {
  return $view_classValue_go(_xs_0, "");
}
function $view_classes(_xs_0) {
  return { $: "ViewAttr", name: "class", value: $$view_classValue(_xs_0) };
}
function $view_viewWhen(_cond_0, _node_0) {
  if (_cond_0) {
    return { $: "Con", head: _node_0, tail: { $: "Nil" } };
  } else {
    return { $: "Nil" };
  }
}
function $view_viewWhenAll(_cond_0, _nodes_0) {
  if (_cond_0) {
    return _nodes_0;
  } else {
    return { $: "Nil" };
  }
}
function $view_viewConcat(_xs_0, _ys_0) {
  return $List_append(_xs_0, _ys_0);
}
function $view_viewJoin(_xss_0) {
  return $List_concat(_xss_0);
}
function $view_viewMapText(_xs_0) {
  return $view_viewMap_0(_xs_0);
}
function $view_asTextI(_i_0, _s_0) {
  return $view_viewText(_s_0);
}
function $view_viewMapTextI_go(_xs_0, _i_0) {
  return $view_viewMapI_go_0(_xs_0, _i_0);
}
function $view_viewMapTextI(_xs_0) {
  return $view_viewMapTextI_go(_xs_0, 0);
}
function $maxChips() {
  return 3;
}
function $catalog() {
  return { $: "Con", head: { $: "MentionTool", id: "geogebra", icon: "graph" }, tail: { $: "Con", head: { $: "MentionTool", id: "visualizar", icon: "board" }, tail: { $: "Con", head: { $: "MentionTool", id: "atividade", icon: "pencil" }, tail: { $: "Con", head: { $: "MentionTool", id: "pdf", icon: "book" }, tail: { $: "Nil" } } } } };
}
function $toolAllowed(_tool_0, _geogebra_0) {
  const _id_0 = _tool_0["id"];
  const _x_0 = $$Bool_not($$String_eq(_id_0, "geogebra"));
  return _geogebra_0 || _x_0;
}
function $offeredCons(_allowed_0, _tool_0, _rest_0) {
  if (_allowed_0) {
    return { $: "Con", head: _tool_0, tail: _rest_0 };
  } else {
    return _rest_0;
  }
}
function $offeredFrom(_xs_0, _geogebra_0) {
  if (_xs_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    return $offeredCons($$toolAllowed(_h_0, _geogebra_0), _h_0, $$offeredFrom(_t_0, _geogebra_0));
  }
}
function $offered(_geogebra_0) {
  return $offeredFrom($$catalog(), _geogebra_0);
}
function $hasId(_xs_0, _id_0) {
  if (_xs_0.$ === "Nil") {
    return false;
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    const _x_0 = $$String_eq(_h_0, _id_0);
    const _x_1 = $$hasId(_t_0, _id_0);
    return _x_0 || _x_1;
  }
}
function $idCount(_xs_0) {
  if (_xs_0.$ === "Nil") {
    return 0;
  } else {
    const _t_0 = _xs_0["tail"];
    const _x_0 = $$idCount(_t_0);
    return nat_chk(_x_0 + 1);
  }
}
function $appendId(_xs_0, _id_0) {
  if (_xs_0.$ === "Nil") {
    return { $: "Con", head: _id_0, tail: { $: "Nil" } };
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    return { $: "Con", head: _h_0, tail: $$appendId(_t_0, _id_0) };
  }
}
function $addIdFull(_full_0, _xs_0, _id_0) {
  if (_full_0) {
    return _xs_0;
  } else {
    return $appendId(_xs_0, _id_0);
  }
}
function $addIdUnique(_dup_0, _full_0, _xs_0, _id_0) {
  if (_dup_0) {
    return _xs_0;
  } else {
    return $addIdFull(_full_0, _xs_0, _id_0);
  }
}
function $addId(_xs_0, _id_0) {
  return $addIdUnique($$hasId(_xs_0, _id_0), $$Nat_is_ge($$idCount(_xs_0), $$maxChips()), _xs_0, _id_0);
}
function $removeCons(_same_0, _h_0, _rest_0) {
  if (_same_0) {
    return _rest_0;
  } else {
    return { $: "Con", head: _h_0, tail: _rest_0 };
  }
}
function $removeId(_xs_0, _id_0) {
  if (_xs_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    return $removeCons($$String_eq(_h_0, _id_0), _h_0, $$removeId(_t_0, _id_0));
  }
}
function $blockMark() {
  return "[Ferramenta pedida na Mesa:";
}
function $blockHeader(_ids_0) {
  const _x_0 = $$String_join(_ids_0, ", ");
  const _x_1 = _x_0 + "]";
  const _x_2 = $$blockMark();
  const _x_3 = " " + _x_1;
  const _x_4 = _x_2 + _x_3;
  return `

` + _x_4;
}
function $instructionBlock(_ids_0, _lines_0) {
  const _x_0 = $$String_join(_lines_0, " ");
  const _x_1 = $$blockHeader(_ids_0);
  const _x_2 = `
` + _x_0;
  return _x_1 + _x_2;
}
function $keyOf(_id_0, _part_0) {
  const _x_0 = "." + _part_0;
  const _x_1 = _id_0 + _x_0;
  return "mention." + _x_1;
}
function $nameMsg(_id_0) {
  return $msg_msg($$keyOf(_id_0, "name"));
}
function $descMsg(_id_0) {
  return $msg_msg($$keyOf(_id_0, "desc"));
}
function $instructionMsg(_id_0) {
  return $msg_msg($$keyOf(_id_0, "instruction"));
}
function $headText() {
  return $msg_msg("mention.head");
}
function $footText() {
  return $msg_msg("mention.foot");
}
function $listLabel() {
  return $msg_msg("mention.list");
}
function $chipsLabel() {
  return $msg_msg("mention.chips");
}
function $itemId(_i_0) {
  const _x_0 = $$Nat_show(_i_0);
  return "mention-opt-" + _x_0;
}
function $iconSlot(_icon_0) {
  return $view_viewEl("span", { $: "Con", head: $$view_attrClass("mention-icon"), tail: { $: "Con", head: $$view_attrData("icon", _icon_0), tail: { $: "Con", head: $$view_attrAria("hidden", "true"), tail: { $: "Nil" } } } }, { $: "Nil" });
}
function $textNode(_id_0) {
  return $view_viewEl("div", { $: "Con", head: $$view_attrClass("slash-text"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewEl("span", { $: "Con", head: $$view_attrClass("slash-name"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText("@"), tail: { $: "Con", head: $$view_viewText($$nameMsg(_id_0)), tail: { $: "Nil" } } }), tail: { $: "Con", head: $$view_viewEl("span", { $: "Con", head: $$view_attrClass("slash-desc"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText($$descMsg(_id_0)), tail: { $: "Nil" } }), tail: { $: "Nil" } } });
}
function $itemNode(_i_0, _tool_0, _activeKey_0) {
  const _id_0 = _tool_0["id"];
  const _icon_0 = _tool_0["icon"];
  const _active_0 = $$String_eq(_id_0, _activeKey_0);
  return $view_viewEl("div", { $: "Con", head: $$view_classes({ $: "Con", head: $$view_classOn("slash-item", true), tail: { $: "Con", head: $$view_classOn("mention-item", true), tail: { $: "Con", head: $$view_classOn("active", _active_0), tail: { $: "Nil" } } } }), tail: { $: "Con", head: $$view_attrId($$itemId(_i_0)), tail: { $: "Con", head: $$view_attrKey(_id_0), tail: { $: "Con", head: $$view_attr("role", "option"), tail: { $: "Con", head: $$view_attrAria("selected", $$view_boolStr(_active_0)), tail: { $: "Con", head: $$view_attrOn("mousedown", "hold"), tail: { $: "Con", head: $$view_attrOn("mouseenter", "hover"), tail: { $: "Con", head: $$view_attrOn("click", "pick"), tail: { $: "Nil" } } } } } } } } }, { $: "Con", head: $$iconSlot(_icon_0), tail: { $: "Con", head: $$textNode(_id_0), tail: { $: "Nil" } } });
}
function $itemViews_go(_xs_0, _activeKey_0, _i_0) {
  if (_xs_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    return { $: "Con", head: $$itemNode(_i_0, _h_0, _activeKey_0), tail: $$itemViews_go(_t_0, _activeKey_0, nat_chk(_i_0 + 1)) };
  }
}
function $itemViews(_xs_0, _activeKey_0) {
  return $itemViews_go(_xs_0, _activeKey_0, 0);
}
function $menuView(_open_0, _items_0, _activeKey_0) {
  return $view_viewEl("div", $$view_attrJoin({ $: "Con", head: { $: "Con", head: $$view_attrId("mention-menu"), tail: { $: "Con", head: $$view_attrClass("slash-pop mention-pop"), tail: { $: "Con", head: $$view_attr("style", "position:fixed;z-index:105"), tail: { $: "Nil" } } } }, tail: { $: "Con", head: $$view_attrWhen($$Bool_not(_open_0), $$view_attr("hidden", "")), tail: { $: "Nil" } } }), { $: "Con", head: $$view_viewEl("div", { $: "Con", head: $$view_attrClass("slash-head"), tail: { $: "Con", head: $$view_attr("role", "presentation"), tail: { $: "Nil" } } }, { $: "Con", head: $$view_viewText($$headText()), tail: { $: "Nil" } }), tail: { $: "Con", head: $$view_viewEl("div", { $: "Con", head: $$view_attrId("mention-list"), tail: { $: "Con", head: $$view_attrClass("slash-list"), tail: { $: "Con", head: $$view_attr("role", "listbox"), tail: { $: "Con", head: $$view_attrAria("label", $$listLabel()), tail: { $: "Nil" } } } } }, $$itemViews(_items_0, _activeKey_0)), tail: { $: "Con", head: $$view_viewEl("div", { $: "Con", head: $$view_attrClass("slash-foot"), tail: { $: "Con", head: $$view_attr("role", "presentation"), tail: { $: "Nil" } } }, { $: "Con", head: $$view_viewText($$footText()), tail: { $: "Nil" } }), tail: { $: "Nil" } } } });
}
function $chipNode(_tool_0) {
  const _id_0 = _tool_0["id"];
  const _icon_0 = _tool_0["icon"];
  return $view_viewEl("span", { $: "Con", head: $$view_attrClass("mention-chip"), tail: { $: "Con", head: $$view_attrKey(_id_0), tail: { $: "Con", head: $$view_attrData("tool", _id_0), tail: { $: "Nil" } } } }, { $: "Con", head: $$iconSlot(_icon_0), tail: { $: "Con", head: $$view_viewEl("span", { $: "Con", head: $$view_attrClass("mention-chip-name"), tail: { $: "Nil" } }, { $: "Con", head: $$view_viewText("@"), tail: { $: "Con", head: $$view_viewText($$nameMsg(_id_0)), tail: { $: "Nil" } } }), tail: { $: "Con", head: $$view_viewEl("button", { $: "Con", head: $$view_attrType("button"), tail: { $: "Con", head: $$view_attrClass("mention-chip-remove"), tail: { $: "Con", head: $$view_attrKey(_id_0), tail: { $: "Con", head: $$view_attrAria("label", $$msg_msg1("mention.removeAria", "name", $$keyOf(_id_0, "name"))), tail: { $: "Con", head: $$view_attrOn("click", "remove"), tail: { $: "Nil" } } } } } }, { $: "Con", head: $$view_viewText("×"), tail: { $: "Nil" } }), tail: { $: "Nil" } } } });
}
function $chipViews(_xs_0) {
  if (_xs_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    return { $: "Con", head: $$chipNode(_h_0), tail: $$chipViews(_t_0) };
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
function $List_append(_xs_0, _ys_0) {
  if (_xs_0.$ === "Nil") {
    return _ys_0;
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    return { $: "Con", head: _h_0, tail: $$List_append(_t_0, _ys_0) };
  }
}
function $List_concat(_xss_0) {
  if (_xss_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _xss_0["head"];
    const _t_0 = _xss_0["tail"];
    return $List_append(_h_0, $$List_concat(_t_0));
  }
}
function $String_is_empty(_s_0) {
  if (_s_0 === "") {
    return true;
  } else {
    return false;
  }
}
function $view_viewMap_0(_xs_0) {
  if (_xs_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    return { $: "Con", head: $$view_viewText(_h_0), tail: $$view_viewMap_0(_t_0) };
  }
}
function $view_viewMapI_go_0(_xs_0, _i_0) {
  if (_xs_0.$ === "Nil") {
    return { $: "Nil" };
  } else {
    const _h_0 = _xs_0["head"];
    const _t_0 = _xs_0["tail"];
    return { $: "Con", head: $$view_asTextI(_i_0, _h_0), tail: $$view_viewMapI_go_0(_t_0, nat_chk(_i_0 + 1)) };
  }
}
function $Bool_not(_b_0) {
  if (!_b_0) {
    return true;
  } else {
    return false;
  }
}
function $Nat_is_ge(_a_0, _b_0) {
  return $Cmp_is_ge(cmp_new(_a_0, _b_0));
}
function $Nat_show(_n_0) {
  const _m_0 = _n_0;
  return $Nat_show_fin(_m_0, "", $$Nat_show_put(nat_divmod(_m_0, 10)));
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
function $Cmp_is_ge(_c_0) {
  if (_c_0.$ === "LT") {
    return false;
  } else {
    return true;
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
var $$msg_esc = $msg_esc;
var $$msg_mark = $msg_mark;
var $$msg_sep = $msg_sep;
var $$Char_to_u32 = $Char_to_u32;
var $$msg_escapeChar = $msg_escapeChar;
var $$String_reverse = $String_reverse;
var $$msg_escape = $msg_escape;
var $$msg_escapeParts = $msg_escapeParts;
var $$String_join = $String_join;
var $$view_attrGet_go = $view_attrGet_go;
var $$String_eq = $String_eq;
var $$view_boolStr = $view_boolStr;
var $$String_is_empty = $String_is_empty;
var $$view_classNext_on = $view_classNext_on;
var $$view_classValue = $view_classValue;
var $$Bool_not = $Bool_not;
var $$toolAllowed = $toolAllowed;
var $$offeredFrom = $offeredFrom;
var $$catalog = $catalog;
var $$hasId = $hasId;
var $$idCount = $idCount;
var $$appendId = $appendId;
var $$maxChips = $maxChips;
var $$Nat_is_ge = $Nat_is_ge;
var $$removeId = $removeId;
var $$blockMark = $blockMark;
var $$blockHeader = $blockHeader;
var $$keyOf = $keyOf;
var $$Nat_show = $Nat_show;
var $$view_attrClass = $view_attrClass;
var $$view_attrData = $view_attrData;
var $$view_attrAria = $view_attrAria;
var $$view_viewText = $view_viewText;
var $$nameMsg = $nameMsg;
var $$view_viewEl = $view_viewEl;
var $$descMsg = $descMsg;
var $$view_classOn = $view_classOn;
var $$view_classes = $view_classes;
var $$itemId = $itemId;
var $$view_attrId = $view_attrId;
var $$view_attrKey = $view_attrKey;
var $$view_attr = $view_attr;
var $$view_attrOn = $view_attrOn;
var $$iconSlot = $iconSlot;
var $$textNode = $textNode;
var $$itemNode = $itemNode;
var $$itemViews_go = $itemViews_go;
var $$view_attrWhen = $view_attrWhen;
var $$view_attrJoin = $view_attrJoin;
var $$headText = $headText;
var $$listLabel = $listLabel;
var $$itemViews = $itemViews;
var $$footText = $footText;
var $$view_attrType = $view_attrType;
var $$msg_msg1 = $msg_msg1;
var $$chipNode = $chipNode;
var $$chipViews = $chipViews;
var $$String_order = $String_order;
var $$List_append = $List_append;
var $$List_concat = $List_concat;
var $$view_viewMap_0 = $view_viewMap_0;
var $$view_asTextI = $view_asTextI;
var $$view_viewMapI_go_0 = $view_viewMapI_go_0;
var $$Nat_show_put = $Nat_show_put;
var $$String_join_go = $String_join_go;
var $$Char_is_eq = $Char_is_eq;
var toolmentions_default = {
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
  "view:attr": run_lib((a0, a1) => run_loop($view_attr(str_in(a0), str_in(a1))), 2),
  "view:classOn": run_lib((a0, a1) => run_loop($view_classOn(str_in(a0), a1)), 2),
  "view:viewEl": run_lib((a0, a1, a2) => run_loop($view_viewEl(str_in(a0), a1, a2)), 3),
  "view:viewText": run_lib((a0) => run_loop($view_viewText(str_in(a0))), 1),
  "view:viewKey": run_lib((a0, a1, a2, a3) => run_loop($view_viewKey(str_in(a0), str_in(a1), a2, a3)), 4),
  "view:tagOf": run_lib((a0) => str_out(run_loop($view_tagOf(a0))), 1),
  "view:attrsOf": run_lib((a0) => run_loop($view_attrsOf(a0)), 1),
  "view:kidsOf": run_lib((a0) => run_loop($view_kidsOf(a0)), 1),
  "view:textOf": run_lib((a0) => str_out(run_loop($view_textOf(a0))), 1),
  "view:isText": run_lib((a0) => run_loop($view_isText(a0)), 1),
  "view:attrGet.choose": run_lib((a0, a1, a2) => run_loop($view_attrGet_choose(str_in(a0), a1, a2)), 3),
  "view:attrGet.go": run_lib((a0, a1) => run_loop($view_attrGet_go(a0, str_in(a1))), 2),
  "view:attrGet": run_lib((a0, a1) => run_loop($view_attrGet(a0, str_in(a1))), 2),
  "view:attrWhen": run_lib((a0, a1) => run_loop($view_attrWhen(a0, a1)), 2),
  "view:attrConcat": run_lib((a0, a1) => run_loop($view_attrConcat(a0, a1)), 2),
  "view:attrJoin": run_lib((a0) => run_loop($view_attrJoin(a0)), 1),
  "view:attrId": run_lib((a0) => run_loop($view_attrId(str_in(a0))), 1),
  "view:attrClass": run_lib((a0) => run_loop($view_attrClass(str_in(a0))), 1),
  "view:attrType": run_lib((a0) => run_loop($view_attrType(str_in(a0))), 1),
  "view:attrTitle": run_lib((a0) => run_loop($view_attrTitle(str_in(a0))), 1),
  "view:attrKey": run_lib((a0) => run_loop($view_attrKey(str_in(a0))), 1),
  "view:attrOn": run_lib((a0, a1) => run_loop($view_attrOn(str_in(a0), str_in(a1))), 2),
  "view:attrData": run_lib((a0, a1) => run_loop($view_attrData(str_in(a0), str_in(a1))), 2),
  "view:attrAria": run_lib((a0, a1) => run_loop($view_attrAria(str_in(a0), str_in(a1))), 2),
  "view:boolStr": run_lib((a0) => str_out(run_loop($view_boolStr(a0))), 1),
  "view:attrBool": run_lib((a0, a1) => run_loop($view_attrBool(str_in(a0), a1)), 2),
  "view:classAppend.empty": run_lib((a0, a1, a2) => str_out(run_loop($view_classAppend_empty(str_in(a0), str_in(a1), a2))), 3),
  "view:classAppend": run_lib((a0, a1) => str_out(run_loop($view_classAppend(str_in(a0), str_in(a1)))), 2),
  "view:classNext.emptyName": run_lib((a0, a1, a2) => str_out(run_loop($view_classNext_emptyName(str_in(a0), str_in(a1), a2))), 3),
  "view:classNext.on": run_lib((a0, a1, a2) => str_out(run_loop($view_classNext_on(str_in(a0), a1, str_in(a2)))), 3),
  "view:classValue.go": run_lib((a0, a1) => str_out(run_loop($view_classValue_go(a0, str_in(a1)))), 2),
  "view:classValue": run_lib((a0) => str_out(run_loop($view_classValue(a0))), 1),
  "view:classes": run_lib((a0) => run_loop($view_classes(a0)), 1),
  "view:viewWhen": run_lib((a0, a1) => run_loop($view_viewWhen(a0, a1)), 2),
  "view:viewWhenAll": run_lib((a0, a1) => run_loop($view_viewWhenAll(a0, a1)), 2),
  "view:viewConcat": run_lib((a0, a1) => run_loop($view_viewConcat(a0, a1)), 2),
  "view:viewJoin": run_lib((a0) => run_loop($view_viewJoin(a0)), 1),
  "view:viewMapText": run_lib((a0) => run_loop($view_viewMapText(a0)), 1),
  "view:asTextI": run_lib((a0, a1) => run_loop($view_asTextI(nat_in(a0), str_in(a1))), 2),
  "view:viewMapTextI.go": run_lib((a0, a1) => run_loop($view_viewMapTextI_go(a0, nat_in(a1))), 2),
  "view:viewMapTextI": run_lib((a0) => run_loop($view_viewMapTextI(a0)), 1),
  maxChips: run_lib(() => run_loop($maxChips()), 0),
  catalog: run_lib(() => run_loop($catalog()), 0),
  toolAllowed: run_lib((a0, a1) => run_loop($toolAllowed(a0, a1)), 2),
  offeredCons: run_lib((a0, a1, a2) => run_loop($offeredCons(a0, a1, a2)), 3),
  offeredFrom: run_lib((a0, a1) => run_loop($offeredFrom(a0, a1)), 2),
  offered: run_lib((a0) => run_loop($offered(a0)), 1),
  hasId: run_lib((a0, a1) => run_loop($hasId(a0, str_in(a1))), 2),
  idCount: run_lib((a0) => run_loop($idCount(a0)), 1),
  appendId: run_lib((a0, a1) => run_loop($appendId(a0, str_in(a1))), 2),
  addIdFull: run_lib((a0, a1, a2) => run_loop($addIdFull(a0, a1, str_in(a2))), 3),
  addIdUnique: run_lib((a0, a1, a2, a3) => run_loop($addIdUnique(a0, a1, a2, str_in(a3))), 4),
  addId: run_lib((a0, a1) => run_loop($addId(a0, str_in(a1))), 2),
  removeCons: run_lib((a0, a1, a2) => run_loop($removeCons(a0, str_in(a1), a2)), 3),
  removeId: run_lib((a0, a1) => run_loop($removeId(a0, str_in(a1))), 2),
  blockMark: run_lib(() => str_out(run_loop($blockMark())), 0),
  blockHeader: run_lib((a0) => str_out(run_loop($blockHeader(a0))), 1),
  instructionBlock: run_lib((a0, a1) => str_out(run_loop($instructionBlock(a0, a1))), 2),
  keyOf: run_lib((a0, a1) => str_out(run_loop($keyOf(str_in(a0), str_in(a1)))), 2),
  nameMsg: run_lib((a0) => str_out(run_loop($nameMsg(str_in(a0)))), 1),
  descMsg: run_lib((a0) => str_out(run_loop($descMsg(str_in(a0)))), 1),
  instructionMsg: run_lib((a0) => str_out(run_loop($instructionMsg(str_in(a0)))), 1),
  headText: run_lib(() => str_out(run_loop($headText())), 0),
  footText: run_lib(() => str_out(run_loop($footText())), 0),
  listLabel: run_lib(() => str_out(run_loop($listLabel())), 0),
  chipsLabel: run_lib(() => str_out(run_loop($chipsLabel())), 0),
  itemId: run_lib((a0) => str_out(run_loop($itemId(nat_in(a0)))), 1),
  iconSlot: run_lib((a0) => run_loop($iconSlot(str_in(a0))), 1),
  textNode: run_lib((a0) => run_loop($textNode(str_in(a0))), 1),
  itemNode: run_lib((a0, a1, a2) => run_loop($itemNode(nat_in(a0), a1, str_in(a2))), 3),
  "itemViews.go": run_lib((a0, a1, a2) => run_loop($itemViews_go(a0, str_in(a1), nat_in(a2))), 3),
  itemViews: run_lib((a0, a1) => run_loop($itemViews(a0, str_in(a1))), 2),
  menuView: run_lib((a0, a1, a2) => run_loop($menuView(a0, a1, str_in(a2))), 3),
  chipNode: run_lib((a0) => run_loop($chipNode(a0)), 1),
  chipViews: run_lib((a0) => run_loop($chipViews(a0)), 1)
};
export {
  toolmentions_default as default
};
