/**
 * Descrição de dados de um boneco. É o formato que será salvo localmente
 * e, nos próximos marcos, o formato de cada jogador de um time.
 */

// "longo" (exibido como "Médio") mantém a chave antiga para não quebrar bonecos salvos.
export const HAIR_STYLES = [
  "careca",
  "curto",
  "cacheado",
  "moicano",
  "longo",
  "comprido",
  "cachos-longos",
  "bone",
] as const;
export type HairStyle = (typeof HAIR_STYLES)[number];

export const HAIR_STYLE_LABELS: Record<HairStyle, string> = {
  careca: "Careca",
  curto: "Curto",
  moicano: "Moicano",
  cacheado: "Cacheado",
  longo: "Médio",
  comprido: "Comprido",
  "cachos-longos": "Cachos longos",
  bone: "Boné",
};

export const SLEEVE_LENGTHS = ["curta", "longa"] as const;
export type SleeveLength = (typeof SLEEVE_LENGTHS)[number];

export const SLEEVE_LABELS: Record<SleeveLength, string> = {
  curta: "Manga curta",
  longa: "Manga longa",
};

export const LEGWEAR = ["calcao", "calca"] as const;
export type Legwear = (typeof LEGWEAR)[number];

export const LEGWEAR_LABELS: Record<Legwear, string> = {
  calcao: "Calção",
  calca: "Calça",
};

export interface CharacterSpec {
  version: 1;
  name: string;
  number: number;
  skinColor: string;
  hair: { style: HairStyle; color: string };
  shirt: { primary: string; secondary: string; sleeves: SleeveLength };
  /** Calção (linha) ou calça comprida (goleiro). A cor é shortsColor. */
  legwear: Legwear;
  shortsColor: string;
  socksColor: string;
  bootsColor: string;
  gloves: boolean;
  /** Faixa / elástico de cabelo (acessório), com a cor dela. */
  headband: { enabled: boolean; color: string };
}

export const NAME_MAX_LENGTH = 12;
export const NUMBER_MIN = 0;
export const NUMBER_MAX = 99;

export const PALETTES = {
  skin: ["#f6d7b0", "#eab98b", "#d19a6a", "#a86b3c", "#7a4a26", "#4b2c17", "#ffd23f"],
  hair: ["#1b1b1b", "#4a2c17", "#8b5a2b", "#d8a84e", "#f2e2a0", "#c8462c", "#e9e9e9", "#2d6cdf"],
  kit: [
    "#ffffff", "#1b1b1b", "#d62828", "#f77f00", "#fcbf49", "#2a9d3f",
    "#1d4ed8", "#38bdf8", "#7c3aed", "#ec4899", "#7f1d1d", "#0f2a5f",
  ],
} as const;

export const DEFAULT_CHARACTER: CharacterSpec = {
  version: 1,
  name: "CRAQUE",
  number: 10,
  skinColor: "#ffd23f",
  hair: { style: "curto", color: "#4a2c17" },
  shirt: { primary: "#fcbf49", secondary: "#2a9d3f", sleeves: "curta" },
  legwear: "calcao",
  shortsColor: "#1d4ed8",
  socksColor: "#ffffff",
  bootsColor: "#1b1b1b",
  gloves: false,
  headband: { enabled: false, color: "#d62828" },
};

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

function pick<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

export function randomCharacter(): CharacterSpec {
  return {
    version: 1,
    name: pick(["CRAQUE", "FOGUETE", "MURALHA", "TROVÃO", "RAIO", "PAREDÃO"]),
    number: 1 + Math.floor(Math.random() * 30),
    skinColor: pick(PALETTES.skin),
    hair: { style: pick(HAIR_STYLES), color: pick(PALETTES.hair) },
    shirt: { primary: pick(PALETTES.kit), secondary: pick(PALETTES.kit), sleeves: pick(SLEEVE_LENGTHS) },
    legwear: Math.random() < 0.2 ? "calca" : "calcao",
    shortsColor: pick(PALETTES.kit),
    socksColor: pick(PALETTES.kit),
    bootsColor: pick(PALETTES.kit),
    gloves: Math.random() < 0.15,
    headband: { enabled: Math.random() < 0.2, color: pick(PALETTES.kit) },
  };
}

/** Normaliza o nome: maiúsculas, sem caracteres de controle, tamanho limitado. */
export function sanitizeName(raw: string): string {
  return raw
    .replace(/[\p{C}]/gu, "")
    .trim()
    .toUpperCase()
    .slice(0, NAME_MAX_LENGTH);
}

export function clampNumber(raw: number): number {
  if (!Number.isFinite(raw)) return DEFAULT_CHARACTER.number;
  return Math.min(NUMBER_MAX, Math.max(NUMBER_MIN, Math.round(raw)));
}

/**
 * Valida um valor desconhecido (ex.: JSON lido do armazenamento local).
 * Retorna null se o formato não for um CharacterSpec válido.
 */
export function parseCharacterSpec(value: unknown): CharacterSpec | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  const hair = v.hair as Record<string, unknown> | undefined;
  const shirt = v.shirt as Record<string, unknown> | undefined;

  const isColor = (c: unknown): c is string => typeof c === "string" && HEX_COLOR.test(c);

  if (v.version !== 1) return null;
  if (typeof v.name !== "string" || typeof v.number !== "number") return null;
  if (!isColor(v.skinColor) || !isColor(v.shortsColor) || !isColor(v.bootsColor)) return null;
  if (!hair || !isColor(hair.color) || !HAIR_STYLES.includes(hair.style as HairStyle)) return null;
  if (!shirt || !isColor(shirt.primary) || !isColor(shirt.secondary)) return null;
  if (typeof v.gloves !== "boolean") return null;

  // Campos adicionados depois da primeira versão: bonecos salvos antes
  // deles recebem o valor padrão em vez de serem descartados.
  const sleeves = SLEEVE_LENGTHS.includes(shirt.sleeves as SleeveLength)
    ? (shirt.sleeves as SleeveLength)
    : DEFAULT_CHARACTER.shirt.sleeves;
  const socksColor = isColor(v.socksColor) ? v.socksColor : DEFAULT_CHARACTER.socksColor;
  const legwear = LEGWEAR.includes(v.legwear as Legwear) ? (v.legwear as Legwear) : DEFAULT_CHARACTER.legwear;
  const band = v.headband as Record<string, unknown> | undefined;
  const headband =
    band && typeof band.enabled === "boolean" && isColor(band.color)
      ? { enabled: band.enabled, color: band.color }
      : { ...DEFAULT_CHARACTER.headband };

  return {
    version: 1,
    name: sanitizeName(v.name),
    number: clampNumber(v.number),
    skinColor: v.skinColor,
    hair: { style: hair.style as HairStyle, color: hair.color },
    shirt: { primary: shirt.primary, secondary: shirt.secondary, sleeves },
    legwear,
    shortsColor: v.shortsColor,
    socksColor,
    bootsColor: v.bootsColor,
    gloves: v.gloves,
    headband,
  };
}
