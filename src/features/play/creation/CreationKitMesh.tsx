'use client';

import { useEffect, useState } from 'react';
import { TextureLoader, type Group, type Mesh, type MeshStandardMaterial } from 'three';
import type { Ref } from 'react';
import { CREATION_KIT_ROOT, type CreationKitFit, type CreationKitModel } from './creation-kit';

type Model = readonly Pick<Mesh, 'geometry' | 'material'>[];
const loaded = new Map<CreationKitModel, Model>();
const pending = new Map<CreationKitModel, Promise<Model | undefined>>();

function loadModel(id: CreationKitModel) {
  const ready = loaded.get(id);
  if (ready) return Promise.resolve(ready);
  const existing = pending.get(id);
  if (existing) return existing;
  const job = import('three/addons/loaders/GLTFLoader.js').then(async ({ GLTFLoader }) => {
    const loader = new GLTFLoader().register(parser => {
      // Embedded images are Blob URLs. Image-element decoding uses img-src;
      // ImageBitmapLoader would fetch those URLs through connect-src instead.
      parser.textureLoader = new TextureLoader();
      return { name: 'WILDZ_embedded_kit_images' };
    });
    const gltf = await loader.loadAsync(`${CREATION_KIT_ROOT}${id}.glb`);
    const meshes: Pick<Mesh, 'geometry' | 'material'>[] = [];
    gltf.scene.traverse(object => {
      const mesh = object as Mesh;
      if (mesh.isMesh) meshes.push({ geometry: mesh.geometry, material: mesh.material });
    });
    if (!meshes.length || meshes.some(({ material }) => Array.isArray(material) || !(material as MeshStandardMaterial).map)) {
      for (const { geometry, material } of meshes) {
        geometry.dispose();
        for (const surface of Array.isArray(material) ? material : [material]) {
          (surface as MeshStandardMaterial).map?.dispose();
          surface.dispose();
        }
      }
      return;
    }
    // The kit is finite. Each visited model shares one set of resources for the tab.
    loaded.set(id, meshes);
    return meshes;
  }).catch(() => undefined).finally(() => pending.delete(id));
  pending.set(id, job);
  return job;
}

export function useCreationKitModel(id: CreationKitModel | undefined) {
  const cached = id ? loaded.get(id) : undefined;
  const [result, setResult] = useState<{ id: CreationKitModel; model: Model | undefined }>();
  useEffect(() => {
    if (!id || cached) return;
    let active = true;
    const load = () => { void loadModel(id).then(model => { if (active) setResult({ id, model }); }); };
    let idle: number | undefined;
    // Mount the playable fallback first. Let the browser schedule optional decoding.
    const frame = requestAnimationFrame(() => {
      idle = window.requestIdleCallback ? window.requestIdleCallback(load, { timeout: 1200 }) : window.setTimeout(load, 0);
    });
    return () => {
      active = false;
      cancelAnimationFrame(frame);
      if (idle !== undefined) {
        if (window.cancelIdleCallback) window.cancelIdleCallback(idle);
        else window.clearTimeout(idle);
      }
    };
  }, [id, cached]);
  return { model: cached ?? (id === result?.id ? result?.model : undefined), useFallbackMaterials: !id || id === result?.id && !result?.model };
}

const ignoreRay = () => {};
export function CreationKitMesh({ fit, model, shadow = true, onRendered, groupRef }: {
  fit: CreationKitFit;
  model: Model;
  shadow?: boolean;
  groupRef?: Ref<Group>;
  onRendered?: (vertices: number) => void;
}) {
  return <group ref={groupRef} name={`creation-kit:${fit.model}`} position={fit.position} rotation={[0, fit.yaw, 0]} scale={fit.size} dispose={null}>
    {model.map(({ geometry, material }, index) => <mesh key={index} geometry={geometry} material={material}
      castShadow={shadow} receiveShadow={shadow} raycast={ignoreRay}
      onAfterRender={onRendered ? () => onRendered(geometry.index?.count ?? geometry.attributes.position.count) : undefined} />)}
  </group>;
}
