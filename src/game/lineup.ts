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
  // Só um time salvo: entra um time "Rival" padrão (vermelho), até vocês montarem o segundo.
  const rival = rivalTeam && rivalTeam !== userTeam ? side(rivalTeam) : defaultRival();
  const player = chosen?.spec ?? user.shooters[0];
  // Na partida, você começa com o escolhido e o colega é o próximo jogador de linha.
  user.shooters = [player, ...user.shooters.filter((spec) => spec !== player)];
  return { user: { ...user, player }, rival };
}

const RIVAL_KIT = { primary: "#d62828", secondary: "#ffffff" };

function defaultRival(): Side {
  const names: Array<[string, number, CharacterSpec["hair"]["style"], string]> = [
    ["RIVAL", 9, "curto", "#1b1b1b"],
    ["ZAGA", 4, "moicano", "#8b5a2b"],
    ["MEIA", 8, "cacheado", "#4a2c17"],
  ];
  const shooters = names.map(([name, number, style, color]) => {
    const spec = structuredClone(DEFAULT_CHARACTER);
    spec.name = name;
    spec.number = number;
    spec.hair = { style, color };
    spec.shirt = { ...RIVAL_KIT, sleeves: "curta" };
    spec.shortsColor = "#ffffff";
    spec.socksColor = RIVAL_KIT.primary;
    return spec;
  });
  return { team: "Rival", keeper: defaultKeeper(), shooters };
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
