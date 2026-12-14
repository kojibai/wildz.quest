export type LocalModelProfile = 'balanced' | 'compact' | 'quality' | 'comparison';
export type LocalModelProgress = { progress: number; text: string };
type Loader = () => Promise<unknown>;
export function localModelIds(profile?: LocalModelProfile, shaderF16?: boolean): string[];
export function createReceizLocalModel<T = unknown>(config: { load: Loader; gpu?: () => unknown }): {
  warm(options?: { profile?: LocalModelProfile; modelIds?: readonly string[]; allowLegacy?: boolean;
    onProgress?: (report: LocalModelProgress) => void; worker?: Worker }): Promise<string>;
  stream(input: { messages: ReadonlyArray<{ role: string; content: string }>; schema?: object;
    signal?: AbortSignal; maxTokens?: number; temperature?: number }): AsyncGenerator<string>;
  engine(): T | undefined;
  modelId(): string | undefined;
};
