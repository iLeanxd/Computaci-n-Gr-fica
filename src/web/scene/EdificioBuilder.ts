import * as THREE from 'three';
import type { Abertura, PlanoEdificio } from '../sim/PlanoEdificio';
import type { CajaAABB } from '../sim/Colisiones';
import {
  createAulaTileTexture,
  createChalkboardTexture,
  createExteriorGroundTexture,
  createSafeZoneGroundTexture,
  createSignTexture,
  createTerrazzoTexture,
  createWallTexture,
  createWoodTexture,
} from './ProceduralTextures';

export interface EdificioSceneAssets {
  root: THREE.Group;
  techoGroup: THREE.Group;
  colisiones: CajaAABB[];
  dispose: () => void;
}

interface BoxInstance {
  min: [number, number, number];
  max: [number, number, number];
}

export function buildEdificioScene(
  plano: PlanoEdificio,
  maxAnisotropy: number
): EdificioSceneAssets {
  const root = new THREE.Group();
  const techoGroup = new THREE.Group();
  root.add(techoGroup);

  const colisiones: CajaAABB[] = [];
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  // Procedural textures
  const texPasillo = track(createTerrazzoTexture(maxAnisotropy));
  const texAula = track(createAulaTileTexture(maxAnisotropy));
  const texExterior = track(createExteriorGroundTexture(maxAnisotropy));
  const texAlta = track(createWallTexture('#ebe3c7', '#d8cea8', maxAnisotropy));
  const texBaja = track(createWallTexture('#c2b894', '#a89d76', maxAnisotropy));
  const texFachada = track(createWallTexture('#f2bf26', '#d49f12', maxAnisotropy));
  const texMaderaPuerta = track(createWoodTexture('#8c471f', '#5c2a0e', maxAnisotropy));
  const texMaderaPupitre = track(createWoodTexture('#d9ccb0', '#b5a27e', maxAnisotropy));
  const texMaderaBanca = track(createWoodTexture('#8c4d1f', '#5e3010', maxAnisotropy));
  const texPizarra = track(createChalkboardTexture(maxAnisotropy));
  const texZonaSegura = track(createSafeZoneGroundTexture(maxAnisotropy));

  // PBR materials (with varied roughness & metalness)
  const matPisoPasillo = track(
    new THREE.MeshStandardMaterial({ map: texPasillo, roughness: 0.55, metalness: 0.05 })
  );
  const matPisoAula = track(
    new THREE.MeshStandardMaterial({ map: texAula, roughness: 0.65, metalness: 0.04 })
  );
  const matPisoExterior = track(
    new THREE.MeshStandardMaterial({ map: texExterior, roughness: 0.92, metalness: 0.0 })
  );
  const matTecho = track(
    new THREE.MeshStandardMaterial({ color: 0xb3b3b3, roughness: 0.88, metalness: 0.05 })
  );
  const matAlta = track(
    new THREE.MeshStandardMaterial({ map: texAlta, roughness: 0.82, metalness: 0.0 })
  );
  const matBaja = track(
    new THREE.MeshStandardMaterial({ map: texBaja, roughness: 0.72, metalness: 0.02 })
  );
  const matFachada = track(
    new THREE.MeshStandardMaterial({ map: texFachada, roughness: 0.78, metalness: 0.02 })
  );
  const matPuerta = track(
    new THREE.MeshStandardMaterial({ map: texMaderaPuerta, roughness: 0.58, metalness: 0.04 })
  );
  const matMarco = track(
    new THREE.MeshStandardMaterial({ color: 0xb2b7bf, roughness: 0.28, metalness: 0.82 })
  );
  const matVidrio = track(
    new THREE.MeshStandardMaterial({
      color: 0x99bfd9,
      roughness: 0.1,
      metalness: 0.1,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const matPizarra = track(
    new THREE.MeshStandardMaterial({ map: texPizarra, roughness: 0.65, metalness: 0.02 })
  );
  const matArmario = track(
    new THREE.MeshStandardMaterial({ color: 0x99734d, roughness: 0.62, metalness: 0.05 })
  );
  const matTacho = track(
    new THREE.MeshStandardMaterial({ color: 0x404c59, roughness: 0.42, metalness: 0.55 })
  );
  const matBanca = track(
    new THREE.MeshStandardMaterial({ map: texMaderaBanca, roughness: 0.55, metalness: 0.04 })
  );
  const matPupMad = track(
    new THREE.MeshStandardMaterial({ map: texMaderaPupitre, roughness: 0.58, metalness: 0.03 })
  );
  const matPupMet = track(
    new THREE.MeshStandardMaterial({ color: 0x404045, roughness: 0.35, metalness: 0.75 })
  );

  // Helper to build a scaled box mesh (or push to instanced list)
  const addBoxMesh = (
    parent: THREE.Object3D,
    mat: THREE.Material,
    mn: [number, number, number],
    mx: [number, number, number],
    escalaUV = 1,
    castShadow = false,
    receiveShadow = true
  ) => {
    const sx = mx[0] - mn[0];
    const sy = mx[1] - mn[1];
    const sz = mx[2] - mn[2];
    if (sx < 1e-4 || sy < 1e-4 || sz < 1e-4) return;
    const geo = track(new THREE.BoxGeometry(sx, sy, sz));
    // Scale UVs by real-world meters so tiled textures don't stretch
    const uvAttr = geo.attributes.uv;
    const normAttr = geo.attributes.normal;
    for (let i = 0; i < uvAttr.count; i++) {
      const nx = Math.abs(normAttr.getX(i));
      const ny = Math.abs(normAttr.getY(i));
      const u = uvAttr.getX(i);
      const v = uvAttr.getY(i);
      if (nx > 0.5) {
        uvAttr.setXY(i, (u * sz) / escalaUV, (v * sy) / escalaUV);
      } else if (ny > 0.5) {
        uvAttr.setXY(i, (u * sx) / escalaUV, (v * sz) / escalaUV);
      } else {
        uvAttr.setXY(i, (u * sx) / escalaUV, (v * sy) / escalaUV);
      }
    }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set((mn[0] + mx[0]) * 0.5, (mn[1] + mx[1]) * 0.5, (mn[2] + mx[2]) * 0.5);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    parent.add(mesh);
  };

  // Batches for instancing repeated furniture & frames
  const instPupMad: BoxInstance[] = [];
  const instPupMet: BoxInstance[] = [];
  const instBanca: BoxInstance[] = [];
  const instArmario: BoxInstance[] = [];
  const instMarco: BoxInstance[] = [];
  const instVidrio: BoxInstance[] = [];
  const instPuerta: BoxInstance[] = [];
  const instTacho: Array<{ x: number; z: number }> = [];

  const flushInstancedBoxes = (
    items: BoxInstance[],
    mat: THREE.Material,
    castShadow: boolean,
    receiveShadow: boolean,
    renderOrder = 0
  ) => {
    if (items.length === 0) return;
    const geo = track(new THREE.BoxGeometry(1, 1, 1));
    const mesh = new THREE.InstancedMesh(geo, mat, items.length);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    mesh.renderOrder = renderOrder;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < items.length; i++) {
      const { min, max } = items[i];
      dummy.position.set(
        (min[0] + max[0]) * 0.5,
        (min[1] + max[1]) * 0.5,
        (min[2] + max[2]) * 0.5
      );
      dummy.scale.set(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    root.add(mesh);
  };

  // Walls (with split dado height and exterior facade face)
  const muroCaja = (
    mn: [number, number, number],
    mx: [number, number, number],
    caraExt = -1
  ) => {
    if (mx[0] - mn[0] < 1e-4 || mx[1] - mn[1] < 1e-4 || mx[2] - mn[2] < 1e-4) return;
    colisiones.push({
      min: { x: mn[0], y: mn[1], z: mn[2] },
      max: { x: mx[0], y: mx[1], z: mx[2] },
    });

    const addSegmented = (y0: number, y1: number, matInterior: THREE.Material) => {
      if (caraExt >= 0) {
        // Use a multi-material box where face index matches Three.js BoxGeometry material order:
        // 0:+X, 1:-X, 2:+Y, 3:-Y, 4:+Z, 5:-Z (exact match to C++ Edificio.cpp caraExt!)
        const sx = mx[0] - mn[0];
        const sy = y1 - y0;
        const sz = mx[2] - mn[2];
        const geo = track(new THREE.BoxGeometry(sx, sy, sz));
        const mats = [matInterior, matInterior, matInterior, matInterior, matInterior, matInterior];
        mats[caraExt] = matFachada;
        const mesh = new THREE.Mesh(geo, mats);
        mesh.position.set((mn[0] + mx[0]) * 0.5, (y0 + y1) * 0.5, (mn[2] + mx[2]) * 0.5);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        root.add(mesh);
      } else {
        addBoxMesh(root, matInterior, [mn[0], y0, mn[2]], [mx[0], y1, mx[2]], 2.0, true, true);
      }
    };

    const zo = plano.alturaZocalo;
    if (mx[1] <= zo) {
      addSegmented(mn[1], mx[1], matBaja);
    } else if (mn[1] >= zo) {
      addSegmented(mn[1], mx[1], matAlta);
    } else {
      addSegmented(mn[1], zo, matBaja);
      addSegmented(zo, mx[1], matAlta);
    }
  };

  const muroZ = (
    xMin: number,
    xMax: number,
    z0: number,
    z1: number,
    alto: number,
    ab: Abertura[],
    caraExt = -1
  ) => {
    let cur = z0;
    for (const a of ab) {
      muroCaja([xMin, 0, cur], [xMax, alto, a.inicio], caraExt);
      if (a.base > 0) muroCaja([xMin, 0, a.inicio], [xMax, a.base, a.fin], caraExt);
      muroCaja([xMin, a.alto, a.inicio], [xMax, alto, a.fin], caraExt);
      cur = a.fin;
    }
    muroCaja([xMin, 0, cur], [xMax, alto, z1], caraExt);
  };

  const muroX = (
    zMin: number,
    zMax: number,
    x0: number,
    x1: number,
    alto: number,
    ab: Abertura[],
    caraExt = -1
  ) => {
    let cur = x0;
    for (const a of ab) {
      muroCaja([cur, 0, zMin], [a.inicio, alto, zMax], caraExt);
      if (a.base > 0) muroCaja([a.inicio, 0, zMin], [a.fin, a.base, zMax], caraExt);
      muroCaja([a.inicio, a.alto, zMin], [a.fin, alto, zMax], caraExt);
      cur = a.fin;
    }
    muroCaja([cur, 0, zMin], [x1, alto, zMax], caraExt);
  };

  const hojaVidrio = (
    x0: number,
    x1: number,
    z0: number,
    z1: number,
    alto: number,
    alargadaZ: boolean
  ) => {
    const b = 0.05;
    if (alargadaZ) {
      const xm = (x0 + x1) * 0.5;
      instMarco.push({ min: [x0, 0, z0], max: [x1, b, z1] });
      instMarco.push({ min: [x0, alto - b, z0], max: [x1, alto, z1] });
      instMarco.push({ min: [x0, 0, z0], max: [x1, alto, z0 + b] });
      instMarco.push({ min: [x0, 0, z1 - b], max: [x1, alto, z1] });
      instVidrio.push({ min: [xm - 0.008, b, z0 + b], max: [xm + 0.008, alto - b, z1 - b] });
    } else {
      const zm = (z0 + z1) * 0.5;
      instMarco.push({ min: [x0, 0, z0], max: [x1, b, z1] });
      instMarco.push({ min: [x0, alto - b, z0], max: [x1, alto, z1] });
      instMarco.push({ min: [x0, 0, z0], max: [x0 + b, alto, z1] });
      instMarco.push({ min: [x1 - b, 0, z0], max: [x1, alto, z1] });
      instVidrio.push({ min: [x0 + b, b, zm - 0.008], max: [x1 - b, alto - b, zm + 0.008] });
    }
  };

  const ventanaZ = (xc: number, z0: number, z1: number, y0: number, y1: number) => {
    const b = 0.05;
    const e = 0.03;
    const zm = (z0 + z1) * 0.5;
    instMarco.push({ min: [xc - e, y0, z0], max: [xc + e, y0 + b, z1] });
    instMarco.push({ min: [xc - e, y1 - b, z0], max: [xc + e, y1, z1] });
    instMarco.push({ min: [xc - e, y0, z0], max: [xc + e, y1, z0 + b] });
    instMarco.push({ min: [xc - e, y0, z1 - b], max: [xc + e, y1, z1] });
    instMarco.push({ min: [xc - e, y0, zm - b * 0.5], max: [xc + e, y1, zm + b * 0.5] });
    instVidrio.push({ min: [xc - 0.008, y0 + b, z0 + b], max: [xc + 0.008, y1 - b, z1 - b] });
  };

  // --- Main geometry (exact match to Edificio.cpp) ---
  const P = plano;
  const hw = P.anchoPasillo * 0.5;
  const t = P.grosorMuro;
  const H = P.altoPiso;
  const L = P.largoPasillo();
  const xi = hw + t;
  const xo = xi + P.profundidadAula;
  const xe = xo + t;
  const dP = P.anchoPuertaPrincipal * 0.5;
  const dE = P.anchoSalidaEmergencia * 0.5;

  // Floors & ceiling
  addBoxMesh(root, matPisoPasillo, [-xi, -0.2, -t], [xi, 0, L + t], 1.0, false, true);
  addBoxMesh(root, matPisoAula, [-xe, -0.2, -t], [-xi, 0, L + t], 1.0, false, true);
  addBoxMesh(root, matPisoAula, [xi, -0.2, -t], [xe, 0, L + t], 1.0, false, true);
  addBoxMesh(techoGroup, matTecho, [-xe, H, -t], [xe, H + 0.2, L + t], 2.0, true, true);

  // Exterior perimeter slab
  const m = 18.0;
  addBoxMesh(root, matPisoExterior, [-xe - m, -0.08, -t - m], [xe + m, 0.0, -t - 0.02], 2.0, false, true);
  addBoxMesh(root, matPisoExterior, [-xe - m, -0.08, -t], [-xe - 0.02, 0.0, L + t], 2.0, false, true);
  addBoxMesh(root, matPisoExterior, [xe + 0.02, -0.08, -t], [xe + m, 0.0, L + t], 2.0, false, true);
  addBoxMesh(root, matPisoExterior, [-xe - m, -0.08, L + t + 0.02], [xe + m, 0.0, L + t + m], 2.0, false, true);

  // Safe zone marker decal on exterior ground at (0, 0.015, -zonaSeguraDist)
  const zs = P.zonaSegura();
  const safeGeo = track(new THREE.PlaneGeometry(3.4, 3.4));
  const safeMat = track(
    new THREE.MeshStandardMaterial({
      map: texZonaSegura,
      transparent: true,
      roughness: 0.7,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const safeMesh = new THREE.Mesh(safeGeo, safeMat);
  safeMesh.rotation.x = -Math.PI / 2;
  safeMesh.position.set(zs.x, 0.015, zs.z);
  safeMesh.receiveShadow = true;
  root.add(safeMesh);

  // Hallway walls with classroom doors
  const huecosAulas: Abertura[] = [];
  for (let i = 0; i < P.aulasPorLado; i++) {
    const c = P.centroPuertaAula(i);
    huecosAulas.push({
      inicio: c - P.anchoPuerta * 0.5,
      fin: c + P.anchoPuerta * 0.5,
      alto: P.altoPuerta,
      base: 0,
    });
  }
  muroZ(-xi, -hw, 0, L, H, huecosAulas);
  muroZ(hw, xi, 0, L, H, huecosAulas);

  // Main facade with main door (caraExt = 5 = -Z)
  muroX(-t, 0, -xe, xe, H, [{ inicio: -dP, fin: dP, alto: P.altoPuertaPrincipal, base: 0 }], 5);

  // Rear wall with emergency exit (caraExt = 4 = +Z)
  const huecoFondo: Abertura[] = P.salidaEmergencia
    ? [{ inicio: -dE, fin: dE, alto: P.altoPuerta, base: 0 }]
    : [];
  muroX(L, L + t, -xe, xe, H, huecoFondo, 4);

  // Exterior lateral walls with windows
  const ventanas: Abertura[] = [];
  for (let i = 0; i < P.aulasPorLado; i++) {
    const zF = P.zFrenteAula(i);
    const largo = P.zFondoAula(i) - zF;
    const nv = Math.max(0, P.ventanasPorAula);
    for (let k = 0; k < nv; k++) {
      const zw = zF + (largo * (k + 0.5)) / nv;
      ventanas.push({
        inicio: zw - P.anchoVentana * 0.5,
        fin: zw + P.anchoVentana * 0.5,
        alto: P.alturaVentana,
        base: P.alturaAntepecho,
      });
    }
  }
  muroZ(-xe, -xo, -t, L + t, H, ventanas, 1);
  muroZ(xo, xe, -t, L + t, H, ventanas, 0);
  for (const v of ventanas) {
    ventanaZ(-(xo + xe) * 0.5, v.inicio, v.fin, v.base, v.alto);
    ventanaZ((xo + xe) * 0.5, v.inicio, v.fin, v.base, v.alto);
  }

  // Classroom partition walls
  for (let i = 1; i < P.aulasPorLado; i++) {
    const z = P.largoAula * i;
    muroX(z - t * 0.5, z + t * 0.5, -xo, -xi, H, []);
    muroX(z - t * 0.5, z + t * 0.5, xi, xo, H, []);
  }

  // Open classroom wooden doors
  for (let i = 0; i < P.aulasPorLado; i++) {
    const zi = P.centroPuertaAula(i) - P.anchoPuerta * 0.5;
    instPuerta.push({ min: [-xi - P.anchoPuerta, 0, zi], max: [-xi, P.altoPuerta, zi + 0.05] });
    instPuerta.push({ min: [xi, 0, zi], max: [xi + P.anchoPuerta, P.altoPuerta, zi + 0.05] });
  }

  // Main glass doors (opened outward)
  const b = 0.05;
  hojaVidrio(-dP, -dP + b, -t - dP, -t, P.altoPuertaPrincipal, true);
  hojaVidrio(dP - b, dP, -t - dP, -t, P.altoPuertaPrincipal, true);
  if (P.salidaEmergencia) {
    hojaVidrio(-dE, -dE + b, L + t, L + t + dE, P.altoPuerta, true);
    hojaVidrio(dE - b, dE, L + t, L + t + dE, P.altoPuerta, true);
  }

  // --- Furniture ---
  const cajaLocal = (
    target: BoxInstance[] | null,
    lado: number,
    zF: number,
    u0: number,
    u1: number,
    y0: number,
    y1: number,
    v0: number,
    v1: number,
    colision: boolean
  ) => {
    const xa = lado * (xi + u0);
    const xb = lado * (xi + u1);
    const mn: [number, number, number] = [Math.min(xa, xb), y0, zF + v0];
    const mx: [number, number, number] = [Math.max(xa, xb), y1, zF + v1];
    if (target) target.push({ min: mn, max: mx });
    if (colision) {
      colisiones.push({
        min: { x: mn[0], y: mn[1], z: mn[2] },
        max: { x: mx[0], y: mx[1], z: mx[2] },
      });
    }
  };

  const pupitre = (lado: number, zF: number, u: number, v: number) => {
    cajaLocal(instPupMad, lado, zF, u - 0.2, u + 0.2, 0.43, 0.47, v - 0.2, v + 0.2, false);
    cajaLocal(instPupMad, lado, zF, u - 0.19, u + 0.19, 0.47, 0.85, v + 0.19, v + 0.22, false);
    cajaLocal(instPupMad, lado, zF, u - 0.24, u + 0.24, 0.72, 0.75, v - 0.47, v - 0.07, false);
    for (const du of [-0.17, 0.17]) {
      for (const dv of [-0.17, 0.17]) {
        cajaLocal(
          instPupMet,
          lado,
          zF,
          u + du - 0.015,
          u + du + 0.015,
          0,
          0.43,
          v + dv - 0.015,
          v + dv + 0.015,
          false
        );
      }
    }
    for (const du of [-0.22, 0.22]) {
      cajaLocal(
        instPupMet,
        lado,
        zF,
        u + du - 0.015,
        u + du + 0.015,
        0,
        0.72,
        v - 0.465,
        v - 0.435,
        false
      );
    }
    cajaLocal(null, lado, zF, u - 0.25, u + 0.25, 0, 0.9, v - 0.48, v + 0.22, true);
  };

  const amueblarAula = (i: number, lado: number) => {
    const zF = P.zFrenteAula(i);
    const largo = P.zFondoAula(i) - zF;
    const prof = P.profundidadAula;

    // Blackboard (dedicated mesh so its texture fits once cleanly)
    const pMinX = lado * (xi + prof * 0.5 - 1.8);
    const pMaxX = lado * (xi + prof * 0.5 + 1.8);
    addBoxMesh(
      root,
      matPizarra,
      [Math.min(pMinX, pMaxX), 1.0, zF + 0.005],
      [Math.max(pMinX, pMaxX), 2.2, zF + 0.035],
      3.6,
      false,
      true
    );

    // Cabinets
    cajaLocal(instArmario, lado, zF, 0.05, 0.95, 0, 1.9, 0.05, 0.55, true);
    cajaLocal(instArmario, lado, zF, prof - 0.95, prof - 0.05, 0, 1.9, 0.05, 0.55, true);

    // Trash bin
    const tx = lado * (xi + 0.35);
    const tz = zF + largo - 0.35;
    instTacho.push({ x: tx, z: tz });
    colisiones.push({
      min: { x: tx - 0.17, y: 0, z: tz - 0.17 },
      max: { x: tx + 0.17, y: 0.5, z: tz + 0.17 },
    });

    // Desks
    const filas = Math.max(1, P.pupitresFilas);
    const cols = Math.max(1, P.pupitresColumnas);
    const du = cols > 1 ? (prof - 3.1) / (cols - 1) : 0;
    const dv = filas > 1 ? (largo - 3.4) / (filas - 1) : 0;
    for (let r = 0; r < filas; r++) {
      for (let c = 0; c < cols; c++) {
        pupitre(lado, zF, 1.5 + du * c, 2.4 + dv * r);
      }
    }
  };

  const banca = (lado: number, zc: number) => {
    const pushB = (d0: number, d1: number, y0: number, y1: number, z0: number, z1: number) => {
      const xa = lado * (hw - d0);
      const xb = lado * (hw - d1);
      instBanca.push({ min: [Math.min(xa, xb), y0, z0], max: [Math.max(xa, xb), y1, z1] });
    };
    pushB(0.0, 0.45, 0.43, 0.47, zc - 0.9, zc + 0.9);
    pushB(0.0, 0.05, 0.47, 0.95, zc - 0.9, zc + 0.9);
    pushB(0.0, 0.45, 0.0, 0.43, zc - 0.9, zc - 0.86);
    pushB(0.0, 0.45, 0.0, 0.43, zc + 0.86, zc + 0.9);
    const xa = lado * hw;
    const xb = lado * (hw - 0.45);
    colisiones.push({
      min: { x: Math.min(xa, xb), y: 0, z: zc - 0.9 },
      max: { x: Math.max(xa, xb), y: 0.95, z: zc + 0.9 },
    });
  };

  for (let i = 0; i < P.aulasPorLado; i++) {
    amueblarAula(i, -1);
    amueblarAula(i, +1);
  }
  for (let i = 1; i < P.aulasPorLado; i++) {
    banca(-1, P.largoAula * i);
    banca(+1, P.largoAula * i);
  }

  // Hallway trash bins & locker
  const addHallTacho = (x: number, z: number) => {
    instTacho.push({ x, z });
    colisiones.push({
      min: { x: x - 0.17, y: 0, z: z - 0.17 },
      max: { x: x + 0.17, y: 0.5, z: z + 0.17 },
    });
  };
  addHallTacho(hw - 0.3, 1.2);
  addHallTacho(-hw + 0.3, L - 1.2);
  if (P.aulasPorLado >= 2) {
    const z = P.centroPuertaAula(1) + 2.0;
    instArmario.push({ min: [-hw, 0, z - 0.6], max: [-hw + 0.5, 1.9, z + 0.6] });
    colisiones.push({
      min: { x: -hw, y: 0, z: z - 0.6 },
      max: { x: -hw + 0.5, y: 1.9, z: z + 0.6 },
    });
  }

  // Flush instanced meshes
  flushInstancedBoxes(instPupMad, matPupMad, true, true);
  flushInstancedBoxes(instPupMet, matPupMet, false, true);
  flushInstancedBoxes(instBanca, matBanca, true, true);
  flushInstancedBoxes(instArmario, matArmario, true, true);
  flushInstancedBoxes(instPuerta, matPuerta, true, true);
  flushInstancedBoxes(instMarco, matMarco, false, true);
  flushInstancedBoxes(instVidrio, matVidrio, false, false, 2);

  if (instTacho.length > 0) {
    const cylGeo = track(new THREE.CylinderGeometry(0.17, 0.17, 0.5, 12));
    const cylInst = new THREE.InstancedMesh(cylGeo, matTacho, instTacho.length);
    cylInst.castShadow = true;
    cylInst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    instTacho.forEach((pos, i) => {
      dummy.position.set(pos.x, 0.25, pos.z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      cylInst.setMatrixAt(i, dummy.matrix);
    });
    cylInst.instanceMatrix.needsUpdate = true;
    cylInst.computeBoundingSphere();
    root.add(cylInst);
  }

  // --- Signs & Murals ---
  const upVec = new THREE.Vector3(0, 1, 0);
  const normalVec = new THREE.Vector3();
  const qRot = new THREE.Quaternion();
  const zAxis = new THREE.Vector3(0, 0, 1);

  for (const s of P.senales()) {
    const tex = track(createSignTexture(s, maxAnisotropy));
    const mat = track(
      new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.45,
        metalness: 0.05,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    const geo = track(new THREE.PlaneGeometry(s.ancho, s.alto));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(s.centro.x, s.centro.y, s.centro.z);
    normalVec.set(s.normal.x, s.normal.y, s.normal.z).normalize();
    qRot.setFromUnitVectors(zAxis, normalVec);
    mesh.quaternion.copy(qRot);
    // Keep upright
    mesh.up.copy(upVec);
    root.add(mesh);
  }

  return {
    root,
    techoGroup,
    colisiones,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
