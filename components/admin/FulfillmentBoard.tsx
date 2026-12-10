"use client";

import React, { useState, useMemo } from "react";
import {
  Clock,
  PackageCheck,
  CheckCircle2,
  DollarSign,
  Edit3,
  AlertTriangle,
  ArrowRight,
  ArrowLeft,
  Utensils,
  RefreshCw,
} from "lucide-react";
import {
  FulfillmentStatus,
  Order,
  PaymentMethod,
} from "../../lib/types";

interface FulfillmentBoardProps {
  orders: Order[];
  searchQuery: string;
  onUpdateFulfillment: (
    orderId: string,
    newStatus: FulfillmentStatus
  ) => Promise<void>;
  onQuickPayment: (
    order: Order,
    amountPaid: number,
    method: PaymentMethod
  ) => Promise<void>;
  onEditOrder: (order: Order) => void;
}

type ActiveBoardStage = "to_prepare" | "ready" | "picked_up";

const STAGES: {
  key: ActiveBoardStage;
  label: string;
  icon: React.ReactNode;
  accent: string;
}[] = [
  {
    key: "to_prepare",
    label: "To Prepare",
    icon: <Clock className="w-4 h-4" />,
    accent: "border-amber-500 bg-amber-950/50 text-amber-200",
  },
  {
    key: "ready",
    label: "Ready for Pickup",
    icon: <PackageCheck className="w-4 h-4" />,
    accent: "border-sky-500 bg-sky-950/50 text-sky-200",
  },
  {
    key: "picked_up",
    label: "Picked Up",
    icon: <CheckCircle2 className="w-4 h-4" />,
    accent: "border-emerald-500 bg-emerald-950/50 text-emerald-200",
  },
];

// Collapse any legacy "preparing" records into "to_prepare"
const normalizeStage = (status: FulfillmentStatus): ActiveBoardStage => {
  if (status === "ready") return "ready";
  if (status === "picked_up") return "picked_up";
  return "to_prepare";
};

export default function FulfillmentBoard({
  orders,
  searchQuery,
  onUpdateFulfillment,
  onQuickPayment,
  onEditOrder,
}: FulfillmentBoardProps) {
  const [activeStage, setActiveStage] = useState<ActiveBoardStage>("to_prepare");
  const [quickFilter, setQuickFilter] = useState<
    "all" | "paid_needs_prep" | "ready_owes_money"
  >("all");
  const [paymentModalOrder, setPaymentModalOrder] = useState<Order | null>(
    null
  );
  const [payInput, setPayInput] = useState("");
  const [payMethod, setPayMethod] = useState<PaymentMethod>("Cash");

  // Search filter applied across counts and visible list
  const searchedOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter(
      (o) =>
        o.customerName.toLowerCase().includes(q) ||
        String(o.orderNumber).includes(q) ||
        (o.phone || "").toLowerCase().includes(q) ||
        o.plates.some(
          (p) =>
            p.meat.toLowerCase().includes(q) ||
            p.sides.some((s) => s.toLowerCase().includes(q)) ||
            (p.label || "").toLowerCase().includes(q)
        )
    );
  }, [orders, searchQuery]);

  // Stage counts
  const stageCounts = useMemo(() => {
    const counts: Record<ActiveBoardStage, number> = {
      to_prepare: 0,
      ready: 0,
      picked_up: 0,
    };
    for (const o of searchedOrders) {
      const stage = normalizeStage(o.fulfillmentStatus);
      counts[stage] += 1;
    }
    return counts;
  }, [searchedOrders]);

  // Cross-status counts for quick operational callouts
  const paidNeedsPrepCount = useMemo(
    () =>
      searchedOrders.filter(
        (o) =>
          o.paymentStatus === "paid" &&
          normalizeStage(o.fulfillmentStatus) === "to_prepare"
      ).length,
    [searchedOrders]
  );

  const readyOwesCount = useMemo(
    () =>
      searchedOrders.filter((o) => {
        const stage = normalizeStage(o.fulfillmentStatus);
        return (
          o.paymentStatus !== "paid" &&
          (stage === "ready" || stage === "picked_up")
        );
      }).length,
    [searchedOrders]
  );

  // Filtered tickets to display
  const visibleOrders = useMemo(() => {
    let list = searchedOrders;

    if (quickFilter === "paid_needs_prep") {
      list = list.filter(
        (o) =>
          o.paymentStatus === "paid" &&
          normalizeStage(o.fulfillmentStatus) === "to_prepare"
      );
    } else if (quickFilter === "ready_owes_money") {
      list = list.filter((o) => {
        const stage = normalizeStage(o.fulfillmentStatus);
        return (
          o.paymentStatus !== "paid" &&
          (stage === "ready" || stage === "picked_up")
        );
      });
    } else {
      list = list.filter(
        (o) => normalizeStage(o.fulfillmentStatus) === activeStage
      );
    }

    // Oldest orders first so kitchen preps in arrival order
    return [...list].sort((a, b) => a.createdAt - b.createdAt);
  }, [searchedOrders, activeStage, quickFilter]);

  const getNextStage = (
    current: FulfillmentStatus
  ): ActiveBoardStage | null => {
    const stage = normalizeStage(current);
    if (stage === "to_prepare") return "ready";
    if (stage === "ready") return "picked_up";
    return null;
  };

  const getPrevStage = (
    current: FulfillmentStatus
  ): ActiveBoardStage | null => {
    const stage = normalizeStage(current);
    if (stage === "picked_up") return "ready";
    if (stage === "ready") return "to_prepare";
    return null;
  };

  const openPaymentPrompt = (order: Order) => {
    setPaymentModalOrder(order);
    setPayInput(String(order.totalAmount));
    setPayMethod(order.paymentMethod || "Cash");
  };

  const submitQuickPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentModalOrder) return;
    const amt = Math.max(0, parseFloat(payInput) || 0);
    await onQuickPayment(paymentModalOrder, amt, payMethod);
    setPaymentModalOrder(null);
  };

  return (
    <div className="space-y-4">
      {/* 3-Stage Selector Tabs with Live Counts */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {STAGES.map((stage) => {
          const isSelected =
            quickFilter === "all" && activeStage === stage.key;
          const count = stageCounts[stage.key];

          return (
            <button
              key={stage.key}
              type="button"
              onClick={() => {
                setQuickFilter("all");
                setActiveStage(stage.key);
              }}
              className={`flex items-center justify-between p-3.5 rounded-xl border-2 transition text-left ${
                isSelected
                  ? stage.accent
                  : "border-stone-800 bg-stone-900/80 text-stone-300 hover:border-stone-700"
              }`}
            >
              <div className="flex items-center gap-2 font-bold text-sm sm:text-base">
                {stage.icon}
                <span>{stage.label}</span>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded-full text-sm font-extrabold ${
                  isSelected
                    ? "bg-white/20 text-white"
                    : "bg-stone-800 text-stone-200"
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Cross-Status Operational Spotlights */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() =>
            setQuickFilter(
              quickFilter === "paid_needs_prep" ? "all" : "paid_needs_prep"
            )
          }
          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
            quickFilter === "paid_needs_prep"
              ? "bg-emerald-700 border-emerald-400 text-white"
              : "bg-emerald-950/50 border-emerald-800/70 text-emerald-300 hover:bg-emerald-900/50"
          }`}
        >
          <span>Paid — Still Needs Prep:</span>
          <span className="px-1.5 py-0.5 rounded bg-black/30">
            {paidNeedsPrepCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() =>
            setQuickFilter(
              quickFilter === "ready_owes_money" ? "all" : "ready_owes_money"
            )
          }
          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
            quickFilter === "ready_owes_money"
              ? "bg-amber-700 border-amber-400 text-white"
              : "bg-amber-950/50 border-amber-800/70 text-amber-300 hover:bg-amber-900/50"
          }`}
        >
          <span>Ready / Picked Up — Balance Due:</span>
          <span className="px-1.5 py-0.5 rounded bg-black/30">
            {readyOwesCount}
          </span>
        </button>

        {quickFilter !== "all" && (
          <button
            type="button"
            onClick={() => setQuickFilter("all")}
            className="text-xs text-stone-400 hover:text-white underline ml-1"
          >
            Back to Stage View
          </button>
        )}
      </div>

      {/* Tickets Grid (Large, Easy-to-Read Packaging Display) */}
      {visibleOrders.length === 0 ? (
        <div className="rounded-2xl border border-stone-800 bg-stone-900/50 p-10 text-center text-stone-400">
          No orders in this view right now.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {visibleOrders.map((order) => {
            const balanceDue = Math.max(0, order.totalAmount - order.amountPaid);
            const nextStage = getNextStage(order.fulfillmentStatus);
            const prevStage = getPrevStage(order.fulfillmentStatus);

            return (
              <div
                key={order.id}
                className="flex flex-col justify-between rounded-2xl border-2 border-stone-700 bg-stone-900 shadow-xl overflow-hidden"
              >
                {/* Ticket Top Banner */}
                <div>
                  <div className="p-4 bg-rose-950/70 border-b border-stone-700 flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="px-2.5 py-0.5 rounded-md bg-rose-600 text-white font-black text-base tracking-wide">
                          #{order.orderNumber}
                        </span>
                        <h3 className="text-xl font-extrabold text-white leading-tight">
                          {order.customerName}
                        </h3>
                      </div>
                      {order.phone && (
                        <p className="text-xs text-rose-200/80 mt-1">
                          {order.phone}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onEditOrder(order)}
                      className="p-2 rounded-lg bg-stone-800/90 hover:bg-stone-700 text-stone-200"
                      title="Edit Order"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Cross-Status Badges (Payment + Prep Clarity) */}
                  <div className="px-4 py-2.5 bg-stone-950/90 border-b border-stone-800 flex flex-wrap items-center justify-between gap-2">
                    {order.paymentStatus === "paid" ? (
                      <span className="px-2.5 py-1 rounded-md bg-emerald-900/90 border border-emerald-500 text-emerald-200 text-xs font-extrabold uppercase tracking-wide">
                        PAID IN FULL (${order.totalAmount.toFixed(2)})
                      </span>
                    ) : order.paymentStatus === "partial" ? (
                      <span className="px-2.5 py-1 rounded-md bg-amber-900/90 border border-amber-500 text-amber-200 text-xs font-extrabold uppercase tracking-wide">
                        PARTIAL — OWES ${balanceDue.toFixed(2)}
                      </span>
                    ) : (
                      <span className="px-2.5 py-1 rounded-md bg-red-950 border border-red-500 text-red-200 text-xs font-extrabold uppercase tracking-wide">
                        UNPAID — OWES ${order.totalAmount.toFixed(2)}
                      </span>
                    )}

                    <span className="text-xs font-bold uppercase px-2 py-0.5 rounded bg-stone-800 text-stone-300">
                      {order.plates.length}{" "}
                      {order.plates.length === 1 ? "Plate" : "Plates"}
                    </span>
                  </div>

                  {/* Order-Level Note */}
                  {order.orderNotes && (
                    <div className="mx-4 mt-3 p-2.5 rounded-lg bg-amber-950/60 border border-amber-700/70 text-amber-200 text-sm font-semibold flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                      <span>{order.orderNotes}</span>
                    </div>
                  )}

                  {/* Individual Plate Packaging Breakdown */}
                  <div className="p-4 space-y-3">
                    {order.plates.map((plate, idx) => (
                      <div
                        key={plate.id}
                        className="rounded-xl bg-stone-950 border border-stone-700 p-3.5 space-y-2"
                      >
                        <div className="flex items-center justify-between border-b border-stone-800 pb-1.5">
                          <span className="text-sm font-black uppercase tracking-wide text-rose-300 flex items-center gap-1.5">
                            <Utensils className="w-3.5 h-3.5" />
                            {plate.label || `Plate ${idx + 1}`}
                          </span>
                          <span className="text-xs font-semibold text-stone-400">
                            {plate.tierName}
                          </span>
                        </div>

                        {/* Meat & Sides in Large Readable Text */}
                        <div className="space-y-1">
                          <div className="text-base font-extrabold text-white">
                            Meat:{" "}
                            <span className="text-rose-200">
                              {plate.meat || "NOT SELECTED"}
                            </span>
                          </div>
                          <div className="text-base font-bold text-stone-100">
                            Sides:{" "}
                            <span className="text-emerald-300">
                              {plate.sides.length > 0
                                ? plate.sides.join(", ")
                                : "NONE SELECTED"}
                            </span>
                          </div>
                          <div className="text-xs text-stone-300 pt-0.5">
                            {plate.bread} • {plate.dessert} • {plate.drink}
                          </div>
                        </div>

                        {/* Highlighted Extras */}
                        {plate.extras && plate.extras.length > 0 && (
                          <div className="pt-1.5 flex flex-wrap gap-1.5">
                            {plate.extras.map((ext) => (
                              <span
                                key={ext.id}
                                className="px-2.5 py-1 rounded-md bg-amber-500/20 border border-amber-400 text-amber-200 text-xs font-extrabold"
                              >
                                + {ext.quantity}x Extra {ext.name}
                              </span>
                            ))}
                          </div>
                        )}

                        {/* Highlighted Substitutions */}
                        {plate.substitutions &&
                          plate.substitutions.length > 0 && (
                            <div className="pt-1 space-y-1">
                              {plate.substitutions.map((sub) => (
                                <div
                                  key={sub.id}
                                  className="px-2.5 py-1 rounded-md bg-sky-950 border border-sky-500/70 text-sky-200 text-xs font-bold flex items-center gap-1.5"
                                >
                                  <RefreshCw className="w-3 h-3 shrink-0" />
                                  <span>
                                    SUB: {sub.fromItem} → {sub.toItem}
                                    {sub.upcharge > 0
                                      ? ` (+$${sub.upcharge})`
                                      : " (Free)"}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}

                        {/* Special Plate Instructions */}
                        {plate.specialInstructions && (
                          <div className="mt-1.5 px-2.5 py-1.5 rounded-md bg-rose-950/90 border border-rose-500 text-rose-100 text-xs font-bold">
                            NOTE: {plate.specialInstructions}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Ticket Footer Action Bar */}
                <div className="p-3 bg-stone-950 border-t border-stone-800 flex items-center justify-between gap-2">
                  {/* Payment Quick Action */}
                  <button
                    type="button"
                    onClick={() => openPaymentPrompt(order)}
                    className={`inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-bold border transition ${
                      order.paymentStatus === "paid"
                        ? "bg-stone-800 border-stone-700 text-emerald-300 hover:bg-stone-700"
                        : "bg-emerald-700 border-emerald-500 text-white hover:bg-emerald-600"
                    }`}
                  >
                    <DollarSign className="w-3.5 h-3.5" />
                    {order.paymentStatus === "paid"
                      ? "Edit Pay"
                      : "Record Pay"}
                  </button>

                  {/* Stage Movement Buttons */}
                  <div className="flex items-center gap-1.5">
                    {prevStage && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateFulfillment(order.id, prevStage)
                        }
                        title="Move back one stage"
                        className="p-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300"
                      >
                        <ArrowLeft className="w-4 h-4" />
                      </button>
                    )}

                    {nextStage && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateFulfillment(order.id, nextStage)
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold shadow"
                      >
                        <span>
                          {nextStage === "ready"
                            ? "Mark Ready"
                            : "Mark Picked Up"}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Quick Payment Update Modal */}
      {paymentModalOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form
            onSubmit={submitQuickPayment}
            className="w-full max-w-sm rounded-2xl bg-stone-900 border border-stone-700 p-5 space-y-4 text-white shadow-2xl"
          >
            <h3 className="text-lg font-bold">
              Payment — #{paymentModalOrder.orderNumber}{" "}
              {paymentModalOrder.customerName}
            </h3>
            <p className="text-xs text-stone-400">
              Order Total: ${paymentModalOrder.totalAmount.toFixed(2)} •
              Updating payment will NOT remove this order from prep.
            </p>

            <div>
              <label className="block text-xs text-stone-400 mb-1">
                Total Amount Paid ($)
              </label>
              <input
                type="number"
                min="0"
                step="0.5"
                value={payInput}
                onChange={(e) => setPayInput(e.target.value)}
                className="w-full rounded-lg bg-stone-950 border border-stone-700 px-3 py-2 text-lg font-bold text-white"
              />
            </div>

            <div>
              <label className="block text-xs text-stone-400 mb-1">
                Method
              </label>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                className="w-full rounded-lg bg-stone-950 border border-stone-700 px-3 py-2 text-sm text-white"
              >
                <option value="Cash">Cash</option>
                <option value="Cash App">Cash App</option>
                <option value="Zelle">Zelle</option>
              </select>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPayInput("0")}
                className="flex-1 py-1.5 rounded bg-stone-800 text-xs font-semibold"
              >
                $0 Unpaid
              </button>
              <button
                type="button"
                onClick={() =>
                  setPayInput(String(paymentModalOrder.totalAmount))
                }
                className="flex-1 py-1.5 rounded bg-emerald-800 text-xs font-semibold"
              >
                Full (${paymentModalOrder.totalAmount})
              </button>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPaymentModalOrder(null)}
                className="px-4 py-2 rounded-lg bg-stone-800 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold"
              >
                Save Payment
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
