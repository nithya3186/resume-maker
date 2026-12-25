import os

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

os.environ.setdefault("DATABASE_URL", "sqlite:///:memory:")

from app.database import Base, get_db
from app.main import app
from app.models import Resume, User


@pytest.fixture()
def client():
    test_engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)
    Base.metadata.create_all(bind=test_engine)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        test_client._testing_session_local = TestingSessionLocal  # type: ignore[attr-defined]
        yield test_client
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=test_engine)
    test_engine.dispose()


def test_health(client: TestClient):
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok"}


def test_register_login_and_profile_flow(client: TestClient):
    reg = client.post(
        "/api/auth/register",
        json={"name": "Test User", "email": "test@example.com", "password": "password123"},
    )
    assert reg.status_code == 201
    token = reg.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    login = client.post(
        "/api/auth/login",
        json={"email": "test@example.com", "password": "password123"},
    )
    assert login.status_code == 200
    assert login.json()["user"]["has_profile"] is False

    profile_payload = {
        "personal": {
            "full_name": "Test User",
            "email": "test@example.com",
            "phone": "555-0100",
            "location": "NYC",
            "linkedin_url": "",
            "github_url": "",
            "portfolio_url": "",
        },
        "education": [],
        "experience": [],
        "projects": [],
        "skills": {"languages": "Python", "frameworks": "FastAPI", "tools": "Git", "databases": "PostgreSQL", "other": ""},
        "certifications": [],
    }
    put_res = client.put("/api/profile", json=profile_payload, headers=headers)
    assert put_res.status_code == 200
    assert put_res.json()["personal"]["full_name"] == "Test User"

    jd_res = client.post(
        "/api/jd/parse",
        files={"file": ("jd.txt", b"Looking for a Python FastAPI developer.", "text/plain")},
        headers=headers,
    )
    assert jd_res.status_code == 200
    assert "FastAPI" in jd_res.json()["jd_text"]


def test_doc_upload_rejected(client: TestClient):
    reg = client.post(
        "/api/auth/register",
        json={"name": "Doc User", "email": "doc@example.com", "password": "password123"},
    )
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    res = client.post(
        "/api/jd/parse",
        files={"file": ("old_jd.doc", b"legacy doc bytes", "application/msword")},
        headers=headers,
    )
    assert res.status_code == 400
    assert "Legacy .doc format is not supported" in res.json()["detail"]


def test_resume_history_crud(client: TestClient):
    reg = client.post(
        "/api/auth/register",
        json={"name": "Hist User", "email": "hist@example.com", "password": "password123"},
    )
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    empty_res = client.get("/api/resume/history", headers=headers)
    assert empty_res.status_code == 200
    assert empty_res.json() == []

    db = client._testing_session_local()  # type: ignore[attr-defined]
    user = db.query(User).filter(User.email == "hist@example.com").first()
    resume = Resume(
        user_id=user.id,
        title="Backend Engineer",
        jd_text="Seeking Python & PostgreSQL engineer.",
        latex_code="\\documentclass{article}\\begin{document}Hi\\end{document}",
        page_count=1,
    )
    db.add(resume)
    db.commit()
    db.refresh(resume)
    resume_id = resume.id
    db.close()

    list_res = client.get("/api/resume/history", headers=headers)
    assert list_res.status_code == 200
    assert len(list_res.json()) == 1
    assert list_res.json()[0]["title"] == "Backend Engineer"

    detail_res = client.get(f"/api/resume/history/{resume_id}", headers=headers)
    assert detail_res.status_code == 200
    assert "PostgreSQL" in detail_res.json()["jd_text"]

    del_res = client.delete(f"/api/resume/history/{resume_id}", headers=headers)
    assert del_res.status_code == 204

    after_del = client.get("/api/resume/history", headers=headers)
    assert after_del.status_code == 200
    assert after_del.json() == []
