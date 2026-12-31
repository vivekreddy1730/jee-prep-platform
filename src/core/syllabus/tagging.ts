/**
 * Free, offline chapter/topic tagging by keywords (default; LLM tagging is optional).
 * Scores each chapter by phrases from its name, aliases, topic names and a small JEE keyword list.
 */
import { normalise } from "./match";

export interface TagChapter {
  id: string;
  name: string;
  subject: string;
  aliases?: string[];
  topics: { id: string; name: string }[];
}

export interface TagResult {
  chapterId: string | null;
  topicId: string | null;
  subject: string | null;
  confidence: number; // 0..1
  matched: string[];
}

/** Extra keywords per chapter (matched against the start of the normalised chapter name). */
const KEYWORDS: [string, string[]][] = [
  ["units", ["dimension", "dimensional", "significant figure", "least count", "vernier", "screw gauge", "error", "si unit"]],
  ["motion in 1d", ["velocity", "acceleration", "displacement", "projectile", "relative velocity", "uniform motion", "free fall", "range", "trajectory"]],
  ["laws of motion", ["friction", "newton", "tension", "pulley", "normal reaction", "pseudo force", "free body", "coefficient of friction", "banking"]],
  ["work power", ["work done", "kinetic energy", "potential energy", "power", "conservative", "spring constant", "collision", "coefficient of restitution", "elastic"]],
  ["system of particles", ["torque", "moment of inertia", "angular momentum", "rolling", "centre of mass", "center of mass", "radius of gyration", "angular velocity"]],
  ["gravitation", ["gravitational", "escape velocity", "orbital", "satellite", "kepler", "acceleration due to gravity"]],
  ["mechanical properties of solids", ["young", "stress", "strain", "bulk modulus", "shear modulus", "elastic limit", "poisson"]],
  ["mechanical properties of fluids", ["viscosity", "bernoulli", "buoyant", "surface tension", "capillary", "terminal velocity", "pascal", "hydrostatic", "stokes"]],
  ["thermal properties", ["thermal expansion", "calorimetry", "specific heat", "latent heat", "conduction", "radiation", "stefan", "wien", "newton's law of cooling", "thermal conductivity"]],
  ["thermodynamics and ktg", ["adiabatic", "isothermal", "isobaric", "isochoric", "carnot", "heat engine", "rms speed", "degrees of freedom", "mean free path", "efficiency", "internal energy"]],
  ["oscillations", ["simple harmonic", "shm", "time period", "pendulum", "amplitude", "spring mass", "damped"]],
  ["waves", ["wavelength", "frequency", "beats", "doppler", "standing wave", "resonance", "organ pipe", "string", "sound"]],
  ["mole concept", ["mole", "molarity", "molality", "normality", "limiting reagent", "empirical formula", "stoichiometr", "mass percent"]],
  ["structure of atom", ["orbital", "quantum number", "de broglie", "heisenberg", "bohr", "radial node", "electronic configuration", "photoelectric", "rydberg", "aufbau"]],
  ["classification of elements", ["ionisation", "ionization", "electronegativity", "electron gain", "atomic radius", "periodic", "ionic radius"]],
  ["chemical bonding", ["hybridisation", "hybridization", "vsepr", "bond order", "dipole moment", "molecular orbital", "sigma", "pi bond", "lone pair", "hydrogen bond", "paramagnetic"]],
  ["states of matter", ["van der waals", "ideal gas", "compressibility", "real gas", "critical temperature", "gas constant", "boyle", "charles"]],
  ["chemical thermodynamics", ["enthalpy", "entropy", "gibbs", "hess", "bond enthalpy", "spontaneous", "heat of formation", "heat of combustion"]],
  ["chemical and ionic equilibrium", ["equilibrium constant", "kp", "kc", "le chatelier", "ph", "buffer", "solubility product", "ksp", "hydrolysis", "ionisation constant", "common ion"]],
  ["redox", ["oxidation number", "oxidation state", "oxidising", "oxidizing", "reducing agent", "balancing", "disproportionation", "equivalent weight", "n-factor"]],
  ["inorganic blocks", ["alkali metal", "alkaline earth", "boron", "aluminium", "carbon family", "diborane", "borax", "sodium", "calcium", "hydride", "silicon", "silicate"]],
  ["general organic chemistry", ["iupac", "inductive effect", "resonance", "hyperconjugation", "carbocation", "carbanion", "free radical", "isomer", "nucleophile", "electrophile", "acidity", "basicity"]],
  ["hydrocarbons", ["alkane", "alkene", "alkyne", "benzene", "markovnikov", "ozonolysis", "wurtz", "aromatic", "conformation", "friedel"]],
  ["basic mathematics", ["set", "venn", "subset", "union", "intersection", "relation", "equivalence relation", "reflexive", "symmetric", "transitive", "modulus", "logarithm"]],
  ["functions", ["domain", "range", "one-one", "onto", "injective", "surjective", "bijective", "composite", "inverse function", "fog", "gof", "periodic function"]],
  ["trigonometric functions", ["sin", "cos", "tan", "trigonometric", "general solution", "compound angle", "triangle"]],
  ["inverse trigonometric", ["sin^{-1}", "cos^{-1}", "tan^{-1}", "arcsin", "arccos", "arctan", "principal value", "inverse trigonometric"]],
  ["straight lines", ["slope", "intercept", "straight line", "perpendicular distance", "angle bisector", "pair of lines", "collinear"]],
  ["circles", ["circle", "radius", "tangent to the circle", "chord", "orthogonal", "family of circles"]],
  ["parabola", ["parabola", "focus", "directrix", "latus rectum", "focal chord", "y^2 = 4ax"]],
  ["ellipse", ["ellipse", "eccentricity", "major axis", "minor axis", "auxiliary circle"]],
  ["hyperbola", ["hyperbola", "asymptote", "rectangular hyperbola", "conjugate axis"]],
  ["complex numbers", ["complex number", "argument", "modulus of z", "iota", "conjugate", "argand", "cube root of unity", "polar form", "euler"]],
  ["quadratic equations", ["quadratic", "roots", "discriminant", "sum of roots", "product of roots", "inequality"]],
  ["sequences and series", ["arithmetic progression", "geometric progression", "a.p.", "g.p.", "ap", "gp", "common ratio", "common difference", "sum of n terms", "am-gm", "harmonic"]],
  ["permutations and combinations", ["permutation", "combination", "arrangement", "ways", "select", "committee", "factorial", "^nc_r", "derangement"]],
  ["binomial", ["binomial", "expansion", "middle term", "general term", "coefficient of x", "constant term"]],
  ["limits and derivatives", ["limit", "lim", "derivative", "differentiate", "first principle", "dy/dx"]],
  ["statistics", ["mean", "median", "mode", "variance", "standard deviation", "mean deviation"]],
];

function contains(text: string, phrase: string): boolean {
  const p = normalise(phrase);
  if (!p) return false;
  return (" " + text + " ").includes(" " + p + " ") || (p.length > 6 && text.includes(p));
}

export function tagQuestion(text: string, chapters: TagChapter[], subject?: string | null): TagResult {
  const t = normalise(text.replace(/\\[a-zA-Z]+/g, (m) => " " + m.slice(1) + " ")); // \sin → sin
  const pool = subject ? chapters.filter((c) => c.subject === subject) : chapters;
  let best: { c: TagChapter; score: number; matched: string[] } | null = null;
  let second = 0;
  for (const c of pool) {
    let score = 0;
    const matched: string[] = [];
    const cn = normalise(c.name);
    for (const [prefix, words] of KEYWORDS) {
      if (!cn.startsWith(prefix)) continue;
      for (const w of words) if (contains(t, w)) {
        score += w.includes(" ") ? 2 : 1;
        matched.push(w);
      }
    }
    for (const a of [c.name, ...(c.aliases ?? [])]) if (contains(t, a)) {
      score += 3;
      matched.push(a);
    }
    for (const tp of c.topics) if (contains(t, tp.name)) {
      score += 3;
      matched.push(tp.name);
    }
    if (score > (best?.score ?? 0)) {
      second = best?.score ?? 0;
      best = { c, score, matched };
    } else if (score > second) second = score;
  }
  if (!best || best.score < 2) return { chapterId: null, topicId: null, subject: subject ?? null, confidence: 0, matched: [] };
  // Topic: the topic whose name words appear most.
  let topicId: string | null = null;
  let topicScore = 0;
  for (const tp of best.c.topics) {
    const words = normalise(tp.name).split(" ").filter((w) => w.length > 3);
    const s = words.filter((w) => t.includes(w)).length / Math.max(1, words.length);
    if (s > topicScore && s >= 0.5) {
      topicScore = s;
      topicId = tp.id;
    }
  }
  const margin = (best.score - second) / best.score;
  const confidence = Math.round(Math.min(1, (best.score / 6) * 0.6 + margin * 0.4) * 100) / 100;
  return { chapterId: best.c.id, topicId, subject: best.c.subject, confidence, matched: [...new Set(best.matched)].slice(0, 6) };
}
