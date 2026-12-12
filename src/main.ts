import "./style.css";
import { markReady, start } from "./boot";
import { RubberAnimator } from "./animation/RubberAnimator";
import { BlockFigure } from "./character/BlockFigure";
import { DEFAULT_CHARACTER, randomCharacter, type CharacterSpec } from "./character/spec";
import { createBackend } from "./roster/collections";
import { RosterService } from "./roster/RosterService";
import { GOALKEEPER_SLOT, type PlayerRecord } from "./roster/types";
import { createScene } from "./scene/createScene";
import { BuilderPanel } from "./ui/BuilderPanel";

/**
 * Boneco sugerido para uma vaga livre: herda as cores do uniforme do time
 * (se já houver alguém salvo) e, no gol, vem com luvas, calça e manga longa.
 */
function specForEmptySlot(slots: Array<PlayerRecord | null>, slot: number): CharacterSpec {
  const spec = structuredClone(DEFAULT_CHARACTER);
  spec.number = slot + 1;
  const isGoalkeeper = slot === GOALKEEPER_SLOT;
  const teammate =
    slots.find((p, i) => p !== null && (i === GOALKEEPER_SLOT) === isGoalkeeper) ?? slots.find((p) => p !== null);
  if (teammate) {
    const kit = teammate.spec;
    spec.shirt = { ...kit.shirt };
    spec.shortsColor = kit.shortsColor;
    spec.socksColor = kit.socksColor;
    spec.bootsColor = kit.bootsColor;
  }
  if (isGoalkeeper) {
    spec.name = "GOLEIRO";
    spec.gloves = true;
    spec.legwear = "calca";
    spec.shirt.sleeves = "longa";
  }
  return spec;
}

async function main(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>("#render-canvas");
  const panelRoot = document.querySelector<HTMLElement>("#builder-panel");
  if (!canvas || !panelRoot) throw new Error("Estrutura da página incompleta.");

  const { engine, scene, shadows } = createScene(canvas);

  const roster = new RosterService(await createBackend());
  const migrationNote = await roster.load();

  let teamId = roster.teams[0].id;
  let slot = 0;
  let spec = structuredClone(DEFAULT_CHARACTER);
  /** Como o boneco estava na última vez que foi salvo ou carregado. */
  let baseline = "";
  const isDirty = (): boolean => JSON.stringify(spec) !== baseline;

  const figure = new BlockFigure(scene, shadows);
  const animator = new RubberAnimator(figure.joints);

  const refreshLists = (): void => {
    panel.setTeams(roster.teams, teamId);
    panel.setRoster(roster.slotsOf(teamId), slot, isDirty());
  };

  /** Mostra o jogador da vaga (ou a sugestão para vaga livre) e zera o "não salvo". */
  const openSlot = (nextTeamId: string, nextSlot: number): void => {
    teamId = nextTeamId;
    slot = nextSlot;
    const slots = roster.slotsOf(teamId);
    const occupant = slots[slot];
    spec = structuredClone(occupant?.spec ?? specForEmptySlot(slots, slot));
    baseline = JSON.stringify(spec);
    figure.applySpec(spec);
    panel.setSpec(spec);
    refreshLists();
    panel.showStatus("");
  };

  /** Pergunta antes de sair da vaga quando há mudanças não salvas. */
  const canDiscard = (): boolean =>
    !isDirty() || window.confirm(`${spec.name || "Este jogador"} tem alterações não salvas. Descartar?`);

  const run = async (task: () => Promise<string>): Promise<void> => {
    try {
      panel.showStatus(await task());
    } catch (error) {
      panel.showStatus(error instanceof Error ? error.message : "Algo deu errado.");
    }
  };

  const panel: BuilderPanel = new BuilderPanel(panelRoot, spec, {
    onChange: (next) => {
      spec = next;
      figure.applySpec(spec);
      refreshLists();
    },
    onAnimate: (animation) => {
      animator.play(animation);
      panel.setActiveAnimation(animation);
    },
    onRandom: randomCharacter,

    onSelectTeam: (id) => {
      if (id !== teamId && canDiscard()) openSlot(id, 0);
      else refreshLists(); // volta o seletor para o time atual
    },
    onCreateTeam: () =>
      run(async () => {
        if (!canDiscard()) return "";
        const name = window.prompt("Nome do novo time:", `Time ${roster.teams.length + 1}`);
        if (name === null) return "";
        const team = await roster.createTeam(name);
        openSlot(team.id, 0);
        return `Time "${team.name}" criado.`;
      }),
    onRenameTeam: (name) =>
      run(async () => {
        const team = await roster.renameTeam(teamId, name);
        return `Time renomeado para "${team.name}".`;
      }).finally(refreshLists),
    onDeleteTeam: () =>
      run(async () => {
        if (roster.teams.length <= 1) return "É preciso ter pelo menos um time.";
        const team = roster.teams.find((t) => t.id === teamId);
        const count = roster.slotsOf(teamId).filter(Boolean).length;
        if (!window.confirm(`Excluir o time "${team?.name}" e seus ${count} jogador(es)?`)) return "";
        await roster.deleteTeam(teamId);
        openSlot(roster.teams[0].id, 0);
        return `Time "${team?.name}" excluído.`;
      }),

    onSelectSlot: (next) => {
      if (next !== slot && canDiscard()) openSlot(teamId, next);
    },
    onSave: (toSave) =>
      run(async () => {
        const saved = await roster.savePlayer(teamId, slot, toSave);
        spec = structuredClone(saved.spec);
        baseline = JSON.stringify(spec);
        refreshLists();
        return `${saved.spec.name} salvo na vaga ${slot + 1} (${roster.location}).`;
      }),
    onSaveToFreeSlot: (toSave) =>
      run(async () => {
        const free = roster.firstFreeSlot(teamId);
        if (free === null) return "O time já tem 7 jogadores. Libere uma vaga primeiro.";
        const saved = await roster.savePlayer(teamId, free, toSave);
        openSlot(teamId, free);
        return `${saved.spec.name} salvo na vaga ${free + 1}.`;
      }),
    onClearSlot: () =>
      run(async () => {
        const occupant = roster.slotsOf(teamId)[slot];
        if (!occupant) return "Essa vaga já está livre.";
        if (!window.confirm(`Tirar ${occupant.spec.name || "este jogador"} do time? Ele será excluído.`)) return "";
        await roster.clearSlot(teamId, slot);
        openSlot(teamId, slot);
        return `Vaga ${slot + 1} liberada.`;
      }),
  });

  openSlot(teamId, 0);
  panel.setActiveAnimation(animator.current);
  panel.showStatus(migrationNote ?? `Times salvos em ${roster.location}.`);

  // Avisa ao fechar ou recarregar a página com mudanças não salvas.
  window.addEventListener("beforeunload", (event) => {
    if (isDirty()) event.preventDefault();
  });

  let lastAnimation = animator.current;
  scene.executeWhenReady(markReady);
  engine.runRenderLoop(() => {
    animator.update(engine.getDeltaTime() / 1000);
    if (animator.current !== lastAnimation) {
      // O chute termina sozinho e volta para "parado".
      lastAnimation = animator.current;
      panel.setActiveAnimation(lastAnimation);
    }
    scene.render();
  });

  window.addEventListener("resize", () => engine.resize());
}

start(main);
