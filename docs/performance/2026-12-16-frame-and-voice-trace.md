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

## Follow-up · walking across a seam and generating the first sound

### Measuring the acoustic work

On a quieter Mac, isolated desktop Chrome ran Vesper followed by Saffron
through the production worker in a fresh context. For comparison, separate
diagnostic runs returned intermediate tensors from prefixes of the same
graph. Each used the same two words, af_heart, 0.10 alternate share, 1.03
speed and one WASM thread. The table gives cumulative request times for
the second word. The temporary probes never went into the product.

| Output | Time in ms |
| --- | ---: |
| Encoder matrix operation 1759 | 42 |
| Start of waveform generator 2699 | 162 |
| Second transposed convolution 3133 | 718 |
| Final generator convolution 3567 | 1,895 |
| Unmodified graph, complete waveform | 1,894 |

The complete run spent 8 ms preparing text. Independent runs can fluctuate
and the intermediate outputs have different transfer costs. These timings
locate the bulk of the work in the waveform generator. They cannot establish
precise per-operator costs. Even returning at the second upsampling stage
took longer than 500 ms and that intermediate tensor cannot be played.

### Removing duplicate preparation

When a reply already split at a sentence boundary, a new ending could
prevent the preview from recognizing a locally installed first sentence.
The worker would regenerate the opening and leave the ending until send.
The regression test failed against the earlier playback code. It now
checks that correcting the transcript while the first clip loads sends
only the corrected ending for synthesis. A missing recording leaves the
worker free for the opening. The same text, split, voice signature,
temperament, two preview entries and one worker apply. The verified card
and the final conversation turn still determine what can be spoken.

### Movement

Ground, trails and ecology now share the rendered tile center. During an
adjacent crossing the existing batches translate with the current player
until their source tiles change. Previously the ecology could rebuild the
old placements against the new anchor, then rebuild the new placements.
Movement and camera input remain immediate. The D-pad reflects its pressed
state directly and stops if the first accepted input cancels the gesture.

### Production worker browser check

The isolated Chrome run of `scripts/check-novel-voice.js` used the built
worker, a silent audio sink, one voice and the existing phrase budget.
Onset estimates the first non-silent scheduled sample after send. The
continuation gap measures unscheduled time between buffers, excluding
any silence inside the audio. No microphone or speaker was measured.

| Case | Preparation before send | Estimated onset | Gap |
| --- | ---: | ---: | ---: |
| Six fresh utterances | 0 ms | 2,038–5,714 ms | Single buffer |
| Moss covered the tiny bridge. | 403 ms | 2,697 ms | Single buffer |
| Luna found a silver leaf. | 4,002 ms | 44 ms | Single buffer |
| Held sentence and new ending | 2,503 ms | 42 ms | 0 ms |
| Installed sentence and new ending | 2,503 ms | 39 ms | 0 ms |

The two fresh one-word replies spent 1,979 and 2,005 ms in inference.
None of the six unprepared replies met 500 ms. Both mixed replies
synthesized only the new ending, each once, and scheduled two buffers.
The new endings took 3,710 and 3,882 ms from preview start to PCM.
The controlled preview intervals are test inputs. Real recognition can
supply much less time or change the final text.

### Gameplay checks

Desktop Chrome used the dense synthetic save, 1,000 simulated peer rows,
unavailable external APIs, and 3× CPU throttling with profiling enabled.
The gameplay run used virtual audio. It measures frame intervals, not
speaker latency or iPhone memory pressure.

| Phase | Frames | p95 ms | Worst ms | Over 50 ms |
| --- | ---: | ---: | ---: | ---: |
| Walking | 2,578 | 33 | 117 | 6 |
| Flight | 2,839 | 17 | 100 | 3 |
| Conversation | 1,696 | 17 | 67 | 1 |
| Building | 1,456 | 17 | 50 | 0 |
| Bond | 1,087 | 17 | 33 | 0 |
| Market | 344 | 17 | 50 | 0 |

Five rounds finished with three placements, no recorded game errors and
no lost WebGL contexts. This failed the no-hitch goal. Five walking gaps
occurred in the first round. One overlapped a 40 ms pointer move. The
117 ms interval included a scheduler callback and an animation event.
The sixth overlapped a 37 ms durable-save worker reply in round three.
These are overlaps, not attribution of the full interval to a handler.

A separate check drove the touch input path through Chrome DevTools,
without the sampling profiler. Each run used 48 gestures in eight
directions with a 220 ms hold, 110 ms between presses and cancellation
on every fifth gesture starting with the first. Each press had to be
active while held and inactive after release or cancellation. The normal
run recorded 1,274 intervals with a maximum of 17 ms. At 3× CPU slowdown
the run recorded 1,341 intervals with a maximum of 33 ms. Both registered
movement. Neither reproduced the mixed workload's long frames.

A baseline and a repeat used the same 65-second minimum, dense fixture,
3× throttle and sampling profiler. The harness finishes its current round
and flies only when the action is available. The baseline covered two
rounds, 3,960 intervals and 1,039 walking intervals with a maximum of
50 ms. The repeat covered three rounds, 4,960 intervals and 1,575 walking
intervals. Both had a walking p95 of 17 ms and one Market gap of 67 ms.
The repeat recorded one 83 ms walking interval overlapping a 20 ms save
timer and a 47 ms scheduler callback. This does not establish a walking
speedup. The intermittent mixed-workload hitch remains open. There was
no physical iPhone test or measurement of device memory pressure.

## Desktop follow-up · movement saves and repeated Market exits

The dense fixture had 47 construction components. In the first large
checkpoint they accounted for 2,779,209 of 2,811,565 JSON characters in
owned world additions. Calling Worker.postMessage on those objects
synchronously copies them before the worker can serialize or verify anything.

The runtime checkpoint and durable save now take a shallow snapshot of the
component index when every row is already retained by the local reader. They
send mutable state immediately and copy immutable rows in pairs over a private
port, yielding after 2 ms of work between pairs. One pair can exceed that budget.
Each worker reconstructs the complete table before invoking its existing code.
No table survives for reuse across requests. Unretained tables still travel
in the original message. No stored format, admission or custody rule changed.

A desktop Chrome run with 3× CPU slowdown, CPU sampling, 256 cards, 1,000
synthetic atlas entries per update and five Market trips per round measured
these synchronous dispatch times. The observer recorded initial posts over
1 ms and all batched sends. Times exclude worker execution, storage and return
messages.

| Longest single synchronous call | Before | After |
| --- | ---: | ---: |
| Runtime checkpoint dispatch | 20.61 ms | 1.62 ms |
| Durable save dispatch | 17.58 ms | 1.76 ms |
| Component pair | — | 2.21 ms |

The 1,152 batch sends took 658 ms in total. This distributes the cost.
The separate world work queue still had a 14.66 ms dispatch. Both sampled
runs recorded a long interval after the last round report while collecting
the profile, 83 ms before and 100 ms after. Neither appeared in the report
at the end of the last Market cycle. That correlation alone cannot establish
the cause.

### Correcting a voice preview

A continuation waiting for a missing local recording previously looked like
active synthesis. A revised transcript could attach its new words to a preview
that would never render them. The draft now counts as running only inside
the renderer. A continuation still awaiting its opening can only be reused
with that very same opening.

Desktop WebKit ran scripts/check-novel-voice.js with continuation enabled,
one production voice worker and an isolated profile. The corrected sentence
started synthesis before submission and played once. A 402 ms preview left
4,851 ms until estimated audio onset. The six unassisted samples measured
5,266, 2,433, 4,480, 6,842, 2,384 and 5,140 ms. None met 500 ms. For
Vesper, 2,339 ms were inside inference. A separate 4,001 ms preview produced
37 ms onset after submission. Held and installed openings had 34 and 32 ms
onsets with 0 and 454 ms continuation gaps respectively. These are Web Audio
scheduling estimates. Physical speaker latency and iPhone memory were untested.

### Extended run and cold reopen

With CPU sampling off and the same 3× slowdown, the first 10,000-frame
run with batched saves recorded 2,584 walking intervals (83 and 67 ms
over budget), 2,822 flight intervals (one at 67 ms) and 1,108 Market
intervals (none over 50 ms). Every phase had a 17 ms p95. The two
walking gaps overlapped React scheduler work and the 3D frame callback.
The trace cannot attribute those gaps to one component. Five rounds
completed, including four placements and 25 Market visits. The frame
counter stops at 10,000 even when the final round is still in progress.

A separate disposable Chrome session observed 38 runtime and six durable
worker replies with matching component counts, then reopened after placing
a new component. Six fresh checkpoints after reload carried all 48 IDs with
the same revision heads as the last durable result. No identity was
reimported on reload. Only the synthetic atlas API succeeded, with other
API calls returning 503.

The next change reuses the remote explorer element while its identity,
style and world coordinates remain unchanged. Its parent still interpolates
and rebases the position and renders the current party. The rig's own
animation callbacks continue reading the same motion ref. The saved
coordinate, source model and remote presence protocol are unchanged.

### Final desktop repeat

Use the dense fixture from scripts/prepare-gameplay-soak.mjs with
`--dense`, then scripts/check-gameplay-soak.js with `modes:["dense"]`,
`marketTrips:5`, `trace:true`, `virtualAudio:true` and `immediateBuild:true`.
The comparison used mobile viewport emulation and 3× CPU slowdown in
desktop Chrome, without CPU sampling. The result is callback spacing rounded
to the nearest millisecond.

| Phase | Intervals | p95 ms | Maximum ms | Over 50 ms |
| --- | ---: | ---: | ---: | ---: |
| Walk | 2,575 | 17 | 33 | 0 |
| Flight | 2,180 | 17 | 33 | 0 |
| Reply | 1,665 | 17 | 50 | 0 |
| Build | 1,559 | 17 | 50 | 0 |
| Bond | 965 | 17 | 33 | 0 |
| Market | 1,056 | 17 | 33 | 0 |

The repeat completed five rounds, 25 Market returns and three placements.
No game errors or WebGL context losses were recorded. The five gameplay
replies started in 199–235 ms. They were ordinary gameplay replies with
local recordings available, separate from the novel speech probe.

The two runs had different routes, phase counts and placements. The repeat
does not establish that the remote rig change caused every improvement or
that the intermittent stalls are gone on all devices. The 1,000 records
per atlas response are synthetic. Round-end nameplate samples were zero.
A separate final-build check sampled during gameplay. Four synthetic peer
nameplates were present at the start of walking, six by the conversation
and up to seven after reopening. All 48 construction revision heads again
survived reload with the other APIs unavailable. This was a desktop check
of a local session with a simulated atlas, without a physical phone.
