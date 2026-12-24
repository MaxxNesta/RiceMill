import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { emptyBags, lastBagBySize, looseRice, packSizes } from "@/lib/mill-batches";
import { Hint, MillPage } from "@/components/production-bits";
import { PackingForm } from "@/components/stage-forms";

/** Packing (FG-): loose rice from a milled batch into bags of 6 to 48 kg. */
export default async function Packing({ searchParams }: { searchParams: Promise<{ batch?: string }> }) {
  const user = await requireUser();
  const { batch } = await searchParams;
  const my = (await getLocale()) === "my";
  const [t, packable, sizes, bags, last] = await Promise.all([
    getTranslations("mill"), looseRice(sql, user.companyId, my), packSizes(user.companyId, my), emptyBags(user.companyId, my),
    lastBagBySize(user.companyId),
  ]);
  return (
    <MillPage lane="packing">
      <Link href="/production/packing/history" className="ml-back"><ArrowLeft size={14} aria-hidden="true" /> {t("rec.packing")}</Link>
      <header className="ml-top">
        <div><h1>{t("pk.title")} <Hint text={t("pk.lead")} /></h1></div>
      </header>
      <PackingForm packable={packable} sizes={sizes} bags={bags} lastBag={last} pick={batch} />
    </MillPage>
  );
}
