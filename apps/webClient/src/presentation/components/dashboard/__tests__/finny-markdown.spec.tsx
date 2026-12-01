import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FinnyMarkdown } from "../finny-markdown";

/**
 * These fixtures are the shapes the rail actually received before it rendered
 * Markdown: section headings, bold labels, `---` rules the model adds between
 * every section, and one reply the model wrapped in a single code fence.
 * Rendering to static markup keeps the check honest without a DOM.
 */
const ANSWER_WITH_RULES = `Ahorras un 9 % de tus ingresos, aunque el saldo sigue en negativo por los gastos de este mes.

### Balance
- **Balance:** -305,00 €
- **Gastos del mes:** 1.205,00 €
- **Ingresos:** 1.320,00 €

---

### Categoría con más gasto
Tu mayor gasto está en **Ocio**, con 320,00 €, un 27 % del total.

---

### Siguiente paso
Revisa las suscripciones de **Ocio** y confirma si alguna ya no la usas.`;

const ANSWER_WRAPPED_IN_FENCE = "```markdown\n" + ANSWER_WITH_RULES + "\n```";

const render = (content: string) =>
  renderToStaticMarkup(<FinnyMarkdown content={content} />);

const TWO_BLOCKS = [
  "```json",
  '{"a":1}',
  "```",
  "",
  "Entre bloques.",
  "",
  "```json",
  '{"b":2}',
  "```",
].join("\n");

describe("FinnyMarkdown", () => {
  it("keeps two separate code blocks from swallowing the prose between them", () => {
    const html = render(TWO_BLOCKS);

    expect(html.match(/<pre/g)).toHaveLength(2);
    // The sentence stays prose: only one block is unwrapped, never both ends.
    expect(html).toMatch(/<\/pre>[\s\S]*Entre bloques\.[\s\S]*<pre/);
  });

  it("renders headings, bullets and bold labels instead of raw Markdown", () => {
    const html = render(ANSWER_WITH_RULES);

    expect(html).not.toContain("**");
    expect(html).not.toContain("###");
    expect(html).not.toContain("---");
    expect(html).toContain("<h3");
    expect(html).toContain("Balance");
    expect(html).toContain("<strong class=");
    expect(html).toContain("-305,00 €");
    expect(html.match(/<li/g)).toHaveLength(3);
  });

  it("drops the horizontal rules the model stacks between sections", () => {
    const html = render(ANSWER_WITH_RULES);

    expect(html).not.toContain("<hr");
  });

  it("unwraps a whole reply the model sent inside one fence", () => {
    const html = render(ANSWER_WRAPPED_IN_FENCE);

    expect(html).not.toContain("<pre");
    expect(html).not.toContain("```");
    expect(html).toContain("<h3");
    expect(html).toContain("<li");
  });

  it("leaves a table as text instead of half-rendering it in the bubble", () => {
    const html = render(
      "### Resumen\n\n| Mes | Gasto |\n| --- | --- |\n| Enero | 320,00 € |",
    );

    expect(html).toContain("Resumen");
    expect(html).not.toContain("<table");
    expect(html).toContain("Enero");
  });

  it("shows an unsafe link as text and links only http(s)", () => {
    const unsafe = render("Mira [esto](javascript:alert(1)).");

    expect(unsafe).not.toContain("javascript:");
    expect(unsafe).not.toContain("<a ");
    expect(unsafe).toContain("esto");

    const safe = render("Mira [la app](https://example.com).");

    expect(safe).toContain('href="https://example.com"');
    expect(safe).toContain('rel="noreferrer noopener"');
  });

  it("renders inline code without turning it into a block", () => {
    const html = render("Usa `Ocio` como categoría.");

    expect(html).toContain("<code");
    expect(html).not.toContain("<pre");
    expect(html).toContain("Ocio");
  });
});
