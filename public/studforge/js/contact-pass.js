// Contact shading for the interactive viewer (Three r128). Resolve the same MSAA
// colour and depth used to draw the scene, so even large kits need no second draw
// of their bricks. No normals buffer, external textures, or changes to picking.
window.StudForgeContactPass = class StudForgeContactPass {
    static create(renderer, quality) {
        if (quality !== 'high' || !renderer.capabilities.isWebGL2) return null;
        const gl = renderer.getContext();
        // The multisampled and resolved depth formats must agree for a WebGL2 blit.
        const supports = format => gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES)?.includes(4);
        if (!supports(gl.RGBA8) || !supports(gl.DEPTH_COMPONENT24)) return null;
        return new StudForgeContactPass();
    }

    constructor() {
        this.scene = new THREE.Scene();
        this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
        this.uniforms = {
            colorMap: { value: null }, depthMap: { value: null },
            texel: { value: new THREE.Vector2() },
            inverseProjection: { value: new THREE.Matrix4() },
            pixelScale: { value: 1 },
        };
        this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
            uniforms: this.uniforms, toneMapped: false, depthTest: false, depthWrite: false,
            vertexShader: `
                varying vec2 vUv;
                void main() {
                    vUv = uv;
                    gl_Position = vec4(position.xy, 0., 1.);
                }`,
            fragmentShader: `
                uniform sampler2D colorMap, depthMap;
                uniform mat4 inverseProjection;
                uniform vec2 texel;
                uniform float pixelScale;
                varying vec2 vUv;

                vec3 positionAt(vec2 uv) {
                    float depth = textureLod(depthMap, uv, 0.).x;
                    vec4 p = inverseProjection * vec4(vec3(uv, depth) * 2. - 1., 1.);
                    return p.xyz / p.w;
                }

                // Choose the neighbour on the same face at silhouette edges.
                vec3 tangentAt(vec3 p, vec2 offset) {
                    vec3 a = positionAt(vUv + offset) - p;
                    vec3 b = p - positionAt(vUv - offset);
                    return abs(a.z) < abs(b.z) ? a : b;
                }

                // Restore fine detail after MSAA without a second scene pass.
                // Only adjust local luminance, bounded by the actual neighbours.
                // Fade to zero on hard silhouettes, lettering and high contrast edges.
                float luma(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }
                vec3 detail(vec3 color) {
                    vec2 dx = vec2(texel.x,0.), dy = vec2(0.,texel.y);
                    float a = luma(texture2D(colorMap,vUv+dx).rgb);
                    float b = luma(texture2D(colorMap,vUv-dx).rgb);
                    float c = luma(texture2D(colorMap,vUv+dy).rgb);
                    float d = luma(texture2D(colorMap,vUv-dy).rgb);
                    float y = luma(color);
                    float low = min(y,min(min(a,b),min(c,d)));
                    float high = max(y,max(max(a,b),max(c,d)));
                    float gain = .36 * (1. - smoothstep(.16,.42,high-low));
                    float delta = clamp((y-.25*(a+b+c+d))*gain,-.024,.024);
                    return clamp(color + clamp(delta,low-y,high-y),0.,1.);
                }
                void main() {
                    // r128 writes tone-mapped sRGB to the colour target. Pass it through once.
                    vec4 base = texture2D(colorMap, vUv);
                    if (texture2D(depthMap, vUv).x >= 1.) { gl_FragColor = base; return; }
                    vec3 p = positionAt(vUv);
                    vec3 n = cross(tangentAt(p, vec2(texel.x, 0.)), tangentAt(p, vec2(0., texel.y)));
                    n *= inversesqrt(max(1e-16, dot(n,n)));

                    // About one stud in view space. Limit the reach at macro zoom and
                    // reject distant surfaces so fins and floating pieces cast no halos.
                    float pixel = -p.z * pixelScale;
                    float radius = min(1.35, 32. * pixel);
                    float reach = clamp(radius / pixel, 2., 26.);
                    float shade = 0.;
                    // Deterministic golden-angle spiral. No noise or frame jitter on orbit.
                    vec2 axis = vec2(1., 0.);
                    for (int i = 0; i < 12; i++) {
                        float r = 1. + (reach - 1.) * (float(i) / 12.);
                        vec3 d = positionAt(vUv + floor(axis * r + .5) * texel) - p;
                        float dist = length(d);
                        float angle = dot(n, d) / max(dist, .001);
                        shade += max(0., angle - .11) * (1. - smoothstep(.18 * radius, radius, dist));
                        axis = mat2(-.73737, .67549, -.67549, -.73737) * axis;
                    }
                    gl_FragColor = vec4(detail(base.rgb) * (1. - min(.42, shade * .12)), base.a);
                }`,
        }));
        this.quad.frustumCulled = false;
        this.scene.add(this.quad);
    }

    render(renderer, scene, camera) {
        if (this.disabled) return false;
        const {width, height} = renderer.getRenderTarget() || renderer.domElement;
        // Cap the additional multisample attachments at ~96 MB. Use direct rendering
        // for oversized canvases and release the buffers while they aren't in use.
        if (!width || !height || width * height > 2400000) {
            this.releaseTarget();
            return false;
        }
        const u = this.uniforms;
        const resized = this.target?.width !== width || this.target?.height !== height;
        if (resized) {
            this.releaseTarget();
            this.target = new THREE.WebGLMultisampleRenderTarget(width, height, {
                encoding: THREE.sRGBEncoding,
                depthTexture: new THREE.DepthTexture(width, height, THREE.UnsignedIntType),
            });
            this.target.samples = 4;
            u.colorMap.value = this.target.texture;
            u.depthMap.value = this.target.depthTexture;
            u.texel.value.set(1 / width, 1 / height);
        }
        u.inverseProjection.value.copy(camera.projectionMatrixInverse);
        u.pixelScale.value = 2 / (camera.projectionMatrix.elements[5] * height);
        const previous = renderer.getRenderTarget();
        try {
            renderer.setRenderTarget(this.target);
            if (resized) {
                const gl = renderer.getContext();
                this.disabled = gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE;
            }
            if (!this.disabled) renderer.render(scene, camera);
        } finally {
            renderer.setRenderTarget(previous);
        }
        if (this.disabled) {
            this.releaseTarget();
            return false;
        }
        renderer.render(this.scene, this.camera);
        return true;
    }

    releaseTarget() {
        this.target?.dispose();
        this.target = null;
        this.uniforms.colorMap.value = this.uniforms.depthMap.value = null;
    }

    dispose() {
        this.releaseTarget();
        this.quad.material.dispose();
        this.quad.geometry.dispose();
    }
};
