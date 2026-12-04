import { useEffect, useRef } from 'react';

/**
 * A golden-hour sky painted on canvas: gradient, banded sun, sea with shimmering reflection,
 * layered hills, clouds lit from below, distant balloons and a few birds. Parallax on pointer.
 */
interface Props {
  intensity?: number; // 0..1 how much motion
  horizon?: number; // 0..1 of height
  className?: string;
  mood?: 'sunset' | 'dusk';
}

interface Cloud { x: number; y: number; s: number; v: number; layer: number; img: HTMLCanvasElement }
interface Mini { x: number; y: number; s: number; v: number; hue: number; ph: number }
interface Bird { x: number; y: number; v: number; ph: number; s: number }

function cloudSprite(w: number, h: number, tint: string, under: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  const puffs = 9 + Math.floor(Math.random() * 6);
  for (let i = 0; i < puffs; i++) {
    const px = w * (0.12 + Math.random() * 0.76);
    const py = h * (0.45 + Math.random() * 0.25);
    const r = h * (0.18 + Math.random() * 0.26);
    const grd = g.createRadialGradient(px, py - r * 0.3, r * 0.1, px, py, r);
    grd.addColorStop(0, tint);
    grd.addColorStop(0.65, under);
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.ellipse(px, py, r * 1.6, r, 0, 0, Math.PI * 2);
    g.fill();
  }
  return c;
}

export default function Sky({ intensity = 1, horizon = 0.7, className, mood = 'sunset' }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d')!;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let w = 0, h = 0, dpr = 1, raf = 0, t0 = performance.now();
    let mx = 0, my = 0, tx = 0, ty = 0;
    let clouds: Cloud[] = [];
    let minis: Mini[] = [];
    let birds: Bird[] = [];
    let skyCache: HTMLCanvasElement | null = null;

    const pal = mood === 'dusk'
      ? ['#0b0420', '#1f0a3f', '#4a1460', '#8c2066', '#c8456a', '#f08a5a']
      : ['#120630', '#34105c', '#7d1c74', '#d9356c', '#ff7446', '#ffc562'];

    function build() {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // Sky gradient is static: paint once.
      skyCache = document.createElement('canvas');
      skyCache.width = canvas.width;
      skyCache.height = canvas.height;
      const s = skyCache.getContext('2d')!;
      const hz = h * horizon * dpr;
      const g = s.createLinearGradient(0, 0, 0, hz);
      pal.forEach((c, i) => g.addColorStop(i / (pal.length - 1), c));
      s.fillStyle = g;
      s.fillRect(0, 0, skyCache.width, hz + 2);
      // Faint stars at the top.
      for (let i = 0; i < 90; i++) {
        const y = Math.random() * hz * 0.35;
        s.fillStyle = `rgba(255,240,230,${0.15 + Math.random() * 0.5 * (1 - y / (hz * 0.35))})`;
        s.fillRect(Math.random() * skyCache.width, y, dpr, dpr);
      }
      const n = Math.max(6, Math.round(w / 170));
      clouds = Array.from({ length: n }, (_, i) => {
        const layer = i % 3;
        const cw = 260 + Math.random() * 380 + layer * 120;
        const ch = cw * 0.28;
        const tint = layer === 2 ? 'rgba(255,190,170,0.85)' : layer === 1 ? 'rgba(255,150,160,0.6)' : 'rgba(220,120,170,0.42)';
        const under = layer === 2 ? 'rgba(255,110,120,0.35)' : 'rgba(120,40,110,0.28)';
        return {
          x: Math.random() * (w + cw) - cw,
          y: h * horizon * (0.12 + Math.random() * 0.62),
          s: 1,
          v: (4 + layer * 6 + Math.random() * 4) * intensity,
          layer,
          img: cloudSprite(cw, ch, tint, under),
        };
      });
      minis = Array.from({ length: Math.max(3, Math.round(w / 420)) }, () => ({
        x: Math.random() * w,
        y: h * horizon * (0.2 + Math.random() * 0.6),
        s: 6 + Math.random() * 14,
        v: (3 + Math.random() * 5) * intensity,
        hue: Math.random(),
        ph: Math.random() * 10,
      }));
      birds = Array.from({ length: 7 }, () => ({
        x: Math.random() * w, y: h * horizon * (0.25 + Math.random() * 0.35), v: (14 + Math.random() * 12) * intensity, ph: Math.random() * 6, s: 3 + Math.random() * 4,
      }));
    }

    function hills(y0: number, amp: number, freq: number, seed: number, color: string, par: number) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w + 10; x += 10) {
        const xx = x + tx * par;
        const y = y0 - amp * (0.5 + 0.5 * Math.sin(xx * freq + seed)) - amp * 0.4 * Math.sin(xx * freq * 2.7 + seed * 2) ** 2;
        ctx.lineTo(x, y + ty * par * 0.3);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
    }

    function frame(now: number) {
      const t = (now - t0) / 1000;
      const dt = 1 / 60;
      tx += (mx - tx) * 0.04;
      ty += (my - ty) * 0.04;
      const hz = h * horizon;
      ctx.clearRect(0, 0, w, h);
      if (skyCache) ctx.drawImage(skyCache, 0, 0, w, h);

      // Sun with glow and bands.
      const sx = w * 0.5 + tx * 0.15;
      const sr = Math.min(w, h) * 0.17;
      const sy = hz - sr * 0.35 + ty * 0.1;
      const glow = ctx.createRadialGradient(sx, sy, sr * 0.2, sx, sy, sr * 3.4);
      glow.addColorStop(0, 'rgba(255,220,140,0.55)');
      glow.addColorStop(0.35, 'rgba(255,120,90,0.22)');
      glow.addColorStop(1, 'rgba(255,60,120,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, hz);
      ctx.save();
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.clip();
      const sg = ctx.createLinearGradient(0, sy - sr, 0, sy + sr);
      sg.addColorStop(0, '#fff4c2');
      sg.addColorStop(0.45, '#ffc562');
      sg.addColorStop(1, '#ff4f7b');
      ctx.fillStyle = sg;
      ctx.fillRect(sx - sr, sy - sr, sr * 2, sr * 2);
      // Bands cut into the lower half of the sun, drifting slowly.
      ctx.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < 7; i++) {
        const k = ((i + (t * 0.08) % 1) / 7);
        const by = sy + sr * (0.05 + k * 0.95);
        const bh = 1 + k * sr * 0.09;
        ctx.fillRect(sx - sr, by, sr * 2, bh);
      }
      ctx.restore();
      ctx.globalCompositeOperation = 'source-over';

      // Clouds (far to near), drifting.
      for (const c of clouds) {
        if (!reduce) c.x += c.v * dt;
        if (c.x > w + 50) c.x = -c.img.width - Math.random() * 200;
        const par = (c.layer + 1) * 0.35;
        ctx.globalAlpha = c.layer === 0 ? 0.7 : 0.9;
        ctx.drawImage(c.img, c.x + tx * par, c.y + ty * par * 0.4);
      }
      ctx.globalAlpha = 1;

      // Distant balloons.
      for (const m of minis) {
        if (!reduce) {
          m.y -= m.v * dt * 0.35;
          m.x += Math.sin(t * 0.3 + m.ph) * 0.08;
        }
        if (m.y < -40) {
          m.y = hz * 0.9;
          m.x = Math.random() * w;
        }
        const x = m.x + tx * 0.25, y = m.y + ty * 0.1, r = m.s;
        const cols = [['#ff5a9a', '#ffd36e'], ['#ffa63d', '#fff4e3'], ['#34e4d9', '#ff5a9a']][Math.floor(m.hue * 3)];
        ctx.globalAlpha = 0.75;
        const bg = ctx.createLinearGradient(x - r, 0, x + r, 0);
        bg.addColorStop(0, cols[0]);
        bg.addColorStop(0.5, cols[1]);
        bg.addColorStop(1, cols[0]);
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.moveTo(x, y + r * 1.25);
        ctx.bezierCurveTo(x - r * 1.25, y + r * 0.45, x - r * 1.05, y - r * 1.05, x, y - r * 1.05);
        ctx.bezierCurveTo(x + r * 1.05, y - r * 1.05, x + r * 1.25, y + r * 0.45, x, y + r * 1.25);
        ctx.fill();
        ctx.fillStyle = 'rgba(40,10,30,0.8)';
        ctx.fillRect(x - r * 0.18, y + r * 1.45, r * 0.36, r * 0.3);
        ctx.globalAlpha = 1;
      }

      // Birds.
      ctx.strokeStyle = 'rgba(30,8,40,0.75)';
      ctx.lineWidth = 1.4;
      for (const b of birds) {
        if (!reduce) b.x += b.v * dt;
        if (b.x > w + 20) { b.x = -20; b.y = hz * (0.2 + Math.random() * 0.4); }
        const f = Math.sin(t * 8 + b.ph) * b.s * 0.6;
        const x = b.x + tx * 0.5, y = b.y + Math.sin(t + b.ph) * 4;
        ctx.beginPath();
        ctx.moveTo(x - b.s, y - f);
        ctx.quadraticCurveTo(x - b.s * 0.4, y - b.s * 0.2, x, y);
        ctx.quadraticCurveTo(x + b.s * 0.4, y - b.s * 0.2, x + b.s, y - f);
        ctx.stroke();
      }

      // Hills.
      hills(hz + 2, h * 0.06, 0.004, 1.3, '#4a1855', 0.2);
      hills(hz + 6, h * 0.035, 0.009, 4.1, '#2d0e3c', 0.35);

      // Sea with shimmering reflection.
      const sea = ctx.createLinearGradient(0, hz, 0, h);
      sea.addColorStop(0, '#3b1150');
      sea.addColorStop(0.4, '#1a0a2c');
      sea.addColorStop(1, '#07030d');
      ctx.fillStyle = sea;
      ctx.fillRect(0, hz + 4, w, h - hz);
      for (let i = 0; i < 26; i++) {
        const k = i / 26;
        const y = hz + 8 + k * k * (h - hz) * 0.95;
        const len = sr * (1.6 - k) * (0.6 + 0.4 * Math.sin(t * 1.8 + i * 1.7));
        ctx.fillStyle = `rgba(255,${180 - k * 90},${120 + k * 40},${0.55 * (1 - k)})`;
        ctx.fillRect(sx - len / 2 + Math.sin(t * 0.9 + i) * 6, y, len, 1.5 + k * 2.5);
      }
      ctx.fillStyle = 'rgba(255,200,150,0.35)';
      ctx.fillRect(0, hz + 4, w, 1);

      if (!reduce) raf = requestAnimationFrame(frame);
    }

    const onMove = (e: PointerEvent) => {
      mx = (e.clientX / window.innerWidth - 0.5) * -40;
      my = (e.clientY / window.innerHeight - 0.5) * -24;
    };
    build();
    raf = requestAnimationFrame(frame);
    const ro = new ResizeObserver(() => build());
    ro.observe(canvas);
    window.addEventListener('pointermove', onMove, { passive: true });
    const vis = () => {
      cancelAnimationFrame(raf);
      if (document.visibilityState === 'visible') raf = requestAnimationFrame(frame);
    };
    document.addEventListener('visibilitychange', vis);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('visibilitychange', vis);
    };
  }, [intensity, horizon, mood]);
  return <canvas ref={ref} className={className} aria-hidden="true" style={{ width: '100%', height: '100%', display: 'block' }} />;
}
