import Link from "next/link";
import { BillingPlan, BillingStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";

type AdminPageProps = {
  searchParams: Promise<{ q?: string; estado?: string }>;
};

const statusLabels: Record<BillingStatus, string> = {
  none: "Sin suscripción",
  trialing: "Prueba",
  active: "Activa",
  past_due: "Pago pendiente",
  canceled: "Baja",
};

export default async function AdminPage({ searchParams }: AdminPageProps) {
  const params = await searchParams;
  const search = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const selectedStatus = Object.values(BillingStatus).includes(params.estado as BillingStatus)
    ? (params.estado as BillingStatus)
    : "";
  const now = new Date();
  const soon = new Date(now);
  soon.setDate(soon.getDate() + 30);

  const orgFilter = {
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" as const } },
            { slug: { contains: search, mode: "insensitive" as const } },
            { memberships: { some: { user: { email: { contains: search, mode: "insensitive" as const } } } } },
          ],
        }
      : {}),
    ...(selectedStatus ? { billingStatus: selectedStatus } : {}),
  };

  const [totalUsers, totalOrgs, totalProfiles, totalViews, activeCount, pastDueCount, canceledCount, expiringCount, trialCount, orgsByPlan, organizations, recentPayments] = await Promise.all([
    prisma.user.count(),
    prisma.organization.count(),
    prisma.profile.count(),
    prisma.cardView.count(),
    prisma.organization.count({ where: { billingStatus: "active" } }),
    prisma.organization.count({ where: { billingStatus: "past_due" } }),
    prisma.organization.count({ where: { billingStatus: "canceled" } }),
    prisma.organization.count({ where: { billingStatus: "active", currentPeriodEnd: { gte: now, lte: soon } } }),
    prisma.organization.count({ where: { inTrial: true } }),
    prisma.organization.groupBy({ by: ["plan"], _count: { _all: true } }),
    prisma.organization.findMany({
      where: orgFilter,
      orderBy: [{ currentPeriodEnd: "asc" }, { createdAt: "desc" }],
      take: 100,
      select: {
        id: true,
        name: true,
        slug: true,
        plan: true,
        kind: true,
        billingStatus: true,
        billingCycle: true,
        paymentMethod: true,
        currentPeriodEnd: true,
        createdAt: true,
        _count: { select: { profiles: true, memberships: true } },
      },
    }),
    prisma.billingInvoice.findMany({
      orderBy: { createdAt: "desc" },
      take: 6,
      select: {
        id: true,
        amountCents: true,
        currency: true,
        paidAt: true,
        createdAt: true,
        organization: { select: { id: true, name: true } },
      },
    }),
  ]);

  const planCount = (plan: BillingPlan) => orgsByPlan.find((row) => row.plan === plan)?._count._all ?? 0;

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.16em] text-muted">Lubela · operaciones</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-heading">Control de cuentas</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">Suscripciones, vencimientos y actividad de facturación en un solo lugar.</p>
        </div>
        <p className="text-sm text-muted">Actualizado {now.toLocaleDateString("es-AR", { day: "numeric", month: "short", year: "numeric" })}</p>
      </header>

      <section aria-label="Resumen de cuentas" className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard label="Organizaciones" value={totalOrgs} detail={`${totalUsers.toLocaleString("es-AR")} usuarios`} />
        <StatCard label="Suscripciones activas" value={activeCount} detail={`${trialCount} en período de prueba`} />
        <StatCard label="Vencen en 30 días" value={expiringCount} detail="Revisar renovaciones" emphasis={expiringCount > 0} />
        <StatCard label="Pagos pendientes" value={pastDueCount} detail="Requieren seguimiento" emphasis={pastDueCount > 0} />
        <StatCard label="Cuentas dadas de baja" value={canceledCount} detail="Estado cancelado" />
      </section>

      <section className="grid gap-6 lg:grid-cols-[1.55fr_1fr]">
        <div className="app-card overflow-hidden">
          <div className="flex flex-col gap-4 border-b border-black/[0.06] p-5 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-lg font-semibold text-heading">Cuentas y suscripciones</h2>
              <p className="mt-1 text-sm text-muted">{organizations.length} resultados · máximo 100</p>
            </div>
            <form action="/admin" method="get" className="flex flex-col gap-2 sm:flex-row">
              <label className="sr-only" htmlFor="admin-search">Buscar por organización o correo</label>
              <input id="admin-search" className="app-input w-full sm:w-56" name="q" defaultValue={search} placeholder="Nombre, slug o email" maxLength={100} />
              <label className="sr-only" htmlFor="admin-status">Filtrar estado</label>
              <select id="admin-status" name="estado" className="app-input" defaultValue={selectedStatus}>
                <option value="">Todos los estados</option>
                {Object.values(BillingStatus).map((status) => <option key={status} value={status}>{statusLabels[status]}</option>)}
              </select>
              <button className="app-btn-primary px-4" type="submit">Filtrar</button>
            </form>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-bone/60 text-xs text-muted">
                <tr>
                  <th className="px-5 py-3 font-medium">Organización</th>
                  <th className="px-4 py-3 font-medium">Plan</th>
                  <th className="px-4 py-3 font-medium">Estado</th>
                  <th className="px-4 py-3 font-medium">Próximo vencimiento</th>
                  <th className="px-4 py-3 font-medium">Miembros</th>
                </tr>
              </thead>
              <tbody>
                {organizations.map((org) => (
                  <tr key={org.id} className="border-t border-black/[0.05] transition-colors hover:bg-bone/40">
                    <td className="px-5 py-3">
                      <Link href={`/admin/organizations/${org.id}`} className="font-medium text-heading underline-offset-4 hover:underline">{org.name}</Link>
                      <p className="mt-0.5 font-mono text-xs text-muted">{org.slug} · {org.kind === "personal" ? "Personal" : "Empresa"}</p>
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-medium capitalize text-heading">{org.plan}</span>
                      <p className="text-xs text-muted">{org.billingCycle ? `${org.billingCycle === "annual" ? "Anual" : "Mensual"} · ${org.paymentMethod === "card" ? "Tarjeta" : org.paymentMethod === "transfer" ? "Transferencia" : "—"}` : "—"}</p>
                    </td>
                    <td className="px-4 py-3"><StatusLabel status={org.billingStatus} /></td>
                    <td className="px-4 py-3 text-xs text-muted">{org.currentPeriodEnd ? formatDate(org.currentPeriodEnd) : "Sin fecha"}</td>
                    <td className="px-4 py-3 text-muted">{org._count.memberships} <span className="text-xs">· {org._count.profiles} tarjetas</span></td>
                  </tr>
                ))}
                {organizations.length === 0 && <tr><td colSpan={5} className="px-5 py-10 text-center text-sm text-muted">No encontramos cuentas con esos filtros.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>

        <aside className="flex flex-col gap-6">
          <section className="app-card p-5">
            <div className="flex items-center justify-between">
              <div><h2 className="text-lg font-semibold text-heading">Distribución de planes</h2><p className="mt-1 text-sm text-muted">Organizaciones registradas</p></div>
              <span className="font-mono text-xs text-muted">{totalProfiles} tarjetas</span>
            </div>
            <div className="mt-5 flex flex-col gap-4">
              {([BillingPlan.free, BillingPlan.pro, BillingPlan.business] as const).map((plan) => {
                const count = planCount(plan);
                const percent = totalOrgs ? Math.round((count / totalOrgs) * 100) : 0;
                return <div key={plan}>
                  <div className="mb-1.5 flex justify-between text-sm"><span className="capitalize text-heading">{plan}</span><span className="font-mono text-xs text-muted">{count} · {percent}%</span></div>
                  <div className="h-2 overflow-hidden rounded-full bg-bone"><div className="h-full rounded-full bg-navy" style={{ width: `${percent}%` }} /></div>
                </div>;
              })}
            </div>
          </section>

          <section className="app-card p-5">
            <div className="flex items-start justify-between gap-3"><div><h2 className="text-lg font-semibold text-heading">Últimos movimientos</h2><p className="mt-1 text-sm text-muted">Registro de facturación</p></div><span className="rounded-full bg-bone px-2.5 py-1 text-xs text-muted">6 recientes</span></div>
            <div className="mt-4 flex flex-col divide-y divide-black/[0.06]">
              {recentPayments.map((invoice) => <Link key={invoice.id} href={`/admin/organizations/${invoice.organization.id}`} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0 hover:opacity-75">
                <span className="min-w-0"><span className="block truncate text-sm font-medium text-heading">{invoice.organization.name}</span><span className="mt-0.5 block text-xs text-muted">{invoice.paidAt ? `Pagada · ${formatDate(invoice.paidAt)}` : `Registrada · ${formatDate(invoice.createdAt)}`}</span></span>
                <span className="shrink-0 font-mono text-sm text-heading">{formatMoney(invoice.amountCents, invoice.currency)}</span>
              </Link>)}
              {recentPayments.length === 0 && <p className="py-5 text-sm text-muted">Todavía no hay facturas registradas.</p>}
            </div>
          </section>
        </aside>
      </section>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <MiniMetric label="Tarjetas creadas" value={totalProfiles.toLocaleString("es-AR")} />
        <MiniMetric label="Vistas acumuladas" value={totalViews.toLocaleString("es-AR")} />
        <MiniMetric label="Plan Free" value={planCount(BillingPlan.free).toLocaleString("es-AR")} />
        <MiniMetric label="Plan Pro / Business" value={`${planCount(BillingPlan.pro)} / ${planCount(BillingPlan.business)}`} />
      </section>
    </div>
  );
}

function StatCard({ label, value, detail, emphasis = false }: { label: string; value: number; detail: string; emphasis?: boolean }) {
  return <div className={`app-card flex min-h-32 flex-col justify-between p-4 sm:p-5 ${emphasis ? "border-gold/40" : ""}`}>
    <p className="text-xs font-medium leading-relaxed text-muted">{label}</p>
    <div><p className="text-3xl font-semibold tracking-tight text-heading">{value.toLocaleString("es-AR")}</p><p className="mt-1 text-xs text-muted">{detail}</p></div>
  </div>;
}

function MiniMetric({ label, value }: { label: string; value: string }) {
  return <div className="border-l-2 border-navy/20 pl-3"><p className="font-mono text-xl font-semibold text-heading">{value}</p><p className="mt-1 text-xs text-muted">{label}</p></div>;
}

function StatusLabel({ status }: { status: BillingStatus }) {
  const style = status === "active" ? "bg-green/10 text-green" : status === "past_due" ? "bg-gold/15 text-navy" : status === "canceled" ? "bg-navy/10 text-navy-soft" : status === "trialing" ? "bg-bone text-navy" : "bg-bone text-muted";
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${style}`}>{statusLabels[status]}</span>;
}

function formatDate(date: Date) {
  return date.toLocaleDateString("es-AR", { day: "2-digit", month: "short", year: "numeric" });
}

function formatMoney(amountCents: number, currency: string) {
  return new Intl.NumberFormat("es-AR", { style: "currency", currency, maximumFractionDigits: 0 }).format(amountCents / 100);
}
