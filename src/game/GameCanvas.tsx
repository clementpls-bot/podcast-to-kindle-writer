import { useEffect, useRef } from "react";
import { ThreeRaceEngine } from "./ThreeRaceEngine";

export type GameHandle = {
  events: { emit: (event: string, value?: unknown) => void };
};

type Props = {
  onReady: (game: GameHandle) => void;
  onScore: (score: number, speed: number) => void;
  onGameOver: (score: number) => void;
};

export function GameCanvas({ onReady, onScore, onGameOver }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const callbacksRef = useRef({ onScore, onGameOver, onReady });
  callbacksRef.current = { onScore, onGameOver, onReady };

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let engine: ThreeRaceEngine | null = null;
    try {
      engine = new ThreeRaceEngine(host, {
        onScore: (score, speed) => callbacksRef.current.onScore(score, speed),
        onGameOver: (score) => callbacksRef.current.onGameOver(score),
      });
      callbacksRef.current.onReady(engine);
    } catch (error) {
      console.error("Apex Run: impossible de charger le moteur 3D.", error);
    }
    return () => { engine?.dispose(); engine = null; };
  }, []);

  return <div ref={hostRef} className="game-canvas" aria-label="Circuit de course en 3D" />;
}
