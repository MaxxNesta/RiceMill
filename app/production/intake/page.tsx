import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth";
import { millMasters, paddyRule } from "@/lib/paddy";
import { channelsAt } from "@/lib/payment-channels";
import { Hint, MillPage } from "@/components/production-bits";
import { IntakeForm } from "@/components/stage-forms";

/** Paddy intake at the weighbridge: the mill's own paddy posts a purchase; a customer's is weights only. */
export default async function Intake({ searchParams }: { searchParams: Promise<{ for?: string }> }) {
  const user = await requireUser();
  // Opened from Customer paddy: start on the customer's side and lead back there.
  const forCustomer = (await searchParams).for === "customer";
  const [t, rule, m] = await Promise.all([
    getTranslations("mill"), paddyRule(user.companyId), millMasters(user.companyId, (await getLocale()) === "my"),
  ]);
  const channels = (await channelsAt(user.companyId, m.locationId)).filter((c) => c.accountId);
  return (
    <MillPage lane="intake">
      {forCustomer
        ? <Link href="/production/customers" className="ml-back"><ArrowLeft size={14} aria-hidden="true" /> {t("cust.title")}</Link>
        : <Link href="/production/intake/history" className="ml-back"><ArrowLeft size={14} aria-hidden="true" /> {t("rec.intake")}</Link>}
      <header className="ml-top">
        <div><h1>{t("in.title")} <Hint text={t("in.lead")} /></h1></div>
      </header>
      <IntakeForm suppliers={m.suppliers} customers={m.customers} varieties={m.varieties} rule={rule} channels={channels} owner={forCustomer ? "CUSTOMER" : "OWN"} />
    </MillPage>
  );
}
