import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Engine } from '@babylonjs/core/Engines/engine';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
import { HDRCubeTexture } from '@babylonjs/core/Materials/Textures/hdrCubeTexture';
import { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import environmentUrl from './assets/boiler-house.hdr?url';
import { configureDecoders } from './decoders';
import { loadPlantModel, startViewId, type PlantModel, type PlantView } from './plantModel';
import { eyeHeightM, Walker } from './walker';

export type CameraMode = 'walk' | 'orbit';

/** O prédio não faz sombra: a luz principal entra como se ele não estivesse lá. */
const shadowless = /^PREDIO_/;
const maxPitch = (Math.PI / 180) * 85;
const mouseRadiansPerPixel = 0.0022;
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
  private mode: CameraMode = 'walk';
  private dragging: number | null = null;
  private lastReport = '';

  constructor(private readonly canvas: HTMLCanvasElement) {
    configureDecoders();
    // O navegador limita quantos contextos existem ao mesmo tempo: este é devolvido ao sair, e não quando a memória
    // for recolhida.
    this.engine = new Engine(canvas, true, {
      powerPreference: 'high-performance',
      loseContextOnDispose: true,
    });
    // Telas de alta densidade: até 1,5 ponto por pixel, que já parece nítido e custa metade de 2.
    this.engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, 1.5));
    this.scene = new Scene(this.engine);
    this.scene.useRightHandedSystem = true;
    this.scene.skipPointerMovePicking = true;
    this.scene.autoClear = true;

    this.walkCamera = new FreeCamera('walk', new Vector3(0, eyeHeightM, 0), this.scene);
    this.walkCamera.inputs.clear();
    this.walkCamera.minZ = 0.05;
    this.walkCamera.maxZ = 80;
    this.walkCamera.fov = 1.05;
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
    this.model = await loadPlantModel(this.scene, data);
    if (this.scene.isDisposed) return;
    this.setUpShadows(this.model);
    for (const mesh of this.model.visible) mesh.freezeWorldMatrix();
    this.goTo(startViewId);
    this.setMode('walk');
    await this.scene.whenReadyAsync();
    if (this.scene.isDisposed) return;
    this.updateLoop();
  }

  setMode(mode: CameraMode): void {
    if (mode === 'orbit' && this.mode !== 'orbit') this.orbitAroundView();
    this.mode = mode;
    this.keys.clear();
    if (mode === 'orbit') {
      if (document.pointerLockElement === this.canvas) document.exitPointerLock();
      this.scene.activeCamera = this.orbitCamera;
      this.orbitCamera.attachControl(true);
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
    scene.clearColor.set(0.55, 0.62, 0.68, 1);
    // Sem a luz ambiente (falha de rede), a cena abre assim mesmo, só com as luzes diretas.
    const environment: HDRCubeTexture = new HDRCubeTexture(
      environmentUrl,
      scene,
      128,
      false,
      true,
      false,
      true,
      null,
      (message) => {
        console.warn(message);
        scene.environmentTexture = null;
        environment.dispose();
      },
    );
    scene.environmentTexture = environment;
    scene.environmentIntensity = 0.9;
    scene.imageProcessingConfiguration.toneMappingEnabled = true;
    scene.imageProcessingConfiguration.toneMappingType =
      ImageProcessingConfiguration.TONEMAPPING_ACES;
    scene.imageProcessingConfiguration.exposure = 1.1;
    const sky = new HemisphericLight('sky', Vector3.Up(), scene);
    sky.intensity = 0.25;
    sky.groundColor = new Color3(0.35, 0.34, 0.32);
  }

  /** Sombra da luz principal. Nada do que faz sombra anda pela planta: um mapa desenhado uma vez basta. */
  private setUpShadows(model: PlantModel): void {
    const sun = new DirectionalLight('sun', new Vector3(0.45, -1, -0.55).normalize(), this.scene);
    sun.position = new Vector3(-6, 14, 9);
    sun.intensity = 2.2;
    const shadows = new ShadowGenerator(2048, sun);
    shadows.usePercentageCloserFiltering = true;
    shadows.bias = 0.0015;
    shadows.normalBias = 0.015;
    for (const mesh of model.visible) {
      const name = mesh.name.startsWith('PREDIO_') ? mesh.name : (mesh.parent?.name ?? mesh.name);
      if (!shadowless.test(name)) shadows.addShadowCaster(mesh, false);
      mesh.receiveShadows = true;
    }
    const map = shadows.getShadowMap();
    if (map) map.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
  }

  /** Só desenha com a aba à vista: escondida, a cena não gasta CPU nem placa de vídeo. */
  private updateLoop(): void {
    this.engine.stopRenderLoop();
    this.keys.clear();
    if (document.visibilityState === 'visible' && this.model) {
      this.engine.runRenderLoop(() => this.frame());
    }
  }

  private frame(): void {
    const seconds = this.engine.getDeltaTime() / 1000;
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
    this.scene.render();
    this.report();
  }

  /** Gancho de depuração dos testes: onde a pessoa está, em metros, nos atributos do canvas. */
  private report(): void {
    const { x, y, z } = this.mode === 'walk' ? this.walker.feet : this.orbitCamera.globalPosition;
    const text = [x, y, z].map((v) => v.toFixed(2)).join(' ');
    if (text !== this.lastReport) {
      this.lastReport = text;
      this.canvas.dataset.position = text;
    }
  }

  private look(yaw: number, pitch: number): void {
    this.walker.yaw += yaw;
    this.pitch = Math.max(-maxPitch, Math.min(maxPitch, this.pitch + pitch));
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
        if (this.mode !== 'walk' || !walkKeys.has(event.code)) return;
        if (event.ctrlKey || event.altKey || event.metaKey) return;
        event.preventDefault();
        this.keys.add(event.code);
      },
      { signal },
    );
    canvas.addEventListener('keyup', (event) => this.keys.delete(event.code), { signal });
    canvas.addEventListener(
      'pointerdown',
      (event) => {
        if (this.mode !== 'walk') return;
        this.dragging = event.pointerId;
        if (event.pointerType === 'mouse') this.lockPointer();
        else canvas.setPointerCapture(event.pointerId);
      },
      { signal },
    );
    const release = () => {
      this.dragging = null;
    };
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
