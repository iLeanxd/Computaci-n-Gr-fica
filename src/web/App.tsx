import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Flame,
  MessageSquare,
  Mic,
  MicOff,
  Send,
  ShieldCheck,
} from 'lucide-react';
import {
  PavilionViewport,
  type CameraMode,
  type EmergencyType,
  type HudLogMessage,
  type PavilionController,
} from './scene/PavilionViewport';

const MAX_MESSAGES = 8;

export function App() {
  const controllerRef = useRef<PavilionController>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const msgCounterRef = useRef(0);

  const [ready, setReady] = useState(false);
  const [medidas, setMedidas] = useState<Record<string, number>>({});
  const [hasDeepSeek, setHasDeepSeek] = useState(false);

  const [cameraMode, setCameraMode] = useState<CameraMode>(1);
  const [emergency, setEmergency] = useState<EmergencyType>('Ninguna');
  const [showRoof, setShowRoof] = useState(true);
  const [dockExpanded, setDockExpanded] = useState(true);

  const [chatActive, setChatActive] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [messages, setMessages] = useState<HudLogMessage[]>([]);

  const [micActive, setMicActive] = useState(false);
  const [micSpeaking, setMicSpeaking] = useState(false);
  const micCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch('/api/status').then((r) => r.json()).catch(() => ({ hasDeepSeek: false })),
      fetch('/api/building-config').then((r) => r.json()).catch(() => ({ medidas: {} })),
    ]).then(([statusData, cfgData]) => {
      if (cancelled) return;
      setHasDeepSeek(Boolean(statusData?.hasDeepSeek));
      setMedidas(cfgData?.medidas ?? {});
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Fade out HUD chat messages after 18s (matching HudChat.cpp)
  useEffect(() => {
    const id = window.setInterval(() => {
      setMessages((prev) =>
        prev
          .map((m) => ({ ...m, ttl: m.ttl - 0.5 }))
          .filter((m) => m.ttl > 0)
      );
    }, 500);
    return () => window.clearInterval(id);
  }, []);

  const handleHudMessage = useCallback((who: string, text: string, color: string) => {
    msgCounterRef.current += 1;
    const entry: HudLogMessage = {
      id: msgCounterRef.current,
      who,
      text,
      color,
      ttl: 18,
    };
    setMessages((prev) => [...prev.slice(-(MAX_MESSAGES - 1)), entry]);
  }, []);

  const handleOpenChat = useCallback(() => {
    setDockExpanded(true);
    setChatActive(true);
    window.setTimeout(() => inputRef.current?.focus(), 0);
  }, []);

  const handleCancelChat = useCallback(() => {
    setChatActive(false);
    setChatInput('');
    inputRef.current?.blur();
  }, []);

  const handleSubmitChat = (ev: React.FormEvent) => {
    ev.preventDefault();
    const text = chatInput.trim();
    if (text) {
      controllerRef.current?.sayToNpcs(text);
    }
    setChatInput('');
    setChatActive(false);
    inputRef.current?.blur();
  };

  const startMic = useCallback(async () => {
    if (micCleanupRef.current) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const ctx = new AudioContext();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const timer = window.setInterval(() => {
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) {
          const v = (data[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / data.length);
        setMicSpeaking(rms > 0.08);
      }, 120);

      // Optional browser Web Speech API transcription to talk to NPCs by voice
      type SpeechRecognitionCtor = new () => {
        lang: string;
        continuous: boolean;
        interimResults: boolean;
        onresult: ((ev: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
        onerror: ((ev: { error: string }) => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
      const win = window as unknown as {
        SpeechRecognition?: SpeechRecognitionCtor;
        webkitSpeechRecognition?: SpeechRecognitionCtor;
      };
      const RecCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
      let recognition: InstanceType<SpeechRecognitionCtor> | null = null;
      let micStopped = false;

      if (RecCtor) {
        try {
          recognition = new RecCtor();
          recognition.lang = 'es-PE';
          recognition.continuous = true;
          recognition.interimResults = false;
          recognition.onresult = (ev) => {
            for (let i = ev.resultIndex; i < ev.results.length; i++) {
              const res = ev.results[i];
              if (res.isFinal && res[0]?.transcript) {
                const spoken = res[0].transcript.trim();
                if (spoken) {
                  controllerRef.current?.sayToNpcs(spoken);
                }
              }
            }
          };
          recognition.onerror = () => {
            // Keep RMS meter alive even if speech recognition is unavailable offline
          };
          recognition.onend = () => {
            if (!micStopped && recognition) {
              try {
                recognition.start();
              } catch {
                // ignore restart race
              }
            }
          };
          recognition.start();
        } catch {
          recognition = null;
        }
      }

      micCleanupRef.current = () => {
        micStopped = true;
        window.clearInterval(timer);
        if (recognition) {
          try {
            recognition.onend = null;
            recognition.stop();
          } catch {
            // ignore
          }
        }
        stream.getTracks().forEach((t) => t.stop());
        void ctx.close();
      };
      setMicActive(true);
      handleHudMessage(
        'Sistema',
        recognition
          ? 'Micrófono activo. Puedes hablar directamente a Leandro y Burgos.'
          : 'Micrófono activo (medidor de audio listo).',
        '#66e680'
      );
    } catch {
      handleHudMessage(
        'Sistema',
        'Permiso de micrófono denegado o no disponible. Usa Enter para escribir.',
        '#f2b34c'
      );
    }
  }, [handleHudMessage]);

  const toggleMic = async () => {
    if (micActive) {
      micCleanupRef.current?.();
      micCleanupRef.current = null;
      setMicActive(false);
      setMicSpeaking(false);
      return;
    }
    await startMic();
  };

  useEffect(() => {
    if (!ready) return;
    navigator.permissions
      ?.query({ name: 'microphone' as PermissionName })
      .then((status) => {
        if (status.state === 'granted') {
          void startMic();
        }
      })
      .catch(() => {
        // Ignore browsers without permissions.query for microphone
      });
  }, [ready, startMic]);

  useEffect(() => {
    return () => {
      micCleanupRef.current?.();
    };
  }, []);

  const cameraLabel =
    cameraMode === 1
      ? 'CAM 1 · Libre'
      : cameraMode === 2
        ? 'CAM 2 · Personaje'
        : 'CAM 3 · Orbital';

  return (
    <div className="relative w-full h-full overflow-hidden bg-slate-950">
      {/* 3D WebGL Viewport */}
      {ready && (
        <PavilionViewport
          ref={controllerRef}
          medidas={medidas}
          hasDeepSeek={hasDeepSeek}
          chatActive={chatActive}
          onCameraChange={setCameraMode}
          onEmergencyChange={setEmergency}
          onHudMessage={handleHudMessage}
          onOpenChat={handleOpenChat}
          onCancelChat={handleCancelChat}
        />
      )}

      {/* Top-Left Title & Emergency Status */}
      <div className="pointer-events-none absolute top-4 left-4 flex flex-col gap-2 max-w-xl">
        <div className="inline-flex items-center gap-2.5 self-start rounded-lg border border-slate-700/80 bg-slate-900/90 px-3.5 py-2 text-xs font-medium text-slate-100 shadow-lg">
          <span className="font-semibold tracking-tight text-sky-300">
            Escuela de Informática · Proyecto U3
          </span>
          <span className="text-slate-500">|</span>
          <span className="text-slate-300">Gemelo Digital 3D</span>
        </div>

        {emergency !== 'Ninguna' && (
          <div
            className={`inline-flex items-center gap-2 self-start rounded-lg border px-3.5 py-2 text-sm font-semibold shadow-lg ${
              emergency === 'Incendio'
                ? 'border-orange-500/80 bg-orange-950/92 text-orange-200'
                : 'border-red-500/80 bg-red-950/92 text-red-200'
            }`}
          >
            {emergency === 'Incendio' ? (
              <Flame className="h-4 w-4 text-orange-400 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-red-400 shrink-0" />
            )}
            <span>
              {emergency === 'Incendio'
                ? 'INCENDIO — hay fuego en el aula. Sal a la zona segura'
                : 'SISMO — evacuar a la zona segura, frente a la puerta'}
            </span>
          </div>
        )}
      </div>

      {/* Top-Right Camera & Mic Indicator */}
      <div className="pointer-events-none absolute top-4 right-4 flex items-center gap-2">
        <button
          type="button"
          onClick={toggleMic}
          className={`pointer-events-auto inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium shadow-lg transition-colors ${
            micActive
              ? micSpeaking
                ? 'border-emerald-500/80 bg-emerald-950/90 text-emerald-200'
                : 'border-slate-600 bg-slate-900/90 text-slate-200'
              : 'border-slate-700/80 bg-slate-900/90 text-slate-400 hover:text-slate-200'
          }`}
          title="Alternar monitoreo de micrófono"
        >
          {micActive ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
          <span>
            {micActive
              ? micSpeaking
                ? 'MIC: hablando...'
                : 'MIC: escuchando'
              : 'MIC: off'}
          </span>
        </button>

        <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/90 px-3 py-1.5 text-xs font-semibold text-sky-100 shadow-lg">
          <Camera className="h-3.5 w-3.5 text-sky-400" />
          <span>{cameraLabel}</span>
        </div>
      </div>

      {/* Bottom-Left Fading Chat Feed */}
      <div className="pointer-events-none absolute bottom-24 left-4 flex w-[min(460px,calc(100vw-2rem))] flex-col gap-1">
        {messages.map((m) => (
          <div
            key={m.id}
            className="rounded-md bg-slate-950/85 px-2.5 py-1 text-xs leading-snug shadow"
            style={{
              color: m.color,
              opacity: Math.min(1, m.ttl / 3),
            }}
          >
            <span className="font-semibold">[{m.who}]</span> {m.text}
          </div>
        ))}
      </div>

      {/* Collapsible Bottom Control Dock */}
      <div className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 flex flex-col items-center w-[min(940px,94vw)]">
        <button
          type="button"
          onClick={() => setDockExpanded((v) => !v)}
          className="pointer-events-auto mb-1.5 inline-flex items-center gap-1.5 rounded-md border border-slate-700/80 bg-slate-900/92 px-3 py-1 text-[11px] font-medium text-slate-300 hover:text-white shadow"
        >
          {dockExpanded ? (
            <>
              <ChevronDown className="h-3.5 w-3.5" />
              <span>Ocultar controles</span>
            </>
          ) : (
            <>
              <ChevronUp className="h-3.5 w-3.5" />
              <span>Mostrar controles</span>
            </>
          )}
        </button>

        {dockExpanded && (
          <div className="pointer-events-auto w-full rounded-xl border border-slate-700/85 bg-slate-900/94 p-2.5 shadow-2xl flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {/* Camera Switcher */}
              <div className="flex items-center gap-1">
                {(
                  [
                    [1, '1 Libre'],
                    [2, '2 Seguir'],
                    [3, '3 Orbital'],
                  ] as const
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => controllerRef.current?.setCameraMode(mode)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                      cameraMode === mode
                        ? 'bg-sky-600 text-white'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Emergency & Roof Controls */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => controllerRef.current?.triggerSismo()}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    emergency === 'Sismo'
                      ? 'bg-red-600 text-white'
                      : 'bg-slate-800 text-red-300 hover:bg-red-950'
                  }`}
                >
                  <AlertTriangle className="h-3.5 w-3.5" />
                  <span>E Sismo</span>
                </button>
                <button
                  type="button"
                  onClick={() => controllerRef.current?.triggerIncendio()}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    emergency === 'Incendio'
                      ? 'bg-orange-600 text-white'
                      : 'bg-slate-800 text-orange-300 hover:bg-orange-950'
                  }`}
                >
                  <Flame className="h-3.5 w-3.5" />
                  <span>F Incendio</span>
                </button>
                <button
                  type="button"
                  onClick={() => controllerRef.current?.triggerCalma()}
                  className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2.5 py-1 text-xs font-medium text-emerald-300 hover:bg-emerald-950 transition-colors"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>R Calma</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = !showRoof;
                    setShowRoof(next);
                    controllerRef.current?.setShowRoof(next);
                  }}
                  className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700 transition-colors"
                  title="Mostrar u ocultar el techo para ver las aulas"
                >
                  {showRoof ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                  <span>Techo</span>
                </button>
              </div>
            </div>

            {/* Chat Input & Controls Hint */}
            <form onSubmit={handleSubmitChat} className="flex items-center gap-2">
              <div className="relative flex-1">
                <MessageSquare className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                <input
                  ref={inputRef}
                  type="text"
                  maxLength={160}
                  value={chatInput}
                  onFocus={() => setChatActive(true)}
                  onBlur={() => setChatActive(false)}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Pulsa Enter o escribe para hablar con Leandro / Burgos (ej. 'Hola Leandro', 'sismo', 'incendio', 'falsa alarma')..."
                  className="w-full rounded-md border border-slate-700 bg-slate-950 pl-8 pr-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-md bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500 transition-colors"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Enviar</span>
              </button>
            </form>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 px-0.5">
              <span>
                {cameraMode === 1
                  ? 'WASD mover · Espacio/Ctrl subir/bajar · Shift correr · Arrastrar/Flechas mirar · Z/C roll'
                  : cameraMode === 2
                    ? 'W/S caminar · A/D girar personaje (chica.glb) · Colisiones activas'
                    : 'Arrastrar/WASD/Flechas orbitar · Rueda/Q/Ctrl zoom'}
              </span>
              <span>Enter chat · 1/2/3 cámaras · E/F/R emergencias</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
