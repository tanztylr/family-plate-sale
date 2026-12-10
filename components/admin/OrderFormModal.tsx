"use client";

import React, { useState, useEffect } from "react";
import {
  Plus,
  Trash2,
  Copy,
  X,
  Check,
  DollarSign,
  Utensils,
  RefreshCw,
  Minus,
} from "lucide-react";
import {
  MenuData,
  Order,
  OrderPlate,
  PaymentMethod,
  PlateSubstitution,
} from "../../lib/types";
import {
  calculateOrderTotal,
  calculatePlateTotal,
  createBlankPlate,
  derivePaymentStatus,
} from "../../lib/pricing";

interface OrderFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (
    orderData: Omit<Order, "id" | "orderNumber" | "createdAt">,
    existingId?: string
  ) => Promise<void>;
  menu: MenuData;
  editingOrder?: Order | null;
}

export default function OrderFormModal({
  isOpen,
  onClose,
  onSave,
  menu,
  editingOrder,
}: OrderFormModalProps) {
  const [customerName, setCustomerName] = useState("");
  const [phone, setPhone] = useState("");
  const [orderNotes, setOrderNotes] = useState("");
  const [plates, setPlates] = useState<OrderPlate[]>([]);
  const [amountPaid, setAmountPaid] = useState<string>("0");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("Cash");
  const [saving, setSaving] = useState(false);

  // Initialize form when opened or switching between New vs Edit
  useEffect(() => {
    if (!isOpen) return;

    if (editingOrder) {
      setCustomerName(editingOrder.customerName);
      setPhone(editingOrder.phone || "");
      setOrderNotes(editingOrder.orderNotes || "");
      setPlates(
        editingOrder.plates.length > 0
          ? JSON.parse(JSON.stringify(editingOrder.plates))
          : [createBlankPlate(menu, "full", "Plate 1")]
      );
      setAmountPaid(String(editingOrder.amountPaid ?? 0));
      setPaymentMethod(editingOrder.paymentMethod || "Cash");
    } else {
      setCustomerName("");
      setPhone("");
      setOrderNotes("");
      setPlates([createBlankPlate(menu, "full", "Plate 1")]);
      setAmountPaid("0");
      setPaymentMethod("Cash");
    }
  }, [isOpen, editingOrder]);

  if (!isOpen) return null;

  const totalAmount = calculateOrderTotal(plates);
  const numericPaid = Math.max(0, parseFloat(amountPaid) || 0);
  const paymentStatus = derivePaymentStatus(totalAmount, numericPaid);
  const balanceDue = Math.max(0, totalAmount - numericPaid);

  const isSoldOut = (item: string) => (menu.soldOut || []).includes(item);

  // --- PLATE OPERATIONS ---
  const addPlate = () => {
    setPlates((prev) => [
      ...prev,
      createBlankPlate(menu, "full", `Plate ${prev.length + 1}`),
    ]);
  };

  const duplicatePlate = (index: number) => {
    setPlates((prev) => {
      const source = prev[index];
      const copy: OrderPlate = {
        ...JSON.parse(JSON.stringify(source)),
        id: `plate-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        label: `${source.label || `Plate ${index + 1}`} (Copy)`,
      };
      const next = [...prev];
      next.splice(index + 1, 0, copy);
      return next;
    });
  };

  const removePlate = (index: number) => {
    if (plates.length <= 1) return;
    setPlates((prev) => prev.filter((_, i) => i !== index));
  };

  const updatePlate = (
    index: number,
    updater: (plate: OrderPlate) => OrderPlate
  ) => {
    setPlates((prev) =>
      prev.map((plate, i) => (i === index ? updater(plate) : plate))
    );
  };

  const handleTierChange = (index: number, tierId: string) => {
    const tier = menu.plateOptions.find((t) => t.id === tierId);
    if (!tier) return;

    updatePlate(index, (plate) => {
      const isVeggie = plate.meat.toLowerCase().includes("veggie");
      const allowedSides =
        isVeggie && tier.veggieMaxSides ? tier.veggieMaxSides : tier.maxSides;

      return {
        ...plate,
        tierId: tier.id,
        tierName: tier.name,
        basePrice: tier.price,
        sides: plate.sides.slice(0, allowedSides),
        bread: tier.includesExtras
          ? plate.bread || menu.breads[0] || "Roll"
          : "No Bread",
        dessert: tier.includesExtras
          ? plate.dessert || menu.desserts[0] || "Chef's Choice"
          : "No Dessert",
        drink: tier.includesExtras
          ? plate.drink || menu.drinks[0] || "Bottled Water"
          : "No Drink",
      };
    });
  };

  const handleMeatChange = (index: number, meat: string) => {
    updatePlate(index, (plate) => {
      const tier = menu.plateOptions.find((t) => t.id === plate.tierId);
      const isVeggie = meat.toLowerCase().includes("veggie");
      const allowedSides =
        isVeggie && tier?.veggieMaxSides
          ? tier.veggieMaxSides
          : tier?.maxSides ?? 2;

      return {
        ...plate,
        meat,
        sides: plate.sides.slice(0, allowedSides),
      };
    });
  };

  const toggleSide = (index: number, side: string) => {
    updatePlate(index, (plate) => {
      const exists = plate.sides.includes(side);
      if (exists) {
        return { ...plate, sides: plate.sides.filter((s) => s !== side) };
      }

      const tier = menu.plateOptions.find((t) => t.id === plate.tierId);
      const isVeggie = plate.meat.toLowerCase().includes("veggie");
      const maxSides =
        isVeggie && tier?.veggieMaxSides
          ? tier.veggieMaxSides
          : tier?.maxSides ?? 2;

      if (plate.sides.length >= maxSides) {
        return { ...plate, sides: [...plate.sides.slice(1), side] };
      }
      return { ...plate, sides: [...plate.sides, side] };
    });
  };

  // --- EXTRAS STEPPERS ($1 default) ---
  const adjustExtra = (
    plateIndex: number,
    category: "meat" | "side",
    itemName: string,
    delta: number
  ) => {
    const unitPrice =
      category === "meat"
        ? menu.pricing?.extraMeatPrice ?? 1
        : menu.pricing?.extraSidePrice ?? 1;

    updatePlate(plateIndex, (plate) => {
      const existingIdx = plate.extras.findIndex(
        (e) => e.category === category && e.name === itemName
      );
      const nextExtras = [...plate.extras];

      if (existingIdx > -1) {
        const updatedQty = nextExtras[existingIdx].quantity + delta;
        if (updatedQty <= 0) {
          nextExtras.splice(existingIdx, 1);
        } else {
          nextExtras[existingIdx] = {
            ...nextExtras[existingIdx],
            quantity: updatedQty,
          };
        }
      } else if (delta > 0) {
        nextExtras.push({
          id: `ext-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          category,
          name: itemName,
          quantity: delta,
          unitPrice,
        });
      }

      return { ...plate, extras: nextExtras };
    });
  };

  const getExtraQty = (
    plate: OrderPlate,
    category: "meat" | "side",
    itemName: string
  ) => {
    return (
      plate.extras.find((e) => e.category === category && e.name === itemName)
        ?.quantity || 0
    );
  };

  // --- SUBSTITUTIONS ---
  const addSubstitution = (plateIndex: number) => {
    updatePlate(plateIndex, (plate) => ({
      ...plate,
      substitutions: [
        ...plate.substitutions,
        {
          id: `sub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          fromItem: "Included Side",
          toItem: menu.desserts[0] || "Cake Slice",
          upcharge: 0,
        },
      ],
    }));
  };

  const updateSubstitution = (
    plateIndex: number,
    subId: string,
    patch: Partial<PlateSubstitution>
  ) => {
    updatePlate(plateIndex, (plate) => ({
      ...plate,
      substitutions: plate.substitutions.map((s) =>
        s.id === subId ? { ...s, ...patch } : s
      ),
    }));
  };

  const removeSubstitution = (plateIndex: number, subId: string) => {
    updatePlate(plateIndex, (plate) => ({
      ...plate,
      substitutions: plate.substitutions.filter((s) => s.id !== subId),
    }));
  };

  // --- SUBMIT ---
  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!customerName.trim()) {
      alert("Please enter a Customer Name before creating the order.");
      return;
    }

    setSaving(true);
    try {
      const hasIncompletePlate = plates.some(
        (p) => !p.meat || p.sides.length === 0
      );

      await onSave(
        {
          customerName: customerName.trim(),
          phone: phone.trim(),
          plates,
          orderNotes: orderNotes.trim(),
          totalAmount,
          amountPaid: numericPaid,
          paymentStatus,
          ...(numericPaid > 0 ? { paymentMethod } : {}),
          fulfillmentStatus: editingOrder?.fulfillmentStatus || "to_prepare",
          incomplete: hasIncompletePlate,
        },
        editingOrder?.id
      );
      onClose();
    } catch (err) {
      console.error("Order save failed:", err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-5 overflow-y-auto">
      <div className="relative w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl bg-stone-900 border border-rose-900/50 text-stone-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-800 bg-rose-950/60 rounded-t-2xl">
          <div>
            <h2 className="text-xl font-bold text-white flex items-center gap-2">
              <Utensils className="w-5 h-5 text-rose-400" />
              {editingOrder
                ? `Edit Order #${editingOrder.orderNumber} — ${editingOrder.customerName}`
                : "New Customer Order"}
            </h2>
            <p className="text-xs text-rose-200/80">
              Build one or multiple customized plates under a single order
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-stone-400 hover:text-white hover:bg-stone-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto p-5 space-y-6"
        >
          {/* Customer Info */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-stone-950/60 p-4 rounded-xl border border-stone-800">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-stone-400 mb-1">
                Customer Name *
              </label>
              <input
                type="text"
                required
                placeholder="e.g., Auntie Mae"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="w-full rounded-lg bg-stone-900 border border-stone-700 px-3 py-2.5 text-base text-white focus:border-rose-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-stone-400 mb-1">
                Phone (Optional)
              </label>
              <input
                type="tel"
                placeholder="404-555-0199"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full rounded-lg bg-stone-900 border border-stone-700 px-3 py-2.5 text-base text-white focus:border-rose-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-stone-400 mb-1">
                Overall Order Note
              </label>
              <input
                type="text"
                placeholder="e.g., Picking up at 2:30 PM"
                value={orderNotes}
                onChange={(e) => setOrderNotes(e.target.value)}
                className="w-full rounded-lg bg-stone-900 border border-stone-700 px-3 py-2.5 text-base text-white focus:border-rose-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Plates List */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold uppercase tracking-wider text-rose-300">
                Plates in Order ({plates.length})
              </h3>
              <button
                type="button"
                onClick={addPlate}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-700 hover:bg-rose-600 px-3.5 py-2 text-sm font-semibold text-white transition"
              >
                <Plus className="w-4 h-4" />
                Add Another Plate
              </button>
            </div>

            {plates.map((plate, pIdx) => {
              const tier = menu.plateOptions.find((t) => t.id === plate.tierId);
              const isVeggie = plate.meat.toLowerCase().includes("veggie");
              const maxSides =
                isVeggie && tier?.veggieMaxSides
                  ? tier.veggieMaxSides
                  : tier?.maxSides ?? 2;
              const plateSubtotal = calculatePlateTotal(plate);

              return (
                <div
                  key={plate.id}
                  className="rounded-xl border border-stone-700 bg-stone-950/80 p-4 space-y-4"
                >
                  {/* Plate Header Bar (label input only shows when there are 2+ plates) */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-stone-800">
                    <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                      <span className="px-2.5 py-1 rounded-md bg-rose-900/70 text-rose-200 text-xs font-bold">
                        {plates.length > 1 ? `#${pIdx + 1}` : "Plate #1"}
                      </span>
                      {plates.length > 1 && (
                        <input
                          type="text"
                          value={plate.label || ""}
                          onChange={(e) =>
                            updatePlate(pIdx, (p) => ({
                              ...p,
                              label: e.target.value,
                            }))
                          }
                          placeholder={`Who is Plate #${pIdx + 1} for? (e.g., Dad)`}
                          className="bg-stone-900 border border-stone-700 rounded-lg px-2.5 py-1.5 text-sm text-white focus:border-rose-500 focus:outline-none w-full max-w-xs"
                        />
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-base font-bold text-emerald-400 mr-2">
                        ${plateSubtotal.toFixed(2)}
                      </span>
                      <button
                        type="button"
                        onClick={() => duplicatePlate(pIdx)}
                        title="Duplicate this plate"
                        className="inline-flex items-center gap-1 rounded-lg bg-stone-800 hover:bg-stone-700 px-2.5 py-1.5 text-xs font-medium text-stone-200"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        Duplicate
                      </button>
                      {plates.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removePlate(pIdx)}
                          title="Remove plate"
                          className="rounded-lg bg-red-950/60 hover:bg-red-900/70 p-1.5 text-red-300"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Plate Tier Selection */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {menu.plateOptions.map((opt) => {
                      const active = plate.tierId === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleTierChange(pIdx, opt.id)}
                          className={`text-left p-3 rounded-xl border transition ${
                            active
                              ? "border-rose-500 bg-rose-950/60 text-white"
                              : "border-stone-800 bg-stone-900/60 text-stone-300 hover:border-stone-700"
                          }`}
                        >
                          <div className="flex justify-between font-bold text-sm">
                            <span>{opt.name}</span>
                            <span className="text-rose-300">${opt.price}</span>
                          </div>
                          <p className="text-xs text-stone-400 mt-0.5">
                            {opt.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>

                  {/* Meat Selection */}
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-stone-400 mb-1.5">
                      Main Meat Selection
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {menu.meats.map((meat) => {
                        const soldOut = isSoldOut(meat);
                        const selected = plate.meat === meat;
                        return (
                          <button
                            key={meat}
                            type="button"
                            disabled={soldOut && !selected}
                            onClick={() => handleMeatChange(pIdx, meat)}
                            className={`px-3 py-2 rounded-lg text-sm font-medium border transition ${
                              selected
                                ? "bg-rose-700 border-rose-500 text-white"
                                : soldOut
                                ? "bg-stone-900/40 border-stone-800 text-stone-600 line-through cursor-not-allowed"
                                : "bg-stone-900 border-stone-700 text-stone-200 hover:border-stone-500"
                            }`}
                          >
                            {meat} {soldOut ? "(Sold Out)" : ""}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Included Sides Selection */}
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-stone-400 mb-1.5">
                      Included Sides ({plate.sides.length} / {maxSides} selected)
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {menu.sides.map((side) => {
                        const soldOut = isSoldOut(side);
                        const selected = plate.sides.includes(side);
                        return (
                          <button
                            key={side}
                            type="button"
                            disabled={soldOut && !selected}
                            onClick={() => toggleSide(pIdx, side)}
                            className={`px-3 py-2 rounded-lg text-sm font-medium border transition inline-flex items-center gap-1.5 ${
                              selected
                                ? "bg-emerald-800/80 border-emerald-500 text-white"
                                : soldOut
                                ? "bg-stone-900/40 border-stone-800 text-stone-600 line-through cursor-not-allowed"
                                : "bg-stone-900 border-stone-700 text-stone-200 hover:border-stone-500"
                            }`}
                          >
                            {selected && <Check className="w-3.5 h-3.5" />}
                            {side}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Bread, Dessert, Drink */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs text-stone-400 mb-1">
                        Bread
                      </label>
                      <select
                        value={plate.bread}
                        onChange={(e) =>
                          updatePlate(pIdx, (p) => ({
                            ...p,
                            bread: e.target.value,
                          }))
                        }
                        className="w-full rounded-lg bg-stone-900 border border-stone-700 px-2.5 py-2 text-sm text-white"
                      >
                        {menu.breads.map((b) => (
                          <option key={b} value={b} disabled={isSoldOut(b)}>
                            {b} {isSoldOut(b) ? "(Sold Out)" : ""}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-stone-400 mb-1">
                        Dessert
                      </label>
                      <select
                        value={plate.dessert}
                        onChange={(e) =>
                          updatePlate(pIdx, (p) => ({
                            ...p,
                            dessert: e.target.value,
                          }))
                        }
                        className="w-full rounded-lg bg-stone-900 border border-stone-700 px-2.5 py-2 text-sm text-white"
                      >
                        {menu.desserts.map((d) => (
                          <option key={d} value={d} disabled={isSoldOut(d)}>
                            {d} {isSoldOut(d) ? "(Sold Out)" : ""}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-stone-400 mb-1">
                        Drink
                      </label>
                      <select
                        value={plate.drink}
                        onChange={(e) =>
                          updatePlate(pIdx, (p) => ({
                            ...p,
                            drink: e.target.value,
                          }))
                        }
                        className="w-full rounded-lg bg-stone-900 border border-stone-700 px-2.5 py-2 text-sm text-white"
                      >
                        {menu.drinks.map((d) => (
                          <option key={d} value={d} disabled={isSoldOut(d)}>
                            {d} {isSoldOut(d) ? "(Sold Out)" : ""}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Extras (+ / - Steppers) */}
                  <div className="bg-stone-900/70 p-3 rounded-xl border border-stone-800 space-y-3">
                    <div className="text-xs font-bold uppercase tracking-wider text-amber-300">
                      Add Extra Meats & Sides (+$
                      {menu.pricing?.extraMeatPrice ?? 1} Meat / +$
                      {menu.pricing?.extraSidePrice ?? 1} Side)
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {/* Extra Meats */}
                      <div className="space-y-1.5">
                        <span className="text-xs text-stone-400 font-semibold">
                          Extra Meats
                        </span>
                        {menu.meats
                          .filter((m) => !m.toLowerCase().includes("none"))
                          .map((meat) => {
                            const qty = getExtraQty(plate, "meat", meat);
                            return (
                              <div
                                key={`ext-meat-${meat}`}
                                className="flex items-center justify-between bg-stone-950 px-2.5 py-1.5 rounded-lg border border-stone-800"
                              >
                                <span className="text-xs text-stone-200 truncate pr-2">
                                  {meat}
                                </span>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      adjustExtra(pIdx, "meat", meat, -1)
                                    }
                                    disabled={qty === 0}
                                    className="p-1 rounded bg-stone-800 hover:bg-stone-700 disabled:opacity-30"
                                  >
                                    <Minus className="w-3 h-3" />
                                  </button>
                                  <span className="w-5 text-center text-xs font-bold text-amber-300">
                                    {qty}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={isSoldOut(meat)}
                                    onClick={() =>
                                      adjustExtra(pIdx, "meat", meat, 1)
                                    }
                                    className="p-1 rounded bg-rose-800 hover:bg-rose-700 disabled:opacity-30"
                                  >
                                    <Plus className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                      </div>

                      {/* Extra Sides */}
                      <div className="space-y-1.5">
                        <span className="text-xs text-stone-400 font-semibold">
                          Extra Sides
                        </span>
                        {menu.sides.map((side) => {
                          const qty = getExtraQty(plate, "side", side);
                          return (
                            <div
                              key={`ext-side-${side}`}
                              className="flex items-center justify-between bg-stone-950 px-2.5 py-1.5 rounded-lg border border-stone-800"
                            >
                              <span className="text-xs text-stone-200 truncate pr-2">
                                {side}
                              </span>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    adjustExtra(pIdx, "side", side, -1)
                                  }
                                  disabled={qty === 0}
                                  className="p-1 rounded bg-stone-800 hover:bg-stone-700 disabled:opacity-30"
                                >
                                  <Minus className="w-3 h-3" />
                                </button>
                                <span className="w-5 text-center text-xs font-bold text-amber-300">
                                  {qty}
                                </span>
                                <button
                                  type="button"
                                  disabled={isSoldOut(side)}
                                  onClick={() =>
                                    adjustExtra(pIdx, "side", side, 1)
                                  }
                                  className="p-1 rounded bg-rose-800 hover:bg-rose-700 disabled:opacity-30"
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Substitutions & Exchanges */}
                  <div className="bg-stone-900/70 p-3 rounded-xl border border-stone-800 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
                        <RefreshCw className="w-3.5 h-3.5" />
                        Substitutions & Exchanges (Free or Upcharge)
                      </span>
                      <button
                        type="button"
                        onClick={() => addSubstitution(pIdx)}
                        className="text-xs bg-sky-900/70 hover:bg-sky-800 text-sky-100 px-2.5 py-1 rounded-md font-semibold"
                      >
                        + Add Substitution
                      </button>
                    </div>

                    {plate.substitutions.length === 0 ? (
                      <p className="text-xs text-stone-500">
                        No substitutions on this plate.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {plate.substitutions.map((sub) => (
                          <div
                            key={sub.id}
                            className="flex flex-wrap items-center gap-2 bg-stone-950 p-2 rounded-lg border border-stone-800"
                          >
                            <input
                              type="text"
                              value={sub.fromItem}
                              onChange={(e) =>
                                updateSubstitution(pIdx, sub.id, {
                                  fromItem: e.target.value,
                                })
                              }
                              placeholder="Swap out (e.g., Roll)"
                              className="flex-1 min-w-[120px] bg-stone-900 border border-stone-700 rounded px-2 py-1 text-xs text-white"
                            />
                            <span className="text-xs text-stone-400">→</span>
                            <input
                              type="text"
                              value={sub.toItem}
                              onChange={(e) =>
                                updateSubstitution(pIdx, sub.id, {
                                  toItem: e.target.value,
                                })
                              }
                              placeholder="Swap for (e.g., Cake Slice)"
                              className="flex-1 min-w-[120px] bg-stone-900 border border-stone-700 rounded px-2 py-1 text-xs text-white"
                            />
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  updateSubstitution(pIdx, sub.id, {
                                    upcharge: 0,
                                  })
                                }
                                className={`px-2 py-1 rounded text-xs font-semibold ${
                                  sub.upcharge === 0
                                    ? "bg-emerald-700 text-white"
                                    : "bg-stone-800 text-stone-400"
                                }`}
                              >
                                Free
                              </button>
                              <div className="flex items-center bg-stone-900 border border-stone-700 rounded px-1.5 py-0.5">
                                <span className="text-xs text-stone-400">+$</span>
                                <input
                                  type="number"
                                  min="0"
                                  step="0.5"
                                  value={sub.upcharge}
                                  onChange={(e) =>
                                    updateSubstitution(pIdx, sub.id, {
                                      upcharge: Math.max(
                                        0,
                                        parseFloat(e.target.value) || 0
                                      ),
                                    })
                                  }
                                  className="w-12 bg-transparent text-xs text-white focus:outline-none pl-1"
                                />
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => removeSubstitution(pIdx, sub.id)}
                              className="text-red-400 hover:text-red-300 p-1"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Special Instructions for this specific plate */}
                  <div>
                    <label className="block text-xs text-stone-400 mb-1">
                      Plate Packaging / Kitchen Instructions
                    </label>
                    <input
                      type="text"
                      value={plate.specialInstructions}
                      onChange={(e) =>
                        updatePlate(pIdx, (p) => ({
                          ...p,
                          specialInstructions: e.target.value,
                        }))
                      }
                      placeholder="e.g., No gravy on dressing, extra cranberry sauce"
                      className="w-full rounded-lg bg-stone-900 border border-stone-700 px-3 py-2 text-sm text-white focus:border-rose-500 focus:outline-none"
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Payment Tracking Section */}
          <div className="bg-stone-950/90 p-4 rounded-xl border border-stone-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                <DollarSign className="w-4 h-4" />
                Payment Tracking (Independent from Prep)
              </h3>
              <span
                className={`px-2.5 py-1 rounded-full text-xs font-bold uppercase ${
                  paymentStatus === "paid"
                    ? "bg-emerald-900/80 text-emerald-300 border border-emerald-600"
                    : paymentStatus === "partial"
                    ? "bg-amber-900/80 text-amber-300 border border-amber-600"
                    : "bg-red-900/70 text-red-300 border border-red-700"
                }`}
              >
                {paymentStatus === "paid"
                  ? "Paid in Full"
                  : paymentStatus === "partial"
                  ? `Partial ($${balanceDue.toFixed(2)} due)`
                  : "Unpaid"}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div>
                <label className="block text-xs text-stone-400 mb-1">
                  Amount Paid ($)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={amountPaid}
                  onChange={(e) => setAmountPaid(e.target.value)}
                  className="w-full rounded-lg bg-stone-900 border border-stone-700 px-3 py-2 text-base font-bold text-white"
                />
              </div>

              <div>
                <label className="block text-xs text-stone-400 mb-1">
                  Payment Method
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) =>
                    setPaymentMethod(e.target.value as PaymentMethod)
                  }
                  className="w-full rounded-lg bg-stone-900 border border-stone-700 px-3 py-2 text-sm text-white"
                >
                  <option value="Cash">Cash</option>
                  <option value="Cash App">Cash App</option>
                  <option value="Zelle">Zelle</option>
                </select>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setAmountPaid("0")}
                  className="flex-1 py-2 px-2 rounded-lg bg-stone-800 hover:bg-stone-700 text-xs font-semibold text-stone-200"
                >
                  Unpaid ($0)
                </button>
                <button
                  type="button"
                  onClick={() => setAmountPaid(String(totalAmount))}
                  className="flex-1 py-2 px-2 rounded-lg bg-emerald-800 hover:bg-emerald-700 text-xs font-semibold text-white"
                >
                  Full (${totalAmount})
                </button>
              </div>
            </div>
          </div>
        </form>

        {/* Sticky Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-t border-stone-800 bg-stone-950 rounded-b-2xl">
          <div>
            <div className="text-xs text-stone-400">
              {plates.length} {plates.length === 1 ? "Plate" : "Plates"} •{" "}
              {balanceDue > 0
                ? `Balance Due: $${balanceDue.toFixed(2)}`
                : "Settled"}
            </div>
            <div className="text-2xl font-extrabold text-white">
              Order Total: ${totalAmount.toFixed(2)}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-sm font-semibold text-stone-200"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => handleSubmit()}
              disabled={saving}
              className="px-6 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-sm font-bold text-white shadow-lg"
            >
              {saving
                ? "Saving..."
                : editingOrder
                ? "Save Order Changes"
                : "Create Order"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
