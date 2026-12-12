import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { shouldUseStaticVisuals } from '../lib/webgl';

const ART_BASE = `${import.meta.env.BASE_URL}art/`;

const ART_MAP: Record<string, string> = {
  anime: `${ART_BASE}booster-anime.jpg`,
  manga: `${ART_BASE}booster-manga.jpg`,
  gaming: `${ART_BASE}booster-gaming.jpg`,
  character: `${ART_BASE}booster-multiverse.jpg`,
  multiverse: `${ART_BASE}booster-multiverse.jpg`,
  void: `${ART_BASE}booster-multiverse.jpg`,
  eclipse: `${ART_BASE}booster-multiverse.jpg`,
  neon: `${ART_BASE}booster-gaming.jpg`,
  blades: `${ART_BASE}booster-anime.jpg`,
};

export function boosterImage(art: string): string {
  return ART_MAP[art] ?? ART_MAP.multiverse;
}

function drawPack(art: string, name: string): Promise<HTMLCanvasElement> {
  const width = 600;
  const height = 1000;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => {
      const scale = Math.max(width / image.width, height / image.height);
      ctx.drawImage(image, (width - image.width * scale) / 2, (height - image.height * scale) / 2, image.width * scale, image.height * scale);
      finish();
    };
    image.onerror = () => {
      const gradient = ctx.createLinearGradient(0, 0, width, height);
      gradient.addColorStop(0, '#191108');
      gradient.addColorStop(0.5, '#0a0a12');
      gradient.addColorStop(1, '#120a1c');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, width, height);
      finish();
    };
    image.src = boosterImage(art);

    function finish() {
      const shade = ctx.createLinearGradient(0, 0, 0, height);
      shade.addColorStop(0, 'rgba(4,4,8,.55)');
      shade.addColorStop(0.35, 'rgba(4,4,8,.12)');
      shade.addColorStop(0.72, 'rgba(4,4,8,.55)');
      shade.addColorStop(1, 'rgba(4,4,8,.96)');
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, width, height);

      ctx.strokeStyle = 'rgba(212,175,55,.6)';
      ctx.lineWidth = 3;
      ctx.strokeRect(36, 36, width - 72, height - 72);
      ctx.strokeStyle = 'rgba(212,175,55,.22)';
      ctx.lineWidth = 1;
      ctx.strokeRect(52, 52, width - 104, height - 104);

      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(244,222,160,.85)';
      ctx.font = "600 22px 'Space Grotesk', sans-serif";
      ctx.fillText('C O L L E C T O R', width / 2, 126);
      ctx.fillStyle = 'rgba(255,255,255,.45)';
      ctx.font = "500 14px 'Space Grotesk', sans-serif";
      ctx.fillText('ULTIMATE MULTIVERSE', width / 2, 154);

      ctx.strokeStyle = 'rgba(212,175,55,.4)';
      ctx.beginPath();
      ctx.moveTo(width / 2 - 90, 186);
      ctx.lineTo(width / 2 + 90, 186);
      ctx.stroke();

      ctx.fillStyle = '#f7f1dd';
      ctx.font = "600 66px 'Cormorant Garamond', 'Times New Roman', serif";
      const words = name.toUpperCase().split(' ');
      let line = '';
      let y = height - 260;
      const lines: string[] = [];
      for (const word of words) {
        const test = line ? `${line} ${word}` : word;
        if (ctx.measureText(test).width > width - 180 && line) {
          lines.push(line);
          line = word;
        } else {
          line = test;
        }
      }
      if (line) lines.push(line);
      lines.slice(-2).forEach((l, i) => ctx.fillText(l, width / 2, y + i * 66));

      ctx.fillStyle = 'rgba(212,175,55,.9)';
      ctx.font = "500 16px 'Space Grotesk', sans-serif";
      ctx.fillText('ÉDITION SCELLÉE · 2026', width / 2, height - 150);

      ctx.strokeStyle = 'rgba(255,255,255,.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(width / 2 - 26, height - 116);
      ctx.lineTo(width / 2 + 26, height - 116);
      ctx.moveTo(width / 2, height - 142);
      ctx.lineTo(width / 2, height - 90);
      ctx.stroke();
      resolve(canvas);
    }
  });
}

export function BoosterPack({ art, name, phase, onActivate, disabled, staticArt }: {
  art: string;
  name: string;
  phase: 'idle' | 'tearing' | 'opening';
  onActivate: () => void;
  disabled?: boolean;
  staticArt?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const [failed, setFailed] = useState(shouldUseStaticVisuals);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || failed || staticArt) return;
    let disposed = false;
    let frame = 0;
    let renderer: THREE.WebGLRenderer | null = null;
    const teardown: (() => void)[] = [];

    async function init() {
      try {
        // Wait one frame so the pack has its final size before the GPU buffer exists.
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        if (disposed) return;
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'default' });
        teardown.push(() => {
          renderer?.dispose();
          renderer?.domElement.remove();
        });
        const width = Math.max(1, container!.clientWidth);
        const height = Math.max(1, container!.clientHeight);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
        renderer.setSize(width, height);
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        container!.appendChild(renderer.domElement);
        renderer.domElement.style.touchAction = 'none';
        const onContextLost = (event: Event) => {
          event.preventDefault();
          if (!disposed) setFailed(true);
        };
        renderer.domElement.addEventListener('webglcontextlost', onContextLost);
        teardown.push(() => renderer?.domElement.removeEventListener('webglcontextlost', onContextLost));

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 50);
      camera.position.set(0, 0, 6.2);
      const group = new THREE.Group();
      scene.add(group);

      scene.add(new THREE.AmbientLight(0xffffff, 0.9));
      const key = new THREE.DirectionalLight(0xfff2cf, 2.6);
      key.position.set(3, 4, 5);
      scene.add(key);
      const gold = new THREE.PointLight(0xd4af37, 26, 16);
      gold.position.set(-2.6, 1.2, 2.6);
      scene.add(gold);
      const violet = new THREE.PointLight(0x8b6bff, 30, 16);
      violet.position.set(2.6, -1.6, 2);
      scene.add(violet);

      const canvas = await drawPack(art, name);
      if (disposed) return;
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 8;
      const face = new THREE.MeshStandardMaterial({ map: texture, metalness: 0.45, roughness: 0.34, emissive: new THREE.Color(0x1a1206), emissiveIntensity: 0.35 });
      const edge = new THREE.MeshStandardMaterial({ color: 0x181410, metalness: 0.9, roughness: 0.28 });
      const geometry = new THREE.BoxGeometry(1.62, 2.82, 0.16);
      const pack = new THREE.Mesh(geometry, [edge, edge, edge, edge, face, face]);
      group.add(pack);

      const glow = new THREE.Mesh(
        new THREE.PlaneGeometry(4.6, 5.8),
        new THREE.MeshBasicMaterial({ color: 0x8b6bff, transparent: true, opacity: 0.06, blending: THREE.AdditiveBlending, depthWrite: false }),
      );
      glow.position.z = -0.6;
      scene.add(glow);

      const floor = new THREE.Mesh(
        new THREE.RingGeometry(1.9, 2.4, 72),
        new THREE.MeshBasicMaterial({ color: 0xd4af37, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false }),
      );
      floor.rotation.x = -Math.PI / 2;
      floor.position.y = -1.9;
      scene.add(floor);

      let dragging = false;
      let lastX = 0;
      let lastY = 0;
      let targetY = 0;
      let targetX = 0;
      const onDown = (event: PointerEvent) => {
        dragging = true;
        lastX = event.clientX;
        lastY = event.clientY;
      };
      const onMove = (event: PointerEvent) => {
        if (!dragging) return;
        targetY += (event.clientX - lastX) * 0.012;
        targetX += (event.clientY - lastY) * 0.008;
        targetX = Math.max(-0.5, Math.min(0.5, targetX));
        lastX = event.clientX;
        lastY = event.clientY;
      };
      const onUp = () => { dragging = false; };
      const onClick = () => { if (phaseRef.current === 'idle' && !disabled) onActivate(); };
      renderer.domElement.addEventListener('pointerdown', onDown);
      renderer.domElement.addEventListener('pointermove', onMove);
      renderer.domElement.addEventListener('pointerup', onUp);
      renderer.domElement.addEventListener('pointercancel', onUp);
      renderer.domElement.addEventListener('click', onClick);
      teardown.push(() => {
        renderer?.domElement.removeEventListener('pointerdown', onDown);
        renderer?.domElement.removeEventListener('pointermove', onMove);
        renderer?.domElement.removeEventListener('pointerup', onUp);
        renderer?.domElement.removeEventListener('pointercancel', onUp);
        renderer?.domElement.removeEventListener('click', onClick);
      });

      const clock = new THREE.Clock();
      let lastFrame = 0;
      const animate = (now: number) => {
        if (disposed) return;
        frame = requestAnimationFrame(animate);
        if (now - lastFrame < 33) return;
        lastFrame = now;
        const elapsed = clock.getElapsedTime();
        if (!dragging) targetY += 0.0038;
        group.rotation.y += (targetY - group.rotation.y) * 0.07;
        group.rotation.x += (targetX - group.rotation.x) * 0.07;
        group.position.y = Math.sin(elapsed * 1.25) * 0.06;
        const tearing = phaseRef.current !== 'idle';
        const targetScale = tearing ? 1.12 : 1;
        group.scale.lerp(new THREE.Vector3(targetScale, targetScale, targetScale), 0.08);
        if (tearing) {
          group.rotation.z += Math.sin(elapsed * 42) * 0.012;
          face.emissiveIntensity = 0.35 + Math.abs(Math.sin(elapsed * 14)) * 1.6;
          group.position.x = Math.sin(elapsed * 38) * 0.02;
        }
        glow.rotation.z = elapsed * 0.08;
        glow.material.opacity = 0.05 + Math.sin(elapsed * 1.2) * 0.02;
        renderer!.render(scene, camera);
      };
      frame = requestAnimationFrame(animate);

      const resize = () => {
        if (!container || !renderer) return;
        const w = container.clientWidth;
        const h = container.clientHeight;
        if (w < 2 || h < 2) return;
        renderer.setSize(w, h);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      };
      const observer = new ResizeObserver(resize);
      observer.observe(container!);
      teardown.push(() => observer.disconnect());
      teardown.push(() => {
        cancelAnimationFrame(frame);
        geometry.dispose();
        face.map?.dispose();
        face.dispose();
        edge.dispose();
        glow.geometry.dispose();
        (glow.material as THREE.Material).dispose();
        floor.geometry.dispose();
        (floor.material as THREE.Material).dispose();
        texture.dispose();
      });
    } catch {
      if (!disposed) setFailed(true);
    }
    }

    void init();
    return () => {
      disposed = true;
      teardown.forEach((fn) => fn());
    };
    // art and name identify the pack; handlers are read through refs
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [art, name, failed, staticArt]);

  if (failed || staticArt) {
    return (
      <div className="pack-wrap" onClick={() => !disabled && phase === 'idle' && onActivate()}>
        <img src={boosterImage(art)} alt={name} style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 16 }} />
      </div>
    );
  }

  return <div className="pack-wrap"><div ref={containerRef} className="pack-canvas" /></div>;
}
