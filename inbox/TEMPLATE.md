# Response template

Copy the block below once per idea, fill the fields, and send it in the reply. The owner pastes
the whole reply into a file and runs `node tools/ingest-response.mjs <file>`; each block becomes
`inbox/<filed-date>-<id>.md` and a row in `inbox/INDEX.md`.

Field names are the headings. Free text goes under a heading and runs until the next heading.
A `### `-prefixed sub-heading inside a field is fine — it stays part of that field.

````text
=== SDOTWORKS-RESPONSE v1 ===
### ID
short-stable-slug
### KIND
correction
### AREA
collection
### SEVERITY
important
### CONFIDENCE
medium
### INVARIANTS
none
### CLAIM
One sentence. If it needs two, it is two blocks.
### EVIDENCE
Why. A measurement, a file:line anchor, a counter-example, or a platform rule.
### CHANGE
The smallest edit that fixes it. A fenced diff is fine, with the path above the fence.
### BREAKS
none
### UNKNOWNS
What you could not verify from what you were given.
### ASKS
What you need from the owner to go further. Optional.
=== END ===
````

- **`KIND`** — `correction` (something is wrong), `idea` (something to build), `answer` (an
  answer to a numbered question in §13), `question` (you need information to continue),
  `rejected` (a direction considered and ruled out — file these too; they stop it coming back).
- **`AREA`** — `architecture`, `data`, `interface`, `collection`, `design`, `docs`,
  `operations`.
- **`SEVERITY`** — `blocking`, `important`, `nice-to-have`, `note`.
- **`ID`** — lower case, hyphenated, stable. `freshness-window-40min-gate`, not `idea-3`.
- **`INVARIANTS`** — `none`, or a list like `I3, I7` (the nine are in `project/AGENTS.md`).
