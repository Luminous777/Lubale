import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";

export default async function AdminOrganizationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const organization = await prisma.organization.findUnique({
    where: { id },
    include: {
      memberships: { orderBy: { createdAt: "asc" }, include: { user: { select: { email: true, name: true } } } },
      profiles: { orderBy: { createdAt: "desc" }, select: { id: true, displayName: true, cardSlug: true, status: true, createdAt: true } },
      invoices: { orderBy: { createdAt: "desc" }, take: 50 },
    },
  });

  if (!organization) notFound();

  const paidTotal = organization.invoices.reduce((sum, invoice) => sum + (invoice.paidAt ? invoice.amountCents : 0), 0);
  const billingStatusLabel: Record<string, string> = { none: "Sin suscripción", trialing: "En prueba", active: "Activa", past_due: "Pago pendiente", canceled: "Cancelada" };

  return (
    <div className="flex flex-col gap-8">
      <Link href="/admin" className="app-link w-fit">← Volver a cuentas</Link>
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.16em] text-muted">Ficha de organización · {organization.kind === "personal" ? "Personal" : "Empresa"}</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-heading">{organization.name}</h1>
          <p className="mt-1 font-mono text-sm text-muted">/{organization.slug}</p>
        </div>
        <span className="rounded-full bg-bone px-3 py-1.5 text-sm font-medium text-heading">{billingStatusLabel[organization.billingStatus]}</span>
      </header>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Metric label="Plan" value={organization.plan} detail={organization.billingCycle === "annual" ? "Anual" : organization.billingCycle === "monthly" ? "Mensual" : "Sin ciclo"} />
        <Metric label="Medio de pago" value={organization.paymentMethod === "card" ? "Tarjeta" : organization.paymentMethod === "transfer" ? "Transferencia" : "—"} detail="Configuración actual" />
        <Metric label="Próximo vencimiento" value={organization.currentPeriodEnd ? formatDate(organization.currentPeriodEnd) : "—"} detail={organization.inTrial && organization.trialEndsAt ? `Prueba hasta ${formatDate(organization.trialEndsAt)}` : "Período vigente"} />
        <Metric label="Total pagado" value={formatMoney(paidTotal, organization.invoices[0]?.currency ?? "ARS")} detail={`${organization.invoices.filter((invoice) => invoice.paidAt).length} pagos confirmados`} />
      </section>

      <section className="app-card overflow-hidden">
        <div className="border-b border-black/[0.06] p-5"><h2 className="text-lg font-semibold text-heading">Historial de facturación</h2><p className="mt-1 text-sm text-muted">Pagos registrados y períodos asociados. La emisión de comprobantes se gestiona fuera de este panel.</p></div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead className="bg-bone/60 text-xs text-muted"><tr><th className="px-5 py-3 font-medium">Fecha</th><th className="px-4 py-3 font-medium">Importe</th><th className="px-4 py-3 font-medium">Medio</th><th className="px-4 py-3 font-medium">Período</th><th className="px-4 py-3 font-medium">Referencia</th><th className="px-4 py-3 font-medium">Estado</th></tr></thead>
            <tbody>
              {organization.invoices.map((invoice) => <tr key={invoice.id} className="border-t border-black/[0.05]">
                <td className="px-5 py-3 text-muted">{formatDate(invoice.paidAt ?? invoice.createdAt)}</td>
                <td className="px-4 py-3 font-mono font-medium text-heading">{formatMoney(invoice.amountCents, invoice.currency)}</td>
                <td className="px-4 py-3 text-muted">{invoice.paymentMethod === "card" ? "Tarjeta" : invoice.paymentMethod === "transfer" ? "Transferencia" : "—"}</td>
                <td className="px-4 py-3 text-xs text-muted">{formatDate(invoice.periodStart)} – {formatDate(invoice.periodEnd)}</td>
                <td className="max-w-40 truncate px-4 py-3 font-mono text-xs text-muted" title={invoice.externalRef ?? undefined}>{invoice.externalRef ?? "—"}</td>
                <td className="px-4 py-3"><span className={`rounded-full px-2.5 py-1 text-xs ${invoice.paidAt ? "bg-green/10 text-green" : "bg-gold/15 text-navy"}`}>{invoice.paidAt ? "Pagada" : "Pendiente"}</span></td>
              </tr>)}
              {organization.invoices.length === 0 && <tr><td colSpan={6} className="px-5 py-10 text-center text-sm text-muted">Sin movimientos de facturación registrados.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="app-card overflow-hidden">
        <div className="border-b border-black/[0.06] p-5"><h2 className="text-lg font-semibold text-heading">Equipo y tarjetas</h2><p className="mt-1 text-sm text-muted">Miembros vinculados a la organización y sus tarjetas.</p></div>
        <div className="grid gap-6 p-5 lg:grid-cols-2">
          <div>
            <h3 className="mb-3 text-sm font-semibold text-heading">Miembros ({organization.memberships.length})</h3>
            <div className="flex flex-col divide-y divide-black/[0.06]">
              {organization.memberships.map((membership) => <div key={membership.id} className="flex items-center justify-between gap-3 py-3 first:pt-0">
                <div className="min-w-0"><p className="truncate text-sm font-medium text-heading">{membership.user.name || membership.user.email}</p>{membership.user.name && <p className="truncate text-xs text-muted">{membership.user.email}</p>}</div>
                <span className="shrink-0 rounded-full bg-bone px-2.5 py-1 text-xs capitalize text-muted">{membership.role} · {membership.status === "active" ? "Activo" : membership.status === "invited" ? "Invitado" : "Deshabilitado"}</span>
              </div>)}
              {organization.memberships.length === 0 && <p className="text-sm text-muted">No hay miembros asociados.</p>}
            </div>
          </div>
          <div>
            <h3 className="mb-3 text-sm font-semibold text-heading">Tarjetas ({organization.profiles.length})</h3>
            <div className="flex flex-col divide-y divide-black/[0.06]">
              {organization.profiles.map((profile) => <div key={profile.id} className="flex items-center justify-between gap-3 py-3 first:pt-0">
                <div className="min-w-0"><p className="truncate text-sm font-medium text-heading">{profile.displayName}</p><p className="truncate font-mono text-xs text-muted">/{profile.cardSlug}</p></div>
                <span className="shrink-0 text-xs text-muted">{profile.status === "active" ? "Activa" : "Deshabilitada"}</span>
              </div>)}
              {organization.profiles.length === 0 && <p className="text-sm text-muted">No hay tarjetas asociadas.</p>}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

function Metric({ label, value, detail }: { label: string; value: string; detail: string }) {
  return <div className="app-card flex min-h-32 flex-col justify-between p-4"><p className="text-xs font-medium text-muted">{label}</p><div><p className="text-xl font-semibold capitalize text-heading">{value}</p><p className="mt-1 text-xs text-muted">{detail}</p></div></div>;
}

function formatDate(date: Date) {
  return date.toLocaleDateString("es-AR", { day: "2-digit", month: "short", year: "numeric" });
}

function formatMoney(amountCents: number, currency: string) {
  return new Intl.NumberFormat("es-AR", { style: "currency", currency, maximumFractionDigits: 0 }).format(amountCents / 100);
}
