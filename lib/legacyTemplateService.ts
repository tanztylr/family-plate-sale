
import { doc, getDoc } from "firebase/firestore";

import { db } from "./firebase";
import { MenuData, SaleInfo } from "./types";

export interface LegacySaleTemplate {
  menu: MenuData;
  saleInfo: SaleInfo;
}

export async function getLegacySaleTemplate(): Promise<LegacySaleTemplate> {
  const [menuSnapshot, saleInfoSnapshot] = await Promise.all([
    getDoc(doc(db, "settings", "menu")),
    getDoc(doc(db, "settings", "saleInfo")),
  ]);

  if (!menuSnapshot.exists() || !saleInfoSnapshot.exists()) {
    throw new Error(
      "The existing V2 menu or sale information could not be found."
    );
  }

  return {
    menu: menuSnapshot.data() as MenuData,
    saleInfo: saleInfoSnapshot.data() as SaleInfo,
  };
}
