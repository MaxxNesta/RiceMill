import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { requirePermission } from "@/lib/auth";
import { paddyRule } from "@/lib/paddy";
import { savePaddyRule } from "@/lib/actions";
import { Hint, MillPage, MillSettingsTabs } from "@/components/production-bits";
import { PaddyRuleForm } from "@/components/paddy-rule-form";

/** The mill's rule for paying for wet and dirty paddy: every weigh-in uses it. */
export default async function PaddyRuleSettings() {
  const user = await requirePermission("settings.manage");
  const [t, rule] = await Promise.all([getTranslations("mill"), paddyRule(user.companyId)]);
  return (
    <MillPage tab="production">
      <Link href="/production/intake" className="ml-back"><ArrowLeft size={14} aria-hidden="true" /> {t("in.title")}</Link>
      <header className="ml-top">
        <div><h1>{t("set.title")} <Hint text={t("set.lead")} /></h1></div>
      </header>
      <MillSettingsTabs on="buy" />
      <PaddyRuleForm rule={rule} action={savePaddyRule} />
    </MillPage>
  );
}
