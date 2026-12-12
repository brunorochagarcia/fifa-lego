import { parseCharacterSpec, type CharacterSpec } from "../character/spec";

/** Um jogador do elenco: o boneco mais a identidade dele no armazenamento. */
export interface PlayerRecord {
  id: string;
  spec: CharacterSpec;
  updatedAt: string;
}

/** Ids gerados por crypto.randomUUID() (servidor) ou pelo armazenamento local. */
export const PLAYER_ID_PATTERN = /^[a-z0-9-]{8,64}$/;

export function parsePlayerRecord(value: unknown): PlayerRecord | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  if (typeof v.id !== "string" || !PLAYER_ID_PATTERN.test(v.id)) return null;
  if (typeof v.updatedAt !== "string" || Number.isNaN(Date.parse(v.updatedAt))) return null;
  const spec = parseCharacterSpec(v.spec);
  return spec ? { id: v.id, spec, updatedAt: v.updatedAt } : null;
}

export function sortByRecent(players: PlayerRecord[]): PlayerRecord[] {
  return [...players].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
