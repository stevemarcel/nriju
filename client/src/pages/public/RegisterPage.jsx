import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AlertCircle, ChevronRight, Eye, EyeOff, Lock, Mail, Phone, User } from "lucide-react";
import AuthPageShell from "../../components/public/AuthPageShell";
import { setUser } from "../../slices/authSlice";
import { useAppDispatch } from "../../store/store";
import api from "../../services/api";

const AUTH_IMAGE = "/assets/hero/hero-home-03.webp";
const MIN_PASSWORD_LENGTH = 15;
const MAX_PASSWORD_BYTES = 72;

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

export default function RegisterPage() {
  // * Declarations
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const location = useLocation();

  // * Registration draft, password visibility and submission feedback.
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // * Passwords match.
  const passwordsMatch = !confirmPassword || password === confirmPassword;

  // ! Password length is validated before request to prevent needless roundtrips.
  const handleSubmit = async (event) => {
    event.preventDefault();
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Choose a password with at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (new TextEncoder().encode(password).length > MAX_PASSWORD_BYTES) {
      setError("Your password is too long. Try a slightly shorter password.");
      return;
    }

    setError("");
    setLoading(true);

    try {
      const response = await api.post("/auth/register", { name, email, password, phone });
      dispatch(setUser(response.data.data));
      navigate("/verify-email", {
        replace: true,
        state: { verificationSent: response.data.verificationSent },
      });
    } catch (err) {
      setError(err.response?.data?.message || "Registration failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  // ? Begin server-managed Google authentication.
  const handleGoogleLogin = () => {
    window.location.href = "/api/v1/auth/google";
  };

  return (
    <AuthPageShell
      eyebrow="Create an account"
      title="Get started with Nriju"
      description="Create your account to unlock faster checkout, order tracking, saved addresses and secure account support."
      image={AUTH_IMAGE}
      helper={
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.22em] text-primary">New customer</p>
          <h2 className="mt-2 font-heading text-2xl font-bold text-text">Create your account</h2>
          <p className="mt-2 text-sm leading-6 text-text-secondary">
            Register with email or continue with Google. After registration, you&apos;ll verify your
            email before full access is enabled.
          </p>
        </div>
      }
      footer={
        <p className="text-sm text-text-secondary">
          Already have an account?{" "}
          <Link
            to="/login"
            state={{ from: location.state?.from }}
            className="font-semibold text-primary hover:underline"
          >
            Sign in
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

      {/* Alternative registration actions */}
      <div className="space-y-3">
        <button type="button" onClick={handleGoogleLogin} className="btn-neutral w-full">
          <GoogleIcon /> Continue with Google
        </button>
        <Link to="/" className="btn-outline w-full">
          Browse as guest
        </Link>
      </div>

      <div className="relative my-6">
        <div className="absolute inset-0 flex items-center">
          <span className="w-full border-t border-border-soft" />
        </div>
        <div className="relative flex justify-center">
          <span className="bg-background px-3 text-xs font-semibold uppercase tracking-[0.18em] text-text-secondary">
            Or register with email
          </span>
        </div>
      </div>

      {/* Registration form */}
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Name field */}
        <div>
          <label htmlFor="name" className="mb-2 block text-sm font-semibold text-text">
            Full name
          </label>
          <div className="relative">
            <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary" />
            <input
              id="name"
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              autoComplete="name"
              className="account-field min-h-12 pl-10"
              placeholder="Your name"
            />
          </div>
        </div>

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
              required
              autoComplete="email"
              className="account-field min-h-12 pl-10"
              placeholder="you@example.com"
            />
          </div>
        </div>

        {/* Phone field */}
        <div>
          <label htmlFor="phone" className="mb-2 block text-sm font-semibold text-text">
            Phone number
          </label>
          <div className="relative">
            <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary" />
            <input
              id="phone"
              type="tel"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              autoComplete="tel"
              className="account-field min-h-12 pl-10"
              placeholder="+234 800 000 0000"
            />
          </div>
        </div>

        {/* Password field */}
        <div>
          <label htmlFor="password" className="mb-2 block text-sm font-semibold text-text">
            Password
          </label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary" />
            <input
              id="password"
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              minLength={MIN_PASSWORD_LENGTH}
              autoComplete="new-password"
              className="account-field min-h-12 pl-10 pr-12"
              placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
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
          <p className="mt-2 text-xs leading-5 text-text-secondary">
            Use at least {MIN_PASSWORD_LENGTH} characters.
          </p>
        </div>

        {/* Confirm password field */}
        <div>
          <label htmlFor="confirmPassword" className="mb-2 block text-sm font-semibold text-text">
            Confirm password
          </label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary" />
            <input
              id="confirmPassword"
              type={showPassword ? "text" : "password"}
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              required
              minLength={MIN_PASSWORD_LENGTH}
              autoComplete="new-password"
              className={`account-field min-h-12 pl-10 pr-12 ${!passwordsMatch ? "border-error-border focus:border-error" : ""}`}
              placeholder="Repeat your password"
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
          {!passwordsMatch ? (
            <p className="mt-2 text-xs font-medium text-destructive">Passwords do not match.</p>
          ) : null}
        </div>

        <button type="submit" disabled={loading} className="btn-primary w-full">
          {loading ? "Creating account…" : "Create account"}
          {!loading ? <ChevronRight className="h-4 w-4" /> : null}
        </button>

        <p className="text-center text-xs leading-6 text-text-secondary">
          By creating an account, you agree to our{" "}
          <Link to="/terms" className="font-semibold text-primary hover:underline">
            Terms & Conditions
          </Link>{" "}
          and{" "}
          <Link to="/privacy" className="font-semibold text-primary hover:underline">
            Privacy Policy
          </Link>
          .
        </p>
      </form>
    </AuthPageShell>
  );
}
