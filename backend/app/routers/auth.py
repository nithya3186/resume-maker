from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import create_access_token, get_current_user, hash_password, verify_password
from app.database import get_db
from app.models import Profile, User
from app.rate_limit import rate_limit_by_ip
from app.schemas import AuthResponse, LoginRequest, RegisterRequest, UserOut

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _has_meaningful_profile(profile: Profile | None) -> bool:
    if not profile or not isinstance(profile.profile_json, dict):
        return False
    personal = profile.profile_json.get("personal")
    if not isinstance(personal, dict):
        return False
    full_name = personal.get("full_name")
    return isinstance(full_name, str) and bool(full_name.strip())


@router.post(
    "/register",
    response_model=AuthResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit_by_ip("auth_register", max_requests=5, window_seconds=60))],
)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    existing = db.query(User).filter(User.email == payload.email.lower()).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email already registered")

    user = User(
        name=payload.name.strip(),
        email=payload.email.lower(),
        hashed_password=hash_password(payload.password),
    )
    try:
        db.add(user)
        db.flush()

        profile = Profile(user_id=user.id, profile_json={})
        db.add(profile)
        db.commit()
        db.refresh(user)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email already registered",
        ) from exc

    token = create_access_token(user.id)
    return AuthResponse(
        access_token=token,
        user=UserOut(id=user.id, name=user.name, email=user.email, has_profile=False),
    )


@router.post(
    "/login",
    response_model=AuthResponse,
    dependencies=[Depends(rate_limit_by_ip("auth_login", max_requests=10, window_seconds=60))],
)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == payload.email.lower()).first()
    if not user or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")

    token = create_access_token(user.id)
    has_profile = _has_meaningful_profile(user.profile)
    return AuthResponse(
        access_token=token,
        user=UserOut(id=user.id, name=user.name, email=user.email, has_profile=has_profile),
    )


@router.get("/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user)):
    return UserOut(
        id=current_user.id,
        name=current_user.name,
        email=current_user.email,
        has_profile=_has_meaningful_profile(current_user.profile),
    )
