export const SHARED_PLANE_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const MOTE_POINTS_VERT = /* glsl */ `
attribute float aPhase;
attribute float aSize;
attribute vec3 aColor;
uniform float uTime;
uniform float uSpeed;
uniform float uDriftY;
uniform float uRms;
varying vec3 vColor;
varying float vAlpha;

void main() {
  vColor = aColor;
  float tw = 0.45 + 0.55 * sin(uTime * (1.2 + fract(aPhase) * 2.4) + aPhase * 6.2831);
  vAlpha = tw * (0.68 + uRms * 0.32);
  vec3 pos = position;
  pos.x += sin(uTime * uSpeed + aPhase * 11.0) * 0.18;
  pos.y += mod(uTime * uDriftY + aPhase * 3.8, 3.6) - 1.8;
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_PointSize = clamp(aSize * (16.0 / max(2.0, -mv.z)), 1.5, 9.0);
  gl_Position = projectionMatrix * mv;
}
`;

export const MOTE_POINTS_FRAG = /* glsl */ `
uniform sampler2D uSprite;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec4 tex = texture2D(uSprite, gl_PointCoord);
  gl_FragColor = vec4(vColor * tex.rgb, tex.a * vAlpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const SUNSET_PAPER_SKY_FRAG = /* glsl */ `
uniform float uTime;
uniform float uAspect;
varying vec2 vUv;

void main() {
  float h = clamp(vUv.y, 0.0, 1.0);
  vec3 low = vec3(0.95, 0.62, 0.34);
  vec3 mid = vec3(0.76, 0.34, 0.3);
  vec3 high = vec3(0.18, 0.095, 0.22);
  vec3 col = mix(low, mid, smoothstep(0.14, 0.44, h));
  col = mix(col, high, smoothstep(0.38, 0.78, h));

  // Soft cut-paper sunset halo tucked off-center (no blinding white clip).
  vec2 sunPos = vec2(0.58, 0.35);
  float d = length((vUv - sunPos) * vec2(uAspect, 1.0));
  col += vec3(0.82, 0.46, 0.16) * smoothstep(0.38, 0.0, d) * 0.48;
  float disc = smoothstep(0.095, 0.088, d);
  col = mix(col, vec3(0.98, 0.84, 0.56), disc * 0.72);

  // Subtle horizontal cardstock dusk bands gently drifting.
  float band = smoothstep(0.015, 0.0, abs(sin(vUv.y * 24.0 + uTime * 0.05) * 0.5 - 0.12));
  col += vec3(0.28, 0.12, 0.06) * band * (1.0 - h) * 0.16;

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
