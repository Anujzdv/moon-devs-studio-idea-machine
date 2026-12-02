"use client";

import { useEffect, useRef, useState } from "react";
import { briefIssue, composeExport, countBytes, countCharacters, validateDraft, type BriefInput, type ReleaseDraft } from "@/lib/metadata";
import { Icon } from "./icons";

type ServiceState = "checking" | "ready" | "missing" | "error";
type GenerationResult = {
  draft: ReleaseDraft;
  meta: { requestId: string; model: string; generatedAt: string };
};
type Thumbnail = { dataUrl: string; mimeType: string; model: string; generatedAt: string; inputSignature: string };
type PendingResult = GenerationResult & { inputSignature: string };

const EMPTY_BRIEF: BriefInput = {
  brief: "", type: "music", language: "English", workTitle: "", genre: "", mood: "", audience: "", voice: "", credits: "", links: "",
};
const EXAMPLES: Record<"music" | "film", Partial<BriefInput>> = {
  music: {
    brief: "A fictional indie song about taking the last train home after a long time away. Warm acoustic guitar, soft vocals, and a hopeful feeling of finding your way back. The video follows the changing lights outside a train window. Keep the copy intimate and understated.",
    workTitle: "Last Train Home", genre: "Indie acoustic", mood: "Nostalgic, hopeful", audience: "Late-night listeners", voice: "Warm and understated",
  },
  film: {
    brief: "A fictional short film about an elderly watchmaker who starts receiving letters from his younger self. Set in a quiet hillside town, it explores regret, small acts of courage, and the choices that make a life. This is the trailer. Build curiosity without revealing the ending.",
    workTitle: "Borrowed Time", genre: "Drama / magical realism", mood: "Reflective, quietly hopeful", audience: "Independent film lovers", voice: "Cinematic and restrained",
  },
};

export function StudioWorkspace() {
  const [thumbnail, setThumbnail] = useState<Thumbnail | null>(null);
  const [thumbnailCandidate, setThumbnailCandidate] = useState<Thumbnail | null>(null);
  const [imageBusy, setImageBusy] = useState(false);
  const [imageError, setImageError] = useState("");
  const imageRequest = useRef<AbortController | null>(null);
  const [input, setInput] = useState<BriefInput>(EMPTY_BRIEF);
  const [isExample, setIsExample] = useState(false);
  const [briefOpen, setBriefOpen] = useState(true);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [service, setService] = useState<ServiceState>("checking");
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<ReleaseDraft | null>(null);
  const [meta, setMeta] = useState<GenerationResult["meta"] | null>(null);
  const [pending, setPending] = useState<PendingResult | null>(null);
  const [draftInputSignature, setDraftInputSignature] = useState<string | null>(null);
  const [selectedTitle, setSelectedTitle] = useState(0);
  const [hashtagsText, setHashtagsText] = useState("");
  const [reviewed, setReviewed] = useState(false);
  const [error, setError] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const [copied, setCopied] = useState("");
  const [statusAttempt, setStatusAttempt] = useState(0);
  const activeRequest = useRef<AbortController | null>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const outputHeading = useRef<HTMLHeadingElement | null>(null);
  const pendingHeading = useRef<HTMLHeadingElement | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    fetch("/api/status", { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Status unavailable");
        const body = await response.json() as { configured?: boolean };
        setService(body.configured ? "ready" : "missing");
      })
      .catch(() => { if (!controller.signal.aborted) setService("error"); else setService("error"); })
      .finally(() => clearTimeout(timeout));
    return () => { controller.abort(); clearTimeout(timeout); };
  }, [statusAttempt]);

  useEffect(() => () => {
    activeRequest.current?.abort();
    imageRequest.current?.abort();
    if (copyTimer.current) clearTimeout(copyTimer.current);
  }, []);

  useEffect(() => {
    if (!input.brief && !draft && !Object.entries(input).some(([key, value]) => !["type", "language", "brief"].includes(key) && value)) return;
    const warnOnLeave = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warnOnLeave);
    return () => window.removeEventListener("beforeunload", warnOnLeave);
  }, [input, draft]);

  const issues = draft ? validateDraft(draft) : [];
  const combinedDescription = draft ? [draft.description.trim(), draft.hashtags.join(" ")].filter(Boolean).join("\n\n") : "";
  const combinedBytes = countBytes(combinedDescription);
  const inputIssue = briefIssue(input.brief);
  const invalidBrief = Boolean(inputIssue) || countCharacters(input.brief) > 4000;
  const isStaleDraft = Boolean(draft && draftInputSignature !== JSON.stringify(input));
  const locked = busy;

  function updateInput<K extends keyof BriefInput>(key: K, value: BriefInput[K]) {
    setInput((previous) => ({ ...previous, [key]: value }));
    setIsExample(false);
    setReviewed(false);
    setError("");
  }

  function useExample() {
    setInput({ ...EMPTY_BRIEF, type: input.type, language: input.language, ...EXAMPLES[input.type] });
    setIsExample(true);
    setReviewed(false);
    setError("");
    setAnnouncement("Fictional sample brief loaded. Edit it to make it your own.");
  }

  function restoreDraftBrief() {
    if (!draftInputSignature) return;
    setInput(JSON.parse(draftInputSignature) as BriefInput);
    setIsExample(false);
    setError("");
    setAnnouncement("The brief used for your previous draft has been restored.");
  }

  function acceptResult(result: GenerationResult, inputSignature: string) {
    setDraft(result.draft);
    setBriefOpen(false);
    setDraftInputSignature(inputSignature);
    setMeta(result.meta);
    setHashtagsText(result.draft.hashtags.join(" "));
    setSelectedTitle(0);
    setReviewed(false);
    setPending(null);
    setError("");
    setAnnouncement("Your release draft is ready. Review and edit it before publishing.");
    window.setTimeout(() => outputHeading.current?.focus(), 0);
  }

  async function generate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (activeRequest.current || pending || invalidBrief || service !== "ready") return;
    const controller = new AbortController();
    const inputSignature = JSON.stringify(input);
    activeRequest.current = controller;
    setBusy(true);
    setError("");
    setAnnouncement("Creating your release draft. This may take up to 45 seconds.");
    const timeout = setTimeout(() => controller.abort(), 50000);
    try {
      const response = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
        signal: controller.signal,
      });
      const result = await response.json().catch(() => null) as (GenerationResult & { error?: { code: string; message: string } }) | null;
      if (!response.ok) {
        if (response.status === 503 && result?.error?.code === "NOT_CONFIGURED") setService("missing");
        throw new Error(result?.error?.message || "The AI service could not complete this draft. Please try again.");
      }
      if (!result?.draft || !Array.isArray(result.draft.titles) || !result.meta) throw new Error("The AI service returned an incomplete draft. Please try again.");
      if (draft) {
        setPending({ ...result, inputSignature });
        setAnnouncement("A new draft is ready. Choose whether to replace your current draft or keep it.");
        window.setTimeout(() => pendingHeading.current?.focus(), 0);
      } else {
        acceptResult(result, inputSignature);
      }
    } catch (cause) {
      const message = controller.signal.aborted
        ? "That took longer than expected. Your work is safe here. Try generating again."
        : cause instanceof TypeError
          ? "We couldn’t reach the AI service. Check your connection, then try again. Your work is still here."
          : cause instanceof Error ? cause.message : "Something went wrong. Your work is still here. Please try again.";
      setBriefOpen(true);
      setFocusMode(false);
      setError(message);
      setAnnouncement(message);
    } finally {
      clearTimeout(timeout);
      activeRequest.current = null;
      setBusy(false);
    }
  }

  function editDraft(next: ReleaseDraft) {
    setDraft(next);
    setReviewed(false);
  }

  async function copy(text: string, label: string) {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(text);
      setCopied(label);
      setAnnouncement(`${label} copied.`);
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(""), 2500);
    } catch {
      setAnnouncement("Clipboard access was blocked. Select the text in its field and copy it, or download the release package.");
      setError("Clipboard access was blocked. Select and copy the text manually, or download the package.");
    }
  }

  async function generateThumbnail() {
    if (!draftInputSignature || !draft || isStaleDraft || busy || imageRequest.current || thumbnailCandidate) return;
    const signature = draftInputSignature;
    const controller = new AbortController();
    imageRequest.current = controller;
    setImageBusy(true); setImageError("");
    setAnnouncement("Creating thumbnail artwork from your release brief.");
    const timer = setTimeout(() => controller.abort(), 145000);
    try {
      const response = await fetch("/api/thumbnail", { method: "POST", headers: { "Content-Type": "application/json" }, body: signature, signal: controller.signal });
      const result = await response.json() as Omit<Thumbnail, "inputSignature"> & { error?: { message?: string } };
      if (!response.ok) throw new Error(result?.error?.message || "Thumbnail generation failed. Your draft is safe.");
      if (typeof result.dataUrl !== "string" || !/^data:image\/(png|jpeg);base64,/.test(result.dataUrl)) throw new Error("The image service returned an unreadable image.");
      const next: Thumbnail = { ...result, inputSignature: signature };
      if (thumbnail) setThumbnailCandidate(next); else setThumbnail(next);
      setAnnouncement(thumbnail ? "New thumbnail ready. Compare it before replacing your current image." : "Thumbnail artwork is ready in the preview.");
    } catch (cause) {
      const message = controller.signal.aborted ? "Image generation timed out. Your existing image and text are safe." : cause instanceof Error ? cause.message : "Could not generate the thumbnail. Try again.";
      setImageError(message);
      setAnnouncement(message);
    } finally { clearTimeout(timer); imageRequest.current = null; setImageBusy(false); }
  }

  function downloadThumbnail() {
    if (!thumbnail) return;
    const link = document.createElement("a");
    link.href = thumbnail.dataUrl;
    link.download = `releasecraft-thumbnail.${thumbnail.mimeType === "image/png" ? "png" : "jpg"}`;
    link.click();
    setAnnouncement("Thumbnail image downloaded.");
  }

  function downloadDraft() {
    if (!draft || issues.length) return;
    const blob = new Blob([composeExport(draft, selectedTitle)], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "releasecraft-draft.txt";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setAnnouncement("Release package downloaded as a text file.");
  }

  const hiddenDraft = Boolean(draft && isStaleDraft && invalidBrief);
  const canExport = Boolean(draft && !hiddenDraft && !issues.length && !locked);
  const releaseInput = draftInputSignature ? JSON.parse(draftInputSignature) as BriefInput : input;
  const releaseLanguage = releaseInput.language;

  return (
    <div className={`studio-shell ${focusMode ? "focus-mode" : ""}`}>
      <a className="skip-link" href="#output-heading">Skip to editor</a>
      <header className="site-header">
        <div className="brand"><span className="brand-mark" aria-hidden="true">rc</span><div><strong>ReleaseCraft</strong><span>Music &amp; film release desk</span></div></div>
        <div className="header-right"><span className={`service-pill service-${service}`}><span />{service === "ready" ? "AI connected" : service === "checking" ? "Checking AI" : service === "missing" ? "AI setup needed" : "AI unavailable"}</span><span className="session-label">Current session</span></div>
      </header>
      <main className="main-content">
        <div className="workspace-toolbar"><div><div className="breadcrumb">Studio / Release preparation</div><h1>Release editor</h1></div><div className="toolbar-actions">
          <button type="button" className="secondary-button" aria-expanded={briefOpen && !focusMode} aria-controls="brief-panel" onClick={() => { setFocusMode(false); setBriefOpen(focusMode || !briefOpen); }}>Creative brief</button>
          <button type="button" className="secondary-button" aria-expanded={previewOpen && !focusMode} aria-controls="preview-panel" onClick={() => { setFocusMode(false); setPreviewOpen(focusMode || !previewOpen); }}>Preview</button>
          <button type="button" className="secondary-button" aria-pressed={focusMode} onClick={() => setFocusMode(!focusMode)}>{focusMode ? "Exit focus" : "Focus mode"}</button>
          <button type="button" className="small-primary" disabled={!canExport} onClick={downloadDraft}><Icon name="download" size={16} />Export TXT</button>
        </div></div>
        <div className={`workspace-grid ${briefOpen && !focusMode ? "with-brief" : ""} ${previewOpen && !focusMode ? "with-preview" : ""}`}>
          <section id="brief-panel" className="brief-panel panel" hidden={!briefOpen || focusMode} aria-labelledby="brief-heading">
            <div className="panel-heading"><div><h2 id="brief-heading">Creative brief</h2><p>The context behind your release.</p></div><button className="icon-button" type="button" aria-label="Collapse creative brief" onClick={() => setBriefOpen(false)}><Icon name="close" size={17} /></button></div>
            <form onSubmit={generate}>
              <fieldset disabled={locked} className="form-fields">
                <legend className="sr-only">Creative brief</legend>
                <div className="form-top-row">
                  <fieldset className="content-type"><legend className="field-label">I’m releasing</legend><div className="segmented-control">{(["music", "film"] as const).map((type) => <label key={type} className={`segment ${input.type === type ? "active" : ""}`}><input type="radio" name="content-type" value={type} checked={input.type === type} onChange={() => updateInput("type", type)} /><Icon name={type} size={17} /><span>{type === "music" ? "Music" : "Film"}</span></label>)}</div></fieldset>
                  <div className="language-control"><label htmlFor="language" className="field-label">Write in</label><div className="select-wrap"><select id="language" value={input.language} onChange={(event) => updateInput("language", event.target.value as BriefInput["language"])}><option>English</option><option>Hindi</option><option>Hinglish</option></select><Icon name="chevron" size={16} /></div></div>
                </div>

                <div className="brief-field"><div className="label-row"><label className="field-label" htmlFor="brief">The creative brief <span className="required-mark">*</span></label><button type="button" className="text-button example-button" onClick={useExample}>Try a sample </button></div><textarea id="brief" name="brief" className="brief-textarea" value={input.brief} maxLength={4000} minLength={1} required onChange={(event) => updateInput("brief", event.target.value)} placeholder={input.type === "music" ? "What’s the song about? Describe its sound, feeling, and the story behind it…" : "What’s the film about? Set the scene, describe the mood, and tell us what makes it yours…"} aria-invalid={Boolean(input.brief.trim() && inputIssue)} aria-describedby="brief-hint brief-count" /><div className="field-bottom"><span id="brief-hint">{input.brief.trim() && inputIssue ? inputIssue : isExample ? "Fictional sample brief · make it your own" : "Describe what your song or film is about in a sentence."}</span><span id="brief-count" className="counter">{countCharacters(input.brief).toLocaleString()} / 4,000</span></div></div>
                <div className="work-title-field"><label className="field-label" htmlFor="work-title">{input.type === "music" ? "Song title" : "Film title"} <span className="optional-label">optional</span></label><input id="work-title" value={input.workTitle} maxLength={70} placeholder="Already has a name? We’ll keep it." onChange={(event) => updateInput("workTitle", event.target.value)} /><p className="field-hint">Used exactly as supplied in your title options.</p></div>

                <div className={`details-section ${detailsOpen ? "is-open" : ""}`}><button type="button" className="details-toggle" aria-expanded={detailsOpen} aria-controls="extra-details" onClick={() => setDetailsOpen(!detailsOpen)}><span><span className="details-title">Tone & release details</span><span className="details-subtitle">Tone, audience, credits & links</span></span><span className="details-toggle-right"><span className="optional-label">optional</span><Icon name="chevron" size={18} /></span></button><div id="extra-details" hidden={!detailsOpen} className="details-body"><div className="details-grid">{([
                  ["genre", "Genre", "Indie folk, sci-fi, documentary…"],
                  ["mood", "Mood", "Dreamy, hopeful, unsettling…"],
                  ["audience", "Audience", "Who is this for?"],
                  ["voice", "Voice", "Warm, cinematic, playful…"],
                ] as const).map(([key, label, placeholder]) => <div key={key}><label htmlFor={key} className="field-label">{label}</label><input id={key} value={input[key]} maxLength={{ genre: 100, mood: 100, audience: 160, voice: 300 }[key]} placeholder={placeholder} onChange={(event) => updateInput(key, event.target.value)} /></div>)}</div><div><label className="field-label" htmlFor="credits">Credits</label><textarea id="credits" rows={3} value={input.credits} maxLength={1500} placeholder={input.type === "music" ? "Vocals: …\nMusic: …\nLyrics: …" : "Written & directed by: …\nCast: …\nCinematography: …"} onChange={(event) => updateInput("credits", event.target.value)} /><p className="field-hint">One credit per line. Inserted as supplied, never invented.</p></div><div><label className="field-label" htmlFor="links">Approved links</label><textarea id="links" rows={2} value={input.links} maxLength={1200} placeholder="https://your-studio.com" onChange={(event) => updateInput("links", event.target.value)} /><p className="field-hint">Use full https:// links. Added directly to your description.</p></div></div></div>
              </fieldset>

              <div className="generate-area">
                {(service === "missing" || service === "error") && <div className="service-notice" role="status"><Icon name="alert" size={18} /><div><strong>{service === "missing" ? "The AI service needs setup." : "We can’t reach the AI service."}</strong><p>{service === "missing" ? "You can explore the brief. Generation will be available once the studio connects an AI provider." : "Your brief is safe here. Try checking the connection again."}</p><button type="button" className="text-button" onClick={() => { setService("checking"); setStatusAttempt((attempt) => attempt + 1); }}>Check again <Icon name="refresh" size={14} /></button></div></div>}
                {error && <div className="error-notice" role="alert"><Icon name="alert" size={18} /><p>{error}</p><button type="button" aria-label="Dismiss error" className="icon-button" onClick={() => setError("")}><Icon name="close" size={16} /></button></div>}
                <button type="submit" className="generate-button" disabled={busy || invalidBrief || service !== "ready" || Boolean(pending)}>{busy ? <><span className="spinner" /> Generating draft…</> : <><Icon name="spark" size={19} /><span>{draft ? "Generate new version" : "Generate draft"}</span></>}</button>
                <p className="generate-caption">{busy ? "Usually a few moments. Your current work stays safe." : input.brief && !input.brief.trim() ? "Add a song or film idea to get started." : pending ? "Choose whether to use the new draft before generating again." : "Title options, a description & hashtags. All yours to edit."}</p>
              </div>
            </form>
          </section>
          <section className="output-panel panel" aria-labelledby="output-heading" aria-busy={busy}>
            <div className="panel-heading"><div><h2 id="output-heading" ref={outputHeading} tabIndex={-1}>Release metadata</h2><p>{draft ? `${releaseInput.type === "music" ? "Music" : "Film"} release · ${releaseLanguage}` : "Shape the words your audience sees."}</p></div><span className={`draft-status ${reviewed && !isStaleDraft ? "reviewed" : ""}`}>{isStaleDraft ? "Previous brief" : reviewed ? "Reviewed" : draft ? "Draft · review needed" : "No draft yet"}</span></div>
            {busy && <div className="working-notice" role="status"><span className="spinner" />Generating a new draft. Your current version is preserved.</div>}
            {pending && <div className="pending-notice"><h3 ref={pendingHeading} tabIndex={-1}>New version ready</h3><p>Review the candidate below. Your current edits stay intact until you replace them.</p><details><summary>Read candidate draft</summary><div className="candidate"><strong>{pending.draft.titles[0]?.text}</strong><p>{pending.draft.description}</p><p>{pending.draft.hashtags.join(" ")}</p></div></details><div className="pending-actions"><button type="button" className="small-primary" onClick={() => acceptResult(pending, pending.inputSignature)}>Use new version</button><button type="button" className="secondary-button" onClick={() => { setPending(null); setAnnouncement("Kept your current draft and edits."); }}>Keep current</button></div></div>}
            {hiddenDraft ? <div className="empty-output" role="status"><Icon name="alert" size={28} /><h3>Your brief needs a clearer idea.</h3><p>No draft was made from this input. Your earlier draft is preserved and hidden until you restore its brief.</p><button type="button" className="small-primary" onClick={restoreDraftBrief}>Restore previous brief</button></div> : !draft ? <div className="empty-output"><div className="empty-document" aria-hidden="true"><Icon name={input.type} size={28} /><span /><span /><span /></div><h3>{busy ? "Preparing your release copy" : "A workspace for your next release"}</h3><p>{busy ? "Creating title options, a description and relevant hashtags from your brief." : "Start with a clear music or film brief. Your editable titles, description and hashtags will appear here."}</p>{!busy && <button className="secondary-button" type="button" onClick={() => { setFocusMode(false); setBriefOpen(true); window.setTimeout(() => document.getElementById("brief")?.focus(), 0); }}>Write a creative brief</button>}<div className="empty-footnote">AI-assisted drafting. Your final editorial say.</div></div> : <div className="draft-content" lang={releaseLanguage === "Hindi" ? "hi" : "en"}>
              {isStaleDraft && <div className="draft-warnings" role="status">This version belongs to your previous brief. Generate a new version to use your updated input.</div>}
              <div className="output-field title-field"><div className="label-row"><label htmlFor="selected-title" className="output-section-label">Video title</label><button type="button" className="text-button" disabled={locked || !draft.titles[selectedTitle].text.trim() || countCharacters(draft.titles[selectedTitle].text) > 100} onClick={() => copy(draft.titles[selectedTitle].text, "Title")}><Icon name={copied === "Title" ? "check" : "copy"} size={15} />{copied === "Title" ? "Copied" : "Copy"}</button></div><textarea id="selected-title" rows={2} readOnly={locked} value={draft.titles[selectedTitle].text} onChange={(event) => editDraft({ ...draft, titles: draft.titles.map((title, index) => index === selectedTitle ? { ...title, text: event.target.value } : title) })} /><div className="field-bottom"><span>Selected for preview & export</span><span className={countCharacters(draft.titles[selectedTitle].text) > 100 ? "over-limit" : ""}>{countCharacters(draft.titles[selectedTitle].text)} / 100 characters</span></div></div>
              <details className="alternatives"><summary>Explore {draft.titles.length} title directions <span>AI suggestions</span></summary><fieldset disabled={locked}><legend className="sr-only">Choose a title direction</legend>{draft.titles.map((title, index) => <label className={`alternative ${index === selectedTitle ? "selected" : ""}`} key={index}><input type="radio" name="selected-title" checked={selectedTitle === index} onChange={() => { setSelectedTitle(index); setReviewed(false); }} /><span><strong>{title.angle}</strong><span>{title.text}</span></span></label>)}</fieldset></details>
              <div className="output-field"><div className="label-row"><label htmlFor="description" className="output-section-label">Description</label><button className="text-button" type="button" disabled={locked || !draft.description.trim() || combinedBytes > 5000} onClick={() => copy(draft.description, "Description")}><Icon name={copied === "Description" ? "check" : "copy"} size={15} />{copied === "Description" ? "Copied" : "Copy"}</button></div><textarea id="description" className="description-editor" rows={14} value={draft.description} readOnly={locked} onChange={(event) => editDraft({ ...draft, description: event.target.value })} aria-describedby="description-counter" /><div id="description-counter" className="field-bottom"><span>Export guardrail · UTF-8, including hashtags</span><span className={`counter ${combinedBytes > 5000 ? "over-limit" : ""}`}>{combinedBytes.toLocaleString()} / 5,000 bytes<small>with hashtags</small></span></div></div>
              <div className="output-field"><div className="label-row"><label htmlFor="hashtags" className="output-section-label">Hashtags</label><button className="text-button" type="button" disabled={locked || !draft.hashtags.length} onClick={() => copy(draft.hashtags.join(" "), "Hashtags")}><Icon name={copied === "Hashtags" ? "check" : "copy"} size={15} />{copied === "Hashtags" ? "Copied" : "Copy"}</button></div><textarea id="hashtags" className="hashtags-editor" rows={2} value={hashtagsText} readOnly={locked} onChange={(event) => { setHashtagsText(event.target.value); editDraft({ ...draft, hashtags: event.target.value.trim().split(/\s+/u).filter(Boolean) }); }} aria-describedby="hashtags-hint" /><div className="tag-list" aria-label="Remove hashtags">{draft.hashtags.map((tag, index) => <button type="button" key={`${tag}-${index}`} disabled={locked} aria-label={`Remove ${tag}`} onClick={() => { const tags = draft.hashtags.filter((_, i) => i !== index); setHashtagsText(tags.join(" ")); editDraft({ ...draft, hashtags: tags }); }}>{tag}<Icon name="close" size={14} /></button>)}</div><p id="hashtags-hint" className="field-hint">Separate hashtags with spaces. Keep them relevant to your release.</p></div>
              {issues.length > 0 && <div className="validation-notice" role="status"><strong>A few things to fix before export</strong><ul>{issues.map((issue, index) => <li key={index}>{issue}</li>)}</ul></div>}
              <div className="review-row"><label className="review-check"><input type="checkbox" checked={reviewed} disabled={locked || Boolean(issues.length)} onChange={(event) => { setReviewed(event.target.checked); setAnnouncement(event.target.checked ? "Draft marked as reviewed by you." : "Draft marked as needing review."); }} /><span>I’ve reviewed the facts and wording.</span></label><p>AI can miss the mark. Give this draft your final say.</p></div>
              <div className="export-row"><button type="button" className="export-button" disabled={locked || Boolean(issues.length)} onClick={() => copy(composeExport(draft, selectedTitle), "Release package")}><Icon name={copied === "Release package" ? "check" : "copy"} size={17} />{copied === "Release package" ? "Package copied" : "Copy release package"}</button><button type="button" className="download-button" disabled={locked || Boolean(issues.length)} onClick={downloadDraft} title="Download release package as a text file"><Icon name="download" size={18} /><span>TXT</span></button></div>
              <p className="export-hint">One selected title + description + hashtags. Ready to take with you.</p>
              {meta && <p className="generation-meta">Generated by {meta.model} · {new Date(meta.generatedAt).toLocaleDateString("en", { day: "numeric", month: "short" })}</p>}

              {draft.warnings.length > 0 && <details className="ai-notes"><summary>AI draft notes · review before publishing</summary>{draft.warnings.map((warning, index) => <p key={index}>{warning}</p>)}</details>}
            </div>}
          </section>
          <aside id="preview-panel" className="preview-panel panel" hidden={!previewOpen || focusMode} aria-labelledby="preview-heading"><div className="panel-heading"><div><h2 id="preview-heading">YouTube preview</h2><p>Illustrative · not a platform render</p></div><button type="button" className="icon-button" aria-label="Close preview" onClick={() => setPreviewOpen(false)}><Icon name="close" size={17} /></button></div><div className="preview-content"><div className="thumbnail-workspace" aria-busy={imageBusy}>
              {thumbnail && !hiddenDraft ? <figure className="thumbnail-figure"><img src={thumbnail.dataUrl} alt="AI-generated thumbnail concept based on the release brief" /><figcaption>{thumbnail.inputSignature !== draftInputSignature || isStaleDraft ? "Artwork from a previous brief" : "AI-generated artwork · review before use"}</figcaption></figure> : <div className="thumbnail-placeholder"><Icon name={releaseInput.type} size={32} /><span>Your {releaseInput.type === "music" ? "music artwork" : "film thumbnail"}</span><small>{imageBusy ? "Creating artwork…" : "Generate artwork from your brief"}</small></div>}
              {thumbnailCandidate && <div className="thumbnail-candidate"><h3>New thumbnail option</h3><img src={thumbnailCandidate.dataUrl} alt="New AI-generated thumbnail candidate" /><p>{thumbnailCandidate.inputSignature !== draftInputSignature || isStaleDraft ? "This candidate belongs to a previous brief." : "Compare before replacing your current artwork."}</p><div className="thumbnail-actions"><button type="button" className="small-primary" onClick={() => { setThumbnail(thumbnailCandidate); setThumbnailCandidate(null); }}>Use new image</button><button type="button" className="secondary-button" onClick={() => setThumbnailCandidate(null)}>Keep current image</button></div></div>}
              <div className="thumbnail-actions"><button type="button" className="small-primary" onClick={generateThumbnail} disabled={!draft || isStaleDraft || busy || imageBusy || service !== "ready" || Boolean(thumbnailCandidate)}>{imageBusy ? <><span className="spinner" />Creating artwork…</> : <><Icon name="spark" size={15} />{thumbnail ? "Regenerate image" : "Generate thumbnail"}</>}</button>{thumbnail && !hiddenDraft && <button type="button" className="secondary-button" onClick={downloadThumbnail}><Icon name="download" size={15} />Download image</button>}</div>
              <p className="field-hint">{!draft ? "Generate a valid text draft first, then create matching artwork here." : isStaleDraft ? "Restore this draft’s brief or generate a new text draft before creating its artwork." : "16:9 artwork based on your brief, mood and genre. Image generation uses a separate AI request."}</p>
              {imageError && <div className="error-notice image-error" role="alert">{imageError}</div>}
            </div>{draft && !hiddenDraft ? <div lang={releaseLanguage === "Hindi" ? "hi" : "en"}><h3>{draft.titles[selectedTitle].text || "Add a title"}</h3><div className="preview-channel"><span aria-hidden="true">m.</span><strong>Your studio</strong></div><div className="preview-description"><p>{draft.description || "Add a description"}</p><span>{draft.hashtags.join(" ")}</span></div></div> : <p className="field-hint">Your selected title and edited description will appear here after generation.</p>}<p className="preview-note">Updates as you edit. Actual display and truncation vary by device and placement.</p></div></aside>
        </div>
        <footer className="privacy-note"><Icon name="lock" size={14} /><p>Drafts stay in this tab and clear on refresh. Copy or export to keep your work. Generation sends your brief to the connected AI provider.</p></footer>
      </main>
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">{announcement}</div>
      {copied && <div className="copy-toast" aria-hidden="true"><Icon name="check" size={16} />{copied} copied</div>}
    </div>
  );
}
