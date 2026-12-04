import * as T from 'three';

const ease = T.MathUtils.smoothstep;
const radiusX = .48;
const radiusY = .57;
const faceZ = .219;
const pixelSize = .032;

export const watchExitStart = .892;
export const watchExitEnd = .932;

export function createWatchAperture(scene: T.Scene, center: T.Vector3) {
  const opening = { value: 0 };
  const clearance = { value: 0 };
  const material = new T.MeshBasicMaterial({ color: 0x10171f, side: T.DoubleSide, toneMapped: false });
  const rim = new T.Mesh(new T.LatheGeometry([
    new T.Vector2(.83, -.17),
    new T.Vector2(.855, -.075),
    new T.Vector2(.89, -.023),
    new T.Vector2(.96, -.005),
    new T.Vector2(1.015, 0),
  ], 64), material);
  rim.position.copy(center);
  rim.position.z += faceZ - .013;
  rim.rotation.x = Math.PI / 2;
  rim.visible = false;
  scene.add(rim);

  const pixels = Array.from({ length: 72 }, (_, index) => {
    const seed = (step: number) => ((index * step + 11) % 79) / 79;
    return {
      angle: index * 2.39996323,
      distance: .3 + .7 * seed(17),
      size: .022 + .027 * seed(29),
      delay: .23 * seed(47),
      lift: .10 + .18 * seed(23),
    };
  });
  const fragments = new T.InstancedMesh(
    new T.BoxGeometry(1, 1, .34),
    new T.MeshStandardMaterial({ roughness: .48, metalness: .39, emissive: 0x503b30, emissiveIntensity: .28 }),
    pixels.length,
  );
  fragments.frustumCulled = false;
  fragments.visible = false;
  const colors = [0x788591, 0xc3cdd5, 0x4b535d, 0xfda077, 0xf66330].map(color => new T.Color(color));
  pixels.forEach((_, index) => fragments.setColorAt(index, colors[index % colors.length]));
  scene.add(fragments);
  const tile = new T.Object3D();

  function shade(watch: T.Object3D) {
    const materials = new Set<T.Material>();
    watch.traverse(object => {
      if (object instanceof T.Mesh) {
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
      }
    });
    for (const material of materials) {
      const compile = material.onBeforeCompile;
      const programKey = material.customProgramCacheKey();
      material.onBeforeCompile = function (shader, renderer) {
        compile.call(this, shader, renderer);
        shader.uniforms.uWatchAperture = opening;
        shader.uniforms.uWatchClearance = clearance;
        shader.uniforms.uWatchCenter = { value: center };
        shader.vertexShader = 'varying vec3 vWatchPosition;\n' + shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvWatchPosition = (modelMatrix * vec4(position,1.)).xyz;',
        );
        shader.fragmentShader = `
          varying vec3 vWatchPosition;
          uniform vec3 uWatchCenter;
          uniform float uWatchAperture;
          uniform float uWatchClearance;
        ` + shader.fragmentShader.replace('#include <clipping_planes_fragment>', `
          #include <clipping_planes_fragment>
          if (max(uWatchAperture, uWatchClearance) > .002) {
            vec3 watchPoint = vWatchPosition - uWatchCenter;
            float opening = uWatchAperture;
            vec2 pointOnFace = watchPoint.xy;
            if (watchPoint.z < -.10) {
              vec3 viewPoint = cameraPosition - uWatchCenter;
              if (viewPoint.z > ${faceZ + .015}) {
                // Align the opening through the back layers with the viewer's ray.
                pointOnFace = mix(watchPoint.xy, viewPoint.xy, (${faceZ} - watchPoint.z) / (viewPoint.z - watchPoint.z));
                opening *= 1.08;
              } else {
                opening = max(opening, uWatchClearance);
              }
            }
            vec2 tile = floor(pointOnFace / ${pixelSize});
            vec2 point = (tile + .5) * ${pixelSize} / vec2(${radiusX}, ${radiusY});
            float edge = fract(sin(dot(tile, vec2(12.9898,78.233))) * 43758.5453) * .09;
            if (length(point) + edge < opening) discard;
          }
        `);
      };
      material.customProgramCacheKey = () => `watch-aperture:${programKey}`;
    }
  }

  function update(progress: number) {
    opening.value = ease(progress, .894, .904) * (1 - ease(progress, .913, .929));
    clearance.value = 1.67 * ease(progress, .888, watchExitStart) * (1 - ease(progress, .915, .929));
    rim.visible = opening.value > .12;
    rim.scale.set(radiusX * opening.value, opening.value, radiusY * opening.value);
    const life = ease(progress, watchExitStart, .897) * (1 - ease(progress, .923, watchExitEnd));
    fragments.visible = life > .001;
    if (!fragments.visible) return;
    pixels.forEach(({ angle, distance, size, delay, lift }, index) => {
      const depart = ease(progress, .893 + delay * .017, .906 + delay * .012);
      const home = ease(progress, .915 + delay * .012, .930 + delay * .004);
      const reach = 1 - (1 - depart) ** 2;
      const flight = depart * (1 - home);
      const turn = angle + flight * (.42 + delay);
      const radial = (.10 + .52 * distance + .88 * reach) * (1 - .63 * home);
      tile.position.set(
        center.x + Math.cos(turn) * radiusX * radial,
        center.y + Math.sin(turn) * radiusY * radial,
        center.z + faceZ + .003 + lift * flight,
      );
      tile.rotation.set(flight * 1.4, flight * (index % 2 ? .98 : -.98), turn);
      tile.scale.setScalar(size * life * (1 - .52 * home));
      tile.updateMatrix();
      fragments.setMatrixAt(index, tile.matrix);
    });
    fragments.instanceMatrix.needsUpdate = true;
  }

  return { shade, update };
}
