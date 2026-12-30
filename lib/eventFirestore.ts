
import {
  collection,
  doc,
} from "firebase/firestore";
import { db } from "./firebase";

// V3 Firestore collection names
export const EVENTS_COLLECTION = "events";
export const FOOD_LIBRARY_COLLECTION = "foodLibrary";

// Existing V2 data — preserve during migration
export const LEGACY_ORDERS_COLLECTION = "orders";
export const LEGACY_SETTINGS_COLLECTION = "settings";

// Event references
export const eventsRef = collection(db, EVENTS_COLLECTION);

export const eventRef = (eventId: string) =>
  doc(db, EVENTS_COLLECTION, eventId);

export const eventOrdersRef = (eventId: string) =>
  collection(db, EVENTS_COLLECTION, eventId, "orders");

export const eventOrderRef = (eventId: string, orderId: string) =>
  doc(db, EVENTS_COLLECTION, eventId, "orders", orderId);

// Shared food library references
export const foodLibraryRef = collection(
  db,
  FOOD_LIBRARY_COLLECTION
);

export const foodLibraryItemRef = (itemId: string) =>
  doc(db, FOOD_LIBRARY_COLLECTION, itemId);

// Legacy V2 references
export const legacyOrdersRef = collection(
  db,
  LEGACY_ORDERS_COLLECTION
);

export const legacyMenuRef = doc(
  db,
  LEGACY_SETTINGS_COLLECTION,
  "menu"
);

export const legacySaleInfoRef = doc(
  db,
  LEGACY_SETTINGS_COLLECTION,
  "saleInfo"
);
