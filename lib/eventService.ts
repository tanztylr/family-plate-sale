
import {
  collection,
  doc,
  getDocs,
  query,
  where,
  writeBatch,
} from "firebase/firestore";

import { db } from "./firebase";
import {
  SaleEvent,
  SaleEventStatus,
  MenuData,
  SaleInfo,
} from "./types";

import {
  EVENTS_COLLECTION,
  FOOD_LIBRARY_COLLECTION,
} from "./eventFirestore";

export async function createSaleEvent(
  name: string,
  menu: MenuData,
  saleInfo: SaleInfo,
  status: SaleEventStatus = "draft"
): Promise<string> {
  const eventRef = doc(collection(db, EVENTS_COLLECTION));

  const event: SaleEvent = {
    id: eventRef.id,
    name: name.trim(),
    status,
    menu: {
      ...menu,
      soldOut: [...menu.soldOut],
      meats: [...menu.meats],
      sides: [...menu.sides],
      breads: [...menu.breads],
      desserts: [...menu.desserts],
      drinks: [...menu.drinks],
      plateOptions: menu.plateOptions.map((tier) => ({ ...tier })),
      pricing: { ...menu.pricing },
    },
    saleInfo: { ...saleInfo },
    createdAt: Date.now(),
    updatedAt: Date.now(),
    nextOrderNumber: 101,
  };

  await writeBatch(db).set(eventRef, event).commit();

  return eventRef.id;
}

export async function getSaleEvents(): Promise<SaleEvent[]> {
  const snapshot = await getDocs(
    collection(db, EVENTS_COLLECTION)
  );

  return snapshot.docs.map((item) => ({
    ...item.data(),
    id: item.id,
  })) as SaleEvent[];
}

export async function getActiveSaleEvent(): Promise<SaleEvent | null> {
  const activeQuery = query(
    collection(db, EVENTS_COLLECTION),
    where("status", "==", "active")
  );

  const snapshot = await getDocs(activeQuery);

  if (snapshot.empty) return null;

  return {
    ...snapshot.docs[0].data(),
    id: snapshot.docs[0].id,
  } as SaleEvent;
}

export async function updateSaleEventStatus(
  eventId: string,
  status: SaleEventStatus
): Promise<void> {
  const eventRef = doc(db, EVENTS_COLLECTION, eventId);

  const updates: Record<string, unknown> = {
    status,
    updatedAt: Date.now(),
  };

  if (status === "active") updates.startedAt = Date.now();
  if (status === "closed") updates.closedAt = Date.now();
  if (status === "archived") updates.archivedAt = Date.now();

  const { updateDoc } = await import("firebase/firestore");

  await updateDoc(eventRef, updates);
}
