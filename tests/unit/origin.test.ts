import { describe, expect, it } from "vitest";
import {
  COMMON_ORIGINS,
  COUNTRY_CODES,
  bnGenitive,
  countryName,
  countryOptions,
  madeIn,
  makerLabel,
  publicGrade,
  toCountryCode,
  toQualityGrade,
} from "@/lib/origin";
import { productJsonLd } from "@/lib/seo/jsonld";

describe("origin labels", () => {
  it("names countries in en and bn", () => {
    expect(countryName("TW", "en")).toBe("Taiwan");
    expect(countryName("tw", "bn")).toBe("তাইওয়ান");
    expect(countryName("US", "en", { short: true })).toBe("USA");
    expect(countryName("", "en")).toBe("");
  });
  it("never says unbranded: brand, origin, both, or nothing", () => {
    expect(makerLabel("Organ", "JP", "en")).toBe("Organ · Made in Japan");
    expect(makerLabel("Organ", "", "en")).toBe("Organ");
    expect(makerLabel("", "TW", "en")).toBe("Taiwan made");
    expect(makerLabel("", "TW", "bn")).toBe("তাইওয়ানের তৈরি");
    expect(makerLabel("", "", "en")).toBe("");
    expect(madeIn("JP", "bn")).toBe("জাপানের তৈরি");
  });
  it("builds Bangla possessives", () => {
    expect(bnGenitive("জাপান")).toBe("জাপানের");
    expect(bnGenitive("জার্মানি")).toBe("জার্মানির");
    expect(bnGenitive("হংকং")).toBe("হংকংয়ের");
  });
  it("shows only Genuine / OEM publicly", () => {
    expect(publicGrade("genuine")).toBe("genuine");
    expect(publicGrade("oem")).toBe("oem");
    expect(publicGrade("aftermarket", true)).toBeNull();
    expect(publicGrade("", true)).toBe("genuine");
    expect(publicGrade("", false)).toBeNull();
  });
  it("normalises wire values", () => {
    expect(toCountryCode("tw")).toBe("TW");
    expect(toCountryCode("ZZ")).toBe("");
    expect(toQualityGrade("oem")).toBe("oem");
    expect(toQualityGrade("premium")).toBe("");
  });
  it("lists the common origins first, then every country", () => {
    const { common, all } = countryOptions("en");
    expect(common.map((c) => c.code)).toEqual([...COMMON_ORIGINS]);
    expect(all).toHaveLength(COUNTRY_CODES.length);
  });
  it("adds countryOfOrigin to Product JSON-LD", () => {
    const ld = productJsonLd(
      {
        name: "Bobbin case", sku: "S", partNumber: "P", altPartNumbers: [], images: [], image: "",
        description: "", shortDescription: "", brandName: "", categoryName: "", salesMode: "quote",
        price: null, currency: "BDT", availability: "in_stock",
      },
      { url: "https://example.test/parts/x", countryOfOrigin: "Taiwan" },
    ) as Record<string, unknown>;
    expect(ld.countryOfOrigin).toEqual({ "@type": "Country", name: "Taiwan" });
  });
});
