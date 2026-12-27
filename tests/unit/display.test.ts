import { indexable } from "@/lib/seo/indexable";
import { describe, expect, it } from "vitest";
import { mapCategory, mapList, mapMachineModel, mapPart } from "@/lib/api/mappers";
import {
  categoryName, cleanPartName, cleanText, isMakerBrand, isSizeList, partHeading, partNumbers, sameNumber, uniqueHeading, usableSeoTitle,
} from "@/lib/catalog/display";
import { productJsonLd } from "@/lib/seo/jsonld";
import { clip, pageTitle } from "@/lib/seo/text";
import { canonicalHostRedirect } from "@/lib/redirects";

/** Real listing names from the live catalogue (2026-12-27). */
const NAMES: [string, string, string][] = [
  ["F/L YAMATO M/C PRESSURE FOOT SPRING.", "0091725", "Yamato Flatlock Presser Foot Spring 0091725"],
  ["OVERLOCK YAMATO UPPER LOOEPRTHREAD PULL OFF.", "2150130/6200286", "Yamato Overlock Upper Looper Thread Pull Off 2150130 / 6200286"],
  ["FLATLOC YAMATO CYLINDER BED MACHINE D-SET NEEDLE PLATE.3X6.5.", "3508087", "Yamato Flatlock Cylinder Bed D-Set Needle Plate 3×6.5 3508087"],
  ["3501053  Yamato Support Plate", "3501053", "Yamato Support Plate 3501053"],
  ["4418 P KANSAI GUAGE SET 17 Needle Auto", "4418P", "Kansai Gauge Set 17 Needle Auto 4418P"],
  ["490-5M -12 mm TIMING BELT", "490-5M", "12mm Timing Belt 490-5M"],
  ["Timing Belt 384-3m", "384-3M=10MM", "Timing Belt 384-3m"],
  ["GL-8F NPN NO EX230825 SENSOR", "", "GL-8F NPN NO EX230825 Sensor"],
  ["Yamato Upper Trimming Knife", "2101155", "Yamato Upper Trimming Knife 2101155"],
];

describe("part names", () => {
  it.each(NAMES)("%s", (raw, partNumber, want) => {
    expect(partHeading({ name: cleanPartName(raw, partNumber), partNumber })).toBe(want);
  });
  it("leaves clean, Bangla and empty names alone", () => {
    for (const v of ["", "নিডল প্লেট", "Organ DB×1 needles #14"]) expect(cleanText(v)).toBe(v);
  });
  it("never returns an empty name when the name is only the number", () => {
    expect(cleanPartName("3501053", "3501053")).toBe("3501053");
    expect(cleanPartName("B1830", "B1830")).toBe("B1830");
  });
});

describe("part numbers", () => {
  it("tells sizes from manufacturer numbers", () => {
    for (const v of ["3MM,5MM,6MM", "1/4,1/2,3/8,5/8", "350*38.1*2.8mm", "3.5CM"]) expect(isSizeList(v), v).toBe(true);
    for (const v of ["3501053", "3501596/6100955", "134-24809", "490-5M", "220XL", ""]) expect(isSizeList(v), v).toBe(false);
    expect(partNumbers("2109201/6209201")).toEqual(["2109201", "6209201"]);
    expect(partNumbers("1/4,1/2")).toEqual([]);
  });
});

const listed = (slug: string, name: string, brandName = "", partNumber = "490-5M") => ({ slug, name, brandName, partNumber, sku: `RE-${slug}` });

describe("listings that share a number", () => {
  it("get different headings", () => {
    const pool = [listed("a", "Timing Belt"), listed("b", "Timing Belt"), listed("c", "Timing Belt 30mm"), listed("d", "Timing Belt", "Bando")];
    expect(new Set(pool.map((p) => uniqueHeading(p, pool))).size).toBe(4);
    expect(uniqueHeading(pool[3], pool)).toBe("Timing Belt 490-5M (Bando)");
    expect(sameNumber(pool[0], pool).map((p) => p.slug)).toEqual(["b", "c", "d"]);
  });
});

describe("categories, brands, models", () => {
  it("shows a readable name only while the stored one is the raw entry", () => {
    const slug = "guide-guder-thread-guide-link";
    expect(categoryName(slug, "GUIDE,GUDER, THREAD GUIDE,LINK")).toBe("Thread Guides, Needle Guards & Links");
    expect(categoryName(slug, "Thread guides")).toBe("Thread guides"); // admin edit wins
    expect(categoryName("timing-belt", "TIMING BELT", "bn")).toBe("টাইমিং বেল্ট");
    expect(categoryName("new", "ROTARY HOOK")).toBe("Rotary Hook"); // future entries too
  });
  it("mappers apply it and lists pass no index as a locale", () => {
    const rows = [{ slug: "looper", name: "LOOPER" }, { slug: "wiper", name: "WIPER" }];
    expect(mapList(rows, mapCategory).map((c) => c.name)).toEqual(["Loopers", "Wipers"]);
    expect(mapPart({ slug: "x", name: "OVER LOCK YAMATO MACHINE NEEDLE PLATE.", part_number: "2108006", brand_name: "KORIA" })).toMatchObject({ name: "Yamato Overlock Needle Plate", brandName: "Korea" });
    expect(mapMachineModel({ slug: "m", name: "YAMATO AZ7600G", machine_brand_name: "Yamato" })?.name).toBe("AZ7600G");
  });
  it("an origin is not a maker", () => {
    expect(isMakerBrand("Taiwan")).toBe(false);
    expect(isMakerBrand("Organ")).toBe(true);
  });
});

describe("Product JSON-LD", () => {
  const base = { name: "Hemming Folder", sku: "S", altPartNumbers: [], images: [], image: "", description: "", shortDescription: "", categoryName: "", salesMode: "quote" as const, price: null, currency: "BDT", availability: "in_stock" as const };
  it("never publishes sizes or a set of numbers as the MPN, an origin as the brand, or a price it doesn't have", () => {
    const size = productJsonLd({ ...base, partNumber: "3MM,5MM", brandName: "Taiwan" }, { url: "https://x/y" });
    expect(size).not.toHaveProperty("mpn");
    expect(size).not.toHaveProperty("brand");
    expect(size).not.toHaveProperty("offers");
    expect(size.size).toBe("3MM,5MM");
    const set = productJsonLd({ ...base, partNumber: "2109201/6209201", brandName: "Strong H" }, { url: "https://x/y" });
    expect(set).not.toHaveProperty("mpn");
    expect(set.additionalProperty).toHaveLength(2);
    expect(productJsonLd({ ...base, partNumber: "3508100", brandName: "" }, { url: "https://x/y" }).mpn).toBe("3508100");
  });
});

describe("titles and host", () => {
  it("fits titles and cuts descriptions at a word", () => {
    expect(pageTitle("Timing Belt 490-5M", "Rakib Enterprise")).toBe("Timing Belt 490-5M | Rakib Enterprise");
    const long = "Yamato Flatlock Cylinder Bed D-Set Needle Plate 3×6.5 3508087";
    expect(pageTitle(long, "Rakib Enterprise")).toBe(long);
    expect(clip("word ".repeat(60)).length).toBeLessThanOrEqual(165);
    expect(usableSeoTitle("NEEDLE PLATE, SEWING MACHIEN SPAIR PARTS")).toBe("");
    expect(usableSeoTitle("490-5M Timing Belt (HTD 5M) | Rakib Enterprise")).not.toBe("");
  });
  it("sends www to the bare domain with path and query, and nothing else", () => {
    expect(canonicalHostRedirect("www.rakibenterprise-bd.com", "/bn/rfq", "?a=1")).toBe("https://rakibenterprise-bd.com/bn/rfq?a=1");
    for (const h of ["rakibenterprise-bd.com", "localhost:3000", null]) expect(canonicalHostRedirect(h, "/")).toBeNull();
  });
});

describe("cleanText on descriptions", () => {
  it("separates sentences and keeps the case of ordinary sentences", () => {
    expect(cleanText("PRESSURE FOOT SPRING.PART NO: 0091725")).toBe("Presser Foot Spring. Part No: 0091725");
    expect(cleanText("Rear oil seal for Yamato industrial overlock machines (Part No. 2100867).")).toBe("Rear oil seal for Yamato industrial overlock machines (Part No. 2100867).");
    expect(cleanText("OVER LOCK YAMATO MACHINE  3TH GAUGE SET.")).toBe("Overlock Yamato Machine 3-Thread Gauge Set.");
  });
});

describe("names that are not what they look like", () => {
  it("a slug typed as a category name is made readable", () => {
    expect(categoryName("oil-seal", "oil-seal")).toBe("Oil Seal");
  });
  it("origins and grades are not indexable parts brands", () => {
    for (const slug of ["japan", "original", "koria", "chian"]) expect(indexable.partsBrand(slug, 5)).toBe(false);
    expect(indexable.partsBrand("meisda", 5)).toBe(true);
    expect(indexable.partsBrand("meisda", 0)).toBe(false);
  });
});
