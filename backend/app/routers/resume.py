import base64
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.database import get_db
from app.models import Profile, User
from app.schemas import CompileResumeRequest, GenerateResumeRequest, MasterProfile, ResumeResponse
from app.services.latex_compiler import LatexCompileError, compile_latex_to_pdf
from app.services.resume_agent import fix_latex_compile_error, generate_tailored_latex, tighten_latex_to_one_page

router = APIRouter(prefix="/api/resume", tags=["resume"])


@router.post("/generate", response_model=ResumeResponse)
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

    master_profile = MasterProfile.model_validate(profile_row.profile_json)
    try:
        latex_code = generate_tailored_latex(master_profile, payload.jd_text)
    except RuntimeError as exc:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(exc)) from exc

    try:
        try:
            pdf_bytes, page_count = compile_latex_to_pdf(latex_code)
        except LatexCompileError as first_err:
            latex_code = fix_latex_compile_error(latex_code, first_err.log)
            pdf_bytes, page_count = compile_latex_to_pdf(latex_code)

        if page_count > 1:
            refined_latex = tighten_latex_to_one_page(latex_code, page_count)
            pdf_bytes, page_count = compile_latex_to_pdf(refined_latex)
            latex_code = refined_latex

        return ResumeResponse(
            latex_code=latex_code,
            pdf_base64=base64.b64encode(pdf_bytes).decode("ascii"),
            page_count=page_count,
        )
    except LatexCompileError as exc:
        return ResumeResponse(
            latex_code=latex_code,
            pdf_base64=None,
            page_count=None,
            compile_error=f"{exc.message}\n{exc.log}".strip(),
        )


@router.post("/compile", response_model=ResumeResponse)
def compile_resume(
    payload: CompileResumeRequest,
    current_user: User = Depends(get_current_user),
):
    try:
        pdf_bytes, page_count = compile_latex_to_pdf(payload.latex_code)
        return ResumeResponse(
            latex_code=payload.latex_code,
            pdf_base64=base64.b64encode(pdf_bytes).decode("ascii"),
            page_count=page_count,
        )
    except LatexCompileError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"message": exc.message, "log": exc.log},
        ) from exc
