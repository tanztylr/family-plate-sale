
import {
  collection,
  doc,
  getDocs,
  query,
  where,
  runTransaction,
} from "firebase/firestore";

import { db } from "./firebase";
import {
  SaleEvent,
  SaleEventStatus,
  MenuData,
  SaleInfo,
} from "./types";

import { EVENTS_COLLECTION } from "./eventFirestore";

// CREATE EVENT
export async function createSaleEvent(
  name: string,
  menu: MenuData,
  saleInfo: SaleInfo,
  status: SaleEventStatus = "draft"
): Promise<string> {
  const eventRef = doc(collection(db, EVENTS_COLLECTION));
  const now = Date.now();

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
    createdAt: now,
    updatedAt: now,
    nextOrderNumber: 101,
  };

  if (status === "active") {
    const activeEvents = await getDocs(
      query(
        collection(db, EVENTS_COLLECTION),
        where("status", "==", "active")
      )
    );

    if (!activeEvents.empty) {
      throw new Error(
        "Another sale is already active. Close it before starting a new sale."
      );
    }
  }

  await runTransaction(db, async (transaction) => {
    transaction.set(eventRef, event);
  });

  return eventRef.id;
}

// GET ALL EVENTS
export async function getSaleEvents(): Promise<SaleEvent[]> {
  const snapshot = await getDocs(
    collection(db, EVENTS_COLLECTION)
  );

  return snapshot.docs
    .map((item) => ({
      ...item.data(),
      id: item.id,
    }) as SaleEvent)
    .sort((a, b) => b.createdAt - a.createdAt);
}

// GET ACTIVE EVENT
export async function getActiveSaleEvent(): Promise<SaleEvent | null> {
  const activeQuery = query(
    collection(db, EVENTS_COLLECTION),
    where("status", "==", "active")
  );

  const snapshot = await getDocs(activeQuery);

  if (snapshot.empty) return null;

  if (snapshot.size > 1) {
    throw new Error(
      "Multiple active sales detected. Resolve the event statuses before continuing."
    );
  }

  return {
    ...snapshot.docs[0].data(),
    id: snapshot.docs[0].id,
  } as SaleEvent;
}

// UPDATE EVENT STATUS
export async function updateSaleEventStatus(
  eventId: string,
  status: SaleEventStatus
): Promise<void> {
  const eventRef = doc(db, EVENTS_COLLECTION, eventId);

  if (status === "active") {
    const activeEvents = await getDocs(
      query(
        collection(db, EVENTS_COLLECTION),
        where("status", "==", "active")
      )
    );

    const anotherActiveEvent = activeEvents.docs.some(
      (item) => item.id !== eventId
    );

    if (anotherActiveEvent) {
      throw new Error(
        "Another sale is already active. Close that sale before activating this one."
      );
    }
  }

  const now = Date.now();

  const updates: Record<string, unknown> = {
    status,
    updatedAt: now,
  };

  if (status === "active") updates.startedAt = now;
  if (status === "closed") updates.closedAt = now;
  if (status === "archived") updates.archivedAt = now;

  await runTransaction(db, async (transaction) => {
    transaction.update(eventRef, updates);
  });
}
