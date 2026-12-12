import { parseCharacterSpec, type CharacterSpec } from "../character/spec";

/** 7v7: vaga 0 é o goleiro, vagas 1–6 são jogadores de linha. */
export const TEAM_SIZE = 7;
export const GOALKEEPER_SLOT = 0;
export const TEAM_NAME_MAX_LENGTH = 20;

export interface TeamRecord {
  id: string;
  name: string;
  updatedAt: string;
}

/** Um jogador: o boneco mais o time e a vaga que ocupa. */
export interface PlayerRecord {
  id: string;
  /** null = jogador salvo antes de existirem times (é migrado ao carregar). */
  teamId: string | null;
  slot: number | null;
  spec: CharacterSpec;
  updatedAt: string;
}

export const RECORD_ID_PATTERN = /^[a-z0-9-]{8,64}$/;

export function sanitizeTeamName(raw: string): string {
  return raw.replace(/[\p{C}]/gu, "").trim().slice(0, TEAM_NAME_MAX_LENGTH);
}

function hasIdentity(v: Record<string, unknown>): boolean {
  return (
    typeof v.id === "string" &&
    RECORD_ID_PATTERN.test(v.id) &&
    typeof v.updatedAt === "string" &&
    !Number.isNaN(Date.parse(v.updatedAt))
  );
}

export function parseTeamRecord(value: unknown): TeamRecord | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  if (!hasIdentity(v) || typeof v.name !== "string") return null;
  const name = sanitizeTeamName(v.name);
  return name ? { id: v.id as string, name, updatedAt: v.updatedAt as string } : null;
}

export function parsePlayerRecord(value: unknown): PlayerRecord | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  if (!hasIdentity(v)) return null;
  const spec = parseCharacterSpec(v.spec);
  if (!spec) return null;

  const teamId = typeof v.teamId === "string" && RECORD_ID_PATTERN.test(v.teamId) ? v.teamId : null;
  const slot =
    typeof v.slot === "number" && Number.isInteger(v.slot) && v.slot >= 0 && v.slot < TEAM_SIZE ? v.slot : null;
  return { id: v.id as string, teamId, slot, spec, updatedAt: v.updatedAt as string };
}

/** Coleções gravadas em disco, cada uma com o validador dos seus registros. */
export const COLLECTION_PARSERS = {
  teams: parseTeamRecord,
  players: parsePlayerRecord,
} as const;

export type CollectionName = keyof typeof COLLECTION_PARSERS;

export function isCollectionName(name: string): name is CollectionName {
  return Object.hasOwn(COLLECTION_PARSERS, name);
}
