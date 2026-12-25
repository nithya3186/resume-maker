from fastapi import APIRouter, Depends, File, UploadFile

from app.auth import get_current_user
from app.models import User
from app.services.jd_parser import parse_jd_file

router = APIRouter(prefix="/api/jd", tags=["jd"])


@router.post("/parse")
async def parse_jd(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
):
    content = await file.read()
    jd_text = parse_jd_file(file.filename or "", content)
    return {"filename": file.filename, "jd_text": jd_text}
