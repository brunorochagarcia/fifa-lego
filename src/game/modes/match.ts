import { el } from "../hud";
import { storage } from "../../storage";
import { DIFFICULTIES, type DifficultyId } from "../sim/difficulty";
import { GOALS_TO_WIN, Match, type TeamId } from "../sim/Match";
import { BallView } from "../view/BallView";
import { BroadcastCamera } from "../view/BroadcastCamera";
import { KeeperView } from "../view/KeeperView";
import { PlayerView } from "../view/PlayerView";
import type { GameMode, ModeContext } from "./mode";

const DIFFICULTY_KEY = "fifa-lego:dificuldade";

const HELP =
  "Setas: correr · S: passe · W: enfiada · A: cruzamento · D: chute (segure) · Q ou D sem a bola: carrinho · E: correr mais";

/** Partida 2 × 2 (M2): você e um colega contra o time da IA; quem fizer 5 gols vence. */
export function createMatch({ scene, shadows, hud, lineup }: ModeContext): GameMode {
  const match = new Match();
  const broadcast = new BroadcastCamera(scene);
  const ballView = new BallView(scene, shadows);
  const sideOf = (team: TeamId) => (team === "user" ? lineup.user : lineup.rival);

  const playerViews = match.players.map((p) => {
    const view = new PlayerView(scene, shadows);
    const shooters = sideOf(p.team).shooters;
    view.setSpec(shooters[p.index % shooters.length]);
    view.setMarkerVisible(false);
    return view;
  });
  const keeperViews = match.keepers.map((k) => {
    const view = new KeeperView(scene, shadows);
    view.setSpec(sideOf(k.team).keeper);
    return view;
  });

  const score = createScore(hud.top, lineup.user.team, lineup.rival.team);
  createDifficultySelect(hud.top, match);
  const endCard = createEndCard(hud.root, () => {
    endCard.hide();
    match.restart();
  });
  hud.setHelp(HELP);
  broadcast.snapTo(0);
  if (import.meta.env.DEV) Object.assign(window, { fifaMatch: match });

  /** Anel amarelo só em quem você controla. */
  function markHuman(): void {
    match.players.forEach((p, i) => playerViews[i].setMarkerVisible(p === match.human));
  }
  markHuman();

  return {
    camera: broadcast.camera,
    usesPass: true,
    get groundForward() {
      return broadcast.groundForward;
    },
    focusPoint: broadcast.focusPoint,
    update: (dt, intent) => match.update(dt, intent),
    charging: () => {
      const { state } = match.human;
      return state.charge === null ? null : { position: state.position, charge: state.charge };
    },
    present(events, dt) {
      match.players.forEach((p, i) => playerViews[i].handle(events, p.id));
      match.keepers.forEach((k, i) => keeperViews[i].handle(events, k.state, k.id));
      for (const event of events) {
        if (event.type === "controlSwitch") markHuman();
        if (event.type === "matchGoal") {
          score.update(event.user, event.rival);
          match.players.forEach((p, i) => p.team === event.team && playerViews[i].celebrate());
          if (event.team === "user") hud.showBanner("GOOOL!", null);
          else hud.showBanner(`Gol do ${lineup.rival.team}…`, 2200);
        }
        if (event.type === "keeperCatch" || event.type === "keeperParry") {
          const keeper = match.keepers.find((k) => k.id === event.who);
          if (keeper && event.speed > 7) hud.showBanner(keeper.team === "user" ? "DEFESAÇA!" : "DEFENDEU!", 1200);
        }
        if (event.type === "reset") {
          hud.hideBanner();
          broadcast.snapTo(0);
          score.update(match.score.user, match.score.rival);
          markHuman();
        }
        if (event.type === "matchOver") {
          hud.hideBanner();
          endCard.show(event.user > event.rival, `${lineup.user.team} ${event.user} × ${event.rival} ${lineup.rival.team}`);
        }
      }

      match.players.forEach((p, i) => playerViews[i].sync(p.state, p.before, match.alpha, dt));
      match.keepers.forEach((k, i) => keeperViews[i].sync(k.state, k.before, match.alpha, dt));
      ballView.sync(match.ball, match.ballBefore, match.alpha);
      const human = match.human.state;
      broadcast.update(dt, match.ball.position, match.ball.velocity, human.position);
    },
  };
}

/** Fácil / Normal / Difícil, ao lado do placar; muda na hora e fica guardado. */
function createDifficultySelect(top: HTMLElement, match: Match): void {
  const saved = storage.getItem(DIFFICULTY_KEY);
  const initial: DifficultyId = saved && saved in DIFFICULTIES ? (saved as DifficultyId) : "normal";
  match.difficulty = DIFFICULTIES[initial];

  const select = document.createElement("select");
  select.className = "hud-chip hud-select";
  select.setAttribute("aria-label", "Dificuldade");
  for (const level of Object.values(DIFFICULTIES)) {
    select.append(new Option(level.label, level.id, false, level.id === initial));
  }
  select.addEventListener("change", () => {
    const level = DIFFICULTIES[select.value as DifficultyId];
    match.difficulty = level;
    try {
      storage.setItem(DIFFICULTY_KEY, level.id);
    } catch {
      // lembrar a escolha é só conveniência
    }
    select.blur(); // devolve o teclado para o jogo
  });
  top.append(select);
}

/** Placar no topo: SEU TIME 0 × 0 RIVAL (e até quanto vai). */
function createScore(top: HTMLElement, userTeam: string, rivalTeam: string): { update(user: number, rival: number): void } {
  const board = el("div", "shootout-board match-score");
  const row = el("div", "shootout-row");
  const user = el("strong", "match-number", "0");
  const rival = el("strong", "match-number", "0");
  row.append(
    el("span", "shootout-team", userTeam),
    user,
    el("span", "", "×"),
    rival,
    el("span", "shootout-team", rivalTeam),
    el("span", "match-goal-target", `até ${GOALS_TO_WIN}`),
  );
  board.append(row);
  top.append(el("div", "hud-break"), board);
  return {
    update(u, r) {
      user.textContent = String(u);
      rival.textContent = String(r);
    },
  };
}

function createEndCard(root: HTMLElement, onRestart: () => void): { show(won: boolean, detail: string): void; hide(): void } {
  const card = el("div", "end-card");
  const title = el("h2", "end-title");
  const detail = el("p", "end-detail");
  const again = el("button", "hud-chip end-button", "🔁 Jogar de novo");
  again.addEventListener("click", () => {
    again.blur();
    onRestart();
  });
  const penalties = el("a", "hud-chip end-button", "🥅 Pênaltis");
  penalties.href = "./campo.html?modo=disputa";
  const actions = el("div", "end-actions");
  actions.append(again, penalties);
  card.append(title, detail, actions);
  root.append(card);
  return {
    show(won, text) {
      title.textContent = won ? "VOCÊ VENCEU! 🏆" : "Não foi dessa vez…";
      detail.textContent = text;
      card.classList.add("is-visible");
    },
    hide() {
      card.classList.remove("is-visible");
    },
  };
}
