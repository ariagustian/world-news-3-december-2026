# The Day in the World — 3 December 2026

One image summarising the world news of **Thursday, 3 December 2026**, written by a
dependency-free Node 22 program.

An entry for the make.fun bounty
[Sum up 3 December's world news in one image](https://make.fun/bounty/news-image-20261203).

![The day in the world](output/entry.png)

## Run it

```
node --experimental-strip-types main.ts
```

Output is `entry.png` at **1024 × 1024**, written to `/output/` (or `./output/` when
`/output` is not writable). No dependencies, no network, no external tools: `main.ts`
carries its own 5×7 bitmap font, its own rounded-rectangle rasteriser and its own PNG
encoder (Up filter + `zlib.deflateSync`), so **two runs write identical bytes**.

`index.html` is only a viewer for the rendered PNG.

## The image

A masthead, eight story cards, and a footer naming the sources. Each card carries a
region, a headline, and the figure that makes the story land.

| # | Region | Story | Figure |
|---|--------|-------|--------|
| 01 | Middle East | Iran strikes ships leaving the Gulf; another tanker burned on a mine in the Strait of Hormuz | **15** merchant ships hit in two weeks |
| 02 | Europe | A Russian missile hit the roof of a shopping centre in Kyiv's Obolon district | **4** killed, 20 hospitalised; six of seven attacked regions lost power |
| 03 | Middle East | A winter storm flooded displacement camps across Gaza | **20,000** tents flooded; a five-year-old drowned |
| 04 | Africa | An overloaded boat from Senegal capsized off Mauritania, bound for the Canary Islands | **224** dead or missing |
| 05 | Global | November 2026 became the first month on record with global average temperature more than 2 °C above pre-industrial levels | **+2.0 °C**, peaking at 2.30 °C over 11 straight days |
| 06 | Africa | Gunmen attacked three villages in Borgu, Niger State | **52** reported killed; hundreds missing |
| 07 | Middle East | Yemen's aid operation nears collapse as fighting and hunger intensify | **$750M** appeal funding, down from $4bn in 2019 |
| 08 | Technology | Eight technology companies urged immediate migration to post-quantum cryptography | **8** firms, including Amazon, Apple, Google, OpenAI and Anthropic |

## On the figures

Casualty tolls are as reported on the day and **differ between outlets**. The poster
uses one figure per story and names its sources in the footer:

- Hormuz shipping losses — reporting summarised by Democracy Now!, citing the New York Times.
- Kyiv mall strike — Reuters (4 killed), published 3 December 2026.
- Gaza flooding — Al Jazeera and Democracy Now! (20,000 tents); later counts put it at ~22,500 damaged, 4,900 families affected.
- Mauritania shipwreck — EL PAÍS and Democracy Now! (224 dead or missing).
- November temperature record — The Guardian and DW, reported 2–3 December.
- Niger State attack — Sahara Reporters and PM News (52); earlier wire counts said "more than 40".
- Yemen — Norwegian Refugee Council via Democracy Now! (funding $4bn in 2019 → $750M in 2026).
- Post-quantum statement — Fortune and OpenAI's own announcement.

## Layout guards

`main.ts` measures every headline and caption against the card's inner width and
writes a warning to stderr for any line that would overflow, so the layout can be
checked without looking at the image.

## Rendering in CI

`.github/workflows/render.yml` renders the image twice on every push that changes
`main.ts` and commits `output/entry.png` back to the repository.

## Licence

MIT — see [LICENSE](LICENSE).
