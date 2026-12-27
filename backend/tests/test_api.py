from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import app.main as main_module
from app.config import Settings, settings
from app.database import Base, get_db
from app.models import Resume, User
from app.rate_limit import reset_rate_limits
from app.services import latex_compiler
from app.services.jd_parser import parse_jd_file
from app.services.latex_compiler import LatexCompileError, _build_safe_env, compile_latex_to_pdf, detect_latex_engine
from app.services.resume_agent import LLMServiceError, _strip_markdown_fences, generate_tailored_latex


@pytest.fixture()
def client():
    reset_rate_limits()
    test_engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )

    @event.listens_for(test_engine, "connect")
    def _enable_sqlite_foreign_keys(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)
    Base.metadata.create_all(bind=test_engine)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    main_module.app.dependency_overrides[get_db] = override_get_db
    with patch.object(main_module, "engine", test_engine):
        with TestClient(main_module.app) as test_client:
            test_client._testing_session_local = TestingSessionLocal  # type: ignore[attr-defined]
            yield test_client
    main_module.app.dependency_overrides.clear()
    reset_rate_limits()
    Base.metadata.drop_all(bind=test_engine)
    test_engine.dispose()


def _register_and_headers(client: TestClient, name: str, email: str, password: str = "password123") -> dict[str, str]:
    res = client.post(
        "/api/auth/register",
        json={"name": name, "email": email, "password": password},
    )
    assert res.status_code == 201
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def test_health(client: TestClient):
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok"}


def test_auth_errors_and_me_endpoint(client: TestClient):
    assert client.get("/api/auth/me").status_code in {401, 403}
    assert client.get("/api/auth/me", headers={"Authorization": "Bearer not-a-token"}).status_code == 401

    headers = _register_and_headers(client, "Auth User", "auth@example.com")
    dup = client.post(
        "/api/auth/register",
        json={"name": "Auth User", "email": "auth@example.com", "password": "password123"},
    )
    assert dup.status_code == 409

    bad_pw = client.post(
        "/api/auth/login",
        json={"email": "auth@example.com", "password": "wrongpassword"},
    )
    assert bad_pw.status_code == 401

    me = client.get("/api/auth/me", headers=headers)
    assert me.status_code == 200
    assert me.json()["has_profile"] is False

    client.put("/api/profile", json={"personal": {"full_name": "Auth User"}}, headers=headers)
    me_after = client.get("/api/auth/me", headers=headers)
    assert me_after.status_code == 200
    assert me_after.json()["has_profile"] is True


def test_register_login_and_profile_flow(client: TestClient):
    headers = _register_and_headers(client, "Test User", "test@example.com")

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
    headers = _register_and_headers(client, "Doc User", "doc@example.com")
    res = client.post(
        "/api/jd/parse",
        files={"file": ("old_jd.doc", b"legacy doc bytes", "application/msword")},
        headers=headers,
    )
    assert res.status_code == 400
    assert "Legacy .doc format is not supported" in res.json()["detail"]


def test_resume_history_crud_and_cross_user_isolation(client: TestClient):
    headers_a = _register_and_headers(client, "User A", "usera@example.com")
    headers_b = _register_and_headers(client, "User B", "userb@example.com")

    empty_res = client.get("/api/resume/history", headers=headers_a)
    assert empty_res.status_code == 200
    assert empty_res.json() == []

    db = client._testing_session_local()  # type: ignore[attr-defined]
    user_a = db.query(User).filter(User.email == "usera@example.com").first()
    resume = Resume(
        user_id=user_a.id,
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

    list_res = client.get("/api/resume/history", headers=headers_a)
    assert list_res.status_code == 200
    assert len(list_res.json()) == 1
    assert list_res.json()[0]["title"] == "Backend Engineer"

    detail_res = client.get(f"/api/resume/history/{resume_id}", headers=headers_a)
    assert detail_res.status_code == 200
    assert "PostgreSQL" in detail_res.json()["jd_text"]

    # User B must not access, delete, or overwrite User A's resume
    assert client.get(f"/api/resume/history/{resume_id}", headers=headers_b).status_code == 404
    assert client.delete(f"/api/resume/history/{resume_id}", headers=headers_b).status_code == 404
    assert (
        client.post(
            "/api/resume/compile",
            json={"latex_code": r"\documentclass{article}\begin{document}Hi\end{document}", "resume_id": resume_id},
            headers=headers_b,
        ).status_code
        == 404
    )

    del_res = client.delete(f"/api/resume/history/{resume_id}", headers=headers_a)
    assert del_res.status_code == 204

    after_del = client.get("/api/resume/history", headers=headers_a)
    assert after_del.status_code == 200
    assert after_del.json() == []


def test_latex_security_validation_blocks_dangerous_commands():
    for malicious in (
        r"\documentclass{article}\begin{document}\input{/etc/passwd}\end{document}",
        r"\documentclass{article}\begin{document}\input /etc/passwd\end{document}",
        r"\documentclass{article}\begin{document}\\\input{/etc/passwd}\end{document}",
        r"\documentclass{article}\begin{document}\immediate\write18{id}\end{document}",
        r"\documentclass{article}\usepackage{shellesc}\begin{document}Hi\end{document}",
        r"\documentclass{article}\begin{document}\includegraphics{../../.env}\end{document}",
        r"\documentclass{article}\begin{document}\csname input\endcsname{/etc/passwd}\end{document}",
        r"\documentclass{article}\begin{filecontents}{x.txt}hi\end{filecontents}\begin{document}Hi\end{document}",
        r"\documentclass{article}\begin{document}\import{/etc/}{passwd}\end{document}",
    ):
        with pytest.raises(LatexCompileError, match="security check"):
            compile_latex_to_pdf(malicious)


def test_database_url_normalization():
    s1 = Settings(DATABASE_URL="postgres://u:p@host:5432/db")
    s2 = Settings(DATABASE_URL="postgresql://u:p@host:5432/db")
    s3 = Settings(DATABASE_URL="postgresql+psycopg://u:p@host:5432/db")
    assert s1.DATABASE_URL == "postgresql+psycopg://u:p@host:5432/db"
    assert s2.DATABASE_URL == "postgresql+psycopg://u:p@host:5432/db"
    assert s3.DATABASE_URL == "postgresql+psycopg://u:p@host:5432/db"


def test_safe_env_preserves_xdg_cache_home_and_strips_secrets(monkeypatch):
    monkeypatch.setenv("XDG_CACHE_HOME", "/opt/tectonic-cache")
    monkeypatch.setenv("API_KEY", "super-secret-key")
    monkeypatch.setenv("JWT_SECRET_KEY", "super-secret-jwt")
    env = _build_safe_env()
    assert env["XDG_CACHE_HOME"] == "/opt/tectonic-cache"
    assert "API_KEY" not in env
    assert "JWT_SECRET_KEY" not in env


def test_generate_tailored_latex_rejects_empty_llm_output():
    from app.schemas import MasterProfile

    with patch("app.services.resume_agent._call_llm", return_value="   "):
        with pytest.raises(LLMServiceError, match="empty response"):
            generate_tailored_latex(MasterProfile(), "Looking for a Python engineer.")


def test_rate_limit_uses_x_forwarded_for_when_proxy_trusted(client: TestClient):
    with patch.object(settings, "TRUST_PROXY_HEADERS", True):
        # Spoofed leftmost IP changes each request; rightmost proxy-appended IP stays the same
        for i in range(5):
            res = client.post(
                "/api/auth/register",
                json={"name": f"A{i}", "email": f"ip1_{i}@example.com", "password": "password123"},
                headers={"X-Forwarded-For": f"198.51.100.{i}, 203.0.113.10"},
            )
            assert res.status_code == 201
        blocked = client.post(
            "/api/auth/register",
            json={"name": "A5", "email": "ip1_5@example.com", "password": "password123"},
            headers={"X-Forwarded-For": "198.51.100.99, 203.0.113.10"},
        )
        assert blocked.status_code == 429
        other_user = client.post(
            "/api/auth/register",
            json={"name": "B0", "email": "ip2_0@example.com", "password": "password123"},
            headers={"X-Forwarded-For": "198.51.100.99, 203.0.113.20"},
        )
        assert other_user.status_code == 201


def test_detect_latex_engine_does_not_cache_none():
    latex_compiler._engine_cache.clear()
    with patch.object(settings, "LATEX_ENGINE", "tectonic"):
        with patch("app.services.latex_compiler.shutil.which", return_value=None):
            assert detect_latex_engine() is None
            assert "tectonic" not in latex_compiler._engine_cache
        with patch("app.services.latex_compiler.shutil.which", return_value="/usr/local/bin/tectonic"):
            assert detect_latex_engine() == ("tectonic", "/usr/local/bin/tectonic")
    latex_compiler._engine_cache.clear()


def test_strip_markdown_fences_handles_preamble_and_epilogue():
    raw = "Sure!\n```latex\n\\documentclass{article}\n\\begin{document}Hi\\end{document}\n```\nDone!"
    assert _strip_markdown_fences(raw) == "\\documentclass{article}\n\\begin{document}Hi\\end{document}"


def test_docx_parser_extracts_tables():
    import io
    from docx import Document

    doc = Document()
    doc.add_paragraph("Job Title: Backend Engineer")
    table = doc.add_table(rows=1, cols=2)
    table.cell(0, 0).text = "Skill"
    table.cell(0, 1).text = "PostgreSQL"
    buf = io.BytesIO()
    doc.save(buf)
    parsed = parse_jd_file("jd.docx", buf.getvalue())
    assert "Backend Engineer" in parsed
    assert "PostgreSQL" in parsed


def test_auth_register_rate_limit(client: TestClient):
    for i in range(5):
        res = client.post(
            "/api/auth/register",
            json={"name": f"User {i}", "email": f"rl{i}@example.com", "password": "password123"},
        )
        assert res.status_code == 201
    blocked = client.post(
        "/api/auth/register",
        json={"name": "User 5", "email": "rl5@example.com", "password": "password123"},
    )
    assert blocked.status_code == 429
    assert "Retry-After" in blocked.headers


def test_invalid_latex_engine_raises_error():
    with patch.object(settings, "LATEX_ENGINE", "xelatex"):
        latex_compiler._engine_cache.clear()
        with pytest.raises(LatexCompileError, match="Invalid LATEX_ENGINE"):
            detect_latex_engine()


def test_oversized_jd_upload_rejected(client: TestClient):
    headers = _register_and_headers(client, "Big File", "big@example.com")
    oversized = b"a" * (5 * 1024 * 1024 + 1)
    res = client.post(
        "/api/jd/parse",
        files={"file": ("huge.txt", oversized, "text/plain")},
        headers=headers,
    )
    assert res.status_code == 413


def test_register_validation_rejects_blank_name_and_long_password(client: TestClient):
    blank = client.post(
        "/api/auth/register",
        json={"name": "   ", "email": "blank@example.com", "password": "password123"},
    )
    assert blank.status_code == 422

    # 37 two-byte characters = 74 UTF-8 bytes (> 72 bcrypt limit)
    long_pw = client.post(
        "/api/auth/register",
        json={"name": "Valid User", "email": "longpw@example.com", "password": "é" * 37},
    )
    assert long_pw.status_code == 422


def test_login_handles_null_personal_profile(client: TestClient):
    _register_and_headers(client, "Null Profile", "nullp@example.com")

    db = client._testing_session_local()  # type: ignore[attr-defined]
    user = db.query(User).filter(User.email == "nullp@example.com").first()
    user.profile.profile_json = {"personal": None}
    db.commit()
    db.close()

    login = client.post(
        "/api/auth/login",
        json={"email": "nullp@example.com", "password": "password123"},
    )
    assert login.status_code == 200
    assert login.json()["user"]["has_profile"] is False


def test_compile_unknown_resume_id_returns_404(client: TestClient):
    headers = _register_and_headers(client, "Compile User", "compile@example.com")
    res = client.post(
        "/api/resume/compile",
        json={"latex_code": r"\documentclass{article}\begin{document}Hi\end{document}", "resume_id": 9999},
        headers=headers,
    )
    assert res.status_code == 404


def test_compile_error_returns_400_with_message_and_log(client: TestClient):
    headers = _register_and_headers(client, "Err User", "err@example.com")
    with patch("app.routers.resume.compile_latex_to_pdf", side_effect=LatexCompileError("Boom", log="syntax err")):
        res = client.post(
            "/api/resume/compile",
            json={"latex_code": r"\documentclass{article}\begin{document}Hi\end{document}"},
            headers=headers,
        )
    assert res.status_code == 400
    assert res.json()["detail"] == {"message": "Boom", "log": "syntax err"}


def test_generate_requires_non_empty_full_name(client: TestClient):
    headers = _register_and_headers(client, "Empty Profile", "empty@example.com")
    client.put(
        "/api/profile",
        json={"personal": {"full_name": "   "}},
        headers=headers,
    )
    res = client.post(
        "/api/resume/generate",
        json={"jd_text": "Looking for a senior backend Python developer."},
        headers=headers,
    )
    assert res.status_code == 400
    assert "Full Name" in res.json()["detail"]


def test_generate_tighten_failure_preserves_valid_pdf(client: TestClient):
    headers = _register_and_headers(client, "Gen User", "gen@example.com")
    client.put("/api/profile", json={"personal": {"full_name": "Gen User"}}, headers=headers)

    valid_tex = r"\documentclass{article}\begin{document}Two Page Resume\end{document}"
    broken_tex = r"\documentclass{article}\begin{document}\broken"

    def fake_compile(code: str):
        if code == valid_tex:
            return b"%PDF-1.4 valid", 2
        raise LatexCompileError("Broken tightened tex", log="Undefined control sequence", engine="pdflatex")

    with (
        patch("app.routers.resume.generate_tailored_latex", return_value=valid_tex),
        patch("app.routers.resume.tighten_latex_to_one_page", return_value=broken_tex),
        patch("app.routers.resume.fix_latex_compile_error", return_value=broken_tex),
        patch("app.routers.resume.compile_latex_to_pdf", side_effect=fake_compile),
    ):
        res = client.post(
            "/api/resume/generate",
            json={"jd_text": "Senior Backend Engineer\nPython and PostgreSQL experience."},
            headers=headers,
        )

    assert res.status_code == 200
    body = res.json()
    assert body["compile_error"] is None
    assert body["pdf_base64"] is not None
    assert body["page_count"] == 2
    assert body["latex_code"] == valid_tex
    assert body["resume_id"] is not None
