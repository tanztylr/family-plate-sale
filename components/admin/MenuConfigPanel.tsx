"use client";

import React, { useState } from "react";
import { Ban, CheckCircle2, Plus, Trash2, DollarSign } from "lucide-react";
import { MenuData } from "../../lib/types";

interface MenuConfigPanelProps {
  menu: MenuData;
  onSaveMenu: (updatedMenu: MenuData) => Promise<void>;
}

type MenuCategory = "meats" | "sides" | "breads" | "desserts" | "drinks";

const CATEGORY_LABELS: { key: MenuCategory; label: string }[] = [
  { key: "meats", label: "Main Meats" },
  { key: "sides", label: "Sides" },
  { key: "breads", label: "Breads" },
  { key: "desserts", label: "Desserts" },
  { key: "drinks", label: "Drinks" },
];

export default function MenuConfigPanel({
  menu,
  onSaveMenu,
}: MenuConfigPanelProps) {
  const [newItems, setNewItems] = useState<Record<MenuCategory, string>>({
    meats: "",
    sides: "",
    breads: "",
    desserts: "",
    drinks: "",
  });

  const soldOutList = menu.soldOut || [];

  const toggleAvailability = async (item: string) => {
    const isCurrentlySoldOut = soldOutList.includes(item);
    const nextSoldOut = isCurrentlySoldOut
      ? soldOutList.filter((i) => i !== item)
      : [...soldOutList, item];

    await onSaveMenu({
      ...menu,
      soldOut: nextSoldOut,
    });
  };

  const handleAddItem = async (category: MenuCategory) => {
    const value = newItems[category].trim();
    if (!value) return;
    if (menu[category].includes(value)) {
      setNewItems((prev) => ({ ...prev, [category]: "" }));
      return;
    }

    await onSaveMenu({
      ...menu,
      [category]: [...menu[category], value],
    });

    setNewItems((prev) => ({ ...prev, [category]: "" }));
  };

  const handleRemoveItem = async (category: MenuCategory, item: string) => {
    await onSaveMenu({
      ...menu,
      [category]: menu[category].filter((i) => i !== item),
      soldOut: soldOutList.filter((i) => i !== item),
    });
  };

  const handlePricingChange = async (
    field: "extraMeatPrice" | "extraSidePrice" | "defaultUpchargePrice",
    value: number
  ) => {
    await onSaveMenu({
      ...menu,
      pricing: {
        extraMeatPrice: menu.pricing?.extraMeatPrice ?? 1,
        extraSidePrice: menu.pricing?.extraSidePrice ?? 1,
        defaultUpchargePrice: menu.pricing?.defaultUpchargePrice ?? 1,
        [field]: Math.max(0, value),
      },
    });
  };

  const handleTierPriceChange = async (tierId: string, newPrice: number) => {
    await onSaveMenu({
      ...menu,
      plateOptions: menu.plateOptions.map((tier) =>
        tier.id === tierId ? { ...tier, price: Math.max(0, newPrice) } : tier
      ),
    });
  };

  return (
    <div className="space-y-6">
      {/* Plate Tier & Extra Pricing Controls */}
      <div className="rounded-2xl border border-stone-800 bg-stone-900/80 p-5 space-y-4">
        <h3 className="text-base font-bold text-white flex items-center gap-2">
          <DollarSign className="w-5 h-5 text-emerald-400" />
          Plate & Add-On Pricing
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {menu.plateOptions.map((tier) => (
            <div
              key={tier.id}
              className="rounded-xl bg-stone-950 border border-stone-800 p-3"
            >
              <label className="block text-xs font-semibold text-stone-400 mb-1">
                {tier.name} Base Price ($)
              </label>
              <input
                type="number"
                min="0"
                step="0.5"
                value={tier.price}
                onChange={(e) =>
                  handleTierPriceChange(
                    tier.id,
                    parseFloat(e.target.value) || 0
                  )
                }
                className="w-full rounded-lg bg-stone-900 border border-stone-700 px-3 py-1.5 text-base font-bold text-white"
              />
            </div>
          ))}

          <div className="rounded-xl bg-stone-950 border border-stone-800 p-3">
            <label className="block text-xs font-semibold text-stone-400 mb-1">
              Extra Meat Price ($)
            </label>
            <input
              type="number"
              min="0"
              step="0.5"
              value={menu.pricing?.extraMeatPrice ?? 1}
              onChange={(e) =>
                handlePricingChange(
                  "extraMeatPrice",
                  parseFloat(e.target.value) || 0
                )
              }
              className="w-full rounded-lg bg-stone-900 border border-stone-700 px-3 py-1.5 text-base font-bold text-white"
            />
          </div>

          <div className="rounded-xl bg-stone-950 border border-stone-800 p-3">
            <label className="block text-xs font-semibold text-stone-400 mb-1">
              Extra Side Price ($)
            </label>
            <input
              type="number"
              min="0"
              step="0.5"
              value={menu.pricing?.extraSidePrice ?? 1}
              onChange={(e) =>
                handlePricingChange(
                  "extraSidePrice",
                  parseFloat(e.target.value) || 0
                )
              }
              className="w-full rounded-lg bg-stone-900 border border-stone-700 px-3 py-1.5 text-base font-bold text-white"
            />
          </div>
        </div>
      </div>

      {/* Category Item Availability & Management */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {CATEGORY_LABELS.map(({ key, label }) => (
          <div
            key={key}
            className="rounded-2xl border border-stone-800 bg-stone-900/80 p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-rose-200">{label}</h3>
              <span className="text-xs text-stone-400">
                {menu[key].length} items
              </span>
            </div>

            {/* Add New Item Input */}
            <div className="flex gap-2">
              <input
                type="text"
                placeholder={`Add new ${label.toLowerCase().slice(0, -1)}...`}
                value={newItems[key]}
                onChange={(e) =>
                  setNewItems((prev) => ({ ...prev, [key]: e.target.value }))
                }
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddItem(key);
                  }
                }}
                className="flex-1 rounded-lg bg-stone-950 border border-stone-700 px-3 py-2 text-sm text-white focus:border-rose-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => handleAddItem(key)}
                className="inline-flex items-center gap-1 rounded-lg bg-rose-700 hover:bg-rose-600 px-3 py-2 text-xs font-bold text-white"
              >
                <Plus className="w-4 h-4" />
                Add
              </button>
            </div>

            {/* Items List with Availability Toggle */}
            <div className="space-y-2 pt-1">
              {menu[key].map((item) => {
                const unavailable = soldOutList.includes(item);
                return (
                  <div
                    key={item}
                    className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border transition ${
                      unavailable
                        ? "bg-red-950/30 border-red-900/60 text-stone-400"
                        : "bg-stone-950 border-stone-800 text-stone-100"
                    }`}
                  >
                    <span
                      className={`text-sm font-semibold ${
                        unavailable ? "line-through text-stone-500" : ""
                      }`}
                    >
                      {item}
                    </span>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => toggleAvailability(item)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold border transition ${
                          unavailable
                            ? "bg-red-900/80 border-red-600 text-red-200 hover:bg-red-800"
                            : "bg-emerald-950/80 border-emerald-700 text-emerald-300 hover:bg-emerald-900"
                        }`}
                      >
                        {unavailable ? (
                          <>
                            <Ban className="w-3.5 h-3.5" />
                            Unavailable
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Available
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleRemoveItem(key, item)}
                        title="Delete item"
                        className="p-1.5 rounded-lg text-stone-500 hover:text-red-400 hover:bg-stone-900"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
