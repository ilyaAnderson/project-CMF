import * as T from 'three';

const ease = T.MathUtils.smoothstep;

export function createCaseRift(scene: T.Scene) {
  const opening = { value: 0 };
  const opacity = { value: 0 };
  const cut = new T.Mesh(
    new T.PlaneGeometry(3.9, 2.55),
    new T.ShaderMaterial({
      uniforms: { opening, opacity },
      transparent: true,
      depthWrite: false,
      vertexShader: `
        varying vec2 vRift;
        void main() {
          vRift = uv - .5;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }
      `,
      fragmentShader: `
        varying vec2 vRift;
        uniform float opening;
        uniform float opacity;
        void main() {
          vec2 cell = floor(vRift * vec2(47.,31.));
          vec2 pixel = (cell + .5) / vec2(47.,31.);
          float seam = pixel.y + .09 * pixel.x + .028 * sin(pixel.x * 17.);
          float jagged = .92 + .16 * fract(sin(dot(cell, vec2(13.1,74.9))) * 13758.54);
          float rim = abs(pixel.x) / (.43 * opening) + pow(abs(seam) / (.32 * opening), 1.45);
          rim *= jagged;
          if (rim > 1.13) discard;
          float edge = smoothstep(.72, 1.04, rim);
          vec3 cavity = mix(vec3(.016,.023,.032), vec3(.064,.087,.11), smoothstep(-.30,.29,seam));
          vec3 hotEdge = mix(vec3(.22,.31,.39), vec3(.70,.205,.075), step(0.,seam));
          gl_FragColor = vec4(mix(cavity, hotEdge, edge * .86), opacity * (1. - smoothstep(1.02,1.13,rim)));
          #include <colorspace_fragment>
        }
      `,
    }),
  );
  cut.rotation.x = -Math.PI / 2;
  cut.position.set(0, -.007, .04);
  scene.add(cut);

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
    opening.value = ease(progress, .416, .438) * (1 - ease(progress, .450, .468));
    opacity.value = ease(progress, .416, .427) * (1 - ease(progress, .454, .470));
    cut.visible = opening.value > .005;
    const time = T.MathUtils.clamp((progress - .417) / .053, 0, 1);
    fragments.visible = time > 0 && time < 1;
    if (!fragments.visible) return;
    tiles.forEach(({ x, side, spread, height, size, delay }, index) => {
      const age = T.MathUtils.clamp((time - delay) / (1 - delay), 0, 1);
      const distance = 1 - (1 - age) ** 2;
      const lift = Math.sin(Math.PI * age) * height;
      const scatter = ease(age, 0, .13) * (1 - ease(age, .64, .99));
      tile.position.set(x * (.53 + .77 * distance), .017 + lift, side * (.08 + spread * distance) + .04);
      tile.rotation.set(side * age * 1.4, x + age * 2.0, age * x);
      tile.scale.setScalar(size * scatter);
      tile.updateMatrix();
      fragments.setMatrixAt(index, tile.matrix);
    });
    fragments.instanceMatrix.needsUpdate = true;
  };
}
