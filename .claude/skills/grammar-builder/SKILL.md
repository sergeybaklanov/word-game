---
name: grammar-builder
description: Use when the user gives a B2 English grammar topic (name + source material) and wants it added to WordUp's grammar-b2 pipeline — either as a brand-new topic or as an addition/gap-fix inside an existing one. For general site work (bugs, features, non-grammar-topic changes), use `architect` instead.
---

## Adding or Extending a B2 Grammar Topic in WordUp

This pipeline has two entry points. Decide which one applies **before**
touching any file — they touch a different set of files and skipping the
wrong steps for the wrong scenario is the most common way this goes wrong.

| | **A. New topic** | **B. Extend existing topic** |
|---|---|---|
| When | The grammar point has no matching entry anywhere in `grammar-b2.js` | A `grammar-b2.js` entry already exists and covers the *area*, but is missing a specific structure, nuance, or form (a "gap") |
| Touches | `grammar-b2.js` (new object), new `grammar-b2/<slug>.html`, `topics-data.js` (new array entry), `script.js` `GRAMMAR_ROADMAP` | `grammar-b2.js` (edit existing object), existing `grammar-b2/<slug>.html` (new rule-block or new section) |
| Never touches | — | `topics-data.js` slug/navGroup/cardTag/etc. (unless adding a new section — see B3), `GRAMMAR_ROADMAP` |

### 0. Classify the request

1. Read the relevant part of `grammar-b2.js` (search by keyword, not just by
   obvious slug — a gap often hides inside a topic with a different name,
   e.g. "would prefer" belongs conceptually with `wishes-regrets`, not a
   fresh slug).
2. If nothing in `grammar-b2.js`, `grammar.js`, or `topics-data.js` covers
   the point at all → **Scenario A**.
3. If an existing topic's `rules`/`examples` cover the general area but
   omit the specific structure/form the user is asking about → **Scenario
   B**. Don't create a near-duplicate topic just because the exact wording
   differs from an existing title.
4. If ambiguous (the point could plausibly extend two different existing
   topics, or could stand alone), ask the user which they'd prefer rather
   than guessing.
5. **Partial pre-existing coverage:** check the topic's `exercises` array
   too, not just `rules`/`examples` — a gap sometimes already has a stray
   exercise or two touching it (e.g. `future-plans` had two exercises
   lightly exercising "future in the past" before that sub-topic had any
   real rule/explanation). Don't duplicate those — fold the new, fuller
   explanation around them, and only add exercises for the parts of the
   gap that are still genuinely untested.

Both scenarios share step 1 below; then they diverge.

### 1. Validate Topic and Source Material

If the topic or source material is missing, ask for it — never invent
grammar rules from nothing. Confirm you have:
- Topic name or title (or: which existing topic + which missing structure)
- Source material (textbook excerpts, reference links, or examples the
  user wants covered)

---

## Scenario A — New Topic

### A2. Check for Slug Collision

Search `grammar-b2/topics-data.js`, `grammar-b2.js`, and `grammar.js` for a
slug collision (same or near-same topic). If found, stop and flag it to the
user instead of creating a duplicate — this is also the signal you may
actually be in Scenario B instead.

### A3. Draft Rules, Examples, and Exercises

Create content matching the density and tone of neighboring `grammar-b2.js`
entries:
- **Rules:** Terse bullets (3–5 key points). Each rule is a **single
  string**, not a `{en, uk}` pair — read a few existing `rules` arrays
  first; the convention is one sentence mixing the English term/structure
  inline with a Ukrainian explanation around it (e.g. `'used to + V —
  минула звичка... "She used to live in Lviv."'`), not parallel-language
  bullets.
- **Examples:** 3–5 bilingual examples, as `{en, uk}` objects (this array,
  unlike `rules`, genuinely is parallel-language).
- **Exercises:** 8–14 practice exercises with hints, following the format:
  `{ sentence: '...', answer: '...', hint: '...' }`. **Exactly one `____`
  per sentence** — the site's renderer (`script.js`'s `buildExerciseBlock`,
  via `sentence.split('____')`) only supports a single blank; a sentence
  with two blanks silently drops content and produces an unmatchable
  answer. If two forms need testing, write two exercises.

Match the style and detail level of existing topics (e.g., conditionals,
future tenses).

### A4. Append to `grammar-b2.js`

Add the new object to the end of the `grammarB2Topics` array with this shape:
```javascript
{
  id: '<slug>',
  icon: '(emoji)',
  title: '<Full Title>',
  summary: '<1–2 sentence summary>',
  rules: [ /* array of rule strings */ ],
  examples: [ /* array of {en, uk} objects */ ],
  exercises: [ /* array of {sentence, answer, hint} objects */ ],
  refPage: '<slug>.html',
}
```

By default, `id` should match the slug you will use in steps A5–A6. If that
id already exists in `grammar.js` (checked in step A2), choose a different,
descriptive `id` instead (e.g. append `-forms` or similar, matching the
pattern used by the existing `infinitive-forms` entry) while keeping the
slug/filename as the user's requested topic name.

### A5. Create the HTML Reference Page

Create `grammar-b2/<slug>.html` reusing the shared component classes.
**Read [components.md](components.md) first** — it has the full page
skeleton and every reusable class (`rule-block`, `formula`, `ex-table`,
`compare`, `callout`, `diagram-wrap`, `when-grid`, `verb-grid`) with when to
use which. Do NOT invent new CSS classes; reuse the existing system.

Key points not to miss:
- `<nav class="sidebar">` keeps its static `nav-brand` + two `nav-back`
  links (identical on every page) — do NOT make the whole sidebar empty.
  `nav.js` appends the topic-list items after them at runtime.
- `<div class="page-nav">` is fully empty — `nav.js` fills in the prev/next
  buttons at runtime.
- End the page with exactly these two script tags:
  ```html
  <script src="topics-data.js"></script>
  <script src="nav.js"></script>
  ```
- Give every `<section class="section" id="...">` a distinct, descriptive
  id — it becomes the in-page sidebar anchor automatically.

### A6. Add Entry to `GRAMMAR_B2_TOPICS`

Add exactly one new entry to the `GRAMMAR_B2_TOPICS` array in
`grammar-b2/topics-data.js`:
- Choose the correct `navGroup` and `indexGroup` (ask the user if ambiguous
  which group the topic belongs in).
- Position it logically within its group.
- Include all required fields: `slug`, `navGroup`, `navLabel`,
  `indexGroup`, `cardTag`, `cardTitle`, `cardDesc`.
- Set `refPage` to the HTML filename created in step A5 (e.g.,
  `'<slug>.html'`).
- Include a `toc` array with one `{id, label}` per `<section id="...">` on
  the page — this gives each section an intentional sidebar label instead
  of falling back to its raw `.section-title` text.

### A7. Wire into the Roadmap Widget

Open `script.js`, find the `GRAMMAR_ROADMAP` constant, and add the new
topic's `id` to the appropriate stage's id list (ask the user which stage
if ambiguous: Часи / Структури / Нюанси значення / Лексична граматика).

Continue to "Steps 8–11 — shared by both scenarios" below — for Scenario A,
designer and reviewer check the **whole new page**.

---

## Scenario B — Extend an Existing Topic

The existing topic's slug, `id`, `navGroup`, `cardTag`/`cardTitle`/
`cardDesc`, and its entry in `GRAMMAR_ROADMAP` are untouched in this
scenario — editing any of those is a sign you've drifted into Scenario A by
mistake.

### B2. Locate the Exact Insertion Point

Read the existing `grammar-b2.js` object in full and its corresponding
`grammar-b2/<slug>.html` page. Decide, from the *shape of the gap*, which of
the two forms below it needs — don't default to the heavier one:

- **B3a (no new section — the common case):** the gap is a nuance or
  additional structure that fits under an existing `<section id="...">`
  conceptually (e.g. adding "would prefer" next to "would rather" inside
  `wishes-regrets`'s single `wishes` section).
- **B3b (new section):** the gap is substantial enough to deserve its own
  sidebar anchor and TOC entry — typically because it was previously only a
  passing `.callout` or a couple of stray exercise lines, not a real
  explanation (e.g. promoting "future in the past" out of a one-line
  callout at the end of `future-plans`'s single section into its own
  explained sub-topic, the same way `past-habits.html` already splits
  `used-to` and `past-plans` into two sections).

If genuinely unsure which, ask the user; don't silently pick the smaller
option just because it's less work.

### B3a. Extend Without a New Section

1. **`grammar-b2.js`:** edit the existing topic object in place —
   **append** new bullet(s) to the end of `rules`, new `{en, uk}` pairs to
   the end of `examples`, and new `{sentence, answer, hint}` exercises to
   the end of `exercises`. Always append at the end; never reorder or
   interleave with what's already there, even if a new item is thematically
   closer to an entry earlier in the array — a linear diff is what the
   reviewer and designer expect. Rough size for a single-nuance B3a gap:
   1–3 new rules, 2–3 new examples, 3–5 new exercises (scale up only if the
   gap genuinely has several distinct sub-forms, like `would prefer`'s
   three patterns). Every new exercise sentence still gets exactly one
   `____` — see A3's note on this. Update `summary` only if the one-line
   description no longer reflects the topic's full scope (concrete test:
   would a reader scanning just the summary expect this structure to be
   covered here? If yes, no change needed).
2. **HTML page:** add one new `.rule-block` inside the existing
   `<section>` that already matches this sub-topic, following the same
   internal structure (`rule-title` + `topic-card` + optional `formula`/
   `ex-table`/`compare`/`callout`) as its sibling rule-blocks, and placed
   directly after the rule-block it's most closely related to (not
   necessarily at the very end of the section). See
   [components.md](components.md) for the class reference.
3. Do **not** touch `topics-data.js` or `GRAMMAR_ROADMAP` — nothing changed
   that affects navigation, the index cards, or the roadmap widget.

### B3b. Extend With a New Section

1. **Read the model page first.** `past-habits.html` is the project's
   worked example of a two-section topic page (sections `used-to` and
   `past-plans`) — open it before writing the new section, not just when
   stuck, so the new section's granularity (one rule-block per sub-form)
   and overall shape matches it from the start.
2. **`grammar-b2.js`:** same as B3a — **append** to the end of the existing
   object's `rules`/`examples`/`exercises` arrays in place (a new HTML
   section does not mean a new `grammar-b2.js` object; the topic is still
   one entry). Rough size for a new sub-topic section: 3–6 new rules
   (enough for one per rule-block you're about to add), 3–5 new examples,
   4–8 new exercises — noticeably more than B3a, since this is a full
   sub-topic, not a single nuance. Every new exercise sentence still gets
   exactly one `____` — see A3's note on this.
3. **HTML page:** add a new `<section class="section" id="new-subtopic-id">`
   after the existing section(s), with its own `section-eyebrow` /
   `section-title` / `section-sub` and one rule-block per sub-form. If
   you're promoting an existing `.callout`, replace it with the fuller
   section rather than leaving both. **Diagram decision:** a `.diagram-wrap`
   timeline is optional, not default — add one only if a table/compare
   genuinely can't show the timing relationship clearly (per
   [components.md](components.md)); it's fine to ship without one even on
   a timing-heavy topic (e.g. the "future in the past" section shipped
   without one and passed review) as long as the ex-table contrast at the
   end covers the same ground in words.
4. **`topics-data.js`:** add `{ id: 'new-subtopic-id', label: '<TOC label>' }`
   to that topic's existing `toc` array (create the array if it didn't have
   one yet). This is the *only* field you touch on that topic's entry — its
   `slug`, `navGroup`, `navLabel`, `indexGroup`, `cardTag`, `cardTitle`,
   `cardDesc` all stay exactly as they were, because it's still the same
   topic, just with one more documented sub-topic.
5. Still do **not** touch `GRAMMAR_ROADMAP` — the topic `id` you'd add is
   already there from when the topic itself was created.

Continue to "Steps 8–11 — shared by both scenarios" below — for Scenario B,
designer and reviewer check only **the changed section(s)/rule-block(s)**
and the corresponding `grammar-b2.js` diff, not the whole page.

---

## Steps 8–11 — shared by both scenarios

### 8. Dispatch Designer for Visual Review

Invoke the `designer` agent:
- **Scenario A:** on the whole new page (the HTML file created in step A5).
- **Scenario B:** on the specific page, pointing it at the section(s) or
  rule-block(s) you added/changed — don't ask it to re-review the entire
  page's pre-existing content.
- The designer will check for mobile layout, contrast, and component
  consistency.
- Wait for the designer to report either `PASS` or `ISSUES`.

### 9. Dispatch Reviewer for Content Check

Invoke the `reviewer` agent with the content checklist on:
- **Scenario A:** the new HTML reference page, plus the new entries in
  `grammar-b2.js` and `grammar-b2/topics-data.js`.
- **Scenario B:** the diff to the existing HTML page and the diff to the
  existing `grammar-b2.js` object (and the `toc` addition in
  `topics-data.js` if B3b) — not the topic's unchanged pre-existing content.

The reviewer will validate:
- Grammar accuracy and completeness
- Bilingual quality (en/uk)
- Exercise quality and hint clarity
- Consistency with the site's existing content standards

Wait for the reviewer to report either `PASS` or issues requiring fixes.

### 10. Apply Fixes and Re-dispatch if Needed

If the designer or reviewer reported issues:
- Fix the content, markup, or data entries as flagged.
- Re-dispatch both the designer and reviewer once to confirm the fixes
  (same scope as step 8/9 — whole page for A, changed parts for B).
- Stop after one re-dispatch cycle. If the re-dispatch surfaces one small,
  mechanical, unambiguous leftover (a wording contradiction, a typo —
  nothing requiring a new judgment call), fix it directly and note it in
  the step 11 report instead of spinning up a third dispatch round. If
  what's left needs a real judgment call, escalate to the user instead.

If both returned `PASS`, proceed to step 11.

### 11. Report Done

Confirm the work is in place:
- **Scenario A:** link to the new reference page
  (`grammar-b2/<slug>.html`); confirm the Grammar tab entry
  (`topics-data.js`) is wired and will appear in the sidebar navigation,
  index, and roadmap widget.
- **Scenario B:** name which existing topic/page was extended, whether a
  new section/TOC entry was added (B3b) or not (B3a), and link to the
  (possibly still same-URL) reference page.
- Note any caveats or manual steps the user may need to take (if any).
