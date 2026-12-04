import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  budParts, budsExplodeStart, coastEnd, handoffStart, phoneReveal,
  phoneLightFadeEnd, phoneLightFadeStart, phoneLightFull, watchReveal,
} from './chapters';
import { shadeProductStudio } from './product-studio';
import { createCaseRift } from './case-rift';
import { createWatchAperture, watchExitEnd, watchExitStart } from './watch-aperture';
import { acousticShellMaterial, findSurface, prepareEarbudDrawing, prepareEarbudReveal } from './earbud-drawing';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const radians = T.MathUtils.degToRad;
const mix = T.MathUtils.lerp;
const ramp = (p: number, a: number, b: number) => T.MathUtils.smoothstep(p, a, b);
const phoneExitStart = .762;
const phoneExitEnd = .832;
const boardEntry = .785;
const closeClip = .018;
const phoneX = 4.8;
const caseExit = .573;
const watchX = phoneX;
const watchY = 2.15;
const watchZ = 12;
type Point = [number, number, number];
type Shot = [number, Point, Point];

// Camera and focus are sampled from the same absolute scroll position in both directions.
const shots: Shot[] = [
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
  [handoffStart, [-1.38, 3.36, 6.12], [-.56, 2.59, .93]],
  [.426, [-.69, 4.70, 7.08], [-.15, 1.54, .54]],
  [.446, [.74, 5.06, 8.52], [.67, 1.28, .63]],
  [phoneReveal, [1.02, 4.78, 8.52], [.87, 1.19, .69]],
  [.476, [1.54, 4.87, 8.68], [1.40, 1.04, .74]],
  [.486, [4.25, 4.38, 7.15], [4.47, 1.08, .81]],
  [.515, [4.75, 4.03, 5.10], [phoneX, 1.58, .85]],
  [.573, [5.12, 3.94, 5.64], [phoneX, 1.80, .85]],
  [0.64, [5.30, 2.45, 7], [phoneX, 2.1, 0.85]],
  [0.69, [phoneX, 2.22, 7], [phoneX, 2.14, 0.85]],
  [0.714, [phoneX, 2.42, 6.37], [phoneX, 2.34, 0.85]],
  [0.731, [5.28, 3.46, 2.16], [5.27, 3.42, 0.97]],
  [0.752, [5.28, 3.46, 2.16], [5.27, 3.42, 0.97]],
  [0.78, [phoneX, 2.24, 7.5], [phoneX, 2.14, 0.85]],
  [0.808, [phoneX, 2.19, 9.4], [phoneX, 2.14, 0.85]],
  [0.837, [4.89, 2.34, 10.32], [phoneX, 1.93, 8.75]],
  [0.867, [5.02, 2.5, 10.8], [4.73, 1.76, 9.86]],
  [0.891, [5.07, 2.43, 11.38], [4.92, 1.8, 10.42]],
  [.897, [4.84, 2.17, 11.70], [watchX, 2.10, 10.65]],
  [.904, [4.83, 2.18, 12.64], [watchX, watchY, 11.08]],
  [watchReveal, [4.90, 2.39, 14.47], [watchX, 2.16, 11.9]],
  [0.931, [5.44, 2.47, 14.82], [watchX, 2.15, 12]],
  [0.951, [6.42, 2.93, 16.28], [phoneX, 2.12, 11.55]],
  [0.974, [6.00, 2.89, 15.77], [phoneX, 2.12, 11.66]],
  [1, [5.34, 3.1, 20.64], [5.34, 1.66, 11.5]],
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
const assets = ['buds', 'product-studio', 'phone', 'watch-interior', 'watch'] as const;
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
  renderer.localClippingEnabled = true;
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.84;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(36, 1, closeClip, 130);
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
  warmth.position.set(phoneX - .1, 2.47, 9.2);
  scene.add(warmth);
  const neutralRim = new T.Color(0xfff8ee);
  const faceReveal = { value: 1 };
  const dialFlag = { value: 0 };
  const phoneKey = new T.Color(0xffe6cc);
  const phoneBounce = new T.Color(0xdceafb);
  const phoneBackdrop = new T.Color('#9cabb8');
  const sweepLight = { value: 0 };
  const riftOpening = { value: 0 };
  const studioKey = new T.Color(0xfff0de);
  const models = new Map<Asset, T.Group>();
  const nodes = new Map<string, T.Object3D>();
  const rests = new Map<string, { pos: T.Vector3; rot: T.Euler; scale: T.Vector3 }>();
  const requests = new Map<Asset, Promise<void>>();
  const failedAssets = new Set<Asset>();
  const loader = new GLTFLoader();
  let disposed = false,
    width = 1,
    height = 1;
  let drawCompanion: ReturnType<typeof prepareEarbudDrawing> | undefined;
  let shellAnchor: T.Mesh | undefined;
  let revealCompanion: ReturnType<typeof prepareEarbudReveal>;
  const caseRig = new T.Group();
  const floorClip = new T.Plane(new T.Vector3(0, 1, 0), .008);
  const bg = new T.Color(),
    ink = new T.Color('#161b1f'),
    paper = new T.Color('#eeece5');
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
  const phoneContact = new T.Mesh(
    new T.PlaneGeometry(3.82, 2.18),
    contact.material.clone(),
  );
  phoneContact.rotation.x = -Math.PI / 2;
  phoneContact.position.set(phoneX, -.003, .85);
  scene.add(phoneContact);
  const updateCaseRift = createCaseRift(scene, riftOpening);
  const watchAperture = createWatchAperture(scene, new T.Vector3(watchX, watchY, watchZ));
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
        object.castShadow = id !== 'product-studio' && id !== 'watch-interior';
        object.receiveShadow = id === 'buds';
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
        if (id === 'product-studio' && object.material instanceof T.MeshStandardMaterial) {
          shadeProductStudio(object.material, sweepLight, bg, riftOpening);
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
    if (id === 'watch') watchAperture.shade(group);
    if (id === 'buds') {
      const right = nodes.get('EarbudR')!;
      drawCompanion = prepareEarbudDrawing(right);
      revealCompanion = prepareEarbudReveal(right);
      shellAnchor = findSurface(nodes.get('L_Body')!, acousticShellMaterial);
      const body = nodes.get('Buds_surfaces')!;
      body.parent!.add(caseRig);
      caseRig.add(body, nodes.get('LidHinge')!);
      // Outside the rift shot, keep the case hidden below the sweep during the teardown.
      caseRig.traverse(object => {
        if (!(object instanceof T.Mesh)) return;
        const withFloor = (original: T.Material) => {
          // Several moulded surfaces share materials with the earbuds.
          const material = original.clone();
          material.onBeforeCompile = (shader, renderer) => {
            original.onBeforeCompile.call(material, shader, renderer);
            shader.vertexShader = 'varying float vCaseHeight;\n' + shader.vertexShader.replace(
              '#include <begin_vertex>',
              '#include <begin_vertex>\nvCaseHeight = (modelMatrix * vec4(position,1.)).y;',
            );
            shader.fragmentShader = 'varying float vCaseHeight;\n' + shader.fragmentShader.replace(
              '#include <opaque_fragment>',
              'outgoingLight *= mix(.035, 1., smoothstep(-1.68, .15, vCaseHeight));\n#include <opaque_fragment>',
            );
          };
          material.customProgramCacheKey = () => `case-depth:${original.customProgramCacheKey()}`;
          material.clippingPlanes = [floorClip];
          material.clipShadows = true;
          return material;
        };
        object.material = Array.isArray(object.material)
          ? object.material.map(withFloor)
          : withFloor(object.material);
      });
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
          if (!signal.aborted && !disposed) {
            failedAssets.add(id);
            invalidate();
          }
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
    environment.dispose();
    budsEnvironment.dispose();
    key.shadow.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  }
  try {
    onLoad(8, 'Подготовка студийного света');
    await load('buds');
    onLoad(88, 'Модель кейса загружена');
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    host.append(renderer.domElement);
  } catch (error) {
    dispose();
    throw error;
  }

  function poseBuds(p: number, final: number, compact: boolean) {
    const buds = models.get('buds')!;
    buds.visible = p < caseExit || final > 0;
    if (!buds.visible) return;
    const lineup = final > 0;
    const open = (.7 * ramp(p, .183, .2) + .95 * ramp(p, .2, .231))
      * (1 - ramp(p, .407, .424) + ramp(p, .439, .452)) + .43 * ramp(p, .447, .458);
    const lidClose = ramp(p, .478, .491);
    const launch = ramp(p, .425, .447);
    const settle = ramp(p, .442, .455);
    const jump = launch * (1 - settle);
    const showroom = ramp(p, .981, .998);
    buds.position.set(
      lineup ? phoneX - 1.5 + 6.9 * (1 - showroom) : 0,
      lineup ? .04 : 0,
      lineup ? mix(12.9, 11.8, showroom) : 0,
    );
    buds.rotation.y = lineup ? 0.18 : 0;
    buds.scale.setScalar(lineup ? 0.62 : 1);
    caseRig.position.set(
      lineup ? 0 : -.14 * jump,
      lineup ? 0 : -4.55 * ramp(p, .269, .302) * (1 - launch) + .93 * jump,
      lineup ? 0 : .35 * jump,
    );
    caseRig.rotation.set(lineup ? 0 : .20 * jump, lineup ? 0 : -.54 * jump, lineup ? 0 : -.35 * jump);
    const squeeze = lineup ? 0 : ramp(p, .424, .435) * (1 - ramp(p, .440, .452));
    caseRig.scale.set(1 - .30 * squeeze, 1 - .16 * squeeze, 1 - .33 * squeeze);
    nodes.get('LidHinge')!.rotation.x = lineup ? 0 : -open * (1 - lidClose);
    const left = nodes.get('EarbudL')!,
      right = nodes.get('EarbudR')!;
    for (const [ear, isLeft] of [
      [left, true],
      [right, false],
    ] as const) {
      const dock = ramp(p, isLeft ? .442 : .449, isLeft ? .468 : .475);
      const release = lineup ? 0 : ramp(p, .230, .278) * (1 - dock);
      const rest = rests.get(ear.name)!;
      ear.position.copy(rest.pos);
      const approach = Math.sin(Math.PI * dock);
      ear.position.x += release * (isLeft ? .09 : .53) + approach * (isLeft ? -.45 : .58);
      const avoidLid = lineup ? 0 : .18 * ramp(p, .432, .445) * (1 - ramp(p, .445, .456));
      ear.position.y += release * (isLeft ? 2.15 : 1.63) + avoidLid;
      // Each bud approaches from the front and seats into its original glTF pose.
      const clearance = lineup ? 0 : 1.85 * ramp(p, .231, .249) * (1 - ramp(p, .261, .285));
      ear.position.z += clearance + release * (isLeft ? 1.0 : .58) + approach * (isLeft ? 1.12 : 1.36);
      ear.rotation.copy(rest.rot);
      ear.scale.copy(rest.scale);
      ear.rotation.z = mix(rest.rot.z, isLeft ? 0.12 : -0.24, release);
      const displayPose = ramp(p, .269, .302) * (1 - ramp(p, .419, .444));
      ear.rotation.y += (isLeft ? mix(1.04, -.12, displayPose) : -.51) * release;
    }
    for (const part of budParts) {
      const from = 'moveFrom' in part ? part.moveFrom : part.start - .004;
      const travel = lineup ? 0 : ramp(p, from, part.stop) * (1 - ramp(p, handoffStart, .435));
      nodes.get(part.node)!.position.x = rests.get(part.node)!.pos.x + part.offset * travel;
    }
    const drawingPose = lineup ? 0 : ramp(p, .281, .312) * (1 - ramp(p, .428, .451));
    right.position.x += drawingPose * (compact ? -.51 : .56);
    right.position.y -= drawingPose * (compact ? 1.37 : .06);
    right.rotation.y -= drawingPose * .34;
    right.scale.multiplyScalar(1 - drawingPose * (compact ? .17 : .03));
    const solid = 1 - ramp(p, budsExplodeStart - .006, budsExplodeStart + .006) * (1 - ramp(p, .416, .441));
    revealCompanion(solid);
    nodes.get('SmartDial')!.rotation.z = 0.62 * ramp(p, 0.145, 0.176) * (lineup ? 0 : 1);
  }
  function render(p: number, px: number, py: number, anchor?: string) {
    if (disposed || p < coastEnd) return;
    if (p >= phoneReveal) preload(['watch-interior']);
    if (p >= .63) preload(['watch']);
    const phoneEntry = ramp(p, handoffStart, phoneLightFull);
    const phoneFade = ramp(p, phoneLightFadeStart, phoneLightFadeEnd);
    const productLight = 1 - phoneEntry;
    const phoneLight = phoneEntry * (1 - phoneFade);
    sweepLight.value = (.94 * phoneLight + .26 * phoneFade) * (1 - ramp(p, boardEntry, .820));
    dialFlag.value = productLight;
    const end = ramp(p, 0.977, 0.999),
      compact = width / height < 0.92;
    const studio = models.get('product-studio');
    const phone = models.get('phone'),
      inside = models.get('watch-interior'),
      watch = models.get('watch');
    updateCaseRift(p);
    floorClip.constant = riftOpening.value > .008 ? 4.9 : .008;
    if (studio) studio.visible = sweepLight.value > .001 || riftOpening.value > .008;
    poseBuds(p, end, compact);
    const rise = ramp(p, .474, .510);
    const lift = ramp(p, .555, .638);
    const depart = ramp(p, phoneExitStart, phoneExitEnd);
    const exitDistance = Math.max(6, camera.aspect * 4.8);
    const phoneOffset = depart * exitDistance;
    if (phone) {
      // Start on the same surface as the charging case, beyond the teardown framing.
      phone.visible = p < phoneExitEnd || end > 0;
      // The phone clears the right edge before it is hidden, including on ultrawide screens.
      const showroom = ramp(p, .979, .997);
      phone.position.set(
        end ? phoneX - .38 + 8.6 * (1 - showroom) : phoneX + phoneOffset,
        end ? 1.69 : mix(.116, mix(1.55, 2.14, lift), rise) - depart * .55,
        end ? mix(8.9, 11.45, showroom) : .85 - depart * .32,
      );
      phone.rotation.order = 'YXZ';
      phone.rotation.set(
        (1 - lift) * mix(Math.PI / 2, 1.13, rise),
        Math.PI * (1 - lift + ramp(p, 0.643, 0.689)) - depart * .47,
        (1 - lift) * 1.56 - depart * .12,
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
    if (inside) {
      const fitWatch = ramp(p, .893, .909);
      inside.visible = p >= phoneExitStart && p < .929;
      inside.position.set(watchX, mix(1.74, 1.96, fitWatch), mix(9.96, 11.10, fitWatch));
      inside.scale.setScalar(mix(1, .36, fitWatch));
    }
    watchAperture.update(p);
    if (watch) {
      watch.visible = p >= watchExitStart;
      watch.position.set(watchX + 1.23 * end, mix(watchY, 1.28, end), watchZ);
      watch.rotation.set(
        -0.05 * ramp(p, .929, .951),
        -0.12 * ramp(p, .929, .951),
        -0.12 * ramp(p, .929, .950),
      );
      watch.scale.setScalar(mix(1, 0.82, end));
      const hand = nodes.get('MinuteHand');
      if (hand) {
        hand.visible = p < .957 || p >= .988;
        hand.rotation.z = -0.41 - 0.34 * ramp(p, 0.93, 0.955);
      }
      faceReveal.value =
        p < 0.97 ? mix(0.12, 0.89, ramp(p, 0.957, 0.966)) : mix(0.07, 0.94, ramp(p, 0.97, 0.977));
      visible('FaceTime', p < .957 || p >= .988);
      visible('FaceActivity', p >= 0.957 && p < 0.97);
      visible('FacePulse', p >= .97 && p < .988);
    }
    const required: Asset[] =
      p < handoffStart ? ['buds']
        : p < phoneLightFadeEnd ? ['product-studio', 'phone']
        : p < boardEntry ? ['phone']
        : p < watchExitStart ? ['watch-interior']
        : p < watchExitEnd ? ['watch-interior', 'watch']
        : end > 0 ? ['watch', 'buds', 'phone'] : ['watch'];
    if (required.some(asset => failedAssets.has(asset))) {
      onError();
      return;
    }
    host.parentElement?.toggleAttribute('data-awaiting-model', required.some((asset) => !models.has(asset)));
    // A continuous pale sweep replaces the graphite backdrop for the product photographs.
    floor.visible = end > 0;
    floor.material.color.copy(ink).lerp(paper, end);
    contact.material.opacity = (1 - ramp(p, .27, .3)) + ramp(p, .445, .461) * (1 - ramp(p, .49, caseExit));
    contact.visible = contact.material.opacity > .001;
    phoneContact.position.x = phoneX + phoneOffset;
    phoneContact.position.z = mix(.85, .58, rise);
    phoneContact.scale.set(mix(1, .72, lift) + .20 * rise, 1 + .35 * rise, 1);
    phoneContact.material.opacity = phone
      ? ramp(p, handoffStart, .436) * (1 - .62 * rise) * (1 - depart) * (1 - .65 * phoneFade)
      : 0;
    phoneContact.visible = phoneContact.material.opacity > .001;
    bg.copy(whiteStudio);
    bg.lerp(phoneBackdrop, phoneEntry).lerp(ink, phoneFade).lerp(paper, end);
    fog.color.copy(bg);
    fog.density = end ? .022 : .038 * (1 - Math.max(productLight, phoneLight));
    let index = shots.findIndex((shot) => p <= shot[0]);
    index = index < 0 ? shots.length - 1 : Math.max(1, index);
    const u =
      (index -
        1 +
        T.MathUtils.clamp((p - shots[index - 1][0]) / (shots[index][0] - shots[index - 1][0]), 0, 1)) /
      (shots.length - 1);
    cameraPath.getPoint(u, eye);
    focusPath.getPoint(u, target);
    const diagramMix = ramp(p, .279, .310) * (1 - ramp(p, .427, .456));
    // Keep portrait macro shots legible and fit the exploded row and inset drawing.
    let portraitLens = 1;
    if (compact) {
      // The laid-flat phone is wider than its later upright close-up.
      const phoneWidth = ramp(p, .435, .473) * (1 - ramp(p, .575, .627));
      const twoDevices = ramp(p, .452, .466) * (1 - ramp(p, .477, .490));
      const fit = Math.max(
        1,
        (.88 + .36 * diagramMix + .24 * phoneWidth + .4 * twoDevices) / camera.aspect,
      );
      const threadWatch = ramp(p, .887, .896) * (1 - ramp(p, .914, .938));
      const fittedDistance = mix(fit, 1, threadWatch);
      const handoffLens = ramp(p, .448, .469) * (1 - ramp(p, .476, .491));
      portraitLens = 1 + .21 * handoffLens;
      const cameraHeight = eye.y;
      eye
        .sub(target)
        .multiplyScalar(mix(fittedDistance, Math.max(fit, 1.18 / camera.aspect), end) / portraitLens)
        .add(target);
      // Widen the portrait framing without lifting the camera through the metal enclosure.
      const insideFraming = ramp(p, phoneExitStart, boardEntry) * (1 - ramp(p, .887, .905));
      eye.y = mix(eye.y, cameraHeight, insideFraming);
      eye.x -= end * .54;
      target.x -= end * .54;
      target.y -= end * 0.2;
      eye.x -= diagramMix * .29;
      target.x -= diagramMix * .29;
      eye.x += twoDevices * .49;
      target.x += twoDevices * .49;
      eye.y -= diagramMix * .27;
      target.y -= diagramMix * .27;
    } else {
      target.x -= end * 1.48;
      eye.x -= end * 1.48;
    }
    // A longer portrait lens keeps the open lid and its tray at photographic proportions.
    const telephoto = ramp(p, .177, .220) * (1 - ramp(p, .257, .293));
    const lensFactor = 1 + telephoto * 1.45;
    eye.sub(target).multiplyScalar(lensFactor).add(target);
    const budCloseup = ramp(p, .265, .291) * (1 - ramp(p, handoffStart, .437));
    const phoneCloseup = ramp(p, .487, .515) * (1 - ramp(p, caseExit, .62));
    const wideLens = mix(1, Math.max(1, camera.aspect / 1.72), Math.max(budCloseup, phoneCloseup));
    const fov = 2 * T.MathUtils.radToDeg(Math.atan(Math.tan(radians(18)) * portraitLens / (lensFactor * wideLens)));
    // Keep fine phone details resolvable without clipping the later circuit-board macro.
    const phoneClip = ramp(p, phoneReveal - .012, phoneReveal) * (1 - ramp(p, phoneExitEnd, .858));
    const near = mix(closeClip, .18, Math.max(phoneClip, end));
    if (camera.fov !== fov || camera.near !== near) {
      camera.fov = fov;
      camera.near = near;
      camera.updateProjectionMatrix();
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
    key.position.copy(target).add(v.set(mix(-3.2, 2.5, productLight), 5.8, 4.6));
    key.shadow.intensity = mix(1 - .72 * productLight, .38, end);
    rim.target.position.copy(target);
    rim.position.copy(target).add(v.set(3.2, 2.5, -4));
    const darkInterior = ramp(p, .782, .813) * (1 - ramp(p, .899, .919));
    key.intensity = mix(2.24 - .46 * productLight, 0.46, darkInterior);
    rim.color.set(0xff8d62).lerp(neutralRim, productLight);
    rim.intensity = 2.65 - productLight * 1.53;
    fill.intensity = mix(0.55, 0.14, darkInterior);
    scene.environmentIntensity = mix(0.38, 0.16, darkInterior);
    warmth.intensity = 2.7 * darkInterior;
    warmth.visible = darkInterior > 0;
    key.color.copy(studioKey).lerp(phoneKey, phoneLight);
    if (phoneLight > 0) {
      key.position.x -= phoneLight * 3.8;
      key.position.z += phoneLight * .7;
      key.intensity = mix(key.intensity, 1.64, phoneLight);
      rim.color.lerp(phoneBounce, phoneLight);
      rim.intensity = mix(rim.intensity, 1.3, phoneLight);
      fill.intensity = mix(fill.intensity, .85, phoneLight);
    }
    renderer.render(scene, camera);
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
      * (1 - ramp(p, .420, .444));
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
      render(coastEnd, 0, 0);
      await renderer.compileAsync(scene, camera);
      preload(['product-studio', 'phone']);
    },
  };
}
