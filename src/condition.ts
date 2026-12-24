// Evaluates the small expression language of compatible_printers_condition, e.g.
//   printer_notes=~/.*PRINTER_MODEL_COREONE[^_a-zA-Z0-9].*/ and nozzle_diameter[0]==0.4
type Value = string | number | boolean;
type Token = { t: "num" | "str" | "re" | "id" | "op"; v: string };

function tokens(src: string): Token[] {
  const out: Token[] = [];
  const re = /\s*(?:(\d+(?:\.\d+)?|\.\d+)|"((?:[^"\\]|\\.)*)"|([A-Za-z_]\w*)|(=~|!~|==|!=|<>|<=|>=|&&|\|\||[<>!()[\]=]))/y;
  let i = 0;
  while (i < src.length) {
    if (!src.slice(i).trim()) break;
    const prev = out.at(-1);
    if (prev?.t === "op" && (prev.v === "=~" || prev.v === "!~")) {
      const m = /^\s*\/((?:[^/\\]|\\.)*)\//.exec(src.slice(i));
      if (!m) throw new Error(`Expected a pattern at ${i} in: ${src}`);
      out.push({ t: "re", v: m[1] }); i += m[0].length; continue;
    }
    re.lastIndex = i;
    const m = re.exec(src);
    if (!m) throw new Error(`Can't read condition at ${i}: ${src}`);
    i = re.lastIndex;
    if (m[1] !== undefined) out.push({ t: "num", v: m[1] });
    else if (m[2] !== undefined) out.push({ t: "str", v: m[2] });
    else if (m[3] !== undefined) out.push(["and", "or", "not"].includes(m[3]) ? { t: "op", v: ({ and: "&&", or: "||", not: "!" } as Record<string, string>)[m[3]] } : { t: "id", v: m[3] });
    else out.push({ t: "op", v: m[4] });
  }
  return out;
}

export function evaluate(src: string, vars: Record<string, unknown>): boolean {
  const ts = tokens(src);
  let i = 0;
  const eat = (v: string) => ts[i]?.t === "op" && ts[i].v === v ? (i++, true) : false;
  const need = (v: string) => { if (!eat(v)) throw new Error(`Expected "${v}" in: ${src}`); };
  const or = (): Value => { let a = and(); while (eat("||")) { const b = and(); a = !!a || !!b; } return a; };
  const and = (): Value => { let a = not(); while (eat("&&")) { const b = not(); a = !!a && !!b; } return a; };
  const not = (): Value => eat("!") ? !not() : compare();
  const compare = (): Value => {
    const a = atom();
    const op = ts[i]?.t === "op" ? ts[i].v : "";
    if (op === "=~" || op === "!~") {
      i++;
      const hit = new RegExp(`^(?:${ts[i++].v})$`, "s").test(String(a)); // whole string, as OrcaSlicer matches
      return op === "=~" ? hit : !hit;
    }
    if (!["==", "=", "!=", "<>", "<", ">", "<=", ">="].includes(op)) return a;
    i++;
    const b = atom();
    const numeric = a !== "" && b !== "" && !Number.isNaN(Number(a)) && !Number.isNaN(Number(b));
    const [x, y] = numeric ? [Number(a), Number(b)] : [String(a), String(b)];
    switch (op) { case "==": case "=": return x === y; case "!=": case "<>": return x !== y; case "<": return x < y; case ">": return x > y; case "<=": return x <= y; default: return x >= y; }
  };
  const atom = (): Value => {
    if (eat("(")) { const v = or(); need(")"); return v; }
    const t = ts[i++];
    if (!t || t.t === "op" || t.t === "re") throw new Error(`Can't read condition: ${src}`);
    if (t.t === "num") return Number(t.v);
    if (t.t === "str") return t.v;
    if (t.v === "true" || t.v === "false") return t.v === "true";
    let index = 0;
    if (eat("[")) { index = Number(ts[i++]?.v); need("]"); }
    const v = vars[t.v];
    return String((Array.isArray(v) ? v[index] ?? v[0] : v) ?? "");
  };
  const result = or();
  if (i !== ts.length) throw new Error(`Unexpected text in condition: ${src}`);
  return !!result;
}
