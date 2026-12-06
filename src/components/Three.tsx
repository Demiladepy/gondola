import { Component, lazy, Suspense, useState, type ReactNode } from 'react';
import type { RingSnapshot } from '../../shared/protocol';
import Balloon from './Balloon';

/**
 * The 3D views, loaded only when used (three.js lives in its own chunk). Every one has a 2D fallback:
 * no WebGL, data saver, very slow devices, or any error while drawing all land on the hand-drawn SVG art.
 */
const HeroScene = lazy(() => import('../three/HeroScene'));
const SkyRace = lazy(() => import('../three/SkyRace'));

/** True when this browser can draw WebGL at all. */
function canWebGL() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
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
  if (can3d === null) can3d = typeof window !== 'undefined' && canWebGL() && !lowPower() && !/[?&]flat\b/.test(location.search);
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

export function HeroArt() {
  const three = use3D();
  const [ready, setReady] = useState(false);
  const flat = <Balloon size={380} people={6} className="bob" />;
  if (!three) return flat;
  return (
    <div className={`hero-art${ready ? ' ready' : ''}`}>
      <div className="hero-flat">{flat}</div>
      <Fallback fallback={null}>
        <Suspense fallback={null}>
          <HeroScene onReady={() => setReady(true)} />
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
      {view === 'sky' ? (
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
