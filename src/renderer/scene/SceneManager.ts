import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { DEFAULT_SCENE_EXTENT_FM } from '../../shared/constants';
import { declutterLabels } from './labelLayout';

function createBackdropTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const g = ctx.createRadialGradient(size * 0.5, size * 0.46, size * 0.04, size * 0.5, size * 0.5, size * 0.72);
  g.addColorStop(0, '#131936');
  g.addColorStop(0.55, '#0b0e21');
  g.addColorStop(1, '#060712');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class SceneManager {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  labelRenderer: CSS2DRenderer;
  controls: OrbitControls;
  private container: HTMLElement;
  private axes: THREE.AxesHelper;
  private lastExtent = DEFAULT_SCENE_EXTENT_FM;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private bloomEnabled = true;

  constructor(container: HTMLElement) {
    this.container = container;

    this.scene = new THREE.Scene();
    this.scene.background = createBackdropTexture() ?? new THREE.Color(0x0a0a1a);

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(60, w / h, 1, 1);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    container.appendChild(this.renderer.domElement);

    this.labelRenderer = new CSS2DRenderer();
    this.labelRenderer.setSize(w, h);
    this.labelRenderer.domElement.style.position = 'absolute';
    this.labelRenderer.domElement.style.top = '0';
    this.labelRenderer.domElement.style.pointerEvents = 'none';
    container.appendChild(this.labelRenderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.05;

    // 3-point scientific lighting: hemisphere sky/ground fill + warm key + cool rim separation.
    const hemi = new THREE.HemisphereLight(0x88b0e8, 0x161b34, 0.72);
    this.scene.add(hemi);
    const key = new THREE.DirectionalLight(0xfff6ea, 1.35);
    key.position.set(1.2, 1.4, 1.0);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x5599ff, 0.72);
    rim.position.set(-1.4, 0.6, -1.2);
    this.scene.add(rim);

    // Subtle thresholded bloom via Three.js built-in EffectComposer (degrades cleanly if unavailable).
    try {
      const composer = new EffectComposer(this.renderer);
      composer.setSize(w, h);
      composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      composer.addPass(new RenderPass(this.scene, this.camera));
      const bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.34, 0.45, 0.72);
      composer.addPass(bloom);
      composer.addPass(new OutputPass());
      this.composer = composer;
      this.bloomPass = bloom;
    } catch {
      this.composer = null;
      this.bloomPass = null;
      this.bloomEnabled = false;
    }

    // Unit length, scaled to the framed extent in frame().
    this.axes = new THREE.AxesHelper(1);
    this.scene.add(this.axes);

    this.frame(DEFAULT_SCENE_EXTENT_FM);

    window.addEventListener('resize', () => this.onResize());
  }

  /** Enables or disables thresholded bloom post-processing. */
  setBloomEnabled(enabled: boolean): void {
    this.bloomEnabled = enabled && this.composer !== null;
  }

  isBloomEnabled(): boolean {
    return this.bloomEnabled;
  }

  /** Points the camera at the origin from far enough away to see a sphere of `extent` fm. */
  frame(extent: number): void {
    this.lastExtent = extent;
    const halfFov = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const distance = (extent / Math.sin(halfFov)) * 1.1;
    this.camera.position.set(1, 0.75, 1).normalize().multiplyScalar(distance);
    this.camera.near = distance / 1e5; // lets you zoom in close to the nucleus
    this.camera.far = distance * 100;
    this.camera.updateProjectionMatrix();
    this.controls.target.set(0, 0, 0);
    this.controls.update();
    this.axes.scale.setScalar(extent * 1.2);
  }

  /** Returns the camera to its framed starting view for the current scenario. */
  resetCamera(): void {
    this.frame(this.lastExtent);
  }

  /** Shows or hides the world coordinate axes helper (hidden in Scale Explorer). */
  setAxesVisible(visible: boolean): void {
    this.axes.visible = visible;
  }

  /** Recomputes renderer size and camera aspect after layout changes (e.g. toggling toolbar). */
  resize(): void {
    this.onResize();
  }

  /** World distance in fm per CSS pixel at the camera's orbit target. */
  fmPerPixel(): number {
    const h = this.container.clientHeight;
    if (h <= 0) return 0;
    const dist = this.camera.position.distanceTo(this.controls.target);
    const halfFov = THREE.MathUtils.degToRad(this.camera.fov / 2);
    return (2 * dist * Math.tan(halfFov)) / h;
  }

  private onResize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.labelRenderer.setSize(w, h);
    if (this.composer) {
      this.composer.setSize(w, h);
      this.bloomPass?.resolution.set(w, h);
    }
  }

  render(): void {
    this.controls.update();
    if (this.bloomEnabled && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    this.labelRenderer.render(this.scene, this.camera);
    declutterLabels(this.labelRenderer.domElement);
  }
}
