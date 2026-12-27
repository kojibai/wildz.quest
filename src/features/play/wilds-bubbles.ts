import * as THREE from "three";
import { cloudLightFor } from "./wilds-cloud-light";
import { GOLDEN_ANGLE } from "./wilds-natural-form";

// One outlet at each of the original five water hint centres. The sign of
// the seed distinguishes the large bead at the mouth from its small trail.
export function createClueBubbles() {
  const positions = new Float32Array(5 * 7 * 3);
  for (let i = 0; i < 5; ++i) {
    for (let j = 0; j < 7; ++j) {
      const k = i * 7 + j;
      const angle = k * GOLDEN_ANGLE;
      const reach = j ? .058 + .012 * j : 0;
      positions[3*k] = (i-2) * .125 + reach * Math.sin(angle);
      positions[3*k+1] = (j ? 1 : -1) * (.04 + (k * .618034 % 1) * .38);
      positions[3*k+2] = (i % 2 ? -.1 : .08) + reach * Math.cos(angle);
    }
  }
  return positions;
}

// Both the existing swim wake and a water encounter use one points program.
// The wake keeps its world-space CPU trajectory. Clue centres are static on
// the CPU, including their hit geometry. Only the visual film moves.
export function createBubbleFilm(mode: "wake" | "surface" | "column") {
  const phase = { value: new THREE.Vector2(mode === "wake" ? 0 : mode === "surface" ? 1 : 2, 0) };
  const film = "varying vec3 film;\nvarying vec4 filmSun;\n";
  const compile: THREE.PointsMaterial["onBeforeCompile"] = (shader, renderer) => {
    shader.uniforms.wildsCloudRay = cloudLightFor(renderer).wildsCloudRay;
    shader.uniforms.wildsBubble = phase;
    shader.vertexShader = film + "uniform vec2 wildsBubble;\nuniform vec4 wildsCloudRay;\n" + shader.vertexShader
      .replace("#include <begin_vertex>", `
        #include <begin_vertex>
        vec3 light = normalize(vec3(wildsCloudRay.x,1.,wildsCloudRay.y));
        filmSun = vec4(mat3(viewMatrix)*light,min(1.,1.56*wildsCloudRay.w));
        float diameter = 1.;
        film = vec3(1.,1.,0.);
        if (wildsBubble.x > .5) {
          float seed = abs(position.y) * 2.61;
          float sizeMix = fract(seed * 19.);
          float age = fract(seed + wildsBubble.y * (.55 + sizeMix * .38));
          float sway = seed * 42. + age * 4.;
          diameter = position.y < 0. ? .91 + .24 * sizeMix : .19 + .29 * sizeMix;
          film.x = smoothstep(0.,.13,age) * (1. - smoothstep(.83,1.,age));
          transformed.xz += vec2(sin(sway),cos(sway * 1.4)) * .022;
          if (wildsBubble.x < 1.5) {
            // At the surface the dome widens, collapses into a ring and fades.
            float burst = smoothstep(.62,.96,age);
            transformed.y = .014 + diameter * .034 * (1. - burst);
            film.y = mix(.56,1.,abs(viewMatrix[1].z));
            film.z = burst;
            diameter *= .72 + .32 * age + .57 * burst;
          } else {
            transformed.y = -.12 + age * .45;
            diameter *= .77 + age * .31;
          }
        }
      `).replace("gl_PointSize = size;", "gl_PointSize = size * diameter;");
    shader.fragmentShader = film + shader.fragmentShader
      .replace("#include <map_particle_fragment>", `
        vec2 p = vec2(2.*gl_PointCoord.x-1., (1.-2.*gl_PointCoord.y)/film.y);
        float r = length(p);
        float aa = max(.002,.55*fwidth(r));
        float edge = 1.-smoothstep(.92-aa,.92+aa,r);
        // Reflect a view-space hemisphere across the sky and waterline.
        vec2 xy = p / .92;
        vec3 normal = vec3(xy,sqrt(max(0.,1.-dot(xy,xy))));
        vec3 ray = 2.*normal.z*normal-vec3(0.,0.,1.);
        float altitude = dot(viewMatrix[1].xyz,ray);
        float sky = smoothstep(-.07,.23,altitude);
        float sun = smoothstep(.94,1.,dot(ray,filmSun.xyz)) * filmSun.w;
        float rim = 1.-smoothstep(.009,.058+aa,abs(r-.87));
        float shade = 1.-smoothstep(.05,.135+aa,abs(r-.77));
        float grazing = 1.-normal.z;
        float fresnel = .055 + .94*grazing*grazing;
        float arc = smoothstep(-.28,.55,-p.x*.6+p.y);
        float crescent = 1.-smoothstep(.012,.064+aa,abs(length(p+vec2(.065,-.08))-.78));
        float gleam = .56 * crescent * arc + .68 * sun;
        vec3 deep = vec3(.015,.047,.052);
        vec3 tint = mix(deep,diffuseColor.rgb,sky*(.66+.34*max(0.,altitude)));
        tint = mix(tint,deep,shade*.39);
        float scatter = (1.-film.z) * gleam;
        float reflected = rim*(.21+.55*arc)+scatter;
        diffuseColor.rgb = mix(tint,vec3(.96,1.,1.),min(1.,reflected));
        float body = (fresnel + .22*sky + .27*shade + gleam) * (1.-film.z);
        diffuseColor.a *= film.x * edge * min(1.,.54*rim + body);
      `);
  };
  return { phase, compile };
}
