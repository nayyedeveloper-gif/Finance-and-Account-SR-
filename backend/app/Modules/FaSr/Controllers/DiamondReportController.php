<?php

namespace App\Modules\FaSr\Controllers;

use App\Modules\Core\Models\Branch;
use App\Modules\FaSr\Models\DiamondAdjustment;
use App\Modules\FaSr\Models\DiamondInventory;
use App\Modules\FaSr\Models\GiaPrice;
use App\Modules\FaSr\Models\StockMovement;
use App\Modules\FaSr\Support\InventoryMasterData;
use App\Support\OrganizationContext;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use PhpOffice\PhpSpreadsheet\Cell\DataType;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Csv as CsvWriter;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx as XlsxWriter;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Reports module — Diamond sheets from 29 Software_( Diamond Stock ).xlsx:
 *   Report-1  Stock Quantity & Value Range Analysis Report
 *   Report-2  Daily Diamond Stock Quantity + Amount (Value) Movement & Balance Report
 *   Report-3  Daily Stock Balance Report
 */
class DiamondReportController extends Controller
{
    /** Report-1's 10 exact price tiers (MMK) with their Excel labels. */
    private const TIERS = [
        ['label' => 'သိန်း 30 အောက်', 'min' => null, 'max' => 2999999],
        ['label' => 'သိန်း 30 နှင့် သိန်း 50 ကြား', 'min' => 3000000, 'max' => 4999999],
        ['label' => 'သိန်း 50 နှင့် သိန်း 100 ကြား', 'min' => 5000000, 'max' => 9999999],
        ['label' => 'သိန်း 100 နှင့် သိန်း  150 ကြား', 'min' => 10000000, 'max' => 14999999],
        ['label' => 'သိန်း 150 နှင့် သိန်း  200 ကြား', 'min' => 15000000, 'max' => 19999999],
        ['label' => 'သိန်း 200 နှင့် သိန်း  300 ကြား', 'min' => 20000000, 'max' => 29999999],
        ['label' => 'သိန်း 300 နှင့် သိန်း  500 ကြား', 'min' => 30000000, 'max' => 49999999],
        ['label' => 'သိန်း 500 နှင့် သိန်း  1000 ကြား', 'min' => 50000000, 'max' => 99999999],
        ['label' => 'သိန်း 1000 နှင့် သိန်း  2000 ကြား', 'min' => 100000000, 'max' => 199999999],
        ['label' => 'သိန်း 2000 နှင့်အထက်', 'min' => 200000000, 'max' => null],
    ];

    private const TITLES = [
        1 => 'Stock Quantity & Value Range Analysis Report',
        2 => 'Daily Diamond Stock Quantity Movement & Balance Report',
        3 => 'Daily Stock Balance Report',
    ];

    private const AMOUNT_TITLE = 'Daily Diamond Stock Amount (Value) Movement & Balance Report';

    private const EMPTY_MESSAGE = 'No data found for the selected branch and date range.';

    /** @var array<string, string> */
    private array $categoryLabelByNormalized = [];

    /** @var array<string, bool> */
    private array $unmappedCategoryKeys = [];

    public function __construct(
        private OrganizationContext $context,
        private InventoryMasterData $masterData,
    ) {}

    public function show(Request $request, int|string $report)
    {
        $no = (int) $report;
        abort_unless(in_array($no, [1, 2, 3], true), 404);

        $ctx = $this->resolveContext($request);
        $payload = [
            'meta' => $ctx['meta'],
            'kpis' => $this->kpis($ctx),
        ];

        $payload['data'] = match ($no) {
            1 => $this->buildPriceRange($ctx),
            2 => $this->buildMovement($ctx),
            3 => $this->buildBalance($ctx),
        };

        return response()->json(['success' => true, 'data' => $payload]);
    }

    public function export(Request $request, int|string $report): StreamedResponse
    {
        $no = (int) $report;
        abort_unless(in_array($no, [1, 2, 3], true), 404);

        $ctx = $this->resolveContext($request);
        $meta = $ctx['meta'];
        $section = strtolower((string) $request->query('section', ''));
        if ($section !== '' && ! in_array($section, ['qty', 'amount'], true)) {
            abort(422, 'section must be qty or amount');
        }
        $rows = $this->sheetRows($no, $ctx, $section);

        $format = strtolower((string) $request->query('format', 'xlsx'));
        if (! in_array($format, ['xlsx', 'csv'], true)) {
            abort(422, 'format must be xlsx or csv');
        }

        $rangeSlug = ($meta['from_date'] ?? $meta['date']) === ($meta['to_date'] ?? $meta['date'])
            ? ($meta['to_date'] ?? $meta['date'])
            : ($meta['from_date'] ?? $meta['date']).'_to_'.($meta['to_date'] ?? $meta['date']);
        $sectionSuffix = ($no === 2 && $section !== '') ? "_{$section}" : '';
        $filename = sprintf('Diamond_Report-%d%s_%s.%s', $no, $sectionSuffix, $rangeSlug, $format);
        $book = new Spreadsheet;
        $sheet = $book->getActiveSheet();
        foreach ($rows as $r => $columns) {
            foreach ($columns as $c => $value) {
                $sheet->setCellValueExplicit([$c + 1, $r + 1], (string) ($value ?? ''), DataType::TYPE_STRING);
            }
        }

        $writer = $format === 'csv' ? new CsvWriter($book) : new XlsxWriter($book);

        return response()->streamDownload(function () use ($writer, $book) {
            $writer->save('php://output');
            $book->disconnectWorksheets();
        }, $filename, ['Content-Type' => $format === 'csv' ? 'text/csv' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']);
    }

    /* ------------------------------------------------------------------ */
    /*  Shared context                                                     */
    /* ------------------------------------------------------------------ */

    /**
     * Resolve branch + from/to date range, load inventories / movements / GIA sums
     * and compute per-row balances. Closing snapshots use to_date; Report-2
     * movements sum within [from_date, to_date]; opening is strictly before from_date.
     */
    private function resolveContext(Request $request): array
    {
        $orgId = $this->context->organizationId();
        [$fromDate, $toDate] = $this->resolveDateRange($request);

        $branchId = trim((string) ($request->query('branch_id') ?? ''));
        $user = $request->user();
        if ($user && ! $user->is_super_admin && ! empty($user->branch_id)) {
            // Branch-scoped users are locked to their own branch.
            $branchId = (string) $user->branch_id;
        }
        $allBranches = $branchId === '' || strtolower($branchId) === 'all';
        $branch = $allBranches ? null : Branch::query()->where('organization_id', $orgId)->find($branchId);

        $rows = DiamondInventory::withTrashed()
            ->where('organization_id', $orgId)
            ->where(function ($q) use ($toDate) {
                $q->whereNull('deleted_at')->orWhere('deleted_at', '>', $toDate.' 23:59:59');
            })
            ->get();

        // Branch filter on the row's current stock location.
        if ($branch) {
            $bid = (string) $branch->id;
            $bname = trim((string) $branch->name);
            $rows = $rows->filter(function (DiamondInventory $r) use ($bid, $bname) {
                $stockId = (string) ($r->stock_branch_id ?? '');
                if ($stockId !== '' && $stockId === $bid) {
                    return true;
                }
                $stockName = trim((string) ($r->stock_branch ?? ''));
                if ($stockName !== '' && $stockName === $bname) {
                    return true;
                }
                if ($stockId === '' && $stockName === '') {
                    return (string) ($r->branch_id ?? '') === $bid
                        || trim((string) ($r->internal_purchase ?? '')) === $bname;
                }

                return false;
            })->values();
        }

        $ids = $rows->pluck('id')->map(fn ($v) => (string) $v)->all();
        $movements = $ids === [] ? collect() : StockMovement::query()
            ->where('organization_id', $orgId)
            ->whereIn('inventory_id', $ids)
            ->where('movement_date', '<=', $toDate)
            ->whereNull('deleted_at')
            ->get()
            ->groupBy(fn (StockMovement $m) => (string) $m->inventory_id);

        // GIA sums per item code (Excel: SUMIFS('GIA Detail'!AA by Item Code)).
        $codes = $rows->pluck('item_code')->map(fn ($c) => trim((string) $c))->filter()->unique()->values()->all();
        $giaSums = $this->giaPriceSums($codes);

        // Latest value adjustment per row bound by inventory_id (as of to_date).
        $adjustments = $ids === [] ? [] : $this->latestAdjustmentsForRows($rows, $toDate);

        // Per-row enriched snapshot.
        $items = $rows->map(function (DiamondInventory $r) use ($movements, $giaSums, $adjustments) {
            $row = clone $r;
            $row->withGiaPrice($giaSums[trim((string) ($row->item_code ?? ''))] ?? null);
            $adj = $adjustments[(string) $row->id] ?? null;
            if ($adj) {
                $row->withAdjustment($adj);
            }

            return $row;
        })->values();

        $branchLabel = $allBranches
            ? 'All Branches'
            : trim(($branch->mtl_shop_no ?: $branch->name) ?: '');

        $fromLabel = date('d/m/y', strtotime($fromDate));
        $toLabel = date('d/m/y', strtotime($toDate));
        $dateLabel = $fromDate === $toDate
            ? 'Date - '.$toLabel
            : 'From '.$fromLabel.' - To '.$toLabel;

        return [
            'org' => $orgId,
            // `date` remains the closing / snapshot as-of date (to_date).
            'date' => $toDate,
            'from_date' => $fromDate,
            'to_date' => $toDate,
            // Opening = balance strictly before from_date (< from_date).
            'prev_date' => date('Y-m-d', strtotime($fromDate.' -1 day')),
            'branch' => $branch,
            'all_branches' => $allBranches,
            'rows' => $items,
            'movements' => $movements,
            'day_movements' => $this->dayMovements($orgId, $ids, $branch, $fromDate, $toDate),
            'meta' => [
                'company' => '29 စိန်ရွှေ ရတနာဆိုင်',
                'branch_label' => $allBranches ? 'All Branches' : 'ဆိုင်အမှတ် ( '.$branchLabel.' )',
                'branch_name' => $allBranches ? 'All Branches' : ($branch->name ?? ''),
                'date' => $toDate,
                'from_date' => $fromDate,
                'to_date' => $toDate,
                'date_label' => $dateLabel,
            ],
        ];
    }

    /** Movements within [from_date, to_date] for the filtered branch's inventory rows. */
    private function dayMovements(string $orgId, array $ids, ?Branch $branch, string $fromDate, string $toDate): Collection
    {
        if ($ids === []) {
            return collect();
        }

        $q = StockMovement::query()
            ->where('organization_id', $orgId)
            ->whereIn('inventory_id', $ids)
            ->whereDate('movement_date', '>=', $fromDate)
            ->whereDate('movement_date', '<=', $toDate)
            ->whereNull('deleted_at')
            ->get();

        if ($branch) {
            $bid = (string) $branch->id;
            $bname = trim((string) $branch->name);
            $q = $q->filter(fn (StockMovement $m) => (string) ($m->branch_id ?? '') === $bid || trim((string) ($m->branch ?? '')) === $bname)->values();
        }

        return $q;
    }

    /** Resolve from_date / to_date (falls back to legacy single `date` query). */
    private function resolveDateRange(Request $request): array
    {
        $legacy = $this->asDate($request->query('date'));
        $fromDate = $this->asDate($request->query('from_date')) ?: ($legacy ?: now()->toDateString());
        $toDate = $this->asDate($request->query('to_date')) ?: ($legacy ?: $fromDate);
        if ($fromDate > $toDate) {
            [$fromDate, $toDate] = [$toDate, $fromDate];
        }

        return [$fromDate, $toDate];
    }

    /** Row balance as of a date: opening (if registered by then) + in ≤ D − out ≤ D. */
    private function balanceAsOf(DiamondInventory $row, Collection $byRow, string $date): float
    {
        $registerDate = $row->register_date?->toDateString();
        $hasMovements = isset($byRow[(string) $row->id]);
        $existsByDate = ($registerDate === null || $registerDate <= $date) || $hasMovements;
        if (! $existsByDate) {
            return 0.0;
        }

        $in = 0.0;
        $out = 0.0;
        $hasPurchaseMovement = false;
        $hasOutMovement = false;
        foreach ($byRow[(string) $row->id] ?? [] as $m) {
            if ($m->movement_date === null || $m->movement_date->toDateString() > $date) {
                continue;
            }
            $qty = (float) $m->quantity;
            if (in_array($m->movement_type, ['purchase', 'transfer_in'], true)) {
                $in += $qty;
                if ($m->movement_type === 'purchase') {
                    $hasPurchaseMovement = true;
                }
            } elseif (in_array($m->movement_type, ['sale', 'transfer_out'], true)) {
                $out += $qty;
                $hasOutMovement = true;
            }
        }

        // Excel/import rows often store purchase_qty / out_qty without ledger movements.
        // Fall back to those denormalized fields so reports match the stock workbench.
        $base = (float) ($row->opening_qty ?? 0);
        if (! $hasPurchaseMovement) {
            $base += (float) ($row->purchase_qty ?? 0);
        }
        if (! $hasOutMovement) {
            $out += (float) ($row->out_qty ?? 0);
        }

        return $base + $in - $out;
    }

    /** Ready-to-sale price = original_price + gia + adjustment (Excel U). */
    private function rts(DiamondInventory $row): float
    {
        return (float) $row->ready_to_sale_price;
    }

    private function rowBranchKey(DiamondInventory $row): string
    {
        return trim((string) ($row->stock_branch ?: $row->internal_purchase));
    }

    /** Master Data order first, followed by legacy unmapped values. */
    private function categoryOrder(Collection $rows): array
    {
        $organizationId = (string) $this->context->organizationId();
        $order = [];
        $this->categoryLabelByNormalized = [];
        $this->unmappedCategoryKeys = [];
        foreach ($this->masterData->activeRows($organizationId, 'diamond', 'item_category') as $master) {
            $label = (string) $master->name;
            $key = $this->masterData->normalize($label);
            if (isset($this->categoryLabelByNormalized[$key])) {
                continue;
            }
            $order[] = $label;
            $this->categoryLabelByNormalized[$key] = $label;
        }

        $found = $rows->pluck('item_category')->map(fn ($c) => trim((string) $c))->filter()->unique()->values();
        foreach ($found as $cat) {
            $key = $this->masterData->normalize((string) $cat);
            if (! isset($this->categoryLabelByNormalized[$key])) {
                $order[] = $cat;
                $this->categoryLabelByNormalized[$key] = $cat;
                $this->unmappedCategoryKeys[$key] = true;
            }
        }

        return $order;
    }

    private function categoryForRow(mixed $value): ?string
    {
        return $this->categoryLabelByNormalized[$this->masterData->normalize(trim((string) $value))] ?? null;
    }

    private function categoryIsUnmapped(string $category): bool
    {
        return $this->unmappedCategoryKeys[$this->masterData->normalize($category)] ?? false;
    }

    /* ------------------------------------------------------------------ */
    /*  KPIs                                                               */
    /* ------------------------------------------------------------------ */

    private function kpis(array $ctx): array
    {
        $closingQty = 0.0;
        $closingAmount = 0.0;
        $giaAmount = 0.0;
        $soldQty = 0.0;

        foreach ($ctx['rows'] as $row) {
            $bal = $this->balanceAsOf($row, $ctx['movements'], $ctx['date']);
            if ($bal <= 0) {
                continue;
            }
            $amt = $bal * $this->rts($row);
            $closingQty += $bal;
            $closingAmount += $amt;
            if (trim((string) $row->item_group) === 'Diamond (GIA)') {
                $giaAmount += $amt;
            }
        }

        foreach ($ctx['day_movements'] as $m) {
            if ($m->movement_type === 'sale' && ! $this->isMelting($m) && ! $this->isRecreation($m)) {
                $soldQty += (float) $m->quantity;
            }
        }

        return [
            'closing_qty' => round($closingQty, 4),
            'closing_amount' => round($closingAmount, 2),
            'gia_amount' => round($giaAmount, 2),
            'daily_sold_qty' => round($soldQty, 4),
        ];
    }

    private function isMelting(StockMovement $m): bool
    {
        $t = strtolower(trim((string) data_get($m->meta, 'out_type', '')));

        return $t !== '' && str_contains($t, 'melt');
    }

    private function isRecreation(StockMovement $m): bool
    {
        $t = strtolower(trim((string) data_get($m->meta, 'out_type', '')));

        return $t !== '' && str_contains($t, 'recreat');
    }

    /* ------------------------------------------------------------------ */
    /*  Report-1 — Stock Quantity & Value Range Analysis                   */
    /* ------------------------------------------------------------------ */

    private function buildPriceRange(array $ctx): array
    {
        $cats = $this->categoryOrder($ctx['rows']);
        $rows = [];

        foreach ($cats as $cat) {
            $buckets = array_map(fn () => ['qty' => 0.0, 'amount' => 0.0], self::TIERS);
            foreach ($ctx['rows'] as $row) {
                if ($this->categoryForRow($row->item_category) !== $cat) {
                    continue;
                }
                $bal = $this->balanceAsOf($row, $ctx['movements'], $ctx['date']);
                if ($bal <= 0) {
                    continue;
                }
                $price = $this->rts($row);
                foreach (self::TIERS as $i => $tier) {
                    $geMin = $tier['min'] === null || $price >= $tier['min'];
                    $leMax = $tier['max'] === null || $price <= $tier['max'];
                    if ($geMin && $leMax) {
                        $buckets[$i]['qty'] += $bal;
                        $buckets[$i]['amount'] += $bal * $price;
                        break;
                    }
                }
            }
            $rows[] = [
                'category' => $cat,
                'unmapped' => $this->categoryIsUnmapped($cat),
                'buckets' => $buckets,
                'total_qty' => array_sum(array_column($buckets, 'qty')),
                'total_amount' => array_sum(array_column($buckets, 'amount')),
            ];
        }

        $grand = ['buckets' => array_map(fn () => ['qty' => 0.0, 'amount' => 0.0], self::TIERS), 'total_qty' => 0.0, 'total_amount' => 0.0];
        foreach ($rows as $r) {
            foreach ($r['buckets'] as $i => $b) {
                $grand['buckets'][$i]['qty'] += $b['qty'];
                $grand['buckets'][$i]['amount'] += $b['amount'];
            }
            $grand['total_qty'] += $r['total_qty'];
            $grand['total_amount'] += $r['total_amount'];
        }

        return [
            'tiers' => array_column(self::TIERS, 'label'),
            'rows' => array_values(array_filter($rows, fn ($r) => $this->priceRangeRowHasData($r))),
            'grand_total' => $grand,
        ];
    }

    /* ------------------------------------------------------------------ */
    /*  Report-2 — Daily Movement & Balance (Qty + Amount)                 */
    /* ------------------------------------------------------------------ */

    private function buildMovement(array $ctx): array
    {
        $cats = $this->categoryOrder($ctx['rows']);
        $rowsById = $ctx['rows']->keyBy(fn ($r) => (string) $r->id);
        $dayMovements = $ctx['day_movements'];
        $labels = $this->branchDisplayMap((string) $ctx['org']);

        // Shop headers come from inventory INTERNAL PURCHASE / STOCK BRANCH context
        // (same labels as the stock table), then any extra shops from today's movements.
        // Empty shop sub-columns are pruned later per table (Qty vs Amount) when SUM is 0.
        $purchaseCols = $this->inventoryShopColumns($ctx['rows'], $labels);
        if ($purchaseCols === []) {
            foreach ($labels['by_id'] as $label) {
                $purchaseCols[$label] = true;
            }
        }
        $saleCols = $purchaseCols;
        foreach ($dayMovements as $m) {
            $shop = $this->movementShopLabel($m, $rowsById, $dayMovements, $labels);
            if ($shop === null) {
                continue;
            }
            if (in_array($m->movement_type, ['purchase', 'transfer_in'], true)) {
                $purchaseCols[$shop] = true;
            } elseif ($m->movement_type === 'transfer_out') {
                $saleCols[$shop] = true;
            }
        }
        $purchaseCols = $this->sortBranchNames(array_keys($purchaseCols));
        $saleCols = $this->sortBranchNames(array_keys($saleCols));

        $blank = function () use ($purchaseCols, $saleCols) {
            return [
                'opening' => 0.0,
                'purchase' => array_fill_keys($purchaseCols, 0.0),
                'total_purchase' => 0.0,
                'sale' => array_fill_keys($saleCols, 0.0),
                'total_sale' => 0.0,
                'melting' => 0.0,
                'recreation' => 0.0,
                'sold' => 0.0,
                'closing' => 0.0,
            ];
        };

        $qtyRows = [];
        $amtRows = [];
        foreach ($cats as $cat) {
            $qtyRows[$cat] = ['category' => $cat, 'unmapped' => $this->categoryIsUnmapped($cat)] + $blank();
            $amtRows[$cat] = ['category' => $cat, 'unmapped' => $this->categoryIsUnmapped($cat)] + $blank();
        }

        // Opening (strictly before from_date) + Closing (as of to_date) per category.
        foreach ($ctx['rows'] as $row) {
            $cat = $this->categoryForRow($row->item_category);
            if ($cat === null || ! isset($qtyRows[$cat])) {
                continue;
            }
            $open = $this->balanceAsOf($row, $ctx['movements'], $ctx['prev_date']);
            $close = $this->balanceAsOf($row, $ctx['movements'], $ctx['to_date'] ?? $ctx['date']);
            $qtyRows[$cat]['opening'] += $open;
            $qtyRows[$cat]['closing'] += $close;
            $amtRows[$cat]['opening'] += $open * $this->rts($row);
            $amtRows[$cat]['closing'] += $close * $this->rts($row);
        }

        // Range movements per category ([from_date, to_date]).
        foreach ($dayMovements as $m) {
            $inv = $rowsById->get((string) $m->inventory_id);
            if (! $inv) {
                continue;
            }
            $cat = $this->categoryForRow($inv->item_category);
            if ($cat === null || ! isset($qtyRows[$cat])) {
                continue;
            }
            $qty = (float) $m->quantity;
            $amt = $qty * $this->rts($inv);
            $shop = $this->movementShopLabel($m, $rowsById, $dayMovements, $labels);

            if (in_array($m->movement_type, ['purchase', 'transfer_in'], true) && $shop !== null) {
                $qtyRows[$cat]['purchase'][$shop] = ($qtyRows[$cat]['purchase'][$shop] ?? 0) + $qty;
                $qtyRows[$cat]['total_purchase'] += $qty;
                $amtRows[$cat]['purchase'][$shop] = ($amtRows[$cat]['purchase'][$shop] ?? 0) + $amt;
                $amtRows[$cat]['total_purchase'] += $amt;
            } elseif ($m->movement_type === 'transfer_out' && $shop !== null) {
                $qtyRows[$cat]['sale'][$shop] = ($qtyRows[$cat]['sale'][$shop] ?? 0) + $qty;
                $qtyRows[$cat]['total_sale'] += $qty;
                $amtRows[$cat]['sale'][$shop] = ($amtRows[$cat]['sale'][$shop] ?? 0) + $amt;
                $amtRows[$cat]['total_sale'] += $amt;
            } elseif ($m->movement_type === 'sale') {
                if ($this->isMelting($m)) {
                    $qtyRows[$cat]['melting'] += $qty;
                    $amtRows[$cat]['melting'] += $amt;
                } elseif ($this->isRecreation($m)) {
                    $qtyRows[$cat]['recreation'] += $qty;
                    $amtRows[$cat]['recreation'] += $amt;
                } else {
                    $qtyRows[$cat]['sold'] += $qty;
                    $amtRows[$cat]['sold'] += $amt;
                }
            }
        }

        $grand = function (array $rows) use ($purchaseCols, $saleCols) {
            $g = ['opening' => 0.0, 'purchase' => array_fill_keys($purchaseCols, 0.0), 'total_purchase' => 0.0,
                'sale' => array_fill_keys($saleCols, 0.0), 'total_sale' => 0.0,
                'melting' => 0.0, 'recreation' => 0.0, 'sold' => 0.0, 'closing' => 0.0];
            foreach ($rows as $r) {
                $g['opening'] += $r['opening'];
                $g['total_purchase'] += $r['total_purchase'];
                $g['total_sale'] += $r['total_sale'];
                $g['melting'] += $r['melting'];
                $g['recreation'] += $r['recreation'];
                $g['sold'] += $r['sold'];
                $g['closing'] += $r['closing'];
                foreach ($r['purchase'] as $k => $v) {
                    $g['purchase'][$k] = ($g['purchase'][$k] ?? 0) + $v;
                }
                foreach ($r['sale'] as $k => $v) {
                    $g['sale'][$k] = ($g['sale'][$k] ?? 0) + $v;
                }
            }

            return $g;
        };

        $qtyGrand = $grand($qtyRows);
        $amtGrand = $grand($amtRows);

        return [
            'qty_title' => 'Daily Diamond Stock Quantity Movement & Balance Report',
            'amount_title' => self::AMOUNT_TITLE,
            'purchase_columns' => $purchaseCols,
            'sale_columns' => $saleCols,
            'qty_rows' => array_values(array_filter($qtyRows, fn ($r) => $this->movementRowHasData($r))),
            'qty_grand_total' => $qtyGrand,
            'amount_rows' => array_values(array_filter($amtRows, fn ($r) => $this->movementRowHasData($r))),
            'amount_grand_total' => $amtGrand,
        ];
    }

    /**
     * Map raw branch name/id → inventory-style label (mtl_shop_no ?: name).
     *
     * @return array{by_id: array<string, string>, by_name: array<string, string>}
     */
    private function branchDisplayMap(string $orgId): array
    {
        $byId = [];
        $byName = [];
        $branches = Branch::query()
            ->where('organization_id', $orgId)
            ->get(['id', 'name', 'mtl_shop_no']);
        foreach ($branches as $b) {
            $label = trim((string) ($b->mtl_shop_no ?: $b->name));
            if ($label === '') {
                continue;
            }
            $byId[(string) $b->id] = $label;
            $name = trim((string) $b->name);
            $shop = trim((string) ($b->mtl_shop_no ?? ''));
            if ($name !== '') {
                $byName[mb_strtolower($name)] = $label;
            }
            if ($shop !== '') {
                $byName[mb_strtolower($shop)] = $label;
            }
        }

        return ['by_id' => $byId, 'by_name' => $byName];
    }

    /**
     * Shops that appear on inventory rows (INTERNAL PURCHASE / STOCK BRANCH).
     *
     * @return array<string, true>
     */
    private function inventoryShopColumns(Collection $rows, array $labels): array
    {
        $set = [];
        foreach ($rows as $row) {
            foreach ([
                trim((string) ($row->internal_purchase ?? '')),
                trim((string) ($row->stock_branch ?? '')),
            ] as $raw) {
                $label = $this->displayShopLabel($raw, $labels);
                if ($label !== '') {
                    $set[$label] = true;
                }
            }
            foreach ([(string) ($row->branch_id ?? ''), (string) ($row->stock_branch_id ?? '')] as $id) {
                if ($id !== '' && isset($labels['by_id'][$id])) {
                    $set[$labels['by_id'][$id]] = true;
                }
            }
        }

        return $set;
    }

    private function displayShopLabel(string $raw, array $labels): string
    {
        $raw = trim($raw);
        if ($raw === '') {
            return '';
        }
        if (isset($labels['by_id'][$raw])) {
            return $labels['by_id'][$raw];
        }
        $key = mb_strtolower($raw);

        return $labels['by_name'][$key] ?? $raw;
    }

    /**
     * Shop header for Internal Purchase / Internal Sale — same context as inventory
     * INTERNAL PURCHASE / STOCK BRANCH columns (ဆိုင်အမှတ်-၁, Distribution, …).
     */
    private function movementShopLabel(
        StockMovement $m,
        Collection $rowsById,
        Collection $dayMovements,
        array $labels,
    ): ?string {
        $type = (string) $m->movement_type;
        $raw = '';

        if ($type === 'transfer_in') {
            $raw = trim((string) data_get($m->meta, 'source_branch', ''));
            if ($raw === '') {
                $inv = $rowsById->get((string) $m->inventory_id);
                $raw = trim((string) ($inv->internal_purchase ?? ''));
            }
        } elseif ($type === 'transfer_out') {
            $raw = trim((string) data_get($m->meta, 'destination_branch', ''));
            if ($raw === '' && trim((string) ($m->transfer_group ?? '')) !== '') {
                $pair = $dayMovements->first(
                    fn (StockMovement $x) => (string) $x->transfer_group === (string) $m->transfer_group
                        && $x->movement_type === 'transfer_in'
                );
                if ($pair) {
                    $raw = trim((string) ($pair->branch ?? ''));
                    if ($raw === '' && ! empty($pair->branch_id)) {
                        $raw = $labels['by_id'][(string) $pair->branch_id] ?? '';
                    }
                }
            }
        } elseif ($type === 'purchase') {
            // New purchase → column = purchasing shop (not a generic "Purchase" bucket).
            if (! empty($m->branch_id) && isset($labels['by_id'][(string) $m->branch_id])) {
                return $labels['by_id'][(string) $m->branch_id];
            }
            $raw = trim((string) ($m->branch ?? ''));
            if ($raw === '') {
                $inv = $rowsById->get((string) $m->inventory_id);
                if ($inv) {
                    $raw = trim((string) ($inv->stock_branch ?: $inv->internal_purchase ?? ''));
                    if ($raw === '' && ! empty($inv->stock_branch_id)) {
                        return $labels['by_id'][(string) $inv->stock_branch_id]
                            ?? $labels['by_id'][(string) ($inv->branch_id ?? '')]
                            ?? null;
                    }
                    if ($raw === '' && ! empty($inv->branch_id)) {
                        return $labels['by_id'][(string) $inv->branch_id] ?? null;
                    }
                }
            }
        } else {
            return null;
        }

        $label = $this->displayShopLabel($raw, $labels);

        return $label !== '' ? $label : null;
    }

    /* ------------------------------------------------------------------ */
    /*  Report-3 — Daily Stock Balance                                     */
    /* ------------------------------------------------------------------ */

    private function buildBalance(array $ctx): array
    {
        $cats = $this->categoryOrder($ctx['rows']);
        $rows = [];
        $groups = ['diamond' => 'Diamond', 'gia' => 'Diamond (GIA)', 'gem' => 'Gem'];

        foreach ($cats as $cat) {
            $entry = ['category' => $cat, 'unmapped' => $this->categoryIsUnmapped($cat)];
            foreach ($groups as $k => $g) {
                $entry[$k] = ['qty' => 0.0, 'amount' => 0.0];
            }
            foreach ($ctx['rows'] as $row) {
                if ($this->categoryForRow($row->item_category) !== $cat) {
                    continue;
                }
                $bal = $this->balanceAsOf($row, $ctx['movements'], $ctx['date']);
                if ($bal <= 0) {
                    continue;
                }
                $key = match (trim((string) $row->item_group)) {
                    'Diamond' => 'diamond',
                    'Diamond (GIA)' => 'gia',
                    'Gem' => 'gem',
                    default => null,
                };
                if ($key === null) {
                    continue;
                }
                $entry[$key]['qty'] += $bal;
                $entry[$key]['amount'] += $bal * $this->rts($row);
            }
            $entry['total'] = [
                'qty' => $entry['diamond']['qty'] + $entry['gia']['qty'] + $entry['gem']['qty'],
                'amount' => $entry['diamond']['amount'] + $entry['gia']['amount'] + $entry['gem']['amount'],
            ];
            $rows[] = $entry;
        }

        $grand = ['diamond' => ['qty' => 0.0, 'amount' => 0.0], 'gia' => ['qty' => 0.0, 'amount' => 0.0], 'gem' => ['qty' => 0.0, 'amount' => 0.0], 'total' => ['qty' => 0.0, 'amount' => 0.0]];
        foreach ($rows as $r) {
            foreach (['diamond', 'gia', 'gem', 'total'] as $k) {
                $grand[$k]['qty'] += $r[$k]['qty'];
                $grand[$k]['amount'] += $r[$k]['amount'];
            }
        }

        return [
            'rows' => array_values(array_filter($rows, fn ($r) => $this->balanceRowHasData($r))),
            'grand_total' => $grand,
        ];
    }

    /* ------------------------------------------------------------------ */
    /*  Excel export rows                                                  */
    /* ------------------------------------------------------------------ */

    private function sheetRows(int $no, array $ctx, string $section = ''): array
    {
        $meta = $ctx['meta'];
        $header = $meta['company'].' ၊ '.$meta['branch_label'];

        return match ($no) {
            1 => $this->sheetPriceRange($header, $meta, $this->buildPriceRange($ctx)),
            2 => $this->sheetMovement($header, $meta, $this->buildMovement($ctx), $section),
            3 => $this->sheetBalance($header, $meta, $this->buildBalance($ctx)),
        };
    }

    private function sheetPriceRange(string $header, array $meta, array $d): array
    {
        $rows = [];
        $rows[] = [$header, ...array_fill(0, 23, ''), $meta['date_label']];
        $rows[] = [self::TITLES[1]];
        $rows[] = ['Item Category', ...collect($d['tiers'])->flatMap(fn ($t) => [$t, ''])->all(), 'Total', ''];
        $rows[] = ['', ...collect($d['tiers'])->flatMap(fn () => ['Qty', 'Amount'])->all(), 'Qty', 'Amount'];
        if ($d['rows'] === []) {
            $rows[] = [self::EMPTY_MESSAGE];
        } else {
            foreach ($d['rows'] as $r) {
                $rows[] = [$r['category'], ...collect($r['buckets'])->flatMap(fn ($b) => [$this->num($b['qty']), $this->num($b['amount'])])->all(), $this->num($r['total_qty']), $this->num($r['total_amount'])];
            }
        }
        $g = $d['grand_total'];
        $rows[] = ['Grand Total', ...collect($g['buckets'])->flatMap(fn ($b) => [$this->num($b['qty']), $this->num($b['amount'])])->all(), $this->num($g['total_qty']), $this->num($g['total_amount'])];
        $rows[] = [];
        $rows[] = ['Prepared By', ...array_fill(0, 6, ''), 'Checked By', ...array_fill(0, 5, ''), 'Reviewed By', ...array_fill(0, 5, ''), 'Approved By'];

        return $rows;
    }

    private function sheetMovement(string $header, array $meta, array $d, string $section = ''): array
    {
        $build = function (string $title, array $rowsData, array $grand) use ($header, $meta, $d) {
            $rows = [];
            $pCols = $this->visibleMovementBranches($d['purchase_columns'], $grand, 'purchase');
            $sCols = $this->visibleMovementBranches($d['sale_columns'], $grand, 'sale');
            $rows[] = [$header, $meta['date_label']];
            $rows[] = [$title];
            $rows[] = ['Item Category', 'Opening Qty', 'Internal Purchase', ...array_fill(0, count($pCols), ''), 'Internal Sale', ...array_fill(0, count($sCols), ''), 'Melting', 'Recreation', 'Sold', 'Closing'];
            $rows[] = ['', '', ...$pCols, 'Total Inter Purchase', ...$sCols, 'Total Inter Sale', '', '', '', ''];
            if ($rowsData === []) {
                $rows[] = [self::EMPTY_MESSAGE];
            } else {
                foreach ($rowsData as $r) {
                    $rows[] = [
                        $r['category'], $this->num($r['opening']),
                        ...array_map(fn ($c) => $this->num($r['purchase'][$c] ?? 0), $pCols), $this->num($r['total_purchase']),
                        ...array_map(fn ($c) => $this->num($r['sale'][$c] ?? 0), $sCols), $this->num($r['total_sale']),
                        $this->num($r['melting']), $this->num($r['recreation']), $this->num($r['sold']), $this->num($r['closing']),
                    ];
                }
            }
            $rows[] = [
                'Grand Total', $this->num($grand['opening']),
                ...array_map(fn ($c) => $this->num($grand['purchase'][$c] ?? 0), $pCols), $this->num($grand['total_purchase']),
                ...array_map(fn ($c) => $this->num($grand['sale'][$c] ?? 0), $sCols), $this->num($grand['total_sale']),
                $this->num($grand['melting']), $this->num($grand['recreation']), $this->num($grand['sold']), $this->num($grand['closing']),
            ];
            $rows[] = [];
            $rows[] = ['Prepared By', 'Checked By', 'Reviewed By'];

            return $rows;
        };

        $qty = $build($d['qty_title'], $d['qty_rows'], $d['qty_grand_total']);
        $amount = $build($d['amount_title'], $d['amount_rows'], $d['amount_grand_total']);

        if ($section === 'qty') {
            return $qty;
        }
        if ($section === 'amount') {
            return $amount;
        }

        return [...$qty, [], ...$amount];
    }

    private function sheetBalance(string $header, array $meta, array $d): array
    {
        $rows = [];
        $rows[] = [$header, $meta['date_label']];
        $rows[] = [self::TITLES[3]];
        $rows[] = ['Item Category', 'Diamond', '', 'Diamond (GIA)', '', 'Gem', '', 'Total', ''];
        $rows[] = ['', 'Qty', 'Amount', 'Qty', 'Amount', 'Qty', 'Amount', 'Qty', 'Amount'];
        if ($d['rows'] === []) {
            $rows[] = [self::EMPTY_MESSAGE];
        } else {
            foreach ($d['rows'] as $r) {
                $rows[] = [$r['category'],
                    $this->num($r['diamond']['qty']), $this->num($r['diamond']['amount']),
                    $this->num($r['gia']['qty']), $this->num($r['gia']['amount']),
                    $this->num($r['gem']['qty']), $this->num($r['gem']['amount']),
                    $this->num($r['total']['qty']), $this->num($r['total']['amount'])];
            }
        }
        $g = $d['grand_total'];
        $rows[] = ['Grand Total',
            $this->num($g['diamond']['qty']), $this->num($g['diamond']['amount']),
            $this->num($g['gia']['qty']), $this->num($g['gia']['amount']),
            $this->num($g['gem']['qty']), $this->num($g['gem']['amount']),
            $this->num($g['total']['qty']), $this->num($g['total']['amount'])];
        $rows[] = [];
        $rows[] = ['Prepared By', 'Checked By', 'Reviewed By'];

        return $rows;
    }

    private function num(float|int|null $v): string
    {
        if ($v === null) {
            return '';
        }

        return (string) round($v, 2);
    }

    private function isNonZero(float|int|null $v): bool
    {
        return abs((float) ($v ?? 0)) > 0;
    }

    /** Report-1: keep categories with any non-zero Qty / Amount. */
    private function priceRangeRowHasData(array $r): bool
    {
        if ($this->isNonZero($r['total_qty'] ?? 0) || $this->isNonZero($r['total_amount'] ?? 0)) {
            return true;
        }
        foreach ($r['buckets'] ?? [] as $b) {
            if ($this->isNonZero($b['qty'] ?? 0) || $this->isNonZero($b['amount'] ?? 0)) {
                return true;
            }
        }

        return false;
    }

    /** Report-2: keep categories with any non-zero movement / balance cell. */
    private function movementRowHasData(array $r): bool
    {
        foreach (['opening', 'total_purchase', 'total_sale', 'melting', 'recreation', 'sold', 'closing'] as $k) {
            if ($this->isNonZero($r[$k] ?? 0)) {
                return true;
            }
        }
        foreach ($r['purchase'] ?? [] as $v) {
            if ($this->isNonZero($v)) {
                return true;
            }
        }
        foreach ($r['sale'] ?? [] as $v) {
            if ($this->isNonZero($v)) {
                return true;
            }
        }

        return false;
    }

    /** Report-3: keep categories with any non-zero closing Qty / Amount. */
    private function balanceRowHasData(array $r): bool
    {
        foreach (['diamond', 'gia', 'gem', 'total'] as $k) {
            if ($this->isNonZero($r[$k]['qty'] ?? 0) || $this->isNonZero($r[$k]['amount'] ?? 0)) {
                return true;
            }
        }

        return false;
    }

    /**
     * Keep Internal Purchase / Internal Sale shop sub-columns whose column
     * total (grand) is non-zero. Total Inter columns stay separate.
     *
     * @param  list<string>  $columns
     * @return list<string>
     */
    private function visibleMovementBranches(array $columns, array $grand, string $side): array
    {
        $map = $grand[$side] ?? [];

        return array_values(array_filter(
            $columns,
            fn ($c) => $this->isNonZero($map[$c] ?? 0)
        ));
    }

    /* ------------------------------------------------------------------ */
    /*  Helpers                                                            */
    /* ------------------------------------------------------------------ */

    private function giaPriceSums(array $codes): array
    {
        $normalized = array_filter(array_map('trim', $codes));
        if ($normalized === []) {
            return [];
        }

        $sums = [];
        foreach (GiaPrice::query()
            ->where('organization_id', $this->context->organizationId())
            ->whereIn('item_code', $normalized)
            ->with('cards')
            ->get() as $entry) {
            $code = trim((string) ($entry->item_code ?? ''));
            if ($code === '' || $entry->price === null) {
                continue;
            }
            $sums[$code] = ($sums[$code] ?? 0.0) + (float) $entry->price;
        }

        return $sums;
    }

    private function latestAdjustmentsForRows(iterable $rows, string $date): array
    {
        $byId = [];
        $codes = [];
        foreach ($rows as $row) {
            $byId[(string) $row->id] = $row;
            $code = trim((string) ($row->item_code ?? ''));
            if ($code !== '') {
                $codes[$code] = true;
            }
        }
        if ($byId === [] || $codes === []) {
            return [];
        }

        $adjustments = DiamondAdjustment::query()
            ->where('organization_id', $this->context->organizationId())
            ->whereIn('item_code', array_keys($codes))
            ->where('adjustment_date', '<=', $date)
            ->orderByDesc('adjustment_date')
            ->orderByDesc('created_at')
            ->orderByDesc('sort_order')
            ->orderByDesc('id')
            ->get();

        $byRow = [];
        foreach ($adjustments as $adj) {
            if ($adj->inventory_id !== null) {
                $byRow[(string) $adj->inventory_id] ??= $adj;
            }
        }

        $latest = [];
        foreach ($byId as $id => $row) {
            if (isset($byRow[$id])) {
                $latest[$id] = $byRow[$id];
            }
        }

        return $latest;
    }

    /** Order: ဆိုင်အမှတ်-N by Burmese numeral, then Distribution, then others. */
    private function sortBranchNames(array $names): array
    {
        $map = ['၁' => 1, '၂' => 2, '၃' => 3, '၄' => 4, '၅' => 5, '၆' => 6, '၇' => 7, '၈' => 8, '၉' => 9, '၁၀' => 10];
        $rank = function (string $n) use ($map) {
            foreach ($map as $mm => $i) {
                if (
                    str_contains($n, '-'.$mm)
                    || str_contains($n, 'အမှတ် '.$mm)
                    || str_contains($n, 'အမှတ်('.$mm.')')
                    || preg_match('/အမှတ်\s*\(\s*'.$mm.'\s*\)/u', $n)
                ) {
                    return $i;
                }
            }

            return str_contains($n, 'Distribution') ? 90 : 50;
        };
        usort($names, fn ($a, $b) => $rank($a) <=> $rank($b) ?: strcmp($a, $b));

        return array_values($names);
    }

    private function asDate(mixed $v): ?string
    {
        $s = trim((string) ($v ?? ''));
        if ($s === '') {
            return null;
        }
        $t = strtotime($s);

        return $t ? date('Y-m-d', $t) : null;
    }
}
