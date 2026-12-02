import type * as T from 'three';

export const windowStudioX = 13.4;

export function shadeWindowStudio(
  material: T.MeshStandardMaterial,
  receivesSunlight: boolean,
  entry: { value: number },
  background: T.Color,
) {
  // Project sunlight through the same arched openings and mullions modelled in Blender.
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindowEntry = entry;
    shader.uniforms.uWindowBackground = { value: background };
    shader.vertexShader = 'varying vec3 vLoftWorld;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvLoftWorld = (modelMatrix * vec4(position,1.)).xyz;',
    );
    shader.fragmentShader = /* glsl */ `
      varying vec3 vLoftWorld;
      uniform float uWindowEntry;
      uniform vec3 uWindowBackground;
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
      `).replace('#include <colorspace_fragment>', /* glsl */ `
        #include <colorspace_fragment>
        // Keep walls opaque as their colour emerges from the white studio.
        vec3 windowBackground = linearToOutputTexel(vec4(uWindowBackground, 1.)).rgb;
        gl_FragColor.rgb = mix(windowBackground, gl_FragColor.rgb, uWindowEntry);
      `);
  };
  material.customProgramCacheKey = () => receivesSunlight ? 'window-studio-sun' : 'window-studio-bounce';
}
