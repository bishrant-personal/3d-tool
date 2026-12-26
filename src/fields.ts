// One setting as the panel shows it, and what it takes. Runs on both sides, so it must stay free of anything from Node.

/** What another setting has to be before this one does anything. Without a value it can't be told, so that counts as met. */
export type Need = { key: string; is?: string[]; not?: string[]; say: string };
export type Field = {
  key: string; label: string; unit?: string; type: "number" | "percent" | "bool" | "enum" | "text"; options?: string[]; min?: number; max?: number;
  /** the most where a percentage is typed, for "text" */ most?: number; /** no decimals */ whole?: true; /** less common, so tucked away */ more?: true; /** only means something on this plate */ plate?: string;
  needs?: Need[]; /** something to know about it */ hint?: string;
  only?: "heated chamber" | "side fan" | "exhaust fan" | "bambu" | "not bambu" | "relative extrusion";
};

/** The first thing in the way, or undefined if the setting does something now. */
export const unmet = (f: Pick<Field, "needs">, value: (key: string) => string | undefined): Need | undefined =>
  f.needs?.find((n) => { const v = value(n.key); return !!v && (n.is ? !n.is.includes(v) : !!n.not?.includes(v)); });

/** What a number, percentage or either has to be, if this isn't it. */
export function misfit(f: Field, value: string): string | undefined {
  const s = value.trim(), m = /^(-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?)\s*(%?)$/i.exec(s), n = m ? Number(m[1]) : NaN, part = f.type === "text" && m?.[2] === "%";
  const unit = f.unit?.replace(/ or %$/, ""), max = part ? f.most ?? f.max : f.max, u = part ? " %" : unit ? ` ${unit}` : "", { min } = f;
  if (!m) return f.type !== "text" || f.unit === "%" ? "a number" : "a number or a percentage";
  if (!Number.isFinite(n) || m[2] && f.type === "number" && !f.unit?.includes("%")) return "a number";
  if (f.whole && n % 1) return "a whole number";
  if (min !== undefined && n < min || max !== undefined && n > max) return min === undefined ? `${max}${u} or less` : max === undefined ? `${min}${u} or more` : `from ${min} to ${max}${u}`;
}

const TREE = ["tree_slim", "tree_strong", "tree_hybrid", "organic"], NORMAL = ["grid", "snug"];
/** Whether a support style goes with a support type. OrcaSlicer quietly uses its default for the others. */
export const styleFits = (style: string, type: string) => !type || !(type.startsWith("tree") ? NORMAL : TREE).includes(style);
