import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { makeSurfTransition, prepareCoast } from './coast';
import { budParts, budsExplodeEnd, budsExplodeStart, coastEnd, neckStudioCut, neckStudioFadeEnd } from './chapters';
import { prepareNeckbandDynamics } from './neckband-dynamics';
import { makeNeckbandHandoff, poseNeckbandFlight, windowStudioX, shadeWindowStudio } from './neckband-flight';
import { acousticShellMaterial, findSurface, prepareEarbudDrawing } from './earbud-drawing';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const radians = T.MathUtils.degToRad;
const mix = T.MathUtils.lerp;
const ramp = (p: number, a: number, b: number) => T.MathUtils.smoothstep(p, a, b);
type Point = [number, number, number];
type Shot = [number, Point, Point];

// Camera and focus are sampled from the same absolute scroll position in both directions.
const shots: Shot[] = [
  [0, [.15, 1.14, 5.08], [.30, .72, -.12]],
  [.05, [.05, 1.01, 4.73], [.33, .71, -.28]],
  [.087, [-.12, .91, 4.48], [.26, .64, -.20]],
  [coastEnd, [-1.25, 1.10, 5.48], [0, 1.05, 0]],
  [0.13, [-1.34, 1.1, 5.48], [0, 1.05, 0]],
  [0.161, [-1.13, 1.81, 2.12], [-0.59, 1.61, 0.46]],
  [0.182, [0.33, 1.68, 4.4], [0, 1.16, 0.06]],
  [0.205, [-0.25, 1.48, 5.35], [0, 1.20, 0]],
  [0.23, [-0.08, 1.94, 5.40], [0, 1.28, 0.14]],
  [0.266, [.53, 2.87, 5.87], [0, 2.26, 0.56]],
  [.294, [-.78, 3.40, 5.80], [-.51, 2.71, .86]],
  [.345, [-1.45, 3.44, 6.10], [-.70, 2.66, .89]],
  [.392, [-1.51, 3.42, 6.16], [-.79, 2.65, .90]],
  [budsExplodeEnd, [-1.38, 3.36, 6.12], [-.56, 2.59, .93]],
  [.437, [-1.25, 3.40, 6.46], [-.56, 2.64, .90]],
  [.584, [windowStudioX + .16, 3.36, 9.10], [windowStudioX, 2.62, -.30]],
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
const assets = ['buds', 'coast', 'studio', 'neckband-studio', 'neckband', 'phone', 'watch-interior', 'watch'] as const;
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
  // Broad reflection cards shape the aluminium dial and the glossy ear housings.
  // Bake them once and assign the resulting environment only to the Buds materials.
  const cards = new T.Scene();
  cards.background = new T.Color().setRGB(.12, .13, .14);
  function card(position: Point, size: [number, number], radiance: number, tilt = 0, map: T.Texture | null = null) {
    const panel = new T.Mesh(
      new T.PlaneGeometry(...size),
      new T.MeshBasicMaterial({ color: new T.Color().setScalar(radiance), map, toneMapped: false }),
    );
    panel.position.set(...position);
    panel.lookAt(0, 0, 0);
    panel.rotateZ(tilt);
    cards.add(panel);
  }
  card([-3.1, 4.2, 3.0], [4.8, 3.3], 3.1);
  // A black flag across the front diffusion panel gives the silver face a broad diagonal reflection.
  const diffusionData = new Uint8Array(128 * 128 * 4);
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      const brightness = Math.round(8 + 247 * ramp((x - .68 * y) / 127, -.02, .38));
      diffusionData.set([brightness, brightness, brightness, 255], (y * 128 + x) * 4);
    }
  }
  const diffusion = new T.DataTexture(diffusionData, 128, 128);
  diffusion.magFilter = T.LinearFilter;
  diffusion.minFilter = T.LinearFilter;
  diffusion.needsUpdate = true;
  card([1.10, .25, 3.8], [5.4, 4.7], 2.2, 0, diffusion);
  card([3.2, 2.8, -2.4], [1.35, 4.0], 3.2);
  card([-1.2, -.8, -3.2], [4.3, 2.25], .95);
  const budsEnvironment = generator.fromScene(cards, .055);
  freeModel(cards);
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
  const neutralRim = new T.Color(0xfff8ee);
  const faceReveal = { value: 1 };
  const dialFlag = { value: 0 };
  const surfClock = { value: 0 };
  const surfAdvance = { value: 0 };
  const surfTransition = makeSurfTransition();
  const neckbandHandoff = makeNeckbandHandoff();
  const windowKey = new T.Color(0xffe6cc);
  const windowBounce = new T.Color(0xdceafb);
  const windowBackdrop = new T.Color('#8499ad');
  const windowMaterials = new Set<T.MeshStandardMaterial>();
  const sunset = new T.Color(0xffc694);
  const shoreKey = new T.Color(0xffe6c8);
  const studioKey = new T.Color(0xfff0de);
  const models = new Map<Asset, T.Group>();
  const nodes = new Map<string, T.Object3D>();
  const rests = new Map<string, { pos: T.Vector3; rot: T.Euler; scale: T.Vector3 }>();
  const requests = new Map<Asset, Promise<void>>();
  const loader = new GLTFLoader();
  let disposed = false,
    width = 1,
    height = 1;
  let drawCompanion: ReturnType<typeof prepareEarbudDrawing> | undefined;
  let shellAnchor: T.Mesh | undefined;
  let deformNeckband: ReturnType<typeof prepareNeckbandDynamics> | undefined;
  const studioMaterials = new Set<T.MeshStandardMaterial>();
  let lastShadowProgress: number | undefined;
  const bg = new T.Color(),
    ink = new T.Color('#161b1f'),
    paper = new T.Color('#eeece5');
  const skyColor = new T.Color('#8196a1');
  const whiteStudio = new T.Color('#fcfcfb');
  const floor = new T.Mesh(
    new T.PlaneGeometry(200, 200),
    new T.MeshStandardMaterial({ color: paper, roughness: 0.69 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  floor.visible = false;
  scene.add(floor);
  // A finite soft contact shadow grounds the case on the seamless product sweep.
  const contactCanvas = document.createElement('canvas');
  contactCanvas.width = 256;
  contactCanvas.height = 128;
  const contactContext = contactCanvas.getContext('2d')!;
  contactContext.scale(128, 64);
  const contactGradient = contactContext.createRadialGradient(1, 1, 0, 1, 1, 1);
  contactGradient.addColorStop(0, 'rgba(24,22,22,.55)');
  contactGradient.addColorStop(.42, 'rgba(24,22,22,.32)');
  contactGradient.addColorStop(1, 'rgba(24,22,22,0)');
  contactContext.fillStyle = contactGradient;
  contactContext.fillRect(0, 0, 2, 2);
  const contact = new T.Mesh(
    new T.PlaneGeometry(3.9, 1.40),
    new T.MeshBasicMaterial({
      map: new T.CanvasTexture(contactCanvas), transparent: true, depthWrite: false, toneMapped: false,
    }),
  );
  contact.rotation.x = -Math.PI / 2;
  contact.position.set(.03, -.003, .03);
  scene.add(contact);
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
    ...Object.fromEntries(budParts.map(({ anchor, node }) => [anchor, node])),
    'camera-main': 'CameraMain',
    'camera-wide': 'CameraUltra',
    'camera-tele': 'CameraTele',
    glyph: 'GlyphMatrix',
  };
  const partBounds = new T.Box3();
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
        object.castShadow = id === 'coast' ? object.name === 'ShorePebbles'
          : id !== 'studio' && id !== 'neckband-studio' && id !== 'watch-interior';
        object.receiveShadow = id === 'coast' || id === 'studio' || id === 'buds';
        if (id === 'buds' && object.material instanceof T.MeshStandardMaterial) {
          object.material.envMap = budsEnvironment.texture;
          object.material.envMapIntensity = .88;
          if (object.material.name === 'Smart Dial • satin aluminium') {
            // The dark edge of the studio diffusion frame is close to the product.
            // Intersect the actual reflected ray with its plane, preserving parallax in macro.
            object.material.onBeforeCompile = (shader) => {
              shader.uniforms.uDialFlag = dialFlag;
              shader.fragmentShader = 'uniform float uDialFlag;\n' + shader.fragmentShader.replace(
                '#include <lights_fragment_end>',
                `#include <lights_fragment_end>
                 if (uDialFlag > 0.) {
                   vec3 surface = cameraPosition - transpose(mat3(viewMatrix)) * vViewPosition;
                   vec3 ray = inverseTransformDirection(reflect(-geometryViewDir, normal), viewMatrix);
                   float travel = (2.75 - surface.z) / max(ray.z, .001);
                   vec2 onFrame = surface.xy + travel * ray.xy - vec2(-.04, 1.55);
                   float coverage = 1. - smoothstep(1.7, 2.15, max(abs(onFrame.x), abs(onFrame.y)));
                   float flag = smoothstep(-.40, .72, dot(onFrame, vec2(.82, .58)));
                   if (ray.z > 0. && travel > 0.) {
                     reflectedLight.indirectSpecular *= 1. - .82 * uDialFlag * coverage * flag;
                   }
                 }`,
              );
            };
          }
        }
        if (id === 'neckband-studio' && object.material instanceof T.MeshStandardMaterial) {
          windowMaterials.add(object.material);
          shadeWindowStudio(object.material,
            object.name === 'LoftSweep' || object.material.name === 'Floor • honed blue limestone');
          object.material.fog = false;
        }
        if (id === 'studio' && object.material instanceof T.MeshStandardMaterial) {
          object.material.color.multiplyScalar(0.45);
          object.material.envMapIntensity = 0.42;
          object.material.transparent = true;
          studioMaterials.add(object.material);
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
    if (id === 'neckband') deformNeckband = prepareNeckbandDynamics(group);
    if (id === 'neckband-studio') group.position.x = windowStudioX;
    if (id === 'coast') prepareCoast(group, surfClock, surfAdvance);
    if (id === 'buds') {
      drawCompanion = prepareEarbudDrawing(nodes.get('EarbudR')!);
      shellAnchor = findSurface(nodes.get('L_Body')!, acousticShellMaterial);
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
    surfTransition.dispose();
    neckbandHandoff.dispose();
    environment.dispose();
    budsEnvironment.dispose();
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

  function poseBuds(p: number, final: number, compact: boolean) {
    const buds = models.get('buds')!;
    buds.visible = p < neckStudioCut || final > 0;
    if (!buds.visible) return;
    const lineup = final > 0;
    const onShore = p < coastEnd;
    const release = lineup ? 0 : ramp(p, 0.230, 0.278);
    const open = lineup ? 0 : 0.7 * ramp(p, 0.183, 0.2) + .95 * ramp(p, 0.2, 0.231);
    nodes.get('LidHinge')!.rotation.x = -open;
    const unfold = lineup ? 0 : ramp(p, 0.269, 0.302);
    const depart = lineup ? 0 : ramp(p, .429, neckStudioCut);
    buds.position.set(lineup ? 13.9 : -depart * 3.1, lineup ? 0.04 : -unfold * 4.55, lineup ? 11.8 : 0);
    buds.rotation.y = lineup ? 0.18 : 0;
    buds.scale.setScalar(lineup ? 0.62 : 1);
    if (onShore) {
      buds.position.set(-.12, .013, .19);
      buds.rotation.y = radians(-13);
      buds.scale.setScalar(.57);
    }
    const left = nodes.get('EarbudL')!,
      right = nodes.get('EarbudR')!;
    for (const [ear, isLeft] of [
      [left, true],
      [right, false],
    ] as const) {
      const rest = rests.get(ear.name)!;
      ear.position.copy(rest.pos);
      ear.position.x += release * (isLeft ? 0.09 : 0.53);
      ear.position.y += release * (isLeft ? 2.15 : 1.63) + unfold * 4.55;
      // Move out of the moulded pocket and past the lip before rising over the open lid.
      const clearance = lineup ? 0 : 1.85 * ramp(p, .231, .249) * (1 - ramp(p, .261, .285));
      ear.position.z += clearance + release * (isLeft ? 1.0 : .58);
      ear.rotation.copy(rest.rot);
      ear.scale.copy(rest.scale);
      ear.rotation.z = mix(rest.rot.z, isLeft ? 0.12 : -0.24, release);
      ear.rotation.y = (isLeft ? mix(1.04, -.12, unfold) : -.51) * release;
      if (onShore) {
        ear.position.set(isLeft ? -.74 : .73, isLeft ? .778 : 1.079, isLeft ? .48 : .56);
        ear.rotation.set(0, radians(isLeft ? -39 : 18), radians(isLeft ? 57 : 15));
      }
    }
    for (const part of budParts) {
      const from = 'moveFrom' in part ? part.moveFrom : part.start - .004;
      const travel = lineup ? 0 : ramp(p, from, part.stop);
      nodes.get(part.node)!.position.x = rests.get(part.node)!.pos.x + part.offset * travel;
    }
    const drawing = !lineup && p >= budsExplodeStart && p < neckStudioCut;
    const drawingPose = lineup ? 0 : ramp(p, .281, .312);
    right.position.x += drawingPose * (compact ? -.51 : .56);
    right.position.y -= drawingPose * (compact ? 1.37 : .06);
    right.rotation.y -= drawingPose * .34;
    right.scale.multiplyScalar(1 - drawingPose * (compact ? .17 : .03));
    for (const part of right.children) part.visible = !drawing;
    nodes.get('SmartDial')!.rotation.z = 0.62 * ramp(p, 0.145, 0.176) * (lineup ? 0 : 1);
  }
  function render(p: number, px: number, py: number, anchor?: string, surfTime = 0) {
    if (disposed) return;
    if (p >= 0.017) preload(['studio']);
    if (p >= .268) preload(['neckband', 'neckband-studio', 'phone']);
    if (p >= 0.63) preload(['watch-interior', 'watch']);
    const productLight = p < neckStudioCut ? ramp(p, .104, .122) : 0;
    const windowLight = p < neckStudioCut ? 0 : 1 - ramp(p, .613, neckStudioFadeEnd);
    dialFlag.value = productLight;
    const end = ramp(p, 0.977, 0.999),
      compact = width / height < 0.92;
    const coast = models.get('coast')!,
      studio = models.get('studio'),
      windowStudio = models.get('neckband-studio'),
      neck = models.get('neckband');
    const phone = models.get('phone'),
      inside = models.get('watch-interior'),
      watch = models.get('watch');
    coast.visible = p < coastEnd;
    surfClock.value = surfTime;
    surfAdvance.value = ramp(p, .054, coastEnd);
    if (studio) {
      const graphite = (1 - productLight) * (1 - windowLight);
      studio.visible = p >= coastEnd && p < .805 && end === 0 && graphite > .001;
      for (const material of studioMaterials) material.opacity = graphite;
      studio.position.x = p < 0.41 ? 0 : mix(0, 15.4, ramp(p, 0.41, 0.61));
    }
    if (windowStudio) {
      windowStudio.visible = windowLight > .001;
      for (const material of windowMaterials) {
        const fading = windowLight < .999;
        material.transparent = fading;
        material.depthWrite = !fading;
        material.opacity = windowLight;
      }
    }
    poseBuds(p, end, compact);
    if (neck) {
      neck.visible = (p >= budsExplodeEnd && p < .629) || end > 0;
      visible('NeckbandProduct', p < neckStudioCut || end > 0);
      visible('NeckbandTracking', p >= neckStudioCut && end === 0);
    }
    if (phone) {
      phone.visible = (p > .581 && p < .827) || end > 0;
      phone.position.set(
        end ? 15.02 : 15.4,
        end ? 1.69 : mix(-1.22, mix(1.55, 2.14, ramp(p, .61, .64)), ramp(p, .582, .610)),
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
    const required: Asset[] =
      p < coastEnd ? ['coast']
        : p < budsExplodeEnd ? ['buds']
        : p < neckStudioCut ? ['buds', 'neckband']
        : p < .61 ? ['neckband', 'neckband-studio']
        : p < .785 ? ['phone']
        : p < .91 ? ['watch-interior']
        : ['watch'];
    host.parentElement?.toggleAttribute('data-awaiting-model', required.some((asset) => !models.has(asset)));
    // A continuous pale sweep replaces the graphite backdrop for the product photographs.
    floor.visible = end > 0;
    floor.material.color.copy(ink).lerp(paper, end);
    contact.material.opacity = productLight * (1 - ramp(p, .270, .287));
    contact.visible = contact.material.opacity > .001;
    bg.copy(coast.visible ? skyColor : ink).lerp(whiteStudio, productLight).lerp(windowBackdrop, windowLight).lerp(paper, end);
    fog.color.copy(bg);
    fog.density = coast.visible ? .008 : end ? 0.022 : .038 * (1 - Math.max(productLight, windowLight));
    let index = shots.findIndex((shot) => p <= shot[0]);
    index = index < 0 ? shots.length - 1 : Math.max(1, index);
    const u =
      (index -
        1 +
        T.MathUtils.clamp((p - shots[index - 1][0]) / (shots[index][0] - shots[index - 1][0]), 0, 1)) /
      (shots.length - 1);
    cameraPath.getPoint(u, eye);
    focusPath.getPoint(u, target);
    if (p >= budsExplodeEnd && p < neckStudioCut) {
      const room = ramp(p, budsExplodeEnd, .433);
      eye.set(-1.38 + room * .24, 3.36 + room * .08, 6.12 + room * .79);
      target.set(-.56 + room * .17, 2.59 + room * .28, .93);
    }
    if (p >= neckStudioCut && p <= .61) {
      // Hold the window room's composition until the phone is ready for its own close-up.
      const phoneApproach = ramp(p, .586, .61);
      eye.set(windowStudioX + .16 + phoneApproach * 1.79, 3.36 + phoneApproach * .67, 9.10 - phoneApproach * 4);
      target.set(windowStudioX + phoneApproach * 2, 2.62 - phoneApproach * 1.04, -.30 + phoneApproach * 1.15);
    }
    const diagramMix = ramp(p, .279, .310) * (1 - ramp(p, .428, neckStudioCut));
    // Keep portrait macro shots legible and fit the exploded row and inset drawing.
    if (compact) {
      const fit = Math.max(
        1,
        (0.88 + 0.36 * diagramMix) / camera.aspect,
      );
      eye
        .sub(target)
        .multiplyScalar(mix(fit, Math.max(fit, 1.18 / camera.aspect), end))
        .add(target);
      eye.x += end * 0.44;
      target.x += end * 0.44;
      target.y -= end * 0.2;
      eye.x -= diagramMix * .29;
      target.x -= diagramMix * .29;
      eye.y -= diagramMix * .27;
      target.y -= diagramMix * .27;
      eye.x += windowLight * 1.31;
      target.x += windowLight * 1.52;
    } else {
      target.x -= end * 1.06;
      eye.x -= end * 1.06;
    }
    // A longer portrait lens keeps the open lid and its tray at photographic proportions.
    const telephoto = ramp(p, .177, .220) * (1 - ramp(p, .257, .293));
    const lensFactor = 1 + telephoto * 1.45;
    eye.sub(target).multiplyScalar(lensFactor).add(target);
    const fov = 2 * T.MathUtils.radToDeg(Math.atan(Math.tan(radians(18)) / lensFactor));
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    if (coast.visible && compact) {
      eye.sub(target).multiplyScalar(1.13).add(target);
      eye.x += .22;
      target.x += .22;
    }
    const distance = eye.distanceTo(target);
    eye.x -= px * distance * 0.026;
    eye.y -= py * distance * 0.022;
    target.x -= px * distance * 0.006;
    target.y -= py * distance * 0.005;
    camera.position.copy(eye);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    if (neck?.visible) {
      if (end > 0) {
        neck.position.set(18.42, 1.54, 11.5);
        neck.scale.setScalar(.75);
        neck.rotation.set(0, -.16, 0);
      } else {
        poseNeckbandFlight(neck, p, eye, compact);
      }
      deformNeckband?.(p, end === 0);
    }
    key.target.position.copy(target);
    key.position.copy(target).add(v.set(mix(-3.2, 2.5, productLight), 5.8, 4.6));
    key.shadow.intensity = 1 - .72 * productLight;
    rim.target.position.copy(target);
    rim.position.copy(target).add(v.set(3.2, 2.5, -4));
    warmth.visible = p >= 0.785 && p < 0.91;
    const darkInterior = ramp(p, 0.782, 0.813) * (1 - ramp(p, 0.897, 0.912));
    key.intensity = mix(2.24 - .46 * productLight, 0.46, darkInterior);
    rim.color.set(0xff8d62).lerp(neutralRim, productLight);
    rim.intensity = 2.65 - productLight * 1.53;
    fill.intensity = mix(0.55, 0.14, darkInterior);
    scene.environmentIntensity = mix(0.38, 0.16, darkInterior);
    warmth.intensity = 2.7;
    key.color.copy(studioKey).lerp(windowKey, windowLight);
    if (windowLight > 0) {
      key.position.x -= windowLight * 4.7;
      key.position.z += windowLight * .7;
      key.intensity = mix(key.intensity, 1.64, windowLight);
      rim.color.lerp(windowBounce, windowLight);
      rim.intensity = mix(rim.intensity, 1.30, windowLight);
      fill.intensity = mix(fill.intensity, 1.03, windowLight);
    }
    if (coast.visible) {
      key.color.copy(sunset);
      key.position.copy(target).add(v.set(-5.4, 3.7, -2.35));
      key.intensity = 2.15;
      key.shadow.intensity = .72;
      rim.color.copy(shoreKey);
      rim.position.copy(target).add(v.set(.7, 4.7, 4.4));
      rim.intensity = 1.10;
      fill.intensity = .87;
    }
    key.shadow.autoUpdate = !coast.visible;
    if (p !== lastShadowProgress) key.shadow.needsUpdate = true;
    lastShadowProgress = p;
    renderer.render(scene, camera);
    surfTransition.render(renderer, p);
    neckbandHandoff.render(renderer, p);
    const activePart = budParts.find((part) => part.anchor === anchor);
    const part = anchor && nodes.get(physicalAnchor[anchor]);
    let marker: readonly [number, number] | undefined;
    if (part) {
      if (activePart) {
        partBounds.setFromObject(anchor === 'shell' ? shellAnchor ?? part : part, true).getCenter(v);
      } else {
        part.getWorldPosition(v);
      }
      v.project(camera);
      if (v.z > -1 && v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1) {
        marker = [((v.x + 1) * width) / 2, ((1 - v.y) * height) / 2];
      }
    }
    const drawingOpacity = ramp(p, budsExplodeStart - .006, budsExplodeStart + .006)
      * (1 - ramp(p, .433, .447));
    const drawing = drawCompanion && drawingOpacity > .001 ? drawCompanion(camera, width, height) : undefined;
    return { marker, drawing, drawingOpacity };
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
