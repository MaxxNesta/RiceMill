import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { requirePermission } from "@/lib/auth";
import { tollRule } from "@/lib/paddy";
import { saveTollRule } from "@/lib/actions";
import { Hint, MillPage, MillSettingsTabs } from "@/components/production-bits";
import { TollFeeForm } from "@/components/toll-fee-form";

/** The mill's fee for milling a customer's own paddy: every customer batch uses it. */
export default async function TollFeeSettings() {
  const user = await requirePermission("settings.manage");
  const [t, rule] = await Promise.all([getTranslations("mill"), tollRule(user.companyId)]);
  return (
    <MillPage tab="production">
      <Link href="/production/output" className="ml-back"><ArrowLeft size={14} aria-hidden="true" /> {t("out.title")}</Link>
      <header className="ml-top">
        <div><h1>{t("fee.title")} <Hint text={t("fee.lead")} /></h1></div>
      </header>
      <MillSettingsTabs on="fee" />
      <TollFeeForm rule={rule} action={saveTollRule} />
    </MillPage>
  );
}
