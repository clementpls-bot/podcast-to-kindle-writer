import { useEffect, useRef } from "react";
import type Phaser from "phaser";

type Props = {
  onReady: (game: Phaser.Game) => void;
  onScore: (score: number, speed: number) => void;
  onGameOver: (score: number) => void;
};

export function GameCanvas({ onReady, onScore, onGameOver }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const callbacksRef = useRef({ onScore, onGameOver, onReady });
  callbacksRef.current = { onScore, onGameOver, onReady };

  useEffect(() => {
    let game: Phaser.Game | null = null;
    let cancelled = false;

    async function bootGame() {
      try {
        const [phaserModule, raceModule] = await Promise.all([
          import("phaser"),
          import("./RaceScene"),
        ]);
        if (cancelled || !hostRef.current) return;

        const PhaserRuntime = (phaserModule as unknown as { default?: typeof Phaser }).default
          ?? (phaserModule as unknown as typeof Phaser);
        const SceneClass = raceModule.createRaceScene(PhaserRuntime, {
          onScore: (score, speed) => callbacksRef.current.onScore(score, speed),
          onGameOver: (score) => callbacksRef.current.onGameOver(score),
        });

        game = new PhaserRuntime.Game({
          type: PhaserRuntime.AUTO,
          parent: hostRef.current,
          backgroundColor: "#263b32",
          scale: {
            mode: PhaserRuntime.Scale.RESIZE,
            autoCenter: PhaserRuntime.Scale.CENTER_BOTH,
            width: window.innerWidth,
            height: window.innerHeight,
          },
          render: { antialias: true, pixelArt: false, roundPixels: false },
          input: { activePointers: 1 },
          scene: [SceneClass],
        });

        game.events.once("race:ready", () => {
          if (game && !cancelled) callbacksRef.current.onReady(game);
        });
      } catch (error) {
        console.error("Apex Run: impossible de charger le moteur de jeu.", error);
      }
    }

    void bootGame();
    return () => {
      cancelled = true;
      game?.destroy(true);
      game = null;
    };
  }, []);

  return <div ref={hostRef} className="game-canvas" aria-label="Circuit de course" />;
}