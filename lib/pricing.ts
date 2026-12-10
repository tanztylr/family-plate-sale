import {
  MenuData,
  Order,
  OrderPlate,
  PaymentStatus,
  PlateTierOption,
} from "./types";

export const DEFAULT_PLATE_OPTIONS: PlateTierOption[] = [
  {
    id: "full",
    name: "Full Plate",
    price: 15,
    description: "1 Meat, 2 Sides, Bread, Dessert & Drink",
    maxSides: 2,
    includesExtras: true,
  },
  {
    id: "small",
    name: "1-Side / Veggie",
    price: 12,
    description: "1 Meat + 1 Side, OR 3-Side Veggie Plate",
    maxSides: 1,
    veggieMaxSides: 3,
    includesExtras: false,
  },
];

export const INITIAL_MENU: MenuData = {
  meats: ["Ham", "Baked Turkey Wings", "Baked Chicken", "None (Veggie Plate)"],
  sides: [
    "Dressing",
    "Baked Mac n Cheese",
    "Candied Yams",
    "Green Beans",
    "Rice",
    "Collards",
  ],
  breads: ["Roll", "Cornbread", "No Bread"],
  desserts: ["Chef's Choice", "Cake Slice", "No Dessert"],
  drinks: ["Bottled Water", "Soda", "No Drink"],
  soldOut: [],
  plateOptions: DEFAULT_PLATE_OPTIONS,
  pricing: {
    extraMeatPrice: 1,
    extraSidePrice: 1,
    defaultUpchargePrice: 1,
  },
};

/**
 * Calculates the total price for a single plate (including extras, substitutions, and plate qty)
 */
export function calculatePlateTotal(plate: OrderPlate): number {
  const extrasTotal = (plate.extras || []).reduce(
    (sum, item) => sum + item.quantity * item.unitPrice,
    0
  );
  const subsTotal = (plate.substitutions || []).reduce(
    (sum, sub) => sum + (sub.upcharge || 0),
    0
  );
  const singlePlateTotal = (plate.basePrice || 0) + extrasTotal + subsTotal;
  return singlePlateTotal * (plate.quantity || 1);
}

/**
 * Calculates total price across all plates in an order
 */
export function calculateOrderTotal(plates: OrderPlate[]): number {
  return (plates || []).reduce(
    (sum, plate) => sum + calculatePlateTotal(plate),
    0
  );
}

/**
 * Automatically determines payment status from total vs amountPaid
 */
export function derivePaymentStatus(
  totalAmount: number,
  amountPaid: number
): PaymentStatus {
  if (totalAmount <= 0 && amountPaid <= 0) return "unpaid";
  if (amountPaid >= totalAmount) return "paid";
  if (amountPaid > 0) return "partial";
  return "unpaid";
}

/**
 * Checks if any plate in an order is missing required meat or side selections
 */
export function isPlateIncomplete(plate: OrderPlate): boolean {
  return !plate.meat || !plate.sides || plate.sides.length === 0;
}

export function isOrderIncomplete(order: Order): boolean {
  if (order.incomplete) return true;
  if (!order.plates || order.plates.length === 0) return true;
  return order.plates.some(isPlateIncomplete);
}

/**
 * Creates a blank plate pre-populated with default menu selections
 */
export function createBlankPlate(
  menu: MenuData,
  tierId = "full",
  label?: string
): OrderPlate {
  const tier =
    menu.plateOptions.find((t) => t.id === tierId) ||
    menu.plateOptions[0] ||
    DEFAULT_PLATE_OPTIONS[0];

  const availableMeats = menu.meats.filter((m) => !menu.soldOut.includes(m));
  const availableBreads = menu.breads.filter((b) => !menu.soldOut.includes(b));
  const availableDesserts = menu.desserts.filter(
    (d) => !menu.soldOut.includes(d)
  );
  const availableDrinks = menu.drinks.filter((d) => !menu.soldOut.includes(d));

  return {
    id: `plate-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    label,
    tierId: tier.id,
    tierName: tier.name,
    basePrice: tier.price,
    meat: availableMeats[0] || "",
    sides: [],
    bread: tier.includesExtras ? availableBreads[0] || "Roll" : "No Bread",
    dessert: tier.includesExtras
      ? availableDesserts[0] || "Chef's Choice"
      : "No Dessert",
    drink: tier.includesExtras
      ? availableDrinks[0] || "Bottled Water"
      : "No Drink",
    extras: [],
    substitutions: [],
    specialInstructions: "",
    quantity: 1,
  };
}

/**
 * Safely normalizes legacy V1 Firestore orders into V2 multi-plate Order objects
 */
export function normalizeOrder(raw: any, fallbackIndex = 1): Order {
  // Already V2 format
  if (Array.isArray(raw.plates)) {
    const totalAmount =
      typeof raw.totalAmount === "number"
        ? raw.totalAmount
        : calculateOrderTotal(raw.plates);
    const amountPaid =
      typeof raw.amountPaid === "number"
        ? raw.amountPaid
        : raw.paid
        ? totalAmount
        : 0;

    return {
      id: raw.id,
      orderNumber: raw.orderNumber || fallbackIndex,
      customerName: raw.customerName || raw.name || "Unnamed",
      phone: raw.phone || "",
      plates: raw.plates,
      orderNotes: raw.orderNotes || raw.notes || "",
      totalAmount,
      amountPaid,
      paymentStatus:
        raw.paymentStatus || derivePaymentStatus(totalAmount, amountPaid),
      paymentMethod: raw.paymentMethod,
      fulfillmentStatus:
        raw.fulfillmentStatus || (raw.pickedUp ? "picked_up" : "to_prepare"),
      incomplete: Boolean(raw.incomplete),
      createdAt: raw.createdAt || Date.now(),
      updatedAt: raw.updatedAt,
    };
  }

  // Legacy V1 single-plate order conversion
  const basePrice =
    typeof raw.unitPrice === "number"
      ? raw.unitPrice
      : raw.tier === "small"
      ? 12
      : 15;

  const legacyExtras = [];
  if (raw.extraMeat) {
    legacyExtras.push({
      id: "legacy-extra-meat",
      category: "meat" as const,
      name: raw.extraMeat,
      quantity: 1,
      unitPrice: 1,
    });
  }
  if (raw.extraSide) {
    legacyExtras.push({
      id: "legacy-extra-side",
      category: "side" as const,
      name: "Extra Side",
      quantity: 1,
      unitPrice: 1,
    });
  }

  const plate: OrderPlate = {
    id: `${raw.id}-p1`,
    label: "Plate 1",
    tierId: raw.tier || "full",
    tierName:
      raw.tierLabel || (raw.tier === "small" ? "1-Side / Veggie" : "Full Plate"),
    basePrice,
    meat: raw.meat || "",
    sides: Array.isArray(raw.sides) ? raw.sides : [],
    bread: raw.bread || "Roll",
    dessert: raw.dessert || "Chef's Choice",
    drink: raw.drink || "Bottled Water",
    extras: legacyExtras,
    substitutions: [],
    specialInstructions: "",
    quantity: raw.qty || 1,
  };

  const totalAmount = calculateOrderTotal([plate]);
  const amountPaid = raw.paid ? totalAmount : 0;

  return {
    id: raw.id,
    orderNumber: raw.orderNumber || fallbackIndex,
    customerName: raw.name || "Unnamed",
    phone: "",
    plates: [plate],
    orderNotes: raw.notes || "",
    totalAmount,
    amountPaid,
    paymentStatus: amountPaid >= totalAmount && totalAmount > 0 ? "paid" : "unpaid",
    paymentMethod: raw.paymentMethod,
    fulfillmentStatus: raw.pickedUp ? "picked_up" : "to_prepare",
    incomplete: Boolean(raw.incomplete),
    createdAt: raw.createdAt || Date.now(),
  };
}
