import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import type Phaser from "phaser";
import { GameCanvas } from "@/game/GameCanvas";
import { Volume2, VolumeX, Trophy, Flag, Play, Pause, Store, UserRound, Settings, Award, Coins, X, Home, Music2, Check, ChevronRight } from "lucide-react";

export const Route = createFileRoute("/")({ component: GameHome });
const KEYS = { record: "apex-run:record", color: "apex-run:car-color", sound: "apex-run:sound", coins: "apex-run:coins", pseudo: "apex-run:pseudo", player: "apex-run:player-id" };
const COLORS = [
  { id: "red", name: "Rouge course", hex: "#d9363e", price: 0 },
  { id: "blue", name: "Bleu électrique", hex: "#2775d7", price: 250 },
  { id: "yellow", name: "Jaune racing", hex: "#e5b72f", price: 650 },
  { id: "green", name: "Vert compétition", hex: "#26966c", price: 1400 },
  { id: "purple", name: "Violet néon", hex: "#9560d9", price: 2800 },
];
const read = (key: string) => Math.max(0, Number(typeof window === "undefined" ? 0 : localStorage.getItem(key)) || 0);
const playerId = () => {
  let id = localStorage.getItem(KEYS.player);
  if (!id) { id = crypto.randomUUID(); localStorage.setItem(KEYS.player, id); }
  return id;
};
const owned = (id: string, price: number) => price === 0 || (typeof window !== "undefined" && localStorage.getItem("apex-run:owned:" + id) === "yes");

function GameHome() {
  const gameRef = useRef<Phaser.Game | null>(null);
  const [state, setState] = useState<"menu" | "playing" | "paused" | "over">("menu");
  const [score, setScore] = useState(0);
  const [speed, setSpeed] = useState(270);
  const [record, setRecord] = useState(0);
  const [coins, setCoins] = useState(0);
  const [earned, setEarned] = useState(0);
  const [sound, setSound] = useState(true);
  const [music, setMusic] = useState(true);
  const [color, setColor] = useState("red");
  const [ready, setReady] = useState(false);
  const [shop, setShop] = useState(false);
  const [profile, setProfile] = useState(false);
  const [profileTab, setProfileTab] = useState<"success" | "settings">("success");
  const [pseudo, setPseudo] = useState("Pilote");
  const [draft, setDraft] = useState("Pilote");
  const [rank, setRank] = useState<number | null>(null);
  const [players, setPlayers] = useState<number | null>(null);
  const [leaders, setLeaders] = useState<{ pseudo: string; best_score: number }[]>([]);
  const [online, setOnline] = useState(false);
  const soundRef = useRef(sound);
  const colorRef = useRef(color);
  soundRef.current = sound;
  colorRef.current = color;
  const url = import.meta.env["VITE_SUPABASE_URL"] as string | undefined;
  const key = import.meta.env["VITE_SUPABASE_ANON_KEY"] as string | undefined;

  const refreshRank = useCallback(async () => {
    if (!url || !key) { setOnline(false); return; }
    const headers = { apikey: key, Authorization: "Bearer " + key };
    try {
      const response = await fetch(url + "/rest/v1/apex_leaderboard?select=pseudo,best_score&order=best_score.desc&limit=10", { headers });
      if (!response.ok) throw new Error("Leaderboard request failed");
      setLeaders(await response.json());
      const id = playerId();
      const rankResponse = await fetch(url + "/rest/v1/rpc/apex_player_rank", {
        method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify({ player_uuid: id }),
      });
      if (rankResponse.ok) {
        const value = await rankResponse.json();
        if (typeof value === "number") setRank(value);
      }
      const countResponse = await fetch(url + "/rest/v1/apex_leaderboard?select=player_id", { method: "HEAD", headers: { ...headers, Prefer: "count=exact" } });
      const range = countResponse.headers.get("content-range");
      if (range) setPlayers(Number(range.split("/")[1]));
      setOnline(true);
    } catch { setOnline(false); }
  }, [url, key]);

  const submitScore = useCallback(async (value: number) => {
    if (!url || !key) return;
    try {
      const response = await fetch(url + "/rest/v1/apex_leaderboard?on_conflict=player_id", {
        method: "POST",
        headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify({ player_id: playerId(), pseudo: localStorage.getItem(KEYS.pseudo) || "Pilote", best_score: value }),
      });
      if (response.ok) void refreshRank();
    } catch { /* Offline play remains available. */ }
  }, [url, key, refreshRank]);

  useEffect(() => {
    setRecord(read(KEYS.record));
    setCoins(read(KEYS.coins));
    setSound(localStorage.getItem(KEYS.sound) !== "off");
    setColor(localStorage.getItem(KEYS.color) || "red");
    const saved = localStorage.getItem(KEYS.pseudo) || ("Pilote-" + Math.floor(1000 + Math.random() * 9000));
    setPseudo(saved); setDraft(saved);
    void refreshRank();
  }, [refreshRank]);

  const onReady = useCallback((game: Phaser.Game) => {
    gameRef.current = game; setReady(true);
    game.events.emit("race:sound", soundRef.current);
    const selected = COLORS.find((item) => item.id === colorRef.current) || COLORS[0]!;
    game.events.emit("race:color", selected.hex);
  }, []);
  useEffect(() => {
    if (!gameRef.current) return;
    gameRef.current.events.emit("race:sound", sound);
    const selected = COLORS.find((item) => item.id === color) || COLORS[0]!;
    gameRef.current.events.emit("race:color", selected.hex);
  }, [sound, color]);

  const onGameOver = useCallback((value: number) => {
    setScore(value); setState("over");
    const reward = Math.max(1, Math.floor(value / 35));
    setEarned(reward);
    setCoins((current) => { const next = current + reward; localStorage.setItem(KEYS.coins, String(next)); return next; });
    setRecord((current) => { const next = Math.max(current, value); localStorage.setItem(KEYS.record, String(next)); return next; });
    void submitScore(value);
  }, [submitScore]);

  const start = () => {
    if (!ready || !gameRef.current) return;
    setShop(false); setProfile(false); setScore(0); setState("playing");
    gameRef.current.events.emit("race:start");
  };
  const pause = () => { gameRef.current?.events.emit("race:pause"); setState("paused"); };
  const resume = () => { gameRef.current?.events.emit("race:resume"); setState("playing"); };
  const toggleSound = () => setSound((value) => { const next = !value; localStorage.setItem(KEYS.sound, next ? "on" : "off"); return next; });
  const buyColor = (item: typeof COLORS[number]) => {
    if (!owned(item.id, item.price)) {
      if (coins < item.price) return;
      const next = coins - item.price; setCoins(next); localStorage.setItem(KEYS.coins, String(next));
      localStorage.setItem("apex-run:owned:" + item.id, "yes");
    }
    setColor(item.id); localStorage.setItem(KEYS.color, item.id);
  };
  const savePseudo = () => {
    const value = draft.trim().slice(0, 18);
    if (!value) return;
    setPseudo(value); localStorage.setItem(KEYS.pseudo, value); setProfile(false);
  };
  const current = COLORS.find((item) => item.id === color) || COLORS[0]!;
  const ownedCount = COLORS.filter((item) => owned(item.id, item.price)).length;

  return <main className={"game-shell " + (state === "playing" || state === "paused" ? "in-race" : "")}>
    <GameCanvas onReady={onReady} onScore={(value, nextSpeed) => { setScore(value); setSpeed(nextSpeed); }} onGameOver={onGameOver} />
    {(state === "menu" || state === "over") && <div className="home-screen">
      <header className="home-topbar"><div className="brand-lockup"><span className="brand-mark">A</span><div><strong>APEX RUN</strong><small>ENDLESS CIRCUIT</small></div></div><div className="top-actions"><span className="coin-wallet"><Coins size={16}/>{coins.toLocaleString("fr-FR")}</span><button className="icon-button" onClick={toggleSound}>{sound ? <Volume2/> : <VolumeX/>}</button></div></header>
      <button className="profile-chip" onClick={() => { setProfile(true); setProfileTab("success"); }}><span className="profile-avatar"><UserRound/></span><span className="profile-copy"><strong>{pseudo}</strong><small>{rank ? "CLASSEMENT #" + rank + (players ? " / " + players : "") : online ? "CLASSEMENT MONDIAL" : "CLASSEMENT À CONNECTER"}</small></span><span className="profile-score"><b>{record.toLocaleString("fr-FR")}</b><small>RECORD</small></span></button>
      <section className="car-showcase"><div className="showcase-label"><span>VÉHICULE ACTUEL</span><b>01 / 01</b></div><div className="car-stage"><div className="stage-glow"/><div className="car-shadow"/><div className="showcase-car" style={{ "--car-color": current.hex } as CSSProperties}><span className="car-wing"/><span className="car-glass"/><span className="car-hood"/><span className="car-light left"/><span className="car-light right"/><span className="car-wheel wl"/><span className="car-wheel wr"/><span className="car-wheel bl"/><span className="car-wheel br"/></div><div className="stage-floor-line"/></div><div className="car-caption"><strong>APEX GT-R</strong><span>TRACK SPEC · PROPULSION</span></div></section>
      {state === "over" && <div className="last-run-card"><div><small>DERNIÈRE COURSE</small><strong>{score.toLocaleString("fr-FR")} <i>m</i></strong></div><div className="earned-coins"><Coins size={17}/> +{earned}</div></div>}
      <footer className="home-dock"><button className="dock-button shop-dock" onClick={() => setShop(true)}><Store/><span>BOUTIQUE</span></button><button className="dock-button play-dock" disabled={!ready} onClick={start}><Play fill="currentColor"/><span>{ready ? "COMMENCER" : "CHARGEMENT…"}</span></button></footer>
      {shop && <div className="sheet-backdrop" onClick={() => setShop(false)}><section className="shop-sheet" onClick={(event) => event.stopPropagation()}>
        <div className="sheet-heading"><div><small>PERSONNALISATION</small><h2>BOUTIQUE</h2></div><button className="close-button" onClick={() => setShop(false)}><X/></button></div>
        <div className="shop-preview" style={{ "--car-color": current.hex } as CSSProperties}><div className="showcase-car mini"><span className="car-wing"/><span className="car-glass"/><span className="car-hood"/><span className="car-wheel wl"/><span className="car-wheel wr"/><span className="car-wheel bl"/><span className="car-wheel br"/></div><strong>{current.name}</strong><small>APERÇU DU VÉHICULE</small></div>
        <div className="shop-balance"><Coins size={16}/> SOLDE <b>{coins.toLocaleString("fr-FR")}</b></div>
        <div className="color-grid">{COLORS.map((item) => { const has = owned(item.id, item.price); const equipped = color === item.id; return <button key={item.id} className={"color-card " + (equipped ? "equipped" : "") + (!has && coins < item.price ? " unaffordable" : "")} onClick={() => buyColor(item)} style={{ "--swatch": item.hex } as CSSProperties}><span className="swatch-car"><i/></span><strong>{item.name}</strong><small>{equipped ? <><Check size={12}/> ÉQUIPÉE</> : has ? "ÉQUIPER" : <><Coins size={12}/> {item.price}</>}</small></button>; })}</div>
      </section></div>}
      {profile && <div className="sheet-backdrop" onClick={() => setProfile(false)}><section className="profile-sheet" onClick={(event) => event.stopPropagation()}>
        <div className="sheet-heading"><div><small>ESPACE PILOTE</small><h2>PROFIL</h2></div><button className="close-button" onClick={() => setProfile(false)}><X/></button></div>
        <label className="field-label">PSEUDO EN LIGNE</label><div className="pseudo-editor"><input value={draft} maxLength={18} onChange={(event) => setDraft(event.target.value)}/><button onClick={savePseudo}>VALIDER</button></div>
        <div className="profile-tabs"><button className={profileTab === "success" ? "active" : ""} onClick={() => setProfileTab("success")}><Award/> SUCCÈS</button><button className={profileTab === "settings" ? "active" : ""} onClick={() => setProfileTab("settings")}><Settings/> PARAMÈTRES</button></div>
        {profileTab === "success" ? <div className="achievement-list"><div className={record >= 1000 ? "earned" : ""}><Trophy/><span><b>Premier kilomètre</b><small>Parcourir 1 000 mètres</small></span><strong>{record >= 1000 ? "OBTENU" : record + "/1000"}</strong></div><div className={coins >= 500 ? "earned" : ""}><Coins/><span><b>Collectionneur</b><small>Posséder 500 pièces</small></span><strong>{coins >= 500 ? "OBTENU" : coins + "/500"}</strong></div><div className={ownedCount === COLORS.length ? "earned" : ""}><Flag/><span><b>Arc-en-ciel</b><small>Débloquer toutes les couleurs</small></span><strong>{ownedCount + "/" + COLORS.length}</strong></div><div className="leaderboard-mini"><small>CLASSEMENT MONDIAL {online ? "· EN LIGNE" : "· NON CONNECTÉ"}</small>{leaders.map((entry, i) => <p key={entry.pseudo + i}><b>#{i + 1} {entry.pseudo}</b><span>{entry.best_score.toLocaleString("fr-FR")} m</span></p>)}{players !== null && <small>{players.toLocaleString("fr-FR")} PILOTES CLASSÉS</small>}</div></div> : <div className="settings-list"><button onClick={toggleSound}>{sound ? <Volume2/> : <VolumeX/>}<span>Effets sonores</span><b>{sound ? "ACTIVÉS" : "COUPÉS"}</b></button><button onClick={() => setMusic((value) => !value)}><Music2/><span>Musique</span><b>{music ? "ACTIVÉE" : "COUPÉE"}</b></button><p>Préférences enregistrées sur cet appareil.</p></div>}
      </section></div>}
    </div>}
    {state === "playing" && <><div className="race-topline"><div className="race-score"><small>DISTANCE</small><strong>{score.toLocaleString("fr-FR")} <i>m</i></strong></div><div className="race-speed"><small>VITESSE</small><strong>{Math.round(speed)} <i>km/h</i></strong></div><button className="pause-button" onClick={pause}><Pause/></button></div><div className="race-controls-hint">GLISSE POUR DIRIGER</div></>}
    {state === "paused" && <div className="pause-overlay"><section className="pause-board"><div className="pause-left"><small>COURSE SUSPENDUE</small><h2>PAUSE</h2><strong>{score.toLocaleString("fr-FR")} <i>m</i></strong><div className="pause-tools"><button onClick={toggleSound}>{sound ? <Volume2/> : <VolumeX/>}</button><button onClick={() => setMusic((value) => !value)}><Music2/></button><button onClick={() => setState("menu")}><Home/></button><button onClick={resume}><Play/></button></div></div><div className="pause-right"><small>RÉCAPITULATIF</small><h3>SCORE</h3><strong>{score.toLocaleString("fr-FR")} <i>m</i></strong><div><span>VITESSE</span><b>{Math.round(speed)} km/h</b></div><div><span>RECORD</span><b>{record.toLocaleString("fr-FR")} m</b></div><button className="resume-button" onClick={resume}>REPRENDRE <ChevronRight/></button></div></section></div>}
    {state === "over" && <div className="game-over-overlay"><section><small>FIN DE SESSION</small><h2>COURSE<br/><em>TERMINÉE</em></h2><strong>{score.toLocaleString("fr-FR")} <i>m</i></strong><p><Coins/> +{earned} PIÈCES GAGNÉES</p><button onClick={() => setState("menu")}><Home/> RETOUR À L'ACCUEIL</button></section></div>}
  </main>;
}
