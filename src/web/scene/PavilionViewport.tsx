import { useEffect, useImperativeHandle, useRef, forwardRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { PlanoEdificio } from '../sim/PlanoEdificio';
import { deslizar } from '../sim/Colisiones';
import { GrafoNavegacion } from '../sim/Navegacion';
import { Npc, type MensajeLLM } from '../sim/Npc';
import { buildEdificioScene } from './EdificioBuilder';
import { createPlayerCharacter, createProceduralCharacter } from './CharacterRig';

export type CameraMode = 1 | 2 | 3;
export type EmergencyType = 'Ninguna' | 'Sismo' | 'Incendio';

export interface HudLogMessage {
  id: number;
  who: string;
  text: string;
  color: string;
  ttl: number;
}

export interface PavilionController {
  sayToNpcs: (phrase: string) => void;
  triggerSismo: () => void;
  triggerIncendio: () => void;
  triggerCalma: () => void;
  setCameraMode: (mode: CameraMode) => void;
  setShowRoof: (visible: boolean) => void;
}

interface PavilionViewportProps {
  medidas: Record<string, number>;
  hasDeepSeek: boolean;
  chatActive: boolean;
  onCameraChange: (mode: CameraMode) => void;
  onEmergencyChange: (type: EmergencyType) => void;
  onHudMessage: (who: string, text: string, color: string) => void;
  onOpenChat: () => void;
  onCancelChat: () => void;
}

// Module-scope reusable math helpers (zero GC inside render loop)
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vUp = new THREE.Vector3(0, 1, 0);
const _colA = new THREE.Color();
const _colB = new THREE.Color();
const _colClearNormal = new THREE.Color(0.53, 0.7, 0.88);
const _colFireA = new THREE.Color(0.18, 0.07, 0.05);
const _colFireB = new THREE.Color(0.45, 0.12, 0.04);
const _colSismoRed = new THREE.Color(0.55, 0.15, 0.12);
const _colLuzNormal = new THREE.Color(1, 1, 1);
const _colLuzFireA = new THREE.Color(1.0, 0.55, 0.2);
const _colLuzFireB = new THREE.Color(1.0, 0.25, 0.05);
const _colBeaconOff = new THREE.Color(0.15, 0.05, 0.05);
const _colBeaconFire = new THREE.Color(1.0, 0.45, 0.05);
const _colBeaconSismo = new THREE.Color(1.0, 0.08, 0.08);
const _qLook = new THREE.Quaternion();
const _qRoll = new THREE.Quaternion();
const _mLook = new THREE.Matrix4();

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export const PavilionViewport = forwardRef<PavilionController, PavilionViewportProps>(
  function PavilionViewport(
    {
      medidas,
      hasDeepSeek,
      chatActive,
      onCameraChange,
      onEmergencyChange,
      onHudMessage,
      onOpenChat,
      onCancelChat,
    },
    ref
  ) {
    const mountRef = useRef<HTMLDivElement>(null);
    const chatActiveRef = useRef(chatActive);
    chatActiveRef.current = chatActive;

    const callbacksRef = useRef({
      onCameraChange,
      onEmergencyChange,
      onHudMessage,
      onOpenChat,
      onCancelChat,
    });
    callbacksRef.current = {
      onCameraChange,
      onEmergencyChange,
      onHudMessage,
      onOpenChat,
      onCancelChat,
    };

    const actionsRef = useRef<PavilionController | null>(null);

    useImperativeHandle(
      ref,
      () => ({
        sayToNpcs: (phrase: string) => actionsRef.current?.sayToNpcs(phrase),
        triggerSismo: () => actionsRef.current?.triggerSismo(),
        triggerIncendio: () => actionsRef.current?.triggerIncendio(),
        triggerCalma: () => actionsRef.current?.triggerCalma(),
        setCameraMode: (mode: CameraMode) => actionsRef.current?.setCameraMode(mode),
        setShowRoof: (visible: boolean) => actionsRef.current?.setShowRoof(visible),
      }),
      []
    );

    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const isSoftwareGl = detectSoftwareGl();
      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.setSize(container.clientWidth, container.clientHeight);
      container.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      scene.background = _colClearNormal.clone();
      scene.fog = new THREE.Fog(_colClearNormal.clone(), 35, 115);

      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      const envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
      scene.environment = envRT.texture;
      pmremGenerator.dispose();

      const camera = new THREE.PerspectiveCamera(
        60,
        container.clientWidth / Math.max(1, container.clientHeight),
        0.1,
        200
      );

      // Warm/cool studio + outdoor daylight rig
      const hemiLight = new THREE.HemisphereLight(0xcbe4ff, 0x5d6658, 0.85);
      scene.add(hemiLight);

      const sunLight = new THREE.DirectionalLight(0xfff5e4, 1.55);
      sunLight.position.set(14, 28, 12);
      sunLight.castShadow = !isSoftwareGl;
      sunLight.shadow.mapSize.set(2048, 2048);
      sunLight.shadow.camera.near = 1;
      sunLight.shadow.camera.far = 90;
      const d = 26;
      sunLight.shadow.camera.left = -d;
      sunLight.shadow.camera.right = d;
      sunLight.shadow.camera.top = d;
      sunLight.shadow.camera.bottom = -d;
      sunLight.shadow.bias = -0.0005;
      sunLight.shadow.normalBias = 0.02;
      scene.add(sunLight);

      // Build building from PlanoEdificio
      const plano = PlanoEdificio.desdeMedidas(medidas);
      const maxAniso = renderer.capabilities.getMaxAnisotropy();
      const edificio = buildEdificioScene(plano, maxAniso);
      scene.add(edificio.root);

      const largo = plano.largoPasillo();
      const xi = plano.anchoPasillo * 0.5 + plano.grosorMuro;

      // Fire clusters distributed across classrooms, hallway, windows, and roof
      const hw = plano.anchoPasillo * 0.5;
      const fireSpecs: Array<{ pos: THREE.Vector3; scale: number; phase: number }> = [
        { pos: new THREE.Vector3(xi + 1.15, 0, plano.centroPuertaAula(0)), scale: 1.15, phase: 0.0 },
        {
          pos: new THREE.Vector3(
            xi + plano.profundidadAula - 1.2,
            0,
            plano.centroPuertaAula(0) + 1.4
          ),
          scale: 1.35,
          phase: 1.1,
        },
        { pos: new THREE.Vector3(hw - 0.35, 0, plano.centroPuertaAula(0) + 0.5), scale: 0.95, phase: 2.3 },
        { pos: new THREE.Vector3(-(xi + 1.4), 0, plano.centroPuertaAula(1)), scale: 1.2, phase: 3.4 },
        {
          pos: new THREE.Vector3(
            -(xi + plano.profundidadAula - 1.2),
            0,
            plano.centroPuertaAula(1) - 1.2
          ),
          scale: 1.35,
          phase: 4.5,
        },
        { pos: new THREE.Vector3(0.45, 0, plano.centroPuertaAula(2) - 0.8), scale: 1.05, phase: 5.2 },
        {
          pos: new THREE.Vector3(xi + 3.0, plano.altoPiso + 0.1, plano.centroPuertaAula(0)),
          scale: 1.5,
          phase: 1.8,
        },
        {
          pos: new THREE.Vector3(-(xi + 3.5), plano.altoPiso + 0.1, plano.centroPuertaAula(1)),
          scale: 1.35,
          phase: 3.9,
        },
      ];

      const fireGroup = new THREE.Group();
      fireGroup.visible = false;
      const flameGeos: THREE.ConeGeometry[] = [];
      const flameMats: THREE.MeshBasicMaterial[] = [];
      const flameColors = [0xff470a, 0xff8c14, 0xffe659];
      for (let i = 0; i < 3; i++) {
        const fg = new THREE.ConeGeometry(0.32 + i * 0.04, 1.45, 9);
        fg.translate(0, 0.725, 0);
        const fm = new THREE.MeshBasicMaterial({
          color: flameColors[i],
          transparent: true,
          opacity: 0.84 - i * 0.12,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        flameGeos.push(fg);
        flameMats.push(fm);
      }

      const fireClusters: Array<{ cones: THREE.Mesh[]; scale: number; phase: number }> = [];
      for (const spec of fireSpecs) {
        const cluster = new THREE.Group();
        cluster.position.copy(spec.pos);
        const cones: THREE.Mesh[] = [];
        for (let i = 0; i < 3; i++) {
          const cone = new THREE.Mesh(flameGeos[i], flameMats[i]);
          cones.push(cone);
          cluster.add(cone);
        }
        fireGroup.add(cluster);
        fireClusters.push({ cones, scale: spec.scale, phase: spec.phase });
      }

      const fireLightA = new THREE.PointLight(0xff6b1a, 0, 16, 2);
      fireLightA.position.set(xi + 1.5, 1.5, plano.centroPuertaAula(0));
      const fireLightB = new THREE.PointLight(0xff5a14, 0, 16, 2);
      fireLightB.position.set(-(xi + 2.0), 1.5, plano.centroPuertaAula(1));
      const fireLightC = new THREE.PointLight(0xff7722, 0, 16, 2);
      fireLightC.position.set(0.45, 1.8, plano.centroPuertaAula(2) - 0.8);
      fireGroup.add(fireLightA, fireLightB, fireLightC);
      scene.add(fireGroup);

      const beaconGeo = new THREE.BoxGeometry(0.18, 0.12, 0.18);
      const beaconMat = new THREE.MeshStandardMaterial({
        color: 0x331111,
        emissive: 0x260c0c,
        emissiveIntensity: 1.5,
        roughness: 0.3,
      });
      const balizaA = new THREE.Mesh(beaconGeo, beaconMat);
      balizaA.position.set(0, plano.altoPiso - 0.28, 1.6);
      const balizaB = new THREE.Mesh(beaconGeo, beaconMat);
      balizaB.position.set(0, plano.altoPiso - 0.28, Math.max(2.0, largo - 1.6));
      balizaA.visible = false;
      balizaB.visible = false;
      scene.add(balizaA, balizaB);

      // Player character (chica.glb with AnimationMixer + procedural fallback)
      const playerRig = createPlayerCharacter();
      const chicaState = {
        pos: { x: 0, y: 0, z: 8.0 },
        giro: Math.PI,
        vel: 1.6,
      };
      playerRig.group.position.set(chicaState.pos.x, chicaState.pos.y, chicaState.pos.z);
      playerRig.group.rotation.y = chicaState.giro;
      scene.add(playerRig.group);

      // Navigation graph & NPCs (Leandro & Burgos)
      const grafo = GrafoNavegacion.desdePlano(plano);
      interface NpcEntity {
        npc: Npc;
        rig: ReturnType<typeof createProceduralCharacter>;
      }
      const npcs: NpcEntity[] = [];

      const requestNpcAI = async (targetNpc: Npc, mensajes: MensajeLLM[]) => {
        try {
          const resp = await fetch('/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ messages: mensajes }),
          });
          if (!resp.ok) {
            targetNpc.recibirRespuesta('');
            return;
          }
          const data = (await resp.json()) as { fallback?: boolean; text?: string };
          targetNpc.recibirRespuesta(data.fallback ? '' : data.text ?? '');
        } catch {
          targetNpc.recibirRespuesta('');
        }
      };

      const spawnNpc = (
        nombre: string,
        ruta: string[],
        desfaseX: number,
        bodyColor: number,
        hairColor: number
      ) => {
        const npc = new Npc(nombre, grafo, ruta, desfaseX);
        npc.alResponder((quien, texto) => {
          const col =
            quien === 'Leandro' ? '#80ff99' : quien === 'Burgos' ? '#ff9980' : '#ffffff';
          callbacksRef.current.onHudMessage(quien, texto, col);
        });
        if (hasDeepSeek) {
          npc.conectarIA((n, msgs) => {
            void requestNpcAI(n, msgs);
          });
        }
        const rig = createProceduralCharacter(bodyColor, hairColor);
        rig.group.position.set(npc.pos.x, npc.pos.y, npc.pos.z);
        rig.group.rotation.y = npc.yaw;
        scene.add(rig.group);
        npcs.push({ npc, rig });
      };

      spawnNpc(
        'Leandro',
        ['pasillo_1', 'pasillo_2', 'pasillo_3', 'pasillo_fondo'],
        -0.7,
        0x3fb359,
        0x231a15
      );
      spawnNpc(
        'Burgos',
        ['pasillo_fondo', 'pasillo_3', 'pasillo_2', 'pasillo_1', 'pasillo_entrada'],
        0.7,
        0xd95940,
        0x17171c
      );

      // Camera states matching CamaraLibre & CamaraOrbital
      let camaraActiva: CameraMode = 1;
      const freeCam = {
        pos: { x: 0, y: 1.7, z: 8.0 },
        yaw: -90,
        pitch: -10,
        roll: 0,
        vel: 4.0,
        sens: 0.16,
      };
      const orbitalCam = {
        objetivo: new THREE.Vector3(0, plano.altoPiso * 0.42, largo * 0.5),
        yaw: 35,
        pitch: 32,
        distancia: Math.max(xi + plano.profundidadAula, largo * 0.5) + 14.0,
        sens: 0.2,
      };

      let emergencia: EmergencyType = 'Ninguna';

      const emitSystemNotices = () => {
        callbacksRef.current.onHudMessage(
          'Sistema',
          'Gemelo digital 3D listo. Pulsa Enter o escribe abajo para hablar.',
          '#66e680'
        );
        callbacksRef.current.onHudMessage(
          'Sistema',
          hasDeepSeek
            ? 'DeepSeek conectado (IA de diálogo)'
            : 'Sin DEEPSEEK_API_KEY → respuestas por reglas',
          hasDeepSeek ? '#80ccff' : '#e6cc66'
        );
        callbacksRef.current.onHudMessage(
          'Sistema',
          'Chocas con muros, pupitres, bancas y armarios.',
          '#b3d9ff'
        );
      };
      emitSystemNotices();

      const activarSismo = () => {
        const ya = emergencia === 'Sismo';
        emergencia = 'Sismo';
        callbacksRef.current.onEmergencyChange('Sismo');
        if (!ya) {
          callbacksRef.current.onHudMessage(
            'Sistema',
            '¡Alarma sísmica! Evacuación.',
            '#ff5940'
          );
        }
        for (const e of npcs) e.npc.iniciarEvacuacion();
      };

      const activarIncendio = () => {
        const ya = emergencia === 'Incendio';
        emergencia = 'Incendio';
        callbacksRef.current.onEmergencyChange('Incendio');
        if (!ya) {
          callbacksRef.current.onHudMessage(
            'Sistema',
            '¡Incendio en el aula del este! Evacuación.',
            '#ff7326'
          );
        }
        for (const e of npcs) e.npc.iniciarEvacuacion();
      };

      const calmar = () => {
        if (emergencia === 'Ninguna') return;
        emergencia = 'Ninguna';
        callbacksRef.current.onEmergencyChange('Ninguna');
        callbacksRef.current.onHudMessage(
          'Sistema',
          'Fin de la emergencia. Pueden volver.',
          '#66e680'
        );
        for (const e of npcs) e.npc.terminarEmergencia();
      };

      const posicionJugador = () =>
        camaraActiva === 1 ? { ...freeCam.pos } : { ...chicaState.pos };

      const decirANpcs = (frase: string) => {
        const clean = frase.trim();
        if (!clean) return;
        callbacksRef.current.onHudMessage('Tú', clean, '#d9e6ff');
        const pos = posicionJugador();
        for (const e of npcs) e.npc.escuchar(clean, pos);

        const f = clean.toLowerCase();
        const esCalma =
          (f.includes('fin de') || f.includes('falsa') || f.includes('calma')) &&
          (f.includes('emergencia') ||
            f.includes('alarma') ||
            f.includes('incendio') ||
            f.includes('sismo') ||
            f.includes('fuego'));
        if (esCalma) {
          calmar();
        } else if (f.includes('incendio') || f.includes('fuego') || f.includes('llamas')) {
          activarIncendio();
        } else if (
          f.includes('sismo') ||
          f.includes('temblor') ||
          f.includes('terremoto') ||
          f.includes('alarma')
        ) {
          activarSismo();
        }
      };

      const setCameraMode = (mode: CameraMode) => {
        if (camaraActiva !== mode) {
          camaraActiva = mode;
          callbacksRef.current.onCameraChange(mode);
        }
      };

      const setShowRoof = (visible: boolean) => {
        edificio.techoGroup.visible = visible;
      };

      actionsRef.current = {
        sayToNpcs: decirANpcs,
        triggerSismo: activarSismo,
        triggerIncendio: activarIncendio,
        triggerCalma: calmar,
        setCameraMode,
        setShowRoof,
      };

      // Input tracking
      const keys = new Set<string>();
      let dragging = false;
      let dragButton = -1;
      let lastMouseX = 0;
      let lastMouseY = 0;

      const onKeyDown = (ev: KeyboardEvent) => {
        const tag = (ev.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') {
          if (ev.key === 'Escape') {
            ev.preventDefault();
            callbacksRef.current.onCancelChat();
          }
          return;
        }

        if (ev.key === 'Enter') {
          ev.preventDefault();
          callbacksRef.current.onOpenChat();
          return;
        }

        if (chatActiveRef.current) return;

        const code = ev.code;
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
          ev.preventDefault();
        }

        if (!ev.repeat) {
          if (code === 'Digit1' || code === 'Numpad1') setCameraMode(1);
          else if (code === 'Digit2' || code === 'Numpad2') setCameraMode(2);
          else if (code === 'Digit3' || code === 'Numpad3') setCameraMode(3);
          else if (code === 'KeyE') activarSismo();
          else if (code === 'KeyF') activarIncendio();
          else if (code === 'KeyR') calmar();
        }

        keys.add(code);
      };

      const onKeyUp = (ev: KeyboardEvent) => {
        keys.delete(ev.code);
      };

      const canvasEl = renderer.domElement;
      const onPointerDown = (ev: PointerEvent) => {
        if (chatActiveRef.current) return;
        dragging = true;
        dragButton = ev.button;
        lastMouseX = ev.clientX;
        lastMouseY = ev.clientY;
        canvasEl.setPointerCapture(ev.pointerId);
      };

      const onPointerMove = (ev: PointerEvent) => {
        if (!dragging || chatActiveRef.current) return;
        const dx = ev.clientX - lastMouseX;
        const dy = ev.clientY - lastMouseY;
        lastMouseX = ev.clientX;
        lastMouseY = ev.clientY;

        if (camaraActiva === 1) {
          if (dragButton === 1) {
            freeCam.roll += dx * freeCam.sens;
          } else {
            freeCam.yaw += dx * freeCam.sens;
            freeCam.pitch = THREE.MathUtils.clamp(
              freeCam.pitch - dy * freeCam.sens,
              -89,
              89
            );
          }
        } else if (camaraActiva === 3) {
          orbitalCam.yaw += dx * orbitalCam.sens;
          orbitalCam.pitch = THREE.MathUtils.clamp(
            orbitalCam.pitch + dy * orbitalCam.sens,
            8,
            80
          );
        }
      };

      const onPointerUp = (ev: PointerEvent) => {
        dragging = false;
        dragButton = -1;
        if (canvasEl.hasPointerCapture(ev.pointerId)) {
          canvasEl.releasePointerCapture(ev.pointerId);
        }
      };

      const onWheel = (ev: WheelEvent) => {
        if (chatActiveRef.current || camaraActiva !== 3) return;
        ev.preventDefault();
        const delta = Math.sign(ev.deltaY) * -1.6;
        orbitalCam.distancia = THREE.MathUtils.clamp(orbitalCam.distancia - delta, 6, 90);
      };

      const onContextMenu = (ev: MouseEvent) => ev.preventDefault();

      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      canvasEl.addEventListener('pointerdown', onPointerDown);
      canvasEl.addEventListener('pointermove', onPointerMove);
      canvasEl.addEventListener('pointerup', onPointerUp);
      canvasEl.addEventListener('wheel', onWheel, { passive: false });
      canvasEl.addEventListener('contextmenu', onContextMenu);

      const onResize = () => {
        if (!container) return;
        const w = container.clientWidth;
        const h = Math.max(1, container.clientHeight);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      };
      const resizeObserver = new ResizeObserver(onResize);
      resizeObserver.observe(container);

      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }

      // Main simulation & rendering loop
      let frameId = 0;
      let stopped = false;
      let prevTime = performance.now() * 0.001;
      let accumulator = 0;
      const SIM_DT = 1 / 60;

      const updateFreeCamera = (dt: number) => {
        const keyTurn = 70 * dt;
        if (keys.has('ArrowLeft')) freeCam.yaw -= keyTurn;
        if (keys.has('ArrowRight')) freeCam.yaw += keyTurn;
        if (keys.has('ArrowUp')) freeCam.pitch += keyTurn;
        if (keys.has('ArrowDown')) freeCam.pitch -= keyTurn;
        freeCam.pitch = THREE.MathUtils.clamp(freeCam.pitch, -89, 89);

        if (keys.has('KeyZ')) freeCam.roll -= keyTurn;
        if (keys.has('KeyC')) freeCam.roll += keyTurn;

        const yr = THREE.MathUtils.degToRad(freeCam.yaw);
        const pr = THREE.MathUtils.degToRad(freeCam.pitch);
        _vA.set(Math.cos(yr) * Math.cos(pr), Math.sin(pr), Math.sin(yr) * Math.cos(pr)).normalize();
        _vB.crossVectors(_vA, _vUp);
        if (_vB.lengthSq() < 1e-8) _vB.set(1, 0, 0);
        _vB.normalize();

        let v = freeCam.vel * dt;
        if (keys.has('ShiftLeft') || keys.has('ShiftRight')) v *= 3.0;

        _vC.set(0, 0, 0);
        if (keys.has('KeyW')) _vC.addScaledVector(_vA, v);
        if (keys.has('KeyS')) _vC.addScaledVector(_vA, -v);
        if (keys.has('KeyD')) _vC.addScaledVector(_vB, v);
        if (keys.has('KeyA')) _vC.addScaledVector(_vB, -v);
        if (keys.has('Space')) _vC.y += v;
        if (keys.has('ControlLeft') || keys.has('ControlRight')) _vC.y -= v;

        const destino = {
          x: freeCam.pos.x + _vC.x,
          y: freeCam.pos.y + _vC.y,
          z: freeCam.pos.z + _vC.z,
        };
        const resolved = deslizar(edificio.colisiones, freeCam.pos, destino, 0.3, 1.45, 0.3);
        freeCam.pos.x = resolved.x;
        freeCam.pos.y = Math.max(0.35, resolved.y);
        freeCam.pos.z = resolved.z;
      };

      const updateOrbitalCamera = (dt: number) => {
        const manual =
          dragging ||
          keys.has('KeyA') ||
          keys.has('KeyD') ||
          keys.has('KeyW') ||
          keys.has('KeyS') ||
          keys.has('ArrowLeft') ||
          keys.has('ArrowRight') ||
          keys.has('ArrowUp') ||
          keys.has('ArrowDown') ||
          keys.has('KeyQ') ||
          keys.has('ControlLeft');
        if (!manual) orbitalCam.yaw += 10 * dt;

        const paso = 55 * dt;
        if (keys.has('KeyA') || keys.has('ArrowLeft')) orbitalCam.yaw -= paso;
        if (keys.has('KeyD') || keys.has('ArrowRight')) orbitalCam.yaw += paso;
        if (keys.has('KeyW') || keys.has('ArrowUp')) orbitalCam.pitch += paso;
        if (keys.has('KeyS') || keys.has('ArrowDown')) orbitalCam.pitch -= paso;
        if (keys.has('KeyQ')) orbitalCam.distancia += 8 * dt;
        if (keys.has('ControlLeft')) orbitalCam.distancia -= 8 * dt;

        orbitalCam.pitch = THREE.MathUtils.clamp(orbitalCam.pitch, 8, 80);
        orbitalCam.distancia = THREE.MathUtils.clamp(orbitalCam.distancia, 6, 90);
      };

      const stepSimulation = (dt: number) => {
        if (camaraActiva === 2 && !chatActiveRef.current) {
          if (keys.has('KeyA')) chicaState.giro += 2.0 * dt;
          if (keys.has('KeyD')) chicaState.giro -= 2.0 * dt;
          const fx = Math.sin(chicaState.giro);
          const fz = Math.cos(chicaState.giro);
          const dest = { ...chicaState.pos };
          const wDown = keys.has('KeyW');
          const sDown = keys.has('KeyS');
          if (wDown) {
            dest.x += fx * chicaState.vel * dt;
            dest.z += fz * chicaState.vel * dt;
          }
          if (sDown) {
            dest.x -= fx * chicaState.vel * dt;
            dest.z -= fz * chicaState.vel * dt;
          }
          chicaState.pos = deslizar(edificio.colisiones, chicaState.pos, dest, 0.22, 0.0, 1.7);
          playerRig.group.position.set(chicaState.pos.x, chicaState.pos.y, chicaState.pos.z);
          playerRig.group.rotation.y = chicaState.giro;
          playerRig.setMoving(wDown || sDown, dt);
        } else {
          playerRig.setMoving(false, dt);
        }

        for (const e of npcs) {
          e.npc.actualizar(dt);
          e.rig.group.position.set(e.npc.pos.x, e.npc.pos.y, e.npc.pos.z);
          e.rig.group.rotation.y = e.npc.yaw;
          e.rig.updateAnimation(dt, e.npc.velocidad);
        }
      };

      const afterDraw = (cb: () => void) => {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (!gl.fenceSync) {
          frameId = window.setTimeout(cb, 80);
          return;
        }
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (stopped) return;
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      };

      const tick = () => {
        if (stopped) return;
        const now = performance.now() * 0.001;
        let dtFrame = now - prevTime;
        prevTime = now;
        if (dtFrame > 0.25) dtFrame = 0.25;
        if (dtFrame < 0) dtFrame = 0.016;
        accumulator += dtFrame;

        if (!chatActiveRef.current) {
          if (camaraActiva === 1) updateFreeCamera(dtFrame);
          else if (camaraActiva === 3) updateOrbitalCamera(dtFrame);
        }

        while (accumulator >= SIM_DT) {
          stepSimulation(SIM_DT);
          accumulator -= SIM_DT;
        }

        // Apply active camera transform
        if (camaraActiva === 1) {
          const yr = THREE.MathUtils.degToRad(freeCam.yaw);
          const pr = THREE.MathUtils.degToRad(freeCam.pitch);
          const rr = THREE.MathUtils.degToRad(freeCam.roll);
          camera.position.set(freeCam.pos.x, freeCam.pos.y, freeCam.pos.z);
          _vA.set(Math.cos(yr) * Math.cos(pr), Math.sin(pr), Math.sin(yr) * Math.cos(pr)).normalize();
          _vB.addVectors(camera.position, _vA);
          _mLook.lookAt(camera.position, _vB, _vUp);
          _qLook.setFromRotationMatrix(_mLook);
          _qRoll.setFromAxisAngle(_vA, rr);
          camera.quaternion.copy(_qLook).premultiply(_qRoll);
        } else if (camaraActiva === 2) {
          const fx = Math.sin(chicaState.giro);
          const fz = Math.cos(chicaState.giro);
          camera.position.set(
            chicaState.pos.x - fx * 3.0,
            chicaState.pos.y + 2.2,
            chicaState.pos.z - fz * 3.0
          );
          _vA.set(chicaState.pos.x, chicaState.pos.y + 1.2, chicaState.pos.z);
          camera.lookAt(_vA);
        } else {
          const yr = THREE.MathUtils.degToRad(orbitalCam.yaw);
          const pr = THREE.MathUtils.degToRad(orbitalCam.pitch);
          camera.position.set(
            orbitalCam.objetivo.x + orbitalCam.distancia * Math.cos(pr) * Math.sin(yr),
            orbitalCam.objetivo.y + orbitalCam.distancia * Math.sin(pr),
            orbitalCam.objetivo.z + orbitalCam.distancia * Math.cos(pr) * Math.cos(yr)
          );
          camera.lookAt(orbitalCam.objetivo);
        }

        // Dynamic lighting, sky, fire, beacons & earthquake shake
        if (emergencia === 'Incendio') {
          const p = 0.5 + 0.5 * Math.sin(now * 11.0);
          _colA.copy(_colFireA).lerp(_colFireB, p);
          (scene.background as THREE.Color).copy(_colA);
          (scene.fog as THREE.Fog).color.copy(_colA);
          sunLight.color.copy(_colLuzFireA).lerp(_colLuzFireB, p);
          sunLight.position.set(6, 18, 14);
          fireGroup.visible = true;
          fireLightA.intensity = 10 + 5 * p;
          fireLightB.intensity = 9 + 5 * (1 - p);
          fireLightC.intensity = 8 + 4 * p;
          for (const cluster of fireClusters) {
            for (let i = 0; i < 3; i++) {
              const s = 0.82 + 0.22 * Math.sin(now * (7 + i) + i * 1.7 + cluster.phase);
              const wScale = (1.6 + 0.35 * i) * cluster.scale;
              const hScale = s * (1.25 - 0.28 * i) * cluster.scale;
              cluster.cones[i].position.y = 0.05 * i;
              cluster.cones[i].rotation.y = now * (1.4 + 0.4 * i) + cluster.phase;
              cluster.cones[i].scale.set(wScale, hScale, wScale);
            }
          }
        } else if (emergencia === 'Sismo') {
          const p = 0.5 + 0.5 * Math.sin(now * 8.0);
          _colA.copy(_colClearNormal).lerp(_colSismoRed, 0.35 * p);
          (scene.background as THREE.Color).copy(_colA);
          (scene.fog as THREE.Fog).color.copy(_colA);
          sunLight.color.copy(_colLuzNormal);
          sunLight.position.set(14, 28, 12);
          fireGroup.visible = false;
          fireLightA.intensity = 0;
          fireLightB.intensity = 0;
          fireLightC.intensity = 0;

          // Camera shake
          camera.position.x += Math.sin(now * 27.0) * 0.05;
          camera.position.y += Math.cos(now * 41.0) * 0.03;
          camera.position.z += Math.sin(now * 17.0) * 0.02;
          camera.rotateZ(Math.sin(now * 23.0) * 0.012);
        } else {
          (scene.background as THREE.Color).copy(_colClearNormal);
          (scene.fog as THREE.Fog).color.copy(_colClearNormal);
          sunLight.color.copy(_colLuzNormal);
          sunLight.position.set(14, 28, 12);
          fireGroup.visible = false;
          fireLightA.intensity = 0;
          fireLightB.intensity = 0;
          fireLightC.intensity = 0;
        }

        if (emergencia !== 'Ninguna') {
          const pulso = 0.5 + 0.5 * Math.sin(now * 14.0);
          _colB.copy(emergencia === 'Incendio' ? _colBeaconFire : _colBeaconSismo);
          beaconMat.color.copy(_colBeaconOff).lerp(_colB, pulso);
          beaconMat.emissive.copy(_colBeaconOff).lerp(_colB, pulso);
          beaconMat.emissiveIntensity = 0.8 + 1.8 * pulso;
          balizaA.visible = true;
          balizaB.visible = true;
        } else {
          balizaA.visible = false;
          balizaB.visible = false;
        }

        renderer.render(scene, camera);

        if (isSoftwareGl) {
          afterDraw(tick);
        } else {
          frameId = requestAnimationFrame(tick);
        }
      };

      if (isSoftwareGl) {
        frameId = window.setTimeout(tick, 0);
      } else {
        frameId = requestAnimationFrame(tick);
      }

      return () => {
        stopped = true;
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        resizeObserver.disconnect();
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
        canvasEl.removeEventListener('pointerdown', onPointerDown);
        canvasEl.removeEventListener('pointermove', onPointerMove);
        canvasEl.removeEventListener('pointerup', onPointerUp);
        canvasEl.removeEventListener('wheel', onWheel);
        canvasEl.removeEventListener('contextmenu', onContextMenu);

        for (const e of npcs) e.rig.dispose();
        playerRig.dispose();
        edificio.dispose();
        flameGeos.forEach((g) => g.dispose());
        flameMats.forEach((m) => m.dispose());
        beaconGeo.dispose();
        beaconMat.dispose();
        envRT.dispose();
        renderer.dispose();
        if (canvasEl.parentElement === container) {
          container.removeChild(canvasEl);
        }
      };
    }, [medidas, hasDeepSeek]);

    return <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />;
  }
);
