import type { Metadata } from "next";
import { Bricolage_Grotesque, Inter } from "next/font/google";
import type { ReactNode } from "react";
import Footer from "@/components/landing/Footer";
import Header from "@/components/landing/Header";

const bricolageGrotesque = Bricolage_Grotesque({
  variable: "--font-bricolage-grotesque",
  subsets: ["latin"],
  weight: ["400", "600", "700", "800"],
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "Politique de confidentialité",
  description:
    "Ce que l'application Sama Cahier garde, pourquoi, où, et comment exercer vos droits.",
  alternates: { canonical: "/confidentialite" },
};

function Section({ titre, children }: { titre: string; children: ReactNode }) {
  return (
    <section className="mt-10">
      <h2 className="font-display text-[22px] font-bold tracking-tight">{titre}</h2>
      <div className="mt-3 space-y-3 text-[16px] leading-relaxed text-ink-muted">
        {children}
      </div>
    </section>
  );
}

function Liste({ children }: { children: ReactNode }) {
  return <ul className="list-disc space-y-2 pl-5">{children}</ul>;
}

export default function ConfidentialitePage() {
  return (
    <div
      className={`${bricolageGrotesque.variable} ${inter.variable} font-body min-h-screen bg-page text-ink`}
    >
      <Header />
      <main className="mx-auto max-w-[760px] px-5 pt-14 pb-10 sm:px-7">
        <h1 className="font-display text-[34px] leading-tight font-extrabold tracking-tight">
          Politique de confidentialité
        </h1>
        <p className="mt-2 text-sm text-ink-muted">
          <em>Dernière mise à jour : 21 décembre 2026</em>
        </p>
        <p className="mt-6 text-[16px] leading-relaxed text-ink-muted">
          Sama·Cahier est un cahier de boutique sur téléphone : ventes, crédits
          clients, stock, caisse. Cette page explique, avec des mots simples,
          quelles informations l&apos;application garde, pourquoi, et ce que
          vous pouvez en faire.
        </p>

        <Section titre="1. Qui est responsable">
          <p>
            <strong className="text-ink">NextLab Africa SUTURA</strong>,
            Sénégal.
          </p>
          <p>
            Contact : WhatsApp <strong className="text-ink">+221 78 484 94 62</strong>{" "}
            · e-mail{" "}
            <a
              className="font-semibold text-accent-dark underline"
              href="mailto:contact@suturagroupe.com"
            >
              contact@suturagroupe.com
            </a>
            .
          </p>
        </Section>

        <Section titre="2. Ce que l'application garde">
          <p className="font-semibold text-ink">Votre compte</p>
          <Liste>
            <li>
              votre numéro de téléphone, votre prénom, le nom de votre boutique
              et votre activité ;
            </li>
            <li>
              votre code secret à 4 chiffres, <strong>jamais en clair</strong> :
              il est transformé de façon irréversible, personne ne peut le
              relire, pas même nous ;
            </li>
            <li>
              si vous aviez un ancien compte du site : votre adresse e-mail.
            </li>
          </Liste>
          <p className="font-semibold text-ink">Votre téléphone</p>
          <Liste>
            <li>
              un identifiant créé par l&apos;application et le modèle du
              téléphone. Ils servent à une seule chose : lier votre compte à{" "}
              <strong>un seul téléphone</strong>, pour que personne d&apos;autre
              ne l&apos;ouvre.
            </li>
          </Liste>
          <p className="font-semibold text-ink">
            Votre cahier (ce que vous écrivez)
          </p>
          <Liste>
            <li>
              vos ventes, vos produits et leur stock, vos dépenses, votre caisse
              et vos remboursements ;
            </li>
            <li>les photos de produits, si vous en ajoutez ;</li>
            <li>
              vos clients à crédit : nom et téléphone, et,{" "}
              <strong>seulement si vous les saisissez</strong>, le quartier et
              un numéro de pièce d&apos;identité. Ces informations concernent
              vos clients : vous en êtes responsable devant eux, ne saisissez que
              ce qui est utile pour les relancer.
            </li>
          </Liste>
          <p className="font-semibold text-ink">
            Ce que l&apos;application ne fait pas
          </p>
          <Liste>
            <li>
              aucune publicité, aucun outil de suivi ou de statistiques sur vos
              habitudes ;
            </li>
            <li>
              aucune lecture de vos contacts, de votre position ni de votre
              micro ;
            </li>
            <li>aucune vente ni cession de vos données.</li>
          </Liste>
        </Section>

        <Section titre="3. Pourquoi">
          <Liste>
            <li>
              faire fonctionner votre cahier, même sans réseau, puis le mettre à
              jour quand le réseau revient ;
            </li>
            <li>
              protéger votre compte (un seul téléphone, verrouillage, limite
              d&apos;essais du code) ;
            </li>
            <li>vous aider quand vous contactez le support.</li>
          </Liste>
        </Section>

        <Section titre="4. Où sont les données">
          <Liste>
            <li>
              <strong>Sur votre téléphone</strong> : votre cahier est d&apos;abord
              écrit sur le téléphone. C&apos;est ce qui permet de travailler sans
              réseau.
            </li>
            <li>
              <strong>Sur nos serveurs</strong> : une copie est envoyée dès
              qu&apos;il y a du réseau, pour ne pas la perdre si le téléphone
              casse. Hébergement : <strong>Supabase</strong>, région{" "}
              <strong>Europe (Francfort, Allemagne)</strong>. Les données sont
              isolées : chaque commerçant ne voit que les siennes.
            </li>
            <li>
              Le code local de verrouillage (si votre téléphone n&apos;a ni
              empreinte ni verrouillage d&apos;écran) reste{" "}
              <strong>uniquement</strong> sur le téléphone, jamais envoyé.
            </li>
          </Liste>
        </Section>

        <Section titre="5. Autorisations demandées">
          <Liste>
            <li>
              <strong>Appareil photo, photos</strong> : ajouter la photo d&apos;un
              produit (facultatif).
            </li>
            <li>
              <strong>Empreinte ou Face ID</strong> : ouvrir le cahier. Le
              téléphone fait la vérification :{" "}
              <strong>
                l&apos;application ne reçoit ni votre empreinte ni votre visage
              </strong>
              .
            </li>
          </Liste>
        </Section>

        <Section titre="6. Avec qui c'est partagé">
          <Liste>
            <li>
              <strong>Avec personne, à des fins commerciales.</strong>
            </li>
            <li>
              <strong>Hébergement</strong> : Supabase conserve les données pour
              notre compte, sous contrat.
            </li>
            <li>
              <strong>WhatsApp</strong> : seulement quand <strong>vous</strong>{" "}
              touchez « Relancer » ou « Envoyer sur mon WhatsApp ». Le message
              part de votre WhatsApp ; l&apos;application ne lit pas vos
              conversations.
            </li>
            <li>
              <strong>Autorités</strong> : uniquement si la loi l&apos;exige.
            </li>
          </Liste>
        </Section>

        <Section titre="7. Combien de temps">
          <p>
            Tant que votre compte existe. Si vous demandez la suppression, votre
            compte et votre cahier sont effacés de nos serveurs sous{" "}
            <strong>30 jours</strong>. Les sauvegardes disparaissent ensuite au
            rythme de leur renouvellement.
          </p>
        </Section>

        <Section titre="8. Vos droits">
          <p>
            Vous pouvez demander à tout moment : voir vos données, les corriger,
            les récupérer, ou <strong>supprimer votre compte</strong>. Écrivez-nous
            sur WhatsApp ou par e-mail depuis le numéro de votre compte. Nous
            répondons sous 30 jours.
          </p>
          <p>
            Se déconnecter dans « Plus » ne supprime rien sur le téléphone. Pour
            tout effacer sur le téléphone, désinstallez l&apos;application.
          </p>
          <p>
            Si vous pensez que vos droits ne sont pas respectés, vous pouvez
            saisir la{" "}
            <strong>Commission de Protection des Données Personnelles (CDP)</strong>{" "}
            du Sénégal. Cette politique s&apos;appuie sur la loi sénégalaise n°
            2008-12 sur la protection des données à caractère personnel.
          </p>
        </Section>

        <Section titre="9. Sécurité">
          <p>
            Connexion chiffrée, code secret conservé sous forme irréversible,
            compte lié à un seul téléphone, verrouillage de l&apos;application
            après 2 minutes en arrière-plan, déconnexion après 5 essais ratés.
            Aucun système n&apos;est parfait : si vous perdez votre téléphone,
            écrivez-nous pour le délier.
          </p>
        </Section>

        <Section titre="10. Enfants">
          <p>
            L&apos;application s&apos;adresse aux commerçants adultes. Nous ne
            collectons pas sciemment de données sur des mineurs.
          </p>
        </Section>

        <Section titre="11. Changements">
          <p>
            Si cette politique change de façon importante, vous le verrez dans
            l&apos;application avant l&apos;entrée en vigueur. La date en haut de
            page indique la dernière mise à jour.
          </p>
        </Section>
      </main>
      <Footer />
    </div>
  );
}
