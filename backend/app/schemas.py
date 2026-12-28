from datetime import datetime
from typing import Annotated, Optional
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

BulletText = Annotated[str, Field(max_length=2000)]


class RegisterRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    email: EmailStr
    password: str = Field(..., min_length=6, max_length=72)

    @field_validator("name")
    @classmethod
    def name_must_not_be_blank(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Name must not be blank.")
        return stripped

    @field_validator("password")
    @classmethod
    def password_within_bcrypt_byte_limit(cls, value: str) -> str:
        if len(value.encode("utf-8")) > 72:
            raise ValueError("Password must not exceed 72 bytes.")
        return value


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class UserOut(BaseModel):
    id: int
    name: str
    email: str
    has_profile: bool = False


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class PersonalInfo(BaseModel):
    full_name: str = Field(default="", max_length=200)
    email: str = Field(default="", max_length=255)
    phone: str = Field(default="", max_length=50)
    location: str = Field(default="", max_length=200)
    linkedin_url: str = Field(default="", max_length=500)
    github_url: str = Field(default="", max_length=500)
    portfolio_url: str = Field(default="", max_length=500)


class EducationEntry(BaseModel):
    degree: str = Field(default="", max_length=200)
    institution: str = Field(default="", max_length=200)
    location: str = Field(default="", max_length=200)
    start_year: str = Field(default="", max_length=32)
    end_year: str = Field(default="", max_length=32)
    gpa: str = Field(default="", max_length=32)
    coursework: str = Field(default="", max_length=1000)


class ExperienceEntry(BaseModel):
    job_title: str = Field(default="", max_length=200)
    company: str = Field(default="", max_length=200)
    location: str = Field(default="", max_length=200)
    dates: str = Field(default="", max_length=100)
    bullets: list[BulletText] = Field(default_factory=list, max_length=30)


class ProjectEntry(BaseModel):
    title: str = Field(default="", max_length=200)
    tech_stack: str = Field(default="", max_length=500)
    link: str = Field(default="", max_length=500)
    dates: str = Field(default="", max_length=100)
    bullets: list[BulletText] = Field(default_factory=list, max_length=30)


class SkillsData(BaseModel):
    languages: str = Field(default="", max_length=1000)
    frameworks: str = Field(default="", max_length=1000)
    tools: str = Field(default="", max_length=1000)
    databases: str = Field(default="", max_length=1000)
    other: str = Field(default="", max_length=1000)


class CertificationEntry(BaseModel):
    title: str = Field(default="", max_length=200)
    issuer: str = Field(default="", max_length=200)
    date: str = Field(default="", max_length=100)
    description: str = Field(default="", max_length=1000)


class AchievementEntry(BaseModel):
    title: str = Field(default="", max_length=200)
    date: str = Field(default="", max_length=100)
    description: str = Field(default="", max_length=1000)


class TrainingEntry(BaseModel):
    title: str = Field(default="", max_length=200)
    organization: str = Field(default="", max_length=200)
    date: str = Field(default="", max_length=100)
    description: str = Field(default="", max_length=1000)


class MasterProfile(BaseModel):
    personal: PersonalInfo = Field(default_factory=PersonalInfo)
    education: list[EducationEntry] = Field(default_factory=list, max_length=20)
    experience: list[ExperienceEntry] = Field(default_factory=list, max_length=30)
    projects: list[ProjectEntry] = Field(default_factory=list, max_length=30)
    skills: SkillsData = Field(default_factory=SkillsData)
    certifications: list[CertificationEntry] = Field(default_factory=list, max_length=30)
    achievements: list[AchievementEntry] = Field(default_factory=list, max_length=30)
    training_programs: list[TrainingEntry] = Field(default_factory=list, max_length=30)


class GenerateResumeRequest(BaseModel):
    jd_text: str = Field(..., min_length=10, max_length=50_000)
    title: Optional[str] = Field(default=None, max_length=200)


class CompileResumeRequest(BaseModel):
    latex_code: str = Field(..., min_length=10, max_length=100_000)
    resume_id: Optional[int] = None


class ResumeResponse(BaseModel):
    latex_code: str
    pdf_base64: Optional[str] = None
    page_count: Optional[int] = None
    compile_error: Optional[str] = None
    resume_id: Optional[int] = None
    title: Optional[str] = None


class ResumeSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    page_count: Optional[int] = None
    created_at: datetime
    updated_at: datetime


class ResumeDetail(ResumeSummary):
    jd_text: str
    latex_code: str
