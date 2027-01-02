type Fields = Record<string, unknown>;

function record(value: unknown): value is Fields {
  return !!value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype;
}

// A private IDB clone or parsed vault contains a current building and its complete event
// record. Both can be represented with one body. Compare
// every plain field in wire order, including signed zero. Leave binary data,
// unknown shapes and any differing revision in their original positions.
function identicalRow(left: unknown, right: unknown, depth = 0): boolean {
  if (Object.is(left, right)) return true;
  if (depth > 64) return false;
  if (Array.isArray(left)) {
    if (!Array.isArray(right) || left.length !== right.length) return false;
  } else if (!record(left) || !record(right)) return false;
  const keys = Object.keys(left), other = Object.keys(right);
  if (keys.length !== other.length) return false;
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i]!;
    if (key !== other[i] || !identicalRow((left as Fields)[key], (right as Fields)[key], depth + 1)) return false;
  }
  return true;
}

// Private parsed data only. Aliases are a storage optimization, never
// admission. Distinct revisions, event coordinates and wire order survive.
export function shareCreationBodies(world: unknown, includeEventAliases = false): unknown {
  if (!record(world) || !record(world.creations) || !record(world.creationEvents)) return world;
  let shared: Fields | undefined;
  let events: Fields | undefined;
  for (const [id, source] of Object.entries(world.creations)) {
    const event = world.creationEvents[id];
    if (!record(source) || !record(event) || !record(event.payload)) continue;
    const body = event.payload.record;
    if (source !== body && identicalRow(source, body)) {
      shared ??= { ...world.creations };
      shared[id] = body;
    }
    if (!includeEventAliases || typeof event.eventId !== "string" ||
        !Object.hasOwn(world.creationEvents, event.eventId)) continue;
    const alias = world.creationEvents[event.eventId];
    if (alias !== event && identicalRow(event, alias)) {
      events ??= { ...world.creationEvents };
      events[event.eventId] = event;
    }
  }
  return shared || events ? { ...world, creations: shared ?? world.creations,
    creationEvents: events ?? world.creationEvents } : world;
}
