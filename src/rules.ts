// How a preset's rules turn the maker's own values into new ones. Runs on both sides, so it must stay free of anything from Node.
/**
 * "<60" is a ceiling on the value so far, ">6" a floor, "x0.5" a multiple of it, and anything else is the value itself.
 * Three more follow the layer height: ">=0.2mm" is a distance rounded up to whole layers, "=2 layers" that many layers, and ">1mm thick" a number of layers at least so thick.
 * Several can be given with a comma between them.
 */
export type Rules = Record<string, string>;

const whole = (n: number) => Math.ceil(n - 1e-6), tidy = (n: number) => String(+n.toFixed(3));
/** The value a rule gives, or undefined to leave it alone. */
export function apply(rule: string, base: string | undefined, layer = 0.2): string | undefined {
  if (/^[<>x=].*,/.test(rule)) { const v = rule.split(/, */).reduce((now, r) => apply(r, now, layer) ?? now, base); return v === base ? undefined : v; }
  const gap = /^>=([\d.]+)mm$/.exec(rule), layers = /^=(\d+) layers$/.exec(rule), thick = /^>([\d.]+)mm thick$/.exec(rule);
  if (gap) return apply(tidy(Math.max(1, whole(Number(gap[1]) / layer)) * layer), base);
  if (layers) return apply(tidy(Number(layers[1]) * layer), base);
  if (thick) return apply(`>${whole(Number(thick[1]) / layer)}`, base);
  const m = /^([<>x])(\d+(?:\.\d+)?)$/.exec(rule);
  if (!m) return rule === base ? undefined : rule;
  const n = Number(m[2]), now = base ? Number(base) : NaN;
  if (m[1] === ">") return now >= n ? undefined : String(n);
  // Nothing to limit where the preset says nothing, gives a percentage of something else, or 0 for "same as default".
  if (!(now > 0)) return undefined;
  if (m[1] === "<") return now <= n ? undefined : String(n);
  return tidy(now * n);
}
/** Applies sets of rules one after another, each on what the last one left. Returns what ends up different. `layer` is a layer height set by hand. */
export function stack(base: Record<string, string>, sets: Rules[], [low, high]: number[] = [0, Infinity], layer?: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const { layer_height: rule } of sets) {
    const v = rule && apply(rule, out.layer_height ?? base.layer_height);
    if (v) out.layer_height = String(Math.min(high, Math.max(low, Number(v))));
  }
  const height = Number(layer || out.layer_height || base.layer_height) || 0.2;
  for (const rules of sets) for (const [k, rule] of Object.entries(rules)) {
    const v = k === "layer_height" ? undefined : apply(rule, out[k] ?? base[k], height);
    if (v !== undefined) out[k] = v;
  }
  for (const [k, v] of Object.entries(out)) if (v === base[k] || v !== "" && Number(v) === Number(base[k] || NaN)) delete out[k];
  return out;
}
