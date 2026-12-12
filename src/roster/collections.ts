import {
  COLLECTION_PARSERS,
  type CollectionName,
  type PlayerRecord,
  type TeamRecord,
} from "./types";
import { storage } from "../storage";

/** Armazenamento "burro" de registros com id: as regras ficam no RosterService. */
export interface Collection<T extends { id: string }> {
  list(): Promise<T[]>;
  put(record: T): Promise<T>;
  remove(id: string): Promise<void>;
}

export interface Backend {
  /** Texto para o usuário saber onde os dados ficam guardados. */
  readonly location: string;
  teams: Collection<TeamRecord>;
  players: Collection<PlayerRecord>;
}

/** Usa a pasta do projeto quando o servidor de desenvolvimento responde; senão, o navegador. */
export async function createBackend(): Promise<Backend> {
  // No site publicado (build) não existe o servidor da pasta: nem tenta.
  if (!import.meta.env.PROD) {
    const teams = new FolderCollection<TeamRecord>("teams");
    try {
      await teams.list();
      return { location: "pasta do projeto (data/)", teams, players: new FolderCollection("players") };
    } catch {
      // servidor fora do ar: cai para o navegador
    }
  }
  return {
    location: "este navegador",
    teams: new BrowserCollection<TeamRecord>("teams"),
    players: new BrowserCollection<PlayerRecord>("players"),
  };
}

// ------------------------------------------------------------------ pasta (servidor)

class FolderCollection<T extends { id: string }> implements Collection<T> {
  private readonly url: string;
  private readonly parse: (value: unknown) => T | null;

  constructor(name: CollectionName) {
    this.url = `/api/data/${name}`;
    this.parse = COLLECTION_PARSERS[name] as (value: unknown) => T | null;
  }

  async list(): Promise<T[]> {
    const body = await request(this.url, { method: "GET" });
    if (!Array.isArray(body)) throw new Error("Resposta inesperada do servidor.");
    return body.map(this.parse).filter((r): r is T => r !== null);
  }

  async put(record: T): Promise<T> {
    const body = await request(`${this.url}/${encodeURIComponent(record.id)}`, {
      method: "PUT",
      body: JSON.stringify(record),
    });
    const saved = this.parse(body);
    if (!saved) throw new Error("Resposta inesperada do servidor.");
    return saved;
  }

  async remove(id: string): Promise<void> {
    await request(`${this.url}/${encodeURIComponent(id)}`, { method: "DELETE" });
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

// ------------------------------------------------------------------ navegador

/**
 * Times e jogadores da pasta data/ embutidos no build. Num site estático
 * (GitHub Pages) não há servidor para ler a pasta: eles viram o ponto de
 * partida de quem abre o jogo pela primeira vez.
 */
const SEEDS: Record<CollectionName, unknown[]> = {
  teams: Object.values(import.meta.glob("/data/teams/*.json", { eager: true, import: "default" })),
  players: Object.values(import.meta.glob("/data/players/*.json", { eager: true, import: "default" })),
};

/** Fallback sem servidor (ex.: build estático): localStorage deste navegador. */
class BrowserCollection<T extends { id: string }> implements Collection<T> {
  private readonly key: string;
  private readonly parse: (value: unknown) => T | null;

  constructor(name: CollectionName) {
    this.key = `fifa-lego.${name}.v1`;
    this.parse = COLLECTION_PARSERS[name] as (value: unknown) => T | null;
    // Primeira visita neste navegador: começa com os times que vieram no jogo.
    if (storage.getItem(this.key) === null) {
      try {
        this.write(SEEDS[name].map(this.parse).filter((r): r is T => r !== null));
      } catch {
        // sem espaço para salvar: segue sem os times de exemplo
      }
    }
  }

  async list(): Promise<T[]> {
    return this.read();
  }

  async put(record: T): Promise<T> {
    const saved = this.parse(record);
    if (!saved) throw new Error("Registro inválido.");
    this.write([...this.read().filter((r) => r.id !== saved.id), saved]);
    return saved;
  }

  async remove(id: string): Promise<void> {
    this.write(this.read().filter((r) => r.id !== id));
  }

  private read(): T[] {
    try {
      const raw: unknown = JSON.parse(storage.getItem(this.key) ?? "[]");
      return Array.isArray(raw) ? raw.map(this.parse).filter((r): r is T => r !== null) : [];
    } catch {
      return [];
    }
  }

  private write(records: T[]): void {
    try {
      storage.setItem(this.key, JSON.stringify(records));
    } catch {
      throw new Error("Não foi possível salvar neste navegador.");
    }
  }
}
