<?php

namespace App\Modules\FaSr\Controllers;

use App\Modules\Core\Models\Branch;
use App\Modules\FaSr\Models\GoldAdjustment;
use App\Modules\FaSr\Models\GoldInventory;
use App\Modules\FaSr\Models\StockMovement;
use App\Modules\FaSr\Support\GoldWeight;
use App\Modules\FaSr\Support\InventoryMasterData;
use App\Support\OrganizationContext;
use App\Support\OrganizationValidationRules;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Support\Collection;
use PhpOffice\PhpSpreadsheet\Cell\DataType;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Csv as CsvWriter;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx as XlsxWriter;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Reports module — Gold sheets from 29 Software_( Gold Stock )_1.xlsx:
 *   Report-1  Gold Stock Quantity Range Analysis Report (K/P weight tiers)
 *   Report-2  Daily Gold Stock Quantity + Weight (Gram) Movement & Balance Report
 *   Report-3  Daily Gold Stock Balance Report (per-density K/P/Y/Gram + 16-pe total)
 */
class GoldReportController extends Controller
{
    /**
     * Report-1 weight tiers from the workbook — item's total weight in pe
     * (1 kyat = 16 pe). Bounds are [min, max); the last tier is open-ended.
     */
    private const TIERS = [
        ['label' => 'Less than 1P', 'min' => null, 'max' => 1],
        ['label' => 'Between 1P and 2P', 'min' => 1, 'max' => 2],
        ['label' => 'Between 2P and 4P', 'min' => 2, 'max' => 4],
        ['label' => 'Between 4P and 6P', 'min' => 4, 'max' => 6],
        ['label' => 'Between 6P and 8P', 'min' => 6, 'max' => 8],
        ['label' => 'Between 8P and 12P', 'min' => 8, 'max' => 12],
        ['label' => 'Between 12P and 1K', 'min' => 12, 'max' => 16],
        ['label' => 'Between 1K and 1K8P', 'min' => 16, 'max' => 24],
        ['label' => 'Between 1K8P and 2K', 'min' => 24, 'max' => 32],
        ['label' => 'Between 2K and 3K', 'min' => 32, 'max' => 48],
        ['label' => 'Between 3K and 4K', 'min' => 48, 'max' => 64],
        ['label' => 'Between 4K and 5K', 'min' => 64, 'max' => 80],
        ['label' => 'Between 5K and 6K', 'min' => 80, 'max' => 96],
        ['label' => 'Between 6K and 7K', 'min' => 96, 'max' => 112],
        ['label' => 'Between 7K and 8K', 'min' => 112, 'max' => 128],
        ['label' => 'Between 8K and 9K', 'min' => 128, 'max' => 144],
        ['label' => 'Between 9K and 10K', 'min' => 144, 'max' => 160],
        ['label' => 'Above 10K', 'min' => 160, 'max' => null],
    ];

    private const TITLES = [
        1 => 'Gold Stock Quantity Range Analysis Report',
        2 => 'Daily Gold Stock Quantity Movement & Balance Report',
        3 => 'Daily Gold Stock Balance Report',
    ];

    private const GRAM_TITLE = 'Daily Gold Stock Weight (Gram) Movement & Balance Report';

    private const TOTAL_GROUP_LABEL = 'စုစုပေါင်း ( Convert to 16 Density )';

    private const LEGACY_DENSITY_KEY = '__legacy_unmapped_density__';

    private const EMPTY_MESSAGE = 'No data found for the selected branch and date range.';

    /** @var array<string, string> */
    private array $categoryLabelById = [];

    public function __construct(
        private OrganizationContext $context,
        private InventoryMasterData $masterData,
    ) {}

    public function show(Request $request, int|string $report)
    {
        $no = (int) $report;
        abort_unless(in_array($no, [1, 2, 3], true), 404);

        $this->validateReportFilters($request);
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

        $this->validateReportFilters($request);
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
        $filename = sprintf('Gold_Report-%d%s_%s.%s', $no, $sectionSuffix, $rangeSlug, $format);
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

    private function allowLargeInventoryList(): void
    {
        if (ini_get('memory_limit') === '-1') {
            return;
        }

        ini_set('memory_limit', '512M');
    }

    private function resolveContext(Request $request): array
    {
        $this->allowLargeInventoryList();
        $orgId = $this->context->organizationId();
        [$fromDate, $toDate] = $this->resolveDateRange($request);

        $branchId = trim((string) ($request->query('branch_id') ?? ''));
        $user = $request->user();
        if ($user && ! $user->is_super_admin && ! empty($user->branch_id)) {
            $branchId = (string) $user->branch_id;
        }
        $allBranches = $branchId === '' || strtolower($branchId) === 'all';
        $branch = $allBranches ? null : Branch::query()->where('organization_id', $orgId)->find($branchId);

        $rows = GoldInventory::withTrashed()
            ->where('organization_id', $orgId)
            ->where(function ($q) use ($toDate) {
                $q->whereNull('deleted_at')->orWhere('deleted_at', '>', $toDate.' 23:59:59');
            })
            ->get();

        if ($branch) {
            $bid = (string) $branch->id;
            $bname = trim((string) $branch->name);
            $rows = $rows->filter(function (GoldInventory $r) use ($bid, $bname) {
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

        $items = $rows->map(function (GoldInventory $r) use ($adjustments) {
            $row = clone $r;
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

    private function validateReportFilters(Request $request): void
    {
        $request->validate([
            'date' => ['nullable', 'date'],
            'from_date' => ['nullable', 'date'],
            'to_date' => ['nullable', 'date'],
        ]);

        $branchId = trim((string) $request->query('branch_id', ''));
        if ($branchId === '' || strtolower($branchId) === 'all') {
            return;
        }

        $request->validate([
            'branch_id' => [
                'required', 'uuid',
                OrganizationValidationRules::exists(
                    'branches', 'id', $this->context->organizationId(), true,
                ),
            ],
        ]);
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

    private function balanceAsOf(GoldInventory $row, Collection $byRow, string $date): float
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

    /** Per-item closing weight (Excel X = Original + Adjustment gram). */
    private function updateGram(GoldInventory $row): float
    {
        return (float) ($row->update_gram ?? 0);
    }

    /**
     * Density in pe for the 16-density conversion. Numeric prefixes map
     * directly (14, 14.2, 16); karat prefixes convert (18K = 12 pe);
     * unparsable rows fall back to standard 16 pe. Accepts both Latin
     * and Burmese digits, checking the density label too when the
     * prefix is blank or unparsable.
     */
    private function densityPe(GoldInventory $row): float
    {
        $master = $this->densityMasterForRow($row);
        if ($master) {
            return $this->parseDensityPe((string) ($master->prefix ?? ''), (string) $master->name);
        }

        if ($row->density_id !== null) {
            return 0.0;
        }

        return $this->parseDensityPe((string) ($row->density_prefix ?? ''), (string) ($row->density ?? ''));
    }

    private function parseDensityPe(string $prefix, string $label): float
    {
        foreach ([$prefix, $label] as $candidate) {
            $raw = $this->normalizeDigits(trim((string) $candidate));
            if ($raw === '') {
                continue;
            }
            if (preg_match('/([0-9]+(?:\.[0-9]+)?)\s*[kK]/', $raw, $m)) {
                return (float) $m[1] / 24 * 16;
            }
            if (is_numeric($raw)) {
                return (float) $raw;
            }
            if (preg_match('/[0-9]+(?:\.[0-9]+)?/', $raw, $m)) {
                return (float) $m[0];
            }
        }

        return 16.0;
    }

    /** Convert Burmese digits (၀-၉) to ASCII so numeric parsing works. */
    private function normalizeDigits(string $value): string
    {
        return strtr($value, [
            '၀' => '0', '၁' => '1', '၂' => '2', '၃' => '3', '၄' => '4',
            '၅' => '5', '၆' => '6', '၇' => '7', '၈' => '8', '၉' => '9',
        ]);
    }

    /** Gram converted to 16-density equivalent (pure gold content). */
    private function gram16(float $gram, float $pe): float
    {
        return $gram * $pe / 16;
    }

    private function densityKey(GoldInventory $row): string
    {
        $master = $this->densityMasterForRow($row);
        if ($master) {
            return 'density:'.(string) $master->id;
        }
        if ($row->density_id !== null) {
            return '';
        }

        return trim((string) ($row->density ?? '')) === '' ? '' : self::LEGACY_DENSITY_KEY;
    }

    /** @return array<int, object> */
    private function orderedDensityMasters(string $organizationId): array
    {
        $masters = $this->masterData->activeRows($organizationId, 'gold', 'density')->all();
        usort($masters, function ($a, $b) {
            $peOrder = $this->parseDensityPe((string) ($a->prefix ?? ''), (string) $a->name)
                <=> $this->parseDensityPe((string) ($b->prefix ?? ''), (string) $b->name);
            if ($peOrder !== 0) {
                return $peOrder;
            }
            $sortOrder = ((int) ($a->sort_order ?? 0)) <=> ((int) ($b->sort_order ?? 0));
            if ($sortOrder !== 0) {
                return $sortOrder;
            }

            return strcmp((string) $a->name, (string) $b->name);
        });

        return $masters;
    }

    private function densityMasterForRow(GoldInventory $row): ?object
    {
        return $this->masterData->resolveActiveRow(
            (string) $this->context->organizationId(),
            'gold',
            'density',
            $row->density_id,
            $row->density,
        );
    }

    /** Report-3 cells: Qty + decomposed K/P/Y + Gram. */
    private function weightCells(float $qty, float $gram): array
    {
        $parts = GoldWeight::decompose($gram) ?? ['kyat' => 0, 'pe' => 0, 'ywe' => 0];

        return [
            'qty' => round($qty, 4),
            'kyat' => $parts['kyat'],
            'pe' => $parts['pe'],
            'ywe' => round($parts['ywe'], 4),
            'gram' => round($gram, 4),
        ];
    }

    /** Active organization categories define every category row and its order. */
    private function categoryOrder(): array
    {
        $organizationId = (string) $this->context->organizationId();
        $order = [];
        $this->categoryLabelById = [];
        foreach ($this->masterData->activeRows($organizationId, 'gold', 'item_category') as $master) {
            $id = (string) $master->id;
            if (isset($this->categoryLabelById[$id])) {
                continue;
            }
            $order[] = $id;
            $this->categoryLabelById[$id] = (string) $master->name;
        }

        return $order;
    }

    private function categoryLabel(string $id): string
    {
        return $this->categoryLabelById[$id] ?? '';
    }

    private function categoryForRow(GoldInventory $row): ?string
    {
        $master = $this->masterData->resolveActiveRow(
            (string) $this->context->organizationId(),
            'gold',
            'item_category',
            $row->item_category_id,
            $row->item_category,
        );

        return $master ? (string) $master->id : null;
    }

    private function kpis(array $ctx): array
    {
        $closingQty = 0.0;
        $closingGram = 0.0;
        $closingGram16 = 0.0;
        $soldQty = 0.0;

        foreach ($ctx['rows'] as $row) {
            $bal = $this->balanceAsOf($row, $ctx['movements'], $ctx['date']);
            if ($bal <= 0) {
                continue;
            }
            $gram = $this->updateGram($row);
            $closingQty += $bal;
            $closingGram += $bal * $gram;
            $closingGram16 += $bal * $this->gram16($gram, $this->densityPe($row));
        }

        foreach ($ctx['day_movements'] as $m) {
            if ($m->movement_type === 'sale' && ! $this->isMelting($m) && ! $this->isRecreation($m)) {
                $soldQty += (float) $m->quantity;
            }
        }

        return [
            'closing_qty' => round($closingQty, 4),
            'closing_gram' => round($closingGram, 2),
            'closing_gram16' => round($closingGram16, 2),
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
        $cats = $this->categoryOrder();
        $rows = [];

        foreach ($cats as $categoryId) {
            $buckets = array_map(fn () => ['qty' => 0.0, 'amount' => 0.0], self::TIERS);
            foreach ($ctx['rows'] as $row) {
                if ($this->categoryForRow($row) !== $categoryId) {
                    continue;
                }
                $bal = $this->balanceAsOf($row, $ctx['movements'], $ctx['date']);
                if ($bal <= 0) {
                    continue;
                }
                $gram = $this->updateGram($row);
                $pe = (float) (GoldWeight::peTotalOf($gram) ?? 0);
                foreach (self::TIERS as $i => $tier) {
                    $geMin = $tier['min'] === null || $pe >= $tier['min'];
                    $ltMax = $tier['max'] === null || $pe < $tier['max'];
                    if ($geMin && $ltMax) {
                        $buckets[$i]['qty'] += $bal;
                        $buckets[$i]['amount'] += $bal * $gram; // amount slot = total Gram
                        break;
                    }
                }
            }
            $rows[] = [
                'category' => $this->categoryLabel($categoryId),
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
        $cats = $this->categoryOrder();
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
        foreach ($cats as $categoryId) {
            $meta = ['category' => $this->categoryLabel($categoryId)];
            $qtyRows[$categoryId] = $meta + $blank();
            $gramRows[$categoryId] = $meta + $blank();
        }

        foreach ($ctx['rows'] as $row) {
            $categoryId = $this->categoryForRow($row);
            if ($categoryId === null || ! isset($qtyRows[$categoryId])) {
                continue;
            }
            $open = $this->balanceAsOf($row, $ctx['movements'], $ctx['prev_date']);
            $close = $this->balanceAsOf($row, $ctx['movements'], $ctx['to_date'] ?? $ctx['date']);
            $g = $this->updateGram($row);
            $qtyRows[$categoryId]['opening'] += $open;
            $qtyRows[$categoryId]['closing'] += $close;
            $gramRows[$categoryId]['opening'] += $open * $g;
            $gramRows[$categoryId]['closing'] += $close * $g;
        }

        foreach ($dayMovements as $m) {
            $inv = $rowsById->get((string) $m->inventory_id);
            if (! $inv) {
                continue;
            }
            $categoryId = $this->categoryForRow($inv);
            if ($categoryId === null || ! isset($qtyRows[$categoryId])) {
                continue;
            }
            $qty = (float) $m->quantity;
            $gram = $qty * $this->updateGram($inv);
            $shop = $this->movementShopLabel($m, $rowsById, $dayMovements, $labels);

            if (in_array($m->movement_type, ['purchase', 'transfer_in'], true) && $shop !== null) {
                $qtyRows[$categoryId]['purchase'][$shop] = ($qtyRows[$categoryId]['purchase'][$shop] ?? 0) + $qty;
                $qtyRows[$categoryId]['total_purchase'] += $qty;
                $gramRows[$categoryId]['purchase'][$shop] = ($gramRows[$categoryId]['purchase'][$shop] ?? 0) + $gram;
                $gramRows[$categoryId]['total_purchase'] += $gram;
            } elseif ($m->movement_type === 'transfer_out' && $shop !== null) {
                $qtyRows[$categoryId]['sale'][$shop] = ($qtyRows[$categoryId]['sale'][$shop] ?? 0) + $qty;
                $qtyRows[$categoryId]['total_sale'] += $qty;
                $gramRows[$categoryId]['sale'][$shop] = ($gramRows[$categoryId]['sale'][$shop] ?? 0) + $gram;
                $gramRows[$categoryId]['total_sale'] += $gram;
            } elseif ($m->movement_type === 'sale') {
                if ($this->isMelting($m)) {
                    $qtyRows[$categoryId]['melting'] += $qty;
                    $gramRows[$categoryId]['melting'] += $gram;
                } elseif ($this->isRecreation($m)) {
                    $qtyRows[$categoryId]['recreation'] += $qty;
                    $gramRows[$categoryId]['recreation'] += $gram;
                } else {
                    $qtyRows[$categoryId]['sold'] += $qty;
                    $gramRows[$categoryId]['sold'] += $gram;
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

    /**
     * Report-3: closing stock per Item Category, split into density groups
     * (Qty / K / P / Y / Gram) plus a Total column converted to 16-density
     * equivalent (gram × density_pe / 16 = pure gold content).
     */
    private function buildBalance(array $ctx): array
    {
        $cats = $this->categoryOrder();

        // Active Master Data densities are the primary columns; orphan strings
        // share a single trailing bucket until legacy rows are cleaned up.
        $densityColumns = [];
        foreach ($this->orderedDensityMasters((string) $ctx['org']) as $master) {
            $key = 'density:'.(string) $master->id;
            $densityColumns[] = [
                'key' => $key,
                'label' => (string) $master->name,
                'prefix' => (string) ($master->prefix ?? ''),
                'pe' => round($this->parseDensityPe((string) ($master->prefix ?? ''), (string) $master->name), 4),
                'unmapped' => false,
            ];
        }

        $legacyDensityLabels = [];
        foreach ($ctx['rows'] as $row) {
            if ($this->categoryForRow($row) !== null
                && trim((string) ($row->density ?? '')) !== ''
                && $this->densityKey($row) === self::LEGACY_DENSITY_KEY) {
                $legacyDensityLabels[$this->masterData->normalize((string) $row->density)] = trim((string) $row->density);
            }
        }
        if ($legacyDensityLabels !== []) {
            $densityColumns[] = [
                'key' => self::LEGACY_DENSITY_KEY,
                'label' => 'Unmapped / legacy',
                'prefix' => null,
                'pe' => null,
                'unmapped' => true,
                'legacy_values' => array_values($legacyDensityLabels),
            ];
        }

        $blankGroups = function () use ($densityColumns) {
            $groups = [];
            foreach ($densityColumns as $c) {
                $groups[$c['key']] = ['qty' => 0.0, 'gram' => 0.0];
            }

            return $groups;
        };

        $rows = [];
        foreach ($cats as $categoryId) {
            $groups = $blankGroups();
            $totalQty = 0.0;
            $totalGram16 = 0.0;
            foreach ($ctx['rows'] as $row) {
                if ($this->categoryForRow($row) !== $categoryId) {
                    continue;
                }
                $bal = $this->balanceAsOf($row, $ctx['movements'], $ctx['date']);
                if ($bal <= 0) {
                    continue;
                }
                $key = $this->densityKey($row);
                if ($key === '' || ! isset($groups[$key])) {
                    continue;
                }
                $gram = $this->updateGram($row);
                $groups[$key]['qty'] += $bal;
                $groups[$key]['gram'] += $bal * $gram;
                $totalQty += $bal;
                $totalGram16 += $bal * $this->gram16($gram, $this->densityPe($row));
            }

            $cells = [];
            foreach ($groups as $key => $g) {
                $cells[$key] = $this->weightCells($g['qty'], $g['gram']);
            }
            $rows[] = [
                'category' => $this->categoryLabel($categoryId),
                'groups' => $cells,
                'total' => $this->weightCells($totalQty, $totalGram16),
            ];
        }

        $grandGroups = $blankGroups();
        $grandQty = 0.0;
        $grandGram16 = 0.0;
        foreach ($ctx['rows'] as $row) {
            if ($this->categoryForRow($row) === null) {
                continue;
            }
            $bal = $this->balanceAsOf($row, $ctx['movements'], $ctx['date']);
            if ($bal <= 0) {
                continue;
            }
            $key = $this->densityKey($row);
            if ($key === '' || ! isset($grandGroups[$key])) {
                continue;
            }
            $gram = $this->updateGram($row);
            $grandGroups[$key]['qty'] += $bal;
            $grandGroups[$key]['gram'] += $bal * $gram;
            $grandQty += $bal;
            $grandGram16 += $bal * $this->gram16($gram, $this->densityPe($row));
        }
        $grandCells = [];
        foreach ($grandGroups as $key => $g) {
            $grandCells[$key] = $this->weightCells($g['qty'], $g['gram']);
        }

        return [
            'density_columns' => $densityColumns,
            'rows' => array_values(array_filter($rows, fn ($r) => $this->balanceRowHasData($r))),
            'grand_total' => [
                'groups' => $grandCells,
                'total' => $this->weightCells($grandQty, $grandGram16),
            ],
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
        $build = function (
            string $title,
            array $rowsData,
            array $grand,
            string $open,
            string $close,
            bool $weightBreakdown = false,
        ) use ($header, $meta, $d) {
            $rows = [];
            $pCols = $this->visibleMovementBranches($d['purchase_columns'], $grand, 'purchase');
            $sCols = $this->visibleMovementBranches($d['sale_columns'], $grand, 'sale');
            $parts = ['ကျပ်', 'ပဲ', 'ရွေး', 'Gram'];
            $measure = function ($value) use ($weightBreakdown): array {
                if (! $weightBreakdown) {
                    return [$this->num($value)];
                }
                $parts = GoldWeight::decompose((float) $value) ?? ['kyat' => 0, 'pe' => 0, 'ywe' => 0];

                return [
                    $this->num($parts['kyat']),
                    $this->num($parts['pe']),
                    $this->num($parts['ywe']),
                    $this->num($value),
                ];
            };
            $groupHeader = fn (string $label, int $width) => [$label, ...array_fill(0, max(0, $width - 1), '')];
            $branchHeader = fn (array $columns) => collect($columns)->flatMap(
                fn ($column) => $groupHeader($column, 4)
            )->all();
            $rows[] = [$header, $meta['date_label']];
            $rows[] = [$title];
            if ($weightBreakdown) {
                $rows[] = [
                    'Item Category',
                    ...$groupHeader($open, 4),
                    ...$groupHeader('Internal Purchase', (count($pCols) + 1) * 4),
                    ...$groupHeader('Internal Sale', (count($sCols) + 1) * 4),
                    ...$groupHeader('Melting', 4),
                    ...$groupHeader('Recreation', 4),
                    ...$groupHeader('Sold', 4),
                    ...$groupHeader($close, 4),
                ];
                $rows[] = [
                    '',
                    ...$parts,
                    ...$branchHeader($pCols),
                    ...$groupHeader('Total Inter Purchase', 4),
                    ...$branchHeader($sCols),
                    ...$groupHeader('Total Inter Sale', 4),
                    ...$parts,
                    ...$parts,
                    ...$parts,
                    ...$parts,
                ];
                $rows[] = [
                    '',
                    ...array_fill(0, 4, ''),
                    ...collect([...$pCols, 'Total Inter Purchase'])->flatMap(fn () => $parts)->all(),
                    ...collect([...$sCols, 'Total Inter Sale'])->flatMap(fn () => $parts)->all(),
                    ...array_fill(0, 16, ''),
                ];
            } else {
                $rows[] = ['Item Category', $open, 'Internal Purchase', ...array_fill(0, count($pCols), ''), 'Internal Sale', ...array_fill(0, count($sCols), ''), 'Melting', 'Recreation', 'Sold', $close];
                $rows[] = ['', '', ...$pCols, 'Total Inter Purchase', ...$sCols, 'Total Inter Sale', '', '', '', ''];
            }
            if ($rowsData === []) {
                $rows[] = [self::EMPTY_MESSAGE];
            } else {
                foreach ($rowsData as $r) {
                    $rows[] = [
                        $r['category'], ...$measure($r['opening']),
                        ...array_merge(...array_map(fn ($c) => $measure($r['purchase'][$c] ?? 0), $pCols)), ...$measure($r['total_purchase']),
                        ...array_merge(...array_map(fn ($c) => $measure($r['sale'][$c] ?? 0), $sCols)), ...$measure($r['total_sale']),
                        ...$measure($r['melting']), ...$measure($r['recreation']), ...$measure($r['sold']), ...$measure($r['closing']),
                    ];
                }
            }
            $rows[] = [
                'Grand Total', ...$measure($grand['opening']),
                ...array_merge(...array_map(fn ($c) => $measure($grand['purchase'][$c] ?? 0), $pCols)), ...$measure($grand['total_purchase']),
                ...array_merge(...array_map(fn ($c) => $measure($grand['sale'][$c] ?? 0), $sCols)), ...$measure($grand['total_sale']),
                ...$measure($grand['melting']), ...$measure($grand['recreation']), ...$measure($grand['sold']), ...$measure($grand['closing']),
            ];
            $rows[] = [];
            $rows[] = ['Prepared By', 'Checked By', 'Reviewed By'];

            return $rows;
        };

        $qty = $build($d['qty_title'], $d['qty_rows'], $d['qty_grand_total'], 'Opening Qty', 'Closing Qty');
        $amount = $build($d['amount_title'], $d['amount_rows'], $d['amount_grand_total'], 'Opening Gram', 'Closing Gram', true);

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
        $cols = $this->visibleDensityColumns($d);
        $labels = [...array_column($cols, 'label'), self::TOTAL_GROUP_LABEL];
        $rows = [];
        $rows[] = [$header, ...array_fill(0, 30, ''), $meta['date_label']];
        $rows[] = [self::TITLES[3]];
        $rows[] = ['Item Category', ...collect($labels)->flatMap(fn ($l) => [$l, '', '', '', ''])->all()];
        $rows[] = ['', ...collect($labels)->flatMap(fn () => ['Qty', 'K', 'P', 'Y', 'Gram'])->all()];
        $emit = function (string $name, array $groups, array $total) use ($cols) {
            $cells = [];
            foreach ($cols as $c) {
                $g = $groups[$c['key']] ?? ['qty' => 0, 'kyat' => 0, 'pe' => 0, 'ywe' => 0, 'gram' => 0];
                $cells[] = [$this->num($g['qty']), $this->num($g['kyat']), $this->num($g['pe']), $this->num($g['ywe']), $this->num($g['gram'])];
            }
            $cells[] = [$this->num($total['qty']), $this->num($total['kyat']), $this->num($total['pe']), $this->num($total['ywe']), $this->num($total['gram'])];

            return [$name, ...collect($cells)->flatten(1)->all()];
        };
        if ($d['rows'] === []) {
            $rows[] = [self::EMPTY_MESSAGE];
        } else {
            foreach ($d['rows'] as $r) {
                $rows[] = $emit($r['category'], $r['groups'], $r['total']);
            }
        }
        $g = $d['grand_total'];
        $rows[] = $emit('Grand Total', $g['groups'], $g['total']);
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

    /** Report-3: keep categories with any non-zero closing Qty / Gram. */
    private function balanceRowHasData(array $r): bool
    {
        if ($this->isNonZero($r['total']['qty'] ?? 0) || $this->isNonZero($r['total']['gram'] ?? 0)) {
            return true;
        }
        foreach ($r['groups'] ?? [] as $g) {
            if ($this->isNonZero($g['qty'] ?? 0) || $this->isNonZero($g['gram'] ?? 0)) {
                return true;
            }
        }

        return false;
    }

    /**
     * Report-3: keep density columns whose grand total has any Qty / K / P / Y / Gram.
     * The Convert-to-16 Total column stays separate.
     *
     * @param  array<string, mixed>  $d
     * @return list<array<string, mixed>>
     */
    private function visibleDensityColumns(array $d): array
    {
        $groups = $d['grand_total']['groups'] ?? [];

        return array_values(array_filter(
            $d['density_columns'] ?? [],
            function ($c) use ($groups) {
                $g = $groups[$c['key']] ?? [];

                return $this->isNonZero($g['qty'] ?? 0)
                    || $this->isNonZero($g['kyat'] ?? 0)
                    || $this->isNonZero($g['pe'] ?? 0)
                    || $this->isNonZero($g['ywe'] ?? 0)
                    || $this->isNonZero($g['gram'] ?? 0);
            }
        ));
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

    private function latestAdjustmentsForRows(iterable $rows, string $date): array
    {
        $byId = [];
        foreach ($rows as $row) {
            $byId[(string) $row->id] = $row;
        }
        if ($byId === []) {
            return [];
        }

        $adjustments = GoldAdjustment::query()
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
