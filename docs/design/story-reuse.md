# Story reuse: who heard which story

Status: design note, no code yet. This is item 2 of "What is next" in the README: "Story bank: who heard which story."

## Decided (2026-12-12)

On 2026-12-12 the owner chose option A in question CS08. A records who heard which story as **story links on a round**. Option B kept it as free text. This note covers only what A says:

- A story that was told in an interview is linked to the round where it was told.
- The fields this needs are the round and its interviewers in `Round.interviewerIds`. Whether every interviewer on a round heard the story is still open (questions 3 and 5).

The note does not decide field names, storage or UI.

## What exists today

- `Round` (`core/src/types.ts:126-137`) has `applicationId`, `date`, `interviewerIds?: Id[]` and a free-text `debriefStoriesUsed?: string`.
- `interviewerIds` holds contact ids. The fixture uses `con-2` and `con-3` (`core/fixtures/v3-export.fixture.json:201`), and the demo uses `demo-contact-1` (`core/src/demo.ts:390`). When a round is saved, missing and repeated ids are dropped (`core/src/rounds.test.ts:86-92`).
- `Story` (`core/src/types.ts:138-145`) has a title, situation, task, action, result and tags, and no link to rounds or people.
- No field links a story to a round today.

## One story across two interviews

This example only shows what option A needs. It is not a schema.

- The story "Migrated the billing service" exists once in the story bank.
- Round 1 at a company, with interviewers Contact X and Contact Y, links that story.
- Round 2 at the same company, with interviewer Contact Z, links the same story.
- "Who has heard this story?" gives X and Y (from round 1) and Z (from round 2).
- "Has Contact Y heard it?" is yes, because Y is in `interviewerIds` of a round that links the story.

The only data needed is:

- the link from a round to a story;
- the round's `interviewerIds`;
- optionally, the round's `applicationId`, to group the rounds by company.

## Open questions

These are not decided:

1. Does the round hold a list of story ids, or does a separate link record hold one round and one story each?
2. What happens to `debriefStoriesUsed`? Keep it, migrate it, or show it only as old notes?
3. If someone is added to or removed from a round's `interviewerIds` later, should the answer to "who heard it" change with it?
4. When a story is deleted, are its links removed, or kept and shown as a deleted story?
5. Should a link record that only some interviewers were present when the story was told, or is it always all of them?
6. Does the export or backup format need a schema version bump?
7. Where does the user see the answer: on the story, on the contact, or while preparing for a round?
