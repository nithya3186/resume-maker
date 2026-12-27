import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle2, FileCode2, ShieldCheck, Sparkles } from "lucide-react";
import { Navbar } from "../components/Navbar";
import { useAuth } from "../context/AuthContext";

export function LandingPage() {
  const { user } = useAuth();

  return (
    <div className="min-h-screen flex flex-col bg-slate-950 text-slate-100">
      <Navbar />
      <main className="flex-1 flex flex-col items-center justify-center px-6 py-16 text-center max-w-4xl mx-auto">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-medium mb-6">
          <ShieldCheck className="h-3.5 w-3.5" />
          Zero-Hallucination AI Resume Agent
        </div>

        <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-white mb-6">
          Master Profile &rarr; Drop JD &rarr;{" "}
          <span className="text-emerald-400">Tailored Single-Page LaTeX Resume</span>
        </h1>

        <p className="text-lg text-slate-400 max-w-2xl mb-10">
          Store your verified experience, projects, and skills once. Drop any job description and get an
          Overleaf-style split-screen LaTeX editor with live PDF preview—strictly grounded in your real profile.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-4 mb-16">
          {user ? (
            <>
              <Link
                to="/builder"
                className="px-6 py-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center gap-2 transition"
              >
                Open Builder
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/profile"
                className="px-6 py-3 rounded-lg border border-slate-700 hover:border-slate-500 text-slate-200 font-semibold transition"
              >
                Edit Master Profile
              </Link>
            </>
          ) : (
            <>
              <Link
                to="/register"
                className="px-6 py-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center gap-2 transition"
              >
                Get Started
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/login"
                className="px-6 py-3 rounded-lg border border-slate-700 hover:border-slate-500 text-slate-200 font-semibold transition"
              >
                Login
              </Link>
            </>
          )}
        </div>

        <div className="grid sm:grid-cols-3 gap-6 text-left w-full">
          <div className="p-5 rounded-xl bg-slate-900/70 border border-slate-800">
            <Sparkles className="h-6 w-6 text-emerald-400 mb-3" />
            <h3 className="font-semibold text-white mb-1">Strictly Grounded</h3>
            <p className="text-sm text-slate-400">
              Never invents skills or metrics. Only prioritizes and rephrases your saved Master Profile.
            </p>
          </div>
          <div className="p-5 rounded-xl bg-slate-900/70 border border-slate-800">
            <FileCode2 className="h-6 w-6 text-emerald-400 mb-3" />
            <h3 className="font-semibold text-white mb-1">Overleaf-Style Editor</h3>
            <p className="text-sm text-slate-400">
              Edit raw LaTeX in Monaco Editor on the left, recompile, and see live PDF updates on the right.
            </p>
          </div>
          <div className="p-5 rounded-xl bg-slate-900/70 border border-slate-800">
            <CheckCircle2 className="h-6 w-6 text-emerald-400 mb-3" />
            <h3 className="font-semibold text-white mb-1">Single-Page PDF</h3>
            <p className="text-sm text-slate-400">
              Automatically fits your tailored resume onto one clean, ATS-friendly page ready to download.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
