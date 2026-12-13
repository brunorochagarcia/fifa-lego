import { el } from "../hud";
import type { Lineup } from "../lineup";
import { PenaltyShootout, SHOTS_PER_SIDE, type PenaltyFormat, type PenaltyKick, type ShotResult, type Turn } from "../sim/Penalty";
import { AimView } from "../view/AimView";
import { PenaltyCamera } from "../view/PenaltyCamera";
import { SoloViews } from "../view/SoloViews";
import type { GameMode, ModeContext } from "./mode";

const HELP: Record<Turn, string> = {
  shoot: "Setas: mirar · Espaço: segure para a força e solte para bater",
  defend: "Você é o goleiro! Seta para o lado + Espaço: pular (com seta para cima: pulo alto)",
};

/** Pênaltis: "treino" (você bate 5) ou "disputa" (5 para cada lado, alternando). */
export function createPenalties(ctx: ModeContext, format: PenaltyFormat): GameMode {
  const { scene, shadows, hud, lineup } = ctx;
  const shootout = new PenaltyShootout(format);
  const views = new SoloViews(scene, shadows);
  const { player: playerView, keeper: keeperView } = views;
  const camera = new PenaltyCamera(scene);
  const aimView = new AimView(scene);
  const board = new Scoreboard(hud.top, format, lineup);
  const endCard = new EndCard(hud.root, () => shootout.restart());
  let nextRivalShooter = 0;
  if (import.meta.env.DEV) Object.assign(window, { fifaPenalty: shootout });

  /** Troca quem aparece em campo: você bate contra o goleiro deles, ou o batedor deles contra o seu goleiro. */
  function applyTurn(turn: Turn): void {
    if (turn === "shoot") {
      playerView.setSpec(lineup.user.player);
      keeperView.setSpec(lineup.rival.keeper);
    } else {
      playerView.setSpec(lineup.rival.shooters[nextRivalShooter++ % lineup.rival.shooters.length]);
      keeperView.setSpec(lineup.user.keeper);
    }
    playerView.setMarkerVisible(turn === "shoot");
    keeperView.setMarkerVisible(turn === "defend");
    hud.setHelp(HELP[turn]);
  }

  return {
    camera: camera.camera,
    usesPass: false,
    charging: () => (shootout.player.charge === null ? null : { position: shootout.player.position, charge: shootout.player.charge }),
    groundForward: camera.groundForward,
    focusPoint: camera.focusPoint,
    update: (dt, intent) => shootout.update(dt, intent),
    present(events, dt, aspect) {
      views.handle(events, shootout);
      views.sync(shootout, dt);
      for (const event of events) {
        if (event.type === "penaltySetup") {
          if (event.turn === "shoot" && event.number === 1 && shootout.kicks.length === 0) {
            nextRivalShooter = 0;
            endCard.hide();
          }
          applyTurn(event.turn);
          board.update(shootout.kicks);
          const label = format === "treino" ? `Cobrança ${event.number} de ${SHOTS_PER_SIDE}` : `Sua cobrança ${event.number}`;
          hud.showBanner(event.turn === "shoot" ? label : "Agora você é o goleiro!", 1100);
        }
        if (event.type === "penaltyResult") {
          board.update(shootout.kicks);
          const [text, big] = resultBanner(event.turn, event.result);
          hud.showBanner(text, big ? null : 1800);
        }
        if (event.type === "shootoutOver") {
          hud.hideBanner();
          endCard.show(format, lineup, event.user, event.rival);
        }
      }
      aimView.update(shootout.aiming, shootout.aim, shootout.player.charge);
      camera.update(aspect);
    },
  };
}

/** O que a faixa diz, e se é a faixa grande (comemoração). */
function resultBanner(turn: Turn, result: ShotResult): [string, boolean] {
  if (turn === "shoot") {
    if (result === "goal") return ["GOOOL!", true];
    if (result === "saved") return ["DEFENDEU!", false];
    if (result === "post") return ["NA TRAVE!", false];
    return ["PRA FORA!", false];
  }
  if (result === "goal") return ["Gol deles…", false];
  if (result === "saved") return ["QUE DEFESA!", true];
  if (result === "post") return ["NA TRAVE! Ufa!", false];
  return ["PRA FORA! Ufa!", false];
}

/** Placar das cobranças: ⚽ gol, ✕ perdeu, ○ ainda vai bater. */
class Scoreboard {
  private readonly rows: Array<{ turn: Turn; marks: HTMLElement }> = [];

  constructor(root: HTMLElement, format: PenaltyFormat, lineup: Lineup) {
    const board = el("div", "shootout-board");
    const sides: Array<[Turn, string]> = [["shoot", lineup.user.team]];
    if (format === "disputa") sides.push(["defend", lineup.rival.team]);
    for (const [turn, name] of sides) {
      const row = el("div", "shootout-row");
      const marks = el("span", "shootout-marks");
      row.append(el("span", "shootout-team", name), marks);
      board.append(row);
      this.rows.push({ turn, marks });
    }
    root.append(el("div", "hud-break"), board);
  }

  update(kicks: readonly PenaltyKick[]): void {
    for (const { turn, marks } of this.rows) {
      const mine = kicks.filter((k) => k.turn === turn);
      // As bolinhas são criadas uma vez só; depois só muda a cor de cada uma.
      // Na morte súbita, ganha bolinha nova; recomeçando, as extras saem.
      const wanted = Math.max(SHOTS_PER_SIDE, mine.length);
      while (marks.children.length < wanted) marks.append(el("span", "shootout-mark"));
      while (marks.children.length > wanted) marks.lastElementChild?.remove();
      Array.from(marks.children).forEach((mark, i) => {
        const kick = mine[i];
        const goal = kick?.result === "goal";
        mark.className = `shootout-mark${kick ? (goal ? " is-goal" : " is-miss") : ""}`;
        mark.textContent = kick ? (goal ? "⚽" : "✕") : "";
      });
    }
  }
}

/** Cartão do fim: resultado e botões para jogar de novo. */
class EndCard {
  private readonly card: HTMLElement;
  private readonly title: HTMLElement;
  private readonly detail: HTMLElement;

  constructor(root: HTMLElement, onRestart: () => void) {
    this.card = el("div", "end-card");
    this.title = el("h2", "end-title");
    this.detail = el("p", "end-detail");
    const again = el("button", "hud-chip end-button", "🔁 Jogar de novo");
    again.addEventListener("click", () => {
      again.blur();
      onRestart();
    });
    const free = el("a", "hud-chip end-button", "⚽ Treino livre");
    free.href = "./campo.html";
    const actions = el("div", "end-actions");
    actions.append(again, free);
    this.card.append(this.title, this.detail, actions);
    root.append(this.card);
  }

  show(format: PenaltyFormat, lineup: Lineup, user: number, rival: number): void {
    if (format === "treino") {
      this.title.textContent = user >= 4 ? `${user} de ${SHOTS_PER_SIDE}! 🔥` : `Você fez ${user} de ${SHOTS_PER_SIDE}`;
      this.detail.textContent = user === SHOTS_PER_SIDE ? "Perfeito! Nenhum erro." : "Espaço ou o botão para tentar de novo.";
    } else {
      this.title.textContent = user > rival ? "VOCÊ VENCEU! 🏆" : "Não foi dessa vez…";
      this.detail.textContent = `${lineup.user.team} ${user} × ${rival} ${lineup.rival.team}`;
    }
    this.card.classList.add("is-visible");
  }

  hide(): void {
    this.card.classList.remove("is-visible");
  }
}
