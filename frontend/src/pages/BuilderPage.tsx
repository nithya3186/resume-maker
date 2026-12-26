import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Editor, { Monaco } from "@monaco-editor/react";
import { useDropzone } from "react-dropzone";
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Download,
  FileCode2,
  FileText,
  FolderTree,
  Loader2,
  LogOut,
  Play,
  Sparkles,
  Upload,
  User as UserIcon,
} from "lucide-react";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";

const DEFAULT_LATEX = `\\documentclass[10pt,letterpaper]{article}
\\usepackage[margin=0.5in]{geometry}
\\begin{document}
\\begin{center}
  {\\LARGE \\textbf{YOUR NAME}} \\\\
  \\vspace{4pt}
  Open \\textbf{JD Input} above, upload or paste a Job Description, and click \\textbf{Generate Resume}.
\\end{center}
\\end{document}`;

export function BuilderPage() {
  const { logout } = useAuth();
  const navigate = useNavigate();

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [jdOpen, setJdOpen] = useState(true);
  const [jdText, setJdText] = useState("");
  const [latexCode, setLatexCode] = useState(DEFAULT_LATEX);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pageCount, setPageCount] = useState<number | null>(null);
  const [generating, setGenerating] = useState(false);
  const [compiling, setCompiling] = useState(false);
  const [error, setError] = useState("");
  const [splitPercent, setSplitPercent] = useState(50);

  // Extract \section{...} titles for the Overleaf-style File Outline
  const outlineSections = useMemo(() => {
    const matches = [...latexCode.matchAll(/\\section\*?\{([^}]+)\}/g)];
    return matches.map((m) => m[1]);
  }, [latexCode]);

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
      "application/msword": [".doc"],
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
      updatePdfFromBase64(res.pdf_base64);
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

  const handleRecompile = useCallback(async () => {
    setCompiling(true);
    setError("");
    try {
      const res = await api.compileResume(latexCode);
      setPageCount(res.page_count);
      updatePdfFromBase64(res.pdf_base64);
    } catch (err) {
      setError(err instanceof Error ? err.message : "LaTeX compilation failed");
    } finally {
      setCompiling(false);
    }
  }, [latexCode, updatePdfFromBase64]);

  // Ctrl+S / Cmd+S to Recompile just like Overleaf
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        handleRecompile();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleRecompile]);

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
    a.download = "resume.tex";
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
          [/\\(textbf|textit|emph|href|url|item|hfill|vspace|hspace|pagestyle|linespread)\b/, "type.identifier"],
          [/\\[a-zA-Z@]+/, "tag"],
          [/\\[^a-zA-Z]/, "string.escape"],
          [/\$[^$]*\$/, "string"],
          [/[{}]/, "delimiter.curly"],
          [/[\[\]]/, "delimiter.square"],
          [/\d+(\.\d+)?(in|pt|em|cm|mm)?/, "number"],
        ],
      },
    });
    monaco.editor.defineTheme("overleaf-light", {
      base: "vs",
      inherit: true,
      rules: [
        { token: "comment", foreground: "2E7D32", fontStyle: "italic" },
        { token: "keyword", foreground: "1D4ED8", fontStyle: "bold" },
        { token: "type.identifier", foreground: "0F766E" },
        { token: "tag", foreground: "2563EB" },
        { token: "string", foreground: "B45309" },
        { token: "string.escape", foreground: "9333EA" },
        { token: "delimiter.curly", foreground: "475569" },
        { token: "delimiter.square", foreground: "7C3AED" },
        { token: "number", foreground: "059669" },
      ],
      colors: {
        "editor.background": "#FFFFFF",
        "editorLineNumber.foreground": "#94A3B8",
        "editorLineNumber.activeForeground": "#1E293B",
      },
    });
  };

  return (
    <div className="h-screen flex flex-col bg-[#1b2330] text-slate-100 overflow-hidden select-none">
      {/* Overleaf Top Menu Bar */}
      <header className="h-11 bg-[#1b2330] border-b border-[#2c3647] px-3 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-4">
          <Link to="/builder" className="flex items-center gap-2 font-semibold text-white text-sm">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded bg-[#138a07] text-white">
              <FileText className="h-3.5 w-3.5" />
            </span>
            <span>ResumeTex</span>
          </Link>

          <div className="flex items-center gap-1 text-xs text-slate-300">
            <button
              onClick={() => setJdOpen(!jdOpen)}
              className={`px-2.5 py-1 rounded flex items-center gap-1.5 cursor-pointer transition ${
                jdOpen ? "bg-[#2c3647] text-white" : "hover:bg-[#2c3647]"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5 text-[#38b82c]" />
              JD Input
              {jdOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            </button>
            <button
              onClick={handleDownloadTex}
              className="px-2.5 py-1 rounded hover:bg-[#2c3647] flex items-center gap-1.5 cursor-pointer"
            >
              <FileCode2 className="h-3.5 w-3.5" />
              Download .tex
            </button>
          </div>
        </div>

        <div className="text-xs font-medium text-slate-300 hidden sm:block">
          Tailored Resume &mdash; <span className="text-slate-400">Single-Page LaTeX</span>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <Link
            to="/profile"
            className="px-2.5 py-1 rounded hover:bg-[#2c3647] text-slate-300 hover:text-white flex items-center gap-1.5"
          >
            <UserIcon className="h-3.5 w-3.5" />
            Master Profile
          </Link>
          <button
            onClick={() => {
              logout();
              navigate("/");
            }}
            className="px-2.5 py-1 rounded hover:bg-[#2c3647] text-slate-300 hover:text-white flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Logout
          </button>
        </div>
      </header>

      {/* Collapsible JD Input Drawer */}
      {jdOpen && (
        <div className="border-b border-[#2c3647] bg-[#1e2636] p-3 shrink-0">
          <div className="max-w-6xl mx-auto grid md:grid-cols-3 gap-3 items-stretch">
            <div
              {...getRootProps()}
              className={`border-2 border-dashed rounded-lg p-3 flex flex-col items-center justify-center text-center cursor-pointer transition ${
                isDragActive
                  ? "border-[#38b82c] bg-[#138a07]/15"
                  : "border-slate-600 hover:border-slate-400 bg-[#141a24]"
              }`}
            >
              <input {...getInputProps()} />
              <Upload className="h-5 w-5 text-[#38b82c] mb-1.5" />
              <p className="text-xs font-medium text-slate-200">
                {isDragActive ? "Drop JD file here..." : "Drag & drop JD (.pdf, .docx, .txt, .md)"}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">or click to browse</p>
            </div>

            <div className="md:col-span-2 flex flex-col gap-2">
              <textarea
                rows={3}
                value={jdText}
                onChange={(e) => setJdText(e.target.value)}
                placeholder="Or paste the Job Description text here..."
                className="w-full flex-1 px-3 py-2 rounded-md bg-[#141a24] border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-[#38b82c] select-text"
              />
              <div className="flex justify-end">
                <button
                  onClick={handleGenerate}
                  disabled={generating}
                  className="px-4 py-1.5 rounded bg-[#138a07] hover:bg-[#17a309] disabled:opacity-50 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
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

      {/* Main Overleaf Workspace */}
      <div className="flex-1 flex min-h-0">
        {/* Far-Left Narrow Icon Rail */}
        <aside className="w-11 bg-[#131922] border-r border-[#2c3647] flex flex-col items-center py-2 gap-2 shrink-0">
          <button
            onClick={() => setSidebarOpen(!sidebarOpen)}
            title="Toggle File Tree"
            className={`p-2 rounded cursor-pointer transition ${
              sidebarOpen ? "bg-[#138a07] text-white" : "text-slate-400 hover:text-white hover:bg-[#2c3647]"
            }`}
          >
            <FolderTree className="h-4 w-4" />
          </button>
        </aside>

        {/* Left Sidebar: File Tree + File Outline */}
        {sidebarOpen && (
          <aside className="w-52 bg-[#1a222d] border-r border-[#2c3647] flex flex-col shrink-0">
            <div className="px-3 py-2 text-xs font-semibold text-slate-300 border-b border-[#2c3647]">
              File tree
            </div>
            <div className="p-1.5">
              <div className="px-2.5 py-1.5 rounded bg-[#138a07] text-white text-xs font-medium flex items-center gap-2">
                <FileText className="h-3.5 w-3.5 shrink-0" />
                resume.tex
              </div>
            </div>

            <div className="mt-4 px-3 py-2 text-xs font-semibold text-slate-300 border-y border-[#2c3647]">
              File outline
            </div>
            <div className="p-2 flex-1 overflow-auto text-xs space-y-1">
              {outlineSections.length > 0 ? (
                outlineSections.map((sec, i) => (
                  <div key={i} className="px-2 py-1 rounded text-slate-300 hover:bg-[#2c3647] truncate">
                    {sec}
                  </div>
                ))
              ) : (
                <p className="text-slate-500 text-[11px] px-1">
                  Sections will appear here once generated.
                </p>
              )}
            </div>
          </aside>
        )}

        {/* Center + Right Split-Screen */}
        <div className="flex-1 flex min-w-0">
          {/* Center Pane: Light Overleaf LaTeX Editor */}
          <div style={{ width: `${splitPercent}%` }} className="h-full flex flex-col bg-white min-w-0">
            {/* Editor Tab Bar */}
            <div className="h-9 bg-[#252e3d] border-b border-[#2c3647] px-3 flex items-center justify-between shrink-0">
              <div className="px-3 py-1 bg-[#1a222d] text-white text-xs font-medium rounded-t border-t-2 border-[#38b82c] flex items-center gap-1.5">
                <FileCode2 className="h-3.5 w-3.5 text-[#38b82c]" />
                resume.tex
              </div>
              <span className="text-[11px] text-slate-400">Press Ctrl+S to Recompile</span>
            </div>

            <div className="flex-1 min-h-0">
              <Editor
                height="100%"
                defaultLanguage="latex"
                theme="overleaf-light"
                beforeMount={handleEditorWillMount}
                value={latexCode}
                onChange={(val) => setLatexCode(val ?? "")}
                options={{
                  minimap: { enabled: false },
                  fontSize: 13,
                  wordWrap: "on",
                  lineNumbers: "on",
                  scrollBeyondLastLine: false,
                  automaticLayout: true,
                }}
              />
            </div>
          </div>

          {/* Resizable Divider */}
          <div
            onMouseDown={(e) => {
              const startX = e.clientX;
              const startPct = splitPercent;
              const containerWidth = e.currentTarget.parentElement?.clientWidth || window.innerWidth;
              const onMove = (ev: MouseEvent) => {
                const delta = ((ev.clientX - startX) / containerWidth) * 100;
                setSplitPercent(Math.min(75, Math.max(25, startPct + delta)));
              };
              const onUp = () => {
                window.removeEventListener("mousemove", onMove);
                window.removeEventListener("mouseup", onUp);
              };
              window.addEventListener("mousemove", onMove);
              window.addEventListener("mouseup", onUp);
            }}
            className="w-1.5 bg-[#2c3647] hover:bg-[#38b82c] cursor-col-resize transition shrink-0"
            title="Drag to resize"
          />

          {/* Right Pane: Overleaf PDF Preview */}
          <div style={{ width: `${100 - splitPercent}%` }} className="h-full flex flex-col bg-[#525659] min-w-0">
            {/* PDF Toolbar */}
            <div className="h-9 bg-[#252e3d] border-b border-[#2c3647] px-3 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <button
                  onClick={handleRecompile}
                  disabled={compiling}
                  className="px-3 py-1 rounded bg-[#138a07] hover:bg-[#17a309] disabled:opacity-50 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
                >
                  {compiling ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                  {compiling ? "Compiling..." : "Recompile"}
                </button>

                <button
                  onClick={handleDownloadPdf}
                  disabled={!pdfUrl}
                  title="Download PDF"
                  className="p-1.5 rounded bg-[#2c3647] hover:bg-slate-600 disabled:opacity-40 text-slate-200 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                </button>
              </div>

              {pageCount !== null && (
                <div className="text-xs text-slate-300 bg-[#1a222d] px-2.5 py-0.5 rounded border border-[#2c3647]">
                  {pageCount} / 1
                </div>
              )}
            </div>

            {error && (
              <div className="bg-red-950/95 border-b border-red-800 px-3 py-2 text-xs text-red-200 flex items-start gap-2 shrink-0 max-h-28 overflow-auto select-text">
                <AlertTriangle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
                <pre className="whitespace-pre-wrap font-mono">{error}</pre>
              </div>
            )}

            <div className="flex-1 min-h-0 flex items-center justify-center">
              {pdfUrl ? (
                <iframe src={pdfUrl} title="Resume PDF Preview" className="w-full h-full border-0 bg-white" />
              ) : (
                <div className="text-center text-slate-200 px-6">
                  <FileCode2 className="h-10 w-10 mx-auto mb-3 text-slate-300" />
                  <p className="text-sm font-medium">No PDF compiled yet</p>
                  <p className="text-xs text-slate-300 mt-1">
                    Generate a resume from JD Input or click Recompile.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
