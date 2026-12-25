import type { Metadata, Viewport } from "next";
import { Archivo, Bodoni_Moda, Martian_Mono } from "next/font/google";
import { askAgain } from "@/lib/ask-again";
import "./globals.css";

/* The three voices of the site. All variable, so that weight and width can move. */
const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin"],
  axes: ["wdth"],
});

const bodoni = Bodoni_Moda({
  variable: "--font-bodoni",
  subsets: ["latin"],
  style: ["italic"],
  axes: ["opsz"],
});

const martian = Martian_Mono({
  variable: "--font-martian",
  subsets: ["latin"],
  axes: ["wdth"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://mithileshhh.vercel.app"),
  title: "Mithilesh KS — Developer & Designer",
  description:
    "Full stack developer and designer based in Chennai, India. Building practical products with Next.js, React, Python and FastAPI.",
  openGraph: {
    title: "Mithilesh KS — Developer & Designer",
    description: "Full stack developer and designer based in Chennai, India.",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#e1d9ce",
  colorScheme: "light",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${archivo.variable} ${bodoni.variable} ${martian.variable} h-full antialiased`}
    >
      <head>
        {/* As a module it does not wait for the stylesheets: they may be the first to get lost. */}
        <script type="module" async dangerouslySetInnerHTML={{ __html: `(${askAgain})()` }} />
      </head>
      <body className="bg-void text-chalk min-h-full">
        {children}
        {/* Without scripts nobody can click the computer: show the photo and open the site, with
            everything that would have animated in already there. */}
        <noscript>
          <style>{`[data-shown],[data-shown] *,[data-behind] :is([style*="opacity:0"],[style*="translateY("],[style*="scaleX(0"],[style*="clip-path"]){opacity:1!important;transform:none!important;filter:none!important;clip-path:none!important}[data-behind]{height:auto!important;visibility:visible!important;content-visibility:visible!important}[data-ring]{display:none!important}[data-list-of-projects]{display:block!important}`}</style>
        </noscript>
      </body>
    </html>
  );
}
