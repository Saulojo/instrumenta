import type { Scene } from '@babylonjs/core/scene';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { ImportMeshAsync } from '@babylonjs/core/Loading/sceneLoader';
import '@babylonjs/loaders/glTF/2.0/glTFLoader';
import '@babylonjs/loaders/glTF/2.0/Extensions/EXT_meshopt_compression';
import '@babylonjs/loaders/glTF/2.0/Extensions/KHR_materials_emissive_strength';
import '@babylonjs/loaders/glTF/2.0/Extensions/KHR_mesh_quantization';
import '@babylonjs/loaders/glTF/2.0/Extensions/KHR_texture_basisu';

/** Prefixos de nome no .glb (convenção em tools/models/README.md). */
const colliderPrefix = 'COL_';
const viewPrefix = 'VISTA_';
const targetPrefix = 'ALVO_';

/** Lugar de onde se vê bem um equipamento. */
export interface PlantView {
  /** Tag do equipamento (ex.: `FV-101`), ou `inicio`. */
  id: string;
  /** Onde ficam os pés de quem olha. */
  feet: Vector3;
  /** Para onde olhar. */
  target: Vector3;
}

export interface PlantModel {
  /** Vistas, na ordem do arquivo. */
  views: readonly PlantView[];
  /** Malhas que se veem. */
  visible: readonly AbstractMesh[];
}

export const startViewId = 'inicio';

/**
 * Põe o modelo da planta na cena. As malhas `COL_…` só param quem anda, sem aparecer; as visíveis não entram na
 * colisão, que fica barata mesmo com equipamentos detalhados. Com `geometryOnly` (testes sem placa de vídeo), os
 * materiais e as texturas não são carregados.
 */
export async function loadPlantModel(
  scene: Scene,
  data: Uint8Array,
  { geometryOnly = false } = {},
): Promise<PlantModel> {
  // Mesmos eixos do glTF: X para a direita, Y para cima e Z para quem olha.
  scene.useRightHandedSystem = true;
  scene.collisionsEnabled = true;
  const loaded = await ImportMeshAsync(data, scene, {
    pluginExtension: '.glb',
    pluginOptions: { gltf: { skipMaterials: geometryOnly } },
  });

  const visible: AbstractMesh[] = [];
  for (const mesh of loaded.meshes) {
    mesh.isPickable = false;
    mesh.computeWorldMatrix(true);
    // Uma malha com vários materiais vira um nó com o nome da peça e um filho por material.
    const named = mesh.name.startsWith(colliderPrefix) ? mesh : mesh.parent;
    if (named?.name.startsWith(colliderPrefix)) {
      mesh.checkCollisions = true;
      mesh.isVisible = false;
      mesh.isPickable = true;
    } else if (mesh.getTotalVertices() > 0) {
      visible.push(mesh);
    }
  }

  const targets = new Map(
    loaded.transformNodes
      .filter((node) => node.name.startsWith(targetPrefix))
      .map((node) => [node.name.slice(targetPrefix.length), node.getAbsolutePosition().clone()]),
  );
  const views = loaded.transformNodes.flatMap((node) => {
    if (!node.name.startsWith(viewPrefix)) return [];
    const id = node.name.slice(viewPrefix.length);
    const target = targets.get(id);
    return target ? [{ id, feet: node.getAbsolutePosition().clone(), target }] : [];
  });
  return { views, visible };
}
