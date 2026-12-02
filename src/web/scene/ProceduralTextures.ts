import * as THREE from 'three';
import type { Senal } from '../sim/PlanoEdificio';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  maxAnisotropy: number,
  repeat = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  } else {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

export function createTerrazzoTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#c8c8c3';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle tile joints
  ctx.strokeStyle = 'rgba(90,92,88,0.28)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 256; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.stroke();
  }

  // Terrazzo speckles (deterministic)
  const palette = ['#9a9b95', '#deded9', '#7b7c77', '#b0a695'];
  for (let i = 0; i < 420; i++) {
    const x = (i * 73 + 19) % 256;
    const y = (i * 137 + 41) % 256;
    const r = 1 + (i % 3);
    ctx.fillStyle = palette[i % palette.length];
    ctx.fillRect(x, y, r, r);
  }
  return finalizeTexture(c, maxAnisotropy, true);
}

export function createAulaTileTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#929490';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(55,58,56,0.35)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 256; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.stroke();
  }
  for (let i = 0; i < 200; i++) {
    const x = (i * 53 + 7) % 256;
    const y = (i * 97 + 13) % 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(x, y, 4, 4);
  }
  return finalizeTexture(c, maxAnisotropy, true);
}

export function createExteriorGroundTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#6c7c62';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 500; i++) {
    const x = (i * 61 + 11) % 256;
    const y = (i * 113 + 29) % 256;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(92,108,82,0.45)' : 'rgba(128,142,116,0.35)';
    ctx.fillRect(x, y, 3, 3);
  }
  return finalizeTexture(c, maxAnisotropy, true);
}

export function createWallTexture(
  baseHex: string,
  accentHex: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 360; i++) {
    const x = (i * 47 + 3) % 256;
    const y = (i * 89 + 17) % 256;
    ctx.fillStyle = accentHex;
    ctx.globalAlpha = 0.08;
    ctx.fillRect(x, y, 6, 3);
  }
  ctx.globalAlpha = 1;
  return finalizeTexture(c, maxAnisotropy, true);
}

export function createWoodTexture(
  baseHex: string,
  grainHex: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = grainHex;
  ctx.lineWidth = 2;
  for (let y = 6; y < 256; y += 14) {
    ctx.globalAlpha = 0.25;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(85, y + 3, 170, y - 3, 256, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  return finalizeTexture(c, maxAnisotropy, true);
}

export function createChalkboardTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 256);
  ctx.fillStyle = '#1b4332';
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = '#7f5539';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, 498, 242);

  ctx.fillStyle = 'rgba(241, 245, 249, 0.72)';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('Algoritmos y Gráficos 3D', 36, 62);
  ctx.font = '15px monospace';
  ctx.fillStyle = 'rgba(226, 232, 240, 0.55)';
  ctx.fillText('A*(inicio, zona_segura) -> ruta óptima', 36, 102);
  ctx.fillText('M = T(p) * R_y(yaw) * S(escala)', 36, 134);
  return finalizeTexture(c, maxAnisotropy, false);
}

export function createSafeZoneGroundTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.clearRect(0, 0, 512, 512);

  ctx.fillStyle = 'rgba(22, 163, 74, 0.90)';
  ctx.beginPath();
  ctx.arc(256, 256, 236, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.arc(256, 256, 212, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = 'bold 54px sans-serif';
  ctx.fillText('ZONA SEGURA', 256, 238);
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText('PUNTO DE REUNIÓN', 256, 294);

  return finalizeTexture(c, maxAnisotropy, false);
}

export function createSignTexture(senal: Senal, maxAnisotropy: number): THREE.CanvasTexture {
  const w = senal.ancho >= senal.alto ? 512 : 256;
  const h = senal.ancho >= senal.alto ? Math.max(192, Math.round((512 * senal.alto) / senal.ancho)) : 512;
  const [c, ctx] = makeCanvas(w, h);

  ctx.fillStyle = senal.color;
  ctx.fillRect(0, 0, w, h);

  // Clean border frame
  const isLight = senal.color.toLowerCase() === '#f2f2f2';
  ctx.strokeStyle = isLight ? '#1e293b' : '#ffffff';
  ctx.lineWidth = Math.max(6, Math.round(Math.min(w, h) * 0.04));
  ctx.strokeRect(10, 10, w - 20, h - 20);

  ctx.fillStyle = isLight ? '#0f172a' : '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const titleSize = Math.max(20, Math.round(Math.min(w, h) * 0.2));
  ctx.font = `bold ${titleSize}px sans-serif`;
  ctx.fillText(senal.titulo, w / 2, senal.subtitulo ? h * 0.4 : h * 0.5, w - 36);

  if (senal.subtitulo) {
    const subSize = Math.max(13, Math.round(titleSize * 0.52));
    ctx.font = `600 ${subSize}px sans-serif`;
    ctx.fillStyle = isLight ? '#334155' : 'rgba(255,255,255,0.92)';
    ctx.fillText(senal.subtitulo, w / 2, h * 0.68, w - 36);
  }

  return finalizeTexture(c, maxAnisotropy, false);
}
