import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import Editor, { Monaco } from "@monaco-editor/react";
import { FileRejection, useDropzone } from "react-dropzone";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FilePlus2,
  History,
  Loader2,
  Play,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { api, ResumeSummary } from "../api/client";
import { Navbar } from "../components/Navbar";

const DEFAULT_LATEX = `\\documentclass[10pt,letterpaper]{article}
\\usepackage[margin=0.5in]{geometry}
\\begin{document}
\\begin{center}
  {\\LARGE \\textbf{Your Tailored Resume}} \\\\
  \\vspace{4pt}
  Open the JD Input panel above, upload or paste a Job Description, and click \\textbf{Generate Resume}.
\\end{center}
\\end{document}`;

const MAX_JD_CHARS = 50_000;

function slugifyFilename(title: string | null): string {
  if (!title) return "tailored_resume";
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
  return slug || "tailored_resume";
}

export function BuilderPage() {
  const [jdOpen, setJdOpen] = useState(true);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [history, setHistory] = useState<ResumeSummary[]>([]);
  const [activeResumeId, setActiveResumeId] = useState<number | null>(null);
  const [activeResumeTitle, setActiveResumeTitle] = useState<string | null>(null);
  const [customTitle, setCustomTitle] = useState("");
  const [jdText, setJdText] = useState("");
  const [latexCode, setLatexCode] = useState(DEFAULT_LATEX);
  const [savedLatexSnapshot, setSavedLatexSnapshot] = useState(DEFAULT_LATEX);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pageCount, setPageCount] = useState<number | null>(null);
  const [generating, setGenerating] = useState(false);
  const [generateStage, setGenerateStage] = useState("Tailoring resume to JD...");
  const [compiling, setCompiling] = useState(false);
  const [parsingJd, setParsingJd] = useState(false);
  const [uploadedFilename, setUploadedFilename] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [copied, setCopied] = useState(false);
  const [mobileTab, setMobileTab] = useState<"editor" | "preview">("editor");
  const [error, setError] = useState("");
  const [splitPercent, setSplitPercent] = useState(50);
  const requestIdRef = useRef(0);
  const busy = generating || compiling;
  const isDirty = latexCode !== savedLatexSnapshot;
  const draftStateRef = useRef({ jdText, latexCode, activeResumeId, activeResumeTitle });
  draftStateRef.current = { jdText, latexCode, activeResumeId, activeResumeTitle };

  const loadHistory = useCallback(async () => {
    try {
      const items = await api.getResumeHistory();
      setHistory(items);
    } catch {
      // Non-fatal; history panel will stay empty if fetch fails
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  // Restore any draft saved right before a session expiry redirect
  useEffect(() => {
    const rawDraft = sessionStorage.getItem("resumetex_draft");
    if (rawDraft) {
      sessionStorage.removeItem("resumetex_draft");
      try {
        const draft = JSON.parse(rawDraft);
        if (typeof draft.latexCode === "string" && draft.latexCode) setLatexCode(draft.latexCode);
        if (typeof draft.jdText === "string") setJdText(draft.jdText);
        if (typeof draft.activeResumeId === "number") setActiveResumeId(draft.activeResumeId);
        if (typeof draft.activeResumeTitle === "string") setActiveResumeTitle(draft.activeResumeTitle);
      } catch {
        // Ignore corrupt draft
      }
    }
    const handleAuthExpired = () => {
      try {
        sessionStorage.setItem("resumetex_draft", JSON.stringify(draftStateRef.current));
      } catch {
        // Ignore storage quota errors
      }
    };
    window.addEventListener("auth:expired", handleAuthExpired);
    return () => window.removeEventListener("auth:expired", handleAuthExpired);
  }, []);

  // Warn before closing/reloading tab with unsaved LaTeX edits
  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

  // Cycle user-friendly status copy while long generation + compile runs
  useEffect(() => {
    if (!generating) {
      setGenerateStage("Tailoring resume to JD...");
      return;
    }
    const timer1 = window.setTimeout(() => setGenerateStage("Compiling LaTeX to PDF..."), 4500);
    const timer2 = window.setTimeout(() => setGenerateStage("Checking single-page fit & refining..."), 11000);
    return () => {
      window.clearTimeout(timer1);
      window.clearTimeout(timer2);
    };
  }, [generating]);

  const updatePdfFromBase64 = useCallback((b64: string | null) => {
    setPdfUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      if (!b64) return null;
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const blob = new Blob([bytes], { type: "application/pdf" });
      return URL.createObjectURL(blob);
    });
  }, []);

  useEffect(() => {
    return () => {
      if (pdfUrl) URL.revokeObjectURL(pdfUrl);
    };
  }, [pdfUrl]);

  const onDrop = useCallback(async (acceptedFiles: File[]) => {
    const file = acceptedFiles[0];
    if (!file) return;
    setError("");
    setParsingJd(true);
    setUploadedFilename(file.name);
    try {
      const res = await api.parseJdFile(file);
      if (!res.jd_text || !res.jd_text.trim()) {
        setUploadedFilename(null);
        setError(
          `No selectable text was found in "${file.name}". If it is a scanned/image-only PDF, please paste the job description text manually.`
        );
        return;
      }
      setJdText(res.jd_text);
    } catch (err) {
      setUploadedFilename(null);
      setError(err instanceof Error ? err.message : "Failed to parse JD file");
    } finally {
      setParsingJd(false);
    }
  }, []);

  const onDropRejected = useCallback((rejections: FileRejection[]) => {
    const first = rejections[0];
    if (!first) return;
    const reason = first.errors[0]?.message || "Unsupported file.";
    setError(`Could not accept "${first.file.name}": ${reason} Allowed: .pdf, .docx, .txt, .md (1 file).`);
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    onDropRejected,
    multiple: false,
    disabled: parsingJd || busy,
    accept: {
      "application/pdf": [".pdf"],
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
      "text/plain": [".txt"],
      "text/markdown": [".md"],
    },
  });

  const handleGenerate = async () => {
    if (busy) return;
    if (jdText.trim().length < 10) {
      setError("Please upload a JD file or paste at least a short job description (10+ characters).");
      return;
    }
    if (jdText.length > MAX_JD_CHARS) {
      setError(`Job description exceeds ${MAX_JD_CHARS.toLocaleString()} characters. Please shorten it.`);
      return;
    }
    const reqId = ++requestIdRef.current;
    setGenerating(true);
    setError("");
    try {
      const res = await api.generateResume(jdText, customTitle.trim() || undefined);
      if (reqId !== requestIdRef.current) return;
      setLatexCode(res.latex_code);
      setSavedLatexSnapshot(res.latex_code);
      setPageCount(res.page_count);
      setActiveResumeId(res.resume_id ?? null);
      setActiveResumeTitle(res.title ?? (customTitle.trim() || null));
      updatePdfFromBase64(res.pdf_base64);
      loadHistory();
      if (res.compile_error) {
        setError(res.compile_error);
        setMobileTab("editor");
      } else {
        setJdOpen(false);
        setMobileTab("preview");
      }
    } catch (err) {
      if (reqId !== requestIdRef.current) return;
      setError(err instanceof Error ? err.message : "Failed to generate resume");
    } finally {
      if (reqId === requestIdRef.current) setGenerating(false);
    }
  };

  const handleRecompile = useCallback(
    async (overrideLatex?: string, overrideResumeId?: number | null) => {
      if (busy) return;
      const targetLatex = overrideLatex ?? latexCode;
      const targetResumeId = overrideResumeId !== undefined ? overrideResumeId : activeResumeId;
      const reqId = ++requestIdRef.current;
      setCompiling(true);
      setError("");
      try {
        const res = await api.compileResume(targetLatex, targetResumeId);
        if (reqId !== requestIdRef.current) return;
        setSavedLatexSnapshot(targetLatex);
        setPageCount(res.page_count);
        updatePdfFromBase64(res.pdf_base64);
        if (targetResumeId !== null) {
          loadHistory();
        }
      } catch (err) {
        if (reqId !== requestIdRef.current) return;
        setError(err instanceof Error ? err.message : "LaTeX compilation failed");
      } finally {
        if (reqId === requestIdRef.current) setCompiling(false);
      }
    },
    [activeResumeId, busy, latexCode, loadHistory, updatePdfFromBase64]
  );

  // Cmd/Ctrl+S or Cmd/Ctrl+Enter triggers Recompile (Overleaf muscle memory)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && (e.key.toLowerCase() === "s" || e.key === "Enter")) {
        e.preventDefault();
        handleRecompile();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleRecompile]);

  const handleNewResume = () => {
    if (isDirty && !window.confirm("Discard unsaved LaTeX changes and start a new resume?")) {
      return;
    }
    setActiveResumeId(null);
    setActiveResumeTitle(null);
    setCustomTitle("");
    setJdText("");
    setUploadedFilename(null);
    setLatexCode(DEFAULT_LATEX);
    setSavedLatexSnapshot(DEFAULT_LATEX);
    setPageCount(null);
    updatePdfFromBase64(null);
    setError("");
    setHistoryOpen(false);
    setJdOpen(true);
    setMobileTab("editor");
  };

  const handleSelectHistory = async (resumeId: number) => {
    if (busy) return;
    if (isDirty && !window.confirm("Discard unsaved LaTeX changes and load this saved resume?")) {
      return;
    }
    setError("");
    // Immediately clear stale PDF so the user never previews or downloads the wrong resume
    updatePdfFromBase64(null);
    setPageCount(null);
    const reqId = ++requestIdRef.current;
    setCompiling(true);
    try {
      const detail = await api.getResumeHistoryItem(resumeId);
      if (reqId !== requestIdRef.current) return;
      setActiveResumeId(detail.id);
      setActiveResumeTitle(detail.title);
      setCustomTitle(detail.title);
      setJdText(detail.jd_text);
      setLatexCode(detail.latex_code);
      setSavedLatexSnapshot(detail.latex_code);
      setUploadedFilename(null);
      setHistoryOpen(false);
      setJdOpen(false);
      // Compile without passing detail.id so merely previewing doesn't bump updated_at
      const compiled = await api.compileResume(detail.latex_code);
      if (reqId !== requestIdRef.current) return;
      setPageCount(compiled.page_count);
      updatePdfFromBase64(compiled.pdf_base64);
    } catch (err) {
      if (reqId !== requestIdRef.current) return;
      setError(err instanceof Error ? err.message : "Failed to load saved resume");
    } finally {
      if (reqId === requestIdRef.current) setCompiling(false);
    }
  };

  const handleDeleteHistory = async (item: ResumeSummary) => {
    if (!window.confirm(`Delete saved resume "${item.title}"? This cannot be undone.`)) {
      return;
    }
    setError("");
    try {
      await api.deleteResumeHistoryItem(item.id);
      setHistory((prev) => prev.filter((entry) => entry.id !== item.id));
      if (activeResumeId === item.id) {
        setActiveResumeId(null);
        setActiveResumeTitle(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete saved resume");
    }
  };

  const handleDownloadPdf = () => {
    if (!pdfUrl) return;
    const a = document.createElement("a");
    a.href = pdfUrl;
    a.download = `${slugifyFilename(activeResumeTitle)}.pdf`;
    a.click();
  };

  const handleDownloadTex = () => {
    const blob = new Blob([latexCode], { type: "application/x-tex" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slugifyFilename(activeResumeTitle)}.tex`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyLatex = async () => {
    try {
      await navigator.clipboard.writeText(latexCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Could not copy to clipboard. Please copy directly from the editor.");
    }
  };

  const handleEditorWillMount = (monaco: Monaco) => {
    if (!monaco.languages.getLanguages().some((lang: { id: string }) => lang.id === "latex")) {
      monaco.languages.register({ id: "latex" });
    }
    monaco.languages.setMonarchTokensProvider("latex", {
      tokenizer: {
        root: [
          [/%.*$/, "comment"],
          [/\\(documentclass|usepackage|begin|end|section|subsection|newcommand|renewcommand)\b/, "keyword"],
          [/\\(textbf|textit|emph|href|url|item|hfill|vspace|hspace)\b/, "type.identifier"],
          [/\\[a-zA-Z@]+/, "tag"],
          [/\\[^a-zA-Z]/, "string.escape"],
          [/\$[^$]*\$/, "string"],
          [/[{}]/, "delimiter.curly"],
          [/[\[\]]/, "delimiter.square"],
          [/\d+(\.\d+)?(in|pt|em|cm|mm)?/, "number"],
        ],
      },
    });
    monaco.editor.defineTheme("latex-dark", {
      base: "vs-dark",
      inherit: true,
      rules: [
        { token: "comment", foreground: "6A9955", fontStyle: "italic" },
        { token: "keyword", foreground: "C586C0", fontStyle: "bold" },
        { token: "type.identifier", foreground: "4EC9B0" },
        { token: "tag", foreground: "569CD6" },
        { token: "string", foreground: "CE9178" },
        { token: "string.escape", foreground: "D7BA7D" },
        { token: "delimiter.curly", foreground: "FFD700" },
        { token: "delimiter.square", foreground: "DA70D6" },
        { token: "number", foreground: "B5CEA8" },
      ],
      colors: {
        "editor.background": "#0f172a",
      },
    });
  };

  const showProfileLink = error.toLowerCase().includes("master profile");

  return (
    <div className="h-screen flex flex-col bg-slate-950 text-slate-100 overflow-hidden">
      <Navbar />

      {/* Overleaf-style Toolbar (scrollable on narrow screens) */}
      <div className="min-h-12 border-b border-slate-800 bg-slate-900 px-3 sm:px-4 py-1.5 flex items-center justify-between gap-2 shrink-0 overflow-x-auto">
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => {
              setJdOpen(!jdOpen);
              if (!jdOpen) setHistoryOpen(false);
            }}
            className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
            JD Input
            {jdOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>

          <button
            onClick={() => {
              const next = !historyOpen;
              setHistoryOpen(next);
              if (next) {
                setJdOpen(false);
                loadHistory();
              }
            }}
            className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <History className="h-3.5 w-3.5 text-emerald-400" />
            History{history.length > 0 ? ` (${history.length})` : ""}
            {historyOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>

          <button
            onClick={handleNewResume}
            disabled={busy}
            title="Start a new resume (clears active saved resume)"
            className="px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-medium text-slate-200 flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <FilePlus2 className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">New</span>
          </button>

          {pageCount !== null && (
            <span
              title={
                pageCount > 1
                  ? "Tip: trim a bullet or tighten margins/spacing in the editor and press Ctrl/Cmd+S to fit on 1 page."
                  : "Fits cleanly on 1 page."
              }
              className={`px-2.5 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${
                pageCount === 1
                  ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                  : "bg-amber-500/15 text-amber-400 border border-amber-500/30"
              }`}
            >
              {pageCount} {pageCount === 1 ? "Page" : "Pages"}
            </span>
          )}

          {isDirty && (
            <span className="text-[11px] text-amber-400 whitespace-nowrap" title="Press Ctrl/Cmd+S to recompile">
              • Unsaved
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => handleRecompile()}
            disabled={busy}
            title="Recompile LaTeX (Ctrl/Cmd+S)"
            className="px-3.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            {compiling ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            {compiling ? "Compiling..." : "Recompile"}
          </button>

          <button
            onClick={handleCopyLatex}
            aria-label="Copy LaTeX code"
            title="Copy LaTeX code"
            className="px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{copied ? "Copied" : "Copy"}</span>
          </button>

          <button
            onClick={handleDownloadPdf}
            disabled={!pdfUrl}
            className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            PDF
          </button>

          {pdfUrl && (
            <a
              href={pdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="Open PDF in new tab"
              aria-label="Open PDF in new tab"
              className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}

          <button
            onClick={handleDownloadTex}
            className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <FileCode2 className="h-3.5 w-3.5" />
            .tex
          </button>
        </div>
      </div>

      {/* Collapsible JD Input Drawer */}
      {jdOpen && (
        <div className="border-b border-slate-800 bg-slate-900/80 p-4 shrink-0">
          <div className="max-w-6xl mx-auto grid md:grid-cols-3 gap-4 items-stretch">
            <div
              {...getRootProps()}
              className={`border-2 border-dashed rounded-lg p-4 flex flex-col items-center justify-center text-center cursor-pointer transition ${
                isDragActive
                  ? "border-emerald-400 bg-emerald-500/10"
                  : "border-slate-700 hover:border-slate-500 bg-slate-950/60"
              }`}
            >
              <input {...getInputProps()} />
              {parsingJd ? (
                <>
                  <Loader2 className="h-6 w-6 text-emerald-400 mb-2 animate-spin" />
                  <p className="text-xs font-medium text-slate-200">Parsing {uploadedFilename}...</p>
                </>
              ) : (
                <>
                  <Upload className="h-6 w-6 text-emerald-400 mb-2" />
                  <p className="text-xs font-medium text-slate-200">
                    {isDragActive ? "Drop JD file here..." : "Drag & drop JD file (.pdf, .docx, .txt, .md)"}
                  </p>
                  {uploadedFilename ? (
                    <p className="text-[11px] text-emerald-400 mt-1 truncate max-w-full">
                      Loaded: {uploadedFilename}
                    </p>
                  ) : (
                    <p className="text-[11px] text-slate-400 mt-1">or click to browse (max 5 MB)</p>
                  )}
                </>
              )}
            </div>

            <div className="md:col-span-2 flex flex-col gap-2">
              <input
                type="text"
                maxLength={200}
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="Optional resume title (e.g. Stripe — Backend Engineer)"
                className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
              />
              <textarea
                rows={4}
                maxLength={MAX_JD_CHARS}
                value={jdText}
                onChange={(e) => setJdText(e.target.value)}
                placeholder="Or paste the Job Description text here..."
                className="w-full flex-1 px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`text-[11px] ${
                    jdText.length > MAX_JD_CHARS
                      ? "text-red-400"
                      : jdText.length > 0 && jdText.trim().length < 10
                        ? "text-amber-400"
                        : "text-slate-500"
                  }`}
                >
                  {jdText.length.toLocaleString()} / {MAX_JD_CHARS.toLocaleString()} chars
                  {jdText.length > 0 && jdText.trim().length < 10 ? " (min 10 chars)" : ""}
                </span>
                <button
                  onClick={handleGenerate}
                  disabled={busy || parsingJd}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-semibold text-white flex items-center gap-2 cursor-pointer"
                >
                  {generating ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      {generateStage}
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-3.5 w-3.5" />
                      Generate Resume
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Collapsible Resume History Drawer */}
      {historyOpen && (
        <div className="border-b border-slate-800 bg-slate-900/80 p-4 shrink-0 max-h-60 overflow-auto">
          <div className="max-w-6xl mx-auto">
            {history.length === 0 ? (
              <p className="text-xs text-slate-400">No saved resumes yet. Generate one from a JD to save it here.</p>
            ) : (
              <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-2">
                {history.map((item) => (
                  <div
                    key={item.id}
                    className={`p-3 rounded-lg border flex items-start justify-between gap-2 transition ${
                      activeResumeId === item.id
                        ? "border-emerald-500/60 bg-emerald-500/10"
                        : "border-slate-700 bg-slate-950/60 hover:border-slate-500"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectHistory(item.id)}
                      disabled={busy}
                      className="text-left flex-1 min-w-0 cursor-pointer disabled:opacity-50"
                    >
                      <p className="text-xs font-medium text-slate-100 truncate">{item.title}</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {item.page_count ? `${item.page_count}p · ` : ""}
                        {new Date(item.updated_at).toLocaleDateString()}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteHistory(item)}
                      disabled={busy}
                      title="Delete saved resume"
                      aria-label={`Delete ${item.title}`}
                      className="text-slate-500 hover:text-red-400 cursor-pointer shrink-0 disabled:opacity-40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Multi-page guidance notice */}
      {pageCount !== null && pageCount > 1 && !error && (
        <div className="bg-amber-950/60 border-b border-amber-800/70 px-4 py-1.5 text-xs text-amber-200 flex items-center justify-between gap-2 shrink-0">
          <span>
            This resume compiled to <strong>{pageCount} pages</strong>. Trim lower-priority bullets or tighten spacing
            (<code>\itemsep</code> / margins) and press <kbd className="px-1 rounded bg-amber-900/60">Ctrl/Cmd+S</kbd> to fit on 1 page.
          </span>
        </div>
      )}

      {error && (
        <div className="bg-red-950/80 border-b border-red-800 px-4 py-2 text-xs text-red-200 flex items-start justify-between gap-2 shrink-0 max-h-32 overflow-auto">
          <div className="flex items-start gap-2 min-w-0">
            <AlertTriangle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
            <div className="space-y-1 min-w-0">
              <pre className="whitespace-pre-wrap font-mono break-words">{error}</pre>
              {showProfileLink && (
                <Link to="/profile" className="inline-block text-emerald-400 hover:underline font-medium">
                  Go to Master Profile &rarr;
                </Link>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setError("")}
            aria-label="Dismiss error"
            className="text-red-300 hover:text-white cursor-pointer shrink-0 p-0.5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Mobile Tab Switcher */}
      <div className="flex md:hidden border-b border-slate-800 bg-slate-900 shrink-0">
        <button
          type="button"
          onClick={() => setMobileTab("editor")}
          className={`flex-1 py-2 text-xs font-medium cursor-pointer ${
            mobileTab === "editor"
              ? "text-emerald-400 border-b-2 border-emerald-400"
              : "text-slate-400"
          }`}
        >
          LaTeX Editor
        </button>
        <button
          type="button"
          onClick={() => setMobileTab("preview")}
          className={`flex-1 py-2 text-xs font-medium cursor-pointer ${
            mobileTab === "preview"
              ? "text-emerald-400 border-b-2 border-emerald-400"
              : "text-slate-400"
          }`}
        >
          PDF Preview{pageCount ? ` (${pageCount}p)` : ""}
        </button>
      </div>

      {/* Overleaf Split-Screen Workspace */}
      <div
        style={{ "--split-w": `${splitPercent}%` } as React.CSSProperties}
        className={`flex-1 flex min-h-0 ${isDragging ? "select-none cursor-col-resize" : ""}`}
      >
        {/* Left Pane: Monaco LaTeX Editor */}
        <div
          className={`h-full border-r border-slate-800 w-full md:w-[var(--split-w)] ${
            mobileTab === "editor" ? "block" : "hidden md:block"
          }`}
        >
          <Editor
            height="100%"
            defaultLanguage="latex"
            theme="latex-dark"
            beforeMount={handleEditorWillMount}
            value={latexCode}
            onChange={(val) => setLatexCode(val ?? "")}
            options={{
              minimap: { enabled: false },
              fontSize: 13,
              wordWrap: "on",
              lineNumbers: "on",
              scrollBeyondLastLine: false,
            }}
          />
        </div>

        {/* Resizable Divider (desktop only) */}
        <div
          onMouseDown={(e) => {
            e.preventDefault();
            const startX = e.clientX;
            const startPct = splitPercent;
            setIsDragging(true);
            const onMove = (ev: MouseEvent) => {
              const delta = ((ev.clientX - startX) / window.innerWidth) * 100;
              setSplitPercent(Math.min(75, Math.max(25, startPct + delta)));
            };
            const onUp = () => {
              setIsDragging(false);
              window.removeEventListener("mousemove", onMove);
              window.removeEventListener("mouseup", onUp);
            };
            window.addEventListener("mousemove", onMove);
            window.addEventListener("mouseup", onUp);
          }}
          className="hidden md:block w-1.5 bg-slate-800 hover:bg-emerald-500 cursor-col-resize transition shrink-0"
          title="Drag to resize"
        />

        {/* Right Pane: Live PDF Preview */}
        <div
          className={`h-full bg-slate-900 items-center justify-center w-full md:w-[calc(100%-var(--split-w))] ${
            mobileTab === "preview" ? "flex" : "hidden md:flex"
          }`}
        >
          {pdfUrl ? (
            <iframe
              src={pdfUrl}
              title="Resume PDF Preview"
              className={`w-full h-full border-0 bg-white ${isDragging ? "pointer-events-none" : ""}`}
            />
          ) : compiling ? (
            <div className="text-center text-slate-400 px-6">
              <Loader2 className="h-8 w-8 mx-auto mb-3 text-emerald-400 animate-spin" />
              <p className="text-sm font-medium text-slate-300">Compiling PDF preview...</p>
            </div>
          ) : (
            <div className="text-center text-slate-400 px-6">
              <FileCode2 className="h-10 w-10 mx-auto mb-3 text-slate-600" />
              <p className="text-sm font-medium text-slate-300">No PDF compiled yet</p>
              <p className="text-xs mt-1">Generate a resume from a JD or click Recompile to preview.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
