import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const radians = T.MathUtils.degToRad;
const mix = T.MathUtils.lerp;
const ramp = (p: number, a: number, b: number) => T.MathUtils.smoothstep(p, a, b);
type Point = [number, number, number];
type Shot = [number, Point, Point];

// Camera and focus are sampled from the same absolute scroll position in both directions.
const shots: Shot[] = [
  [0, [2.4, 1.9, 8.5], [-0.65, 0.85, 0]],
  [0.05, [0.76, 1.56, 4.1], [0, 1.02, 0]],
  [0.13, [0.83, 1.52, 4.85], [0, 1.04, 0]],
  [0.161, [-0.78, 1.88, 1.76], [-0.56, 1.59, 0.48]],
  [0.182, [0.33, 1.68, 4.4], [0, 1.16, 0.06]],
  [0.205, [0.45, 1.52, 4.85], [0, 1.3, 0]],
  [0.23, [0.64, 1.95, 5.08], [0, 1.54, 0.18]],
  [0.266, [1.15, 3.05, 4.45], [0, 2.52, 0.62]],
  [0.294, [-0.35, 3.17, 3.06], [-0.36, 2.77, 0.97]],
  [0.345, [-1.55, 3.28, 3.56], [-0.81, 2.78, 0.94]],
  [0.389, [-1.62, 3.27, 3.74], [-0.97, 2.78, 0.98]],
  [0.412, [3.5, 2.6, 4.1], [3.6, 2.28, 1]],
  [0.47, [6.25, 2.84, 2.64], [6.35, 2.2, 0.9]],
  [0.53, [9.46, 2.62, 2.92], [9.65, 2.28, 0.9]],
  [0.575, [12.78, 3.12, 5.55], [13.2, 2.12, 0.8]],
  [0.61, [15.35, 4.03, 5.1], [15.4, 1.58, 0.85]],
  [0.64, [15.9, 2.45, 7], [15.4, 2.1, 0.85]],
  [0.69, [15.4, 2.22, 7], [15.4, 2.14, 0.85]],
  [0.714, [15.4, 2.42, 6.37], [15.4, 2.34, 0.85]],
  [0.731, [15.88, 3.46, 2.16], [15.87, 3.42, 0.97]],
  [0.752, [15.88, 3.46, 2.16], [15.87, 3.42, 0.97]],
  [0.78, [15.4, 2.24, 7.5], [15.4, 2.14, 0.85]],
  [0.808, [15.4, 2.19, 9.4], [15.4, 2.14, 0.85]],
  [0.837, [15.49, 2.34, 10.32], [15.4, 1.93, 8.75]],
  [0.867, [15.62, 2.5, 10.8], [15.33, 1.76, 9.86]],
  [0.891, [15.67, 2.43, 11.38], [15.52, 1.8, 10.42]],
  [0.91, [15.43, 2.21, 12.58], [15.4, 2.16, 11.87]],
  [0.931, [16.04, 2.47, 14.23], [15.4, 2.15, 12]],
  [0.951, [17.02, 2.93, 16.28], [15.4, 2.12, 11.55]],
  [0.974, [16.6, 2.89, 15.77], [15.4, 2.12, 11.66]],
  [1, [15.94, 3.1, 20.64], [15.94, 1.66, 11.5]],
];
function curve(column: 1 | 2) {
  return new T.CatmullRomCurve3(
    shots.map((shot) => new T.Vector3(...shot[column])),
    false,
    'centripetal',
  );
}
const cameraPath = curve(1),
  focusPath = curve(2);
const assets = ['buds', 'coast', 'studio', 'neckband', 'phone', 'watch-interior', 'watch'] as const;
type Asset = (typeof assets)[number];

function freeModel(root: T.Object3D) {
  const materials = new Set<T.Material>(),
    textures = new Set<T.Texture>();
  root.traverse((node) => {
    if (!(node instanceof T.Mesh || node instanceof T.LineSegments)) return;
    node.geometry.dispose();
    for (const mat of Array.isArray(node.material) ? node.material : [node.material]) materials.add(mat);
  });
  for (const mat of materials) {
    for (const value of Object.values(mat)) if (value instanceof T.Texture) textures.add(value);
    mat.dispose();
  }
  for (const texture of textures) {
    texture.dispose();
    if (typeof ImageBitmap !== 'undefined' && texture.image instanceof ImageBitmap) texture.image.close();
  }
}

export async function createScene(
  host: HTMLElement,
  signal: AbortSignal,
  onLoad: (percent: number, label: string) => void,
  invalidate: () => void,
  onError: () => void,
) {
  const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.84;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(36, 1, 0.018, 130);
  const generator = new T.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const environment = generator.fromScene(room, 0.04);
  scene.environment = environment.texture;
  scene.environmentIntensity = 0.38;
  room.dispose();
  generator.dispose();
  const fill = new T.HemisphereLight(0xe4eeff, 0x302725, 0.55);
  const key = new T.DirectionalLight(0xfff0de, 2.24);
  key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 0.1, far: 24 });
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.normalBias = 0.006;
  key.shadow.bias = -0.00025;
  const rim = new T.DirectionalLight(0xff8d62, 2.65);
  scene.add(fill, key, key.target, rim, rim.target);
  const warmth = new T.PointLight(0xff8a43, 7, 5);
  warmth.position.set(15.3, 2.47, 9.2);
  scene.add(warmth);
  const faceReveal = { value: 1 };
  const models = new Map<Asset, T.Group>();
  const nodes = new Map<string, T.Object3D>();
  const rests = new Map<string, { pos: T.Vector3; rot: T.Euler; scale: T.Vector3 }>();
  const requests = new Map<Asset, Promise<void>>();
  const loader = new GLTFLoader();
  let disposed = false,
    width = 1,
    height = 1;
  let outline: T.Group | undefined;
  const outlineMat = new T.LineBasicMaterial({ color: 0xff9b63, transparent: true, opacity: 0.5 });
  const bg = new T.Color(),
    ink = new T.Color('#161b1f'),
    paper = new T.Color('#eeece5');
  const skyColor = new T.Color('#8196a1');
  const floor = new T.Mesh(
    new T.PlaneGeometry(200, 200),
    new T.MeshStandardMaterial({ color: paper, roughness: 0.69 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  floor.visible = false;
  scene.add(floor);
  const target = new T.Vector3(),
    eye = new T.Vector3(),
    v = new T.Vector3();
  const fog = new T.FogExp2(bg, 0.032);
  scene.background = bg;
  scene.fog = fog;
  const activeCameras = ['CameraMain', 'CameraUltra', 'CameraTele'];
  const highlight = new T.Mesh(
    new T.RingGeometry(0.165, 0.173, 80),
    new T.MeshBasicMaterial({ color: 0xff673a, side: T.DoubleSide }),
  );
  const physicalAnchor: Record<string, string> = {
    dial: 'SmartDial',
    tip: 'L_Tip',
    woofer: 'L_Woofer',
    tweeter: 'L_Tweeter',
    'camera-main': 'CameraMain',
    'camera-wide': 'CameraUltra',
    'camera-tele': 'CameraTele',
    glyph: 'GlyphMatrix',
  };
  const bt = new T.Mesh(
    new T.RingGeometry(1.0, 1.011, 80),
    new T.MeshBasicMaterial({
      color: 0xc2dcdf,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: T.DoubleSide,
    }),
  );
  bt.rotation.x = -Math.PI / 2;
  bt.position.set(15.4, 1.48, 0.85);
  bt.scale.set(1.84, 1, 1);
  scene.add(bt);

  async function fetchAsset(id: Asset) {
    const response = await fetch(`material/cmf/models/${id}.glb`, { signal });
    if (!response.ok) throw new Error(`${id}: ${response.status}`);
    const gltf = await loader.parseAsync(await response.arrayBuffer(), '');
    const group = gltf.scene;
    if (signal.aborted || disposed) {
      freeModel(group);
      return;
    }
    group.traverse((object) => {
      nodes.set(object.name, object);
      rests.set(object.name, {
        pos: object.position.clone(),
        rot: object.rotation.clone(),
        scale: object.scale.clone(),
      });
      if (object instanceof T.Mesh) {
        object.castShadow = id !== 'coast' && id !== 'studio' && id !== 'watch-interior';
        object.receiveShadow = id === 'coast' || id === 'studio';
        if (id === 'studio' && object.material instanceof T.MeshStandardMaterial) {
          object.material.color.multiplyScalar(0.45);
          object.material.envMapIntensity = 0.42;
        }
        if (
          ['FaceActivity', 'FacePulse'].includes(object.name) &&
          object.material instanceof T.MeshStandardMaterial
        ) {
          const image = object.material.map;
          const original = object.material;
          const display = new T.MeshBasicMaterial({ map: image, toneMapped: false });
          display.onBeforeCompile = (shader) => {
            shader.uniforms.uReveal = faceReveal;
            shader.fragmentShader =
              'uniform float uReveal;\n' +
              shader.fragmentShader.replace(
                '#include <map_fragment>',
                `
              #include <map_fragment>
              if (diffuseColor.r > .14 && diffuseColor.r > 2. * diffuseColor.g && vMapUv.x > uReveal) {
                diffuseColor.rgb = vec3(.022, .024, .026);
              }
            `,
              );
          };
          object.material = display;
          original.dispose();
        }
      }
    });
    if (id === 'buds') {
      const other = nodes.get('EarbudR')!;
      outline = new T.Group();
      outline.name = 'CompanionOutline';
      other.updateWorldMatrix(true, true);
      const inverse = other.matrixWorld.clone().invert();
      other.traverse((child) => {
        if (!(child instanceof T.Mesh) || child.geometry.attributes.position.count < 90) return;
        const lines = new T.LineSegments(new T.EdgesGeometry(child.geometry, 32), outlineMat);
        lines.applyMatrix4(inverse.clone().multiply(child.matrixWorld));
        outline!.add(lines);
      });
      other.add(outline);
      outline.visible = false;
    }
    group.visible = false;
    models.set(id, group);
    scene.add(group);
    invalidate();
  }
  function load(id: Asset) {
    if (!requests.has(id)) requests.set(id, fetchAsset(id));
    return requests.get(id)!;
  }
  function preload(ids: Asset[]) {
    for (const id of ids)
      if (!requests.has(id))
        void load(id).catch(() => {
          if (!signal.aborted && !disposed) onError();
        });
  }
  function visible(name: string, yes: boolean) {
    const object = nodes.get(name);
    if (object) object.visible = yes;
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    freeModel(scene);
    highlight.geometry.dispose();
    highlight.material.dispose();
    outlineMat.dispose();
    environment.dispose();
    key.shadow.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  }
  try {
    onLoad(8, 'Подготовка студийного света');
    let ready = 0;
    await Promise.all(
      (['buds', 'coast'] as Asset[]).map(async (id) => {
        await load(id);
        if (!signal.aborted) onLoad(8 + ++ready * 40, 'Модели кейса и побережья');
      }),
    );
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    host.append(renderer.domElement);
  } catch (error) {
    dispose();
    throw error;
  }

  function poseBuds(p: number, final: number) {
    const buds = models.get('buds')!;
    buds.visible = p < 0.414 || final > 0;
    if (!buds.visible) return;
    const lineup = final > 0;
    const release = lineup ? 0 : ramp(p, 0.216, 0.278);
    const open = lineup ? 0 : 0.7 * ramp(p, 0.183, 0.2) + 1.045 * ramp(p, 0.2, 0.231);
    nodes.get('LidHinge')!.rotation.x = -open;
    const unfold = lineup ? 0 : ramp(p, 0.269, 0.302);
    const depart = lineup ? 0 : ramp(p, 0.392, 0.412);
    buds.position.set(lineup ? 13.9 : -depart * 3.1, lineup ? 0.04 : -unfold * 2.7, lineup ? 11.8 : 0);
    buds.rotation.y = lineup ? 0.18 : 0;
    buds.scale.setScalar(lineup ? 0.62 : 1);
    const left = nodes.get('EarbudL')!,
      right = nodes.get('EarbudR')!;
    for (const [ear, isLeft] of [
      [left, true],
      [right, false],
    ] as const) {
      const rest = rests.get(ear.name)!;
      ear.position.copy(rest.pos);
      ear.position.x += release * (isLeft ? 0.2 : 0.56);
      ear.position.y += release * (isLeft ? 2.16 : 1.55) + unfold * 2.7;
      ear.position.z += release * (isLeft ? 1.0 : 0.38);
      ear.rotation.copy(rest.rot);
      ear.rotation.z = mix(rest.rot.z, isLeft ? 0.12 : -0.24, release);
      ear.rotation.y = (isLeft ? -0.52 : 0.62) * release;
    }
    for (const [part, distance, a, b] of [
      ['L_Tip', 1.33, 0.291, 0.375],
      ['L_Nozzle', 0.94, 0.311, 0.38],
      ['L_Woofer', 0.66, 0.319, 0.366],
      ['L_Tweeter', 0.32, 0.353, 0.389],
    ] as const)
      nodes.get(part)!.position.x = rests.get(part)!.pos.x - distance * (lineup ? 0 : ramp(p, a, b));
    if (outline) {
      const wire = unfold > 0.66;
      outline.visible = wire;
      for (const child of right.children) if (child !== outline) child.visible = !wire;
    }
    nodes.get('SmartDial')!.rotation.z = 0.62 * ramp(p, 0.145, 0.176) * (lineup ? 0 : 1);
  }
  function render(p: number, px: number, py: number, anchor?: string) {
    if (disposed) return;
    if (p >= 0.017) preload(['studio']);
    if (p >= 0.275) preload(['neckband', 'phone']);
    if (p >= 0.63) preload(['watch-interior', 'watch']);
    const end = ramp(p, 0.977, 0.999),
      compact = width / height < 0.92;
    const coast = models.get('coast')!,
      studio = models.get('studio'),
      neck = models.get('neckband');
    const phone = models.get('phone'),
      inside = models.get('watch-interior'),
      watch = models.get('watch');
    coast.visible = p < 0.112;
    const wave = nodes.get('Wave');
    if (wave) {
      wave.visible = p > 0.056;
      wave.scale.y = ramp(p, 0.056, 0.095);
      wave.position.z = rests.get('Wave')!.pos.z + 9 * ramp(p, 0.062, 0.113);
    }
    if (studio) {
      studio.visible = p >= 0.112 && p < 0.805 && end === 0;
      studio.position.x = p < 0.41 ? 0 : mix(0, 15.4, ramp(p, 0.41, 0.61));
    }
    poseBuds(p, end);
    if (neck) {
      neck.visible = (p > 0.387 && p < 0.628) || end > 0;
      visible('NeckbandProduct', end > 0);
      visible('NeckbandTracking', end === 0);
      neck.position.set(end ? 18.42 : 8, end ? 1.54 : 2.2, end ? 11.5 : 0.9);
      neck.scale.setScalar(end ? 0.75 : 1);
      neck.rotation.y = end ? -0.16 : 0;
    }
    if (phone) {
      phone.visible = (p > 0.542 && p < 0.827) || end > 0;
      phone.position.set(
        end ? 15.02 : 15.4,
        end ? 1.69 : mix(1.55, 2.14, ramp(p, 0.61, 0.64)),
        end ? 11.45 : 0.85,
      );
      phone.rotation.order = 'YXZ';
      const lift = ramp(p, 0.61, 0.643);
      phone.rotation.set(
        (1 - lift) * 1.13,
        Math.PI * (1 - lift + ramp(p, 0.643, 0.689)),
        (1 - lift) * 1.56,
        'YXZ',
      );
      if (end) phone.rotation.set(0, Math.PI - 0.09, 0);
      visible('GlyphPulse', p < 0.744 || end > 0);
      visible('GlyphRing', p >= 0.744 && !end);
      const active = p >= 0.684 && p < 0.717 ? activeCameras[p < 0.698 ? 0 : p < 0.709 ? 1 : 2] : undefined;
      highlight.visible = !!active;
      if (active) {
        nodes.get(active)?.add(highlight);
        highlight.position.z = 0.087;
      }
    }
    bt.visible = p > 0.589 && p < 0.624;
    bt.material.opacity = 0.7 * ramp(p, 0.589, 0.606) * (1 - ramp(p, 0.613, 0.624));
    if (inside) {
      inside.visible = p >= 0.785 && p < 0.91;
      inside.position.set(15.4, 1.74, 9.96);
    }
    if (watch) {
      watch.visible = p >= 0.905;
      watch.position.set(mix(15.4, 16.63, end), mix(2.15, 1.28, end), 12);
      watch.rotation.set(
        -0.05 * ramp(p, 0.917, 0.951),
        -0.12 * ramp(p, 0.915, 0.951),
        -0.12 * ramp(p, 0.924, 0.95),
      );
      watch.scale.setScalar(mix(1, 0.82, end));
      const hand = nodes.get('MinuteHand');
      if (hand) {
        hand.visible = p < 0.957 || end > 0;
        hand.rotation.z = -0.41 - 0.34 * ramp(p, 0.93, 0.955);
      }
      faceReveal.value =
        p < 0.97 ? mix(0.12, 0.89, ramp(p, 0.957, 0.966)) : mix(0.07, 0.94, ramp(p, 0.97, 0.977));
      visible('FaceTime', p < 0.957 || end > 0);
      visible('FaceActivity', p >= 0.957 && p < 0.97);
      visible('FacePulse', p >= 0.97 && end === 0);
    }
    const needed: Asset =
      p < 0.112
        ? 'coast'
        : p < 0.397
          ? 'studio'
          : p < 0.56
            ? 'neckband'
            : p < 0.785
              ? 'phone'
              : p < 0.91
                ? 'watch-interior'
                : 'watch';
    host.parentElement?.toggleAttribute('data-awaiting-model', !models.has(needed));
    floor.visible = end > 0;
    floor.material.color.copy(ink).lerp(paper, end);
    bg.copy(coast.visible ? skyColor : ink).lerp(paper, end);
    fog.color.copy(bg);
    fog.density = coast.visible ? 0.026 : end ? 0.022 : 0.038;
    let index = shots.findIndex((shot) => p <= shot[0]);
    index = index < 0 ? shots.length - 1 : Math.max(1, index);
    const u =
      (index -
        1 +
        T.MathUtils.clamp((p - shots[index - 1][0]) / (shots[index][0] - shots[index - 1][0]), 0, 1)) /
      (shots.length - 1);
    cameraPath.getPoint(u, eye);
    focusPath.getPoint(u, target);
    // Keep portrait macro shots legible and fit all four products in the final frame.
    if (compact) {
      const fit = Math.max(
        1,
        (0.88 + 0.48 * ramp(p, 0.282, 0.312) * (1 - ramp(p, 0.39, 0.41))) / camera.aspect,
      );
      eye
        .sub(target)
        .multiplyScalar(mix(fit, Math.max(fit, 1.18 / camera.aspect), end))
        .add(target);
      eye.x += end * 0.44;
      target.x += end * 0.44;
      target.y -= end * 0.2;
    } else {
      target.x -= end * 1.06;
      eye.x -= end * 1.06;
    }
    const distance = eye.distanceTo(target);
    eye.x -= px * distance * 0.026;
    eye.y -= py * distance * 0.022;
    target.x -= px * distance * 0.006;
    target.y -= py * distance * 0.005;
    camera.position.copy(eye);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    key.target.position.copy(target);
    key.position.copy(target).add(v.set(-3.2, 5.8, 4.6));
    rim.target.position.copy(target);
    rim.position.copy(target).add(v.set(3.2, 2.5, -4));
    warmth.visible = p >= 0.785 && p < 0.91;
    const darkInterior = ramp(p, 0.782, 0.813) * (1 - ramp(p, 0.897, 0.912));
    key.intensity = mix(2.24, 0.46, darkInterior);
    fill.intensity = mix(0.55, 0.14, darkInterior);
    scene.environmentIntensity = mix(0.38, 0.16, darkInterior);
    warmth.intensity = 2.7;
    renderer.render(scene, camera);
    const part = anchor && nodes.get(physicalAnchor[anchor]);
    if (part) {
      part.getWorldPosition(v).project(camera);
      if (v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1)
        return [((v.x + 1) * width) / 2, ((1 - v.y) * height) / 2] as const;
    }
  }
  return {
    canvas: renderer.domElement,
    render,
    dispose,
    resize(w: number, h: number) {
      width = w;
      height = h;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, w < 650 ? 1.5 : 1.8));
      renderer.setSize(w, h, false);
    },
    async prepare() {
      render(0, 0, 0);
      await renderer.compileAsync(scene, camera);
      preload(['studio']);
    },
  };
}
