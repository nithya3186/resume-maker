from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from starlette.concurrency import run_in_threadpool

from app.auth import get_current_user
from app.models import User
from app.services.jd_parser import MAX_UPLOAD_BYTES, parse_jd_file

router = APIRouter(prefix="/api/jd", tags=["jd"])

_READ_CHUNK_SIZE = 64 * 1024  # 64 KB


@router.post("/parse")
async def parse_jd(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
):
    chunks: list[bytes] = []
    total_read = 0
    while True:
        chunk = await file.read(_READ_CHUNK_SIZE)
        if not chunk:
            break
        total_read += len(chunk)
        if total_read > MAX_UPLOAD_BYTES:
            raise HTTPException(
                status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                detail=f"File exceeds maximum allowed size of {MAX_UPLOAD_BYTES // (1024 * 1024)} MB.",
            )
        chunks.append(chunk)

    content = b"".join(chunks)
    jd_text = await run_in_threadpool(parse_jd_file, file.filename or "", content)
    return {"filename": file.filename, "jd_text": jd_text}
