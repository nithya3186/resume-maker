import os

os.environ["DATABASE_URL"] = "sqlite:///./test_resume_maker.db"

from fastapi.testclient import TestClient
from app.main import app


def test_health():
    with TestClient(app) as client:
        res = client.get("/api/health")
        assert res.status_code == 200
        assert res.json() == {"status": "ok"}


def test_register_login_and_profile_flow():
    with TestClient(app) as client:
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
