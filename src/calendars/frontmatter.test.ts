import { addTagToFrontmatter } from "./frontmatter";

describe("addTagToFrontmatter", () => {
    it("creates the tags list", () => {
        const fm: Record<string, unknown> = {};
        addTagToFrontmatter(fm, "Termin");
        expect(fm.tags).toEqual(["Termin"]);
    });
    it("keeps existing tags and avoids duplicates", () => {
        const fm: Record<string, unknown> = { tags: ["bau", "#termin"] };
        addTagToFrontmatter(fm, "Termin");
        expect(fm.tags).toEqual(["bau", "#termin"]);
        const fm2: Record<string, unknown> = { tags: "bau, wichtig" };
        addTagToFrontmatter(fm2, "#Termin");
        expect(fm2.tags).toEqual(["bau", "wichtig", "Termin"]);
    });
    it("does nothing without a tag", () => {
        const fm: Record<string, unknown> = { tags: "bau" };
        addTagToFrontmatter(fm, "");
        expect(fm.tags).toBe("bau");
    });
});
