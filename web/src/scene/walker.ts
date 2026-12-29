import type { Scene } from '@babylonjs/core/scene';
import { Ray } from '@babylonjs/core/Culling/ray';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import '@babylonjs/core/Collisions/collisionCoordinator';

/** Para onde a pessoa quer ir: frente e lado de −1 a 1. */
export interface WalkInput {
  forward: number;
  right: number;
  run: boolean;
}

export const eyeHeightM = 1.68;
const bodyHeightM = 1.78;
const bodyRadiusM = 0.28;
/** Degrau que se sobe sem parar; o corpo só bate no que passa disso. */
const stepHeightM = 0.4;
const walkSpeed = 2.2;
const runSpeed = 4.6;
/** Tempo para chegar à velocidade pedida, e para parar. */
const accelerationSeconds = 0.09;
const gravity = 9.81;
/** Velocidade de saída do pulo: sobe uns 40 cm, como uma pessoa. */
const jumpSpeed = 2.8;
/** Passo fixo do movimento: o resultado não depende dos quadros por segundo, e nenhum passo atravessa uma parede. */
const stepSeconds = 1 / 120;
const maxCatchUpSeconds = 0.25;

/**
 * Pessoa andando na planta: colide com as malhas `COL_…`, sobe degraus e rampas e cai com a gravidade. Não desenha
 * nada nem lê o teclado; a câmera segue `feet`.
 */
export class Walker {
  /** Ponto do chão em que a pessoa está. */
  readonly feet = new Vector3();
  /** Direção do olhar na horizontal, em radianos: 0 olha para −Z, e cresce virando à direita. */
  yaw = 0;

  private readonly body: Mesh;
  private readonly velocity = new Vector3();
  private readonly lastGround = new Vector3();
  /** Velocidade de queda; negativa enquanto sobe no pulo. */
  private fallSpeed = 0;
  private pending = 0;

  constructor(private readonly scene: Scene) {
    const halfHeight = (bodyHeightM - stepHeightM) / 2;
    this.body = new Mesh('walker', scene);
    this.body.isVisible = false;
    this.body.isPickable = false;
    this.body.ellipsoid = new Vector3(bodyRadiusM, halfHeight, bodyRadiusM);
  }

  /** Põe a pessoa num ponto do chão, parada, olhando para `target`. */
  place(feet: Vector3, target: Vector3): void {
    this.feet.copyFrom(feet);
    this.lastGround.copyFrom(feet);
    this.velocity.setAll(0);
    this.fallSpeed = 0;
    this.pending = 0;
    this.yaw = Math.atan2(target.x - feet.x, -(target.z - feet.z));
  }

  get moving(): boolean {
    return this.velocity.lengthSquared() > 1e-4 || this.fallSpeed !== 0;
  }

  /** Pula, se estiver no chão. */
  jump(): void {
    if (this.fallSpeed === 0) this.fallSpeed = -jumpSpeed;
  }

  /** Avança `seconds` de movimento. */
  advance(seconds: number, input: WalkInput): void {
    this.pending = Math.min(this.pending + seconds, maxCatchUpSeconds);
    while (this.pending >= stepSeconds) {
      this.pending -= stepSeconds;
      this.step(input);
    }
  }

  dispose(): void {
    this.body.dispose();
  }

  private step(input: WalkInput): void {
    const length = Math.hypot(input.forward, input.right);
    const speed = length > 0 ? (input.run ? runSpeed : walkSpeed) / Math.max(1, length) : 0;
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    const blend = 1 - Math.exp(-stepSeconds / accelerationSeconds);
    const wantedX = (input.forward * sin + input.right * cos) * speed;
    const wantedZ = (-input.forward * cos + input.right * sin) * speed;
    this.velocity.x += (wantedX - this.velocity.x) * blend;
    this.velocity.z += (wantedZ - this.velocity.z) * blend;
    if (length === 0 && this.velocity.lengthSquared() < 1e-4) this.velocity.setAll(0);

    if (this.velocity.lengthSquared() > 0) {
      const bodyY = this.feet.y + (bodyHeightM + stepHeightM) / 2;
      this.body.position.set(this.feet.x, bodyY, this.feet.z);
      // Há vários passos por quadro, e o Babylon só relê a posição uma vez por quadro: sem isto, a colisão partiria
      // de um lugar antigo, e se atravessaria a parede.
      this.body.computeWorldMatrix(true);
      this.body.moveWithCollisions(this.velocity.scale(stepSeconds));
      this.feet.x = this.body.position.x;
      this.feet.z = this.body.position.z;
    }
    this.followGround();
  }

  private followGround(): void {
    const ground = this.groundBelow();
    if (ground !== null && ground >= this.feet.y - stepHeightM && this.fallSpeed === 0) {
      // Degrau ou rampa: acompanha o chão, sem salto na câmera.
      this.feet.y += (ground - this.feet.y) * (1 - Math.exp(-stepSeconds / 0.03));
      this.lastGround.copyFrom(this.feet);
      return;
    }
    this.fallSpeed += gravity * stepSeconds;
    this.feet.y -= this.fallSpeed * stepSeconds;
    if (ground !== null && this.feet.y <= ground) {
      this.feet.y = ground;
      // Subindo numa rampa, o pulo continua.
      this.fallSpeed = Math.min(this.fallSpeed, 0);
    } else if (this.feet.y < this.lastGround.y - 20) {
      // Rede de segurança: um buraco no modelo não deixa ninguém caindo para sempre.
      this.feet.copyFrom(this.lastGround);
      this.fallSpeed = 0;
    }
  }

  /** Altura do chão sob a pessoa, a partir da altura do degrau; nula se não há chão. */
  private groundBelow(): number | null {
    const from = new Vector3(this.feet.x, this.feet.y + stepHeightM, this.feet.z);
    const hit = this.scene.pickWithRay(new Ray(from, Vector3.Down(), 50), (m) => m.checkCollisions);
    return hit?.pickedPoint ? hit.pickedPoint.y : null;
  }
}
