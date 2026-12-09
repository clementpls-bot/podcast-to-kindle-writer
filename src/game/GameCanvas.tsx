import { useEffect, useRef } from "react";
import type Phaser from "phaser";

type Props = {
  onReady: (game: Phaser.Game) => void;
  onScore: (score: number, speed: number) => void;
  onGameOver: (score: number) => void;
};

export function GameCanvas({ onReady, onScore, onGameOver }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const callbacksRef = useRef({ onScore, onGameOver });
  callbacksRef.current = { onScore, onGameOver };

  useEffect(() => {
    let game: Phaser.Game | null = null;
    let cancelled = false;

    void Promise.all([import("phaser"), import("./RaceScene")]).then(([phaserModule, raceModule]) => {
      if (cancelled || !hostRef.current) return;
      const PhaserRuntime = phaserModule.default;
      const scene = new raceModule.RaceScene({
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
        render: { antialias: true, pixelArt: false, roundPixels: true },
        input: { activePointers: 1 },
        scene: [scene],
      });
      game.events.once("race:ready", () => {
        if (game) onReady(game);
      });
    });

    return () => {
      cancelled = true;
      game?.destroy(true);
    };
  }, [onReady]);

  return <div ref={hostRef} className="game-canvas" aria-label="Circuit de course" />;
}