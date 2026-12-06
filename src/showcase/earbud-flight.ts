import { MathUtils, type Euler, type Object3D, type Vector3 } from 'three';

const ease = MathUtils.smoothstep;
const mix = MathUtils.lerp;

export function poseEarbud(
  ear: Object3D,
  home: { pos: Vector3; rot: Euler; scale: Vector3 },
  progress: number,
  left: boolean,
  lineup: boolean,
) {
  ear.position.copy(home.pos);
  ear.rotation.copy(home.rot);
  ear.scale.copy(home.scale);

  // Lift only once the rear of the bud has cleared the front lip of its pocket.
  const pull = lineup ? 0 : ease(progress, left ? .231 : .238, left ? .240 : .248);
  const lift = ease(progress, left ? .242 : .250, left ? .276 : .280);
  const display = ease(progress, .269, .302);
  const layOut = left ? .09 : .53;
  const height = left ? 2.15 : 1.63;
  const displayDepth = left ? 1 : .58;
  const forward = left ? 2.45 : 2.78;
  const depth = mix(pull * forward, displayDepth, ease(progress, .274, .291));

  // Let the case clear the rift and open below the pair, then return on
  // separate depth lanes. Only the final push follows the pocket axis.
  const moveAside = ease(progress, .417, .435);
  const lineUp = ease(progress, left ? .451 : .462, left ? .465 : .476);
  const seat = ease(progress, left ? .465 : .476, left ? .474 : .485);
  const sideLane = left ? -1.02 : 1.04;
  const aboveLid = left ? 2.42 : 1.85;

  // The seated mesh fits between the inner tray and the inside face of the lid.
  const seated = lineup ? 1 : 1 - pull * (1 - seat);
  ear.position.z -= .052 * seated;
  ear.scale.z *= 1 - .24 * seated;
  if (lineup) return;

  ear.position.x += mix(lift * layOut, sideLane, moveAside) * (1 - lineUp);
  ear.position.y += mix(lift * height, aboveLid, moveAside) * (1 - lineUp);
  ear.position.z += mix(depth, forward, moveAside) * (1 - seat);
  const turn = lift * (1 - lineUp);
  ear.rotation.z = mix(home.rot.z, left ? .12 : -.24, turn);
  ear.rotation.y += (left ? mix(1.04, -.12, display) : -.51) * turn;
}
