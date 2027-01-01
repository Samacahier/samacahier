import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Politique de confidentialité" };

const SECTIONS: { id?: string; titre: string; points: string[] }[] = [
  {
    titre: "Ce que nous gardons",
    points: [
      "Votre compte : numéro de téléphone ou e-mail, nom, mot de passe ou code (jamais lisible par nous).",
      "Votre commerce : nom, activité, adresse, ville, téléphone et e-mail professionnels, logo, NINEA et RCCM si vous les saisissez.",
      "Votre cahier : produits et leurs photos, ventes, dépenses, caisse, stock, fournisseurs, devis et factures.",
      "Vos clients, si vous les saisissez : nom, téléphone, quartier, numéro de pièce d'identité, sommes dues et remboursements.",
      "Vos employés : nom, numéro de téléphone, droits donnés, et les opérations faites par chacun.",
      "Sur l'application téléphone : le modèle et un identifiant de l'appareil lié à votre compte.",
    ],
  },
  {
    titre: "Pourquoi",
    points: [
      "Faire fonctionner votre cahier, le retrouver sur un autre appareil et protéger votre compte.",
      "Vous aider quand vous le demandez, et vous envoyer les messages liés à votre compte.",
      "Nous ne vendons pas vos données et nous n'affichons pas de publicité.",
    ],
  },
  {
    titre: "Qui peut les voir",
    points: [
      "Vous, et vos employés dans la limite des droits que vous leur donnez.",
      "Notre équipe voit la fiche de votre commerce (nom, contact, activité du compte). Pour consulter votre cahier, elle doit d'abord ouvrir un accès avec un motif, limité dans le temps et enregistré.",
      "Nos prestataires techniques, pour leur seul service : Supabase (base de données et fichiers), Vercel (hébergement du site), Resend (envoi d'e-mails) et Sentry (signalement des pannes de l'application téléphone, sans données de vos clients).",
    ],
  },
  {
    titre: "Appareil photo et photos",
    points: [
      "L'application téléphone les utilise seulement quand vous ajoutez une photo de produit ou lisez un code-barres. L'empreinte ou le visage servant à ouvrir l'application restent sur votre téléphone.",
    ],
  },
  {
    titre: "Combien de temps",
    points: [
      "Tant que votre compte existe. Vous pouvez le supprimer sur le site dans Paramètres, ou dans l'application : Plus, puis Supprimer mon compte. Votre commerce, son cahier et les comptes de vos employés sont alors effacés.",
    ],
  },
  {
    id: "supprimer-mon-compte",
    titre: "Supprimer mon compte",
    points: [
      "Dans l'application Sama Cahier : Plus, puis Supprimer mon compte.",
      "Sur le site : Paramètres, puis Supprimer mon compte.",
      "Sans accès à l'un ni à l'autre : écrivez à contact@suturagroupe.com avec le numéro du compte.",
      "Sont effacés : le commerce, le cahier, les photos et les comptes des employés. Le journal de sécurité garde les opérations de notre équipe sur le compte (date, identifiant technique, parfois le nom du commerce).",
      "Si vous supprimez depuis le site ou par e-mail, désinstallez aussi l'application pour effacer la copie du téléphone.",
    ],
  },
  {
    titre: "Vos droits",
    points: [
      "Vous pouvez demander à voir, corriger ou effacer vos données en écrivant à contact@suturagroupe.com.",
      "Les noms et numéros de vos clients sont sous votre responsabilité : ne notez que ce qui est utile à votre commerce et corrigez-le s'ils le demandent.",
      "Au Sénégal, la loi n° 2008-12 protège les données personnelles. Vous pouvez aussi saisir la Commission de protection des données personnelles (CDP).",
    ],
  },
];

export default function ConfidentialitePage() {
  return (
    <main className="min-h-screen bg-card text-ink">
      <div className="mx-auto flex max-w-2xl flex-col gap-6 px-5 py-10">
      <Link href="/" className="lien-tactile text-sm font-medium text-accent">
        ← Accueil
      </Link>
      <h1 className="text-2xl font-semibold text-ink">Politique de confidentialité</h1>
      <p className="text-sm text-ink-muted">
        Sama Cahier est édité par NextLab Africa SUTURA, Sénégal. Cette page explique ce que le site et l&apos;application téléphone gardent sur
        vous et vos clients. Dernière mise à jour : 31 décembre 2026.
      </p>
      {SECTIONS.map((section) => (
        <section key={section.titre} id={section.id} className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold text-ink">{section.titre}</h2>
          <ul className="flex list-disc flex-col gap-1.5 pl-5 text-ink">
            {section.points.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        </section>
      ))}
      </div>
    </main>
  );
}
