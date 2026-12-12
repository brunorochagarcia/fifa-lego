import { parseCharacterSpec, type CharacterSpec } from "../character/spec";
import type { Backend } from "./collections";
import {
  GOALKEEPER_SLOT,
  TEAM_SIZE,
  sanitizeTeamName,
  type PlayerRecord,
  type TeamRecord,
} from "./types";

const DEFAULT_TEAM_NAME = "Meu time";
const LEGACY_SINGLE_KEY = "fifa-lego.character.v1";

/**
 * Regras do elenco: cada time tem 7 vagas (0 = goleiro) e cada vaga tem no
 * máximo um jogador. Mantém em memória o que foi lido do armazenamento.
 */
export class RosterService {
  teams: TeamRecord[] = [];
  private players: PlayerRecord[] = [];

  constructor(private readonly backend: Backend) {}

  get location(): string {
    return this.backend.location;
  }

  /** Carrega tudo e arruma dados antigos. Retorna um aviso se algo foi migrado. */
  async load(): Promise<string | null> {
    [this.teams, this.players] = await Promise.all([this.backend.teams.list(), this.backend.players.list()]);
    this.sortTeams();

    const moved = await this.adoptOrphans();
    if (this.teams.length === 0) await this.createTeam(DEFAULT_TEAM_NAME);
    return moved > 0 ? `${moved} jogador(es) sem time foram colocados em "${DEFAULT_TEAM_NAME}".` : null;
  }

  /** As 7 vagas do time, na ordem; null = vaga livre. */
  slotsOf(teamId: string): Array<PlayerRecord | null> {
    const slots: Array<PlayerRecord | null> = Array.from({ length: TEAM_SIZE }, () => null);
    for (const player of this.players) {
      if (player.teamId === teamId && player.slot !== null) slots[player.slot] = player;
    }
    return slots;
  }

  firstFreeSlot(teamId: string): number | null {
    const index = this.slotsOf(teamId).indexOf(null);
    return index < 0 ? null : index;
  }

  async createTeam(rawName: string): Promise<TeamRecord> {
    const name = sanitizeTeamName(rawName) || `Time ${this.teams.length + 1}`;
    const team = await this.backend.teams.put({ id: randomId(), name, updatedAt: now() });
    this.teams.push(team);
    this.sortTeams();
    return team;
  }

  async renameTeam(teamId: string, rawName: string): Promise<TeamRecord> {
    const team = this.requireTeam(teamId);
    const name = sanitizeTeamName(rawName);
    if (!name) throw new Error("O time precisa de um nome.");
    const saved = await this.backend.teams.put({ ...team, name, updatedAt: now() });
    this.teams = this.teams.map((t) => (t.id === teamId ? saved : t));
    this.sortTeams();
    return saved;
  }

  /** Exclui o time e todos os jogadores dele. */
  async deleteTeam(teamId: string): Promise<void> {
    for (const player of this.slotsOf(teamId)) {
      if (player) await this.backend.players.remove(player.id);
    }
    await this.backend.teams.remove(teamId);
    this.players = this.players.filter((p) => p.teamId !== teamId);
    this.teams = this.teams.filter((t) => t.id !== teamId);
  }

  /** Salva o boneco na vaga: atualiza quem já está lá ou cria um jogador novo. */
  async savePlayer(teamId: string, slot: number, spec: CharacterSpec): Promise<PlayerRecord> {
    this.requireTeam(teamId);
    if (!Number.isInteger(slot) || slot < 0 || slot >= TEAM_SIZE) throw new Error("Vaga inválida.");
    const occupant = this.slotsOf(teamId)[slot];
    const saved = await this.backend.players.put({
      id: occupant?.id ?? randomId(),
      teamId,
      slot,
      spec,
      updatedAt: now(),
    });
    this.players = [...this.players.filter((p) => p.id !== saved.id), saved];
    return saved;
  }

  async clearSlot(teamId: string, slot: number): Promise<void> {
    const occupant = this.slotsOf(teamId)[slot];
    if (!occupant) return;
    await this.backend.players.remove(occupant.id);
    this.players = this.players.filter((p) => p.id !== occupant.id);
  }

  // ---------------------------------------------------------------- migração

  /**
   * Jogadores sem time válido, sem vaga ou disputando vaga ocupada (dados de
   * versões antigas) vão para vagas livres de "Meu time"; goleiros com luvas
   * ficam com o gol se ele estiver livre.
   */
  private async adoptOrphans(): Promise<number> {
    const legacy = this.takeLegacySingleCharacter();
    const teamIds = new Set(this.teams.map((t) => t.id));
    const taken = new Set<string>();
    const orphans: CharacterSpec[] = legacy ? [legacy] : [];
    const orphanRecords: PlayerRecord[] = [];

    for (const player of [...this.players].sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))) {
      const key = `${player.teamId}:${player.slot}`;
      if (player.teamId && teamIds.has(player.teamId) && player.slot !== null && !taken.has(key)) {
        taken.add(key);
      } else {
        orphanRecords.push(player);
      }
    }
    if (orphans.length + orphanRecords.length === 0) return 0;

    let team = this.teams.find((t) => t.name === DEFAULT_TEAM_NAME) ?? (await this.createTeam(DEFAULT_TEAM_NAME));
    const place = async (spec: CharacterSpec, id?: string): Promise<void> => {
      const slots = this.slotsOf(team.id);
      let slot = spec.gloves && slots[GOALKEEPER_SLOT] === null ? GOALKEEPER_SLOT : slots.indexOf(null);
      if (slot < 0) {
        team = await this.createTeam(`${DEFAULT_TEAM_NAME} ${this.teams.length + 1}`);
        slot = spec.gloves ? GOALKEEPER_SLOT : 1;
      }
      const saved = await this.backend.players.put({
        id: id ?? randomId(),
        teamId: team.id,
        slot,
        spec,
        updatedAt: now(),
      });
      this.players = [...this.players.filter((p) => p.id !== saved.id), saved];
    };

    for (const record of orphanRecords) {
      // Sai da vaga disputada antes de ser recolocado.
      this.players = this.players.map((p) => (p.id === record.id ? { ...p, teamId: null, slot: null } : p));
      await place(record.spec, record.id);
    }
    for (const spec of orphans) await place(spec);
    return orphans.length + orphanRecords.length;
  }

  private takeLegacySingleCharacter(): CharacterSpec | null {
    try {
      const raw = localStorage.getItem(LEGACY_SINGLE_KEY);
      const spec = raw === null ? null : parseCharacterSpec(JSON.parse(raw));
      localStorage.removeItem(LEGACY_SINGLE_KEY);
      return spec;
    } catch {
      return null;
    }
  }

  // ---------------------------------------------------------------- utilitários

  private requireTeam(teamId: string): TeamRecord {
    const team = this.teams.find((t) => t.id === teamId);
    if (!team) throw new Error("Time não encontrado.");
    return team;
  }

  private sortTeams(): void {
    this.teams.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  }
}

function now(): string {
  return new Date().toISOString();
}

/** crypto.randomUUID só existe em HTTPS/localhost; o iPad acessa por http://<ip>. */
function randomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
