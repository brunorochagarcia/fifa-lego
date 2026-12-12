import { parseCharacterSpec, type CharacterSpec } from "../character/spec";
import { parsePlayerRecord, sortByRecent, type PlayerRecord } from "./types";

export interface PlayerStore {
  /** Texto para o usuário saber onde o elenco fica guardado. */
  readonly location: string;
  list(): Promise<PlayerRecord[]>;
  create(spec: CharacterSpec): Promise<PlayerRecord>;
  update(id: string, spec: CharacterSpec): Promise<PlayerRecord>;
  remove(id: string): Promise<void>;
}

const API = "/api/players";

/** Usa a pasta do projeto quando o servidor de desenvolvimento responde; senão, o navegador. */
export async function createPlayerStore(): Promise<PlayerStore> {
  const folder = new FolderPlayerStore();
  try {
    await folder.list();
    return folder;
  } catch {
    return new BrowserPlayerStore();
  }
}

/** Arquivos JSON em data/players, via API do servidor de desenvolvimento. */
class FolderPlayerStore implements PlayerStore {
  readonly location = "pasta do projeto (data/players)";

  async list(): Promise<PlayerRecord[]> {
    const body = await request(API, { method: "GET" });
    if (!Array.isArray(body)) throw new Error("Resposta inesperada do servidor.");
    return body.map(parsePlayerRecord).filter((r): r is PlayerRecord => r !== null);
  }

  async create(spec: CharacterSpec): Promise<PlayerRecord> {
    return toRecord(await request(API, { method: "POST", body: JSON.stringify({ spec }) }));
  }

  async update(id: string, spec: CharacterSpec): Promise<PlayerRecord> {
    return toRecord(await request(`${API}/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify({ spec }) }));
  }

  async remove(id: string): Promise<void> {
    await request(`${API}/${encodeURIComponent(id)}`, { method: "DELETE" });
  }
}

async function request(url: string, init: RequestInit): Promise<unknown> {
  const response = await fetch(url, { ...init, headers: { "Content-Type": "application/json" } });
  const isJson = response.headers.get("Content-Type")?.includes("application/json") ?? false;
  const body: unknown = response.status === 204 || !isJson ? null : await response.json();
  if (!response.ok || (response.status !== 204 && !isJson)) {
    const message = (body as { error?: string } | null)?.error ?? `Erro ${response.status}`;
    throw new Error(message);
  }
  return body;
}

function toRecord(body: unknown): PlayerRecord {
  const record = parsePlayerRecord(body);
  if (!record) throw new Error("Resposta inesperada do servidor.");
  return record;
}

// ------------------------------------------------------------------ navegador

const BROWSER_KEY = "fifa-lego.players.v1";
const LEGACY_SINGLE_KEY = "fifa-lego.character.v1";

/** Fallback sem servidor (ex.: build estático): localStorage deste navegador. */
class BrowserPlayerStore implements PlayerStore {
  readonly location = "este navegador";

  async list(): Promise<PlayerRecord[]> {
    return sortByRecent(this.read());
  }

  async create(spec: CharacterSpec): Promise<PlayerRecord> {
    const record: PlayerRecord = { id: randomId(), spec, updatedAt: new Date().toISOString() };
    this.write([...this.read(), record]);
    return record;
  }

  async update(id: string, spec: CharacterSpec): Promise<PlayerRecord> {
    const players = this.read();
    const index = players.findIndex((p) => p.id === id);
    if (index < 0) throw new Error("Jogador não encontrado.");
    players[index] = { id, spec, updatedAt: new Date().toISOString() };
    this.write(players);
    return players[index];
  }

  async remove(id: string): Promise<void> {
    this.write(this.read().filter((p) => p.id !== id));
  }

  private read(): PlayerRecord[] {
    try {
      const raw: unknown = JSON.parse(localStorage.getItem(BROWSER_KEY) ?? "[]");
      return Array.isArray(raw) ? raw.map(parsePlayerRecord).filter((r): r is PlayerRecord => r !== null) : [];
    } catch {
      return [];
    }
  }

  private write(players: PlayerRecord[]): void {
    try {
      localStorage.setItem(BROWSER_KEY, JSON.stringify(players));
    } catch {
      throw new Error("Não foi possível salvar neste navegador.");
    }
  }
}

/** crypto.randomUUID só existe em HTTPS/localhost; o iPad acessa por http://<ip>. */
function randomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Traz para o elenco o boneco salvo pela versão antiga (um só, no navegador),
 * e apaga a chave antiga depois de copiado.
 */
export async function migrateLegacyCharacter(store: PlayerStore): Promise<void> {
  let legacy: CharacterSpec | null = null;
  try {
    const raw = localStorage.getItem(LEGACY_SINGLE_KEY);
    legacy = raw === null ? null : parseCharacterSpec(JSON.parse(raw));
  } catch {
    legacy = null;
  }
  if (!legacy) return;
  await store.create(legacy);
  localStorage.removeItem(LEGACY_SINGLE_KEY);
}
