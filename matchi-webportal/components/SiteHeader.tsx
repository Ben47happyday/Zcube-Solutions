"use client";

import Link from "next/link";
import Image from "next/image";
import { useCart } from "@/lib/cart-context";
import { withBasePath } from "@/lib/basePath";

export default function SiteHeader() {
  const { totalItems } = useCart();

  return (
    <header className="sticky top-0 z-40 bg-white border-b border-neutral-200">
      <div className="mx-auto max-w-6xl px-4 py-3 flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2">
          <Image
            src={withBasePath("/matchi-homeware-logo.png")}
            alt="Matchi Homeware"
            width={160}
            height={62}
            className="h-9 w-auto"
            priority
          />
          <span className="text-neutral-400 font-normal text-sm">Wholesale</span>
        </Link>
        <nav className="flex items-center gap-5 text-sm">
          <Link href="/" className="hover:text-neutral-600">
            Catalog
          </Link>
          <Link href="/cart" className="relative hover:text-neutral-600">
            Cart
            {totalItems > 0 && (
              <span className="absolute -top-2 -right-4 bg-neutral-900 text-white text-[11px] rounded-full w-5 h-5 flex items-center justify-center">
                {totalItems}
              </span>
            )}
          </Link>
          <Link href="/account" className="hover:text-neutral-600">
            My Account
          </Link>
        </nav>
      </div>
    </header>
  );
}
