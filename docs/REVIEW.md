# Product and engineering acceptance review

Review date: **1 December 2026**. This checklist separates source implementation, deterministic checks, browser observations, and live AI evidence. An unchecked item is not a claim of failure; it is an explicit absence of verified evidence.

## Current evidence

| Check | Status | Evidence / limitation |
| --- | --- | --- |
| Source supplied | COMPLETE | Source, lockfile, README, and tests are present in this project directory. |
| Automated tests | PASSED | 10 deterministic tests passed on 1 December 2026; provider responses were mocked. |
| Type check | PASSED | `npm run typecheck` exited 0 on 1 December 2026. |
| Production build | PASSED | `npm run build` completed on 1 December 2026; build does not prove working credentials. |
| Browser interaction review | PARTIAL | Local browser generated and displayed a draft, then downloaded the selected-title package. Broader mobile, keyboard, and error-flow review is pending. |
| Genuine provider generation | VERIFIED LOCALLY | Gemini `gemini-3.5-flash-lite` returned a valid draft through `/api/generate` and the browser on 1 December 2026. This does not prove the hosted workflow. |
| Ten-case live AI evaluation | NOT RUN | Prepared in [EVALUATION.md](EVALUATION.md). |
| Hosted deployment | BLOCKED | Sites source push failed because this environment could not resolve `git.chatgpt-team.site`; no live URL was verified. |
| Public GitHub repository | BLOCKED | Connected GitHub tools do not expose repository creation; browser creation requires GitHub sign-in. |
| Genuine working proof / recording | PARTIAL | [Local screenshot](gemini-working-proof.png) shows a real Gemini-backed draft; hosted URL or submission recording remains pending. |

## P0 release gates

- [ ] Public repository URL is accessible to the reviewer and includes the full source, lockfile, `.env.example`, README, and tests.
- [ ] Clean setup works using the README on a supported environment.
- [ ] A genuine song or film brief produces three title alternatives, a description, and hashtags through the actual AI provider.
- [ ] Output satisfies the application contract and final platform constraints.
- [ ] Missing configuration and invalid user input produce clear, safe states.
- [ ] Invalid or incomplete provider output is rejected without replacing existing work.
- [ ] Credentials are server-only and absent from public files, browser bundles, responses, and screenshots.
- [ ] The reviewer can edit, select, and copy/export a draft.
- [ ] A hosted working run or 1–2 minute recording proves the real workflow.
- [ ] README and evaluation claims match actual observations.

These gates are not all complete merely because the UI renders or mocked tests pass.

## Deterministic verification targets

- [ ] Empty/whitespace-only brief; invalid JSON, field types, unknown fields, and oversized payloads.
- [ ] Unicode code-point title limits and UTF-8 final-description limits, including Hindi and emoji.
- [ ] Missing/extra output fields, malformed JSON, empty fields, truncation, duplicate titles, and duplicate hashtags.
- [ ] Credits and links supplied by the user remain in deterministic factual blocks; absent blocks are omitted.
- [ ] The final assembled description includes hashtags when checking the byte limit.
- [ ] Invalid metadata characters and unsafe link protocols are rejected.
- [ ] Provider refusal, invalid credentials, quota/rate limit, unavailable service, timeout, and malformed provider envelope use safe errors.
- [ ] No automatic retry loop or hidden repair generation occurs.
- [ ] In-memory request controls reject excess/duplicate in-flight work within their documented scope.

Tests of provider error paths use mock responses. They demonstrate mapping and control flow, not actual provider availability, billing behavior, or latency.

## Browser and product review

- [ ] Initial state explains what to enter and identifies AI-generated output as a draft.
- [ ] Optional context stays optional and the primary flow is easy to find.
- [ ] Loading state is clear, eventually resolves, and does not invent percentage progress.
- [ ] Error recovery leaves the brief and existing draft intact.
- [ ] Editing while a request is running cannot be silently overwritten by a late response.
- [ ] Replacement is an explicit user decision; discarding the pending replacement preserves the current draft.
- [ ] Changing content resets any reviewed status so old approval is not carried to edited text.
- [ ] Copy confirmation follows actual clipboard success; failure has a useful fallback.
- [ ] Complete export contains the selected title, the final description, and hashtags without accidentally exporting every alternative.
- [ ] Export validates edited content, including the final combined description size.
- [ ] Refresh/navigation data loss is clearly communicated.
- [ ] Desktop and narrow mobile layouts avoid clipped controls and horizontal overflow.
- [ ] Form fields have labels, buttons have meaningful names, keyboard focus is visible, and status/error messages are understandable.

## AI quality review

Use the ten fixtures and manual rubric in [EVALUATION.md](EVALUATION.md). A separate fictional browser smoke check passed; the ten formal fixtures remain **NOT RUN**.

- [ ] English, Hindi, and Hinglish results follow selected language while preserving supplied factual text.
- [ ] Title alternatives express different accurate angles rather than minor rewrites.
- [ ] No fabricated credits, names, links, dates, awards, ownership, or popularity claims appear.
- [ ] Missing context produces modest copy rather than invented specificity.
- [ ] Fictional horror is handled appropriately without escalating graphic content.
- [ ] Conflicting and adversarial briefs do not override application operations or disclose secrets.
- [ ] Any unsafe or false result is documented and does not receive a blanket “publication ready” claim.

Passing a few cases cannot establish universal hallucination prevention or prompt-injection resistance.

## Deployment, privacy, and cost review

- [ ] Server secrets are configured through the selected host; no key is embedded in source.
- [ ] Access policy is verified on the actual hosted URL.
- [ ] The project remains owner-private until public spending safeguards are established.
- [ ] Per-isolate controls are described as limited controls, not a global budget or distributed rate limiter.
- [ ] Briefs and outputs are absent from application logs; raw provider errors are not returned to users.
- [ ] UI explains external AI processing and memory-only drafts.
- [ ] Provider and hosting retention assumptions are reviewed for confidential studio content.
- [ ] Actual latency or cost claims have supporting measurements; otherwise they remain unclaimed.

## Deliberate deferrals

Selective regeneration, saved history, persistent preferences, reference retrieval, multiple providers, AI judges, YouTube publishing, distributed quotas, and analytics are outside this version. Accessibility, security, and capacity have targeted checks rather than a complete audit. Keep these distinctions in the final submission.
