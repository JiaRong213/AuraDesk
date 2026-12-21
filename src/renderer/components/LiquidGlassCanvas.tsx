import { useEffect, useRef } from 'react';
import type { DockGlassFrame, DockGlassStyle, ThemeMode } from '@shared/types';

export interface LiquidGlassOpticalState {
  mouseX: number; // 0..1 normalized along Dock width
  hoverEnergy: number; // 0..1 smoothly lerped hover presence
  rippleX: number; // 0..1 click origin
  rippleStartMs: number; // performance.now() timestamp of last click ripple
  dirty: boolean;
}

interface LiquidGlassCanvasProps {
  active: boolean;
  theme: ThemeMode;
  glassStyle: DockGlassStyle;
  glassOpacity: number; // 0.25..0.92
  refraction: number; // 0..1
  borderRadiusPx: number;
  opticalRef: React.MutableRefObject<LiquidGlassOpticalState>;
  onLiveReadyChange?: (ready: boolean) => void;
  className?: string;
}

const VERT_SRC = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](
  vec2(-1.0, -1.0),
  vec2( 3.0, -1.0),
  vec2(-1.0,  3.0)
);
out vec2 vUv;
void main() {
  vec2 p = POS[gl_VertexID];
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

const FRAG_SRC = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uBgTex;
uniform vec2 uRes;          // canvas logical size (DIP)
uniform float uRadius;      // pill corner radius (DIP)
uniform vec4 uUvRect;       // (uvX, uvY, uvW, uvH) mapping pill rect inside padded capture texture
uniform float uDark;        // 0.0 = light crystal, 1.0 = dark smoked crystal
uniform float uFrosted;     // 0.0 = ultra-clear water-drop crystal, 1.0 = frosted blur glass
uniform float uGlassAlpha;  // user opacity slider 0.25..0.92
uniform float uRefraction;  // user refraction slider 0.0..1.0
uniform float uMouseX;      // 0..1 cursor X along Dock
uniform float uHover;       // 0..1 cursor hover energy
uniform float uRippleX;     // 0..1 click ripple X
uniform float uRippleAge;   // 0..1 ripple progress (1.0 = inactive)

float sdRoundedBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

// 9-tap ultra-clean optical sampling for Crystal Drop mode (crystal clarity without jagged aliasing)
vec3 sampleCrystal(vec2 uv, vec2 radiusUv) {
  vec3 acc = texture(uBgTex, clamp(uv, vec2(0.002), vec2(0.998))).rgb * 0.32;
  float wSum = 0.32;
  const float GOLDEN = 2.39996323;
  for (int i = 1; i <= 8; i++) {
    float fi = float(i);
    float r = sqrt(fi / 8.0);
    float ang = fi * GOLDEN;
    vec2 ofs = vec2(cos(ang), sin(ang)) * r * radiusUv;
    float w = 1.0 - r * 0.45;
    acc += texture(uBgTex, clamp(uv + ofs, vec2(0.002), vec2(0.998))).rgb * w;
    wSum += w;
  }
  return acc / wSum;
}

// 25-tap dual-ring golden-angle Gaussian bokeh for Frosted Blur Glass mode
vec3 sampleFrosted(vec2 uv, vec2 radiusUv) {
  vec3 acc = texture(uBgTex, clamp(uv, vec2(0.002), vec2(0.998))).rgb * 0.12;
  float wSum = 0.12;
  const float GOLDEN = 2.39996323;
  for (int i = 1; i <= 24; i++) {
    float fi = float(i);
    float r = sqrt(fi / 24.0);
    float ang = fi * GOLDEN;
    vec2 ofs = vec2(cos(ang), sin(ang)) * r * radiusUv;
    float w = exp(-r * r * 1.45);
    acc += texture(uBgTex, clamp(uv + ofs, vec2(0.002), vec2(0.998))).rgb * w;
    wSum += w;
  }
  return acc / wSum;
}

vec3 adjustSaturation(vec3 col, float sat) {
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  return mix(vec3(l), col, sat);
}

void main() {
  // Top-down logical pixel coordinates (y=0 at top edge of Dock pill)
  vec2 fragPx = vec2(vUv.x * uRes.x, (1.0 - vUv.y) * uRes.y);
  vec2 halfSize = max(vec2(4.0), uRes * 0.5 - 0.75);
  float r = min(uRadius, min(halfSize.x, halfSize.y));
  vec2 p = fragPx - uRes * 0.5;

  float sd = sdRoundedBox(p, halfSize, r);
  float dIn = -sd;
  float edgeMask = smoothstep(-0.65, 0.85, dIn);
  if (edgeMask <= 0.001) {
    fragColor = vec4(0.0);
    return;
  }

  // Analytical SDF outward normal for 3D curved meniscus
  float eps = 1.25;
  vec2 grad = vec2(
    sdRoundedBox(p + vec2(eps, 0.0), halfSize, r) - sdRoundedBox(p - vec2(eps, 0.0), halfSize, r),
    sdRoundedBox(p + vec2(0.0, eps), halfSize, r) - sdRoundedBox(p - vec2(0.0, eps), halfSize, r)
  );
  float gLen = max(length(grad), 0.0001);
  grad /= gLen;

  float opacityNorm = clamp((uGlassAlpha - 0.25) / 0.67, 0.0, 1.0);
  float isFrosted = step(0.5, uFrosted);

  // Curved optical bevel zone
  float bevelW = mix(clamp(uRes.y * 0.32, 15.0, 24.0), clamp(uRes.y * 0.22, 10.0, 16.0), isFrosted);
  float tBevel = clamp(1.0 - dIn / bevelW, 0.0, 1.0);
  float rimCurve = pow(tBevel, 2.0);
  float rimTight = pow(tBevel, 3.1);

  // Interactive cursor liquid dome bulge
  vec2 mousePx = vec2(uMouseX * uRes.x, uRes.y * 0.52);
  vec2 toMouse = fragPx - mousePx;
  vec2 ellMouse = toMouse / vec2(118.0, 48.0);
  float mouseDist2 = dot(ellMouse, ellMouse);
  float bulgeMask = exp(-mouseDist2 * 1.45) * uHover;
  float bulgeFactor = mix(0.88, 0.28, isFrosted);
  vec2 bulgeNormal = -ellMouse * bulgeMask * bulgeFactor * uRefraction;

  // Interactive click physical refraction shockwave
  vec2 rippleNormal = vec2(0.0);
  float rippleHighlight = 0.0;
  if (uRippleAge < 0.995) {
    vec2 ripCenter = vec2(uRippleX * uRes.x, uRes.y * 0.54);
    vec2 dRip = (fragPx - ripCenter) * vec2(1.0, 1.75);
    float distR = length(dRip);
    float waveFront = uRippleAge * 290.0;
    float band = exp(-abs(distR - waveFront) * 0.042);
    float env = (1.0 - uRippleAge) * (1.0 - uRippleAge);
    float wave = sin((distR - waveFront) * 0.22) * band * env;
    vec2 ripDir = distR > 0.5 ? dRip / distR : vec2(0.0);
    float ripAmp = mix(1.35, 0.45, isFrosted);
    rippleNormal = ripDir * wave * ripAmp * (0.45 + 0.55 * uRefraction);
    rippleHighlight = max(0.0, wave) * mix(0.32, 0.16, isFrosted);
  }

  // 3D surface normal
  float slopeScale = mix(1.32, 0.42, isFrosted);
  vec2 slope2D = grad * rimCurve * (slopeScale * uRefraction) + bulgeNormal + rippleNormal;
  vec3 N = normalize(vec3(slope2D, sqrt(max(0.08, 1.0 - min(0.92, dot(slope2D, slope2D))))));

  vec2 baseUv = uUvRect.xy + (fragPx / uRes) * uUvRect.zw;

  // Snell edge lensing + cursor bulge + click wave
  float edgeBendPx = mix(19.5, 4.2, isFrosted) * uRefraction;
  vec2 refrPx =
    -grad * rimCurve * edgeBendPx
    + bulgeNormal * mix(13.5, 4.5, isFrosted)
    + rippleNormal * mix(16.0, 5.0, isFrosted);
  vec2 refrUv = (refrPx / uRes) * uUvRect.zw;

  // Sample background: Ultra-Clear Crystal Drop vs Creamy Frosted Blur Glass
  vec3 refracted;
  if (isFrosted < 0.5) {
    // Ultra-clear dewdrop center with crisp curved optical edge
    float crystalBlur = mix(1.1, 2.3, opacityNorm) * (1.0 - rimCurve * 0.65);
    vec2 blurUv = (vec2(crystalBlur) / uRes) * uUvRect.zw;
    vec2 dispUv = (-grad * rimCurve * (3.8 * uRefraction) + rippleNormal * 2.4) / uRes * uUvRect.zw;
    vec3 colR = sampleCrystal(baseUv + refrUv + dispUv, blurUv);
    vec3 colG = sampleCrystal(baseUv + refrUv, blurUv);
    vec3 colB = sampleCrystal(baseUv + refrUv - dispUv, blurUv);
    refracted = adjustSaturation(vec3(colR.r, colG.g, colB.b), 1.2);
  } else {
    // Authentic velvety frosted architectural blur glass (no behind-Dock luminance shifts)
    float frostBlur = mix(9.5, 16.5, opacityNorm);
    vec2 blurUv = (vec2(frostBlur) / uRes) * uUvRect.zw;
    vec2 dispUv = (-grad * rimCurve * (0.75 * uRefraction)) / uRes * uUvRect.zw;
    vec3 colR = sampleFrosted(baseUv + refrUv + dispUv, blurUv);
    vec3 colG = sampleFrosted(baseUv + refrUv, blurUv);
    vec3 colB = sampleFrosted(baseUv + refrUv - dispUv, blurUv);
    refracted = adjustSaturation(vec3(colR.r, colG.g, colB.b), 1.12);
  }

  // Constant, calm, non-milky glass shading (ZERO real-time luminance detection / ZERO milky whiteout!)
  vec3 glassCol;
  if (isFrosted < 0.5) {
    if (uDark < 0.5) {
      // Pure water-drop crystal: minimal cool-clear veil (never washed-out milky white even at 92% slider!)
      vec3 waterTint = vec3(0.92, 0.96, 1.0);
      float tintAmt = mix(0.025, 0.085, opacityNorm);
      glassCol = mix(refracted * 0.985, waterTint, tintAmt);
    } else {
      // Clear smoked obsidian crystal
      vec3 obsidianTint = vec3(0.05, 0.07, 0.12);
      float tintAmt = mix(0.16, 0.34, opacityNorm);
      glassCol = mix(refracted * 0.94, obsidianTint, tintAmt);
    }
  } else {
    if (uDark < 0.5) {
      // Smooth cool frosted pearl glass (clean satin blur, never blinding chalky white)
      vec3 frostLight = vec3(0.9, 0.935, 0.98);
      float tintAmt = mix(0.15, 0.30, opacityNorm);
      glassCol = mix(refracted * 0.97, frostLight, tintAmt);
    } else {
      // Silky dark smoked frosted glass
      vec3 frostDark = vec3(0.07, 0.09, 0.14);
      float tintAmt = mix(0.30, 0.54, opacityNorm);
      glassCol = mix(refracted * 0.90, frostDark, tintAmt);
    }
  }

  // Sculpted Fresnel & curved meniscus catchlights (strictly along bevel rim, keeping center crystal clear)
  float fresnel = pow(1.0 - max(N.z, 0.0), mix(3.1, 2.4, isFrosted));
  float topArc = smoothstep(0.46, 0.0, fragPx.y / max(uRes.y, 1.0));
  float botArc = smoothstep(0.64, 1.0, fragPx.y / max(uRes.y, 1.0));

  float topMeniscus = rimTight * topArc * (
    isFrosted < 0.5
      ? (uDark < 0.5 ? 0.32 : 0.20)
      : (uDark < 0.5 ? 0.18 : 0.12)
  );
  float botCaustic = rimTight * botArc * (
    isFrosted < 0.5
      ? (0.12 + 0.14 * bulgeMask) * (uDark < 0.5 ? 0.92 : 0.65)
      : 0.06
  );
  float cursorGlint = exp(-mouseDist2 * 1.2) * uHover * (
    isFrosted < 0.5 ? (uDark < 0.5 ? 0.09 : 0.08) : 0.05
  );

  vec3 specTint = mix(vec3(1.0), vec3(0.78, 0.93, 1.0), 0.30 * uRefraction);
  glassCol += specTint * (topMeniscus + botCaustic + cursorGlint + rippleHighlight);
  glassCol += mix(vec3(0.86, 0.95, 1.0), vec3(1.0), 0.55) * fresnel * (
    isFrosted < 0.5 ? (uDark < 0.5 ? 0.22 : 0.18) : (uDark < 0.5 ? 0.12 : 0.10)
  );

  // Razor-sharp crystalline outer rim + delicate inner refractive wall crease
  float outerRim = smoothstep(1.9, 0.45, dIn) * edgeMask;
  float innerGroove = smoothstep(3.6, 2.1, dIn) * smoothstep(0.9, 1.9, dIn);

  float rimSpot = exp(-pow((fragPx.x / max(uRes.x, 1.0) - uMouseX) * 4.2, 2.0)) * (0.35 + 0.65 * uHover);
  float rimTopBias = mix(0.60, 1.15, topArc);
  vec3 rimColor = mix(vec3(0.90, 0.96, 1.0), vec3(1.0), rimSpot);

  float rimBase = isFrosted < 0.5
    ? (uDark < 0.5 ? 0.68 : 0.44)
    : (uDark < 0.5 ? 0.44 : 0.28);
  float rimStrength = rimBase * rimTopBias * (0.72 + 0.42 * rimSpot);
  glassCol = mix(glassCol, rimColor, clamp(outerRim * rimStrength, 0.0, 0.88));

  // Subtle dark refractive inner hairline for crisp glass edge definition on any wallpaper
  float creaseAmt = (uDark < 0.5 ? 0.09 : 0.16) * innerGroove;
  glassCol *= (1.0 - creaseAmt);

  // Micro-dither to prevent 8-bit gradient banding without introducing visible stipple noise
  float grainAmp = mix(1.0, 1.15, isFrosted);
  float dither = (fract(sin(dot(fragPx, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * grainAmp / 255.0;
  glassCol = clamp(glassCol + dither, 0.0, 1.0);

  fragColor = vec4(glassCol * edgeMask, edgeMask);
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    console.error('[LiquidGlassCanvas] Shader compile error:', gl.getShaderInfoLog(sh));
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

export function LiquidGlassCanvas({
  active,
  theme,
  glassStyle,
  glassOpacity,
  refraction,
  borderRadiusPx,
  opticalRef,
  onLiveReadyChange,
  className,
}: LiquidGlassCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const propsRef = useRef({ theme, glassStyle, glassOpacity, refraction, borderRadiusPx });
  propsRef.current = { theme, glassStyle, glassOpacity, refraction, borderRadiusPx };

  const readyCbRef = useRef(onLiveReadyChange);
  readyCbRef.current = onLiveReadyChange;

  useEffect(() => {
    if (!active) {
      readyCbRef.current?.(false);
      return;
    }

    const canvas = canvasRef.current;
    const api = window.desktopApi;
    if (!canvas || !api) {
      readyCbRef.current?.(false);
      return;
    }

    const gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    });
    if (!gl) {
      readyCbRef.current?.(false);
      return;
    }

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      readyCbRef.current?.(false);
      return;
    }

    const prog = gl.createProgram();
    if (!prog) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      readyCbRef.current?.(false);
      return;
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.error('[LiquidGlassCanvas] Program link error:', gl.getProgramInfoLog(prog));
      gl.deleteProgram(prog);
      readyCbRef.current?.(false);
      return;
    }

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

    const loc = {
      uBgTex: gl.getUniformLocation(prog, 'uBgTex'),
      uRes: gl.getUniformLocation(prog, 'uRes'),
      uRadius: gl.getUniformLocation(prog, 'uRadius'),
      uUvRect: gl.getUniformLocation(prog, 'uUvRect'),
      uDark: gl.getUniformLocation(prog, 'uDark'),
      uFrosted: gl.getUniformLocation(prog, 'uFrosted'),
      uGlassAlpha: gl.getUniformLocation(prog, 'uGlassAlpha'),
      uRefraction: gl.getUniformLocation(prog, 'uRefraction'),
      uMouseX: gl.getUniformLocation(prog, 'uMouseX'),
      uHover: gl.getUniformLocation(prog, 'uHover'),
      uRippleX: gl.getUniformLocation(prog, 'uRippleX'),
      uRippleAge: gl.getUniformLocation(prog, 'uRippleAge'),
    };

    let hasFrame = false;
    let texW = 0;
    let texH = 0;
    let uvRect: [number, number, number, number] = [0, 0, 1, 1];
    let cssW = Math.max(1, canvas.clientWidth);
    let cssH = Math.max(1, canvas.clientHeight);
    let rafId = 0;
    let disposed = false;

    const resizeCanvas = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      cssW = Math.max(1, canvas.clientWidth);
      cssH = Math.max(1, canvas.clientHeight);
      const pw = Math.max(1, Math.round(cssW * dpr));
      const ph = Math.max(1, Math.round(cssH * dpr));
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
      scheduleDraw();
    };

    const draw = () => {
      rafId = 0;
      if (disposed || !hasFrame) return;

      const opt = opticalRef.current;
      const cfg = propsRef.current;
      const now = performance.now();

      let keepRunning = false;
      let rippleAge = 1.0;
      if (opt.rippleStartMs > 0) {
        const elapsed = (now - opt.rippleStartMs) / 620;
        if (elapsed >= 0 && elapsed < 1.0) {
          rippleAge = elapsed;
          keepRunning = true;
        } else {
          opt.rippleStartMs = 0;
        }
      }

      if (opt.dirty || opt.hoverEnergy > 0.004) {
        keepRunning = true;
        opt.dirty = false;
      }

      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);

      gl.uniform1i(loc.uBgTex, 0);
      gl.uniform2f(loc.uRes, cssW, cssH);
      gl.uniform1f(loc.uRadius, cfg.borderRadiusPx);
      gl.uniform4f(loc.uUvRect, uvRect[0], uvRect[1], uvRect[2], uvRect[3]);
      gl.uniform1f(loc.uDark, cfg.theme === 'dark' ? 1.0 : 0.0);
      gl.uniform1f(loc.uFrosted, cfg.glassStyle === 'frosted-blur' ? 1.0 : 0.0);
      gl.uniform1f(loc.uGlassAlpha, cfg.glassOpacity);
      gl.uniform1f(loc.uRefraction, cfg.refraction);
      gl.uniform1f(loc.uMouseX, opt.mouseX);
      gl.uniform1f(loc.uHover, opt.hoverEnergy);
      gl.uniform1f(loc.uRippleX, opt.rippleX);
      gl.uniform1f(loc.uRippleAge, rippleAge);

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      if (keepRunning) {
        rafId = requestAnimationFrame(draw);
      }
    };

    const scheduleDraw = () => {
      if (!disposed && hasFrame && !rafId) {
        rafId = requestAnimationFrame(draw);
      }
    };

    const ro = new ResizeObserver(resizeCanvas);
    ro.observe(canvas);
    resizeCanvas();

    // Poll opticalRef.dirty gently when hover or ripple triggers from parent
    const onOpticalWake = () => scheduleDraw();
    window.addEventListener('auradesk-glass-wake', onOpticalWake);

    const unsubFrame = api.dock.onGlassFrame((frame: DockGlassFrame) => {
      if (disposed || !frame.rgba || frame.width <= 0 || frame.height <= 0) return;
      const pixels =
        frame.rgba instanceof Uint8Array ? frame.rgba : new Uint8Array(frame.rgba);
      if (pixels.byteLength < frame.width * frame.height * 4) return;

      gl.bindTexture(gl.TEXTURE_2D, tex);
      if (frame.width !== texW || frame.height !== texH) {
        texW = frame.width;
        texH = frame.height;
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          texW,
          texH,
          0,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          pixels
        );
      } else {
        gl.texSubImage2D(
          gl.TEXTURE_2D,
          0,
          0,
          0,
          texW,
          texH,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          pixels
        );
      }

      uvRect = [frame.uvX, frame.uvY, frame.uvW, frame.uvH];
      if (!hasFrame) {
        hasFrame = true;
        readyCbRef.current?.(true);
      }
      scheduleDraw();
    });

    return () => {
      disposed = true;
      readyCbRef.current?.(false);
      unsubFrame();
      ro.disconnect();
      window.removeEventListener('auradesk-glass-wake', onOpticalWake);
      if (rafId) cancelAnimationFrame(rafId);
      gl.deleteTexture(tex);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(prog);
    };
  }, [active, opticalRef]);

  // Wake shader whenever appearance props change
  useEffect(() => {
    if (active) {
      opticalRef.current.dirty = true;
      window.dispatchEvent(new Event('auradesk-glass-wake'));
    }
  }, [active, theme, glassStyle, glassOpacity, refraction, borderRadiusPx, opticalRef]);

  if (!active) return null;
  return <canvas ref={canvasRef} className={className} aria-hidden="true" />;
}
