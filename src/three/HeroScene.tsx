/**
 * The landing hero in 3D: the gondola rises over the dusk sky, turns slowly, and leans toward the pointer.
 * Smaller balloons in the ideas' colours drift behind it: the other ideas in the race. Tap it to fire the burner.
 * Loaded lazily; the page shows the 2D balloon until this is ready, and keeps it if WebGL isn't there.
 */
import { useEffect, useRef } from 'react';
import { AdditiveBlending, Group, Sprite, SpriteMaterial } from 'three';
import { IDEA_COLORS } from '../lib/format';
import { glow, makeBalloon, type BalloonRig } from './balloon';
import { makeStage, reducedMotion } from './stage';

const GORES = ['#ff2d87', '#ffd36e', '#ff7a45', '#fff4e3'];

export default function HeroScene({ onReady }: { onReady?: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const rigs: BalloonRig[] = [];
    const hero = makeBalloon(GORES, { people: 6 });
    rigs.push(hero);

    // Distant balloons: the other ideas, small and hazy.
    const far: { rig: BalloonRig; x: number; y: number; z: number; speed: number; phase: number }[] = [];
    const spots = [
      [-0.9, 1.3, -6], [3.9, 2.5, -8], [0.2, 3.1, -11], [3.8, -0.9, -7], [-1.3, -1.6, -9], [2.3, 3.7, -14],
    ];
    spots.forEach(([x, y, z], i) => {
      const c = IDEA_COLORS[i % IDEA_COLORS.length];
      const rig = makeBalloon([c, '#fff4e3', c, '#2a0a3a'], { people: 2, light: false });
      rig.group.scale.setScalar(0.42);
      rigs.push(rig);
      far.push({ rig, x, y, z, speed: 0.12 + i * 0.03, phase: i * 1.7 });
    });

    // Soft clouds of light low in the sky.
    const clouds = new Group();
    const cloudMat = new SpriteMaterial({ map: glow(), color: '#ff9ec7', transparent: true, opacity: 0.09, depthWrite: false, blending: AdditiveBlending });
    for (let i = 0; i < 7; i++) {
      const s = new Sprite(cloudMat);
      s.position.set(-6 + i * 2.1, -2.7 + (i % 3) * 0.35, -5 - (i % 2) * 2);
      s.scale.set(4.5, 1.4, 1);
      clouds.add(s);
    }

    let px = 0;
    let py = 0;
    let burnUntil = 0;
    // With reduced motion the loop never advances, so start already risen.
    let clock = reducedMotion() ? 3 : 0;
    const stage = makeStage(canvas, {
      fov: 32,
      onFrame(dt, t) {
        clock += dt;
        // Rise in on load, then a slow bob.
        const rise = Math.min(1, clock / 2.2);
        const ease = 1 - Math.pow(1 - rise, 3);
        hero.group.position.x = 1.05;
        hero.group.position.y = -4.5 * (1 - ease) + Math.sin(t * 0.9) * 0.12 + 0.15;
        hero.group.rotation.y = t * 0.25 + px * 0.35;
        hero.group.rotation.z = Math.sin(t * 0.7) * 0.03 - px * 0.06;
        hero.group.rotation.x = py * 0.05;
        // The burner fires on the way up, every few seconds, and when tapped.
        const pulse = (t % 5.5) < 0.9;
        hero.setBurn(clock < 2 || t < burnUntil || pulse ? 1 : 0.12);
        for (const f of far) {
          f.rig.group.position.set(
            f.x + Math.sin(t * f.speed + f.phase) * 0.4 - px * 0.25 * (8 / -f.z),
            f.y + Math.sin(t * 0.6 + f.phase) * 0.15 - (1 - ease) * 2,
            f.z,
          );
          f.rig.group.rotation.y = t * 0.2 + f.phase;
          f.rig.setBurn(((t + f.phase) % 4.2) < 0.6 ? 0.8 : 0.1);
        }
        clouds.position.x = -px * 0.3;
        for (const r of rigs) r.tick(dt, t);
        stage.camera.position.set(px * 0.3, 0.2 + py * 0.15, 7.4);
        stage.camera.lookAt(0, -0.1, 0);
      },
    });
    stage.scene.add(clouds, hero.group, ...far.map((f) => f.rig.group));

    const move = (e: PointerEvent) => {
      px = (e.clientX / innerWidth) * 2 - 1;
      py = (e.clientY / innerHeight) * 2 - 1;
    };
    const tap = () => {
      burnUntil = clock + 1.2;
      stage.draw();
    };
    window.addEventListener('pointermove', move, { passive: true });
    canvas.addEventListener('pointerdown', tap);
    onReady?.();
    return () => {
      window.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerdown', tap);
      for (const r of rigs) r.dispose();
      cloudMat.dispose();
      stage.dispose();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas ref={ref} className="hero-3d" aria-hidden="true" data-testid="hero-3d" />;
}
