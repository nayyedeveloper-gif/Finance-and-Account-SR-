"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import {
  useFaSrGiaPriceMutations,
  useFaSrGiaPrices,
} from "@/modules/fa-sr/hooks";
import {
  cardSubtotal,
  type DraftEntry,
  formatNum,
  fromApi,
} from "@/modules/fa-sr/components/gia-price-model";
import {
  GiaPriceDrawer,
  type GiaPriceDrawerRequest,
} from "@/modules/fa-sr/components/gia-price-drawer";
import { DeleteConfirmDialog } from "@/components/delete-confirm-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ChevronDown, Eye, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { trField, useI18n } from "@/lib/i18n/i18n-store";
import { cn } from "@/lib/utils";

const COL_COUNT = 9;

export function GiaPriceWorkbench() {
  const { t } = useI18n();
  const [draftSearch, setDraftSearch] = useState("");
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState<DraftEntry[]>([]);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [drawerReq, setDrawerReq] = useState<GiaPriceDrawerRequest | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DraftEntry | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [flashKey, setFlashKey] = useState<string | null>(null);
  const hydrated = useRef(false);

  const { data, loading, initialLoading, refetch } = useFaSrGiaPrices({ search });
  const { deleteGiaPrice, loading: mutating } = useFaSrGiaPriceMutations();

  useEffect(() => {
    if (!data) return;
    setRows(data.map(fromApi));
    hydrated.current = true;
  }, [data]);

  const toggleExpanded = (key: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleSaved = async (id: string) => {
    await refetch();
    setFlashKey(id);
    window.setTimeout(() => setFlashKey(null), 1600);
  };

  const confirmRemoveEntry = async () => {
    if (!deleteTarget || deleteBusy) return;
    setDeleteBusy(true);
    try {
      if (deleteTarget.id) {
        const ok = await deleteGiaPrice(deleteTarget.id);
        if (!ok) return;
      }
      setRows((prev) => prev.filter((r) => r.clientKey !== deleteTarget.clientKey));
      setDeleteTarget(null);
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm text-muted-foreground">{t("nav.faSr")}</p>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            {t("faSr.giaPriceTitle")}
          </h1>
          <p className="text-sm text-muted-foreground">{t("faSr.giaPriceDesc")}</p>
        </div>
        <Button
          onClick={() => setDrawerReq({ id: null, mode: "edit" })}
          disabled={mutating}
        >
          <Plus className="mr-1 h-4 w-4" />
          {t("common.add")}
        </Button>
      </div>

      <div className="rounded-xl border border-border/80 bg-card/40 p-4">
        <div className="space-y-1.5">
          <Label htmlFor="gia-search">{t("common.search")}</Label>
          <Input
            id="gia-search"
            placeholder={t("faSr.giaSearchPh")}
            value={draftSearch}
            onChange={(e) => setDraftSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") setSearch(draftSearch.trim());
            }}
            onBlur={() => setSearch(draftSearch.trim())}
          />
          <p className="text-xs text-muted-foreground">
            {loading && !rows.length
              ? t("faSr.searching")
              : t("faSr.filterFoundCount", { count: rows.length })}
          </p>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-border/80">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-8" />
              <TableHead className="text-xs uppercase tracking-wide">{trField("Register Date")}</TableHead>
              <TableHead className="text-xs uppercase tracking-wide">{trField("Item Code")}</TableHead>
              <TableHead className="text-xs uppercase tracking-wide">{trField("Item Category")}</TableHead>
              <TableHead className="text-right text-xs uppercase tracking-wide">{trField("Qty")}</TableHead>
              <TableHead className="text-right text-xs uppercase tracking-wide">{trField("Total Gram")}</TableHead>
              <TableHead className="text-xs uppercase tracking-wide">{trField("GIA Cards")}</TableHead>
              <TableHead className="text-right text-xs uppercase tracking-wide">{trField("Final Price")}</TableHead>
              <TableHead className="w-[9.5rem] border-l text-center text-xs uppercase tracking-wide">
                {t("common.actions")}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {initialLoading && !hydrated.current ? (
              <TableRow>
                <TableCell colSpan={COL_COUNT} className="py-16 text-center text-muted-foreground">
                  <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />
                  {t("common.loading")}
                </TableCell>
              </TableRow>
            ) : rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={COL_COUNT} className="py-16 text-center text-muted-foreground">
                  {t("common.noData")} — click Add to create a GIA price row.
                </TableCell>
              </TableRow>
            ) : (
              rows.map((entry) => {
                const open = expanded.has(entry.clientKey);
                return (
                  <Fragment key={entry.clientKey}>
                    <TableRow
                      className={cn(
                        "cursor-pointer transition-colors",
                        flashKey === entry.id && "bg-emerald-500/10",
                      )}
                      onClick={() => toggleExpanded(entry.clientKey)}
                    >
                      <TableCell className="w-8 pr-0">
                        <ChevronDown
                          className={cn(
                            "h-4 w-4 text-muted-foreground transition-transform duration-200",
                            open && "rotate-180",
                          )}
                        />
                      </TableCell>
                      <TableCell className="whitespace-nowrap">{entry.register_date ?? "—"}</TableCell>
                      <TableCell className="font-medium">{entry.item_code ?? "—"}</TableCell>
                      <TableCell>{entry.item_category ?? "—"}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatNum(entry.qty) || "—"}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatNum(entry.total_gram) || "—"}
                      </TableCell>
                      <TableCell>
                        <span className="inline-flex rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                          {entry.cards.length} GIA card{entry.cards.length === 1 ? "" : "s"}
                        </span>
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">
                        {formatNum(entry.price, true) || "—"}
                      </TableCell>
                      <TableCell
                        className="border-l p-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex h-9 items-center justify-center gap-0.5">
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8"
                            disabled={!entry.id || mutating}
                            title={t("common.view")}
                            onClick={() =>
                              entry.id && setDrawerReq({ id: entry.id, mode: "view" })
                            }
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8"
                            disabled={!entry.id || mutating}
                            title={t("common.edit")}
                            onClick={() =>
                              entry.id && setDrawerReq({ id: entry.id, mode: "edit" })
                            }
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8 text-destructive"
                            disabled={mutating}
                            title={t("common.delete")}
                            onClick={() => setDeleteTarget(entry)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>

                    {/* Accordion — GIA card sub-table */}
                    <TableRow className="hover:bg-transparent">
                      <TableCell colSpan={COL_COUNT} className="!p-0">
                        <div
                          className="grid transition-[grid-template-rows] duration-200 ease-out"
                          style={{ gridTemplateRows: open ? "1fr" : "0fr" }}
                        >
                          <div className="overflow-hidden">
                            <div className="border-t border-border/60 bg-muted/20 px-6 py-3">
                              <Table>
                                <TableHeader>
                                  <TableRow>
                                    <TableHead className="text-[11px] uppercase tracking-wide">{trField("GIA Report Number")}</TableHead>
                                    <TableHead className="text-[11px] uppercase tracking-wide">{trField("GIA Date")}</TableHead>
                                    <TableHead className="text-right text-[11px] uppercase tracking-wide">{trField("Carat")}</TableHead>
                                    <TableHead className="text-[11px] uppercase tracking-wide">{trField("Colour")}</TableHead>
                                    <TableHead className="text-[11px] uppercase tracking-wide">{trField("Clarity")}</TableHead>
                                    <TableHead className="text-[11px] uppercase tracking-wide">{trField("Cut")}</TableHead>
                                    <TableHead className="text-right text-[11px] uppercase tracking-wide">{trField("Gram")}</TableHead>
                                    <TableHead className="text-right text-[11px] uppercase tracking-wide">{trField("Card Qty")}</TableHead>
                                    <TableHead className="text-right text-[11px] uppercase tracking-wide">{trField("Card Subtotal")}</TableHead>
                                  </TableRow>
                                </TableHeader>
                                <TableBody>
                                  {entry.cards.map((card) => (
                                    <TableRow key={card.clientKey} className="hover:bg-transparent">
                                      <TableCell className="font-medium">
                                        {card.gia_report_number ?? "—"}
                                      </TableCell>
                                      <TableCell className="whitespace-nowrap">
                                        {card.gia_date ?? "—"}
                                      </TableCell>
                                      <TableCell className="text-right tabular-nums">
                                        {formatNum(card.carat_weight) || "—"}
                                      </TableCell>
                                      <TableCell>{card.colour_grade ?? "—"}</TableCell>
                                      <TableCell>{card.clarity_grade ?? "—"}</TableCell>
                                      <TableCell>{card.cut_grade ?? "—"}</TableCell>
                                      <TableCell className="text-right tabular-nums">
                                        {formatNum(card.gram) || "—"}
                                      </TableCell>
                                      <TableCell className="text-right tabular-nums">
                                        {formatNum(card.gia_card_qty) || "—"}
                                      </TableCell>
                                      <TableCell className="text-right font-medium tabular-nums">
                                        {formatNum(cardSubtotal(card), true) || "—"}
                                      </TableCell>
                                    </TableRow>
                                  ))}
                                </TableBody>
                              </Table>
                            </div>
                          </div>
                        </div>
                      </TableCell>
                    </TableRow>
                  </Fragment>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      <DeleteConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        label={deleteTarget?.item_code}
        busy={deleteBusy}
        onConfirm={confirmRemoveEntry}
      />

      <GiaPriceDrawer
        request={drawerReq}
        onRequestClose={() => setDrawerReq(null)}
        onSaved={(id) => void handleSaved(id)}
      />
    </div>
  );
}
