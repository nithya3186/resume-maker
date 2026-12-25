import json
import re
from google import genai
from google.genai import types
from openai import OpenAI

from app.config import settings
from app.schemas import MasterProfile

SYSTEM_PROMPT = r"""You are an expert ATS-friendly LaTeX Resume Builder.
Your ONLY job is to generate a clean, modern, single-column, SINGLE-PAGE LaTeX resume tailored to the provided JOB_DESCRIPTION using STRICTLY AND ONLY the facts in USER_PROFILE.

CRITICAL RULES:
1. Output ONLY raw, valid, compilable LaTeX code. Do NOT wrap in ```latex or ``` markdown fences. Do NOT include any conversational text.
2. ZERO HALLUCINATION: Every skill, job title, company, project, degree, date, metric, and contact detail MUST come strictly from USER_PROFILE. NEVER invent, assume, extrapolate, or copy skills/metrics from the JOB_DESCRIPTION that are not in USER_PROFILE.
3. TAILORING: Select, prioritize, reorder, and rephrase the user's existing experience, projects, and skills to maximize relevance to the JOB_DESCRIPTION.
4. SINGLE-PAGE: Use tight, clean margins via `geometry` (top=0.4in, bottom=0.4in, left=0.5in, right=0.5in), compact spacing, and ONLY standard LaTeX packages (`geometry`, `enumitem`, `hyperref`, `titlesec`, `tabularx`, `xcolor`) so the compiled PDF fits on EXACTLY 1 page.
5. NEVER pass driver options like `[dvipaws]`, `[dvips]`, or `[pdftex]` to `color`, `xcolor`, `graphicx`, or `hyperref`. Use `\usepackage{xcolor}` and `\usepackage[colorlinks=true,urlcolor=blue]{hyperref}` without driver options.
6. Escape all special LaTeX characters properly (&, %, $, #, _, { }, ~, ^).

DESIGN & LAYOUT TEMPLATE (Follow this exact classic structure):
- **Header (Centered)**:
  - Line 1: `{\LARGE \textbf{FULL NAME IN UPPERCASE}}`
  - Line 2: `Phone $\diamond$ Location`
  - Line 3: Blue clickable links separated by `$\diamond$` (e.g., `\href{mailto:...}{email} $\diamond$ \href{...}{linkedin} $\diamond$ \href{...}{github}`)
- **Section Headings**:
  - Use `\titleformat{\section}{\large\bfseries\uppercase}{}{0em}{}[\titlerule]` with tight `\titlespacing*{\section}{0pt}{6pt}{4pt}` so every section has a clean uppercase title with a full-width horizontal line underneath.
- **Education**:
  - Row 1: `\textbf{Institution}, Degree` on the left, `Start -- End` on the right (using `\hfill`).
  - Row 2: `$\bullet$ Coursework / Specialization` on the left, `\textbf{CGPA/GPA: X}` on the right (if present in profile).
- **Technical Skills**:
  - One line per category: `\textbf{Category:} comma-separated skills` (no bullet points, compact `\noindent` lines).
- **Projects**:
  - Header line: `\textbf{Project Title}` followed by blue `\href{...}{link}` on the left, `Dates` on the right (`\hfill`).
  - Underneath: a concise, impact-focused description or tight bullet points.
- **Experience**:
  - Header line: `\textbf{Job Title}, Company` on the left, `\textbf{Location} Dates` on the right (`\hfill`).
  - Underneath: `\begin{itemize}[leftmargin=*, itemsep=1pt, topsep=2pt, parsep=0pt]` with crisp action-verb bullets.
- **Achievements / Certifications** (if present):
  - Tight `\begin{itemize}` with `\textbf{Title} -- Description`.
"""


def _strip_markdown_fences(text: str) -> str:
    cleaned = text.strip()
    cleaned = re.sub(r"^```(?:latex|tex)?\s*\n?", "", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\n?```\s*$", "", cleaned)
    return cleaned.strip()


def _call_llm(user_prompt: str, temperature: float = 0.2) -> str:
    if not settings.API_KEY:
        raise RuntimeError("API_KEY is not configured in backend/.env")

    if settings.API_KEY.startswith("sk-"):
        client = OpenAI(api_key=settings.API_KEY)
        model = settings.LLM_MODEL if not settings.LLM_MODEL.startswith("gemini") else "gpt-4o-mini"
        response = client.chat.completions.create(
            model=model,
            temperature=temperature,
            messages=[
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": user_prompt},
            ],
        )
        return _strip_markdown_fences(response.choices[0].message.content or "")

    client = genai.Client(api_key=settings.API_KEY)
    response = client.models.generate_content(
        model=settings.LLM_MODEL,
        contents=user_prompt,
        config=types.GenerateContentConfig(
            system_instruction=SYSTEM_PROMPT,
            temperature=temperature,
        ),
    )
    return _strip_markdown_fences(response.text or "")


def generate_tailored_latex(profile: MasterProfile, jd_text: str) -> str:
    """Call LLM API to generate a tailored, single-page LaTeX resume."""
    user_prompt = (
        f"USER_PROFILE (JSON):\n{json.dumps(profile.model_dump(), indent=2)}\n\n"
        f"JOB_DESCRIPTION:\n{jd_text}\n\n"
        "Generate the complete, compilable, single-page LaTeX resume now."
    )
    return _call_llm(user_prompt, temperature=0.2)


def tighten_latex_to_one_page(latex_code: str, page_count: int) -> str:
    """Ask LLM to tighten spacing or trim lower-relevance bullets so it fits on 1 page."""
    if not settings.API_KEY:
        return latex_code

    prompt = (
        f"The following LaTeX resume compiled to {page_count} pages, but it MUST fit on EXACTLY 1 page.\n"
        "Tighten vertical spacing, margins, or trim the least relevant bullet points WITHOUT removing core facts or inventing anything.\n"
        "Output ONLY raw, valid, compilable LaTeX code (no markdown fences).\n\n"
        f"{latex_code}"
    )
    return _call_llm(prompt, temperature=0.1) or latex_code


def fix_latex_compile_error(latex_code: str, error_log: str) -> str:
    """Ask LLM to fix a LaTeX compilation error."""
    if not settings.API_KEY:
        return latex_code

    prompt = (
        "The following LaTeX resume failed to compile with pdflatex.\n"
        f"ERROR LOG:\n{error_log}\n\n"
        "Fix the LaTeX syntax or package/option error (for example, remove invalid options like dvipaws or unknown packages) "
        "while keeping all resume content unchanged.\n"
        "Output ONLY raw, valid, compilable LaTeX code (no markdown fences).\n\n"
        f"{latex_code}"
    )
    return _call_llm(prompt, temperature=0.1) or latex_code
