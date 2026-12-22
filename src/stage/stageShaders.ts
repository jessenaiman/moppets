export const AURORA_FRAG = /* glsl */ `
uniform float uTime;
uniform float uRms;
uniform float uBeat;
varying vec2 vUv;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.04; a *= 0.5; }
  return v;
}

void main() {
  vec2 uv = vUv;
  float h = clamp(uv.y, 0.0, 1.0);
  vec3 col = mix(vec3(0.02, 0.06, 0.115), vec3(0.008, 0.016, 0.052), smoothstep(0.08, 0.9, h));

  // Crisp twinkling high-altitude stars above horizon.
  vec2 sUv = uv * vec2(140.0, 46.0);
  float sId = hash(floor(sUv));
  if (sId > 0.962 && h > 0.28) {
    float tw = 0.35 + 0.65 * sin(uTime * (2.2 + fract(sId * 17.0) * 3.0) + sId * 42.0);
    float d = length(fract(sUv) - 0.5);
    col += vec3(0.75, 0.92, 1.0) * smoothstep(0.24, 0.03, d) * tw * 0.52;
  }

  float energy = 0.85 + uRms * 0.85 + 0.22 * pow(0.5 + 0.5 * cos(uBeat * 6.2831), 3.0);
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float sway = fbm(vec2(uv.x * (6.2 + fi * 2.3) + uTime * (0.14 + fi * 0.04), fi * 4.1));
    float center = 0.34 + fi * 0.08 + (sway - 0.5) * 0.18 + sin(uv.x * 13.0 + uTime * 0.65 + fi * 1.4) * 0.05;
    float d = uv.y - center;
    float sharpBase = smoothstep(-0.06, 0.012, d) * exp(-max(0.0, d) * (8.5 - fi * 0.8));
    float streaks = 0.35 + 0.65 * pow(fbm(vec2(uv.x * 58.0 - uTime * 0.28 + fi * 9.0, uv.y * 1.2)), 1.3);
    vec3 tint = i == 0 ? vec3(0.06, 0.82, 0.54) : (i == 1 ? vec3(0.12, 0.62, 0.92) : vec3(0.52, 0.22, 0.82));
    col += tint * sharpBase * streaks * (0.76 - fi * 0.14) * energy;
  }

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const CRT_WALL_FRAG = /* glsl */ `
uniform float uTime;
uniform float uRms;
uniform float uBeat;
varying vec2 vUv;

void main() {
  vec2 uv = vUv;
  vec2 bayUv = vec2(fract(uv.x * 10.0), (uv.y - 0.36) * 2.8 + 0.5);
  float vig = 1.0 - smoothstep(0.18, 0.72, length((bayUv - 0.5) * vec2(1.0, 1.1)));
  float beatGlow = 0.5 + 0.5 * cos(uBeat * 6.2831);
  vec3 glass = vec3(0.008, 0.028, 0.022) + vec3(0.012, 0.036, 0.028) * vig;
  glass *= 0.84 + 0.16 * sin(uv.y * 280.0 + uTime * 2.8) + 0.08 * beatGlow;

  float grat = max(
    smoothstep(0.018, 0.0, abs(fract(uv.x * 80.0) - 0.5)),
    smoothstep(0.022, 0.0, abs(fract(uv.y * 18.0) - 0.5))
  );
  glass += vec3(0.018, 0.08, 0.056) * grat * 0.42;

  float amp = 0.042 + uRms * 0.1;
  float phase = uv.x * 42.0 - uTime * (2.6 + uRms * 2.4);
  float w1 = 0.365 + amp * (sin(phase) * 0.62 + sin(phase * 2.1 + uTime * 1.5) * 0.38);
  float w2 = 0.35 + amp * 0.7 * (sin(phase * 0.65 + 1.4) * 0.68 + sin(phase * 1.8 - uTime * 1.1) * 0.32);
  float t1 = exp(-abs(uv.y - w1) * 78.0) + exp(-abs(uv.y - w1) * 22.0) * 0.24;
  float t2 = exp(-abs(uv.y - w2) * 72.0) + exp(-abs(uv.y - w2) * 18.0) * 0.18;

  // Phosphor bar-graph VU columns pulsing inside the monitor bay.
  float colId = floor(uv.x * 50.0);
  float colX = abs(fract(uv.x * 50.0) - 0.5);
  float hBar = (0.14 + 0.58 * uRms + 0.18 * beatGlow) * (0.45 + 0.55 * abs(sin(colId * 2.7 + uTime * 2.2)));
  float inBar = step(0.16, uv.y) * step(uv.y, 0.16 + hBar * 0.15) * smoothstep(0.32, 0.2, colX);
  vec3 barCol = mix(vec3(0.08, 0.82, 0.46), vec3(0.95, 0.62, 0.16), smoothstep(0.22, 0.29, uv.y));

  vec3 phosphor = vec3(0.14, 0.78, 0.54) * t1 * (0.68 + uRms * 0.58)
                + vec3(0.86, 0.54, 0.16) * t2 * 0.52
                + barCol * inBar * 0.45;
  // Recessed inner bezel AO shadow (~0.12 width) along top overhang and side walls of each monitor bay.
  float sideAO = smoothstep(0.0, 0.14, bayUv.x) * smoothstep(1.0, 0.86, bayUv.x);
  float topAO = smoothstep(1.0, 0.84, bayUv.y);
  float botAO = smoothstep(0.0, 0.09, bayUv.y);
  float bezelAO = 0.42 + 0.58 * (sideAO * mix(0.62, 1.0, topAO) * mix(0.78, 1.0, botAO));
  gl_FragColor = vec4((glass + phosphor * (0.72 + 0.28 * bezelAO)) * bezelAO, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const RAIN_BOKEH_FRAG = /* glsl */ `
uniform float uTime;
uniform float uRms;
uniform float uBeat;
varying vec2 vUv;

float hash(vec2 p) { return fract(sin(dot(p, vec2(41.2, 289.7))) * 43758.5453); }

vec2 rainDropLayer(vec2 uv, float scale, float speed) {
  vec2 st = uv * vec2(scale * 5.2, scale * 0.9);
  st.y += uTime * speed;
  vec2 id = floor(st), f = fract(st) - 0.5;
  float n = hash(id);
  float dropY = fract(uTime * (0.22 + n * 0.28) + n * 9.0) - 0.5;
  vec2 d = f - vec2((n - 0.5) * 0.48, dropY * 0.52);
  float drop = smoothstep(0.15, 0.02, length(d * vec2(1.0, 2.0)));
  float trail = smoothstep(0.04, 0.0, abs(d.x)) * smoothstep(0.0, 0.45, d.y) * smoothstep(0.55, 0.06, d.y);
  return d * (drop * 0.04 + trail * 0.014);
}

void main() {
  vec2 rOff = rainDropLayer(vUv, 11.0, 0.14) + rainDropLayer(vUv + 0.37, 22.0, 0.24) * 0.6;
  vec2 uv = vUv + rOff;
  vec3 col = mix(vec3(0.022, 0.062, 0.095), vec3(0.012, 0.026, 0.052), smoothstep(0.1, 0.92, uv.y));
  float warmLift = 0.95 + uRms * 0.38;

  for (int i = 0; i < 24; i++) {
    float fi = float(i);
    float rx = fract(sin(fi * 78.233) * 437.545);
    float ry = 0.16 + 0.4 * fract(sin(fi * 19.131) * 191.23);
    float rad = 0.036 + 0.052 * fract(fi * 0.37);
    vec2 diff = (uv - vec2(rx, ry)) * vec2(4.6, 1.0);
    float d = length(diff);
    float ring = 0.52 + 0.48 * smoothstep(rad * 0.65, rad * 0.98, d);
    float disc = smoothstep(rad * 1.12, rad * 0.25, d) * ring;
    float pulse = 0.82 + 0.18 * sin(uTime * (0.75 + fract(fi * 0.17)) + fi * 2.1);
    vec3 bCol = mod(fi, 3.0) < 1.0 ? vec3(0.16, 0.76, 0.86) : vec3(1.0, 0.6, 0.18);
    col += bCol * disc * pulse * 0.46 * warmLift;
  }

  // Visible crisp diagonal rain streaks across skylight panes.
  vec2 rUv = vec2(vUv.x * 165.0 + vUv.y * 28.0, vUv.y * 14.0 + uTime * 3.8);
  vec2 rId = floor(rUv), rF = fract(rUv);
  float rH = hash(rId);
  float streak = step(0.84, rH) * smoothstep(0.08, 0.0, abs(rF.x - 0.5)) * smoothstep(0.0, 0.35, rF.y) * smoothstep(1.0, 0.55, rF.y);
  col += vec3(0.55, 0.76, 0.86) * streak * 0.28;

  // Puddle shimmer glint band echoing droplets along lower skylight sill.
  float sillBand = smoothstep(0.15, 0.1, vUv.y) * smoothstep(0.05, 0.09, vUv.y);
  float ripple = pow(0.5 + 0.5 * sin(vUv.x * 95.0 - uTime * 4.2 + uBeat * 2.0), 4.0);
  col += vec3(0.32, 0.68, 0.82) * sillBand * ripple * (0.28 + uRms * 0.35);

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const STARLIGHT_NEBULA_FRAG = /* glsl */ `
uniform float uTime;
uniform float uRms;
uniform float uBeat;
varying vec2 vUv;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.05; a *= 0.5; }
  return v;
}

void main() {
  vec2 p = vec2(vUv.x * 8.0, vUv.y * 2.4);
  float n1 = fbm(p + vec2(uTime * 0.01, 0.0));
  float n2 = fbm(p * 1.45 - vec2(uTime * 0.008, n1 * 1.3));
  vec3 col = mix(vec3(0.01, 0.014, 0.044), vec3(0.055, 0.025, 0.12), n1);
  vec3 teal = vec3(0.05, 0.34, 0.46) * smoothstep(0.46, 0.84, n2);
  vec3 magenta = vec3(0.36, 0.11, 0.32) * smoothstep(0.5, 0.86, n1 * n2 * 2.0);
  vec3 amber = vec3(0.42, 0.24, 0.09) * smoothstep(0.62, 0.9, fbm(p * 2.2 + 4.0));
  col += (teal + magenta + amber) * (0.9 + uRms * 0.42);

  // Soft breathing crescent-moon halo tucked upper-right.
  vec2 mUv = (vUv - vec2(0.62, 0.44)) * vec2(4.6, 1.0);
  float md = length(mUv);
  float haloPulse = 0.9 + 0.1 * sin(uTime * 1.1 + uBeat * 0.5);
  col += vec3(0.65, 0.62, 0.88) * exp(-md * 7.5) * 0.38 * haloPulse;
  float moon = smoothstep(0.068, 0.06, md) * (1.0 - smoothstep(0.056, 0.048, length(mUv - vec2(0.022, 0.012))));
  col += vec3(1.0, 0.94, 0.82) * moon * 0.78;

  // Fine twinkling distant starfield behind parallax Points.
  vec2 sUv = vUv * vec2(150.0, 48.0);
  float sId = hash(floor(sUv));
  if (sId > 0.968 && vUv.y > 0.2) {
    float tw = 0.3 + 0.7 * sin(uTime * (1.8 + fract(sId * 13.0) * 3.0) + sId * 55.0);
    col += vec3(0.95, 0.9, 1.0) * smoothstep(0.24, 0.02, length(fract(sUv) - 0.5)) * tw * 0.48;
  }

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
