"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bot, Boxes, History, UserCircle } from "lucide-react";

function NavItem({
  href,
  label,
  icon: Icon,
}: {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}) {
  const pathname = usePathname();
  const isActive = pathname === href || pathname.startsWith(href + "/");

  return (
    <Link
      href={href}
      className={
        "flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors " +
        (isActive
          ? "bg-zinc-100 text-zinc-900"
          : "text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900")
      }
    >
      <Icon className="h-4 w-4" />
      <span>{label}</span>
    </Link>
  );
}

export function Sidebar() {
  return (
    <aside className="w-64 border-r border-zinc-200 p-4">
      <div className="mb-6">
        <div className="text-lg font-semibold tracking-tight">ValidAI</div>
        <div className="text-xs text-zinc-500">Workflow validation</div>
      </div>

      <nav className="flex flex-col gap-1">
        <NavItem href="/profile" label="Profil" icon={UserCircle} />
        <NavItem href="/products" label="Produits" icon={Boxes} />
        <NavItem href="/tests" label="Historique" icon={History} />
        <NavItem href="/optimization" label="Chatbot" icon={Bot} />
      </nav>
    </aside>
  );
}
