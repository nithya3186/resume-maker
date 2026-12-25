from datetime import datetime
from typing import Optional
from pydantic import BaseModel, ConfigDict, EmailStr, Field


class RegisterRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    email: EmailStr
    password: str = Field(..., min_length=6, max_length=128)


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
    full_name: str = ""
    email: str = ""
    phone: str = ""
    location: str = ""
    linkedin_url: str = ""
    github_url: str = ""
    portfolio_url: str = ""


class EducationEntry(BaseModel):
    degree: str = ""
    institution: str = ""
    location: str = ""
    start_year: str = ""
    end_year: str = ""
    gpa: str = ""
    coursework: str = ""


class ExperienceEntry(BaseModel):
    job_title: str = ""
    company: str = ""
    location: str = ""
    dates: str = ""
    bullets: list[str] = Field(default_factory=list)


class ProjectEntry(BaseModel):
    title: str = ""
    tech_stack: str = ""
    link: str = ""
    dates: str = ""
    bullets: list[str] = Field(default_factory=list)


class SkillsData(BaseModel):
    languages: str = ""
    frameworks: str = ""
    tools: str = ""
    databases: str = ""
    other: str = ""


class CertificationEntry(BaseModel):
    title: str = ""
    issuer: str = ""
    date: str = ""
    description: str = ""


class MasterProfile(BaseModel):
    personal: PersonalInfo = Field(default_factory=PersonalInfo)
    education: list[EducationEntry] = Field(default_factory=list)
    experience: list[ExperienceEntry] = Field(default_factory=list)
    projects: list[ProjectEntry] = Field(default_factory=list)
    skills: SkillsData = Field(default_factory=SkillsData)
    certifications: list[CertificationEntry] = Field(default_factory=list)


class GenerateResumeRequest(BaseModel):
    jd_text: str = Field(..., min_length=10)
    title: Optional[str] = Field(default=None, max_length=200)


class CompileResumeRequest(BaseModel):
    latex_code: str = Field(..., min_length=10)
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
