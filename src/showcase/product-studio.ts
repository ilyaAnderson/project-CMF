import type * as T from 'three';
import { cutStudioAperture } from './case-rift';

export function shadeProductStudio(
  material: T.MeshStandardMaterial,
  light: { value: number },
  backdrop: T.Color,
  opening: { value: number },
) {
  material.fog = false;
  material.onBeforeCompile = shader => {
    shader.uniforms.uSweepLight = light;
    shader.uniforms.uSweepBackdrop = { value: backdrop };
    shader.vertexShader = 'varying vec3 vSweepPosition;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvSweepPosition = (modelMatrix * vec4(position, 1.)).xyz;',
    );
    shader.fragmentShader = /* glsl */ `
      varying vec3 vSweepPosition;
      uniform float uSweepLight;
      uniform vec3 uSweepBackdrop;
    ` + shader.fragmentShader.replace('#include <map_fragment>', /* glsl */ `
      #include <map_fragment>
      vec2 texturePosition = vSweepPosition.xz + vec2(0., vSweepPosition.y * .91);
      float plaster = sin(texturePosition.x * 26. + sin(texturePosition.y * 19.))
        * sin(texturePosition.y * 24. + texturePosition.x * 8.);
      diffuseColor.rgb *= 1. + .018 * plaster;
    `).replace('#include <emissivemap_fragment>', /* glsl */ `
      #include <emissivemap_fragment>
      vec2 pool = vec2(vSweepPosition.x - 3.8, vSweepPosition.z - .48);
      float softbox = exp(-dot(pool * vec2(.15, .29), pool * vec2(.15, .29)));
      float backdropFalloff = 1. - smoothstep(-8.5, -1.5, vSweepPosition.z);
      totalEmissiveRadiance += vec3(.092, .127, .181) * softbox + vec3(.018, .029, .045) * backdropFalloff;
    `).replace('#include <colorspace_fragment>', /* glsl */ `
      #include <colorspace_fragment>
      vec3 base = linearToOutputTexel(vec4(uSweepBackdrop, 1.)).rgb;
      gl_FragColor.rgb = mix(base, gl_FragColor.rgb, uSweepLight);
    `);
    cutStudioAperture(shader, opening);
  };
}
