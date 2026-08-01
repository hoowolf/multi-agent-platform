import type { Metadata } from "next";
import { headers } from "next/headers";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const host =
    requestHeaders.get("x-forwarded-host") ??
    requestHeaders.get("host") ??
    "127.0.0.1:4173";
  const protocol =
    requestHeaders.get("x-forwarded-proto") ??
    (host.startsWith("127.0.0.1") || host.startsWith("localhost")
      ? "http"
      : "https");
  const origin = `${protocol}://${host}`;

  return {
    title: {
      default: "灵构 · 智能体生成平台",
      template: "%s · 灵构",
    },
    description:
      "让想法拥有自己的智能体。面向零代码用户的本地优先智能体生成平台。",
    icons: {
      icon: "/favicon.svg",
      shortcut: "/favicon.svg",
    },
    openGraph: {
      title: "灵构 · 智能体生成平台",
      description: "让想法拥有自己的智能体。",
      type: "website",
      images: [
        {
          url: `${origin}/og.png`,
          width: 1672,
          height: 941,
          alt: "灵构——让想法拥有自己的智能体",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: "灵构 · 智能体生成平台",
      description: "让想法拥有自己的智能体。",
      images: [`${origin}/og.png`],
    },
  };
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
