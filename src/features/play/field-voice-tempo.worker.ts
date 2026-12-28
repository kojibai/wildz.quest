/// <reference lib="webworker" />
import { fitFieldTempo } from "./field-voice-tempo";

const scope = self as unknown as DedicatedWorkerGlobalScope;
scope.onmessage = ({data: {id, samples, rate}}) => {
  const output = fitFieldTempo(samples, rate);
  scope.postMessage({id, output}, [output.buffer]);
};
