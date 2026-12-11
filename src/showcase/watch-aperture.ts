import * as T from 'three';

const ease = T.MathUtils.smoothstep;
const radiusX = .48;
const radiusY = .57;
const faceZ = .219;
const pixelSize = .032;

const watchExitStart = .892;
const watchExitEnd = .932;

export function createWatchAperture(scene: T.Scene, center: T.Vector3) {
  const opening = { value: 0 };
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
      // Only the cover stack breaks into pixels. The board and machined frame stay solid.
      if (
        material.name !== 'Smoked glass edge' &&
        material.name !== 'Watch hand ink' &&
        !material.name.startsWith('AMOLED / ')
      ) continue;
      const compile = material.onBeforeCompile;
      const programKey = material.customProgramCacheKey();
      material.onBeforeCompile = function (shader, renderer) {
        compile.call(this, shader, renderer);
        shader.uniforms.uWatchAperture = opening;
        shader.uniforms.uWatchCenter = { value: center };
        shader.vertexShader = 'varying vec3 vWatchPosition;\n' + shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvWatchPosition = (modelMatrix * vec4(position,1.)).xyz;',
        );
        shader.fragmentShader = `
          varying vec3 vWatchPosition;
          uniform vec3 uWatchCenter;
          uniform float uWatchAperture;
        ` + shader.fragmentShader.replace('#include <clipping_planes_fragment>', `
          #include <clipping_planes_fragment>
          vec3 watchPoint = vWatchPosition - uWatchCenter;
          if (uWatchAperture > .002 && watchPoint.z > .16) {
            vec2 tile = floor(watchPoint.xy / ${pixelSize});
            vec2 point = (tile + .5) * ${pixelSize} / vec2(${radiusX}, ${radiusY});
            float edge = fract(sin(dot(tile, vec2(12.9898,78.233))) * 43758.5453) * .09;
            if (length(point) + edge < uWatchAperture) discard;
          }
        `);
      };
      material.customProgramCacheKey = () => `watch-aperture:${programKey}`;
    }
  }

  function update(progress: number) {
    // The approach is an open-face view. Once the eye is beneath the glass the
    // cover closes behind it and the pixel opening takes over for the exit.
    const openFace = 1 - ease(progress, .877, watchExitStart);
    const exit = ease(progress, .893, .901) * (1 - ease(progress, .913, .929));
    opening.value = Math.max(1.86 * openFace, exit);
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
