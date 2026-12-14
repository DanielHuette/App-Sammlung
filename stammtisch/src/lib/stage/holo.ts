import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';
import aiPaths from './ai-paths.json';

export const RENDER_FRAME = { width: 2528, height: 1696 } as const;
export const RENDER_REGION = { x: 790, y: 200, width: 950, height: 900 } as const;

const CAMERA = { azimuthDeg: -18, elevationDeg: 36, distance: 2.75, fovDeg: 34, lookY: 0.35 } as const;
const SPIN_RAD_PER_S = (2 * Math.PI) / 12;
const LENS_Y = 0.062;
const FRAME_INTERVAL_MS = 1000 / 30;

export interface HologramLayers {
  solid: HTMLCanvasElement;
  glow: HTMLCanvasElement;
}

export interface HologramCallbacks {
  onTooSlow(): void;
}

function buildLetters(material: THREE.Material, edge: THREE.Material, groove: THREE.Material): THREE.Group {
  const emblem = new THREE.Group();
  const block = aiPaths.AI;
  const size = 0.3;
  const scale = size / block.upem;
  const depth = 0.1;
  const totalWidth = block.width * scale;
  const loader = new SVGLoader();
  const solid = (geometry: THREE.BufferGeometry, mat: THREE.Material) => {
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData['ownMaterial'] = mat;
    return mesh;
  };
  for (const glyph of block.glyphs) {
    const svg = loader.parse(`<svg xmlns="http://www.w3.org/2000/svg"><path d="${glyph.d}"/></svg>`);
    const shapes = svg.paths.flatMap((path) => SVGLoader.createShapes(path));
    const x = -totalWidth / 2 + glyph.x * scale;
    for (const shape of shapes) {
      const body = solid(new THREE.ExtrudeGeometry(shape, {
        depth: depth / scale, bevelEnabled: true, bevelThickness: 0.012 / scale, bevelSize: 0.01 / scale, bevelSegments: 5, curveSegments: 16,
      }), material);
      body.scale.setScalar(scale);
      body.position.set(x, 0, -depth / 2);
      emblem.add(body);
      for (const z of [depth / 2 + 0.002, -depth / 2 - 0.012]) {
        const front = z > 0;
        const rim = solid(new THREE.ExtrudeGeometry(shape, {
          depth: 0.01 / scale, bevelEnabled: true, bevelThickness: 0.006 / scale, bevelSize: 0.008 / scale, bevelSegments: 4, curveSegments: 16,
        }), edge);
        rim.scale.setScalar(scale);
        rim.position.set(x, 0, z);
        emblem.add(rim);
        const line = solid(new THREE.ExtrudeGeometry(shape, {
          depth: 0.011 / scale, bevelEnabled: true, bevelThickness: 0.001 / scale, bevelSize: 0.0045 / scale, bevelSegments: 1, curveSegments: 16,
        }), groove);
        line.scale.setScalar(scale);
        line.position.set(x, 0, z + (front ? 0.01 : -0.0135));
        emblem.add(line);
        const inner = solid(new THREE.ExtrudeGeometry(shape, { depth: 0.012 / scale, bevelEnabled: false, curveSegments: 16 }), material);
        inner.scale.set(0.999 * scale, 0.999 * scale, scale);
        inner.position.set(x + 0.0015, 0.0015, z + (front ? 0.013 : -0.016));
        emblem.add(inner);
      }
    }
  }
  const glow = new THREE.PointLight(0xffc070, 3, 1.5, 2);
  glow.position.set(0, (block.cap * scale) / 2, 0);
  emblem.add(glow);
  return emblem;
}

function buildCone(): { cone: THREE.Mesh; material: THREE.ShaderMaterial } {
  const height = 0.78;
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color(0xffb060) }, uTime: { value: 0 } },
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main(){ vUv=uv; vN=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.0); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uTime; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main(){ float h=vUv.y; float fade=pow(1.0-h,1.1)*0.85+0.12; float nv=abs(dot(normalize(vN),normalize(vV)));
      float edge=0.42+0.58*pow(1.0-nv,1.4); float flick=0.92+0.08*sin(uTime*7.33+h*20.0);
      gl_FragColor=vec4(uColor, fade*edge*flick*0.95); }`,
  });
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.03, height, 64, 1, true), material);
  cone.position.y = LENS_Y + height / 2;
  return { cone, material };
}

export class HologramRenderer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly emblem: THREE.Group;
  private readonly cone: THREE.Mesh;
  private readonly coneMaterial: THREE.ShaderMaterial;
  private readonly black = new THREE.MeshBasicMaterial({ color: 0x000000 });
  private readonly glowContext: CanvasRenderingContext2D;
  private frameHandle = 0;
  private lastFrame = 0;
  private startTime = performance.now();
  private slowFrames: number[] = [];
  private disposed = false;

  readonly lensInFrame: { x: number; y: number };

  constructor(private readonly layers: HologramLayers, private readonly callbacks: HologramCallbacks) {
    const context = layers.glow.getContext('2d');
    if (!context) throw new Error('2D-Zeichenfläche nicht verfügbar');
    this.glowContext = context;
    this.renderer = new THREE.WebGLRenderer({ canvas: layers.solid, antialias: true, alpha: true, powerPreference: 'low-power' });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    layers.solid.addEventListener('webglcontextlost', this.handleContextLost);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.9;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(CAMERA.fovDeg, RENDER_FRAME.width / RENDER_FRAME.height, 0.05, 100);
    const az = THREE.MathUtils.degToRad(CAMERA.azimuthDeg);
    const el = THREE.MathUtils.degToRad(CAMERA.elevationDeg);
    this.camera.position.set(
      Math.sin(az) * Math.cos(el) * CAMERA.distance,
      Math.sin(el) * CAMERA.distance + CAMERA.lookY,
      Math.cos(az) * Math.cos(el) * CAMERA.distance,
    );
    this.camera.lookAt(0, CAMERA.lookY, 0);
    this.camera.updateMatrixWorld();
    const lens = new THREE.Vector3(0, LENS_Y, 0).project(this.camera);
    this.lensInFrame = { x: ((lens.x + 1) / 2) * RENDER_FRAME.width, y: ((1 - lens.y) / 2) * RENDER_FRAME.height };
    this.camera.setViewOffset(RENDER_FRAME.width, RENDER_FRAME.height, RENDER_REGION.x, RENDER_REGION.y, RENDER_REGION.width, RENDER_REGION.height);
    this.camera.aspect = RENDER_REGION.width / RENDER_REGION.height;
    this.camera.updateProjectionMatrix();

    this.addLights();
    const letterMaterial = new THREE.MeshPhysicalMaterial({
      color: 0x5e4418, metalness: 1, roughness: 0.2, anisotropy: 0.5, clearcoat: 0.9, clearcoatRoughness: 0.08, emissive: 0x5a2e08, emissiveIntensity: 0.45,
    });
    const edgeMaterial = new THREE.MeshPhysicalMaterial({ color: 0x0e0a05, metalness: 0.9, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.06 });
    const grooveMaterial = new THREE.MeshPhysicalMaterial({
      color: 0xffe08a, metalness: 1, roughness: 0.1, clearcoat: 1, emissive: 0x8a5010, emissiveIntensity: 0.5,
    });
    this.emblem = buildLetters(letterMaterial, edgeMaterial, grooveMaterial);
    this.scene.add(this.emblem);
    const { cone, material } = buildCone();
    this.cone = cone;
    this.coneMaterial = material;
    this.scene.add(cone);
  }

  private addLights(): void {
    const key = new THREE.SpotLight(0xffd2a0, 18, 20, 0.6, 0.6, 1.2);
    key.position.set(-1.6, 2.6, 1.2);
    key.target.position.set(0, 0.6, 0);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.radius = 8;
    key.shadow.bias = -0.0008;
    key.shadow.normalBias = 0.02;
    const fill = new THREE.DirectionalLight(0xb8c8d8, 0.15);
    fill.position.set(2, 1.5, -2);
    const rim = new THREE.DirectionalLight(0xcfe3ff, 1.6);
    rim.position.set(0.8, 1.2, -1.6);
    const lensLight = new THREE.PointLight(0xffb050, 55, 1.4, 2);
    lensLight.position.y = 0.12;
    this.scene.add(key, key.target, fill, rim, new THREE.AmbientLight(0xffe0c0, 0.12), lensLight);
  }

  setPixelSize(width: number, height: number): void {
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.layers.glow.width = width;
    this.layers.glow.height = height;
    this.renderFrame((performance.now() - this.startTime) / 1000);
  }

  start(): void {
    if (this.frameHandle || this.disposed) return;
    const loop = (now: number) => {
      this.frameHandle = requestAnimationFrame(loop);
      if (now - this.lastFrame < FRAME_INTERVAL_MS) return;
      const started = performance.now();
      this.lastFrame = now;
      this.renderFrame((now - this.startTime) / 1000);
      this.watchSpeed(performance.now() - started);
    };
    this.frameHandle = requestAnimationFrame(loop);
  }

  stop(): void {
    cancelAnimationFrame(this.frameHandle);
    this.frameHandle = 0;
  }

  renderFrame(t: number): void {
    this.emblem.rotation.y = t * SPIN_RAD_PER_S;
    this.emblem.position.y = LENS_Y + 0.5 + 0.012 * Math.sin(t * SPIN_RAD_PER_S * 2);
    this.coneMaterial.uniforms['uTime']!.value = t;

    this.cone.visible = true;
    this.setLetterMaterial(true);
    this.renderer.setClearColor(0x000000, 1);
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.render(this.scene, this.camera);
    const { width, height } = this.layers.glow;
    this.glowContext.clearRect(0, 0, width, height);
    this.glowContext.drawImage(this.layers.solid, 0, 0, width, height);

    this.cone.visible = false;
    this.setLetterMaterial(false);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.shadowMap.autoUpdate = true;
    this.renderer.render(this.scene, this.camera);
  }

  private setLetterMaterial(masked: boolean): void {
    this.emblem.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.material = masked ? this.black : (object.userData['ownMaterial'] as THREE.Material);
      }
    });
  }

  private watchSpeed(durationMs: number): void {
    if (this.slowFrames.length >= 45) return;
    this.slowFrames.push(durationMs);
    if (this.slowFrames.length === 45) {
      const sorted = [...this.slowFrames].sort((a, b) => a - b);
      if ((sorted[22] ?? 0) > 40) this.callbacks.onTooSlow();
    }
  }

  private readonly handleContextLost = (event: Event): void => {
    event.preventDefault();
    this.callbacks.onTooSlow();
  };

  dispose(): void {
    this.disposed = true;
    this.stop();
    this.layers.solid.removeEventListener('webglcontextlost', this.handleContextLost);
    this.scene.traverse((object) => {
      if (object instanceof THREE.Mesh) object.geometry.dispose();
    });
    this.renderer.dispose();
  }
}
