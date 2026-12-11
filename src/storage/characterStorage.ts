import { parseCharacterSpec, type CharacterSpec } from "../character/spec";

const STORAGE_KEY = "fifa-lego.character.v1";

export function saveCharacter(spec: CharacterSpec): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(spec));
    return true;
  } catch {
    // Armazenamento cheio ou bloqueado (ex.: navegação privada no Safari).
    return false;
  }
}

export function loadCharacter(): CharacterSpec | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw === null ? null : parseCharacterSpec(JSON.parse(raw));
  } catch {
    return null;
  }
}
