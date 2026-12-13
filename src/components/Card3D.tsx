import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { shouldUseStaticVisuals } from '../lib/webgl';
import type { Card } from '@shared/types';
import { RARITY, VARIANT } from '@shared/config';
import { cardArtDataUri, cardArtSvg } from '../lib/art';
import { externalImageSrc } from '../lib/images';
import { ArtImage } from './ArtImage';

function drawCardTexture(card: Card): Promise<HTMLCanvasElement> {
  const width = 768;
  const height = 1075;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#06060a';
  ctx.fillRect(0, 0, width, height);

  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => {
      const scale = Math.max(width / image.width, height / image.height);
      ctx.drawImage(image, (width - image.width * scale) / 2, (height - image.height * scale) / 2, image.width * scale, image.height * scale);
      finish();
    };
    let triedFallback = false;
    image.onerror = () => {
      if (!triedFallback) {
        triedFallback = true;
        image.removeAttribute('crossorigin');
        image.src = cardArtDataUri(card, true);
        return;
      }
      finish();
    };
    const remote = externalImageSrc(card.imageUrl);
    if (remote) image.crossOrigin = 'anonymous';
    image.src = remote ?? cardArtDataUri(card, true);

    function finish() {
      const rarity = RARITY[card.rarity];
      const bottom = ctx.createLinearGradient(0, height * 0.62, 0, height);
      bottom.addColorStop(0, 'rgba(4,4,8,0)');
      bottom.addColorStop(0.45, 'rgba(4,4,8,.72)');
      bottom.addColorStop(1, 'rgba(4,4,8,.98)');
      ctx.fillStyle = bottom;
      ctx.fillRect(0, 0, width, height);

      const top = ctx.createLinearGradient(0, 0, 0, 260);
      top.addColorStop(0, 'rgba(4,4,8,.72)');
      top.addColorStop(1, 'rgba(4,4,8,0)');
      ctx.fillStyle = top;
      ctx.fillRect(0, 0, width, 260);

      ctx.strokeStyle = rarity.color;
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = 6;
      ctx.strokeRect(16, 16, width - 32, height - 32);
      ctx.globalAlpha = 0.25;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(32, 32, width - 64, height - 64);
      ctx.globalAlpha = 1;

      ctx.fillStyle = rarity.color;
      ctx.fillRect(62, 66, 8, 34);
      ctx.font = "700 22px 'Space Grotesk', sans-serif";
      ctx.textBaseline = 'middle';
      ctx.fillText(rarity.label.toUpperCase(), 84, 84);
      ctx.font = "500 15px 'Space Grotesk', sans-serif";
      ctx.fillStyle = 'rgba(255,255,255,.55)';
      ctx.fillText(VARIANT[card.variant].label.toUpperCase(), 84, 112);

      if (card.serialMax) {
        ctx.font = "600 20px 'JetBrains Mono', monospace";
        ctx.fillStyle = rarity.color;
        ctx.textAlign = 'right';
        ctx.fillText(`#${String(card.userCardId ?? 1).padStart(3, '0')} / ${card.serialMax}`, width - 66, 84);
        ctx.textAlign = 'left';
      }

      ctx.fillStyle = 'rgba(255,255,255,.5)';
      ctx.font = "500 17px 'Space Grotesk', sans-serif";
      ctx.fillText(card.workName.toUpperCase(), 66, height - 250);

      ctx.fillStyle = '#f2efe6';
      ctx.font = "600 64px 'Cormorant Garamond', 'Times New Roman', serif";
      const words = card.name.split(' ');
      const lines: string[] = [];
      let current = '';
      for (const word of words) {
        const test = current ? `${current} ${word}` : word;
        if (ctx.measureText(test).width > width - 140 && current) {
          lines.push(current);
          current = word;
        } else {
          current = test;
        }
      }
      if (current) lines.push(current);
      lines.slice(0, 3).forEach((line, index) => ctx.fillText(line, 62, height - 178 + index * 64));

      ctx.fillStyle = 'rgba(255,255,255,.45)';
      ctx.font = "500 15px 'Space Grotesk', sans-serif";
      ctx.fillText(card.edition.toUpperCase(), 64, height - 56);
      ctx.textAlign = 'right';
      ctx.fillStyle = rarity.color;
      ctx.font = "600 20px 'JetBrains Mono', monospace";
      ctx.fillText(`◈ ${card.value.toLocaleString('fr-FR')}`, width - 64, height - 56);
      ctx.textAlign = 'left';
      resolve(canvas);
    }
  });
}

export function Card3D({ card, staticArt }: { card: Card; staticArt?: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(shouldUseStaticVisuals);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || failed || staticArt) return;
    let disposed = false;
    let frame = 0;
    let renderer: THREE.WebGLRenderer | null = null;
    const cleanup: (() => void)[] = [];

    async function init() {
      try {
        // Wait one frame so the stage has its final size before the GPU buffer exists.
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        if (disposed) return;
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'default' });
        cleanup.push(() => {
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
        cleanup.push(() => renderer?.domElement.removeEventListener('webglcontextlost', onContextLost));

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 100);
      camera.position.set(0, 0, 5.6);

      const group = new THREE.Group();
      scene.add(group);

      scene.add(new THREE.AmbientLight(0xffffff, 1.1));
      const key = new THREE.DirectionalLight(0xfff4d6, 2.4);
      key.position.set(2.5, 3.5, 4);
      scene.add(key);
      const gold = new THREE.PointLight(0xd4af37, 22, 14);
      gold.position.set(-3, 1.6, 2.4);
      scene.add(gold);
      const violet = new THREE.PointLight(0x8b6bff, 18, 14);
      violet.position.set(3, -2, 2);
      scene.add(violet);

      const canvas = await drawCardTexture(card);
      if (disposed) return;
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 8;

      const front = new THREE.MeshStandardMaterial({ map: texture, metalness: 0.24, roughness: 0.42, emissive: new THREE.Color(RARITY[card.rarity].color), emissiveIntensity: 0.035 });
      const edge = new THREE.MeshStandardMaterial({ color: 0x14121a, metalness: 0.85, roughness: 0.32 });
      const geometry = new THREE.BoxGeometry(2.5, 3.5, 0.035);
      const mesh = new THREE.Mesh(geometry, [edge, edge, edge, edge, front, edge]);
      group.add(mesh);

      // Holographic foil overlay
      const foilCanvas = document.createElement('canvas');
      foilCanvas.width = 512;
      foilCanvas.height = 512;
      const foilCtx = foilCanvas.getContext('2d')!;
      const gradient = foilCtx.createLinearGradient(0, 0, 512, 512);
      gradient.addColorStop(0, 'rgba(255,120,200,0)');
      gradient.addColorStop(0.25, 'rgba(255,120,200,.6)');
      gradient.addColorStop(0.5, 'rgba(120,220,255,.55)');
      gradient.addColorStop(0.75, 'rgba(255,220,120,.6)');
      gradient.addColorStop(1, 'rgba(255,120,200,0)');
      foilCtx.fillStyle = gradient;
      foilCtx.fillRect(0, 0, 512, 512);
      const foilTexture = new THREE.CanvasTexture(foilCanvas);
      const foil = new THREE.Mesh(
        new THREE.PlaneGeometry(2.46, 3.46),
        new THREE.MeshBasicMaterial({ map: foilTexture, transparent: true, opacity: card.variant === 'standard' ? 0.08 : 0.18, blending: THREE.AdditiveBlending, depthWrite: false }),
      );
      foil.position.z = 0.026;
      group.add(foil);

      const particleGeometry = new THREE.BufferGeometry();
      const positions = new Float32Array(90 * 3);
      for (let i = 0; i < positions.length; i += 3) {
        positions[i] = (Math.random() - 0.5) * 6;
        positions[i + 1] = (Math.random() - 0.5) * 6;
        positions[i + 2] = (Math.random() - 0.5) * 2.5;
      }
      particleGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const particles = new THREE.Points(particleGeometry, new THREE.PointsMaterial({ color: new THREE.Color(RARITY[card.rarity].color), size: 0.016, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending }));
      scene.add(particles);

      let dragging = false;
      let lastX = 0;
      let lastY = 0;
      let targetX = 0;
      let targetY = 0;

      const onPointerDown = (event: PointerEvent) => {
        dragging = true;
        lastX = event.clientX;
        lastY = event.clientY;
        (event.target as HTMLElement).setPointerCapture?.(event.pointerId);
      };
      const onPointerMove = (event: PointerEvent) => {
        if (!dragging) return;
        targetY += (event.clientX - lastX) * 0.012;
        targetX += (event.clientY - lastY) * 0.01;
        targetX = Math.max(-0.85, Math.min(0.85, targetX));
        lastX = event.clientX;
        lastY = event.clientY;
      };
      const onPointerUp = () => { dragging = false; };
      renderer.domElement.addEventListener('pointerdown', onPointerDown);
      renderer.domElement.addEventListener('pointermove', onPointerMove);
      renderer.domElement.addEventListener('pointerup', onPointerUp);
      renderer.domElement.addEventListener('pointercancel', onPointerUp);
      cleanup.push(() => {
        renderer?.domElement.removeEventListener('pointerdown', onPointerDown);
        renderer?.domElement.removeEventListener('pointermove', onPointerMove);
        renderer?.domElement.removeEventListener('pointerup', onPointerUp);
        renderer?.domElement.removeEventListener('pointercancel', onPointerUp);
      });

      const clock = new THREE.Clock();
      let lastFrame = 0;
      // Stop drawing when the card leaves the screen or the tab is hidden.
      let inView = true;
      const intersection = new IntersectionObserver(([entry]) => {
        inView = entry.isIntersecting;
      }, { rootMargin: '80px' });
      intersection.observe(container!);
      cleanup.push(() => intersection.disconnect());
      const animate = (now: number) => {
        if (disposed) return;
        frame = requestAnimationFrame(animate);
        if (!inView || document.hidden) return;
        if (now - lastFrame < 33) return;
        lastFrame = now;
        const elapsed = clock.getElapsedTime();
        if (!dragging) targetY += 0.0035;
        group.rotation.y += (targetY - group.rotation.y) * 0.08;
        group.rotation.x += (targetX - group.rotation.x) * 0.08;
        group.position.y = Math.sin(elapsed * 1.1) * 0.035;
        foil.material.opacity = 0.12 + Math.sin(elapsed * 1.4) * 0.05 + (card.variant === 'standard' ? 0 : 0.05);
        particles.rotation.y = elapsed * 0.02;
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
      cleanup.push(() => observer.disconnect());

      cleanup.push(() => {
        cancelAnimationFrame(frame);
        geometry.dispose();
        front.map?.dispose();
        front.dispose();
        edge.dispose();
        foilTexture.dispose();
        foil.geometry.dispose();
        (foil.material as THREE.Material).dispose();
        particleGeometry.dispose();
        (particles.material as THREE.Material).dispose();
        texture.dispose();
      });
      } catch {
        if (!disposed) setFailed(true);
      }
    }

    void init();
    return () => {
      disposed = true;
      cleanup.forEach((fn) => fn());
    };
  }, [card, failed, staticArt]);

  if (failed || staticArt) {
    return (
      <div className="stage-3d">
        <ArtImage
          url={card.imageUrl}
          fallback={cardArtSvg(card, true)}
          alt={card.name}
          className="stage-3d-image"
          style={{ objectPosition: 'center top' }}
          eager
        />
      </div>
    );
  }

  return <div className="stage-3d" ref={containerRef} />;
}
