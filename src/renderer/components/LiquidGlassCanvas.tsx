import { useEffect, useRef } from 'react';
import type { DockGlassFrame, DockGlassStyle, ThemeMode } from '@shared/types';

export interface LiquidGlassOpticalState {
  rippleX: number; // 0..1 click origin X
  rippleY?: number; // 0..1 click origin Y (default 0.54)
  rippleStartMs: number; // performance.now() timestamp of last click ripple
  dirty: boolean;
}

interface LiquidGlassCanvasProps {
  source?: 'dock' | 'widgets';
  active: boolean;
  theme: ThemeMode;
  glassStyle: DockGlassStyle;
  glassOpacity: number; // 0.25..0.92
  refraction: number; // 0..1
  borderRadiusPx: number;
  opticalRef?: React.MutableRefObject<LiquidGlassOpticalState>;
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
uniform float uRadius;      // rounded rect corner radius (DIP)
uniform vec4 uUvRect;       // (uvX, uvY, uvW, uvH) live screen-space mapping into capture texture
uniform float uDark;        // 0.0 = light crystal, 1.0 = dark smoked crystal
uniform float uFrosted;     // 0.0 = ultra-clear water-drop crystal, 1.0 = frosted blur glass
uniform float uGlassAlpha;  // user opacity slider 0.25..0.92
uniform float uRefraction;  // user refraction slider 0.0..1.0
uniform vec2 uRipplePos;    // 0..1 click ripple origin
uniform float uRippleAge;   // 0..1 ripple progress (1.0 = inactive)

float sdRoundedBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

// 9-tap ultra-clean optical sampling for Crystal Drop mode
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
  // Top-down logical pixel coordinates (y=0 at top edge of glass surface)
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
  float minDim = min(uRes.x, uRes.y);

  // Curved optical bevel zone (consistent across wide Dock pills & vertical Widget cards)
  float bevelW = mix(clamp(minDim * 0.29, 14.0, 23.0), clamp(minDim * 0.20, 10.0, 16.0), isFrosted);
  float tBevel = clamp(1.0 - dIn / bevelW, 0.0, 1.0);
  float rimCurve = pow(tBevel, 2.0);
  float rimTight = pow(tBevel, 3.1);

  // Subtle click physical refraction shockwave (calm & steady under pointer hover)
  vec2 rippleNormal = vec2(0.0);
  float rippleHighlight = 0.0;
  if (uRippleAge < 0.995) {
    vec2 ripCenter = uRipplePos * uRes;
    vec2 dRip = (fragPx - ripCenter) * vec2(1.0, 1.45);
    float distR = length(dRip);
    float waveFront = uRippleAge * 280.0;
    float band = exp(-abs(distR - waveFront) * 0.042);
    float env = (1.0 - uRippleAge) * (1.0 - uRippleAge);
    float wave = sin((distR - waveFront) * 0.22) * band * env;
    vec2 ripDir = distR > 0.5 ? dRip / distR : vec2(0.0);
    float ripAmp = mix(1.2, 0.4, isFrosted);
    rippleNormal = ripDir * wave * ripAmp * (0.45 + 0.55 * uRefraction);
    rippleHighlight = max(0.0, wave) * mix(0.28, 0.14, isFrosted);
  }

  // Calm, steady 3D surface normal (ZERO pointer-hover brightness flashing!)
  float slopeScale = mix(1.28, 0.40, isFrosted);
  vec2 slope2D = grad * rimCurve * (slopeScale * uRefraction) + rippleNormal;
  vec3 N = normalize(vec3(slope2D, sqrt(max(0.08, 1.0 - min(0.92, dot(slope2D, slope2D))))));

  vec2 baseUv = uUvRect.xy + (fragPx / uRes) * uUvRect.zw;

  // Snell edge lensing + click wave displacement
  float edgeBendPx = mix(18.5, 4.0, isFrosted) * uRefraction;
  vec2 refrPx = -grad * rimCurve * edgeBendPx + rippleNormal * mix(15.0, 4.5, isFrosted);
  vec2 refrUv = (refrPx / uRes) * uUvRect.zw;

  // Sample background: Ultra-Clear Crystal Drop vs Creamy Frosted Blur Glass
  vec3 refracted;
  if (isFrosted < 0.5) {
    float crystalBlur = mix(1.1, 2.2, opacityNorm) * (1.0 - rimCurve * 0.65);
    vec2 blurUv = (vec2(crystalBlur) / uRes) * uUvRect.zw;
    vec2 dispUv = (-grad * rimCurve * (3.6 * uRefraction) + rippleNormal * 2.2) / uRes * uUvRect.zw;
    vec3 colR = sampleCrystal(baseUv + refrUv + dispUv, blurUv);
    vec3 colG = sampleCrystal(baseUv + refrUv, blurUv);
    vec3 colB = sampleCrystal(baseUv + refrUv - dispUv, blurUv);
    refracted = adjustSaturation(vec3(colR.r, colG.g, colB.b), 1.18);
  } else {
    float frostBlur = mix(9.5, 16.5, opacityNorm);
    vec2 blurUv = (vec2(frostBlur) / uRes) * uUvRect.zw;
    vec2 dispUv = (-grad * rimCurve * (0.72 * uRefraction)) / uRes * uUvRect.zw;
    vec3 colR = sampleFrosted(baseUv + refrUv + dispUv, blurUv);
    vec3 colG = sampleFrosted(baseUv + refrUv, blurUv);
    vec3 colB = sampleFrosted(baseUv + refrUv - dispUv, blurUv);
    refracted = adjustSaturation(vec3(colR.r, colG.g, colB.b), 1.12);
  }

  // Constant, calm, non-milky glass shading (ZERO real-time luminance detection / ZERO milky whiteout!)
  vec3 glassCol;
  if (isFrosted < 0.5) {
    if (uDark < 0.5) {
      vec3 waterTint = vec3(0.92, 0.96, 1.0);
      float tintAmt = mix(0.025, 0.085, opacityNorm);
      glassCol = mix(refracted * 0.985, waterTint, tintAmt);
    } else {
      vec3 obsidianTint = vec3(0.05, 0.07, 0.12);
      float tintAmt = mix(0.16, 0.34, opacityNorm);
      glassCol = mix(refracted * 0.94, obsidianTint, tintAmt);
    }
  } else {
    if (uDark < 0.5) {
      vec3 frostLight = vec3(0.90, 0.935, 0.98);
      float tintAmt = mix(0.14, 0.28, opacityNorm);
      glassCol = mix(refracted * 0.97, frostLight, tintAmt);
    } else {
      vec3 frostDark = vec3(0.07, 0.09, 0.14);
      float tintAmt = mix(0.30, 0.54, opacityNorm);
      glassCol = mix(refracted * 0.90, frostDark, tintAmt);
    }
  }

  // Calm architectural Fresnel & top/bottom meniscus catchlights (100% steady when moving pointer!)
  float fresnel = pow(1.0 - max(N.z, 0.0), mix(3.1, 2.4, isFrosted));
  float topArc = smoothstep(0.46, 0.0, fragPx.y / max(uRes.y, 1.0));
  float botArc = smoothstep(0.64, 1.0, fragPx.y / max(uRes.y, 1.0));

  float topMeniscus = rimTight * topArc * (
    isFrosted < 0.5
      ? (uDark < 0.5 ? 0.30 : 0.19)
      : (uDark < 0.5 ? 0.16 : 0.11)
  );
  float botCaustic = rimTight * botArc * (
    isFrosted < 0.5
      ? 0.11 * (uDark < 0.5 ? 0.92 : 0.65)
      : 0.05
  );

  vec3 specTint = mix(vec3(1.0), vec3(0.80, 0.93, 1.0), 0.26 * uRefraction);
  glassCol += specTint * (topMeniscus + botCaustic + rippleHighlight);
  glassCol += mix(vec3(0.86, 0.95, 1.0), vec3(1.0), 0.55) * fresnel * (
    isFrosted < 0.5 ? (uDark < 0.5 ? 0.20 : 0.16) : (uDark < 0.5 ? 0.11 : 0.09)
  );

  // Crisp constant outer glass rim + subtle inner refractive crease
  float outerRim = smoothstep(1.85, 0.45, dIn) * edgeMask;
  float innerGroove = smoothstep(3.5, 2.0, dIn) * smoothstep(0.9, 1.85, dIn);

  float rimTopBias = mix(0.62, 1.10, topArc);
  vec3 rimColor = vec3(0.95, 0.98, 1.0);
  float rimBase = isFrosted < 0.5
    ? (uDark < 0.5 ? 0.62 : 0.40)
    : (uDark < 0.5 ? 0.40 : 0.25);
  glassCol = mix(glassCol, rimColor, clamp(outerRim * rimBase * rimTopBias, 0.0, 0.84));

  float creaseAmt = (uDark < 0.5 ? 0.085 : 0.15) * innerGroove;
  glassCol *= (1.0 - creaseAmt);

  // Micro-dither to prevent 8-bit gradient banding without visible grain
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
  source = 'dock',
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

  const wakeEventName = source === 'widgets' ? 'auradesk-widgets-glass-wake' : 'auradesk-glass-wake';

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
      preserveDrawingBuffer: true,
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
      uRipplePos: gl.getUniformLocation(prog, 'uRipplePos'),
      uRippleAge: gl.getUniformLocation(prog, 'uRippleAge'),
    };

    let hasFrame = false;
    let texW = 0;
    let texH = 0;
    let capRect = { x: 0, y: 0, w: 1, h: 1 };
    let rafId = 0;
    let disposed = false;

    const renderNow = (): boolean => {
      if (disposed || !hasFrame) return false;

      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(1, rect.width);
      const cssH = Math.max(1, rect.height);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const pw = Math.max(1, Math.round(cssW * dpr));
      const ph = Math.max(1, Math.round(cssH * dpr));
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);

      // Compute exact live screen-space UV rect synchronously every frame -> ZERO hover resize jump or lag!
      const sx = window.screenX + rect.left;
      const sy = window.screenY + rect.top;
      const uvX = Math.max(-0.25, Math.min(0.95, (sx - capRect.x) / Math.max(1, capRect.w)));
      const uvY = Math.max(-0.25, Math.min(0.95, (sy - capRect.y) / Math.max(1, capRect.h)));
      const uvW = Math.max(0.04, Math.min(1.25, cssW / Math.max(1, capRect.w)));
      const uvH = Math.max(0.04, Math.min(1.25, cssH / Math.max(1, capRect.h)));

      const opt = opticalRef?.current;
      const cfg = propsRef.current;
      const now = performance.now();

      let keepRunning = false;
      let rippleAge = 1.0;
      let rippleX = 0.5;
      let rippleY = 0.54;
      if (opt && opt.rippleStartMs > 0) {
        rippleX = opt.rippleX;
        rippleY = opt.rippleY ?? 0.54;
        const elapsed = (now - opt.rippleStartMs) / 580;
        if (elapsed >= 0 && elapsed < 1.0) {
          rippleAge = elapsed;
          keepRunning = true;
        } else {
          opt.rippleStartMs = 0;
        }
      }

      if (opt && opt.dirty) {
        opt.dirty = false;
      }

      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);

      gl.uniform1i(loc.uBgTex, 0);
      gl.uniform2f(loc.uRes, cssW, cssH);
      gl.uniform1f(loc.uRadius, cfg.borderRadiusPx);
      gl.uniform4f(loc.uUvRect, uvX, uvY, uvW, uvH);
      gl.uniform1f(loc.uDark, cfg.theme === 'dark' ? 1.0 : 0.0);
      gl.uniform1f(loc.uFrosted, cfg.glassStyle === 'frosted-blur' ? 1.0 : 0.0);
      gl.uniform1f(loc.uGlassAlpha, cfg.glassOpacity);
      gl.uniform1f(loc.uRefraction, cfg.refraction);
      gl.uniform2f(loc.uRipplePos, rippleX, rippleY);
      gl.uniform1f(loc.uRippleAge, rippleAge);

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      return keepRunning;
    };

    const drawRaf = () => {
      rafId = 0;
      if (renderNow() && !disposed) {
        rafId = requestAnimationFrame(drawRaf);
      }
    };

    const scheduleDraw = () => {
      if (!disposed && hasFrame && !rafId) {
        rafId = requestAnimationFrame(drawRaf);
      }
    };

    // Synchronous repaint inside ResizeObserver guarantees Chromium NEVER composites an empty cleared WebGL backbuffer!
    const onResize = () => {
      if (disposed) return;
      if (hasFrame) {
        if (renderNow() && !rafId) {
          rafId = requestAnimationFrame(drawRaf);
        }
      }
    };

    const ro = new ResizeObserver(onResize);
    ro.observe(canvas);

    const onOpticalWake = () => {
      if (disposed || !hasFrame) return;
      // Draw immediately if invoked from hover wave rAF so canvas tracks DOM width on the exact same vsync
      if (renderNow() && !rafId) {
        rafId = requestAnimationFrame(drawRaf);
      }
    };
    window.addEventListener(wakeEventName, onOpticalWake);

    const subscribe =
      source === 'widgets' ? api.widgets.onGlassFrame : api.dock.onGlassFrame;

    const unsubFrame = subscribe((frame: DockGlassFrame) => {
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

      capRect = {
        x: frame.capX,
        y: frame.capY,
        w: Math.max(1, frame.capW),
        h: Math.max(1, frame.capH),
      };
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
      window.removeEventListener(wakeEventName, onOpticalWake);
      if (rafId) cancelAnimationFrame(rafId);
      gl.deleteTexture(tex);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(prog);
    };
  }, [active, source, opticalRef, wakeEventName]);

  // Wake shader immediately whenever appearance props change
  useEffect(() => {
    if (active) {
      if (opticalRef?.current) opticalRef.current.dirty = true;
      window.dispatchEvent(new Event(wakeEventName));
    }
  }, [active, theme, glassStyle, glassOpacity, refraction, borderRadiusPx, opticalRef, wakeEventName]);

  if (!active) return null;
  return <canvas ref={canvasRef} className={className} aria-hidden="true" />;
}
