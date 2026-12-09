import type Phaser from "phaser";

type RaceEvents = {
  onScore: (score: number, speed: number) => void;
  onGameOver: (score: number) => void;
};

type SandTrap = { x: number; y: number; width: number; height: number; wobble: number };
type Particle = { x: number; y: number; vx: number; vy: number; life: number; maxLife: number; size: number; color: number };

export function createRaceScene(PhaserRuntime: typeof Phaser, callbacks: RaceEvents) {
  return class RaceScene extends PhaserRuntime.Scene {
  private callbacks: RaceEvents;
  private running = false;
  private score = 0;
  private distance = 0;
  private speed = 270;
  private elapsed = 0;
  private spawnTimer = 0;
  private roadOffset = 0;
  private playerX = 0;
  private targetX = 0;
  private playerY = 0;
  private traps: SandTrap[] = [];
  private particles: Particle[] = [];
  private roadGraphics!: PhaserRuntime.GameObjects.Graphics;
  private trapGraphics!: PhaserRuntime.GameObjects.Graphics;
  private effectGraphics!: PhaserRuntime.GameObjects.Graphics;
  private car!: PhaserRuntime.GameObjects.Container;
  private carGraphics!: PhaserRuntime.GameObjects.Graphics;
  private carColor = 0xd9363e;
  private soundEnabled = true;
  private audioContext: AudioContext | null = null;
  private engineOscillator: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private lastSkidAt = 0;
  private lastSparkAt = 0;
  private lastSkidSoundAt = 0;

  constructor() {
    super("race");
    this.callbacks = callbacks;
  }

  create() {
    this.roadGraphics = this.add.graphics();
    this.trapGraphics = this.add.graphics();
    this.effectGraphics = this.add.graphics();
    this.createCar();
    this.scale.on("resize", this.handleResize, this);
    this.input.on("pointerdown", this.moveTarget, this);
    this.input.on("pointermove", (pointer: PhaserRuntime.Input.Pointer) => {
      if (pointer.isDown) this.moveTarget(pointer);
    });
    this.input.keyboard?.on("keydown", (event: KeyboardEvent) => {
      if (!this.running) return;
      if (event.key === "ArrowLeft" || event.key.toLowerCase() === "a") this.targetX = PhaserRuntime.Math.Clamp(this.targetX - this.scale.width * 0.12, -10, this.scale.width + 10);
      if (event.key === "ArrowRight" || event.key.toLowerCase() === "d") this.targetX = PhaserRuntime.Math.Clamp(this.targetX + this.scale.width * 0.12, -10, this.scale.width + 10);
      if (event.key.startsWith("Arrow")) event.preventDefault();
    });
    this.game.events.on("race:start", this.startRace, this);
    this.game.events.on("race:sound", (enabled: boolean) => {
      this.soundEnabled = enabled;
      if (!enabled) this.stopEngine();
      else if (this.running) this.startEngine();
    });
    this.game.events.on("race:color", (color: string) => {
      this.carColor = Number.parseInt(color.replace("#", ""), 16);
      this.drawCar();
    });
    this.events.once(PhaserRuntime.Scenes.Events.SHUTDOWN, this.shutdown, this);
    this.drawScene();
    this.game.events.emit("race:ready");
  }

  private handleResize() {
    this.playerY = this.scale.height * 0.79;
    this.playerX = PhaserRuntime.Math.Clamp(this.playerX || this.scale.width / 2, -10, this.scale.width + 10);
    this.targetX = this.playerX;
    this.car?.setPosition(this.playerX, this.playerY);
    this.drawScene();
  }

  private moveTarget(pointer: PhaserRuntime.Input.Pointer) {
    if (this.running) this.targetX = PhaserRuntime.Math.Clamp(pointer.x, -10, this.scale.width + 10);
  }

  private createCar() {
    this.playerX = this.scale.width / 2;
    this.targetX = this.playerX;
    this.playerY = this.scale.height * 0.79;
    this.car = this.add.container(this.playerX, this.playerY);
    this.carGraphics = this.add.graphics();
    this.car.add(this.carGraphics);
    this.drawCar();
    this.car.setDepth(10);
  }

  private drawCar() {
    if (!this.carGraphics) return;
    const g = this.carGraphics;
    g.clear();
    g.fillStyle(0x101820, 1);
    g.fillRoundedRect(-17, -31, 34, 64, 10);
    g.fillStyle(this.carColor, 1);
    g.fillRoundedRect(-13, -28, 26, 56, 8);
    g.fillStyle(0xffffff, 0.18);
    g.fillRoundedRect(-9, -23, 4, 25, 2);
    g.fillStyle(0x263e50, 1);
    g.fillRoundedRect(-11, -7, 22, 16, 4);
    g.fillStyle(0xffffff, 0.2);
    g.fillRoundedRect(-8, -5, 16, 4, 2);
    g.fillStyle(this.carColor, 1);
    g.fillRoundedRect(-12, 12, 24, 13, 4);
    g.fillStyle(0xf8f2d8, 1);
    g.fillRect(-10, -27, 5, 3);
    g.fillRect(5, -27, 5, 3);
    g.fillStyle(0x171b20, 1);
    g.fillRoundedRect(-20, -19, 5, 13, 2);
    g.fillRoundedRect(15, -19, 5, 13, 2);
    g.fillRoundedRect(-20, 12, 5, 13, 2);
    g.fillRoundedRect(15, 12, 5, 13, 2);
  }

  private startRace() {
    this.running = true;
    this.score = 0;
    this.distance = 0;
    this.speed = 270;
    this.elapsed = 0;
    this.spawnTimer = 0.8;
    this.roadOffset = 0;
    this.traps = [];
    this.particles = [];
    this.playerX = this.scale.width / 2;
    this.targetX = this.playerX;
    this.playerY = this.scale.height * 0.79;
    this.car.setPosition(this.playerX, this.playerY);
    this.car.setVisible(true);
    this.startEngine();
    this.callbacks.onScore(0, this.speed);
    this.drawScene();
  }

  update(_time: number, deltaMs: number) {
    if (!this.running) { this.drawScene(); return; }
    const dt = Math.min(deltaMs / 1000, 0.04);
    this.elapsed += dt;
    this.speed = 270 + Math.min(this.score * 1.65, 560);
    this.distance += (this.speed * dt) / 27;
    this.score = Math.floor(this.distance);
    this.roadOffset = (this.roadOffset + this.speed * dt) % 72;

    const oldX = this.playerX;
    this.playerX = PhaserRuntime.Math.Linear(this.playerX, this.targetX, Math.min(1, dt * 13));
    this.car.setPosition(this.playerX, this.playerY);
    const lateralSpeed = Math.abs(this.playerX - oldX) / Math.max(dt, 0.001);
    if (lateralSpeed > 360 && this.elapsed - this.lastSkidAt > 0.08) {
      this.lastSkidAt = this.elapsed;
      this.addParticle(this.playerX + PhaserRuntime.Math.Between(-9, 9), this.playerY + 22, 0, 20, 0.45, 3, 0x202326);
      if (this.elapsed - this.lastSkidSoundAt > 0.35) {
        this.lastSkidSoundAt = this.elapsed;
        this.playEffect("skid");
      }
    }

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTrap();
      this.spawnTimer = Math.max(0.58, 1.45 - this.score * 0.0015) + Math.random() * 0.45;
    }

    const road = this.roadBounds();
    for (let i = this.traps.length - 1; i >= 0; i--) {
      const trap = this.traps[i]!;
      trap.y += this.speed * dt;
      const carBox = new PhaserRuntime.Geom.Rectangle(this.playerX - 12, this.playerY - 24, 24, 48);
      const trapBox = new PhaserRuntime.Geom.Rectangle(trap.x - trap.width / 2, trap.y - trap.height / 2, trap.width, trap.height);
      if (PhaserRuntime.Geom.Intersects.RectangleToRectangle(carBox, trapBox)) { this.endRace(); return; }
      if (trap.y - trap.height / 2 > this.scale.height + 30) this.traps.splice(i, 1);
    }

    const nearKerb = this.playerX < road.left + 18 || this.playerX > road.right - 18;
    if (nearKerb && this.elapsed - this.lastSparkAt > 0.09) {
      this.lastSparkAt = this.elapsed;
      const side = this.playerX < road.left + 18 ? 1 : -1;
      this.addParticle(this.playerX + side * 13, this.playerY + PhaserRuntime.Math.Between(-8, 12), side * PhaserRuntime.Math.Between(35, 100), PhaserRuntime.Math.Between(-100, 25), 0.28, 2.4, 0xffc45b);
    }

    this.updateParticles(dt);
    this.callbacks.onScore(this.score, this.speed);
    this.drawScene();
    this.updateEngine();
  }

  private roadBounds() {
    const width = this.scale.width;
    const roadWidth = Math.min(width * 0.82, 520);
    const left = (width - roadWidth) / 2;
    return { left, right: left + roadWidth, width: roadWidth };
  }

  private spawnTrap() {
    const road = this.roadBounds();
    const width = PhaserRuntime.Math.Between(68, Math.max(88, Math.floor(road.width * 0.36)));
    const margin = width / 2 + 22;
    const x = PhaserRuntime.Math.Between(Math.floor(road.left + margin), Math.floor(road.right - margin));
    const height = PhaserRuntime.Math.Between(92, 152);
    this.traps.push({ x, y: -height, width, height, wobble: Math.random() * 10 });
  }

  private addParticle(x: number, y: number, vx: number, vy: number, life: number, size: number, color: number) {
    this.particles.push({ x, y, vx, vy, life, maxLife: life, size, color });
  }

  private updateParticles(dt: number) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]!;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }
    if (this.running && Math.random() < 0.45) {
      this.addParticle(this.playerX + PhaserRuntime.Math.Between(-4, 4), this.playerY + 30, PhaserRuntime.Math.Between(-8, 8), 45, 0.7, PhaserRuntime.Math.Between(3, 6), 0x9ca3a6);
    }
  }

  private drawScene() {
    if (!this.roadGraphics) return;
    const w = this.scale.width;
    const h = this.scale.height;
    const road = this.roadBounds();
    const g = this.roadGraphics;
    g.clear();
    g.fillStyle(0x263b32, 1);
    g.fillRect(0, 0, w, h);
    g.fillStyle(0x30483a, 1);
    for (let y = -40; y < h + 40; y += 84) {
      g.fillCircle(road.left * 0.42, y + this.roadOffset * 0.18, 2);
      g.fillCircle(road.right + (w - road.right) * 0.58, y + 34 + this.roadOffset * 0.18, 2);
    }
    g.fillStyle(0x171b1e, 1);
    g.fillRect(road.left, 0, road.width, h);
    g.fillStyle(0x252a2d, 1);
    g.fillRect(road.left + 14, 0, road.width - 28, h);
    g.fillStyle(0xf0eee4, 1);
    g.fillRect(road.left + 12, 0, 3, h);
    g.fillRect(road.right - 15, 0, 3, h);
    for (let y = -72 + this.roadOffset; y < h + 72; y += 36) {
      const redFirst = Math.floor((y - this.roadOffset) / 36) % 2 === 0;
      g.fillStyle(redFirst ? 0xd94343 : 0xf0eee4, 1);
      g.fillRect(road.left, y, 12, 36);
      g.fillRect(road.right - 12, y, 12, 36);
    }
    g.fillStyle(0xffffff, 0.17);
    g.fillRect(road.left + road.width * 0.5 - 1, 0, 2, h);
    g.fillStyle(0x252a2d, 1);
    for (let y = -42 + this.roadOffset; y < h + 42; y += 72) {
      g.fillRoundedRect(w / 2 - 2, y, 4, 30, 2);
    }

    this.trapGraphics.clear();
    for (const trap of this.traps) {
      this.trapGraphics.fillStyle(0x9b6b35, 1);
      this.trapGraphics.fillRoundedRect(trap.x - trap.width / 2, trap.y - trap.height / 2, trap.width, trap.height, 9);
      this.trapGraphics.fillStyle(0xb98a4f, 1);
      this.trapGraphics.fillRoundedRect(trap.x - trap.width / 2 + 5, trap.y - trap.height / 2 + 5, trap.width - 10, trap.height - 10, 7);
      this.trapGraphics.fillStyle(0xd0a66c, 0.45);
      for (let i = 0; i < 16; i++) {
        const px = trap.x + Math.sin(i * 2.1 + trap.wobble) * trap.width * 0.34;
        const py = trap.y + Math.cos(i * 1.7 + trap.wobble) * trap.height * 0.36;
        this.trapGraphics.fillCircle(px, py, 1.3);
      }
    }

    this.effectGraphics.clear();
    for (const p of this.particles) {
      this.effectGraphics.fillStyle(p.color, Math.max(0, p.life / p.maxLife));
      this.effectGraphics.fillCircle(p.x, p.y, p.size * (p.life / p.maxLife));
    }
  }

  private endRace() {
    if (!this.running) return;
    this.running = false;
    this.playEffect("crash");
    this.stopEngine();
    this.car.setVisible(false);
    this.callbacks.onGameOver(this.score);
  }

  private startEngine() {
    if (!this.soundEnabled || typeof window === "undefined") return;
    try {
      this.audioContext ??= new AudioContext();
      void this.audioContext.resume();
      this.engineOscillator?.stop();
      this.engineOscillator = this.audioContext.createOscillator();
      this.engineGain = this.audioContext.createGain();
      this.engineOscillator.type = "sawtooth";
      this.engineOscillator.frequency.value = 58;
      this.engineGain.gain.value = 0.018;
      this.engineOscillator.connect(this.engineGain);
      this.engineGain.connect(this.audioContext.destination);
      this.engineOscillator.start();
    } catch { /* Audio is optional; the game remains playable if blocked. */ }
  }

  private playEffect(kind: "skid" | "crash") {
    if (!this.soundEnabled || typeof window === "undefined") return;
    try {
      this.audioContext ??= new AudioContext();
      void this.audioContext.resume();
      const now = this.audioContext.currentTime;
      const oscillator = this.audioContext.createOscillator();
      const gain = this.audioContext.createGain();
      oscillator.type = kind === "crash" ? "triangle" : "sawtooth";
      oscillator.frequency.setValueAtTime(kind === "crash" ? 145 : 125, now);
      oscillator.frequency.exponentialRampToValueAtTime(kind === "crash" ? 38 : 72, now + (kind === "crash" ? 0.38 : 0.16));
      gain.gain.setValueAtTime(kind === "crash" ? 0.12 : 0.035, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + (kind === "crash" ? 0.4 : 0.18));
      oscillator.connect(gain);
      gain.connect(this.audioContext.destination);
      oscillator.start(now);
      oscillator.stop(now + (kind === "crash" ? 0.42 : 0.2));
    } catch { /* Audio is optional; the game remains playable if blocked. */ }
  }

  private updateEngine() {
    if (this.engineOscillator && this.engineGain && this.audioContext) {
      this.engineOscillator.frequency.setTargetAtTime(58 + this.speed * 0.12, this.audioContext.currentTime, 0.08);
      this.engineGain.gain.setTargetAtTime(this.soundEnabled ? 0.018 : 0, this.audioContext.currentTime, 0.08);
    }
  }

  private stopEngine() {
    try { this.engineOscillator?.stop(); } catch { /* already stopped */ }
    this.engineOscillator = null;
    this.engineGain = null;
  }

  private shutdown() {
    this.stopEngine();
    void this.audioContext?.close();
    this.audioContext = null;
  }
  };
}