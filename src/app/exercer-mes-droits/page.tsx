import type { Metadata } from "next";
import PageLegale from "@/components/legal/PageLegale";

export const metadata: Metadata = {
  title: "Exercer mes droits",
  description: "Voir, récupérer, corriger ou effacer vos données Sama Cahier.",
  alternates: { canonical: "/exercer-mes-droits" },
};

export default function DroitsPage() {
  return (
    <PageLegale titre={"Exercer mes droits"} date={"Version du 1er janvier 2027"}>
      <p><strong>{"Le plus rapide."}</strong>{" Pour tout effacer, ouvrez l'application : "}<strong>{"Plus"}</strong>{", puis "}<strong>{"Supprimer mon compte"}</strong>{". Votre code vous est redemandé et il faut du réseau. C'est définitif."}</p>
      <h2>{"Ce que vous pouvez demander"}</h2>
      <table><thead><tr><th>{"Demande"}</th><th>{"Ce que vous obtenez"}</th></tr></thead><tbody><tr key="0"><td><strong>{"Voir"}</strong></td><td>{"La liste de ce que nous gardons sur vous"}</td></tr><tr key="1"><td><strong>{"Récupérer"}</strong></td><td>{"Une copie de votre cahier"}</td></tr><tr key="2"><td><strong>{"Corriger"}</strong></td><td>{"Une information fausse est rectifiée (beaucoup se corrigent directement dans l'application)"}</td></tr><tr key="3"><td><strong>{"Vous opposer"}</strong></td><td>{"Nous arrêtons un usage que vous refusez, quand le service peut continuer sans lui"}</td></tr><tr key="4"><td><strong>{"Effacer"}</strong></td><td>{"Votre compte, votre cahier, vos photos et les comptes de vos employés sont supprimés"}</td></tr></tbody></table>
      <p>{"Le journal de sécurité de notre équipe (date, identifiant technique, parfois le nom du commerce) est conservé après un effacement. Les sauvegardes disparaissent au rythme de leur renouvellement."}</p>
      <h2>{"Comment faire la demande"}</h2>
      <p>{"Écrivez-nous :"}</p>
      <ul><li>{"WhatsApp : "}<strong>{"+221 78 484 94 62"}</strong>{" ;"}</li><li>{"e-mail : "}<strong><a href="mailto:contact@suturagroupe.com">{"contact@suturagroupe.com"}</a></strong>{"."}</li></ul>
      <p>{"Indiquez :"}</p>
      <ol><li>{"le numéro de téléphone de votre compte ;"}</li><li>{"ce que vous demandez : voir, récupérer, corriger, vous opposer ou effacer."}</li></ol>
      <p>{"Écrivez si possible "}<strong>{"depuis le numéro du compte"}</strong>{". Sinon, nous vous demanderons de quoi vérifier que c'est bien vous. N'envoyez jamais votre code à 4 chiffres, ni une photo de pièce d'identité sans qu'on vous l'ait demandée."}</p>
      <p><strong>{"Modèle de message :"}</strong></p>
      <blockquote><p><em>{"Bonjour, je veux [voir / récupérer / corriger / effacer] mes données Sama Cahier. Le numéro de mon compte est le 7X XXX XX XX."}</em></p></blockquote>
      <p>{"Si vous supprimez votre compte par message, désinstallez aussi l'application pour effacer la copie restée sur le téléphone."}</p>
      <h2>{"Vous êtes le client d'un commerçant"}</h2>
      <p>{"Si votre nom ou votre numéro est dans le cahier d'un commerçant, demandez-lui d'abord de corriger ou d'effacer : c'est lui qui a noté ces informations. Vous pouvez aussi nous écrire avec votre numéro, même sans avoir de compte ; la réponse peut être que nous n'avons rien."}</p>
      <h2>{"Délai et recours"}</h2>
      <p>{"Nous répondons sous "}<strong>{"30 jours"}</strong>{"."}</p>
      <p>{"Si la réponse ne vous convient pas, vous pouvez saisir la "}<strong>{"Commission de Protection des Données Personnelles (CDP)"}</strong>{" du Sénégal (loi n° 2008-12)."}</p>
    </PageLegale>
  );
}
