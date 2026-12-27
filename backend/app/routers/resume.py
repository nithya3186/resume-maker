import base64
import logging
from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.database import get_db
from app.models import Profile, Resume, User
from app.rate_limit import rate_limit_by_user
from app.schemas import (
    CompileResumeRequest,
    GenerateResumeRequest,
    MasterProfile,
    ResumeDetail,
    ResumeResponse,
    ResumeSummary,
)
from app.services.latex_compiler import LatexCompileError, compile_latex_to_pdf
from app.services.resume_agent import (
    LLMServiceError,
    fix_latex_compile_error,
    generate_tailored_latex,
    tighten_latex_to_one_page,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/resume", tags=["resume"])


def _derive_title(jd_text: str, explicit_title: str | None = None) -> str:
    if explicit_title and explicit_title.strip():
        return explicit_title.strip()[:200]
    for line in jd_text.splitlines():
        cleaned = line.strip()
        if cleaned:
            return (cleaned[:60] + "...") if len(cleaned) > 60 else cleaned
    return "Untitled Resume"


@router.get("/history", response_model=list[ResumeSummary])
def list_resume_history(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return (
        db.query(Resume)
        .filter(Resume.user_id == current_user.id)
        .order_by(Resume.updated_at.desc())
        .all()
    )


@router.get("/history/{resume_id}", response_model=ResumeDetail)
def get_resume_history_item(
    resume_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resume = (
        db.query(Resume)
        .filter(Resume.id == resume_id, Resume.user_id == current_user.id)
        .first()
    )
    if not resume:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Resume not found.")
    return resume


@router.delete("/history/{resume_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_resume_history_item(
    resume_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resume = (
        db.query(Resume)
        .filter(Resume.id == resume_id, Resume.user_id == current_user.id)
        .first()
    )
    if not resume:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Resume not found.")
    db.delete(resume)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/generate",
    response_model=ResumeResponse,
    dependencies=[Depends(rate_limit_by_user("resume_generate", max_requests=10, window_seconds=60))],
)
def generate_resume(
    payload: GenerateResumeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile_row = db.query(Profile).filter(Profile.user_id == current_user.id).first()
    if not profile_row or not profile_row.profile_json:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please complete and save your Master Profile before generating a resume.",
        )

    try:
        master_profile = MasterProfile.model_validate(profile_row.profile_json)
    except ValidationError as exc:
        logger.warning("Invalid stored profile_json for user_id=%s during generate", current_user.id)
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Stored profile data is invalid or outdated. Please review and re-save your Master Profile.",
        ) from exc

    if not master_profile.personal.full_name.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please complete and save your Master Profile (at least your Full Name) before generating a resume.",
        )

    try:
        latex_code = generate_tailored_latex(master_profile, payload.jd_text)
    except LLMServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(exc)) from exc

    title = _derive_title(payload.jd_text, payload.title)
    try:
        try:
            pdf_bytes, page_count = compile_latex_to_pdf(latex_code)
        except LatexCompileError as first_err:
            logger.info("Initial compile failed for user_id=%s; attempting LLM fix", current_user.id)
            try:
                repaired_latex = fix_latex_compile_error(latex_code, first_err.log, engine=first_err.engine)
            except LLMServiceError:
                raise first_err
            if r"\documentclass" in repaired_latex and r"\end{document}" in repaired_latex:
                latex_code = repaired_latex
            else:
                logger.warning("LLM repair returned incomplete LaTeX; keeping original source")
                raise first_err
            pdf_bytes, page_count = compile_latex_to_pdf(latex_code)

        if page_count > 1:
            logger.info("Resume compiled to %d pages for user_id=%s; attempting tighten pass", page_count, current_user.id)
            # Keep the valid multi-page output as a fallback if tightening fails
            try:
                refined_latex = tighten_latex_to_one_page(latex_code, page_count)
                try:
                    refined_pdf, refined_pages = compile_latex_to_pdf(refined_latex)
                except LatexCompileError as tighten_err:
                    refined_latex = fix_latex_compile_error(
                        refined_latex, tighten_err.log, engine=tighten_err.engine
                    )
                    refined_pdf, refined_pages = compile_latex_to_pdf(refined_latex)
                latex_code, pdf_bytes, page_count = refined_latex, refined_pdf, refined_pages
            except (LatexCompileError, LLMServiceError):
                logger.warning("Tighten pass failed for user_id=%s; returning valid %d-page PDF", current_user.id, page_count)

        saved = Resume(
            user_id=current_user.id,
            title=title,
            jd_text=payload.jd_text,
            latex_code=latex_code,
            page_count=page_count,
        )
        db.add(saved)
        db.commit()
        db.refresh(saved)

        return ResumeResponse(
            latex_code=latex_code,
            pdf_base64=base64.b64encode(pdf_bytes).decode("ascii"),
            page_count=page_count,
            resume_id=saved.id,
            title=saved.title,
        )
    except LatexCompileError as exc:
        saved = Resume(
            user_id=current_user.id,
            title=title,
            jd_text=payload.jd_text,
            latex_code=latex_code,
            page_count=None,
        )
        db.add(saved)
        db.commit()
        db.refresh(saved)

        return ResumeResponse(
            latex_code=latex_code,
            pdf_base64=None,
            page_count=None,
            compile_error=f"{exc.message}\n{exc.log}".strip(),
            resume_id=saved.id,
            title=saved.title,
        )


@router.post(
    "/compile",
    response_model=ResumeResponse,
    dependencies=[Depends(rate_limit_by_user("resume_compile", max_requests=30, window_seconds=60))],
)
def compile_resume(
    payload: CompileResumeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resume: Resume | None = None
    if payload.resume_id is not None:
        resume = (
            db.query(Resume)
            .filter(Resume.id == payload.resume_id, Resume.user_id == current_user.id)
            .first()
        )
        if not resume:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Resume not found.")

    try:
        pdf_bytes, page_count = compile_latex_to_pdf(payload.latex_code)
    except LatexCompileError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"message": exc.message, "log": exc.log},
        ) from exc

    saved_title: str | None = None
    saved_id: int | None = None
    if resume is not None:
        resume.latex_code = payload.latex_code
        resume.page_count = page_count
        saved_title = resume.title
        saved_id = resume.id
        db.commit()

    return ResumeResponse(
        latex_code=payload.latex_code,
        pdf_base64=base64.b64encode(pdf_bytes).decode("ascii"),
        page_count=page_count,
        resume_id=saved_id,
        title=saved_title,
    )
