import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

/** Shared, mutable inputs read every frame (no React re-renders). */
export interface Drive {
  /** 0..1 scroll progress through the hero. */
  progress: number;
  /** 0..1 how much someone is speaking right now (from the caption cues). */
  voice: number;
}

const LEN = 16;
const SEG_X = 280;
const SEG_Y = 6;

/** Soft studio reflections built in code: nothing is downloaded. */
function Studio() {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const env = pmrem.fromScene(room, 0.04).texture;
    scene.environment = env;
    return () => {
      scene.environment = null;
      env.dispose();
      pmrem.dispose();
      room.dispose();
    };
  }, [gl, scene]);
  return null;
}

function Ribbon({ drive }: { drive: Drive }) {
  const mesh = useRef<THREE.Mesh>(null);
  const mat = useRef<THREE.MeshPhysicalMaterial>(null);
  const geo = useMemo(() => new THREE.PlaneGeometry(LEN, 0.46, SEG_X, SEG_Y), []);
  const base = useMemo(() => Float32Array.from(geo.attributes.position.array), [geo]);
  const voice = useRef(0);
  useEffect(() => () => geo.dispose(), [geo]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const p = THREE.MathUtils.clamp(drive.progress, 0, 1);
    const opacity = 1 - THREE.MathUtils.smoothstep(p, 0.45, 0.75);
    if (mesh.current) mesh.current.visible = opacity > 0.001;
    if (opacity <= 0.001) return; // scrolled past: nothing to draw, skip the vertex work
    voice.current += (drive.voice - voice.current) * 0.08;
    const calm = THREE.MathUtils.smoothstep(p, 0.15, 0.6);
    const amp = (1 - calm) * (0.18 + 0.95 * voice.current);
    const pos = geo.attributes.position.array as Float32Array;
    for (let i = 0; i < pos.length; i += 3) {
      const x = base[i];
      const y0 = base[i + 1] * (1 - calm * 0.85);
      const env = Math.exp(-((x / (LEN * 0.32)) ** 2));
      const wave = Math.sin(1.5 * x - 2.6 * t) + 0.5 * Math.sin(3.9 * x + 1.4 * t) + 0.22 * Math.sin(6.3 * x - 3.3 * t);
      const twist = (1 - calm) * 0.85 * Math.sin(0.4 * x + 0.55 * t);
      pos[i + 1] = amp * env * wave * 0.6 + y0 * Math.cos(twist);
      pos[i + 2] = y0 * Math.sin(twist) + amp * env * 0.35 * Math.cos(0.9 * x - t);
    }
    geo.attributes.position.needsUpdate = true;
    geo.computeVertexNormals();
    if (mat.current) mat.current.opacity = opacity;
    if (mesh.current) mesh.current.position.y = THREE.MathUtils.lerp(-1.2, -0.4, calm);
  });

  return (
    <mesh ref={mesh} geometry={geo}>
      <meshPhysicalMaterial
        ref={mat}
        transparent
        color="#ffffff"
        roughness={0.28}
        metalness={0}
        sheen={1}
        sheenColor="#cfeee5"
        sheenRoughness={0.4}
        clearcoat={0.8}
        clearcoatRoughness={0.2}
        envMapIntensity={1.1}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}

export default function RibbonScene({ drive }: { drive: Drive }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div className="ribbon" ref={wrap} aria-hidden="true">
      <Canvas
        dpr={[1, 1.5]}
        frameloop={visible ? "always" : "never"}
        camera={{ position: [0, 0, 8.5], fov: 34 }}
        gl={{ antialias: true, powerPreference: "low-power", alpha: true }}
      >
        <ambientLight intensity={0.5} />
        <directionalLight position={[3, 5, 4]} intensity={0.9} />
        <Studio />
        <Ribbon drive={drive} />
      </Canvas>
    </div>
  );
}
