import * as T from 'three';
import { budsExplodeEnd, neckStudioCut } from './chapters';

export const windowStudioX = 13.4;
const smooth = (p: number, from: number, to: number) => T.MathUtils.smoothstep(p, from, to);
const whiteRoomFlight = new T.CatmullRomCurve3([
  new T.Vector3(4.5, 3.78, -.37),
  new T.Vector3(1.75, 3.30, -.01),
  new T.Vector3(-.66, 2.64, .48),
  new T.Vector3(-.89, 2.85, 2.04),
  new T.Vector3(-1.42, 3.20, 4.65),
], false, 'centripetal');

export function poseNeckbandFlight(neck: T.Object3D, p: number, eye: T.Vector3, compact: boolean) {
  if (p < neckStudioCut) {
    const approach = smooth(p, budsExplodeEnd, .439);
    const pass = smooth(p, .436, neckStudioCut);
    whiteRoomFlight.getPoint(T.MathUtils.clamp((p - budsExplodeEnd) / .037, 0, 1), neck.position);
    neck.position.x = T.MathUtils.lerp(neck.position.x, eye.x - .10, pass);
    neck.position.y = T.MathUtils.lerp(neck.position.y, eye.y + .05, pass);
    neck.position.z = T.MathUtils.lerp(neck.position.z, eye.z + 2.2, pass);
    neck.rotation.set(
      T.MathUtils.lerp(.14, -.18, approach) - .30 * pass,
      T.MathUtils.lerp(.61, -.11, approach) - .68 * pass,
      T.MathUtils.lerp(-.26, -.085, approach) + .43 * pass,
    );
    neck.scale.setScalar(T.MathUtils.lerp(1.06, 1.53, approach));
    return;
  }

  // Ease into the long pass, then let its shallow bank dip and settle.
  const phase = T.MathUtils.clamp((p - neckStudioCut) / (.625 - neckStudioCut), 0, 1);
  const travel = phase - .116 * Math.sin(2 * Math.PI * phase);
  const drift = Math.sin(travel * 2 * Math.PI);
  const bank = Math.sin(Math.PI * phase) * Math.sin(2.9 * Math.PI * phase);
  neck.position.set(
    windowStudioX + 8.15 - travel * 15.9,
    (compact ? 2.50 : 2.42) + drift * .20 + bank * .072,
    .85 + .26 * Math.sin(Math.PI * travel) + bank * .12,
  );
  neck.rotation.set(-.11 + .045 * bank, travel * .17 - .12, -.037 + .079 * bank);
}

export function shadeWindowStudio(material: T.MeshStandardMaterial, receivesSunlight: boolean) {
  // Project sunlight through the same arched openings and mullions modelled in Blender.
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = 'varying vec3 vLoftWorld;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvLoftWorld = (modelMatrix * vec4(position,1.)).xyz;',
    );
    shader.fragmentShader = /* glsl */ `
      varying vec3 vLoftWorld;
      float windowGap(float d, float halfWidth, float softness) {
        return smoothstep(halfWidth-softness, halfWidth+softness, abs(d));
      }
      float projectedWindow(vec3 local) {
        float distanceFromWall = local.x + 5.75;
        float y = local.y + distanceFromWall * .69;
        float z = local.z + distanceFromWall * .43;
        float bay = floor((z+6.175)/3.05);
        float offset = z - (-4.65 + 3.05*bay);
        float blur = .035 + .006 * max(0.,distanceFromWall);
        float opening = 1.-smoothstep(1.225-blur,1.225+blur,length(vec2(offset,max(y-3.64,0.))));
        opening *= smoothstep(.82,.98,y) * step(0.,bay) * step(bay,3.);
        opening *= windowGap(offset-.408,.051,blur)*windowGap(offset+.408,.051,blur);
        opening *= windowGap(y-1.83,.051,blur)*windowGap(y-2.77,.051,blur)*windowGap(y-3.64,.054,blur);
        return opening;
      }
    ` + shader.fragmentShader.replace('#include <map_fragment>', /* glsl */ `
        #include <map_fragment>
        vec3 local = vLoftWorld - vec3(${windowStudioX.toFixed(2)},0.,0.);
        float patina = sin(local.z*2.35+local.x*1.14)*sin(local.x*3.48+local.y*2.62);
        float corner = smoothstep(4.2,5.75,abs(local.x)) * smoothstep(4.1,7.2,-local.z);
        diffuseColor.rgb *= 1. + patina * .025 - .18*corner;
      `).replace('#include <emissivemap_fragment>', /* glsl */ `
        #include <emissivemap_fragment>
        float pool = .54 + .46*exp(-dot(local.xz+vec2(.65,1.0),local.xz+vec2(.65,1.0))*.033);
        float overheadBounce = smoothstep(4.15,5.75,local.y);
        float skySpill = smoothstep(3.2,5.7,abs(local.x));
        totalEmissiveRadiance += vec3(.022,.035,.053)*pool + vec3(.064,.091,.119)*overheadBounce;
        totalEmissiveRadiance += vec3(.018,.029,.041)*skySpill;
        ${receivesSunlight ? 'totalEmissiveRadiance += vec3(.21,.22,.21) * projectedWindow(local);' : ''}
      `);
  };
  material.customProgramCacheKey = () => receivesSunlight ? 'window-studio-sun' : 'window-studio-bounce';
}

export function makeNeckbandHandoff() {
  const screen = new T.Scene();
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const mesh = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: { uPosition: { value: 0 } },
    vertexShader: `
      varying vec2 vLens;
      void main(){vLens=position.xy;gl_Position=vec4(position.xy,0.,1.);}
    `,
    fragmentShader: `
      uniform float uPosition;
      varying vec2 vLens;
      void main(){
        float arc=vLens.x+.26*vLens.y+.085*vLens.y*vLens.y;
        float centre=mix(3.0,-3.0,uPosition);
        float chord=arc-centre;
        float shade=1.-smoothstep(1.29,1.70,abs(chord));
        vec3 rubber=mix(vec3(.26,.021,.014),vec3(.76,.113,.055),.46+.33*sin(chord*1.7+.8*vLens.y));
        float edge=chord-.46;
        rubber+=vec3(.10,.033,.015)*exp(-9.*edge*edge);
        gl_FragColor=vec4(rubber,shade);
        #include <colorspace_fragment>
      }
    `,
  }));
  mesh.frustumCulled = false;
  screen.add(mesh);
  return {
    render(renderer: T.WebGLRenderer, p: number) {
      const t = (p - (neckStudioCut - .013)) / .026;
      if (t <= 0 || t >= 1) return;
      mesh.material.uniforms.uPosition.value = t;
      renderer.autoClear = false;
      renderer.render(screen, camera);
      renderer.autoClear = true;
    },
    dispose() {
      mesh.geometry.dispose();
      mesh.material.dispose();
    },
  };
}
