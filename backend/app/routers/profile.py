import logging
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.database import get_db
from app.models import Profile, User
from app.schemas import MasterProfile
from app.services.jd_parser import parse_jd_file
from app.services.resume_agent import extract_profile_from_resume_text

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/profile", tags=["profile"])


@router.get("", response_model=MasterProfile)
def get_profile(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    profile = db.query(Profile).filter(Profile.user_id == current_user.id).first()
    if not profile or not profile.profile_json:
        return MasterProfile()
    try:
        return MasterProfile.model_validate(profile.profile_json)
    except ValidationError:
        logger.warning("Stored profile_json for user_id=%s failed validation; returning empty profile", current_user.id)
        return MasterProfile()


@router.put("", response_model=MasterProfile)
def update_profile(
    payload: MasterProfile,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = db.query(Profile).filter(Profile.user_id == current_user.id).first()
    data = payload.model_dump()
    if not profile:
        profile = Profile(user_id=current_user.id, profile_json=data)
        db.add(profile)
    else:
        profile.profile_json = data
    db.commit()
    db.refresh(profile)
    return MasterProfile.model_validate(profile.profile_json)


@router.post("/import", response_model=MasterProfile)
async def import_profile_from_resume(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
):
    content = await file.read()
    resume_text = parse_jd_file(file.filename or "", content)
    if len(resume_text.strip()) < 20:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Could not extract enough text from the uploaded resume.",
        )
    try:
        return extract_profile_from_resume_text(resume_text)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to parse resume into profile: {exc}",
        ) from exc
