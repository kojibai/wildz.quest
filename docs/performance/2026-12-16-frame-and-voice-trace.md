# Gameplay frames and new speech · December 16, 2026

## What changed

A failed anonymous read used to fall through to signing and posting a card. During
a service outage that repeated across the collection. Automatic background
publication now pauses after two consecutive temporary read failures and uses
the existing 30 second retry interval. A genuine missing revision still follows
the original publish and anonymous verification path. Explicit exports keep their
existing behavior. The installed Receiz source and continuity contracts apply.
The local sealed card, ownership, history, media and admission checks are unchanged.

The construction worker returned proofs to a synchronous walk of all the rows.
The receiving thread now inspects one descriptor at a time, retains complete rows
and yields between rows after 2 ms of work. Initial geometry preparation yields
after 3 ms between components. A single expensive row or component can exceed
those budgets. The regular verifier still decides admission.

Walkie-talkie recognition can return final words between pointer release and
microphone shutdown. Those words can now start preparation. Trip and visit
questions can use the current companion's own journal kind during the preview.
The final answer still uses the live scene and its own exact text, voice signature
and temperament. A different answer discards the preview. The model, single
worker, thread count and six-phrase cache budget are unchanged.

## Desktop gameplay

The earlier six frames had phase counts only. Their individual causes cannot
be reconstructed. In local Chrome with mobile emulation, synthetic inputs,
a 256-card fixture, 1,000 simulated peers per atlas response and other API
requests returning 503, the following callback intervals were recorded.
The stress variant minimized the builder immediately after placement and
restored it after one second. Synthetic peers do not model 1,000 clients.

| Run | Frames | Walk >50 ms | Flight >50 ms | Reply >50 ms | Build >50 ms | Bond >50 ms | Market >50 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Before, CPU profiler | 6,926 | 0 | 0 | 0 | 0 | 0 | 0 |
| First changes, normal speed | 11,166 | 0 | 0 | 0 | 1 | 0 | 0 |
| Final, normal speed | 11,965 | 0 | 0 | 0 | 0 | 0 | 0 |
| Before, 3× CPU slowdown with profiler | 6,041 | 2 | 0 | 0 | 8 | 0 | 1 |
| First changes, 3× CPU slowdown with profiler | 5,940 | 1 | 0 | 0 | 7 | 0 | 1 |
| Final, 3× CPU slowdown with profiler | 5,907 | 1 | 0 | 0 | 2 | 0 | 0 |

The first normal-speed update had a 17 ms p95 in all phases. One 83 ms gap
occurred between preview taps, with no script attributed by Chrome and
about 91 ms before rendering started. The slow CPU run still showed expensive
React work around placement. The follow-up patch restricts the worker packet
to the ten terrain source collections and the origin. It also reuses the
existing exact transported-field comparison for pads and unchanged player
additions. Full canonical comparison remains available for changed owner rows.
The boundary test checks the worker's resulting pads against the full source
at both signs and at a 300-digit frame offset.

For the final runs, use scripts/check-gameplay-soak.js against a local
production build with `modes: ["dense"]`, `trace: true`, `immediateBuild: true`
and `virtualAudio: true`. Set `durationMs` to 72000 with Chrome's CPU profiler
and 3× slowdown, or 175000 at normal speed. The harness finishes each round
before checking the duration. Earlier stress measurements used a development
version of this immediate minimize and restore sequence.

At normal speed, seven rounds covered 199.4 seconds of active gameplay,
four confirmed local placements and 612 atlas responses. All phases had
a 17 ms p95. The longest interval was 33 ms during building. There were
22 card reads, zero card writes, no recorded errors and no WebGL context
losses. The seven gameplay questions reached their first audio buffer in
92–124 ms. These questions can use existing audio. The fresh speech test
below excludes that advantage.

With the slowdown, all six phases had a 17 ms p95 across three rounds.
The 67 ms walk gap overlapped a 52 ms pointer move handler. The 67 and
83 ms builder gaps overlapped message callbacks. The trace cannot isolate
all work within those callbacks. The run recorded 13 card reads and no
card writes during the simulated outage. One placement was confirmed
across the three rounds. All rounds exercised preview edits and panel
restoration. This test cannot demonstrate successful remote persistence.

## New speech

Use scripts/check-novel-voice.js with the production voice worker and compiled
test modules. Each line must have exactly one complete, independent worker
request, one playback buffer and a non-silent sample. Times below measure the
scheduled first audible sample in desktop Web Audio with silent output. The
worker timing starts after phonemization and ends when the reply reaches
the main thread. It includes message transfer. No physical audio output or
microphone time is included.

| Desktop runtime | First line, cold | Saffron, warm | Saffron, model to PCM | Six fresh lines within 500 ms | Exact prediction with 400 ms lead | Exact prediction with 4 s lead |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Chrome | 4,664 ms | 2,136 ms | 2,088 ms | 0 | 2,726 ms | 43 ms |
| WebKit | 5,368 ms | 2,546 ms | 2,508 ms | 0 | 3,422 ms | 37 ms |

The last two columns simulate available preparation time with two different
sentences. Neither counts toward the 500 ms goal. Saffron generated about
0.66 seconds of speech. Even this short input runs the full local acoustic
model, whose sole output is the completed waveform. No voice substitution,
canned lead or additional model instance was used. The initial desktop Chrome
baseline for six fresh lines ranged from 1,995 to 5,675 ms. The later Chrome
range was 2,136 to 6,038 ms. These samples show no raw inference speedup.

The tempo loop kept identical output bytes across 85 synthetic 24 kHz clips
at different rates in a local Node comparison. Median processing time for
a five-second input went from 2.82 to 2.35 ms in that comparison. This
affects local clip processing only.

## Qualification limits

The local suite covers cold reopen, retained history, unavailable remote
reads and cancellation during proof processing. Browser frame intervals
measure animation callbacks, not screen presentation. The physical iPhone
run stopped before it returned a sample. Device memory pressure, speaker
latency and sustained on-device frame pacing remain unverified.
