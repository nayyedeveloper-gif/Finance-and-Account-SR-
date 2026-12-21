<?php

namespace App\Modules\FaSr\Controllers;

use App\Modules\Core\Models\Branch;
use App\Modules\FaSr\Models\PlatinumAdjustment;
use App\Modules\FaSr\Models\PlatinumInventory;
use App\Modules\FaSr\Models\StockMovement;
use App\Modules\FaSr\Support\InventoryMasterData;
use App\Support\OrganizationContext;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Support\Collection;
use PhpOffice\PhpSpreadsheet\Cell\DataType;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Csv as CsvWriter;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx as XlsxWriter;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Reports module — Platinum sheets from 29 Software_( Platinum Stock )_1.xlsx:
 *   Report-1  Platinum Stock Quantity & Weight (Gram) Range Analysis Report
 *   Report-2  Daily Platinum Stock Quantity + Weight (Gram) Movement & Balance Report
 *   Report-3  Daily Platinum Stock Balance Report
 */
class PlatinumReportController extends Controller
{
    /** Report-1's 14 exact Ready-to-Sale Gram weight tiers. */
    private const TIERS = [
        ['label' => '1G အောက်', 'min' => null, 'max' => 0.999999],
        ['label' => '1G နှင့် 2G ကြား', 'min' => 1.0, 'max' => 1.999999],
        ['label' => '2G နှင့် 3G ကြား', 'min' => 2.0, 'max' => 2.999999],
        ['label' => '3G နှင့် 4G ကြား', 'min' => 3.0, 'max' => 3.999999],
        ['label' => '4G နှင့် 5G ကြား', 'min' => 4.0, 'max' => 4.999999],
        ['label' => '5G နှင့် 6G ကြား', 'min' => 5.0, 'max' => 5.999999],
        ['label' => '6G နှင့် 7G ကြား', 'min' => 6.0, 'max' => 6.999999],
        ['label' => '7G နှင့် 8G ကြား', 'min' => 7.0, 'max' => 7.999999],
        ['label' => '8G နှင့် 9G ကြား', 'min' => 8.0, 'max' => 8.999999],
        ['label' => '9G နှင့် 10G ကြား', 'min' => 9.0, 'max' => 9.999999],
        ['label' => '10G နှင့် 15G ကြား', 'min' => 10.0, 'max' => 14.999999],
        ['label' => '15G နှင့် 20G ကြား', 'min' => 15.0, 'max' => 19.999999],
        ['label' => '20G နှင့် 25G ကြား', 'min' => 20.0, 'max' => 24.999999],
        ['label' => '25G နှင့် အထက်', 'min' => 25.0, 'max' => null],
    ];

    private const TITLES = [
        1 => 'Platinum Stock Quantity & Weight (Gram) Range Analysis Report',
        2 => 'Daily Platinum Stock Quantity Movement & Balance Report',
        3 => 'Daily Platinum Stock Balance Report',
    ];

    private const GRAM_TITLE = 'Daily Platinum Stock Weight (Gram) Movement & Balance Report';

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
            1 => $this->buildWeightRange($ctx),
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
        $filename = sprintf('Platinum_Report-%d%s_%s.%s', $no, $sectionSuffix, $rangeSlug, $format);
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

    private function resolveContext(Request $request): array
    {
        $orgId = $this->context->organizationId();
        [$fromDate, $toDate] = $this->resolveDateRange($request);

        $branchId = trim((string) ($request->query('branch_id') ?? ''));
        $user = $request->user();
        if ($user && ! $user->is_super_admin && ! empty($user->branch_id)) {
            $branchId = (string) $user->branch_id;
        }
        $allBranches = $branchId === '' || strtolower($branchId) === 'all';
        $branch = $allBranches ? null : Branch::query()->where('organization_id', $orgId)->find($branchId);

        $rows = PlatinumInventory::withTrashed()
            ->where('organization_id', $orgId)
            ->where(function ($q) use ($toDate) {
                $q->whereNull('deleted_at')->orWhere('deleted_at', '>', $toDate.' 23:59:59');
            })
            ->get();

        if ($branch) {
            $bid = (string) $branch->id;
            $bname = trim((string) $branch->name);
            $rows = $rows->filter(function (PlatinumInventory $r) use ($bid, $bname) {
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

        $adjustments = $ids === [] ? [] : $this->latestAdjustmentsForRows($rows, $toDate);

        $items = $rows->map(function (PlatinumInventory $r) use ($adjustments) {
            $row = clone $r;
            $adj = $adjustments[(string) $row->id] ?? null;
            if ($adj) {
                $row->withAdjustment($adj);
            }

            return $row;
        })->values();

        $defaultGramPrice = $this->latestGramPrice($orgId, $toDate, $items);
        $override = $request->query('gram_price');
        $gramPrice = $override !== null && $override !== ''
            ? (float) $override
            : $defaultGramPrice;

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
            'gram_price' => $gramPrice,
            'meta' => [
                'company' => '29 စိန်ရွှေ ရတနာဆိုင်',
                'branch_label' => $allBranches ? 'All Branches' : 'ဆိုင်အမှတ် ( '.$branchLabel.' )',
                'branch_name' => $allBranches ? 'All Branches' : ($branch->name ?? ''),
                'date' => $toDate,
                'from_date' => $fromDate,
                'to_date' => $toDate,
                'date_label' => $dateLabel,
                'gram_price' => $gramPrice,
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

    private function balanceAsOf(PlatinumInventory $row, Collection $byRow, string $date): float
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

    /** Ready-to-Sale Gram (Excel P = N + O). */
    private function rtsGram(PlatinumInventory $row): float
    {
        return (float) ($row->ready_to_sale_gram ?? 0);
    }

    private function categoryOrder(Collection $rows): array
    {
        $organizationId = (string) $this->context->organizationId();
        $order = [];
        $this->categoryLabelByNormalized = [];
        $this->unmappedCategoryKeys = [];
        foreach ($this->masterData->activeRows($organizationId, 'platinum', 'item_category') as $master) {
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

    private function kpis(array $ctx): array
    {
        $closingQty = 0.0;
        $closingGram = 0.0;
        $soldQty = 0.0;

        foreach ($ctx['rows'] as $row) {
            $bal = $this->balanceAsOf($row, $ctx['movements'], $ctx['date']);
            if ($bal <= 0) {
                continue;
            }
            $closingQty += $bal;
            $closingGram += $bal * $this->rtsGram($row);
        }

        foreach ($ctx['day_movements'] as $m) {
            if ($m->movement_type === 'sale' && ! $this->isMelting($m) && ! $this->isRecreation($m)) {
                $soldQty += (float) $m->quantity;
            }
        }

        return [
            'closing_qty' => round($closingQty, 4),
            'closing_gram' => round($closingGram, 2),
            'gram_price' => round((float) $ctx['gram_price'], 2),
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

    private function buildWeightRange(array $ctx): array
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
                $gram = $this->rtsGram($row);
                foreach (self::TIERS as $i => $tier) {
                    $geMin = $tier['min'] === null || $gram >= $tier['min'];
                    $leMax = $tier['max'] === null || $gram <= $tier['max'];
                    if ($geMin && $leMax) {
                        $buckets[$i]['qty'] += $bal;
                        $buckets[$i]['amount'] += $bal * $gram; // amount slot = total Gram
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
            'value_label' => 'Gram',
            'rows' => array_values(array_filter($rows, fn ($r) => $this->priceRangeRowHasData($r))),
            'grand_total' => $grand,
        ];
    }

    private function buildMovement(array $ctx): array
    {
        $cats = $this->categoryOrder($ctx['rows']);
        $rowsById = $ctx['rows']->keyBy(fn ($r) => (string) $r->id);
        $dayMovements = $ctx['day_movements'];
        $labels = $this->branchDisplayMap((string) $ctx['org']);

        // Shop headers from inventory INTERNAL PURCHASE / STOCK BRANCH context.
        // Empty shop sub-columns are pruned later per table (Qty vs Gram) when SUM is 0.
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
        $gramRows = [];
        foreach ($cats as $cat) {
            $meta = ['category' => $cat, 'unmapped' => $this->categoryIsUnmapped($cat)];
            $qtyRows[$cat] = $meta + $blank();
            $gramRows[$cat] = $meta + $blank();
        }

        foreach ($ctx['rows'] as $row) {
            $cat = $this->categoryForRow($row->item_category);
            if ($cat === null || ! isset($qtyRows[$cat])) {
                continue;
            }
            $open = $this->balanceAsOf($row, $ctx['movements'], $ctx['prev_date']);
            $close = $this->balanceAsOf($row, $ctx['movements'], $ctx['to_date'] ?? $ctx['date']);
            $g = $this->rtsGram($row);
            $qtyRows[$cat]['opening'] += $open;
            $qtyRows[$cat]['closing'] += $close;
            $gramRows[$cat]['opening'] += $open * $g;
            $gramRows[$cat]['closing'] += $close * $g;
        }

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
            $gram = $qty * $this->rtsGram($inv);
            $shop = $this->movementShopLabel($m, $rowsById, $dayMovements, $labels);

            if (in_array($m->movement_type, ['purchase', 'transfer_in'], true) && $shop !== null) {
                $qtyRows[$cat]['purchase'][$shop] = ($qtyRows[$cat]['purchase'][$shop] ?? 0) + $qty;
                $qtyRows[$cat]['total_purchase'] += $qty;
                $gramRows[$cat]['purchase'][$shop] = ($gramRows[$cat]['purchase'][$shop] ?? 0) + $gram;
                $gramRows[$cat]['total_purchase'] += $gram;
            } elseif ($m->movement_type === 'transfer_out' && $shop !== null) {
                $qtyRows[$cat]['sale'][$shop] = ($qtyRows[$cat]['sale'][$shop] ?? 0) + $qty;
                $qtyRows[$cat]['total_sale'] += $qty;
                $gramRows[$cat]['sale'][$shop] = ($gramRows[$cat]['sale'][$shop] ?? 0) + $gram;
                $gramRows[$cat]['total_sale'] += $gram;
            } elseif ($m->movement_type === 'sale') {
                if ($this->isMelting($m)) {
                    $qtyRows[$cat]['melting'] += $qty;
                    $gramRows[$cat]['melting'] += $gram;
                } elseif ($this->isRecreation($m)) {
                    $qtyRows[$cat]['recreation'] += $qty;
                    $gramRows[$cat]['recreation'] += $gram;
                } else {
                    $qtyRows[$cat]['sold'] += $qty;
                    $gramRows[$cat]['sold'] += $gram;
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
        $gramGrand = $grand($gramRows);

        return [
            'qty_title' => self::TITLES[2],
            'amount_title' => self::GRAM_TITLE,
            'value_label' => 'Gram',
            'purchase_columns' => $purchaseCols,
            'sale_columns' => $saleCols,
            'qty_rows' => array_values(array_filter($qtyRows, fn ($r) => $this->movementRowHasData($r))),
            'qty_grand_total' => $qtyGrand,
            'amount_rows' => array_values(array_filter($gramRows, fn ($r) => $this->movementRowHasData($r))),
            'amount_grand_total' => $gramGrand,
        ];
    }

    /**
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

    private function buildBalance(array $ctx): array
    {
        $cats = $this->categoryOrder($ctx['rows']);
        $price = (float) $ctx['gram_price'];
        $rows = [];

        foreach ($cats as $cat) {
            $qty = 0.0;
            $gram = 0.0;
            foreach ($ctx['rows'] as $row) {
                if ($this->categoryForRow($row->item_category) !== $cat) {
                    continue;
                }
                $bal = $this->balanceAsOf($row, $ctx['movements'], $ctx['date']);
                if ($bal <= 0) {
                    continue;
                }
                $qty += $bal;
                $gram += $bal * $this->rtsGram($row);
            }
            $rows[] = [
                'category' => $cat,
                'unmapped' => $this->categoryIsUnmapped($cat),
                'platinum' => ['qty' => $qty, 'gram' => $gram],
                'total' => ['qty' => $qty, 'amount' => $gram * $price],
            ];
        }

        $grand = [
            'platinum' => ['qty' => 0.0, 'gram' => 0.0],
            'total' => ['qty' => 0.0, 'amount' => 0.0],
        ];
        foreach ($rows as $r) {
            $grand['platinum']['qty'] += $r['platinum']['qty'];
            $grand['platinum']['gram'] += $r['platinum']['gram'];
            $grand['total']['qty'] += $r['total']['qty'];
            $grand['total']['amount'] += $r['total']['amount'];
        }

        return [
            'gram_price' => $price,
            'rows' => array_values(array_filter($rows, fn ($r) => $this->balanceRowHasData($r))),
            'grand_total' => $grand,
        ];
    }

    private function sheetRows(int $no, array $ctx, string $section = ''): array
    {
        $meta = $ctx['meta'];
        $header = $meta['company'].' ၊ '.$meta['branch_label'];

        return match ($no) {
            1 => $this->sheetWeightRange($header, $meta, $this->buildWeightRange($ctx)),
            2 => $this->sheetMovement($header, $meta, $this->buildMovement($ctx), $section),
            3 => $this->sheetBalance($header, $meta, $this->buildBalance($ctx)),
        };
    }

    private function sheetWeightRange(string $header, array $meta, array $d): array
    {
        $rows = [];
        $rows[] = [$header, ...array_fill(0, 28, ''), $meta['date_label']];
        $rows[] = [self::TITLES[1]];
        $rows[] = ['Item Category', ...collect($d['tiers'])->flatMap(fn ($t) => [$t, ''])->all(), 'Total', ''];
        $rows[] = ['', ...collect($d['tiers'])->flatMap(fn () => ['Qty', 'Gram'])->all(), 'Qty', 'Gram'];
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
        $build = function (string $title, array $rowsData, array $grand, string $open, string $close) use ($header, $meta, $d) {
            $rows = [];
            $pCols = $this->visibleMovementBranches($d['purchase_columns'], $grand, 'purchase');
            $sCols = $this->visibleMovementBranches($d['sale_columns'], $grand, 'sale');
            $rows[] = [$header, $meta['date_label']];
            $rows[] = [$title];
            $rows[] = ['Item Category', $open, 'Internal Purchase', ...array_fill(0, count($pCols), ''), 'Internal Sale', ...array_fill(0, count($sCols), ''), 'Melting', 'Recreation', 'Sold', $close];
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

        $qty = $build($d['qty_title'], $d['qty_rows'], $d['qty_grand_total'], 'Opening Qty', 'Closing Qty');
        $amount = $build($d['amount_title'], $d['amount_rows'], $d['amount_grand_total'], 'Opening Gram', 'Closing Gram');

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
        $rows[] = [self::TITLES[3], '1 Gram Price', $this->num($d['gram_price'] ?? $meta['gram_price'] ?? 0)];
        $rows[] = ['Item Category', 'Platinum', '', 'Total', ''];
        $rows[] = ['', 'Qty', 'Gram', 'Qty', 'Amount'];
        if ($d['rows'] === []) {
            $rows[] = [self::EMPTY_MESSAGE];
        } else {
            foreach ($d['rows'] as $r) {
                $rows[] = [
                    $r['category'],
                    $this->num($r['platinum']['qty']), $this->num($r['platinum']['gram']),
                    $this->num($r['total']['qty']), $this->num($r['total']['amount']),
                ];
            }
        }
        $g = $d['grand_total'];
        $rows[] = [
            'Grand Total',
            $this->num($g['platinum']['qty']), $this->num($g['platinum']['gram']),
            $this->num($g['total']['qty']), $this->num($g['total']['amount']),
        ];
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

    /** Report-1: keep categories with any non-zero Qty / Gram. */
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

    /** Report-3: keep categories with any non-zero closing Qty / Gram / Amount. */
    private function balanceRowHasData(array $r): bool
    {
        if (
            $this->isNonZero($r['platinum']['qty'] ?? 0)
            || $this->isNonZero($r['platinum']['gram'] ?? 0)
            || $this->isNonZero($r['total']['qty'] ?? 0)
            || $this->isNonZero($r['total']['amount'] ?? 0)
        ) {
            return true;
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

    private function latestGramPrice(string $orgId, string $date, Collection $items): float
    {
        $fromItems = $items
            ->filter(fn (PlatinumInventory $r) => $r->gram_price !== null && (float) $r->gram_price > 0)
            ->sortByDesc(fn (PlatinumInventory $r) => $r->register_date?->toDateString() ?? '')
            ->first();
        if ($fromItems) {
            return (float) $fromItems->gram_price;
        }

        $row = PlatinumInventory::query()
            ->where('organization_id', $orgId)
            ->whereNotNull('gram_price')
            ->where('gram_price', '>', 0)
            ->where(function ($q) use ($date) {
                $q->whereNull('register_date')->orWhere('register_date', '<=', $date);
            })
            ->orderByDesc('register_date')
            ->orderByDesc('updated_at')
            ->first();

        return $row ? (float) $row->gram_price : 0.0;
    }

    private function latestAdjustmentsForRows(iterable $rows, string $date): array
    {
        $byId = [];
        foreach ($rows as $row) {
            $byId[(string) $row->id] = $row;
        }
        if ($byId === []) {
            return [];
        }

        $adjustments = PlatinumAdjustment::query()
            ->where('organization_id', $this->context->organizationId())
            ->whereIn('inventory_id', array_keys($byId))
            ->where('adjustment_date', '<=', $date)
            ->orderByDesc('adjustment_date')
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->get();

        $latest = [];
        foreach ($adjustments as $adj) {
            if ($adj->inventory_id !== null) {
                $latest[(string) $adj->inventory_id] ??= $adj;
            }
        }

        return $latest;
    }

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
