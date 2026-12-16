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

## Follow-up on the first step and two builder gaps

The slow-CPU repro at 6176, −34860 crossed a 12 m tile edge on the first
accepted 5.4 cm of northward travel. A timed browser probe measured 36 ms
inside the synchronous canvas update. A second probe showed the tile change
and a 53 ms update. The camera, simulation and player still receive that
step immediately. React can now reuse the previous scenery ring for an
adjacent step during an urgent draw. Even at the lowest detail, one full
tile of coverage remains. Changing coordinate frames or moving farther
than one tile selects the current patch immediately.

The two builder callbacks serialized 2,779,209 and 2,811,838 characters
of construction components. That comparison alone took 80 and 83 ms
in one instrumented 3× run. The selector now snapshots the mutable index
of retained, deeply frozen worker rows. A detached copy gets a full field
comparison. Unretained rows still use the canonical serializer. Admission,
collision and proof storage remain independent of render reuse.

Run `node scripts/benchmark-construction-plans.mjs` after test compilation.
The 47-plan Node fixture gave the following medians over 12 iterations
during a production build. This comparison excludes transfer and freezing.

| Comparison | Median |
| --- | ---: |
| Previous component serialization alone | 26.38 ms |
| Geometry selector with retained rows | 0.06 ms |
| Geometry selector with complete detached copies | 4.59 ms |

The same fixture passed cold reopen, restored component equality and
occupied-site rejection. Cold restore plus merge took 410 ms. This remains
a separate cost from comparing an already admitted world for display.

### Speech checks

An isolated desktop Chrome experiment used the pinned graph and compared
default execution, basic and extended optimization, disabled graph
optimization and disabling both memory arena and memory patterns. The
three inputs kept the same byte lengths and matching six-byte SHA-256
prefixes across the runs. Even the best measured warm single word took
2,040 ms. Background load varied, so small differences between settings
are inconclusive. The shipped runtime settings are unchanged.

A held first sentence previously stopped preparation of a novel second
sentence even when playback had already determined their natural split.
A regression test reproduced the missing request before the change.
Preparation now advances the same cursor as playback and uses the
existing single draft slot for the new words. A short single breath stays
whole. The preview still cannot play or write a turn.

### Repeat measurements

With the terrain and selector changes, an initial profiled 3× CPU
round recorded 1,032 intervals, a maximum of 33 ms in every phase and
one placement. The full follow-up included the speech change as well.
Chrome delivered roughly 30 callbacks per second during these runs,
compared with about 60 during the earlier test. Counts across those two
cadences cannot establish a percentage improvement.

A three-round 3× run recorded 3,170 intervals and two placements.
All 553 builder intervals and all flight and conversation intervals
were at most 33 ms. There was one 67 ms walking interval. Its trace
included a 29 ms pointer move callback. In the last round, Bond and
Market had 33 and 34 gaps over 50 ms respectively, peaking at 133 ms
and 250 ms. Other builds were active when inspected shortly afterward.
This is a failed stress run. The trace cannot attribute each gap to a
specific process.

The first cold line then failed in Chrome and the diagnostic retry hit
the 15-second watchdog in both Chrome and WebKit. Each retry posted
one request and received no waveform before timeout. With the machine
busy, even an independent Node workload varied from 67 to 1,480 ms.
The acoustic watchdog and production settings were left intact.

On another attempt Chrome produced the first waveform in 14,510 ms
and the warm Saffron waveform in 4,255 ms. The sixth request hit the
watchdog. WebKit reported the worker ready and timed out on its first
line. The subsequent gameplay repeat timed out selecting the synthetic
fixture before active play. The Mac's one-minute load average reached
83 on 12 logical CPUs. Load average is a host-wide indicator, not a
measurement of Wildz CPU or iPhone memory. Further stress work stopped.

A paired local comparison against `1708ae23` used an injected renderer
with the six fresh script lines. Both revisions requested each original
line once. The compiled playback entry point, phrase splitting function
and cache function were identical. The production worker filename
remained `wildz-proof-voice.65ce09358f22e6e3.js`. For the held lead plus
new ending, the old code made one render request after submission. The
new code made one before it and none afterward. This isolates request
ordering, not synthesis time. The browser probe with `continuation: true`
did not reach the mixed sentence under load. Neither its audible gap nor
500 ms unprepared onset was verified. iPhone testing was not performed.
