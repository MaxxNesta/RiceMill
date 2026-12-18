import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth";
import { millMasters, tollRule } from "@/lib/paddy";
import { Hint, MillPage } from "@/components/production-bits";
import { OutputForm } from "@/components/stage-forms";

/** Milling output: the mill's own run posts paddy out and rice in at cost; a customer's posts the milling fee. */
export default async function Output() {
  const user = await requireUser();
  const [t, toll, m] = await Promise.all([
    getTranslations("mill"), tollRule(user.companyId), millMasters(user.companyId, (await getLocale()) === "my"),
  ]);
  const bag = (k: keyof typeof m.products) => m.products[k]?.bagKg ?? 0;
  return (
    <MillPage tab="production">
      <Link href="/production" className="ml-back"><ArrowLeft size={14} aria-hidden="true" /> {t("batch.all")}</Link>
      <header className="ml-top">
        <div><h1>{t("out.title")} <Hint text={t("out.lead")} /></h1></div>
      </header>
      <OutputForm varieties={m.varieties} customers={m.customers}
        bagKg={{ headA: bag("headA"), headB: bag("headB"), brokenA: bag("brokenA"), brokenB: bag("brokenB"), bran: bag("bran"), husk: bag("husk") }}
        toll={toll} />
    </MillPage>
  );
}
