
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  writeBatch,
} from "firebase/firestore";

import { db } from "./firebase";
import { normalizeOrder } from "./pricing";
import {
  MenuData,
  SaleInfo,
  SaleEvent,
  EventOrder,
} from "./types";

import {
  EVENTS_COLLECTION,
  LEGACY_ORDERS_COLLECTION,
  LEGACY_SETTINGS_COLLECTION,
} from "./eventFirestore";

const LEGACY_EVENT_ID = "legacy-lov-plate-sale";
const BATCH_LIMIT = 450;
const MIGRATION_TIMESTAMP = 0;

/**
 * Removes undefined values before sending data to Firestore.
 * Recursively handles nested objects and arrays.
 */
function removeUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) =>
      item === undefined ? null : removeUndefined(item)
    ) as T;
  }

  if (
    value !== null &&
    typeof value === "object" &&
    Object.getPrototypeOf(value) === Object.prototype
  ) {
    const cleaned: Record<string, unknown> = {};

    for (const [key, item] of Object.entries(value)) {
      if (item !== undefined) {
        cleaned[key] = removeUndefined(item);
      }
    }

    return cleaned as T;
  }

  return value;
}

export async function migrateLegacySale(): Promise<string> {
  const eventRef = doc(db, EVENTS_COLLECTION, LEGACY_EVENT_ID);

  // Read existing V2 settings without modifying them.
  const menuSnapshot = await getDoc(
    doc(db, LEGACY_SETTINGS_COLLECTION, "menu")
  );

  const saleInfoSnapshot = await getDoc(
    doc(db, LEGACY_SETTINGS_COLLECTION, "saleInfo")
  );

  if (!menuSnapshot.exists() || !saleInfoSnapshot.exists()) {
    throw new Error(
      "Migration stopped: V2 menu or sale information is missing."
    );
  }

  const menu = menuSnapshot.data() as MenuData;
  const saleInfo = saleInfoSnapshot.data() as SaleInfo;

  // Read all original V2 orders.
  const legacyOrdersSnapshot = await getDocs(
    collection(db, LEGACY_ORDERS_COLLECTION)
  );

  const existingEventSnapshot = await getDoc(eventRef);

  // Create the event only if it does not already exist.
  if (!existingEventSnapshot.exists()) {
    const normalizedOrders = legacyOrdersSnapshot.docs.map(
      (orderDoc, index) => {
        const rawData = orderDoc.data();

        return normalizeOrder(
          {
            ...rawData,
            id: orderDoc.id,
            createdAt: rawData.createdAt ?? MIGRATION_TIMESTAMP,
          },
          101 + index
        );
      }
    );

    const nextOrderNumber =
      Math.max(
        100,
        ...normalizedOrders.map((order) => order.orderNumber)
      ) + 1;

    const now = Date.now();

    const event: SaleEvent = {
      id: LEGACY_EVENT_ID,
      name: saleInfo.title || "LOV Plate Sale",
      status: "draft",
      menu,
      saleInfo,
      createdAt: now,
      updatedAt: now,
      nextOrderNumber,
    };

    await setDoc(eventRef, removeUndefined(event));
  }

  // Find orders already copied so retries do not duplicate them.
  const destinationOrdersRef = collection(
    db,
    EVENTS_COLLECTION,
    LEGACY_EVENT_ID,
    "orders"
  );

  const existingOrdersSnapshot = await getDocs(destinationOrdersRef);

  const existingOrderIds = new Set(
    existingOrdersSnapshot.docs.map((orderDoc) => orderDoc.id)
  );

  const ordersToCopy: EventOrder[] = legacyOrdersSnapshot.docs
    .filter((orderDoc) => !existingOrderIds.has(orderDoc.id))
    .map((orderDoc, index) => {
      const rawData = orderDoc.data();

      const normalized = normalizeOrder(
        {
          ...rawData,
          id: orderDoc.id,
          createdAt: rawData.createdAt ?? MIGRATION_TIMESTAMP,
        },
        101 + index
      );

      return {
        ...rawData,
        ...normalized,
        id: orderDoc.id,
        eventId: LEGACY_EVENT_ID,
        eventName: saleInfo.title || "LOV Plate Sale",
      } as EventOrder;
    });

  // Copy in safe batches below Firestore's 500-write limit.
  for (
    let start = 0;
    start < ordersToCopy.length;
    start += BATCH_LIMIT
  ) {
    const batch = writeBatch(db);

    const chunk = ordersToCopy.slice(
      start,
      start + BATCH_LIMIT
    );

    chunk.forEach((order) => {
      const destinationRef = doc(
        db,
        EVENTS_COLLECTION,
        LEGACY_EVENT_ID,
        "orders",
        order.id
      );

      batch.set(destinationRef, removeUndefined(order));
    });

    await batch.commit();
  }

  // Record migration completion without activating the sale.
  await updateDoc(eventRef, {
    migrationCompletedAt: Date.now(),
    migrationSource: "V2",
    updatedAt: Date.now(),
  });

  return LEGACY_EVENT_ID;
}

export async function previewLegacySaleMigration() {
  const eventRef = doc(db, EVENTS_COLLECTION, LEGACY_EVENT_ID);

  const [menu, saleInfo, legacyOrders, existingEvent] =
    await Promise.all([
      getDoc(doc(db, LEGACY_SETTINGS_COLLECTION, "menu")),
      getDoc(doc(db, LEGACY_SETTINGS_COLLECTION, "saleInfo")),
      getDocs(collection(db, LEGACY_ORDERS_COLLECTION)),
      getDoc(eventRef),
    ]);

  const existingOrders = await getDocs(
    collection(db, EVENTS_COLLECTION, LEGACY_EVENT_ID, "orders")
  );

  const existingOrderIds = new Set(
    existingOrders.docs.map((order) => order.id)
  );

  return {
    ready: menu.exists() && saleInfo.exists(),
    legacyOrderCount: legacyOrders.size,
    alreadyMigratedCount: existingOrders.size,
    remainingToCopy: legacyOrders.docs.filter(
      (order) => !existingOrderIds.has(order.id)
    ).length,
    eventAlreadyExists: existingEvent.exists(),
  };
}
