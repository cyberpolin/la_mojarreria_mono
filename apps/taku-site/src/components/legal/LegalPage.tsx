import type { ReactNode } from "react";

export const LEGAL_UPDATED_AT = "11 de diciembre de 2026";

type LegalPageProps = {
  title: string;
  intro: string;
  children: ReactNode;
};

export function LegalPage({ title, intro, children }: LegalPageProps) {
  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <div className="mx-auto w-full max-w-3xl px-4 py-12 md:px-6 md:py-16">
        <a
          href="/"
          className="inline-flex min-h-11 items-center rounded-lg text-sm font-semibold text-slate-700 hover:text-slate-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950"
        >
          TAKU
        </a>
        <h1 className="mt-6 text-2xl font-semibold text-slate-950">{title}</h1>
        <p className="mt-2 text-sm text-slate-500">
          Ultima actualizacion: {LEGAL_UPDATED_AT}
        </p>
        <p className="mt-6 text-base leading-7 text-slate-700">{intro}</p>
        <div className="mt-10 grid gap-10">{children}</div>
        <LegalLinks />
      </div>
    </main>
  );
}

export function LegalSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="grid gap-3">
      <h2 className="text-lg font-semibold text-slate-950">{title}</h2>
      <div className="grid gap-3 text-sm leading-6 text-slate-700">
        {children}
      </div>
    </section>
  );
}

export function LegalList({ items }: { items: ReactNode[] }) {
  return (
    <ul className="grid list-disc gap-2 pl-5">
      {items.map((item, index) => (
        <li key={index}>{item}</li>
      ))}
    </ul>
  );
}

export function LegalLinks() {
  return (
    <nav
      aria-label="Documentos legales"
      className="mt-12 flex flex-wrap gap-x-6 gap-y-2 border-t border-slate-200 pt-6 text-sm text-slate-500"
    >
      <a
        href="/privacidad"
        className="inline-flex min-h-11 items-center hover:text-slate-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950"
      >
        Politica de privacidad
      </a>
      <a
        href="/eliminacion-de-datos"
        className="inline-flex min-h-11 items-center hover:text-slate-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950"
      >
        Eliminacion de datos
      </a>
    </nav>
  );
}
