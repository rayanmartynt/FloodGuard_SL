import Link from "next/link";
import { Droplets } from "lucide-react";

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const params = await searchParams;
  return <main className="content"><section className="form-card">
    <Link href="/" className="brand" style={{ padding: 0, color: "#0b1f33" }}><span className="brand-mark"><Droplets size={22} color="white" /></span><span><span className="brand-name">FLOODGUARD SL</span><span className="brand-caption" style={{ color: "#718096" }}>WATER INTELLIGENCE</span></span></Link>
    <h1>Create an account</h1><p>New accounts receive viewer access. An administrator must grant elevated permissions.</p>
    {params.error && <div className="callout" role="alert">Registration could not be completed. Check your details and Supabase Auth configuration.</div>}
    <form action="/auth/register" method="post">
      <label className="field">Full name<input name="full_name" autoComplete="name" required maxLength={120} /></label>
      <label className="field">Email address<input name="email" type="email" autoComplete="email" required /></label>
      <label className="field">Password (at least 8 characters)<input name="password" type="password" autoComplete="new-password" minLength={8} required /></label>
      <button className="button-primary" style={{ width: "100%" }} type="submit">Register</button>
    </form><p><Link href="/login">Return to sign in</Link></p>
  </section></main>;
}
