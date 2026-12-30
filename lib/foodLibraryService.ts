
import {
  addDoc,
  collection,
  getDocs,
  updateDoc,
  deleteDoc,
  doc,
} from "firebase/firestore";

import { db } from "./firebase";
import { FoodLibraryItem } from "./types";
import { FOOD_LIBRARY_COLLECTION } from "./eventFirestore";

const foodLibraryRef = collection(db, FOOD_LIBRARY_COLLECTION);

export async function getFoodLibrary(): Promise<FoodLibraryItem[]> {
  const snapshot = await getDocs(foodLibraryRef);

  return snapshot.docs.map((item) => ({
    ...item.data(),
    id: item.id,
  })) as FoodLibraryItem[];
}

export async function addFoodLibraryItem(
  name: string,
  category: FoodLibraryItem["category"]
): Promise<string> {
  const now = Date.now();

  const result = await addDoc(foodLibraryRef, {
    name: name.trim(),
    category,
    active: true,
    createdAt: now,
    updatedAt: now,
  });

  return result.id;
}

export async function updateFoodLibraryItem(
  itemId: string,
  updates: Partial<Pick<FoodLibraryItem, "name" | "category" | "active">>
): Promise<void> {
  await updateDoc(doc(db, FOOD_LIBRARY_COLLECTION, itemId), {
    ...updates,
    updatedAt: Date.now(),
  });
}

export async function deleteFoodLibraryItem(itemId: string): Promise<void> {
  await deleteDoc(doc(db, FOOD_LIBRARY_COLLECTION, itemId));
}
