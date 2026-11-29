import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { SHEETS, type Sheet } from "./content";
import { ART_H, ART_W, drawSheet } from "./sheetArt";
import { clamp01, fontsReady, smooth } from "./env";
import { flight, type Drive } from "./flight";

const W = 4;
const H = 2.5;
const GAP = 9;
const FOV = 34;
const N = SHEETS.length;

const vert = /* glsl */ `
uniform float uCurl;
uniform float uWave;
uniform float uTurn;
uniform float uFlutter;
uniform float uTime;
varying vec2 vUv;
varying vec3 vView;
void main() {
  vUv = uv;
  vec3 p = position;
  // A lifted corner, bottom right: lines that sound off sit on unsettled paper.
  float d = clamp((uv.x + (1.0 - uv.y)) - 1.25, 0.0, 1.0) / 0.75;
  float c = uCurl * d * d;
  p.z += c * 0.85;
  p.x -= c * 0.16;
  p.y += c * 0.16;
  // A slow ripple through worried paper.
  p.z += uWave * sin(uv.x * 8.0 + uTime * 1.5) * 0.03 * (0.3 + uv.y);
  // Scroll speed bows the sheet.
  p.z += uFlutter * sin(uv.x * 3.14159) * sin(uv.y * 3.14159) * 0.26;
  // Being passed: the page lifts from its bottom edge like a turned leaf.
  float b = pow(1.0 - uv.y, 2.0);
  p.z += uTurn * b * 2.2;
  p.y += uTurn * b * 1.1;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vView = mv.xyz;
  gl_Position = projectionMatrix * mv;
}`;

const frag = /* glsl */ `
uniform sampler2D uMask;
uniform sampler2D uInk;
uniform sampler2D uMedia;
uniform vec3 uPaper;
uniform vec3 uInkCol;
uniform vec4 uRect;
uniform vec2 uCover;
uniform float uDark;
uniform float uOpacity;
varying vec2 vUv;
varying vec3 vView;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  vec3 n = normalize(cross(dFdx(vView), dFdy(vView)));
  float lit = 0.86 + 0.14 * clamp(dot(n, normalize(vec3(-0.35, 0.55, 0.75))), 0.0, 1.0);
  float m = texture2D(uMask, vUv).r;
  float ms = texture2D(uMask, vUv + vec2(-0.0022, 0.0036)).r;
  vec2 r = (vUv - uRect.xy) / uRect.zw;
  vec2 muv = (r - 0.5) * uCover + 0.5;
  vec3 media = texture2D(uMedia, muv).rgb;
  // Inside letters the scene is printed darker so the line keeps its contrast.
  media = mix(media, media * 0.8 + uInkCol * 0.05, uDark);
  // A thin printed rim keeps every letter legible whatever the footage does.
  float o = 0.0016;
  float inner = min(min(texture2D(uMask, vUv + vec2(o, 0.0)).r, texture2D(uMask, vUv - vec2(o, 0.0)).r),
                    min(texture2D(uMask, vUv + vec2(0.0, o * 1.6)).r, texture2D(uMask, vUv - vec2(0.0, o * 1.6)).r));
  media = mix(media, uInkCol, uDark * clamp(m - inner, 0.0, 1.0) * 0.85);
  // The cut edge of the paper throws a little shadow onto the scene.
  media *= 1.0 - 0.55 * (1.0 - ms) * m;
  float grain = noise(vUv * vec2(1100.0, 690.0)) * 0.7 + noise(vUv * vec2(160.0, 100.0)) * 0.3;
  vec3 paper = uPaper * (0.968 + 0.032 * grain) * lit;
  vec3 col = mix(paper, media, m);
  vec4 ink = texture2D(uInk, vUv);
  col = mix(col, ink.rgb, ink.a);
  float fog = smoothstep(16.0, 44.0, -vView.z);
  gl_FragColor = vec4(col, uOpacity * (1.0 - fog));
}`;

const shadowFrag = /* glsl */ `
uniform float uOpacity;
varying vec2 vUv;
void main() {
  vec2 q = abs(vUv - 0.5);
  float a = smoothstep(0.5, 0.36, q.x) * smoothstep(0.5, 0.3, q.y);
  gl_FragColor = vec4(0.10, 0.08, 0.06, a * 0.32 * uOpacity);
}`;
const shadowVert = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

function rgb(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return new THREE.Vector3(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

function raw<T extends THREE.Texture>(t: T): T {
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

interface Live {
  sheet: Sheet;
  group: THREE.Group;
  mat: THREE.ShaderMaterial;
  shadow: THREE.ShaderMaterial;
  poster: THREE.Texture;
  video?: HTMLVideoElement;
  vtex?: THREE.VideoTexture;
  lastSeek: number;
  rectAspect: number;
}

function cover(rectAspect: number, mediaAspect: number) {
  return mediaAspect > rectAspect ? new THREE.Vector2(rectAspect / mediaAspect, 1) : new THREE.Vector2(1, mediaAspect / rectAspect);
}

function placeOf(j: number) {
  return {
    x: (j % 2 ? 1 : -1) * 1.0,
    y: ((j % 3) - 1) * 0.3,
    z: -j * GAP,
    ry: (j % 2 ? -1 : 1) * 0.13,
    rz: (((j * 37) % 5) - 2) * 0.01,
  };
}

function Rig({ drive, playing, scrub, active }: { drive: Drive; playing: boolean; scrub: boolean; active: boolean }) {
  const { camera, size, gl } = useThree();
  const [lives, setLives] = useState<Live[] | null>(null);
  const root = useMemo(() => new THREE.Group(), []);
  const state = useRef({ a: 0, flutter: 0, t: 0 });
  const opts = useRef({ playing, scrub, active });
  opts.current = { playing, scrub, active };

  useEffect(() => {
    let dead = false;
    const made: Live[] = [];
    const geo = new THREE.PlaneGeometry(W, H, 64, 40);
    const shadowGeo = new THREE.PlaneGeometry(W * 1.1, H * 1.16);
    const loader = new THREE.TextureLoader();
    const aniso = Math.min(8, gl.capabilities.getMaxAnisotropy());
    fontsReady(SHEETS.map((s) => s.line + s.gloss + s.who).join(" ")).then(() => {
      if (dead) return;
      SHEETS.forEach((s, j) => {
        const art = drawSheet(s, j, N);
        const mask = raw(new THREE.CanvasTexture(art.mask));
        const ink = raw(new THREE.CanvasTexture(art.ink));
        mask.anisotropy = aniso;
        ink.anisotropy = aniso;
        const poster = raw(loader.load(s.clip.poster));
        const [rx, ry, rw, rh] = art.media;
        const rectAspect = (rw / ART_W) * W / ((rh / ART_H) * H);
        const mat = new THREE.ShaderMaterial({
          vertexShader: vert,
          fragmentShader: frag,
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          uniforms: {
            uMask: { value: mask },
            uInk: { value: ink },
            uMedia: { value: poster },
            uPaper: { value: rgb(s.paper) },
            uInkCol: { value: rgb("#1a1714") },
            uRect: { value: new THREE.Vector4(rx / ART_W, 1 - (ry + rh) / ART_H, rw / ART_W, rh / ART_H) },
            uCover: { value: cover(rectAspect, s.clip.w / s.clip.h) },
            uDark: { value: s.window ? 0 : 1 },
            uOpacity: { value: 1 },
            uCurl: { value: s.curl },
            uWave: { value: s.wave },
            uTurn: { value: 0 },
            uFlutter: { value: 0 },
            uTime: { value: 0 },
          },
        });
        const shadow = new THREE.ShaderMaterial({
          vertexShader: shadowVert,
          fragmentShader: shadowFrag,
          transparent: true,
          depthWrite: false,
          uniforms: { uOpacity: { value: 1 } },
        });
        const group = new THREE.Group();
        const pl = placeOf(j);
        group.position.set(pl.x, pl.y, pl.z);
        group.rotation.set(0, pl.ry, pl.rz);
        const sh = new THREE.Mesh(shadowGeo, shadow);
        sh.position.set(0.1, -0.14, -0.18);
        sh.renderOrder = -1;
        group.add(sh, new THREE.Mesh(geo, mat));
        root.add(group);
        made.push({ sheet: s, group, mat, shadow, poster, lastSeek: 0, rectAspect });
      });
      setLives(made);
    });
    return () => {
      dead = true;
      for (const l of made) {
        dropVideo(l);
        (l.mat.uniforms.uMask.value as THREE.Texture).dispose();
        (l.mat.uniforms.uInk.value as THREE.Texture).dispose();
        l.poster.dispose();
        l.mat.dispose();
        l.shadow.dispose();
        root.remove(l.group);
      }
      geo.dispose();
      shadowGeo.dispose();
    };
  }, [gl, root]);

  // Pause everything when the section leaves the screen or video is paused.
  useEffect(() => {
    if (!lives) return;
    if (!active || (!playing && !scrub)) lives.forEach((l) => l.video?.pause());
  }, [lives, active, playing, scrub]);

  useFrame((_, dt) => {
    if (!lives) return;
    const st = state.current;
    const d = Math.min(dt, 0.05);
    st.t += d;
    const target = flight(drive.p, N).at;
    const prev = st.a;
    st.a += (target - st.a) * Math.min(1, d * 7);
    const vel = Math.abs(st.a - prev) / Math.max(d, 1e-3);
    st.flutter += (Math.min(1, vel * 0.5) - st.flutter) * Math.min(1, d * 5);

    // Camera: far enough that a docked sheet fills most of the frame.
    const aspect = size.width / size.height;
    const tan2 = 2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const dist = Math.max(W / (0.8 * tan2 * aspect), H / (0.66 * tan2));
    const dockPos = (k: number) => {
      if (k <= 0) return new THREE.Vector3(-3.0, 2.5, dist + 6);
      const pl = placeOf(k - 1);
      return new THREE.Vector3(pl.x + Math.sin(pl.ry) * dist, pl.y - 0.12, pl.z + Math.cos(pl.ry) * dist);
    };
    const dockLook = (k: number) => {
      if (k <= 0) return new THREE.Vector3(-1.2, -0.7, -GAP);
      const pl = placeOf(k - 1);
      return new THREE.Vector3(pl.x, pl.y - 0.12, pl.z);
    };
    const i0 = Math.max(0, Math.min(N - 1, Math.floor(st.a)));
    const f = clamp01(st.a - i0);
    const pos = dockPos(i0).lerp(dockPos(i0 + 1), f);
    const look = dockLook(i0).lerp(dockLook(i0 + 1), f);
    const arc = Math.sin(f * Math.PI);
    pos.y += arc * 0.35;
    camera.position.copy(pos);
    camera.lookAt(look);
    camera.rotateZ(arc * 0.025 * (i0 % 2 ? 1 : -1));

    const now = performance.now();
    const { playing: on, scrub: scrubbing, active: shown } = opts.current;
    lives.forEach((l, j) => {
      const pl = placeOf(j);
      const dz = pos.z - pl.z;
      const o = smooth(0.6, dist * 0.82, dz);
      const u = l.mat.uniforms;
      u.uOpacity.value = o;
      u.uTurn.value = 1 - smooth(0.4, dist * 0.94, dz);
      u.uFlutter.value = st.flutter;
      u.uTime.value = st.t;
      l.shadow.uniforms.uOpacity.value = o * (1 - u.uTurn.value);
      l.group.visible = o > 0.004;

      // Footage: only the sheets near the camera hold a video.
      const near = Math.abs(st.a - (j + 1));
      if (shown && near < 1.5 && !l.video) makeVideo(l, scrubbing);
      else if ((near > 2.6 || !shown) && l.video) dropVideo(l);
      const v = l.video;
      if (!v || !l.vtex) return;
      if (scrubbing && l.sheet.clip.scrub) {
        // The reader sets the pace: scroll moves the scene's time.
        const local = clamp01((st.a - j) / 1.6);
        const dur = v.duration || 6;
        const t = local * (dur - 0.08);
        if (!v.seeking && Math.abs(v.currentTime - t) > 0.035 && now - l.lastSeek > 45) {
          v.currentTime = t;
          l.lastSeek = now;
        }
      } else if (on && shown && near < 1.1) {
        if (v.paused) v.play().catch(() => undefined);
      } else if (!v.paused) v.pause();
    });
  });

  return <primitive object={root} />;
}

function makeVideo(l: Live, scrub: boolean) {
  const v = document.createElement("video");
  v.muted = true;
  v.playsInline = true;
  v.loop = true;
  v.preload = "auto";
  v.src = scrub && l.sheet.clip.scrub ? l.sheet.clip.scrub : l.sheet.clip.src;
  l.video = v;
  v.addEventListener(
    "loadeddata",
    () => {
      if (l.video !== v) return;
      const t = raw(new THREE.VideoTexture(v));
      t.minFilter = THREE.LinearFilter;
      t.generateMipmaps = false;
      l.vtex = t;
      l.mat.uniforms.uMedia.value = t;
    },
    { once: true },
  );
  v.addEventListener("seeked", () => {
    if (l.vtex) l.vtex.needsUpdate = true;
  });
}

function dropVideo(l: Live) {
  const v = l.video;
  if (!v) return;
  v.pause();
  v.removeAttribute("src");
  v.load();
  l.vtex?.dispose();
  l.video = undefined;
  l.vtex = undefined;
  l.mat.uniforms.uMedia.value = l.poster;
}

export default function SheetsScene(props: { drive: Drive; playing: boolean; scrub: boolean; active: boolean }) {
  return (
    <Canvas
      className="sheets-canvas"
      flat
      linear
      dpr={[1, 1.6]}
      frameloop={props.active ? "always" : "never"}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      camera={{ fov: FOV, near: 0.1, far: 120, position: [0, 0.9, 12] }}
      aria-hidden="true"
    >
      <Rig {...props} />
    </Canvas>
  );
}
