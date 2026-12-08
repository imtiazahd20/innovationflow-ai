import { Suspense } from "react";
import Link from "next/link";
import { BulbArt, RocketArt, Sticker } from "@/components/illustrations";
import { APP_NAME } from "@/lib/config";
import { AuthForm } from "./auth-form";

export const metadata = { title: `Sign in · ${APP_NAME}` };

// What's waiting after sign-in, in the same sticker style as the home page.
const PERKS = [
  { n: "1", text: "Draft a challenge brief, criteria and timeline in minutes, with AI if you like.", bg: "bg-flow-yellow" },
  { n: "2", text: "Open it for ideas and share one link. No accounts needed to take part.", bg: "bg-flow-pink" },
  { n: "3", text: "Score ideas fairly with your judges and see who's leading.", bg: "bg-flow-blue text-white" },
];

const card = "border-4 border-flow-ink shadow-[6px_6px_0_0_#0d0d0d]";

export default function LoginPage() {
  return (
    <main
      className="relative flex flex-1 items-center overflow-hidden bg-flow-orange text-flow-ink"
      style={{
        backgroundImage: "repeating-linear-gradient(90deg, rgba(0,0,0,0.12) 0 14px, transparent 14px 44px)",
      }}
    >
      <div className="mx-auto grid w-full max-w-6xl items-center gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[1fr_minmax(0,28rem)] lg:gap-14 lg:py-16">
        {/* Left: the welcome. Compact on phones so the form is close to the top. */}
        <section aria-labelledby="login-heading" className="flex flex-col gap-6">
          <div className={`${card} relative -rotate-1 rounded-2xl bg-flow-cream p-6 sm:p-8`}>
            <Link href="/" className="text-sm font-bold text-flow-blue hover:underline">
              ← {APP_NAME}
            </Link>
            <h1
              id="login-heading"
              className="mt-3 font-display text-4xl font-black uppercase leading-[0.95] tracking-tight sm:text-5xl"
            >
              Welcome <span className="text-flow-red">back</span>
            </h1>
            <p className="mt-3 max-w-md text-lg leading-7 text-zinc-800">
              Your next big idea is one challenge away. Sign in to plan, run and judge it.
            </p>
            <BulbArt className="absolute -right-5 -top-8 h-20 w-20 rotate-12 sm:h-24 sm:w-24" />

            <ol className="mt-6 hidden flex-col gap-3 lg:flex">
              {PERKS.map((p) => (
                <li key={p.n} className="flex items-start gap-3">
                  <span
                    className={`grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 border-flow-ink text-sm font-black ${p.bg}`}
                    aria-hidden="true"
                  >
                    {p.n}
                  </span>
                  <span className="pt-1 leading-6 text-zinc-800">{p.text}</span>
                </li>
              ))}
            </ol>
          </div>

          <div className="hidden items-center gap-3 pl-2 lg:flex">
            <Sticker id="login-st1" text="★ IDEAS NEED A PROCESS ★ " bg="#1537c8" ring="#ffc700" className="sticker h-24 w-24 -rotate-6" />
            <Sticker id="login-st2" text="★ EVERY VOICE COUNTS ★ " bg="#e8001d" ring="#ffc700" className="sticker h-24 w-24 rotate-3" />
            <RocketArt className="h-24 w-24 rotate-12" />
          </div>
        </section>

        {/* Right: the form, on a white sticker card with a tab like the home page's tools. */}
        <section aria-label="Sign in or create an account" className="flex flex-col">
          <span className="w-fit rounded-t-xl border-4 border-b-0 border-flow-ink bg-flow-yellow px-4 py-1.5 text-sm font-black uppercase">
            Your account
          </span>
          <div className={`${card} rounded-b-2xl rounded-tr-2xl bg-white p-6 sm:p-7`}>
            {/* useSearchParams() inside AuthForm needs a Suspense boundary. */}
            <Suspense
              fallback={<div className="h-72 animate-pulse rounded-lg border-2 border-flow-ink bg-flow-yellow" aria-hidden />}
            >
              <AuthForm />
            </Suspense>
          </div>
          <p className="mt-4 rounded-lg border-2 border-flow-ink bg-flow-cream px-3 py-2 text-center text-sm text-zinc-800">
            Taking part in a challenge? You don&apos;t need an account. Just open the link you were sent.
          </p>
        </section>
      </div>
    </main>
  );
}
