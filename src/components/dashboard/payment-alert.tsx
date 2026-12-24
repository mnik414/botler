"use client";
import * as React from "react";
import Link from "next/link";
import { api, type Plan } from "@/lib/api-client";
import { findPlanByKey, formatCurrencyAmount } from "@/lib/plans";
import { Button } from "@/components/ui/button";
import { CreditCard, Clock, AlertTriangle, ArrowLeft, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useApp } from "@/store/app-store";
import { useAsync } from "./shared";

interface InvoiceSummary {
  id: string;
  status: string;
  amount: number;
  planSnapshot?: { name?: string } | null;
  plan?: { name?: string } | null;
}

const PAYABLE_STATUSES = ["pending_payment", "pending", "rejected"];

// Persistent payment call-to-action shown on every dashboard tab so a user who
// signed up for a paid plan (or dropped off the checkout page) always has an
// obvious next step: pay / upload receipt / track receipt review.
export function PaymentAlert({ tenantId }: { tenantId: string }) {
  const { setDashboardTab } = useApp();
  const invoicesReq = useAsync<InvoiceSummary[]>(() => api(`/api/billing/invoices?tenantId=${tenantId}`), [tenantId]);
  const tenantReq = useAsync<any>(() => api(`/api/tenants/${tenantId}`), [tenantId]);
  const settingsReq = useAsync<{ currency: string }>(() => api("/api/public/settings"), []);
  const tenant = tenantReq.data;
  const trialNeedsPlan = tenant?.subscription?.status === "trial" && !!tenant?.requestedPlanCode;
  const plansReq = useAsync<Plan[]>(() => (trialNeedsPlan ? api("/api/plans") : Promise.resolve([])), [trialNeedsPlan]);
  const [starting, setStarting] = React.useState(false);

  if (!invoicesReq.data || invoicesReq.error) return null;
  const invoices = invoicesReq.data;
  const currency = settingsReq.data?.currency || "toman";

  const payable = invoices.find((inv) => PAYABLE_STATUSES.includes(inv.status));
  if (payable) {
    const planName = payable.planSnapshot?.name || payable.plan?.name || "پلن انتخابی";
    const rejected = payable.status === "rejected";
    return (
      <div className="mb-4">
        <div
          role="status"
          className={`flex flex-col gap-3 rounded-xl border p-3.5 sm:flex-row sm:items-center sm:justify-between ${
            rejected ? "border-rose-500/40 bg-rose-500/10" : "border-amber-500/40 bg-amber-500/10"
          }`}
        >
          <div className="flex items-start gap-3">
            <div
              className={`grid size-10 shrink-0 place-items-center rounded-xl ${
                rejected ? "bg-rose-500/15 text-rose-700" : "bg-amber-500/15 text-amber-700"
              }`}
            >
              {rejected ? <AlertTriangle className="size-5" /> : <CreditCard className="size-5" />}
            </div>
            <div>
              <div className="text-sm font-bold">
                {rejected
                  ? `رسید فاکتور پلن «${planName}» رد شد`
                  : `فاکتور پلن «${planName}» در انتظار پرداخت است`}
              </div>
              <div className="mt-0.5 text-xs leading-6 text-muted-foreground">
                {rejected
                  ? "برای فعال‌سازی پلن، تصویر رسید صحیح را دوباره بارگذاری کنید."
                  : `مبلغ ${formatCurrencyAmount(payable.amount, currency)} را طبق شماره کارت صفحه پرداخت واریز کنید و تصویر رسید را بارگذاری نمایید.`}
              </div>
            </div>
          </div>
          <Button asChild className="shrink-0 gap-1.5">
            <Link href={`/checkout/${payable.id}`}>
              {rejected ? "بارگذاری مجدد رسید" : "پرداخت و بارگذاری رسید"}
              <ArrowLeft className="size-4" />
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  const submitted = invoices.find((inv) => inv.status === "receipt_submitted");
  if (submitted) {
    const planName = submitted.planSnapshot?.name || submitted.plan?.name || "پلن انتخابی";
    return (
      <div className="mb-4">
        <div
          role="status"
          className="flex flex-col gap-3 rounded-xl border border-sky-500/40 bg-sky-500/10 p-3.5 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-3">
            <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-sky-500/15 text-sky-700">
              <Clock className="size-5" />
            </div>
            <div>
              <div className="text-sm font-bold">رسید پرداخت پلن «{planName}» در حال بررسی است</div>
              <div className="mt-0.5 text-xs leading-6 text-muted-foreground">
                پس از تأیید مدیر پلتفرم، پلن به‌صورت خودکار فعال و نتیجه اعلام می‌شود.
              </div>
            </div>
          </div>
          <Button variant="outline" size="sm" asChild className="shrink-0 gap-1.5">
            <Link href={`/checkout/${submitted.id}`}>
              مشاهده وضعیت فاکتور
              <ArrowLeft className="size-4" />
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  // Still on the free trial: remind the user about the plan they picked.
  if (tenant?.subscription?.status !== "trial") return null;
  const requested = tenant.requestedPlanCode
    ? findPlanByKey(plansReq.data || [], tenant.requestedPlanCode)
    : undefined;
  if (!requested || requested.priceMonthly <= 0 || requested.selfServe === false) return null;

  const startCheckout = async () => {
    setStarting(true);
    try {
      const r = await api<{ invoiceId: string }>("/api/billing/checkout", {
        method: "POST",
        body: JSON.stringify({ tenantId, planId: requested.id }),
      });
      toast.success("فاکتور صادر شد؛ در حال انتقال به صفحه پرداخت…");
      window.location.assign(`/checkout/${r.invoiceId}`);
    } catch (e: any) {
      toast.error(e.message || "صدور فاکتور ممکن نشد");
      setStarting(false);
    }
  };

  return (
    <div className="mb-4">
      <div
        role="status"
        className="flex flex-col gap-3 rounded-xl border border-primary/40 bg-primary/5 p-3.5 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex items-start gap-3">
          <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary">
            <CreditCard className="size-5" />
          </div>
          <div>
            <div className="text-sm font-bold">پلن «{requested.name}» هنوز فعال نشده است</div>
            <div className="mt-0.5 text-xs leading-6 text-muted-foreground">
              دوره آزمایشی فعال است. برای فعال‌سازی پلن انتخابی و دسترسی به امکانات کامل، فاکتور را پرداخت کنید.
            </div>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setDashboardTab("billing")}>
            مشاهده پلن‌ها
          </Button>
          <Button size="sm" className="gap-1.5" disabled={starting} onClick={startCheckout}>
            {starting ? <Loader2 className="size-4 animate-spin" /> : <CreditCard className="size-4" />}
            {starting ? "در حال صدور فاکتور…" : "پرداخت و فعال‌سازی پلن"}
          </Button>
        </div>
      </div>
    </div>
  );
}
