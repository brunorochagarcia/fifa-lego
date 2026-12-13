import type { PlayerRecord } from "../roster/types";

export interface PlayerChoice {
  team: string;
  player: PlayerRecord;
}

export type ModeId = "partida" | "treino" | "penaltis" | "disputa";

const MODES: Array<{ id: ModeId; label: string; href: string }> = [
  { id: "partida", label: "🏟️ Partida 2 × 2", href: "./campo.html?modo=partida" },
  { id: "treino", label: "⚽ Gols × Defesas", href: "./campo.html" },
  { id: "penaltis", label: "🥅 Pênaltis (5 cobranças)", href: "./campo.html?modo=penaltis" },
  { id: "disputa", label: "🏆 Disputa de pênaltis", href: "./campo.html?modo=disputa" },
];

export function readMode(): ModeId {
  const mode = new URLSearchParams(window.location.search).get("modo");
  return mode === "penaltis" || mode === "disputa" || mode === "partida" ? mode : "treino";
}

/** As peças fixas da tela do campo: barra de cima, faixa grande e barra de força. */
export class Hud {
  readonly banner: HTMLElement;
  readonly powerBar: HTMLElement;
  readonly powerFill: HTMLElement;
  /** Barra de cima (os modos podem pendurar coisas nela, como o placar). */
  readonly top: HTMLElement;
  private readonly help: HTMLElement;
  private bannerTimer: number | undefined;

  constructor(
    readonly root: HTMLElement,
    mode: ModeId,
    players: PlayerChoice[],
    current: PlayerRecord | null,
    onChoose: (player: PlayerRecord) => void,
  ) {
    const bar = el("div", "hud-top");
    this.top = bar;
    const back = el("a", "hud-chip", "← Montador");
    back.href = "./";

    const modeSelect = document.createElement("select");
    modeSelect.className = "hud-chip hud-select";
    modeSelect.setAttribute("aria-label", "Modo de jogo");
    for (const { id, label } of MODES) modeSelect.append(new Option(label, id, false, id === mode));
    modeSelect.addEventListener("change", () => {
      const target = MODES.find(({ id }) => id === modeSelect.value);
      if (target) window.location.href = target.href;
    });

    const select = document.createElement("select");
    select.className = "hud-chip hud-select";
    select.setAttribute("aria-label", "Jogador em campo");
    if (players.length === 0) select.append(new Option("Boneco padrão", ""));
    for (const { team, player } of players) {
      const option = new Option(`${team} · ${player.spec.number} ${player.spec.name}`, player.id);
      option.selected = player.id === current?.id;
      select.append(option);
    }
    select.addEventListener("change", () => {
      const choice = players.find(({ player }) => player.id === select.value);
      if (choice) onChoose(choice.player);
      select.blur(); // devolve o teclado para o jogo
    });

    this.help = el("span", "hud-help");
    bar.append(back, modeSelect, select, this.help);

    this.banner = el("div", "goal-banner", "GOOOL!");
    this.powerBar = el("div", "power-bar");
    this.powerFill = el("div", "power-fill");
    this.powerBar.append(this.powerFill);
    root.append(bar, this.banner, this.powerBar);
  }

  setHelp(text: string): void {
    this.help.textContent = text;
  }

  /** Faixa no meio da tela; com `ms`, ela é menor e some sozinha. */
  showBanner(text: string, ms: number | null): void {
    window.clearTimeout(this.bannerTimer);
    this.banner.textContent = text;
    this.banner.classList.toggle("is-small", ms !== null);
    this.banner.classList.add("is-visible");
    if (ms !== null) this.bannerTimer = window.setTimeout(() => this.hideBanner(), ms);
  }

  hideBanner(): void {
    window.clearTimeout(this.bannerTimer);
    this.banner.classList.remove("is-visible");
  }
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}
