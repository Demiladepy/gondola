/**
 * A hot-air balloon built from primitives: a lathed envelope with painted gores, a skirt, ropes, a wicker
 * basket with people in it, and a burner flame that flares. Shared by the landing hero and the sky race.
 * No model files: everything is generated, so it loads with the code and costs no extra requests.
 */
import {
  AdditiveBlending, BufferGeometry, CanvasTexture, CircleGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group,
  LatheGeometry, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, MeshStandardMaterial, PointLight, RepeatWrapping, SRGBColorSpace,
  SphereGeometry, Sprite, SpriteMaterial, TorusGeometry, Vector2,
} from 'three';

/** Envelope profile, bottom (mouth) to top (crown): a round crown over a tapered neck. */
function profile() {
  const pts: Vector2[] = [];
  // Neck: from the mouth up to the widest band, an eased curve.
  const mouth = new Vector2(0.2, -1.12);
  const band = new Vector2(0.93, -0.18);
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    const e = 1 - (1 - t) * (1 - t);
    pts.push(new Vector2(mouth.x + (band.x - mouth.x) * e, mouth.y + (band.y - mouth.y) * t));
  }
  // Crown: most of a circle.
  for (let i = 1; i <= 26; i++) {
    const a = -0.38 + (i / 26) * (Math.PI / 2 + 0.38);
    pts.push(new Vector2(Math.max(0.0001, Math.cos(a) * 1.0), 0.2 + Math.sin(a) * 1.0 - 0.0));
  }
  return pts;
}

function stripes(colors: string[], gores = 16) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d')!;
  const w = c.width / gores;
  for (let i = 0; i < gores; i++) {
    g.fillStyle = colors[i % colors.length];
    g.fillRect(i * w, 0, w + 1, c.height);
    // Seams between gores.
    g.fillStyle = 'rgba(40, 8, 50, 0.28)';
    g.fillRect(i * w, 0, 2, c.height);
  }
  // A darker band near the mouth and a light crown band.
  const grad = g.createLinearGradient(0, 0, 0, c.height);
  grad.addColorStop(0, 'rgba(255,255,255,0.18)');
  grad.addColorStop(0.12, 'rgba(255,255,255,0)');
  grad.addColorStop(0.78, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(30,6,40,0.45)');
  g.fillStyle = grad;
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = 'rgba(30,6,40,0.35)';
  g.fillRect(0, c.height * 0.6, c.width, 5);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

let wickerTex: CanvasTexture | null = null;
function wicker() {
  if (wickerTex) return wickerTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#7a3e1a';
  g.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 8) {
    for (let x = 0; x < 128; x += 16) {
      g.fillStyle = (x / 16 + y / 8) % 2 ? '#b8743a' : '#9a5a28';
      g.fillRect(x + ((y / 8) % 2) * 8, y, 12, 6);
    }
  }
  wickerTex = new CanvasTexture(c);
  wickerTex.colorSpace = SRGBColorSpace;
  wickerTex.wrapS = wickerTex.wrapT = RepeatWrapping;
  wickerTex.repeat.set(3, 1);
  return wickerTex;
}

let glowTex: CanvasTexture | null = null;
/** A soft round glow, for flames, halos and clouds. */
export function glow() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  glowTex = new CanvasTexture(c);
  return glowTex;
}

const SKIN = ['#3b1d14', '#7a4a2a', '#c58c5c', '#a0623b', '#e0ad84', '#5a2e1c'];

export interface BalloonRig {
  group: Group;
  /** 0 = idle pilot light, 1 = full burn. Set it each frame; it eases. */
  setBurn(target: number): void;
  setHalo(color: string | null, strength?: number): void;
  tick(dt: number, t: number): void;
  dispose(): void;
}

export function makeBalloon(colors: string[], { people = 5, light = true }: { people?: number; light?: boolean } = {}): BalloonRig {
  const group = new Group();
  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T) => (disposables.push(x), x);

  const envTex = keep(stripes(colors));
  const envelope = new Mesh(keep(new LatheGeometry(profile(), 48)), keep(new MeshStandardMaterial({ map: envTex, roughness: 0.55, metalness: 0.02, side: DoubleSide })));
  group.add(envelope);

  // Skirt below the mouth.
  const skirt = new Mesh(keep(new CylinderGeometry(0.2, 0.15, 0.16, 24, 1, true)), keep(new MeshStandardMaterial({ color: '#3a1030', roughness: 0.8, side: DoubleSide })));
  skirt.position.y = -1.2;
  group.add(skirt);

  // Basket.
  const basketY = -1.66;
  const basket = new Mesh(keep(new CylinderGeometry(0.27, 0.23, 0.28, 20, 1, true)), keep(new MeshStandardMaterial({ map: wicker(), roughness: 0.9, side: DoubleSide })));
  basket.position.y = basketY;
  group.add(basket);
  const floor = new Mesh(keep(new CircleGeometry(0.23, 20)), keep(new MeshStandardMaterial({ color: '#4a2410', roughness: 1 })));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = basketY - 0.14;
  group.add(floor);
  const rim = new Mesh(keep(new TorusGeometry(0.27, 0.022, 8, 28)), keep(new MeshStandardMaterial({ color: '#5e2f14', roughness: 0.7 })));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = basketY + 0.14;
  group.add(rim);

  // People: heads peeking over the rim. Everyone in the basket.
  const headGeo = keep(new SphereGeometry(0.055, 12, 10));
  for (let i = 0; i < people; i++) {
    const a = (i / people) * Math.PI * 2 + 0.4;
    const head = new Mesh(headGeo, keep(new MeshStandardMaterial({ color: SKIN[i % SKIN.length], roughness: 0.6 })));
    head.position.set(Math.cos(a) * 0.13, basketY + 0.19 + (i % 2) * 0.015, Math.sin(a) * 0.13);
    group.add(head);
  }

  // Ropes from the mouth to the rim.
  const rope: number[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    rope.push(Math.cos(a) * 0.17, -1.28, Math.sin(a) * 0.17, Math.cos(a) * 0.26, basketY + 0.14, Math.sin(a) * 0.26);
  }
  const ropeGeo = keep(new BufferGeometry());
  ropeGeo.setAttribute('position', new Float32BufferAttribute(rope, 3));
  group.add(new LineSegments(ropeGeo, keep(new LineBasicMaterial({ color: '#2a0a3a', transparent: true, opacity: 0.8 }))));

  // Burner: a flame cone and a glow sprite, plus a light that warms the inside of the envelope.
  const flameMat = keep(new MeshBasicMaterial({ color: '#ffb347', transparent: true, opacity: 0.9, blending: AdditiveBlending, depthWrite: false }));
  const flame = new Mesh(keep(new ConeGeometry(0.06, 0.26, 12)), flameMat);
  flame.position.y = -1.18;
  group.add(flame);
  const flameGlow = new Sprite(keep(new SpriteMaterial({ map: glow(), color: '#ffcf70', blending: AdditiveBlending, depthWrite: false, transparent: true })));
  flameGlow.position.y = -1.14;
  flameGlow.scale.setScalar(0.5);
  group.add(flameGlow);
  const burnLight = light ? new PointLight('#ff9a3d', 0, 3.2, 1.6) : null;
  if (burnLight) {
    burnLight.position.y = -0.7;
    group.add(burnLight);
  }

  // A halo behind the envelope, for the leader or the winner.
  const haloMat = keep(new SpriteMaterial({ map: glow(), color: '#ffd36e', blending: AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
  const halo = new Sprite(haloMat);
  halo.scale.setScalar(3.6);
  halo.position.set(0, 0.15, -0.6);
  group.add(halo);

  let burn = 0.15;
  let burnTarget = 0.15;
  let haloTarget = 0;
  return {
    group,
    setBurn(v) {
      burnTarget = v;
    },
    setHalo(color, strength = 0.55) {
      if (color) haloMat.color = new Color(color);
      haloTarget = color ? strength : 0;
    },
    tick(dt, t) {
      burn += (burnTarget - burn) * Math.min(1, dt * 6);
      const flicker = 0.85 + Math.sin(t * 23) * 0.08 + Math.sin(t * 37) * 0.07;
      const s = 0.45 + burn * 1.4;
      flame.scale.set(s * flicker, s * (1.1 + flicker * 0.4), s * flicker);
      flame.position.y = -1.2 + s * 0.08;
      flameMat.opacity = 0.35 + burn * 0.6;
      flameGlow.scale.setScalar(0.35 + burn * 1.1 * flicker);
      if (burnLight) burnLight.intensity = burn * 5 * flicker;
      haloMat.opacity += (haloTarget - haloMat.opacity) * Math.min(1, dt * 3);
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
