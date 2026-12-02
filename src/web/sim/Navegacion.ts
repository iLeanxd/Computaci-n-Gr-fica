import type { PlanoEdificio, Vec3 } from './PlanoEdificio';

interface Nodo {
  nombre: string;
  pos: Vec3;
  vecinos: number[];
}

function distancia(a: Vec3, b: Vec3): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

export class GrafoNavegacion {
  private nodos: Nodo[] = [];

  private agregar(nombre: string, pos: Vec3): number {
    this.nodos.push({ nombre, pos: { ...pos }, vecinos: [] });
    return this.nodos.length - 1;
  }

  private unir(a: number, b: number): void {
    this.nodos[a].vecinos.push(b);
    this.nodos[b].vecinos.push(a);
  }

  static desdePlano(p: PlanoEdificio): GrafoNavegacion {
    const g = new GrafoNavegacion();
    const L = p.largoPasillo();

    const zona = g.agregar('zona_segura', p.zonaSegura());
    const puerta = g.agregar('puerta_principal', { x: 0, y: 0, z: -p.grosorMuro * 0.5 });
    g.unir(zona, puerta);

    const eje: number[] = [];
    eje.push(g.agregar('pasillo_entrada', { x: 0, y: 0, z: 1.5 }));
    for (let i = 0; i < p.aulasPorLado; i++) {
      eje.push(g.agregar(`pasillo_${i + 1}`, { x: 0, y: 0, z: p.centroPuertaAula(i) }));
    }
    eje.push(g.agregar('pasillo_fondo', { x: 0, y: 0, z: L - 1.5 }));

    g.unir(puerta, eje[0]);
    for (let k = 1; k < eje.length; k++) {
      g.unir(eje[k - 1], eje[k]);
    }

    for (const c of p.conexiones()) {
      if (!c.nombre.startsWith('puerta_aula_')) continue;
      const signo = c.centro.x < 0 ? -1 : 1;
      const nPuerta = g.agregar(c.nombre, c.centro);
      const nAula = g.agregar(c.hasta, {
        x: c.centro.x + signo * 0.9,
        y: 0,
        z: c.centro.z,
      });
      let mejor = eje[0];
      for (const e of eje) {
        if (Math.abs(g.posicion(e).z - c.centro.z) < Math.abs(g.posicion(mejor).z - c.centro.z)) {
          mejor = e;
        }
      }
      g.unir(mejor, nPuerta);
      g.unir(nPuerta, nAula);
    }

    return g;
  }

  indice(nombre: string): number {
    return this.nodos.findIndex((n) => n.nombre === nombre);
  }

  masCercano(p: Vec3): number {
    let mejor = -1;
    let dMejor = Number.POSITIVE_INFINITY;
    for (let i = 0; i < this.nodos.length; i++) {
      const d = distancia(this.nodos[i].pos, p);
      if (d < dMejor) {
        dMejor = d;
        mejor = i;
      }
    }
    return mejor;
  }

  posicion(i: number): Vec3 {
    return this.nodos[i].pos;
  }

  camino(desde: Vec3, destino: string): Vec3[] {
    const inicio = this.masCercano(desde);
    const meta = this.indice(destino);
    if (inicio < 0 || meta < 0) return [];

    const n = this.nodos.length;
    const g = new Array<number>(n).fill(Number.POSITIVE_INFINITY);
    const previo = new Array<number>(n).fill(-1);
    const abiertos: Array<{ f: number; nodo: number }> = [];

    g[inicio] = 0;
    abiertos.push({ f: distancia(this.nodos[inicio].pos, this.nodos[meta].pos), nodo: inicio });

    while (abiertos.length > 0) {
      let minIdx = 0;
      for (let i = 1; i < abiertos.length; i++) {
        if (abiertos[i].f < abiertos[minIdx].f) minIdx = i;
      }
      const actual = abiertos[minIdx].nodo;
      abiertos.splice(minIdx, 1);

      if (actual === meta) break;

      for (const v of this.nodos[actual].vecinos) {
        const nuevo = g[actual] + distancia(this.nodos[actual].pos, this.nodos[v].pos);
        if (nuevo < g[v]) {
          g[v] = nuevo;
          previo[v] = actual;
          abiertos.push({
            f: nuevo + distancia(this.nodos[v].pos, this.nodos[meta].pos),
            nodo: v,
          });
        }
      }
    }

    if (!Number.isFinite(g[meta])) return [];

    const ruta: Vec3[] = [];
    for (let cur = meta; cur !== -1; cur = previo[cur]) {
      ruta.push({ ...this.nodos[cur].pos });
    }
    ruta.reverse();

    if (ruta.length > 1 && distancia(desde, ruta[1]) < distancia(ruta[0], ruta[1])) {
      ruta.shift();
    }
    return ruta;
  }
}
