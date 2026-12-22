import { useEffect, useMemo } from "react";
import { useThree } from "@react-three/fiber";
import { Color, DoubleSide, Mesh, ShaderMaterial } from "three";

// Shade the enamel, recessed band and machined bezel in a single program.
// The reflected sky and key light follow the viewing angle without rendering
// another camera, compiling a transmission pass or fetching an environment map.
const vertex = `
  varying vec3 vN;
  varying vec3 vEye;
  varying vec3 vLocal;
  void main() {
    vec4 p = modelViewMatrix * vec4(position, 1.);
    vN = normalMatrix * normal;
    vEye = -p.xyz;
    vLocal = position;
    gl_Position = projectionMatrix * p;
  }
`;

const fragment = `
  uniform vec3 tint;
  uniform float metal;
  uniform float shell;
  varying vec3 vN;
  varying vec3 vEye;
  varying vec3 vLocal;
  void main() {
    vec3 n = normalize(vN);
    vec3 view = normalize(vEye);
    vec3 r = reflect(-view, n);
    float facing = max(dot(n, view), 0.);
    float rim = pow(1. - facing, 3.);
    float light = max(dot(n, normalize(vec3(-.48,.74,.58))),0.);
    float bounce = max(dot(n, normalize(vec3(.6,-.7,-.2))),0.);
    vec3 sky = mix(vec3(.022,.06,.074),vec3(.6,.87,1.),smoothstep(.06,.46,r.y));
    sky += vec3(.42,.73,.6) * pow(max(0.,-r.y),6.);
    float glint = max(0.,dot(r,normalize(vec3(-.67,.65,.32))));
    float edge = max(0.,dot(r,normalize(vec3(.84,.38,-.33))));
    vec3 enamel = tint * (.095 + .91*light + .22*facing + .24*bounce);
    enamel += sky * (.056 + .46*rim) + vec3(.04,.17,.16)*bounce;
    vec3 color = mix(enamel, tint * (.12 + 1.5*sky + .36*light), metal);
    color += vec3(.9,1.,1.) * (.25*pow(glint,9.) + 1.35*pow(glint,145.) + .93*pow(edge,50.));
    color += vec3(.74,1.,.92) * rim * .38;
    if (shell > .5) {
      float y = abs(vLocal.y);
      color *= .54 + .46 * smoothstep(.045,.13,y);
      float pinstripe = 1. - smoothstep(.003,.009,abs(y-.079));
      color = mix(color,vec3(1.,.66,.24)*(.44+.78*light),pinstripe);
    }
    if (!gl_FrontFacing) color = tint*.07 + vec3(.014,.065,.055);
    gl_FragColor = vec4(color,1.);
    #include <colorspace_fragment>
  }
`;

export function CapsuleFinish({color, metal = false}: {color: string; metal?: boolean}) {
  const uniforms = useMemo(() => ({
    tint: {value: new Color(color)}, metal: {value: Number(metal)}, shell: {value: Number(!metal)}
  }), [color, metal]);
  return <shaderMaterial uniforms={uniforms} vertexShader={vertex} fragmentShader={fragment} side={DoubleSide} />;
}

// Link the enamel once during the encounter. Keep the program referenced until
// the real capsule has finished, without rendering a hidden capsule or polling.
export function PrepareCapsuleFinish() {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    if (!gl.extensions.has("KHR_parallel_shader_compile")) return;
    const material = new ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, side: DoubleSide });
    const mesh = new Mesh(undefined, material);
    try {
      gl.compile(mesh, camera, scene);
      gl.getContext().flush();
    } catch {
      material.dispose();
      return;
    } finally {
      mesh.geometry.dispose();
    }
    return () => material.dispose();
  }, [gl, scene, camera]);
  return null;
}
