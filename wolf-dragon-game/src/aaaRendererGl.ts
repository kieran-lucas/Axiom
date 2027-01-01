// ============================================================================
// SILVERFANG AAA — MULTI-PASS WEBGL2 COMPOSITOR + AXIOM DRAGON GPU ENGINE
// Combines ALL proven Axiom Azure/Jade Dragon WebGL2 Shaders:
//  1) 56-Segment Spine-Skinned Imperial Silver Dragon (exact Axiom rig parity!)
//  2) Volumetric Domain-Warped FBM Tornado Funnel (TORNADO_FRAG)
//  3) Rolling Atmospheric Thundercloud Bank w/ Sheet-Lightning (STORM_CLOUD_FRAG)
//  4) Bát Quái Celestial Silver Dragon Magic Array (DOMAIN_FRAG)
//  5) Helical Volumetric Plasma Dragon-Breath Beam (BEAM_FRAG)
//  6) Noise-Eroded Shockwave & Clash Sphere (RING_FRAG)
//  7) Multi-Pass HDR Bloom + Dynamic 2D Point Lights + Shockwave Refraction
//     + Impact Chromatic Aberration + ACES Filmic + Cinema Letterbox!
// ============================================================================

export const DRAGON_SEGMENTS = 56;
export const DRAGON_HEAD_RIGID = 9;
export const SILVER_DRAGON_SPINE_Y = 0.548;

export interface SpineNode {
  x: number;
  y: number;
  angle: number;
}

export interface CameraTransform {
  x: number;
  y: number;
  zoom: number;
  cx: number;
  cy: number;
}

export interface DynamicLight {
  x: number;
  y: number;
  radius: number;
  r: number;
  g: number;
  b: number;
  intensity: number;
}

export interface DistortionWave {
  x: number;
  y: number;
  radius: number;
  strength: number;
}

export interface PostParams {
  time: number;
  bloomStrength: number;
  chroma: number;
  letterbox: number;
  slowMoTint: number;
  vignette: number;
  lights: DynamicLight[];
  distortions: DistortionWave[];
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
float fbm4(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p = rot * p * 2.03 + vec2(17.1, 31.7);
    a *= 0.5;
  }
  return v;
}
`;

const FULL_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_unit;
out vec2 v_uv;
void main() {
  gl_Position = vec4(a_unit, 0.0, 1.0);
  v_uv = a_unit * 0.5 + 0.5;
}
`;

const BLIT_2D_FRAG = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_tex;
out vec4 outColor;
void main() {
  outColor = texture(u_tex, vec2(v_uv.x, 1.0 - v_uv.y));
}
`;

const DRAGON_VERT = `#version 300 es
precision highp float;
in vec2 a_pos;
in vec2 a_uv;
uniform vec2 u_res;
uniform vec4 u_cam;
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
uniform float u_stormFlash;
out vec4 outColor;
void main() {
  vec4 c = texture(u_tex, v_uv);
  if (c.a < 0.004) discard;

  vec3 silverAura = vec3(0.76, 0.92, 1.0);
  vec3 cyanCore   = vec3(0.42, 0.88, 1.0);

  if (u_ghost > 0.5) {
    float edgeFade = smoothstep(0.0, 0.22, v_uv.x);
    vec3 gRgb = mix(c.rgb, mix(cyanCore, silverAura, 0.55) * c.a, 0.86);
    float ga = c.a * u_alpha * (0.65 + 0.35 * edgeFade);
    outColor = vec4(gRgb * (ga / max(c.a, 0.001)), ga);
    return;
  }

  float wave1 = sin(v_uv.x * 16.0 - u_time * 7.8) * 0.5 + 0.5;
  float w1sq = wave1 * wave1;
  float spec = (w1sq * w1sq) * 0.24;
  float rimFlash = u_stormFlash * (0.16 + 0.14 * (1.0 - abs(v_uv.y - 0.5) * 2.0));
  float headGlow = smoothstep(0.68, 0.96, v_uv.x) * u_charge * 0.58;

  vec3 boost = silverAura * (spec + 0.065) + cyanCore * headGlow + vec3(0.96, 1.0, 1.0) * rimFlash;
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

// Inherited directly from Axiom's Volumetric Domain-Warped FBM Tornado Shader!
const TORNADO_FRAG = `#version 300 es
precision highp float;
in vec2 v_local;
in vec2 v_uv;
uniform float u_time;
uniform float u_alpha;
uniform float u_tint; // 0 = silver-cyan, 1 = crimson-boss
out vec4 outColor;
${GLSL_NOISE}
void main() {
  float h = 1.0 - v_uv.y;
  float sway = sin(h * 4.4 - u_time * 5.6) * 0.11 * (0.35 + h * 0.65)
             + cos(h * 2.3 - u_time * 3.4) * 0.045;
  float x = v_local.x - sway;
  float hClamped = clamp(h, 0.0001, 1.0);
  float funnelW = mix(0.11, 0.58, pow(hClamped, 1.32))
                + sin(h * 9.0 - u_time * 8.2) * 0.025 * (0.4 + h);
  float nx = x / max(0.04, funnelW);
  float absNx = abs(nx);
  float vEnv = smoothstep(0.0, 0.14, h) * smoothstep(1.0, 0.72, h);
  float cylAngle = asin(clamp(nx, -0.99, 0.99));
  float fresnel = pow(clamp(absNx, 0.0001, 1.0), 1.8);

  vec2 cloudUv = vec2(cylAngle * 1.15 - u_time * 5.0 + h * 5.8, h * 3.4 - u_time * 3.1);
  vec2 warp = vec2(fbm3(cloudUv + 2.3), fbm3(cloudUv * 1.3 - vec2(u_time * 1.4, 0.0)));
  float cloudDens = fbm4(cloudUv + (warp - 0.5) * 1.15);
  float shellMask = smoothstep(1.12, 0.36, absNx) * vEnv;
  float volCloud = smoothstep(0.28, 0.78, cloudDens) * shellMask;

  float spiralPhaseA = h * 15.5 + cylAngle * 2.2 - u_time * 12.0;
  float spiralPhaseB = h * 23.0 - cylAngle * 1.7 - u_time * 15.5;
  float sA = max(0.0001, sin(spiralPhaseA + warp.x * 2.6));
  float sB = max(0.0001, sin(spiralPhaseB + warp.y * 2.2));
  float bandA = sA * sA * sA * sA * sA;
  float bandB = sB * sB * sB * sB * sB * sB * sB;
  float coreMask = smoothstep(0.96, 0.14, absNx) * vEnv;
  float windRibbons = (bandA * 0.76 + bandB * 0.58) * coreMask * (0.45 + cloudDens * 0.85);
  float eyeCore = exp(-absNx * absNx * 7.5) * vEnv * (0.42 + 0.58 * fbm3(vec2(nx * 2.0, h * 6.0 - u_time * 8.0)));

  vec2 baseP = vec2(v_local.x * 1.35, (h - 0.09) * 5.8);
  float baseDist = length(baseP);
  float baseAng = atan(baseP.y, baseP.x);
  float baseSwirl = fbm3(vec2(baseAng * 2.2 - u_time * 6.8, baseDist * 4.5 - u_time * 2.5));
  float baseCloud = smoothstep(0.75, 0.12, baseDist) * smoothstep(0.22, 0.78, baseSwirl) * 0.8;

  vec3 deepCol = u_tint > 0.5 ? vec3(0.45, 0.06, 0.18) : vec3(0.16, 0.42, 0.74);
  vec3 midCol  = u_tint > 0.5 ? vec3(0.98, 0.28, 0.46) : vec3(0.68, 0.88, 1.0);
  vec3 hotCore = vec3(0.98, 1.0, 1.0);

  float rim = fresnel * shellMask * (0.45 + bandA * 0.55);
  vec3 col = mix(deepCol, midCol, clamp(cloudDens * 1.15 + rim * 0.5, 0.0, 1.0));
  col = mix(col, hotCore, clamp(windRibbons * 0.95 + eyeCore * 0.75, 0.0, 1.0));

  float totalAlpha = clamp(volCloud * 0.68 + windRibbons * 0.9 + eyeCore * 0.5 + baseCloud * 0.55 + rim * 0.34, 0.0, 0.96) * u_alpha;
  if (totalAlpha < 0.004) discard;
  outColor = vec4(col * totalAlpha, totalAlpha);
}
`;

// Inherited directly from Axiom's Rolling Atmospheric Thundercloud Bank Shader!
const STORM_CLOUD_FRAG = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform float u_time;
uniform float u_intensity;
uniform float u_flash;
uniform float u_flashU;
out vec4 outColor;
${GLSL_NOISE}
void main() {
  if (u_intensity <= 0.01 && u_flash <= 0.01) discard;
  float y = v_uv.y;
  vec2 p = vec2(v_uv.x * 5.2 + u_time * 0.16, y * 2.4 - u_time * 0.08);
  vec2 q = vec2(fbm3(p + vec2(3.2, 1.7)), fbm3(p * 1.6 - vec2(u_time * 0.18, 0.5)));
  float n = fbm4(p + (q - 0.5) * 1.25);

  float edgeMask = smoothstep(0.96, 0.12, y + (n - 0.48) * 0.55);
  float sideFade = smoothstep(0.0, 0.08, v_uv.x) * smoothstep(1.0, 0.92, v_uv.x);
  float cloud = smoothstep(0.24, 0.78, n) * edgeMask * (0.65 + 0.35 * sideFade);

  float dStrike = length(vec2((v_uv.x - u_flashU) * 2.6, y * 1.35));
  float sheetGlow = exp(-dStrike * dStrike * 5.2) * u_flash * (0.45 + n * 0.85);

  vec3 cloudDark = vec3(0.03, 0.08, 0.18);
  vec3 cloudEdge = vec3(0.16, 0.34, 0.56);
  vec3 flashTint = vec3(0.75, 0.94, 1.0);

  vec3 col = mix(cloudDark, cloudEdge, smoothstep(0.32, 0.82, n));
  col = mix(col, flashTint, clamp(sheetGlow * 1.35, 0.0, 1.0));
  float sg = clamp(sheetGlow, 0.0, 1.0);
  col += vec3(0.96, 0.99, 1.0) * (sg * sg) * 0.85;

  float alpha = clamp(cloud * 0.62 * u_intensity + sheetGlow * 0.55 * edgeMask, 0.0, 0.85);
  if (alpha < 0.004) discard;
  outColor = vec4(col * alpha, alpha);
}
`;

// Inherited directly from Axiom's Bát Quái Celestial Magic Array Shader!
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

  float d1 = (r - 0.90) / 0.017;
  float d2 = (r - 0.81) / 0.013;
  float d3 = (r - 0.58) / 0.014;
  float d4 = (r - 0.28) / 0.015;
  float rings = exp(-(d1*d1))*1.2 + exp(-(d2*d2))*0.9 + exp(-(d3*d3))*1.0 + exp(-(d4*d4))*0.85;

  float runeBand = smoothstep(0.79, 0.82, r) * smoothstep(0.91, 0.88, r);
  float rotA = ang + u_time * 0.65;
  float runes = runeBand * smoothstep(0.15, 0.45, sin(rotA * 24.0)) * (0.55 + 0.45 * sin(rotA * 8.0)) * 0.95;

  float c1 = cos(u_time * 0.48); float s1 = sin(u_time * 0.48);
  vec2 p1 = vec2(v_local.x * c1 - v_local.y * s1, v_local.x * s1 + v_local.y * c1);
  float dq1 = (max(abs(p1.x), abs(p1.y)) - 0.56) / 0.015;
  float c2 = cos(-u_time * 0.48 + 0.7854); float s2 = sin(-u_time * 0.48 + 0.7854);
  vec2 p2 = vec2(v_local.x * c2 - v_local.y * s2, v_local.x * s2 + v_local.y * c2);
  float dq2 = (max(abs(p2.x), abs(p2.y)) - 0.56) / 0.015;
  float star = (exp(-(dq1*dq1)) + exp(-(dq2*dq2))) * smoothstep(0.84, 0.76, r);

  float nodeAng = mod(ang - u_time * 0.4 + 3.1415926, 0.785398) - 0.392699;
  float dNode = length(vec2((r - 0.855) * 9.0, nodeAng * 6.5));
  float pillarNodes = exp(-(dNode * dNode) * 1.4) * (0.75 + 0.25 * sin(u_time * 9.0));

  float swirl = fbm3(vec2(ang * 2.4 - u_time * 2.2, r * 4.2 - u_time * 1.6));
  float mist = smoothstep(0.96, 0.12, r) * (0.18 + 0.28 * swirl);

  float energy = clamp(rings + runes + star * 0.95 + pillarNodes * 1.15, 0.0, 1.6);
  vec3 deepSilver = vec3(0.28, 0.62, 0.96);
  vec3 brightSilver = vec3(0.86, 0.96, 1.0);
  vec3 col = mix(deepSilver, brightSilver, clamp(energy * 0.75 + swirl * 0.42, 0.0, 1.0));
  col = mix(col, vec3(1.0), clamp(max(0.0, energy - 0.45), 0.0, 1.0));

  float a = clamp((energy * 0.88 + mist * 0.55) * u_alpha, 0.0, 0.95);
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
  float cone = mix(0.22, 1.05, pow(max(0.0001, x), 0.58));
  float ny = y / cone;
  float absNy = abs(ny);
  if (absNy > 1.28) discard;

  float turbA = fbm4(vec2(x * 5.5 - u_time * 10.5, ny * 2.4));
  float turbB = fbm3(vec2(x * 11.0 - u_time * 16.5, ny * 4.4 + turbA * 1.4));
  float radial = exp(-(absNy * absNy) * (2.5 + (1.0 - turbA) * 1.5));
  float core = exp(-(absNy * absNy) * 14.5) * (0.78 + 0.22 * sin(x * 30.0 - u_time * 36.0));
  float h1 = sin(x * 15.0 - u_time * 26.0) * 0.44;
  float h2 = sin(x * 15.0 - u_time * 26.0 + 3.14159) * 0.44;
  float d1 = (ny - h1) * 7.5;
  float d2 = (ny - h2) * 7.5;
  float strand = exp(-(d1 * d1)) + exp(-(d2 * d2));

  float env = smoothstep(0.0, 0.05, x) * smoothstep(1.0, 0.72, x);
  vec3 outer = vec3(0.32, 0.68, 1.0);
  vec3 mid   = vec3(0.82, 0.95, 1.0);
  float body = radial * (0.55 + turbA * 0.65) * (0.7 + turbB * 0.45);
  vec3 col = mix(outer, mid, clamp(body * 1.25, 0.0, 1.0));
  col = mix(col, vec3(1.0), clamp(core * 1.15 + strand * 0.68, 0.0, 1.0));
  float a = clamp((body * 0.88 + core * 0.96 + strand * 0.58) * env * u_power, 0.0, 0.98);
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
uniform float u_tint; // 0 = silver-ice, 1 = crimson, 2 = cyan-gold parry/counter
out vec4 outColor;
${GLSL_NOISE}
void main() {
  float r = length(v_local);
  if (r > 1.0) discard;
  float ang = atan(v_local.y, v_local.x);
  float ringR = mix(0.12, 0.94, u_progress);
  float dist = r - ringR;
  float turb = fbm3(vec2(ang * 4.2 + u_time * 2.8, r * 6.5 - u_progress * 4.2));
  float en = dist / (0.04 + u_progress * 0.025);
  float edge = exp(-(en * en));
  float wake = smoothstep(-0.26, 0.0, dist) * smoothstep(0.05, -0.02, dist) * smoothstep(0.25, 0.78, turb);
  float energy = edge * (0.76 + turb * 0.45) + wake * 0.58;

  vec3 cDeep = vec3(0.40, 0.74, 1.0);
  vec3 cBright = vec3(0.92, 0.98, 1.0);
  if (u_tint > 1.5) {
    cDeep = vec3(0.98, 0.78, 0.24);
    cBright = vec3(0.98, 1.0, 0.88);
  } else if (u_tint > 0.5) {
    cDeep = vec3(0.84, 0.12, 0.30);
    cBright = vec3(1.0, 0.78, 0.84);
  }
  vec3 col = mix(cDeep, cBright, clamp(edge, 0.0, 1.0));
  col = mix(col, vec3(1.0), clamp(edge * edge * 0.9, 0.0, 1.0));
  float fade = (1.0 - u_progress) * (1.0 - u_progress * 0.45);
  float a = clamp(energy * fade * u_alpha, 0.0, 0.96);
  if (a < 0.004) discard;
  outColor = vec4(col * a, a);
}
`;

const BLOOM_PRE_FRAG = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_tex;
out vec4 outColor;
void main() {
  vec3 c = texture(u_tex, v_uv).rgb;
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float knee = smoothstep(0.56, 0.96, lum);
  vec3 satBoost = max(vec3(0.0), c - vec3(0.48));
  outColor = vec4((c * knee * 0.72 + satBoost * 0.95), 1.0);
}
`;

const BLUR_FRAG = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_tex;
uniform vec2 u_dir;
out vec4 outColor;
void main() {
  vec3 sum = texture(u_tex, v_uv).rgb * 0.227027;
  sum += texture(u_tex, v_uv + u_dir * 1.384615).rgb * 0.316216;
  sum += texture(u_tex, v_uv - u_dir * 1.384615).rgb * 0.316216;
  sum += texture(u_tex, v_uv + u_dir * 3.230769).rgb * 0.070270;
  sum += texture(u_tex, v_uv - u_dir * 3.230769).rgb * 0.070270;
  outColor = vec4(sum, 1.0);
}
`;

const POST_FRAG = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_scene;
uniform sampler2D u_bloom;
uniform vec2 u_res;
uniform float u_time;
uniform float u_bloomStr;
uniform float u_chroma;
uniform float u_letterbox;
uniform float u_slowMo;
uniform float u_vignette;
uniform int u_lightCount;
uniform vec4 u_lightPosR[6];
uniform vec3 u_lightCol[6];
uniform int u_distCount;
uniform vec4 u_dist[3];
out vec4 outColor;

vec3 acesFilm(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
  if (v_uv.y < u_letterbox || v_uv.y > 1.0 - u_letterbox) {
    outColor = vec4(0.015, 0.025, 0.05, 1.0);
    return;
  }

  float aspect = u_res.x / max(1.0, u_res.y);
  vec2 uv = v_uv;

  for (int i = 0; i < 3; i++) {
    if (i >= u_distCount) break;
    vec2 d = uv - u_dist[i].xy;
    vec2 dAsp = vec2(d.x * aspect, d.y);
    float dist = length(dAsp);
    float ringDiff = dist - u_dist[i].z;
    float wave = exp(-(ringDiff * ringDiff) / 0.0022) * sin(ringDiff * 48.0);
    vec2 dir = dist > 0.0001 ? (dAsp / dist) : vec2(0.0);
    uv += vec2(dir.x / aspect, dir.y) * wave * u_dist[i].w;
  }

  vec2 fromCenter = uv - 0.5;
  vec2 caOff = fromCenter * u_chroma;
  vec3 sceneCol;
  if (u_chroma > 0.0005) {
    sceneCol.r = texture(u_scene, clamp(uv + caOff, 0.0, 1.0)).r;
    sceneCol.g = texture(u_scene, clamp(uv, 0.0, 1.0)).g;
    sceneCol.b = texture(u_scene, clamp(uv - caOff, 0.0, 1.0)).b;
  } else {
    sceneCol = texture(u_scene, clamp(uv, 0.0, 1.0)).rgb;
  }

  vec3 dynLight = vec3(0.0);
  for (int i = 0; i < 6; i++) {
    if (i >= u_lightCount) break;
    vec2 ld = uv - u_lightPosR[i].xy;
    ld.x *= aspect;
    float dist = length(ld);
    float r = max(0.02, u_lightPosR[i].z);
    float att = clamp(1.0 - dist / r, 0.0, 1.0);
    att = att * att * u_lightPosR[i].w;
    dynLight += u_lightCol[i] * att;
  }
  sceneCol += sceneCol * dynLight * 1.15 + dynLight * 0.14;

  vec3 bloom = texture(u_bloom, clamp(uv, 0.0, 1.0)).rgb;
  vec3 col = sceneCol + bloom * u_bloomStr;

  if (u_slowMo > 0.01) {
    float g = dot(col, vec3(0.3, 0.59, 0.11));
    vec3 cool = mix(vec3(g) * vec3(0.62, 0.92, 1.18), col, 0.65);
    col = mix(col, cool, u_slowMo * 0.55);
  }

  col = mix(col, acesFilm(col * 1.08), 0.36);
  float vig = smoothstep(0.92, 0.32, length(fromCenter * vec2(1.18, 1.05)));
  col *= mix(1.0 - u_vignette, 1.0, vig);

  float grain = (fract(sin(dot(gl_FragCoord.xy + u_time * 17.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.012;
  outColor = vec4(clamp(col + grain, 0.0, 1.0), 1.0);
}
`;

function compile(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string): WebGLProgram | null {
  const mk = (t: number, s: string) => {
    const sh = gl.createShader(t);
    if (!sh) return null;
    gl.shaderSource(sh, s);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.error("GLSL compile error:", gl.getShaderInfoLog(sh));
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

interface FboTarget {
  fbo: WebGLFramebuffer;
  tex: WebGLTexture;
  w: number;
  h: number;
}

function createFbo(gl: WebGL2RenderingContext, w: number, h: number): FboTarget | null {
  const tex = gl.createTexture();
  const fbo = gl.createFramebuffer();
  if (!tex || !fbo) return null;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { fbo, tex, w, h };
}

export interface AaaGlCompositor {
  readonly ready: boolean;
  beginScene: (pw: number, ph: number, source2DCanvas: HTMLCanvasElement, cam: CameraTransform) => void;
  drawStormCloud: (vw: number, vh: number, intensity: number, flash: number, flashX: number, time: number) => void;
  drawTornado: (vw: number, vh: number, x: number, y: number, halfW: number, halfH: number, tilt: number, alpha: number, time: number, crimson?: boolean) => void;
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
    ghost: boolean,
    stormFlash?: number
  ) => void;
  finishAndPresent: (vw: number, vh: number, post: PostParams) => void;
}

export function createAaaGlCompositor(
  canvas: HTMLCanvasElement,
  silverDragonUrl: string
): AaaGlCompositor | null {
  const gl = canvas.getContext("webgl2", {
    alpha: false,
    antialias: false,
    powerPreference: "high-performance",
  });
  if (!gl) return null;

  const pBlit = compile(gl, FULL_VERT, BLIT_2D_FRAG);
  const pDragon = compile(gl, DRAGON_VERT, DRAGON_FRAG);
  const pTornado = compile(gl, QUAD_VERT, TORNADO_FRAG);
  const pCloud = compile(gl, QUAD_VERT, STORM_CLOUD_FRAG);
  const pSeal = compile(gl, QUAD_VERT, SEAL_FRAG);
  const pBeam = compile(gl, QUAD_VERT, BEAM_FRAG);
  const pRing = compile(gl, QUAD_VERT, RING_FRAG);
  const pBloomPre = compile(gl, FULL_VERT, BLOOM_PRE_FRAG);
  const pBlur = compile(gl, FULL_VERT, BLUR_FRAG);
  const pPost = compile(gl, FULL_VERT, POST_FRAG);
  if (!pBlit || !pDragon || !pTornado || !pCloud || !pSeal || !pBeam || !pRing || !pBloomPre || !pBlur || !pPost) {
    return null;
  }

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

  const tex2D = gl.createTexture();
  const texDragon = gl.createTexture();
  if (!tex2D || !texDragon) return null;

  gl.bindTexture(gl.TEXTURE_2D, tex2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  let texReady = false;
  let texW = 1291;
  let texH = 373;
  const img = new Image();
  img.onload = () => {
    texW = img.naturalWidth || 1291;
    texH = img.naturalHeight || 373;
    gl.bindTexture(gl.TEXTURE_2D, texDragon);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
    texReady = true;
  };
  img.src = silverDragonUrl;

  let sceneFbo: FboTarget | null = null;
  let bloomA: FboTarget | null = null;
  let bloomB: FboTarget | null = null;
  let curPw = 0;
  let curPh = 0;
  let tex2DAllocated = false;
  let cam: CameraTransform = { x: 0, y: 0, zoom: 1, cx: 640, cy: 360 };

  const ensureTargets = (pw: number, ph: number) => {
    if (pw === curPw && ph === curPh && sceneFbo && bloomA && bloomB) return;
    curPw = pw;
    curPh = ph;
    tex2DAllocated = false;
    if (sceneFbo) {
      gl.deleteFramebuffer(sceneFbo.fbo);
      gl.deleteTexture(sceneFbo.tex);
    }
    if (bloomA) {
      gl.deleteFramebuffer(bloomA.fbo);
      gl.deleteTexture(bloomA.tex);
    }
    if (bloomB) {
      gl.deleteFramebuffer(bloomB.fbo);
      gl.deleteTexture(bloomB.tex);
    }
    const bw = Math.max(64, Math.floor(pw * 0.4));
    const bh = Math.max(64, Math.floor(ph * 0.4));
    sceneFbo = createFbo(gl, pw, ph);
    bloomA = createFbo(gl, bw, bh);
    bloomB = createFbo(gl, bw, bh);
  };

  const uDrag = {
    res: gl.getUniformLocation(pDragon, "u_res"),
    cam: gl.getUniformLocation(pDragon, "u_cam"),
    pivot: gl.getUniformLocation(pDragon, "u_pivot"),
    alpha: gl.getUniformLocation(pDragon, "u_alpha"),
    time: gl.getUniformLocation(pDragon, "u_time"),
    charge: gl.getUniformLocation(pDragon, "u_charge"),
    ghost: gl.getUniformLocation(pDragon, "u_ghost"),
    stormFlash: gl.getUniformLocation(pDragon, "u_stormFlash"),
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
  const uTornado = {
    ...qLocs(pTornado),
    alpha: gl.getUniformLocation(pTornado, "u_alpha"),
    tint: gl.getUniformLocation(pTornado, "u_tint"),
  };
  const uCloud = {
    ...qLocs(pCloud),
    intensity: gl.getUniformLocation(pCloud, "u_intensity"),
    flash: gl.getUniformLocation(pCloud, "u_flash"),
    flashU: gl.getUniformLocation(pCloud, "u_flashU"),
  };
  const uSeal = { ...qLocs(pSeal), alpha: gl.getUniformLocation(pSeal, "u_alpha") };
  const uBeam = { ...qLocs(pBeam), power: gl.getUniformLocation(pBeam, "u_power") };
  const uRing = {
    ...qLocs(pRing),
    progress: gl.getUniformLocation(pRing, "u_progress"),
    alpha: gl.getUniformLocation(pRing, "u_alpha"),
    tint: gl.getUniformLocation(pRing, "u_tint"),
  };
  const uBlurDir = gl.getUniformLocation(pBlur, "u_dir");
  const uPost = {
    scene: gl.getUniformLocation(pPost, "u_scene"),
    bloom: gl.getUniformLocation(pPost, "u_bloom"),
    res: gl.getUniformLocation(pPost, "u_res"),
    time: gl.getUniformLocation(pPost, "u_time"),
    bloomStr: gl.getUniformLocation(pPost, "u_bloomStr"),
    chroma: gl.getUniformLocation(pPost, "u_chroma"),
    letterbox: gl.getUniformLocation(pPost, "u_letterbox"),
    slowMo: gl.getUniformLocation(pPost, "u_slowMo"),
    vignette: gl.getUniformLocation(pPost, "u_vignette"),
    lightCount: gl.getUniformLocation(pPost, "u_lightCount"),
    lightPosR: gl.getUniformLocation(pPost, "u_lightPosR"),
    lightCol: gl.getUniformLocation(pPost, "u_lightCol"),
    distCount: gl.getUniformLocation(pPost, "u_distCount"),
    dist: gl.getUniformLocation(pPost, "u_dist"),
  };

  const lightPosData = new Float32Array(6 * 4);
  const lightColData = new Float32Array(6 * 3);
  const distData = new Float32Array(3 * 4);

  return {
    get ready() {
      return texReady;
    },
    beginScene(pw, ph, source2DCanvas, nextCam) {
      ensureTargets(pw, ph);
      cam = nextCam;
      if (!sceneFbo) return;

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex2D);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
      if (!tex2DAllocated) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source2DCanvas);
        tex2DAllocated = true;
      } else {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, source2DCanvas);
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFbo.fbo);
      gl.viewport(0, 0, pw, ph);
      gl.disable(gl.BLEND);
      gl.useProgram(pBlit);
      gl.bindVertexArray(qVao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindVertexArray(null);

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    },
    drawStormCloud(vw, vh, intensity, flash, flashX, time) {
      if (intensity <= 0.01 && flash <= 0.01) return;
      const bankH = Math.max(170, vh * 0.3);
      gl.useProgram(pCloud);
      gl.uniform2f(uCloud.res, vw, vh);
      gl.uniform4f(uCloud.cam, 0, 0, 1, 0);
      gl.uniform2f(uCloud.pivot, vw * 0.5, vh * 0.5);
      gl.uniform2f(uCloud.center, vw * 0.5, bankH * 0.5);
      gl.uniform2f(uCloud.half, vw * 0.52, bankH * 0.5);
      gl.uniform1f(uCloud.rot, 0);
      gl.uniform1f(uCloud.time, time);
      gl.uniform1f(uCloud.intensity, intensity);
      gl.uniform1f(uCloud.flash, flash);
      gl.uniform1f(uCloud.flashU, Math.max(0, Math.min(1, flashX / Math.max(1, vw))));
      gl.bindVertexArray(qVao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindVertexArray(null);
    },
    drawTornado(vw, vh, x, y, halfW, halfH, tilt, alpha, time, crimson = false) {
      if (alpha <= 0.01) return;
      gl.useProgram(pTornado);
      gl.uniform2f(uTornado.res, vw, vh);
      gl.uniform4f(uTornado.cam, cam.x, cam.y, cam.zoom, 0);
      gl.uniform2f(uTornado.pivot, cam.cx, cam.cy);
      gl.uniform2f(uTornado.center, x, y);
      gl.uniform2f(uTornado.half, halfW, halfH);
      gl.uniform1f(uTornado.rot, tilt);
      gl.uniform1f(uTornado.time, time);
      gl.uniform1f(uTornado.alpha, alpha);
      gl.uniform1f(uTornado.tint, crimson ? 1.0 : 0.0);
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
    drawSilverDragon(vw, vh, spine, headAngle, bellySign, dLen, time, alpha, charge, ghost, stormFlash = 0) {
      if (!texReady || alpha <= 0.01) return;
      // Sleeker proportion (0.86x height factor) eliminates inner-curve overlap on bends just like Axiom's Azure/Jade dragons!
      const dH = dLen * (texH / texW) * 0.86;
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
      gl.uniform1f(uDrag.stormFlash, stormFlash);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texDragon);
      gl.bindVertexArray(dVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, dVbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, verts);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, DRAGON_SEGMENTS * 2);
      gl.bindVertexArray(null);
    },
    finishAndPresent(vw, vh, post) {
      if (!sceneFbo || !bloomA || !bloomB) return;
      gl.disable(gl.BLEND);
      gl.bindVertexArray(qVao);

      gl.bindFramebuffer(gl.FRAMEBUFFER, bloomA.fbo);
      gl.viewport(0, 0, bloomA.w, bloomA.h);
      gl.useProgram(pBloomPre);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, sceneFbo.tex);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      gl.useProgram(pBlur);
      for (let iter = 0; iter < 2; iter++) {
        const spread = iter === 0 ? 1.2 : 2.1;
        gl.bindFramebuffer(gl.FRAMEBUFFER, bloomB.fbo);
        gl.bindTexture(gl.TEXTURE_2D, bloomA.tex);
        gl.uniform2f(uBlurDir, spread / bloomA.w, 0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        gl.bindFramebuffer(gl.FRAMEBUFFER, bloomA.fbo);
        gl.bindTexture(gl.TEXTURE_2D, bloomB.tex);
        gl.uniform2f(uBlurDir, 0, spread / bloomA.h);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, curPw, curPh);
      gl.useProgram(pPost);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, sceneFbo.tex);
      gl.uniform1i(uPost.scene, 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, bloomA.tex);
      gl.uniform1i(uPost.bloom, 1);

      gl.uniform2f(uPost.res, vw, vh);
      gl.uniform1f(uPost.time, post.time);
      gl.uniform1f(uPost.bloomStr, post.bloomStrength);
      gl.uniform1f(uPost.chroma, post.chroma);
      gl.uniform1f(uPost.letterbox, post.letterbox);
      gl.uniform1f(uPost.slowMo, post.slowMoTint);
      gl.uniform1f(uPost.vignette, post.vignette);

      const lCnt = Math.min(6, post.lights.length);
      gl.uniform1i(uPost.lightCount, lCnt);
      for (let i = 0; i < lCnt; i++) {
        const l = post.lights[i];
        const sx = (l.x - cam.cx) * cam.zoom + cam.cx + cam.x;
        const sy = (l.y - cam.cy) * cam.zoom + cam.cy + cam.y;
        lightPosData[i * 4 + 0] = sx / Math.max(1, vw);
        lightPosData[i * 4 + 1] = 1.0 - sy / Math.max(1, vh);
        lightPosData[i * 4 + 2] = (l.radius * cam.zoom) / Math.max(1, vh);
        lightPosData[i * 4 + 3] = l.intensity;
        lightColData[i * 3 + 0] = l.r;
        lightColData[i * 3 + 1] = l.g;
        lightColData[i * 3 + 2] = l.b;
      }
      if (lCnt > 0) {
        gl.uniform4fv(uPost.lightPosR, lightPosData);
        gl.uniform3fv(uPost.lightCol, lightColData);
      }

      const dCnt = Math.min(3, post.distortions.length);
      gl.uniform1i(uPost.distCount, dCnt);
      for (let i = 0; i < dCnt; i++) {
        const d = post.distortions[i];
        distData[i * 4 + 0] = d.x;
        distData[i * 4 + 1] = 1.0 - d.y;
        distData[i * 4 + 2] = d.radius;
        distData[i * 4 + 3] = d.strength;
      }
      if (dCnt > 0) {
        gl.uniform4fv(uPost.dist, distData);
      }

      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindVertexArray(null);
    },
  };
}
