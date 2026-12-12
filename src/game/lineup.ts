import { DEFAULT_CHARACTER, type CharacterSpec } from "../character/spec";
import type { RosterService } from "../roster/RosterService";
import { GOALKEEPER_SLOT, type PlayerRecord } from "../roster/types";

export interface Side {
  team: string;
  keeper: CharacterSpec;
  /** Quem bate os pênaltis (jogadores de linha). */
  shooters: CharacterSpec[];
}

/** Os dois lados do jogo: o seu time (do jogador escolhido) e um adversário. */
export interface Lineup {
  user: Side & { player: CharacterSpec };
  rival: Side;
}

/**
 * Monta os times a partir do elenco salvo. O adversário é outro time com
 * jogadores; se só houver um time, ele joga contra ele mesmo. Faltando
 * goleiro, entra um boneco padrão vestido de goleiro.
 */
export function buildLineup(roster: RosterService, chosen: PlayerRecord | null): Lineup {
  const filled = roster.teams.filter((team) => roster.slotsOf(team.id).some(Boolean));
  const userTeam = filled.find((team) => team.id === chosen?.teamId) ?? filled[0];
  const rivalTeam = filled.find((team) => team.id !== userTeam?.id) ?? userTeam;

  const side = (team: typeof userTeam): Side => {
    const slots = team ? roster.slotsOf(team.id) : [];
    const shooters = slots.filter((p): p is PlayerRecord => p !== null && p.slot !== GOALKEEPER_SLOT).map((p) => p.spec);
    return {
      team: team?.name ?? "Time",
      keeper: slots[GOALKEEPER_SLOT]?.spec ?? defaultKeeper(),
      shooters: shooters.length > 0 ? shooters : [DEFAULT_CHARACTER],
    };
  };
  const user = side(userTeam);
  const rival = side(rivalTeam);
  // Só um time salvo: ele joga contra ele mesmo, mas o placar precisa de dois nomes.
  if (rivalTeam === userTeam) rival.team = "Rival";
  return {
    user: { ...user, player: chosen?.spec ?? user.shooters[0] },
    rival,
  };
}

function defaultKeeper(): CharacterSpec {
  const spec = structuredClone(DEFAULT_CHARACTER);
  spec.name = "GOLEIRO";
  spec.number = 1;
  spec.gloves = true;
  spec.legwear = "calca";
  spec.shirt = { primary: "#2b2b2b", secondary: "#f2b705", sleeves: "longa" };
  return spec;
}
