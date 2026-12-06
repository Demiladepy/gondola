import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import type { RingSnapshot } from '../../shared/protocol';
import Balloon from './Balloon';

/**
 * The 3D views, loaded only when used (three.js lives in its own chunk). Every one has a 2D fallback:
 * no WebGL, data saver, very slow devices, or any error while drawing all land on the hand-drawn SVG art.
 */
const HeroScene = lazy(() => import('../three/HeroScene'));
const SkyRace = lazy(() => import('../three/SkyRace'));

/**
 * True when this browser can draw WebGL on a real GPU. A software renderer (SwiftShader, llvmpipe: no GPU, or a
 * blocklisted one) draws every frame on the CPU and makes the page itself slow to respond, so it gets the 2D art.
 */
function canWebGL() {
  try {
    const c = document.createElement('canvas');
    const gl = (c.getContext('webgl2') || c.getContext('webgl')) as WebGLRenderingContext | null;
    if (!gl) return false;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return !/swiftshader|llvmpipe|software|basic render/i.test(renderer);
  } catch {
    return false;
  }
}

/** Skip 3D on devices that ask for less: data saver, or very few cores. They get the 2D art instead. */
function lowPower() {
  const n = navigator as Navigator & { connection?: { saveData?: boolean } };
  return !!n.connection?.saveData || (n.hardwareConcurrency ?? 4) <= 2;
}

let can3d: boolean | null = null;
export function use3D() {
  if (can3d === null) {
    const q = typeof location !== 'undefined' ? location.search : '';
    // ?3d forces the 3D views (the recorder's headless browser has no GPU); ?flat forces the 2D art.
    can3d = typeof window !== 'undefined' && !/[?&]flat\b/.test(q) && (/[?&]3d\b/.test(q) || (canWebGL() && !lowPower()));
  }
  return can3d;
}

class Fallback extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** `paused` freezes the scene while the page is busy (creating a ring), so the 3D never slows what comes next. */
export function HeroArt({ paused = false }: { paused?: boolean }) {
  const three = use3D();
  const [ready, setReady] = useState(false);
  const flat = <Balloon size={380} people={6} className="bob" />;
  if (!three) return flat;
  return (
    <div className={`hero-art${ready ? ' ready' : ''}`}>
      <div className="hero-flat">{flat}</div>
      <Fallback fallback={null}>
        <Suspense fallback={null}>
          <HeroScene onReady={() => setReady(true)} paused={paused} />
        </Suspense>
      </Fallback>
    </div>
  );
}

const VIEW_KEY = 'gondola:view';

/** The price view: the 3D sky race by default, the 2D line chart one tap away (and remembered). */
export function PriceView({ snap, tall = false, chart }: { snap: RingSnapshot; tall?: boolean; chart: ReactNode }) {
  const three = use3D();
  const [view, setView] = useState<'sky' | 'chart'>(() => {
    try {
      return (localStorage.getItem(VIEW_KEY) as 'sky' | 'chart') || 'sky';
    } catch {
      return 'sky';
    }
  });
  // Start WebGL only once the browser is idle, so the market's own cards and buttons always paint first.
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    if (!three) return;
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(() => setIdle(true), { timeout: 900 });
      return () => w.cancelIdleCallback?.(id);
    }
    const t = setTimeout(() => setIdle(true), 300);
    return () => clearTimeout(t);
  }, [three]);
  if (!three) return <>{chart}</>;
  const pick = (v: 'sky' | 'chart') => {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* fine */
    }
  };
  return (
    <div className="price-view">
      <div className="view-tabs" role="group" aria-label="Price view">
        <button className={`chip${view === 'sky' ? ' on' : ''}`} aria-pressed={view === 'sky'} onClick={() => pick('sky')} data-testid="view-sky">Sky</button>
        <button className={`chip${view === 'chart' ? ' on' : ''}`} aria-pressed={view === 'chart'} onClick={() => pick('chart')} data-testid="view-chart">Chart</button>
      </div>
      {view === 'sky' && !idle ? (
        <div className={`sky-race sky-loading${tall ? ' tall' : ''}`} aria-hidden="true" />
      ) : view === 'sky' ? (
        <Fallback fallback={chart}>
          <Suspense fallback={<div className={`sky-race sky-loading${tall ? ' tall' : ''}`} aria-hidden="true" />}>
            <SkyRace snap={snap} tall={tall} />
          </Suspense>
        </Fallback>
      ) : (
        chart
      )}
    </div>
  );
}
