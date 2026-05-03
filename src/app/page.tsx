import Link from "next/link";

export default function Home() {
  return (
    <div className="max-w-3xl">
      <h1 className="text-2xl font-semibold tracking-tight">ValidAI</h1>
      <p className="mt-2 text-sm text-zinc-600">
        Gérez vos produits, templates de méthode et saisies de tests.
      </p>

      <div className="mt-6 flex gap-3">
        <Link
          href="/products"
          className="inline-flex items-center rounded-md bg-zinc-900 px-4 py-2 text-sm text-white hover:bg-zinc-800"
        >
          Aller aux produits
        </Link>
          <Link
            href="/tests"
            className="inline-flex items-center rounded-md border border-zinc-200 px-4 py-2 text-sm text-zinc-900 hover:bg-zinc-50"
          >
            Historique
          </Link>
      </div>
    </div>
  );
}
