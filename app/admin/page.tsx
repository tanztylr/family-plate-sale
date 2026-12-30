"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { signInAnonymously, onAuthStateChanged, User } from "firebase/auth";
import {
  collection,
  doc,
  onSnapshot,
  setDoc,
  updateDoc,
  deleteDoc,
} from "firebase/firestore";
import {
  Utensils,
  Plus,
  CheckCircle2,
  Clock,
  DollarSign,
  ClipboardList,
  Trash2,
  Edit3,
  Search,
  Download,
  ArrowLeft,
  Flame,
  PackageCheck,
  AlertCircle,
  Settings,
} from "lucide-react";
import { auth, db } from "../../lib/firebase";
import {
  FulfillmentStatus,
  MenuData,
  Order,
  PaymentMethod,
  SaleInfo,
} from "../../lib/types";
import {
  DEFAULT_PLATE_OPTIONS,
  INITIAL_MENU,
  derivePaymentStatus,
  normalizeOrder,
} from "../../lib/pricing";
import OrderFormModal from "../../components/admin/OrderFormModal";
import FulfillmentBoard from "../../components/admin/FulfillmentBoard";
import MenuConfigPanel from "../../components/admin/MenuConfigPanel";

const INITIAL_SALE_INFO: SaleInfo = {
  title: "LOV Plate Sale",
  dateTime: "",
  location: "Pickup Only",
  contact: "Text or Call to Confirm Orders",
  paymentMethods: "Cash • Cash App • Zelle",
  note: "",
};

export default function AdminPlateSaleDashboard() {
  const [user, setUser] = useState<User | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [menu, setMenu] = useState<MenuData>(INITIAL_MENU);
  const [saleInfo, setSaleInfo] = useState<SaleInfo>(INITIAL_SALE_INFO);
  const [loading, setLoading] = useState(true);

  // Navigation & Filters
  const [activeTab, setActiveTab] = useState<"fulfillment" | "orders" | "menu">(
    "fulfillment"
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [orderListFilter, setOrderListFilter] = useState<
    "all" | "unpaid" | "partial" | "paid" | "active_prep"
  >("all");
  const [sortBy, setSortBy] = useState<
    "oldest" | "newest" | "alpha" | "highest" | "balance"
  >("oldest");

  // Modals
  const [isOrderModalOpen, setIsOrderModalOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [showSaleInfoModal, setShowSaleInfoModal] = useState(false);

  // Auth
  useEffect(() => {
    signInAnonymously(auth).catch((err) => console.error("Auth error:", err));
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
    });
    return () => unsub();
  }, []);

  // Firestore Real-Time Listeners
  useEffect(() => {
    if (!user) return;

    const ordersRef = collection(db, "orders");
    const unsubOrders = onSnapshot(ordersRef, (snapshot) => {
      const rawDocs: any[] = [];
      snapshot.forEach((docSnap) => {
        rawDocs.push({ id: docSnap.id, ...docSnap.data() });
      });

      // Sort by createdAt ascending so fallback sequential orderNumbers remain stable
      rawDocs.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));

      const normalized = rawDocs.map((raw, idx) =>
        normalizeOrder(raw, 101 + idx)
      );
      setOrders(normalized);
      setLoading(false);
    });

    const menuDocRef = doc(db, "settings", "menu");
    const unsubMenu = onSnapshot(menuDocRef, async (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data() as MenuData;
        setMenu({
          ...INITIAL_MENU,
          ...data,
          soldOut: data.soldOut || [],
          plateOptions:
            data.plateOptions && data.plateOptions.length > 0
              ? data.plateOptions
              : DEFAULT_PLATE_OPTIONS,
          pricing: {
            extraMeatPrice: data.pricing?.extraMeatPrice ?? 1,
            extraSidePrice: data.pricing?.extraSidePrice ?? 1,
            defaultUpchargePrice: data.pricing?.defaultUpchargePrice ?? 1,
          },
        });
      } else {
        await setDoc(menuDocRef, INITIAL_MENU);
      }
    });

    const infoDocRef = doc(db, "settings", "saleInfo");
    const unsubInfo = onSnapshot(infoDocRef, (docSnap) => {
      if (docSnap.exists()) {
        setSaleInfo({ ...INITIAL_SALE_INFO, ...(docSnap.data() as SaleInfo) });
      }
    });

    return () => {
      unsubOrders();
      unsubMenu();
      unsubInfo();
    };
  }, [user]);

  // --- LIVE DASHBOARD METRICS ---
  const stats = useMemo(() => {
    let totalOrders = orders.length;
    let totalPlates = 0;
    let totalSales = 0;
    let paymentsCollected = 0;
    let outstandingBalance = 0;
    let toPrepareCount = 0;
    let preparingCount = 0;
    let readyCount = 0;
    let pickedUpCount = 0;

    for (const o of orders) {
      totalPlates += o.plates.reduce((sum, p) => sum + (p.quantity || 1), 0);
      totalSales += o.totalAmount;
      paymentsCollected += o.amountPaid;
      outstandingBalance += Math.max(0, o.totalAmount - o.amountPaid);

      if (o.fulfillmentStatus === "to_prepare") toPrepareCount++;
      else if (o.fulfillmentStatus === "preparing") preparingCount++;
      else if (o.fulfillmentStatus === "ready") readyCount++;
      else if (o.fulfillmentStatus === "picked_up") pickedUpCount++;
    }

    return {
      totalOrders,
      totalPlates,
      totalSales,
      paymentsCollected,
      outstandingBalance,
      awaitingPrep: toPrepareCount + preparingCount,
      toPrepareCount,
      preparingCount,
      readyCount,
      pickedUpCount,
    };
  }, [orders]);

  // --- CRUD HANDLERS ---
  const getNextOrderNumber = () => {
    if (orders.length === 0) return 101;
    const maxNum = Math.max(...orders.map((o) => o.orderNumber || 100));
    return maxNum + 1;
  };

const handleSaveOrder = async (
    orderData: Omit<Order, "id" | "orderNumber" | "createdAt">,
    existingId?: string
  ) => {
    try {
      const id = existingId || `order-${Date.now()}`;
      const existing = existingId
        ? orders.find((o) => o.id === existingId)
        : undefined;

      const firstPlate = orderData.plates[0];

      const rawPayload: Record<string, any> = {
        ...orderData,
        id,
        orderNumber: existing?.orderNumber || getNextOrderNumber(),
        createdAt: existing?.createdAt || Date.now(),
        updatedAt: Date.now(),
        paymentMethod:
          orderData.amountPaid > 0 ? orderData.paymentMethod || "Cash" : null,
        // Legacy compatibility fields
        name: orderData.customerName,
        tier: firstPlate?.tierId || "full",
        meat: firstPlate?.meat || "",
        sides: firstPlate?.sides || [],
        bread: firstPlate?.bread || "Roll",
        dessert: firstPlate?.dessert || "Chef's Choice",
        drink: firstPlate?.drink || "Bottled Water",
        qty: orderData.plates.length,
        notes: orderData.orderNotes || "",
        paid: orderData.paymentStatus === "paid",
        pickedUp: orderData.fulfillmentStatus === "picked_up",
      };

      // Strip any undefined fields so Firestore never rejects the document
      const cleanPayload = Object.fromEntries(
        Object.entries(rawPayload).filter(([_, v]) => v !== undefined)
      );

      await setDoc(doc(db, "orders", id), cleanPayload);
      setEditingOrder(null);
    } catch (err: any) {
      console.error("Failed to save order:", err);
      alert(`Could not save order: ${err?.message || "Unknown error"}`);
      throw err;
    }
  };

  const handleUpdateFulfillment = async (
    orderId: string,
    newStatus: FulfillmentStatus
  ) => {
    await updateDoc(doc(db, "orders", orderId), {
      fulfillmentStatus: newStatus,
      pickedUp: newStatus === "picked_up",
      updatedAt: Date.now(),
    });
  };

  const handleQuickPayment = async (
    order: Order,
    amountPaid: number,
    method: PaymentMethod
  ) => {
    const paymentStatus = derivePaymentStatus(order.totalAmount, amountPaid);
    await updateDoc(doc(db, "orders", order.id), {
      amountPaid,
      paymentStatus,
      paymentMethod: amountPaid > 0 ? method : null,
      paid: paymentStatus === "paid",
      updatedAt: Date.now(),
    });
  };

  const handleDeleteOrder = async (order: Order) => {
    const confirmed = window.confirm(
      `Delete Order #${order.orderNumber} for ${order.customerName}?`
    );
    if (!confirmed) return;
    await deleteDoc(doc(db, "orders", order.id));
  };

  const handleSaveMenu = async (updatedMenu: MenuData) => {
    setMenu(updatedMenu);
    await setDoc(doc(db, "settings", "menu"), updatedMenu);
  };

  const handleSaveSaleInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    await setDoc(doc(db, "settings", "saleInfo"), saleInfo);
    setShowSaleInfoModal(false);
  };

  // --- CSV EXPORT ---
  const handleExportCSV = () => {
    const headers = [
      "Order #",
      "Customer",
      "Phone",
      "Plates Count",
      "Plate Details",
      "Fulfillment Status",
      "Payment Status",
      "Payment Method",
      "Total ($)",
      "Paid ($)",
      "Balance Due ($)",
      "Order Notes",
    ];

    const rows = orders.map((o) => {
      const plateSummary = o.plates
        .map((p, idx) => {
          const extrasStr =
            p.extras.length > 0
              ? ` | Extras: ${p.extras
                  .map((e) => `${e.quantity}x ${e.name}`)
                  .join(", ")}`
              : "";
          const subsStr =
            p.substitutions.length > 0
              ? ` | Subs: ${p.substitutions
                  .map((s) => `${s.fromItem}->${s.toItem}`)
                  .join(", ")}`
              : "";
          return `[${p.label || `Plate ${idx + 1}`}: ${p.tierName} - ${
            p.meat
          } (${p.sides.join("/")})${extrasStr}${subsStr}]`;
        })
        .join(" ; ");

      const balance = Math.max(0, o.totalAmount - o.amountPaid);

      return [
        o.orderNumber,
        `"${o.customerName.replace(/"/g, '""')}"`,
        `"${(o.phone || "").replace(/"/g, '""')}"`,
        o.plates.length,
        `"${plateSummary.replace(/"/g, '""')}"`,
        o.fulfillmentStatus,
        o.paymentStatus,
        o.paymentMethod || "",
        o.totalAmount.toFixed(2),
        o.amountPaid.toFixed(2),
        balance.toFixed(2),
        `"${(o.orderNotes || "").replace(/"/g, '""')}"`,
      ].join(",");
    });

    const csvContent = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute(
      "download",
      `lov-plate-sale-orders-${new Date().toISOString().slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };
  const handleExportBackup = () => {
    const backup = {
      format: "family-plate-sale-backup",
      version: 1,
      exportedAt: new Date().toISOString(),
      orders,
      menu,
      saleInfo,
    };

    const blob = new Blob([JSON.stringify(backup, null, 2)], {
      type: "application/json",
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `lov-plate-sale-backup-${new Date()
      .toISOString()
      .slice(0, 10)}.json`;

    document.body.appendChild(link);
link.click();
document.body.removeChild(link);

window.setTimeout(() => {
  URL.revokeObjectURL(url);
}, 1000);
  };
  // --- FILTERED ORDERS FOR ALL-ORDERS TAB ---
  const filteredOrderList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = orders.filter((o) => {
      if (!q) return true;
      return (
        o.customerName.toLowerCase().includes(q) ||
        String(o.orderNumber).includes(q) ||
        (o.phone || "").toLowerCase().includes(q)
      );
    });

    if (orderListFilter === "unpaid") {
      list = list.filter((o) => o.paymentStatus === "unpaid");
    } else if (orderListFilter === "partial") {
      list = list.filter((o) => o.paymentStatus === "partial");
    } else if (orderListFilter === "paid") {
      list = list.filter((o) => o.paymentStatus === "paid");
    } else if (orderListFilter === "active_prep") {
      list = list.filter(
        (o) =>
          o.fulfillmentStatus === "to_prepare" ||
          o.fulfillmentStatus === "preparing"
      );
    }

    return [...list].sort((a, b) => {
      if (sortBy === "newest") return b.createdAt - a.createdAt;
      if (sortBy === "alpha")
        return a.customerName.localeCompare(b.customerName);
      if (sortBy === "highest") return b.totalAmount - a.totalAmount;
      if (sortBy === "balance")
        return (
          b.totalAmount - b.amountPaid - (a.totalAmount - a.amountPaid)
        );
      return a.createdAt - b.createdAt;
    });
  }, [orders, searchQuery, orderListFilter, sortBy]);

  if (loading) {
    return (
      <div className="min-h-screen bg-stone-950 text-stone-200 flex items-center justify-center">
        <div className="text-center space-y-2">
          <Utensils className="w-8 h-8 text-rose-500 animate-bounce mx-auto" />
          <p className="text-sm font-semibold">Loading LOV Plate Sale V2...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-stone-950 text-stone-100 pb-16">
      {/* Top Burgundy Header */}
      <header className="bg-gradient-to-r from-rose-950 via-rose-900 to-stone-950 border-b border-rose-800/60 sticky top-0 z-30 shadow-lg">
        <div className="max-w-7xl mx-auto px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="p-2 rounded-xl bg-black/30 hover:bg-black/50 text-rose-200"
              title="Back to Public Menu"
            >
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg sm:text-xl font-black text-white tracking-tight">
                  {saleInfo.title} — Admin POS
                </h1>
                <span className="px-2 py-0.5 rounded bg-rose-600 text-[11px] font-extrabold uppercase">
                  V2
                </span>
              </div>
              <p className="text-xs text-rose-200/80">
                Multi-Plate Orders • Kitchen Fulfillment • Independent Payment
                Tracking
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowSaleInfoModal(true)}
              className="p-2.5 rounded-xl bg-stone-900/80 hover:bg-stone-800 border border-stone-700 text-stone-200"
              title="Edit Sale Info"
            >
              <Settings className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-2">
  <button
    type="button"
    onClick={handleExportCSV}
    className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-stone-900/80 hover:bg-stone-800 border border-stone-700 text-xs font-bold text-stone-200"
  >
    <Download className="w-4 h-4" />
    <span className="hidden sm:inline">Export CSV</span>
  </button>

  <button
    type="button"
    onClick={handleExportBackup}
    className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-emerald-900/80 hover:bg-emerald-800 border border-emerald-700 text-xs font-bold text-emerald-200"
  >
    <Download className="w-4 h-4" />
    <span className="hidden sm:inline">Backup JSON</span>
  </button>
</div>

            <button
              type="button"
              onClick={() => {
                setEditingOrder(null);
                setIsOrderModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-sm font-extrabold text-white shadow-lg"
            >
              <Plus className="w-4 h-4" />
              New Order
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 pt-5 space-y-6">
        {/* 6-Card Operations & Financial Dashboard */}
        <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="rounded-2xl bg-stone-900 border border-stone-800 p-3.5">
            <div className="text-xs font-semibold text-stone-400 flex items-center justify-between">
              <span>Total Orders</span>
              <ClipboardList className="w-4 h-4 text-rose-400" />
            </div>
            <div className="text-2xl font-black text-white mt-1">
              {stats.totalOrders}
            </div>
            <div className="text-[11px] text-stone-400 mt-0.5">
              {stats.totalPlates} total plates
            </div>
          </div>

          <div className="rounded-2xl bg-stone-900 border border-stone-800 p-3.5">
            <div className="text-xs font-semibold text-stone-400 flex items-center justify-between">
              <span>Total Sales</span>
              <DollarSign className="w-4 h-4 text-sky-400" />
            </div>
            <div className="text-2xl font-black text-white mt-1">
              ${stats.totalSales.toFixed(2)}
            </div>
            <div className="text-[11px] text-stone-400 mt-0.5">
              Gross order value
            </div>
          </div>

          <div className="rounded-2xl bg-stone-900 border border-emerald-900/60 p-3.5">
            <div className="text-xs font-semibold text-emerald-300 flex items-center justify-between">
              <span>Collected</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="text-2xl font-black text-emerald-400 mt-1">
              ${stats.paymentsCollected.toFixed(2)}
            </div>
            <div className="text-[11px] text-emerald-200/70 mt-0.5">
              Payments received
            </div>
          </div>

          <div className="rounded-2xl bg-stone-900 border border-red-900/60 p-3.5">
            <div className="text-xs font-semibold text-red-300 flex items-center justify-between">
              <span>Outstanding</span>
              <AlertCircle className="w-4 h-4 text-red-400" />
            </div>
            <div className="text-2xl font-black text-red-400 mt-1">
              ${stats.outstandingBalance.toFixed(2)}
            </div>
            <div className="text-[11px] text-red-200/70 mt-0.5">
              Unpaid & partial balances
            </div>
          </div>

          <div className="rounded-2xl bg-stone-900 border border-amber-900/60 p-3.5">
            <div className="text-xs font-semibold text-amber-300 flex items-center justify-between">
              <span>Awaiting Prep</span>
              <Flame className="w-4 h-4 text-amber-400" />
            </div>
            <div className="text-2xl font-black text-amber-300 mt-1">
              {stats.awaitingPrep}
            </div>
            <div className="text-[11px] text-amber-200/70 mt-0.5">
              Orders waiting to be boxed
            </div>
          </div>

          <div className="rounded-2xl bg-stone-900 border border-sky-900/60 p-3.5">
            <div className="text-xs font-semibold text-sky-300 flex items-center justify-between">
              <span>Ready / Picked Up</span>
              <PackageCheck className="w-4 h-4 text-sky-400" />
            </div>
            <div className="text-2xl font-black text-sky-300 mt-1">
              {stats.readyCount} / {stats.pickedUpCount}
            </div>
            <div className="text-[11px] text-sky-200/70 mt-0.5">
              {stats.readyCount} ready • {stats.pickedUpCount} picked up
            </div>
          </div>
        </section>

        {/* Main Workspace Tabs & Global Search */}
        <section className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-stone-900/90 p-3 rounded-2xl border border-stone-800">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setActiveTab("fulfillment")}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-extrabold transition ${
                activeTab === "fulfillment"
                  ? "bg-rose-700 text-white shadow"
                  : "bg-stone-950 text-stone-300 hover:bg-stone-800"
              }`}
            >
              <Clock className="w-4 h-4" />
              Kitchen & Fulfillment ({stats.awaitingPrep + stats.readyCount})
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("orders")}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-extrabold transition ${
                activeTab === "orders"
                  ? "bg-rose-700 text-white shadow"
                  : "bg-stone-950 text-stone-300 hover:bg-stone-800"
              }`}
            >
              <ClipboardList className="w-4 h-4" />
              All Orders & Payments ({stats.totalOrders})
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("menu")}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-extrabold transition ${
                activeTab === "menu"
                  ? "bg-rose-700 text-white shadow"
                  : "bg-stone-950 text-stone-300 hover:bg-stone-800"
              }`}
            >
              <Utensils className="w-4 h-4" />
              Menu & Pricing
            </button>
          </div>

          {activeTab !== "menu" && (
            <div className="relative w-full md:w-72">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search customer, #order, meat..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-stone-950 border border-stone-700 text-sm text-white focus:border-rose-500 focus:outline-none"
              />
            </div>
          )}
        </section>

        {/* TAB 1: KITCHEN & FULFILLMENT BOARD */}
        {activeTab === "fulfillment" && (
          <FulfillmentBoard
            orders={orders}
            searchQuery={searchQuery}
            onUpdateFulfillment={handleUpdateFulfillment}
            onQuickPayment={handleQuickPayment}
            onEditOrder={(order) => {
              setEditingOrder(order);
              setIsOrderModalOpen(true);
            }}
          />
        )}

        {/* TAB 2: ALL ORDERS & PAYMENT ROSTER */}
        {activeTab === "orders" && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { key: "all", label: "All Orders" },
                    { key: "unpaid", label: "Unpaid" },
                    { key: "partial", label: "Partially Paid" },
                    { key: "paid", label: "Paid" },
                    { key: "active_prep", label: "Still In Prep" },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setOrderListFilter(f.key)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                      orderListFilter === f.key
                        ? "bg-rose-700 border-rose-500 text-white"
                        : "bg-stone-900 border-stone-800 text-stone-300 hover:border-stone-700"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                className="rounded-lg bg-stone-900 border border-stone-700 px-3 py-1.5 text-xs font-semibold text-stone-200"
              >
                <option value="oldest">Oldest First</option>
                <option value="newest">Newest First</option>
                <option value="alpha">Customer A–Z</option>
                <option value="highest">Highest Total</option>
                <option value="balance">Highest Balance Due</option>
              </select>
            </div>

            {filteredOrderList.length === 0 ? (
              <div className="rounded-2xl border border-stone-800 bg-stone-900/50 p-10 text-center text-stone-400">
                No matching orders found.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredOrderList.map((order) => {
                  const balanceDue = Math.max(
                    0,
                    order.totalAmount - order.amountPaid
                  );
                  return (
                    <div
                      key={order.id}
                      className="rounded-2xl border border-stone-800 bg-stone-900 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                    >
                      <div className="space-y-1.5 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2 py-0.5 rounded bg-rose-900 text-rose-200 text-xs font-black">
                            #{order.orderNumber}
                          </span>
                          <span className="text-lg font-extrabold text-white">
                            {order.customerName}
                          </span>

                          {/* Fulfillment Pill */}
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-xs font-bold uppercase ${
                              order.fulfillmentStatus === "picked_up"
                                ? "bg-emerald-950 text-emerald-300 border border-emerald-700"
                                : order.fulfillmentStatus === "ready"
                                ? "bg-sky-950 text-sky-300 border border-sky-700"
                                : order.fulfillmentStatus === "preparing"
                                ? "bg-orange-950 text-orange-300 border border-orange-700"
                                : "bg-amber-950 text-amber-300 border border-amber-700"
                            }`}
                          >
                            {order.fulfillmentStatus.replace("_", " ")}
                          </span>

                          {/* Payment Pill */}
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-xs font-bold uppercase ${
                              order.paymentStatus === "paid"
                                ? "bg-emerald-900/80 text-emerald-200"
                                : order.paymentStatus === "partial"
                                ? "bg-amber-900/80 text-amber-200"
                                : "bg-red-900/80 text-red-200"
                            }`}
                          >
                            {order.paymentStatus === "paid"
                              ? `Paid (${order.paymentMethod || "Paid"})`
                              : order.paymentStatus === "partial"
                              ? `Partial ($${order.amountPaid} / $${order.totalAmount})`
                              : `Unpaid ($${order.totalAmount})`}
                          </span>
                        </div>

                        {/* Compact Plate List */}
                        <div className="text-sm text-stone-300 space-y-1 pt-1">
                          {order.plates.map((p, idx) => (
                            <div key={p.id}>
                              <span className="font-bold text-rose-300">
                                {p.label || `Plate ${idx + 1}`}:
                              </span>{" "}
                              {p.meat} • {p.sides.join(", ")}
                              {p.extras.length > 0 && (
                                <span className="text-amber-300 font-semibold">
                                  {" "}
                                  (+
                                  {p.extras
                                    .map((e) => `${e.quantity}x ${e.name}`)
                                    .join(", ")}
                                  )
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Financial & Action Controls */}
                      <div className="flex flex-wrap items-center gap-3 border-t lg:border-t-0 pt-3 lg:pt-0 border-stone-800">
                        <div className="text-right mr-2">
                          <div className="text-lg font-black text-white">
                            ${order.totalAmount.toFixed(2)}
                          </div>
                          {balanceDue > 0 && (
                            <div className="text-xs font-bold text-red-400">
                              Due: ${balanceDue.toFixed(2)}
                            </div>
                          )}
                        </div>

                        {order.paymentStatus !== "paid" && (
                          <button
                            type="button"
                            onClick={() =>
                              handleQuickPayment(
                                order,
                                order.totalAmount,
                                order.paymentMethod || "Cash"
                              )
                            }
                            className="px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-xs font-bold text-white"
                          >
                            Mark Paid
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            setEditingOrder(order);
                            setIsOrderModalOpen(true);
                          }}
                          className="p-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200"
                          title="Edit Order"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDeleteOrder(order)}
                          className="p-2 rounded-xl bg-red-950/60 hover:bg-red-900/80 text-red-300"
                          title="Delete Order"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* TAB 3: MENU & PRICING CONFIGURATION */}
        {activeTab === "menu" && (
          <MenuConfigPanel menu={menu} onSaveMenu={handleSaveMenu} />
        )}
      </main>

      {/* Multi-Plate Create / Edit Modal */}
      <OrderFormModal
        isOpen={isOrderModalOpen}
        onClose={() => {
          setIsOrderModalOpen(false);
          setEditingOrder(null);
        }}
        onSave={handleSaveOrder}
        menu={menu}
        editingOrder={editingOrder}
      />

      {/* Sale Info Settings Modal */}
      {showSaleInfoModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form
            onSubmit={handleSaveSaleInfo}
            className="w-full max-w-md rounded-2xl bg-stone-900 border border-stone-700 p-5 space-y-4 text-white"
          >
            <h3 className="text-lg font-bold">Plate Sale Event Details</h3>
            <div>
              <label className="block text-xs text-stone-400 mb-1">
                Sale Title
              </label>
              <input
                type="text"
                value={saleInfo.title}
                onChange={(e) =>
                  setSaleInfo({ ...saleInfo, title: e.target.value })
                }
                className="w-full rounded-lg bg-stone-950 border border-stone-700 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-stone-400 mb-1">
                Date & Time
              </label>
              <input
                type="text"
                value={saleInfo.dateTime}
                onChange={(e) =>
                  setSaleInfo({ ...saleInfo, dateTime: e.target.value })
                }
                className="w-full rounded-lg bg-stone-950 border border-stone-700 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-stone-400 mb-1">
                Pickup Location
              </label>
              <input
                type="text"
                value={saleInfo.location}
                onChange={(e) =>
                  setSaleInfo({ ...saleInfo, location: e.target.value })
                }
                className="w-full rounded-lg bg-stone-950 border border-stone-700 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-stone-400 mb-1">
                Contact / Payment Info
              </label>
              <input
                type="text"
                value={saleInfo.paymentMethods}
                onChange={(e) =>
                  setSaleInfo({ ...saleInfo, paymentMethods: e.target.value })
                }
                className="w-full rounded-lg bg-stone-950 border border-stone-700 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowSaleInfoModal(false)}
                className="px-4 py-2 rounded-lg bg-stone-800 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-rose-600 text-xs font-bold"
              >
                Save Info
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
