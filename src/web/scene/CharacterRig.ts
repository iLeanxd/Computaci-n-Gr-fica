import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export interface ProceduralCharacterHandle {
  group: THREE.Group;
  updateAnimation: (dt: number, speed: number) => void;
  dispose: () => void;
}

export interface PlayerCharacterHandle {
  group: THREE.Group;
  setMoving: (moving: boolean, dt: number) => void;
  isFromGlb: () => boolean;
  dispose: () => void;
}

/**
 * Builds a composite multi-part procedural character (grounded bottom-center at y=0)
 * with articulated arms and legs for smooth walking/running stride animation.
 */
export function createProceduralCharacter(
  bodyColorHex: number,
  hairColorHex = 0x2a211d
): ProceduralCharacterHandle {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  const matBody = track(
    new THREE.MeshStandardMaterial({ color: bodyColorHex, roughness: 0.68, metalness: 0.05 })
  );
  const matPants = track(
    new THREE.MeshStandardMaterial({ color: 0x263142, roughness: 0.8, metalness: 0.02 })
  );
  const matSkin = track(
    new THREE.MeshStandardMaterial({ color: 0xe6bf9f, roughness: 0.58, metalness: 0.0 })
  );
  const matHair = track(
    new THREE.MeshStandardMaterial({ color: hairColorHex, roughness: 0.72, metalness: 0.05 })
  );
  const matShoes = track(
    new THREE.MeshStandardMaterial({ color: 0x1a1c22, roughness: 0.4, metalness: 0.2 })
  );

  // Legs (pivoted at hip y = 0.72)
  const legGeo = track(new THREE.CapsuleGeometry(0.065, 0.5, 4, 8));
  const shoeGeo = track(new THREE.BoxGeometry(0.11, 0.08, 0.2));

  const leftLegPivot = new THREE.Group();
  leftLegPivot.position.set(-0.1, 0.72, 0);
  const leftLeg = new THREE.Mesh(legGeo, matPants);
  leftLeg.position.y = -0.32;
  leftLeg.castShadow = true;
  const leftShoe = new THREE.Mesh(shoeGeo, matShoes);
  leftShoe.position.set(0, -0.68, 0.04);
  leftShoe.castShadow = true;
  leftLegPivot.add(leftLeg, leftShoe);

  const rightLegPivot = new THREE.Group();
  rightLegPivot.position.set(0.1, 0.72, 0);
  const rightLeg = new THREE.Mesh(legGeo, matPants);
  rightLeg.position.y = -0.32;
  rightLeg.castShadow = true;
  const rightShoe = new THREE.Mesh(shoeGeo, matShoes);
  rightShoe.position.set(0, -0.68, 0.04);
  rightShoe.castShadow = true;
  rightLegPivot.add(rightLeg, rightShoe);

  // Torso (hips to shoulders)
  const torsoGeo = track(new THREE.CylinderGeometry(0.19, 0.16, 0.56, 12));
  const torso = new THREE.Mesh(torsoGeo, matBody);
  torso.position.y = 1.0;
  torso.castShadow = true;

  // Collar / backpack accent
  const collarGeo = track(new THREE.CylinderGeometry(0.08, 0.09, 0.1, 10));
  const collar = new THREE.Mesh(collarGeo, matSkin);
  collar.position.y = 1.31;

  // Arms (pivoted at shoulder y = 1.24)
  const armGeo = track(new THREE.CapsuleGeometry(0.05, 0.42, 4, 8));
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.24, 1.24, 0);
  const leftArm = new THREE.Mesh(armGeo, matBody);
  leftArm.position.y = -0.22;
  leftArm.castShadow = true;
  leftArmPivot.add(leftArm);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.24, 1.24, 0);
  const rightArm = new THREE.Mesh(armGeo, matBody);
  rightArm.position.y = -0.22;
  rightArm.castShadow = true;
  rightArmPivot.add(rightArm);

  // Head & hair cap
  const headGroup = new THREE.Group();
  headGroup.position.y = 1.48;
  const headGeo = track(new THREE.SphereGeometry(0.155, 16, 12));
  const head = new THREE.Mesh(headGeo, matSkin);
  head.castShadow = true;
  const hairGeo = track(new THREE.SphereGeometry(0.162, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55));
  const hair = new THREE.Mesh(hairGeo, matHair);
  hair.rotation.x = -0.22;
  hair.position.y = 0.02;
  headGroup.add(head, hair);

  group.add(leftLegPivot, rightLegPivot, torso, collar, leftArmPivot, rightArmPivot, headGroup);

  let phase = 0;
  const updateAnimation = (dt: number, speed: number) => {
    if (speed > 0.05) {
      const freq = speed > 2.0 ? 11.5 : 7.0;
      const amp = speed > 2.0 ? 0.62 : 0.4;
      phase += dt * freq;
      const swing = Math.sin(phase) * amp;
      leftLegPivot.rotation.x = swing;
      rightLegPivot.rotation.x = -swing;
      leftArmPivot.rotation.x = -swing * 0.85;
      rightArmPivot.rotation.x = swing * 0.85;
      torso.position.y = 1.0 + Math.abs(Math.cos(phase)) * 0.025;
      headGroup.position.y = 1.48 + Math.abs(Math.cos(phase)) * 0.025;
    } else {
      leftLegPivot.rotation.x = THREE.MathUtils.damp(leftLegPivot.rotation.x, 0, 10, dt);
      rightLegPivot.rotation.x = THREE.MathUtils.damp(rightLegPivot.rotation.x, 0, 10, dt);
      leftArmPivot.rotation.x = THREE.MathUtils.damp(leftArmPivot.rotation.x, 0, 10, dt);
      rightArmPivot.rotation.x = THREE.MathUtils.damp(rightArmPivot.rotation.x, 0, 10, dt);
      torso.position.y = 1.0;
      headGroup.position.y = 1.48;
    }
  };

  return {
    group,
    updateAnimation,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

/**
 * Loads /Objetos/movibles/chica.glb with AnimationMixer and auto-scale,
 * falling back cleanly to a composite procedural character if unavailable.
 */
export function createPlayerCharacter(): PlayerCharacterHandle {
  const group = new THREE.Group();
  const fallback = createProceduralCharacter(0xd9738c, 0x3b2418);
  group.add(fallback.group);

  let glbModel: THREE.Object3D | null = null;
  let mixer: THREE.AnimationMixer | null = null;
  let action: THREE.AnimationAction | null = null;
  let loadedFromGlb = false;
  let disposed = false;

  const loader = new GLTFLoader();
  loader.load(
    '/Objetos/movibles/chica.glb',
    (gltf) => {
      if (disposed) return;
      const model = gltf.scene;
      model.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
        }
      });

      const box = new THREE.Box3().setFromObject(model);
      const size = new THREE.Vector3();
      box.getSize(size);
      const alto = size.y;
      const escala = alto > 1e-4 && alto < 0.5 ? 1.65 / alto : 1.0;
      model.scale.setScalar(escala);

      // Ground feet cleanly at y = 0
      const scaledBox = new THREE.Box3().setFromObject(model);
      model.position.y -= scaledBox.min.y;

      group.remove(fallback.group);
      fallback.dispose();
      group.add(model);
      glbModel = model;
      loadedFromGlb = true;

      if (gltf.animations.length > 0) {
        mixer = new THREE.AnimationMixer(model);
        action = mixer.clipAction(gltf.animations[0]);
        action.play();
        action.paused = true;
      }
    },
    undefined,
    () => {
      // Fallback already mounted in group
    }
  );

  return {
    group,
    isFromGlb: () => loadedFromGlb,
    setMoving: (moving: boolean, dt: number) => {
      if (loadedFromGlb && mixer && action) {
        if (moving) {
          action.paused = false;
          mixer.update(dt);
        } else {
          action.paused = true;
          action.time = 0;
          mixer.update(0);
        }
      } else if (!loadedFromGlb) {
        fallback.updateAnimation(dt, moving ? 1.6 : 0);
      }
    },
    dispose: () => {
      disposed = true;
      fallback.dispose();
      if (glbModel) {
        glbModel.traverse((child) => {
          const m = child as THREE.Mesh;
          if (m.isMesh) {
            m.geometry?.dispose();
            if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
            else m.material?.dispose();
          }
        });
      }
    },
  };
}
