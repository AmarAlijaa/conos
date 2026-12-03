import { CompanyForm, PasswordForm, ProfileForm } from "@/features/settings/settings-forms";
import { can } from "@/lib/permissions";
import { getCompanyForMember } from "@/server/services/companies";
import { getProfile } from "@/server/services/users";
import { requireUserId } from "@/server/session";

export const metadata = { title: "Settings" };

export default async function SettingsPage({ params }: { params: Promise<{ companyId: string }> }) {
  const { companyId } = await params;
  const userId = await requireUserId();
  const [{ company, role }, profile] = await Promise.all([getCompanyForMember(userId, companyId), getProfile(userId)]);
  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-semibold">Settings</h1>
      {can(role, "company:manage_settings") && (
        <section className="panel max-w-2xl p-5"><h2 className="mb-4 font-semibold">Company</h2>
          <CompanyForm companyId={companyId} initial={{ name: company.name, timezone: company.timezone, defaultCurrency: company.defaultCurrency }} /></section>
      )}
      <section className="panel max-w-2xl p-5"><h2 className="mb-4 font-semibold">Your profile</h2><ProfileForm name={profile.name} email={profile.email} /></section>
      <section className="panel max-w-2xl p-5"><h2 className="mb-4 font-semibold">Password</h2><PasswordForm /></section>
    </div>
  );
}
