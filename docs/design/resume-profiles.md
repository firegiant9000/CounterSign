# Resume profiles

Status: design note, no code yet. This is item 1 of "What is next" in the README: "Resume profiles: several resume variants. Canonical answers stay global."

## Decided (2026-12-12)

On 2026-12-12 the owner said yes to question CS07, which asked for this note to cover three points. The note states those points and nothing more.

1. **A variant maps to applications.** There are several resume variants, and an application is sent with one of them.
2. **Canonical answers stay global.**
3. **Past applications keep the variant they were sent with.**

## What exists today

- `Application.resumeDocumentId` (`core/src/types.ts:25`) already points an application at one `DocumentRecord`. `coverLetterDocumentId` does the same for a cover letter.
- `DocumentRecord` (`core/src/types.ts:44-48`) holds `label`, `fileName` and `sha256`.
- `CanonicalAnswer` (`core/src/types.ts:67-74`) has no link to a document or a variant. It keeps earlier values in `history` (`docs/ARCHITECTURE.md:55`).
- No record type or field names a resume variant or a resume profile. `ProfileField` (`core/src/types.ts:120`) is a key, label and value record and has nothing to do with resumes. The README (line 114) says "None of these exists yet."

## Open questions

Nothing has been decided on these yet:

1. Is a variant just a `DocumentRecord` with a resume label, or a new record, for example a name plus a current document?
2. If a variant's file is replaced, does a past application point at the old file, for example through `sha256` or a kept copy, or only at the variant's name? Point 3 above needs one of these.
3. Can a variant be deleted while applications still refer to it, or only hidden?
4. Should a new application get a default variant, and if so, which one?
5. Does form filling pick the resume file from the application's variant?
6. Does the export or backup format need a schema version bump for a new field or store?
7. Can a cover letter have variants too, or only a resume?
8. Does "global" mean that choosing a variant never changes which canonical answer fills a question, or may a variant override some answers?
9. When a variant is changed or removed later, what does a past application show?
