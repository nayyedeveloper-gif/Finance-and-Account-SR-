"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  useFaSrGiaPriceMutations,
  useFaSrGiaPrices,
} from "@/modules/fa-sr/hooks";
import {
  type DraftEntry,
  formatNum,
  fromApi,
  GIA_SHEET_COLUMNS,
  giaPriceDetailPath,
} from "@/modules/fa-sr/components/gia-price-model";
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
import { Eye, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { useI18n } from "@/lib/i18n/i18n-store";
import { cn } from "@/lib/utils";

const ACTIONS_STICKY_HEAD =
  "!sticky !right-0 !top-0 !z-[50] w-[9.5rem] min-w-[9.5rem] max-w-[9.5rem] border-l border-border bg-muted px-1 !text-center text-xs uppercase tracking-wide backdrop-blur-sm shadow-[-12px_0_16px_-12px_rgba(0,0,0,0.65)]";
const ACTIONS_STICKY_CELL =
  "!sticky !right-0 !z-[20] w-[9.5rem] min-w-[9.5rem] max-w-[9.5rem] border-l border-border bg-background p-1.5 backdrop-blur-sm shadow-[-12px_0_16px_-12px_rgba(0,0,0,0.65)] group-hover:bg-muted";

function ReadonlyText({ value }: { value: string | null | undefined }) {
  const text = value?.trim();
  return (
    <div className="flex min-h-9 items-center rounded-md border border-transparent px-2 text-sm">
      {text ? text : <span className="text-muted-foreground">—</span>}
    </div>
  );
}

function ReadonlyNum({
  value,
  money = false,
  className,
}: {
  value: number | null | undefined;
  money?: boolean;
  className?: string;
}) {
  const text = formatNum(value, money);
  return (
    <div
      className={cn(
        "flex h-9 items-center rounded-md border border-transparent px-2 text-right text-sm tabular-nums",
        value != null && value < 0 && "text-destructive",
        className,
      )}
    >
      {text || <span className="text-muted-foreground">—</span>}
    </div>
  );
}

function EmptyCell() {
  return <div className="h-9 bg-muted/20" />;
}

export function GiaPriceWorkbench() {
  const { t } = useI18n();
  const router = useRouter();
  const [draftSearch, setDraftSearch] = useState("");
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState<DraftEntry[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<DraftEntry | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const hydrated = useRef(false);

  const { data, loading, initialLoading } = useFaSrGiaPrices({ search });
  const { deleteGiaPrice, loading: mutating } = useFaSrGiaPriceMutations();

  useEffect(() => {
    if (!data) return;
    setRows(data.map(fromApi));
    hydrated.current = true;
  }, [data]);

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
          onClick={() => router.push(giaPriceDetailPath("new"))}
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
            placeholder="Item code / GIA report / Colour / Clarity"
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

      <Table
        className="min-w-[120rem] border-separate border-spacing-0"
        containerClassName="max-h-[calc(100vh-22rem)] rounded-xl border border-border/80 bg-card"
      >
        <TableHeader className="[&_th]:z-[30]">
          <TableRow className="hover:bg-transparent">
            {GIA_SHEET_COLUMNS.map((col) => (
              <TableHead
                key={col.label}
                className="border-r text-center text-[11px] uppercase tracking-wide"
                style={{ minWidth: col.width }}
              >
                {col.label}
              </TableHead>
            ))}
            <TableHead className={cn(ACTIONS_STICKY_HEAD, "align-middle")}>
              {t("common.actions")}
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {initialLoading && !hydrated.current ? (
            <TableRow>
              <TableCell colSpan={28} className="py-16 text-center text-muted-foreground">
                <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />
                {t("common.loading")}
              </TableCell>
            </TableRow>
          ) : rows.length === 0 ? (
            <TableRow>
              <TableCell colSpan={28} className="py-16 text-center text-muted-foreground">
                {t("common.noData")} — click Add to create a GIA price row.
              </TableCell>
            </TableRow>
          ) : (
            rows.flatMap((entry) =>
              entry.cards.map((card, cardIndex) => {
                const isFirst = cardIndex === 0;
                return (
                  <TableRow key={`${entry.clientKey}-${card.clientKey}`} className="group">
                    <TableCell className="border-r p-1.5">
                      {isFirst ? <ReadonlyText value={entry.register_date} /> : <EmptyCell />}
                    </TableCell>
                    <TableCell className="border-r p-1.5 min-w-[12rem]">
                      {isFirst ? <ReadonlyText value={entry.item_code} /> : <EmptyCell />}
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      {isFirst ? <ReadonlyText value={entry.item_category} /> : <EmptyCell />}
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      {isFirst ? <ReadonlyNum value={entry.qty} /> : <EmptyCell />}
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      {isFirst ? <ReadonlyNum value={entry.total_gram} /> : <EmptyCell />}
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      <ReadonlyNum value={card.gram} />
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      <ReadonlyNum value={card.gia_card_qty} />
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      <ReadonlyText value={card.gia_date} />
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      <ReadonlyText value={card.gia_report_number} />
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      <ReadonlyNum value={card.carat_weight} />
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      <ReadonlyText value={card.colour_grade} />
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      <ReadonlyText value={card.clarity_grade} />
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      <ReadonlyText value={card.cut_grade} />
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      <ReadonlyNum value={card.rapaport_dia_price} />
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      <ReadonlyNum value={card.dia_price_calculate} />
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      <ReadonlyNum value={card.dollar_price} />
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      <ReadonlyNum value={card.gia_diamond_value} money />
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      <ReadonlyNum value={card.diamond_gram} />
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      <ReadonlyNum value={card.gold_gram} />
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      <ReadonlyNum value={card.pe16_price} money />
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      <ReadonlyNum value={card.pe12_price} money />
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      <ReadonlyNum value={card.gram_price} money />
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      <ReadonlyNum value={card.gold_value} money />
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      <ReadonlyNum value={card.gold_value_minus} money />
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      {isFirst ? (
                        <ReadonlyNum value={entry.side_diamond_value} money />
                      ) : (
                        <EmptyCell />
                      )}
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      <ReadonlyNum value={card.other_plus} money />
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      {isFirst ? (
                        <ReadonlyNum value={entry.price} money className="font-semibold" />
                      ) : (
                        <EmptyCell />
                      )}
                    </TableCell>
                    <TableCell className={cn(ACTIONS_STICKY_CELL, "align-middle")}>
                      {isFirst ? (
                        <div className="flex h-9 items-center justify-center gap-0.5">
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8"
                            disabled={!entry.id || mutating}
                            title={t("common.view")}
                            onClick={() =>
                              entry.id &&
                              router.push(giaPriceDetailPath(entry.id, "view"))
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
                              entry.id &&
                              router.push(giaPriceDetailPath(entry.id, "edit"))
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
                      ) : (
                        <EmptyCell />
                      )}
                    </TableCell>
                  </TableRow>
                );
              }),
            )
          )}
        </TableBody>
      </Table>

      <DeleteConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        label={deleteTarget?.item_code}
        busy={deleteBusy}
        onConfirm={confirmRemoveEntry}
      />
    </div>
  );
}
