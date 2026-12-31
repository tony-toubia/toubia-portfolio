// Contact shading for the interactive viewer (Three r152). Resolve the same MSAA
// colour and depth used to draw the scene, so even large kits need no second draw
// of their bricks. No normals buffer, external textures, or changes to picking.
window.StudForgeContactPass = class StudForgeContactPass {
    static create(renderer, quality) {
        if (!['high','photoreal'].includes(quality) || !renderer.capabilities.isWebGL2) return null;
        const gl = renderer.getContext();
        // The multisampled and resolved depth formats must agree for a WebGL2 blit.
        const supports = format => gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES)?.includes(4);
        if (!supports(gl.RGBA16F) || !supports(gl.DEPTH_COMPONENT24)) return null;
        if (gl.getExtension && !gl.getExtension('EXT_color_buffer_float')) return null;
        return new StudForgeContactPass();
    }

    constructor() {
        this.scene = new THREE.Scene();
        this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
        this.uniforms = {
            colorMap: { value: null }, depthMap: { value: null },
            texel: { value: new THREE.Vector2() },
            inverseProjection: { value: new THREE.Matrix4() },
            pixelScale: { value: 1 }, focusDistance:{value:0},
        };
        this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
            uniforms: this.uniforms, toneMapped: true, depthTest: false, depthWrite: false,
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
                uniform float pixelScale, focusDistance;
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

                // One linear HDR resolve. Use the same eight samples for a two-pixel
                // highlight halo and a shallow, target-locked macro circle of confusion.
                vec3 lens(vec3 color, float distanceToEye) {
                    float coc=focusDistance>0. ? smoothstep(.04,.38,abs(distanceToEye-focusDistance)/focusDistance) : 0.;
                    vec3 blur=vec3(0.), bloom=vec3(0.);
                    vec2 axis=vec2(1.,0.);
                    for(int i=0;i<8;i++) {
                        vec3 sampleColor=texture2D(colorMap,vUv+texel*axis*(i<4?1.2:2.45)).rgb;
                        float lum=dot(sampleColor,vec3(.2126,.7152,.0722));
                        bloom+=sampleColor*clamp((lum-1.15)/max(lum,.001),0.,.8);
                        blur+=sampleColor;
                        axis=mat2(-.73737,.67549,-.67549,-.73737)*axis;
                    }
                    return mix(color,blur*.125,.62*coc)+.18*.125*bloom;
                }
                void main() {
                    vec4 base=texture2D(colorMap,vUv);
                    if(texture2D(depthMap,vUv).x>=1.) {
                        gl_FragColor=linearToOutputTexel(base);
                        return;
                    }
                    vec3 p=positionAt(vUv);
                    vec3 n = cross(tangentAt(p, vec2(texel.x, 0.)), tangentAt(p, vec2(0., texel.y)));
                    n *= inversesqrt(max(1e-16, dot(n,n)));

                    // About one stud in view space. Limit the reach at macro zoom and
                    // reject distant surfaces so fins and floating pieces cast no halos.
                    float pixel = -p.z * pixelScale;
                    float radius = min(.72, 26. * pixel);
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
                    // Silhouettes without explicit chamfers (complex molds) get a
                    // subpixel rolled normal at convex depth discontinuities.
                    vec3 edge=vec3(0.);
                    for(int i=0;i<4;i++) {
                        vec2 offset=i==0?vec2(1,0):i==1?vec2(-1,0):i==2?vec2(0,1):vec2(0,-1);
                        vec3 d=positionAt(vUv+texel*offset)-p;
                        edge.xy+=offset*smoothstep(.6,2.,-dot(n,d)/pixel);
                    }
                    vec3 bevel=normalize(n+edge*.55);
                    float glint=pow(max(0.,dot(bevel,normalize(vec3(-.32,.44,1.)))),10.);
                    vec3 color=lens(base.rgb,-p.z);
                    color+=glint*.16*min(length(edge),1.)*min(.016/pixel,1.);
                    gl_FragColor=vec4(color,base.a);
                    #include <tonemapping_fragment>
                    gl_FragColor.rgb *= 1.-min(.34,shade*.117);
                    gl_FragColor=linearToOutputTexel(gl_FragColor);
                }`,
        }));
        this.quad.frustumCulled = false;
        this.scene.add(this.quad);
    }

    render(renderer, scene, camera, focusDistance=0) {
        if (this.disabled) return false;
        const {width, height} = renderer.getRenderTarget() || renderer.domElement;
        // Cap the additional multisample attachments at ~120 MB. Use direct rendering
        // for oversized canvases and release the buffers while they aren't in use.
        if (!width || !height || width * height > 2400000) {
            this.releaseTarget();
            return false;
        }
        const u = this.uniforms;
        const resized = this.target?.width !== width || this.target?.height !== height;
        if (resized) {
            this.releaseTarget();
            this.target = new THREE.WebGLRenderTarget(width, height, {
                type: THREE.HalfFloatType, colorSpace: THREE.LinearSRGBColorSpace,
                depthTexture: new THREE.DepthTexture(width, height, THREE.UnsignedIntType),
            });
            this.target.samples = 4;
            u.colorMap.value = this.target.texture;
            u.depthMap.value = this.target.depthTexture;
            u.texel.value.set(1 / width, 1 / height);
        }
        u.focusDistance.value=focusDistance;
        u.inverseProjection.value.copy(camera.projectionMatrixInverse);
        u.pixelScale.value = 2 / (camera.projectionMatrix.elements[5] * height);
        const previous = renderer.getRenderTarget(), tone = renderer.toneMapping;
        try {
            renderer.toneMapping=THREE.NoToneMapping;
            renderer.setRenderTarget(this.target);
            if (resized) {
                const gl = renderer.getContext();
                this.disabled = gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE;
            }
            if (!this.disabled) renderer.render(scene, camera);
        } finally {
            renderer.toneMapping=tone;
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
