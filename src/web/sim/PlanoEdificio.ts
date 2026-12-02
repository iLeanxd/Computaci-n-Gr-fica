export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Abertura {
  inicio: number;
  fin: number;
  alto: number;
  base: number;
}

export interface Ambiente {
  nombre: string;
  min: [number, number];
  max: [number, number];
}

export interface Conexion {
  nombre: string;
  desde: string;
  hasta: string;
  centro: Vec3;
  ancho: number;
  esSalida: boolean;
}

export interface Senal {
  nombre: string;
  color: string;
  centro: Vec3;
  normal: Vec3;
  ancho: number;
  alto: number;
  recorte: boolean;
  titulo: string;
  subtitulo?: string;
}

export class PlanoEdificio {
  anchoPasillo = 3.0;
  aulasPorLado = 3;
  largoAula = 9.0;
  profundidadAula = 8.0;
  altoPiso = 3.4;
  grosorMuro = 0.2;
  alturaZocalo = 1.2;
  anchoPuerta = 1.0;
  altoPuerta = 2.2;
  anchoPuertaPrincipal = 2.4;
  altoPuertaPrincipal = 2.6;
  salidaEmergencia = 1;
  anchoSalidaEmergencia = 1.2;
  ventanasPorAula = 2;
  anchoVentana = 2.0;
  alturaAntepecho = 1.0;
  alturaVentana = 2.7;
  pupitresFilas = 6;
  pupitresColumnas = 6;
  zonaSeguraDist = 10.0;

  static desdeMedidas(medidas: Record<string, number>): PlanoEdificio {
    const p = new PlanoEdificio();
    if (typeof medidas.anchoPasillo === 'number') p.anchoPasillo = medidas.anchoPasillo;
    if (typeof medidas.aulasPorLado === 'number') p.aulasPorLado = Math.round(medidas.aulasPorLado);
    if (typeof medidas.largoAula === 'number') p.largoAula = medidas.largoAula;
    if (typeof medidas.profundidadAula === 'number') p.profundidadAula = medidas.profundidadAula;
    if (typeof medidas.altoPiso === 'number') p.altoPiso = medidas.altoPiso;
    if (typeof medidas.grosorMuro === 'number') p.grosorMuro = medidas.grosorMuro;
    if (typeof medidas.alturaZocalo === 'number') p.alturaZocalo = medidas.alturaZocalo;
    if (typeof medidas.anchoPuerta === 'number') p.anchoPuerta = medidas.anchoPuerta;
    if (typeof medidas.altoPuerta === 'number') p.altoPuerta = medidas.altoPuerta;
    if (typeof medidas.anchoPuertaPrincipal === 'number') p.anchoPuertaPrincipal = medidas.anchoPuertaPrincipal;
    if (typeof medidas.altoPuertaPrincipal === 'number') p.altoPuertaPrincipal = medidas.altoPuertaPrincipal;
    if (typeof medidas.salidaEmergencia === 'number') p.salidaEmergencia = Math.round(medidas.salidaEmergencia);
    if (typeof medidas.anchoSalidaEmergencia === 'number') p.anchoSalidaEmergencia = medidas.anchoSalidaEmergencia;
    if (typeof medidas.ventanasPorAula === 'number') p.ventanasPorAula = Math.round(medidas.ventanasPorAula);
    if (typeof medidas.anchoVentana === 'number') p.anchoVentana = medidas.anchoVentana;
    if (typeof medidas.alturaAntepecho === 'number') p.alturaAntepecho = medidas.alturaAntepecho;
    if (typeof medidas.alturaVentana === 'number') p.alturaVentana = medidas.alturaVentana;
    if (typeof medidas.pupitresFilas === 'number') p.pupitresFilas = Math.round(medidas.pupitresFilas);
    if (typeof medidas.pupitresColumnas === 'number') p.pupitresColumnas = Math.round(medidas.pupitresColumnas);
    if (typeof medidas.zonaSeguraDist === 'number') p.zonaSeguraDist = medidas.zonaSeguraDist;
    return p;
  }

  zonaSegura(): Vec3 {
    return { x: 0, y: 0, z: -this.zonaSeguraDist };
  }

  largoPasillo(): number {
    return this.aulasPorLado * this.largoAula;
  }

  centroPuertaAula(i: number): number {
    return this.largoAula * (i + 0.5);
  }

  zFrenteAula(i: number): number {
    return i === 0 ? 0 : this.largoAula * i + this.grosorMuro * 0.5;
  }

  zFondoAula(i: number): number {
    return i === this.aulasPorLado - 1
      ? this.largoPasillo()
      : this.largoAula * (i + 1) - this.grosorMuro * 0.5;
  }

  ambientes(): Ambiente[] {
    const hw = this.anchoPasillo * 0.5;
    const t = this.grosorMuro;
    const xi = hw + t;
    const xo = xi + this.profundidadAula;
    const L = this.largoPasillo();

    const r: Ambiente[] = [{ nombre: 'pasillo', min: [-hw, 0], max: [hw, L] }];
    for (let i = 0; i < this.aulasPorLado; i++) {
      const z0 = this.zFrenteAula(i);
      const z1 = this.zFondoAula(i);
      r.push({ nombre: `aula_O${i + 1}`, min: [-xo, z0], max: [-xi, z1] });
      r.push({ nombre: `aula_E${i + 1}`, min: [xi, z0], max: [xo, z1] });
    }
    return r;
  }

  conexiones(): Conexion[] {
    const hw = this.anchoPasillo * 0.5;
    const t = this.grosorMuro;
    const L = this.largoPasillo();

    const r: Conexion[] = [
      {
        nombre: 'puerta_principal',
        desde: 'exterior',
        hasta: 'pasillo',
        centro: { x: 0, y: 0, z: -t * 0.5 },
        ancho: this.anchoPuertaPrincipal,
        esSalida: true,
      },
    ];
    if (this.salidaEmergencia) {
      r.push({
        nombre: 'salida_emergencia',
        desde: 'pasillo',
        hasta: 'exterior',
        centro: { x: 0, y: 0, z: L + t * 0.5 },
        ancho: this.anchoSalidaEmergencia,
        esSalida: true,
      });
    }
    for (let i = 0; i < this.aulasPorLado; i++) {
      const zc = this.centroPuertaAula(i);
      r.push({
        nombre: `puerta_aula_O${i + 1}`,
        desde: 'pasillo',
        hasta: `aula_O${i + 1}`,
        centro: { x: -(hw + t * 0.5), y: 0, z: zc },
        ancho: this.anchoPuerta,
        esSalida: false,
      });
      r.push({
        nombre: `puerta_aula_E${i + 1}`,
        desde: 'pasillo',
        hasta: `aula_E${i + 1}`,
        centro: { x: hw + t * 0.5, y: 0, z: zc },
        ancho: this.anchoPuerta,
        esSalida: false,
      });
    }
    return r;
  }

  senales(): Senal[] {
    const hw = this.anchoPasillo * 0.5;
    const t = this.grosorMuro;
    const L = this.largoPasillo();
    const d = 0.02;
    const ySalida = this.altoPuertaPrincipal + 0.25;
    const zA = this.centroPuertaAula(0) + this.anchoPuerta * 0.5 + 0.25;
    const zMural = this.largoAula;
    const zMural2 = this.largoAula * 2.0;

    const r: Senal[] = [
      {
        nombre: 'senal_salida_principal',
        color: '#189940',
        centro: { x: 0, y: ySalida, z: d },
        normal: { x: 0, y: 0, z: 1 },
        ancho: 0.45,
        alto: 0.22,
        recorte: true,
        titulo: 'SALIDA',
      },
    ];
    if (this.salidaEmergencia) {
      r.push({
        nombre: 'senal_salida_posterior',
        color: '#189940',
        centro: { x: 0, y: this.altoPuerta + 0.25, z: L - d },
        normal: { x: 0, y: 0, z: -1 },
        ancho: 0.45,
        alto: 0.22,
        recorte: true,
        titulo: 'SALIDA',
      });
    }
    r.push(
      {
        nombre: 'senal_salida_flecha',
        color: '#189940',
        centro: { x: -hw + d, y: 2.6, z: L - 3.0 },
        normal: { x: 1, y: 0, z: 0 },
        ancho: 0.4,
        alto: 0.2,
        recorte: true,
        titulo: 'SALIDA ->',
      },
      {
        nombre: 'senal_aforo_O1',
        color: '#183499',
        centro: { x: -hw + d, y: 1.5, z: zA },
        normal: { x: 1, y: 0, z: 0 },
        ancho: 0.3,
        alto: 0.2,
        recorte: true,
        titulo: 'AFORO',
        subtitulo: '40 PERSONAS',
      },
      {
        nombre: 'senal_aforo_E1',
        color: '#183499',
        centro: { x: hw - d, y: 1.5, z: zA },
        normal: { x: -1, y: 0, z: 0 },
        ancho: 0.3,
        alto: 0.2,
        recorte: true,
        titulo: 'AFORO',
        subtitulo: '40 PERSONAS',
      },
      {
        nombre: 'senal_extintor',
        color: '#bf1919',
        centro: { x: hw - d, y: 1.4, z: 6.5 },
        normal: { x: -1, y: 0, z: 0 },
        ancho: 0.25,
        alto: 0.4,
        recorte: true,
        titulo: 'EXTINTOR',
      },
      {
        nombre: 'senal_luz_emergencia',
        color: '#189940',
        centro: { x: -hw + d, y: 2.7, z: 12.0 },
        normal: { x: 1, y: 0, z: 0 },
        ancho: 0.3,
        alto: 0.2,
        recorte: true,
        titulo: 'LUZ EMERG.',
      },
      {
        nombre: 'senal_leyenda',
        color: '#f2f2f2',
        centro: { x: -hw + d, y: 1.5, z: 2.0 },
        normal: { x: 1, y: 0, z: 0 },
        ancho: 0.6,
        alto: 0.9,
        recorte: true,
        titulo: 'LEYENDA DE SEÑALES',
        subtitulo: 'SALIDA / ZONA SEGURA / EXTINTOR',
      },
      {
        nombre: 'senal_zona_segura',
        color: '#e58c19',
        centro: { x: 2.6, y: 2.0, z: -t - d },
        normal: { x: 0, y: 0, z: -1 },
        ancho: 0.5,
        alto: 0.5,
        recorte: true,
        titulo: 'ZONA SEGURA',
        subtitulo: 'EN CASOS DE SISMO',
      },
      {
        nombre: 'mural_informatica',
        color: '#7f1419',
        centro: { x: -hw + d, y: 1.6, z: zMural },
        normal: { x: 1, y: 0, z: 0 },
        ancho: 1.5,
        alto: 0.68,
        recorte: false,
        titulo: 'ESCUELA DE INFORMÁTICA',
        subtitulo: 'FACULTAD DE CIENCIAS FÍSICAS Y MATEMÁTICAS',
      },
      {
        nombre: 'placas_promociones',
        color: '#141724',
        centro: { x: hw - d, y: 1.6, z: zMural },
        normal: { x: -1, y: 0, z: 0 },
        ancho: 1.4,
        alto: 0.63,
        recorte: false,
        titulo: 'PLACAS DE PROMOCIONES',
        subtitulo: 'EGRESADOS DE INGENIERÍA INFORMÁTICA',
      },
      {
        nombre: 'mural_escuela',
        color: '#7f1419',
        centro: { x: hw - d, y: 1.6, z: zMural2 },
        normal: { x: -1, y: 0, z: 0 },
        ancho: 1.6,
        alto: 0.72,
        recorte: false,
        titulo: 'MURAL INFORMATIVO',
        subtitulo: 'PROYECTOS E INVESTIGACIÓN U3',
      },
      {
        nombre: 'plano_pabellon',
        color: '#f2f2f2',
        centro: { x: -hw + d, y: 1.6, z: zMural2 },
        normal: { x: 1, y: 0, z: 0 },
        ancho: 0.9,
        alto: 0.4,
        recorte: false,
        titulo: 'PLANO DE EVACUACIÓN',
        subtitulo: 'PABELLÓN DE UN PISO',
      }
    );
    return r;
  }
}
