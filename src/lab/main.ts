import "../style.css";
import { markReady, start } from "../boot";
import "@babylonjs/core/Culling/ray";
import { PointerEventTypes } from "@babylonjs/core/Events/pointerEvents";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { ANIMATIONS, ANIMATION_LABELS, RubberAnimator, type AnimationChannel } from "../animation/RubberAnimator";
import { BlockFigure, type BodyPart } from "../character/BlockFigure";
import { DEFAULT_CHARACTER } from "../character/spec";
import { createBackend } from "../roster/collections";
import { RosterService } from "../roster/RosterService";
import { createScene } from "../scene/createScene";
import { BALL, BallWorld, type BallHit } from "./BallWorld";

/** Nome de cada parte e se é feminino (para escrever "na cabeça" / "no peito"). */
const PART_LABELS: Record<BodyPart, [string, boolean]> = {
  cabeça: ["cabeça", true],
  tronco: ["peito", false],
  quadril: ["quadril", false],
  // O boneco olha para +z: o lado A (-x) é a esquerda dele, o B (+x) a direita.
  braçoA: ["braço esquerdo", false],
  braçoB: ["braço direito", false],
  pernaA: ["perna esquerda", true],
  pernaB: ["perna direita", true],
};

function describeHit(hit: BallHit): string {
  const [noun, feminine] = PART_LABELS[hit.part];
  const speed = `${hit.speed.toFixed(1)} m/s`;
  return hit.struckByFigure
    ? `Bateu na bola com ${feminine ? "a" : "o"} ${noun} a ${speed}!`
    : `Bolada ${feminine ? "na" : "no"} ${noun} a ${speed}.`;
}

/**
 * Como cada parte balança quando leva uma bolada. O boneco olha para +z:
 * bola vindo de frente tem velocidade z negativa e empurra a parte para trás.
 * Os números são a "força do tranco" por unidade de velocidade da bola.
 */
function reactionFor(hit: BallHit): Partial<Record<AnimationChannel, number>> {
  const push = hit.incoming.z; // < 0 de frente, > 0 por trás
  const squash = -0.1 * hit.speed; // toda bolada achata um pouco o corpo
  switch (hit.part) {
    case "cabeça":
      return { headPitch: 0.45 * push, torsoLean: 0.1 * push, squash };
    case "tronco":
      return { torsoLean: 0.3 * push, headPitch: 0.2 * push, squash };
    case "quadril":
      return { torsoLean: -0.15 * push, squash };
    case "braçoA":
      return { armA: 0.6 * push };
    case "braçoB":
      return { armB: 0.6 * push };
    case "pernaA":
      return { legA: 0.4 * push, torsoLean: -0.1 * push };
    case "pernaB":
      return { legB: 0.4 * push, torsoLean: -0.1 * push };
  }
}

async function main(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>("#render-canvas");
  const panelRoot = document.querySelector<HTMLElement>("#builder-panel");
  if (!canvas || !panelRoot) throw new Error("Estrutura da página incompleta.");

  const { engine, scene, camera, shadows } = createScene(canvas);
  camera.radius = 7;
  camera.upperRadiusLimit = 14;

  const roster = new RosterService(await createBackend());
  await roster.load().catch(() => null);
  const players = roster.teams.flatMap((team) =>
    roster
      .slotsOf(team.id)
      .flatMap((player) => (player ? [{ label: `${team.name} · ${player.spec.number} ${player.spec.name}`, player }] : [])),
  );

  const figure = new BlockFigure(scene, shadows);
  figure.applySpec(players[0]?.player.spec ?? DEFAULT_CHARACTER);
  const animator = new RubberAnimator(figure.joints);
  const colliders = figure.colliders();
  const world = new BallWorld(scene, shadows, colliders);

  const settings = { speed: 12, slowMotion: false, showColliders: false };
  let lastHit = "Toque ou clique na cena para jogar a bola.";

  // ------------------------------------------------------------ áreas de colisão
  const debugMaterial = new StandardMaterial("collider-debug", scene);
  debugMaterial.wireframe = true;
  debugMaterial.emissiveColor = new Color3(1, 0.2, 0.6);
  debugMaterial.disableLighting = true;
  const debugBoxes: Array<{ box: Mesh; source: Mesh }> = colliders.map(({ mesh }) => {
    const bounds = mesh.getBoundingInfo().boundingBox;
    const size = bounds.maximum.subtract(bounds.minimum);
    const box = MeshBuilder.CreateBox(`debug-${mesh.name}`, { width: size.x, height: size.y, depth: size.z }, scene);
    box.parent = mesh;
    box.position.copyFrom(bounds.center);
    box.material = debugMaterial;
    box.isPickable = false;
    box.setEnabled(false);
    return { box, source: mesh };
  });

  // ------------------------------------------------------------ jogar a bola
  scene.onPointerObservable.add((info) => {
    if (info.type !== PointerEventTypes.POINTERTAP) return;
    const ray = scene.createPickingRay(scene.pointerX, scene.pointerY, Matrix.Identity(), camera);
    const pick = scene.pickWithRay(ray, (mesh) => mesh.isPickable && !world.isBall(mesh) && !mesh.name.startsWith("debug-"));
    const target = pick?.pickedPoint ?? ray.origin.add(ray.direction.scale(10));
    const from = camera.position.add(ray.direction.scale(0.8));
    world.throw(from, target, settings.speed);
  });

  // ------------------------------------------------------------ painel
  const status = el("p", "panel-status", lastHit);
  status.setAttribute("role", "status");
  const ballCount = el("span", "option-label", "");

  panelRoot.replaceChildren(
    el("h1", "panel-title", "Laboratório da bola"),
    link("← Voltar para o montador", "./"),
    section(
      "Como usar",
      el("p", "lab-help", "Toque ou clique onde quer que a bola chegue. Arraste para girar a câmera e use a pinça ou a rodinha para aproximar."),
    ),
    section("Jogador", playerSelect()),
    section(
      "Bola",
      el("span", "option-label", "Força do arremesso"),
      speedSlider(),
      row(
        toggle("🐢 Câmera lenta", () => (settings.slowMotion = !settings.slowMotion)),
        toggle("🔲 Mostrar colisores", () => (settings.showColliders = !settings.showColliders)),
      ),
      row(
        button("⚽ Bola no pé", "action", () => {
          // Parada na frente do pé direito (perna B), que é o pé do chute.
          world.place(new Vector3(0.2, BALL.radius, 0.55));
          animator.play("idle");
        }),
        button("🧹 Limpar bolas", "action", () => world.clear()),
      ),
      ballCount,
    ),
    section("Animação do boneco", animationRow()),
    status,
  );

  // ------------------------------------------------------------ laço principal
  scene.executeWhenReady(markReady);
  engine.runRenderLoop(() => {
    const dt = (engine.getDeltaTime() / 1000) * (settings.slowMotion ? 0.25 : 1);
    animator.update(dt);
    for (const hit of world.update(dt)) {
      if (!hit.struckByFigure) animator.react(reactionFor(hit));
      lastHit = describeHit(hit);
    }
    status.textContent = lastHit;
    ballCount.textContent = `Bolas em cena: ${world.count} de ${BALL.maxBalls}`;
    for (const { box, source } of debugBoxes) box.setEnabled(settings.showColliders && source.isEnabled());
    scene.render();
  });
  window.addEventListener("resize", () => engine.resize());

  // ------------------------------------------------------------ blocos do painel
  function playerSelect(): HTMLElement {
    const select = document.createElement("select");
    select.className = "text-input keep-case";
    select.setAttribute("aria-label", "Jogador no laboratório");
    if (players.length === 0) {
      select.append(new Option("Boneco padrão (nenhum jogador salvo)", ""));
    }
    players.forEach(({ label }, i) => select.append(new Option(label, String(i))));
    select.addEventListener("change", () => {
      const chosen = players[Number(select.value)];
      if (chosen) figure.applySpec(chosen.player.spec);
    });
    return select;
  }

  function speedSlider(): HTMLElement {
    const wrapper = el("div", "slider-row");
    const input = document.createElement("input");
    input.type = "range";
    input.min = "4";
    input.max = "24";
    input.step = "1";
    input.value = String(settings.speed);
    input.setAttribute("aria-label", "Força do arremesso");
    const value = el("span", "slider-value", `${settings.speed} m/s`);
    input.addEventListener("input", () => {
      settings.speed = Number(input.value);
      value.textContent = `${settings.speed} m/s`;
    });
    wrapper.append(input, value);
    return wrapper;
  }

  function animationRow(): HTMLElement {
    const buttons = ANIMATIONS.map((name) => button(ANIMATION_LABELS[name], "chip", () => animator.play(name)));
    const container = el("div", "chip-row");
    container.append(...buttons);
    engine.onBeginFrameObservable.add(() =>
      buttons.forEach((b, i) => b.classList.toggle("is-active", ANIMATIONS[i] === animator.current)),
    );
    return container;
  }
}

// ------------------------------------------------------------------ DOM helpers

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

function button(text: string, className: string, onClick: () => void): HTMLButtonElement {
  const btn = el("button", className, text);
  btn.type = "button";
  btn.addEventListener("click", onClick);
  return btn;
}

function toggle(text: string, onToggle: () => void): HTMLButtonElement {
  const btn = button(text, "chip", () => {
    onToggle();
    btn.classList.toggle("is-selected");
  });
  return btn;
}

function row(...children: HTMLElement[]): HTMLElement {
  const container = el("div", "chip-row lab-row");
  container.append(...children);
  return container;
}

function section(title: string, ...children: HTMLElement[]): HTMLElement {
  const container = el("section", "panel-section");
  container.append(el("h2", "section-title", title), ...children);
  return container;
}

function link(text: string, href: string): HTMLAnchorElement {
  const anchor = el("a", "lab-link", text);
  anchor.href = href;
  return anchor;
}

start(main);
