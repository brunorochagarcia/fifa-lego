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
