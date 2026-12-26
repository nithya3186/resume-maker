import { useCallback, useEffect, useState } from "react";
import Editor, { Monaco } from "@monaco-editor/react";
import { useDropzone } from "react-dropzone";
import {
  ChevronDown,
  ChevronUp,
  Download,
  FileCode2,
  History,
  Loader2,
  Play,
  Sparkles,
  Trash2,
  Upload,
  AlertTriangle,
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

export function BuilderPage() {
  const [jdOpen, setJdOpen] = useState(true);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [history, setHistory] = useState<ResumeSummary[]>([]);
  const [activeResumeId, setActiveResumeId] = useState<number | null>(null);
  const [jdText, setJdText] = useState("");
  const [latexCode, setLatexCode] = useState(DEFAULT_LATEX);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pageCount, setPageCount] = useState<number | null>(null);
  const [generating, setGenerating] = useState(false);
  const [compiling, setCompiling] = useState(false);
  const [error, setError] = useState("");
  const [splitPercent, setSplitPercent] = useState(50);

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
    try {
      const res = await api.parseJdFile(file);
      setJdText(res.jd_text);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to parse JD file");
    }
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    multiple: false,
    accept: {
      "application/pdf": [".pdf"],
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
      "text/plain": [".txt"],
      "text/markdown": [".md"],
    },
  });

  const handleGenerate = async () => {
    if (jdText.trim().length < 10) {
      setError("Please upload a JD file or paste at least a short job description.");
      return;
    }
    setGenerating(true);
    setError("");
    try {
      const res = await api.generateResume(jdText);
      setLatexCode(res.latex_code);
      setPageCount(res.page_count);
      setActiveResumeId(res.resume_id ?? null);
      updatePdfFromBase64(res.pdf_base64);
      loadHistory();
      if (res.compile_error) {
        setError(res.compile_error);
      } else {
        setJdOpen(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate resume");
    } finally {
      setGenerating(false);
    }
  };

  const handleRecompile = async () => {
    setCompiling(true);
    setError("");
    try {
      const res = await api.compileResume(latexCode, activeResumeId);
      setPageCount(res.page_count);
      updatePdfFromBase64(res.pdf_base64);
      if (activeResumeId !== null) {
        loadHistory();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "LaTeX compilation failed");
    } finally {
      setCompiling(false);
    }
  };

  const handleSelectHistory = async (resumeId: number) => {
    setError("");
    try {
      const detail = await api.getResumeHistoryItem(resumeId);
      setActiveResumeId(detail.id);
      setJdText(detail.jd_text);
      setLatexCode(detail.latex_code);
      setPageCount(detail.page_count);
      setHistoryOpen(false);
      setJdOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load saved resume");
    }
  };

  const handleDeleteHistory = async (resumeId: number) => {
    setError("");
    try {
      await api.deleteResumeHistoryItem(resumeId);
      setHistory((prev) => prev.filter((item) => item.id !== resumeId));
      if (activeResumeId === resumeId) {
        setActiveResumeId(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete saved resume");
    }
  };

  const handleDownloadPdf = () => {
    if (!pdfUrl) return;
    const a = document.createElement("a");
    a.href = pdfUrl;
    a.download = "tailored_resume.pdf";
    a.click();
  };

  const handleDownloadTex = () => {
    const blob = new Blob([latexCode], { type: "application/x-tex" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "tailored_resume.tex";
    a.click();
    URL.revokeObjectURL(url);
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

  return (
    <div className="h-screen flex flex-col bg-slate-950 text-slate-100 overflow-hidden">
      <Navbar />

      {/* Overleaf-style Toolbar */}
      <div className="h-12 border-b border-slate-800 bg-slate-900 px-4 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3">
          <button
            onClick={() => {
              setJdOpen(!jdOpen);
              if (!jdOpen) setHistoryOpen(false);
            }}
            className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer"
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
            className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            <History className="h-3.5 w-3.5 text-emerald-400" />
            History{history.length > 0 ? ` (${history.length})` : ""}
            {historyOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>

          {pageCount !== null && (
            <span
              className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${
                pageCount === 1
                  ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                  : "bg-amber-500/15 text-amber-400 border border-amber-500/30"
              }`}
            >
              {pageCount} {pageCount === 1 ? "Page" : "Pages"}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleRecompile}
            disabled={compiling}
            className="px-3.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
          >
            {compiling ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            {compiling ? "Compiling..." : "Recompile"}
          </button>

          <button
            onClick={handleDownloadPdf}
            disabled={!pdfUrl}
            className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Download PDF
          </button>

          <button
            onClick={handleDownloadTex}
            className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            <FileCode2 className="h-3.5 w-3.5" />
            Download .tex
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
              <Upload className="h-6 w-6 text-emerald-400 mb-2" />
              <p className="text-xs font-medium text-slate-200">
                {isDragActive ? "Drop JD file here..." : "Drag & drop JD file (.pdf, .docx, .txt, .md)"}
              </p>
              <p className="text-[11px] text-slate-400 mt-1">or click to browse</p>
            </div>

            <div className="md:col-span-2 flex flex-col gap-2">
              <textarea
                rows={4}
                value={jdText}
                onChange={(e) => setJdText(e.target.value)}
                placeholder="Or paste the Job Description text here..."
                className="w-full flex-1 px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
              />
              <div className="flex justify-end">
                <button
                  onClick={handleGenerate}
                  disabled={generating}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-semibold text-white flex items-center gap-2 cursor-pointer"
                >
                  {generating ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Generating & Compiling...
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
                      className="text-left flex-1 min-w-0 cursor-pointer"
                    >
                      <p className="text-xs font-medium text-slate-100 truncate">{item.title}</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {item.page_count ? `${item.page_count}p · ` : ""}
                        {new Date(item.updated_at).toLocaleDateString()}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteHistory(item.id)}
                      title="Delete saved resume"
                      className="text-slate-500 hover:text-red-400 cursor-pointer shrink-0"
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

      {error && (
        <div className="bg-red-950/80 border-b border-red-800 px-4 py-2 text-xs text-red-200 flex items-start gap-2 shrink-0 max-h-28 overflow-auto">
          <AlertTriangle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
          <pre className="whitespace-pre-wrap font-mono">{error}</pre>
        </div>
      )}

      {/* Overleaf Split-Screen Workspace */}
      <div className="flex-1 flex min-h-0">
        {/* Left Pane: Monaco LaTeX Editor */}
        <div style={{ width: `${splitPercent}%` }} className="h-full border-r border-slate-800">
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

        {/* Resizable Divider */}
        <div
          onMouseDown={(e) => {
            const startX = e.clientX;
            const startPct = splitPercent;
            const onMove = (ev: MouseEvent) => {
              const delta = ((ev.clientX - startX) / window.innerWidth) * 100;
              setSplitPercent(Math.min(75, Math.max(25, startPct + delta)));
            };
            const onUp = () => {
              window.removeEventListener("mousemove", onMove);
              window.removeEventListener("mouseup", onUp);
            };
            window.addEventListener("mousemove", onMove);
            window.addEventListener("mouseup", onUp);
          }}
          className="w-1.5 bg-slate-800 hover:bg-emerald-500 cursor-col-resize transition shrink-0"
          title="Drag to resize"
        />

        {/* Right Pane: Live PDF Preview */}
        <div style={{ width: `${100 - splitPercent}%` }} className="h-full bg-slate-900 flex items-center justify-center">
          {pdfUrl ? (
            <iframe src={pdfUrl} title="Resume PDF Preview" className="w-full h-full border-0 bg-white" />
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
