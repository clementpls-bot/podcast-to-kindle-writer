import type Phaser from "phaser";

type RaceEvents = {
  onScore: (score: number, speed: number) => void;
  onGameOver: (score: number) => void;
};

type TrackObstacle = {
  x: number;
  y: number;
  width: number;
  height: number;
  laneOffset: number;
  phase: number;
};

type Particle = {
  x: number; y: number; vx: number; vy: number;
  life: number; maxLife: number; size: number; color: number;
};

export function createRaceScene(PhaserRuntime: typeof Phaser, callbacks: RaceEvents) {
  return class RaceScene extends PhaserRuntime.Scene {
    private callbacks = callbacks;
    private running = false;
    private paused = false;
    private score = 0;
    private distance = 0;
    private speed = 270;
    private elapsed = 0;
    private spawnTimer = 0;
    private scroll = 0;
    private playerX = 0;
    private targetX = 0;
    private playerY = 0;
    private carWidth = 0;
    private carHeight = 0;
    private kerbWidth = 0;
    private obstacles: TrackObstacle[] = [];
    private particles: Particle[] = [];
    private trackGraphics!: Phaser.GameObjects.Graphics;
    private obstacleGraphics!: Phaser.GameObjects.Graphics;
    private effectGraphics!: Phaser.GameObjects.Graphics;
    private car!: Phaser.GameObjects.Container;
    private carGraphics!: Phaser.GameObjects.Graphics;
    private bridgeLabel!: Phaser.GameObjects.Text;
    private carColor = 0xd9363e;
    private soundEnabled = true;
    private audioContext: AudioContext | null = null;
    private engineOscillator: OscillatorNode | null = null;
    private engineGain: GainNode | null = null;
    private lastSparkAt = 0;
    private lastTyreMarkAt = 0;

    constructor() { super("race"); }

    create() {
      this.trackGraphics = this.add.graphics().setDepth(0);
      this.obstacleGraphics = this.add.graphics().setDepth(3);
      this.effectGraphics = this.add.graphics().setDepth(8);
      this.createCar();
      this.bridgeLabel = this.add.text(0, 0, "IMOLA", {
        fontFamily: "Arial, sans-serif", fontSize: "16px", fontStyle: "900",
        color: "#f4f1e8", letterSpacing: 5, stroke: "#202725", strokeThickness: 3,
      }).setOrigin(0.5).setDepth(5);
      this.scale.on("resize", this.handleResize, this);
      this.input.on("pointerdown", this.moveTarget, this);
      this.input.on("pointermove", (pointer: Phaser.Input.Pointer) => {
        if (pointer.isDown) this.moveTarget(pointer);
      });
      this.input.keyboard?.on("keydown", (event: KeyboardEvent) => {
        if (!this.running || this.paused) return;
        const step = this.scale.width * 0.13;
        if (event.key === "ArrowLeft" || event.key.toLowerCase() === "a") this.targetX = PhaserRuntime.Math.Clamp(this.targetX - step, this.carWidth / 2, this.scale.width - this.carWidth / 2);
        if (event.key === "ArrowRight" || event.key.toLowerCase() === "d") this.targetX = PhaserRuntime.Math.Clamp(this.targetX + step, this.carWidth / 2, this.scale.width - this.carWidth / 2);
        if (event.key.startsWith("Arrow")) event.preventDefault();
      });
      this.game.events.on("race:start", this.startRace, this);
      this.game.events.on("race:pause", this.pauseRace, this);
      this.game.events.on("race:resume", this.resumeRace, this);
      this.game.events.on("race:sound", (enabled: boolean) => {
        this.soundEnabled = enabled;
        if (!enabled) this.stopEngine();
        else if (this.running && !this.paused) this.startEngine();
      });
      this.game.events.on("race:color", (color: string) => {
        this.carColor = Number.parseInt(color.replace("#", ""), 16);
        this.drawCar();
      });
      this.events.once(PhaserRuntime.Scenes.Events.SHUTDOWN, this.shutdown, this);
      this.drawScene();
      this.game.events.emit("race:ready");
    }

    private roadBounds() {
      const width = this.scale.width;
      const roadWidth = width * 0.78;
      const left = (width - roadWidth) / 2;
      return { left, right: left + roadWidth, width: roadWidth };
    }

    private handleResize() {
      this.carWidth = this.scale.width * 0.2;
      this.carHeight = this.scale.height * 0.2;
      this.kerbWidth = Math.max(14, this.carWidth * 0.12);
      this.playerY = this.scale.height * 0.78;
      this.playerX = PhaserRuntime.Math.Clamp(this.playerX || this.scale.width / 2, this.carWidth / 2, this.scale.width - this.carWidth / 2);
      this.targetX = this.playerX;
      this.car?.setPosition(this.playerX, this.playerY);
      this.car?.setScale(this.carWidth / 50, this.carHeight / 100);
      this.drawScene();
    }

    private moveTarget(pointer: Phaser.Input.Pointer) {
      if (!this.running || this.paused) return;
      this.targetX = PhaserRuntime.Math.Clamp(pointer.x, this.carWidth / 2, this.scale.width - this.carWidth / 2);
    }

    private createCar() {
      this.carWidth = this.scale.width * 0.2;
      this.carHeight = this.scale.height * 0.2;
      this.kerbWidth = Math.max(14, this.carWidth * 0.12);
      this.playerX = this.scale.width / 2;
      this.targetX = this.playerX;
      this.playerY = this.scale.height * 0.78;
      this.car = this.add.container(this.playerX, this.playerY).setDepth(10);
      this.carGraphics = this.add.graphics();
      this.car.add(this.carGraphics);
      this.drawCar();
      this.car.setScale(this.carWidth / 50, this.carHeight / 100);
    }

    private drawCar() {
      if (!this.carGraphics) return;
      const g = this.carGraphics;
      g.clear();
      // Top-down silhouette deliberately fills the footprint marked on the sketch.
      g.fillStyle(0x080c0e, 0.42);
      g.fillEllipse(2, 4, 56, 103);
      g.fillStyle(0x11191c, 1);
      g.fillRoundedRect(-25, -49, 50, 98, 13);
      g.fillStyle(this.carColor, 1);
      g.fillRoundedRect(-20, -45, 40, 90, 11);
      g.fillStyle(0x080d10, 1);
      g.fillRoundedRect(-18, -38, 36, 16, 5);
      g.fillRoundedRect(-18, 30, 36, 12, 4);
      g.fillStyle(0x263e50, 1);
      g.fillRoundedRect(-16, -18, 32, 32, 8);
      g.fillStyle(0x9db8c1, 0.7);
      g.fillRoundedRect(-12, -14, 24, 7, 3);
      g.fillStyle(0xffffff, 0.12);
      g.fillRoundedRect(-14, -5, 28, 12, 4);
      g.fillStyle(0x0b1114, 1);
      g.fillRoundedRect(-28, -32, 8, 24, 3);
      g.fillRoundedRect(20, -32, 8, 24, 3);
      g.fillRoundedRect(-28, 17, 8, 24, 3);
      g.fillRoundedRect(20, 17, 8, 24, 3);
      g.fillStyle(0xfaf2d8, 1);
      g.fillRoundedRect(-16, -47, 10, 3, 1);
      g.fillRoundedRect(6, -47, 10, 3, 1);
      g.fillStyle(0xe53b3e, 1);
      g.fillRoundedRect(-13, 43, 9, 3, 1);
      g.fillRoundedRect(4, 43, 9, 3, 1);
      g.lineStyle(1.4, 0xffffff, 0.32);
      g.strokeRoundedRect(-20, -45, 40, 90, 11);
    }

    private startRace() {
      this.running = true;
      this.paused = false;
      this.score = 0;
      this.distance = 0;
      this.speed = 270;
      this.elapsed = 0;
      this.spawnTimer = 0.95;
      this.scroll = 0;
      this.obstacles = [];
      this.particles = [];
      this.playerX = this.scale.width / 2;
      this.targetX = this.playerX;
      this.playerY = this.scale.height * 0.78;
      this.car.setPosition(this.playerX, this.playerY);
      this.car.setVisible(true);
      this.car.setScale(this.carWidth / 50, this.carHeight / 100);
      this.startEngine();
      this.callbacks.onScore(0, this.speed);
      this.drawScene();
    }

    override update(_time: number, deltaMs: number) {
      if (!this.running || this.paused) return;
      const dt = Math.min(deltaMs / 1000, 0.04);
      this.elapsed += dt;
      this.speed = 270 + Math.min(this.score * 1.65, 560);
      this.distance += (this.speed * dt) / 27;
      this.score = Math.floor(this.distance);
      this.scroll = (this.scroll + this.speed * dt) % 120;

      this.playerX = PhaserRuntime.Math.Linear(this.playerX, this.targetX, Math.min(1, dt * 5.8));
      this.car.setPosition(this.playerX, this.playerY);

      const road = this.roadBounds();
      const carLeft = this.playerX - this.carWidth * 0.42;
      const carRight = this.playerX + this.carWidth * 0.42;
      const onKerb = carLeft < road.left + this.kerbWidth || carRight > road.right - this.kerbWidth;
      if (onKerb && this.elapsed - this.lastSparkAt > 0.11) {
        this.lastSparkAt = this.elapsed;
        const side = carLeft < road.left + this.kerbWidth ? -1 : 1;
        this.addParticle(this.playerX + side * this.carWidth * 0.43, this.playerY + PhaserRuntime.Math.Between(-this.carHeight * 0.25, this.carHeight * 0.25), side * PhaserRuntime.Math.Between(50, 150), PhaserRuntime.Math.Between(-100, 40), 0.34, 3, 0xffc45b);
        if (this.elapsed - this.lastTyreMarkAt > 0.28) {
          this.lastTyreMarkAt = this.elapsed;
          this.addParticle(this.playerX + side * this.carWidth * 0.24, this.playerY + this.carHeight * 0.43, 0, 22, 0.95, 4, 0x171a1a);
        }
      }

      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnObstacle();
        this.spawnTimer = Math.max(0.72, 1.65 - this.score * 0.0012) + Math.random() * 0.4;
      }

      for (let i = this.obstacles.length - 1; i >= 0; i--) {
        const obstacle = this.obstacles[i]!;
        obstacle.y += this.speed * dt;
        obstacle.x = road.left + road.width / 2 + obstacle.laneOffset;
        const hitbox = new PhaserRuntime.Geom.Rectangle(
          this.playerX - this.carWidth * 0.36, this.playerY - this.carHeight * 0.39,
          this.carWidth * 0.72, this.carHeight * 0.78,
        );
        const obstacleBox = new PhaserRuntime.Geom.Rectangle(
          obstacle.x - obstacle.width * 0.43, obstacle.y - obstacle.height * 0.43,
          obstacle.width * 0.86, obstacle.height * 0.86,
        );
        if (PhaserRuntime.Geom.Intersects.RectangleToRectangle(hitbox, obstacleBox)) {
          this.endRace();
          return;
        }
        if (obstacle.y - obstacle.height / 2 > this.scale.height + 30) this.obstacles.splice(i, 1);
      }

      this.updateParticles(dt);
      this.callbacks.onScore(this.score, this.speed);
      this.drawScene();
      this.updateEngine();
    }

    private spawnObstacle() {
      const road = this.roadBounds();
      const width = PhaserRuntime.Math.Between(Math.round(this.carWidth * 0.78), Math.round(this.carWidth * 1.18));
      const height = PhaserRuntime.Math.Between(Math.round(this.carHeight * 0.88), Math.round(this.carHeight * 1.28));
      const margin = width / 2 + this.carWidth * 0.18;
      const maxOffset = road.width / 2 - margin;
      const laneOffset = PhaserRuntime.Math.Between(Math.round(-maxOffset), Math.round(maxOffset));
      this.obstacles.push({
        x: road.left + road.width / 2 + laneOffset,
        y: -height,
        width,
        height,
        laneOffset,
        phase: Math.random() * Math.PI * 2,
      });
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
    }

    private drawScene() {
      if (!this.trackGraphics) return;
      const w = this.scale.width;
      const h = this.scale.height;
      const road = this.roadBounds();
      const g = this.trackGraphics;
      g.clear();

      // Flat, straight track: only the markings and scenery scroll vertically.
      g.fillStyle(0x31543a, 1);
      g.fillRect(0, 0, w, h);
      g.fillStyle(0x294832, 1);
      for (let y = -100 + this.scroll * 0.35; y < h + 100; y += 118) {
        g.fillEllipse(road.left * 0.38, y, 44, 13);
        g.fillEllipse(road.right + (w - road.right) * 0.62, y + 48, 52, 16);
      }
      g.fillStyle(0xb8b8a7, 1);
      g.fillRect(road.left - 10, 0, 10, h);
      g.fillRect(road.right, 0, 10, h);
      g.fillStyle(0x222a2c, 1);
      g.fillRect(road.left, 0, road.width, h);
      g.fillStyle(0x30383a, 1);
      g.fillRect(road.left + 18, 0, road.width - 36, h);
      g.fillStyle(0x41494a, 0.2);
      for (let y = -80 + this.scroll; y < h + 80; y += 120) {
        g.fillRect(road.left + 30, y, road.width - 60, 2);
      }

      // Wide, high-detail red/white kerbs. They remain straight and never bend with the road.
      const kerbSegment = 42;
      for (let y = -kerbSegment + (this.scroll % kerbSegment); y < h + kerbSegment; y += kerbSegment) {
        const alternate = Math.floor((y - this.scroll) / kerbSegment) % 2 === 0;
        const red = alternate ? 0xe44343 : 0xf1eee4;
        const shadow = 0x101719;
        g.fillStyle(shadow, 1);
        g.fillRect(road.left - 2, y + 3, this.kerbWidth + 4, kerbSegment - 2);
        g.fillRect(road.right - this.kerbWidth - 2, y + 3, this.kerbWidth + 4, kerbSegment - 2);
        g.fillStyle(red, 1);
        g.fillRect(road.left, y, this.kerbWidth, kerbSegment - 3);
        g.fillRect(road.right - this.kerbWidth, y, this.kerbWidth, kerbSegment - 3);
        g.fillStyle(0xffffff, 0.2);
        g.fillRect(road.left + 2, y + 2, 2, kerbSegment - 7);
        g.fillRect(road.right - this.kerbWidth + 2, y + 2, 2, kerbSegment - 7);
      }
      g.fillStyle(0xf4f0e5, 1);
      g.fillRect(road.left + this.kerbWidth + 2, 0, 3, h);
      g.fillRect(road.right - this.kerbWidth - 5, 0, 3, h);

      // Imola-inspired overhead bridge, crossing a straight track as scenery.
      const bridgePeriod = h + 300;
      const bridgeY = (this.scroll * 2.4 + 170) % bridgePeriod - 150;
      g.fillStyle(0x090d0d, 0.42);
      g.fillRoundedRect(road.left - 12, bridgeY + 27, road.width + 24, 20, 4);
      g.fillStyle(0x69716e, 1);
      g.fillRoundedRect(road.left - 18, bridgeY - 5, 18, 62, 3);
      g.fillRoundedRect(road.right, bridgeY - 5, 18, 62, 3);
      g.fillStyle(0x161e20, 1);
      g.fillRoundedRect(road.left - 27, bridgeY - 15, road.width + 54, 28, 5);
      g.fillStyle(0x929b95, 1);
      g.fillRoundedRect(road.left - 22, bridgeY - 17, road.width + 44, 6, 2);
      g.fillStyle(0xe7e5d9, 1);
      g.fillRect(road.left - 15, bridgeY + 6, road.width + 30, 2);
      this.bridgeLabel.setPosition(road.left + road.width / 2, bridgeY - 1);
      this.bridgeLabel.setFontSize(Math.max(10, Math.min(18, w * 0.022)));

      this.obstacleGraphics.clear();
      for (const obstacle of this.obstacles) {
        const x = obstacle.x - obstacle.width / 2;
        const y = obstacle.y - obstacle.height / 2;
        // Long, rounded sand-bank obstacle with a raised 3D edge.
        const radius = obstacle.width * 0.48;
        this.obstacleGraphics.fillStyle(0x080c0d, 0.5);
        this.obstacleGraphics.fillRoundedRect(x + 7, y + 11, obstacle.width, obstacle.height, radius);
        this.obstacleGraphics.fillStyle(0x5b4632, 1);
        this.obstacleGraphics.fillRoundedRect(x, y, obstacle.width, obstacle.height, radius);
        this.obstacleGraphics.fillStyle(0xa98250, 1);
        this.obstacleGraphics.fillRoundedRect(x + 4, y + 4, obstacle.width - 8, obstacle.height - 8, radius * 0.9);
        this.obstacleGraphics.fillStyle(0xe0c18b, 0.42);
        this.obstacleGraphics.fillRoundedRect(x + 9, y + 10, obstacle.width - 18, Math.max(7, obstacle.height * 0.16), radius * 0.7);
        this.obstacleGraphics.lineStyle(Math.max(2, obstacle.width * 0.025), 0xead0a1, 0.42);
        this.obstacleGraphics.strokeRoundedRect(x + 7, y + 7, obstacle.width - 14, obstacle.height - 14, radius * 0.82);
        for (let i = 0; i < 4; i++) {
          const grooveY = y + obstacle.height * (0.28 + i * 0.15);
          this.obstacleGraphics.lineStyle(Math.max(1, obstacle.width * 0.012), 0x745637, 0.36);
          this.obstacleGraphics.beginPath();
          this.obstacleGraphics.moveTo(x + obstacle.width * 0.24, grooveY);
          this.obstacleGraphics.lineTo(x + obstacle.width * 0.76, grooveY + Math.sin(obstacle.phase + i) * 3);
          this.obstacleGraphics.strokePath();
        }
      }

      this.effectGraphics.clear();
      for (const p of this.particles) {
        this.effectGraphics.fillStyle(p.color, Math.max(0, p.life / p.maxLife));
        this.effectGraphics.fillCircle(p.x, p.y, p.size * (p.life / p.maxLife));
      }
    }

    private pauseRace() {
      if (!this.running || this.paused) return;
      this.paused = true;
      this.stopEngine();
    }

    private resumeRace() {
      if (!this.running || !this.paused) return;
      this.paused = false;
      this.startEngine();
    }

    private endRace() {
      if (!this.running) return;
      this.running = false;
      this.paused = false;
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
      } catch { /* Audio is optional. */ }
    }

    private playEffect() {
      if (!this.soundEnabled || typeof window === "undefined") return;
      try {
        this.audioContext ??= new AudioContext();
        void this.audioContext.resume();
        const now = this.audioContext.currentTime;
        const oscillator = this.audioContext.createOscillator();
        const gain = this.audioContext.createGain();
        oscillator.type = "triangle";
        oscillator.frequency.setValueAtTime(145, now);
        oscillator.frequency.exponentialRampToValueAtTime(38, now + 0.38);
        gain.gain.setValueAtTime(0.12, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
        oscillator.connect(gain);
        gain.connect(this.audioContext.destination);
        oscillator.start(now);
        oscillator.stop(now + 0.42);
      } catch { /* Audio is optional. */ }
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
