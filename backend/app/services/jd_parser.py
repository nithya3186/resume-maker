import io
import zipfile
from fastapi import HTTPException, status
from pypdf import PdfReader
from docx import Document


ALLOWED_EXTENSIONS = {".pdf", ".docx", ".txt", ".md"}
MAX_UPLOAD_BYTES = 5 * 1024 * 1024  # 5 MB
MAX_PDF_PAGES = 20
MAX_DOCX_ENTRIES = 1000
MAX_DOCX_UNCOMPRESSED_BYTES = 20 * 1024 * 1024  # 20 MB


def _validate_docx_archive(content: bytes) -> None:
    """Guard against DOCX zip bombs before invoking python-docx."""
    try:
        with zipfile.ZipFile(io.BytesIO(content)) as zf:
            infos = zf.infolist()
            if len(infos) > MAX_DOCX_ENTRIES:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Word document contains too many embedded entries.",
                )
            total_uncompressed = sum(info.file_size for info in infos)
            if total_uncompressed > MAX_DOCX_UNCOMPRESSED_BYTES:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Word document exceeds maximum allowed uncompressed size (20 MB).",
                )
    except zipfile.BadZipFile as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or corrupted .docx file.",
        ) from exc


def parse_jd_file(filename: str, content: bytes) -> str:
    """Extract plain text from .pdf, .docx, .txt, or .md files."""
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail=f"File exceeds maximum allowed size of {MAX_UPLOAD_BYTES // (1024 * 1024)} MB.",
        )

    lower = (filename or "").lower()
    ext = "." + lower.rsplit(".", 1)[-1] if "." in lower else ""

    if ext == ".doc":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Legacy .doc format is not supported. Please save/convert the file as .docx, .pdf, .txt, or .md.",
        )

    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file type '{ext}'. Allowed: {', '.join(sorted(ALLOWED_EXTENSIONS))}",
        )

    if ext in {".txt", ".md"}:
        try:
            text = content.decode("utf-8")
        except UnicodeDecodeError:
            text = content.decode("latin-1", errors="replace")
        return text.strip()

    if ext == ".pdf":
        try:
            reader = PdfReader(io.BytesIO(content))
            if len(reader.pages) > MAX_PDF_PAGES:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"PDF exceeds maximum allowed page count ({MAX_PDF_PAGES} pages).",
                )
            pages = [page.extract_text() or "" for page in reader.pages]
            return "\n".join(pages).strip()
        except HTTPException:
            raise
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Failed to parse PDF file: {exc}",
            ) from exc

    if ext == ".docx":
        _validate_docx_archive(content)
        try:
            doc = Document(io.BytesIO(content))
            parts = [p.text.strip() for p in doc.paragraphs if p.text.strip()]
            for table in doc.tables:
                for row in table.rows:
                    row_cells: list[str] = []
                    last_text = ""
                    for cell in row.cells:
                        cell_text = " ".join(
                            line.strip() for line in cell.text.splitlines() if line.strip()
                        )
                        if cell_text and cell_text != last_text:
                            row_cells.append(cell_text)
                            last_text = cell_text
                    if row_cells:
                        parts.append(" | ".join(row_cells))
            return "\n".join(parts).strip()
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Failed to parse Word document: {exc}",
            ) from exc

    return ""
