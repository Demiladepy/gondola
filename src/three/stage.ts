/**
 * One small render loop per canvas: sizes to its box, caps pixel ratio, pauses when the tab is hidden or the
 * canvas is scrolled away, and cleans up the GL context on unmount. Both 3D scenes run through this.
 */
import { AmbientLight, DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, WebGLRenderer } from 'three';

export interface Stage {
  scene: Scene;
  camera: PerspectiveCamera;
  renderer: WebGLRenderer;
  /** Draw one frame now (used when motion is reduced and the loop is off). */
  draw(): void;
  /** Stop drawing (e.g. while the page is busy loading what comes next). */
  pause(on: boolean): void;
  dispose(): void;
}

export function reducedMotion() {
  return typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function makeStage(
  canvas: HTMLCanvasElement,
  { fov = 35, onFrame }: { fov?: number; onFrame: (dt: number, t: number, w: number, h: number) => void },
): Stage {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setClearColor(0x000000, 0);
  const scene = new Scene();
  const camera = new PerspectiveCamera(fov, 1, 0.1, 100);

  // Dusk light: warm key from the low sun, cool magenta fill from the sky, soft ambient.
  scene.add(new HemisphereLight('#ffb8d9', '#2a0a3a', 1.1));
  const sun = new DirectionalLight('#ffd9a0', 2.1);
  sun.position.set(-3, 2.5, 4);
  scene.add(sun);
  const rimLight = new DirectionalLight('#7fe8ff', 0.9);
  rimLight.position.set(4, 1, -3);
  scene.add(rimLight);
  scene.add(new AmbientLight('#3a1450', 0.6));

  let w = 0;
  let h = 0;
  const resize = () => {
    const r = canvas.getBoundingClientRect();
    if (r.width === w && r.height === h) return;
    w = Math.max(1, r.width);
    h = Math.max(1, r.height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  resize();

  const still = reducedMotion();
  let visible = true;
  let raf = 0;
  let last = performance.now();
  const start = last;
  let paused = false;
  const frame = (now: number) => {
    raf = 0;
    if (paused) return;
    // 30 frames a second is plenty for drifting balloons, and halves the cost on slow or GPU-less devices.
    if (!still && now - last < 31) {
      raf = requestAnimationFrame(frame);
      return;
    }
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    resize();
    onFrame(still ? 0 : dt, still ? 0 : (now - start) / 1000, w, h);
    renderer.render(scene, camera);
    if (!still && visible && !document.hidden) raf = requestAnimationFrame(frame);
  };
  const kick = () => {
    if (!raf) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
  };
  const io = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible) kick();
  });
  io.observe(canvas);
  const onVis = () => !document.hidden && kick();
  document.addEventListener('visibilitychange', onVis);
  const ro = new ResizeObserver(() => kick());
  ro.observe(canvas);
  kick();

  return {
    scene,
    camera,
    renderer,
    draw: kick,
    pause(on) {
      paused = on;
      if (on) cancelAnimationFrame(raf), (raf = 0);
      else kick();
    },
    dispose() {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
