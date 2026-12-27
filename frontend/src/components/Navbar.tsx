import { Link, useLocation, useNavigate } from "react-router-dom";
import { FileText, LogOut, User as UserIcon, Sparkles } from "lucide-react";
import { useAuth } from "../context/AuthContext";

export function Navbar() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate("/");
  };

  return (
    <header className="h-14 border-b border-slate-800 bg-slate-900/95 px-4 flex items-center justify-between">
      <Link to={user ? "/builder" : "/"} className="flex items-center gap-2 font-semibold text-white">
        <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white">
          <FileText className="h-4 w-4" />
        </span>
        <span>ResumeTex</span>
      </Link>

      <nav className="flex items-center gap-3">
        {user ? (
          <>
            <Link
              to="/builder"
              className={`px-3 py-1.5 rounded-md text-sm font-medium flex items-center gap-1.5 transition ${
                location.pathname === "/builder"
                  ? "bg-emerald-600/20 text-emerald-400"
                  : "text-slate-300 hover:text-white hover:bg-slate-800"
              }`}
            >
              <Sparkles className="h-4 w-4" />
              Builder
            </Link>
            <Link
              to="/profile"
              className={`px-3 py-1.5 rounded-md text-sm font-medium flex items-center gap-1.5 transition ${
                location.pathname === "/profile"
                  ? "bg-emerald-600/20 text-emerald-400"
                  : "text-slate-300 hover:text-white hover:bg-slate-800"
              }`}
            >
              <UserIcon className="h-4 w-4" />
              Master Profile
            </Link>
            <span
              className="hidden sm:inline text-xs text-slate-400 border-l border-slate-700 pl-3 max-w-[160px] truncate"
              title={user.email}
            >
              {user.name}
            </span>
            <button
              onClick={handleLogout}
              className="px-3 py-1.5 rounded-md text-sm font-medium text-slate-300 hover:text-white hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              Logout
            </button>
          </>
        ) : (
          <>
            <Link to="/login" className="px-3 py-1.5 text-sm font-medium text-slate-300 hover:text-white">
              Login
            </Link>
            <Link
              to="/register"
              className="px-4 py-1.5 rounded-md text-sm font-medium bg-emerald-600 hover:bg-emerald-500 text-white"
            >
              Get Started
            </Link>
          </>
        )}
      </nav>
    </header>
  );
}
