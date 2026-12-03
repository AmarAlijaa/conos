import Link from "next/link";
import { AuthShell } from "@/components/auth-shell";

export const metadata = { title: "Create account" };

const Card = ({ href, title, text }: { href: string; title: string; text: string }) => (
  <Link href={href} className="panel block p-5 hover:border-steel">
    <p className="text-lg font-semibold">{title}</p>
    <p className="mt-1 text-ink-soft">{text}</p>
  </Link>
);

export default function SignUpPage() {
  return (
    <AuthShell title="How will you use ConOS?">
      <div className="space-y-3">
        <Card href="/sign-up/company" title="I run a company" text="Create your workspace, then invite your managers, supervisors and crew." />
        <Card href="/sign-up/join" title="I work for a company" text="Join your employer's workspace with an invitation or a company code." />
        <p className="pt-2 text-center text-sm text-ink-soft">Already have an account? <Link className="font-medium text-signal-dark underline" href="/sign-in">Sign in</Link></p>
      </div>
    </AuthShell>
  );
}
