export type PaymentMethod = "Cash" | "Cash App" | "Zelle";

export type FulfillmentStatus =
  | "to_prepare"
  | "preparing"
  | "ready"
  | "picked_up";

export type PaymentStatus = "unpaid" | "partial" | "paid";

export interface PlateTierOption {
  id: string;
  name: string;
  price: number;
  description: string;
  maxSides: number;
  veggieMaxSides?: number;
  includesExtras: boolean; // true = includes bread, dessert, drink
}

export interface PlateExtra {
  id: string;
  category: "meat" | "side" | "other";
  name: string;
  quantity: number;
  unitPrice: number;
}

export interface PlateSubstitution {
  id: string;
  fromItem: string; // e.g., "Roll" or "Included Side"
  toItem: string;   // e.g., "Cornbread" or "Cake Slice"
  upcharge: number; // 0 for free sub, >= 1 for upcharge
}

export interface OrderPlate {
  id: string;
  label?: string; // Optional tag like "Plate 1" or "For Mom"
  tierId: string;
  tierName: string;
  basePrice: number;
  meat: string;
  sides: string[];
  bread: string;
  dessert: string;
  drink: string;
  extras: PlateExtra[];
  substitutions: PlateSubstitution[];
  specialInstructions: string;
  quantity: number; // Defaults to 1; allows quick identical plate count if desired
}

export interface Order {
  id: string;
  orderNumber: number; // Sequential display number e.g. #101
  customerName: string;
  phone?: string;
  plates: OrderPlate[];
  orderNotes: string;

  // Financials (Independent from fulfillment)
  totalAmount: number;
  amountPaid: number;
  paymentStatus: PaymentStatus;
  paymentMethod?: PaymentMethod;

  // Fulfillment Pipeline (Independent from payment)
  fulfillmentStatus: FulfillmentStatus;
  incomplete: boolean;
  createdAt: number;
  updatedAt?: number;
}

export interface PricingConfig {
  extraMeatPrice: number;
  extraSidePrice: number;
  defaultUpchargePrice: number;
}

export interface MenuData {
  meats: string[];
  sides: string[];
  breads: string[];
  desserts: string[];
  drinks: string[];
  soldOut: string[];
  plateOptions: PlateTierOption[];
  pricing: PricingConfig;
}

export interface SaleInfo {
  title: string;
  dateTime: string;
  location: string;
  contact: string;
  paymentMethods: string;
  note: string;
}
export type SaleEventStatus =
  | "draft"
  | "active"
  | "closed"
  | "archived";

export interface FoodLibraryItem {
  id: string;
  name: string;
  category: "meat" | "side" | "bread" | "dessert" | "drink";
  active: boolean;
  createdAt: number;
  updatedAt?: number;
}

export interface SaleEvent {
  id: string;
  name: string;
  status: SaleEventStatus;

  // Event-specific menu and sale details
  menu: MenuData;
  saleInfo: SaleInfo;

  // Event tracking
  createdAt: number;
  updatedAt: number;
  startedAt?: number;
  closedAt?: number;
  archivedAt?: number;

  // Order numbering belongs to each event
  nextOrderNumber: number;
}

export interface EventOrder extends Order {
  eventId: string;

  // Preserve the original sale details for historical accuracy
  eventName: string;
}