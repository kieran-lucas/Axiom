// ============================================================================
// AXIOM AAA WEBGL2 VOLUMETRIC VFX & SPINE-SKINNED DRAGON ENGINE
// GPU Shaders inspired by Ufotable (Kimetsu no Yaiba), Genshin Impact & UE5:
//  1) Spine-Skinned Eastern Dragon Mesh (+ Anime Speed-Afterimage Ghosts + Storm Rim-Light)
//  2) Volumetric Domain-Warped FBM Tornado Funnel (Dual Counter-Rotating Shells + Base Mist)
//  3) Rolling Atmospheric Thundercloud Bank (Internal Sheet-Lightning Illumination)
//  4) Domain-Warped Volumetric Plasma Dragon-Breath Beam
//  5) Noise-Eroded Energy Shockwave & Blazing Plasma Clash Sphere
// ============================================================================

export type VfxTone = "azure" | "jade" | "clash";

export interface SpinePoint {
  x: number;
  y: number;
  angle: number;
}

export const DRAGON_SEGMENTS = 56;
export const DRAGON_HEAD_RIGID_SEGS = 9;

// ----------------------------------------------------------------------------
// SHARED GLSL 300 ES NOISE & UTILITY LIBRARY
// ----------------------------------------------------------------------------
const GLSL_NOISE_LIB = `
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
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

float fbm3(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 3; i++) {
    v += a * vnoise(p);
    p = rot * p * 2.05 + vec2(11.3, 27.9);
    a *= 0.5;
  }
  return v;
}
`;

// ----------------------------------------------------------------------------
// 1) DRAGON SPINE SHADER
// ----------------------------------------------------------------------------
const DRAGON_VERT = `#version 300 es
precision highp float;
in vec2 a_pos;
in vec2 a_uv;
uniform vec2 u_resolution;
out vec2 v_uv;
void main() {
  vec2 clip = (a_pos / u_resolution) * 2.0 - 1.0;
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
uniform float u_dark;
uniform vec3 u_elemColor;
uniform float u_chargeGlow;
uniform float u_hitFlash;
uniform float u_ghostMode;
uniform float u_stormFlash;
uniform float u_wound;    // 0 = healthy, 0.4 = wounded, 1.0 = critical wound
uniform float u_dissolve; // 0 = solid, 0..1 = ash/spirit death dissolution
out vec4 outColor;
${GLSL_NOISE_LIB}

void main() {
  vec4 c = texture(u_tex, v_uv);
  if (c.a < 0.004) discard;

  if (u_ghostMode > 0.5) {
    vec3 ghostRgb = mix(c.rgb, u_elemColor * c.a, 0.82);
    outColor = vec4(ghostRgb * u_alpha, c.a * u_alpha);
    return;
  }

  // Death / Resurrection organic ash-fire dissolution!
  float dissolveEdge = 0.0;
  if (u_dissolve > 0.005) {
    float dn = fbm3(v_uv * vec2(15.0, 6.5) + vec2(u_time * 0.35, 0.0));
    float threshold = u_dissolve * 1.08;
    if (dn < threshold) discard;
    dissolveEdge = smoothstep(threshold + 0.14, threshold, dn);
  }

  float wave = sin(v_uv.x * 16.0 + u_time * 7.2) * 0.5 + 0.5;
  float shimmer = pow(max(0.0001, wave), 4.5) * 0.14 * (1.0 - u_wound * 0.7);
  float headCharge = smoothstep(0.70, 0.96, v_uv.x) * u_chargeGlow * 0.58;
  float rimFlash = u_stormFlash * (0.14 + 0.12 * (1.0 - abs(v_uv.y - 0.5) * 2.0));

  // Unpremultiply base color cleanly for accurate wound bruising & crimson fissures
  vec3 baseRgb = c.rgb / max(c.a, 0.004);
  float luma = dot(baseRgb, vec3(0.299, 0.587, 0.114));

  // Bruised/desaturated scale fatigue when wounded or dying
  float paleFactor = clamp(u_wound * 0.38 + u_dissolve * 0.75, 0.0, 0.88);
  vec3 agedRgb = mix(baseRgb, vec3(luma * 0.78), paleFactor);

  // Glowing crimson elemental wound fissures across scales (Bị Thương -> Trọng Thương!)
  vec3 woundGlow = vec3(0.0);
  if (u_wound > 0.02) {
    float crackField = fbm3(v_uv * vec2(22.0, 9.0) + vec2(3.1, 1.4));
    float ridge = 1.0 - abs(crackField * 2.0 - 1.0); // sharp glowing vein ridges!
    float pulse = 0.68 + 0.32 * sin(u_time * (5.5 + u_wound * 7.0));
    float crackMask = smoothstep(0.84 - u_wound * 0.24, 0.97, ridge) * u_wound * pulse;
    // Deep crimson blood-energy aura + incandescent coral-white fissure core
    vec3 fissureCol = mix(vec3(0.95, 0.12, 0.26), vec3(1.0, 0.78, 0.68), smoothstep(0.55, 0.98, ridge));
    woundGlow = fissureCol * crackMask * 1.45;
    // Subtle crimson hurt rim on critical wounds
    float hurtEdge = (1.0 - smoothstep(0.12, 0.45, abs(v_uv.y - 0.5))) * u_wound * u_wound * 0.22 * pulse;
    woundGlow += vec3(0.92, 0.14, 0.25) * hurtEdge;
  }

  // Blazing ash-fire edge during death dissolution / resurrection rebirth
  vec3 burnCol = mix(vec3(1.0, 0.32, 0.38), vec3(0.96, 1.0, 1.0), dissolveEdge) * (dissolveEdge * 1.4);

  vec3 tint = u_elemColor * (shimmer + u_dark * 0.065 + headCharge);
  vec3 impact = vec3(0.96, 1.0, 1.0) * (u_hitFlash * 0.44 + rimFlash);

  vec3 litRgb = clamp(agedRgb + tint + impact + woundGlow + burnCol, vec3(0.0), vec3(1.0));
  vec3 premul = litRgb * c.a;
  outColor = vec4(premul * u_alpha, c.a * u_alpha);
}
`;

// ----------------------------------------------------------------------------
// SHARED QUAD VERTEX SHADER FOR VOLUMETRIC GPU EFFECTS
// ----------------------------------------------------------------------------
const QUAD_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_unit; // [-1..1, -1..1]
uniform vec2 u_resolution;
uniform vec2 u_center;
uniform vec2 u_halfSize;
uniform float u_rot;
out vec2 v_local; // [-1..1]
out vec2 v_uv;    // [0..1]
void main() {
  vec2 scaled = a_unit * u_halfSize;
  float c = cos(u_rot);
  float s = sin(u_rot);
  vec2 rotated = vec2(scaled.x * c - scaled.y * s, scaled.x * s + scaled.y * c);
  vec2 pos = u_center + rotated;
  vec2 clip = (pos / u_resolution) * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  v_local = a_unit;
  v_uv = a_unit * 0.5 + 0.5;
}
`;

// ----------------------------------------------------------------------------
// 2) VOLUMETRIC FBM TORNADO SHADER (GENSHIN / UFOTABLE STYLE)
// ----------------------------------------------------------------------------
const TORNADO_FRAG = `#version 300 es
precision highp float;
in vec2 v_local;
in vec2 v_uv;
uniform float u_time;
uniform float u_alpha;
uniform float u_dark;
uniform float u_tone; // 0 = azure, 1 = jade, 2 = clash
out vec4 outColor;
${GLSL_NOISE_LIB}

void main() {
  // h = 0 at narrow foot (bottom, v_uv.y=1), h = 1 at wide storm crown (top, v_uv.y=0)
  float h = 1.0 - v_uv.y;

  // Dynamic organic S-curve spine sway of a real roaring vortex
  float sway = sin(h * 4.4 - u_time * 5.2) * 0.11 * (0.35 + h * 0.65)
             + cos(h * 2.3 - u_time * 3.1) * 0.045;
  float x = v_local.x - sway;

  // Hourglass funnel half-width profile (tight suction tip -> sculpted wide swirling crown)
  float hClamped = clamp(h, 0.0001, 1.0);
  float funnelW = mix(0.11, 0.58, pow(hClamped, 1.32))
                + sin(h * 9.0 - u_time * 7.8) * 0.025 * (0.4 + h);

  float nx = x / max(0.04, funnelW);
  float absNx = abs(nx);

  // Smooth vertical envelope (soft misty fade at very top crown & touching base)
  float vEnv = smoothstep(0.0, 0.14, h) * smoothstep(1.0, 0.72, h);

  // Cylindrical projection coordinate (simulates true 3D wrapped tornado tube!)
  float cylAngle = asin(clamp(nx, -0.99, 0.99)); // -PI/2 .. +PI/2
  float fresnel = pow(clamp(absNx, 0.0001, 1.0), 1.8);

  // 1) OUTER VOLUMETRIC CLOUD SHELL (domain-warped FBM spiraling upward)
  vec2 cloudUv = vec2(cylAngle * 1.15 - u_time * 4.8 + h * 5.8, h * 3.4 - u_time * 2.9);
  vec2 warp = vec2(fbm3(cloudUv + 2.3), fbm3(cloudUv * 1.3 - vec2(u_time * 1.4, 0.0)));
  float cloudDens = fbm4(cloudUv + (warp - 0.5) * 1.15);
  float shellMask = smoothstep(1.12, 0.36, absNx) * vEnv;
  float volCloud = smoothstep(0.28, 0.78, cloudDens) * shellMask;

  // 2) INNER HIGH-VELOCITY SPIRAL WIND RIBBONS (Ufotable/Genshin razor wind-bands!)
  float spiralPhaseA = h * 15.5 + cylAngle * 2.2 - u_time * 11.5;
  float spiralPhaseB = h * 23.0 - cylAngle * 1.7 - u_time * 15.0;
  float sA = max(0.0001, sin(spiralPhaseA + warp.x * 2.6));
  float sB = max(0.0001, sin(spiralPhaseB + warp.y * 2.2));
  float bandA = sA * sA * sA * sA * sA;
  float bandB = sB * sB * sB * sB * sB * sB * sB;
  float coreMask = smoothstep(0.96, 0.14, absNx) * vEnv;
  float windRibbons = (bandA * 0.72 + bandB * 0.55) * coreMask * (0.45 + cloudDens * 0.85);

  // 3) CENTRAL EYE SUCTION CORE (blazing ionized center streak)
  float eyeCore = exp(-absNx * absNx * 7.5) * vEnv * (0.42 + 0.58 * fbm3(vec2(nx * 2.0, h * 6.0 - u_time * 8.0)));

  // 4) SWIRLING BASE VORTEX MIST RING (bottom foot turbulence)
  vec2 baseP = vec2(v_local.x * 1.35, (h - 0.09) * 5.8);
  float baseDist = length(baseP);
  float baseAng = atan(baseP.y, baseP.x);
  float baseSwirl = fbm3(vec2(baseAng * 2.2 - u_time * 6.5, baseDist * 4.5 - u_time * 2.5));
  float baseCloud = smoothstep(0.75, 0.12, baseDist) * smoothstep(0.22, 0.78, baseSwirl) * 0.78;

  // Color palette with AAA Light/Dark contrast parity:
  // Deep moody shadow -> Vivid elemental midtone -> Incandescent white highlight!
  vec3 azDeep = u_dark > 0.5 ? vec3(0.05, 0.28, 0.58) : vec3(0.03, 0.34, 0.62);
  vec3 azMid  = u_dark > 0.5 ? vec3(0.22, 0.76, 1.00) : vec3(0.06, 0.62, 0.92);
  vec3 jdDeep = u_dark > 0.5 ? vec3(0.03, 0.34, 0.28) : vec3(0.02, 0.38, 0.28);
  vec3 jdMid  = u_dark > 0.5 ? vec3(0.18, 0.88, 0.62) : vec3(0.04, 0.68, 0.46);

  vec3 deepCol;
  vec3 midCol;
  if (u_tone < 0.5) {
    deepCol = azDeep;
    midCol = azMid;
  } else if (u_tone < 1.5) {
    deepCol = jdDeep;
    midCol = jdMid;
  } else {
    float mixFactor = sin(h * 7.0 + cylAngle * 2.0 - u_time * 5.0) * 0.5 + 0.5;
    deepCol = mix(azDeep, jdDeep, mixFactor);
    midCol = mix(azMid, jdMid, mixFactor);
  }
  vec3 hotCore = vec3(0.95, 0.99, 1.0);

  // Volumetric shading: dark turbulent edges + luminous mid-swirl + incandescent white highlights
  float rim = fresnel * shellMask * (0.45 + bandA * 0.55);
  vec3 col = mix(deepCol, midCol, clamp(cloudDens * 1.15 + rim * 0.5, 0.0, 1.0));
  col = mix(col, hotCore, clamp(windRibbons * 0.95 + eyeCore * 0.75, 0.0, 1.0));

  float totalAlpha = clamp(
    volCloud * (u_dark > 0.5 ? 0.66 : 0.58)
    + windRibbons * 0.88
    + eyeCore * 0.48
    + baseCloud * 0.52
    + rim * 0.32,
    0.0,
    0.96
  ) * u_alpha;

  if (totalAlpha < 0.004) discard;
  outColor = vec4(col * totalAlpha, totalAlpha);
}
`;

// ----------------------------------------------------------------------------
// 3) ROLLING ATMOSPHERIC THUNDERCLOUD BANK WITH INTERNAL SHEET-LIGHTNING
// ----------------------------------------------------------------------------
const STORM_CLOUD_FRAG = `#version 300 es
precision highp float;
in vec2 v_local;
in vec2 v_uv;
uniform float u_time;
uniform float u_intensity;
uniform float u_flash;
uniform float u_flashU; // 0..1 horizontal center of lightning strike
uniform float u_dark;
uniform float u_tone;   // 0 = azure, 1 = jade, 2 = clash
out vec4 outColor;
${GLSL_NOISE_LIB}

void main() {
  // v_uv.y = 0 at top edge of window, 1 at bottom of cloud bank
  float y = v_uv.y;
  vec2 p = vec2(v_uv.x * 5.2 + u_time * 0.14, y * 2.4 - u_time * 0.08);
  vec2 q = vec2(fbm3(p + vec2(3.2, 1.7)), fbm3(p * 1.6 - vec2(u_time * 0.18, 0.5)));
  float n = fbm4(p + (q - 0.5) * 1.25);

  // Billowing ragged bottom cloud edge
  float edgeMask = smoothstep(0.95, 0.12, y + (n - 0.48) * 0.55);
  float sideFade = smoothstep(0.0, 0.08, v_uv.x) * smoothstep(1.0, 0.92, v_uv.x);
  float cloud = smoothstep(0.24, 0.78, n) * edgeMask * (0.65 + 0.35 * sideFade);

  // Distance from active thunderbolt strike column -> internal cloud illumination!
  float dStrike = length(vec2((v_uv.x - u_flashU) * 2.6, y * 1.35));
  float sheetGlow = exp(-dStrike * dStrike * 5.2) * u_flash * (0.45 + n * 0.85);

  // Deep dramatic thunderhead tones (moody blue-slate even in Light Mode so lightning pops!)
  vec3 cloudDark = u_dark > 0.5 ? vec3(0.03, 0.09, 0.18) : vec3(0.11, 0.25, 0.40);
  vec3 cloudEdge = u_dark > 0.5 ? vec3(0.09, 0.24, 0.42) : vec3(0.28, 0.52, 0.72);
  vec3 flashTint = u_tone > 0.5 && u_tone < 1.5
    ? vec3(0.55, 1.0, 0.84)
    : vec3(0.68, 0.93, 1.0);

  vec3 col = mix(cloudDark, cloudEdge, smoothstep(0.32, 0.82, n));
  col = mix(col, flashTint, clamp(sheetGlow * 1.35, 0.0, 1.0));
  float sg = clamp(sheetGlow, 0.0, 1.0);
  col += vec3(0.95, 0.99, 1.0) * (sg * sg) * 0.85;

  float baseOpacity = (u_dark > 0.5 ? 0.62 : 0.42) * u_intensity;
  float alpha = clamp(cloud * baseOpacity + sheetGlow * 0.52 * edgeMask, 0.0, 0.85);
  if (alpha < 0.004) discard;
  outColor = vec4(col * alpha, alpha);
}
`;

// ----------------------------------------------------------------------------
// 4) DOMAIN-WARPED VOLUMETRIC PLASMA DRAGON-BREATH BEAM SHADER
// ----------------------------------------------------------------------------
const BEAM_FRAG = `#version 300 es
precision highp float;
in vec2 v_local;
in vec2 v_uv;
uniform float u_time;
uniform float u_power;
uniform float u_dark;
uniform float u_tone;    // 0 = azure, 1 = jade
uniform float u_fadeTail;
out vec4 outColor;
${GLSL_NOISE_LIB}

void main() {
  // v_uv.x: 0 = dragon jaw, 1 = beam endpoint / clash core
  // v_local.y: -1..+1 across beam width
  float x = v_uv.x;
  float y = v_local.y;

  // Expanding plasma cone profile along length
  float coneProfile = mix(0.24, 1.0, pow(max(0.0001, x), 0.62));
  float ny = y / coneProfile;
  float absNy = abs(ny);
  if (absNy > 1.25) discard;

  // Rapid scrolling domain-warped turbulence shooting from dragon's jaw!
  vec2 flowUv = vec2(x * 5.5 - u_time * 9.5, ny * 2.4);
  float turbA = fbm4(flowUv);
  float turbB = fbm3(vec2(x * 11.0 - u_time * 16.0, ny * 4.5 + turbA * 1.4));

  float radial = exp(-absNy * absNy * (2.6 + (1.0 - turbA) * 1.6));
  float core   = exp(-absNy * absNy * 14.5) * (0.75 + 0.25 * sin(x * 28.0 - u_time * 32.0));

  // Dual helical plasma energy strands twisting along the beam!
  float h1 = sin(x * 14.0 - u_time * 24.0) * 0.42;
  float h2 = sin(x * 14.0 - u_time * 24.0 + 3.14159) * 0.42;
  float d1 = (ny - h1) * 7.5;
  float d2 = (ny - h2) * 7.5;
  float strand = exp(-(d1 * d1)) + exp(-(d2 * d2));

  float startEnv = smoothstep(0.0, 0.06, x);
  float endEnv   = u_fadeTail > 0.5 ? smoothstep(1.0, 0.68, x) : smoothstep(1.0, 0.96, x) * 0.45 + 0.55;

  // Deep electric rim -> Vivid elemental plasma -> Blinding white core
  vec3 deepCol = u_tone < 0.5
    ? (u_dark > 0.5 ? vec3(0.04, 0.36, 0.78) : vec3(0.02, 0.40, 0.76))
    : (u_dark > 0.5 ? vec3(0.03, 0.44, 0.34) : vec3(0.02, 0.46, 0.32));
  vec3 midCol = u_tone < 0.5
    ? vec3(0.24, 0.82, 1.0)
    : vec3(0.22, 0.94, 0.68);
  vec3 whiteCore = vec3(0.98, 1.0, 1.0);

  float outerBody = radial * (0.55 + turbA * 0.65) * (0.7 + turbB * 0.45);
  vec3 col = mix(deepCol, midCol, clamp(outerBody * 1.25, 0.0, 1.0));
  col = mix(col, whiteCore, clamp(core * 1.1 + strand * 0.65, 0.0, 1.0));

  float alpha = clamp((outerBody * 0.88 + core * 0.95 + strand * 0.55) * startEnv * endEnv * u_power, 0.0, 0.98);
  if (alpha < 0.004) discard;
  outColor = vec4(col * alpha, alpha);
}
`;

// ----------------------------------------------------------------------------
// 5) NOISE-ERODED ENERGY SHOCKWAVE & CLASH CORE SHADER
// ----------------------------------------------------------------------------
const RING_FRAG = `#version 300 es
precision highp float;
in vec2 v_local;
uniform float u_time;
uniform float u_progress; // 0..1 expansion
uniform float u_alpha;
uniform float u_dark;
uniform float u_tone;     // 0 = azure, 1 = jade, 2 = clash
uniform float u_mode;     // 0 = expanding shockwave ring, 1 = plasma clash sphere
out vec4 outColor;
${GLSL_NOISE_LIB}

void main() {
  float r = length(v_local);
  if (r > 1.0) discard;
  float ang = atan(v_local.y, v_local.x);

  vec3 azDeep = vec3(0.02, 0.42, 0.78);
  vec3 azMid  = vec3(0.25, 0.82, 1.0);
  vec3 jdDeep = vec3(0.02, 0.46, 0.34);
  vec3 jdMid  = vec3(0.22, 0.94, 0.66);

  vec3 deepCol;
  vec3 midCol;
  if (u_tone < 0.5) {
    deepCol = azDeep;
    midCol = azMid;
  } else if (u_tone < 1.5) {
    deepCol = jdDeep;
    midCol = jdMid;
  } else {
    float sw = sin(ang * 3.0 - u_time * 8.0) * 0.5 + 0.5;
    deepCol = mix(azDeep, jdDeep, sw);
    midCol = mix(azMid, jdMid, sw);
  }

  if (u_mode > 0.5) {
    // Blazing swirling Plasma Clash Sphere (Song Long Đối Khí / Celestial Pearl aura)
    float swirl = fbm4(vec2(ang * 2.5 - u_time * 6.0, r * 4.5 - u_time * 5.0));
    float corona = exp(-r * r * 3.8) * (0.65 + swirl * 0.65);
    float core = exp(-r * r * 16.0);
    float flareCross = (exp(-abs(v_local.y) * 18.0) * exp(-r * 2.4)
                      + exp(-abs(v_local.x) * 18.0) * exp(-r * 2.4)) * 0.65;
    vec3 col = mix(deepCol, midCol, clamp(corona * 1.4, 0.0, 1.0));
    col = mix(col, vec3(1.0), clamp(core * 1.3 + flareCross, 0.0, 1.0));
    float a = clamp((corona * 0.85 + core + flareCross * 0.8) * u_alpha, 0.0, 0.98);
    if (a < 0.004) discard;
    outColor = vec4(col * a, a);
    return;
  }

  // Noise-eroded atmospheric Shockwave Wavefront Ring (NOT a flat 2px wireframe circle!)
  float ringRadius = mix(0.14, 0.92, u_progress);
  float dist = r - ringRadius;
  float turb = fbm3(vec2(ang * 3.8 + u_time * 2.2, r * 6.5 - u_progress * 4.0));

  // Crisp compressed leading edge + turbulent trailing wake behind the wavefront
  float edgeNorm = dist / (0.042 + u_progress * 0.025);
  float leadingEdge = exp(-(edgeNorm * edgeNorm));
  float trailingWake = smoothstep(-0.26, 0.0, dist) * smoothstep(0.05, -0.02, dist) * smoothstep(0.28, 0.78, turb);
  float erosion = smoothstep(u_progress * 0.45, u_progress * 0.45 + 0.35, turb);

  float energy = leadingEdge * (0.65 + turb * 0.55) + trailingWake * 0.62;
  energy *= mix(1.0, erosion, u_progress * 0.65);

  vec3 col = mix(deepCol, midCol, clamp(leadingEdge * 0.9 + trailingWake * 0.5, 0.0, 1.0));
  col = mix(col, vec3(0.97, 1.0, 1.0), clamp((leadingEdge * leadingEdge) * 0.88, 0.0, 1.0));

  float fade = (1.0 - u_progress) * (1.0 - u_progress * 0.55);
  float a = clamp(energy * fade * u_alpha * (u_dark > 0.5 ? 0.92 : 0.82), 0.0, 0.95);
  if (a < 0.004) discard;
  outColor = vec4(col * a, a);
}
`;

// ----------------------------------------------------------------------------
// 6) EASTERN CELESTIAL DRAGON MAGIC ARRAY SHADER (BÁT QUÁI LONG TRẬN)
// ----------------------------------------------------------------------------
const DOMAIN_FRAG = `#version 300 es
precision highp float;
in vec2 v_local;
uniform float u_time;
uniform float u_alpha;
uniform float u_dark;
uniform float u_tone; // 0 = azure, 1 = jade, 2 = clash
out vec4 outColor;
${GLSL_NOISE_LIB}

void main() {
  float r = length(v_local);
  if (r > 1.0) discard;
  float ang = atan(v_local.y, v_local.x);

  vec3 azDeep = vec3(0.02, 0.36, 0.72);
  vec3 azMid  = vec3(0.22, 0.80, 1.00);
  vec3 jdDeep = vec3(0.02, 0.42, 0.30);
  vec3 jdMid  = vec3(0.20, 0.92, 0.64);

  vec3 deepCol;
  vec3 midCol;
  if (u_tone < 0.5) {
    deepCol = azDeep;
    midCol = azMid;
  } else if (u_tone < 1.5) {
    deepCol = jdDeep;
    midCol = jdMid;
  } else {
    float sw = sin(ang * 2.0 - u_time * 2.8) * 0.5 + 0.5;
    deepCol = mix(azDeep, jdDeep, sw);
    midCol = mix(azMid, jdMid, sw);
  }

  // Concentric sacred formation rings
  float dOuter  = (r - 0.90) / 0.017;
  float dOuter2 = (r - 0.81) / 0.013;
  float dMid    = (r - 0.58) / 0.014;
  float dInner  = (r - 0.28) / 0.015;
  float rings = exp(-(dOuter * dOuter)) * 1.1
              + exp(-(dOuter2 * dOuter2)) * 0.85
              + exp(-(dMid * dMid)) * 0.95
              + exp(-(dInner * dInner)) * 0.8;

  // Rotating Bagua / celestial trigram rune dashes between r=0.81 and r=0.90
  float runeBand = smoothstep(0.79, 0.82, r) * smoothstep(0.91, 0.88, r);
  float rotA = ang + u_time * 0.55;
  float runeGlyph = smoothstep(0.15, 0.45, sin(rotA * 24.0)) * (0.55 + 0.45 * sin(rotA * 8.0));
  float runes = runeBand * runeGlyph * 0.92;

  // Counter-rotating inscribed 8-point Celestial Octagram (two rotated squares)
  float ca1 = cos(u_time * 0.42);
  float sa1 = sin(u_time * 0.42);
  vec2 p1 = vec2(v_local.x * ca1 - v_local.y * sa1, v_local.x * sa1 + v_local.y * ca1);
  float sq1 = max(abs(p1.x), abs(p1.y));
  float dSq1 = (sq1 - 0.56) / 0.015;

  float ca2 = cos(-u_time * 0.42 + 0.785398);
  float sa2 = sin(-u_time * 0.42 + 0.785398);
  vec2 p2 = vec2(v_local.x * ca2 - v_local.y * sa2, v_local.x * sa2 + v_local.y * ca2);
  float sq2 = max(abs(p2.x), abs(p2.y));
  float dSq2 = (sq2 - 0.56) / 0.015;
  float starPoly = (exp(-(dSq1 * dSq1)) + exp(-(dSq2 * dSq2))) * smoothstep(0.84, 0.76, r);

  // 8 Cardinal Dragon Pillar Nodes pulsing around the outer perimeter
  float nodeAng = mod(ang - u_time * 0.35 + 3.1415926, 0.785398) - 0.392699;
  float dNode = length(vec2((r - 0.855) * 9.0, nodeAng * 6.5));
  float pillarNodes = exp(-(dNode * dNode) * 1.4) * (0.75 + 0.25 * sin(u_time * 9.0));

  // Swirling volumetric elemental FBM haze inside the magic array
  float swirl = fbm3(vec2(ang * 2.4 - u_time * 1.8, r * 4.2 - u_time * 1.4));
  float fieldGlow = smoothstep(0.95, 0.15, r) * (0.14 + 0.24 * swirl);

  float lineEnergy = clamp(rings + runes + starPoly * 0.92 + pillarNodes * 1.15, 0.0, 1.5);
  vec3 col = mix(deepCol, midCol, clamp(lineEnergy * 0.75 + swirl * 0.45, 0.0, 1.0));
  col = mix(col, vec3(0.98, 1.0, 1.0), clamp(max(0.0, lineEnergy - 0.45) * 0.92, 0.0, 1.0));

  float a = clamp((lineEnergy * (u_dark > 0.5 ? 0.82 : 0.74) + fieldGlow * 0.55) * u_alpha, 0.0, 0.92);
  if (a < 0.004) discard;
  outColor = vec4(col * a, a);
}
`;

function compileProgram(
  gl: WebGL2RenderingContext,
  vertSrc: string,
  fragSrc: string
): WebGLProgram | null {
  const compile = (type: number, src: string) => {
    const sh = gl.createShader(type);
    if (!sh) return null;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.error("WebGL2 shader compile error:", gl.getShaderInfoLog(sh));
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  };
  const vs = compile(gl.VERTEX_SHADER, vertSrc);
  const fs = compile(gl.FRAGMENT_SHADER, fragSrc);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }
  const prog = gl.createProgram();
  if (!prog) return null;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    gl.deleteProgram(prog);
    return null;
  }
  return prog;
}

function toneToFloat(t: VfxTone): number {
  return t === "azure" ? 0.0 : t === "jade" ? 1.0 : 2.0;
}

export interface DragonGlEngine {
  readonly ready: boolean;
  azureW: number;
  azureH: number;
  jadeW: number;
  jadeH: number;
  clear: (pw: number, ph: number) => void;
  drawStormCloud: (
    vw: number,
    vh: number,
    time: number,
    intensity: number,
    flash: number,
    flashX: number,
    tone: VfxTone,
    isDark: boolean
  ) => void;
  drawTornado: (
    vw: number,
    vh: number,
    x: number,
    y: number,
    halfW: number,
    halfH: number,
    tilt: number,
    time: number,
    alpha: number,
    tone: VfxTone,
    isDark: boolean
  ) => void;
  drawPlasmaBeam: (
    vw: number,
    vh: number,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    halfWidth: number,
    power: number,
    time: number,
    tone: "azure" | "jade",
    isDark: boolean,
    fadeTail: boolean
  ) => void;
  drawShockwave: (
    vw: number,
    vh: number,
    x: number,
    y: number,
    radius: number,
    progress: number,
    alpha: number,
    time: number,
    tone: VfxTone,
    isDark: boolean
  ) => void;
  drawClashCore: (
    vw: number,
    vh: number,
    x: number,
    y: number,
    radius: number,
    alpha: number,
    time: number,
    tone: VfxTone,
    isDark: boolean
  ) => void;
  drawDomainSeal: (
    vw: number,
    vh: number,
    x: number,
    y: number,
    radius: number,
    alpha: number,
    time: number,
    tone: VfxTone,
    isDark: boolean
  ) => void;
  drawDragonSpine: (
    vw: number,
    vh: number,
    spine: SpinePoint[],
    headAngle: number,
    bellySign: number,
    spineYNorm: number,
    tone: "azure" | "jade",
    dLen: number,
    time: number,
    isDark: boolean,
    alpha: number,
    chargeGlow: number,
    hitFlash: number,
    ghostMode: boolean,
    stormFlash: number,
    shakeX: number,
    shakeY: number,
    wound?: number,
    dissolve?: number
  ) => void;
  dispose: () => void;
}

export function createDragonGlEngine(
  canvas: HTMLCanvasElement,
  azureUrl: string,
  jadeUrl: string,
  onBothReady: () => void
): DragonGlEngine | null {
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    premultipliedAlpha: true,
    antialias: true,
    powerPreference: "high-performance",
  });
  if (!gl) return null;

  const dragonProg = compileProgram(gl, DRAGON_VERT, DRAGON_FRAG);
  const tornadoProg = compileProgram(gl, QUAD_VERT, TORNADO_FRAG);
  const cloudProg = compileProgram(gl, QUAD_VERT, STORM_CLOUD_FRAG);
  const beamProg = compileProgram(gl, QUAD_VERT, BEAM_FRAG);
  const ringProg = compileProgram(gl, QUAD_VERT, RING_FRAG);
  const domainProg = compileProgram(gl, QUAD_VERT, DOMAIN_FRAG);
  if (!dragonProg || !tornadoProg || !cloudProg || !beamProg || !ringProg || !domainProg) {
    return null;
  }

  // Dragon spine dynamic VAO/VBO
  const dragonVao = gl.createVertexArray();
  const dragonVbo = gl.createBuffer();
  const vertexData = new Float32Array(DRAGON_SEGMENTS * 2 * 4);
  gl.bindVertexArray(dragonVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, dragonVbo);
  gl.bufferData(gl.ARRAY_BUFFER, vertexData.byteLength, gl.DYNAMIC_DRAW);
  const dPosLoc = gl.getAttribLocation(dragonProg, "a_pos");
  const dUvLoc = gl.getAttribLocation(dragonProg, "a_uv");
  gl.enableVertexAttribArray(dPosLoc);
  gl.vertexAttribPointer(dPosLoc, 2, gl.FLOAT, false, 16, 0);
  gl.enableVertexAttribArray(dUvLoc);
  gl.vertexAttribPointer(dUvLoc, 2, gl.FLOAT, false, 16, 8);
  gl.bindVertexArray(null);

  // Shared unit quad VAO/VBO for all volumetric GPU shader effects
  const quadVao = gl.createVertexArray();
  const quadVbo = gl.createBuffer();
  const quadVerts = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
  gl.bindVertexArray(quadVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, quadVbo);
  gl.bufferData(gl.ARRAY_BUFFER, quadVerts, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
  gl.bindVertexArray(null);

  // Textures
  const azureTex = gl.createTexture();
  const jadeTex = gl.createTexture();
  if (!azureTex || !jadeTex) return null;

  let azureReady = false;
  let jadeReady = false;
  let disposed = false;

  const locDragon = {
    res: gl.getUniformLocation(dragonProg, "u_resolution"),
    alpha: gl.getUniformLocation(dragonProg, "u_alpha"),
    time: gl.getUniformLocation(dragonProg, "u_time"),
    dark: gl.getUniformLocation(dragonProg, "u_dark"),
    elemColor: gl.getUniformLocation(dragonProg, "u_elemColor"),
    chargeGlow: gl.getUniformLocation(dragonProg, "u_chargeGlow"),
    hitFlash: gl.getUniformLocation(dragonProg, "u_hitFlash"),
    ghostMode: gl.getUniformLocation(dragonProg, "u_ghostMode"),
    stormFlash: gl.getUniformLocation(dragonProg, "u_stormFlash"),
    wound: gl.getUniformLocation(dragonProg, "u_wound"),
    dissolve: gl.getUniformLocation(dragonProg, "u_dissolve"),
  };

  const getQuadLocs = (prog: WebGLProgram) => ({
    res: gl.getUniformLocation(prog, "u_resolution"),
    center: gl.getUniformLocation(prog, "u_center"),
    halfSize: gl.getUniformLocation(prog, "u_halfSize"),
    rot: gl.getUniformLocation(prog, "u_rot"),
    time: gl.getUniformLocation(prog, "u_time"),
    dark: gl.getUniformLocation(prog, "u_dark"),
    tone: gl.getUniformLocation(prog, "u_tone"),
  });

  const locTornado = {
    ...getQuadLocs(tornadoProg),
    alpha: gl.getUniformLocation(tornadoProg, "u_alpha"),
  };
  const locCloud = {
    ...getQuadLocs(cloudProg),
    intensity: gl.getUniformLocation(cloudProg, "u_intensity"),
    flash: gl.getUniformLocation(cloudProg, "u_flash"),
    flashU: gl.getUniformLocation(cloudProg, "u_flashU"),
  };
  const locBeam = {
    ...getQuadLocs(beamProg),
    power: gl.getUniformLocation(beamProg, "u_power"),
    fadeTail: gl.getUniformLocation(beamProg, "u_fadeTail"),
  };
  const locRing = {
    ...getQuadLocs(ringProg),
    progress: gl.getUniformLocation(ringProg, "u_progress"),
    alpha: gl.getUniformLocation(ringProg, "u_alpha"),
    mode: gl.getUniformLocation(ringProg, "u_mode"),
  };
  const locDomain = {
    ...getQuadLocs(domainProg),
    alpha: gl.getUniformLocation(domainProg, "u_alpha"),
  };

  const uploadTex = (tex: WebGLTexture, img: HTMLImageElement) => {
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
  };

  const engine: DragonGlEngine = {
    get ready() {
      return azureReady && jadeReady;
    },
    azureW: 1440,
    azureH: 296,
    jadeW: 1440,
    jadeH: 326,

    clear(pw, ph) {
      gl.viewport(0, 0, pw, ph);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    },

    drawStormCloud(vw, vh, time, intensity, flash, flashX, tone, isDark) {
      if (intensity <= 0.02 && flash <= 0.02) return;
      const bankH = Math.max(150, vh * 0.27);
      gl.useProgram(cloudProg);
      gl.uniform2f(locCloud.res, vw, vh);
      gl.uniform2f(locCloud.center, vw * 0.5, bankH * 0.5);
      gl.uniform2f(locCloud.halfSize, vw * 0.52, bankH * 0.5);
      gl.uniform1f(locCloud.rot, 0);
      gl.uniform1f(locCloud.time, time);
      gl.uniform1f(locCloud.dark, isDark ? 1.0 : 0.0);
      gl.uniform1f(locCloud.tone, toneToFloat(tone));
      gl.uniform1f(locCloud.intensity, intensity);
      gl.uniform1f(locCloud.flash, flash);
      gl.uniform1f(locCloud.flashU, Math.max(0, Math.min(1, flashX / Math.max(1, vw))));
      gl.bindVertexArray(quadVao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindVertexArray(null);
    },

    drawTornado(vw, vh, x, y, halfW, halfH, tilt, time, alpha, tone, isDark) {
      if (alpha <= 0.01) return;
      gl.useProgram(tornadoProg);
      gl.uniform2f(locTornado.res, vw, vh);
      gl.uniform2f(locTornado.center, x, y);
      gl.uniform2f(locTornado.halfSize, halfW, halfH);
      gl.uniform1f(locTornado.rot, tilt);
      gl.uniform1f(locTornado.time, time);
      gl.uniform1f(locTornado.alpha, alpha);
      gl.uniform1f(locTornado.dark, isDark ? 1.0 : 0.0);
      gl.uniform1f(locTornado.tone, toneToFloat(tone));
      gl.bindVertexArray(quadVao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindVertexArray(null);
    },

    drawPlasmaBeam(vw, vh, x0, y0, x1, y1, halfWidth, power, time, tone, isDark, fadeTail) {
      if (power <= 0.02) return;
      const dx = x1 - x0;
      const dy = y1 - y0;
      const len = Math.hypot(dx, dy);
      if (len < 16) return;
      const ang = Math.atan2(dy, dx);
      gl.useProgram(beamProg);
      gl.uniform2f(locBeam.res, vw, vh);
      gl.uniform2f(locBeam.center, (x0 + x1) * 0.5, (y0 + y1) * 0.5);
      gl.uniform2f(locBeam.halfSize, len * 0.5, halfWidth);
      gl.uniform1f(locBeam.rot, ang);
      gl.uniform1f(locBeam.time, time);
      gl.uniform1f(locBeam.power, power);
      gl.uniform1f(locBeam.dark, isDark ? 1.0 : 0.0);
      gl.uniform1f(locBeam.tone, tone === "azure" ? 0.0 : 1.0);
      gl.uniform1f(locBeam.fadeTail, fadeTail ? 1.0 : 0.0);
      gl.bindVertexArray(quadVao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindVertexArray(null);
    },

    drawShockwave(vw, vh, x, y, radius, progress, alpha, time, tone, isDark) {
      if (alpha <= 0.01 || radius < 8) return;
      gl.useProgram(ringProg);
      gl.uniform2f(locRing.res, vw, vh);
      gl.uniform2f(locRing.center, x, y);
      gl.uniform2f(locRing.halfSize, radius, radius);
      gl.uniform1f(locRing.rot, 0);
      gl.uniform1f(locRing.time, time);
      gl.uniform1f(locRing.progress, progress);
      gl.uniform1f(locRing.alpha, alpha);
      gl.uniform1f(locRing.dark, isDark ? 1.0 : 0.0);
      gl.uniform1f(locRing.tone, toneToFloat(tone));
      gl.uniform1f(locRing.mode, 0.0);
      gl.bindVertexArray(quadVao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindVertexArray(null);
    },

    drawClashCore(vw, vh, x, y, radius, alpha, time, tone, isDark) {
      if (alpha <= 0.01 || radius < 6) return;
      gl.useProgram(ringProg);
      gl.uniform2f(locRing.res, vw, vh);
      gl.uniform2f(locRing.center, x, y);
      gl.uniform2f(locRing.halfSize, radius, radius);
      gl.uniform1f(locRing.rot, 0);
      gl.uniform1f(locRing.time, time);
      gl.uniform1f(locRing.progress, 0.5);
      gl.uniform1f(locRing.alpha, alpha);
      gl.uniform1f(locRing.dark, isDark ? 1.0 : 0.0);
      gl.uniform1f(locRing.tone, toneToFloat(tone));
      gl.uniform1f(locRing.mode, 1.0);
      gl.bindVertexArray(quadVao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindVertexArray(null);
    },

    drawDomainSeal(vw, vh, x, y, radius, alpha, time, tone, isDark) {
      if (alpha <= 0.01 || radius < 16) return;
      gl.useProgram(domainProg);
      gl.uniform2f(locDomain.res, vw, vh);
      gl.uniform2f(locDomain.center, x, y);
      gl.uniform2f(locDomain.halfSize, radius, radius * 0.86);
      gl.uniform1f(locDomain.rot, 0);
      gl.uniform1f(locDomain.time, time);
      gl.uniform1f(locDomain.alpha, alpha);
      gl.uniform1f(locDomain.dark, isDark ? 1.0 : 0.0);
      gl.uniform1f(locDomain.tone, toneToFloat(tone));
      gl.bindVertexArray(quadVao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindVertexArray(null);
    },

    drawDragonSpine(
      vw,
      vh,
      spine,
      headAngle,
      bellySign,
      spineYNorm,
      tone,
      dLen,
      time,
      isDark,
      alpha,
      chargeGlow,
      hitFlash,
      ghostMode,
      stormFlash,
      shakeX,
      shakeY,
      wound = 0,
      dissolve = 0
    ) {
      const tex = tone === "azure" ? azureTex : jadeTex;
      const texW = tone === "azure" ? engine.azureW : engine.jadeW;
      const texH = tone === "azure" ? engine.azureH : engine.jadeH;
      const dH = dLen * (texH / texW);
      const topExt = spineYNorm * dH;
      const botExt = (1 - spineYNorm) * dH;
      const cosH = Math.cos(headAngle);
      const sinH = Math.sin(headAngle);
      const safeBelly = Math.abs(bellySign) < 0.34 ? (bellySign >= 0 ? 0.34 : -0.34) : bellySign;

      for (let i = 0; i < DRAGON_SEGMENTS; i++) {
        const n = spine[i];
        let tx: number;
        let ty: number;
        if (i <= DRAGON_HEAD_RIGID_SEGS) {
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
        const texU = 1.0 - i / (DRAGON_SEGMENTS - 1);
        const base = i * 8;

        vertexData[base + 0] = n.x - bnx * topExt + shakeX;
        vertexData[base + 1] = n.y - bny * topExt + shakeY;
        vertexData[base + 2] = texU;
        vertexData[base + 3] = 0.0;

        vertexData[base + 4] = n.x + bnx * botExt + shakeX;
        vertexData[base + 5] = n.y + bny * botExt + shakeY;
        vertexData[base + 6] = texU;
        vertexData[base + 7] = 1.0;
      }

      gl.useProgram(dragonProg);
      gl.uniform2f(locDragon.res, vw, vh);
      gl.uniform1f(locDragon.alpha, alpha);
      gl.uniform1f(locDragon.time, time);
      gl.uniform1f(locDragon.dark, isDark ? 1.0 : 0.0);
      if (tone === "azure") {
        gl.uniform3f(locDragon.elemColor, 0.36, 0.84, 1.0);
      } else {
        gl.uniform3f(locDragon.elemColor, 0.24, 0.96, 0.66);
      }
      gl.uniform1f(locDragon.chargeGlow, chargeGlow);
      gl.uniform1f(locDragon.hitFlash, hitFlash);
      gl.uniform1f(locDragon.ghostMode, ghostMode ? 1.0 : 0.0);
      gl.uniform1f(locDragon.stormFlash, stormFlash);
      gl.uniform1f(locDragon.wound, wound);
      gl.uniform1f(locDragon.dissolve, dissolve);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.bindVertexArray(dragonVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, dragonVbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, vertexData);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, DRAGON_SEGMENTS * 2);
      gl.bindVertexArray(null);
    },

    dispose() {
      disposed = true;
      gl.deleteTexture(azureTex);
      gl.deleteTexture(jadeTex);
      gl.deleteBuffer(dragonVbo);
      gl.deleteVertexArray(dragonVao);
      gl.deleteBuffer(quadVbo);
      gl.deleteVertexArray(quadVao);
      gl.deleteProgram(dragonProg);
      gl.deleteProgram(tornadoProg);
      gl.deleteProgram(cloudProg);
      gl.deleteProgram(beamProg);
      gl.deleteProgram(ringProg);
      gl.deleteProgram(domainProg);
    },
  };

  const checkReady = () => {
    if (!disposed && azureReady && jadeReady) onBothReady();
  };

  const imgAz = new Image();
  imgAz.decoding = "async";
  imgAz.onload = () => {
    if (disposed) return;
    engine.azureW = imgAz.naturalWidth || 1440;
    engine.azureH = imgAz.naturalHeight || 296;
    uploadTex(azureTex, imgAz);
    azureReady = true;
    checkReady();
  };
  imgAz.src = azureUrl;

  const imgJd = new Image();
  imgJd.decoding = "async";
  imgJd.onload = () => {
    if (disposed) return;
    engine.jadeW = imgJd.naturalWidth || 1440;
    engine.jadeH = imgJd.naturalHeight || 326;
    uploadTex(jadeTex, imgJd);
    jadeReady = true;
    checkReady();
  };
  imgJd.src = jadeUrl;

  return engine;
}
