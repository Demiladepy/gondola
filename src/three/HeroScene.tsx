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
const CAM_Z = 9.2;

export default function HeroScene({ onReady, paused = false }: { onReady?: () => void; paused?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<ReturnType<typeof makeStage> | null>(null);
  useEffect(() => stageRef.current?.pause(paused), [paused]);
  useEffect(() => {
    const canvas = ref.current!;
    const rigs: BalloonRig[] = [];
    const hero = makeBalloon(GORES, { people: 6 });
    rigs.push(hero);

    // Distant balloons: the other ideas, small and hazy.
    const far: { rig: BalloonRig; x: number; y: number; z: number; speed: number; phase: number }[] = [];
    // [fraction of the half-width at that depth, height, depth]: spread across the whole frame. The ones on the
    // left drift under the headline's shade, behind the type, which gives the scene its depth.
    const spots = [
      [-0.1, 4.0, -9], [0.78, 2.5, -8], [0.3, 4.7, -14], [0.9, -0.7, -7], [-0.55, 4.6, -13], [0.52, 3.9, -16], [-0.88, 3.3, -11],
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
    for (let i = 0; i < 11; i++) {
      const s = new Sprite(cloudMat);
      s.position.set(-11 + i * 2.2, -2.7 + (i % 3) * 0.35, -5 - (i % 2) * 2);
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
      onFrame(dt, t, w, h) {
        clock += dt;
        // Rise in on load, then a slow bob.
        const rise = Math.min(1, clock / 2.2);
        const ease = 1 - Math.pow(1 - rise, 3);
        // Full-bleed frame: place the gondola by the frame's shape. Right of the headline on wide screens,
        // further right and smaller behind the text on phones.
        const aspect = w / h;
        const half = Math.tan((16 * Math.PI) / 180) * CAM_Z * aspect;
        const wide = aspect > 1.05;
        hero.group.position.x = wide ? half * 0.5 : half * 0.62;
        hero.group.scale.setScalar(wide ? 1 : 0.62);
        hero.group.position.y = -4.5 * (1 - ease) + Math.sin(t * 0.9) * 0.12 + 0.15;
        hero.group.rotation.y = t * 0.25 + px * 0.35;
        hero.group.rotation.z = Math.sin(t * 0.7) * 0.03 - px * 0.06;
        hero.group.rotation.x = py * 0.05;
        // The burner fires on the way up, every few seconds, and when tapped.
        const pulse = (t % 5.5) < 0.9;
        hero.setBurn(clock < 2 || t < burnUntil || pulse ? 1 : 0.12);
        for (const f of far) {
          const fhalf = Math.tan((16 * Math.PI) / 180) * (CAM_Z - f.z) * aspect;
          f.rig.group.position.set(
            f.x * fhalf + Math.sin(t * f.speed + f.phase) * 0.4 - px * 0.25 * (8 / -f.z),
            f.y + Math.sin(t * 0.6 + f.phase) * 0.15 - (1 - ease) * 2,
            f.z,
          );
          f.rig.group.scale.setScalar(wide ? 0.42 : 0.3);
          f.rig.group.rotation.y = t * 0.2 + f.phase;
          f.rig.setBurn(((t + f.phase) % 4.2) < 0.6 ? 0.8 : 0.1);
        }
        clouds.position.x = -px * 0.3;
        for (const r of rigs) r.tick(dt, t);
        stage.camera.position.set(px * 0.3, 0.2 + py * 0.15, CAM_Z);
        stage.camera.lookAt(0, -0.1, 0);
      },
    });
    stageRef.current = stage;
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
