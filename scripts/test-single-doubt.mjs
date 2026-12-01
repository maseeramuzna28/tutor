import { renderMathToHTML } from "../src/components/MathStepRenderer.tsx";

const userFormula = "$$S \\xrightarrow{\\epsilon} \\{01 \\text{ start}, 1 \\text{ start}\\}$ and respective ends to final state $F$.";
const html = renderMathToHTML(userFormula, true);

console.log("Is there any 'katex-error' in the rendered HTML?");
console.log(html.includes("katex-error") ? "❌ FAILED (HAS RED ERROR)" : "✅ PASSED (NO ERROR, CLEAN MATH)");
console.log("\nHTML length:", html.length);
