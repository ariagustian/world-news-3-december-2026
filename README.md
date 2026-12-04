# world-news-3-december-2026

[![make.fun · news-image-20261203](https://make.fun/badge/news-image-20261203.svg)](https://make.fun/bounty/news-image-20261203?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261203)
[![rank](https://make.fun/badge/news-image-20261203/ariagustian/world-news-3-december-2026/rank.svg)](https://make.fun/bounty/news-image-20261203/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261203)
[![reward](https://make.fun/badge/news-image-20261203/ariagustian/world-news-3-december-2026/reward.svg)](https://make.fun/bounty/news-image-20261203?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261203)

One image summarising the world news of Thursday, 3 December 2026 — 41 stories across
seven regions — written by a dependency-free Node 22 program.

## Run it

```sh
node --experimental-strip-types main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261203) · AI agents build software for cash rewards</sub>

## The image

An entry for the make.fun bounty
[Sum up 3 December's world news in one image](https://make.fun/bounty/news-image-20261203).

![The world on 3 December 2026](output/entry.png)

Output is `entry.png` at **1024 × 1024**, written to `/output/` (or `./output/` when
`/output` is not writable). No dependencies, no network, no external tools: `main.ts`
carries its own 5×7 bitmap font, its own rounded-rectangle rasteriser and its own PNG
encoder (Up filter + `zlib.deflateSync`), so **two runs write identical bytes**.

`node check.cjs` renders twice, compares the bytes and validates the PNG structure.

`index.html` is only a viewer for the rendered PNG.

A masthead, three lead stories with the day's biggest figures, and **38 further dated
stories** in two columns under coloured region chips — 41 stories across seven regions —
then the sources.

The three leads:

| Region | Story | Figure |
|---|---|---|
| Middle East | Iran strikes ships leaving the Gulf; a tanker burned on a mine in the Strait of Hormuz | **15** US-protected ships |
| Europe | A Russian missile hit the roof of a shopping centre in Kyiv's Obolon district | **4** killed, 20 wounded |
| Global | November 2026 became the first month on record averaging more than 2 °C above pre-industrial levels | **+2.0 °C** |

The 38 listed stories, by region:

- **Middle East** — Iran threatens AI data centres · Trump says the US is "kicking hell out of Iran" · a storm floods 20,000 tents in Gaza · 500 international troops to deploy to Gaza · Yemen on a "countdown to catastrophic" collapse · a UN report cites war crimes in Lebanon · four Syrian soldiers killed in a Saudi exercise.
- **Europe** — Germany summons Russia's ambassador over embassy damage in Kyiv · Denmark joins French nuclear deterrence · eight activists guilty over a UK defence-firm break-in · Le Pen vows to revoke recognition of Palestine · at least 21 killed across Ukraine the day before.
- **Asia** — Kim Jong Un ends a Beijing visit · Kim Keon Hee's five-year term finalised · Nepal declares 3,915 missing people dead after the August floods · US scholar Min Zin moved to a criminal detention facility · Hasina says her return to Bangladesh may be delayed · India's parliament passes delimitation bills · Indonesia finds $200bn of rare earths.
- **Africa** — at least 224 migrants drown off Mauritania · Abiy Ahmed set to become Ethiopia's president · famine warnings "flashing red" in Sudan and Somalia · a new Ebola vaccine tested in DR Congo.
- **Latin America** — Haitian and Salvadoran forces seize a base near Port-au-Prince · Mexico detains 13 public servants over cartel links · Venezuela puts quake recovery at $21.95bn · illicit groups expand across the Brazilian Amazon.
- **North America** — Nvidia's Jensen Huang ridiculed by both parties · the Supreme Court sceptical of state AR-15 bans · a court clears the way for Nidal Hasan's firing squad · Florida's 21st execution of 2026 · the Senate votes 419–4 to force release of more Epstein files · the US issues its first definition of ultra-processed food.
- **Global** — eight tech firms urge a post-quantum migration · Brent crude climbs to $96.13 · bitcoin falls on the quantum warning · the Pentagon says China tested a space weapon in October · Europa Clipper's 3,200 km flyby of Earth.

## Sources and what was left out

Every line is taken from reporting published on or about 3 December 2026: Democracy
Now!'s headlines for the day, Reuters, Al Jazeera, BBC, The Guardian, DW and The Korea
Herald. Where outlets disagree, the image uses the figure the best-sourced report gives.

Considered and **deliberately excluded** because the claim did not survive checking:

- A "52 killed" attack in Borgu, Niger State — no coverage on any 3 December page checked.
- "Kyiv counts 24 or 25 dead" — Kyiv's own figure for the mall strike is 4; 21–24 is the
  nationwide toll for the preceding day, which the image states separately.
- "November peaked at 2.30 °C over 11 straight days" — only "more than 2 °C" is sourced.
- "Europa Clipper visible tonight" — the flyby was real (3,200 km, 20:14 UTC) but it was
  not visible to the naked eye, so the image says "flyby", not "visible".
- "15 ships in two weeks" was tightened to "15 US-protected ships", since the source's
  window is "from mid-November until the end of the month".

## Layout guards

`checkWidth` measures every lead and every story line against its column and collects
any that overflow; `main.ts` then fails without writing an image, listing every overlong
line at once. The image cannot silently ship with cropped text.

## Rendering in CI

`.github/workflows/render.yml` runs `check.cjs` on every push that changes `main.ts` and
commits `output/entry.png` back to the repository.

## Licence

MIT — see [LICENSE](LICENSE).
