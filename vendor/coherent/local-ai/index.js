// Inference transport only. Applications own consent, grounding, and proposal admission.
const profiles = Object.freeze({
  balanced: 'Qwen3.5-2B',
  compact: 'Qwen3.5-0.8B',
  quality: 'Qwen3.5-4B',
  comparison: 'gemma-4-E2B-it'
});
const legacySuffix = '-Instruct-q4f16_1-MLC';

export function localModelIds(profile = 'balanced', shaderF16 = true) {
  const base = profiles[profile];
  if (!base) throw new Error('receiz_local_model_profile_invalid');
  return [base + (shaderF16 ? '-q4f16_1-MLC' : '-q4f32_1-MLC')];
}

export function createReceizLocalModel({ load, gpu = () => globalThis.navigator?.gpu }) {
  let ready;
  let warming;
  let busy = false;

  async function warm({ profile = 'balanced', modelIds, allowLegacy = false, onProgress, worker } = {}) {
    const adapter = await gpu()?.requestAdapter();
    if (!adapter) throw new Error('receiz_webgpu_unavailable');
    const candidates = modelIds ?? localModelIds(profile, adapter.features.has('shader-f16'));
    const ids = allowLegacy ? [...candidates, 'SmolLM2-1.7B' + legacySuffix, 'SmolLM2-360M' + legacySuffix] : candidates;
    if (ready && ids.includes(ready.modelId)) return ready.modelId;
    if (busy) throw new Error('receiz_local_model_busy');
    if (warming) {
      const modelId = await warming;
      if (ids.includes(modelId)) return modelId;
      throw new Error('receiz_local_model_busy');
    }
    warming = (async () => {
      const runtime = await load();
      if (ready) {
        await ready.engine.unload();
        ready = undefined;
      }
      for (const modelId of ids) {
        if (!runtime.prebuiltAppConfig.model_list.some((item) => item.model_id === modelId)) continue;
        const config = {
          appConfig: { ...runtime.prebuiltAppConfig, cacheBackend: 'indexeddb' },
          initProgressCallback: onProgress
        };
        try {
          const engine = worker
            ? await runtime.CreateWebWorkerMLCEngine(worker, modelId, config, { context_window_size: 4096 })
            : await runtime.CreateMLCEngine(modelId, config, { context_window_size: 4096 });
          ready = { engine, modelId };
          return modelId;
        } catch {
          // Worker setup has a single owner. A caller may retry with a fresh worker.
          if (worker) break;
        }
      }
      throw new Error('receiz_local_model_unavailable');
    })();
    try {
      return await warming;
    } finally {
      warming = undefined;
    }
  }

  async function* stream({ messages, schema, signal, maxTokens = 600, temperature = 0.25 }) {
    signal?.throwIfAborted();
    if (!ready || busy || warming) throw new Error('receiz_local_model_unavailable');
    const { engine, modelId } = ready;
    busy = true;
    const interrupt = () => engine.interruptGenerate();
    signal?.addEventListener('abort', interrupt, { once: true });
    try {
      const output = await engine.chat.completions.create({
        messages, stream: true, temperature, max_tokens: maxTokens,
        ...(modelId.startsWith('Qwen3') ? { extra_body: { enable_thinking: false } } : {}),
        ...(schema ? { response_format: { type: 'json_object', schema: JSON.stringify(schema) } } : {})
      });
      let completed = false;
      for await (const chunk of output) {
        signal?.throwIfAborted();
        const choice = chunk.choices[0];
        if (choice?.finish_reason === 'stop') completed = true;
        if (choice?.delta?.content) yield choice.delta.content;
      }
      signal?.throwIfAborted();
      if (!completed) throw new Error('receiz_local_model_incomplete');
    } finally {
      signal?.removeEventListener('abort', interrupt);
      busy = false;
    }
  }

  return Object.freeze({
    warm, stream,
    engine: () => ready?.engine,
    modelId: () => ready?.modelId
  });
}
