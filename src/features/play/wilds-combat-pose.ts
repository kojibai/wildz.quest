/** Render-only angular joints. The accepted fighter root and contact
 * coordinates stay with the battle simulation. */
export type CombatContact = { damage: number; lateral: number };
type Joint = { angle: number; velocity: number };
const joint = (): Joint => ({ angle: 0, velocity: 0 });
export function createCombatPose() {
  return { chest: joint(), head: joint(), limbs: joint(), bank: joint(),
    last: undefined as CombatContact | undefined, hit: false, active: false,
    drive: 0, twist: 0 };
}

function integrate(part: Joint, goal: number, stiffness: number, damping: number, dt: number) {
  part.velocity += ((goal - part.angle) * stiffness - part.velocity * damping) * dt;
  part.angle = Math.max(-.52, Math.min(.52, part.angle + part.velocity * dt));
  if (Math.abs(part.angle) === .52 && part.angle * part.velocity > 0) part.velocity = 0;
}

export function writeCombatPose(pose: ReturnType<typeof createCombatPose>, dt: number,
  drive: number, hit: boolean, contact: CombatContact | undefined, motion: number) {
  const incoming = contact && pose.last !== contact ? Math.min(1.5, .5 + contact.damage * 3)
    : hit && !pose.hit ? .85 : 0;
  pose.last = contact;
  pose.hit = hit;
  if (!motion) {
    pose.drive = pose.twist = 0;
    pose.active = false;
    pose.chest.angle = pose.head.angle = pose.limbs.angle = pose.bank.angle = 0;
    pose.chest.velocity = pose.head.velocity = pose.limbs.velocity = pose.bank.velocity = 0;
    return;
  }
  if (!drive && !incoming && !pose.active) return;
  if (incoming) {
    const impulse = incoming * motion;
    pose.chest.velocity -= 15 * impulse;
    pose.head.velocity -= 4 * impulse;
    pose.limbs.velocity += 7 * impulse;
    pose.bank.velocity += (contact?.lateral ?? 0) * impulse * 12;
  }
  // Bounded substeps keep the coupled spring response stable on resume.
  // Carry each outgoing angular velocity into the next action.
  const span = Math.min(.067, Math.max(0, dt));
  const count = Math.max(1, Math.ceil(span * 120)), step = span / count;
  pose.drive = drive * motion;
  for (let i = 0; i < count; i++) {
    integrate(pose.chest, pose.drive * .26, 790, 36, step);
    integrate(pose.head, pose.chest.angle * .83, 570, 29, step);
    integrate(pose.limbs, pose.head.angle * -.64, 385, 24, step);
    integrate(pose.bank, 0, 385, 27, step);
  }
  pose.twist = pose.drive * .17 - pose.chest.angle * .34;
  pose.active = !!drive || Math.abs(pose.chest.angle) + Math.abs(pose.head.angle) +
    Math.abs(pose.limbs.angle) + Math.abs(pose.bank.angle) > .0003 ||
    Math.abs(pose.chest.velocity) + Math.abs(pose.head.velocity) +
    Math.abs(pose.limbs.velocity) + Math.abs(pose.bank.velocity) > .003;
  if (!pose.active) {
    pose.twist = 0;
    pose.chest.angle = pose.head.angle = pose.limbs.angle = pose.bank.angle = 0;
    pose.chest.velocity = pose.head.velocity = pose.limbs.velocity = pose.bank.velocity = 0;
  }
}
