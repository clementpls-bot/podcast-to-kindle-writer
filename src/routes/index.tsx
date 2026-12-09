import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import type Phaser from "phaser";
import { GameCanvas } from "@/game/GameCanvas";
import { Volume2, VolumeX, Trophy, Flag, Play, RotateCcw, Palette, ChevronDown } from "lucide-react";

export const Route = createFileRoute("/")({ component: GameHome });

const RECORD_KEY = "apex-run:record";
const COLOR_KEY = "apex-run:car-color";
const SOUND_KEY = "apex-run:sound";
const CAR_COLORS = [
  { id: "red", label: "Rouge course", color: "#d9363e", threshold: 0 },
  { id: "blue", label: "Bleu électrique", color: "#2775d7", threshold: 100 },
  { id: "yellow", label: "Jaune racing", color: "#e5b72f", threshold: 250 },
  { id: "green", label: "Vert compétition", color: "#26966c", threshold: 500 },
  { id: "purple", label: "Violet néon", color: "#9560d9", threshold: 1000 },
];

function readNumber(key: string, fallback: number) {
  if (typeof window === "undefined") return fallback;
  const value = Number(localStorage.getItem(key));
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

function GameHome() {
  const gameRef = useRef<Phaser.Game | null>(null);
  const [gameState, setGameState] = useState<"menu" | "playing" | "over">("menu");
  const [score, setScore] = useState(0);
  const [speed, setSpeed] = useState(270);
  const [record, setRecord] = useState(0);
  const [sound, setSound] = useState(true);
  const [carColor, setCarColor] = useState("red");
  const [showGarage, setShowGarage] = useState(false);
  const [gameReady, setGameReady] = useState(false);
  const soundRef = useRef(sound);
  const colorRef = useRef(carColor);
  soundRef.current = sound;
  colorRef.current = carColor;

  useEffect(() => {
    setRecord(readNumber(RECORD_KEY, 0));
    setSound(localStorage.getItem(SOUND_KEY) !== "off");
    setCarColor(localStorage.getItem(COLOR_KEY) || "red");
  }, []);

  const onReady = useCallback((game: Phaser.Game) => {
    gameRef.current = game;
    setGameReady(true);
    game.events.emit("race:sound", soundRef.current);
    const selected = CAR_COLORS.find((item) => item.id === colorRef.current) ?? CAR_COLORS[0]!;
    game.events.emit("race:color", selected.color);
  }, []);

  useEffect(() => {
    const game = gameRef.current;
    if (!game) return;
    game.events.emit("race:sound", sound);
    const selected = CAR_COLORS.find((item) => item.id === carColor) ?? CAR_COLORS[0]!;
    game.events.emit("race:color", selected.color);
  }, [sound, carColor]);

  const onScore = useCallback((nextScore: number, nextSpeed: number) => {
    setScore(nextScore);
    setSpeed(nextSpeed);
  }, []);

  const onGameOver = useCallback((finalScore: number) => {
    setScore(finalScore);
    setGameState("over");
    setRecord((current) => {
      const next = Math.max(current, finalScore);
      localStorage.setItem(RECORD_KEY, String(next));
      return next;
    });
  }, []);

  const startGame = () => {
    const game = gameRef.current;
    if (!gameReady || !game) return;
    setScore(0);
    setGameState("playing");
    game.events.emit("race:start");
  };

  const toggleSound = () => {
    setSound((enabled) => {
      const next = !enabled;
      localStorage.setItem(SOUND_KEY, next ? "on" : "off");
      return next;
    });
  };

  const chooseColor = (id: string) => {
    setCarColor(id);
    localStorage.setItem(COLOR_KEY, id);
    setShowGarage(false);
  };

  const selectedColor = CAR_COLORS.find((item) => item.id === carColor) ?? CAR_COLORS[0]!;
  const unlocked = CAR_COLORS.filter((item) => record >= item.threshold);

  return (
    <main className="game-shell">
      <GameCanvas onReady={onReady} onScore={onScore} onGameOver={onGameOver} />
      <header className="hud-top">
        <div className="brand-lockup">
          <span className="brand-mark">A</span>
          <div><strong>APEX RUN</strong><small>ENDLESS CIRCUIT</small></div>
        </div>
        <button className="icon-button" onClick={toggleSound} aria-label={sound ? "Couper le son" : "Activer le son"}>
          {sound ? <Volume2 size={19} /> : <VolumeX size={19} />}
        </button>
      </header>

      {gameState === "playing" && (
        <section className="race-hud" aria-live="polite">
          <div className="score-panel"><span>DISTANCE</span><strong>{score.toLocaleString("fr-FR")} <small>m</small></strong></div>
          <div className="speed-panel"><span>VITESSE</span><strong>{Math.round(speed)} <small>km/h</small></strong></div>
        </section>
      )}

      {gameState !== "playing" && (
        <div className="menu-layer">
          {gameState === "menu" ? (
            <section className="menu-card">
              <div className="eyebrow"><span /> ARCADE RACING</div>
              <h1>NE LÂCHE<br /><em>JAMAIS</em><br />LA ROUTE.</h1>
              <p>Un circuit. Des pièges. Ton meilleur score à battre.</p>
              <button className="primary-button" onClick={startGame} disabled={!gameReady}><Play size={18} fill="currentColor" /> {gameReady ? "LANCER LA COURSE" : "CHARGEMENT…"}</button>
              <div className="menu-stats">
                <div><Trophy size={17} /><span>RECORD PERSONNEL</span><strong>{record.toLocaleString("fr-FR")} m</strong></div>
                <div><Flag size={17} /><span>COULEURS DÉBLOQUÉES</span><strong>{unlocked.length}/{CAR_COLORS.length}</strong></div>
              </div>
              <button className="garage-trigger" onClick={() => setShowGarage((value) => !value)}>
                <Palette size={17} /> GARAGE <ChevronDown size={16} className={showGarage ? "rotate" : ""} />
              </button>
              {showGarage && (
                <div className="garage-panel">
                  {CAR_COLORS.map((item) => {
                    const isUnlocked = record >= item.threshold;
                    return (
                      <button key={item.id} className={`color-option ${carColor === item.id ? "selected" : ""} ${!isUnlocked ? "locked" : ""}`} disabled={!isUnlocked} onClick={() => chooseColor(item.id)}>
                        <span style={{ background: item.color }} /><span>{item.label}</span>
                        <small>{isUnlocked ? (carColor === item.id ? "ÉQUIPÉE" : "CHOISIR") : `RECORD ${item.threshold} M`}</small>
                      </button>
                    );
                  })}
                </div>
              )}
              <div className="control-hint"><span className="finger-icon">↔</span> GLISSE, SOURIS OU FLÈCHES POUR DIRIGER</div>
            </section>
          ) : (
            <section className="menu-card result-card">
              <div className="eyebrow danger"><span /> COURSE TERMINÉE</div>
              <h2>FIN DE<br /><em>COURSE.</em></h2>
              <div className="final-score"><span>DISTANCE PARCOURUE</span><strong>{score.toLocaleString("fr-FR")} <small>m</small></strong></div>
              {score >= record && score > 0 && <p className="new-record">✦ NOUVEAU RECORD PERSONNEL ✦</p>}
              <div className="result-record"><Trophy size={17} /> RECORD : {record.toLocaleString("fr-FR")} M</div>
              <button className="primary-button" onClick={startGame} disabled={!gameReady}><RotateCcw size={18} /> {gameReady ? "REJOUER" : "CHARGEMENT…"}</button>
              <button className="secondary-button" onClick={() => setGameState("menu")}>RETOUR AU MENU</button>
            </section>
          )}
        </div>
      )}

      <footer className="hud-bottom">
        <span>TRACK 01</span><span className="track-indicator"><i /></span><span>{selectedColor.label.toUpperCase()}</span>
      </footer>
    </main>
  );
}