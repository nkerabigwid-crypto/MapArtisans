import { PLANS, decouperFonctions, type PlanId } from "@/lib/data";
import type { Langue } from "@/lib/langue";

interface TexteFormule {
  name: string;
  audience: string;
  titre: string;
  restantes: string[];
  aVenir: string[];
}

/**
 * Les formules en anglais. Ni prix ni plafond ici : ils viennent de `PLANS`.
 *
 * Une ligne ajoutée à `PLANS` doit l'être ici aussi : un test compte les lignes.
 */
const ANGLAIS: Record<PlanId, TexteFormule> = {
  basique: {
    name: "Basic",
    audience:
      "For the self-employed who want a review after each customer and want to be found, without spending time on it.",
    titre: "What's included",
    restantes: [
      "1 business location: we create your Google profile, or update it, once at the start, from the first paid month",
      "The customers you served get the review request by text message, automatically",
      "Every review gets its reply, good or bad: you read it by email, you say OK, we publish it",
      "Geo-Grid tracking: 1 keyword",
      "Text message report every week",
    ],
    aVenir: [],
  },
  essentiel: {
    name: "Essential",
    audience:
      "For the business that wants to answer every customer, even in the middle of a job, and know where people find it.",
    titre: "Everything in Basic, plus:",
    restantes: [
      "A virtual assistant answers your customers' questions, day and night, on your website or through a simple link",
      "It remembers everything: your website, your frequent questions, and every new answer you give it",
      "QR code to show on your quotes, invoices and vehicles",
      "Geo-Grid tracking: 5 keywords",
      "12 months of position history",
      "AI visibility: every week, we ask AI who it recommends for your trade in your town, and you see how often it is you",
      "Priority support",
    ],
    aVenir: [],
  },
  professionnel: {
    name: "Professional",
    audience:
      "For the business that wants to hand us its Google profile and social media, and keep all its appointments in one place.",
    titre: "Everything in Essential, plus:",
    restantes: [
      "We manage your Google profile all year, and create and manage your Facebook page and Instagram account, from the first paid month",
      "Your online calendar: all your appointments on your phone, nothing forgotten",
      "Appointment finished? The review request goes out by itself",
      "One post a week: you check it by email or WhatsApp, and we publish it once you agree",
    ],
    aVenir: [
      "Coming soon: the same assistant also answers your phone, notes the appointment and alerts you by text message",
    ],
  },
};

export function texteFormule(id: PlanId, langue: Langue): TexteFormule {
  if (langue === "en") return ANGLAIS[id];
  const plan = PLANS.find((p) => p.id === id)!;
  return { name: plan.name, audience: plan.audience, ...decouperFonctions(plan.features) };
}
