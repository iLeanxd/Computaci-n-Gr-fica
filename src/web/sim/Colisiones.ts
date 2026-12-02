import type { Vec3 } from './PlanoEdificio';

export interface CajaAABB {
  min: Vec3;
  max: Vec3;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function solapa(
  c: CajaAABB,
  p: Vec3,
  radio: number,
  y0: number,
  y1: number
): boolean {
  if (c.max.y < 0.3) return false; // piso, no es un obstáculo
  if (c.max.y < y0 || c.min.y > y1) return false;
  const x = clamp(p.x, c.min.x, c.max.x);
  const z = clamp(p.z, c.min.z, c.max.z);
  const dx = p.x - x;
  const dz = p.z - z;
  return dx * dx + dz * dz < radio * radio;
}

export function bloqueado(
  cajas: CajaAABB[],
  p: Vec3,
  radio: number,
  bajo: number,
  alto: number
): boolean {
  const y0 = p.y - bajo;
  const y1 = p.y + alto;
  for (let i = 0; i < cajas.length; i++) {
    if (solapa(cajas[i], p, radio, y0, y1)) return true;
  }
  return false;
}

export function deslizar(
  cajas: CajaAABB[],
  desde: Vec3,
  hasta: Vec3,
  radio: number,
  bajo: number,
  alto: number
): Vec3 {
  if (!bloqueado(cajas, hasta, radio, bajo, alto)) {
    return { x: hasta.x, y: hasta.y, z: hasta.z };
  }

  const pos: Vec3 = { x: desde.x, y: desde.y, z: desde.z };

  const soloX: Vec3 = { x: hasta.x, y: pos.y, z: pos.z };
  if (!bloqueado(cajas, soloX, radio, bajo, alto)) pos.x = soloX.x;

  const soloZ: Vec3 = { x: pos.x, y: pos.y, z: hasta.z };
  if (!bloqueado(cajas, soloZ, radio, bajo, alto)) pos.z = soloZ.z;

  const soloY: Vec3 = { x: pos.x, y: hasta.y, z: pos.z };
  if (!bloqueado(cajas, soloY, radio, bajo, alto)) pos.y = soloY.y;

  return pos;
}
