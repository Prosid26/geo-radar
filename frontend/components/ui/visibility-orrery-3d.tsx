"use client";

import * as React from "react";
import Link from "next/link";
import * as THREE from "three";
import { ArrowUpRight } from "lucide-react";
import { BrandSovSummary } from "@/lib/api";
import { useTheme } from "@/components/ui/theme-provider";

interface VisibilityOrrery3DProps {
  brands: BrandSovSummary[];
  signalCount?: number;
  className?: string;
  compact?: boolean;
}

interface MonolithReadout {
  brand: string;
  isTarget: boolean;
  sovPct: number;
  mentions: number;
  total: number;
  rank: number;
}

const DARK_COMPETITOR_STONES = [
  0x2b464c, // Metallic Ocean Slate
  0x314e55, // Deep Sea Slate
  0x37565d, // Teal Slate
  0x3d5e65, // Mineral Ocean
  0x43656c, // Satin Lagoon Slate
];

const LIGHT_COMPETITOR_STONES = [
  0x617478, // Frosted Slate-Sand
  0x687b7f, // Mineral Teal Slate
  0x6e8285, // Satin Coastal Slate
  0x75888b, // Soft Sea Stone
  0x7c8e91, // Light Slate-Sand
];

/**
 * Generates a subtle radial gallery backdrop CanvasTexture so the 3D stage feels
 * photographed in an architectural cyclorama rather than floating in a flat void.
 */
function createBackdropTexture(innerHex: string, outerHex: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const grad = ctx.createRadialGradient(256, 200, 32, 256, 256, 360);
    grad.addColorStop(0, innerHex);
    grad.addColorStop(1, outerHex);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds a chamfered/beveled vertical rounded-rectangle prism whose bottom rests at y = 0.
 */
function createMonolithGeometry(
  width: number,
  depth: number,
  height: number,
  cornerRadius = 0.08,
  bevel = 0.04
): THREE.BufferGeometry {
  const hw = Math.max(0.08, width / 2 - bevel);
  const hd = Math.max(0.08, depth / 2 - bevel);
  const r = Math.min(cornerRadius, hw * 0.48, hd * 0.48);

  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hd);
  shape.lineTo(hw - r, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
  shape.lineTo(hw, hd - r);
  shape.quadraticCurveTo(hw, hd, hw - r, hd);
  shape.lineTo(-hw + r, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
  shape.lineTo(-hw, -hd + r);
  shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);

  const innerDepth = Math.max(0.08, height - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerDepth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 4,
    curveSegments: 8,
  });

  geo.rotateX(-Math.PI / 2);
  geo.translate(0, bevel, 0);
  geo.computeVertexNormals();
  return geo;
}

export default function VisibilityOrrery3D({
  brands,
  signalCount = 260,
  className = "",
  compact = false,
}: VisibilityOrrery3DProps) {
  const { theme } = useTheme();
  const isDark = theme === "dark";

  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const pinnedRef = React.useRef<string | null>(null);

  const rankedReadouts = React.useMemo<MonolithReadout[]>(() => {
    const sorted = [...brands].sort((a, b) => b.sov_pct - a.sov_pct);
    return sorted.slice(0, 6).map((b, idx) => ({
      brand: b.brand,
      isTarget: b.is_target,
      sovPct: b.sov_pct,
      mentions: b.answers_mentioning,
      total: b.total_answers,
      rank: idx + 1,
    }));
  }, [brands]);

  const defaultReadout = React.useMemo<MonolithReadout | null>(() => {
    if (rankedReadouts.length === 0) return null;
    return rankedReadouts.find((r) => r.isTarget) ?? rankedReadouts[0];
  }, [rankedReadouts]);

  const [activeReadout, setActiveReadout] = React.useState<MonolithReadout | null>(null);
  const [pinnedBrand, setPinnedBrand] = React.useState<string | null>(null);
  const [isDragging, setIsDragging] = React.useState(false);
  const [isMobileView, setIsMobileView] = React.useState<boolean | null>(null);

  React.useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const sync = () => setIsMobileView(mq.matches);
    sync();
    mq.addEventListener?.("change", sync);
    return () => mq.removeEventListener?.("change", sync);
  }, []);

  const displayReadout = activeReadout ?? defaultReadout;

  const brandsKey = React.useMemo(
    () =>
      brands
        .map((b) => `${b.brand}:${b.sov_pct}:${b.answers_mentioning}:${b.total_answers}:${b.is_target}`)
        .join("|") + `|sig:${signalCount}|dark:${isDark}`,
    [brands, signalCount, isDark]
  );

  React.useEffect(() => {
    // Skip Three.js/WebGL completely on mobile viewports (< 768px) or before media check
    if (isMobileView !== false) return;
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let cleanupScene: (() => void) | null = null;

    const initScene = () => {
      if (cancelled || !container) return;

      const geometries: THREE.BufferGeometry[] = [];
      const materials: THREE.Material[] = [];
      const textures: THREE.Texture[] = [];

      const scene = new THREE.Scene();
      const bgTex = createBackdropTexture(
        isDark ? "#11272B" : "#EFECE4",
        isDark ? "#071113" : "#DDD7CB"
      );
      textures.push(bgTex);
      scene.background = bgTex;
      scene.fog = new THREE.FogExp2(isDark ? 0x0b191c : 0xe6e1d7, isDark ? 0.032 : 0.02);

    const isMobile = window.innerWidth < 768;
    const width = container.clientWidth || (isMobile ? 340 : 560);
    const height = container.clientHeight || (isMobile ? 280 : compact ? 320 : 440);

    const baseCamY = compact ? 3.2 : 3.35;
    const baseCamZ = isMobile ? 10.6 : compact ? 9.6 : 9.1;
    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
    camera.position.set(0, baseCamY, baseCamZ);
    camera.lookAt(0, 1.25, 0);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isMobile,
      alpha: false,
      powerPreference: isMobile ? "default" : "high-performance",
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = isDark ? 1.18 : 1.04;
    renderer.shadowMap.enabled = !isMobile;
    if (!isMobile) {
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }
    renderer.domElement.style.touchAction = "pan-y";
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    // --- Theme-Aware Gallery Lighting (Pilgrim Teal + Serum Amber Gold) ---
    if (isDark) {
      const hemi = new THREE.HemisphereLight(0xdff2f0, 0x071113, 0.78);
      scene.add(hemi);

      const spotLight = new THREE.SpotLight(0xfffaf2, 78, 28, Math.PI / 4.0, 0.66, 1.2);
      spotLight.position.set(0.6, 8.6, 2.8);
      spotLight.target.position.set(0, 0.9, 0);
      spotLight.castShadow = true;
      spotLight.shadow.mapSize.set(1024, 1024);
      spotLight.shadow.bias = -0.0004;
      spotLight.shadow.radius = 3;
      scene.add(spotLight);
      scene.add(spotLight.target);

      // Boosted warm serum amber-gold side rim
      const amberRim = new THREE.PointLight(0xe8ac54, 48, 26, 1.3);
      amberRim.position.set(-5.8, 3.2, -2.8);
      scene.add(amberRim);

      // Cool Pilgrim teal architectural fill
      const tealFill = new THREE.DirectionalLight(0x26c6c1, 1.35);
      tealFill.position.set(5.8, 4.6, 5.2);
      scene.add(tealFill);

      // Back edge halo rim light to separate ocean-slate monoliths cleanly
      const backRim = new THREE.PointLight(0x26c6c1, 30, 24, 1.4);
      backRim.position.set(3.8, 2.5, -4.6);
      scene.add(backRim);

      // Soft front grazing light to ignite translucent Pilgrim teal glass
      const tealGrazing = new THREE.PointLight(0x3fe0d0, 26, 16, 1.45);
      tealGrazing.position.set(1.0, 1.5, 4.0);
      scene.add(tealGrazing);
    } else {
      // Soft cream-sand storefront daylight lighting
      const hemi = new THREE.HemisphereLight(0xfcfaf6, 0xc7c0b3, 1.08);
      scene.add(hemi);

      const spotLight = new THREE.SpotLight(0xfffaf0, 62, 28, Math.PI / 3.8, 0.8, 1.15);
      spotLight.position.set(1.8, 9.2, 4.2);
      spotLight.target.position.set(0, 0.8, 0);
      spotLight.castShadow = true;
      spotLight.shadow.mapSize.set(1024, 1024);
      spotLight.shadow.bias = -0.0005;
      spotLight.shadow.radius = 4;
      scene.add(spotLight);
      scene.add(spotLight.target);

      const amberRim = new THREE.PointLight(0xc5832b, 20, 24, 1.4);
      amberRim.position.set(-5.6, 3.0, -3.0);
      scene.add(amberRim);

      const coolFill = new THREE.DirectionalLight(0xeef5f4, 0.88);
      coolFill.position.set(-4.5, 4.2, 5.5);
      scene.add(coolFill);

      const tealGrazing = new THREE.PointLight(0x00767a, 14, 14, 1.5);
      tealGrazing.position.set(1.0, 1.4, 3.8);
      scene.add(tealGrazing);
    }

    const turntable = new THREE.Group();
    scene.add(turntable);

    // --- Circular Architectural Plinth (Sandstone in Light / Slate-Teal in Dark) ---
    const plinthGeo = new THREE.CylinderGeometry(3.45, 3.62, 0.42, 72);
    const plinthMat = new THREE.MeshStandardMaterial({
      color: isDark ? 0x102125 : 0xd8d1c4,
      roughness: isDark ? 0.68 : 0.86,
      metalness: isDark ? 0.24 : 0.04,
    });
    const plinth = new THREE.Mesh(plinthGeo, plinthMat);
    plinth.position.y = -0.21;
    plinth.receiveShadow = true;
    turntable.add(plinth);
    geometries.push(plinthGeo);
    materials.push(plinthMat);

    const riserGeo = new THREE.CylinderGeometry(3.15, 3.3, 0.16, 64);
    const riserMat = new THREE.MeshStandardMaterial({
      color: isDark ? 0x071113 : 0xc2b9a9,
      roughness: 0.92,
      metalness: 0.08,
    });
    const riser = new THREE.Mesh(riserGeo, riserMat);
    riser.position.y = -0.5;
    turntable.add(riser);
    geometries.push(riserGeo);
    materials.push(riserMat);

    // Rim-lit bevel lip ring (luminous #26C6C1 in dark, warm bronze in light)
    const lipGeo = new THREE.TorusGeometry(3.44, 0.015, 10, 128);
    const lipMat = new THREE.MeshStandardMaterial({
      color: isDark ? 0x26c6c1 : 0xa38b66,
      emissive: isDark ? 0x26c6c1 : 0x000000,
      emissiveIntensity: isDark ? 0.72 : 0.0,
      roughness: 0.3,
      metalness: isDark ? 0.7 : 0.45,
    });
    const lip = new THREE.Mesh(lipGeo, lipMat);
    lip.rotation.x = Math.PI / 2;
    lip.position.y = 0.002;
    turntable.add(lip);
    geometries.push(lipGeo);
    materials.push(lipMat);

    // Concentric engraved teal-bronze hairline rings on top of plinth
    const ringSpecs = isDark
      ? [
          { r: 0.95, color: 0x26c6c1, opacity: 0.42 },
          { r: 1.65, color: 0xe8ac54, opacity: 0.24 },
          { r: 2.38, color: 0x3b5f66, opacity: 0.34 },
          { r: 3.08, color: 0x26c6c1, opacity: 0.22 },
        ]
      : [
          { r: 0.95, color: 0x00767a, opacity: 0.32 },
          { r: 1.65, color: 0xc5832b, opacity: 0.26 },
          { r: 2.38, color: 0x738588, opacity: 0.26 },
          { r: 3.08, color: 0x8f8572, opacity: 0.24 },
        ];

    ringSpecs.forEach(({ r, color, opacity }) => {
      const rGeo = new THREE.RingGeometry(r - 0.009, r + 0.009, 128);
      const rMat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(rGeo, rMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.003;
      turntable.add(ring);
      geometries.push(rGeo);
      materials.push(rMat);
    });

    // --- 6 Chamfered Architectural Brand Monoliths ---
    interface MonolithEntry {
      group: THREE.Group;
      brand: string;
      isTarget: boolean;
      targetY: number;
      currentY: number;
      edgeMat: THREE.LineBasicMaterial;
      capMat?: THREE.MeshStandardMaterial;
      bodyMat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial;
      baseEmissive: number;
    }

    const pickables: THREE.Object3D[] = [];
    const nodeData = new Map<THREE.Object3D, MonolithReadout>();
    const monoliths: MonolithEntry[] = [];
    let pilgrimRodMat: THREE.MeshStandardMaterial | null = null;
    let pilgrimBrandName: string | null = null;

    const stonePalette = isDark ? DARK_COMPETITOR_STONES : LIGHT_COMPETITOR_STONES;
    const activeBrands = brands.slice(0, 6);

    if (activeBrands.length > 0) {
      const maxSov = Math.max(...activeBrands.map((b) => b.sov_pct), 1);

      const sorted = [...activeBrands].sort((a, b) => b.sov_pct - a.sov_pct);
      const rankByBrand = new Map<string, number>();
      sorted.forEach((b, i) => rankByBrand.set(b.brand, i + 1));

      const skylineSlots = [4, 2, 0, 1, 3, 5];
      const ordered: BrandSovSummary[] = new Array(sorted.length);
      sorted.forEach((b, rankIdx) => {
        const slot = skylineSlots[rankIdx] ?? rankIdx;
        if (slot < ordered.length) {
          ordered[slot] = b;
        }
      });
      const arranged = ordered.filter(Boolean);

      const n = arranged.length;
      const xSpan = n > 1 ? 4.45 : 0;

      arranged.forEach((brand, idx) => {
        const t = n > 1 ? idx / (n - 1) - 0.5 : 0;
        const xBase = t * xSpan;
        const zBase = Math.cos(t * Math.PI * 0.92) * 1.15 - 0.38 + (brand.is_target ? 0.36 : 0);
        const yaw = -t * 0.42;

        const sovNorm = Math.max(0, brand.sov_pct) / maxSov;
        const prismHeight = 0.48 + sovNorm * 2.72;
        const prismW = brand.is_target ? 0.68 : 0.54;
        const prismD = brand.is_target ? 0.54 : 0.44;

        const monoGroup = new THREE.Group();
        monoGroup.position.set(xBase, 0, zBase);
        monoGroup.rotation.y = yaw;
        turntable.add(monoGroup);

        const prismGeo = createMonolithGeometry(prismW, prismD, prismHeight, 0.08, 0.042);
        geometries.push(prismGeo);

        const info: MonolithReadout = {
          brand: brand.brand,
          isTarget: brand.is_target,
          sovPct: brand.sov_pct,
          mentions: brand.answers_mentioning,
          total: brand.total_answers,
          rank: rankByBrand.get(brand.brand) ?? idx + 1,
        };

        let bodyMat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial;
        let capMat: THREE.MeshStandardMaterial | undefined;
        let baseEmissive = 0.0;

        if (brand.is_target) {
          // Inner opaque luminous Pilgrim Teal core rod
          const rodHeight = Math.max(0.28, prismHeight - 0.24);
          const rodGeo = new THREE.CylinderGeometry(0.052, 0.052, rodHeight, 24);
          const rodMat = new THREE.MeshStandardMaterial({
            color: isDark ? 0x3fe0d0 : 0x26c6c1,
            emissive: isDark ? 0x3fe0d0 : 0x00767a,
            emissiveIntensity: isDark ? 1.45 : 0.85,
            roughness: 0.2,
            metalness: 0.15,
          });
          const rod = new THREE.Mesh(rodGeo, rodMat);
          rod.position.y = prismHeight / 2;
          monoGroup.add(rod);
          pilgrimRodMat = rodMat;
          pilgrimBrandName = brand.brand;
          geometries.push(rodGeo);
          materials.push(rodMat);

          // Brushed Serum Amber-Gold end ferrules
          const ferruleGeo = new THREE.CylinderGeometry(0.072, 0.072, 0.044, 24);
          const ferruleMat = new THREE.MeshStandardMaterial({
            color: isDark ? 0xe8ac54 : 0xc5832b,
            roughness: 0.28,
            metalness: 0.82,
          });
          const bottomCap = new THREE.Mesh(ferruleGeo, ferruleMat);
          bottomCap.position.y = 0.12;
          const topCap = new THREE.Mesh(ferruleGeo, ferruleMat);
          topCap.position.y = prismHeight - 0.12;
          monoGroup.add(bottomCap, topCap);
          geometries.push(ferruleGeo);
          materials.push(ferruleMat);

          // Grounded subtle metallic plinth foot under Pilgrim monolith
          const footGeo = createMonolithGeometry(prismW + 0.08, prismD + 0.08, 0.055, 0.09, 0.012);
          const footMat = new THREE.MeshStandardMaterial({
            color: isDark ? 0x1b3c42 : 0xa59272,
            roughness: 0.38,
            metalness: isDark ? 0.62 : 0.5,
          });
          const foot = new THREE.Mesh(footGeo, footMat);
          foot.position.y = -0.004;
          monoGroup.add(foot);
          geometries.push(footGeo);
          materials.push(footMat);

          // Translucent frosted Pilgrim Signature Teal glass prism
          baseEmissive = isDark ? 0.22 : 0.07;
          bodyMat = new THREE.MeshPhysicalMaterial({
            color: isDark ? 0x008b8f : 0x00767a,
            emissive: isDark ? 0x005458 : 0x004a4d,
            emissiveIntensity: baseEmissive,
            roughness: isDark ? 0.2 : 0.2,
            metalness: 0.04,
            transmission: 0.72,
            ior: 1.48,
            thickness: 1.2,
            attenuationColor: new THREE.Color(isDark ? 0x008b8f : 0x00767a),
            attenuationDistance: isDark ? 1.8 : 2.1,
            clearcoat: 1.0,
            clearcoatRoughness: 0.08,
            transparent: true,
            opacity: 0.94,
          });
        } else {
          const stoneColor = stonePalette[idx % stonePalette.length];
          bodyMat = new THREE.MeshStandardMaterial({
            color: stoneColor,
            emissive: isDark ? 0x112529 : 0x102022,
            emissiveIntensity: 0.0,
            roughness: isDark ? 0.5 : 0.54,
            metalness: isDark ? 0.28 : 0.16,
          });

          // Warm Serum Amber-Gold top bevel inlays on competitor prisms
          const inlayGeo = createMonolithGeometry(prismW - 0.12, prismD - 0.12, 0.016, 0.04, 0.003);
          capMat = new THREE.MeshStandardMaterial({
            color: isDark ? 0xe8ac54 : 0xc5832b,
            roughness: 0.3,
            metalness: 0.78,
          });
          const inlay = new THREE.Mesh(inlayGeo, capMat);
          inlay.position.y = prismHeight - 0.004;
          monoGroup.add(inlay);
          geometries.push(inlayGeo);
          materials.push(capMat);
        }

        const prismMesh = new THREE.Mesh(prismGeo, bodyMat);
        prismMesh.castShadow = !brand.is_target;
        prismMesh.receiveShadow = true;
        monoGroup.add(prismMesh);
        materials.push(bodyMat);

        // Crisp bevel edge hairline
        const edgeGeo = new THREE.EdgesGeometry(prismGeo, 22);
        const edgeMat = new THREE.LineBasicMaterial({
          color: brand.is_target
            ? isDark
              ? 0x3fe0d0
              : 0x00767a
            : isDark
            ? 0x5d848c
            : 0x475b5e,
          transparent: true,
          opacity: brand.is_target ? (isDark ? 0.44 : 0.34) : isDark ? 0.34 : 0.22,
        });
        const edges = new THREE.LineSegments(edgeGeo, edgeMat);
        monoGroup.add(edges);
        geometries.push(edgeGeo);
        materials.push(edgeMat);

        // Subtle contact pad ring directly beneath each prism
        const padGeo = new THREE.RingGeometry(prismW * 0.62, prismW * 0.66, 32);
        const padMat = new THREE.MeshBasicMaterial({
          color: brand.is_target ? (isDark ? 0x26c6c1 : 0x00767a) : isDark ? 0xe8ac54 : 0xc5832b,
          transparent: true,
          opacity: brand.is_target ? 0.36 : 0.18,
          side: THREE.DoubleSide,
        });
        const pad = new THREE.Mesh(padGeo, padMat);
        pad.rotation.x = -Math.PI / 2;
        pad.position.set(xBase, 0.005, zBase);
        turntable.add(pad);
        geometries.push(padGeo);
        materials.push(padMat);

        pickables.push(prismMesh);
        nodeData.set(prismMesh, info);

        monoliths.push({
          group: monoGroup,
          brand: brand.brand,
          isTarget: brand.is_target,
          targetY: 0,
          currentY: 0,
          edgeMat,
          capMat,
          bodyMat,
          baseEmissive,
        });
      });
    }

    // --- Ambient Signals: Gently Rising Fine Gold / Spruce Dust Particles ---
    const rawCount = Math.max(40, Math.min(320, Math.round(signalCount || 260)));
    const pCount = isMobile ? Math.max(32, Math.round(rawCount / 2)) : rawCount;
    const pPositions = new Float32Array(pCount * 3);
    const pColors = new Float32Array(pCount * 3);
    const pMeta = new Float32Array(pCount * 3);

    const goldColor = new THREE.Color(isDark ? 0xe8ac54 : 0xc5832b);
    const spruceColor = new THREE.Color(isDark ? 0x26c6c1 : 0x00767a);

    for (let i = 0; i < pCount; i++) {
      const angle = i * 2.399963229728653;
      const frac = ((i * 37) % 100) / 100;
      const r = 1.65 + frac * 2.45;
      const y = (((i * 61) % 100) / 100) * 4.4;
      pPositions[i * 3] = Math.cos(angle) * r;
      pPositions[i * 3 + 1] = y;
      pPositions[i * 3 + 2] = Math.sin(angle) * r;

      const mixCol = i % 3 === 0 ? spruceColor : goldColor;
      const brightness = 0.65 + (((i * 19) % 100) / 100) * 0.35;
      pColors[i * 3] = mixCol.r * brightness;
      pColors[i * 3 + 1] = mixCol.g * brightness;
      pColors[i * 3 + 2] = mixCol.b * brightness;

      pMeta[i * 3] = 0.14 + (((i * 23) % 100) / 100) * 0.18;
      pMeta[i * 3 + 1] = angle;
      pMeta[i * 3 + 2] = r;
    }

    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute("position", new THREE.BufferAttribute(pPositions, 3));
    particleGeo.setAttribute("color", new THREE.BufferAttribute(pColors, 3));
    const particleMat = new THREE.PointsMaterial({
      size: compact ? 0.036 : 0.042,
      vertexColors: true,
      transparent: true,
      opacity: isDark ? 0.68 : 0.52,
      depthWrite: false,
      sizeAttenuation: true,
    });
    const particles = new THREE.Points(particleGeo, particleMat);
    turntable.add(particles);
    geometries.push(particleGeo);
    materials.push(particleMat);

    // --- Interaction State ---
    let dragging = false;
    let pointerMoved = false;
    let prevX = 0;
    let targetRotY = 0;
    let velY = 0;
    let pointerX = 0;
    let pointerY = 0;
    let hoveredBrand: string | null = null;
    let idleTime = 0;
    const pointerNDC = new THREE.Vector2(-9, -9);
    const raycaster = new THREE.Raycaster();

    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      pointerMoved = false;
      setIsDragging(true);
      prevX = e.clientX;
      renderer.domElement.setPointerCapture?.(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      pointerX = pointerNDC.x;
      pointerY = pointerNDC.y;

      if (dragging) {
        const dx = e.clientX - prevX;
        if (Math.abs(dx) > 1.5) pointerMoved = true;
        prevX = e.clientX;
        velY = dx * 0.0068;
        targetRotY += velY;
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!pointerMoved) {
        raycaster.setFromCamera(pointerNDC, camera);
        const hits = raycaster.intersectObjects(pickables, false);
        if (hits.length > 0) {
          const info = nodeData.get(hits[0].object);
          if (info) {
            const nextPin = pinnedRef.current === info.brand ? null : info.brand;
            pinnedRef.current = nextPin;
            setPinnedBrand(nextPin);
            setActiveReadout(nextPin ? info : null);
          }
        } else {
          pinnedRef.current = null;
          setPinnedBrand(null);
          setActiveReadout(null);
        }
      }
      dragging = false;
      setIsDragging(false);
      renderer.domElement.releasePointerCapture?.(e.pointerId);
    };

    const onPointerLeave = () => {
      pointerNDC.set(-9, -9);
      hoveredBrand = null;
      if (!pinnedRef.current) setActiveReadout(null);
      renderer.domElement.style.cursor = dragging ? "grabbing" : "grab";
    };

    renderer.domElement.style.cursor = "grab";
    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointermove", onPointerMove);
    renderer.domElement.addEventListener("pointerup", onPointerUp);
    renderer.domElement.addEventListener("pointerleave", onPointerLeave);

    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth || 400;
      const h = container.clientHeight || 320;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    let isVisible = true;
    const io = new IntersectionObserver(
      (entries) => {
        isVisible = entries.some((entry) => entry.isIntersecting);
      },
      { threshold: 0.05 }
    );
    io.observe(container);

    let rafId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      if (!isVisible) return;

      const delta = Math.min(clock.getDelta(), 0.05);
      idleTime += delta;

      if (!dragging) {
        raycaster.setFromCamera(pointerNDC, camera);
        const hits = raycaster.intersectObjects(pickables, false);
        if (hits.length > 0) {
          const info = nodeData.get(hits[0].object);
          if (info && info.brand !== hoveredBrand) {
            hoveredBrand = info.brand;
            setActiveReadout(info);
          }
          renderer.domElement.style.cursor = "pointer";
        } else if (hoveredBrand !== null) {
          hoveredBrand = null;
          if (!pinnedRef.current) {
            setActiveReadout(null);
          } else {
            const pinnedEntry = Array.from(nodeData.values()).find(
              (n) => n.brand === pinnedRef.current
            );
            setActiveReadout(pinnedEntry ?? null);
          }
          renderer.domElement.style.cursor = "grab";
        }
      } else {
        renderer.domElement.style.cursor = "grabbing";
      }

      const highlightedBrand = hoveredBrand ?? pinnedRef.current;

      if (!dragging) {
        velY *= 0.93;
        const autoDrift = highlightedBrand ? 0.0 : Math.sin(idleTime * 0.22) * 0.025 + 0.03;
        targetRotY += velY + delta * autoDrift;
      }
      turntable.rotation.y += (targetRotY - turntable.rotation.y) * 0.085;

      const targetCamX = pointerX * 0.45;
      const targetCamY = baseCamY + pointerY * 0.34 + Math.sin(idleTime * 0.55) * 0.04;
      camera.position.x += (targetCamX - camera.position.x) * 0.045;
      camera.position.y += (targetCamY - camera.position.y) * 0.045;
      camera.lookAt(0, 1.25, 0);

      monoliths.forEach((m) => {
        const isLit = m.brand === highlightedBrand;
        m.targetY = isLit ? 0.25 : 0;
        m.currentY += (m.targetY - m.currentY) * 0.13;
        m.group.position.y = m.currentY;

        if (m.isTarget) {
          const baseOp = isDark ? 0.44 : 0.34;
          m.edgeMat.opacity += ((isLit ? 0.94 : baseOp) - m.edgeMat.opacity) * 0.14;
          m.edgeMat.color.setHex(
            isLit ? (isDark ? 0x8ef2e6 : 0x00767a) : isDark ? 0x3fe0d0 : 0x00767a
          );
          m.bodyMat.emissiveIntensity +=
            ((isLit ? (isDark ? 0.44 : 0.2) : m.baseEmissive) - m.bodyMat.emissiveIntensity) * 0.12;
        } else {
          const baseOp = isDark ? 0.34 : 0.22;
          m.edgeMat.opacity += ((isLit ? 0.92 : baseOp) - m.edgeMat.opacity) * 0.14;
          m.edgeMat.color.setHex(
            isLit ? (isDark ? 0xf1f6f5 : 0x0e2023) : isDark ? 0x5d848c : 0x475b5e
          );
          m.bodyMat.emissiveIntensity +=
            ((isLit ? (isDark ? 0.32 : 0.12) : 0.0) - m.bodyMat.emissiveIntensity) * 0.12;
          if (m.capMat) {
            m.capMat.color.setHex(
              isLit ? (isDark ? 0xffd082 : 0xe09a36) : isDark ? 0xe8ac54 : 0xc5832b
            );
          }
        }
      });

      if (pilgrimRodMat) {
        const baseGlow =
          highlightedBrand === pilgrimBrandName
            ? isDark
              ? 1.75
              : 1.15
            : isDark
            ? 1.25
            : 0.72;
        pilgrimRodMat.emissiveIntensity = baseGlow + Math.sin(idleTime * 1.8) * 0.16;
      }

      const posAttr = particleGeo.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < pCount; i++) {
        const speed = pMeta[i * 3];
        const baseAngle = pMeta[i * 3 + 1];
        const radius = pMeta[i * 3 + 2];

        let py = posAttr.getY(i) + speed * delta;
        if (py > 4.6) py = 0.02;
        const driftAngle = baseAngle + idleTime * 0.045;
        posAttr.setXYZ(i, Math.cos(driftAngle) * radius, py, Math.sin(driftAngle) * radius);
      }
      posAttr.needsUpdate = true;

      renderer.render(scene, camera);
    };
    animate();

      cleanupScene = () => {
        cancelAnimationFrame(rafId);
        resizeObserver.disconnect();
        io.disconnect();
        renderer.domElement.removeEventListener("pointerdown", onPointerDown);
        renderer.domElement.removeEventListener("pointermove", onPointerMove);
        renderer.domElement.removeEventListener("pointerup", onPointerUp);
        renderer.domElement.removeEventListener("pointerleave", onPointerLeave);
        geometries.forEach((g) => g.dispose());
        materials.forEach((m) => m.dispose());
        textures.forEach((t) => t.dispose());
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
      };
    };

    // Only initialize WebGL when the container enters the viewport + browser is idle
    let started = false;
    let idleId: number | null = null;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    const scheduleInit = () => {
      if (started || cancelled) return;
      started = true;
      if (typeof win.requestIdleCallback === "function") {
        idleId = win.requestIdleCallback(initScene, { timeout: 250 });
      } else {
        timeoutId = setTimeout(initScene, 50);
      }
    };

    const entryObserver = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          entryObserver.disconnect();
          scheduleInit();
        }
      },
      { rootMargin: "120px" }
    );
    entryObserver.observe(container);

    return () => {
      cancelled = true;
      entryObserver.disconnect();
      if (idleId !== null && typeof win.cancelIdleCallback === "function") {
        win.cancelIdleCallback(idleId);
      }
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
      }
      cleanupScene?.();
    };
  }, [brandsKey, compact, isDark, isMobileView]);

  const handleTogglePin = (brandName: string) => {
    const next = pinnedBrand === brandName ? null : brandName;
    pinnedRef.current = next;
    setPinnedBrand(next);
    if (next) {
      setActiveReadout(rankedReadouts.find((r) => r.brand === next) ?? null);
    } else {
      setActiveReadout(null);
    }
  };

  return (
    <div
      className={`relative overflow-hidden transition-colors ${
        isDark ? "bg-[#071113]" : "bg-[#EAE5DA]"
      } ${className}`}
    >
      {/* Top Studio Hairline Metadata */}
      <div
        className={`pointer-events-none absolute left-4 right-4 top-3.5 z-10 flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.1em] ${
          isDark ? "text-[#9DB3B6]" : "text-[#475B5E]"
        }`}
      >
        <span>Apothecary Monoliths · Live</span>
        <span className="tabular-nums">{signalCount} Signals</span>
      </div>

      {/* Mobile (< 768px): Zero-Lag Editorial SVG/CSS Monolith Bar Stage (No WebGL) */}
      {isMobileView === true ? (
        <div
          className={`flex flex-col justify-end px-4 pt-12 pb-16 ${
            compact ? "min-h-[250px]" : "min-h-[270px]"
          }`}
        >
          {rankedReadouts.length > 0 ? (
            <div className="flex items-end justify-between gap-2 border-b border-[var(--border-hairline)] pb-2">
              {(() => {
                const maxPct = Math.max(...rankedReadouts.map((r) => r.sovPct), 1);
                return rankedReadouts.map((item) => {
                  const barH = Math.max(24, Math.round((item.sovPct / maxPct) * 124));
                  const isActive = displayReadout?.brand === item.brand;
                  return (
                    <button
                      key={item.brand}
                      type="button"
                      onClick={() => handleTogglePin(item.brand)}
                      className="flex flex-1 min-w-0 flex-col items-center justify-end gap-1.5 min-h-[44px] focus:outline-none"
                      aria-label={`${item.brand}: ${item.sovPct.toFixed(1)}% SoV`}
                    >
                      <span
                        className={`font-mono text-[9.5px] font-semibold tabular-nums ${
                          item.isTarget
                            ? isDark
                              ? "text-[#26C6C1]"
                              : "text-[#00767A]"
                            : isDark
                            ? "text-[#9DB3B6]"
                            : "text-[#475B5E]"
                        }`}
                      >
                        {item.sovPct.toFixed(0)}%
                      </span>
                      <div
                        className={`relative w-full max-w-[38px] rounded-t-md transition-all ${
                          isActive
                            ? isDark
                              ? "ring-2 ring-[#26C6C1]"
                              : "ring-2 ring-[#00767A]"
                            : ""
                        }`}
                        style={{
                          height: `${barH}px`,
                          backgroundColor: item.isTarget
                            ? isDark
                              ? "#008B8F"
                              : "#00767A"
                            : isDark
                            ? "#2B464C"
                            : "#6E8285",
                        }}
                      >
                        {/* Accent top bevel cap */}
                        <span
                          className="absolute inset-x-0 top-0 h-[3px] rounded-t-md"
                          style={{
                            backgroundColor: item.isTarget
                              ? isDark
                                ? "#3FE0D0"
                                : "#26C6C1"
                              : isDark
                              ? "#E8AC54"
                              : "#C5832B",
                          }}
                        />
                        {item.isTarget && (
                          <span
                            className="absolute inset-y-3 left-1/2 w-[2px] -translate-x-1/2 rounded-full opacity-90"
                            style={{ backgroundColor: isDark ? "#3FE0D0" : "#B3EBEB" }}
                          />
                        )}
                      </div>
                      <span
                        className={`w-full truncate text-center text-[9.5px] font-medium ${
                          item.isTarget
                            ? isDark
                              ? "text-[#F1F6F5]"
                              : "text-[#0E2023]"
                            : isDark
                            ? "text-[#6A8286]"
                            : "text-[#738588]"
                        }`}
                      >
                        {item.brand.split(" ")[0]}
                      </span>
                    </button>
                  );
                });
              })()}
            </div>
          ) : (
            <div className="py-16 text-center font-mono text-[10.5px] text-[var(--text-muted)]">
              Loading brand monoliths…
            </div>
          )}
        </div>
      ) : (
        /* Desktop (md+): Interactive Three.js WebGL Stage */
        <div
          ref={containerRef}
          className={
            compact
              ? "h-[320px] w-full touch-pan-y"
              : "h-[380px] lg:h-[440px] w-full touch-pan-y"
          }
        />
      )}

      {/* Always-Visible Bottom Readout & Minimal Hint */}
      <div className="pointer-events-none absolute bottom-3 left-3.5 right-3.5 z-10 flex flex-wrap items-end justify-between gap-2.5">
        {displayReadout ? (
          <div
            className={`pointer-events-auto flex items-center gap-2.5 rounded-md border px-2.5 py-1.5 shadow-sm transition-colors ${
              isDark
                ? "border-[#2C4A50] bg-[#0B1618]/95 text-[#F1F6F5]"
                : "border-[#0E2023]/15 bg-[#FFFFFF]/95 text-[#0E2023]"
            }`}
          >
            <button
              type="button"
              onClick={() => handleTogglePin(displayReadout.brand)}
              className="flex items-center gap-2 text-left"
              title={
                pinnedBrand === displayReadout.brand
                  ? "Unpin monolith"
                  : "Pin monolith readout"
              }
            >
              <span
                className="h-2 w-2 rounded-full shrink-0"
                style={{
                  backgroundColor: displayReadout.isTarget
                    ? isDark
                      ? "#26C6C1"
                      : "#00767A"
                    : isDark
                    ? "#E8AC54"
                    : "#C5832B",
                }}
              />
              <span className="text-[11.5px] font-semibold">
                {displayReadout.brand}
              </span>
              <span
                className={`font-mono text-[10.5px] tabular-nums ${
                  isDark ? "text-[#9DB3B6]" : "text-[#475B5E]"
                }`}
              >
                {displayReadout.sovPct.toFixed(1)}% SoV · #{displayReadout.rank}
              </span>
            </button>
            <span
              className={`hidden sm:inline border-l pl-2 font-mono text-[10px] tabular-nums ${
                isDark
                  ? "border-[#2C4A50] text-[#6A8286]"
                  : "border-[#0E2023]/15 text-[#738588]"
              }`}
            >
              {displayReadout.mentions}/{displayReadout.total} answers
            </span>
            <Link
              href={`/sov?brand=${encodeURIComponent(displayReadout.brand)}`}
              className={`inline-flex items-center gap-0.5 border-l pl-2 font-mono text-[10px] font-medium transition-colors ${
                isDark
                  ? "border-[#2C4A50] text-[#26C6C1] hover:text-[#F1F6F5]"
                  : "border-[#0E2023]/15 text-[#00767A] hover:text-[#0E2023]"
              }`}
              title={`Inspect ${displayReadout.brand} in Share of Voice`}
            >
              Audit <ArrowUpRight className="h-3 w-3" />
            </Link>
            {pinnedBrand === displayReadout.brand && (
              <span
                className={`rounded border px-1 py-0.5 font-mono text-[8.5px] uppercase tracking-[0.06em] ${
                  isDark
                    ? "border-[#26C6C1]/45 text-[#26C6C1]"
                    : "border-[#00767A]/35 text-[#00767A]"
                }`}
              >
                Pinned
              </span>
            )}
          </div>
        ) : (
          <span
            className={`font-mono text-[10px] tracking-[0.06em] ${
              isDark ? "text-[#6A8286]" : "text-[#475B5E]"
            }`}
          >
            {isDragging ? "Rotating…" : "Drag to rotate · Hover monoliths"}
          </span>
        )}

        <div
          className={`flex items-center gap-3 font-mono text-[9.5px] ${
            isDark ? "text-[#9DB3B6]" : "text-[#475B5E]"
          }`}
        >
          <span className="hidden md:inline">
            {isDragging ? "Rotating…" : "Drag to rotate · Click to pin"}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isDark ? "bg-[#26C6C1]" : "bg-[#00767A]"
              }`}
            />
            Height = SoV %
          </span>
        </div>
      </div>
    </div>
  );
}
