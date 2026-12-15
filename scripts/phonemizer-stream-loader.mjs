// phonemizer 1.2.1 unpacks its embedded eSpeak dictionary through two
// Blob reads. In a WebKit worker a failed read leaves the phonemizer's
// initialization promise pending after Kokoro has already reported ready.
// Stream the same bytes straight through gzip without a blob or chunk list.
const upstream = 'new Blob([A]).stream().pipeThrough(new DecompressionStream("gzip")),C=[];for await(const A of e)C.push(A);const a=await new Blob(C).arrayBuffer()';
const streamed = 'new Response(A).body.pipeThrough(new DecompressionStream("gzip"));const a=await new Response(e).arrayBuffer()';

export default function streamDictionary(source) {
  if (!source.includes(upstream)) {
    throw new Error("Review the phonemizer dictionary reader after the package update.");
  }
  return source.replace(upstream, streamed);
}
