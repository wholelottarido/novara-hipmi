import { describe, expect, it } from "vitest";
import { csvCell, toCsv } from "../src/modules/reports/csv.js";

describe("report CSV", () => {
  it("neutralizes formulas, quotes separators and keeps our numbers numeric", () => {
    expect(csvCell("=HYPERLINK(\"http://x\")")).toBe("\"'=HYPERLINK(\"\"http://x\"\")\"");
    expect(csvCell("+62812")).toBe("'+62812");
    expect(csvCell("-1")).toBe("'-1");
    expect(csvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(csvCell("\tx")).toBe("'\tx");
    expect(csvCell(-5000)).toBe("-5000");
    expect(csvCell("Tim; Satu")).toBe("\"Tim; Satu\"");
    expect(csvCell("baris\nbaru")).toBe("\"baris\nbaru\"");
    expect(csvCell(null)).toBe("");
    expect(csvCell(true)).toBe("Ya");
  });

  it("starts with a UTF-8 BOM, separates with semicolons and ends lines with CRLF", () => {
    const body = toCsv(["No", "Nama"], [[1, "Sánchez"], [2, "=1+1"]]);
    expect(body.charCodeAt(0)).toBe(0xfeff);
    expect(body.slice(1)).toBe("No;Nama\r\n1;Sánchez\r\n2;'=1+1\r\n");
  });
});
