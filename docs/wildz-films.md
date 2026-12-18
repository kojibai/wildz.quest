# Wildz films

| Page | Film | Length |
| --- | --- | --- |
| /about | The Promise | 0:45 |
| /guide | How to Play | 2:00 |
| /guide/wildz-13 | Beyond the Edge | 0:32 |

Each page serves its own poster. The player attaches the MP4 on the first play or chapter request. The three masters in `public/films` use H.264, AAC and English WebVTT captions. Keep the chapter positions in `app/guide/WildzTrailer.tsx` aligned with the edit.

## Production credits

Wildz game capture, staged gameplay with local test explorers, character renders, original titles and score. The guide highlights controls and cuts between demonstrations. It shows the public controls for saving and restoring without exposing a player's private file.

The forest footage comes from Mixkit’s [Woman walking through trees](https://mixkit.co/free-stock-video/woman-walking-through-trees-104/) and [Forest ground](https://mixkit.co/free-stock-video/forest-ground-519/) under the [Mixkit Stock Video Free License](https://mixkit.co/license/). These clips are incorporated into the finished films. The repository's code license does not relicense the underlying footage.

How to Play uses [Exploration Theme](https://opengameart.org/content/exploration-theme). Game effects and their sources are listed in the [Wildz audio catalog](../public/audio/wildz/catalog.json). Narration was synthesized locally with Kokoro using Nicole for The Promise, Heart for How to Play and Michael for Beyond the Edge.
