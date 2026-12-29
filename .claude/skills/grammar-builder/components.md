# grammar-b2 HTML component reference

Every `grammar-b2/<slug>.html` page is built from this fixed set of reusable
classes (defined once in `grammar-b2/styles.css`). Never invent a new class —
one of these always fits. Each entry says what it's for and when to reach
for it, with a minimal snippet lifted from a real page.

## Page skeleton

Every page is identical outside `<main>`'s content:

```html
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title><Topic Title> — B2 English Grammar</title>
<link rel="stylesheet" href="styles.css">
</head>
<body>
<div class="layout">
<nav class="sidebar">
  <div class="nav-brand"><a href="index.html"><h2>B2 English<br>Grammar</h2><p>Complete reference</p></a></div>
<a class="nav-back" href="index.html"><svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M8 2L4 6l4 4"/></svg> All topics</a>
<a class="nav-back" href="../index.html" style="font-size:11px;opacity:.65;margin-top:-10px">← WordUp app</a>

</nav>
<main>
  <div class="page-header">
    <span class="badge">B2 Topic</span>
    <h1><Topic Title></h1>
    <p><one-line summary shown under the title></p>
  </div>
  <!-- one or more <section class="section" id="..."> go here -->
  <div class="page-nav">
  </div>
</main>
</div>
<script src="topics-data.js"></script>
<script src="nav.js"></script>
</body>
</html>
```

`nav.js` fills the sidebar (topic list + in-page TOC), the prev/next buttons
in `.page-nav`, and the index cards on `index.html` — all at runtime, from
`GRAMMAR_B2_TOPICS`. Never hand-write those parts.

## `<section class="section" id="...">`

One topic page has **one section per distinct sub-topic that deserves its
own sidebar anchor**. `past-habits.html` has two (`used-to`, `past-plans`);
most single-concept pages have one. Each section starts with:

```html
<section class="section" id="my-subtopic">
  <div class="section-eyebrow">B2 Special Topic</div>
  <div class="section-title">Human-Readable Title</div>
  <div class="section-sub">Коротко українською, що тут є</div>
  <!-- rule-blocks go here -->
</section>
```

`nav.js` auto-adds a sidebar anchor for every `.section[id]` on the page —
labelled from the matching `toc` entry in `topics-data.js` if one exists
for that section id, otherwise from the section's own `.section-title`
text. So a new `<section>` always shows up in navigation even if you forget
the `toc` array — but add the `toc` entry anyway for an intentional label
(see SKILL.md's "Adding a new section" step).

## `.rule-block` — the basic content unit

Everything inside a section is one or more `.rule-block`s, each covering one
rule or nuance:

```html
<div class="rule-block"><div class="rule-title">used to + V</div>
  <div class="topic-card"><div class="topic-card-body">
    <p>Explanation prose, <strong>bold</strong> for the key constraint, <em>italic</em> for the term being defined.</p>
  </div></div>
  <!-- optional: .formula, .ex-table-wrap, .compare, .callout, .diagram-wrap, .when-grid -->
</div>
```

`.topic-card` / `.topic-card-body` is the plain-prose explanation box. Use
it in nearly every rule-block — it is the only place for free-text
explanation.

## `.formula` — the mono-space pattern block

Use when a rule has a clear positive/negative/question form, or a single
canonical pattern worth setting in monospace. Rows:

| Row class | Meaning | Color cue |
|---|---|---|
| `.formula-row.pos` | affirmative form (`+`) | green |
| `.formula-row.neg` | negative form (`–`) | orange/red |
| `.formula-row.q` | question form (`?`) | blue |
| `.formula-row.note-row` | a note/warning (`✎`), no +/–/? symbol | dim italic |

```html
<div class="formula">
<div class="formula-row pos"><div class="formula-sym">+</div><div class="formula-body">I <span class="kw">used to smoke</span>. (but I don't now)</div></div>
<div class="formula-row neg"><div class="formula-sym">–</div><div class="formula-body">I <span class="kw">didn't use to like</span> coffee.</div></div>
<div class="formula-row q"><div class="formula-sym">?</div><div class="formula-body"><span class="kw">Did</span> you use to play football?</div></div>
<div class="formula-row note-row"><div class="formula-sym">✎</div><div class="formula-body">Note: "use to" (no -d) in negatives and questions</div></div>
</div>
```

`<span class="kw">` highlights the grammar structure itself inside a
formula row (amber). Not every rule-block needs a `.formula` — skip it when
there's no useful +/–/? contrast (e.g. a pure vocabulary-contrast rule).

## `.ex-table-wrap` > `table.ex-table` — example/contrast table

Use for 2–3 column tables of examples, or structure-vs-structure contrasts.
Two header shapes recur:

```html
<!-- English / Ukrainian pair -->
<div class="ex-table-wrap"><table class="ex-table"><thead><tr><th>English</th><th>Українська</th></tr></thead><tbody>
  <tr><td>She <span class="hl">used to live</span> in Lviv.</td><td>Колись вона жила у Львові.</td></tr>
</tbody></table></div>

<!-- Structure / meaning / example (good for a closing "contrast all forms" table) -->
<div class="ex-table-wrap"><table class="ex-table"><thead><tr><th>Structure</th><th>Meaning / nuance</th><th>Example</th></tr></thead><tbody>
  <tr><td><span class="hl">was going to</span></td><td>Personal intention — didn't happen</td><td>I was going to study abroad, but changed my mind.</td></tr>
</tbody></table></div>
```

`<span class="hl">` highlights the target structure inside a table cell
(orange). Use `.ex-table` with an English/Correct?/Why header when the
point is right-vs-wrong usage (see `past-habits.html`'s "would" table).

## `.compare` > `.compare-card.cc-a` / `.cc-b` — two-way side-by-side

Use for exactly **two** contrasting structures shown side by side (not a
table — a visual split):

```html
<div class="compare">
  <div class="compare-card cc-a"><div class="cc-label">used to — implies change</div>
    <div class="cc-line">She <strong>used to work</strong> at a school. (implies: she doesn't now)</div>
  </div>
  <div class="compare-card cc-b"><div class="cc-label">Past Simple — neutral</div>
    <div class="cc-line">She <strong>worked</strong> at a school for ten years. (neutral)</div>
  </div>
</div>
```

`cc-a` label renders in the accent color, `cc-b` in the secondary accent —
keep that order (first/preferred structure = `cc-a`).

## `.callout.info` / `.warn` / `.tip` / `.err` — aside box

A short boxed note that doesn't need its own rule-block. `.info` (blue) for
neutral extra context, `.tip` (green) for a helpful shortcut, `.warn`
(yellow) for a common trap, `.err` (red) for "this is wrong." Use this for
a brief pointer — if the content grows into a full explanation with its own
examples, promote it to a `.rule-block` (or its own `<section>`) instead of
letting a callout get long (see SKILL.md, "future in the past" case study).

```html
<div class="callout info"><div class="callout-icon">ℹ</div><div class="callout-body"><strong>Future in the past</strong> Use <em>was/were going to</em>... "She said she <strong>was going to</strong> resign."</div></div>
```

## `.diagram-wrap` + inline SVG — timeline diagrams

Use for tense/sequence topics where a visual timeline clarifies "when" a
structure applies relative to past/now/future. Copy the structure from
`past-habits.html`'s `past-plans` section (viewBox `0 0 680 120`, a main
axis line with an arrowhead, a dashed "NOW" marker, labelled points/circles
for the events being contrasted). Don't invent new SVG idioms — reuse the
axis-line + NOW-marker + labelled-point pattern.

```html
<div class="diagram-wrap"><div class="diagram-label">Timeline — plan existed, didn't happen</div>
<svg viewBox="0 0 680 120" xmlns="http://www.w3.org/2000/svg" font-family="IBM Plex Sans,sans-serif">
  <!-- axis, NOW marker, labelled points — copy from past-habits.html and adapt labels -->
</svg></div>
```

Diagrams are expensive to get right from scratch — only add one when a
table or compare-card genuinely can't show the timing relationship, and
always start from an existing SVG rather than writing one free-hand.

## `.when-grid` > `.when-card` — short-formula card grid

Use for a set of 3+ short additional structures that each need only a
one-line rule and one example (not a full rule-block each) — e.g. a
cluster of modal-like phrases:

```html
<div class="when-grid">
  <div class="when-card"><div class="wc-num">be about to</div><div class="wc-rule">Immediate future — about to happen any second</div><div class="wc-ua">"The film is about to start — hurry!"</div></div>
  <div class="when-card"><div class="wc-num">be due to</div><div class="wc-rule">Scheduled / expected at a particular time</div><div class="wc-ua">"The train is due to arrive at 14:35."</div></div>
</div>
```

## `.verb-grid` > `.verb-group` / `.verb-list` — grouped vocabulary lists

Use when a rule-block needs to list many example verbs/phrases grouped by
category (e.g. stative-verb groups, GET-phrase categories) rather than full
sentences:

```html
<div class="verb-grid">
  <div class="verb-group"><div class="verb-group-label">Mental states</div><div class="verb-list">know<br>believe<br>understand</div></div>
</div>
```

## Inline highlight spans — quick reference

| Span | Where | Color | Purpose |
|---|---|---|---|
| `<span class="kw">` | inside `.formula-body` | amber | the grammar structure itself |
| `<span class="hl">` | inside `.ex-table` cells | orange | the target structure in a worked example |
| `<strong>` | inside `.topic-card-body` / `.compare-card` | — | the key constraint/rule word |
| `<em>` | inside `.topic-card-body` | — | the term being defined |
