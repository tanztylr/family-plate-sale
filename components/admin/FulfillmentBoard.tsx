
"use client";

import React, { useMemo, useState } from "react";
import {
  Clock,
  PackageCheck,
  CheckCircle2,
  Edit3,
  AlertTriangle,
  ArrowRight,
  ArrowLeft,
  Utensils,
} from "lucide-react";

import {
  FulfillmentStatus,
  Order,
  PaymentMethod,
} from "../../lib/types";

import { isOrderIncomplete } from "../../lib/pricing";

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

type BoardArea = "open" | "ready" | "completed";

const AREAS: {
  key: BoardArea;
  label: string;
  icon: React.ReactNode;
  accent: string;
}[] = [
  {
    key: "open",
    label: "Open Orders",
    icon: <Clock className="h-4 w-4" />,
    accent: "border-amber-500 bg-amber-950/50 text-amber-200",
  },
  {
    key: "ready",
    label: "Ready for Pickup",
    icon: <PackageCheck className="h-4 w-4" />,
    accent: "border-sky-500 bg-sky-950/50 text-sky-200",
  },
  {
    key: "completed",
    label: "Completed",
    icon: <CheckCircle2 className="h-4 w-4" />,
    accent: "border-emerald-500 bg-emerald-950/50 text-emerald-200",
  },
];

export default function FulfillmentBoard({
  orders,
  searchQuery,
  onUpdateFulfillment,
  onEditOrder,
}: FulfillmentBoardProps) {
  const [activeArea, setActiveArea] =
    useState<BoardArea>("open");

  const [updatingOrderId, setUpdatingOrderId] =
    useState<string | null>(null);

  const [error, setError] = useState("");

  const searchedOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    if (!q) return orders;

    return orders.filter(
      (order) =>
        order.customerName.toLowerCase().includes(q) ||
        String(order.orderNumber).includes(q) ||
        (order.phone || "").toLowerCase().includes(q) ||
        order.plates.some(
          (plate) =>
            plate.meat.toLowerCase().includes(q) ||
            plate.sides.some((side) =>
              side.toLowerCase().includes(q)
            ) ||
            (plate.label || "").toLowerCase().includes(q)
        )
    );
  }, [orders, searchQuery]);

  const isIncomplete = (order: Order) =>
    isOrderIncomplete(order);

  const areaOrders = useMemo(() => {
    const open = searchedOrders
      .filter(
        (order) =>
          isIncomplete(order) ||
          (order.fulfillmentStatus !== "ready" &&
            order.fulfillmentStatus !== "picked_up")
      )
      .sort((a, b) => a.createdAt - b.createdAt);

    const ready = searchedOrders
      .filter(
        (order) =>
          !isIncomplete(order) &&
          order.fulfillmentStatus === "ready"
      )
      .sort((a, b) => a.createdAt - b.createdAt);

    const completed = searchedOrders
      .filter(
        (order) =>
          !isIncomplete(order) &&
          order.fulfillmentStatus === "picked_up"
      )
      .sort((a, b) => a.createdAt - b.createdAt);

    return { open, ready, completed };
  }, [searchedOrders]);

  const currentOrders = areaOrders[activeArea];

  const selectedArea = AREAS.find(
    (area) => area.key === activeArea
  );

  async function moveOrder(
    order: Order,
    nextStatus: FulfillmentStatus
  ) {
    setUpdatingOrderId(order.id);
    setError("");

    try {
      await onUpdateFulfillment(order.id, nextStatus);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not update the order."
      );
    } finally {
      setUpdatingOrderId(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* Three fulfillment areas */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {AREAS.map((area) => {
          const selected = activeArea === area.key;
          const count = areaOrders[area.key].length;

          return (
            <button
              key={area.key}
              type="button"
              onClick={() => {
                setActiveArea(area.key);
                setError("");
              }}
              className={`flex min-h-20 items-center justify-between gap-2 rounded-xl border-2 p-3 text-left transition ${
                selected
                  ? area.accent
                  : "border-stone-800 bg-stone-900 text-stone-300 hover:border-stone-600"
              }`}
            >
              <div className="flex items-center gap-2">
                {area.icon}
                <span className="text-sm font-bold">
                  {area.label}
                </span>
              </div>

              <span className="rounded-full bg-black/30 px-2.5 py-1 text-sm font-extrabold">
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Board guidance */}
      <div className="rounded-xl border border-stone-800 bg-stone-900/70 p-4">
        <div className="flex items-center gap-2">
          <Utensils className="h-5 w-5 text-rose-300" />
          <h3 className="font-bold text-white">
            {activeArea === "open"
              ? "Open Orders"
              : activeArea === "ready"
                ? "Ready for Pickup"
                : "Completed Orders"}
          </h3>
        </div>

        <p className="mt-2 text-sm text-stone-400">
          {activeArea === "open"
            ? "All orders waiting to be prepared. Payment does not affect whether an order appears here."
            : activeArea === "ready"
              ? "Prepared and packaged orders waiting for customer pickup."
              : "Orders that have been handed to customers."}
        </p>
      </div>

      {/* Board heading */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-xl font-bold text-white">
            {selectedArea?.label}
          </h3>

          <p className="text-sm text-stone-400">
            {currentOrders.length} order
            {currentOrders.length === 1 ? "" : "s"} displayed
          </p>
        </div>

        <span className="rounded-lg bg-stone-800 px-3 py-1.5 text-xs font-bold text-stone-300">
          Oldest orders first
        </span>
      </div>

      {error && (
        <div className="rounded-lg border border-red-800 bg-red-950/50 p-3 text-sm text-red-300">
          {error}
        </div>
      )}

      {/* Order cards */}
      {currentOrders.length === 0 ? (
        <div className="rounded-2xl border border-stone-800 bg-stone-900/50 p-12 text-center">
          <CheckCircle2 className="mx-auto mb-3 h-8 w-8 text-stone-600" />

          <p className="font-semibold text-stone-300">
            No orders found.
          </p>

          <p className="mt-1 text-sm text-stone-500">
            Orders will appear here as they enter this area.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {currentOrders.map((order) => {
            const incomplete = isIncomplete(order);
            const isReady = activeArea === "ready";
            const isCompleted = activeArea === "completed";

            const balanceDue = Math.max(
              0,
              order.totalAmount - order.amountPaid
            );

            const isUpdating = updatingOrderId === order.id;

            let orderTag = "OPEN";
            let tagStyle =
              "border-stone-500 bg-stone-800 text-stone-200";

            if (incomplete) {
              orderTag = "NEEDS ATTENTION";
              tagStyle =
                "border-red-500 bg-red-950 text-red-200";
            } else if (isReady) {
              orderTag = "READY FOR PICKUP";
              tagStyle =
                "border-sky-500 bg-sky-950 text-sky-200";
            } else if (isCompleted) {
              orderTag = "COMPLETED";
              tagStyle =
                "border-emerald-500 bg-emerald-950 text-emerald-200";
            }

            const nextStatus: FulfillmentStatus | null =
              incomplete
                ? null
                : isCompleted
                  ? null
                  : isReady
                    ? "picked_up"
                    : "ready";

            const previousStatus: FulfillmentStatus | null =
              isCompleted
                ? "ready"
                : isReady
                  ? "to_prepare"
                  : null;

            return (
              <article
                key={order.id}
                className="flex flex-col justify-between overflow-hidden rounded-2xl border-2 border-stone-700 bg-stone-900 shadow-xl"
              >
                <div>
                  {/* Customer header */}
                  <div className="flex items-start justify-between gap-2 border-b border-stone-700 bg-rose-950/70 p-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-rose-600 px-2.5 py-0.5 text-base font-black text-white">
                          #{order.orderNumber}
                        </span>

                        <h4 className="text-xl font-extrabold text-white">
                          {order.customerName}
                        </h4>
                      </div>

                      {order.phone && (
                        <p className="mt-1 text-xs text-rose-200/80">
                          {order.phone}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onEditOrder(order)}
                      title="Edit Order"
                      className="rounded-lg bg-stone-800 p-2 text-stone-200 hover:bg-stone-700"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Fulfillment status */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-800 bg-stone-950/90 px-4 py-3">
                    <span
                      className={`rounded-md border px-2.5 py-1 text-xs font-extrabold ${tagStyle}`}
                    >
                      {orderTag}
                    </span>

                    <span className="text-xs font-bold text-stone-400">
                      {order.plates.length}{" "}
                      {order.plates.length === 1
                        ? "Plate"
                        : "Plates"}
                    </span>
                  </div>

                  {/* Independent payment status */}
                  <div className="border-b border-stone-800 bg-stone-950/70 px-4 py-3">
                    {order.paymentStatus === "paid" ? (
                      <span className="rounded-md border border-emerald-500 bg-emerald-900/90 px-2.5 py-1 text-xs font-extrabold text-emerald-200">
                        PAID IN FULL
                      </span>
                    ) : order.paymentStatus === "partial" ? (
                      <span className="rounded-md border border-amber-500 bg-amber-900/90 px-2.5 py-1 text-xs font-extrabold text-amber-200">
                        PARTIAL — OWES ${balanceDue.toFixed(2)}
                      </span>
                    ) : (
                      <span className="rounded-md border border-red-500 bg-red-950 px-2.5 py-1 text-xs font-extrabold text-red-200">
                        UNPAID — OWES ${balanceDue.toFixed(2)}
                      </span>
                    )}
                  </div>

                  {/* Incomplete order warning */}
                  {incomplete && (
                    <div className="mx-4 mt-3 flex items-start gap-2 rounded-lg border border-red-700 bg-red-950/60 p-3 text-sm font-semibold text-red-200">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>
                        Missing required selections. Edit this
                        order before marking it ready.
                      </span>
                    </div>
                  )}

                  {/* Order notes */}
                  {order.orderNotes && (
                    <div className="mx-4 mt-3 flex items-start gap-2 rounded-lg border border-amber-700/70 bg-amber-950/60 p-3 text-sm font-semibold text-amber-200">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                      <span>{order.orderNotes}</span>
                    </div>
                  )}

                  {/* Plate breakdown */}
                  <div className="space-y-3 p-4">
                    {order.plates.map((plate, index) => (
                      <div
                        key={plate.id}
                        className="space-y-2 rounded-xl border border-stone-700 bg-stone-950 p-3.5"
                      >
                        <div className="flex items-center justify-between border-b border-stone-800 pb-2">
                          <span className="flex items-center gap-1.5 text-sm font-black uppercase text-rose-300">
                            <Utensils className="h-3.5 w-3.5" />
                            {plate.label || `Plate ${index + 1}`}
                          </span>

                          <span className="text-xs font-semibold text-stone-400">
                            {plate.tierName}
                          </span>
                        </div>

                        <div className="space-y-1">
                          <p className="text-base font-extrabold text-white">
                            Meat:{" "}
                            <span className="text-rose-200">
                              {plate.meat || "NOT SELECTED"}
                            </span>
                          </p>

                          <p className="text-base font-bold text-stone-100">
                            Sides:{" "}
                            <span className="text-emerald-300">
                              {plate.sides.length
                                ? plate.sides.join(", ")
                                : "NONE SELECTED"}
                            </span>
                          </p>

                          <p className="pt-1 text-xs text-stone-300">
                            {plate.bread || "No bread"} •{" "}
                            {plate.dessert || "No dessert"} •{" "}
                            {plate.drink || "No drink"}
                          </p>
                        </div>

                        {plate.extras &&
                          plate.extras.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {plate.extras.map((extra) => (
                                <span
                                  key={extra.id}
                                  className="rounded-md border border-amber-400 bg-amber-500/20 px-2.5 py-1 text-xs font-extrabold text-amber-200"
                                >
                                  + {extra.quantity}x Extra{" "}
                                  {extra.name}
                                </span>
                              ))}
                            </div>
                          )}

                        {plate.substitutions &&
                          plate.substitutions.length > 0 && (
                            <div className="space-y-1 pt-1">
                              {plate.substitutions.map((sub) => (
                                <div
                                  key={sub.id}
                                  className="flex items-center gap-1.5 rounded-md border border-sky-500/70 bg-sky-950 px-2.5 py-1 text-xs font-bold text-sky-200"
                                >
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

                        {plate.specialInstructions && (
                          <div className="rounded-md border border-rose-500 bg-rose-950/90 px-2.5 py-1.5 text-xs font-bold text-rose-100">
                            NOTE: {plate.specialInstructions}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Order actions */}
                <div className="flex items-center justify-between gap-2 border-t border-stone-800 bg-stone-950 p-3">
                  <span className="text-xs font-bold text-stone-400">
                    {incomplete
                      ? "Action required"
                      : isCompleted
                        ? "Order completed"
                        : isReady
                          ? "Awaiting pickup"
                          : "Waiting to be prepared"}
                  </span>

                  <div className="flex items-center gap-1.5">
                    {previousStatus && (
                      <button
                        type="button"
                        disabled={isUpdating}
                        onClick={() =>
                          moveOrder(order, previousStatus)
                        }
                        title="Move order back"
                        className="rounded-xl bg-stone-800 p-2 text-stone-300 hover:bg-stone-700 disabled:opacity-50"
                      >
                        <ArrowLeft className="h-4 w-4" />
                      </button>
                    )}

                    {nextStatus && (
                      <button
                        type="button"
                        disabled={isUpdating}
                        onClick={() =>
                          moveOrder(order, nextStatus)
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-extrabold text-white shadow hover:bg-rose-500 disabled:opacity-50"
                      >
                        {isUpdating
                          ? "Updating..."
                          : nextStatus === "ready"
                            ? "Mark Ready for Pickup"
                            : "Mark Picked Up"}

                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    )}

                    {incomplete && (
                      <button
                        type="button"
                        onClick={() => onEditOrder(order)}
                        className="rounded-xl bg-red-700 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-red-600"
                      >
                        Fix Order
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
