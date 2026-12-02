# Moon Idea Machine

A focused release desk for turning a song or film brief into editable YouTube title options, a description, and hashtags. Built for The Moon Devs assessment.

**Delivery status:** application source is provided, deterministic checks have passed, and one genuine Gemini-backed browser generation with text export has been verified locally. The public GitHub repository is available; the ten-case quality evaluation and reviewer-accessible working proof remain outstanding. See [the acceptance review](docs/REVIEW.md) for evidence and limits.

## 1. Problem and intended users

Musicians, filmmakers, producers, creative directors, and release managers repeatedly prepare metadata for new releases. This tool keeps that work in one brief → draft → review → copy flow, with explicit platform constraints and user control over factual details.

It prepares publication-formatted drafts. It does not publish to YouTube, verify supplied facts, clear rights, or promise audience growth.

## 2. Core workflow

1. Choose music or film and English, Hindi, or Hinglish; enter a creative brief.
2. Optionally add the existing work title, tone, audience, credits, and approved links.
3. Generate three title alternatives, a creative introduction, and three to five hashtags.
4. Review the assembled description, edit any output, and choose a title.
5. Mark the draft reviewed, copy individual sections or the release package, or download the package as text.

The AI writes creative fields. Application code assembles user-supplied credits and links into the description. Missing factual sections are omitted. Supplied facts remain user assertions, not verified information. Creative portions can still contain mistakes.

A brief needs a clear song or film idea in at least five words; a title or random text alone is not enough. The form and API both reject obviously insufficient input before calling Gemini. Gemini also returns a brief-quality decision for longer ambiguous input, and the API refuses to display a draft when it judges the brief insufficient. This is a safeguard, not a guarantee that every nonsensical sentence will be recognized. If the brief changes after generation, the existing result is labeled as a previous-brief draft; when the current brief is invalid, that earlier result is hidden behind a restore button.

Existing output remains visible during a new request. A replacement draft requires an explicit user action so a response cannot silently overwrite accepted or edited work. Drafts live only in the current page's memory: refresh, navigation, or closing the page loses them. Copy or download important work first.

### Studio Desk workspace

The interface uses an off-white canvas, white editing surfaces, and muted-red actions. The creative brief collapses after accepting a draft; the selected title and description occupy the main editor. Title directions expand on demand, hashtags support direct editing and removal, and the optional illustrative YouTube preview follows edits immediately. Focus mode hides supporting panels without discarding their state.

New generations appear as reviewable candidates with **Use new version** and **Keep current** choices. The description byte counter is labeled as an application export guardrail, distinct from AI suggestions. The preview is illustrative and includes no invented metrics. Native controls, visible keyboard focus, Devanagari font fallbacks, responsive layouts, and reduced-motion styling are included. [Workspace screenshot](docs/studio-desk.png).

### Thumbnail generation

Open **Preview → Generate thumbnail** after generating a valid metadata draft. The server rechecks the brief, then requests 16:9, text-free artwork matching its subject, mood and genre through Gemini's Interactions API. Credits and links are excluded. The default image model is `gemini-nano-banana-2.1`; override it with `GEMINI_IMAGE_MODEL`. See [Google's image generation documentation](https://aistudio.google.com/docs/image-generation).

Images stay in tab memory and can be downloaded separately. Regeneration presents a candidate with explicit replacement controls; failures preserve the current image and text. Artwork is labeled as belonging to a previous brief when appropriate. Image generation uses additional provider quota, including a text validation call. The server bounds request sizes, image responses and timeouts, and uses a separate per-instance concurrency/rate gate. An API key that supports text may still lack image quota.

**Live verification, 2 December 2026:** the configured Gemini key returned HTTP 429 on the image request. The UI displayed the image quota error while preserving the valid text draft. A real image success has not been verified with this key. Mocked response tests cover successful image parsing, candidate data, invalid image responses, quota failures and timeout behavior.

## 3. Technology choices

- **React and TypeScript:** shared contracts and an editable, responsive interface.
- **Vinext and Vite:** the Sites starter's React routing and build path, targeting a Cloudflare Worker. Vinext is a prerelease dependency; preserve the lockfile and verify deployment behavior after upgrades.
- **Cloudflare Workers / Sites:** one deployable application containing UI and API. No database is required for the selected scope.
- **Gemini generateContent API:** one server-side HTTP request with a JSON schema, followed by independent application validation. A direct-fetch adapter avoids an additional SDK dependency.
- **Configurable model:** `gemini-3.5-flash-lite` is the default implementation choice; `GEMINI_MODEL` can override it with an account-accessible model compatible with the request. No model quality benchmark has yet been established.

The repository includes the Sites starter's hosting/runtime helpers. These are infrastructure, not additional product features. D1, R2, reference retrieval, agents, and a template engine are not needed by the release workflow.

## 4. Architecture and data flow

```text
Browser brief form
  → same-origin generation API
  → bounded server-side input validation
  → Gemini generateContent API (one request; structured creative fields)
  → provider response + application output validation
  → deterministic insertion of supplied factual blocks
  → final platform validation
  → editable browser draft → selected title / copy / text export
```

The provider adapter owns external request and failure handling. Shared domain logic owns contracts, assembly, counting, and validation. The UI owns local edits, review status, copying, and replacement decisions. The model has no tools, credentials in its prompt, browsing access, or publication authority.

## 5. Local installation and execution

Requirements: Node.js **22.13.0 or later**, npm, and a Gemini API key with access to the configured model.

From the project directory:

```sh
npm install
cp .env.example .dev.vars
```

Edit the ignored `.dev.vars` file locally and set `GEMINI_API_KEY`. Keep the value out of screenshots, terminal transcripts, commits, and frontend environment variables. Then run:

```sh
npm run dev
```

Open the loopback URL printed by the server, normally `http://127.0.0.1:5173`. Use `npm run dev -- --port 5174` for a different port. Restart the server after changing secrets. A missing key should produce an understandable unavailable state rather than fabricated output.

For clean lockfile-based installations use `npm ci`. The Sites plugin has its own installation and runtime-profile helpers; when working through that plugin, follow its documented workflow. Local generated folders such as `.wrangler`, `.vinext`, `.sites-runtime`, and `dist` are disposable and should not be committed.

## 6. Environment and provider configuration

| Setting | Required | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | Yes for real generation | Server-only Gemini API credential. Set locally in ignored `.dev.vars`; use the hosting platform's server secret storage in deployment. |
| `GEMINI_MODEL` | No | Defaults to `gemini-3.5-flash-lite`. Overrides must support generateContent and structured output. |

`.env.example` contains names and placeholders only. Never use a `NEXT_PUBLIC_` or `VITE_` variable for an API secret. A successful build does not prove that a deployed secret binding exists or that the provider account has quota.

The integration calls Gemini's [generateContent API](https://ai.google.dev/gemini-api/docs/text-generation) and uses [structured outputs](https://ai.google.dev/gemini-api/docs/structured-output). Schema validity does not establish factuality, language quality, or creative usefulness. Model changes should rerun the live evaluation cases.

## 7. Platform rules and language handling

The product targets conservative YouTube Data API compatibility:

- Titles are limited to 100 Unicode code points. This avoids counting a surrogate pair as two, but is not a grapheme-cluster counter; some displayed characters have multiple code points.
- The **complete description, including factual blocks and appended hashtags**, must fit within 5,000 UTF-8 bytes. Hindi often uses more bytes than English for similarly sized visible text.
- `<` and `>` are disallowed in metadata.
- Hashtags use letters, combining marks, digits, or underscores after `#`, contain no whitespace, and are distinct without regard to case. Three to five hashtags is this product's policy, not YouTube's maximum.
- Edited output is checked before export. Review the counters after changing a draft.

YouTube documents its title and byte limits in the [video resource reference](https://developers.google.com/youtube/data/reference/rest/v3/videos). Its [hashtag guidance](https://support.google.com/youtube/answer/6390658) prohibits unrelated hashtags and ignores all hashtags if more than 60 are used. Rules were reviewed on 1 December 2026; recheck them before changing validation. Exact platform counting behavior at complex Unicode boundaries still needs independent confirmation.

English, Hindi in Devanagari, and Hinglish as natural Romanized Hindi/English are requested through the prompt. Names and explicitly supplied factual text are preserved in their supplied script. Language adherence and meaningful title diversity require human evaluation; format checks cannot prove either.

## 8. Testing

```sh
npm test
npm run typecheck
npm run build
```

Automated tests use controlled provider responses to exercise contracts, boundary cases, composition, and failure handling. They do not spend API credits or establish live model quality. Exact verified command results belong in [docs/REVIEW.md](docs/REVIEW.md), not inferred from test presence.

Run the ten live cases in [docs/EVALUATION.md](docs/EVALUATION.md) after configuring an authorized key. Record actual model, time, results, and errors; keep confidential briefs out of public artifacts. At least one genuine browser-to-provider generation, followed by edit and export, is required for working proof. A mocked successful response is never a substitute.

## 9. Deployment and submission

Build with `npm run build`. `npm start` previews the built Worker locally; it does **not** deploy. The Sites pipeline packages and publishes this source using the included hosting manifest and generated Worker artifact. Use server-side secret management to provide `GEMINI_API_KEY` and, if desired, `GEMINI_MODEL` in deployment; do not put them in the source archive or hosting manifest.

Keep the deployment **owner-private** while testing. Before allowing anonymous public use, add or verify a deployment-wide access and spending boundary. The application's in-memory controls are not a distributed rate limiter or a hard account budget. Reviewers never need access to the server's API key.

After deployment, verify the actual hosted URL with a real generation, editing, and export. Inspect error states and ensure the client bundle and responses contain no credentials. If a public live demo cannot be safely funded, the assessment permits a 1–2 minute screen recording of a working run.

The assessment also requires a **public GitHub repository**. A Sites project, source folder, source archive, or hosted URL alone does not satisfy it. Create a repository with the source, lockfile, documentation, and `.env.example`, excluding secrets and generated artifacts, and record its URL once available.

## 10. Security and abuse limits

Inputs are untrusted even when submitted outside the UI. The API validates request shape and size; generated results are independently validated and rendered as text, without executing HTML. Supplied links are displayed as text rather than fetched by the model. Provider messages and credentials must never be forwarded to the browser.

Prompt instructions separate the release task from untrusted brief data, but this does not establish complete injection resistance. No prompt can guarantee truthful or safe copy. Human review remains required for unsupported claims, harmful text, rights, and factual consistency.

The implementation bounds individual work and uses in-memory request controls. Those counters are **per Worker isolate**: restarts and additional isolates reset or partition them. They do not protect an unrestricted public endpoint from sustained abuse and do not impose a global spending cap. A disabled Generate button prevents accidental duplicate UI submissions, not direct API callers. A timeout bounds waiting but may not stop provider-side processing or charges.

No security certification, distributed load-test result, or complete dependency-security assurance is claimed.

## 11. Privacy and retention

Creative context sent for generation is processed by Google's Gemini API. Do not enter confidential unreleased material until the studio has approved applicable provider terms, account settings, and hosting configuration. Application code avoids persisting briefs or drafts to a database, local storage, or cookies; drafts exist in page memory and request processing. Copying or downloading creates a user-controlled copy.

No application-level persistent content history is implemented. That does not mean zero retention: hosting logs and provider processing are governed separately. Avoid logging request bodies, generated text, authorization headers, or raw provider responses. A provider request's storage setting cannot by itself establish zero provider retention. Operational metadata may still be processed by hosting and provider services.

## 12. Reliability and diagnostics

The API distinguishes invalid input, configuration problems, temporary provider/network failures, timeouts, refusal, rate limits, and invalid generated output. Messages should allow recovery without leaking provider internals. There are no automatic retry loops; a user-triggered retry is a new potentially billable request.

Previous work stays available when a request fails. The browser disables editing during a generation request. A replacement must not silently overwrite existing work. Refreshing or closing the page discards the draft and does not guarantee cancellation of a request already accepted by the provider.

Diagnostics should use bounded error categories and timing, never creative content or secrets. See [the review checklist](docs/REVIEW.md) for observed and still-unverified failure paths.

## 13. Known limitations

- No independent verification of names, credits, dates, links, awards, ownership, or other claims.
- No guarantee of originality, copyright clearance, ranking, reach, virality, or publication suitability.
- Live English/Hindi/Hinglish quality and title diversity remain unproven until evaluation.
- No saved draft history, persistent preferences, selective regeneration, or YouTube publishing.
- No distributed abuse control, billing dashboard, or global spend cap.
- No measured concurrency capacity or performance benchmark.
- No external link reputation or availability checks.
- No complete accessibility, browser compatibility, or production security audit.

## 14. Engineering trade-offs

**One generation plus deterministic composition** keeps latency and cost bounded to one attempted provider call while removing unnecessary rewriting of supplied credits and links. It cannot prevent invented claims in creative prose.

**No database** simplifies deployment and privacy at the cost of losing work on refresh. **Three title choices and a small hashtag set** make review manageable at the cost of fewer options. **No automatic repair retry** avoids hidden extra cost; malformed output returns an error. **One provider adapter** is easier to review than a premature provider framework; replacing it still requires contract and live-quality tests.

The practical difference from a prompt box is the release-specific input, predictable output, factual assembly, edit/review flow, platform checks, and convenient export. Time savings have not been measured and are not claimed.

## 15. AI development tools actually used

Codex was used to interpret requirements, generate and review code and tests, prepare documentation, and coordinate parallel review work. The Sites plugin supplied the starter and hosting workflow. Official provider and platform documentation informed the integration and constraints. AI assistance does not replace the test evidence or human product review recorded here.

No claims are made about additional tools or model evaluations that were not actually used.

## 16. Next improvements

1. Complete genuine generation proof and the ten-case language/quality evaluation; improve prompts from observed failures.
2. Add deployment-wide access/rate limits and a verified spending boundary before public anonymous use.
3. Observe release managers using drafts and record required edits before claiming time savings.
4. Add explicit opt-in persistence only if needed, with clear retention and deletion.
5. Consider selective regeneration with version-aware merging or approved studio examples only after the basic workflow is proven.
