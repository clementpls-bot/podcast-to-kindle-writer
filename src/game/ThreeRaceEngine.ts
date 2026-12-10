import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

type RaceEvents = {
  onScore: (score: number, speed: number) => void;
  onGameOver: (score: number) => void;
};
type Obstacle = { group: THREE.Group; lane: number; width: number; depth: number };
type SceneHandle = { emit: (event: string, value?: unknown) => void };

export class ThreeRaceEngine implements SceneHandle {
  readonly events = { emit: (event: string, value?: unknown) => this.emit(event, value) };
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(42, 1, 0.1, 220);
  private clock = new THREE.Clock();
  private car = new THREE.Group();
  private carPaint!: THREE.MeshPhysicalMaterial;
  private environmentTarget: THREE.WebGLRenderTarget | null = null;
  private obstacles: Obstacle[] = [];
  private scenery: THREE.Group[] = [];
  private kerbs: THREE.Mesh[] = [];
  private running = false;
  private paused = false;
  private soundEnabled = true;
  private score = 0;
  private distance = 0;
  private speed = 540;
  private readonly baseSpeed = 540;
  private readonly maxSpeed = 1660;
  private elapsed = 0;
  private spawnTimer = 1;
  private scroll = 0;
  private playerX = 0;
  private targetX = 0;
  private pointerDown = false;
  private frame = 0;
  private audio: AudioContext | null = null;
  private oscillator: OscillatorNode | null = null;
  private gain: GainNode | null = null;
  private disposed = false;
  private readonly roadWidth = 9.5;
  private readonly callbacks: RaceEvents;
  private readonly host: HTMLElement;
  private readonly resizeObserver: ResizeObserver;

  constructor(host: HTMLElement, callbacks: RaceEvents) {
    this.host = host;
    this.callbacks = callbacks;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.7));
    this.renderer.setSize(host.clientWidth, host.clientHeight);
    this.renderer.shadowMap.enabled = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.environmentTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.environmentTarget.texture;
    pmrem.dispose();
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    host.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color(0x9ab8ca);
    this.scene.fog = new THREE.Fog(0x9ab8ca, 95, 235);
    // High, near-overhead chase view with only a slight rearward tilt.
    this.camera.position.set(0, 34, 14);
    this.camera.lookAt(0, 0, 2);

    this.scene.add(new THREE.HemisphereLight(0xe5f2ff, 0x526047, 2.0));
    const sun = new THREE.DirectionalLight(0xffedcf, 3.2);
    sun.position.set(-12, 24, 8);
    sun.castShadow = false;
    this.scene.add(sun);

    this.buildWorld();
    this.buildCar();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(host);
    this.bindInput();
    this.resize();
    this.animate();
  }

  emit(event: string, value?: unknown) {
    if (event === "race:start") this.startRace();
    if (event === "race:pause") { this.paused = true; this.stopEngine(); }
    if (event === "race:resume") { this.paused = false; this.startEngine(); }
    if (event === "race:sound") {
      this.soundEnabled = Boolean(value);
      if (!this.soundEnabled) this.stopEngine();
      else if (this.running && !this.paused) this.startEngine();
    }
    if (event === "race:color" && typeof value === "string") {
      this.carPaint.color.set(value);
    }
  }

  private material(color: THREE.ColorRepresentation, roughness = 0.8, metalness = 0) {
    return new THREE.MeshStandardMaterial({ color, roughness, metalness });
  }

  private buildWorld() {
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), this.material(0x55734c));
    grass.rotation.x = -Math.PI / 2; grass.position.y = -0.16; grass.receiveShadow = true;
    this.scene.add(grass);

    const asphaltCanvas = document.createElement("canvas"); asphaltCanvas.width = 512; asphaltCanvas.height = 512;
    const asphaltCtx = asphaltCanvas.getContext("2d")!; asphaltCtx.fillStyle = "#343a3d"; asphaltCtx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 22000; i++) {
      const shade = Math.floor(35 + Math.random() * 45);
      asphaltCtx.fillStyle = "rgba(" + shade + "," + shade + "," + (shade + 2) + "," + (0.08 + Math.random() * 0.18) + ")";
      const x = Math.random() * 512, y = Math.random() * 512, size = Math.random() * 1.8 + 0.3;
      asphaltCtx.fillRect(x, y, size, size);
    }
    const asphaltTexture = new THREE.CanvasTexture(asphaltCanvas);
    asphaltTexture.colorSpace = THREE.SRGBColorSpace; asphaltTexture.wrapS = asphaltTexture.wrapT = THREE.RepeatWrapping;
    asphaltTexture.repeat.set(2, 18); asphaltTexture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const roadMaterial = new THREE.MeshPhysicalMaterial({ map: asphaltTexture, color: 0xc3c8c8, roughness: 0.82, metalness: 0.025, clearcoat: 0.08 });
    const road = new THREE.Mesh(new THREE.PlaneGeometry(this.roadWidth, 190), roadMaterial);
    road.rotation.x = -Math.PI / 2; road.position.set(0, 0, -45); this.scene.add(road);

    const asphaltPatch = new THREE.Mesh(new THREE.PlaneGeometry(this.roadWidth - 0.22, 190), this.material(0x41484a, 0.98));
    asphaltPatch.rotation.x = -Math.PI / 2; asphaltPatch.position.set(0, 0.008, -45);
    this.scene.add(asphaltPatch);

    for (const side of [-1, 1]) {
      const shoulder = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.13, 190), this.material(0xb9b5a5));
      shoulder.position.set(side * (this.roadWidth / 2 + 0.2), 0.02, -45); shoulder.receiveShadow = true; this.scene.add(shoulder);
      const line = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.025, 190), this.material(0xf0eee4, 0.5));
      line.position.set(side * (this.roadWidth / 2 - 0.12), 0.04, -45); this.scene.add(line);
    }

    const kerbGeo = new THREE.BoxGeometry(0.82, 0.22, 2.15);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 52; i++) {
        const curb = new THREE.Mesh(kerbGeo, this.material(i % 2 ? 0xf0eee5 : 0xd83938, 0.62));
        curb.position.set(side * (this.roadWidth / 2 + 0.43), 0.08, 12 - i * 2.2);
        curb.castShadow = true; curb.receiveShadow = true;
        this.scene.add(curb); this.kerbs.push(curb);
      }
    }

    // Trackside banks, fencing and trees give the straight section a believable circuit setting.
    for (let i = 0; i < 24; i++) {
      for (const side of [-1, 1]) {
        const group = new THREE.Group();
        const z = 13 - i * 7.4;
        group.position.set(side * (7.5 + (i % 3) * 1.1), 0, z);
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, 1.5, 7), this.material(0x594632));
        trunk.position.y = 0.75; trunk.castShadow = true; group.add(trunk);
        const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(1.05 + (i % 3) * 0.18, 1), this.material(i % 2 ? 0x315b39 : 0x426b3f));
        crown.position.y = 2.05; crown.scale.set(1.05, 1.25, 0.95); crown.castShadow = true; group.add(crown);
        const fence = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.35, 6.8), this.material(0x89918a, 0.6, 0.45));
        fence.position.set(-side * 1.1, 0.68, 0); group.add(fence);
        this.scene.add(group); this.scenery.push(group);
      }
    }

    // Subtle lane reference dashes.
    for (const x of [-1.6, 1.6]) {
      for (let i = 0; i < 22; i++) {
        const dash = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.018, 2.0), this.material(0xbfc3bc, 0.7));
        dash.position.set(x, 0.025, 8 - i * 7.5); this.scene.add(dash);
        this.scenery.push(dash as unknown as THREE.Group);
      }
    }
  }

  private buildCar() {
    this.carPaint = new THREE.MeshPhysicalMaterial({ color: 0xd9363e, roughness: 0.19, metalness: 0.42, clearcoat: 1, clearcoatRoughness: 0.07, envMapIntensity: 1.8 });
    const dark = this.material(0x101518, 0.32, 0.55);
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x102d3c, roughness: 0.06, metalness: 0.18, transmission: 0.08, clearcoat: 1 });
    const bodyShape = new THREE.Shape();
    bodyShape.moveTo(-0.42, 0.08); bodyShape.lineTo(-0.76, 0.12); bodyShape.lineTo(-0.91, 0.29);
    bodyShape.lineTo(-0.84, 0.55); bodyShape.lineTo(-0.62, 0.72); bodyShape.lineTo(0.62, 0.72);
    bodyShape.lineTo(0.84, 0.55); bodyShape.lineTo(0.91, 0.29); bodyShape.lineTo(0.76, 0.12);
    bodyShape.lineTo(0.42, 0.08); bodyShape.closePath();
    const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, { depth: 3.7, bevelEnabled: true, bevelSegments: 5, steps: 1, bevelSize: 0.11, bevelThickness: 0.1, curveSegments: 12 });
    const body = new THREE.Mesh(bodyGeo, this.carPaint); body.position.set(0, 0.28, -1.85); this.car.add(body);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.68, 24, 16), this.carPaint);
    nose.scale.set(0.75, 0.28, 1.15); nose.position.set(0, 0.48, -1.78); this.car.add(nose);
    const cockpit = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.42, 1.52), glass);
    cockpit.position.set(0, 0.94, -0.05); cockpit.castShadow = true; this.car.add(cockpit);
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.12, 1.22), this.material(0x8ba9b4, 0.22, 0.45));
    canopy.position.set(0, 1.16, -0.08); this.car.add(canopy);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.14, 0.34), dark);
    wing.position.set(0, 0.83, 1.78); wing.castShadow = true; this.car.add(wing);
    for (const side of [-1, 1]) {
      for (const z of [-1.12, 1.12]) {
        const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.27, 18), dark);
        tire.rotation.z = Math.PI / 2; tire.position.set(side * 0.91, 0.34, z); tire.castShadow = true; this.car.add(tire);
        const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.285, 12), this.material(0x9da6a7, 0.25, 0.85));
        rim.rotation.z = Math.PI / 2; rim.position.copy(tire.position); this.car.add(rim);
      }
    }
    const headlightMat = new THREE.MeshStandardMaterial({ color: 0xfff0ce, emissive: 0xffdca0, emissiveIntensity: 1.4 });
    for (const x of [-0.52, 0.52]) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.09, 0.12), headlightMat);
      lamp.position.set(x, 0.65, -2.05); this.car.add(lamp);
    }
    const contactShadow = new THREE.Mesh(new THREE.CircleGeometry(1.45, 48), new THREE.MeshBasicMaterial({ color: 0x101514, transparent: true, opacity: 0.24, depthWrite: false }));
    contactShadow.rotation.x = -Math.PI / 2; contactShadow.scale.set(1.05, 1.7, 1); contactShadow.position.set(0, 0.015, 0.1); this.car.add(contactShadow);
    this.car.position.set(0, 0, 6);
    this.car.scale.set(0.92, 0.92, 0.92);
    this.scene.add(this.car);
  }

  private buildObstacle(): Obstacle {
    const group = new THREE.Group();
    const width = 2.4 + Math.random() * 2.1;
    const depth = 4.5 + Math.random() * 5.5;
    const canvas = document.createElement("canvas"); canvas.width = 512; canvas.height = 512;
    const ctx = canvas.getContext("2d")!; ctx.fillStyle = "#b99a65"; ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 14000; i++) {
      const a = 0.025 + Math.random() * 0.12;
      ctx.fillStyle = Math.random() > 0.5 ? "rgba(91,66,34," + a + ")" : "rgba(239,211,157," + a + ")";
      const x = Math.random() * 512, y = Math.random() * 512, r = Math.random() * 2.2 + 0.3;
      ctx.fillRect(x, y, r, r);
    }
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.anisotropy = 8;
    const sand = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), new THREE.MeshStandardMaterial({ map: texture, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1 }));
    sand.rotation.x = -Math.PI / 2; sand.position.y = 0.026; group.add(sand);
    group.position.set(THREE.MathUtils.randFloat(-3.1, 3.1), 0, -88); this.scene.add(group);
    return { group, lane: group.position.x, width, depth };
  }
  private bindInput() {
    const canvas = this.renderer.domElement;
    canvas.addEventListener("pointerdown", this.onPointerDown);
    canvas.addEventListener("pointermove", this.onPointerMove);
    window.addEventListener("pointerup", this.onPointerUp);
    window.addEventListener("keydown", this.onKeyDown);
  }
  private onPointerDown = (event: PointerEvent) => { if (!this.running || this.paused) return; this.pointerDown = true; this.setTarget(event); };
  private onPointerMove = (event: PointerEvent) => { if (this.pointerDown) this.setTarget(event); };
  private onPointerUp = () => { this.pointerDown = false; };
  private setTarget(event: PointerEvent) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const normalized = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
    this.targetX = THREE.MathUtils.clamp(normalized * 4.25, -3.25, 3.25);
  }
  private onKeyDown = (event: KeyboardEvent) => {
    if (!this.running || this.paused) return;
    if (event.key === "ArrowLeft" || event.key.toLowerCase() === "a") this.targetX = THREE.MathUtils.clamp(this.targetX - 1.25, -3.25, 3.25);
    if (event.key === "ArrowRight" || event.key.toLowerCase() === "d") this.targetX = THREE.MathUtils.clamp(this.targetX + 1.25, -3.25, 3.25);
  };

  private startRace() {
    this.running = true; this.paused = false; this.score = 0; this.distance = 0;
    this.speed = this.baseSpeed; this.elapsed = 0; this.spawnTimer = 1;
    this.scroll = 0; this.playerX = 0; this.targetX = 0; this.car.position.x = 0; this.car.visible = true;
    for (const obstacle of this.obstacles) this.scene.remove(obstacle.group);
    this.obstacles = []; this.callbacks.onScore(0, 0); this.startEngine();
  }

  private animate = () => {
    if (this.disposed) return;
    this.frame = requestAnimationFrame(this.animate);
    const dt = Math.min(this.clock.getDelta(), 0.04);
    if (this.running && !this.paused) this.update(dt);
    this.renderer.render(this.scene, this.camera);
  };

  private update(dt: number) {
    this.elapsed += dt;
    const progress = THREE.MathUtils.clamp((this.speed - this.baseSpeed) / (this.maxSpeed - this.baseSpeed), 0, 1);
    this.speed = Math.min(this.maxSpeed, this.speed + (this.speed / 54) * 0.825 * (1 - progress * 0.15) * dt);
    this.distance += (this.speed * dt) / 54;
    this.score = Math.floor(this.distance);
    this.scroll += this.speed * dt;
    this.playerX = THREE.MathUtils.damp(this.playerX, this.targetX, 5.8, dt);
    this.car.position.x = this.playerX;
    this.car.rotation.z = THREE.MathUtils.damp(this.car.rotation.z, (this.targetX - this.playerX) * -0.055, 5, dt);
    // The 3D world uses a gentler scale than the internal speedometer value.
    // This keeps the visual approach speed readable and gives the player time to react.
    const worldSpeed = this.speed * 0.0014;
    for (const curb of this.kerbs) {
      curb.position.z += worldSpeed;
      if (curb.position.z > 15) curb.position.z -= 114.4;
    }
    for (const item of this.scenery) {
      item.position.z += worldSpeed * 0.72;
      if (item.position.z > 18) item.position.z -= 177.6;
    }
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      const obstacle = this.buildObstacle();
      obstacle.lane = THREE.MathUtils.randFloat(-3.1, 3.1);
      obstacle.group.position.x = obstacle.lane;
      this.obstacles.push(obstacle);
      this.spawnTimer = 4.5 + Math.random() * 4.5;
    }
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const item = this.obstacles[i]!;
      item.group.position.z += worldSpeed;
      // Sand is only a surface variation on the asphalt, not a solid obstacle.
      if (item.group.position.z > 17) { this.scene.remove(item.group); this.obstacles.splice(i, 1); }
    }
    const onKerb = Math.abs(this.playerX) > 3.55;
    this.car.position.y = onKerb ? 0.025 + Math.sin(this.elapsed * 42) * 0.018 : 0;
    const shown = ((this.speed - this.baseSpeed) / (this.maxSpeed - this.baseSpeed)) * 250;
    this.callbacks.onScore(this.score, shown);
    if (this.oscillator && this.audio) this.oscillator.frequency.setTargetAtTime(58 + this.speed * 0.12, this.audio.currentTime, 0.08);
  }

  private resize() {
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.renderer.setSize(w, h);
  }
  private startEngine() {
    if (!this.soundEnabled) return;
    try {
      this.audio ??= new AudioContext(); void this.audio.resume();
      this.oscillator?.stop(); this.oscillator = this.audio.createOscillator(); this.gain = this.audio.createGain();
      this.oscillator.type = "sawtooth"; this.oscillator.frequency.value = 58;
      this.gain.gain.value = 0.018; this.oscillator.connect(this.gain); this.gain.connect(this.audio.destination); this.oscillator.start();
    } catch { /* Audio remains optional. */ }
  }
  private stopEngine() {
    try { this.oscillator?.stop(); } catch { /* already stopped */ }
    this.oscillator = null; this.gain = null;
  }
  private endRace() {
    this.running = false; this.paused = false; this.stopEngine();
    this.car.visible = false; this.callbacks.onGameOver(this.score);
  }
  dispose() {
    this.disposed = true; cancelAnimationFrame(this.frame); this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener("pointerdown", this.onPointerDown);
    this.renderer.domElement.removeEventListener("pointermove", this.onPointerMove);
    window.removeEventListener("pointerup", this.onPointerUp); window.removeEventListener("keydown", this.onKeyDown);
    this.stopEngine(); void this.audio?.close();
    this.scene.traverse((object) => {
      if (object instanceof THREE.Mesh) { object.geometry.dispose(); const mats = Array.isArray(object.material) ? object.material : [object.material]; mats.forEach((m) => m.dispose()); }
    });
    this.environmentTarget?.dispose();
    this.renderer.dispose(); this.renderer.domElement.remove();
  }
}
