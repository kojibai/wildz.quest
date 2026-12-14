# Receiz browser-local inference

A shared WebLLM loader and streaming model transport for the Receiz Twin and
compatible applications. Supply the app's WebLLM import to preserve lazy loading.
Select one model profile deliberately before downloading weights. A loaded model
is reused in the current process, and model assets use WebLLM's IndexedDB cache.
The runtime sends no prompts to a server. The initial load may fetch static
model assets from the configured WebLLM catalog. Applications own consent,
grounding, safety policy, and admission. Generated text is a proposal.

Wildz uses the implementation from Receiz Business's vendored
`receiz-local-ai-0.1.0.tgz`. The local binding named `module` is named
`runtime` here to comply with Next.js linting. The worker supplies the
Coherent 2 catalog and checks downloaded files against ../release.json.
