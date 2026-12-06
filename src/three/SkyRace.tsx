/**
 * The market as a race in the sky: every idea is a balloon, and its altitude is its price. A trade fires that
 * balloon's burner and it climbs (or sinks as others rise). The leader glows; after the bell, the winner glows
 * gold and everyone else sinks. Letters and percentages are real text over the canvas, so they stay sharp and
 * colour is never the only cue. The 2D chart is one tap away.
 */
import { useEffect, useRef } from 'react';
import { BufferGeometry, Float32BufferAttribute, LineBasicMaterial, LineSegments, Vector3 } from 'three';
import type { RingSnapshot } from '../../shared/protocol';
import { ideaColor, pct } from '../lib/format';
import { makeBalloon, type BalloonRig } from './balloon';
import { makeStage, type Stage } from './stage';

const FLOOR = -1.95;
const CEIL = 2.5;
const alt = (p: number) => FLOOR + Math.max(0, Math.min(1, p)) * (CEIL - FLOOR);

interface Racer {
  id: string;
  rig: BalloonRig;
  x: number;
  y: number;
  target: number;
  last: number;
  label: HTMLDivElement;
}

export default function SkyRace({ snap, tall = false }: { snap: RingSnapshot; tall?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const labelsRef = useRef<HTMLDivElement>(null);
  const axisRef = useRef<HTMLSpanElement>(null);
  const world = useRef<{ stage: Stage; racers: Map<string, Racer>; sync: (s: RingSnapshot) => void } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const labels = labelsRef.current!;
    const axis = [...axisRef.current!.children] as HTMLElement[];
    const racers = new Map<string, Racer>();
    const tmp = new Vector3();

    // Altitude guides at 25 / 50 / 75%.
    const guide: number[] = [];
    for (const g of [0.25, 0.5, 0.75]) guide.push(-30, alt(g), -1.2, 30, alt(g), -1.2);
    const guideGeo = new BufferGeometry();
    guideGeo.setAttribute('position', new Float32BufferAttribute(guide, 3));
    const guideMat = new LineBasicMaterial({ color: '#fff4e3', transparent: true, opacity: 0.1 });
    const guides = new LineSegments(guideGeo, guideMat);

    let clock = 0;
    const stage = makeStage(canvas, {
      fov: 30,
      onFrame(dt, t, w, h) {
        clock += dt;
        const n = racers.size || 1;
        // Fit the row of balloons to the width.
        const view = 2 * Math.tan((30 * Math.PI) / 360) * 13.2 * (w / h);
        const spread = n > 1 ? Math.max(1.2, Math.min(tall ? 3.2 : 2.2, (view - 3.8) / (n - 1))) : 0;
        const width = spread * (n - 1);
        const dist = Math.max(13.2, (width + 3.8) / (2 * Math.tan((30 * Math.PI) / 360) * (w / h)));
        stage.camera.position.set(0, 0.45, dist);
        stage.camera.lookAt(0, 0.4, 0);
        let i = 0;
        let prev: { right: number; y: number } | null = null;
        for (const r of racers.values()) {
          r.x = -width / 2 + i * spread;
          const k = dt ? Math.min(1, dt * 2.2) : 1;
          r.y += (r.target - r.y) * k;
          const bob = Math.sin(t * 0.9 + i * 1.3) * 0.05;
          r.rig.group.position.set(r.x, r.y + bob, (i % 2) * -0.5);
          r.rig.group.rotation.y = t * 0.18 + i;
          r.rig.tick(dt, t);
          // Put the label just above the crown, in screen space.
          tmp.set(r.x, r.y + bob + 1.45 * r.rig.group.scale.y, r.rig.group.position.z).project(stage.camera);
          const sx = ((tmp.x + 1) / 2) * w;
          let sy = ((1 - tmp.y) / 2) * h;
          // Labels of close neighbours at the same height would overlap: lift this one above the last.
          const half = (r.label.offsetWidth || 56) / 2;
          if (prev && sx - half < prev.right + 3 && Math.abs(sy - prev.y) < 24) sy = prev.y - 24;
          prev = { right: sx + half, y: sy };
          r.label.style.transform = `translate(${sx}px, ${sy}px) translate(-50%, -100%)`;
          i++;
        }
        // Keep the altitude marks on their guide lines.
        axis.forEach((el, j) => {
          tmp.set(0, alt([0.75, 0.5, 0.25][j]), -1.2).project(stage.camera);
          el.style.top = `${((1 - tmp.y) / 2) * h}px`;
        });
      },
    });
    stage.scene.add(guides);

    const sync = (s: RingSnapshot) => {
      const seen = new Set<string>();
      const revealed = s.phase === 'revealed' && s.reveal;
      const winner = revealed ? s.reveal!.winningIdeaId : null;
      const lead = s.prices.reduce((b, p, k) => (p > (s.prices[b] ?? -1) ? k : b), 0);
      s.ideas.forEach((idea, k) => {
        seen.add(idea.id);
        let r = racers.get(idea.id);
        const c = ideaColor(k);
        if (!r) {
          const rig = makeBalloon([c, '#fff4e3', c, '#2a0a3a'], { people: 2, light: s.ideas.length <= 6 });
          rig.group.scale.setScalar(tall ? 0.78 : 0.62);
          stage.scene.add(rig.group);
          const label = document.createElement('div');
          label.className = 'sky-label';
          label.style.setProperty('--c', c);
          labels.appendChild(label);
          const p = s.prices[k] ?? 0;
          r = { id: idea.id, rig, x: 0, y: FLOOR - 1.5, target: alt(p), last: p, label };
          racers.set(idea.id, r);
        }
        const p = revealed ? (idea.id === winner ? Math.max(0.9, s.prices[k] ?? 0) : (s.prices[k] ?? 0) * 0.5) : (s.prices[k] ?? 0);
        if (p > r.last + 0.004) {
          // Someone bought: fire the burner for a moment.
          r.rig.setBurn(1);
          setTimeout(() => r!.rig.setBurn(0.12), 900);
        }
        r.last = p;
        r.target = alt(p);
        const isWin = idea.id === winner;
        r.rig.setHalo(revealed ? (isWin ? '#ffd36e' : null) : k === lead ? c : null, isWin ? 0.9 : 0.4);
        r.label.textContent = '';
        const b = document.createElement('b');
        b.textContent = idea.letter;
        const span = document.createElement('span');
        span.textContent = revealed && isWin ? `🎁 ${pct(s.prices[k] ?? 0)}` : pct(s.prices[k] ?? 0);
        r.label.append(b, span);
        r.label.classList.toggle('lead', revealed ? isWin : k === lead);
        r.label.classList.toggle('sunk', !!revealed && !isWin);
      });
      for (const [id, r] of racers) {
        if (seen.has(id)) continue;
        stage.scene.remove(r.rig.group);
        r.rig.dispose();
        r.label.remove();
        racers.delete(id);
      }
      stage.draw();
    };
    world.current = { stage, racers, sync };
    sync(snap);
    return () => {
      for (const r of racers.values()) {
        r.rig.dispose();
        r.label.remove();
      }
      guideGeo.dispose();
      guideMat.dispose();
      stage.dispose();
      world.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    world.current?.sync(snap);
  }, [snap.prices, snap.phase, snap.ideas.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const order = snap.ideas.map((_, k) => k).sort((a, b) => (snap.prices[b] ?? 0) - (snap.prices[a] ?? 0));
  const summary = order.map((k) => `${snap.ideas[k].letter} ${pct(snap.prices[k] ?? 0)}`).join(', ');
  return (
    <figure className={`sky-race${tall ? ' tall' : ''}`} role="img" aria-label={`Sky race: each idea is a balloon and its height is its probability. ${summary}`} data-testid="sky-race">
      <canvas ref={canvasRef} aria-hidden="true" />
      <div className="sky-labels" ref={labelsRef} aria-hidden="true" />
      <span className="sky-axis" ref={axisRef} aria-hidden="true"><i>75%</i><i>50%</i><i>25%</i></span>
    </figure>
  );
}
