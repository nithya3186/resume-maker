import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Plus, Save, Trash2, CheckCircle2, ArrowRight } from "lucide-react";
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
};

export function ProfilePage() {
  const [profile, setProfile] = useState<MasterProfile>(emptyProfile);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState("");
  const [error, setError] = useState("");
  const navigate = useNavigate();

  useEffect(() => {
    api
      .getProfile()
      .then((data) => setProfile(data))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    setToast("");
    try {
      await api.saveProfile(profile);
      setToast("Master Profile saved! You can now generate tailored resumes.");
      setTimeout(() => setToast(""), 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save profile");
    } finally {
      setSaving(false);
    }
  };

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
          <button
            type="button"
            onClick={() => navigate("/builder")}
            className="px-4 py-2 rounded-lg border border-slate-700 hover:border-emerald-500 text-sm font-medium text-slate-200 flex items-center gap-2 cursor-pointer"
          >
            Go to Builder
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        {toast && (
          <div className="mb-6 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-sm flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {toast}
          </div>
        )}
        {error && (
          <div className="mb-6 p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-sm">
            {error}
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-8">
          {/* Personal & Contact */}
          <section className="p-6 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
            <h2 className="text-lg font-semibold text-white">Personal & Contact</h2>
            <div className="grid sm:grid-cols-2 gap-4">
              {(
                [
                  ["full_name", "Full Name", "Jane Doe"],
                  ["email", "Email", "jane@example.com"],
                  ["phone", "Mobile Number", "+1 555-0199"],
                  ["location", "Location", "San Francisco, CA"],
                  ["linkedin_url", "LinkedIn URL", "https://linkedin.com/in/janedoe"],
                  ["github_url", "GitHub URL", "https://github.com/janedoe"],
                  ["portfolio_url", "Portfolio URL (Optional)", "https://janedoe.dev"],
                ] as const
              ).map(([key, label, placeholder]) => (
                <div key={key}>
                  <label className="block text-xs font-medium text-slate-400 mb-1">{label}</label>
                  <input
                    type="text"
                    value={profile.personal[key]}
                    onChange={(e) =>
                      setProfile({
                        ...profile,
                        personal: { ...profile.personal, [key]: e.target.value },
                      })
                    }
                    placeholder={placeholder}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white focus:outline-none focus:border-emerald-500"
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
                onClick={() =>
                  setProfile({
                    ...profile,
                    education: [
                      ...profile.education,
                      { degree: "", institution: "", location: "", start_year: "", end_year: "", gpa: "", coursework: "" },
                    ],
                  })
                }
                className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-emerald-400 flex items-center gap-1 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Add Education
              </button>
            </div>
            {profile.education.map((edu, idx) => (
              <div key={idx} className="p-4 rounded-lg bg-slate-950 border border-slate-800 space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-xs font-medium text-slate-400">Education #{idx + 1}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setProfile({ ...profile, education: profile.education.filter((_, i) => i !== idx) })
                    }
                    className="text-red-400 hover:text-red-300 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <input
                    placeholder="Degree (e.g. B.S. Computer Science)"
                    value={edu.degree}
                    onChange={(e) => {
                      const next = [...profile.education];
                      next[idx] = { ...edu, degree: e.target.value };
                      setProfile({ ...profile, education: next });
                    }}
                    className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white"
                  />
                  <input
                    placeholder="Institution"
                    value={edu.institution}
                    onChange={(e) => {
                      const next = [...profile.education];
                      next[idx] = { ...edu, institution: e.target.value };
                      setProfile({ ...profile, education: next });
                    }}
                    className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white"
                  />
                  <input
                    placeholder="Location"
                    value={edu.location}
                    onChange={(e) => {
                      const next = [...profile.education];
                      next[idx] = { ...edu, location: e.target.value };
                      setProfile({ ...profile, education: next });
                    }}
                    className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white"
                  />
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      placeholder="Start"
                      value={edu.start_year}
                      onChange={(e) => {
                        const next = [...profile.education];
                        next[idx] = { ...edu, start_year: e.target.value };
                        setProfile({ ...profile, education: next });
                      }}
                      className="px-2 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white"
                    />
                    <input
                      placeholder="End"
                      value={edu.end_year}
                      onChange={(e) => {
                        const next = [...profile.education];
                        next[idx] = { ...edu, end_year: e.target.value };
                        setProfile({ ...profile, education: next });
                      }}
                      className="px-2 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white"
                    />
                    <input
                      placeholder="GPA"
                      value={edu.gpa}
                      onChange={(e) => {
                        const next = [...profile.education];
                        next[idx] = { ...edu, gpa: e.target.value };
                        setProfile({ ...profile, education: next });
                      }}
                      className="px-2 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white"
                    />
                  </div>
                </div>
                <input
                  placeholder="Relevant Coursework (comma separated)"
                  value={edu.coursework}
                  onChange={(e) => {
                    const next = [...profile.education];
                    next[idx] = { ...edu, coursework: e.target.value };
                    setProfile({ ...profile, education: next });
                  }}
                  className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white"
                />
              </div>
            ))}
          </section>

          {/* Experience */}
          <section className="p-6 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-white">Experience</h2>
              <button
                type="button"
                onClick={() =>
                  setProfile({
                    ...profile,
                    experience: [
                      ...profile.experience,
                      { job_title: "", company: "", location: "", dates: "", bullets: [""] },
                    ],
                  })
                }
                className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-emerald-400 flex items-center gap-1 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Add Experience
              </button>
            </div>
            {profile.experience.map((exp, idx) => (
              <div key={idx} className="p-4 rounded-lg bg-slate-950 border border-slate-800 space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-xs font-medium text-slate-400">Experience #{idx + 1}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setProfile({ ...profile, experience: profile.experience.filter((_, i) => i !== idx) })
                    }
                    className="text-red-400 hover:text-red-300 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <input
                    placeholder="Job Title"
                    value={exp.job_title}
                    onChange={(e) => {
                      const next = [...profile.experience];
                      next[idx] = { ...exp, job_title: e.target.value };
                      setProfile({ ...profile, experience: next });
                    }}
                    className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white"
                  />
                  <input
                    placeholder="Company"
                    value={exp.company}
                    onChange={(e) => {
                      const next = [...profile.experience];
                      next[idx] = { ...exp, company: e.target.value };
                      setProfile({ ...profile, experience: next });
                    }}
                    className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white"
                  />
                  <input
                    placeholder="Location"
                    value={exp.location}
                    onChange={(e) => {
                      const next = [...profile.experience];
                      next[idx] = { ...exp, location: e.target.value };
                      setProfile({ ...profile, experience: next });
                    }}
                    className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white"
                  />
                  <input
                    placeholder="Dates (e.g. Jun 2023 - Present)"
                    value={exp.dates}
                    onChange={(e) => {
                      const next = [...profile.experience];
                      next[idx] = { ...exp, dates: e.target.value };
                      setProfile({ ...profile, experience: next });
                    }}
                    className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white"
                  />
                </div>
                <textarea
                  rows={3}
                  placeholder="Bullet points (one per line)"
                  value={exp.bullets.join("\n")}
                  onChange={(e) => {
                    const next = [...profile.experience];
                    next[idx] = { ...exp, bullets: e.target.value.split("\n") };
                    setProfile({ ...profile, experience: next });
                  }}
                  className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white"
                />
              </div>
            ))}
          </section>

          {/* Projects */}
          <section className="p-6 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-white">Projects</h2>
              <button
                type="button"
                onClick={() =>
                  setProfile({
                    ...profile,
                    projects: [
                      ...profile.projects,
                      { title: "", tech_stack: "", link: "", dates: "", bullets: [""] },
                    ],
                  })
                }
                className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-emerald-400 flex items-center gap-1 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Add Project
              </button>
            </div>
            {profile.projects.map((proj, idx) => (
              <div key={idx} className="p-4 rounded-lg bg-slate-950 border border-slate-800 space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-xs font-medium text-slate-400">Project #{idx + 1}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setProfile({ ...profile, projects: profile.projects.filter((_, i) => i !== idx) })
                    }
                    className="text-red-400 hover:text-red-300 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <input
                    placeholder="Project Title"
                    value={proj.title}
                    onChange={(e) => {
                      const next = [...profile.projects];
                      next[idx] = { ...proj, title: e.target.value };
                      setProfile({ ...profile, projects: next });
                    }}
                    className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white"
                  />
                  <input
                    placeholder="Tech Stack (e.g. React, FastAPI, PostgreSQL)"
                    value={proj.tech_stack}
                    onChange={(e) => {
                      const next = [...profile.projects];
                      next[idx] = { ...proj, tech_stack: e.target.value };
                      setProfile({ ...profile, projects: next });
                    }}
                    className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white"
                  />
                  <input
                    placeholder="Live / GitHub Link"
                    value={proj.link}
                    onChange={(e) => {
                      const next = [...profile.projects];
                      next[idx] = { ...proj, link: e.target.value };
                      setProfile({ ...profile, projects: next });
                    }}
                    className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white"
                  />
                  <input
                    placeholder="Dates"
                    value={proj.dates}
                    onChange={(e) => {
                      const next = [...profile.projects];
                      next[idx] = { ...proj, dates: e.target.value };
                      setProfile({ ...profile, projects: next });
                    }}
                    className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white"
                  />
                </div>
                <textarea
                  rows={3}
                  placeholder="Bullet points (one per line)"
                  value={proj.bullets.join("\n")}
                  onChange={(e) => {
                    const next = [...profile.projects];
                    next[idx] = { ...proj, bullets: e.target.value.split("\n") };
                    setProfile({ ...profile, projects: next });
                  }}
                  className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white"
                />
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
                  <label className="block text-xs font-medium text-slate-400 mb-1">{label}</label>
                  <input
                    type="text"
                    value={profile.skills[key]}
                    onChange={(e) =>
                      setProfile({
                        ...profile,
                        skills: { ...profile.skills, [key]: e.target.value },
                      })
                    }
                    placeholder={placeholder}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
                  />
                </div>
              ))}
            </div>
          </section>

          {/* Certifications */}
          <section className="p-6 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-white">Certifications & Achievements</h2>
              <button
                type="button"
                onClick={() =>
                  setProfile({
                    ...profile,
                    certifications: [
                      ...profile.certifications,
                      { title: "", issuer: "", date: "", description: "" },
                    ],
                  })
                }
                className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-emerald-400 flex items-center gap-1 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Add Entry
              </button>
            </div>
            {profile.certifications.map((cert, idx) => (
              <div key={idx} className="p-4 rounded-lg bg-slate-950 border border-slate-800 grid sm:grid-cols-4 gap-3 items-center">
                <input
                  placeholder="Title"
                  value={cert.title}
                  onChange={(e) => {
                    const next = [...profile.certifications];
                    next[idx] = { ...cert, title: e.target.value };
                    setProfile({ ...profile, certifications: next });
                  }}
                  className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white"
                />
                <input
                  placeholder="Issuer"
                  value={cert.issuer}
                  onChange={(e) => {
                    const next = [...profile.certifications];
                    next[idx] = { ...cert, issuer: e.target.value };
                    setProfile({ ...profile, certifications: next });
                  }}
                  className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white"
                />
                <input
                  placeholder="Date"
                  value={cert.date}
                  onChange={(e) => {
                    const next = [...profile.certifications];
                    next[idx] = { ...cert, date: e.target.value };
                    setProfile({ ...profile, certifications: next });
                  }}
                  className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white"
                />
                <div className="flex gap-2">
                  <input
                    placeholder="Details"
                    value={cert.description}
                    onChange={(e) => {
                      const next = [...profile.certifications];
                      next[idx] = { ...cert, description: e.target.value };
                      setProfile({ ...profile, certifications: next });
                    }}
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setProfile({
                        ...profile,
                        certifications: profile.certifications.filter((_, i) => i !== idx),
                      })
                    }
                    className="text-red-400 hover:text-red-300 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </section>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold flex items-center gap-2 cursor-pointer"
            >
              <Save className="h-4 w-4" />
              {saving ? "Saving..." : "Save Master Profile"}
            </button>
          </div>
        </form>
      </main>
    </div>
  );
}
