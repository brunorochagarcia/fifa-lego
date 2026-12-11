import "./style.css";
import { RubberAnimator } from "./animation/RubberAnimator";
import { BlockFigure } from "./character/BlockFigure";
import { DEFAULT_CHARACTER, randomCharacter } from "./character/spec";
import { createScene } from "./scene/createScene";
import { loadCharacter, saveCharacter } from "./storage/characterStorage";
import { BuilderPanel } from "./ui/BuilderPanel";

const canvas = document.querySelector<HTMLCanvasElement>("#render-canvas");
const panelRoot = document.querySelector<HTMLElement>("#builder-panel");
if (!canvas || !panelRoot) throw new Error("Estrutura da página incompleta.");

const { engine, scene, shadows } = createScene(canvas);

const initial = loadCharacter() ?? DEFAULT_CHARACTER;
const figure = new BlockFigure(scene, shadows);
figure.applySpec(initial);
const animator = new RubberAnimator(figure.joints);

const panel = new BuilderPanel(panelRoot, initial, {
  onChange: (spec) => figure.applySpec(spec),
  onAnimate: (animation) => {
    animator.play(animation);
    panel.setActiveAnimation(animation);
  },
  onRandom: randomCharacter,
  onSave: saveCharacter,
  onLoad: loadCharacter,
});
panel.setActiveAnimation(animator.current);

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
