import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AlertCircle, ChevronRight, Eye, EyeOff, Lock, Mail } from "lucide-react";
import AuthPageShell from "../../components/public/AuthPageShell";
import { setUser } from "../../slices/authSlice";
import { useAppDispatch, useAppSelector } from "../../store/store";
import api from "../../services/api";

const AUTH_IMAGE = "/assets/hero/hero-home-02.webp";

const destinationFor = (account, requestedFrom) =>
  account?.isVerified === false
    ? "/verify-email"
    : (requestedFrom === "/verify-email" ? "/account" : requestedFrom) ||
      (account?.role === "courier"
        ? "/courier"
        : account?.role === "pickupStaff"
          ? "/pickup"
          : ["admin", "superAdmin"].includes(account?.role)
            ? "/admin"
            : "/");

function GoogleIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="currentColor"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
        className="text-[#4285F4]"
      />
      <path
        fill="currentColor"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        className="text-[#34A853]"
      />
      <path
        fill="currentColor"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"
        className="text-[#FBBC05]"
      />
      <path
        fill="currentColor"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
        className="text-[#EA4335]"
      />
    </svg>
  );
}

export default function LoginPage() {
  // * Declarations
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAppSelector((state) => state.auth);
  // * Requested return path.
  const requestedFrom = location.state?.from?.pathname;

  // * Sign-in credentials, password visibility and request feedback.
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(
    new URLSearchParams(location.search).get("google") === "failed"
      ? "Google sign-in could not be completed. Sign in with your original method or recover your account."
      : "",
  );

  // ! Redirect authenticated users to their most relevant destination.
  useEffect(() => {
    if (user) navigate(destinationFor(user, requestedFrom), { replace: true });
  }, [navigate, requestedFrom, user]);

  // ? Standard email-password login flow.
  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      const response = await api.post("/auth/login", { email, password });
      const account = response.data.data;
      dispatch(setUser(account));
      navigate(destinationFor(account, requestedFrom), { replace: true });
    } catch (err) {
      setError(err.response?.data?.message || "Login failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  // ? OAuth login stays server-driven.
  const handleGoogleLogin = () => {
    window.location.href = "/api/v1/auth/google";
  };

  return (
    <AuthPageShell
      eyebrow="Sign in securely"
      title="Welcome back to Nriju"
      description="Access your account, track orders, manage receipts and continue shopping with a calmer, more guided sign-in experience."
      image={AUTH_IMAGE}
      helper={
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.22em] text-primary">
            Account access
          </p>
          <h2 className="mt-2 font-heading text-2xl font-bold text-text">Sign in</h2>
          <p className="mt-2 text-sm leading-6 text-text-secondary">
            Use your email and password, or continue with Google if that is how you created the
            account.
          </p>
        </div>
      }
      footer={
        <p className="text-sm text-text-secondary">
          Don&apos;t have an account?{" "}
          <Link
            to="/register"
            state={{ from: location.state?.from }}
            className="font-semibold text-primary hover:underline"
          >
            Create one
          </Link>
        </p>
      }
    >
      {error ? (
        <div className="mb-5 flex items-start gap-3 rounded-xl border border-error-border bg-error-soft p-4 text-sm text-destructive">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>{error}</p>
        </div>
      ) : null}

      {/* Alternative sign-in actions */}
      <div className="space-y-3">
        <button type="button" onClick={handleGoogleLogin} className="btn-neutral w-full">
          <GoogleIcon /> Continue with Google
        </button>
        <button type="button" onClick={() => navigate("/")} className="btn-outline w-full">
          Browse as guest
        </button>
      </div>

      <div className="relative my-6">
        <div className="absolute inset-0 flex items-center">
          <span className="w-full border-t border-border-soft" />
        </div>
        <div className="relative flex justify-center">
          <span className="bg-background px-3 text-xs font-semibold uppercase tracking-[0.18em] text-text-secondary">
            Or continue with email
          </span>
        </div>
      </div>

      {/* Email and password form */}
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Email field */}
        <div>
          <label htmlFor="email" className="mb-2 block text-sm font-semibold text-text">
            Email address
          </label>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary" />
            <input
              id="email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              required
              className="account-field min-h-12 pl-10"
              placeholder="you@example.com"
            />
          </div>
        </div>

        {/* Password field */}
        <div>
          <div className="mb-2 flex items-center justify-between gap-3">
            <label htmlFor="password" className="block text-sm font-semibold text-text">
              Password
            </label>
            <Link
              to="/forgot-password"
              className="text-sm font-semibold text-primary hover:underline"
            >
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary" />
            <input
              id="password"
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              required
              className="account-field min-h-12 pl-10 pr-12"
              placeholder="Enter your password"
            />
            <button
              type="button"
              onClick={() => setShowPassword((current) => !current)}
              className="btn-ghost absolute right-1 top-1/2 min-h-9 -translate-y-1/2 px-2.5"
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <button type="submit" disabled={loading} className="btn-primary w-full">
          {loading ? "Signing in…" : "Sign in"}
          {!loading ? <ChevronRight className="h-4 w-4" /> : null}
        </button>
      </form>

      {/* Account recovery guidance */}
      <div className="mt-5 rounded-xl border border-primary/10 bg-accent-soft p-4 text-sm leading-6 text-text-secondary">
        Need a different route? Use{" "}
        <Link to="/account-recovery" className="font-semibold text-primary hover:underline">
          account recovery
        </Link>{" "}
        if you no longer have access to your original email.
      </div>
    </AuthPageShell>
  );
}
