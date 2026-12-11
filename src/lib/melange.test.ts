import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { citeDesLettres, estFourreTout, estMelangeable, ordreAffichage, positionsBonnes } from "./melange";
import { noterQuestion } from "./scoring";
import type { Qcm } from "./types";

function qcm(partiel: Partial<Qcm> = {}): Qcm {
  return {
    id: "mod/cours/qcm-001",
    type: "multiple",
    enonce: "Concernant la diffusion passive :",
    options: ["Elle est saturable", "Elle suit la loi de Fick", "Elle consomme de l'ATP", "Elle est rapide", "Toutes les propositions sont correctes"],
    correctes: [1],
    explication: "La diffusion passive suit la loi de Fick, sans énergie ni saturation.",
    ...partiel,
  };
}

describe("citeDesLettres", () => {
  it.each([
    "La proposition c inverse les définitions.",
    "Les propositions d et e sont erronées.",
    "a) Fausse : la voie rectale",
    "Seules (a) et (c) sont justes",
    "a, b, c sont des exemples",
    "b et c sont fausses",
    "Option a fausse",
  ])("détecte : %s", (t) => expect(citeDesLettres(t)).toBe(true));

  it.each([
    "La diffusion passive suit la loi de Fick.",
    "C'est un phénomène d'équilibre qui n'est pas saturable.",
    "Elle dépend de l'ordre un, pas de l'ordre zéro.",
    "Le temps de demi-vie est constant (t½).",
  ])("ne détecte pas : %s", (t) => expect(citeDesLettres(t)).toBe(false));
});

describe("estFourreTout", () => {
  it.each(["Toutes les propositions sont correctes", "Toutes les propositions sont fausses", "Aucune réponse n'est juste", "Toutes les réponses sont justes"])(
    "reconnaît : %s",
    (t) => expect(estFourreTout(t)).toBe(true),
  );
  it("ignore une proposition ordinaire", () => expect(estFourreTout("Aucune modification")).toBe(false));
});

describe("ordreAffichage", () => {
  it("renvoie une permutation des numéros d'origine", () => {
    const o = ordreAffichage(qcm());
    expect([...o].sort()).toEqual([0, 1, 2, 3, 4]);
  });

  it("est déterministe pour une même question", () => {
    expect(ordreAffichage(qcm())).toEqual(ordreAffichage(qcm()));
  });

  it("garde « Toutes les propositions… » en dernière position", () => {
    for (let n = 0; n < 200; n++) {
      const o = ordreAffichage(qcm({ id: `x/y/qcm-${n}` }));
      expect(o[4]).toBe(4);
    }
  });

  it("garde « Aucune réponse n'est juste » en dernier même si elle n'est pas en position e", () => {
    const q = qcm({ options: ["A1", "B2", "C3", "Aucune réponse n'est juste", "D4"], correctes: [3] });
    const o = ordreAffichage(q);
    expect(o[4]).toBe(3);
    expect([...o].sort()).toEqual([0, 1, 2, 3, 4]);
  });

  it("ne mélange pas les annales", () => {
    expect(ordreAffichage(qcm({ origine: "annale" }))).toEqual([0, 1, 2, 3, 4]);
  });

  it("ne mélange pas une question dont l'explication cite des lettres", () => {
    expect(ordreAffichage(qcm({ explication: "La proposition c est fausse." }))).toEqual([0, 1, 2, 3, 4]);
  });

  it("ne mélange pas une question dont une proposition cite des lettres", () => {
    expect(ordreAffichage(qcm({ options: ["a et c sont justes", "X", "Y", "Z", "Toutes les propositions sont fausses"] }))).toEqual([0, 1, 2, 3, 4]);
  });

  it("produit des ordres variés selon l'id", () => {
    const vus = new Set<string>();
    for (let n = 0; n < 100; n++) vus.add(ordreAffichage(qcm({ id: `a/b/qcm-${n}` })).join(""));
    expect(vus.size).toBeGreaterThan(10);
  });
});

describe("la note ne dépend pas de l'ordre d'affichage", () => {
  it("cocher la bonne proposition à l'écran donne la même note qu'avant", () => {
    for (let n = 0; n < 50; n++) {
      const q = qcm({ id: `n/${n}`, type: "multiple", correctes: [0, 2] });
      const ordre = ordreAffichage(q);
      // l'étudiant coche, à l'écran, les positions des bonnes réponses ; la progression stocke les numéros d'origine
      const cochees = positionsBonnes(q).map((p) => ordre[p]).sort();
      expect(cochees).toEqual([0, 2]);
      expect(noterQuestion(q, cochees)).toBe(1);
    }
  });

  it("positionsBonnes renvoie les lettres à l'écran, cohérentes avec l'ordre", () => {
    const q = qcm({ correctes: [1] });
    const ordre = ordreAffichage(q);
    expect(positionsBonnes(q).map((p) => ordre[p])).toEqual([1]);
  });
});

describe("contenu réel", () => {
  const racine = path.resolve(process.cwd(), "content");
  const questions: Qcm[] = [];
  const lire = (f: string) => {
    const j = JSON.parse(fs.readFileSync(f, "utf8"));
    const liste: Qcm[] = Array.isArray(j) ? j : j.questions ?? [];
    for (const q of liste) {
      if (Array.isArray(q.options)) questions.push(q);
      for (const s of (q as unknown as { questions?: Qcm[] }).questions ?? []) if (Array.isArray(s.options)) questions.push(s);
    }
  };
  (function parcourir(d: string) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) {
        if (!e.name.startsWith("_")) parcourir(f);
      } else if (e.name === "qcm.json" || e.name === "cas.json") lire(f);
    }
  })(racine);

  it("charge un volume réaliste de questions", () => expect(questions.length).toBeGreaterThan(1000));

  it("chaque ordre est une permutation et conserve les bonnes réponses", () => {
    for (const q of questions) {
      const o = ordreAffichage(q);
      expect([...o].sort()).toEqual(q.options.map((_, i) => i));
      const nouvelles = positionsBonnes(q);
      expect(nouvelles.length).toBe(q.correctes.length);
      expect(nouvelles.map((p) => o[p]).sort()).toEqual([...q.correctes].sort());
    }
  });

  it("ne mélange jamais une question dont un texte cite une lettre de proposition", () => {
    for (const q of questions) {
      const cite = citeDesLettres(q.explication ?? "") || citeDesLettres(q.enonce ?? "") || q.options.some((o) => !estFourreTout(o) && citeDesLettres(o));
      if (cite) expect(ordreAffichage(q)).toEqual(q.options.map((_, i) => i));
    }
  });

  it("garde plus de 95 % des questions hors annales mélangeables (règle n°7 de SCHEMA.md)", () => {
    const horsAnnales = questions.filter((q) => q.origine !== "annale");
    const part = horsAnnales.filter(estMelangeable).length / horsAnnales.length;
    // Si ce test échoue : du contenu récent cite des lettres de propositions (« la proposition c… »).
    // Réécrire l'explication en désignant les propositions par leur contenu.
    expect(part).toBeGreaterThan(0.95);
  });

  it("rééquilibre les lettres justes (plus de 'toujours a, b, c')", () => {
    const parLettre = [0, 0, 0, 0, 0];
    let total = 0;
    for (const q of questions) {
      if (!estMelangeable(q)) continue;
      for (const p of positionsBonnes(q)) {
        parLettre[p]++;
        total++;
      }
    }
    // hors « fourre-tout » (toujours en e), chaque lettre a–d doit être proche de 1/4 des bonnes réponses
    const partsAD = parLettre.slice(0, 4).map((n) => n / (total - parLettre[4]));
    for (const part of partsAD) {
      expect(part).toBeGreaterThan(0.18);
      expect(part).toBeLessThan(0.32);
    }
  });
});
