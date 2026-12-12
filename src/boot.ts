/*
 * structuredClone só existe a partir do Safari 15.4. Só copiamos dados
 * simples (bonecos, times), então copiar via JSON dá o mesmo resultado.
 */
if (typeof globalThis.structuredClone !== "function") {
  globalThis.structuredClone = (<T>(value: T): T => JSON.parse(JSON.stringify(value)) as T) as typeof structuredClone;
}

/** Ponte com o `public/boot.js`, que mostra um aviso na tela se o jogo não abrir. */
interface BootGuard {
  fifaReady?: () => void;
  fifaFail?: (error: unknown) => void;
}

const guard = window as unknown as BootGuard;

/** Chamar quando a cena estiver pronta e desenhada pela primeira vez. */
export function markReady(): void {
  guard.fifaReady?.();
}

/** Roda a função principal da página e mostra qualquer erro na tela. */
export function start(main: () => Promise<void>): void {
  main().catch((error: unknown) => {
    console.error(error);
    guard.fifaFail?.(error);
  });
}
