import io
import logging
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
from pathlib import Path

from pypdf import PdfReader

from app.config import settings

logger = logging.getLogger(__name__)

LATEX_COMPILE_TIMEOUT_SECONDS = 60
_compile_semaphore = threading.Semaphore(max(1, settings.MAX_CONCURRENT_COMPILES))
_VALID_LATEX_ENGINES = {"auto", "tectonic", "pdflatex"}
_RERUN_MARKERS = ("Rerun to get", "Label(s) may have changed", "Rerun LaTeX")

# Patterns that allow shell execution, file I/O outside the build directory,
# or dynamic macro manipulation in untrusted LaTeX source.
_FORBIDDEN_LATEX_PATTERNS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"(?<!\\)(?:\\\\)*\\write18\b", re.IGNORECASE), r"\write18 is not allowed."),
    (re.compile(r"(?<!\\)(?:\\\\)*\\usepackage(?:\[[^\]]*\])?\{[^}]*\bshellesc\b[^}]*\}", re.IGNORECASE), "The shellesc package is not allowed."),
    (re.compile(r"(?<!\\)(?:\\\\)*\\(?:openin|openout|newwrite|newread|closein|closeout|read|readline)\b", re.IGNORECASE), "Direct LaTeX file I/O commands are not allowed."),
    (re.compile(r"(?<!\\)(?:\\\\)*\\(?:directlua|latelua|luaexec|luadirect)\b", re.IGNORECASE), "Lua execution commands are not allowed."),
    (re.compile(r"(?<!\\)(?:\\\\)*\\catcode\b", re.IGNORECASE), r"\catcode overrides are not allowed."),
    (re.compile(r"(?<!\\)(?:\\\\)*\\(?:verbatiminput|lstinputlisting|inputminted)\b", re.IGNORECASE), "External file listing commands are not allowed."),
    (re.compile(r"(?<!\\)(?:\\\\)*\\(?:input|include|includegraphics)\s*(?:\[[^\]]*\])?\s*\{[^}]*(?:\.\.[/\\]|[/\\]~|[A-Za-z]:[/\\])", re.IGNORECASE), "External or traversal file paths are not allowed."),
    (re.compile(r"(?<!\\)(?:\\\\)*\\(?:input|include|includegraphics)\s*(?:\[[^\]]*\])?\s*\{\s*(?:/|~[/\\])", re.IGNORECASE), "Absolute or home-relative file paths are not allowed."),
    (re.compile(r"(?<!\\)(?:\\\\)*\\(?:input|include)\b", re.IGNORECASE), r"\input and \include are not allowed for security reasons."),
    (re.compile(r"(?<!\\)(?:\\\\)*\\(?:csname|endcsname)\b", re.IGNORECASE), r"\csname dynamic macro execution is not allowed."),
    (re.compile(r"(?<!\\)(?:\\\\)*\\(?:filecontents|begin\s*\{\s*filecontents\*?\s*\})", re.IGNORECASE), "Writing files with filecontents is not allowed."),
    (re.compile(r"(?<!\\)(?:\\\\)*\\(?:import|subimport|includefrom|subfile)\b", re.IGNORECASE), "External file import commands are not allowed."),
    (re.compile(r"(?<!\\)(?:\\\\)*\\pdf(?:obj|primitive|escape)\b", re.IGNORECASE), "Low-level PDF primitive commands are not allowed."),
]

_ALLOWED_ENV_KEYS = (
    "PATH",
    "HOME",
    "USERPROFILE",
    "TMP",
    "TEMP",
    "TMPDIR",
    "SYSTEMROOT",
    "WINDIR",
    "LOCALAPPDATA",
    "APPDATA",
    "TEXMFCNF",
    "TEXMFVAR",
    "TEXMFCONFIG",
    "TEXMFLOCAL",
    "TEXMFDIST",
    "TEXMFHOME",
    "TEXINPUTS",
    "XDG_CACHE_HOME",
)


class LatexCompileError(Exception):
    """Raised when LaTeX compilation fails or no LaTeX engine is available."""

    def __init__(self, message: str, log: str = "", engine: str = "LaTeX"):
        super().__init__(message)
        self.message = message
        self.log = log
        self.engine = engine


def _validate_latex_safety(latex_code: str) -> None:
    """Reject LaTeX source containing dangerous shell/file I/O primitives."""
    # Strip unescaped % comments while preserving escaped \% and handling \\% (line break + comment)
    uncommented = re.sub(r"(?<!\\)((?:\\\\)*)%.*$", r"\1", latex_code, flags=re.MULTILINE)
    for pattern, reason in _FORBIDDEN_LATEX_PATTERNS:
        if pattern.search(uncommented):
            logger.warning("Blocked unsafe LaTeX input: %s", reason)
            raise LatexCompileError(f"LaTeX rejected by security check: {reason}", log=reason)


def _build_safe_env() -> dict[str, str]:
    """Construct a minimal environment for LaTeX subprocesses without application secrets."""
    safe_env = {key: os.environ[key] for key in _ALLOWED_ENV_KEYS if key in os.environ}
    # Paranoid TeX mode: disallow reading/writing outside the temporary build directory
    safe_env["openin_any"] = "p"
    safe_env["openout_any"] = "p"
    return safe_env


_engine_cache: dict[str, tuple[str, str]] = {}


def _detect_latex_engine_uncached(preferred: str) -> tuple[str, str] | None:
    if preferred in {"tectonic", "pdflatex"}:
        found = shutil.which(preferred)
        return (preferred, found) if found else None

    for engine in ("tectonic", "pdflatex"):
        found = shutil.which(engine)
        if found:
            return (engine, found)

    # Check standard Windows MiKTeX install locations if PATH hasn't refreshed
    for candidate in (
        Path.home() / "AppData/Local/Programs/MiKTeX/miktex/bin/x64/pdflatex.exe",
        Path("C:/Program Files/MiKTeX/miktex/bin/x64/pdflatex.exe"),
    ):
        if candidate.exists():
            return ("pdflatex", str(candidate))
    return None


def detect_latex_engine() -> tuple[str, str] | None:
    """Detect available LaTeX engine (tectonic or pdflatex) and return (engine_name, executable_path)."""
    preferred = settings.LATEX_ENGINE.lower().strip()
    if preferred not in _VALID_LATEX_ENGINES:
        raise LatexCompileError(
            f"Invalid LATEX_ENGINE '{settings.LATEX_ENGINE}'. Allowed values: auto, tectonic, pdflatex.",
            log=f"Unsupported LATEX_ENGINE: {settings.LATEX_ENGINE}",
        )
    if preferred in _engine_cache:
        return _engine_cache[preferred]
    detected = _detect_latex_engine_uncached(preferred)
    if detected is not None:
        _engine_cache[preferred] = detected
    return detected


def _run_latex_command(cmd: list[str], cwd: Path, env: dict[str, str], engine: str) -> subprocess.CompletedProcess[str]:
    try:
        return subprocess.run(
            cmd,
            stdin=subprocess.DEVNULL,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=LATEX_COMPILE_TIMEOUT_SECONDS,
            cwd=str(cwd),
            env=env,
        )
    except subprocess.TimeoutExpired as exc:
        logger.warning("%s compilation timed out after %ds", engine, LATEX_COMPILE_TIMEOUT_SECONDS)
        raise LatexCompileError(
            f"LaTeX compilation timed out after {LATEX_COMPILE_TIMEOUT_SECONDS} seconds.",
            log=str(exc),
            engine=engine,
        ) from exc


def compile_latex_to_pdf(latex_code: str) -> tuple[bytes, int]:
    """Compile LaTeX source into PDF bytes and return (pdf_bytes, page_count)."""
    _validate_latex_safety(latex_code)

    detected = detect_latex_engine()
    if not detected:
        raise LatexCompileError(
            "No LaTeX compiler found on PATH. Please install 'tectonic' or 'pdflatex' (TeX Live / MiKTeX).",
            log="tectonic / pdflatex not found in system PATH.",
        )

    engine, exe_path = detected
    safe_env = _build_safe_env()

    if not _compile_semaphore.acquire(timeout=15):
        raise LatexCompileError(
            "Compilation server is busy. Please try again in a moment.",
            log="Too many concurrent LaTeX compilation requests.",
            engine=engine,
        )
    try:
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp_path = Path(tmpdir)
            tex_file = tmp_path / "resume.tex"
            pdf_file = tmp_path / "resume.pdf"
            tex_file.write_text(latex_code, encoding="utf-8")

            if engine == "tectonic":
                cmd = [exe_path, "--outdir", ".", "resume.tex"]
            else:
                cmd = [
                    exe_path,
                    "-no-shell-escape",
                    "-interaction=nonstopmode",
                    "-halt-on-error",
                ]
                if sys.platform == "win32" or "miktex" in exe_path.lower():
                    cmd.append("--enable-installer")
                cmd.extend([
                    "-output-directory=.",
                    "resume.tex",
                ])

            result = _run_latex_command(cmd, tmp_path, safe_env, engine)
            if engine == "pdflatex" and result.returncode == 0 and pdf_file.exists():
                combined_output = (result.stdout or "") + "\n" + (result.stderr or "")
                log_file = tmp_path / "resume.log"
                if log_file.exists():
                    combined_output += "\n" + log_file.read_text(encoding="utf-8", errors="replace")
                if any(marker in combined_output for marker in _RERUN_MARKERS):
                    logger.info("Running second pdflatex pass to resolve references/layout")
                    result = _run_latex_command(cmd, tmp_path, safe_env, engine)

            if result.returncode != 0 or not pdf_file.exists():
                combined_log = (result.stdout or "") + "\n" + (result.stderr or "")
                log_tail = "\n".join(combined_log.strip().splitlines()[-30:])
                logger.warning("%s compilation failed (rc=%s)", engine, result.returncode)
                raise LatexCompileError(
                    "LaTeX compilation failed due to syntax or package errors.",
                    log=log_tail,
                    engine=engine,
                )

            pdf_bytes = pdf_file.read_bytes()
            reader = PdfReader(io.BytesIO(pdf_bytes))
            return pdf_bytes, len(reader.pages)
    finally:
        _compile_semaphore.release()
