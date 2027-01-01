// Charge un module TypeScript sans interface : le Node de certaines machines
// n'a pas la prise en charge intégrée. Les imports de types sont effacés.
import fs from "node:fs";
import ts from "typescript";

const enModule = (chemin, imports = {}) => {
  let source = fs.readFileSync(new URL(`../${chemin}`, import.meta.url), "utf8");
  // Les alias « @/… » n'existent pas ici : le module visé est inséré à leur place.
  for (const [alias, cible] of Object.entries(imports)) {
    source = source.replace(`"${alias}"`, `"${enModule(cible)}"`);
  }
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  return `data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`;
};

export async function charger(chemin, imports) {
  return import(enModule(chemin, imports));
}
