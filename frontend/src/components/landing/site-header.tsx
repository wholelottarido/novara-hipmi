"use client";

import { Menu, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { EVENT_NAME, PRESENTER_LOGOS } from "@/lib/brand";
import { BrandLogos } from "./brand-logos";

const navItems = [
  { href: "/#about", label: "Tentang" },
  { href: "/#categories", label: "Kategori" },
  { href: "/#how-to-join", label: "Cara daftar" },
  { href: "/#questions", label: "FAQ" },
  { href: "/tiket", label: "Tiket Saya" }
] as const;

export function Wordmark({ surface = "light" }: { surface?: "light" | "dark" }) {
  return (
    <Link className="wordmark" href="/" aria-label={`${EVENT_NAME}, halaman utama`}>
      <BrandLogos logos={PRESENTER_LOGOS} surface={surface} className="wordmark-logos" />
      <span className="wordmark-text" aria-hidden="true">
        <span className="wordmark-name">{EVENT_NAME}</span>
        <small>HIPMI PT UNJ / 2026</small>
      </span>
    </Link>
  );
}

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        toggleRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header className="site-header" data-scrolled={scrolled || undefined}>
      <div className="shell header-inner">
        <Wordmark />
        <nav className="header-nav" aria-label="Navigasi utama">
          {navItems.map((item) => (
            <Link key={item.href} href={item.href}>{item.label}</Link>
          ))}
        </nav>
        <div className="header-actions">
          <Link className="button button-small" href="/register">Daftar</Link>
          <button
            ref={toggleRef}
            type="button"
            className="menu-toggle"
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={open ? "Tutup menu" : "Buka menu"}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
          </button>
        </div>
      </div>
      <AnimatePresence>
        {open ? (
          <motion.nav
            id="mobile-menu"
            className="mobile-menu"
            aria-label="Navigasi utama (mobile)"
            initial={reduceMotion ? false : { opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -12 }}
            transition={{ duration: reduceMotion ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
          >
            <ul className="shell">
              {navItems.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} onClick={() => setOpen(false)}>{item.label}</Link>
                </li>
              ))}
            </ul>
          </motion.nav>
        ) : null}
      </AnimatePresence>
    </header>
  );
}
