import Link from "next/link";

export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ sent?: string; error?: string }> }) {
  const params = await searchParams;
  return <main className="content"><section className="form-card"><div className="eyebrow">Account recovery</div><h1>Reset your password</h1><p>We will email a secure reset link if the account is eligible.</p>
    {params.sent && <div className="callout" role="status">If the account exists, a reset link has been sent.</div>}
    {params.error && <div className="callout" role="alert">Unable to request a reset link. Check the email and Supabase configuration.</div>}
    <form action="/auth/forgot-password" method="post"><label className="field">Email address<input name="email" type="email" autoComplete="email" required /></label><button className="button-primary" style={{ width: "100%" }}>Send reset link</button></form>
    <p><Link href="/login">Return to sign in</Link></p></section></main>;
}
