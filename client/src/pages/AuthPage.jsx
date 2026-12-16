import { useState } from "react";
import { Boxes, ShieldCheck, Zap, Sparkles } from "lucide-react";
import { useAuth } from "../context/AuthContext.jsx";

const DEMO_ACCOUNTS = [
  { label: "Acme Admin", email: "admin@acme.demo", org: "Acme Hardware", role: "Admin" },
  { label: "Acme Staff", email: "staff@acme.demo", org: "Acme Hardware", role: "Staff" },
  { label: "Globex Admin", email: "admin@globex.demo", org: "Globex Medical", role: "Admin" },
  { label: "Globex Staff", email: "staff@globex.demo", org: "Globex Medical", role: "Staff" },
];

export default function AuthPage() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState("login");
  const [organizationName, setOrganizationName] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      if (mode === "login") {
        await login({ email, password });
      } else {
        await register({ organizationName, name, email, password });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDemoLogin(demoEmail) {
    setError("");
    setSubmitting(true);
    try {
      await login({ email: demoEmail, password: "Password123!" });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-950 flex items-center justify-center p-4">
      <div className="w-full max-w-5xl grid md:grid-cols-2 bg-white rounded-2xl shadow-2xl overflow-hidden">
        {/* Left Feature Column */}
        <div className="bg-slate-900 text-white p-8 md:p-10 flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-indigo-500/20 text-indigo-300 text-xs font-semibold mb-6">
              <Boxes className="w-4 h-4" />
              Multi-Tenant Real-Time Inventory
            </div>
            <h1 className="text-3xl font-bold tracking-tight mb-3">PulseStock</h1>
            <p className="text-slate-300 text-sm leading-relaxed mb-8">
              Collaborate on warehouse inventory with atomic stock protection, isolated organization
              rooms, and a whitelisted Gemini AI assistant.
            </p>

            <div className="space-y-4 text-sm">
              <div className="flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium text-white">Atomic Stock & Tenant Isolation</p>
                  <p className="text-slate-400 text-xs">
                    Zero negative stock under parallel load and strict organization scoping.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Zap className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium text-white">Live Socket.io Sync</p>
                  <p className="text-slate-400 text-xs">
                    Instant stock movements and low-stock alerts across every team screen.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Sparkles className="w-5 h-5 text-indigo-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium text-white">Safe Gemini Intent Assistant</p>
                  <p className="text-slate-400 text-xs">
                    Structured JSON intents validated against a strict backend query whitelist.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-8 pt-6 border-t border-slate-800">
            <p className="text-xs text-slate-400 mb-3 font-medium uppercase tracking-wider">
              Quick Demo Logins (after seed)
            </p>
            <div className="grid grid-cols-2 gap-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  disabled={submitting}
                  onClick={() => handleDemoLogin(acc.email)}
                  className="text-left px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 transition text-xs cursor-pointer disabled:opacity-50"
                >
                  <div className="font-semibold text-white">{acc.label}</div>
                  <div className="text-slate-400 text-[11px]">{acc.org}</div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right Form Column */}
        <div className="p-8 md:p-10 flex flex-col justify-center">
          <div className="flex gap-2 p-1 bg-slate-100 rounded-lg mb-6">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError("");
              }}
              className={`flex-1 py-2 text-sm font-medium rounded-md transition cursor-pointer ${
                mode === "login" ? "bg-white shadow text-slate-900" : "text-slate-600"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError("");
              }}
              className={`flex-1 py-2 text-sm font-medium rounded-md transition cursor-pointer ${
                mode === "register" ? "bg-white shadow text-slate-900" : "text-slate-600"
              }`}
            >
              Create Organization
            </button>
          </div>

          <h2 className="text-xl font-bold text-slate-900 mb-1">
            {mode === "login" ? "Welcome back" : "Register your organization"}
          </h2>
          <p className="text-sm text-slate-500 mb-6">
            {mode === "login"
              ? "Sign in with your team credentials or pick a demo account."
              : "Creates a new isolated workspace with you as Admin."}
          </p>

          {error && (
            <div className="mb-4 px-3.5 py-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "register" && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Organization Name
                  </label>
                  <input
                    type="text"
                    required
                    value={organizationName}
                    onChange={(e) => setOrganizationName(e.target.value)}
                    placeholder="e.g. Horizon Logistics"
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Your Name</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Jane Doe"
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition cursor-pointer disabled:opacity-50"
            >
              {submitting
                ? "Please wait..."
                : mode === "login"
                ? "Sign In"
                : "Create Organization & Sign In"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
