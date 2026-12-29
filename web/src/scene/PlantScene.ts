import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Engine } from '@babylonjs/core/Engines/engine';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { HDRCubeTexture } from '@babylonjs/core/Materials/Textures/hdrCubeTexture';
import { RawCubeTexture } from '@babylonjs/core/Materials/Textures/rawCubeTexture';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import { BakedLight, createToneTexture } from './bakedLight';
import { blinkLamps, lampKind, type Lamp } from './lamps';
import hallUrl from './assets/hall.hdr?url';
import platformUrl from './assets/platform.hdr?url';
import toneUrl from './assets/tone.bin?url';
import { configureDecoders } from './decoders';
import { loadPlantModel, startViewId, type PlantModel, type PlantView } from './plantModel';
import {
  AutoQuality,
  loadQuality,
  qualitySettings,
  saveQuality,
  type QualityLevel,
  type SceneQuality,
} from './quality';
import { eyeHeightM, Walker } from './walker';

export type CameraMode = 'walk' | 'orbit';

/** Material da planta com o que a qualidade gráfica liga e desliga. */
interface Surface {
  material: PBRMaterial;
  light: BakedLight;
  normalMap: BaseTexture | null;
}

/** Caixa do galpão, de parede a parede, em metros. */
const hallCenter = new Vector3(0, 4.6, 2);
const hallSize = new Vector3(20, 9.2, 14);
/** Só peças inteiras acima disto refletem o panorama do alto. */
const platformHeight = 3.3;
/** Quanto a rugosidade borra o reflexo; calibrado contra os renders do Blender (o padrão do Babylon é 0,8). */
const reflectionBlur = 0.55;
const maxPitch = (Math.PI / 180) * 85;
const mouseRadiansPerPixel = 0.0022;
/**
 * Abertura da câmera ao andar: mais fechada que o costume dos jogos, para plaquetas e mostradores ficarem maiores na tela.
 * O zoom aproxima mais umas três vezes.
 */
const normalFov = 0.86;
const zoomFov = 0.27;
const zoomSeconds = 0.09;
/** Distância até onde uma luz que pisca, à vista, justifica desenhar de novo a cena parada. */
const lampDistance = 7;
/** Depois de uma mudança de qualidade ou de tamanho, desenha sem parar por este tempo: texturas e shaders ainda chegam. */
const refreshSeconds = 1.5;
const dragRadiansPerPixel = 0.004;
const keyRadiansPerSecond = 1.7;
/** Teclas de andar e de olhar, pela posição no teclado (valem em qualquer idioma de teclado). */
const walkKeys = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'ShiftLeft',
  'ShiftRight',
  'KeyZ',
]);

/**
 * Cena 3D da planta: motor, luz, câmeras e entrada. Só desenha (D01): nada aqui calcula a planta. Quem cria chama
 * `dispose` ao sair, e tudo o que está na placa de vídeo é liberado.
 */
export class PlantScene {
  private readonly engine: Engine;
  private readonly scene: Scene;
  private readonly walkCamera: FreeCamera;
  private readonly orbitCamera: ArcRotateCamera;
  private readonly walker: Walker;
  private readonly keys = new Set<string>();
  private readonly events = new AbortController();
  private readonly resizeObserver: ResizeObserver;
  private model: PlantModel | null = null;
  private pitch = 0;
  /** Zoom pelo botão direito do mouse, enquanto apertado. */
  private zoomButton = false;
  private mode: CameraMode = 'walk';
  private dragging: number | null = null;
  private lastReport = '';
  private surfaces: Surface[] = [];
  private platformPanorama: BaseTexture | null = null;
  private chosenQuality: SceneQuality = loadQuality();
  private auto: AutoQuality | null = null;
  /** Luzes que piscam; com “reduzir movimento”, a lista fica vazia, e elas, acesas. */
  private lamps: Lamp[] = [];
  private seconds = 0;
  /** O que o último quadro mostrou: igual, ele não é desenhado de novo. */
  private shown = '';
  private refreshUntil = refreshSeconds;
  private drew = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    configureDecoders();
    // O navegador limita quantos contextos existem ao mesmo tempo: este é devolvido ao sair, e não quando a memória
    // for recolhida.
    this.engine = new Engine(canvas, true, {
      powerPreference: 'high-performance',
      loseContextOnDispose: true,
    });
    this.scene = new Scene(this.engine);
    this.scene.useRightHandedSystem = true;
    this.scene.skipPointerMovePicking = true;
    this.scene.autoClear = true;

    this.walkCamera = new FreeCamera('walk', new Vector3(0, eyeHeightM, 0), this.scene);
    this.walkCamera.inputs.clear();
    this.walkCamera.minZ = 0.05;
    this.walkCamera.maxZ = 80;
    this.walkCamera.fov = normalFov;
    this.orbitCamera = new ArcRotateCamera('orbit', 0, 1.2, 9, Vector3.Zero(), this.scene);
    this.orbitCamera.minZ = 0.05;
    this.orbitCamera.maxZ = 80;
    this.orbitCamera.lowerRadiusLimit = 1;
    this.orbitCamera.upperRadiusLimit = 12;
    this.orbitCamera.upperBetaLimit = Math.PI / 2 - 0.02;
    this.orbitCamera.wheelDeltaPercentage = 0.01;
    this.orbitCamera.pinchDeltaPercentage = 0.01;
    this.orbitCamera.panningSensibility = 0;
    this.walker = new Walker(this.scene);

    this.setUpLight();
    this.listen();
    this.resizeObserver = new ResizeObserver(() => this.engine.resize());
    this.resizeObserver.observe(canvas);
  }

  /** Vistas do modelo, sem a inicial. */
  get views(): readonly PlantView[] {
    return this.model?.views.filter((view) => view.id !== startViewId) ?? [];
  }

  /** Monta a planta e começa a desenhar. Resolve quando o primeiro quadro completo está na tela. */
  async load(data: Uint8Array): Promise<void> {
    const [model, toneData] = await Promise.all([
      loadPlantModel(this.scene, data),
      fetch(toneUrl).then((response) => response.arrayBuffer()),
    ]);
    if (this.scene.isDisposed) return;
    this.model = model;
    const tone = createToneTexture(this.scene, new Uint8Array(toneData));
    for (const mesh of this.model.visible) {
      mesh.freezeWorldMatrix();
      // A cor dos vértices é luz gravada, lida pelo BakedLight, e não a cor da peça.
      mesh.useVertexColors = false;
      mesh.hasVertexAlpha = false;
    }
    this.reflectPlatform(model.visible);
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.lamps = model.visible.flatMap((mesh) => {
        const kind = lampKind(mesh.name);
        const center = mesh.getBoundingInfo().boundingBox.centerWorld;
        return kind ? [{ kind, mesh, center }] : [];
      });
    }
    this.surfaces = this.scene.materials
      .filter((material) => material instanceof PBRMaterial)
      .map((material) => ({
        material,
        light: new BakedLight(material, tone),
        normalMap: material.bumpTexture,
      }));
    this.setQuality(this.chosenQuality);
    this.goTo(startViewId);
    this.setMode('walk');
    await this.scene.whenReadyAsync();
    if (this.scene.isDisposed) return;
    this.updateLoop();
  }

  get quality(): SceneQuality {
    return this.chosenQuality;
  }

  /** Troca a qualidade na hora e a guarda para a próxima vez. */
  setQuality(quality: SceneQuality): void {
    this.chosenQuality = quality;
    saveQuality(quality);
    this.auto = quality === 'auto' ? new AutoQuality() : null;
    this.applyQuality(quality === 'auto' ? 'high' : quality);
  }

  setMode(mode: CameraMode): void {
    if (mode === 'orbit' && this.mode !== 'orbit') this.orbitAroundView();
    this.mode = mode;
    this.refreshUntil = this.seconds + refreshSeconds;
    this.keys.clear();
    if (mode === 'orbit') {
      if (document.pointerLockElement === this.canvas) document.exitPointerLock();
      this.scene.activeCamera = this.orbitCamera;
      this.orbitCamera.attachControl(false);
    } else {
      this.orbitCamera.detachControl();
      this.scene.activeCamera = this.walkCamera;
      this.placeWalkCamera();
    }
  }

  /** Leva a pessoa (ou a câmera orbital) até um equipamento. */
  goTo(id: string): void {
    const view = this.model?.views.find((v) => v.id === id);
    if (!view) return;
    this.walker.place(view.feet, view.target);
    const eye = view.feet.y + eyeHeightM;
    const distance = Math.hypot(view.target.x - view.feet.x, view.target.z - view.feet.z);
    this.pitch = Math.atan2(view.target.y - eye, distance);
    this.placeWalkCamera();
    if (this.mode === 'orbit') {
      this.orbitCamera.setTarget(view.target.clone());
      this.orbitCamera.setPosition(new Vector3(view.feet.x, eye, view.feet.z));
    }
  }

  /** Começa a olhar com o mouse solto (pointer lock); sem permissão, arrastar também vira o olhar. */
  lockPointer(): void {
    if (this.mode !== 'walk' || document.pointerLockElement === this.canvas) return;
    // Alguns navegadores devolvem uma promessa, e outros não devolvem nada.
    const locked = this.canvas.requestPointerLock() as Promise<void> | undefined;
    locked?.catch(() => undefined);
  }

  dispose(): void {
    this.events.abort();
    this.resizeObserver.disconnect();
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.engine.stopRenderLoop();
    this.walker.dispose();
    this.scene.dispose();
    this.engine.dispose();
  }

  private setUpLight(): void {
    const { scene } = this;
    // Céu claro visto pelas janelas, já no tom da imagem.
    scene.clearColor.set(0.82, 0.87, 0.92, 1);
    // A luz da planta vem gravada no modelo; daqui saem só os reflexos. O panorama do galpão foi feito no centro dele:
    // com a caixa do prédio, cada peça reflete as janelas e as luminárias no lugar certo.
    const hall = this.loadPanorama(hallUrl);
    hall.boundingBoxPosition = hallCenter;
    hall.boundingBoxSize = hallSize;
    scene.environmentTexture = hall;
    this.platformPanorama = this.loadPanorama(platformUrl);
    scene.environmentIntensity = 1;
    // O BakedLight cuida da exposição e do tom: o Babylon entrega a cor linear.
    scene.imageProcessingConfiguration.applyByPostProcess = true;
  }

  private loadPanorama(url: string): HDRCubeTexture {
    const { scene } = this;
    const panorama: HDRCubeTexture = new HDRCubeTexture(
      url,
      scene,
      256,
      false,
      true,
      false,
      true,
      () => {
        // Só vale com a imagem já carregada: antes, o Babylon descarta o ajuste.
        panorama.lodGenerationScale = reflectionBlur;
      },
      (message) => {
        console.warn(`Panorama dos reflexos: ${message ?? 'sem resposta'}`);
        this.replacePanorama(panorama);
      },
    );
    return panorama;
  }

  /** Se um panorama não chega (falha de rede), a cena abre assim mesmo, com um reflexo cinza por igual no lugar dele. */
  private replacePanorama(failed: HDRCubeTexture): void {
    const { scene } = this;
    if (scene.isDisposed) return;
    const gray = new Uint8Array([128, 128, 128, 255]);
    const plain = new RawCubeTexture(scene, Array<Uint8Array>(6).fill(gray), 1);
    if (scene.environmentTexture === failed) scene.environmentTexture = plain;
    if (this.platformPanorama === failed) this.platformPanorama = plain;
    for (const material of scene.materials) {
      if (material instanceof PBRMaterial && material.reflectionTexture === failed) {
        material.reflectionTexture = plain;
      }
    }
    failed.dispose();
  }

  /** As peças do alto refletem o que está em volta do tubulão: ganham uma cópia do material com outro panorama. */
  private reflectPlatform(meshes: readonly AbstractMesh[]): void {
    const panorama = this.platformPanorama;
    if (!panorama) return;
    const copies = new Map<PBRMaterial, PBRMaterial>();
    for (const mesh of meshes) {
      const { material } = mesh;
      if (!(material instanceof PBRMaterial)) continue;
      if (mesh.getBoundingInfo().boundingBox.minimumWorld.y < platformHeight) continue;
      let copy = copies.get(material);
      if (!copy) {
        copy = material.clone(`${material.name}_alto`, true);
        copy.reflectionTexture = panorama;
        copies.set(material, copy);
      }
      mesh.material = copy;
    }
  }

  private applyQuality(level: QualityLevel): void {
    const settings = qualitySettings[level];
    const ratio = window.devicePixelRatio || 1;
    this.engine.setHardwareScalingLevel(
      1 / Math.min(Math.max(ratio, settings.minimumRatio), settings.pixelRatio),
    );
    for (const texture of this.scene.textures) {
      texture.anisotropicFilteringLevel = settings.anisotropy;
    }
    for (const { material, light, normalMap } of this.surfaces) {
      material.unfreeze();
      material.bumpTexture = settings.normalMaps ? normalMap : null;
      light.reliefEnabled = settings.relief;
    }
    // Nada muda nos materiais entre um quadro e outro: congelados, custam bem menos CPU.
    this.scene.executeWhenReady(() => {
      for (const { material } of this.surfaces) material.freeze();
    });
    this.canvas.dataset.quality = level;
    this.refreshUntil = this.seconds + refreshSeconds;
  }

  /** Só desenha com a aba à vista: escondida, a cena não gasta CPU nem placa de vídeo. */
  private updateLoop(): void {
    this.engine.stopRenderLoop();
    this.keys.clear();
    this.refreshUntil = this.seconds + refreshSeconds;
    if (document.visibilityState === 'visible' && this.model) {
      this.engine.runRenderLoop(() => this.frame());
    }
  }

  private frame(): void {
    const seconds = this.engine.getDeltaTime() / 1000;
    const wanted = this.zoomButton || this.keys.has('KeyZ') ? zoomFov : normalFov;
    this.walkCamera.fov += (wanted - this.walkCamera.fov) * (1 - Math.exp(-seconds / zoomSeconds));
    if (this.mode === 'walk') {
      const down = (code: string) => (this.keys.has(code) ? 1 : 0);
      this.walker.yaw += (down('ArrowRight') - down('ArrowLeft')) * keyRadiansPerSecond * seconds;
      this.look(0, (down('ArrowUp') - down('ArrowDown')) * keyRadiansPerSecond * 0.6 * seconds);
      this.walker.advance(seconds, {
        forward: down('KeyW') - down('KeyS'),
        right: down('KeyD') - down('KeyA'),
        run: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
      });
      this.placeWalkCamera();
    }
    this.seconds += seconds;
    // O tempo deste quadro é o que o anterior levou: só conta se ele foi desenhado.
    const lower = this.drew ? this.auto?.frame(seconds) : null;
    blinkLamps(this.lamps, this.seconds);
    this.drew = this.changed();
    if (this.drew) this.scene.render();
    this.report();
    if (lower) this.applyQuality(lower);
  }

  /**
   * Se o quadro sairia diferente do último. Com a pessoa parada e nada mudando, a cena não é desenhada: a placa descansa,
   * e a página responde na hora mesmo num computador lento.
   */
  private changed(): boolean {
    const { engine, walkCamera: camera } = this;
    const { x, y, z } = camera.position;
    const lamps = this.lamps
      .filter(
        ({ mesh, center }) =>
          Vector3.Distance(center, camera.position) < lampDistance && camera.isInFrustum(mesh),
      )
      .map(({ mesh }) => mesh.isVisible)
      .join();
    const size = `${engine.getRenderWidth()} ${engine.getRenderHeight()}`;
    const view = [x, y, z, this.walker.yaw, this.pitch, camera.fov].map((v) => v.toFixed(4));
    const now = `${size} ${view.join(' ')} ${lamps}`;
    const same = now === this.shown;
    if (!this.shown.startsWith(`${size} `)) this.refreshUntil = this.seconds + refreshSeconds;
    this.shown = now;
    // Girando em volta, quem move a câmera é o próprio Babylon, ao desenhar.
    return this.mode === 'orbit' || this.seconds < this.refreshUntil || !same;
  }

  /** Gancho de depuração dos testes: onde a pessoa está, em metros, nos atributos do canvas. */
  private report(): void {
    const { x, y, z } = this.mode === 'walk' ? this.walker.feet : this.orbitCamera.globalPosition;
    const text = [x, y, z].map((v) => v.toFixed(2)).join(' ');
    if (text !== this.lastReport) {
      this.lastReport = text;
      this.canvas.dataset.position = text;
    }
    this.canvas.dataset.zoom = (normalFov / this.walkCamera.fov).toFixed(1);
  }

  /** Com zoom, o olhar gira mais devagar, na mesma proporção. */
  private look(yaw: number, pitch: number): void {
    const scale = this.walkCamera.fov / normalFov;
    this.walker.yaw += yaw * scale;
    this.pitch = Math.max(-maxPitch, Math.min(maxPitch, this.pitch + pitch * scale));
  }

  private placeWalkCamera(): void {
    const { feet, yaw } = this.walker;
    this.walkCamera.position.set(feet.x, feet.y + eyeHeightM, feet.z);
    const flat = Math.cos(this.pitch);
    this.walkCamera.setTarget(
      new Vector3(
        feet.x + Math.sin(yaw) * flat,
        feet.y + eyeHeightM + Math.sin(this.pitch),
        feet.z - Math.cos(yaw) * flat,
      ),
    );
  }

  /** A órbita gira em volta do que estava à frente, a 3 m. */
  private orbitAroundView(): void {
    const { position } = this.walkCamera;
    const direction = this.walkCamera.getForwardRay(1).direction;
    this.orbitCamera.setTarget(position.add(direction.scale(3)));
    this.orbitCamera.setPosition(position.clone());
  }

  private listen(): void {
    const { signal } = this.events;
    const { canvas } = this;
    document.addEventListener('visibilitychange', () => this.updateLoop(), { signal });
    canvas.addEventListener('blur', () => this.keys.clear(), { signal });
    canvas.addEventListener(
      'keydown',
      (event) => {
        if (event.ctrlKey || event.altKey || event.metaKey) return;
        if (event.code === 'Space') {
          // Com a cena em uso, o espaço não rola a página.
          event.preventDefault();
          if (this.mode === 'walk' && !event.repeat) this.walker.jump();
          return;
        }
        if (event.code === 'KeyM' && !event.repeat) {
          // Solta o mouse sem sair da tela cheia (o Esc do navegador faz os dois), e o prende de novo.
          event.preventDefault();
          if (document.pointerLockElement === canvas) document.exitPointerLock();
          else this.lockPointer();
          return;
        }
        if (this.mode !== 'walk' || !walkKeys.has(event.code)) return;
        event.preventDefault();
        this.keys.add(event.code);
      },
      { signal },
    );
    // Girando em volta, ou com o mouse preso, a roda é da cena; andando com o mouse solto, ela rola a página.
    canvas.addEventListener(
      'wheel',
      (event) => {
        if (this.mode === 'orbit' || document.pointerLockElement === canvas) event.preventDefault();
      },
      { signal, passive: false },
    );
    canvas.addEventListener('keyup', (event) => this.keys.delete(event.code), { signal });
    canvas.addEventListener(
      'pointerdown',
      (event) => {
        if (this.mode !== 'walk') return;
        if (event.button === 2) {
          this.zoomButton = true;
          return;
        }
        this.dragging = event.pointerId;
        if (event.pointerType === 'mouse') this.lockPointer();
        else canvas.setPointerCapture(event.pointerId);
      },
      { signal },
    );
    const release = () => {
      this.dragging = null;
      this.zoomButton = false;
    };
    canvas.addEventListener('contextmenu', (event) => event.preventDefault(), { signal });
    canvas.addEventListener('pointerup', release, { signal });
    canvas.addEventListener('pointercancel', release, { signal });
    canvas.addEventListener(
      'pointermove',
      (event) => {
        if (this.mode !== 'walk') return;
        const locked = document.pointerLockElement === canvas;
        if (!locked && this.dragging !== event.pointerId) return;
        // Solto, o olhar segue o mouse; arrastando, puxa-se a cena.
        const scale = locked ? mouseRadiansPerPixel : -dragRadiansPerPixel;
        this.look(event.movementX * scale, -event.movementY * scale);
      },
      { signal },
    );
  }
}
