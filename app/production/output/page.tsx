import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth";
import { millMasters, tollRule } from "@/lib/paddy";
import { openMilling } from "@/lib/mill-batches";
import { Hint, MillPage } from "@/components/production-bits";
import { OutputForm } from "@/components/stage-forms";

/** Milling output closes a planned batch: the mill's own run posts paddy out and rice in at cost; a customer's posts the milling fee. */
export default async function Output({ searchParams }: { searchParams: Promise<{ batch?: string }> }) {
  const user = await requireUser();
  const { batch } = await searchParams;
  const my = (await getLocale()) === "my";
  const [t, toll, m, open] = await Promise.all([
    getTranslations("mill"), tollRule(user.companyId), millMasters(user.companyId, my), openMilling(user.companyId, my),
  ]);
  const bag = (k: keyof typeof m.products) => m.products[k]?.bagKg ?? 0;
  return (
    <MillPage lane="milling">
      <Link href="/production" className="ml-back"><ArrowLeft size={14} aria-hidden="true" /> {t("batch.all")}</Link>
      <header className="ml-top">
        <div><h1>{t("out.title")} <Hint text={t("out.lead")} /></h1></div>
      </header>
      <OutputForm open={open} varieties={m.varieties}
        bagKg={{ headA: bag("headA"), headB: bag("headB"), brokenA: bag("brokenA"), brokenB: bag("brokenB"), bran: bag("bran"), husk: bag("husk") }}
        toll={toll} batchNo={batch} />
    </MillPage>
  );
}
