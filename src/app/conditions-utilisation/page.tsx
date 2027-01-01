import type { Metadata } from "next";
import PageLegale from "@/components/legal/PageLegale";

export const metadata: Metadata = {
  title: "Conditions d'utilisation",
  description: "Les règles d'utilisation de Sama Cahier.",
  alternates: { canonical: "/conditions-utilisation" },
};

export default function ConditionsPage() {
  return (
    <PageLegale titre={"Conditions d'utilisation"} date={"Version du 1er janvier 2027"}>
      <p><strong>{"En deux phrases."}</strong>{" Sama·Cahier est un cahier de boutique sur téléphone : ventes, crédits clients, stock, caisse. Vous y notez vos propres comptes ; vous restez responsable de ce que vous écrivez et de vos relations avec vos clients."}</p>
      <h2>{"1. Qui édite le service"}</h2>
      <p><strong>{"NextLab Africa SUTURA"}</strong>{", Sénégal."}</p>
      <p>{"Contact : WhatsApp "}<strong>{"+221 78 484 94 62"}</strong>{" · e-mail "}<strong><a href="mailto:contact@suturagroupe.com">{"contact@suturagroupe.com"}</a></strong>{"."}</p>
      <p>{"Créer un compte ou utiliser l'application, c'est accepter ces conditions."}</p>
      <h2>{"2. Ce que fait l'application, et ce qu'elle ne fait pas"}</h2>
      <p>{"Elle vous permet de noter vos ventes, vos crédits et remboursements, votre stock, vos dépenses et votre caisse, même sans réseau, et de préparer des messages de relance."}</p>
      <p>{"Elle "}<strong>{"ne"}</strong>{" :"}</p>
      <ul><li>{"encaisse "}<strong>{"pas"}</strong>{" d'argent et ne garde pas d'argent : quand vous notez « Wave » ou « Orange Money », vous notez seulement comment le client a payé ;"}</li><li>{"prête "}<strong>{"pas"}</strong>{" d'argent et ne recouvre pas vos crédits à votre place ;"}</li><li>{"remplace "}<strong>{"pas"}</strong>{" une comptabilité officielle, une facture normalisée ni un conseil fiscal."}</li></ul>
      <h2>{"3. Votre compte"}</h2>
      <ul><li>{"Le compte est réservé aux commerçants majeurs."}</li><li>{"Inscrivez-vous avec "}<strong>{"votre"}</strong>{" numéro de téléphone et des informations exactes."}</li><li>{"Votre code à 4 chiffres est personnel. Ne le donnez à personne, pas même à quelqu'un qui dit être de notre équipe."}</li><li>{"Un compte est lié à "}<strong>{"un seul téléphone"}</strong>{". En cas de perte ou de changement, écrivez-nous."}</li><li>{"Si vous avez des employés, vous répondez de ce qu'ils font avec le compte que vous leur ouvrez."}</li></ul>
      <h2>{"4. Vos clients à crédit"}</h2>
      <p>{"Vous notez des informations sur d'autres personnes. Vous vous engagez à :"}</p>
      <ul><li>{"ne noter que ce qui sert à suivre le crédit et à relancer ;"}</li><li>{"dire à vos clients, s'ils le demandent, ce que vous avez noté, et le corriger ;"}</li><li>{"relancer avec respect, sans menace ni humiliation, et ne jamais publier la liste de vos débiteurs."}</li></ul>
      <p>{"Les messages de relance partent de "}<strong>{"votre"}</strong>{" WhatsApp, à votre initiative. Vous en êtes l'auteur."}</p>
      <p>{"Ce qui est écrit dans l'application ne prouve pas à lui seul qu'un client vous doit de l'argent."}</p>
      <h2>{"5. Ce qui est interdit"}</h2>
      <ul><li>{"utiliser l'application pour une activité illégale ;"}</li><li>{"ouvrir le compte de quelqu'un d'autre ;"}</li><li>{"essayer de contourner les protections, d'accéder aux données d'autres commerçants ou de gêner le service."}</li></ul>
      <p>{"En cas d'abus, nous pouvons suspendre le compte. Sauf urgence ou obligation légale, nous vous prévenons et vous pouvez demander une copie de votre cahier."}</p>
      <h2>{"6. Prix"}</h2>
      <p>{"Aujourd'hui, aucun paiement n'est demandé. Si des fonctions deviennent payantes, le prix sera annoncé à l'avance, rien ne sera prélevé sans votre accord, et vous garderez l'accès à ce que vous avez déjà noté."}</p>
      <p>{"Le coût de votre connexion internet reste à votre charge."}</p>
      <h2>{"7. Vos données"}</h2>
      <p>{"Votre cahier vous appartient. Nous l'utilisons seulement pour faire fonctionner le service. Le détail est dans la "}<a href="/confidentialite">{"politique de confidentialité"}</a>{"."}</p>
      <h2>{"8. Disponibilité et responsabilité"}</h2>
      <p>{"Nous faisons de notre mieux, sans garantir que le service fonctionne sans interruption ni erreur. L'application travaille sans réseau, mais ce qui n'a pas encore été envoyé n'existe "}<strong>{"que sur votre téléphone"}</strong>{" : connectez-vous régulièrement."}</p>
      <p>{"Vérifiez vos montants avant de les réclamer à un client. Dans les limites permises par la loi, nous ne répondons pas des pertes indirectes (manque à gagner, crédit non remboursé). Rien ici ne retire les droits que la loi vous accorde."}</p>
      <h2>{"9. Arrêter"}</h2>
      <p>{"Vous pouvez supprimer votre compte à tout moment dans l'application : "}<strong>{"Plus"}</strong>{", puis "}<strong>{"Supprimer mon compte"}</strong>{". L'effacement est définitif."}</p>
      <h2>{"10. Changements"}</h2>
      <p>{"Ces conditions peuvent évoluer. La date de version figure en haut. Un changement important vous sera montré dans l'application avant son entrée en vigueur."}</p>
      <h2>{"11. Droit applicable"}</h2>
      <p>{"Ces conditions sont régies par le droit sénégalais. En cas de désaccord, écrivez-nous d'abord pour chercher une solution ; à défaut, les tribunaux sénégalais sont compétents."}</p>
    </PageLegale>
  );
}
