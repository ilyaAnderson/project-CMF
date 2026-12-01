import * as T from 'three';

const shoreline = /* glsl */ `
  float beachHeight(vec2 p) {
    return .074*p.y+.005*sin(p.x*.81+p.y*1.41)+.009*sin(p.y*.49-p.x*.32);
  }
  float swash(vec2 p, float t, float advance) {
    return -3.09+.17*sin(p.x*.68)+.17*sin(p.x*1.71)+.11*p.x
      +.53*cos(.982*t)+.17*sin(1.964*t-.48*p.x)+advance*3.4;
  }
`;
const waterFunctions = /* glsl */ `
  float wavePhase(vec2 p, float t) {
    return 2.40*p.y-3.707*t+.43*sin(.83*p.x)+.4*sin(p.y*.29+p.x*.61)+.24*sin(2.3*p.x+.13*p.y);
  }
  float swell(vec2 p, float t) {
    float q=.5+.5*cos(wavePhase(p,t));
    float fade=1.-.91*smoothstep(13.,47.,-p.y);
    return fade*((pow(q,9.)-.106)*(.15+.19*smoothstep(2.6,13.,-p.y))
      +.032*sin(3.9*p.y+.38*p.x-1.6*t)+.014*sin(7.7*p.y+.23*p.x+2.2*t));
  }
  float surface(vec2 p, float t, float advance) {
    float wave=swell(p,t);
    float nearEdge=smoothstep(-1.25,-.29,p.y-swash(p,t,advance));
    float deepWater=-.325+wave;
    return mix(deepWater,max(deepWater,beachHeight(p)+.035+(wave+.035)*.12),nearEdge);
  }
`;
const foamNoise = /* glsl */ `
  vec2 hash2(vec2 point) {
    vec3 n=fract(vec3(point.xyx)*vec3(.1031,.1030,.0973));
    n+=dot(n,n.yzx+33.33);
    return fract((n.xx+n.yz)*n.zy);
  }
  float noise(vec2 p) {
    vec2 i=floor(p), u=fract(p);
    u=u*u*(3.-2.*u);
    return mix(mix(hash2(i).x,hash2(i+vec2(1,0)).x,u.x),
      mix(hash2(i+vec2(0,1)).x,hash2(i+1.).x,u.x),u.y);
  }
  float cells(vec2 p) {
    vec2 i=floor(p), f=fract(p);
    float nearest=8., second=8.;
    for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){
      vec2 offset=vec2(float(x),float(y));
      vec2 d=offset+hash2(i+offset)-f;
      float r=dot(d,d);
      second=min(second,max(nearest,r));
      nearest=min(nearest,r);
    }
    return sqrt(second)-sqrt(nearest);
  }
`;

function coastMesh(group: T.Group, name: string) {
  const mesh = group.getObjectByName(name);
  if (!(mesh instanceof T.Mesh) || !(mesh.material instanceof T.MeshStandardMaterial)) {
    throw new Error(`Invalid coast mesh: ${name}`);
  }
  return mesh as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>;
}

export function prepareCoast(group: T.Group, clock: { value: number }, advance: { value: number }) {
  const skyMesh = coastMesh(group, 'CoastSky');
  const skyTexture = skyMesh.material.emissiveMap;
  const sand = coastMesh(group, 'BeachSand');
  const sandTexture = sand.material.map;
  if (!skyTexture || !sandTexture) throw new Error('Missing coast textures');
  for (const texture of [sandTexture, sand.material.normalMap, coastMesh(group, 'ShorePebbles').material.map]) {
    if (texture) texture.anisotropy = 8;
  }
  skyMesh.material.dispose();
  const sky = new T.MeshBasicMaterial({ map: skyTexture, side: T.DoubleSide, fog: false, toneMapped: false });
  (skyMesh as T.Mesh).material = sky;
  skyMesh.receiveShadow = false;

  sand.material.onBeforeCompile = (shader) => {
    shader.uniforms.uSurfTime = clock;
    shader.uniforms.uSurfAdvance = advance;
    shader.vertexShader = 'varying vec3 vSandWorld;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvSandWorld = (modelMatrix * vec4(position,1.)).xyz;',
    );
    shader.fragmentShader = `varying vec3 vSandWorld; uniform float uSurfTime, uSurfAdvance;\n${shoreline}${foamNoise}\n` +
      shader.fragmentShader.replace('#include <map_fragment>', /* glsl */ `
        #include <map_fragment>
        float tideLine=swash(vSandWorld.xz,uSurfTime,uSurfAdvance);
        float wetLine=max(tideLine+.55,-2.36+.12*vSandWorld.x+.14*sin(vSandWorld.x*1.7));
        float wet=1.-smoothstep(-.16,.85,vSandWorld.z-wetLine+noise(vSandWorld.xz*4.5)*.11);
        diffuseColor.rgb*=mix(vec3(1.),vec3(.43,.45,.48),wet*.73);
        vec2 sandAt=vSandWorld.xz;
        vec2 stoneFoot=(sandAt-vec2(1.48,.13))/vec2(.55,.41);
        vec2 caseFoot=(sandAt-vec2(-.12,.34))/vec2(.69,.33);
        vec2 castFoot=(sandAt-vec2(1.86,.34))/vec2(.88,.43);
        float contact=max(exp(-2.2*dot(stoneFoot,stoneFoot)),exp(-2.5*dot(caseFoot,caseFoot)));
        float castShade=exp(-2.4*dot(castFoot,castFoot));
        diffuseColor.rgb*=1.-max(.49*contact,.26*castShade);
      `).replace('#include <roughnessmap_fragment>', /* glsl */ `
        #include <roughnessmap_fragment>
        roughnessFactor=mix(roughnessFactor,.24,wet*.85);
      `);
  };

  const sea = coastMesh(group, 'CoastWater');
  sea.material.dispose();
  (sea as T.Mesh).material = new T.ShaderMaterial({
    uniforms: { uSurfTime: clock, uSurfAdvance: advance, uSky: { value: skyTexture }, uSand: { value: sandTexture } },
    vertexShader: /* glsl */ `
      varying vec3 vSea;
      varying vec2 vSlope;
      uniform float uSurfTime, uSurfAdvance;
      ${shoreline}${waterFunctions}
      void main() {
        vec3 p=(modelMatrix*vec4(position,1.)).xyz;
        p.y=surface(p.xz,uSurfTime,uSurfAdvance);
        vSea=p;
        const float spacing=.078;
        vSlope=vec2(
          surface(p.xz+vec2(spacing,0.),uSurfTime,uSurfAdvance)-surface(p.xz-vec2(spacing,0.),uSurfTime,uSurfAdvance),
          surface(p.xz+vec2(0.,spacing),uSurfTime,uSurfAdvance)-surface(p.xz-vec2(0.,spacing),uSurfTime,uSurfAdvance)
        )/(2.*spacing);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vSea;
      varying vec2 vSlope;
      uniform float uSurfTime, uSurfAdvance;
      uniform sampler2D uSky,uSand;
      ${shoreline}${waterFunctions}${foamNoise}
      vec3 horizon(vec3 dir) {
        vec2 uv=vec2(atan(dir.x,-dir.z)/6.283185+.5,(asin(clamp(dir.y,-.119,.67))+.12)/.86);
        return texture2D(uSky,vec2(uv.x,1.-uv.y)).rgb;
      }
      void main() {
        vec2 p=vSea.xz;
        float t=uSurfTime, lip=swash(p,t,uSurfAdvance)-p.y;
        float warp=noise(p*vec2(11.,16.)+vec2(.1*t,-.73*t));
        if(lip<-.095+.07*warp) discard;
        vec3 eye=normalize(cameraPosition-vSea);
        float d=distance(cameraPosition,vSea);
        float distantDetail=1.-.74*smoothstep(21.,86.,d);
        float chop=sin(21.*p.x+9.*p.y+t*2.7)*.075+cos(32.*p.x-31.*p.y-t*1.7)*.024;
        float ripple=cos(17.*p.y-4.*p.x-t*4.3+2.*warp)*.095;
        vec3 N=normalize(vec3(-vSlope.x-chop*distantDetail,1.,-vSlope.y-ripple*distantDetail));
        vec3 reflectionNormal=normalize(mix(N,vec3(0.,1.,0.),.18));
        vec3 refl=reflect(-eye,reflectionNormal);
        float fresnel=.026+.974*pow(1.-clamp(dot(N,eye),0.,1.),4.5);
        vec3 incoming=horizon(refl);
        float depth=smoothstep(.04,1.35,lip);
        vec3 sand=texture2D(uSand,vec2(p.x,p.y)/2.5).rgb*vec3(.33,.31,.29);
        vec3 blue=mix(vec3(.026,.106,.114),vec3(.011,.050,.079),smoothstep(.0,25.,-p.y));
        vec3 water=mix(sand,blue,.15+.85*depth);
        float glint=pow(max(0.,dot(refl,normalize(vec3(-.57,.14,-.69)))),46.);
        water=mix(water,mix(incoming,vec3(.30,.39,.48),1.-distantDetail),min(.68,fresnel*.76)) + glint*vec3(.34,.23,.14);
        float crest=.5+.5*cos(wavePhase(p,t));
        float breakNoise=noise(vec2(p.x*.66,p.y*.87)+.27*warp);
        float breakBands=smoothstep(.915,.998,crest+.24*(breakNoise-.65));
        float ragged=smoothstep(.23,.66,warp+.29*breakNoise);
        float lacing=0.;
        if(d<48.) {
          vec2 foamUV=p*vec2(9.4,12.8)+vec2(.08*t,-.92*t);
          foamUV+=vec2(noise(p*4.1+t*.39),warp)*1.7;
          lacing=1.-smoothstep(.030,.145,cells(foamUV));
          lacing*=1.-smoothstep(24.,48.,d);
        }
        float front=1.-smoothstep(.12,.51,lip+warp*.18);
        float residue=1.-smoothstep(.33,1.14,lip);
        float foam=max(front*(.53+.47*ragged),residue*lacing*.75);
        float brokenCrest=smoothstep(.35,.68,breakNoise+.14*warp);
        float spilling=breakBands*brokenCrest*(.29+.55*ragged+.16*lacing);
        spilling*=smoothstep(.40,1.7,lip)*(1.-.77*smoothstep(13.,47.,d));
        foam=max(foam,spilling);
        vec3 aerated=mix(vec3(.43,.58,.64),vec3(.92,.97,.98),.45+.50*warp);
        vec3 color=mix(water,aerated,clamp(foam,0.,1.));
        color=mix(color,vec3(.25,.33,.41),smoothstep(20.,100.,d)*.91);
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  sea.receiveShadow = false;
  sea.frustumCulled = false;
}

export function makeSurfTransition() {
  const screen = new T.Scene();
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const plane = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: { uProgress: { value: 0 } },
    vertexShader: 'varying vec2 vSurfUv; void main(){vSurfUv=uv; gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: /* glsl */ `
      varying vec2 vSurfUv;
      uniform float uProgress;
      ${foamNoise}
      void main() {
        float t=uProgress;
        vec2 p=vSurfUv;
        float jitter=noise(p*vec2(6.,4.))-.5;
        float edge=p.y+.21*(p.x-.5)+jitter*.25;
        float sweep=smoothstep(edge-.19,edge+.035,t*2.85-.24);
        float retreat=smoothstep(.57,1.,t);
        float opacity=sweep*(1.-retreat);
        float lace=1.-smoothstep(.013,.18,cells(p*vec2(76.,53.)+vec2(0.,-13.*t)));
        float wash=noise(p*vec2(16.,11.)+vec2(.4,-3.3*t));
        vec3 white=mix(vec3(.76,.85,.89),vec3(.97,.982,.985),.36+sweep*.24+lace*.24+wash*.16);
        gl_FragColor=vec4(white,opacity);
        #include <colorspace_fragment>
      }
    `,
  }));
  plane.frustumCulled = false;
  screen.add(plane);
  return {
    render(renderer: T.WebGLRenderer, progress: number) {
      if (progress <= .086 || progress >= .133) return;
      plane.material.uniforms.uProgress.value = (progress - .086) / .047;
      renderer.autoClear = false;
      renderer.render(screen, camera);
      renderer.autoClear = true;
    },
    dispose() {
      plane.geometry.dispose();
      plane.material.dispose();
    },
  };
}
