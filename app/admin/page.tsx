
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
  ClipboardList,
  Trash2,
  Edit3,
  Search,
  Download,
  ArrowLeft,
  AlertCircle,
  Settings,
  CalendarDays,
  LayoutDashboard,
  MapPin,
  CreditCard,
  Info,
} from "lucide-react";

import { auth, db } from "../../lib/firebase";

import {
  createSaleEvent,
  getSaleEvents,
  updateSaleEventStatus,
} from "../../lib/eventService";

import EventManagementPanel from "../../components/admin/EventManagementPanel";

import {
  FulfillmentStatus,
  MenuData,
  Order,
  PaymentMethod,
  SaleInfo,
  SaleEvent,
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

type DashboardTab = "dashboard" | "fulfillment" | "orders" | "events";

const MENU_CATEGORIES = [
  { key: "meats", label: "Meats" },
  { key: "sides", label: "Sides" },
  { key: "breads", label: "Bread" },
  { key: "desserts", label: "Desserts" },
  { key: "drinks", label: "Drinks" },
] as const;

function formatMoney(amount: number) {
  return `$${Number(amount || 0).toFixed(2)}`;
}

export default function AdminPlateSaleDashboard() {
  const [user, setUser] = useState<User | null>(null);

  const [orders, setOrders] = useState<Order[]>([]);
  const [menu, setMenu] = useState<MenuData>(INITIAL_MENU);
  const [saleInfo, setSaleInfo] = useState<SaleInfo>(INITIAL_SALE_INFO);

  const [events, setEvents] = useState<SaleEvent[]>([]);
  const [activeEvent, setActiveEvent] = useState<SaleEvent | null>(null);

  // A separately selected event for viewing historical orders.
  const [viewingEvent, setViewingEvent] = useState<SaleEvent | null>(null);

  // The event whose orders are currently being displayed.
  const orderEvent = viewingEvent || activeEvent;

  const [loading, setLoading] = useState(true);
  const [eventsLoading, setEventsLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<DashboardTab>("dashboard");

  const [searchQuery, setSearchQuery] = useState("");

  const [orderListFilter, setOrderListFilter] = useState<
    "all" | "unpaid" | "partial" | "paid" | "active_prep"
  >("all");

  const [sortBy, setSortBy] = useState<
    "oldest" | "newest" | "alpha" | "highest" | "balance"
  >("oldest");

  const [isOrderModalOpen, setIsOrderModalOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [showSaleInfoModal, setShowSaleInfoModal] = useState(false);

  // AUTHENTICATION
  useEffect(() => {
    signInAnonymously(auth).catch((err) =>
      console.error("Auth error:", err)
    );

    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
    });

    return () => unsub();
  }, []);

  // LOAD V3 EVENTS
  useEffect(() => {
    if (!user) return;

    let cancelled = false;

    async function loadEvents() {
      try {
        const loadedEvents = await getSaleEvents();

        if (cancelled) return;

        setEvents(loadedEvents);

        const active =
          loadedEvents.find((event) => event.status === "active") || null;

        setActiveEvent(active);
      } catch (error) {
        console.error("Failed to load sale events:", error);
      } finally {
        if (!cancelled) {
          setEventsLoading(false);
        }
      }
    }

    loadEvents();

    return () => {
      cancelled = true;
    };
  }, [user]);

  // LOAD THE SELECTED EVENT'S ORDERS AND SETTINGS
  // This can be the active event or a historical event being viewed.
  useEffect(() => {
    if (!user || !orderEvent) {
      setOrders([]);
      setMenu(INITIAL_MENU);
      setSaleInfo(INITIAL_SALE_INFO);
      setLoading(false);
      return;
    }

    const eventToLoad = orderEvent;
    const eventId = eventToLoad.id;
    const isHistoricalView = viewingEvent?.id === eventId;

    setLoading(true);

    const eventOrdersRef = collection(
      db,
      "events",
      eventId,
      "orders"
    );

    const unsubOrders = onSnapshot(
      eventOrdersRef,
      (snapshot) => {
        const rawDocs = snapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...docSnap.data(),
        }));

        rawDocs.sort(
          (a: any, b: any) =>
            (a.createdAt || 0) - (b.createdAt || 0)
        );

        const normalized = rawDocs.map((raw: any, index) =>
          normalizeOrder(raw, 101 + index)
        );

        setOrders(normalized);
        setLoading(false);
      },
      (error) => {
        console.error("Failed to load event orders:", error);
        setLoading(false);
      }
    );

    const eventDocRef = doc(db, "events", eventId);

    const unsubEvent = onSnapshot(
      eventDocRef,
      (snapshot) => {
        if (!snapshot.exists()) return;

        const updatedEvent = {
          ...snapshot.data(),
          id: snapshot.id,
        } as SaleEvent;

        // Update the selected event without replacing the active event
        // with a historical event.
        if (isHistoricalView) {
          setViewingEvent(updatedEvent);
        } else {
          setActiveEvent(updatedEvent);
        }

        const data = updatedEvent.menu;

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
            defaultUpchargePrice:
              data.pricing?.defaultUpchargePrice ?? 1,
          },
        });

        setSaleInfo({
          ...INITIAL_SALE_INFO,
          ...updatedEvent.saleInfo,
        });
      },
      (error) => {
        console.error("Failed to load event settings:", error);
      }
    );

    return () => {
      unsubOrders();
      unsubEvent();
    };
  }, [user, activeEvent?.id, viewingEvent?.id]);

  // EVENT MANAGEMENT
  const refreshEvents = async () => {
    const updatedEvents = await getSaleEvents();

    setEvents(updatedEvents);

    const active =
      updatedEvents.find((event) => event.status === "active") || null;

    setActiveEvent(active);
  };

  const handleCreateEvent = async (
    name: string,
    eventMenu: MenuData,
    eventSaleInfo: SaleInfo
  ) => {
    await createSaleEvent(name, eventMenu, eventSaleInfo, "draft");
    await refreshEvents();
  };

  const handleActivateEvent = async (eventId: string) => {
    await updateSaleEventStatus(eventId, "active");
    await refreshEvents();

    setViewingEvent(null);
    setActiveTab("dashboard");
  };

  const handleCloseEvent = async (eventId: string) => {
    await updateSaleEventStatus(eventId, "closed");
    await refreshEvents();
  };

  const handleArchiveEvent = async (eventId: string) => {
    await updateSaleEventStatus(eventId, "archived");
    await refreshEvents();
  };

  const handleDuplicateEvent = async (event: SaleEvent) => {
    await createSaleEvent(
      `${event.name} (Copy)`,
      event.menu,
      event.saleInfo,
      "draft"
    );

    await refreshEvents();
  };

  // OPEN AN EVENT'S ORDERS
  const handleViewOrders = (event: SaleEvent) => {
    setViewingEvent(event);
    setActiveTab("orders");
    setSearchQuery("");
    setOrderListFilter("all");
    setSortBy("oldest");
    setIsOrderModalOpen(false);
    setEditingOrder(null);
  };

  // RETURN TO THE ACTIVE SALE CONTEXT
  const returnToActiveSale = (tab: DashboardTab) => {
    setViewingEvent(null);
    setActiveTab(tab);
    setSearchQuery("");
    setOrderListFilter("all");
  };

  // EVENT ORDER NUMBERING
  const getNextOrderNumber = () => {
    if (orders.length === 0) {
      return activeEvent?.nextOrderNumber || 101;
    }

    const maxNum = Math.max(
      ...orders.map((order) => order.orderNumber || 100)
    );

    return maxNum + 1;
  };

  // SAVE ORDER TO ACTIVE EVENT
  const handleSaveOrder = async (
    orderData: Omit<Order, "id" | "orderNumber" | "createdAt">,
    existingId?: string
  ) => {
    if (!activeEvent || viewingEvent) {
      throw new Error("Orders can only be changed in the active sale.");
    }

    try {
      const id = existingId || `order-${Date.now()}`;

      const existing = existingId
        ? orders.find((order) => order.id === existingId)
        : undefined;

      const firstPlate = orderData.plates[0];

      const orderNumber =
        existing?.orderNumber || getNextOrderNumber();

      const rawPayload: Record<string, any> = {
        ...orderData,
        id,
        orderNumber,
        createdAt: existing?.createdAt || Date.now(),
        updatedAt: Date.now(),

        eventId: activeEvent.id,
        eventName: activeEvent.name,

        paymentMethod:
          orderData.amountPaid > 0
            ? orderData.paymentMethod || "Cash"
            : null,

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

      const cleanPayload = Object.fromEntries(
        Object.entries(rawPayload).filter(
          ([, value]) => value !== undefined
        )
      );

      await setDoc(
        doc(db, "events", activeEvent.id, "orders", id),
        cleanPayload
      );

      if (!existingId) {
        await updateDoc(doc(db, "events", activeEvent.id), {
          nextOrderNumber: orderNumber + 1,
          updatedAt: Date.now(),
        });
      }

      setEditingOrder(null);
    } catch (err: any) {
      console.error("Failed to save order:", err);

      alert(
        `Could not save order: ${err?.message || "Unknown error"}`
      );

      throw err;
    }
  };

  // UPDATE FULFILLMENT
  const handleUpdateFulfillment = async (
    orderId: string,
    newStatus: FulfillmentStatus
  ) => {
    if (!activeEvent || viewingEvent) return;

    await updateDoc(
      doc(db, "events", activeEvent.id, "orders", orderId),
      {
        fulfillmentStatus: newStatus,
        pickedUp: newStatus === "picked_up",
        updatedAt: Date.now(),
      }
    );
  };

  // UPDATE PAYMENT
  const handleQuickPayment = async (
    order: Order,
    amountPaid: number,
    method: PaymentMethod
  ) => {
    if (!activeEvent || viewingEvent) return;

    const paymentStatus = derivePaymentStatus(
      order.totalAmount,
      amountPaid
    );

    await updateDoc(
      doc(db, "events", activeEvent.id, "orders", order.id),
      {
        amountPaid,
        paymentStatus,
        paymentMethod: amountPaid > 0 ? method : null,
        paid: paymentStatus === "paid",
        updatedAt: Date.now(),
      }
    );
  };

  // DELETE ORDER
  const handleDeleteOrder = async (order: Order) => {
    if (!activeEvent || viewingEvent) return;

    const confirmed = window.confirm(
      `Delete Order #${order.orderNumber} for ${order.customerName}?`
    );

    if (!confirmed) return;

    await deleteDoc(
      doc(db, "events", activeEvent.id, "orders", order.id)
    );
  };

  // SAVE EVENT MENU
  const handleSaveMenu = async (updatedMenu: MenuData) => {
    if (!activeEvent || viewingEvent) return;

    await updateDoc(doc(db, "events", activeEvent.id), {
      menu: updatedMenu,
      updatedAt: Date.now(),
    });

    setMenu(updatedMenu);
  };

  // SAVE EVENT SALE INFORMATION
  const handleSaveSaleInfo = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!activeEvent || viewingEvent) return;

    try {
      await updateDoc(doc(db, "events", activeEvent.id), {
        saleInfo,
        name: saleInfo.title,
        updatedAt: Date.now(),
      });

      setShowSaleInfoModal(false);
    } catch (error) {
      console.error("Failed to save sale information:", error);
      alert("Unable to save sale information. Please try again.");
    }
  };

  // CSV EXPORT
  const handleExportCSV = () => {
    if (!activeEvent || viewingEvent) return;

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

    const rows = orders.map((order) => {
      const plateSummary = order.plates
        .map((plate, index) => {
          const extrasStr =
            plate.extras.length > 0
              ? ` | Extras: ${plate.extras
                  .map((extra) => `${extra.quantity}x ${extra.name}`)
                  .join(", ")}`
              : "";

          const subsStr =
            plate.substitutions.length > 0
              ? ` | Subs: ${plate.substitutions
                  .map((sub) => `${sub.fromItem}->${sub.toItem}`)
                  .join(", ")}`
              : "";

          return `[${plate.label || `Plate ${index + 1}`} - ${
            plate.tierName
          } - ${plate.meat} (${plate.sides.join("/")})${extrasStr}${subsStr}]`;
        })
        .join(" ; ");

      const balance = Math.max(
        0,
        order.totalAmount - order.amountPaid
      );

      return [
        order.orderNumber,
        `"${order.customerName.replace(/"/g, '""')}"`,
        `"${(order.phone || "").replace(/"/g, '""')}"`,
        order.plates.length,
        `"${plateSummary.replace(/"/g, '""')}"`,
        order.fulfillmentStatus,
        order.paymentStatus,
        order.paymentMethod || "",
        order.totalAmount.toFixed(2),
        order.amountPaid.toFixed(2),
        balance.toFixed(2),
        `"${(order.orderNotes || "").replace(/"/g, '""')}"`,
      ].join(",");
    });

    const csvContent = [
      headers.join(","),
      ...rows,
    ].join("\n");

    const blob = new Blob([csvContent], {
      type: "text/csv;charset=utf-8;",
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = `lov-plate-sale-${
      activeEvent?.id || "orders"
    }-${new Date().toISOString().slice(0, 10)}.csv`;

    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // JSON BACKUP
  const handleExportBackup = () => {
    if (!activeEvent || viewingEvent) return;

    const backup = {
      format: "family-plate-sale-backup",
      version: 2,
      exportedAt: new Date().toISOString(),
      event: activeEvent,
      orders,
      menu,
      saleInfo,
    };

    const blob = new Blob(
      [JSON.stringify(backup, null, 2)],
      { type: "application/json" }
    );

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = `lov-plate-sale-${
      activeEvent?.id || "backup"
    }-backup-${new Date().toISOString().slice(0, 10)}.json`;

    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    window.setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);
  };

  // FILTERED ORDERS
  const filteredOrderList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    let list = orders.filter((order) => {
      if (!q) return true;

      return (
        order.customerName.toLowerCase().includes(q) ||
        String(order.orderNumber).includes(q) ||
        (order.phone || "").toLowerCase().includes(q)
      );
    });

    if (orderListFilter === "unpaid") {
      list = list.filter(
        (order) => order.paymentStatus === "unpaid"
      );
    } else if (orderListFilter === "partial") {
      list = list.filter(
        (order) => order.paymentStatus === "partial"
      );
    } else if (orderListFilter === "paid") {
      list = list.filter(
        (order) => order.paymentStatus === "paid"
      );
    } else if (orderListFilter === "active_prep") {
      list = list.filter(
        (order) =>
          order.fulfillmentStatus === "to_prepare" ||
          order.fulfillmentStatus === "preparing"
      );
    }

    return [...list].sort((a, b) => {
      if (sortBy === "newest") {
        return b.createdAt - a.createdAt;
      }

      if (sortBy === "alpha") {
        return a.customerName.localeCompare(b.customerName);
      }

      if (sortBy === "highest") {
        return b.totalAmount - a.totalAmount;
      }

      if (sortBy === "balance") {
        return (
          b.totalAmount -
          b.amountPaid -
          (a.totalAmount - a.amountPaid)
        );
      }

      return a.createdAt - b.createdAt;
    });
  }, [orders, searchQuery, orderListFilter, sortBy]);

  // INITIAL LOADING
  if (!user || eventsLoading) {
    return (
      <div className="min-h-screen bg-stone-950 text-stone-200 flex items-center justify-center">
        <div className="text-center space-y-2">
          <Utensils className="w-8 h-8 text-rose-500 animate-bounce mx-auto" />
          <p className="text-sm font-semibold">
            Loading LOV Plate Sale...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-stone-950 text-stone-100 pb-16">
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
                  LOV Plate Sale
                </h1>

                <span className="px-2 py-0.5 rounded bg-rose-600 text-[11px] font-extrabold uppercase">
                  V3
                </span>
              </div>

              <p className="text-xs text-rose-200/80">
                {viewingEvent
                  ? `Historical Orders: ${viewingEvent.name}`
                  : activeEvent
                  ? activeEvent.name
                  : "Sale Management"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {activeEvent && !viewingEvent && (
              <>
                <button
                  type="button"
                  onClick={() => setShowSaleInfoModal(true)}
                  className="p-2.5 rounded-xl bg-stone-900/80 hover:bg-stone-800 border border-stone-700 text-stone-200"
                  title="Edit Sale Info"
                >
                  <Settings className="w-4 h-4" />
                </button>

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
              </>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 pt-5 space-y-6">
        {/* MAIN NAVIGATION */}
        <section className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-stone-900/90 p-3 rounded-2xl border border-stone-800">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => returnToActiveSale("dashboard")}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-extrabold ${
                activeTab === "dashboard"
                  ? "bg-rose-700 text-white shadow"
                  : "bg-stone-950 text-stone-300 hover:bg-stone-800"
              }`}
            >
              <LayoutDashboard className="w-4 h-4" />
              Dashboard
            </button>

            <button
              type="button"
              onClick={() => returnToActiveSale("events")}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-extrabold ${
                activeTab === "events"
                  ? "bg-rose-700 text-white shadow"
                  : "bg-stone-950 text-stone-300 hover:bg-stone-800"
              }`}
            >
              <CalendarDays className="w-4 h-4" />
              Sale Events ({events.length})
            </button>

            {activeEvent && (
              <button
                type="button"
                onClick={() => returnToActiveSale("fulfillment")}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-extrabold ${
                  activeTab === "fulfillment"
                    ? "bg-rose-700 text-white shadow"
                    : "bg-stone-950 text-stone-300 hover:bg-stone-800"
                }`}
              >
                <Clock className="w-4 h-4" />
                Kitchen & Fulfillment
              </button>
            )}

            {orderEvent && (
              <button
                type="button"
                onClick={() => setActiveTab("orders")}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-extrabold ${
                  activeTab === "orders"
                    ? "bg-rose-700 text-white shadow"
                    : "bg-stone-950 text-stone-300 hover:bg-stone-800"
                }`}
              >
                <ClipboardList className="w-4 h-4" />
                {viewingEvent ? "Historical Orders" : "All Orders & Payments"}
              </button>
            )}
          </div>

          {orderEvent &&
            (activeTab === "fulfillment" || activeTab === "orders") && (
              <div className="relative w-full md:w-72">
                <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />

                <input
                  type="text"
                  placeholder="Search customer or order number..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-stone-950 border border-stone-700 text-sm text-white focus:border-rose-500 focus:outline-none"
                />
              </div>
            )}
        </section>

        {/* SALE EVENTS */}
        {activeTab === "events" && (
          <EventManagementPanel
            events={events}
            initialMenu={activeEvent?.menu || INITIAL_MENU}
            initialSaleInfo={activeEvent?.saleInfo || INITIAL_SALE_INFO}
            onCreateEvent={handleCreateEvent}
            onActivateEvent={handleActivateEvent}
            onCloseEvent={handleCloseEvent}
            onArchiveEvent={handleArchiveEvent}
            onDuplicateEvent={handleDuplicateEvent}
            onViewOrders={handleViewOrders}
          />
        )}

        {/* NO ACTIVE OR SELECTED EVENT */}
        {!orderEvent && activeTab !== "events" && (
          <div className="rounded-2xl border border-amber-800/60 bg-stone-900 p-8 text-center space-y-3">
            <AlertCircle className="w-10 h-10 text-amber-400 mx-auto" />

            <h2 className="text-xl font-bold text-white">
              No Current Sale
            </h2>

            <p className="text-sm text-stone-300 max-w-xl mx-auto">
              There is no active sale right now. Create a sale or activate
              an existing event to display its plate prices, menu, and
              pickup information here.
            </p>

            <p className="text-sm text-stone-400">
              You can also view historical orders from Sale Events.
            </p>

            <button
              type="button"
              onClick={() => returnToActiveSale("events")}
              className="inline-flex items-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-500 px-5 py-2.5 text-sm font-bold text-white"
            >
              <CalendarDays className="w-4 h-4" />
              Manage Sale Events
            </button>
          </div>
        )}

        {/* CUSTOMER-FACING DASHBOARD */}
        {activeEvent && !viewingEvent && activeTab === "dashboard" && (
          <div className="space-y-6">
            {/* BUSINESS IDENTITY AND SALE INFORMATION */}
            <section className="rounded-3xl border border-rose-900/60 bg-gradient-to-br from-rose-950 via-stone-900 to-stone-950 p-6 sm:p-8">
              <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-6">
                <div className="space-y-3">
                  <div className="inline-flex items-center gap-2 rounded-full bg-emerald-900/50 border border-emerald-700/60 px-3 py-1 text-xs font-bold text-emerald-200">
                    <CheckCircle2 className="w-4 h-4" />
                    Current Sale
                  </div>

                  <div>
                    <h2 className="text-3xl sm:text-4xl font-black text-white">
                      LOV Plate Sale
                    </h2>
                    <p className="text-rose-200 text-base mt-2">
                      {activeEvent.name}
                    </p>
                  </div>

                  {saleInfo.dateTime && (
                    <p className="text-sm text-stone-300">
                      {saleInfo.dateTime}
                    </p>
                  )}

                  {saleInfo.note && (
                    <p className="text-sm text-stone-200 max-w-2xl pt-2">
                      {saleInfo.note}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 lg:min-w-[340px]">
                  <div className="rounded-2xl bg-black/30 border border-white/10 p-4">
                    <div className="flex items-center gap-2 text-rose-200 text-xs font-bold uppercase tracking-wide">
                      <MapPin className="w-4 h-4" />
                      Pickup
                    </div>
                    <p className="text-white font-bold mt-2">
                      {saleInfo.location || "Local Pickup Only"}
                    </p>
                  </div>

                  <div className="rounded-2xl bg-black/30 border border-white/10 p-4">
                    <div className="flex items-center gap-2 text-rose-200 text-xs font-bold uppercase tracking-wide">
                      <CreditCard className="w-4 h-4" />
                      Accepted Payments
                    </div>
                    <p className="text-white font-bold mt-2">
                      {saleInfo.paymentMethods || "Cash • Cash App • Zelle"}
                    </p>
                  </div>

                  {saleInfo.contact && (
                    <div className="sm:col-span-2 rounded-2xl bg-black/30 border border-white/10 p-4">
                      <p className="text-xs font-bold uppercase tracking-wide text-rose-200">
                        Contact
                      </p>
                      <p className="text-white font-semibold mt-1">
                        {saleInfo.contact}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* PLATE OPTIONS AND PRICING */}
            <section className="space-y-4">
              <div>
                <h2 className="text-2xl font-black text-white">
                  Plate Options & Pricing
                </h2>
                <p className="text-sm text-stone-400 mt-1">
                  Choose the plate that works for you.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {(menu.plateOptions || []).map((tier) => (
                  <div
                    key={tier.id}
                    className="rounded-2xl border border-rose-900/50 bg-stone-900 p-5 space-y-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-xl font-black text-white">
                          {tier.name}
                        </h3>
                        <p className="text-sm text-stone-400 mt-1">
                          {tier.description}
                        </p>
                      </div>

                      <span className="text-2xl font-black text-emerald-400 whitespace-nowrap">
                        {formatMoney(tier.price)}
                      </span>
                    </div>

                    <div className="border-t border-stone-800 pt-3 space-y-2 text-sm">
                      <p className="text-stone-300">
                        <span className="font-bold text-white">
                          Sides:
                        </span>{" "}
                        Up to {tier.maxSides}
                        {tier.veggieMaxSides !== undefined
                          ? ` (vegetarian option: up to ${tier.veggieMaxSides})`
                          : ""}
                      </p>

                      {tier.includesExtras ? (
                        <div className="space-y-1">
                          <p className="font-bold text-emerald-300">
                            Also included:
                          </p>
                          <p className="text-stone-300">
                            Bread, dessert, and drink
                          </p>
                        </div>
                      ) : (
                        <p className="text-stone-400">
                          Bread, dessert, and drink are not included.
                        </p>
                      )}
                    </div>
                  </div>
                ))}

                {(!menu.plateOptions || menu.plateOptions.length === 0) && (
                  <div className="rounded-2xl border border-stone-800 bg-stone-900 p-5 text-stone-400">
                    No plate options have been added to this sale yet.
                  </div>
                )}
              </div>

              {/* ADD-ON PRICING */}
              <div className="rounded-2xl border border-stone-800 bg-stone-900 p-5">
                <h3 className="font-bold text-white mb-3">
                  Add-On Pricing
                </h3>

                <div className="flex flex-wrap gap-6 text-sm">
                  <p className="text-stone-300">
                    Extra Meat:{" "}
                    <span className="font-bold text-emerald-400">
                      {formatMoney(menu.pricing?.extraMeatPrice ?? 1)}
                    </span>
                  </p>

                  <p className="text-stone-300">
                    Extra Side:{" "}
                    <span className="font-bold text-emerald-400">
                      {formatMoney(menu.pricing?.extraSidePrice ?? 1)}
                    </span>
                  </p>
                </div>
              </div>
            </section>

            {/* FULL MENU */}
            <section className="space-y-4">
              <div>
                <h2 className="text-2xl font-black text-white">
                  Current Menu
                </h2>
                <p className="text-sm text-stone-400 mt-1">
                  Items listed as unavailable are currently sold out.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {MENU_CATEGORIES.map(({ key, label }) => {
                  const items = menu[key] || [];

                  return (
                    <div
                      key={key}
                      className="rounded-2xl border border-stone-800 bg-stone-900 p-5"
                    >
                      <h3 className="text-lg font-black text-rose-200 mb-3">
                        {label}
                      </h3>

                      {items.length === 0 ? (
                        <p className="text-sm text-stone-500">
                          No items listed.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {items.map((item) => {
                            const soldOut = (menu.soldOut || []).includes(item);

                            return (
                              <div
                                key={item}
                                className="flex items-center justify-between gap-2"
                              >
                                <span
                                  className={`text-sm ${
                                    soldOut
                                      ? "text-stone-500 line-through"
                                      : "text-stone-200"
                                  }`}
                                >
                                  {item}
                                </span>

                                {soldOut ? (
                                  <span className="text-[10px] font-bold uppercase rounded-full bg-red-950 border border-red-900 px-2 py-1 text-red-300">
                                    Sold Out
                                  </span>
                                ) : (
                                  <span className="text-[10px] font-bold uppercase rounded-full bg-emerald-950 border border-emerald-900 px-2 py-1 text-emerald-300">
                                    Available
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* CUSTOMER INFORMATION */}
            <section className="rounded-2xl border border-stone-800 bg-stone-900 p-5 flex gap-3">
              <Info className="w-5 h-5 text-rose-300 shrink-0 mt-0.5" />
              <div>
                <h3 className="font-bold text-white">
                  Ordering Information
                </h3>
                <p className="text-sm text-stone-300 mt-1">
                  {saleInfo.location || "Local pickup only"}. Payments accepted:{" "}
                  {saleInfo.paymentMethods || "Cash • Cash App • Zelle"}.
                </p>
                {saleInfo.contact && (
                  <p className="text-sm text-stone-400 mt-2">
                    {saleInfo.contact}
                  </p>
                )}
              </div>
            </section>

            {/* MENU EDITOR */}
            <details className="rounded-2xl border border-stone-800 bg-stone-900/70">
              <summary className="cursor-pointer px-5 py-4 font-bold text-rose-200">
                Manage Current Sale Menu & Pricing
              </summary>
              <div className="px-4 pb-5">
                <MenuConfigPanel
                  menu={menu}
                  onSaveMenu={handleSaveMenu}
                />
              </div>
            </details>
          </div>
        )}

        {/* FULFILLMENT - ACTIVE EVENT ONLY */}
        {activeEvent && !viewingEvent && activeTab === "fulfillment" && (
          loading ? (
            <div className="rounded-xl border border-stone-800 bg-stone-900 p-8 text-center text-stone-300">
              Loading current sale...
            </div>
          ) : (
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
          )
        )}

        {/* ALL ORDERS AND PAYMENTS - ACTIVE OR HISTORICAL EVENT */}
        {orderEvent && activeTab === "orders" && (
          loading ? (
            <div className="rounded-xl border border-stone-800 bg-stone-900 p-8 text-center text-stone-300">
              Loading {viewingEvent ? "historical" : "current"} sale orders...
            </div>
          ) : (
            <section className="space-y-4">
              {viewingEvent && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-800/60 bg-amber-950/30 p-4">
                  <div>
                    <p className="font-bold text-amber-200">
                      Historical Event: {viewingEvent.name}
                    </p>
                    <p className="mt-1 text-xs text-amber-100/70">
                      Read-only view. Historical orders cannot be edited,
                      deleted, or marked paid from this screen.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => returnToActiveSale("events")}
                    className="rounded-lg border border-amber-700 px-3 py-2 text-xs font-bold text-amber-200 hover:bg-amber-900/40"
                  >
                    Back to Events
                  </button>
                </div>
              )}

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
                  ).map((filter) => (
                    <button
                      key={filter.key}
                      type="button"
                      onClick={() => setOrderListFilter(filter.key)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                        orderListFilter === filter.key
                          ? "bg-rose-700 border-rose-500 text-white"
                          : "bg-stone-900 border-stone-800 text-stone-300 hover:border-stone-700"
                      }`}
                    >
                      {filter.label}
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

                            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold uppercase bg-stone-800 text-stone-300">
                              {order.fulfillmentStatus.replace("_", " ")}
                            </span>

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
                                ? `Partial (${formatMoney(order.amountPaid)} / ${formatMoney(order.totalAmount)})`
                                : `Unpaid (${formatMoney(order.totalAmount)})`}
                            </span>
                          </div>

                          <div className="text-sm text-stone-300 space-y-1 pt-1">
                            {order.plates.map((plate, index) => (
                              <div key={plate.id}>
                                <span className="font-bold text-rose-300">
                                  {plate.label || `Plate ${index + 1}`}:
                                </span>{" "}
                                {plate.meat} • {plate.sides.join(", ")}

                                {plate.extras.length > 0 && (
                                  <span className="text-amber-300 font-semibold">
                                    {" "}(
                                    {plate.extras
                                      .map(
                                        (extra) =>
                                          `${extra.quantity}x ${extra.name}`
                                      )
                                      .join(", ")}
                                    )
                                  </span>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 border-t lg:border-t-0 pt-3 lg:pt-0 border-stone-800">
                          <div className="text-right mr-2">
                            <div className="text-lg font-black text-white">
                              {formatMoney(order.totalAmount)}
                            </div>

                            {balanceDue > 0 && (
                              <div className="text-xs font-bold text-red-400">
                                Due: {formatMoney(balanceDue)}
                              </div>
                            )}
                          </div>

                          {/* ACTIONS ARE ONLY AVAILABLE FOR THE ACTIVE SALE */}
                          {!viewingEvent && (
                            <>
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
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )
        )}
      </main>

      {/* ORDER MODAL - ACTIVE EVENT ONLY */}
      {activeEvent && !viewingEvent && (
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
      )}

      {/* SALE INFORMATION MODAL - ACTIVE EVENT ONLY */}
      {activeEvent && !viewingEvent && showSaleInfoModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveSaleInfo}
            className="w-full max-w-lg rounded-2xl bg-stone-900 border border-stone-700 p-5 space-y-4 text-white my-auto"
          >
            <div>
              <h3 className="text-xl font-bold">
                Public Homepage Information
              </h3>
              <p className="text-sm text-stone-400 mt-1">
                Changes saved here will automatically appear on the customer homepage.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-400 mb-1">
                Sale Title
              </label>
              <input
                type="text"
                value={saleInfo.title}
                onChange={(e) =>
                  setSaleInfo({ ...saleInfo, title: e.target.value })
                }
                placeholder="Example: Sunday Soul Food Plate Sale"
                className="w-full rounded-lg bg-stone-950 border border-stone-700 px-3 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-400 mb-1">
                Sale Date & Time
              </label>
              <input
                type="text"
                value={saleInfo.dateTime}
                onChange={(e) =>
                  setSaleInfo({ ...saleInfo, dateTime: e.target.value })
                }
                placeholder="Example: Sunday, January 10 • 12 PM – 4 PM"
                className="w-full rounded-lg bg-stone-950 border border-stone-700 px-3 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-400 mb-1">
                Pickup Location
              </label>
              <input
                type="text"
                value={saleInfo.location}
                onChange={(e) =>
                  setSaleInfo({ ...saleInfo, location: e.target.value })
                }
                placeholder="Enter pickup location"
                className="w-full rounded-lg bg-stone-950 border border-stone-700 px-3 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-400 mb-1">
                Contact Person / Contact Information
              </label>
              <input
                type="text"
                value={saleInfo.contact}
                onChange={(e) =>
                  setSaleInfo({ ...saleInfo, contact: e.target.value })
                }
                placeholder="Example: Contact Jane at 555-123-4567"
                className="w-full rounded-lg bg-stone-950 border border-stone-700 px-3 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-400 mb-1">
                Accepted Payment Methods
              </label>
              <input
                type="text"
                value={saleInfo.paymentMethods}
                onChange={(e) =>
                  setSaleInfo({
                    ...saleInfo,
                    paymentMethods: e.target.value,
                  })
                }
                placeholder="Cash • Cash App • Zelle"
                className="w-full rounded-lg bg-stone-950 border border-stone-700 px-3 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-400 mb-1">
                Customer Announcement / Additional Information
              </label>
              <textarea
                value={saleInfo.note}
                onChange={(e) =>
                  setSaleInfo({ ...saleInfo, note: e.target.value })
                }
                rows={4}
                placeholder="Example: Preorders are now open! Please place your orders early."
                className="w-full rounded-lg bg-stone-950 border border-stone-700 px-3 py-2.5 text-sm resize-y"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowSaleInfoModal(false)}
                className="px-4 py-2.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-sm font-semibold"
              >
                Cancel
              </button>

              <button
                type="submit"
                className="px-5 py-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-sm font-bold"
              >
                Save Homepage Information
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
