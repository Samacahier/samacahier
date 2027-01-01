import type { Metadata } from "next";
import PageLegale from "@/components/legal/PageLegale";

export const metadata: Metadata = {
  title: "Politique de confidentialité",
  description: "Ce que l'application Sama Cahier garde, pourquoi, où, et comment exercer vos droits.",
  alternates: { canonical: "/confidentialite" },
};

export default function ConfidentialitePage() {
  return (
    <PageLegale titre={"Politique de confidentialité"} date={"Dernière mise à jour : 1er janvier 2027"}>
      <p>{"Sama·Cahier est un cahier de boutique sur téléphone : ventes, crédits clients, stock, caisse."}</p>
      <p>{"Cette page explique, avec des mots simples, quelles informations l'application garde, pourquoi, et ce que vous pouvez en faire."}</p>
      <p><strong>{"En deux phrases."}</strong>{" Sama·Cahier garde votre compte, votre cahier et ce que vous notez sur vos clients à crédit, pour que vous ne perdiez rien. Nous ne vendons pas ces données et il n'y a pas de publicité."}</p>
      <h2>{"1. Qui est responsable"}</h2>
      <p><strong>{"NextLab Africa SUTURA"}</strong>{", Sénégal."}</p>
      <p>{"Contact : WhatsApp "}<strong>{"+221 78 484 94 62"}</strong>{" · e-mail "}<strong><a href="mailto:contact@suturagroupe.com">{"contact@suturagroupe.com"}</a></strong>{"."}</p>
      <h2>{"2. Ce que l'application garde"}</h2>
      <p><strong>{"Votre compte"}</strong></p>
      <ul><li>{"votre numéro de téléphone, votre prénom, le nom de votre boutique et votre activité ;"}</li><li>{"votre code secret à 4 chiffres, "}<strong>{"jamais en clair"}</strong>{" : il est transformé de façon irréversible, personne ne peut le relire, pas même nous ;"}</li><li>{"si vous aviez un ancien compte du site : votre adresse e-mail."}</li></ul>
      <p><strong>{"Votre téléphone"}</strong></p>
      <ul><li>{"un identifiant créé par l'application et le modèle du téléphone. Ils servent à une seule chose : lier votre compte à "}<strong>{"un seul téléphone"}</strong>{", pour que personne d'autre ne l'ouvre."}</li></ul>
      <p><strong>{"Votre cahier"}</strong>{" (ce que vous écrivez)"}</p>
      <ul><li>{"vos ventes, vos produits et leur stock, vos dépenses, votre caisse et vos remboursements ;"}</li><li>{"les photos de produits, si vous en ajoutez ;"}</li><li>{"vos clients à crédit : nom et téléphone, et, "}<strong>{"seulement si vous les saisissez"}</strong>{", le quartier et un numéro de pièce d'identité. Ces informations concernent vos clients : vous en êtes responsable devant eux, ne saisissez que ce qui est utile pour les relancer."}</li></ul>
      <p><strong>{"Les rapports de plantage"}</strong></p>
      <ul><li>{"si l'application plante, un rapport technique est envoyé : le type d'erreur, l'endroit du programme où elle s'est produite, le modèle du téléphone, la version d'Android ou d'iOS et la version de l'application ;"}</li><li>{"ce rapport est nettoyé "}<strong>{"avant l'envoi"}</strong>{" : aucun nom, numéro de téléphone, adresse e-mail, ni contenu de votre cahier. Il n'est pas lié à votre compte."}</li></ul>
      <p><strong>{"Ce que l'application ne fait pas"}</strong></p>
      <ul><li>{"aucune publicité, aucun outil de suivi ou de statistiques sur vos habitudes ;"}</li><li>{"aucune lecture de vos contacts, de votre position ni de votre micro ;"}</li><li>{"aucune vente ni cession de vos données."}</li></ul>
      <h2>{"3. Pourquoi"}</h2>
      <ul><li>{"faire fonctionner votre cahier, même sans réseau, puis le mettre à jour quand le réseau revient ;"}</li><li>{"protéger votre compte (un seul téléphone, verrouillage, limite d'essais du code) ;"}</li><li>{"vous aider quand vous contactez le support."}</li></ul>
      <p>{"Nous nous appuyons sur votre accord, donné en créant votre compte, et sur le service que vous nous demandez de rendre. La sécurité du compte et la correction des pannes relèvent de notre intérêt à faire fonctionner l'application correctement."}</p>
      <h2>{"4. Où sont les données"}</h2>
      <ul><li><strong>{"Sur votre téléphone"}</strong>{" : votre cahier est d'abord écrit sur le téléphone. C'est ce qui permet de travailler sans réseau."}</li><li><strong>{"Sur nos serveurs"}</strong>{" : une copie est envoyée dès qu'il y a du réseau, pour ne pas la perdre si le téléphone casse. Hébergement : "}<strong>{"Supabase"}</strong>{", région "}<strong>{"Europe (Francfort, Allemagne)"}</strong>{". Les données sont isolées : chaque commerçant ne voit que les siennes."}</li><li>{"Le code local de verrouillage (si votre téléphone n'a ni empreinte ni verrouillage d'écran) reste "}<strong>{"uniquement"}</strong>{" sur le téléphone, jamais envoyé."}</li></ul>
      <h2>{"5. Autorisations demandées"}</h2>
      <table><thead><tr><th>{"Autorisation"}</th><th>{"Pourquoi"}</th></tr></thead><tbody><tr key="0"><td>{"Appareil photo"}</td><td>{"Lire le code-barres d'un produit ou le prendre en photo (facultatif)"}</td></tr><tr key="1"><td>{"Photos"}</td><td>{"Choisir la photo d'un produit (facultatif)"}</td></tr><tr key="2"><td>{"Empreinte ou Face ID"}</td><td>{"Ouvrir le cahier. Le téléphone fait la vérification : "}<strong>{"l'application ne reçoit ni votre empreinte ni votre visage"}</strong></td></tr></tbody></table>
      <h2>{"6. Avec qui c'est partagé"}</h2>
      <ul><li><strong>{"Avec personne, à des fins commerciales."}</strong></li><li><strong>{"Notre équipe"}</strong>{" : les personnes chargées du support et de l'administration peuvent consulter votre compte et votre cahier, y compris les noms et téléphones de vos clients, pour vous aider, corriger une panne ou protéger le service."}</li><li><strong>{"Hébergement"}</strong>{" : Supabase conserve les données pour notre compte, sous contrat."}</li><li><strong>{"Rapports de plantage"}</strong>{" : "}<strong>{"Sentry"}</strong>{" reçoit les rapports décrits plus haut, pour que nous corrigions les erreurs. Région d'hébergement : "}<strong>{"Europe (Francfort, Allemagne)"}</strong>{"."}</li><li><strong>{"WhatsApp"}</strong>{" : seulement quand "}<strong>{"vous"}</strong>{" touchez « Relancer » ou « Envoyer sur mon WhatsApp ». Le message part de votre WhatsApp ; l'application ne lit pas vos conversations."}</li><li><strong>{"Autorités"}</strong>{" : uniquement si la loi l'exige."}</li></ul>
      <p>{"Supabase et Sentry conservent les données en Europe, donc hors du Sénégal."}</p>
      <h2 id="supprimer-mon-compte">{"7. Combien de temps"}</h2>
      <p>{"Tant que votre compte existe. Vous pouvez le supprimer dans l’application ("}<strong>{"Plus"}</strong>{", puis "}<strong>{"Supprimer mon compte"}</strong>{") : votre compte, votre cahier, vos photos et les comptes de vos employés sont alors effacés. Si vous nous le demandez par message, nous le faisons sous "}<strong>{"30 jours"}</strong>{". Les sauvegardes disparaissent ensuite au rythme de leur renouvellement."}</p>
      <p>{"Le journal de sécurité garde les opérations de notre équipe sur le compte (date, identifiant technique, parfois le nom du commerce)."}</p>
      <h2>{"8. Vos droits"}</h2>
      <p>{"Vous pouvez demander à tout moment : voir vos données, les corriger, les récupérer, vous opposer à un usage, ou "}<strong>{"supprimer votre compte"}</strong>{". La marche à suivre est sur la page "}<a href="/exercer-mes-droits">{"Exercer mes droits"}</a>{". Nous répondons sous 30 jours."}</p>
      <p><strong>{"Vous êtes le client d'un commerçant"}</strong>{" et votre nom est dans son cahier ? C'est ce commerçant qui a noté ces informations : adressez-vous d'abord à lui. Vous pouvez aussi nous écrire."}</p>
      <p>{"Se déconnecter dans « Plus » ne supprime rien sur le téléphone. Si vous supprimez votre compte depuis le site ou par message, désinstallez aussi l'application pour effacer la copie du téléphone."}</p>
      <p>{"Si vous pensez que vos droits ne sont pas respectés, vous pouvez saisir la "}<strong>{"Commission de Protection des Données Personnelles (CDP)"}</strong>{" du Sénégal. Cette politique s'appuie sur la loi sénégalaise n° 2008-12 sur la protection des données à caractère personnel."}</p>
      <h2>{"9. Sécurité"}</h2>
      <p>{"Connexion chiffrée, code secret conservé sous forme irréversible, compte lié à un seul téléphone, verrouillage de l'application après 2 minutes en arrière-plan, déconnexion après 5 essais ratés. Aucun système n'est parfait : si vous perdez votre téléphone, écrivez-nous pour le délier."}</p>
      <h2>{"10. Enfants"}</h2>
      <p>{"L'application s'adresse aux commerçants adultes. Nous ne collectons pas sciemment de données sur des mineurs."}</p>
      <h2>{"11. Changements"}</h2>
      <p>{"Si cette politique change de façon importante, vous le verrez dans l'application avant l'entrée en vigueur. La date en haut de page indique la dernière mise à jour."}</p>
    </PageLegale>
  );
}
