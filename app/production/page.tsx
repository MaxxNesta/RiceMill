import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/auth-core";
import { DRYERS, emptyBags, lastBagBySize, localNow, packSizes } from "@/lib/mill-batches";
import { millFloor } from "@/lib/mill-floor";
import { MillPage } from "@/components/production-bits";
import { MillFloor } from "@/components/mill-floor";

/** The mill floor: every lot and batch still on its way, as cards by stage, with the next job in a side panel. */
export default async function MillFloorPage({ searchParams }: { searchParams: Promise<{ q?: string; stage?: string; open?: string }> }) {
  // The searched list this address used to open is the records page now.
  const { q, stage, open } = await searchParams;
  if (q || stage) redirect(`/production/records?${new URLSearchParams({ ...(q && { q }), ...(stage && { stage }) })}`);
  const user = await requireUser();
  const co = user.companyId, my = (await getLocale()) === "my";
  const [t, cards, sizes, bags, lastBag] = await Promise.all([
    getTranslations("mill"), millFloor(co, my, can(user, "cost.view"), can(user, "sales.post"), can(user, "sales.view"), can(user, "purchase.view")), packSizes(co, my), emptyBags(co, my), lastBagBySize(co),
  ]);
  return (
    <MillPage>
      <header className="ml-top">
        <div><h1>{t("floor.title")}</h1></div>
        <div className="ml-acts">
          <Link href="/" className="ml-btn ghost">{t("floor.factory")}</Link>
          <Link href="/production/intake" className="ml-btn">{t("in.title")}</Link>
        </div>
      </header>
      <MillFloor key={open} open={open} cards={cards} dryers={DRYERS} sizes={sizes} bags={bags} lastBag={lastBag} now={localNow()} canSetFees={can(user, "settings.manage")} canBuy={can(user, "purchase.post")} />
    </MillPage>
  );
}
