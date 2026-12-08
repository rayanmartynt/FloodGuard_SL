import Link from "next/link";

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const params = await searchParams;
  return <main className="content"><section className="form-card"><div className="eyebrow">Account security</div><h1>Choose a new password</h1><p>Sign in first, or open this page from the password reset link sent to your email.</p>
    {params.error && <div className="callout" role="alert">Password update could not be completed. Sign in again or request a new recovery link.</div>}
    <form action="/auth/reset-password" method="post"><label className="field">New password (at least 8 characters)<input name="password" type="password" autoComplete="new-password" minLength={8} required /></label><button className="button-primary" style={{ width: "100%" }}>Update password</button></form>
    <p><Link href="/login">Return to sign in</Link></p></section></main>;
}
