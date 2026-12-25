import io
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from pypdf import PdfReader

from app.config import settings


class LatexCompileError(Exception):
    """Raised when LaTeX compilation fails or no LaTeX engine is available."""

    def __init__(self, message: str, log: str = ""):
        super().__init__(message)
        self.message = message
        self.log = log


def detect_latex_engine() -> tuple[str, str] | None:
    """Detect available LaTeX engine (tectonic or pdflatex) and return (engine_name, executable_path)."""
    preferred = settings.LATEX_ENGINE.lower().strip()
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


def compile_latex_to_pdf(latex_code: str) -> tuple[bytes, int]:
    """Compile LaTeX source into PDF bytes and return (pdf_bytes, page_count)."""
    detected = detect_latex_engine()
    if not detected:
        raise LatexCompileError(
            "No LaTeX compiler found on PATH. Please install 'tectonic' or 'pdflatex' (TeX Live / MiKTeX).",
            log="tectonic / pdflatex not found in system PATH.",
        )

    engine, exe_path = detected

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
                "-interaction=nonstopmode",
                "-halt-on-error",
            ]
            if sys.platform == "win32" or "miktex" in exe_path.lower():
                cmd.append("--enable-installer")
            cmd.extend([
                "-output-directory=.",
                "resume.tex",
            ])

        try:
            result = subprocess.run(
                cmd,
                stdin=subprocess.DEVNULL,
                capture_output=True,
                text=True,
                timeout=120,
                cwd=str(tmp_path),
            )
        except subprocess.TimeoutExpired as exc:
            raise LatexCompileError("LaTeX compilation timed out after 120 seconds.", log=str(exc)) from exc

        if result.returncode != 0 or not pdf_file.exists():
            combined_log = (result.stdout or "") + "\n" + (result.stderr or "")
            log_tail = "\n".join(combined_log.strip().splitlines()[-30:])
            raise LatexCompileError("LaTeX compilation failed due to syntax or package errors.", log=log_tail)

        pdf_bytes = pdf_file.read_bytes()
        reader = PdfReader(io.BytesIO(pdf_bytes))
        return pdf_bytes, len(reader.pages)
