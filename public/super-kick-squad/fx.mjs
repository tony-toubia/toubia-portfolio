// Super Kick Squad — particles, confetti and ball trails.

import {
  BufferAttribute, BufferGeometry, Color, CustomBlending, DoubleSide, DynamicDrawUsage, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial,
  OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, Points, Quaternion, Euler, ShaderMaterial, Vector3, AdditiveBlending,
} from './vendor/three.min.mjs';

const rand = (a, b) => a + Math.random() * (b - a);
const TONE = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';

// One draw call for both glowing and smoky particles: `glow` 1 adds light, 0 covers.
export class Particles {
  constructor(max) {
    this.max = max;
    this.live = [];
    this.geo = new BufferGeometry();
    this.a = {};
    for (const [name, size] of [['position', 3], ['tint', 4], ['info', 2]]) {
      this.a[name] = new BufferAttribute(new Float32Array(max * size), size).setUsage(DynamicDrawUsage);
      this.geo.setAttribute(name, this.a[name]);
    }
    this.mat = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
      uniforms: { px: { value: 600 } },
      vertexShader: `attribute vec4 tint; attribute vec2 info; uniform float px; varying vec4 vT; varying float vG;
        void main(){ vT = tint; vG = info.y; vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_PointSize = info.x * px / max(.3, -p.z); }`,
      fragmentShader: `varying vec4 vT; varying float vG;
        void main(){ float d = length(gl_PointCoord - .5) * 2.; if (d > 1.) discard;
          float a = mix(1. - smoothstep(.55, 1., d), pow(1. - d, 1.8), vG) * vT.a;
          gl_FragColor = vec4(vT.rgb, 1.); ${TONE}
          gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1. - vG)); }`,
    });
    this.points = new Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 20;
  }

  // o: pos, vel, color, size, grow, life, gravity, drag, glow, alpha
  add(o) {
    if (this.live.length >= this.max) this.live.shift();
    this.live.push({
      p: o.pos.clone(), v: o.vel || new Vector3(), c: new Color(o.color).multiplyScalar(o.boost || 1), size: o.size, grow: o.grow || 0,
      life: o.life, max: o.life, g: o.gravity || 0, drag: o.drag || 0, glow: o.glow ?? 1, alpha: o.alpha ?? 1,
    });
  }

  burst(pos, color, n, speed, o = {}) {
    for (let i = 0; i < n; i++) {
      const v = new Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().multiplyScalar(speed * rand(0.35, 1));
      if (o.up) v.y = Math.abs(v.y) + o.up;
      this.add({ pos, vel: v, color, size: rand(0.6, 1.3) * (o.size || 0.14), life: rand(0.5, 1) * (o.life || 0.8), gravity: o.gravity ?? 5, drag: o.drag ?? 1.2, glow: o.glow ?? 1, alpha: o.alpha, boost: o.boost ?? 1.6, grow: o.grow });
    }
  }

  update(dt) {
    let n = 0;
    this.live = this.live.filter((p) => (p.life -= dt) > 0);
    for (const p of this.live) {
      p.v.y -= p.g * dt;
      p.v.multiplyScalar(Math.max(0, 1 - p.drag * dt));
      p.p.addScaledVector(p.v, dt);
      if (p.p.y < 0.02) {
        p.p.y = 0.02;
        p.v.y *= -0.35;
      }
      const k = p.life / p.max;
      this.a.position.setXYZ(n, p.p.x, p.p.y, p.p.z);
      this.a.tint.setXYZW(n, p.c.r, p.c.g, p.c.b, p.alpha * Math.min(1, k * 1.8));
      this.a.info.setXY(n, Math.max(0, p.size + p.grow * (p.max - p.life)), p.glow);
      n++;
    }
    this.geo.setDrawRange(0, n);
    for (const k in this.a) this.a[k].needsUpdate = true;
  }
}

export class Confetti {
  constructor(max) {
    this.max = max;
    this.bits = Array.from({ length: max }, () => ({ life: 0, p: new Vector3(0, -9, 0), v: new Vector3(), r: new Euler(), w: new Vector3(), s: 1 }));
    this.next = 0;
    this.mesh = new InstancedMesh(new PlaneGeometry(0.13, 0.075), new MeshStandardMaterial({ side: DoubleSide, roughness: 0.35, metalness: 0.2, emissive: '#ffffff', emissiveIntensity: 0.06 }), max);
    this.mesh.frustumCulled = false;
    this.m = new Matrix4();
    this.q = new Quaternion();
    this.sc = new Vector3();
    const c = new Color('#fff');
    for (let i = 0; i < max; i++) this.mesh.setColorAt(i, c);
    this.awake = true;
  }

  shoot(pos, n, colors, spread = 3, up = 6) {
    const c = new Color();
    for (let i = 0; i < n; i++) {
      const b = this.bits[this.next];
      b.life = rand(2, 3.6);
      b.p.copy(pos);
      b.v.set(rand(-1, 1) * spread, rand(0.4, 1) * up, rand(-0.3, 1) * spread);
      b.w.set(rand(-9, 9), rand(-9, 9), rand(-9, 9));
      b.s = rand(0.7, 1.5);
      this.mesh.setColorAt(this.next, c.set(colors[i % colors.length]));
      this.next = (this.next + 1) % this.max;
    }
    this.mesh.instanceColor.needsUpdate = true;
    this.awake = true;
  }

  update(dt, time) {
    if (!this.awake) return;
    this.awake = false;
    this.bits.forEach((b, i) => {
      if (b.life > 0) {
        this.awake = true;
        b.life -= dt;
        b.v.multiplyScalar(Math.max(0, 1 - 1.9 * dt));
        b.v.y -= 3.6 * dt;
        b.p.addScaledVector(b.v, dt);
        b.p.x += Math.sin(time * 4 + i) * 0.5 * dt;
        if (b.p.y > 0.03) {
          b.r.x += b.w.x * dt;
          b.r.y += b.w.y * dt;
        } else {
          b.p.y = 0.03;
          b.r.set(Math.PI / 2, 0, b.r.z);
          b.v.set(0, 0, 0);
        }
      }
      const s = Math.max(0, Math.min(1, b.life * 2)) * b.s;
      this.mesh.setMatrixAt(i, this.m.compose(b.p, this.q.setFromEuler(b.r), this.sc.setScalar(s)));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// A camera-facing ribbon behind the ball.
export class Trail {
  constructor(len = 22) {
    this.len = len;
    this.pts = [];
    this.geo = new BufferGeometry();
    this.pos = new BufferAttribute(new Float32Array(len * 6), 3).setUsage(DynamicDrawUsage);
    this.fade = new BufferAttribute(new Float32Array(len * 4), 2).setUsage(DynamicDrawUsage);
    this.geo.setAttribute('position', this.pos);
    this.geo.setAttribute('fade', this.fade);
    const idx = [];
    for (let i = 1; i < len; i++) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
    this.geo.setIndex(idx);
    this.color = new Color('#fff');
    this.mesh = new Mesh(this.geo, new ShaderMaterial({
      transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending,
      uniforms: { color: { value: this.color }, amt: { value: 1 } },
      vertexShader: 'attribute vec2 fade; varying vec2 vF; void main(){ vF = fade; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 vF; uniform vec3 color; uniform float amt;
        void main(){ float a = vF.x * vF.x * (1. - vF.y * vF.y) * amt; gl_FragColor = vec4(mix(color, vec3(1.), vF.x * .35) * a, a); ${TONE} }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 15;
  }

  reset() {
    this.pts.length = 0;
  }

  update(p, width, eye) {
    if (p) this.pts.push(p.clone());
    else this.pts.shift();
    while (this.pts.length > this.len) this.pts.shift();
    const n = this.pts.length;
    this.mesh.visible = n > 1;
    if (n < 2) return;
    const d = new Vector3();
    const side = new Vector3();
    for (let i = 0; i < n; i++) {
      const q = this.pts[i];
      d.subVectors(this.pts[Math.min(n - 1, i + 1)], this.pts[Math.max(0, i - 1)]);
      side.subVectors(eye, q).cross(d).normalize().multiplyScalar(width * (0.25 + (0.75 * i) / (n - 1)));
      this.pos.setXYZ(i * 2, q.x + side.x, q.y + side.y, q.z + side.z);
      this.pos.setXYZ(i * 2 + 1, q.x - side.x, q.y - side.y, q.z - side.z);
      this.fade.setXY(i * 2, i / (n - 1), 1);
      this.fade.setXY(i * 2 + 1, i / (n - 1), -1);
    }
    this.geo.setDrawRange(0, (n - 1) * 6);
    this.pos.needsUpdate = true;
    this.fade.needsUpdate = true;
  }
}
