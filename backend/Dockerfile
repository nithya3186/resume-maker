FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    XDG_CACHE_HOME=/opt/tectonic-cache

WORKDIR /app

# Install curl + tar to fetch the small static tectonic binary (no bulky TeX Live)
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl ca-certificates tar \
    && curl -fsSL "https://github.com/tectonic-typesetting/tectonic/releases/download/tectonic%400.15.0/tectonic-0.15.0-x86_64-unknown-linux-musl.tar.gz" \
        | tar -xz -C /usr/local/bin \
    && chmod +x /usr/local/bin/tectonic \
    && apt-get purge -y --auto-remove curl \
    && rm -rf /var/lib/apt/lists/*

# Pre-warm tectonic cache with the exact packages used by resume_agent.py
# so runtime PDF compiles on Render Free Tier are fast and don't fetch on cold start.
RUN mkdir -p /opt/tectonic-cache /tmp/warmup \
    && printf '%s\n' \
        '\documentclass[10pt,letterpaper]{article}' \
        '\usepackage[top=0.4in,bottom=0.4in,left=0.5in,right=0.5in]{geometry}' \
        '\usepackage{enumitem}' \
        '\usepackage{titlesec}' \
        '\usepackage{tabularx}' \
        '\usepackage{xcolor}' \
        '\usepackage[colorlinks=true,urlcolor=blue]{hyperref}' \
        '\begin{document}' \
        '\section{Warmup}' \
        'Hello \textbf{world} $\diamond$ \href{https://example.com}{link}' \
        '\begin{itemize}[leftmargin=*]\item Item\end{itemize}' \
        '\end{document}' \
        > /tmp/warmup/warmup.tex \
    && tectonic --outdir /tmp/warmup /tmp/warmup/warmup.tex \
    && rm -rf /tmp/warmup

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app

# Single worker keeps baseline RAM comfortably within Render Free Tier (512 MB)
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --workers 1"]
