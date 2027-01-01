import Link from "next/link";
import { notFound } from "next/navigation";
import { aPermission } from "@/lib/admin/permissions";
import { getDonneesPrivees, getExpirationAcces, getFicheBoutique } from "@/lib/admin/fiche-queries";
import { listAdminLogsBoutique } from "@/lib/admin/logs-queries";
import { lienRelanceWhatsapp } from "@/lib/admin/relance";
import { montantOuTiret } from "@/lib/admin/format";
import StatCard from "@/components/dashboard/StatCard";
import CommercantToggleActif from "@/components/admin/CommercantToggleActif";
import CommercantSendEmail from "@/components/admin/CommercantSendEmail";
import CommercantCodeApp from "@/components/admin/CommercantCodeApp";
import CommercantAvatar from "@/components/admin/CommercantAvatar";
import AccesDonneesForm, { CompteAReboursAcces } from "@/components/admin/AccesDonneesForm";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const LIBELLES_ACTION: Record<string, string> = {
  activation: "Compte réactivé",
  desactivation: "Compte suspendu",
  reinitialisation_code: "Code de l'app réinitialisé",
  liberation_numero: "Numéro libéré",
  ouvrir_acces_boutique: "Accès aux données ouvert",
  refus_permission: "Action refusée",
  correction_infos: "Correction d'infos",
};

function date(dateIso: string | null): string {
  return dateIso ? new Date(dateIso).toLocaleDateString("fr-FR") : "—";
}

function Ligne({ libelle, valeur }: { libelle: string; valeur: string | null }) {
  return (
    <div className="flex justify-between gap-3 border-b border-line py-1.5 text-sm last:border-b-0">
      <span className="text-ink-muted">{libelle}</span>
      <span className="text-right text-ink">{valeur || "—"}</span>
    </div>
  );
}

export default async function CommercantDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();

  if (!(await aPermission("boutiques.voir"))) {
    return (
      <main className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-8 lg:px-14 lg:py-12">
        <h1 className="text-2xl font-semibold text-ink">Boutique</h1>
        <p className="text-sm text-ink-muted">Cette page est réservée au support et aux super admins.</p>
      </main>
    );
  }

  const [fiche, expireLe, historique] = await Promise.all([
    getFicheBoutique(id),
    getExpirationAcces(id),
    listAdminLogsBoutique(id, 20),
  ]);
  if (!fiche) notFound();

  const donnees = expireLe ? await getDonneesPrivees(id) : null;
  const jamaisVendu = Number(fiche.nb_ventes) === 0;
  const lienRelance = jamaisVendu
    ? lienRelanceWhatsapp([fiche.telephone_pro, fiche.telephone], fiche.nom_commerce)
    : null;

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8 lg:max-w-[1440px] lg:px-14 lg:py-12">
      <div className="flex flex-col gap-1">
        <Link href="/admin/dashboard" className="lien-tactile text-sm text-ink-muted hover:text-accent-dark">
          ← Toutes les boutiques
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <CommercantAvatar logoUrl={fiche.logo_url} nom={fiche.nom_commerce} taille="lg" />
          <h1 className="text-2xl font-semibold text-ink">{fiche.nom_commerce}</h1>
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
              fiche.actif
                ? "bg-status-paye-bg text-status-paye"
                : "bg-status-impaye-bg text-status-impaye"
            }`}
          >
            {fiche.actif ? "Active" : "Suspendue"}
          </span>
          {jamaisVendu && (
            <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-semibold text-ink-muted">
              Jamais vendu
            </span>
          )}
        </div>
        <p className="text-sm text-ink-muted">{fiche.activite ?? "Activité non renseignée"}</p>
      </div>

      <div className="grid grid-cols-3 gap-4">
        <StatCard label="Ventes" value={Number(fiche.nb_ventes).toLocaleString("fr-FR")} />
        <StatCard label="Produits" value={Number(fiche.nb_produits).toLocaleString("fr-FR")} />
        <StatCard label="Clients" value={Number(fiche.nb_clients).toLocaleString("fr-FR")} />
      </div>

      {jamaisVendu && (
        <div className="flex flex-col gap-2 rounded-2xl bg-card p-4">
          <h2 className="font-semibold text-ink">Relance</h2>
          <p className="text-sm text-ink-muted">
            Cette boutique n&apos;a encore enregistré aucune vente. Le lien ouvre WhatsApp avec un
            message prérempli ; rien n&apos;est envoyé sans vous.
          </p>
          {lienRelance ? (
            <a
              href={lienRelance}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-12 self-start rounded-xl bg-status-paye px-4 py-3 font-medium text-white"
            >
              Relancer sur WhatsApp
            </a>
          ) : (
            <p className="text-sm text-status-impaye">
              Aucun numéro sénégalais valide sur la fiche : relance impossible.
            </p>
          )}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl bg-card p-4">
          <h2 className="mb-2 font-semibold text-ink">Identité</h2>
          <Ligne libelle="Téléphone" valeur={fiche.telephone} />
          <Ligne libelle="Téléphone pro" valeur={fiche.telephone_pro} />
          <Ligne libelle="E-mail pro" valeur={fiche.email_pro} />
          <Ligne
            libelle="Adresse"
            valeur={[fiche.adresse, fiche.ville_region].filter(Boolean).join(", ")}
          />
          <Ligne libelle="NINEA" valeur={fiche.ninea} />
          <Ligne libelle="RCCM" valeur={fiche.rccm} />
        </div>
        <div className="rounded-2xl bg-card p-4">
          <h2 className="mb-2 font-semibold text-ink">Activité</h2>
          <Ligne libelle="Inscrite le" valeur={date(fiche.cree_le)} />
          <Ligne libelle="Dernière activité" valeur={date(fiche.derniere_activite)} />
          <Ligne libelle="Dernière vente" valeur={date(fiche.derniere_vente)} />
          <Ligne libelle="Statut du compte" valeur={fiche.actif ? "Active" : "Suspendue"} />
        </div>
      </div>

      {expireLe && donnees ? (
        <section className="flex flex-col gap-4">
          <CompteAReboursAcces expireLe={expireLe} />
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard label="Vendu (mois)" value={montantOuTiret(donnees.stats.chiffreAffaires)} />
            <StatCard label="Dépenses (mois)" value={montantOuTiret(donnees.stats.totalDepenses)} />
            <StatCard
              label="Caisse + poche"
              value={montantOuTiret(donnees.stats.soldeCaisse + donnees.stats.soldePoche)}
            />
            <StatCard label="On lui doit" value={montantOuTiret(donnees.stats.totalCreancesEnCours)} />
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="rounded-2xl bg-card p-4">
              <h2 className="mb-2 font-semibold text-ink">Ventes récentes</h2>
              {donnees.ventes.length === 0 && <p className="text-sm text-ink-muted">Aucune vente.</p>}
              {donnees.ventes.map((v) => (
                <Ligne key={v.id} libelle={`${date(v.date)} · ${v.description}`} valeur={montantOuTiret(v.montant)} />
              ))}
            </div>
            <div className="rounded-2xl bg-card p-4">
              <h2 className="mb-2 font-semibold text-ink">Clients</h2>
              {donnees.clients.length === 0 && <p className="text-sm text-ink-muted">Aucun client.</p>}
              {donnees.clients.map((c) => (
                <Ligne key={c.id} libelle={c.nom} valeur={c.telephone} />
              ))}
            </div>
            <div className="rounded-2xl bg-card p-4">
              <h2 className="mb-2 font-semibold text-ink">Crédits en cours</h2>
              {donnees.credits.length === 0 && <p className="text-sm text-ink-muted">Aucun crédit.</p>}
              {donnees.credits.map((c) => (
                <Ligne
                  key={c.id}
                  libelle={`${c.client}${c.echeance ? ` · échéance ${date(c.echeance)}` : ""}`}
                  valeur={montantOuTiret(c.restant)}
                />
              ))}
            </div>
          </div>
        </section>
      ) : (
        <AccesDonneesForm commercantId={id} />
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl bg-card p-4">
          <h2 className="mb-3 font-semibold text-ink">Compte</h2>
          <CommercantToggleActif commercantId={id} actif={fiche.actif} />
        </div>
        <div className="rounded-2xl bg-card p-4">
          <h2 className="mb-3 font-semibold text-ink">Envoyer un email</h2>
          <CommercantSendEmail commercantId={id} />
        </div>
        <div className="rounded-2xl bg-card p-4">
          <h2 className="mb-3 font-semibold text-ink">Code de l&apos;app</h2>
          <CommercantCodeApp commercantId={id} />
        </div>
      </div>

      <div className="rounded-2xl bg-card p-4">
        <h2 className="mb-2 font-semibold text-ink">Actions de l&apos;équipe sur ce compte</h2>
        {historique.length === 0 ? (
          <p className="text-sm text-ink-muted">Aucune action visible.</p>
        ) : (
          <ul className="flex flex-col">
            {historique.map((log) => (
              <li key={log.id} className="border-b border-line py-2 text-sm last:border-b-0">
                <span className="text-ink">
                  {LIBELLES_ACTION[log.action] ?? log.action}
                  {log.resultat && log.resultat !== "succes" ? ` (${log.resultat})` : ""}
                </span>
                <span className="text-ink-muted">
                  {" "}
                  · {new Date(log.created_at).toLocaleString("fr-FR")} · {log.adminNom}
                  {log.role_au_moment ? ` (${log.role_au_moment})` : ""}
                </span>
                {log.motif && <p className="text-ink-muted">Motif : {log.motif}</p>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
