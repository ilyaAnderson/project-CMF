import * as T from 'three';
import { budsExplodeEnd, neckStudioCut } from './chapters';
import { poseNeckbandFlight } from './neckband-flight';

type CableData = {
  centers: [number, number, number][];
  ringV: number[];
  start: string;
  end: string;
  stiff: boolean;
};

const sampleRate = 100;
const fixedStep = 1 / sampleRate;

function spring(stiffness: number, damping: number, mass: number) {
  const position = new T.Vector3(), velocity = new T.Vector3();
  return (force: T.Vector3) => {
    velocity.addScaledVector(force, fixedStep / mass)
      .addScaledVector(position, -fixedStep * stiffness / mass)
      .multiplyScalar(1 / (1 + damping * fixedStep / mass));
    position.addScaledVector(velocity, fixedStep);
    return position.clone().clampLength(0, .46);
  };
}

function sampleInertia(layout: T.Object3D, from: number, to: number, seconds: number) {
  const body = new T.Object3D();
  const nominalEye = new T.Vector3(-1.14, 3.44, 6.91);
  const localOrientation = new T.Quaternion(), position = new T.Vector3(), force = new T.Vector3();
  const count = Math.round(seconds * sampleRate);
  const clip = [spring(24, 5.2, 1.0), spring(33, 5.6, .82), spring(89, 11, 1.4)];
  const frames: T.Vector3[][] = [];
  const trajectory = Array.from({ length: count + 1 }, (_, frame) => {
    const p = T.MathUtils.lerp(from, to, frame / count);
    poseNeckbandFlight(body, p, nominalEye, false);
    return { position: body.position.clone(), rotation: body.quaternion.clone() };
  });
  const result = clip.map(() => new T.Vector3());
  for (let frame = 0; frame <= count; frame++) {
    // Measured in the layout frame so a turn of the collar moves the leads behind it.
    // Sample the trajectory before rendering so scrubbing backwards reproduces every pose.
    const current = trajectory[frame];
    const before = trajectory[Math.max(0, frame - 3)].position;
    const after = trajectory[Math.min(count, frame + 3)].position;
    position.copy(current.position).multiplyScalar(2).sub(before).sub(after);
    localOrientation.copy(current.rotation).multiply(layout.quaternion).invert();
    force.copy(position).multiplyScalar(1 / (3 * fixedStep) ** 2)
      .applyQuaternion(localOrientation).clampLength(0, 29);
    frames.push(clip.map((step) => step(force)));
  }
  return (progress: number) => {
    const frame = T.MathUtils.clamp((progress - from) / (to - from), 0, 1) * count;
    const index = Math.floor(frame);
    return result.map((value, i) =>
      value.lerpVectors(frames[index][i], frames[Math.min(count, index + 1)][i], frame - index));
  };
}

function fitCableLength(points: T.Vector3[], along: number[], restLength: number) {
  const shape = points.map(() => new T.Vector3()), chord = points.map(() => new T.Vector3());
  const lengths = new Float32Array(points.length);
  const end = points.length - 1;
  const previous = new T.Vector3(), current = new T.Vector3();
  return () => {
    for (let i = 0; i <= end; i++) {
      chord[i].lerpVectors(points[0], points[end], along[i]);
      shape[i].subVectors(points[i], chord[i]);
    }
    const measure = (bend: number) => {
      let length = 0;
      previous.copy(chord[0]);
      for (let i = 1; i <= end; i++) {
        current.copy(chord[i]).addScaledVector(shape[i], bend);
        length += previous.distanceTo(current);
        previous.copy(current);
      }
      return length;
    };
    let lo = 0, hi = 1.8;
    for (let pass = 0; pass < 9; pass++) {
      const bend = (lo + hi) / 2;
      if (measure(bend) < restLength) lo = bend;
      else hi = bend;
    }
    const scale = (lo + hi) / 2;
    for (let i = 0; i <= end; i++) {
      shape[i].multiplyScalar(scale).add(chord[i]);
      if (i) lengths[i] = lengths[i - 1] + shape[i - 1].distanceTo(shape[i]);
    }
    let segment = 0;
    for (let i = 1; i < end; i++) {
      const distance = along[i] * lengths[end];
      while (segment < end - 1 && lengths[segment + 1] < distance) segment++;
      const span = lengths[segment + 1] - lengths[segment];
      points[i].lerpVectors(shape[segment], shape[segment + 1], (distance - lengths[segment]) / Math.max(span, 1e-6));
    }
  };
}

function driveCable(mesh: T.Mesh, start: T.Object3D, end: T.Object3D, data: CableData, lead: number) {
  const geometry = mesh.geometry;
  const position = geometry.getAttribute('position') as T.BufferAttribute;
  const normal = geometry.getAttribute('normal') as T.BufferAttribute;
  const uv = geometry.getAttribute('uv');
  const tangent = geometry.getAttribute('tangent') as T.BufferAttribute | undefined;
  const bindPosition = position.clone(), bindNormal = normal.clone(), bindTangent = tangent?.clone();
  for (const attribute of [position, normal, tangent]) attribute?.setUsage(T.DynamicDrawUsage);
  mesh.frustumCulled = false;

  const centers = data.centers.map((center) => new T.Vector3(...center));
  const points = centers.map((center) => center.clone());
  const last = centers.length - 1;
  start.updateMatrix();
  end.updateMatrix();
  const firstSocket = centers[0].clone().applyMatrix4(start.matrix.clone().invert());
  const lastSocket = centers[last].clone().applyMatrix4(end.matrix.clone().invert());
  const along = data.ringV.map((v) => (v - data.ringV[0]) / (data.ringV[last] - data.ringV[0]));
  const restLength = centers.reduce((length, center, i) => length + (i ? center.distanceTo(centers[i - 1]) : 0), 0);
  const conserveLength = fitCableLength(points, along, restLength);
  const directions = centers.map((_, i) => centers[Math.min(last, i + 1)].clone().sub(centers[Math.max(0, i - 1)]).normalize());
  const rotation = centers.map(() => new T.Quaternion());
  const ringIndices = Array.from({ length: uv.count }, (_, i) => {
    const v = uv.getY(i);
    let lo = 0, hi = last;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (data.ringV[mid] < v) lo = mid;
      else hi = mid;
    }
    return v - data.ringV[lo] < data.ringV[hi] - v ? lo : hi;
  });
  const shiftStart = new T.Vector3(), shiftEnd = new T.Vector3();
  const value = new T.Vector3(), direction = new T.Vector3(), sway = new T.Vector3(), trailing = new T.Vector3();
  return (motion: T.Vector3[], active: boolean) => {
    if (!active && !position.version) return;
    if (!active) {
      position.array.set(bindPosition.array);
      normal.array.set(bindNormal.array);
      if (tangent && bindTangent) tangent.array.set(bindTangent.array);
    } else {
      start.updateMatrix();
      end.updateMatrix();
      shiftStart.copy(firstSocket).applyMatrix4(start.matrix).sub(centers[0]);
      shiftEnd.copy(lastSocket).applyMatrix4(end.matrix).sub(centers[last]);
      sway.copy(motion[data.stiff ? 2 : lead]).multiplyScalar(data.stiff ? .67 : .43);
      trailing.copy(motion[data.stiff ? 0 : 1 - lead]).multiplyScalar(data.stiff ? .18 : .23);
      for (let i = 0; i <= last; i++) {
        const u = along[i], envelope = Math.sin(Math.PI * u);
        points[i].copy(centers[i]).addScaledVector(shiftStart, 1 - u).addScaledVector(shiftEnd, u)
          .addScaledVector(sway, envelope).addScaledVector(trailing, envelope * Math.sin(Math.PI * 2 * u));
      }
      // Fit the displaced curve to the sleeve's length and keep its weave registered to the arc.
      conserveLength();
      for (let i = 0; i <= last; i++) {
        direction.subVectors(points[Math.min(last, i + 1)], points[Math.max(0, i - 1)]).normalize();
        rotation[i].setFromUnitVectors(directions[i], direction);
      }
      for (let i = 0; i < ringIndices.length; i++) {
        const ring = ringIndices[i];
        const turn = rotation[ring];
        value.fromBufferAttribute(bindPosition, i).sub(centers[ring]).applyQuaternion(turn).add(points[ring]);
        position.setXYZ(i, value.x, value.y, value.z);
        value.fromBufferAttribute(bindNormal, i).applyQuaternion(turn);
        normal.setXYZ(i, value.x, value.y, value.z);
        if (tangent && bindTangent) {
          value.fromBufferAttribute(bindTangent, i).applyQuaternion(turn);
          tangent.setXYZW(i, value.x, value.y, value.z, bindTangent.getW(i));
        }
      }
    }
    position.needsUpdate = normal.needsUpdate = true;
    if (tangent) tangent.needsUpdate = true;
  };
}

export function prepareNeckbandDynamics(root: T.Group) {
  const prepareLayout = (name: string, from: number, to: number, seconds: number) => {
    const layout = root.getObjectByName(name)!;
    const nodes = new Map<string, T.Object3D>();
    layout.traverse((object) => {
      if (typeof object.userData.name === 'string') nodes.set(object.userData.name, object);
    });
    const inertia = sampleInertia(layout, from, to, seconds);
    const pods = ['Left magnetic earphone', 'Right magnetic earphone'].map((name) => {
      const pod = (nodes.get(name) ?? nodes.get(name + ' • tracking'))!;
      return { pod, position: pod.position.clone(), rotation: pod.quaternion.clone() };
    });
    const cables: ReturnType<typeof driveCable>[] = [];
    layout.traverse((object) => {
      if (!(object instanceof T.Mesh) || typeof object.userData.cableRig !== 'string') return;
      const data = JSON.parse(object.userData.cableRig) as CableData;
      const start = nodes.get(data.start), end = nodes.get(data.end);
      if (!start || !end) return;
      cables.push(driveCable(object, start, end, data, data.end.startsWith('Right') ? 1 : 0));
      if (object.material instanceof T.MeshStandardMaterial) {
        for (const texture of [object.material.map, object.material.normalMap]) {
          if (texture) texture.anisotropy = 8;
        }
      }
    });
    if (cables.length !== 3) return () => {};
    const angle = new T.Euler(), turn = new T.Quaternion();
    let wasFlying = false;
    return (p: number, flying: boolean) => {
      if (!flying && !wasFlying) return;
      wasFlying = flying;
      const motion = inertia(p);
      pods.forEach(({ pod, position, rotation }, i) => {
        const lag = motion[i];
        pod.position.copy(position);
        pod.quaternion.copy(rotation);
        if (!flying) return;
        pod.position.addScaledVector(lag, .78);
        angle.set(.97 * lag.z, .70 * lag.y, -.71 * lag.x);
        pod.quaternion.multiply(turn.setFromEuler(angle));
      });
      for (const update of cables) update(motion, flying);
    };
  };
  const entry = prepareLayout('AssembledLayout', budsExplodeEnd, neckStudioCut - .0001, 1.4);
  const pass = prepareLayout('TrackingLayout', neckStudioCut, .629, 3.65);
  return (p: number, flying: boolean) => {
    if (!flying) {
      entry(p, false);
      pass(p, false);
    } else if (p < neckStudioCut) {
      entry(p, true);
    } else {
      pass(p, true);
    }
  };
}
