import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Plus, Save, Trash2, CheckCircle2, ArrowRight, Upload, Loader2 } from "lucide-react";
import { api, MasterProfile } from "../api/client";
import { Navbar } from "../components/Navbar";

const emptyProfile: MasterProfile = {
  personal: {
    full_name: "",
    email: "",
    phone: "",
    location: "",
    linkedin_url: "",
    github_url: "",
    portfolio_url: "",
  },
  education: [],
  experience: [],
  projects: [],
  skills: {
    languages: "",
    frameworks: "",
    tools: "",
    databases: "",
    other: "",
  },
  certifications: [],
  achievements: [],
  training_programs: [],
};

const INPUT_CLASS =
  "w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-emerald-500";
const PERSONAL_INPUT_CLASS =
  "w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white focus:outline-none focus:border-emerald-500";
const LABEL_CLASS = "block text-xs font-medium text-slate-400 mb-1";

function isValidOptionalUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function ProfilePage() {
  const [profile, setProfile] = useState<MasterProfile>(emptyProfile);
  const [savedSnapshot, setSavedSnapshot] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [toast, setToast] = useState("");
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const formRef = useRef<HTMLFormElement>(null);
  const fullNameInputRef = useRef<HTMLInputElement>(null);
  const nextKeyRef = useRef(1);
  const keysRef = useRef<{
    education: number[];
    experience: number[];
    projects: number[];
    certifications: number[];
    achievements: number[];
    training_programs: number[];
  }>({
    education: [],
    experience: [],
    projects: [],
    certifications: [],
    achievements: [],
    training_programs: [],
  });

  const makeKey = () => nextKeyRef.current++;

  useEffect(() => {
    api
      .getProfile()
      .then((data) => {
        keysRef.current = {
          education: data.education.map(() => makeKey()),
          experience: data.experience.map(() => makeKey()),
          projects: data.projects.map(() => makeKey()),
          certifications: data.certifications.map(() => makeKey()),
          achievements: (data.achievements || []).map(() => makeKey()),
          training_programs: (data.training_programs || []).map(() => makeKey()),
        };
        setProfile(data);
        setSavedSnapshot(JSON.stringify(data));
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const isDirty = savedSnapshot !== "" && JSON.stringify(profile) !== savedSnapshot;

  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

  const hasContent = (obj: object): boolean =>
    Object.values(obj).some((val) =>
      Array.isArray(val) ? val.some((item) => String(item).trim() !== "") : String(val ?? "").trim() !== ""
    );

  const confirmRemove = (label: string, entry: object, onRemove: () => void) => {
    if (hasContent(entry) && !window.confirm(`Remove ${label}? This will discard its contents.`)) {
      return;
    }
    onRemove();
  };

  const validateAndCleanProfile = (): { cleaned?: MasterProfile; error?: string } => {
    if (!profile.personal.full_name.trim()) {
      fullNameInputRef.current?.focus();
      return { error: "Full Name is required before saving your Master Profile." };
    }

    const emailTrimmed = profile.personal.email.trim();
    if (emailTrimmed && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed)) {
      return { error: "Please enter a valid email address (or leave it blank)." };
    }

    const urlChecks: Array<[string, string]> = [
      ["LinkedIn URL", profile.personal.linkedin_url],
      ["GitHub URL", profile.personal.github_url],
      ["Portfolio URL", profile.personal.portfolio_url],
      ...profile.projects.map(
        (proj, idx): [string, string] => [`Project #${idx + 1} Link`, proj.link]
      ),
    ];
    for (const [label, value] of urlChecks) {
      if (!isValidOptionalUrl(value)) {
        return {
          error: `${label} must be a valid URL starting with https:// or http:// (or leave it blank).`,
        };
      }
    }

    const cleaned: MasterProfile = {
      ...profile,
      personal: {
        full_name: profile.personal.full_name.trim(),
        email: profile.personal.email.trim(),
        phone: profile.personal.phone.trim(),
        location: profile.personal.location.trim(),
        linkedin_url: profile.personal.linkedin_url.trim(),
        github_url: profile.personal.github_url.trim(),
        portfolio_url: profile.personal.portfolio_url.trim(),
      },
      experience: profile.experience.map((exp) => ({
        ...exp,
        bullets: exp.bullets.map((b) => b.trim()).filter(Boolean),
      })),
      projects: profile.projects.map((proj) => ({
        ...proj,
        bullets: proj.bullets.map((b) => b.trim()).filter(Boolean),
      })),
    };
    return { cleaned };
  };

  const saveProfile = async (redirectToBuilder = false) => {
    setError("");
    setToast("");
    const { cleaned, error: validationError } = validateAndCleanProfile();
    if (validationError || !cleaned) {
      setError(validationError || "Please check your profile fields.");
      return;
    }

    setSaving(true);
    try {
      await api.saveProfile(cleaned);
      setProfile(cleaned);
      setSavedSnapshot(JSON.stringify(cleaned));
      if (redirectToBuilder) {
        navigate("/builder");
        return;
      }
      setToast("Master Profile saved! You can now generate tailored resumes.");
      setTimeout(() => setToast(""), 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save profile");
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveProfile(false);
  };

  const handleImportResume = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setImporting(true);
    setError("");
    setToast("");
    try {
      const imported = await api.importProfileFromResume(file);
      keysRef.current = {
        education: imported.education.map(() => makeKey()),
        experience: imported.experience.map(() => makeKey()),
        projects: imported.projects.map(() => makeKey()),
        certifications: imported.certifications.map(() => makeKey()),
        achievements: (imported.achievements || []).map(() => makeKey()),
        training_programs: (imported.training_programs || []).map(() => makeKey()),
      };
      setProfile(imported);
      setToast("Resume imported! Review the auto-filled fields below and click Save Master Profile.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to import resume");
    } finally {
      setImporting(false);
    }
  };

  const statusBanner = (
    <>
      {toast && (
        <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-sm flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {toast}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-sm">
          {error}
        </div>
      )}
    </>
  );

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-300">
        <Navbar />
        <div className="p-12 text-center">Loading your Master Profile...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <Navbar />
      <main className="max-w-4xl mx-auto px-4 py-8">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-bold text-white">Master Profile</h1>
            <p className="text-sm text-slate-400">
              Fill this once. The AI agent will strictly use only these facts when tailoring resumes.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => formRef.current?.requestSubmit()}
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-sm font-semibold text-white flex items-center gap-2 cursor-pointer"
            >
              <Save className="h-4 w-4" />
              {saving ? "Saving..." : "Save"}
            </button>
            <button
              type="button"
              onClick={() => navigate("/builder")}
              className="px-4 py-2 rounded-lg border border-slate-700 hover:border-emerald-500 text-sm font-medium text-slate-200 flex items-center gap-2 cursor-pointer"
            >
              Go to Builder
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {(toast || error) && <div className="mb-6 space-y-3">{statusBanner}</div>}

        <div className="mb-6 p-4 rounded-xl bg-slate-900/80 border border-dashed border-emerald-500/40 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-white">Auto-fill from Existing Resume</h2>
            <p className="text-xs text-slate-400">
              Upload your current resume (.pdf, .docx, .txt) to pre-fill all fields automatically.
            </p>
          </div>
          <label className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white flex items-center gap-2 cursor-pointer transition">
            {importing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            {importing ? "Importing..." : "Import Resume"}
            <input
              type="file"
              accept=".pdf,.docx,.txt,.md"
              onChange={handleImportResume}
              disabled={importing}
              className="hidden"
            />
          </label>
        </div>

        <form ref={formRef} onSubmit={handleSave} className="space-y-8" noValidate>
          {/* Personal & Contact */}
          <section className="p-6 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
            <h2 className="text-lg font-semibold text-white">Personal & Contact</h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="personal-full-name" className={LABEL_CLASS}>
                  Full Name <span className="text-red-400">*</span>
                </label>
                <input
                  id="personal-full-name"
                  ref={fullNameInputRef}
                  type="text"
                  required
                  maxLength={200}
                  value={profile.personal.full_name}
                  onChange={(e) =>
                    setProfile({
                      ...profile,
                      personal: { ...profile.personal, full_name: e.target.value },
                    })
                  }
                  placeholder="Jane Doe"
                  className={PERSONAL_INPUT_CLASS}
                />
              </div>
              <div>
                <label htmlFor="personal-email" className={LABEL_CLASS}>Email</label>
                <input
                  id="personal-email"
                  type="email"
                  maxLength={255}
                  value={profile.personal.email}
                  onChange={(e) =>
                    setProfile({
                      ...profile,
                      personal: { ...profile.personal, email: e.target.value },
                    })
                  }
                  placeholder="jane@example.com"
                  className={PERSONAL_INPUT_CLASS}
                />
              </div>
              <div>
                <label htmlFor="personal-phone" className={LABEL_CLASS}>Mobile Number</label>
                <input
                  id="personal-phone"
                  type="tel"
                  maxLength={50}
                  value={profile.personal.phone}
                  onChange={(e) =>
                    setProfile({
                      ...profile,
                      personal: { ...profile.personal, phone: e.target.value },
                    })
                  }
                  placeholder="+1 555-0199"
                  className={PERSONAL_INPUT_CLASS}
                />
              </div>
              <div>
                <label htmlFor="personal-location" className={LABEL_CLASS}>Location</label>
                <input
                  id="personal-location"
                  type="text"
                  maxLength={200}
                  value={profile.personal.location}
                  onChange={(e) =>
                    setProfile({
                      ...profile,
                      personal: { ...profile.personal, location: e.target.value },
                    })
                  }
                  placeholder="San Francisco, CA"
                  className={PERSONAL_INPUT_CLASS}
                />
              </div>
              {(
                [
                  ["linkedin_url", "LinkedIn URL", "https://linkedin.com/in/janedoe"],
                  ["github_url", "GitHub URL", "https://github.com/janedoe"],
                  ["portfolio_url", "Portfolio URL (Optional)", "https://janedoe.dev"],
                ] as const
              ).map(([key, label, placeholder]) => (
                <div key={key}>
                  <label htmlFor={`personal-${key}`} className={LABEL_CLASS}>{label}</label>
                  <input
                    id={`personal-${key}`}
                    type="url"
                    maxLength={500}
                    value={profile.personal[key]}
                    onChange={(e) =>
                      setProfile({
                        ...profile,
                        personal: { ...profile.personal, [key]: e.target.value },
                      })
                    }
                    placeholder={placeholder}
                    className={PERSONAL_INPUT_CLASS}
                  />
                </div>
              ))}
            </div>
          </section>

          {/* Education */}
          <section className="p-6 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-white">Education</h2>
              <button
                type="button"
                onClick={() => {
                  keysRef.current.education.push(makeKey());
                  setProfile({
                    ...profile,
                    education: [
                      ...profile.education,
                      { degree: "", institution: "", location: "", start_year: "", end_year: "", gpa: "", coursework: "" },
                    ],
                  });
                }}
                className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-emerald-400 flex items-center gap-1 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Add Education
              </button>
            </div>
            {profile.education.length === 0 && (
              <p className="text-xs text-slate-500">No education entries added yet — click Add Education.</p>
            )}
            {profile.education.map((edu, idx) => (
              <div
                key={keysRef.current.education[idx] ?? `edu-${idx}`}
                className="p-4 rounded-lg bg-slate-950 border border-slate-800 space-y-3"
              >
                <div className="flex justify-between items-center">
                  <span className="text-xs font-medium text-slate-400">Education #{idx + 1}</span>
                  <button
                    type="button"
                    aria-label={`Remove Education #${idx + 1}`}
                    onClick={() =>
                      confirmRemove(`Education #${idx + 1}`, edu, () => {
                        keysRef.current.education = keysRef.current.education.filter((_, i) => i !== idx);
                        setProfile({ ...profile, education: profile.education.filter((_, i) => i !== idx) });
                      })
                    }
                    className="text-red-400 hover:text-red-300 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className={LABEL_CLASS}>Degree</label>
                    <input
                      placeholder="B.S. Computer Science"
                      maxLength={200}
                      value={edu.degree}
                      onChange={(e) => {
                        const next = [...profile.education];
                        next[idx] = { ...edu, degree: e.target.value };
                        setProfile({ ...profile, education: next });
                      }}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Institution</label>
                    <input
                      placeholder="University Name"
                      maxLength={200}
                      value={edu.institution}
                      onChange={(e) => {
                        const next = [...profile.education];
                        next[idx] = { ...edu, institution: e.target.value };
                        setProfile({ ...profile, education: next });
                      }}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Location</label>
                    <input
                      placeholder="City, State"
                      maxLength={200}
                      value={edu.location}
                      onChange={(e) => {
                        const next = [...profile.education];
                        next[idx] = { ...edu, location: e.target.value };
                        setProfile({ ...profile, education: next });
                      }}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className={LABEL_CLASS}>Start</label>
                      <input
                        placeholder="2020"
                        maxLength={32}
                        value={edu.start_year}
                        onChange={(e) => {
                          const next = [...profile.education];
                          next[idx] = { ...edu, start_year: e.target.value };
                          setProfile({ ...profile, education: next });
                        }}
                        className="w-full px-2 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>End</label>
                      <input
                        placeholder="2024"
                        maxLength={32}
                        value={edu.end_year}
                        onChange={(e) => {
                          const next = [...profile.education];
                          next[idx] = { ...edu, end_year: e.target.value };
                          setProfile({ ...profile, education: next });
                        }}
                        className="w-full px-2 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>GPA</label>
                      <input
                        placeholder="3.8/4.0"
                        maxLength={32}
                        value={edu.gpa}
                        onChange={(e) => {
                          const next = [...profile.education];
                          next[idx] = { ...edu, gpa: e.target.value };
                          setProfile({ ...profile, education: next });
                        }}
                        className="w-full px-2 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>
                </div>
                <div>
                  <label className={LABEL_CLASS}>Relevant Coursework (comma separated)</label>
                  <input
                    placeholder="Data Structures, Algorithms, Databases"
                    maxLength={1000}
                    value={edu.coursework}
                    onChange={(e) => {
                      const next = [...profile.education];
                      next[idx] = { ...edu, coursework: e.target.value };
                      setProfile({ ...profile, education: next });
                    }}
                    className={INPUT_CLASS}
                  />
                </div>
              </div>
            ))}
          </section>

          {/* Experience */}
          <section className="p-6 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-white">Experience</h2>
              <button
                type="button"
                onClick={() => {
                  keysRef.current.experience.push(makeKey());
                  setProfile({
                    ...profile,
                    experience: [
                      ...profile.experience,
                      { job_title: "", company: "", location: "", dates: "", bullets: [""] },
                    ],
                  });
                }}
                className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-emerald-400 flex items-center gap-1 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Add Experience
              </button>
            </div>
            {profile.experience.length === 0 && (
              <p className="text-xs text-slate-500">No experience entries added yet — click Add Experience.</p>
            )}
            {profile.experience.map((exp, idx) => (
              <div
                key={keysRef.current.experience[idx] ?? `exp-${idx}`}
                className="p-4 rounded-lg bg-slate-950 border border-slate-800 space-y-3"
              >
                <div className="flex justify-between items-center">
                  <span className="text-xs font-medium text-slate-400">Experience #{idx + 1}</span>
                  <button
                    type="button"
                    aria-label={`Remove Experience #${idx + 1}`}
                    onClick={() =>
                      confirmRemove(`Experience #${idx + 1}`, exp, () => {
                        keysRef.current.experience = keysRef.current.experience.filter((_, i) => i !== idx);
                        setProfile({ ...profile, experience: profile.experience.filter((_, i) => i !== idx) });
                      })
                    }
                    className="text-red-400 hover:text-red-300 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className={LABEL_CLASS}>Job Title</label>
                    <input
                      placeholder="Software Engineer"
                      maxLength={200}
                      value={exp.job_title}
                      onChange={(e) => {
                        const next = [...profile.experience];
                        next[idx] = { ...exp, job_title: e.target.value };
                        setProfile({ ...profile, experience: next });
                      }}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Company</label>
                    <input
                      placeholder="Acme Corp"
                      maxLength={200}
                      value={exp.company}
                      onChange={(e) => {
                        const next = [...profile.experience];
                        next[idx] = { ...exp, company: e.target.value };
                        setProfile({ ...profile, experience: next });
                      }}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Location</label>
                    <input
                      placeholder="Remote / NYC"
                      maxLength={200}
                      value={exp.location}
                      onChange={(e) => {
                        const next = [...profile.experience];
                        next[idx] = { ...exp, location: e.target.value };
                        setProfile({ ...profile, experience: next });
                      }}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Dates</label>
                    <input
                      placeholder="Jun 2023 - Present"
                      maxLength={100}
                      value={exp.dates}
                      onChange={(e) => {
                        const next = [...profile.experience];
                        next[idx] = { ...exp, dates: e.target.value };
                        setProfile({ ...profile, experience: next });
                      }}
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
                <div>
                  <label className={LABEL_CLASS}>Bullet Points (one per line; blank lines removed on save)</label>
                  <textarea
                    rows={3}
                    placeholder="Built REST APIs serving 10k req/min..."
                    value={exp.bullets.join("\n")}
                    onChange={(e) => {
                      const next = [...profile.experience];
                      next[idx] = { ...exp, bullets: e.target.value.split("\n") };
                      setProfile({ ...profile, experience: next });
                    }}
                    className={INPUT_CLASS}
                  />
                </div>
              </div>
            ))}
          </section>

          {/* Projects */}
          <section className="p-6 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-white">Projects</h2>
              <button
                type="button"
                onClick={() => {
                  keysRef.current.projects.push(makeKey());
                  setProfile({
                    ...profile,
                    projects: [
                      ...profile.projects,
                      { title: "", tech_stack: "", link: "", dates: "", bullets: [""] },
                    ],
                  });
                }}
                className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-emerald-400 flex items-center gap-1 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Add Project
              </button>
            </div>
            {profile.projects.length === 0 && (
              <p className="text-xs text-slate-500">No projects added yet — click Add Project.</p>
            )}
            {profile.projects.map((proj, idx) => (
              <div
                key={keysRef.current.projects[idx] ?? `proj-${idx}`}
                className="p-4 rounded-lg bg-slate-950 border border-slate-800 space-y-3"
              >
                <div className="flex justify-between items-center">
                  <span className="text-xs font-medium text-slate-400">Project #{idx + 1}</span>
                  <button
                    type="button"
                    aria-label={`Remove Project #${idx + 1}`}
                    onClick={() =>
                      confirmRemove(`Project #${idx + 1}`, proj, () => {
                        keysRef.current.projects = keysRef.current.projects.filter((_, i) => i !== idx);
                        setProfile({ ...profile, projects: profile.projects.filter((_, i) => i !== idx) });
                      })
                    }
                    className="text-red-400 hover:text-red-300 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className={LABEL_CLASS}>Project Title</label>
                    <input
                      placeholder="ResumeTex"
                      maxLength={200}
                      value={proj.title}
                      onChange={(e) => {
                        const next = [...profile.projects];
                        next[idx] = { ...proj, title: e.target.value };
                        setProfile({ ...profile, projects: next });
                      }}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Tech Stack</label>
                    <input
                      placeholder="React, FastAPI, PostgreSQL"
                      maxLength={500}
                      value={proj.tech_stack}
                      onChange={(e) => {
                        const next = [...profile.projects];
                        next[idx] = { ...proj, tech_stack: e.target.value };
                        setProfile({ ...profile, projects: next });
                      }}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Live / GitHub Link</label>
                    <input
                      type="url"
                      placeholder="https://github.com/you/project"
                      maxLength={500}
                      value={proj.link}
                      onChange={(e) => {
                        const next = [...profile.projects];
                        next[idx] = { ...proj, link: e.target.value };
                        setProfile({ ...profile, projects: next });
                      }}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Dates</label>
                    <input
                      placeholder="Jan 2024 - Mar 2024"
                      maxLength={100}
                      value={proj.dates}
                      onChange={(e) => {
                        const next = [...profile.projects];
                        next[idx] = { ...proj, dates: e.target.value };
                        setProfile({ ...profile, projects: next });
                      }}
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
                <div>
                  <label className={LABEL_CLASS}>Bullet Points (one per line; blank lines removed on save)</label>
                  <textarea
                    rows={3}
                    placeholder="Designed real-time LaTeX preview..."
                    value={proj.bullets.join("\n")}
                    onChange={(e) => {
                      const next = [...profile.projects];
                      next[idx] = { ...proj, bullets: e.target.value.split("\n") };
                      setProfile({ ...profile, projects: next });
                    }}
                    className={INPUT_CLASS}
                  />
                </div>
              </div>
            ))}
          </section>

          {/* Skills */}
          <section className="p-6 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
            <h2 className="text-lg font-semibold text-white">Skills</h2>
            <div className="grid sm:grid-cols-2 gap-4">
              {(
                [
                  ["languages", "Languages", "Python, TypeScript, SQL"],
                  ["frameworks", "Frameworks", "React, FastAPI, Next.js"],
                  ["tools", "Tools", "Docker, Git, GitHub Actions"],
                  ["databases", "Databases", "PostgreSQL, Redis"],
                  ["other", "Other", "REST APIs, System Design"],
                ] as const
              ).map(([key, label, placeholder]) => (
                <div key={key}>
                  <label htmlFor={`skills-${key}`} className={LABEL_CLASS}>{label}</label>
                  <input
                    id={`skills-${key}`}
                    type="text"
                    maxLength={1000}
                    value={profile.skills[key]}
                    onChange={(e) =>
                      setProfile({
                        ...profile,
                        skills: { ...profile.skills, [key]: e.target.value },
                      })
                    }
                    placeholder={placeholder}
                    className={PERSONAL_INPUT_CLASS}
                  />
                </div>
              ))}
            </div>
          </section>

          {/* Certifications */}
          <section className="p-6 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-white">Certifications</h2>
              <button
                type="button"
                onClick={() => {
                  keysRef.current.certifications.push(makeKey());
                  setProfile({
                    ...profile,
                    certifications: [
                      ...profile.certifications,
                      { title: "", issuer: "", date: "", description: "" },
                    ],
                  });
                }}
                className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-emerald-400 flex items-center gap-1 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Add Entry
              </button>
            </div>
            {profile.certifications.length === 0 && (
              <p className="text-xs text-slate-500">No certifications or achievements added yet — click Add Entry.</p>
            )}
            {profile.certifications.map((cert, idx) => (
              <div
                key={keysRef.current.certifications[idx] ?? `cert-${idx}`}
                className="p-4 rounded-lg bg-slate-950 border border-slate-800 space-y-3"
              >
                <div className="flex justify-between items-center">
                  <span className="text-xs font-medium text-slate-400">Entry #{idx + 1}</span>
                  <button
                    type="button"
                    aria-label={`Remove Certification #${idx + 1}`}
                    onClick={() =>
                      confirmRemove(`Certification #${idx + 1}`, cert, () => {
                        keysRef.current.certifications = keysRef.current.certifications.filter((_, i) => i !== idx);
                        setProfile({
                          ...profile,
                          certifications: profile.certifications.filter((_, i) => i !== idx),
                        });
                      })
                    }
                    className="text-red-400 hover:text-red-300 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <div className="grid sm:grid-cols-4 gap-3">
                  <div>
                    <label className={LABEL_CLASS}>Title</label>
                    <input
                      placeholder="AWS Certified"
                      maxLength={200}
                      value={cert.title}
                      onChange={(e) => {
                        const next = [...profile.certifications];
                        next[idx] = { ...cert, title: e.target.value };
                        setProfile({ ...profile, certifications: next });
                      }}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Issuer</label>
                    <input
                      placeholder="Amazon"
                      maxLength={200}
                      value={cert.issuer}
                      onChange={(e) => {
                        const next = [...profile.certifications];
                        next[idx] = { ...cert, issuer: e.target.value };
                        setProfile({ ...profile, certifications: next });
                      }}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Date</label>
                    <input
                      placeholder="2025"
                      maxLength={100}
                      value={cert.date}
                      onChange={(e) => {
                        const next = [...profile.certifications];
                        next[idx] = { ...cert, date: e.target.value };
                        setProfile({ ...profile, certifications: next });
                      }}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Details</label>
                    <input
                      placeholder="Credential ID or notes"
                      maxLength={1000}
                      value={cert.description}
                      onChange={(e) => {
                        const next = [...profile.certifications];
                        next[idx] = { ...cert, description: e.target.value };
                        setProfile({ ...profile, certifications: next });
                      }}
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
              </div>
            ))}
          </section>

          {/* Achievements */}
          <section className="p-6 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-white">Achievements</h2>
              <button
                type="button"
                onClick={() => {
                  keysRef.current.achievements.push(makeKey());
                  setProfile({
                    ...profile,
                    achievements: [...(profile.achievements || []), { title: "", date: "", description: "" }],
                  });
                }}
                className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-emerald-400 flex items-center gap-1 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Add Achievement
              </button>
            </div>
            {(profile.achievements || []).map((ach, idx) => (
              <div key={keysRef.current.achievements[idx] ?? idx} className="p-4 rounded-lg bg-slate-950 border border-slate-800 space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-xs font-medium text-slate-400">Achievement #{idx + 1}</span>
                  <button
                    type="button"
                    onClick={() => {
                      keysRef.current.achievements.splice(idx, 1);
                      setProfile({
                        ...profile,
                        achievements: (profile.achievements || []).filter((_, i) => i !== idx),
                      });
                    }}
                    className="text-red-400 hover:text-red-300 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <div className="grid sm:grid-cols-3 gap-3">
                  <div>
                    <label className={LABEL_CLASS}>Title</label>
                    <input
                      placeholder="1st Place Winner, Hackathon"
                      maxLength={200}
                      value={ach.title}
                      onChange={(e) => {
                        const next = [...(profile.achievements || [])];
                        next[idx] = { ...ach, title: e.target.value };
                        setProfile({ ...profile, achievements: next });
                      }}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Date</label>
                    <input
                      placeholder="2025"
                      maxLength={100}
                      value={ach.date}
                      onChange={(e) => {
                        const next = [...(profile.achievements || [])];
                        next[idx] = { ...ach, date: e.target.value };
                        setProfile({ ...profile, achievements: next });
                      }}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Description</label>
                    <input
                      placeholder="Selected among top 100+ teams"
                      maxLength={1000}
                      value={ach.description}
                      onChange={(e) => {
                        const next = [...(profile.achievements || [])];
                        next[idx] = { ...ach, description: e.target.value };
                        setProfile({ ...profile, achievements: next });
                      }}
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
              </div>
            ))}
          </section>

          {/* Training & Programs */}
          <section className="p-6 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-white">Training & Programs</h2>
              <button
                type="button"
                onClick={() => {
                  keysRef.current.training_programs.push(makeKey());
                  setProfile({
                    ...profile,
                    training_programs: [
                      ...(profile.training_programs || []),
                      { title: "", organization: "", date: "", description: "" },
                    ],
                  });
                }}
                className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-emerald-400 flex items-center gap-1 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Add Training
              </button>
            </div>
            {(profile.training_programs || []).map((tr, idx) => (
              <div key={keysRef.current.training_programs[idx] ?? idx} className="p-4 rounded-lg bg-slate-950 border border-slate-800 space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-xs font-medium text-slate-400">Training #{idx + 1}</span>
                  <button
                    type="button"
                    onClick={() => {
                      keysRef.current.training_programs.splice(idx, 1);
                      setProfile({
                        ...profile,
                        training_programs: (profile.training_programs || []).filter((_, i) => i !== idx),
                      });
                    }}
                    className="text-red-400 hover:text-red-300 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className={LABEL_CLASS}>Program Title</label>
                    <input
                      placeholder="Full-Stack Web Development Bootcamp"
                      maxLength={200}
                      value={tr.title}
                      onChange={(e) => {
                        const next = [...(profile.training_programs || [])];
                        next[idx] = { ...tr, title: e.target.value };
                        setProfile({ ...profile, training_programs: next });
                      }}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Organization</label>
                    <input
                      placeholder="Google / Coursera / University"
                      maxLength={200}
                      value={tr.organization}
                      onChange={(e) => {
                        const next = [...(profile.training_programs || [])];
                        next[idx] = { ...tr, organization: e.target.value };
                        setProfile({ ...profile, training_programs: next });
                      }}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Date</label>
                    <input
                      placeholder="Summer 2025"
                      maxLength={100}
                      value={tr.date}
                      onChange={(e) => {
                        const next = [...(profile.training_programs || [])];
                        next[idx] = { ...tr, date: e.target.value };
                        setProfile({ ...profile, training_programs: next });
                      }}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Details</label>
                    <input
                      placeholder="Key topics or outcomes"
                      maxLength={1000}
                      value={tr.description}
                      onChange={(e) => {
                        const next = [...(profile.training_programs || [])];
                        next[idx] = { ...tr, description: e.target.value };
                        setProfile({ ...profile, training_programs: next });
                      }}
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
              </div>
            ))}
          </section>

          <div className="space-y-3">
            {statusBanner}
            <div className="flex flex-wrap justify-end gap-3">
              <button
                type="submit"
                disabled={saving}
                className="px-6 py-3 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white font-semibold flex items-center gap-2 cursor-pointer"
              >
                <Save className="h-4 w-4" />
                {saving ? "Saving..." : "Save Master Profile"}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => saveProfile(true)}
                className="px-6 py-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold flex items-center gap-2 cursor-pointer"
              >
                {saving ? "Saving..." : "Save & Go to Builder"}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </form>
      </main>
    </div>
  );
}
