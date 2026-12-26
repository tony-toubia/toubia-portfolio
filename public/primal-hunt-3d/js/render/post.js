/**
 * HDR pipeline: scene -> bloom pyramid -> composite (light shafts, tone mapping,
 * grading, damage and stealth overlays). On low quality the scene is drawn
 * straight to the screen instead.
 */
class PostProcess {
    constructor(renderer, quality) {
        this.r = renderer; this.q = quality;
        this.state = { hurt: 0, low: 0, stealth: 0, sense: 0, flash: new THREE.Color(0, 0, 0), sun: new THREE.Vector3(), down: 0 };
        this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false;
        this.scene = new THREE.Scene(); this.scene.add(this.quad); this.cam = new THREE.Camera();
        const vs = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
        const make = (fragmentShader, uniforms, extra = {}) => new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: 'varying vec2 vUv;\n' + fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
        this.down = make(`uniform sampler2D t; uniform vec2 px; uniform float first;
            vec3 s(vec2 o) { vec3 c = min(texture2D(t, vUv + o * px).rgb, vec3(24.0)); if (first > 0.5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(0.75, 1.9, l); } return c; }
            void main() { gl_FragColor = vec4(s(vec2(0.0)) * 0.25 + (s(vec2(-1.0, -1.0)) + s(vec2(1.0, -1.0)) + s(vec2(-1.0, 1.0)) + s(vec2(1.0, 1.0))) * 0.125 + (s(vec2(-2.0, 0.0)) + s(vec2(2.0, 0.0)) + s(vec2(0.0, -2.0)) + s(vec2(0.0, 2.0))) * 0.0625, 1.0); }`,
            { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
        this.up = make(`uniform sampler2D t; uniform vec2 px; uniform float k;
            void main() { vec3 c = texture2D(t, vUv).rgb * 4.0; for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) if (i != 0 || j != 0) c += texture2D(t, vUv + vec2(float(i), float(j)) * px).rgb * ((i == 0 || j == 0) ? 2.0 : 1.0); gl_FragColor = vec4(c / 16.0 * k, 1.0); }`,
            { t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
        this.final = make(`uniform sampler2D scene, bloom; uniform vec3 sun, flash; uniform float time, hurt, low, stealth, sense, down, aspect, shafts, exposure;
            float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
            vec3 aces(vec3 v) {
                v = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * v;
                vec3 a = v * (v + 0.0245786) - 0.000090537, b = v * (0.983729 * v + 0.4329510) + 0.238081; v = a / b;
                return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * v, 0.0, 1.0);
            }
            void main() {
                vec2 c = vUv - 0.5; float r2 = dot(c * vec2(aspect, 1.0), c * vec2(aspect, 1.0)) / (0.25 + 0.25 * aspect * aspect);
                float ab = (0.0006 + hurt * 0.006 + sense * 0.0025) * r2 * 2.0;
                vec3 col = vec3(texture2D(scene, vUv + c * ab).r, texture2D(scene, vUv).g, texture2D(scene, vUv - c * ab).b);
                vec3 bl = texture2D(bloom, vUv).rgb; col += bl * 0.16;
                if (shafts > 0.5 && sun.z > 0.0) {
                    vec2 d = (sun.xy - vUv) / 14.0, p = vUv; vec3 acc = vec3(0.0); float w = 1.0;
                    p += d * hash(gl_FragCoord.xy + time); for (int i = 0; i < 14; i++) { acc += texture2D(bloom, p).rgb * w; w *= 0.93; p += d; }
                    col += acc / 14.0 * vec3(1.0, 0.72, 0.45) * 0.20 * sun.z * (1.0 - smoothstep(0.2, 1.3, length((sun.xy - vUv) * vec2(aspect, 1.0))));
                }
                col = aces(col * exposure);
                float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
                // Teal shadows, warm highlights, a touch more saturation.
                col = mix(vec3(l), col, 1.14 - low * 0.55 - down * 0.75);
                col += (vec3(-0.012, 0.006, 0.016) * (1.0 - smoothstep(0.0, 0.45, l)) + vec3(0.018, 0.006, -0.014) * smoothstep(0.35, 0.9, l));
                col = mix(col, col * col * (3.0 - 2.0 * col), 0.22);
                float vig = smoothstep(0.25, 1.25, r2);
                col *= 1.0 - vig * 0.36;
                float pulse = 0.7 + 0.3 * sin(time * 6.0);
                col = mix(col, vec3(0.55, 0.02, 0.01), clamp(vig * (hurt * 0.9 + low * 0.55 * pulse) + hurt * 0.05, 0.0, 0.75));
                col = mix(col, l * vec3(0.55, 0.75, 1.0), clamp(stealth * (0.22 + vig * 0.5), 0.0, 0.8));
                col = mix(col, l * vec3(1.15, 0.72, 0.38), sense * 0.6);
                col += flash;
                col = pow(max(col, 0.0), vec3(1.0 / 2.2));
                col += (hash(gl_FragCoord.xy * 0.7 + fract(time) * 61.0) - 0.5) * 0.022;
                gl_FragColor = vec4(col, 1.0);
            }`, { scene: { value: null }, bloom: { value: null }, sun: { value: this.state.sun }, flash: { value: this.state.flash }, time: { value: 0 }, hurt: { value: 0 }, low: { value: 0 }, stealth: { value: 0 }, sense: { value: 0 }, down: { value: 0 }, aspect: { value: 1 }, shafts: { value: quality.shafts ? 1 : 0 }, exposure: { value: 1.18 } });
        this.targets = [];
    }

    resize(w, h) {
        this.free();
        if (!this.q.post) return;
        const opt = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
        this.main = new THREE.WebGLRenderTarget(w, h, { ...opt, depthBuffer: true, samples: this.q.samples });
        this.levels = [];
        for (let i = 0, a = w >> 1, b = h >> 1; i < 5 && Math.min(a, b) > 6; i++, a >>= 1, b >>= 1) this.levels.push(new THREE.WebGLRenderTarget(a, b, opt));
        this.final.uniforms.aspect.value = w / h;
        this.targets = [this.main, ...this.levels];
    }
    free() { for (const t of this.targets) t.dispose(); this.targets = []; }

    pass(material, target, clear = true) {
        this.quad.material = material;
        this.r.setRenderTarget(target);
        this.r.autoClear = clear;
        this.r.render(this.scene, this.cam);
        this.r.autoClear = true;
    }

    render(scene, camera, time) {
        const r = this.r, s = this.state;
        if (!this.q.post) { r.setRenderTarget(null); r.render(scene, camera); return; }
        r.setRenderTarget(this.main); r.render(scene, camera);
        let src = this.main;
        this.levels.forEach((t, i) => { const u = this.down.uniforms; u.t.value = src.texture; u.px.value.set(1 / src.width, 1 / src.height); u.first.value = i ? 0 : 1; this.pass(this.down, t); src = t; });
        for (let i = this.levels.length - 1; i > 0; i--) { const u = this.up.uniforms, a = this.levels[i]; u.t.value = a.texture; u.px.value.set(1 / a.width, 1 / a.height); u.k.value = 1; this.pass(this.up, this.levels[i - 1], false); }
        const u = this.final.uniforms;
        u.scene.value = this.main.texture; u.bloom.value = this.levels[0].texture; u.time.value = time;
        for (const k of ['hurt', 'low', 'stealth', 'sense', 'down']) u[k].value = s[k];
        this.pass(this.final, null);
    }

    dispose() { this.free(); for (const m of [this.down, this.up, this.final]) m.dispose(); this.quad.geometry.dispose(); }
}
