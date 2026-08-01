import type { Metadata } from "next";
import { LinggouApp } from "./LinggouApp";

export const metadata: Metadata = {
  title: {
    absolute: "灵构 · 智能体生成平台",
  },
  description: "让想法拥有自己的智能体。",
};

export default function Home() {
  return <LinggouApp />;
}
