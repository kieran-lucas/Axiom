// ============================================================================
// SILVERFANG: LUNA DRAGON — WEBGL2 AAA SILVER DRAGON & VOLUMETRIC SHADER ENGINE
// 64-Segment GPU Spine-Skinned Metallic Silver Dragon + Volumetric Lunar Tempest
// + Counter-Rotating Celestial Seal + Helical Plasma Beam + Camera-Locked World Space
// ============================================================================

export const DRAGON_SEGMENTS = 64;
export const DRAGON_HEAD_RIGID = 10;
export const SILVER_DRAGON_SPINE_Y = 0.548;

export interface SpineNode {
  x: number;
  y: number;
  angle: number;
}

export interface CameraTransform {
  x: number;    // World offset X (center/shake)
  y: number;    // World offset Y (center/shake)
  zoom: number; // Camera zoom (1.0 = normal, 1.07 = finisher/summon zoom)
  cx: number;   // Screen pivot X (vw * 0.5)
  cy: number;   // Screen pivot Y (vh * 0.5)
}

const GLSL_NOISE = `
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
float fbm3(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 3; i++) {
    v += a * vnoise(p);
    p = rot * p * 2.04 + vec2(11.7, 29.3);
    a *= 0.5;
  }
  return v;
}
`;

const DRAGON_VERT = `#version 300 es
precision highp float;
in vec2 a_pos;
in vec2 a_uv;
uniform vec2 u_res;
uniform vec4 u_cam; // xy = offset, z = zoom, w = unused
uniform vec2 u_pivot;
out vec2 v_uv;
void main() {
  vec2 p = (a_pos - u_pivot) * u_cam.z + u_pivot + u_cam.xy;
  vec2 clip = (p / u_res) * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  v_uv = a_uv;
}
`;

const DRAGON_FRAG = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_tex;
uniform float u_alpha;
uniform float u_time;
uniform float u_charge;
uniform float u_ghost;
out vec4 outColor;
void main() {
  vec4 c = texture(u_tex, v_uv);
  if (c.a < 0.004) discard;

  vec3 silverAura = vec3(0.76, 0.91, 1.0);
  vec3 cyanCore   = vec3(0.45, 0.86, 1.0);

  if (u_ghost > 0.5) {
    float edgeFade = smoothstep(0.0, 0.2, v_uv.x);
    vec3 gRgb = mix(c.rgb, mix(cyanCore, silverAura, 0.55) * c.a, 0.85);
    float ga = c.a * u_alpha * (0.65 + 0.35 * edgeFade);
    outColor = vec4(gRgb * (ga / max(c.a, 0.001)), ga);
    return;
  }

  // Flowing metallic moonlight sheen traveling down the dragon's silver scales
  float wave1 = sin(v_uv.x * 22.0 - u_time * 9.5) * 0.5 + 0.5;
  float wave2 = sin(v_uv.x * 9.0 + v_uv.y * 8.0 + u_time * 4.2) * 0.5 + 0.5;
  float w1sq = wave1 * wave1;
  float spec = (w1sq * w1sq) * 0.26 + (wave2 * wave2) * 0.09;

  // Rim highlight along dorsal mane & belly edge
  float edgeDist = abs(v_uv.y - 0.5) * 2.0;
  float rim = smoothstep(0.55, 0.96, edgeDist) * (0.14 + u_charge * 0.22);

  // Head & spinal lunar energy glow when charging breath or lightning
  float spineVein = exp(-((v_uv.y - 0.52) * 8.0) * ((v_uv.y - 0.52) * 8.0)) * u_charge * 0.24;
  float headGlow = smoothstep(0.66, 0.96, v_uv.x) * u_charge * 0.56;

  vec3 boost = silverAura * (spec + rim + 0.06) + cyanCore * (headGlow + spineVein);
  vec3 lit = min(c.rgb + boost * c.a, vec3(c.a));
  outColor = vec4(lit * u_alpha, c.a * u_alpha);
}
`;

const QUAD_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_unit;
uniform vec2 u_res;
uniform vec2 u_center;
uniform vec2 u_half;
uniform float u_rot;
uniform vec4 u_cam;
uniform vec2 u_pivot;
out vec2 v_local;
out vec2 v_uv;
void main() {
  vec2 s = a_unit * u_half;
  float c = cos(u_rot);
  float sn = sin(u_rot);
  vec2 worldPos = u_center + vec2(s.x * c - s.y * sn, s.x * sn + s.y * c);
  vec2 p = (worldPos - u_pivot) * u_cam.z + u_pivot + u_cam.xy;
  vec2 clip = (p / u_res) * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  v_local = a_unit;
  v_uv = a_unit * 0.5 + 0.5;
}
`;

const SEAL_FRAG = `#version 300 es
precision highp float;
in vec2 v_local;
uniform float u_time;
uniform float u_alpha;
out vec4 outColor;
${GLSL_NOISE}
void main() {
  float r = length(v_local);
  if (r > 1.0) discard;
  float ang = atan(v_local.y, v_local.x);

  // Concentric razor-sharp celestial rings
  float d1 = (r - 0.93) / 0.015;
  float d2 = (r - 0.83) / 0.012;
  float d3 = (r - 0.62) / 0.014;
  float d4 = (r - 0.34) / 0.013;
  float rings = exp(-(d1*d1))*1.3 + exp(-(d2*d2))*0.95 + exp(-(d3*d3))*1.05 + exp(-(d4*d4))*0.85;

  // Dual counter-rotating runic inscription bands
  float bandOut = smoothstep(0.82, 0.85, r) * smoothstep(0.94, 0.91, r);
  float runesOut = bandOut * smoothstep(0.08, 0.42, sin((ang + u_time * 0.9) * 28.0)) * 1.05;
  float bandIn = smoothstep(0.36, 0.39, r) * smoothstep(0.46, 0.43, r);
  float runesIn = bandIn * smoothstep(0.1, 0.45, sin((ang - u_time * 1.45) * 16.0)) * 0.9;

  // Interlocking rotating octagram star
  float c1 = cos(u_time * 0.62); float s1 = sin(u_time * 0.62);
  vec2 p1 = vec2(v_local.x * c1 - v_local.y * s1, v_local.x * s1 + v_local.y * c1);
  float dq1 = (max(abs(p1.x), abs(p1.y)) - 0.58) / 0.014;
  float c2 = cos(-u_time * 0.62 + 0.7854); float s2 = sin(-u_time * 0.62 + 0.7854);
  vec2 p2 = vec2(v_local.x * c2 - v_local.y * s2, v_local.x * s2 + v_local.y * c2);
  float dq2 = (max(abs(p2.x), abs(p2.y)) - 0.58) / 0.014;
  float star = (exp(-(dq1*dq1)) + exp(-(dq2*dq2))) * smoothstep(0.86, 0.76, r);

  // Inner lunar vortex mist
  float swirl = fbm3(vec2(ang * 2.5 - u_time * 2.8, r * 4.5 - u_time * 1.8));
  float mist = smoothstep(0.98, 0.08, r) * (0.20 + 0.34 * swirl);
  float coreBloom = exp(-(r * 4.2) * (r * 4.2)) * (0.55 + 0.25 * sin(u_time * 8.0));

  float energy = clamp(rings + runesOut + runesIn + star + coreBloom, 0.0, 1.7);
  vec3 deepSilver = vec3(0.32, 0.62, 0.96);
  vec3 brightSilver = vec3(0.84, 0.95, 1.0);
  vec3 col = mix(deepSilver, brightSilver, clamp(energy * 0.72 + swirl * 0.38, 0.0, 1.0));
  col = mix(col, vec3(1.0), clamp(max(0.0, energy - 0.48), 0.0, 1.0));

  float a = clamp((energy * 0.9 + mist * 0.58) * u_alpha, 0.0, 0.96);
  if (a < 0.004) discard;
  outColor = vec4(col * a, a);
}
`;

const BEAM_FRAG = `#version 300 es
precision highp float;
in vec2 v_local;
in vec2 v_uv;
uniform float u_time;
uniform float u_power;
out vec4 outColor;
${GLSL_NOISE}
void main() {
  float x = v_uv.x;
  float y = v_local.y;
  float cone = mix(0.20, 1.05, pow(max(0.0001, x), 0.54));
  float ny = y / cone;
  float absNy = abs(ny);
  if (absNy > 1.3) discard;

  // Domain-warped high-velocity plasma turbulence
  float warp = fbm3(vec2(x * 4.0 - u_time * 9.0, ny * 2.2));
  float turb = fbm3(vec2(x * 7.5 - u_time * 15.0 + warp * 0.8, ny * 3.1));

  float radial = exp(-(absNy * absNy) * (2.2 + (1.0 - turb) * 1.4));
  float core = exp(-(absNy * absNy) * 15.0) * (0.82 + 0.18 * sin(x * 36.0 - u_time * 42.0));

  // Twin counter-rotating helical lunar ribbons
  float h1 = sin(x * 16.0 - u_time * 28.0) * 0.46;
  float h2 = sin(x * 16.0 - u_time * 28.0 + 3.14159) * 0.46;
  float h3 = sin(x * 26.0 - u_time * 38.0 + 1.57) * 0.25;
  float d1 = (ny - h1) * 7.5;
  float d2 = (ny - h2) * 7.5;
  float d3 = (ny - h3) * 9.0;
  float strand = exp(-(d1 * d1)) + exp(-(d2 * d2)) + exp(-(d3 * d3)) * 0.55;

  // Intense muzzle star flare at dragon jaw (x ~ 0.04)
  float mx = (x - 0.03) * 9.0;
  float my = y * 3.4;
  float muzzle = exp(-(mx * mx + my * my)) * 1.25;

  float env = smoothstep(0.0, 0.04, x) * smoothstep(1.0, 0.76, x);
  vec3 outer = vec3(0.34, 0.68, 1.0);
  vec3 mid   = vec3(0.80, 0.94, 1.0);
  vec3 col = mix(outer, mid, clamp(radial * (0.65 + turb * 0.65), 0.0, 1.0));
  col = mix(col, vec3(1.0), clamp(core * 1.2 + strand * 0.7 + muzzle, 0.0, 1.0));

  float a = clamp(((radial * (0.62 + turb * 0.58) + core * 0.98 + strand * 0.6) * env + muzzle * 0.85) * u_power, 0.0, 0.99);
  if (a < 0.004) discard;
  outColor = vec4(col * a, a);
}
`;

const RING_FRAG = `#version 300 es
precision highp float;
in vec2 v_local;
uniform float u_time;
uniform float u_progress;
uniform float u_alpha;
uniform float u_tint; // 0 = silver-ice, 1 = crimson-boss, 2 = gold-cyan parry/perfect-dodge
out vec4 outColor;
${GLSL_NOISE}
void main() {
  float r = length(v_local);
  if (r > 1.0) discard;
  float ang = atan(v_local.y, v_local.x);
  float ringR = mix(0.12, 0.94, u_progress);
  float dist = r - ringR;
  float turb = fbm3(vec2(ang * 4.5 + u_time * 3.0, r * 6.5 - u_progress * 4.5));
  float en = dist / (0.04 + u_progress * 0.025);
  float edge = exp(-(en * en));
  float innerRim = exp(-(((dist + 0.075) / 0.022) * ((dist + 0.075) / 0.022))) * 0.45;
  float wake = smoothstep(-0.26, 0.0, dist) * smoothstep(0.05, -0.02, dist) * smoothstep(0.25, 0.78, turb);
  float energy = edge * (0.76 + turb * 0.45) + wake * 0.58 + innerRim;

  vec3 cDeep = vec3(0.42, 0.74, 1.0);
  vec3 cBright = vec3(0.92, 0.98, 1.0);
  if (u_tint > 1.5) {
    cDeep = vec3(0.22, 0.88, 0.98);
    cBright = vec3(0.96, 1.0, 0.86);
  } else if (u_tint > 0.5) {
    cDeep = vec3(0.82, 0.12, 0.30);
    cBright = vec3(1.0, 0.76, 0.82);
  }
  vec3 col = mix(cDeep, cBright, clamp(edge, 0.0, 1.0));
  col = mix(col, vec3(1.0), clamp(edge * edge * 0.9, 0.0, 1.0));
  float fade = (1.0 - u_progress) * (1.0 - u_progress * 0.45);
  float a = clamp(energy * fade * u_alpha, 0.0, 0.96);
  if (a < 0.004) discard;
  outColor = vec4(col * a, a);
}
`;

const MIST_FRAG = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform float u_time;
uniform float u_intensity;
uniform float u_flash;
out vec4 outColor;
${GLSL_NOISE}
void main() {
  if (u_intensity <= 0.004) discard;
  vec2 uv = v_uv;
  // Swirling high-altitude lunar storm cloud canopy (concentrated in upper sky + horizon mist)
  vec2 p1 = vec2(uv.x * 3.8 - u_time * 0.24, uv.y * 2.4);
  float warp = fbm3(p1 + vec2(u_time * 0.12, -u_time * 0.07));
  float cloud = fbm3(p1 * 1.4 + vec2(warp * 1.3, warp * 0.6));
  float topMask = smoothstep(0.68, 0.05, uv.y);
  float botMask = smoothstep(0.62, 0.86, uv.y) * smoothstep(1.0, 0.80, uv.y) * 0.55;
  float mask = clamp(topMask + botMask, 0.0, 1.0);

  float density = smoothstep(0.32, 0.78, cloud) * mask * u_intensity;
  if (density < 0.004) discard;

  vec3 darkStorm = vec3(0.08, 0.15, 0.28);
  vec3 silverEdge = vec3(0.66, 0.84, 1.0);
  float ridge = smoothstep(0.45, 0.82, cloud);
  vec3 col = mix(darkStorm, silverEdge, ridge * 0.65 + u_flash * 0.6);
  col = mix(col, vec3(0.95, 0.99, 1.0), u_flash * ridge * 0.85);
  float a = clamp(density * (0.42 + u_flash * 0.35), 0.0, 0.72);
  outColor = vec4(col * a, a);
}
`;

function compile(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string): WebGLProgram | null {
  const mk = (t: number, s: string) => {
    const sh = gl.createShader(t);
    if (!sh) return null;
    gl.shaderSource(sh, s);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.error("GLSL error:", gl.getShaderInfoLog(sh));
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  };
  const vs = mk(gl.VERTEX_SHADER, vsSrc);
  const fs = mk(gl.FRAGMENT_SHADER, fsSrc);
  if (!vs || !fs) return null;
  const prog = gl.createProgram();
  if (!prog) return null;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  return gl.getProgramParameter(prog, gl.LINK_STATUS) ? prog : null;
}

export interface SilverGlRenderer {
  readonly ready: boolean;
  clear: (pw: number, ph: number) => void;
  setCamera: (cam: CameraTransform) => void;
  drawTempestMist: (vw: number, vh: number, intensity: number, flash: number, time: number) => void;
  drawSeal: (vw: number, vh: number, x: number, y: number, rx: number, ry: number, alpha: number, time: number) => void;
  drawBeam: (vw: number, vh: number, x0: number, y0: number, x1: number, y1: number, halfW: number, power: number, time: number) => void;
  drawShockwave: (vw: number, vh: number, x: number, y: number, radius: number, progress: number, alpha: number, time: number, tint?: 0 | 1 | 2) => void;
  drawSilverDragon: (
    vw: number,
    vh: number,
    spine: SpineNode[],
    headAngle: number,
    bellySign: number,
    dLen: number,
    time: number,
    alpha: number,
    charge: number,
    ghost: boolean
  ) => void;
}

export function createSilverGlRenderer(
  canvas: HTMLCanvasElement,
  silverDragonUrl: string
): SilverGlRenderer | null {
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    premultipliedAlpha: true,
    antialias: true,
    powerPreference: "high-performance",
  });
  if (!gl) return null;

  const pDragon = compile(gl, DRAGON_VERT, DRAGON_FRAG);
  const pSeal = compile(gl, QUAD_VERT, SEAL_FRAG);
  const pBeam = compile(gl, QUAD_VERT, BEAM_FRAG);
  const pRing = compile(gl, QUAD_VERT, RING_FRAG);
  const pMist = compile(gl, QUAD_VERT, MIST_FRAG);
  if (!pDragon || !pSeal || !pBeam || !pRing || !pMist) return null;

  const dVao = gl.createVertexArray();
  const dVbo = gl.createBuffer();
  const verts = new Float32Array(DRAGON_SEGMENTS * 2 * 4);
  gl.bindVertexArray(dVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, dVbo);
  gl.bufferData(gl.ARRAY_BUFFER, verts.byteLength, gl.DYNAMIC_DRAW);
  const locPos = gl.getAttribLocation(pDragon, "a_pos");
  const locUv = gl.getAttribLocation(pDragon, "a_uv");
  gl.enableVertexAttribArray(locPos);
  gl.vertexAttribPointer(locPos, 2, gl.FLOAT, false, 16, 0);
  gl.enableVertexAttribArray(locUv);
  gl.vertexAttribPointer(locUv, 2, gl.FLOAT, false, 16, 8);
  gl.bindVertexArray(null);

  const qVao = gl.createVertexArray();
  const qVbo = gl.createBuffer();
  gl.bindVertexArray(qVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, qVbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
  gl.bindVertexArray(null);

  const tex = gl.createTexture();
  if (!tex) return null;

  let texReady = false;
  let texW = 1291;
  let texH = 373;
  let cam: CameraTransform = { x: 0, y: 0, zoom: 1, cx: 640, cy: 360 };

  const img = new Image();
  img.onload = () => {
    texW = img.naturalWidth || 1291;
    texH = img.naturalHeight || 373;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    texReady = true;
  };
  img.src = silverDragonUrl;

  const uDrag = {
    res: gl.getUniformLocation(pDragon, "u_res"),
    cam: gl.getUniformLocation(pDragon, "u_cam"),
    pivot: gl.getUniformLocation(pDragon, "u_pivot"),
    alpha: gl.getUniformLocation(pDragon, "u_alpha"),
    time: gl.getUniformLocation(pDragon, "u_time"),
    charge: gl.getUniformLocation(pDragon, "u_charge"),
    ghost: gl.getUniformLocation(pDragon, "u_ghost"),
  };
  const qLocs = (p: WebGLProgram) => ({
    res: gl.getUniformLocation(p, "u_res"),
    cam: gl.getUniformLocation(p, "u_cam"),
    pivot: gl.getUniformLocation(p, "u_pivot"),
    center: gl.getUniformLocation(p, "u_center"),
    half: gl.getUniformLocation(p, "u_half"),
    rot: gl.getUniformLocation(p, "u_rot"),
    time: gl.getUniformLocation(p, "u_time"),
  });
  const uSeal = { ...qLocs(pSeal), alpha: gl.getUniformLocation(pSeal, "u_alpha") };
  const uBeam = { ...qLocs(pBeam), power: gl.getUniformLocation(pBeam, "u_power") };
  const uRing = {
    ...qLocs(pRing),
    progress: gl.getUniformLocation(pRing, "u_progress"),
    alpha: gl.getUniformLocation(pRing, "u_alpha"),
    tint: gl.getUniformLocation(pRing, "u_tint"),
  };
  const uMist = {
    ...qLocs(pMist),
    intensity: gl.getUniformLocation(pMist, "u_intensity"),
    flash: gl.getUniformLocation(pMist, "u_flash"),
  };

  return {
    get ready() {
      return texReady;
    },
    clear(pw, ph) {
      gl.viewport(0, 0, pw, ph);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    },
    setCamera(nextCam) {
      cam = nextCam;
    },
    drawTempestMist(vw, vh, intensity, flash, time) {
      if (intensity <= 0.005) return;
      gl.useProgram(pMist);
      gl.uniform2f(uMist.res, vw, vh);
      gl.uniform4f(uMist.cam, 0, 0, 1, 0);
      gl.uniform2f(uMist.pivot, vw * 0.5, vh * 0.5);
      gl.uniform2f(uMist.center, vw * 0.5, vh * 0.5);
      gl.uniform2f(uMist.half, vw * 0.5, vh * 0.5);
      gl.uniform1f(uMist.rot, 0);
      gl.uniform1f(uMist.time, time);
      gl.uniform1f(uMist.intensity, intensity);
      gl.uniform1f(uMist.flash, flash);
      gl.bindVertexArray(qVao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindVertexArray(null);
    },
    drawSeal(vw, vh, x, y, rx, ry, alpha, time) {
      if (alpha <= 0.01) return;
      gl.useProgram(pSeal);
      gl.uniform2f(uSeal.res, vw, vh);
      gl.uniform4f(uSeal.cam, cam.x, cam.y, cam.zoom, 0);
      gl.uniform2f(uSeal.pivot, cam.cx, cam.cy);
      gl.uniform2f(uSeal.center, x, y);
      gl.uniform2f(uSeal.half, rx, ry);
      gl.uniform1f(uSeal.rot, 0);
      gl.uniform1f(uSeal.time, time);
      gl.uniform1f(uSeal.alpha, alpha);
      gl.bindVertexArray(qVao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindVertexArray(null);
    },
    drawBeam(vw, vh, x0, y0, x1, y1, halfW, power, time) {
      if (power <= 0.01) return;
      const dx = x1 - x0;
      const dy = y1 - y0;
      const len = Math.hypot(dx, dy);
      if (len < 12) return;
      gl.useProgram(pBeam);
      gl.uniform2f(uBeam.res, vw, vh);
      gl.uniform4f(uBeam.cam, cam.x, cam.y, cam.zoom, 0);
      gl.uniform2f(uBeam.pivot, cam.cx, cam.cy);
      gl.uniform2f(uBeam.center, (x0 + x1) * 0.5, (y0 + y1) * 0.5);
      gl.uniform2f(uBeam.half, len * 0.5, halfW);
      gl.uniform1f(uBeam.rot, Math.atan2(dy, dx));
      gl.uniform1f(uBeam.time, time);
      gl.uniform1f(uBeam.power, power);
      gl.bindVertexArray(qVao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindVertexArray(null);
    },
    drawShockwave(vw, vh, x, y, radius, progress, alpha, time, tint = 0) {
      if (alpha <= 0.01 || radius < 8) return;
      gl.useProgram(pRing);
      gl.uniform2f(uRing.res, vw, vh);
      gl.uniform4f(uRing.cam, cam.x, cam.y, cam.zoom, 0);
      gl.uniform2f(uRing.pivot, cam.cx, cam.cy);
      gl.uniform2f(uRing.center, x, y);
      gl.uniform2f(uRing.half, radius, radius);
      gl.uniform1f(uRing.rot, 0);
      gl.uniform1f(uRing.time, time);
      gl.uniform1f(uRing.progress, progress);
      gl.uniform1f(uRing.alpha, alpha);
      gl.uniform1f(uRing.tint, tint);
      gl.bindVertexArray(qVao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindVertexArray(null);
    },
    drawSilverDragon(vw, vh, spine, headAngle, bellySign, dLen, time, alpha, charge, ghost) {
      if (!texReady || alpha <= 0.01) return;
      const dH = dLen * (texH / texW);
      const topExt = SILVER_DRAGON_SPINE_Y * dH;
      const botExt = (1 - SILVER_DRAGON_SPINE_Y) * dH;
      const cosH = Math.cos(headAngle);
      const sinH = Math.sin(headAngle);
      const safeBelly = Math.abs(bellySign) < 0.34 ? (bellySign >= 0 ? 0.34 : -0.34) : bellySign;

      for (let i = 0; i < DRAGON_SEGMENTS; i++) {
        const n = spine[i];
        let tx: number;
        let ty: number;
        if (i <= DRAGON_HEAD_RIGID) {
          tx = cosH;
          ty = sinH;
        } else if (i < DRAGON_SEGMENTS - 1) {
          tx = spine[i - 1].x - spine[i + 1].x;
          ty = spine[i - 1].y - spine[i + 1].y;
          const l = Math.hypot(tx, ty) || 1;
          tx /= l;
          ty /= l;
        } else {
          tx = Math.cos(n.angle);
          ty = Math.sin(n.angle);
        }
        const bnx = -ty * safeBelly;
        const bny = tx * safeBelly;
        const u = 1.0 - i / (DRAGON_SEGMENTS - 1);
        const base = i * 8;
        verts[base + 0] = n.x - bnx * topExt;
        verts[base + 1] = n.y - bny * topExt;
        verts[base + 2] = u;
        verts[base + 3] = 0.0;
        verts[base + 4] = n.x + bnx * botExt;
        verts[base + 5] = n.y + bny * botExt;
        verts[base + 6] = u;
        verts[base + 7] = 1.0;
      }

      gl.useProgram(pDragon);
      gl.uniform2f(uDrag.res, vw, vh);
      gl.uniform4f(uDrag.cam, cam.x, cam.y, cam.zoom, 0);
      gl.uniform2f(uDrag.pivot, cam.cx, cam.cy);
      gl.uniform1f(uDrag.alpha, alpha);
      gl.uniform1f(uDrag.time, time);
      gl.uniform1f(uDrag.charge, charge);
      gl.uniform1f(uDrag.ghost, ghost ? 1.0 : 0.0);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.bindVertexArray(dVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, dVbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, verts);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, DRAGON_SEGMENTS * 2);
      gl.bindVertexArray(null);
    },
  };
}
