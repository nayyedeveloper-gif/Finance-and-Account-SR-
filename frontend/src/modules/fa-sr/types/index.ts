export interface StockType {
  key: string;
  label: string;
  available: boolean;
}

export interface StockItem {
  id: string;
  organization_id: string;
  stock_type: string;
  register_date?: string | null;
  item_code: string;
  goldsmith_date?: string | null;
  item_category?: string | null;
  item_name?: string | null;
  diamond_gem?: string | null;
  new_return?: string | null;
  smith_name?: string | null;
  original_density?: string | null;
  density?: string | null;
  gem_pieces?: number | null;
  gem_value?: number | null;
  item_type?: string | null;
  colour?: string | null;
  every_long_string_ring?: string | null;
  dia_qty?: number | null;
  gems_qty?: number | null;
  diamond_carat?: number | null;
  gems_carat?: number | null;
  gram?: number | null;
  repair?: number | null;
  repair_finish_gram?: number | null;
  w_k?: number | null;
  w_p?: number | null;
  w_y?: number | null;
  w_gram?: number | null;
  gs_k?: number | null;
  gs_p?: number | null;
  gs_y?: number | null;
  gs_gram?: number | null;
  ws_k?: number | null;
  ws_p?: number | null;
  ws_y?: number | null;
  ws_gram?: number | null;
  sa_k?: number | null;
  sa_p?: number | null;
  sa_y?: number | null;
  sa_gram?: number | null;
  sa2_k?: number | null;
  sa2_p?: number | null;
  sa2_y?: number | null;
  sa2_gram?: number | null;
  goldsmith_fee?: number | null;
  lakka_fee?: number | null;
  sales_fee?: number | null;
  purchase_gold_price?: number | null;
  purchase_amount?: number | null;
  original_price?: number | null;
  gia_price?: number | null;
  ready_to_sale_price?: number | null;
  branch?: string | null;
  branch_prefix?: string | null;
  rang?: string | null;
  opening?: number | null;
  purchase?: number | null;
  inventory_out?: number | null;
  sale_date?: string | null;
  voucher_no?: string | null;
  purchase_vr?: string | null;
  customer_name?: string | null;
  nrc_no?: string | null;
  phone_number?: string | null;
  address?: string | null;
  transaction_type?: string | null;
  sale_prefix?: string | null;
  sale_name?: string | null;
  on_off?: string | null;
  change_percent?: number | null;
  return_percent?: number | null;
  ready_to_sale_amount?: number | null;
  amount_different?: number | null;
  discount?: number | null;
  sale_note?: string | null;
  old_new?: string | null;
  closing_qty?: number | null;
  closing_gram?: number | null;
  pt_amount?: number | null;
  closing_amount?: number | null;
  purchase_supplier?: string | null;
  gs_date?: string | null;
  remark?: string | null;
  dial_box_fee?: number | null;
  gender_wear?: string | null;
  created_at?: string;
  updated_at?: string;
}

export type StockItemInput = Omit<
  StockItem,
  "id" | "organization_id" | "stock_type" | "created_at" | "updated_at"
>;

export interface StockSummary {
  total_items: number;
  opening_qty: number;
  closing_qty: number;
}

export interface PaginatedStockItems {
  data: StockItem[];
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
  summary?: StockSummary;
  available_branches?: string[];
}
