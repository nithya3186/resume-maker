import logging
from fastapi import APIRouter, Depends
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.database import get_db
from app.models import Profile, User
from app.schemas import MasterProfile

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
