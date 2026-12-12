import "./style.css";
import { RubberAnimator } from "./animation/RubberAnimator";
import { BlockFigure } from "./character/BlockFigure";
import { DEFAULT_CHARACTER, randomCharacter, type CharacterSpec } from "./character/spec";
import { createPlayerStore, migrateLegacyCharacter } from "./roster/playerStore";
import type { PlayerRecord } from "./roster/types";
import { createScene } from "./scene/createScene";
import { BuilderPanel } from "./ui/BuilderPanel";

async function main(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>("#render-canvas");
  const panelRoot = document.querySelector<HTMLElement>("#builder-panel");
  if (!canvas || !panelRoot) throw new Error("Estrutura da página incompleta.");

  const { engine, scene, shadows } = createScene(canvas);

  const store = await createPlayerStore();
  await migrateLegacyCharacter(store).catch(() => undefined);
  let players: PlayerRecord[] = await store.list().catch(() => []);
  let currentId: string | null = players[0]?.id ?? null;
  let spec: CharacterSpec = structuredClone(players[0]?.spec ?? DEFAULT_CHARACTER);
  /** Como o boneco estava na última vez que foi salvo ou carregado. */
  let baseline = JSON.stringify(spec);
  const isDirty = (): boolean => JSON.stringify(spec) !== baseline;

  const figure = new BlockFigure(scene, shadows);
  figure.applySpec(spec);
  const animator = new RubberAnimator(figure.joints);

  const refreshRoster = (): void => panel.setRoster(players, currentId, isDirty());

  const show = (next: CharacterSpec, id: string | null): void => {
    spec = structuredClone(next);
    baseline = JSON.stringify(spec);
    currentId = id;
    figure.applySpec(spec);
    panel.setSpec(spec);
    refreshRoster();
    panel.showStatus("");
  };

  /** Pergunta antes de trocar de jogador quando há mudanças não salvas. */
  const canDiscard = (): boolean =>
    !isDirty() || window.confirm(`${spec.name || "Este jogador"} tem alterações não salvas. Descartar?`);

  const run = async (task: () => Promise<string>): Promise<void> => {
    try {
      panel.showStatus(await task());
    } catch (error) {
      panel.showStatus(error instanceof Error ? error.message : "Algo deu errado.");
    }
  };

  const save = (toSave: CharacterSpec, asNew: boolean): Promise<void> =>
    run(async () => {
      const saved =
        currentId && !asNew ? await store.update(currentId, toSave) : await store.create(toSave);
      players = await store.list();
      currentId = saved.id;
      baseline = JSON.stringify(saved.spec);
      spec = structuredClone(saved.spec);
      refreshRoster();
      return `${saved.spec.name} salvo${asNew ? " como novo" : ""} em ${store.location}.`;
    });

  const panel: BuilderPanel = new BuilderPanel(panelRoot, spec, {
    onChange: (next) => {
      spec = next;
      figure.applySpec(spec);
      refreshRoster();
    },
    onAnimate: (animation) => {
      animator.play(animation);
      panel.setActiveAnimation(animation);
    },
    onRandom: randomCharacter,
    onSave: (toSave) => save(toSave, false),
    onSaveAsNew: (toSave) => save(toSave, true),
    onSelectPlayer: (id) => {
      const player = players.find((p) => p.id === id);
      if (player && player.id !== currentId && canDiscard()) show(player.spec, player.id);
    },
    onNewPlayer: () => {
      if (canDiscard()) show(DEFAULT_CHARACTER, null);
    },
    onDeletePlayer: () =>
      run(async () => {
        if (!currentId) return "Esse jogador ainda não foi salvo.";
        if (!window.confirm(`Excluir ${spec.name || "este jogador"} do elenco?`)) return "";
        const removedName = spec.name;
        await store.remove(currentId);
        players = await store.list();
        show(players[0]?.spec ?? DEFAULT_CHARACTER, players[0]?.id ?? null);
        return `${removedName} excluído.`;
      }),
  });
  refreshRoster();
  panel.setActiveAnimation(animator.current);
  panel.showStatus(`Elenco salvo em ${store.location}.`);

  // Avisa ao fechar ou recarregar a página com mudanças não salvas.
  window.addEventListener("beforeunload", (event) => {
    if (isDirty()) event.preventDefault();
  });

  let lastAnimation = animator.current;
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

void main();
