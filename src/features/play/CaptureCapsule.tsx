import { useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { threeCreatureColor } from "./card-kai-appearance";
import { CapsuleFinish } from "./CapsuleFinish";
import type { CaptureMotion } from "./capture-motion";

const smooth = THREE.MathUtils.smoothstep;

/** Local pose only. The existing capture has already been admitted. */
export function CaptureCapsule({ creature, motion, glow = "#55ffbf", revealing }: {
  creature: RefObject<THREE.Group | null>;
  motion: CaptureMotion;
  glow?: string;
  revealing: boolean;
}) {
  const ball = useRef<THREE.Group>(null);
  const top = useRef<THREE.Group>(null);
  const bottom = useRef<THREE.Group>(null);
  const pulse = useRef<THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>>(null);
  const core = useRef<THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>>(null);
  const latch = useRef<THREE.MeshStandardMaterial>(null);
  const elapsed = useRef(0);
  const beat = useRef(0);
  const opening = useRef(0);
  const facing = useRef<number | null>(null);
  useLayoutEffect(() => {
    const actor = creature.current;
    return () => {
      if (!actor) return;
      actor.scale.setScalar(1);
      actor.position.y = 0;
      actor.rotation.set(0, 0, 0);
      if (motion.escaped) actor.visible = true;
    };
  }, [creature, motion.escaped]);
  const scratch = useMemo(() => ({
    start: new THREE.Vector3(), target: new THREE.Vector3(), end: new THREE.Vector3(),
    orientation: new THREE.Quaternion(), gold: new THREE.Color("#ffca56"), aura: new THREE.Color(threeCreatureColor(glow)).lerp(new THREE.Color("#ffffff"), .22)
  }), [glow]);

  useFrame(({ camera, size }, delta) => {
    const orb = ball.current, actor = creature.current;
    if (!orb?.parent || !actor || !top.current || !bottom.current || !pulse.current || !latch.current) return;
    const { effort, escaped, direction } = motion;
    const release = .86 + effort * .18;
    const t = elapsed.current;
    if (escaped ? t >= release + .38 : opening.current >= .44) {
      if (beat.current !== 5) { beat.current = 5; motion.onEnd(); }
      return;
    }
    elapsed.current += Math.min(delta, .05);
    if (beat.current === 0 && t >= .49) { beat.current = 1; motion.onBeat("close"); }
    if (beat.current === 1 && t >= .68) { beat.current = 2; motion.onBeat("shake"); }
    if (beat.current === 2 && t >= release) { beat.current = 3; motion.onBeat(escaped ? "escape" : "seal"); }
    // The verified card takes over exactly at the latch. Keep the two
    // physical halves on screen behind it through the opening frames.
    if (!escaped && beat.current === 3 && t >= release + .16) {
      beat.current = 4;
      motion.onReveal({x: size.left + size.width * .5, y: size.top + size.height * .48,
        diameter: .285 * Math.min(size.width, size.height)});
    }
    const open = smooth(opening.current, 0, .42);
    if (revealing) opening.current += Math.min(delta, .05);
    else if (!escaped) opening.current = THREE.MathUtils.clamp(t - release - .045, 0, .115);
    const flight = Math.min(1, t / .28);
    const pull = smooth(t, .26, .49);
    const lock = smooth(t, .38, .52);
    const lift = smooth(t, .48, .78);
    const struggle = Math.sin(Math.PI * smooth(t, .55, release - .035));
    const shake = direction * struggle * Math.sin((t - .55) * (31 + effort * 13)) * (.12 + effort * .24);
    const burst = escaped ? smooth(t, release, release + .22) : 0;
    const settle = smooth(t, release, release + .38);
    const { start, target, end, orientation, gold, aura } = scratch;
    // Throw from the lower right of the camera to the real fighter, then
    // present the locked sphere at a consistent fraction of the short edge.
    const depth = 2.5;
    const halfHeight = depth / camera.projectionMatrix.elements[5]!;
    const halfWidth = depth / camera.projectionMatrix.elements[0]!;
    start.set(halfWidth * .72, -halfHeight * .61, -depth).applyMatrix4(camera.matrixWorld);
    end.set(0, halfHeight * .04, -depth).applyMatrix4(camera.matrixWorld);
    orb.parent.updateWorldMatrix(true, false);
    // Let the player see the face just before the seal closes. Use one
    // short turn in the fighter’s frame, even across the ±π boundary.
    if (facing.current === null) {
      target.copy(camera.position);
      orb.parent.worldToLocal(target);
      facing.current = Math.atan2(target.x, target.z);
    }
    const height = 1.3 - .52 * pull;
    target.set(0, height, 0).applyMatrix4(orb.parent.matrixWorld);
    orb.position.lerpVectors(start, target, flight);
    orb.position.y += 3.2 * flight * (1 - flight);
    orb.position.lerp(end, lift * (1 - burst));
    orb.position.y += .36 * Math.abs(shake);
    orb.parent.worldToLocal(orb.position);
    orb.parent.getWorldQuaternion(orientation);
    orb.quaternion.copy(orientation.invert()).multiply(camera.quaternion);
    orb.rotateZ((1 - flight) * -1.18 + shake + burst * direction * .32);
    orb.rotateY((1 - flight) * 2.8 + shake * .68);
    orb.rotateX(.17 - .12 * lift + shake * .35);
    const radius = .285 * Math.min(halfHeight, halfWidth);
    const sizeAtHit = .19 + .91 * smooth(t, .04, .35) - .27 * lock;
    orb.scale.setScalar(THREE.MathUtils.lerp(sizeAtHit, radius / .62, lift) * (1 - .94 * burst) * (1 - .78 * open));
    orb.visible = burst < 1 && open < 1;
    const gap = .4 * (smooth(t, .1, .27) - lock) + Math.abs(shake) * .11 + burst * 2.8 + open * 3.9;
    top.current.position.y = gap;
    bottom.current.position.y = -gap;
    top.current.rotation.x = -open * .78;
    bottom.current.rotation.x = open * .78;
    actor.scale.setScalar((1 - pull) + burst + (escaped ? .12 * Math.sin(settle * Math.PI) : 0));
    actor.position.y = height * pull * (1 - burst) + (escaped ? .64 * Math.sin(settle * Math.PI) : 0);
    actor.rotation.y = facing.current * smooth(t, 0, .25) * (1 - settle);
    actor.rotation.z = escaped ? direction * .24 * Math.sin(2 * settle * Math.PI) : 0;
    actor.visible = pull < 1 || burst > 0;
    // A bead of the creature’s own light gathers in the seam and
    // contracts into the edge of the card, or bursts with the escape.
    if (core.current) {
      const energy = Math.max(smooth(t, .26, .4) * (1 - lock), burst, Math.sin(open * Math.PI));
      core.current.visible = energy > .001;
      core.current.scale.set(.4 * energy, (.26 - .23 * open) * energy, .35 * energy);
    }
    latch.current.color.lerpColors(gold, aura, escaped ? 0 : smooth(t, release, release + .08));
    latch.current.emissive.copy(latch.current.color);
    const wave = smooth(t, release - .02, release + (escaped ? .22 : .35));
    latch.current.emissiveIntensity = .4 + 2 * Math.abs(shake) + Math.sin(wave * Math.PI) * 1.4;
    pulse.current.scale.setScalar(.8 + wave * 1.35);
    pulse.current.material.opacity = Math.sin(wave * Math.PI) * .82;
  });

  return <group ref={ball} name="wilds-capture-capsule">
    <mesh ref={core} visible={false}>
      <sphereGeometry args={[1, 20, 12]} />
      <meshBasicMaterial color={scratch.aura} toneMapped={false} />
    </mesh>
    <group ref={top}>
      <mesh>
        <sphereGeometry args={[.62, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <CapsuleFinish color="#18d4a0" />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[.61, .044, 8, 48]} />
        <CapsuleFinish color="#153036" metal />
      </mesh>
    </group>
    <group ref={bottom}>
      <mesh>
        <sphereGeometry args={[.62, 48, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2]} />
        <CapsuleFinish color="#fff9e3" />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[.61, .055, 8, 48]} />
        <CapsuleFinish color="#153036" metal />
      </mesh>
      <mesh position={[0, 0, .614]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[.19,.2,.1,32]} />
        <CapsuleFinish color="#143337" metal />
      </mesh>
      <mesh position={[0, 0, .676]}>
        <torusGeometry args={[.144, .027, 12, 40]} />
        <CapsuleFinish color="#ffca70" metal />
      </mesh>
      <mesh position={[0, 0, .68]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[.098, .106, .061, 6]} />
        <meshStandardMaterial ref={latch} />
      </mesh>
    </group>
    <mesh ref={pulse}>
      <ringGeometry args={[.68, .706, 64]} />
      <meshBasicMaterial color={motion.escaped ? "#ffe79a" : scratch.aura} transparent opacity={0} depthWrite={false} />
    </mesh>
  </group>;
}
