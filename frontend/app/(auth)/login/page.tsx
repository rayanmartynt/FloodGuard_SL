import Link from "next/link";
import { Droplets } from "lucide-react";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; registered?: string }> }) {
  const params = await searchParams;
  const errorMessage = params.error === "not_configured"
    ? "Authentication is not configured. Set the Supabase environment variables."
    : params.error === "invalid_credentials"
      ? "The email or password was not accepted."
      : params.error
        ? "Sign-in could not be completed. Request a new reset link if needed."
        : "";
  return (
    <main className="content">
      <section className="form-card">
        <Link href="/" className="brand" style={{ padding: 0, color: "#0b1f33" }}>
          <span className="brand-mark"><Droplets size={22} color="white" /></span>
          <span><span className="brand-name">FLOODGUARD SL</span><span className="brand-caption" style={{ color: "#718096" }}>WATER INTELLIGENCE</span></span>
        </Link>
        <h1>Welcome back</h1>
        <p>Sign in to your FloodGuard monitoring account.</p>
        {params.registered && <div className="callout" role="status">Account created. Verify your email if Supabase email confirmation is enabled, then sign in.</div>}
        {errorMessage && <div className="callout" role="alert">{errorMessage}</div>}
        <form action="/auth/sign-in" method="post">
          <label className="field">Email address<input name="email" type="email" autoComplete="email" required /></label>
          <label className="field">Password<input name="password" type="password" autoComplete="current-password" required /></label>
          <button className="button-primary" style={{ width: "100%", marginTop: 8 }} type="submit">Sign in</button>
        </form>
        <p style={{ fontSize: 11, marginTop: 18 }}>Authentication requires Supabase configuration. Ask your administrator for account access.</p>
        <p style={{ fontSize: 12, marginTop: 18 }}><Link href="/forgot-password" style={{ color: "#1677d2" }}>Forgot password?</Link> · <Link href="/register" style={{ color: "#1677d2" }}>Create a viewer account</Link></p>
      </section>
    </main>
  );
}
