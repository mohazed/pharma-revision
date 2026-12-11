// Mélange des propositions d'un QCM, à l'affichage uniquement.
//
// Principe : les fichiers de contenu ne changent jamais. Chaque proposition garde son numéro d'origine
// (celui du fichier) ; seule sa position à l'écran change. La progression, les notes et les anciens
// résultats restent donc valables : ils ne contiennent que des numéros d'origine.
//
// L'ordre est déterministe (graine = id de la question) : il est identique pendant la réponse, dans la
// correction, dans les résultats et dans « Mes erreurs ».
import type { Qcm } from "./types";

type QcmMelangeable = Pick<Qcm, "id" | "enonce" | "options" | "explication" | "origine">;

/** Propositions « fourre-tout » : elles restent en dernier, comme à l'EMD. */
const FOURRE_TOUT = /^\s*(toutes?\s+les\s+(propositions|réponses)\s+sont|aucune\s+(réponse|proposition)\s+n['’]est)/i;

export const estFourreTout = (option: string) => FOURRE_TOUT.test(option);

// Une lettre b–e isolée (pas « c'est », « d'un », « 2e », « e.g. »…).
const LETTRE_ISOLEE = /(?<![\p{L}\p{N}_'’\-.])[b-e](?![\p{L}\p{N}_]|['’]\p{L}|\.\p{L})/u;
// « (a) », « a) », « A) »
const LETTRE_PARENTHESE = /(?<![\p{L}\p{N}])[a-eA-E]\)|\([a-eA-E]\)/u;
// « proposition a », « options a et c », « réponse a »
const MOT_PUIS_A = /(propositions?|options?|réponses?|items?|choix|cases?)\s+\(?a\)?(?![\p{L}\p{N}])/iu;
// « a, b », « a et c », « a ou d », « c et a »
const A_LISTE = /(?<![\p{L}\p{N}'’])a\s*(?:,|et|ou|-|–|à)\s*[b-e](?![\p{L}\p{N}'’])|(?<![\p{L}\p{N}'’])[b-e]\s*(?:,|et|ou)\s*a(?![\p{L}\p{N}'’])/u;

/**
 * Vrai si le texte semble désigner une proposition par sa lettre (« la proposition c est fausse »).
 * Volontairement prudent : un faux positif ne fait que laisser la question dans son ordre d'origine.
 */
export function citeDesLettres(texte: string): boolean {
  return LETTRE_ISOLEE.test(texte) || LETTRE_PARENTHESE.test(texte) || MOT_PUIS_A.test(texte) || A_LISTE.test(texte);
}

/** Vrai si l'ordre des propositions de cette question peut être modifié sans rendre le texte faux. */
export function estMelangeable(q: QcmMelangeable): boolean {
  if (q.origine === "annale") return false; // transcription d'un examen réel : ordre d'origine conservé
  if (q.options.length < 3) return false;
  if (citeDesLettres(q.explication ?? "") || citeDesLettres(q.enonce ?? "")) return false;
  return !q.options.some((o) => !estFourreTout(o) && citeDesLettres(o));
}

/** Générateur pseudo-aléatoire déterministe (mulberry32) alimenté par un hachage FNV-1a de la graine. */
function generateur(graine: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < graine.length; i++) {
    h ^= graine.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const cache = new WeakMap<object, number[]>();

/**
 * Ordre d'affichage : `ordre[position] = numéro d'origine de la proposition affichée à cette position`.
 * Identité si la question ne doit pas être mélangée.
 */
export function ordreAffichage(q: QcmMelangeable): number[] {
  const memo = cache.get(q);
  if (memo) return memo;
  const n = q.options.length;
  const identite = Array.from({ length: n }, (_, i) => i);
  let ordre = identite;
  if (estMelangeable(q)) {
    const fixes = identite.filter((i) => estFourreTout(q.options[i]));
    const mobiles = identite.filter((i) => !estFourreTout(q.options[i]));
    if (mobiles.length >= 2) {
      const alea = generateur(q.id);
      for (let i = mobiles.length - 1; i > 0; i--) {
        const j = Math.floor(alea() * (i + 1));
        [mobiles[i], mobiles[j]] = [mobiles[j], mobiles[i]];
      }
      ordre = [...mobiles, ...fixes];
    }
  }
  cache.set(q, ordre);
  return ordre;
}

/** Positions (à l'écran) des bonnes réponses, dans l'ordre d'affichage. */
export function positionsBonnes(q: QcmMelangeable & Pick<Qcm, "correctes">): number[] {
  const bonnes = new Set(q.correctes);
  return ordreAffichage(q).flatMap((origine, position) => (bonnes.has(origine) ? [position] : []));
}
