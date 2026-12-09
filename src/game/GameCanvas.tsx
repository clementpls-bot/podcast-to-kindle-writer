import { useEffect, useRef } from "react";
import Phaser from "phaser";
import { RaceScene } from "./RaceScene";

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
    if (!hostRef.current) return;
    const scene = new RaceScene({
      onScore: (score, speed) => callbacksRef.current.onScore(score, speed),
      onGameOver: (score) => callbacksRef.current.onGameOver(score),
    });
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: hostRef.current,
      backgroundColor: "#263b32",
      scale: {
        mode: Phaser.Scale.RESIZE,
        autoCenter: Phaser.Scale.CENTER_BOTH,
        width: window.innerWidth,
        height: window.innerHeight,
      },
      render: { antialias: true, pixelArt: false, roundPixels: true },
      input: { activePointers: 1 },
      scene: [scene],
    });
    game.events.once("race:ready", () => onReady(game));
    return () => game.destroy(true);
  }, [onReady]);

  return <div ref={hostRef} className="game-canvas" aria-label="Circuit de course" />;
}