import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth";
import { millMasters, paddyRule } from "@/lib/paddy";
import { Hint, MillPage } from "@/components/production-bits";
import { IntakeForm } from "@/components/stage-forms";

/** Paddy intake at the weighbridge: the mill's own paddy posts a purchase; a customer's is weights only. */
export default async function Intake() {
  const user = await requireUser();
  const [t, rule, m] = await Promise.all([
    getTranslations("mill"), paddyRule(user.companyId), millMasters(user.companyId, (await getLocale()) === "my"),
  ]);
  return (
    <MillPage tab="production">
      <Link href="/production" className="ml-back"><ArrowLeft size={14} aria-hidden="true" /> {t("batch.all")}</Link>
      <header className="ml-top">
        <div><h1>{t("in.title")} <Hint text={t("in.lead")} /></h1></div>
      </header>
      <IntakeForm suppliers={m.suppliers} customers={m.customers} varieties={m.varieties} rule={rule} />
    </MillPage>
  );
}
