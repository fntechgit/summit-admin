import React from "react";
import { fireEvent, render } from "@testing-library/react";
import TextEditorV3 from "openstack-uicore-foundation/lib/components/inputs/editor-input-v3";
import {
  CLEAN_PASTE_EDITOR_OPTIONS,
  cleanPastedHtml,
  getMediaInputValue,
  htmlToPlainText,
  isImageUrl,
  isPositiveIntId,
  normalizeSelectAllField,
  getSafePageAfterRemove,
  groupByDate,
  toCSV
} from "../methods";

const FIXED_NOW = 1_772_551_911_231;
beforeAll(() => jest.spyOn(Date, "now").mockReturnValue(FIXED_NOW));
afterAll(() => jest.restoreAllMocks());

describe("getMediaInputValue", () => {
  describe("fileUrl guard — all url fields undefined/null", () => {
    it("should does NOT throw TypeError when all url fields are undefined", () => {
      expect(() => getMediaInputValue({ images: [{ id: 1 }] })).not.toThrow();
    });

    it("should returns filename: '' when all url fields are null", () => {
      const [result] = getMediaInputValue({
        images: [{ filename: null, file_path: null, file_url: null }]
      });
      expect(result.filename).toBe("");
    });

    it("should preserves other props on the image object when filename is empty", () => {
      const [result] = getMediaInputValue({
        images: [{ id: 42, alt: "broken" }]
      });
      expect(result).toMatchObject({ id: 42, alt: "broken", filename: "" });
    });
  });

  describe("path stripping", () => {
    it("should strips the directory prefix and keeps only the basename", () => {
      const [result] = getMediaInputValue({
        images: [{ filename: "uploads/2024/photo.jpg" }]
      });
      expect(result.filename).toBe("photo.jpg");
    });

    it("should keeps the filename unchanged when there is no slash", () => {
      const [result] = getMediaInputValue({
        images: [{ filename: "photo.jpg" }]
      });
      expect(result.filename).toBe("photo.jpg");
    });
  });

  describe("files without extensions", () => {
    it("should returns 'README' as filename", () => {
      const [result] = getMediaInputValue({ images: [{ filename: "README" }] });
      expect(result.filename).toBe("README");
      expect(result.filename.startsWith(".")).toBe(false);
    });

    it("should strips the path for an extension-less file in a subdirectory", () => {
      const [result] = getMediaInputValue({
        images: [{ filename: "some/path/README" }]
      });
      expect(result.filename).toBe("README");
    });
  });
});

describe("normalizeSelectAllField", () => {
  it("should return default object when items is empty array", () => {
    expect(normalizeSelectAllField([], "apply_to_all", "items")).toEqual({
      apply_to_all: false,
      items: []
    });
  });

  it("should return all selected when array contains 'all'", () => {
    expect(
      normalizeSelectAllField(
        ["all", { id: 1 }, { id: 2 }],
        "apply_to_all",
        "items"
      )
    ).toEqual({
      apply_to_all: true,
      items: []
    });
  });

  it("should return all selected when allSelected flag is true", () => {
    expect(
      normalizeSelectAllField([{ id: 1 }], "apply_to_all", "items", true)
    ).toEqual({
      apply_to_all: true,
      items: []
    });
  });

  it.each([[], null, undefined])(
    "should return apply_to_all true when allSelected is true and items is %s",
    (items) => {
      expect(
        normalizeSelectAllField(items, "apply_to_all", "items", true)
      ).toEqual({ apply_to_all: true, items: [] });
    }
  );

  it.each([[], null, undefined])(
    "should return apply_to_all false when allSelected is false and items is %s",
    (items) => {
      expect(
        normalizeSelectAllField(items, "apply_to_all", "items", false)
      ).toEqual({ apply_to_all: false, items: [] });
    }
  );

  it("should return array of ids when items are objects with id", () => {
    expect(
      normalizeSelectAllField([{ id: 1 }, { id: 2 }], "apply_to_all", "items")
    ).toEqual({
      apply_to_all: false,
      items: [1, 2]
    });
  });

  it("should return an array of values directly when items are primitives", () => {
    expect(normalizeSelectAllField([1, 2], "apply_to_all", "items")).toEqual({
      apply_to_all: false,
      items: [1, 2]
    });
  });

  describe("isImageUrl", () => {
    it.each(["jpg", "jpeg", "png", "gif", "webp", "svg", "bmp"])(
      "returns true for .%s extension",
      (ext) => {
        expect(isImageUrl(`https://example.com/file.${ext}`)).toBe(true);
      }
    );

    it("is case-insensitive", () => {
      expect(isImageUrl("https://example.com/file.JPG")).toBe(true);
      expect(isImageUrl("https://example.com/file.PNG")).toBe(true);
    });

    it("works with query strings", () => {
      expect(isImageUrl("https://example.com/file.png?v=123")).toBe(true);
    });

    it.each(["pdf", "mp4", "doc", "csv", "pptx"])(
      "returns false for .%s extension",
      (ext) => {
        expect(isImageUrl(`https://example.com/file.${ext}`)).toBe(false);
      }
    );

    it("returns false for empty string", () => {
      expect(isImageUrl("")).toBe(false);
    });
  });
});

describe("getSafePageAfterRemove", () => {
  it("should stay on page 1 when there is only one page", () => {
    expect(getSafePageAfterRemove(10, 10, 1)).toBe(1);
  });

  it("should go back to page 1 when removing the last item on page 2", () => {
    expect(getSafePageAfterRemove(11, 10, 2)).toBe(1);
  });

  it("should stay on page 2 when it still has items after removal", () => {
    expect(getSafePageAfterRemove(12, 10, 2)).toBe(2);
  });

  it("should go back one page when the removal empties the last page", () => {
    expect(getSafePageAfterRemove(21, 10, 3)).toBe(2);
  });

  it("should stay on a non-last page even if the global page count would decrease", () => {
    expect(getSafePageAfterRemove(21, 10, 2)).toBe(2);
  });

  it("should never return a page lower than 1", () => {
    expect(getSafePageAfterRemove(1, 10, 1)).toBe(1);
  });

  it("should stay on current page when removal does not reduce page count", () => {
    expect(getSafePageAfterRemove(20, 10, 2)).toBe(2);
  });
});

describe("isPositiveIntId", () => {
  it("accepts positive integers (number or string)", () => {
    expect(isPositiveIntId(5)).toBe(true);
    expect(isPositiveIntId("17")).toBe(true);
  });
  it("rejects zero, negatives, non-integers, junk", () => {
    expect(isPositiveIntId(0)).toBe(false);
    expect(isPositiveIntId("0")).toBe(false);
    expect(isPositiveIntId(-3)).toBe(false);
    expect(isPositiveIntId("1.5")).toBe(false);
    expect(isPositiveIntId("abc")).toBe(false);
    expect(isPositiveIntId(null)).toBe(false);
    expect(isPositiveIntId(undefined)).toBe(false);
  });
});

describe("htmlToPlainText", () => {
  it("returns '' for null/undefined", () => {
    expect(htmlToPlainText(null)).toBe("");
    expect(htmlToPlainText(undefined)).toBe("");
  });
  it("strips tags with a space at boundaries (no word fusing)", () => {
    expect(htmlToPlainText("<p>a</p><b>b</b>")).toBe("a b");
    expect(htmlToPlainText("<p>Hello</p>  <b>world</b>")).toBe("Hello world");
  });
  it("decodes valid named + numeric entities", () => {
    expect(htmlToPlainText("a &amp; b")).toBe("a & b");
    expect(htmlToPlainText("5 &deg;")).toBe("5 °");
    expect(htmlToPlainText("&copy;")).toBe("©");
    expect(htmlToPlainText("&#169;")).toBe("©");
  });
  it("leaves malformed-case entities literal (DOMParser is case-sensitive)", () => {
    expect(htmlToPlainText("&Copy;")).toBe("&Copy;");
    expect(htmlToPlainText("x&NBSP;y")).toBe("x&NBSP;y");
  });
});

describe("cleanPastedHtml", () => {
  const GUID = "style='font-weight:normal;' id='docs-internal-guid-11cd'";
  const LINK = "https://fnvirtual.app";
  const SPAN_STYLE =
    "font-size:10.5pt;font-family:Arial,sans-serif;color:#000000;font-weight:400;font-style:normal;text-decoration:none;white-space:pre-wrap;";
  const docsItem = (text) =>
    `<li dir="ltr" style="list-style-type:circle;margin-left: 36pt;" aria-level="2"><p dir="ltr" style="line-height:1.38;" role="presentation"><strong ${GUID}><span style="${SPAN_STYLE}">${text}</span></strong></p></li>`;

  it("strips Google Docs list markup without making the text bold", () => {
    const pasted = `<p><strong ${GUID}></strong></p><ul style="margin-top:0;">${docsItem(
      "AI Data Center Energy"
    )}${docsItem("Optical Networking &amp; Interconnects")}</ul><p></p>`;

    expect(cleanPastedHtml(pasted)).toBe(
      "<ul><li>AI Data Center Energy</li><li>Optical Networking &amp; Interconnects</li></ul>"
    );
  });

  it("turns styled spans into tags and keeps link targets", () => {
    const pasted = `<b ${GUID}><p dir="ltr"><span style="font-weight:700;">Bold</span> <span style="font-style:italic;text-decoration:underline;">note</span> <a href="${LINK}" style="color:#1155cc;"><span style="font-weight:400;text-decoration:underline;">link</span></a></p></b>`;

    expect(cleanPastedHtml(pasted)).toBe(
      `<p><strong>Bold</strong> <u><em>note</em></u> <a href="${LINK}">link</a></p>`
    );
  });

  it("drops script links, including mixed-case and tab-split schemes", () => {
    const pasted =
      "<p><a href='JavaScript:alert(1)'>a</a> <a href='java&#9;script:alert(1)'>b</a></p>";

    expect(cleanPastedHtml(pasted)).toBe("<p><a>a</a> <a>b</a></p>");
  });

  it("turns strikethrough, superscript and subscript spans into tags", () => {
    const pasted =
      "<p><span style='text-decoration:line-through;'>old</span> x<span style='vertical-align:super;'>2</span> H<span style='vertical-align:sub;'>2</span>O</p>";

    expect(cleanPastedHtml(pasted)).toBe(
      "<p><s>old</s> x<sup>2</sup> H<sub>2</sub>O</p>"
    );
  });

  it("keeps merged cells, image size, mailto and anchor links, and blank lines", () => {
    const pasted = `<p><a href="mailto:info@fntech.com">mail</a> <a href="#top">top</a></p><p><br></p><p class=MsoNormal><o:p>&nbsp;</o:p></p><table style="border:1px;" data-sheets-root="1"><tbody><tr><td colspan="2" rowspan="3" style="width:50%;">cell</td></tr></tbody></table><p><img src="${LINK}/logo.png" width="120" height="40" alt="Logo" style="margin:0;"></p>`;

    expect(cleanPastedHtml(pasted)).toBe(
      `<p><a href="mailto:info@fntech.com">mail</a> <a href="#top">top</a></p><p><br></p><p><br></p><table><tbody><tr><td colspan="2" rowspan="3">cell</td></tr></tbody></table><p><img src="${LINK}/logo.png" width="120" height="40" alt="Logo"></p>`
    );
  });

  it("keeps Gmail-style div lines separate", () => {
    const pasted =
      "<div dir=\"ltr\"><div>Line one</div><div>Line two</div><div><br></div><div>Line three</div></div>";

    expect(cleanPastedHtml(pasted)).toBe(
      "<div><div>Line one</div><div>Line two</div><div><br></div><div>Line three</div></div>"
    );
  });

  it("keeps Google Docs and Word text alignment", () => {
    const pasted =
      "<p dir='ltr' style='line-height:1.38;text-align:center;'><span style='font-weight:700;'>Docs</span></p><p class=MsoNormal align=right style='text-align:right'>Word</p>";

    expect(cleanPastedHtml(pasted)).toBe(
      "<p align=\"center\"><strong>Docs</strong></p><p align=\"right\">Word</p>"
    );
  });

  it("drops iframes, scripts and forms", () => {
    const pasted = `<p>text</p><iframe src="${LINK}"></iframe><script src="${LINK}/x.js"></script><form action="${LINK}"><input name="q"></form>`;

    expect(cleanPastedHtml(pasted)).toBe("<p>text</p>");
  });
});

describe("CLEAN_PASTE_EDITOR_OPTIONS", () => {
  it("cleans Word pastes with cleanPastedHtml", () => {
    const wordHtml =
      "<html xmlns:o='urn:schemas-microsoft-com:office:office'><head><meta name=Generator content='Microsoft Word 15'><style>p.MsoNormal{mso-style-unhide:no;}</style></head><body><p class=MsoNormal><b><span style='mso-bidi-font-weight:normal'>Hello</span></b><o:p></o:p></p></body></html>";
    // jsdom doesn't implement window.focus, which Jodit calls on paste
    jest.spyOn(window, "focus").mockImplementation(() => {});
    const onChange = jest.fn();
    const { container } = render(
      <TextEditorV3
        id="description"
        value=""
        onChange={onChange}
        options={CLEAN_PASTE_EDITOR_OPTIONS}
      />
    );
    const wysiwyg = container.querySelector(".jodit-wysiwyg");

    fireEvent.paste(wysiwyg, {
      clipboardData: {
        types: ["text/html"],
        getData: (type) => (type === "text/html" ? wordHtml : "")
      }
    });
    fireEvent.blur(wysiwyg);

    expect(onChange).toHaveBeenLastCalledWith({
      target: {
        id: "description",
        value: "<p><b>Hello</b></p>",
        type: "texteditor"
      }
    });
  });
});

describe("toCSV", () => {
  it("quotes every field, doubles embedded quotes and ends rows with CRLF", () => {
    expect(
      toCSV([
        ["Sponsor", "Total"],
        ["Acme, \"The\" Inc", 12],
        [null, undefined]
      ])
    ).toBe("\"Sponsor\",\"Total\"\r\n\"Acme, \"\"The\"\" Inc\",\"12\"\r\n\"\",\"\"\r\n");
  });

  it("keeps text that starts like a formula literal, and leaves numbers alone", () => {
    expect(
      toCSV([["=1+1", "+cmd", "-2", "@SUM(A1)", "\tx", "\rx", "a=b", -5]])
    ).toBe(
      "\"'=1+1\",\"'+cmd\",\"'-2\",\"'@SUM(A1)\",\"'\tx\",\"'\rx\",\"a=b\",\"-5\"\r\n"
    );
  });
});

describe("groupByDate", () => {
  it("orders the days by date when the rows arrive out of order", () => {
    const rows = [
      { title: "A", day: "Wednesday", start_date: 300 },
      { title: "B", day: "Monday", start_date: 100 },
      { title: "C", day: "Tuesday", start_date: 200 },
      { title: "D", day: "Monday", start_date: 150 }
    ];

    const grouped = groupByDate(rows, "day", "start_date");

    expect(Object.keys(grouped)).toEqual(["Monday", "Tuesday", "Wednesday"]);
    expect(grouped.Monday.map((r) => r.title)).toEqual(["B", "D"]);
  });
});
