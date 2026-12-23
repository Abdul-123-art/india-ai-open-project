import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { DishImage } from "./DishImage.tsx";

interface HeroScene3DProps {
  className?: string;
}

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement("canvas");
    const gl = probe.getContext("webgl2");
    if (!gl) return true;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createBrushedMetalTexture(baseHex: string, streakHex: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 420; i++) {
      const y = (i / 420) * 512;
      ctx.strokeStyle = streakHex;
      ctx.globalAlpha = 0.04 + (i % 7) * 0.012;
      ctx.lineWidth = 1 + (i % 2);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(512, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHammeredBumpTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#808080";
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 240; i++) {
      const x = (Math.sin(i * 12.9898) * 0.5 + 0.5) * 256;
      const y = (Math.sin(i * 78.233) * 0.5 + 0.5) * 256;
      const r = 6 + (i % 7) * 2;
      const g = ctx.createRadialGradient(x, y, 0.5, x, y, r);
      g.addColorStop(0, "rgba(215,215,215,0.42)");
      g.addColorStop(0.7, "rgba(110,110,110,0.25)");
      g.addColorStop(1, "rgba(128,128,128,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(128, 128, 18, 128, 128, 124);
    g.addColorStop(0, "rgba(14, 10, 8, 0.72)");
    g.addColorStop(0.55, "rgba(14, 10, 8, 0.28)");
    g.addColorStop(1, "rgba(14, 10, 8, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Pre-allocated scratch helpers (zero GC in render loop)
const _dummy = new THREE.Object3D();

export function HeroScene3D({ className = "" }: HeroScene3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: false,
        powerPreference: "high-performance",
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 260);
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#1E1512");
    scene.fog = new THREE.FogExp2("#1E1512", 0.085);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 40);
    camera.position.set(0, 2.35, 6.2);
    camera.lookAt(0, 0.42, 0);

    // 3-point warm/cool studio lighting rig
    const hemi = new THREE.HemisphereLight("#FFF3E0", "#2A1812", 0.75);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight("#FFE4C4", 2.8);
    keyLight.position.set(4.5, 6.5, 4.2);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 16;
    const d = 3.2;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight("#F59E0B", 1.35);
    rimLight.position.set(-4.5, 3.2, -3.5);
    scene.add(rimLight);

    const fillLight = new THREE.PointLight("#E86A3A", 2.6, 12, 2);
    fillLight.position.set(-2.4, 1.4, 2.6);
    scene.add(fillLight);

    // Procedural textures
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const brassMap = createBrushedMetalTexture("#D7A84E", "#FFF0BE");
    brassMap.anisotropy = maxAniso;
    const copperMap = createBrushedMetalTexture("#C65B32", "#F4A47E");
    copperMap.anisotropy = maxAniso;
    const hammeredBump = createHammeredBumpTexture();
    hammeredBump.anisotropy = maxAniso;
    const shadowTex = createContactShadowTexture();

    // Shared PBR materials with distinct roughness/metalness contrast
    const brassMat = new THREE.MeshPhysicalMaterial({
      color: "#E3B860",
      map: brassMap,
      metalness: 0.92,
      roughness: 0.2,
      clearcoat: 0.35,
      clearcoatRoughness: 0.18,
    });
    const darkBrassMat = new THREE.MeshStandardMaterial({
      color: "#8D6828",
      metalness: 0.85,
      roughness: 0.38,
    });
    const copperMat = new THREE.MeshPhysicalMaterial({
      color: "#D06035",
      map: copperMap,
      bumpMap: hammeredBump,
      bumpScale: 0.025,
      metalness: 0.78,
      roughness: 0.28,
      clearcoat: 0.2,
    });
    const ceramicMat = new THREE.MeshStandardMaterial({
      color: "#F3EFE6",
      metalness: 0.04,
      roughness: 0.72,
    });
    const tableMat = new THREE.MeshStandardMaterial({
      color: "#261B17",
      metalness: 0.12,
      roughness: 0.68,
    });
    const saffronFillMat = new THREE.MeshStandardMaterial({
      color: "#E59A24",
      emissive: "#5A2800",
      emissiveIntensity: 0.35,
      roughness: 0.85,
      metalness: 0.0,
    });
    const mintMat = new THREE.MeshStandardMaterial({ color: "#3A8D5C", roughness: 0.82, metalness: 0 });
    const tamarindMat = new THREE.MeshStandardMaterial({ color: "#8B2C22", roughness: 0.78, metalness: 0 });
    const mangoMat = new THREE.MeshStandardMaterial({ color: "#E7A727", roughness: 0.8, metalness: 0 });

    const disposables: Array<{ dispose: () => void }> = [
      brassMap,
      copperMap,
      hammeredBump,
      shadowTex,
      brassMat,
      darkBrassMat,
      copperMat,
      ceramicMat,
      tableMat,
      saffronFillMat,
      mintMat,
      tamarindMat,
      mangoMat,
    ];
    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      disposables.push(g);
      return g;
    };

    // Subtle dark slate surface disc + contact shadow
    const tableGeo = trackGeo(new THREE.CylinderGeometry(8.5, 8.5, 0.2, 48));
    const table = new THREE.Mesh(tableGeo, tableMat);
    table.position.y = -0.1;
    table.receiveShadow = true;
    scene.add(table);

    const shadowGeo = trackGeo(new THREE.PlaneGeometry(4.4, 4.4));
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.75,
    });
    disposables.push(shadowMat);
    const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.008;
    scene.add(contactShadow);

    // Hero composite assembly (10+ parts across 3 silhouette scales)
    const stageGroup = new THREE.Group();
    scene.add(stageGroup);

    // 1. Turned royal brass thali platter
    const thaliProfile = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(1.42, 0),
      new THREE.Vector2(1.62, 0.06),
      new THREE.Vector2(1.74, 0.14),
      new THREE.Vector2(1.78, 0.18),
      new THREE.Vector2(1.7, 0.2),
      new THREE.Vector2(1.52, 0.1),
      new THREE.Vector2(0, 0.06),
    ];
    const thaliMesh = new THREE.Mesh(trackGeo(new THREE.LatheGeometry(thaliProfile, 64)), brassMat);
    thaliMesh.castShadow = true;
    thaliMesh.receiveShadow = true;
    stageGroup.add(thaliMesh);

    // Recessed matte dark inner ring to prevent flatness and Z-fighting
    const innerRingGeo = trackGeo(new THREE.TorusGeometry(1.18, 0.025, 16, 64));
    const innerRing = new THREE.Mesh(innerRingGeo, darkBrassMat);
    innerRing.rotation.x = Math.PI / 2;
    innerRing.position.y = 0.08;
    stageGroup.add(innerRing);

    // 2. Sculpted copper/terracotta biryani handi vessel
    const handiProfile = [
      new THREE.Vector2(0, 0.06),
      new THREE.Vector2(0.58, 0.06),
      new THREE.Vector2(0.84, 0.22),
      new THREE.Vector2(0.96, 0.52),
      new THREE.Vector2(0.89, 0.8),
      new THREE.Vector2(0.76, 0.94),
      new THREE.Vector2(0.84, 1.02),
      new THREE.Vector2(0.78, 1.06),
      new THREE.Vector2(0.68, 0.95),
      new THREE.Vector2(0.62, 0.86),
    ];
    const handiMesh = new THREE.Mesh(trackGeo(new THREE.LatheGeometry(handiProfile, 56)), copperMat);
    handiMesh.castShadow = true;
    handiMesh.receiveShadow = true;
    stageGroup.add(handiMesh);

    // Contrasting cream ceramic collar rim inside handi mouth
    const collarGeo = trackGeo(new THREE.TorusGeometry(0.71, 0.045, 16, 48));
    const collarMesh = new THREE.Mesh(collarGeo, ceramicMat);
    collarMesh.rotation.x = Math.PI / 2;
    collarMesh.position.y = 0.95;
    stageGroup.add(collarMesh);

    // Saffron rice dome nestled inside the handi
    const riceDomeGeo = trackGeo(new THREE.SphereGeometry(0.66, 36, 20, 0, Math.PI * 2, 0, Math.PI * 0.45));
    const riceDome = new THREE.Mesh(riceDomeGeo, saffronFillMat);
    riceDome.position.y = 0.72;
    riceDome.scale.set(1, 0.55, 1);
    stageGroup.add(riceDome);

    // Twin brushed brass curved handles on the handi
    const handleCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.86, 0.66, -0.2),
      new THREE.Vector3(1.12, 0.72, 0),
      new THREE.Vector3(0.86, 0.66, 0.2),
    ]);
    const handleGeo = trackGeo(new THREE.TubeGeometry(handleCurve, 20, 0.042, 12, false));
    const rightHandle = new THREE.Mesh(handleGeo, brassMat);
    rightHandle.castShadow = true;
    stageGroup.add(rightHandle);

    const leftHandle = new THREE.Mesh(handleGeo, brassMat);
    leftHandle.rotation.y = Math.PI;
    leftHandle.castShadow = true;
    stageGroup.add(leftHandle);

    // 3. Hovering royal cloche lid (gently floats above the handi)
    const lidGroup = new THREE.Group();
    lidGroup.position.y = 1.38;
    stageGroup.add(lidGroup);

    const clocheProfile = [
      new THREE.Vector2(0.82, 0),
      new THREE.Vector2(0.85, 0.04),
      new THREE.Vector2(0.8, 0.14),
      new THREE.Vector2(0.66, 0.38),
      new THREE.Vector2(0.42, 0.58),
      new THREE.Vector2(0.16, 0.67),
      new THREE.Vector2(0, 0.68),
    ];
    const clocheDome = new THREE.Mesh(trackGeo(new THREE.LatheGeometry(clocheProfile, 56)), brassMat);
    clocheDome.castShadow = true;
    lidGroup.add(clocheDome);

    const lidRimGeo = trackGeo(new THREE.TorusGeometry(0.82, 0.028, 14, 56));
    const lidRim = new THREE.Mesh(lidRimGeo, darkBrassMat);
    lidRim.rotation.x = Math.PI / 2;
    lidRim.position.y = 0.02;
    lidGroup.add(lidRim);

    const finialGeo = trackGeo(new THREE.LatheGeometry([
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.11, 0.02),
      new THREE.Vector2(0.06, 0.08),
      new THREE.Vector2(0.12, 0.18),
      new THREE.Vector2(0.07, 0.28),
      new THREE.Vector2(0, 0.33),
    ], 32));
    const finial = new THREE.Mesh(finialGeo, copperMat);
    finial.position.y = 0.67;
    finial.castShadow = true;
    lidGroup.add(finial);

    // 4. Three orbiting brass katori chutney bowls around the platter
    const katoriProfile = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.18, 0),
      new THREE.Vector2(0.26, 0.09),
      new THREE.Vector2(0.28, 0.21),
      new THREE.Vector2(0.24, 0.21),
      new THREE.Vector2(0.19, 0.06),
      new THREE.Vector2(0, 0.05),
    ];
    const katoriGeo = trackGeo(new THREE.LatheGeometry(katoriProfile, 32));
    const fillGeo = trackGeo(new THREE.CylinderGeometry(0.23, 0.21, 0.04, 28));
    const fillMats = [mintMat, mangoMat, tamarindMat];
    for (let i = 0; i < 3; i++) {
      const angle = (i * Math.PI * 2) / 3 + 0.45;
      const bowl = new THREE.Group();
      bowl.position.set(Math.cos(angle) * 1.28, 0.07, Math.sin(angle) * 1.28);
      const cup = new THREE.Mesh(katoriGeo, brassMat);
      cup.castShadow = true;
      bowl.add(cup);
      const fill = new THREE.Mesh(fillGeo, fillMats[i]);
      fill.position.y = 0.16;
      bowl.add(fill);
      stageGroup.add(bowl);
    }

    // 5. Floating warm saffron/aroma spice motes (InstancedMesh)
    const MOTE_COUNT = 38;
    const moteGeo = trackGeo(new THREE.SphereGeometry(0.028, 8, 8));
    const moteMat = new THREE.MeshBasicMaterial({
      color: "#FCD385",
      transparent: true,
      opacity: 0.72,
    });
    disposables.push(moteMat);
    const motes = new THREE.InstancedMesh(moteGeo, moteMat, MOTE_COUNT);
    motes.frustumCulled = false;
    const moteSeeds = Array.from({ length: MOTE_COUNT }, (_, i) => ({
      angle: (i / MOTE_COUNT) * Math.PI * 2,
      radius: 0.55 + (i % 9) * 0.22,
      speed: 0.22 + (i % 5) * 0.07,
      baseY: 0.65 + (i % 7) * 0.28,
      phase: i * 1.37,
      scale: 0.55 + (i % 4) * 0.22,
    }));
    scene.add(motes);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Pointer-driven parallax & drag spin state
    let targetRotX = 0.08;
    let targetRotY = 0;
    let spinVel = 0;
    let dragActive = false;
    let lastX = 0;

    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
      const ny = ((e.clientY - rect.top) / Math.max(rect.height, 1)) * 2 - 1;
      targetRotX = THREE.MathUtils.clamp(0.06 + ny * 0.14, -0.1, 0.24);
      if (dragActive) {
        const dx = e.clientX - lastX;
        lastX = e.clientX;
        spinVel = THREE.MathUtils.clamp(dx * 0.012, -0.09, 0.09);
      } else {
        targetRotY = nx * 0.28;
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      dragActive = true;
      lastX = e.clientX;
    };
    const onPointerUp = () => {
      dragActive = false;
    };

    container.addEventListener("pointermove", onPointerMove);
    container.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointerup", onPointerUp);

    const onResize = () => {
      const w = Math.max(container.clientWidth, 280);
      const h = Math.max(container.clientHeight, 240);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const resizeObs = new ResizeObserver(onResize);
    resizeObs.observe(container);

    // Animation loop with software-WebGL afterDraw pacing
    let frameId = 0;
    let disposed = false;
    const clock = new THREE.Clock();
    let baseYaw = 0.35;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (sync && state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.elapsedTime;

      baseYaw += (0.28 + spinVel * 8) * dt;
      spinVel = THREE.MathUtils.damp(spinVel, 0, 4.0, dt);

      stageGroup.rotation.y = THREE.MathUtils.damp(
        stageGroup.rotation.y,
        baseYaw + targetRotY,
        4.2,
        dt
      );
      stageGroup.rotation.x = THREE.MathUtils.damp(stageGroup.rotation.x, targetRotX, 4.2, dt);

      // Gentle levitating royal cloche lid reveal
      lidGroup.position.y = 1.4 + Math.sin(elapsed * 1.45) * 0.14;
      lidGroup.rotation.z = Math.sin(elapsed * 0.9) * 0.045;
      lidGroup.rotation.y = elapsed * 0.25;

      // Floating saffron aroma motes
      for (let i = 0; i < MOTE_COUNT; i++) {
        const s = moteSeeds[i];
        const a = s.angle + elapsed * s.speed;
        const y = ((s.baseY + elapsed * 0.18 + s.phase * 0.1) % 2.1) + 0.58;
        const r = s.radius + Math.sin(elapsed * 0.8 + s.phase) * 0.08;
        const pulse = s.scale * (0.75 + 0.25 * Math.sin(elapsed * 2.2 + s.phase));
        _dummy.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
        _dummy.scale.setScalar(pulse);
        _dummy.updateMatrix();
        motes.setMatrixAt(i, _dummy.matrix);
      }
      motes.instanceMatrix.needsUpdate = true;

      renderer.render(scene, camera);

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      resizeObs.disconnect();
      container.removeEventListener("pointermove", onPointerMove);
      container.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointerup", onPointerUp);
      envTarget.dispose();
      for (const item of disposables) {
        item.dispose();
      }
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (webglFailed) {
    return (
      <DishImage
        category="hero"
        alt="Contemporary Indian feast spread featuring saffron biryani, paneer tikka masala, garlic naan, and crispy masala dosa"
        className={className}
        priority
      />
    );
  }

  return (
    <div
      ref={mountRef}
      aria-label="Interactive 3D royal Indian brass handi and floating cloche showcase — drag to rotate"
      className={`cursor-grab select-none bg-[#1E1512] active:cursor-grabbing ${className}`}
    />
  );
}
