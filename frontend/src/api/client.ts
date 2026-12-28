const API_BASE = (import.meta.env.VITE_API_BASE_URL || "/api").replace(/\/+$/, "");

export interface User {
  id: number;
  name: string;
  email: string;
  has_profile: boolean;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export interface PersonalInfo {
  full_name: string;
  email: string;
  phone: string;
  location: string;
  linkedin_url: string;
  github_url: string;
  portfolio_url: string;
}

export interface EducationEntry {
  degree: string;
  institution: string;
  location: string;
  start_year: string;
  end_year: string;
  gpa: string;
  coursework: string;
}

export interface ExperienceEntry {
  job_title: string;
  company: string;
  location: string;
  dates: string;
  bullets: string[];
}

export interface ProjectEntry {
  title: string;
  tech_stack: string;
  link: string;
  dates: string;
  bullets: string[];
}

export interface SkillsData {
  languages: string;
  frameworks: string;
  tools: string;
  databases: string;
  other: string;
}

export interface CertificationEntry {
  title: string;
  issuer: string;
  date: string;
  description: string;
}

export interface AchievementEntry {
  title: string;
  date: string;
  description: string;
}

export interface TrainingEntry {
  title: string;
  organization: string;
  date: string;
  description: string;
}

export interface MasterProfile {
  personal: PersonalInfo;
  education: EducationEntry[];
  experience: ExperienceEntry[];
  projects: ProjectEntry[];
  skills: SkillsData;
  certifications: CertificationEntry[];
  achievements: AchievementEntry[];
  training_programs: TrainingEntry[];
}

export interface ResumeResponse {
  latex_code: string;
  pdf_base64: string | null;
  page_count: number | null;
  compile_error: string | null;
  resume_id?: number | null;
  title?: string | null;
}

export interface ResumeSummary {
  id: number;
  title: string;
  page_count: number | null;
  created_at: string;
  updated_at: string;
}

export interface ResumeDetail extends ResumeSummary {
  jd_text: string;
  latex_code: string;
}

function getToken(): string | null {
  return localStorage.getItem("token");
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers = new Headers(options.headers || {});
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (!(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (res.status === 401 && path !== "/auth/login" && path !== "/auth/register") {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    sessionStorage.setItem("authNotice", "Your session expired. Please sign in again.");
    window.dispatchEvent(new Event("auth:expired"));
    throw new Error("Session expired. Please log in again.");
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    let detail: string;
    if (typeof err.detail === "string") {
      detail = err.detail;
    } else if (err.detail && typeof err.detail === "object") {
      const msg = err.detail.message || "";
      const log = err.detail.log || "";
      detail = [msg, log].filter(Boolean).join("\n") || JSON.stringify(err.detail);
    } else {
      detail = res.statusText;
    }
    throw new Error(detail || "Request failed");
  }
  if (res.status === 204) {
    return undefined as T;
  }
  return res.json();
}

export const api = {
  register: (name: string, email: string, password: string) =>
    request<AuthResponse>("/auth/register", {
      method: "POST",
      body: JSON.stringify({ name, email, password }),
    }),

  login: (email: string, password: string) =>
    request<AuthResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),

  getProfile: () => request<MasterProfile>("/profile"),

  saveProfile: (profile: MasterProfile) =>
    request<MasterProfile>("/profile", {
      method: "PUT",
      body: JSON.stringify(profile),
    }),

  importProfileFromResume: (file: File) => {
    const formData = new FormData();
    formData.append("file", file);
    return request<MasterProfile>("/profile/import", {
      method: "POST",
      body: formData,
    });
  },

  parseJdFile: (file: File) => {
    const formData = new FormData();
    formData.append("file", file);
    return request<{ filename: string; jd_text: string }>("/jd/parse", {
      method: "POST",
      body: formData,
    });
  },

  generateResume: (jd_text: string, title?: string) =>
    request<ResumeResponse>("/resume/generate", {
      method: "POST",
      body: JSON.stringify({ jd_text, ...(title ? { title } : {}) }),
    }),

  compileResume: (latex_code: string, resume_id?: number | null) =>
    request<ResumeResponse>("/resume/compile", {
      method: "POST",
      body: JSON.stringify({ latex_code, ...(resume_id != null ? { resume_id } : {}) }),
    }),

  getResumeHistory: () => request<ResumeSummary[]>("/resume/history"),

  getResumeHistoryItem: (resumeId: number) =>
    request<ResumeDetail>(`/resume/history/${resumeId}`),

  deleteResumeHistoryItem: (resumeId: number) =>
    request<void>(`/resume/history/${resumeId}`, {
      method: "DELETE",
    }),
};
