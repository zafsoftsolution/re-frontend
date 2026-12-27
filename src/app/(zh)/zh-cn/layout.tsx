import type { CSSProperties, ReactNode } from "react";
import type { Metadata, Viewport } from "next";
import { organizationFacts } from "@/config/business";
import { getBootstrap } from "@/lib/api/site";
import { getCurrentYear } from "@/lib/clock";
import { organizationJsonLd, SITE_URL } from "@/lib/seo/jsonld";
import { siteNoindex } from "@/lib/seo/robots";
import { JsonLd } from "@/components/catalog/JsonLd";
import { Analytics } from "@/components/site/Analytics";
import { ZhShell } from "@/components/supplier/ZhShell";
import "../../[locale]/site.css";
import "./zh.css";

export const viewport: Viewport = {
  themeColor: "#231F20",
  width: "device-width",
  initialScale: 1,
};

export async function generateMetadata(): Promise<Metadata> {
  const { settings } = await getBootstrap("en");
  return {
    metadataBase: new URL(SITE_URL),
    applicationName: "Rakib Enterprise",
    formatDetection: { telephone: false },
    // Same staging switch as the main site (Settings → SEO → default robots).
    ...(siteNoindex(settings.seo.defaultRobots) ? { robots: { index: false, follow: false } } : {}),
  };
}

/** System fonts for the variables site.css builds its font stacks from: a
 *  Chinese web font would be megabytes, and Google Fonts is unreliable in
 *  mainland China. */
const FONTS = {
  "--font-archivo": '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", "Source Han Sans SC"',
  "--font-hind": "system-ui",
  "--font-plex-mono": "ui-monospace, Consolas",
} as CSSProperties;

/**
 * Root layout of the Simplified Chinese pages, next to [locale] and
 * (adminportal). zh-cn is not a next-intl locale: only the supplier page
 * exists in Chinese, so nothing here may call next-intl.
 */
export default async function ZhLayout({ children }: { children: ReactNode }) {
  const [{ settings }, year] = await Promise.all([getBootstrap("en"), getCurrentYear()]);
  return (
    <html lang="zh-CN" style={FONTS}>
      <body className="flex min-h-dvh flex-col">
        <ZhShell year={year} email={settings.contactEmail}>
          {children}
        </ZhShell>
        <JsonLd data={organizationJsonLd({ name: settings.siteName, logoUrl: settings.logoUrl, social: settings.social, ...organizationFacts(settings) })} />
        <Analytics analytics={settings.analytics} />
      </body>
    </html>
  );
}
