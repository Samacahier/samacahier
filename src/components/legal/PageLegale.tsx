import { Bricolage_Grotesque, Inter } from "next/font/google";
import type { ReactNode } from "react";
import Footer from "@/components/landing/Footer";
import Header from "@/components/landing/Header";

const bricolageGrotesque = Bricolage_Grotesque({
  variable: "--font-bricolage-grotesque",
  subsets: ["latin"],
  weight: ["400", "600", "700", "800"],
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

export default function PageLegale({
  titre,
  date,
  children,
}: {
  titre: string;
  date: string;
  children: ReactNode;
}) {
  return (
    <div
      className={`${bricolageGrotesque.variable} ${inter.variable} font-body min-h-screen bg-page text-ink`}
    >
      <Header />
      <main className="mx-auto max-w-[760px] px-5 pt-14 pb-10 sm:px-7">
        <h1 className="font-display text-[34px] leading-tight font-extrabold tracking-tight">
          {titre}
        </h1>
        <p className="mt-2 text-sm text-ink-muted">
          <em>{date}</em>
        </p>
        <div className="mt-6 space-y-3 text-[16px] leading-relaxed text-ink-muted [&_a]:font-semibold [&_a]:text-accent-dark [&_a]:underline [&_h2]:mt-10 [&_h2]:font-display [&_h2]:text-[22px] [&_h2]:font-bold [&_h2]:tracking-tight [&_h2]:text-ink [&_li]:mt-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_strong]:text-ink [&_table]:w-full [&_table]:text-left [&_table]:text-[15px] [&_td]:border-b [&_td]:border-ink/12 [&_td]:py-2 [&_td]:pr-3 [&_td]:align-top [&_th]:border-b [&_th]:border-ink/12 [&_th]:py-2 [&_th]:pr-3 [&_th]:text-ink [&_ul]:list-disc [&_ul]:pl-5">
          {children}
        </div>
      </main>
      <Footer />
    </div>
  );
}
