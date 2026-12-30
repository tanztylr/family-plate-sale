
"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { initializeApp, getApps, getApp } from "firebase/app";
import {
  getAuth,
  signInAnonymously,
  onAuthStateChanged,
  User,
} from "firebase/auth";
import {
  getFirestore,
  collection,
  onSnapshot,
} from "firebase/firestore";
import {
  Utensils,
  MapPin,
  DollarSign,
  CalendarDays,
  Phone,
  ArrowRight,
  Clock,
  CheckCircle2,
  Info,
  ChefHat,
} from "lucide-react";

// FIREBASE INITIALIZATION
const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();
const auth = getAuth(app);
const db = getFirestore(app);

// TYPES
interface PlateTierOption {
  id: string;
  name: string;
  price: number;
  description: string;
  maxSides: number;
  veggieMaxSides?: number;
  includesExtras: boolean;
}

interface MenuData {
  meats: string[];
  sides: string[];
  breads: string[];
  desserts: string[];
  drinks: string[];
  soldOut?: string[];
  plateOptions?: PlateTierOption[];
  pricing?: {
    extraMeatPrice: number;
    extraSidePrice: number;
    defaultUpchargePrice: number;
  };
}

interface SaleInfo {
  title: string;
  dateTime: string;
  location: string;
  contact: string;
  paymentMethods: string;
  note: string;
}

interface SaleEvent {
  id: string;
  name: string;
  status: "draft" | "active" | "closed" | "archived";
  menu: MenuData;
  saleInfo: SaleInfo;
  createdAt: number;
  updatedAt: number;
  startedAt?: number;
}

const DEFAULT_PLATE_OPTIONS: PlateTierOption[] = [
  {
    id: "full",
    name: "Full Dinner Plate",
    price: 15,
    description: "1 Meat, 2 Sides, Bread, Dessert & Drink",
    maxSides: 2,
    includesExtras: true,
  },
  {
    id: "small",
    name: "1-Side or Veggie Plate",
    price: 12,
    description: "1 Meat + 1 Side + Bread, OR 3-Side Veggie Plate + Bread",
    maxSides: 1,
    veggieMaxSides: 3,
    includesExtras: false,
  },
];

const DEFAULT_MENU: MenuData = {
  meats: [],
  sides: [],
  breads: [],
  desserts: [],
  drinks: [],
  soldOut: [],
  plateOptions: DEFAULT_PLATE_OPTIONS,
};

const DEFAULT_SALE_INFO: SaleInfo = {
  title: "LOV Plate Sale",
  dateTime: "",
  location: "Local Pickup Only",
  contact: "",
  paymentMethods: "Cash • Cash App • Zelle",
  note: "",
};

const MENU_CATEGORIES = [
  { key: "meats" as const, label: "Meats", color: "rose" },
  { key: "sides" as const, label: "Sides", color: "emerald" },
  { key: "breads" as const, label: "Bread", color: "amber" },
  { key: "desserts" as const, label: "Desserts", color: "purple" },
  { key: "drinks" as const, label: "Drinks", color: "blue" },
];

function formatMoney(amount: number) {
  return `$${Number(amount || 0).toFixed(2)}`;
}

export default function TeamPlateSaleHome() {
  const [user, setUser] = useState<User | null>(null);
  const [menu, setMenu] = useState<MenuData>(DEFAULT_MENU);
  const [saleInfo, setSaleInfo] = useState<SaleInfo>(DEFAULT_SALE_INFO);
  const [activeEvent, setActiveEvent] = useState<SaleEvent | null>(null);
  const [loading, setLoading] = useState(true);

  // AUTHENTICATION
  useEffect(() => {
    signInAnonymously(auth).catch((err) =>
      console.error("Authentication error:", err)
    );

    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
    });

    return () => unsubscribe();
  }, []);

  // LOAD THE CURRENT V3 SALE
  useEffect(() => {
    if (!user) return;

    const eventsRef = collection(db, "events");

    const unsubscribe = onSnapshot(
      eventsRef,
      (snapshot) => {
        const loadedEvents = snapshot.docs.map((eventDoc) => ({
          ...eventDoc.data(),
          id: eventDoc.id,
        })) as SaleEvent[];

        const currentSale =
          loadedEvents
            .filter((event) => event.status === "active")
            .sort(
              (a, b) =>
                (b.startedAt || b.updatedAt || 0) -
                (a.startedAt || a.updatedAt || 0)
            )[0] || null;

        setActiveEvent(currentSale);

        if (currentSale) {
          const eventMenu = currentSale.menu || DEFAULT_MENU;

          setMenu({
            ...DEFAULT_MENU,
            ...eventMenu,
            meats: eventMenu.meats || [],
            sides: eventMenu.sides || [],
            breads: eventMenu.breads || [],
            desserts: eventMenu.desserts || [],
            drinks: eventMenu.drinks || [],
            soldOut: eventMenu.soldOut || [],
            plateOptions:
              eventMenu.plateOptions &&
              eventMenu.plateOptions.length > 0
                ? eventMenu.plateOptions
                : DEFAULT_PLATE_OPTIONS,
            pricing: {
              extraMeatPrice:
                eventMenu.pricing?.extraMeatPrice ?? 1,
              extraSidePrice:
                eventMenu.pricing?.extraSidePrice ?? 1,
              defaultUpchargePrice:
                eventMenu.pricing?.defaultUpchargePrice ?? 1,
            },
          });

          setSaleInfo({
            ...DEFAULT_SALE_INFO,
            ...currentSale.saleInfo,
          });
        } else {
          setMenu(DEFAULT_MENU);
          setSaleInfo(DEFAULT_SALE_INFO);
        }

        setLoading(false);
      },
      (error) => {
        console.error("Unable to load current sale:", error);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [user]);

  const soldOutList = menu.soldOut || [];
  const plateOptions = menu.plateOptions || [];

  const hasMenuItems = MENU_CATEGORIES.some(
    ({ key }) => menu[key]?.length > 0
  );

  // LOADING SCREEN
  if (!user || loading) {
    return (
      <div className="min-h-screen bg-stone-950 text-white flex items-center justify-center">
        <div className="text-center space-y-3">
          <Utensils className="w-9 h-9 text-amber-400 mx-auto animate-pulse" />
          <p className="text-sm font-semibold text-stone-300">
            Preparing something good...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-stone-50 text-stone-900">
      {/* NAVIGATION */}
      <nav className="bg-rose-950 text-white border-b border-rose-900">
        <div className="max-w-6xl mx-auto px-5 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Utensils className="w-5 h-5 text-amber-300" />
            <span className="font-black tracking-wide">
              LOV Plate Sale
            </span>
          </div>

          <Link
            href="/admin"
            className="text-xs font-semibold text-rose-200 hover:text-white transition"
          >
            Staff Access
          </Link>
        </div>
      </nav>

      {/* WELCOME HERO */}
      <header className="relative overflow-hidden bg-gradient-to-br from-rose-950 via-red-950 to-stone-950 text-white">
        <div className="max-w-6xl mx-auto px-5 py-16 sm:py-20">
          <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] items-center gap-10">
            <div className="max-w-2xl space-y-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-amber-300/30 bg-amber-300/10 px-3 py-1.5 text-xs font-bold text-amber-200">
                <Utensils className="w-4 h-4" />
                GOOD FOOD. GOOD PEOPLE.
              </div>

              <div className="space-y-3">
                <p className="text-sm font-bold uppercase tracking-[0.2em] text-rose-200">
                  Welcome to
                </p>

                <h1 className="text-4xl sm:text-6xl font-black tracking-tight leading-tight">
                  LOV Plate Sale
                </h1>

                <p className="text-lg sm:text-xl text-rose-100 leading-relaxed max-w-xl">
                  Good food brings people together. We're glad
                  you're here. Take a look at what's cooking and
                  see what's available at our current plate sale.
                </p>
              </div>

              {activeEvent ? (
                <div className="flex flex-wrap gap-3 pt-2">
                  <a
                    href="#current-menu"
                    className="inline-flex items-center gap-2 rounded-xl bg-amber-400 hover:bg-amber-300 px-6 py-3.5 text-sm font-extrabold text-rose-950 shadow-lg transition"
                  >
                    Explore the Menu
                    <ArrowRight className="w-4 h-4" />
                  </a>
                </div>
              ) : (
                <div className="inline-flex items-center gap-2 rounded-xl border border-amber-300/30 bg-black/20 px-4 py-3 text-sm text-amber-100">
                  <Clock className="w-4 h-4" />
                  No active sale at the moment. Check back soon!
                </div>
              )}
            </div>

            <div className="mx-auto md:mx-0 w-44 h-44 sm:w-60 sm:h-60 rounded-3xl overflow-hidden border-2 border-amber-300/40 shadow-2xl bg-stone-800">
              <img
                src="/lov-wine.jpeg"
                alt="Ladies of the Vineyard"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-5 py-10 sm:py-14 space-y-12">
        {!activeEvent ? (
          <section className="rounded-3xl border border-stone-200 bg-white p-8 sm:p-12 text-center shadow-sm space-y-4">
            <ChefHat className="w-12 h-12 text-rose-900 mx-auto" />

            <h2 className="text-2xl sm:text-3xl font-black">
              We're Between Sales
            </h2>

            <p className="max-w-xl mx-auto text-stone-600 leading-relaxed">
              There isn't a plate sale happening right now, but
              we'd love to see you at the next one. Visit again
              soon for the latest menu and sale announcements.
            </p>
          </section>
        ) : (
          <>
            {/* CURRENT SALE INFORMATION */}
            <section className="space-y-5">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-rose-100 flex items-center justify-center">
                  <CalendarDays className="w-5 h-5 text-rose-900" />
                </div>

                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-rose-800">
                    What's Happening
                  </p>
                  <h2 className="text-2xl sm:text-3xl font-black">
                    {activeEvent.name}
                  </h2>
                </div>
              </div>

              {saleInfo.note && (
                <p className="text-stone-600 leading-relaxed">
                  {saleInfo.note}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {saleInfo.dateTime && (
                  <div className="rounded-2xl bg-white border border-stone-200 p-5 shadow-sm">
                    <CalendarDays className="w-5 h-5 text-rose-800 mb-3" />
                    <p className="text-xs font-bold uppercase tracking-wide text-stone-500">
                      Sale Date & Time
                    </p>
                    <p className="font-bold mt-1">
                      {saleInfo.dateTime}
                    </p>
                  </div>
                )}

                <div className="rounded-2xl bg-white border border-stone-200 p-5 shadow-sm">
                  <MapPin className="w-5 h-5 text-rose-800 mb-3" />
                  <p className="text-xs font-bold uppercase tracking-wide text-stone-500">
                    Pickup
                  </p>
                  <p className="font-bold mt-1">
                    {saleInfo.location || "Local Pickup Only"}
                  </p>
                </div>

                <div className="rounded-2xl bg-white border border-stone-200 p-5 shadow-sm">
                  <DollarSign className="w-5 h-5 text-rose-800 mb-3" />
                  <p className="text-xs font-bold uppercase tracking-wide text-stone-500">
                    Accepted Payments
                  </p>
                  <p className="font-bold mt-1">
                    {saleInfo.paymentMethods || "Cash • Cash App • Zelle"}
                  </p>
                </div>
              </div>

              {saleInfo.contact && (
                <div className="flex items-start gap-3 rounded-2xl bg-rose-50 border border-rose-100 p-4">
                  <Phone className="w-5 h-5 text-rose-800 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-bold text-rose-950">
                      Questions or ordering?
                    </p>
                    <p className="text-sm text-stone-600 mt-1">
                      {saleInfo.contact}
                    </p>
                  </div>
                </div>
              )}
            </section>

            {/* PLATE PRICING */}
            <section className="space-y-5" id="current-menu">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-rose-800">
                  Made with care
                </p>
                <h2 className="text-2xl sm:text-3xl font-black mt-1">
                  Plate Options & Pricing
                </h2>
                <p className="text-stone-500 mt-2">
                  Find your favorite and see what's included.
                </p>
              </div>

              {plateOptions.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {plateOptions.map((option, index) => (
                    <div
                      key={option.id}
                      className={`rounded-2xl bg-white p-6 shadow-sm border ${
                        index === 0
                          ? "border-rose-300 ring-1 ring-rose-100"
                          : "border-stone-200"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <h3 className="text-xl font-black">
                          {option.name}
                        </h3>

                        <span className="text-3xl font-black text-rose-950 whitespace-nowrap">
                          {formatMoney(option.price)}
                        </span>
                      </div>

                      <p className="text-stone-600 mt-3 leading-relaxed">
                        {option.description}
                      </p>

                      <div className="mt-5 pt-4 border-t border-stone-100 space-y-2 text-sm text-stone-600">
                        <p>
                          <strong className="text-stone-900">
                            Sides:
                          </strong>{" "}
                          Up to {option.maxSides}
                        </p>

                        {option.veggieMaxSides !== undefined && (
                          <p>
                            <strong className="text-stone-900">
                              Veggie option:
                            </strong>{" "}
                            Up to {option.veggieMaxSides} sides
                          </p>
                        )}

                        {option.includesExtras && (
                          <p className="text-emerald-800 font-semibold">
                            Bread, dessert, and drink included
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-stone-500">
                  Plate pricing has not been added yet.
                </p>
              )}

              {/* ADD-ONS */}
              {menu.pricing && (
                <div className="rounded-2xl bg-stone-900 text-white p-5 sm:p-6">
                  <h3 className="font-bold text-lg mb-3">
                    Add-On Pricing
                  </h3>

                  <div className="flex flex-wrap gap-6 text-sm">
                    <p>
                      Extra Meat:{" "}
                      <strong className="text-amber-300">
                        {formatMoney(menu.pricing.extraMeatPrice)}
                      </strong>
                    </p>

                    <p>
                      Extra Side:{" "}
                      <strong className="text-amber-300">
                        {formatMoney(menu.pricing.extraSidePrice)}
                      </strong>
                    </p>
                  </div>
                </div>
              )}
            </section>

            {/* CURRENT FOOD MENU */}
            <section className="space-y-5">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-rose-800">
                  Fresh from the kitchen
                </p>
                <h2 className="text-2xl sm:text-3xl font-black mt-1">
                  Current Menu
                </h2>
                <p className="text-stone-500 mt-2">
                  Availability can change. Sold-out items are marked below.
                </p>
              </div>

              {hasMenuItems ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {MENU_CATEGORIES.map(({ key, label }) => {
                    const items = menu[key] || [];

                    if (items.length === 0) return null;

                    return (
                      <div
                        key={key}
                        className="rounded-2xl bg-white border border-stone-200 p-5 shadow-sm"
                      >
                        <h3 className="font-black text-lg text-rose-950 mb-4">
                          {label}
                        </h3>

                        <div className="space-y-3">
                          {items.map((item) => {
                            const soldOut = soldOutList.includes(item);

                            return (
                              <div
                                key={item}
                                className="flex items-center justify-between gap-3"
                              >
                                <span
                                  className={`text-sm font-medium ${
                                    soldOut
                                      ? "text-stone-400 line-through"
                                      : "text-stone-700"
                                  }`}
                                >
                                  {item}
                                </span>

                                {soldOut ? (
                                  <span className="text-[10px] uppercase font-bold rounded-full bg-red-50 border border-red-200 px-2 py-1 text-red-700">
                                    Sold Out
                                  </span>
                                ) : (
                                  <span className="text-[10px] uppercase font-bold rounded-full bg-emerald-50 border border-emerald-200 px-2 py-1 text-emerald-700">
                                    Available
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-2xl bg-white border border-stone-200 p-8 text-center text-stone-500">
                  The menu is being prepared. Check back soon!
                </div>
              )}
            </section>

            {/* CUSTOMER REMINDER */}
            <section className="rounded-3xl bg-rose-950 text-white p-6 sm:p-8">
              <div className="flex items-start gap-4">
                <Info className="w-6 h-6 text-amber-300 shrink-0 mt-1" />

                <div>
                  <h2 className="text-xl font-black">
                    A Few Things to Know
                  </h2>

                  <p className="text-sm text-rose-100 mt-2 leading-relaxed">
                    {saleInfo.location || "Local Pickup Only"}. Payments
                    accepted:{" "}
                    {saleInfo.paymentMethods || "Cash • Cash App • Zelle"}.
                  </p>

                  {saleInfo.contact && (
                    <p className="text-sm text-rose-200 mt-2">
                      {saleInfo.contact}
                    </p>
                  )}
                </div>
              </div>
            </section>
          </>
        )}
      </main>

      {/* FOOTER */}
      <footer className="bg-stone-950 text-stone-400 mt-12">
        <div className="max-w-6xl mx-auto px-5 py-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Utensils className="w-4 h-4 text-amber-400" />
            <span className="text-sm font-bold text-stone-200">
              LOV Plate Sale
            </span>
          </div>

          <p className="text-xs text-center">
            Good food. Good people. Made with care.
          </p>

          <Link
            href="/admin"
            className="text-xs font-semibold hover:text-white transition"
          >
            Staff Access
          </Link>
        </div>
      </footer>
    </div>
  );
}
