import {
  BackSide,
  Color,
  MeshBasicMaterial,
  MeshStandardMaterial,
  ShaderMaterial,
  type IUniform,
  type Material,
} from 'three';
import { RENDER_CONFIG } from '../config/render';
import { tokens } from '../design/tokens';
import type { QualityTier } from '../config/quality';

export interface ShaderEntry {
  readonly id: string;
  readonly labelKey: string;
  readonly tierFloor: QualityTier;
  readonly vertexShader: string;
  readonly fragmentShader: string;
  readonly createUniforms: () => Record<string, IUniform>;
  readonly createFallback: () => Material;
}

export interface ShaderMaterialCreateOptions {
  readonly faultInject?: boolean;
}

const BROKEN_VERTEX = 'void main() { #error deliberate fault-injection shader failure }\n';

interface FragmentEntryLike {
  readonly vertexShader: string;
  readonly fragmentShader: string;
}

/**
 * Registry for custom shaders (deep/01 §6). Compile failures are detected via
 * WebGLRenderer.debug.onShaderError and swapped for each entry's fallback
 * material so the scene never renders black.
 */
export class ShaderRegistry {
  private readonly entries = new Map<string, ShaderEntry>();
  private readonly failed = new Set<string>();

  register(entry: ShaderEntry): void {
    this.entries.set(entry.id, entry);
  }

  entry(id: string): ShaderEntry | undefined {
    return this.entries.get(id);
  }

  failedIds(): readonly string[] {
    return [...this.failed];
  }

  createMaterial(id: string, options?: ShaderMaterialCreateOptions): ShaderMaterial {
    const entry = this.entries.get(id);
    if (!entry) {
      throw new Error(`Unknown shader id: ${id}`);
    }
    const injectFault =
      options?.faultInject === true && (id === 'grid-floor' || id === 'floor-lite');
    const material = new ShaderMaterial({
      name: `physia-shader-${id}`,
      vertexShader: injectFault ? BROKEN_VERTEX : entry.vertexShader,
      fragmentShader: entry.fragmentShader,
      uniforms: entry.createUniforms(),
      transparent: id === 'grid-floor',
      depthWrite: id !== 'grid-floor' && id !== 'composite',
      depthTest: id !== 'composite',
    });
    material.userData.physiaShaderId = id;
    return material;
  }

  /** Identify a failed shader from its compiled source and return its entry. */
  matchFailedSource(
    vertexSource: string | null,
    fragmentSource: string | null,
  ): ShaderEntry | null {
    const fragmentMarker = (entry: FragmentEntryLike) =>
      entry.fragmentShader.trim().split('\n')[0] ?? '';
    const vertexMarker = (entry: FragmentEntryLike) =>
      entry.vertexShader.trim().split('\n')[0] ?? '';
    for (const entry of this.entries.values()) {
      const fragmentMatch =
        fragmentSource !== null &&
        fragmentMarker(entry) !== '' &&
        fragmentSource.includes(fragmentMarker(entry));
      const vertexMatch =
        vertexSource !== null &&
        (vertexSource.includes('#error deliberate fault-injection') ||
          (vertexMarker(entry) !== '' && vertexSource.includes(vertexMarker(entry))));
      if (fragmentMatch && vertexMatch) {
        return entry;
      }
    }
    return null;
  }

  markFailed(id: string): void {
    this.failed.add(id);
  }

  fallbackFor(id: string): Material | null {
    const entry = this.entries.get(id);
    if (!entry) {
      return null;
    }
    const material = entry.createFallback();
    material.userData.physiaFallbackFor = id;
    return material;
  }
}

export function createDefaultShaderRegistry(): ShaderRegistry {
  const registry = new ShaderRegistry();

  registry.register({
    id: 'grid-floor',
    labelKey: 'render.shader.gridFloor',
    tierFloor: 'potato',
    createUniforms: () => ({
      uLineColor: { value: new Color() },
      uMajorAlpha: { value: RENDER_CONFIG.floor.majorAlpha },
      uMinorAlpha: { value: RENDER_CONFIG.floor.minorAlpha },
      uFadeStart: { value: RENDER_CONFIG.floor.fadeStartM },
      uFadeEnd: { value: RENDER_CONFIG.floor.fadeEndM },
      uAccent: { value: new Color() },
      uAccentStrength: { value: RENDER_CONFIG.floor.accentStrength },
    }),
    vertexShader: `
      varying vec3 vWorld;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      uniform vec3 uLineColor;
      uniform float uMajorAlpha;
      uniform float uMinorAlpha;
      uniform float uFadeStart;
      uniform float uFadeEnd;
      uniform vec3 uAccent;
      uniform float uAccentStrength;
      varying vec3 vWorld;
      float gridLine(vec2 p, float spacing) {
        vec2 c = p / spacing;
        vec2 g = abs(fract(c - 0.5) - 0.5) / fwidth(c);
        return 1.0 - smoothstep(0.0, 1.0, min(g.x, g.y));
      }
      void main() {
        vec2 p = vWorld.xz;
        float dist = length(p);
        float fade = 1.0 - smoothstep(uFadeStart, uFadeEnd, dist);
        float major = gridLine(p, 1.0);
        float minor = gridLine(p, 0.1);
        float alpha = (major * uMajorAlpha + minor * uMinorAlpha * (1.0 - major)) * fade;
        float center = 1.0 - smoothstep(0.0, uFadeEnd * 0.75, dist);
        vec3 color = mix(uLineColor, uAccent, center * uAccentStrength);
        gl_FragColor = vec4(color, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    createFallback: () => {
      return new MeshStandardMaterial({
        color: new Color().setStyle(tokens.color.themes.light.border),
        roughness: RENDER_CONFIG.floor.roughness.low,
        metalness: 0,
        transparent: true,
        opacity: RENDER_CONFIG.floor.fallbackOpacity,
        depthWrite: false,
      });
    },
  });

  registry.register({
    id: 'backdrop',
    labelKey: 'render.shader.backdrop',
    tierFloor: 'potato',
    createUniforms: () => ({
      uTop: { value: new Color() },
      uBottom: { value: new Color() },
      uHorizon: { value: new Color() },
      uAccent: { value: new Color() },
    }),
    vertexShader: `
      varying vec3 vWorld;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      uniform vec3 uTop;
      uniform vec3 uBottom;
      uniform vec3 uHorizon;
      uniform vec3 uAccent;
      varying vec3 vWorld;
      void main() {
        vec3 dir = normalize(vWorld);
        float h = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 color = mix(uBottom, uTop, smoothstep(0.42, 0.92, h));
        float band = 1.0 - abs(h - 0.52) * 2.6;
        color = mix(color, uHorizon, smoothstep(0.0, 0.55, h) * (1.0 - smoothstep(0.55, 0.85, h)));
        color += uAccent * max(0.0, band) * 0.16;
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    createFallback: () => {
      return new MeshBasicMaterial({
        color: new Color().setStyle(tokens.color.themes.dark.surface),
        side: BackSide,
        depthWrite: false,
      });
    },
  });

  registry.register({
    id: 'floor-lite',
    labelKey: 'render.shader.gridFloor',
    tierFloor: 'potato',
    createUniforms: () => ({
      uBaseColor: { value: new Color() },
      uAccent: { value: new Color() },
      uLineColor: { value: new Color() },
      uMajorAlpha: { value: RENDER_CONFIG.floor.majorAlpha },
      uMinorAlpha: { value: RENDER_CONFIG.floor.minorAlpha },
      uFadeStart: { value: RENDER_CONFIG.floor.fadeStartM },
      uFadeEnd: { value: RENDER_CONFIG.floor.fadeEndM },
    }),
    vertexShader: `
      varying vec3 vWorld;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      uniform vec3 uBaseColor;
      uniform vec3 uAccent;
      uniform vec3 uLineColor;
      uniform float uMajorAlpha;
      uniform float uMinorAlpha;
      uniform float uFadeStart;
      uniform float uFadeEnd;
      varying vec3 vWorld;
      float gridLine(vec2 p, float spacing) {
        vec2 c = p / spacing;
        vec2 g = abs(fract(c - 0.5) - 0.5) / fwidth(c);
        return 1.0 - smoothstep(0.0, 1.0, min(g.x, g.y));
      }
      void main() {
        vec2 p = vWorld.xz;
        float dist = length(p);
        float fade = 1.0 - smoothstep(uFadeStart, uFadeEnd, dist);
        float center = 1.0 - smoothstep(0.0, uFadeEnd * 0.75, dist);
        vec3 base = mix(uBaseColor, uAccent, center * 0.16);
        float major = gridLine(p, 1.0);
        float minor = gridLine(p, 0.1);
        float alpha = (major * uMajorAlpha + minor * uMinorAlpha * (1.0 - major)) * fade;
        vec3 color = mix(base, uLineColor, alpha);
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    createFallback: () => {
      return new MeshBasicMaterial({
        color: new Color().setStyle(tokens.color.themes.light.border),
      });
    },
  });

  registry.register({
    id: 'composite',
    labelKey: 'render.shader.composite',
    tierFloor: 'low',
    createUniforms: () => ({
      tDiffuse: { value: null },
      uVignette: { value: RENDER_CONFIG.post.vignette },
      uGrain: { value: RENDER_CONFIG.post.grain },
      uSeed: { value: 0 },
    }),
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      uniform float uVignette;
      uniform float uGrain;
      uniform float uSeed;
      varying vec2 vUv;
      void main() {
        vec4 color = texture2D(tDiffuse, vUv);
        float dist = length(vUv - vec2(0.5));
        float vig = 1.0 - uVignette * smoothstep(0.35, 0.95, dist);
        color.rgb *= vig;
        float hash = fract(sin(dot(vUv * vec2(12.9898, 78.233) + uSeed, vec2(1.0)) ) * 43758.5453);
        color.rgb += (hash - 0.5) * uGrain;
        gl_FragColor = color;
      }
    `,
    createFallback: () => {
      return new MeshBasicMaterial({ color: new Color().setStyle(tokens.color.themes.dark.bg) });
    },
  });

  registry.register({
    id: 'volumetrics',
    labelKey: 'render.shader.volumetrics',
    tierFloor: 'high',
    createUniforms: () => ({
      tDiffuse: { value: null },
      uStrength: { value: 0.22 },
      uLight: { value: [0.68, 0.78] },
    }),
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      uniform float uStrength;
      uniform vec2 uLight;
      varying vec2 vUv;
      void main() {
        vec4 base = texture2D(tDiffuse, vUv);
        vec2 dir = (uLight - vUv);
        float dist = length(dir);
        vec2 stepV = dir * (0.06 / max(dist, 0.001));
        vec3 shafts = vec3(0.0);
        float weight = 1.0;
        vec2 sampleUv = vUv;
        float jitter = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
        sampleUv += stepV * (0.18 * jitter);
        for (int i = 0; i < 24; i++) {
          sampleUv += stepV * 0.2;
          vec3 s = texture2D(tDiffuse, clamp(sampleUv, 0.0, 1.0)).rgb;
          float luma = dot(s, vec3(0.2126, 0.7152, 0.0722));
          shafts += s * smoothstep(0.75, 1.6, luma) * weight;
          weight *= 0.9;
        }
        gl_FragColor = vec4(base.rgb + shafts * (uStrength * 0.075), base.a);
      }
    `,
    createFallback: () => new MeshBasicMaterial({ transparent: true, opacity: 0 }),
  });

  registry.register({
    id: 'caustics',
    labelKey: 'render.shader.caustics',
    tierFloor: 'medium',
    createUniforms: () => ({
      uColor: { value: new Color() },
      uTime: { value: 0 },
      uOpacity: { value: 0.35 },
    }),
    vertexShader: `
      varying vec3 vWorld;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uTime;
      uniform float uOpacity;
      varying vec3 vWorld;
      void main() {
        vec2 p = vWorld.xz * 0.35;
        float t = uTime * 0.6;
        float a = sin(p.x * 2.3 + sin(p.y * 1.7 + t) * 1.4 + t);
        float b = sin(p.y * 2.9 + cos(p.x * 2.1 - t * 0.8) * 1.2);
        float c = sin((p.x + p.y) * 1.9 + t * 0.5);
        float caustic = pow(max(0.0, (a + b + c) / 3.0), 3.0) * 3.2;
        float fade = 1.0 - smoothstep(4.0, 16.0, length(vWorld.xz));
        gl_FragColor = vec4(uColor * caustic, caustic * fade * uOpacity);
      }
    `,
    createFallback: () => new MeshBasicMaterial({ transparent: true, opacity: 0 }),
  });

  return registry;
}
