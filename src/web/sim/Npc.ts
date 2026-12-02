import type { GrafoNavegacion } from './Navegacion';
import type { Vec3 } from './PlanoEdificio';

export enum EstadoNpc {
  Patrullando = 'Patrullando',
  Conversando = 'Conversando',
  Evacuando = 'Evacuando',
  EnZonaSegura = 'EnZonaSegura',
}

export interface MensajeLLM {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export type AlResponderCb = (npc: string, texto: string) => void;
export type SolicitarIACb = (npc: Npc, mensajes: MensajeLLM[]) => void;

export class Npc {
  readonly nombre: string;
  private readonly grafo: GrafoNavegacion;
  private readonly ruta: string[];
  private readonly desfaseX: number;

  estado: EstadoNpc = EstadoNpc.Patrullando;
  pos: Vec3 = { x: 0, y: 0.01, z: 0 };
  yaw = 0;
  velocidad = 0;

  private idx = 0;
  private sentido = 1;
  private pausa = 0;
  private tiempoConversacion = 0;

  private camino: Vec3[] = [];
  private paso = 0;

  private alResponderCb?: AlResponderCb;
  private solicitarIACb?: SolicitarIACb;
  private personalidad = '';
  private historial: MensajeLLM[] = [];
  private ultimaFrase = '';
  esperandoIA = false;

  velCaminar = 1.2;
  velCorrer = 3.2;
  radioAudicion = 8.0;
  radioConversacion = 2.5;
  pausaEnParada = 1.5;

  constructor(nombre: string, grafo: GrafoNavegacion, ruta: string[], desfaseX: number) {
    this.nombre = nombre;
    this.grafo = grafo;
    this.ruta = [...ruta];
    this.desfaseX = desfaseX;
    if (this.ruta.length > 0) {
      this.pos = this.puntoRuta(0);
      this.idx = this.ruta.length > 1 ? 1 : 0;
    }
  }

  alResponder(cb: AlResponderCb): void {
    this.alResponderCb = cb;
  }

  conectarIA(cb: SolicitarIACb): void {
    this.solicitarIACb = cb;
  }

  establecerPersonalidad(p: string): void {
    this.personalidad = p;
  }

  private puntoRuta(i: number): Vec3 {
    const n = this.grafo.indice(this.ruta[i]);
    if (n < 0) return { ...this.pos };
    const p = this.grafo.posicion(n);
    return { x: p.x + this.desfaseX, y: 0.01, z: p.z };
  }

  private avanzar(objetivo: Vec3, vel: number, dt: number): boolean {
    const dx = objetivo.x - this.pos.x;
    const dz = objetivo.z - this.pos.z;
    const dist = Math.hypot(dx, dz);
    const pasoDist = vel * dt;
    if (dist <= pasoDist || dist < 1e-4) {
      this.pos.x = objetivo.x;
      this.pos.z = objetivo.z;
      return true;
    }
    const nx = dx / dist;
    const nz = dz / dist;
    this.pos.x += nx * pasoDist;
    this.pos.z += nz * pasoDist;
    this.yaw = Math.atan2(nx, nz);
    this.velocidad = vel;
    return false;
  }

  private mirarA(p: Vec3): void {
    const dx = p.x - this.pos.x;
    const dz = p.z - this.pos.z;
    if (Math.abs(dx) > 1e-4 || Math.abs(dz) > 1e-4) {
      this.yaw = Math.atan2(dx, dz);
    }
  }

  actualizar(dt: number): void {
    switch (this.estado) {
      case EstadoNpc.Patrullando: {
        if (this.ruta.length === 0) {
          this.velocidad = 0;
          break;
        }
        if (this.pausa > 0) {
          this.pausa -= dt;
          this.velocidad = 0;
          break;
        }
        if (this.avanzar(this.puntoRuta(this.idx), this.velCaminar, dt)) {
          this.pausa = this.pausaEnParada;
          this.velocidad = 0;
          if (this.ruta.length > 1) {
            const sig = this.idx + this.sentido;
            if (sig < 0 || sig >= this.ruta.length) this.sentido = -this.sentido;
            this.idx += this.sentido;
          }
        }
        break;
      }
      case EstadoNpc.Conversando: {
        this.velocidad = 0;
        this.tiempoConversacion -= dt;
        if (this.tiempoConversacion <= 0) {
          this.estado = EstadoNpc.Patrullando;
        }
        break;
      }
      case EstadoNpc.Evacuando: {
        if (this.paso >= this.camino.length) {
          this.estado = EstadoNpc.EnZonaSegura;
          this.velocidad = 0;
        } else if (this.avanzar(this.camino[this.paso], this.velCorrer, dt)) {
          this.paso++;
        }
        break;
      }
      case EstadoNpc.EnZonaSegura: {
        this.velocidad = 0;
        break;
      }
    }
  }

  iniciarEvacuacion(destino = 'zona_segura'): void {
    if (this.estado === EstadoNpc.Evacuando || this.estado === EstadoNpc.EnZonaSegura) return;
    this.camino = this.grafo.camino(this.pos, destino);
    if (this.camino.length > 0) {
      this.camino[this.camino.length - 1].x += this.desfaseX * 2.0;
    }
    this.paso = 0;
    this.estado = EstadoNpc.Evacuando;
  }

  terminarEmergencia(): void {
    if (this.estado !== EstadoNpc.Evacuando && this.estado !== EstadoNpc.EnZonaSegura) return;
    this.camino = [];
    let mejor = 1e9;
    for (let i = 0; i < this.ruta.length; i++) {
      const pr = this.puntoRuta(i);
      const d = Math.hypot(pr.x - this.pos.x, pr.z - this.pos.z);
      if (d < mejor) {
        mejor = d;
        this.idx = i;
      }
    }
    this.pausa = 0;
    this.estado = EstadoNpc.Patrullando;
  }

  private decir(texto: string): void {
    this.alResponderCb?.(this.nombre, texto);
  }

  escuchar(frase: string, posEmisor: Vec3): void {
    if (this.estado === EstadoNpc.Evacuando || this.estado === EstadoNpc.EnZonaSegura) return;
    const dx = posEmisor.x - this.pos.x;
    const dz = posEmisor.z - this.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > this.radioAudicion) return;

    const f = frase.toLowerCase();
    const calma =
      f.includes('fin de') ||
      f.includes('falsa') ||
      f.includes('calma') ||
      f.includes('se acabo') ||
      f.includes('se acabó');

    if (!calma && (f.includes('incendio') || f.includes('fuego') || f.includes('llamas'))) {
      this.decir('¡Incendio! Salgamos a la zona segura, frente a la puerta.');
      this.iniciarEvacuacion();
      return;
    }
    if (
      !calma &&
      (f.includes('sismo') ||
        f.includes('temblor') ||
        f.includes('terremoto') ||
        f.includes('emergencia') ||
        f.includes('alarma'))
    ) {
      this.decir('¡Sismo! A la zona segura, rápido.');
      this.iniciarEvacuacion();
      return;
    }

    const loNombran = f.includes(this.nombre.toLowerCase());
    if (!loNombran && d > this.radioConversacion) return;

    this.mirarA(posEmisor);
    this.estado = EstadoNpc.Conversando;

    if (this.solicitarIACb) {
      if (this.esperandoIA) return;
      this.ultimaFrase = frase;
      const mensajes: MensajeLLM[] = [
        { role: 'system', content: this.promptSistema() },
        ...this.historial,
        { role: 'user', content: frase },
      ];
      this.esperandoIA = true;
      this.tiempoConversacion = 30.0;
      this.solicitarIACb(this, mensajes);
      return;
    }

    this.decir(this.generarRespuesta(f));
    this.tiempoConversacion = 3.0;
  }

  recibirRespuesta(texto: string): void {
    this.esperandoIA = false;
    let t = texto.trim();
    if (!t) {
      t = this.generarRespuesta(this.ultimaFrase.toLowerCase());
    } else {
      this.historial.push({ role: 'user', content: this.ultimaFrase });
      this.historial.push({ role: 'assistant', content: t });
      while (this.historial.length > 8) {
        this.historial.splice(0, 2);
      }
    }
    this.decir(t);
    if (this.estado === EstadoNpc.Conversando) {
      this.tiempoConversacion = 3.0;
    }
  }

  private promptSistema(): string {
    return (
      `Eres ${this.nombre}, un estudiante de Ingeniería Informática dentro de un gemelo digital 3D de un ` +
      'pabellón universitario de un solo piso: un pasillo largo con tres aulas a cada lado ' +
      'y una puerta principal grande. Estás caminando por el pasillo y el jugador te habla. ' +
      'Responde SIEMPRE en español, en una o dos frases cortas, como en una conversación ' +
      'hablada, sin listas, sin emojis y sin comillas. Mantente en el personaje y no ' +
      'menciones que eres una IA. Si no sabes algo, dilo con naturalidad. Si hay sismo o ' +
      'incendio, tu deber es ir a la zona segura, afuera, frente a la puerta principal, ' +
      'sin detenerte a conversar.' +
      (this.personalidad ? ` ${this.personalidad}` : '')
    );
  }

  private generarRespuesta(f: string): string {
    if (f.includes('hola') || f.includes('buenas')) {
      return `Hola, soy ${this.nombre}. ¿En qué te ayudo?`;
    }
    if (f.includes('como estas') || f.includes('cómo estás')) {
      return 'Bien, gracias. Estoy dando una vuelta por el pasillo.';
    }
    if (f.includes('salida') || f.includes('zona segura')) {
      return 'La puerta principal está al inicio del pasillo; la zona segura queda afuera, frente a ella.';
    }
    if (f.includes('aula') || f.includes('clase') || f.includes('informatica') || f.includes('informática')) {
      return 'Tenemos tres aulas a cada lado del pasillo en el pabellón de Informática.';
    }
    return 'Disculpa, no te entendí.';
  }
}
