/** Diamond Inventory sheet A–AC (formulas S, U, AB, AC computed). */
export interface FaSrDiamondInventory {
  id: string;
  organization_id: string;
  sort_order: number;
  register_date?: string | null;
  goldsmith_date?: string | null;
  item_code?: string | null;
  item_group?: string | null;
  item_type?: string | null;
  item_category?: string | null;
  item_name?: string | null;
  density?: string | null;
  density_prefix?: string | null;
  production_type?: string | null;
  smith_name?: string | null;
  every_long_string_ring?: string | null;
  diamond_qty?: number | null;
  gem_qty?: number | null;
  diamond_carat?: number | null;
  gem_carat?: number | null;
  total_gram?: number | null;
  original_price?: number | null;
  /** Excel S = SUMIFS(GIA Price by Item Code) */
  gia_price?: number | null;
  adjustment?: number | null;
  /** Excel U = R + S + T */
  ready_to_sale_price?: number | null;
  /** Original purchase branch name (frozen on transfer). */
  internal_purchase?: string | null;
  /** Purchase-branch UUID — mirrors internal_purchase. */
  branch_id?: string | null;
  /** Current stock location name (updated on transfer). */
  stock_branch?: string | null;
  /** Current stock-location UUID — mirrors stock_branch. */
  stock_branch_id?: string | null;
  opening_qty?: number | null;
  purchase_qty?: number | null;
  transfer_in_qty?: number | null;
  transfer_out_qty?: number | null;
  out_of_date?: string | null;
  out_qty?: number | null;
  out_type?: string | null;
  /** Excel AB = W + X − Z */
  closing_qty?: number | null;
  /** Excel AC = AB * U */
  closing_amount?: number | null;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
}

export type FaSrDiamondInventoryInput = Omit<
  FaSrDiamondInventory,
  | "id"
  | "organization_id"
  | "gia_price"
  | "ready_to_sale_price"
  | "closing_qty"
  | "closing_amount"
  | "created_at"
  | "updated_at"
>;

export interface FaSrInventoryTransferInput {
  destination_branch_id?: string | null;
  destination_branch?: string | null;
  movement_date?: string | null;
  reference_no?: string | null;
  notes?: string | null;
}

export interface FaSrInventorySaleInput {
  movement_date?: string | null;
  out_type?: string | null;
  reference_no?: string | null;
  notes?: string | null;
}

export interface FaSrStockMovement {
  id: string;
  inventory_id?: string | null;
  item_code: string;
  branch?: string | null;
  branch_id?: string | null;
  movement_type: "purchase" | "sale" | "transfer_out" | "transfer_in" | "adjustment" | "opening_balance" | string;
  quantity: number;
  transfer_group?: string | null;
  movement_date?: string | null;
  reference_no?: string | null;
  notes?: string | null;
  meta?: Record<string, unknown> | null;
  created_at?: string;
}

export type FaSrDiamondStockTransferItemStatus =
  | "in_stock"
  | "sold_out"
  | "deleted";

export interface FaSrDiamondStockTransfer {
  transfer_group: string;
  movement_date?: string | null;
  item_code: string;
  quantity: number;
  from_branch?: string | null;
  to_branch?: string | null;
  from_branch_id?: string | null;
  to_branch_id?: string | null;
  reference_no?: string | null;
  notes?: string | null;
  created_at?: string | null;
  /** Current stock state of the item code after transfers/sales/deletes. */
  item_status?: FaSrDiamondStockTransferItemStatus;
}

export type FaSrPlatinumStockTransferItemStatus =
  | "in_stock"
  | "sold_out"
  | "deleted";

export interface FaSrPlatinumStockTransfer {
  transfer_group: string;
  movement_date?: string | null;
  item_code: string;
  quantity: number;
  from_branch?: string | null;
  to_branch?: string | null;
  from_branch_id?: string | null;
  to_branch_id?: string | null;
  reference_no?: string | null;
  notes?: string | null;
  created_at?: string | null;
  /** Current stock state of the item code after transfers/sales/deletes. */
  item_status?: FaSrPlatinumStockTransferItemStatus;
}

export interface FaSrDiamondInventoryLookup {
  item_code: string;
  found_in_item_master?: boolean;
  item_group?: string | null;
  item_type?: string | null;
  item_category?: string | null;
  item_name?: string | null;
  density?: string | null;
  density_prefix?: string | null;
  production_type?: string | null;
  smith_name?: string | null;
  every_long_string_ring?: string | null;
  diamond_qty?: number | null;
  gem_qty?: number | null;
  diamond_carat?: number | null;
  gem_carat?: number | null;
  total_gram?: number | null;
  original_price?: number | null;
  gia_price?: number | null;
  adjustment?: number | null;
}

export type FaSrAccountingMasterKind = "chart-of-accounts" | "bank-accounts";

export interface FaSrChartOfAccountInput {
  dr_cr: string;
  statement: string;
  account_type: string;
  account_id: string;
  account_name: string;
  cash_flow?: string | null;
  remark?: string | null;
}

export interface FaSrBankAccountInput {
  bank_code: string;
  bank_name: string;
  holder_name: string;
  account_no?: string | null;
  remark?: string | null;
}

export type FaSrAccountingMasterInput = Partial<FaSrChartOfAccountInput & FaSrBankAccountInput>;

export type FaSrAccountingMaster = FaSrAccountingMasterInput & {
  id: string;
  organization_id: string;
  sort_order: number;
  created_at?: string;
  updated_at?: string;
};

export interface FaSrBranch {
  id: string;
  organization_id: string;
  code?: string | null;
  name: string;
  mtl_shop_no?: string | null;
  address?: string | null;
  township?: string | null;
  license_form_1a?: string | null;
  license_form_2a?: string | null;
  license_form_4a?: string | null;
  is_head_office?: boolean;
  status?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface FaSrBranchInput {
  name: string;
  mtl_shop_no: string;
  address: string;
  township: string;
  license_form_1a?: string | null;
  license_form_2a?: string | null;
  license_form_4a?: string | null;
}

export interface FaSrItemCategory {
  id: string;
  organization_id: string;
  name: string;
  created_at?: string;
  updated_at?: string;
}

export interface FaSrItemCategoryInput {
  name: string;
}

export interface FaSrItemType {
  id: string;
  organization_id: string;
  name: string;
  created_at?: string;
  updated_at?: string;
}

export interface FaSrItemTypeInput {
  name: string;
}

export interface FaSrItemGroup {
  id: string;
  organization_id: string;
  name: string;
  created_at?: string;
  updated_at?: string;
}

export interface FaSrItemGroupInput {
  name: string;
}

/** Item Master — identity + physical specs keyed by unique item_code */
export interface FaSrItemMaster {
  id: string;
  organization_id: string;
  item_code: string;
  item_group?: string | null;
  item_type?: string | null;
  item_category?: string | null;
  item_name?: string | null;
  density?: string | null;
  density_prefix?: string | null;
  production_type?: string | null;
  smith_name?: string | null;
  every_long_string_ring?: string | null;
  dia_qty?: number | null;
  gems_qty?: number | null;
  diamond_carat?: number | null;
  gems_carat?: number | null;
  total_gram?: number | null;
  /** Excel Original Price → GIA ဘေးစိန်ဖိုး */
  original_price?: number | null;
  /** Diamond Adjustment Original Amount */
  ready_to_sale_price?: number | null;
  created_at?: string;
  updated_at?: string;
}

export type FaSrItemMasterInput = Omit<
  FaSrItemMaster,
  "id" | "organization_id" | "created_at" | "updated_at"
>;

export interface FaSrProductionType {
  id: string;
  organization_id: string;
  name: string;
  created_at?: string;
  updated_at?: string;
}

export interface FaSrProductionTypeInput {
  name: string;
}

export interface FaSrColorType {
  id: string;
  organization_id: string;
  name: string;
  created_at?: string;
  updated_at?: string;
}

export interface FaSrColorTypeInput {
  name: string;
}

export interface FaSrDensity {
  id: string;
  organization_id: string;
  name: string;
  prefix: string;
  created_at?: string;
  updated_at?: string;
}

export interface FaSrDensityInput {
  name: string;
  prefix: string;
}

/** Excel GIA Detail — lookup from Diamond Inventory by Item Code */
export interface FaSrGiaPriceLookup {
  item_code: string;
  item_category?: string | null;
  total_gram?: number | null;
  side_diamond_value?: number | null;
}

export interface FaSrGiaPriceCard {
  id?: string;
  sort_order?: number;
  gia_card_qty?: number | null;
  gia_date?: string | null;
  gia_report_number?: string | null;
  carat_weight?: number | null;
  colour_grade?: string | null;
  clarity_grade?: string | null;
  cut_grade?: string | null;
  rapaport_dia_price?: number | null;
  dollar_price?: number | null;
  pe16_price?: number | null;
  gold_value_minus?: number | null;
  other_plus?: number | null;
  /** Excel F = TotalGram / cardCount */
  gram?: number | null;
  /** Excel O = N * 100 */
  dia_price_calculate?: number | null;
  /** Excel Q = J * O * P */
  gia_diamond_value?: number | null;
  /** Excel R = J / 5 */
  diamond_gram?: number | null;
  /** Excel S = F − R */
  gold_gram?: number | null;
  /** Excel U = (T / 20) * 16 */
  pe12_price?: number | null;
  /** Excel V = U / 16.329 */
  gram_price?: number | null;
  /** Excel W = S * V */
  gold_value?: number | null;
}

export interface FaSrGiaPrice {
  id: string;
  organization_id: string;
  sort_order: number;
  register_date?: string | null;
  item_code?: string | null;
  item_category?: string | null;
  qty?: number | null;
  total_gram?: number | null;
  side_diamond_value?: number | null;
  cards: FaSrGiaPriceCard[];
  /**
   * Excel AA = Σ(Q + W − X + Z); X = −W so gold is applied twice via W − X.
   * ဘေးစိန်ဖိုး (Y) is display-only, not in Price.
   * Diamond Inventory GIA Price = SUMIFS of this field by Item Code.
   */
  price?: number | null;
  created_at?: string;
  updated_at?: string;
}

export type FaSrGiaPriceInput = {
  sort_order?: number;
  register_date?: string | null;
  item_code?: string | null;
  item_category?: string | null;
  qty?: number | null;
  total_gram?: number | null;
  side_diamond_value?: number | null;
  cards: Array<
    Omit<
      FaSrGiaPriceCard,
      | "gram"
      | "dia_price_calculate"
      | "gia_diamond_value"
      | "diamond_gram"
      | "gold_gram"
      | "pe12_price"
      | "gram_price"
      | "gold_value"
    >
  >;
};

export interface FaSrAdjustmentStockRow {
  id: string;
  branch: string;
  /** Live computed Ready to Sale on the bound inventory row. */
  ready_to_sale_price?: number | null;
}

export interface FaSrAdjustmentInventoryRef {
  id: string;
  internal_purchase?: string | null;
  stock_branch?: string | null;
}

export interface FaSrDiamondAdjustmentLookup {
  rows?: FaSrAdjustmentStockRow[];
  item_code: string;
  item_category?: string | null;
  original_diamond_qty?: number | null;
  original_gem_qty?: number | null;
  original_diamond_carat?: number | null;
  original_gem_carat?: number | null;
  original_total_gram?: number | null;
  original_amount?: number | null;
}

export interface FaSrDiamondAdjustment {
  id: string;
  organization_id: string;
  sort_order: number;
  adjustment_date?: string | null;
  repair_invoice?: string | null;
  item_code?: string | null;
  inventory_id?: string | null;
  inventory?: FaSrAdjustmentInventoryRef | null;
  item_category?: string | null;
  original_diamond_qty?: number | null;
  original_gem_qty?: number | null;
  original_diamond_carat?: number | null;
  original_gem_carat?: number | null;
  original_total_gram?: number | null;
  original_amount?: number | null;
  finish_diamond_qty?: number | null;
  finish_gem_qty?: number | null;
  finish_diamond_carat?: number | null;
  finish_gem_carat?: number | null;
  finish_total_gram?: number | null;
  finish_amount?: number | null;
  remark?: string | null;
  /** Excel Q = K - E */
  adj_diamond_qty?: number | null;
  /** Excel R = L - F */
  adj_gem_qty?: number | null;
  /** Excel S = M - G */
  adj_diamond_carat?: number | null;
  /** Excel T = N - H */
  adj_gem_carat?: number | null;
  /** Excel U = O - I */
  adj_total_gram?: number | null;
  /** Excel V = P - J */
  adj_amount?: number | null;
  created_at?: string;
  updated_at?: string;
}

export type FaSrDiamondAdjustmentInput = Omit<
  FaSrDiamondAdjustment,
  | "id"
  | "organization_id"
  | "adj_diamond_qty"
  | "adj_gem_qty"
  | "adj_diamond_carat"
  | "adj_gem_carat"
  | "adj_total_gram"
  | "adj_amount"
  | "created_at"
  | "updated_at"
>;

/** Platinum Inventory sheet A–Z (formulas P, R, Y, Z computed). */
export interface FaSrPlatinumInventory {
  id: string;
  organization_id: string;
  sort_order: number;
  register_date?: string | null;
  goldsmith_date?: string | null;
  item_code?: string | null;
  item_group?: string | null;
  item_type?: string | null;
  item_category?: string | null;
  item_name?: string | null;
  density?: string | null;
  density_prefix?: string | null;
  production_type?: string | null;
  smith_name?: string | null;
  colour_type?: string | null;
  every_long_string_ring?: string | null;
  original_gram?: number | null;
  adjustment_gram?: number | null;
  /** Excel P = N + O */
  ready_to_sale_gram?: number | null;
  gram_price?: number | null;
  /** Excel R = Q * N */
  purchase_amount?: number | null;
  /** Original purchase branch name (frozen on transfer). */
  internal_purchase?: string | null;
  /** Purchase-branch UUID — mirrors internal_purchase. */
  branch_id?: string | null;
  /** Current stock location name (updated on transfer). */
  stock_branch?: string | null;
  /** Current stock-location UUID — mirrors stock_branch. */
  stock_branch_id?: string | null;
  opening_qty?: number | null;
  purchase_qty?: number | null;
  transfer_in_qty?: number | null;
  transfer_out_qty?: number | null;
  out_of_date?: string | null;
  out_qty?: number | null;
  out_type?: string | null;
  /** Excel Y = T + U − W */
  closing_qty?: number | null;
  /** Excel Z = Y * P */
  closing_gram?: number | null;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
}

export type FaSrPlatinumInventoryInput = Omit<
  FaSrPlatinumInventory,
  | "id"
  | "organization_id"
  | "ready_to_sale_gram"
  | "purchase_amount"
  | "closing_qty"
  | "closing_gram"
  | "created_at"
  | "updated_at"
>;

export interface FaSrPlatinumInventoryLookup {
  item_code: string;
  found_in_item_master?: boolean;
  item_group?: string | null;
  item_type?: string | null;
  item_category?: string | null;
  item_name?: string | null;
  density?: string | null;
  density_prefix?: string | null;
  production_type?: string | null;
  smith_name?: string | null;
  colour_type?: string | null;
  every_long_string_ring?: string | null;
  original_gram?: number | null;
  adjustment_gram?: number | null;
}

export interface FaSrPlatinumAdjustmentLookup {
  rows?: FaSrAdjustmentStockRow[];
  item_code: string;
  item_category?: string | null;
  original_gram?: number | null;
}

export interface FaSrPlatinumAdjustment {
  id: string;
  organization_id: string;
  sort_order: number;
  adjustment_date?: string | null;
  repair_invoice?: string | null;
  item_code?: string | null;
  inventory_id?: string | null;
  inventory?: FaSrAdjustmentInventoryRef | null;
  item_category?: string | null;
  original_gram?: number | null;
  finish_gram?: number | null;
  /** Excel G = F − E */
  adj_gram?: number | null;
  remark?: string | null;
  created_at?: string;
  updated_at?: string;
}

export type FaSrPlatinumAdjustmentInput = Omit<
  FaSrPlatinumAdjustment,
  | "id"
  | "organization_id"
  | "adj_gram"
  | "created_at"
  | "updated_at"
>;

export type FaSrGoldStockTransferItemStatus =
  | "in_stock"
  | "sold_out"
  | "deleted";

export interface FaSrGoldStockTransfer {
  transfer_group: string;
  movement_date?: string | null;
  item_code: string;
  quantity: number;
  from_branch?: string | null;
  to_branch?: string | null;
  from_branch_id?: string | null;
  to_branch_id?: string | null;
  reference_no?: string | null;
  notes?: string | null;
  created_at?: string | null;
  /** Current stock state of the item code after transfers/sales/deletes. */
  item_status?: FaSrGoldStockTransferItemStatus;
}

export interface FaSrGoldInventory {
  id: string;
  organization_id: string;
  sort_order: number;
  register_date?: string | null;
  goldsmith_date?: string | null;
  item_code?: string | null;
  item_group?: string | null;
  item_type?: string | null;
  item_category?: string | null;
  item_name?: string | null;
  density?: string | null;
  density_prefix?: string | null;
  production_type?: string | null;
  smith_name?: string | null;
  colour_type?: string | null;
  every_long_string_ring?: string | null;
  // Original weight inputs (kyat/pe/ywe) + computed gram
  original_kyat?: number | null;
  original_pe?: number | null;
  original_ywe?: number | null;
  /** Computed = ((((ywe/8)+pe)/16)+kyat)*16.329 */
  original_gram?: number | null;
  // Adjustment weight: gram input (signed) + computed kyat/pe/ywe
  adjustment_gram?: number | null;
  /** Latest Gold Adjustment record driving adjustment_gram (for deep-link). */
  adjustment_id?: string | null;
  adj_kyat?: number | null;
  adj_pe?: number | null;
  adj_ywe?: number | null;
  // Update weight = Original + Adjustment (computed)
  update_kyat?: number | null;
  update_pe?: number | null;
  update_ywe?: number | null;
  update_gram?: number | null;
  // ပန်းတိမ် wastage
  pan_theim_kyat?: number | null;
  pan_theim_pe?: number | null;
  pan_theim_ywe?: number | null;
  pan_theim_gram?: number | null;
  // လက္ကား wastage
  let_khar_kyat?: number | null;
  let_khar_pe?: number | null;
  let_khar_ywe?: number | null;
  let_khar_gram?: number | null;
  // လက်လီ wastage
  let_lee_kyat?: number | null;
  let_lee_pe?: number | null;
  let_lee_ywe?: number | null;
  let_lee_gram?: number | null;
  // လက်ခ fees
  pan_theim_fee?: number | null;
  let_khar_fee?: number | null;
  let_lee_fee?: number | null;
  // Gem / plate charges
  gem_opening?: number | null;
  gem_amount?: number | null;
  plate_fee?: number | null;
  gold_price?: number | null;
  /** Computed = originalKyat*price + panTheimKyat*price + panTheimFee + gem + plate */
  purchase_amount?: number | null;
  /** Original purchase branch name (frozen on transfer). */
  internal_purchase?: string | null;
  /** Purchase-branch UUID — mirrors internal_purchase. */
  branch_id?: string | null;
  /** Current stock location name (updated on transfer). */
  stock_branch?: string | null;
  /** Current stock-location UUID — mirrors stock_branch. */
  stock_branch_id?: string | null;
  opening_qty?: number | null;
  purchase_qty?: number | null;
  transfer_in_qty?: number | null;
  transfer_out_qty?: number | null;
  out_of_date?: string | null;
  out_qty?: number | null;
  out_type?: string | null;
  /** Computed = opening + purchase − out */
  closing_qty?: number | null;
  /** Computed = closing_qty * update_gram */
  closing_gram?: number | null;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
}

export type FaSrGoldInventoryInput = Omit<
  FaSrGoldInventory,
  | "id"
  | "organization_id"
  | "original_gram"
  | "adj_kyat"
  | "adj_pe"
  | "adj_ywe"
  | "update_kyat"
  | "update_pe"
  | "update_ywe"
  | "update_gram"
  | "pan_theim_gram"
  | "let_khar_gram"
  | "let_lee_gram"
  | "purchase_amount"
  | "closing_qty"
  | "closing_gram"
  | "created_at"
  | "updated_at"
>;

export interface FaSrGoldInventoryLookup {
  item_code: string;
  found_in_item_master?: boolean;
  item_group?: string | null;
  item_type?: string | null;
  item_category?: string | null;
  item_name?: string | null;
  density?: string | null;
  density_prefix?: string | null;
  production_type?: string | null;
  smith_name?: string | null;
  colour_type?: string | null;
  every_long_string_ring?: string | null;
  original_kyat?: number | null;
  original_pe?: number | null;
  original_ywe?: number | null;
  adjustment_gram?: number | null;
  adjustment_id?: string | null;
}

export interface FaSrGoldAdjustmentLookup {
  rows?: FaSrAdjustmentStockRow[];
  item_code: string;
  item_category?: string | null;
  original_kyat?: number | null;
  original_pe?: number | null;
  original_ywe?: number | null;
}

export interface FaSrGoldAdjustment {
  id: string;
  organization_id: string;
  sort_order: number;
  adjustment_date?: string | null;
  repair_invoice?: string | null;
  item_code?: string | null;
  inventory_id?: string | null;
  inventory?: FaSrAdjustmentInventoryRef | null;
  item_category?: string | null;
  original_kyat?: number | null;
  original_pe?: number | null;
  original_ywe?: number | null;
  original_gram?: number | null;
  finish_kyat?: number | null;
  finish_pe?: number | null;
  finish_ywe?: number | null;
  finish_gram?: number | null;
  /** Finish − Original */
  adj_gram?: number | null;
  adj_kyat?: number | null;
  adj_pe?: number | null;
  adj_ywe?: number | null;
  remark?: string | null;
  created_at?: string;
  updated_at?: string;
}

export type FaSrGoldAdjustmentInput = Omit<
  FaSrGoldAdjustment,
  | "id"
  | "organization_id"
  | "original_gram"
  | "finish_gram"
  | "adj_gram"
  | "adj_kyat"
  | "adj_pe"
  | "adj_ywe"
  | "created_at"
  | "updated_at"
>;

export type FaSrLookupKind = "transaction-types";

export interface FaSrSmithName {
  id: string;
  organization_id: string;
  name: string;
  phone_number?: string | null;
  address?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface FaSrSmithNameInput {
  name: string;
  phone_number?: string | null;
  address?: string | null;
}

export interface FaSrMasterLookup {
  id: string;
  organization_id: string;
  kind: "transaction_type";
  code: string;
  name: string;
  name_en?: string | null;
  sort_order: number;
  status: "active" | "inactive" | string;
  created_at?: string;
  updated_at?: string;
}

export interface FaSrMasterLookupInput {
  code: string;
  name: string;
  name_en?: string | null;
  sort_order: number;
  status: "active" | "inactive";
}
export type FaSrSalesInvoiceStatus = "draft" | "issued" | "paid" | "cancelled" | "void";

export type FaSrInvoiceMetal = "diamond" | "gold" | "platinum" | "gold-nk" | "gold-ac" | "accessories";

export type FaSrInvoiceChannel = "online" | "offline";

export type FaSrSaleType = "normal" | "promotion" | "exchange" | "sale";

/** အကြောင်းအရာ row — % values for ပစ္စည်းအလဲ / ပစ္စည်းအရောင်း + remark. */
export interface FaSrSaleReasonRow {
  on?: boolean;
  exchange_pct?: number | null;
  sale_pct?: number | null;
  remark?: string | null;
}

export interface FaSrSaleReason {
  normal?: FaSrSaleReasonRow;
  promotion?: FaSrSaleReasonRow;
}

export interface FaSrSalesInvoicePayment {
  id?: string;
  /** Set when paid_type = "Advance" — links to the redeemed voucher. */
  sale_advance_voucher_id?: string | null;
  /** Eager-loaded voucher stub so the voucher_no shows even after it's fully used. */
  sale_advance_voucher?: { id: string; voucher_no: string | null } | null;
  account_id: string | null;
  account_name: string | null;
  paid_type: string | null;
  bank_code: string | null;
  bank_name: string | null;
  holder_name: string | null;
  bank_account: string | null;
  receipt: number | null;
  payment: number | null;
  remark: string | null;
}

export interface FaSrSalesInvoice {
  id: string;
  organization_id: string;
  invoice_no: string;
  branch_id: string | null;
  branch_name?: string | null;
  invoice_date: string;
  channel: FaSrInvoiceChannel;
  book_type: string | null;
  metal_type: FaSrInvoiceMetal;
  customer_name: string | null;
  customer_phone: string | null;
  nrc_no: string | null;
  township: string | null;
  state_region: string | null;
  address: string | null;
  inventory_id: string | null;
  item_code: string | null;
  display_label?: string | null;
  item_category: string | null;
  item_name: string | null;
  density: string | null;
  density_prefix?: string | null;
  production_type: string | null;
  goldsmith_date: string | null;
  descriptions: string | null;
  item_kyat: number | null;
  item_pe: number | null;
  item_ywe: number | null;
  item_gram: number | null;
  wastage_kyat: number | null;
  wastage_pe: number | null;
  wastage_ywe: number | null;
  wastage_gram: number | null;
  fee_other_amount: number | null;
  item_weight_update: number | null;
  let_khar_wastage: number | null;
  let_lee_wastage: number | null;
  let_khar_fee: number | null;
  let_lee_fee: number | null;
  kyauk_value: number | null;
  nari_diamond_value: number | null;
  pe16_price: number | null;
  item_total_amount: number | null;
  pe1_gram_price: number | null;
  ready_to_sale_gram: number | null;
  ready_to_sale_amount: number | null;
  diamond_qty: number | null;
  gem_qty: number | null;
  diamond_carat: number | null;
  gem_carat: number | null;
  item_total_gram: number | null;
  ready_to_sale_price: number | null;
  w_diamond_gold_gram: number | null;
  w_diamond_gram: number | null;
  w_gold_gram: number | null;
  w_deduction_gram: number | null;
  w_total_gram: number | null;
  gold_rate: number | null;
  gold_price?: number | null;
  diamond_cost_calc: number | null;
  service_cost_calc: number | null;
  tax_percent: number | null;
  gold_cost_voucher: number | null;
  diamond_cost_voucher: number | null;
  item_value_voucher: number | null;
  deduction_cost_voucher: number | null;
  service_cost_voucher: number | null;
  tax_voucher: number | null;
  total_due_voucher: number | null;
  sale_amount: number | null;
  discount_amount: number | null;
  discount_percent: number | null;
  cashier_name: string | null;
  branch_manager_name: string | null;
  sale_name: string | null;
  operation_group: string | null;
  sale_type: FaSrSaleType | null;
  sale_reason: FaSrSaleReason | null;
  grand_receipt: number;
  grand_payment: number;
  net_receipt_amount: number;
  total_amount: number;
  status: FaSrSalesInvoiceStatus;
  notes: string | null;
  created_by: string | null;
  payments?: FaSrSalesInvoicePayment[];
  accessory_lines?: FaSrAccessoryInvoiceLine[];
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
}

export interface FaSrSalesInvoiceInput {
  invoice_no: string;
  branch_id?: string | null;
  invoice_date: string;
  channel?: FaSrInvoiceChannel;
  book_type?: string | null;
  metal_type?: FaSrInvoiceMetal;
  customer_name?: string | null;
  customer_phone?: string | null;
  nrc_no?: string | null;
  township?: string | null;
  state_region?: string | null;
  address?: string | null;
  inventory_id?: string | null;
  item_code?: string | null;
  display_label?: string | null;
  item_category?: string | null;
  item_name?: string | null;
  density?: string | null;
  density_prefix?: string | null;
  production_type?: string | null;
  goldsmith_date?: string | null;
  descriptions?: string | null;
  item_kyat?: number | null;
  item_pe?: number | null;
  item_ywe?: number | null;
  item_gram?: number | null;
  wastage_kyat?: number | null;
  wastage_pe?: number | null;
  wastage_ywe?: number | null;
  wastage_gram?: number | null;
  fee_other_amount?: number | null;
  item_weight_update?: number | null;
  let_khar_wastage?: number | null;
  let_lee_wastage?: number | null;
  let_khar_fee?: number | null;
  let_lee_fee?: number | null;
  kyauk_value?: number | null;
  nari_diamond_value?: number | null;
  pe16_price?: number | null;
  item_total_amount?: number | null;
  pe1_gram_price?: number | null;
  ready_to_sale_gram?: number | null;
  ready_to_sale_amount?: number | null;
  diamond_qty?: number | null;
  gem_qty?: number | null;
  diamond_carat?: number | null;
  gem_carat?: number | null;
  item_total_gram?: number | null;
  ready_to_sale_price?: number | null;
  w_diamond_gold_gram?: number | null;
  w_diamond_gram?: number | null;
  w_gold_gram?: number | null;
  w_deduction_gram?: number | null;
  w_total_gram?: number | null;
  gold_rate?: number | null;
  gold_price?: number | null;
  diamond_cost_calc?: number | null;
  service_cost_calc?: number | null;
  tax_percent?: number | null;
  gold_cost_voucher?: number | null;
  diamond_cost_voucher?: number | null;
  item_value_voucher?: number | null;
  deduction_cost_voucher?: number | null;
  service_cost_voucher?: number | null;
  tax_voucher?: number | null;
  total_due_voucher?: number | null;
  sale_amount?: number | null;
  discount_amount?: number | null;
  discount_percent?: number | null;
  cashier_name?: string | null;
  branch_manager_name?: string | null;
  sale_name?: string | null;
  operation_group?: string | null;
  sale_type?: FaSrSaleType | null;
  sale_reason?: FaSrSaleReason | null;
  status?: FaSrSalesInvoiceStatus;
  notes?: string | null;
  payments?: FaSrSalesInvoicePayment[];
  lines?: FaSrAccessoryInvoiceLineInput[];
}

export interface FaSrSalesInvoiceSummary {
  total_vouchers: number;
  total_sale_amount: number;
  net_receipt_amount: number;
}

export interface FaSrSaleItemLookup {
  inventory_id: string;
  item_code: string | null;
  item_category: string | null;
  item_name: string | null;
  density: string | null;
  production_type: string | null;
  goldsmith_date: string | null;
  diamond_qty: number | null;
  gem_qty: number | null;
  diamond_carat: number | null;
  gem_carat: number | null;
  total_gram: number | null;
  ready_to_sale_price: number | null;
  branch_id: string | null;
  stock_branch: string | null;
  // metal-specific lookup extras (gold / platinum item blocks)
  item_kyat?: number | null;
  item_pe?: number | null;
  item_ywe?: number | null;
  wastage_kyat?: number | null;
  wastage_pe?: number | null;
  wastage_ywe?: number | null;
  w_gold_gram?: number | null;
  w_deduction_gram?: number | null;
  density_prefix?: string | null;
  gold_rate?: number | null;
  gold_price?: number | null;
  display_label?: string | null;
  fee_other_amount?: number | null;
  let_khar_wastage?: number | null;
  let_lee_wastage?: number | null;
  let_khar_fee?: number | null;
  let_lee_fee?: number | null;
  ready_to_sale_gram?: number | null;
  pe1_gram_price?: number | null;
}

export type FaSrPurchaseMode = "Return" | "Return Old" | "Repurchase";
export type FaSrPurchaseJewelleryType = "Diamond" | "Platinum" | "Gold" | "AC Gold" | "Shan Shan NK";

export interface FaSrPurchaseVoucherPayment {
  id?: string;
  coa_id: string | null;
  coa_name: string | null;
  paid_type: string | null;
  bank_code: string | null;
  bank_name: string | null;
  holder_name: string | null;
  bank_account: string | null;
  receipt_amount: number | null;
  payment_amount: number | null;
  remark: string | null;
  book_type: string | null;
}

export interface FaSrPurchaseVoucher {
  id: string;
  organization_id: string;
  jewellery_type: FaSrPurchaseJewelleryType;
  purchase_mode: FaSrPurchaseMode;
  purchase_type: string | null;
  exchange_action: string | null;
  branch_id: string | null;
  branch_name?: string | null;
  branch_label?: string | null;
  voucher_no: string;
  voucher_date: string;
  online_offline: string | null;
  sale_invoice_number: string | null;
  sale_invoice_date: string | null;
  customer_name: string | null;
  nrc_no: string | null;
  phone_no: string | null;
  township: string | null;
  state_region: string | null;
  address: string | null;
  item_code: string | null;
  item_category: string | null;
  density: string | null;
  payload: Record<string, unknown> | null;
  total_due_voucher: number;
  difference_amount: number;
  net_payable_voucher: number;
  pay_amount: number | null;
  adjustment_amount: number;
  net_payment_amount: number;
  check_amount: number;
  grand_total_receipt: number;
  grand_total_payment: number;
  net_paid_amount: number;
  cashier_name: string | null;
  branch_manager_name: string | null;
  sale_name: string | null;
  operation_group: string | null;
  restock_to_inventory: boolean;
  status: string;
  notes: string | null;
  created_by: string | null;
  payments?: FaSrPurchaseVoucherPayment[];
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
}

export type FaSrPurchaseVoucherInput = Omit<
  FaSrPurchaseVoucher,
  "id" | "organization_id" | "created_at" | "updated_at" | "deleted_at" | "created_by" | "status" | "voucher_no"
> & { voucher_no?: string | null; status?: string };

export interface FaSrPurchaseInvoiceLookup {
  invoice_no: string;
  invoice_date: string | null;
  branch_id: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  nrc_no: string | null;
  township: string | null;
  state_region: string | null;
  address: string | null;
  item_code: string | null;
  item_category: string | null;
  item_name: string | null;
  item_group?: string | null;
  metal_type?: string | null;
  jewellery_type?: string | null;
  density: string | null;
  diamond_qty: number | null;
  gem_qty: number | null;
  diamond_carat: number | null;
  gem_carat: number | null;
  item_total_gram: number | null;
  ready_to_sale_gram: number | null;
  pe1_gram_price: number | null;
  item_kyat: number | null;
  item_pe: number | null;
  item_ywe: number | null;
  wastage_kyat: number | null;
  wastage_pe: number | null;
  wastage_ywe: number | null;
  let_khar_fee: number | null;
  fee_other_amount: number | null;
  gold_rate: number | null;
  sale_amount: number | null;
  w_diamond_gram?: number | null;
  w_gold_gram?: number | null;
  w_deduction_gram?: number | null;
  w_diamond_gold_gram?: number | null;
  w_total_gram?: number | null;
  ready_to_sale_price?: number | null;
  sale_reason: FaSrSaleReason | null;
  cashier_name?: string | null;
  branch_manager_name?: string | null;
  sale_name?: string | null;
}

/** Normalized HR employee row from GET /fa-sr/employees/lookup. */
export interface FaSrEmployeeLookup {
  employee_code: string;
  name: string;
  employee_status: string | null;
  department_code: string | null;
  rank_code: string | null;
  position: string | null;
  branch: string | null;
  join_date: string | null;
}

/* ---------- Accounting Management (ledger books) ---------- */

export type FaSrLedgerBookType = "cash_book" | "director_office_book";

export interface FaSrLedgerEntry {
  id: string;
  book_type: FaSrLedgerBookType;
  source_type: "sale_invoice" | "manual" | string;
  source_id: string | null;
  sale_invoice_payment_id: string | null;
  entry_date: string | null;
  branch_id: string | null;
  branch_name?: string | null;
  voucher_no: string | null;
  product_code_ref: string | null;
  customer_name: string | null;
  descriptions: string | null;
  coa_id: string | null;
  coa_name: string | null;
  method: "Cash" | "Bank" | null;
  bank_code: string | null;
  bank_name: string | null;
  holder_name: string | null;
  bank_account: string | null;
  receipt_amount: number;
  payment_amount: number;
  transaction_type: string | null;
  for_cash_flow: boolean;
  remark: string | null;
  /** Running balance after this row (index response only). */
  balance?: number;
}

export interface FaSrLedgerGroup {
  date: string;
  daily_opening: number;
  daily_closing: number;
  entries: FaSrLedgerEntry[];
}

export interface FaSrLedgerRegister {
  book_type: FaSrLedgerBookType;
  count: number;
  summary: {
    opening_balance: number;
    total_receipt: number;
    total_payment: number;
    closing_balance: number;
  };
  groups: FaSrLedgerGroup[];
}

export interface FaSrLedgerEntryInput {
  book_type: FaSrLedgerBookType;
  entry_date: string;
  branch_id?: string | null;
  voucher_no?: string | null;
  product_code_ref?: string | null;
  customer_name?: string | null;
  descriptions?: string | null;
  coa_id?: string | null;
  coa_name?: string | null;
  method?: "Cash" | "Bank" | null;
  bank_code?: string | null;
  bank_name?: string | null;
  holder_name?: string | null;
  bank_account?: string | null;
  receipt_amount?: number | null;
  payment_amount?: number | null;
  transaction_type?: string | null;
  for_cash_flow?: boolean;
  remark?: string | null;
}

/* ---------- Opening Balance ---------- */

export type FaSrOpeningBalance = FaSrLedgerEntry & {
  created_at?: string;
  updated_at?: string;
};

export interface FaSrOpeningBalanceList {
  count: number;
  summary: {
    total_receipt: number;
    total_payment: number;
    net: number;
  };
  rows: FaSrOpeningBalance[];
}

export type FaSrOpeningStockMetal =
  | "diamond"
  | "platinum"
  | "gold"
  | "gold-ac"
  | "gold-nk"
  | "accessories";

export interface FaSrOpeningStockRow {
  id: string;
  metal: FaSrOpeningStockMetal;
  item_code: string | null;
  item_name: string | null;
  branch_id: string | null;
  branch_name: string | null;
  opening_qty: number;
  weight: number | null;
  closing_qty: number | null;
  can_delete: boolean;
}

export interface FaSrOpeningStockList {
  metal: FaSrOpeningStockMetal;
  branch_required: boolean;
  rows: FaSrOpeningStockRow[];
  summary: {
    items: number;
    opening_qty: number;
  };
}

export interface FaSrOpeningStockInput {
  metal: FaSrOpeningStockMetal;
  item_code?: string | null;
  item_name?: string | null;
  branch_id: string;
  opening_qty: number;
  weight?: number | null;
  opening_date?: string | null;
}

export interface FaSrOpeningAdvance {
  id: string;
  book_target: FaSrLedgerBookType;
  book_type: string;
  branch_id: string | null;
  branch_name?: string | null;
  advance_date: string | null;
  advance_vr: string;
  name: string;
  descriptions: string | null;
  advance_amount: number;
  receipt_amount: number;
  balance: number;
  due_date: string | null;
  remark: string | null;
  status: string;
  is_opening: boolean;
}

export interface FaSrOpeningAdvanceList {
  rows: FaSrOpeningAdvance[];
  summary: {
    count: number;
    total_amount: number;
    total_balance: number;
  };
}

export interface FaSrOpeningAdvanceInput {
  book_target: FaSrLedgerBookType;
  branch_id: string;
  advance_date: string;
  name: string;
  amount: number;
  due_date?: string | null;
  descriptions?: string | null;
  remark?: string | null;
}

export interface FaSrOpeningSaleAdvance {
  id: string;
  voucher_no: string;
  coa_id: "2003" | "2037";
  book_target: FaSrLedgerBookType;
  jewellery_type: FaSrJewelleryType;
  entry_date: string;
  branch_id: string | null;
  branch_name?: string | null;
  customer_name: string | null;
  phone: string | null;
  total_receipt_amount: number;
  used_amount: number;
  refund_amount: number;
  balance_amount: number;
  status: string;
  remark?: string | null;
  is_opening: boolean;
}

export interface FaSrOpeningSaleAdvanceList {
  rows: FaSrOpeningSaleAdvance[];
  summary: {
    count: number;
    total_amount: number;
    total_balance: number;
  };
}

export interface FaSrOpeningSaleAdvanceInput {
  coa_id: "2003" | "2037";
  jewellery_type: FaSrJewelleryType;
  entry_date: string;
  branch_id: string;
  customer_name: string;
  phone?: string | null;
  amount: number;
  remark?: string | null;
}

export type FaSrOpeningBalanceInput = FaSrLedgerEntryInput;

/* ---------- Sale Advance Voucher ---------- */

export type FaSrSaleAdvanceStatus =
  | "Pending"
  | "Partial"
  | "Used"
  | "Refunded";

export interface FaSrSaleAdvanceLine {
  id?: string;
  line_no?: number;
  descriptions: string | null;
  gold_price: number | null;
  method: "Cash" | "Bank" | null;
  bank_code: string | null;
  bank_name: string | null;
  holder_name: string | null;
  bank_account: string | null;
  receipt_amount: number;
  remark: string | null;
}

export interface FaSrSaleAdvanceRefund {
  id: string;
  sale_advance_voucher_id: string;
  payment_vr: string | null;
  refund_date: string;
  refund_amount: number;
  method: "Cash" | "Bank" | null;
  bank_code: string | null;
  bank_name: string | null;
  holder_name: string | null;
  bank_account: string | null;
  remark: string | null;
  created_at: string;
}

/** One Payment Vr = one refund; may contain split payment lines. */
export interface FaSrSaleAdvanceRefundVoucher {
  payment_vr: string | null;
  refund_date: string | null;
  amount: number;
  /** e.g. "Cash (500,000) + Bank · KBZ (428,500)" */
  method_summary: string;
  lines: FaSrSaleAdvanceRefund[];
}

export type FaSrJewelleryType = "diamond" | "platinum" | "gold" | "gold-ac" | "gold-nk";

export interface FaSrSaleAdvanceVoucher {
  id: string;
  organization_id: string;
  voucher_no: string;
  coa_id: "2003" | "2037";
  book_target: FaSrLedgerBookType;
  jewellery_type: FaSrJewelleryType;
  entry_date: string;
  branch_id: string | null;
  branch_name?: string | null;
  customer_name: string | null;
  nrc_no: string | null;
  phone: string | null;
  township: string | null;
  region: string | null;
  address: string | null;
  gold_price: number | null;
  total_receipt_amount: number;
  used_amount: number;
  refund_amount: number;
  balance_amount: number;
  status: FaSrSaleAdvanceStatus;
  is_opening?: boolean;
  use_date: string | null;
  invoice_no: string | null;
  cashier_by: string | null;
  paid_by: string | null;
  check_by: string | null;
  account_by: string | null;
  /** joined from lines on list rows */
  descriptions?: string | null;
  lines?: FaSrSaleAdvanceLine[];
  refunds?: FaSrSaleAdvanceRefund[];
  /** Refund vouchers (grouped by Payment Vr) on refunds-loaded payloads. */
  refund_vouchers?: FaSrSaleAdvanceRefundVoucher[];
  /** live invoice payment lines consuming this advance (detail only) */
  usages?: FaSrSaleAdvanceUsage[];
  created_at: string;
  updated_at: string;
}

export interface FaSrSaleAdvanceUsage {
  id: string;
  invoice_id: string | null;
  invoice_no: string | null;
  invoice_date: string | null;
  customer_name: string | null;
  metal: FaSrInvoiceMetal | null;
  amount: number;
}

export interface FaSrOpenSaleAdvance {
  id: string;
  voucher_no: string;
  coa_id: "2003" | "2037";
  book_target: FaSrLedgerBookType;
  jewellery_type?: FaSrJewelleryType;
  customer_name: string | null;
  phone?: string | null;
  nrc_no?: string | null;
  branch_id: string | null;
  branch_name?: string | null;
  total_receipt_amount: number;
  used_amount: number;
  refund_amount: number;
  balance_amount: number;
  status: FaSrSaleAdvanceStatus;
}

export interface FaSrSaleAdvanceLineInput {
  descriptions?: string | null;
  gold_price?: number | null;
  method?: "Cash" | "Bank" | null;
  bank_code?: string | null;
  bank_name?: string | null;
  holder_name?: string | null;
  bank_account?: string | null;
  receipt_amount: number;
  remark?: string | null;
}

export interface FaSrSaleAdvanceInput {
  coa_id: "2003" | "2037";
  jewellery_type: FaSrJewelleryType;
  entry_date: string;
  branch_id: string;
  customer_name: string;
  nrc_no?: string | null;
  phone?: string | null;
  township?: string | null;
  region?: string | null;
  address?: string | null;
  gold_price?: number | null;
  cashier_by?: string | null;
  paid_by?: string | null;
  check_by?: string | null;
  account_by?: string | null;
  lines: FaSrSaleAdvanceLineInput[];
}

export interface FaSrSaleAdvanceRefundLineInput {
  refund_amount: number;
  method: "Cash" | "Bank";
  bank_code?: string | null;
  bank_name?: string | null;
  holder_name?: string | null;
  bank_account?: string | null;
  remark?: string | null;
}

export interface FaSrSaleAdvanceRefundInput {
  refund_date: string;
  payment_vr?: string | null;
  lines: FaSrSaleAdvanceRefundLineInput[];
}

/* ---------------- Account Receivable (Voucher123.xlsx sheet) ---------------- */

export type FaSrArStatus = "open" | "partial" | "paid";

export interface FaSrAccountReceivableReceipt {
  id: string;
  account_receivable_id: string;
  receipt_date: string;
  receipt_vr: string | null;
  method: "Cash" | "Bank";
  bank_code: string | null;
  bank_name: string | null;
  holder_name: string | null;
  bank_account: string | null;
  coa_id: string | null;
  coa_name: string | null;
  amount: number;
  remark: string | null;
  created_at?: string;
}

/** One Receipt Vr = one AR repayment; may contain split payment lines. */
export interface FaSrArReceiptVoucher {
  receipt_vr: string | null;
  receipt_date: string | null;
  amount: number;
  /** e.g. "Cash (100,000) + Bank · K Pay (400,000)" */
  method_summary: string;
  lines: Omit<FaSrAccountReceivableReceipt, "account_receivable_id" | "created_at">[];
}

export interface FaSrAccountReceivable {
  id: string;
  organization_id: string;
  sales_invoice_id: string | null;
  invoice_id?: string | null;
  book_target: FaSrLedgerBookType;
  book_type: string; // "Cash Book" | "Director Office Book"
  branch_id: string | null;
  branch_name?: string | null;
  sale_date: string | null;
  invoice_no: string;
  item_code: string | null;
  item_category: string | null;
  inventory_type: string | null; // diamond | gold | platinum
  customer_name: string | null;
  phone_no: string | null;
  invoice_amount: number;
  credit_sale: number;
  sale_name: string | null;
  manager: string | null;
  receipt_date: string | null;
  receipt_vr: string | null;
  receipt_amount: number;
  ar_balance: number;
  status: FaSrArStatus;
  receipts?: FaSrAccountReceivableReceipt[];
  /** Repayment vouchers (grouped by Receipt Vr) on receipts-loaded payloads. */
  receipt_vouchers?: FaSrArReceiptVoucher[];
  created_at: string;
  updated_at: string;
}

export interface FaSrAccountReceivableInput {
  book_target: FaSrLedgerBookType;
  branch_id?: string | null;
  sale_date?: string | null;
  invoice_no: string;
  item_code?: string | null;
  item_category?: string | null;
  inventory_type?: string | null;
  customer_name?: string | null;
  phone_no?: string | null;
  invoice_amount?: number | null;
  credit_sale: number;
  sale_name?: string | null;
  manager?: string | null;
}

export interface FaSrArReceiptLineInput {
  method: "Cash" | "Bank";
  bank_code?: string | null;
  bank_name?: string | null;
  holder_name?: string | null;
  bank_account?: string | null;
  coa_id?: string | null;
  coa_name?: string | null;
  amount: number;
  remark?: string | null;
}

export interface FaSrArReceiptInput {
  receipt_date: string;
  lines: FaSrArReceiptLineInput[];
}

// --------------------------------------------------------- Receipt/Payment Vouchers

export type FaSrVoucherKind = "receipt" | "payment";

export interface FaSrVoucherItem {
  id: string;
  line_no: number;
  descriptions: string | null;
  reference_code: string | null;
  amount: number;
  coa_id: string | null;
  coa_name: string | null;
  paid_type: "Cash" | "Bank";
  bank_code: string | null;
  bank_name: string | null;
  holder_name: string | null;
  bank_account: string | null;
  remark: string | null;
}

export interface FaSrVoucher {
  id: string;
  voucher_no: string;
  book_type: string; // "Cash Book" | "Director Office Book"
  book_target: FaSrLedgerBookType;
  branch_id: string | null;
  branch_label: string | null;
  voucher_date: string | null;
  party_name: string | null;
  grand_total_amount: number;
  paid_types: string[];
  paid_type: string; // "Cash" | "Bank" | "Mixed"
  cash_amount: number;
  bank_amount: number;
  descriptions: string | null;
  cashier_name: string | null;
  account_by: string | null;
  approving_authority: string | null;
  items?: FaSrVoucherItem[];
  created_at: string;
}

export interface FaSrVoucherItemInput {
  descriptions?: string | null;
  reference_code?: string | null;
  amount: number;
  coa_id?: string | null;
  coa_name?: string | null;
  paid_type: "Cash" | "Bank";
  bank_code?: string | null;
  bank_name?: string | null;
  holder_name?: string | null;
  bank_account?: string | null;
  remark?: string | null;
}

export interface FaSrVoucherInput {
  book_type: string; // "Cash Book" | "Director Office Book" (or book_target key)
  branch_id?: string | null;
  voucher_date: string;
  party_name?: string | null;
  cashier_name?: string | null;
  account_by?: string | null;
  approving_authority?: string | null;
  items: FaSrVoucherItemInput[];
}

// ------------------------------------------------------------- Journal
// (Software.xlsx — Journal sheet: Branch, Date, Book Type, JR No,
//  Product Code/ Reference, Description, Debit, Credit, COA ID,
//  COA Name, CF, Remark)

/** One journal entry line — a flat row in the index list. */
export interface FaSrJournalListRow {
  id: string;
  journal_id: string;
  jr_no: string;
  /** First line of its JR No group (row shows the journal pill + actions). */
  jr_group_head: boolean;
  line_count: number;
  branch_name: string | null;
  date: string | null;
  product_code_ref: string | null;
  description: string | null;
  debit: number;
  credit: number;
  coa_id: string | null;
  coa_name: string | null;
  cf: boolean;
  remark: string | null;
}

export interface FaSrJournalLine {
  id: string;
  line_no: number;
  product_code_ref: string | null;
  description: string | null;
  debit: number;
  credit: number;
  coa_id: string | null;
  coa_name: string | null;
  cf: boolean;
  remark: string | null;
}

/** One double-entry journal (one JR No, ≥2 balanced lines). */
export interface FaSrJournal {
  id: string;
  jr_no: string;
  branch_id: string | null;
  branch_name?: string | null;
  journal_date: string | null;
  total_debit: number;
  total_credit: number;
  remark: string | null;
  lines: FaSrJournalLine[];
  created_at?: string;
}

export interface FaSrJournalLineInput {
  product_code_ref?: string | null;
  description?: string | null;
  debit?: number;
  credit?: number;
  coa_id: string;
  coa_name?: string | null;
  cf?: boolean;
  remark?: string | null;
}

export interface FaSrJournalInput {
  branch_id?: string | null;
  journal_date: string;
  jr_no?: string | null;
  remark?: string | null;
  lines: FaSrJournalLineInput[];
}

// ------------------------------------------------------------- Advance Payment
// (Software.xlsx — Advance Payment tracking sheet + Advance Payment Vr
//  + Advance Receipt Vr settlement vouchers)

/** Payment Vr line — one payment-method row of the issued advance. */
export interface FaSrAdvancePaymentLine {
  id: string;
  line_no: number;
  descriptions: string | null;
  amount: number;
  coa_id: string | null;
  coa_name: string | null;
  paid_type: "Cash" | "Bank";
  bank_code: string | null;
  bank_name: string | null;
  holder_name: string | null;
  bank_account: string | null;
  remark: string | null;
}

/** Receipt Vr line — one payment-method row of a settlement voucher. */
export interface FaSrAdvanceReceiptLine {
  id: string;
  descriptions: string | null;
  /** Linked Advance Payment Vr (Product Code/ Reference in the ledger). */
  reference: string | null;
  amount: number;
  coa_id: string | null;
  coa_name: string | null;
  paid_type: "Cash" | "Bank";
  bank_code: string | null;
  bank_name: string | null;
  holder_name: string | null;
  bank_account: string | null;
  remark: string | null;
}

/** One Advance Receipt Vr = one settlement; may hold split-method lines. */
export interface FaSrAdvanceReceiptVoucher {
  id: string;
  receipt_vr: string | null;
  receipt_date: string | null;
  amount: number;
  /** e.g. "Cash (400,000) + Bank · K Pay (600,000)" */
  method_summary: string;
  lines: FaSrAdvanceReceiptLine[];
}

export type FaSrAdvanceStatus = "open" | "partial" | "settled";

export interface FaSrAdvancePayment {
  id: string;
  organization_id: string;
  book_target: FaSrLedgerBookType;
  book_type: string; // "Cash Book" | "Director Office Book"
  branch_id: string | null;
  branch_name?: string | null;
  advance_date: string | null;
  /** Advance Payment Vr — PV-ADVC-EXP / PV-ADVD-EXP S{n} DDMMYYYYNNN */
  advance_vr: string;
  name: string;
  descriptions: string | null;
  advance_amount: number;
  claim_date: string | null;
  /** Latest Advance Receipt Vr (main-column view of the settlements). */
  receipt_vr: string | null;
  receipt_amount: number;
  remark: string | null;
  /** Due Information — due date the fine/Overdue status keys off. */
  due_date: string | null;
  fine_override: number | null;
  status: FaSrAdvanceStatus;
  is_opening?: boolean;
  cashier_name: string | null;
  account_by: string | null;
  approving_authority: string | null;
  created_by: string | null;
  created_at?: string;
  updated_at?: string;
  /** Derived — Advance Payment Amount − Advance Receipt Amount. */
  balance: number;
  overdue_days: number;
  /** Math.round(balance × 0.02 × overdue_days) when overdue, or the manual override. */
  fine_amount: number;
  /** "overdue" overrides open/partial when past the due date. */
  effective_status: FaSrAdvanceStatus | "overdue";
  lines?: FaSrAdvancePaymentLine[];
  /** Grouped settlement vouchers (expandable sub-rows). */
  settlement_vouchers?: FaSrAdvanceReceiptVoucher[];
}

export interface FaSrAdvancePaymentLineInput {
  descriptions?: string | null;
  amount: number;
  coa_id?: string | null;
  coa_name?: string | null;
  paid_type: "Cash" | "Bank";
  bank_code?: string | null;
  bank_name?: string | null;
  holder_name?: string | null;
  bank_account?: string | null;
  remark?: string | null;
}

export interface FaSrAdvancePaymentInput {
  book_target: FaSrLedgerBookType;
  branch_id?: string | null;
  advance_date: string;
  advance_vr?: string | null;
  name: string;
  descriptions?: string | null;
  remark?: string | null;
  due_date?: string | null;
  fine_override?: number | null;
  cashier_name?: string | null;
  account_by?: string | null;
  approving_authority?: string | null;
  lines: FaSrAdvancePaymentLineInput[];
}

export interface FaSrAdvanceReceiptLineInput {
  descriptions?: string | null;
  reference?: string | null;
  amount: number;
  coa_id?: string | null;
  coa_name?: string | null;
  paid_type: "Cash" | "Bank";
  bank_code?: string | null;
  bank_name?: string | null;
  holder_name?: string | null;
  bank_account?: string | null;
  remark?: string | null;
}

export interface FaSrAdvanceReceiptInput {
  receipt_date: string;
  receipt_vr?: string | null;
  name?: string | null;
  cashier_name?: string | null;
  account_by?: string | null;
  approving_authority?: string | null;
  lines: FaSrAdvanceReceiptLineInput[];
}

/** Flat Advance Receipt row — one Advance Receipt Vr in the stacked
 *  "Advance Receipt" section under the Advance Payment table. */
export interface FaSrAdvanceReceiptRow {
  id: string;
  advance_payment_id: string;
  /** ပြေစာအမှတ် — PV-ADVC-REC / PV-ADVD-REC S{n} DDMMYYYYNNN */
  receipt_vr: string | null;
  /** ရက်စွဲ (Claim Date) */
  receipt_date: string | null;
  branch_name: string | null;
  book_type: string;
  /** ငွေသွင်းသူအမည် */
  name: string | null;
  /** Reference — linked Advance Payment Vr */
  reference: string | null;
  descriptions: string | null;
  /** "Cash" | "Bank" | "Cash + Bank" for split-method vouchers */
  paid_type: string;
  amount: number;
  method_summary: string;
  lines: FaSrAdvanceReceiptLine[];
  /** Minimal parent context for the View drawer + voucher printer. */
  advance: {
    id: string;
    advance_vr: string;
    advance_date: string | null;
    advance_amount: number;
    name: string;
    branch_name: string | null;
    book_type: string;
    book_target: FaSrLedgerBookType;
    cashier_name: string | null;
    account_by: string | null;
    approving_authority: string | null;
  } | null;
}

/* ------------------------------------------------------------------ */
/*  Reports — Diamond sheets                                            */
/* ------------------------------------------------------------------ */

export interface FaSrReportMeta {
  company: string;
  branch_label: string;
  branch_name: string;
  date: string;
  from_date?: string;
  to_date?: string;
  date_label: string;
  gram_price?: number;
}

export interface FaSrReportKpis {
  closing_qty: number;
  closing_amount: number;
  gia_amount: number;
  daily_sold_qty: number;
}

export interface FaSrPlatinumReportKpis {
  closing_qty: number;
  closing_gram: number;
  gram_price: number;
  daily_sold_qty: number;
}

/** Report-1: per-category qty/amount buckets across the 10 price tiers. */
export interface FaSrReportPriceRangeData {
  tiers: string[];
  /** Platinum uses "Gram"; Diamond uses "Amount" (default). */
  value_label?: "Amount" | "Gram";
  rows: Array<{
    category: string;
    buckets: Array<{ qty: number; amount: number }>;
    total_qty: number;
    total_amount: number;
  }>;
  grand_total: {
    buckets: Array<{ qty: number; amount: number }>;
    total_qty: number;
    total_amount: number;
  };
}

/** Report-2: grouped movement columns (qty table + amount table). */
export interface FaSrReportMovementRow {
  category: string;
  opening: number;
  purchase: Record<string, number>;
  total_purchase: number;
  sale: Record<string, number>;
  total_sale: number;
  melting: number;
  recreation: number;
  sold: number;
  closing: number;
}

export interface FaSrReportMovementData {
  qty_title: string;
  amount_title: string;
  /** Platinum uses "Gram" for the second (weight) table; Diamond uses Amount. */
  value_label?: "Amount" | "Gram";
  purchase_columns: string[];
  sale_columns: string[];
  qty_rows: FaSrReportMovementRow[];
  qty_grand_total: Omit<FaSrReportMovementRow, "category">;
  amount_rows: FaSrReportMovementRow[];
  amount_grand_total: Omit<FaSrReportMovementRow, "category">;
}

/** Report-3: closing stock grouped by Item Group. */
export interface FaSrReportBalanceRow {
  category: string;
  diamond: { qty: number; amount: number };
  gia: { qty: number; amount: number };
  gem: { qty: number; amount: number };
  total: { qty: number; amount: number };
}

export interface FaSrReportBalanceData {
  rows: FaSrReportBalanceRow[];
  grand_total: Omit<FaSrReportBalanceRow, "category">;
}

export interface FaSrDiamondReportPayload {
  meta: FaSrReportMeta;
  kpis: FaSrReportKpis;
  data: FaSrReportPriceRangeData | FaSrReportMovementData | FaSrReportBalanceData;
}

/** F&A (SR) User Management — isolated from global Auth users */
export type FaSrUserRole = "administrator" | "staff";
/** Report-3 Platinum: Platinum (Qty/Gram) + Total (Qty/Amount = Gram × 1G price). */
export interface FaSrPlatinumBalanceRow {
  category: string;
  platinum: { qty: number; gram: number };
  total: { qty: number; amount: number };
}

export interface FaSrPlatinumBalanceData {
  gram_price: number;
  rows: FaSrPlatinumBalanceRow[];
  grand_total: Omit<FaSrPlatinumBalanceRow, "category">;
}

export interface FaSrPlatinumReportPayload {
  meta: FaSrReportMeta;
  kpis: FaSrPlatinumReportKpis;
  data: FaSrReportPriceRangeData | FaSrReportMovementData | FaSrPlatinumBalanceData;
}

/** Report-3 Gold: one density group's weight cells (Qty + K/P/Y + Gram). */
export interface FaSrGoldBalanceGroup {
  qty: number;
  kyat: number;
  pe: number;
  ywe: number;
  gram: number;
}

export interface FaSrGoldBalanceRow {
  category: string;
  /** Keyed by density column key (density name, or "—" when blank). */
  groups: Record<string, FaSrGoldBalanceGroup>;
  /** Convert-to-16-density total (pure gold content in gram). */
  total: FaSrGoldBalanceGroup;
}

export interface FaSrGoldBalanceData {
  density_columns: Array<{
    key: string;
    label: string;
    prefix?: string | null;
    pe: number | null;
    unmapped?: boolean;
    legacy_values?: string[];
  }>;
  rows: FaSrGoldBalanceRow[];
  grand_total: {
    groups: Record<string, FaSrGoldBalanceGroup>;
    total: FaSrGoldBalanceGroup;
  };
}

export interface FaSrInventoryMasterOption {
  id: string;
  name: string;
  prefix?: string;
}

export interface FaSrInventoryImportUnknown {
  field: string;
  raw_value: string;
  rows: number[];
  options: FaSrInventoryMasterOption[];
  suggested_prefix?: string | null;
}

export interface FaSrInventoryImportPreflight {
  preflight: true;
  unknown_values: FaSrInventoryImportUnknown[];
}

export interface FaSrInventoryMasterResolution {
  field: string;
  raw_value: string;
  action: "map" | "create";
  master_id?: string;
  name?: string;
  prefix?: string;
}

export interface FaSrGoldReportKpis {
  closing_qty: number;
  closing_gram: number;
  /** Closing weight converted to 16-density (pure gold content). */
  closing_gram16: number;
  daily_sold_qty: number;
}

export interface FaSrGoldReportPayload {
  meta: FaSrReportMeta;
  kpis: FaSrGoldReportKpis;
  data: FaSrReportPriceRangeData | FaSrReportMovementData | FaSrGoldBalanceData;
}

export interface FaSrGoldAcInventory {
  id: string;
  organization_id: string;
  sort_order: number;
  register_date?: string | null;
  item_code?: string | null;
  display_label?: string | null;
  item_group?: string | null;
  item_group_id?: string | null;
  item_type?: string | null;
  item_type_id?: string | null;
  item_category?: string | null;
  item_category_id?: string | null;
  item_name?: string | null;
  density?: string | null;
  density_id?: string | null;
  density_prefix?: string | null;
  original_k?: number | null;
  original_p?: number | null;
  original_y?: number | null;
  original_gram?: number | null;
  gold_price?: number | null;
  purchase_amount?: number | null;
  internal_purchase?: string | null;
  branch_id?: string | null;
  branch_name?: string | null;
  opening_qty?: number | null;
  purchase_qty?: number | null;
  out_of_date?: string | null;
  out_qty?: number | null;
  out_type?: string | null;
  closing_qty?: number | null;
  closing_gram?: number | null;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
}

export type FaSrGoldAcInventoryInput = Omit<
  FaSrGoldAcInventory,
  | "id"
  | "organization_id"
  | "original_gram"
  | "purchase_amount"
  | "closing_qty"
  | "closing_gram"
  | "created_at"
  | "updated_at"
>;

export type FaSrGoldAcStockTransfer = FaSrGoldStockTransfer & {
  item_name?: string | null;
};

export interface FaSrGoldAcMeasure {
  qty: number;
  k: number;
  p: number;
  y: number;
  gram: number;
}

export interface FaSrGoldAcReportRow {
  branch: string;
  branch_id?: string;
  branch_name?: string;
  opening: FaSrGoldAcMeasure;
  internal_purchase: FaSrGoldAcMeasure;
  internal_sale: FaSrGoldAcMeasure;
  sale: FaSrGoldAcMeasure;
  closing: FaSrGoldAcMeasure;
}

export interface FaSrGoldAcReportKpis {
  closing_qty: number;
  closing_gram: number;
  sold_qty: number;
  sold_gram: number;
}

export interface FaSrGoldAcReportPayload {
  meta: FaSrReportMeta & { title?: string; branch_label?: string };
  kpis: FaSrGoldAcReportKpis;
  data: {
    title: string;
    rows: FaSrGoldAcReportRow[];
    grand_total: FaSrGoldAcReportRow;
  };
}

export interface FaSrGoldNkInventory {
  id: string;
  organization_id: string;
  sort_order: number;
  register_date?: string | null;
  goldsmith_date?: string | null;
  item_code?: string | null;
  item_group?: string | null;
  item_group_id?: string | null;
  item_type?: string | null;
  item_type_id?: string | null;
  item_category?: string | null;
  item_category_id?: string | null;
  item_name?: string | null;
  density?: string | null;
  density_id?: string | null;
  density_prefix?: string | null;
  production_type?: string | null;
  production_type_id?: string | null;
  smith_name?: string | null;
  smith_id?: string | null;
  every_long_string_ring?: string | null;
  original_k?: number | null;
  original_p?: number | null;
  original_y?: number | null;
  original_gram?: number | null;
  pan_theim_fee?: number | null;
  let_khar_fee?: number | null;
  let_lee_fee?: number | null;
  gold_price?: number | null;
  purchase_amount?: number | null;
  internal_purchase?: string | null;
  branch_id?: string | null;
  branch_name?: string | null;
  opening_qty?: number | null;
  purchase_qty?: number | null;
  out_of_date?: string | null;
  out_qty?: number | null;
  out_type?: string | null;
  closing_qty?: number | null;
  closing_gram?: number | null;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
}

export type FaSrGoldNkInventoryInput = Omit<
  FaSrGoldNkInventory,
  | "id"
  | "organization_id"
  | "original_gram"
  | "closing_qty"
  | "closing_gram"
  | "created_at"
  | "updated_at"
>;

export type FaSrGoldNkStockTransfer = FaSrGoldAcStockTransfer;

export type FaSrGoldNkMeasure = FaSrGoldAcMeasure;

export interface FaSrGoldNkReportRow extends FaSrGoldAcReportRow {
  category?: string;
}

export type FaSrGoldNkReportPayload = FaSrGoldAcReportPayload;

export interface FaSrGoldNkRangeReportPayload {
  meta: FaSrReportMeta & { title?: string; branch_label?: string };
  kpis: FaSrGoldAcReportPayload["kpis"];
  data: {
    title: string;
    tiers: string[];
    rows: Array<{ category: string; buckets: number[]; total_qty: number }>;
    grand_total: { buckets: number[]; total_qty: number };
  };
}


export interface FaSrUser {
  id: string;
  organization_id: string;
  name: string;
  email: string;
  role: FaSrUserRole;
  branch_id: string | null;
  branch_name: string | null;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface FaSrUserInput {
  name: string;
  email: string;
  password?: string;
  role: FaSrUserRole;
  branch_id?: string | null;
  is_active?: boolean;
}

/* ---------------------------------------------------------------- */
/*  Sales Performance (BOD) reports                                  */
/* ---------------------------------------------------------------- */

export type FaSrSalesPerformanceMetal =
  | "all"
  | "diamond"
  | "platinum"
  | "gold"
  | "gold-ac"
  | "gold-nk";

export type FaSrSalesPerformanceReport = "sale" | "all-net" | "ns-density" | "key-account";

export type FaSrSalesPerformanceUnit =
  | "qty"
  | "kyat"
  | "pe"
  | "ywe"
  | "gram"
  | "amount";

export type FaSrSalesPerformanceCell = {
  qty: number;
  gram: number;
  amount: number;
  kyat?: number;
  pe?: number;
  ywe?: number;
};

export interface FaSrSalesPerformanceGroup {
  key: string;
  label: string;
  parent?: string;
  units?: FaSrSalesPerformanceUnit[];
}

export interface FaSrSalesPerformanceRow {
  branch_id: string;
  branch: string;
  township: string | null;
  type: "Offline" | "Online" | string;
  density?: string | null;
  groups: Record<string, FaSrSalesPerformanceCell>;
}

export type FaSrSalesPerformanceLayout = "branch" | "name" | "measure";

export interface FaSrSalesPerformanceSection {
  id?: string;
  metal: FaSrSalesPerformanceMetal;
  metal_label: string;
  title: string;
  layout?: FaSrSalesPerformanceLayout;
  name_label?: string;
  show_grand_total?: boolean;
  units: FaSrSalesPerformanceUnit[];
  groups: FaSrSalesPerformanceGroup[];
  rows: FaSrSalesPerformanceRow[];
  grand_total: Record<string, FaSrSalesPerformanceCell>;
  footer?: { label: string; groups: Record<string, FaSrSalesPerformanceCell> };
  by_density?: boolean;
}

export interface FaSrSalesPerformancePayload {
  meta: {
    company: string;
    metal: FaSrSalesPerformanceMetal;
    metal_label: string;
    report: FaSrSalesPerformanceReport | 1 | 2;
    report_title: string;
    operation_group?: string | null;
    from_date: string;
    to_date: string;
    date_label: string;
    branch_id: string | null;
    branch_label: string;
  };
  units: FaSrSalesPerformanceUnit[];
  groups: FaSrSalesPerformanceGroup[];
  rows: FaSrSalesPerformanceRow[];
  grand_total: Record<string, FaSrSalesPerformanceCell>;
  sections?: FaSrSalesPerformanceSection[];
}

export type FaSrRepairJewellery = "diamond" | "platinum" | "gold";
export type FaSrRepairType = "shop" | "customer";
export type FaSrRepairStatus = "registered" | "finished";

export interface FaSrRepairChargeLine {
  key: string;
  gram?: number | null;
  gram_price?: number | null;
  amount?: number | null;
  kyat?: number | null;
  pe?: number | null;
  ywe?: number | null;
  gold_price?: number | null;
  formula?: "gram_price" | "gold_price" | null;
}

export interface FaSrRepairWastageLine {
  key: string;
  gram?: number | null;
}

export interface FaSrRepairScrapLine {
  label?: string | null;
  gram?: number | null;
  kyat?: number | null;
  pe?: number | null;
  ywe?: number | null;
}

export interface FaSrRepairFinishedPayload {
  charges: FaSrRepairChargeLine[];
  wastage: FaSrRepairWastageLine[];
  scrap: FaSrRepairScrapLine[];
  total_charges?: number | null;
  total_wastage?: number | null;
}

export interface FaSrRepair {
  id: string;
  organization_id: string;
  branch_id: string;
  branch_label?: string | null;
  inventory_id?: string | null;
  jewellery_type: FaSrRepairJewellery;
  repair_type: FaSrRepairType;
  repair_no: string;
  repair_date: string;
  status: FaSrRepairStatus;
  item_code?: string | null;
  item_group?: string | null;
  item_category?: string | null;
  diamond_qty?: number | null;
  gem_qty?: number | null;
  diamond_carat?: number | null;
  gem_carat?: number | null;
  total_gram?: number | null;
  ready_to_sale_price?: number | null;
  ready_to_sale_gram?: number | null;
  kyat?: number | null;
  pe?: number | null;
  ywe?: number | null;
  gram?: number | null;
  sr_voucher_no?: string | null;
  repair_reason?: string | null;
  due_date?: string | null;
  seller_name?: string | null;
  manager_name?: string | null;
  accounts_ack?: string | null;
  finished_date?: string | null;
  finished_payload?: FaSrRepairFinishedPayload | null;
  total_charges?: number | null;
}

export interface FaSrRepairInput {
  jewellery_type: FaSrRepairJewellery;
  repair_type: FaSrRepairType;
  branch_id: string;
  repair_date: string;
  inventory_id?: string | null;
  item_code?: string | null;
  item_group?: string | null;
  item_category?: string | null;
  diamond_qty?: number | null;
  gem_qty?: number | null;
  diamond_carat?: number | null;
  gem_carat?: number | null;
  total_gram?: number | null;
  ready_to_sale_price?: number | null;
  ready_to_sale_gram?: number | null;
  kyat?: number | null;
  pe?: number | null;
  ywe?: number | null;
  gram?: number | null;
  sr_voucher_no?: string | null;
  repair_reason?: string | null;
  due_date?: string | null;
  seller_name?: string | null;
  manager_name?: string | null;
  accounts_ack?: string | null;
}

export interface FaSrRepairItemCode {
  item_code: string;
  item_name?: string | null;
  item_group?: string | null;
  item_category?: string | null;
}

export interface FaSrRepairLookup {
  inventory_id?: string | null;
  item_code: string;
  item_group?: string | null;
  item_category?: string | null;
  diamond_qty?: number | null;
  gem_qty?: number | null;
  diamond_carat?: number | null;
  gem_carat?: number | null;
  total_gram?: number | null;
  ready_to_sale_price?: number | null;
  ready_to_sale_gram?: number | null;
  kyat?: number | null;
  pe?: number | null;
  ywe?: number | null;
  gram?: number | null;
}

export interface FaSrAccessoryItem {
  id: string;
  item_code: string;
  item_name: string;
  item_category?: string | null;
  unit: string;
  price: number;
  closing_balance?: number | null;
}

export interface FaSrAccessoryBalanceRow {
  id: string;
  item_code: string;
  item_name: string;
  item_category: string;
  unit: string;
  opening_balance: number;
  receipt: number;
  issue: number;
  damage: number;
  closing_balance: number;
  price: number;
  closing_amount: number;
}

export interface FaSrAccessoryBalanceSummary {
  opening_balance: number;
  receipt: number;
  issue: number;
  damage: number;
  closing_balance: number;
  closing_amount: number;
}

export type FaSrAccessoryDocType = "grn" | "damage" | "issue" | "transfer";

export interface FaSrAccessoryDocumentLine {
  id?: string;
  item_id?: string | null;
  item_code: string;
  item_name?: string | null;
  unit?: string | null;
  quantity: number;
  unit_price: number;
  amount: number;
  remarks?: string | null;
}

export interface FaSrAccessoryDocument {
  id: string;
  doc_type: FaSrAccessoryDocType;
  doc_no: string;
  doc_date: string;
  branch_id: string | null;
  branch_name: string | null;
  from_branch_id: string | null;
  from_branch_name: string | null;
  to_branch_id: string | null;
  to_branch_name: string | null;
  descriptions: string | null;
  remarks: string | null;
  received_by: string | null;
  approved_by: string | null;
  lines: FaSrAccessoryDocumentLine[];
}

export interface FaSrAccessoryDocumentInput {
  doc_type: Exclude<FaSrAccessoryDocType, "transfer">;
  doc_no: string;
  doc_date: string;
  branch_id: string;
  from_branch_id?: string | null;
  to_branch_id?: string | null;
  descriptions?: string | null;
  remarks?: string | null;
  received_by?: string | null;
  approved_by?: string | null;
  lines: FaSrAccessoryDocumentLine[];
}

export interface FaSrAccessoryInvoiceLine {
  id?: string;
  item_id?: string | null;
  item_code: string;
  item_name?: string | null;
  unit?: string | null;
  quantity: number;
  unit_price: number;
  amount: number;
}

export interface FaSrAccessoryInvoiceLineInput {
  item_code: string;
  quantity: number;
  unit_price?: number | null;
  unit?: string | null;
}
