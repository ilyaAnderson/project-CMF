import * as T from 'three';

const ease = T.MathUtils.smoothstep;
const radiusX = 1.72;
const radiusZ = 1.17;
const centerZ = .04;
const floorY = -.014;

function apertureGeometry() {
  const sections = 120;
  const profile = [
    [1.035, floorY + .007], [1, floorY], [.96, -.055], [.89, -.17],
    [.80, -.43], [.71, -.78], [.59, -1.34], [.44, -2.24], [.30, -3.72], [0, -4.92],
  ];
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (const [radius, y] of profile) {
    for (let i = 0; i <= sections; i++) {
      const angle = 2 * Math.PI * i / sections;
      const roughness = 1 + .046 * Math.sin(angle * 7) + .022 * Math.sin(angle * 13 + .65);
      positions.push(radiusX * radius * roughness * Math.cos(angle), y, radiusZ * radius * roughness * Math.sin(angle));
      uvs.push(i / sections, (floorY - y) / 4.92);
    }
  }
  for (let ring = 0; ring < profile.length - 1; ring++) {
    for (let i = 0; i < sections; i++) {
      const a = ring * (sections + 1) + i;
      const b = a + sections + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

export function cutStudioAperture(shader: T.WebGLProgramParametersWithUniforms, opening: { value: number }) {
  shader.uniforms.uRiftOpening = opening;
  shader.fragmentShader = 'uniform float uRiftOpening;\n' + shader.fragmentShader.replace(
    '#include <clipping_planes_fragment>',
    `#include <clipping_planes_fragment>
     if (uRiftOpening > .008 && abs(vSweepPosition.y - ${floorY}) < .02) {
       vec2 point = (vSweepPosition.xz - vec2(0., ${centerZ})) / vec2(${radiusX}, ${radiusZ});
       float angle = atan(point.y, point.x);
       float rim = 1. + .046 * sin(angle * 7.) + .022 * sin(angle * 13. + .65);
       if (length(point) < rim * uRiftOpening) discard;
     }`,
  );
}

export function createCaseRift(scene: T.Scene, opening: { value: number }) {
  const cavity = new T.Mesh(
    apertureGeometry(),
    new T.ShaderMaterial({
      side: T.DoubleSide,
      vertexShader: `
        varying vec2 vInside;
        void main() {
          vInside = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }
      `,
      fragmentShader: `
        varying vec2 vInside;
        void main() {
          float depth = max(0., vInside.y);
          float angle = vInside.x * 6.2831853;
          float falloff = exp(-12. * depth);
          float terraces = .64 + .36 * cos(82. * sqrt(depth + .002) + 3. * sin(angle * 3. - depth * 14.));
          float twist = .60 + .40 * sin(angle * 5. + depth * 39.);
          vec3 wall = vec3(.046,.070,.103) * falloff * terraces * twist;
          float bevel = exp(-210. * depth) * (.58 + .42 * cos(angle - 1.3));
          float ember = exp(-46. * depth) * pow(.5 + .5 * sin(angle - .15), 6.);
          gl_FragColor = vec4(vec3(.002,.003,.006) + wall + bevel * vec3(.10,.15,.19) + ember * vec3(.27,.073,.028), 1.);
          #include <colorspace_fragment>
        }
      `,
    }),
  );
  cavity.position.z = centerZ;
  scene.add(cavity);

  const tiles = Array.from({ length: 64 }, (_, i) => {
    const side = i % 2 ? 1 : -1;
    const seed = (step: number) => ((i * step + 11) % 67) / 67;
    return { x: (seed(31) - .5) * 2.78, side, spread: .26 + seed(9) * .79,
      height: .09 + seed(19) * .42, size: .035 + seed(23) * .112, delay: seed(27) * .24 };
  });
  const fragments = new T.InstancedMesh(
    new T.BoxGeometry(1, .32, 1),
    new T.MeshStandardMaterial({ roughness: .58, metalness: .18 }),
    tiles.length,
  );
  fragments.frustumCulled = false;
  const colors = [0x899aa7, 0xd7dfe3, 0x4c5c6e, 0xe9a183, 0xf36540].map(color => new T.Color(color));
  tiles.forEach((_, index) => fragments.setColorAt(index, colors[index % colors.length]));
  scene.add(fragments);
  const tile = new T.Object3D();

  return (progress: number) => {
    opening.value = ease(progress, .415, .435) * (1 - ease(progress, .450, .469));
    cavity.visible = opening.value > .008;
    cavity.scale.set(opening.value, 1, opening.value);
    const time = T.MathUtils.clamp((progress - .417) / .053, 0, 1);
    fragments.visible = time > 0 && time < 1;
    if (!fragments.visible) return;
    tiles.forEach(({ x, side, spread, height, size, delay }, index) => {
      const age = T.MathUtils.clamp((time - delay) / (1 - delay), 0, 1);
      const distance = 1 - (1 - age) ** 2;
      const lift = Math.sin(Math.PI * age) * height;
      const scatter = ease(age, 0, .13) * (1 - ease(age, .64, .99));
      const spin = side * age * .44;
      tile.position.set(x * (.53 + .77 * distance) + spin, .017 + lift, side * (.08 + spread * distance) + centerZ);
      tile.rotation.set(side * age * 1.4, x + age * 2.0, age * x);
      tile.scale.setScalar(size * scatter);
      tile.updateMatrix();
      fragments.setMatrixAt(index, tile.matrix);
    });
    fragments.instanceMatrix.needsUpdate = true;
  };
}
