import * as T from 'three';

type Projected = { x: number; y: number };

function convexOutline(points: Projected[]) {
  points.sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (a: Projected, b: Projected, c: Projected) =>
    (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const trace = (vertices: Projected[]) => {
    const edge: Projected[] = [];
    for (const point of vertices) {
      while (edge.length >= 2 && cross(edge.at(-2)!, edge.at(-1)!, point) <= 0) edge.pop();
      edge.push(point);
    }
    edge.pop();
    return edge;
  };
  return [...trace(points), ...trace(points.reverse())];
}

export const acousticShellMaterial = 'Vermilion • polished acoustic enclosure';

export function prepareEarbudReveal(earbud: T.Object3D) {
  const coverage = { value: 1 };
  const materials = new Map<T.Material, T.Material>();
  const meshes: T.Mesh[] = [];

  function withReveal(original: T.Material) {
    const existing = materials.get(original);
    if (existing) return existing;
    const material = original.clone();
    material.onBeforeCompile = shader => {
      shader.uniforms.uBudCoverage = coverage;
      shader.fragmentShader = 'uniform float uBudCoverage;\n' + shader.fragmentShader.replace(
        '#include <alphatest_fragment>',
        `#include <alphatest_fragment>
         if (uBudCoverage < 1.) {
           vec2 cell = floor(gl_FragCoord.xy / 3.);
           float threshold = fract(52.9829189 * fract(dot(cell, vec2(.06711056, .00583715))));
           if (threshold >= uBudCoverage) discard;
         }`,
      );
    };
    material.customProgramCacheKey = () => 'earbud-reveal';
    materials.set(original, material);
    return material;
  }

  earbud.traverse(object => {
    if (object instanceof T.Mesh) {
      object.material = Array.isArray(object.material)
        ? object.material.map(withReveal)
        : withReveal(object.material);
      meshes.push(object);
    }
  });

  return (solid: number) => {
    coverage.value = solid;
    earbud.visible = solid > .001;
    for (const mesh of meshes) mesh.castShadow = solid >= .999;
  };
}

export function findSurface(root: T.Object3D, material: string) {
  let mesh: T.Mesh | undefined;
  root.traverse((object) => {
    if (object instanceof T.Mesh && !Array.isArray(object.material) && object.material.name === material) mesh = object;
  });
  return mesh;
}

export function prepareEarbudDrawing(earbud: T.Object3D) {
  // Each capsule has a convex outline. Project the real mesh vertices so the outline
  // follows the same pose and camera as the model, including the smaller driver profiles.
  const surfaces = [
    { group: 'R_Body', material: acousticShellMaterial },
    { group: 'R_Body', material: 'Tangerine • stem and touch face' },
    { group: 'R_Tip', material: 'Terracotta • liquid silicone' },
    { group: 'R_Nozzle', material: 'Emboss • tone on tone' },
    { group: 'R_Woofer', material: 'Driver foil' },
    { group: 'R_Tweeter', material: 'Driver foil' },
  ];
  const pieces = surfaces.map(({ group, material }) => {
    const root = earbud.getObjectByName(group);
    const mesh = root && findSurface(root, material);
    if (!mesh) throw new Error(`Missing drawing surface: ${group} / ${material}`);
    const vertices = mesh.geometry.attributes.position;
    const sampled = Array.from({ length: vertices.count }, (_, i) =>
      new T.Vector3().fromBufferAttribute(vertices, i));
    return { mesh, sampled };
  });
  const point = new T.Vector3(), projection = new T.Matrix4();
  return (camera: T.Camera, width: number, height: number) => {
    earbud.updateWorldMatrix(true, true);
    projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    return pieces.map(({ mesh, sampled }) => {
      let behindCamera = false;
      const points = sampled.map((vertex) => {
        point.copy(vertex).applyMatrix4(mesh.matrixWorld).applyMatrix4(projection);
        if (point.z < -1 || point.z > 1) behindCamera = true;
        return { x: (point.x + 1) * width / 2, y: (1 - point.y) * height / 2 };
      });
      if (behindCamera) return '';
      return convexOutline(points).map(({ x, y }, i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ') + ' Z';
    });
  };
}
