import { constructionProofDigest } from '../wilds-construction-project';
import { isDeeplyFrozenPlainProofData } from '../immutable-proof-data';
import type { PortableCardAsset } from '../portable-card';
import type { PlayState } from '../game-state';
import { hydrateWildsWorldProjection, type WildsWorldProjection } from '../wilds-world-state';
import type { WildsWorldEvent } from '../wilds-world-event';
import type { WildsWorldOutboxEntry } from '../wilds-world-outbox';
import type { CreationController } from './controller';
import { createCreationPhysicalStore } from './physical-store';
import { createCreationCurrentSourcePort, type CreationCurrentSource } from './current-source';
import { compileCreation, verifyCreationPlan, type CreationCompileContext, type CreationPlan } from './compiler';
import { combineCreationTechniques, projectSelectedCreationWorkers } from './capabilities';
import { assertWorldCreationPlacement, creationPlacementSourceHead, selectWorldCreationResources, creationWorldSourceHead, creationWorldWorkers, compileWorldCreationSource, validateWorldCreationSource, projectWildsCreationPersistence, creationWorldSourceHistory, creationWorldReplacementSafe, type WildsCreationBuildCommand, type WildsCreationSourceRecord } from './world-source';
import { creationSessionExpired } from './material-admission';
import { creationPlacementMessage } from './placement-message';
import type { CreationCommitResult, CreationDefinition, CreationInstanceRef } from './types';
import { creationBuildInReach, CREATION_PHYSICAL_BUILD_REACH_RULE } from './build-reach';
import { groundCreationCompileContext } from './ground-placement';
import { bindCreationWorkerCustody, qualifyCreationBuildCustody } from './world-worker-custody';
import type { WildzCrewCustody } from '../../../lib/receiz/wildz-artifact-codec';

export type WorldCreationControllerInput = Readonly<{
  environment: () => Readonly<{ ownerId: string; worldId: string; spaceId: string }>;
  world: () => WildsWorldProjection | null;
  crew: () => Readonly<{ cards: readonly PortableCardAsset[]; conditions: PlayState['adventureConditions']; custody?: WildzCrewCustody | null }>;
  position: () => Readonly<{ x: number; y: number; z: number }>;
  compileContext: (plan: CreationPlan) => CreationCompileContext | null;
  admit: (command: WildsCreationBuildCommand, beforeAdmit: CreationAdmissionFence) => Promise<Readonly<{ projection: WildsWorldProjection; events: readonly WildsWorldEvent[] }>>;
  warmProjection?: (draft: CreationPlan) => void;
  project: Parameters<typeof createCreationPhysicalStore>[0]['project'];
}>;
type CreationAdmissionFence = ((entry?:WildsWorldOutboxEntry)=>Promise<void>) & {
  beforeApply?:(entry:WildsWorldOutboxEntry)=>Promise<void>;
};

/** Concrete adapter to the same admitted local world/outbox used by manual materials.
 * The world callback must be the installed edge queue's currentSource; arbitrary
 * JSON, a transport response, and a digest alone do not install source authority. */
export function createWorldCreationController(input: WorldCreationControllerInput): CreationController & Readonly<{ validatePlacement(plan: CreationPlan, context?: CreationCompileContext, definition?: CreationDefinition): string | null; restore(): Promise<number>; resolve(instanceId: string): Promise<CreationCurrentSource | null> }> {
  const physical = createCreationPhysicalStore({ project: input.project, async canReplace(before, after, current) {
    const source = sourceRecord(current.instance.instanceId);
    return !!source && source.instance.head === current.instance.head && (creationWorldSourceHistory(source).some(prior => prior.instance.head === before.head)||Boolean(source.actions?.some(action=>action.record.predecessors[source.instance.instanceId]?.head===before.head))) && creationWorldReplacementSafe(before.solids, after.solids, input.position());
  } });
  let closed = false;
  const replayCache = new WeakMap<WildsWorldProjection, WildsWorldProjection>();
  const sourceCache = new WeakMap<WildsWorldProjection, Map<string, WildsCreationSourceRecord | null>>();
  // The source port authenticates before and after the worker. Resolve the
  // live source on both sides, reusing its encoding only while fully frozen.
  const frozenDigests = new WeakMap<object, string>();
  function digest(value: unknown) {
    if (!value || typeof value !== 'object' || !Object.isFrozen(value)) return constructionProofDigest(value);
    const held = frozenDigests.get(value);
    if (held) return held;
    const hash = constructionProofDigest(value);
    if (isDeeplyFrozenPlainProofData(value)) frozenDigests.set(value, hash);
    return hash;
  }
  const same = (a: unknown, b: unknown) => digest(a) === digest(b);
  const withoutSelectedPhysical = (context: CreationCompileContext): CreationCompileContext => context.evolution ? { ...context, physical: context.physical.filter(chunk => chunk.instanceId !== context.evolution!.instanceId || chunk.head !== context.evolution!.head) } : context;
  const scopeMatches = (scope: ReturnType<WorldCreationControllerInput['environment']>) => !closed && same(scope, input.environment());
  function sourceRecord(instanceId: string): WildsCreationSourceRecord | null {
    const world = input.world(), scope = input.environment();
    if (closed || !world || scope.worldId !== world.worldId) return null;
    let replayed = replayCache.get(world);
    if (!replayed) {
      // This is the already admitted in-memory projection. An empty replay
      // created and rehashed a new checkpoint of the same data. Continue
      // to verify the actual carried record, event chain, receipts and lots.
      replayed = hydrateWildsWorldProjection(world); replayCache.set(world, replayed); }
    let records = sourceCache.get(world);
    if (!records) { records = new Map(); sourceCache.set(world, records); }
    if (!records.has(instanceId)) { const raw = replayed.creations?.[instanceId]; records.set(instanceId, raw ? projectWildsCreationPersistence({ ...replayed, creations: { [instanceId]: raw } }).creations[instanceId] ?? null : null); }
    const source = records.get(instanceId);
    if (!source || source.instance.worldId !== scope.worldId || source.instance.spaceId !== scope.spaceId) return null;
    const visit = source.instance.access.visit;
    if (source.instance.ownerId !== scope.ownerId && visit.mode !== 'public' && !(visit.mode === 'invited' && visit.subjects.includes(scope.ownerId))) return null;
    const receipt = replayed.constructionCommandReceipts[source.command.commandId];
    if (!receipt || receipt.actorId !== source.instance.ownerId || receipt.kind !== (source.command.type === 'creation.construct' ? 'creation.constructed' : 'creation.evolved') || receipt.commandDigest !== source.commandDigest || source.instance.embeddedResources.some(resource => replayed.consumedMaterialLots[resource.id] !== instanceId)) return null;
    validateWorldCreationSource(source);
    return source;
  }
  const sources = createCreationCurrentSourcePort({
    async read(query) {
      const source = sourceRecord(query.instanceId);
      return source ? { status: 'available', instance: source.instance, definition: source.command.definition, planDigest: source.command.planDigest, source } : { status: 'unavailable', reason: 'creation_world_current_source_unavailable' };
    },
    async authenticateCurrent(current) {
      const source = sourceRecord(current.instance.instanceId);
      return !!source && (source === current.source || same(source, current.source)) && source.instance.head === current.instance.head && source.command.definition.digest === current.definition.digest && source.command.planDigest === current.planDigest;
    }
  });
  async function resolve(instanceId: string): Promise<CreationCurrentSource | null> {
    const scope = input.environment();
    const source = await sources.read({ instanceId, worldId: scope.worldId, spaceId: scope.spaceId });
    return source.status === 'available' && scopeMatches(scope) ? source : null;
  }
  async function hydrate(instanceId: string, plan: CreationPlan): Promise<boolean> {
    const scope = input.environment(), source = await resolve(instanceId);
    return !!source && scopeMatches(scope) && physical.adoptCurrent(source, plan, () => scopeMatches(scope));
  }
  async function adopt(instanceId: string, expectedOperationId?: string, expectedPlanDigest?: string): Promise<CreationCommitResult> {
    const source = sourceRecord(instanceId);
    if (!source || expectedOperationId && source.command.commandId !== expectedOperationId || expectedPlanDigest && source.command.planDigest !== expectedPlanDigest) return { status: 'unknown', operationId: expectedOperationId ?? instanceId };
    if (!await hydrate(instanceId, compileWorldCreationSource(source))) return { status: 'unknown', operationId: source.command.commandId };
    return { status: 'admitted', instance: source.instance };
  }
  return {
    scope: input.environment, snapshot: physical.snapshot, subscribe: physical.subscribe, hydrate, resolve,
    validatePlacement(plan: CreationPlan, context?: CreationCompileContext, definition?: CreationDefinition): string | null {
      const scope = input.environment(), world = input.world();
      if (closed || !world || world.worldId !== plan.worldId || scope.worldId !== plan.worldId || scope.spaceId !== plan.spaceId
        || plan.sourceHead !== creationWorldSourceHead(world) || !verifyCreationPlan(plan)) return 'The world changed. Prepare this placement again before building.';
      const selected = context ?? input.compileContext(plan) ?? undefined;
      try { assertWorldCreationPlacement(world, plan, definition && selected ? groundCreationCompileContext(definition, { ...selected, pose: plan.pose }) : selected, scope.ownerId); return null; }
      catch (error) { return creationPlacementMessage(error instanceof Error ? error.message : 'This placement could not be checked. Try moving it.'); }
    },
    async restore() {
      const scope = input.environment(), ids = Object.keys(input.world()?.creations ?? {});
      let restored = 0;
      for (const id of ids) {
        if (!scopeMatches(scope)) break;
        const currentHead = input.world()?.creations?.[id]?.instance.head;
        if (currentHead && physical.snapshot().instances[id]?.head === currentHead) { restored++; continue; }
        try { if ((await adopt(id)).status === 'admitted') restored++; } catch { /* An invalid or foreign source is never rendered. */ }
      }
      return restored;
    },
    async commit(definition: CreationDefinition, plan: CreationPlan, workerIds: readonly string[], selected?: CreationInstanceRef | null): Promise<CreationCommitResult> {
      const reject = (reason: string): CreationCommitResult => ({
        status: 'rejected', writes: 0,
        reason: creationSessionExpired(reason) || /^(?:token_revoked|receiz_wallet_authority_revoked)$/i.test(reason.trim())
          ? 'Your draft is still here. Reconnect this Explorer to check the shared materials, then try again.'
          : reason
      });
      const scope = input.environment(), world = input.world();
      if (closed || !world || scope.ownerId !== definition.creatorId || scope.worldId !== plan.worldId || scope.spaceId !== plan.spaceId || !!plan.evolution !== !!selected || selected && (!same(plan.evolution, selected) || world.creations?.[selected.instanceId]?.instance.ownerId !== scope.ownerId || world.creations[selected.instanceId].instance.head !== selected.head) || !verifyCreationPlan(plan) || !workerIds.length || workerIds.length > 32 || new Set(workerIds).size !== workerIds.length) return reject('Creation ownership, location or selected crew changed.');
      // The worker can hash a bounded preview while admission runs. No
      // instance, collision, or publication until the source port approves.
      input.warmProjection?.(plan);
      let command: WildsCreationBuildCommand;
      try {
        const crew = input.crew(), candidates = projectSelectedCreationWorkers(crew.cards, crew.conditions, workerIds);
        const workerSources = await Promise.all(workerIds.map(async id => {
          const worker = candidates.find(candidate => candidate.assetId === id || candidate.subjectId === id), card = crew.cards.find(candidate => candidate.id === worker?.assetId);
          if (!card || !crew.conditions[card.id]) throw Error('creation_world_worker_missing');
          return bindCreationWorkerCustody({ card, condition: crew.conditions[card.id] }, scope.ownerId, crew.custody);
        }));
        if (!scopeMatches(scope)) throw Error('creation_world_scope_changed');
        const workers = workerSources.map(source => candidates.find(candidate => candidate.assetId === source.card.id)!), rawContext = input.compileContext(plan);
        if (!rawContext) throw Error('creation_world_context_unavailable');
        const context = groundCreationCompileContext(definition, { ...withoutSelectedPhysical(rawContext), pose: plan.pose, techniques: combineCreationTechniques(workers) });
        if (context.sourceHead !== creationWorldSourceHead(world)) throw Error('creation_world_source_stale');
        // The preview already carries its exact compiler inputs. The world
        // admission worker independently recompiles before spending anything.
        if (plan.definitionDigest !== definition.digest || plan.contextDigest !== constructionProofDigest(context)) throw Error('creation_world_plan_stale');
        const resources = selectWorldCreationResources(world, scope.ownerId, context.budget, plan.requiredResources);
        if (Object.keys(resources.deficits).length) throw Error('creation_world_materials_unavailable');
        const operationId = `creation:${selected ? 'evolve' : 'construct'}:${crypto.randomUUID()}`;
        const actorPosition = input.position(), reachRule = CREATION_PHYSICAL_BUILD_REACH_RULE.id;
        if (!creationBuildInReach(plan, actorPosition, reachRule)) throw Error('Move within 12 metres of your creation preview to build.');
        const placementSourceHead = creationPlacementSourceHead(world, context, resources.lots);
        const fields = { commandId: operationId, definition, context, planDigest: plan.digest, workerSources, resources: resources.lots, actorPosition, reachRule, placementSourceHead };
        command = structuredClone(selected ? { ...fields, type: 'creation.evolve' as const, instanceId: selected.instanceId, expectedHead: selected.head } : { ...fields, type: 'creation.construct' as const, instanceId: `creation:instance:${crypto.randomUUID()}` });
        await qualifyCreationBuildCustody(command, scope.ownerId, { live: crew.custody ?? null });
        creationWorldWorkers(command.workerSources, scope.ownerId, constructionProofDigest(command));
      } catch (error) { return reject(error instanceof Error ? error.message : 'The build sources could not be prepared.'); }
      let target = command;
      const unknown = (): CreationCommitResult => ({ status: 'unknown', operationId: target.commandId });
      const resolveTarget = (entry?:WildsWorldOutboxEntry):WildsCreationBuildCommand => {
        if (!entry) return command;
        const saved = entry.command;
        if (entry.actorId !== scope.ownerId || saved.type !== command.type || saved.definition.digest !== command.definition.digest
          || saved.context.worldId !== scope.worldId || saved.context.spaceId !== scope.spaceId
          || saved.type === 'creation.evolve' && (command.type !== 'creation.evolve' || saved.instanceId !== command.instanceId || saved.expectedHead !== command.expectedHead))
          throw Error('Reopen the draft for the build already being saved.');
        return saved;
      };
      let authorizedForPersistence = false;
      const beforeAdmit:CreationAdmissionFence = async entry => {
        if (!scopeMatches(scope)) throw Error('creation_world_scope_changed');
        const exact = resolveTarget(entry), current = input.world(), crew = input.crew();
        let exactPlan = plan;
        if (!current) throw Error('creation_world_final_source_changed');
        if (exact.commandId === command.commandId) {
          const context = input.compileContext(plan);
          if (creationWorldSourceHead(current) !== command.context.sourceHead || !context || !same(groundCreationCompileContext(definition, { ...withoutSelectedPhysical(context), pose: plan.pose, techniques: command.context.techniques }), command.context)) throw Error('creation_world_final_source_changed');
        } else {
          const compiled = compileCreation(exact.definition, exact.context);
          if (compiled.status !== 'ready' || compiled.plan.digest !== exact.planDigest
            || (exact.placementSourceHead === undefined ? creationWorldSourceHead(current) !== exact.context.sourceHead
              : creationPlacementSourceHead(current,exact.context,exact.resources) !== exact.placementSourceHead)) throw Error('creation_world_final_source_changed');
          exactPlan = compiled.plan;
        }
        let latest = crew;
        if (exact.workerSources.some(source => source.custody)) {
          await qualifyCreationBuildCustody(exact, scope.ownerId, { live: crew.custody ?? null });
          latest = input.crew();
          if (!scopeMatches(scope) || input.world() !== current || latest.custody !== crew.custody) throw Error('creation_world_final_worker_changed');
        }
        for (const expected of exact.workerSources) {
          const card = latest.cards.find(candidate => candidate.id === expected.card.id);
          if (!card || !same(card, expected.card) || !same(latest.conditions[card.id], expected.condition)) throw Error('creation_world_final_worker_changed');
        }
        creationWorldWorkers(exact.workerSources, scope.ownerId, constructionProofDigest(exact));
        if (!creationBuildInReach(exactPlan, input.position(), exact.reachRule)) throw Error('Move within 12 metres of your creation preview to build.');
        target = exact;
        authorizedForPersistence = true;
      };
      beforeAdmit.beforeApply = async entry => {
        if (!scopeMatches(scope)) throw Error('creation_world_scope_changed');
        target = resolveTarget(entry);
      };
      try {
        await input.admit(command, beforeAdmit);
        if (!scopeMatches(scope)) return unknown();
        return await adopt(target.instanceId, target.commandId, target.planDigest);
      } catch (error) {
        if (!scopeMatches(scope)) return unknown();
        if (!authorizedForPersistence) return reject(error instanceof Error ? error.message : 'The build sources changed before saving.');
        try { return await adopt(target.instanceId, target.commandId, target.planDigest); } catch { return unknown(); }
      }
    },
    async recover(operationId: string, plan: CreationPlan): Promise<CreationCommitResult> {
      const source = Object.values(input.world()?.creations ?? {}).find(candidate => candidate.command.commandId === operationId);
      if (!source || source.command.planDigest !== plan.digest) return { status: 'unknown', operationId };
      return adopt(source.instance.instanceId);
    },
    close() { closed = true; physical.close(); }
  };
}
