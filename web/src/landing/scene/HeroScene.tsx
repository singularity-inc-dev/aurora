
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import { AdditiveBlending, BufferAttribute, BufferGeometry, ShaderMaterial, Vector2 } from "three";
import { targetProgress } from "../scroll-state";
import { setupScroll } from "./scroll";
import { FRAGMENT, VERTEX } from "./shaders";
import { buildTargetsAsync, type Targets } from "./targets";

export type SceneProps = {
  reducedMotion: boolean;
  onReady: () => void;
  onContextLost: () => void;
  onContextRestored: () => void;
};

const DESKTOP_COUNT = 42_000;
const MOBILE_COUNT = 16_000;
const MIN_COUNT = 5_000;
const FPS_FLOOR = 50;
const WARMUP_SECONDS = 2; // shader warm-up and first uploads are not representative
const STATIC_TIME = 17; // seconds into the aurora used for the single reduced-motion frame

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function isMobile() {
  return (
    Math.min(window.innerWidth, window.innerHeight) < 600 ||
    (window.matchMedia("(pointer: coarse)").matches && window.innerWidth < 1100)
  );
}

type SceneData = { targets: Targets; mobile: boolean };

function Particles({ reducedMotion, onReady, data }: Pick<SceneProps, "reducedMotion" | "onReady"> & { data: SceneData }) {
  const gl = useThree((s) => s.gl);
  const viewport = useThree((s) => s.viewport);
  const invalidate = useThree((s) => s.invalidate);
  const setFrameloop = useThree((s) => s.setFrameloop);
  const { targets: t, mobile } = data;

  const { geometry, material, total } = useMemo(() => {
    const count = t.count;
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(t.aurora, 3));
    g.setAttribute("aLogo", new BufferAttribute(t.logo, 3));
    g.setAttribute("aNote", new BufferAttribute(t.note, 3));
    g.setAttribute("aSky", new BufferAttribute(t.sky, 3));
    g.setAttribute("aCheck", new BufferAttribute(t.check, 3));
    g.setAttribute("aSeed", new BufferAttribute(t.seed, 4));
    g.setDrawRange(0, count);
    const m = new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uProgress: { value: 0 },
        uView: { value: new Vector2(10, 6) },
        uShapeOffset: { value: new Vector2() },
        uShapeScale: { value: 4 },
        uPointer: { value: new Vector2(99, 99) },
        uPointerOn: { value: 0 },
        uPixelRatio: { value: 1 },
        uSizeMul: { value: mobile ? 1.15 : 1 },
        uAlphaMul: { value: 1 },
        uDesk: { value: 1 },
      },
    });
    return { geometry: g, material: m, total: count };
  }, [t, mobile]);

  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  const s = useRef({
    time: reducedMotion ? STATIC_TIME : 0,
    progress: 0,
    px: 0,
    py: 0,
    tx: 0,
    ty: 0,
    ptrOn: 0,
    ptrTarget: 0,
    count: total,
    halved: 0,
    acc: 0,
    frames: 0,
    secs: 0,
    slow: 0,
    shown: 0,
  });

  // Where the shapes sit: right of the copy on wide screens, above it on narrow ones.
  useEffect(() => {
    const u = material.uniforms;
    const w = viewport.width;
    const h = viewport.height;
    const desk = smoothstep(0.9, 1.3, w / h);
    const scale = Math.min(0.28 * h + (0.62 * h - 0.28 * h) * desk, (0.7 * w) / 0.9);
    u.uView!.value.set(w, h);
    u.uShapeScale!.value = scale;
    u.uShapeOffset!.value.set(desk * 0.25 * w, (1 - desk) * 0.27 * h);
    u.uDesk!.value = desk;
    u.uPixelRatio!.value = gl.getPixelRatio();
    u.uAlphaMul!.value = 1 - (1 - desk) * 0.2;
    if (reducedMotion) invalidate(2);
  }, [viewport.width, viewport.height, material, gl, reducedMotion, invalidate]);

  // Pointer (fine pointers only) and scroll wiring.
  useEffect(() => {
    if (reducedMotion) return;
    const fine = window.matchMedia("(pointer: fine)").matches;
    const onMove = (e: PointerEvent) => {
      if (!fine) return;
      s.current.tx = (e.clientX / window.innerWidth) * 2 - 1;
      s.current.ty = -((e.clientY / window.innerHeight) * 2 - 1);
      s.current.ptrTarget = 1;
    };
    const onLeave = () => {
      s.current.ptrTarget = 0;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    const stopScroll = setupScroll();
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      stopScroll();
    };
  }, [reducedMotion]);

  // Pause when the tab is hidden or the canvas is off-screen.
  useEffect(() => {
    if (reducedMotion) return;
    let tabVisible = !document.hidden;
    let inView = true;
    const apply = () => {
      const run = tabVisible && inView;
      // GSAP's ticker requests a frame every tick on its own, so it sleeps with the render loop.
      setFrameloop(run ? "always" : "never");
    };
    const onVisibility = () => {
      tabVisible = !document.hidden;
      apply();
    };
    const io = new IntersectionObserver(([entry]) => {
      inView = !!entry?.isIntersecting;
      apply();
    });
    io.observe(gl.domElement);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [reducedMotion, gl, setFrameloop]);

  useEffect(() => {
    gl.domElement.dataset.points = String(total);
  }, [gl, total]);

  // One static frame for reduced motion.
  useEffect(() => {
    if (reducedMotion) invalidate(2);
  }, [reducedMotion, invalidate]);

  useFrame((_, delta) => {
    const st = s.current;
    const u = material.uniforms;

    if (!reducedMotion) {
      const dt = Math.min(delta, 0.05);
      st.time += dt;
      const target = targetProgress();
      st.progress += (target - st.progress) * (1 - Math.exp(-dt * 2.4));
      if (Math.abs(target - st.progress) < 0.0005) st.progress = target;
      const k = 1 - Math.exp(-dt * 5);
      st.px += (st.tx - st.px) * k;
      st.py += (st.ty - st.py) * k;
      st.ptrOn += (st.ptrTarget - st.ptrOn) * k;
      u.uPointer!.value.set((st.px * viewport.width) / 2, (st.py * viewport.height) / 2);
      u.uPointerOn!.value = st.ptrOn;

      // Frame-time guard: if the last second averaged under 45 fps, halve the point count (at most twice).
      st.acc += delta;
      st.frames++;
      if (st.acc >= 1) {
        const fps = st.frames / st.acc;
        st.acc = 0;
        st.frames = 0;
        st.secs++;
        gl.domElement.dataset.fps = String(Math.round(fps));
        // Two slow seconds in a row after warm-up: halve the point count (at most twice).
        if (st.secs > WARMUP_SECONDS) st.slow = fps < FPS_FLOOR ? st.slow + 1 : 0;
        if (st.slow >= 2 && st.halved < 2 && st.count / 2 >= MIN_COUNT) {
          st.count = Math.floor(st.count / 2);
          st.halved++;
          st.secs = WARMUP_SECONDS - 1;
          st.slow = 0;
          geometry.setDrawRange(0, st.count);
          u.uSizeMul!.value *= 1.22;
          gl.domElement.dataset.points = String(st.count);
        }
      }
    }

    u.uTime!.value = st.time;
    u.uProgress!.value = st.progress;

    if (++st.shown === 2) onReady();
  });

  return <points geometry={geometry} material={material} frustumCulled={false} />;
}

export default function HeroScene({ reducedMotion, onReady, onContextLost, onContextRestored }: SceneProps) {
  const [data, setData] = useState<SceneData | null>(null);

  // Build the particle buffers in small slices first, then mount the canvas in a separate task.
  useEffect(() => {
    let cancelled = false;
    const mobile = isMobile();
    buildTargetsAsync(mobile ? MOBILE_COUNT : DESKTOP_COUNT).then((targets) => {
      if (!cancelled) setData({ targets, mobile });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!data) return null;

  return (
    <Canvas
      dpr={[1, 1.25]}
      flat
      frameloop={reducedMotion ? "demand" : "always"}
      camera={{ position: [0, 0, 10], fov: 40, near: 1, far: 30 }}
      gl={{ antialias: false, alpha: true, powerPreference: "high-performance", stencil: false, depth: false }}
      resize={{ scroll: false, debounce: { scroll: 50, resize: 120 } }}
      style={{ position: "absolute", inset: 0 }}
      onCreated={({ gl }) => {
        gl.setClearColor(0x000000, 0);
        gl.domElement.addEventListener("webglcontextlost", (e) => {
          e.preventDefault();
          onContextLost();
        });
        gl.domElement.addEventListener("webglcontextrestored", onContextRestored);
      }}
    >
      <Particles reducedMotion={reducedMotion} onReady={onReady} data={data} />
    </Canvas>
  );
}
