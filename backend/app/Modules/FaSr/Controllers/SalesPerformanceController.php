<?php

namespace App\Modules\FaSr\Controllers;

use App\Modules\Core\Models\Branch;
use App\Modules\FaSr\Support\GoldWeight;
use App\Support\OrganizationContext;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Support\Facades\DB;
use PhpOffice\PhpSpreadsheet\Cell\Coordinate;
use PhpOffice\PhpSpreadsheet\Cell\DataType;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Csv as CsvWriter;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx as XlsxWriter;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Sales Performance sheets from BOD Report_1.xlsx:
 *   all-net      All Branch Net Sale
 *   ns-density   NS(Density)
 *   sale         Sale Report
 *   key-account  Key Account Sale Report
 *
 * Shop 1 is Offline + Online. Every other shop is Offline only.
 * Distribution is omitted. Blank operation_group counts as Operation Sale.
 * Gold-family Change vouchers are counted with Return.
 * All Net Sales and Sale Report keep Gold NK inside Shan Shan NK Gold.
 * Key Account Sale Report splits Gold NK from Shan Shan NK.
 */
class SalesPerformanceController extends Controller
{
    private const SHEET_METALS = [
        'diamond' => 'Diamond',
        'platinum' => 'Platinum',
        'gold' => 'Gold',
        'gold-nk' => 'Shan Shan NK Gold',
        'gold-ac' => 'Gold AC',
    ];

    private const KEY_METALS = [
        'diamond' => 'Diamond',
        'platinum' => 'Platinum',
        'gold' => 'Gold',
        'shan-shan' => 'Shan Shan NK Gold',
        'gold-ac' => 'Gold AC',
        'gold-nk' => 'Gold NK',
    ];

    private const PV_METAL = [
        'Diamond' => 'diamond',
        'Platinum' => 'platinum',
        'Gold' => 'gold',
        'AC Gold' => 'gold-ac',
        'Shan Shan NK' => 'gold-nk',
        'Gold NK' => 'gold-nk',
    ];

    private const REPORTS = ['sale', 'all-net', 'ns-density', 'key-account'];

    private const TITLES = [
        'sale' => 'All Branch Sale Report',
        'all-net' => 'All Net Sales Analysis',
        'ns-density' => 'All Net Sale Report For All Branch',
        'key-account' => 'Key Account Sale Report',
    ];

    private const DENSITY_ROWS = [
        'စံချိန်မီရွှေ (၁၆ပဲရည်)',
        'AC အပြား',
        'Shan Shan (NK) + NK',
        'AC အပိုင်း',
        '၁၅ ပဲရည်',
        '၁၄ ပဲရည် ၂ ပြား',
        '၁၄ ပဲရည်',
        '၁၄ ပဲရည်အောက်',
    ];

    private const QA = ['qty', 'amount'];

    private const GOLD_UNITS = ['qty', 'kyat', 'pe', 'ywe', 'gram', 'amount'];

    public function __construct(private OrganizationContext $context) {}

    public function show(Request $request, string $metal, string $report)
    {
        [$metalKey, $reportKey] = $this->resolveParams($metal, $report);
        $ctx = $this->build($request, $metalKey, $reportKey);

        return response()->json(['success' => true, 'data' => $ctx]);
    }

    public function export(Request $request, string $metal, string $report): StreamedResponse
    {
        [$metalKey, $reportKey] = $this->resolveParams($metal, $report);
        $ctx = $this->build($request, $metalKey, $reportKey);
        $sectionId = trim((string) $request->query('section', ''));
        if ($sectionId !== '') {
            $ctx['sections'] = array_values(array_filter(
                $ctx['sections'],
                fn (array $section) => ($section['id'] ?? '') === $sectionId,
            ));
            abort_if($ctx['sections'] === [], 404);
            $ctx = $this->mirrorFirstSection($ctx);
        }

        $format = strtolower((string) $request->query('format', 'xlsx'));
        if (! in_array($format, ['xlsx', 'csv'], true)) {
            abort(422, 'format must be xlsx or csv');
        }

        $meta = $ctx['meta'];
        $rangeSlug = $meta['from_date'] === $meta['to_date']
            ? $meta['to_date']
            : $meta['from_date'].'_to_'.$meta['to_date'];
        $filename = sprintf('%s_Sales-Performance_%s.%s', str_replace(' ', '_', $meta['metal_label']), $rangeSlug, $format);

        [$rows, $merges] = $this->exportSheet($ctx);
        $book = new Spreadsheet;
        $sheet = $book->getActiveSheet();
        foreach ($rows as $r => $columns) {
            foreach ($columns as $c => $value) {
                $sheet->setCellValueExplicit([$c + 1, $r + 1], (string) ($value ?? ''), DataType::TYPE_STRING);
            }
        }
        foreach ($merges as $range) {
            $sheet->mergeCells($range);
        }

        $writer = $format === 'csv' ? new CsvWriter($book) : new XlsxWriter($book);

        return response()->streamDownload(function () use ($writer, $book) {
            $writer->save('php://output');
            $book->disconnectWorksheets();
        }, $filename, ['Content-Type' => $format === 'csv' ? 'text/csv' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']);
    }

    /** @return array{0: string, 1: string} */
    private function resolveParams(string $metal, string $report): array
    {
        $metalKey = strtolower($metal);
        abort_unless($metalKey === 'all' || isset(self::SHEET_METALS[$metalKey]), 404);

        $reportKey = match ($report) {
            '1' => 'sale',
            '2' => 'all-net',
            default => $report,
        };
        abort_unless(in_array($reportKey, self::REPORTS, true), 404);

        return [$metalKey, $reportKey];
    }

    private function build(Request $request, string $metalKey, string $reportKey): array
    {
        $orgId = $this->context->organizationId();
        [$fromDate, $toDate] = $this->resolveDateRange($request);

        $branchId = trim((string) ($request->query('branch_id') ?? ''));
        $user = $request->user();
        if ($user && ! $user->is_super_admin && ! empty($user->branch_id)) {
            $branchId = (string) $user->branch_id;
        }
        $allBranches = $branchId === '' || strtolower($branchId) === 'all';
        $operationGroup = $this->resolveOperationGroup($request, $reportKey);

        $branches = Branch::query()
            ->where('organization_id', $orgId)
            ->orderByDesc('is_head_office')
            ->orderBy('code')
            ->get(['id', 'name', 'code', 'mtl_shop_no', 'township']);

        $movements = $this->loadMovements($orgId, $fromDate, $toDate);
        $movements = $this->filterMovements($movements, $metalKey, $reportKey, $branchId, $allBranches, $branches);

        $sections = match ($reportKey) {
            'all-net' => $this->allNetSections($movements, $branches, $branchId, $allBranches, $metalKey, $operationGroup),
            'sale' => $this->saleSections($movements, $branches, $branchId, $allBranches, $metalKey),
            'ns-density' => $this->densitySections($movements, $metalKey, $operationGroup),
            default => $this->keyAccountSections($movements, $metalKey),
        };

        $fromLabel = date('d/m/y', strtotime($fromDate));
        $toLabel = date('d/m/y', strtotime($toDate));
        $metalLabel = $metalKey === 'all' ? 'All Branches' : self::SHEET_METALS[$metalKey];
        $title = self::TITLES[$reportKey];
        if ($operationGroup !== '' && in_array($reportKey, ['all-net', 'ns-density'], true)) {
            $title .= ' — '.$operationGroup;
        }

        return $this->mirrorFirstSection([
            'meta' => [
                'company' => '29 စိန်ရွှေ ရတနာဆိုင်',
                'metal' => $metalKey,
                'metal_label' => $metalLabel,
                'report' => $reportKey,
                'report_title' => $title,
                'operation_group' => $operationGroup !== '' ? $operationGroup : null,
                'from_date' => $fromDate,
                'to_date' => $toDate,
                'date_label' => $fromDate === $toDate
                    ? 'Date - '.$toLabel
                    : 'From '.$fromLabel.' - To '.$toLabel,
                'branch_id' => $allBranches ? null : $branchId,
                'branch_label' => $allBranches ? 'All Branches' : ($branches->firstWhere('id', $branchId)?->name ?? ''),
            ],
            'sections' => $sections,
        ]);
    }

    /** @param  array<string, mixed>  $ctx */
    private function mirrorFirstSection(array $ctx): array
    {
        $first = $ctx['sections'][0] ?? [
            'units' => self::QA,
            'groups' => [],
            'rows' => [],
            'grand_total' => [],
        ];
        $ctx['units'] = $first['units'];
        $ctx['groups'] = $first['groups'];
        $ctx['rows'] = $first['rows'];
        $ctx['grand_total'] = $first['grand_total'];

        return $ctx;
    }

    private function resolveOperationGroup(Request $request, string $reportKey): string
    {
        if (! in_array($reportKey, ['all-net', 'ns-density'], true)) {
            return '';
        }
        $value = trim((string) $request->query('operation_group', ''));
        if ($value === '' || strtolower($value) === 'all') {
            return '';
        }
        abort_unless(in_array($value, ['Operation Sale', 'Key Account Sale'], true), 422, 'Unknown operation group');

        return $value;
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function loadMovements(string $orgId, string $fromDate, string $toDate): array
    {
        $rows = [];
        $invoices = DB::table('fa_sr_sales_invoices as i')
            ->leftJoin('fa_sr_gold_nk_inventories as nk', 'nk.id', '=', 'i.inventory_id')
            ->where('i.organization_id', $orgId)
            ->where('i.status', 'issued')
            ->whereNull('i.deleted_at')
            ->whereBetween('i.invoice_date', [$fromDate, $toDate])
            ->whereIn('i.metal_type', array_keys(self::SHEET_METALS))
            ->get([
                'i.branch_id', 'i.channel', 'i.metal_type', 'i.operation_group', 'i.sale_name',
                'i.density', 'i.density_prefix', 'i.item_category', 'i.item_name',
                'i.w_total_gram', 'i.net_receipt_amount', 'i.total_amount', 'nk.item_type',
            ]);

        foreach ($invoices as $invoice) {
            $metal = (string) $invoice->metal_type;
            $rows[] = $this->movement(
                (string) $invoice->branch_id,
                (string) $invoice->channel,
                $metal,
                (string) ($invoice->operation_group ?? ''),
                (string) ($invoice->sale_name ?? ''),
                (string) ($invoice->density ?? ''),
                (string) ($invoice->density_prefix ?? ''),
                (string) ($invoice->item_category ?? ''),
                (string) ($invoice->item_name ?? ''),
                (string) ($invoice->item_type ?? ''),
                'sales',
                1,
                (float) ($invoice->w_total_gram ?? 0),
                (float) ($invoice->net_receipt_amount ?: $invoice->total_amount),
            );
        }

        $vouchers = DB::table('fa_sr_purchase_vouchers')
            ->where('organization_id', $orgId)
            ->where('status', 'issued')
            ->whereNull('deleted_at')
            ->whereBetween('voucher_date', [$fromDate, $toDate])
            ->get([
                'branch_id', 'online_offline', 'jewellery_type', 'purchase_mode', 'purchase_type',
                'operation_group', 'sale_name', 'density', 'item_category', 'payload', 'net_payable_voucher',
            ]);

        foreach ($vouchers as $voucher) {
            $metal = $this->voucherMetal($voucher);
            if ($metal === null) {
                continue;
            }
            $payload = $this->payloadArray($voucher->payload);
            $item = is_array($payload['item'] ?? null) ? $payload['item'] : [];
            $qty = (float) ($payload['weights']['qty'] ?? 1);
            $gram = (float) ($payload['weights']['total'] ?? 0);
            $rows[] = $this->movement(
                (string) $voucher->branch_id,
                (string) $voucher->online_offline,
                $metal,
                (string) ($voucher->operation_group ?? ''),
                (string) ($voucher->sale_name ?? ''),
                (string) ($voucher->density ?? ''),
                (string) ($item['density_prefix'] ?? $payload['density_prefix'] ?? ''),
                (string) ($voucher->item_category ?? $item['item_category'] ?? ''),
                (string) ($item['item_name'] ?? ''),
                (string) ($payload['item_type'] ?? $item['item_type'] ?? ''),
                $this->categoryOf((string) $voucher->purchase_mode, (string) ($voucher->purchase_type ?? ''), $metal),
                $qty > 0 ? $qty : 1,
                $gram,
                (float) ($voucher->net_payable_voucher ?? 0),
            );
        }

        return $rows;
    }

    /** @return array<string, mixed> */
    private function movement(
        string $branchId,
        string $channel,
        string $metal,
        string $operationGroup,
        string $saleName,
        string $density,
        string $densityPrefix,
        string $itemCategory,
        string $itemName,
        string $itemType,
        string $kind,
        float $qty,
        float $gram,
        float $amount,
    ): array {
        $group = trim($operationGroup);
        if ($group === '' || $group === 'Operation Sale') {
            $group = 'Operation Sale';
        }
        $goldNk = $metal === 'gold-nk' && $this->isGoldNkItem($itemType, $itemCategory, $itemName, $density, $densityPrefix);

        return [
            'branch_id' => $branchId,
            'channel' => strtolower(trim($channel)) === 'online' ? 'online' : 'offline',
            'sheet_metal' => $metal,
            'key_metal' => $metal === 'gold-nk' ? ($goldNk ? 'gold-nk' : 'shan-shan') : $metal,
            'operation_group' => $group,
            'sale_name' => trim($saleName),
            'density' => $density,
            'item_category' => $itemCategory,
            'item_name' => $itemName,
            'kind' => $kind,
            'qty' => $qty,
            'gram' => $gram,
            'amount' => $amount,
        ];
    }

    private function voucherMetal(object $voucher): ?string
    {
        $jewellery = trim((string) $voucher->jewellery_type);
        $purchaseType = (string) ($voucher->purchase_type ?? '');
        if ($jewellery === 'Gold' && str_contains($purchaseType, 'AC')) {
            return 'gold-ac';
        }
        if ($jewellery === 'Gold' && str_contains($purchaseType, 'NK')) {
            return 'gold-nk';
        }

        return self::PV_METAL[$jewellery] ?? null;
    }

    /** @return array<string, mixed> */
    private function payloadArray(mixed $payload): array
    {
        if (is_array($payload)) {
            return $payload;
        }
        if (is_string($payload) && $payload !== '') {
            $decoded = json_decode($payload, true);

            return is_array($decoded) ? $decoded : [];
        }

        return [];
    }

    private function isGoldNkItem(string $itemType, string $category, string $name, string $density, string $prefix): bool
    {
        $blob = $itemType.' '.$category.' '.$name.' '.$density.' '.$prefix;
        if (str_contains($blob, 'Shan Shan')) {
            return false;
        }
        if (strcasecmp(trim($itemType), 'NK') === 0 || strcasecmp(trim($prefix), 'NK') === 0) {
            return true;
        }
        if (str_contains($density, 'စံချိန်မီ 16')) {
            return true;
        }

        return (bool) preg_match('/(^|\\s)NK(\\s|$)/u', trim($name).' '.trim($category));
    }

    private function categoryOf(string $mode, string $type, string $metal): string
    {
        $foldChange = ! in_array($metal, ['diamond', 'platinum'], true);
        if (str_contains($type, 'Change') || $mode === 'Change') {
            return $foldChange ? 'return' : 'change';
        }
        if (str_contains($type, 'Repurchase') || $mode === 'Repurchase') {
            return 'repurchase';
        }

        return 'return';
    }

    /**
     * @param  list<array<string, mixed>>  $movements
     * @param  \Illuminate\Support\Collection<int, Branch>  $branches
     * @return list<array<string, mixed>>
     */
    private function filterMovements(array $movements, string $metalKey, string $reportKey, string $branchId, bool $allBranches, $branches): array
    {
        $allowed = [];
        foreach ($branches as $branch) {
            if ($this->isDistribution($branch)) {
                continue;
            }
            if (! $allBranches && $branch->id !== $branchId) {
                continue;
            }
            $allowed[$branch->id] = true;
        }

        return array_values(array_filter($movements, function (array $row) use ($allowed, $metalKey, $reportKey) {
            if (! isset($allowed[$row['branch_id']])) {
                return false;
            }
            if ($metalKey === 'all') {
                return true;
            }
            if ($reportKey === 'key-account' && $metalKey === 'gold-nk') {
                return $row['key_metal'] === 'shan-shan';
            }

            return $row['sheet_metal'] === $metalKey;
        }));
    }

    /**
     * @param  list<array<string, mixed>>  $movements
     * @return list<array<string, mixed>>
     */
    private function scoped(array $movements, string $operationGroup): array
    {
        if ($operationGroup === '') {
            return $movements;
        }

        return array_values(array_filter($movements, fn (array $row) => $row['operation_group'] === $operationGroup));
    }

    /** @return list<string> */
    private function sheetMetals(string $metalKey): array
    {
        return $metalKey === 'all' ? array_keys(self::SHEET_METALS) : [$metalKey];
    }

    /**
     * @param  list<array<string, mixed>>  $movements
     * @param  \Illuminate\Support\Collection<int, Branch>  $branches
     * @return list<array<string, mixed>>
     */
    private function allNetSections(array $movements, $branches, string $branchId, bool $allBranches, string $metalKey, string $operationGroup): array
    {
        $scopes = $operationGroup === ''
            ? [
                ['', 'all', 'All Net Sales Analysis'],
                ['Operation Sale', 'operation', 'All Net Sales Analysis For Operation Sale'],
                ['Key Account Sale', 'key', 'All Net Sales Analysis For Key Account Sale'],
            ]
            : [[$operationGroup, 'filtered', 'All Net Sales Analysis — '.$operationGroup]];

        $sections = [];
        foreach ($scopes as [$scope, $id, $title]) {
            $sections[] = $this->crossMetalSection(
                'all-net-'.$id,
                $title,
                $this->scoped($movements, $scope),
                $branches,
                $branchId,
                $allBranches,
                $this->sheetMetals($metalKey),
                true,
            );
        }

        return $sections;
    }

    /**
     * @param  list<array<string, mixed>>  $movements
     * @param  \Illuminate\Support\Collection<int, Branch>  $branches
     * @return list<array<string, mixed>>
     */
    private function saleSections(array $movements, $branches, string $branchId, bool $allBranches, string $metalKey): array
    {
        return [$this->crossMetalSection(
            'sale',
            'All Branch Sale Report',
            $movements,
            $branches,
            $branchId,
            $allBranches,
            $this->sheetMetals($metalKey),
            false,
        )];
    }

    /**
     * @param  list<array<string, mixed>>  $movements
     * @param  \Illuminate\Support\Collection<int, Branch>  $branches
     * @param  list<string>  $metals
     * @return array<string, mixed>
     */
    private function crossMetalSection(
        string $id,
        string $title,
        array $movements,
        $branches,
        string $branchId,
        bool $allBranches,
        array $metals,
        bool $net,
    ): array {
        $groups = [];
        foreach ($metals as $metal) {
            $label = self::SHEET_METALS[$metal].($net ? ' Net Sales' : ' Sales');
            $groups[] = ['key' => $metal, 'label' => $label, 'units' => self::QA];
        }
        if (count($metals) > 1) {
            $groups[] = ['key' => 'total', 'label' => $net ? 'All Total Net Sales' : 'Total Sales', 'units' => self::QA];
        }

        $rows = [];
        foreach ($this->branchChannels($branches, $branchId, $allBranches) as $slot) {
            $rowGroups = [];
            foreach ($metals as $metal) {
                $rowGroups[$metal] = $net
                    ? $this->netOf($movements, $slot['branch_id'], $slot['channels'], $metal, 'sheet_metal')
                    : $this->salesOf($movements, $slot['branch_id'], $slot['channels'], $metal, 'sheet_metal');
            }
            if (count($metals) > 1) {
                $rowGroups['total'] = $this->sumCells(array_map(fn ($metal) => $rowGroups[$metal], $metals));
            }
            $rows[] = [
                'branch_id' => $slot['branch_id'],
                'branch' => $slot['branch'],
                'township' => $slot['township'],
                'type' => $slot['type'],
                'groups' => $this->presentGroups($rowGroups, $groups),
            ];
        }

        return $this->section($id, 'all', $title, 'branch', 'Branch', $groups, $rows, true);
    }

    /**
     * @param  list<array<string, mixed>>  $movements
     * @return list<array<string, mixed>>
     */
    private function densitySections(array $movements, string $metalKey, string $operationGroup): array
    {
        $movements = $this->scoped($movements, $operationGroup);
        $sections = [];
        if ($metalKey === 'all' || $metalKey === 'diamond') {
            $sections[] = $this->measureSection('ns-diamond', 'Diamond', $movements, 'diamond', true, self::QA);
        }
        if ($metalKey === 'all' || $metalKey === 'platinum') {
            $sections[] = $this->measureSection('ns-platinum', 'PT', $movements, 'platinum', true, ['qty', 'amount', 'gram', 'kyat', 'pe', 'ywe']);
        }
        if ($metalKey === 'all' || in_array($metalKey, ['gold', 'gold-ac', 'gold-nk'], true)) {
            $sections[] = $this->goldDensitySection($movements, $metalKey);
        }

        return $sections;
    }

    /**
     * @param  list<array<string, mixed>>  $movements
     * @param  list<string>  $units
     * @return array<string, mixed>
     */
    private function measureSection(string $id, string $prefix, array $movements, string $metal, bool $withChange, array $units): array
    {
        $labels = $withChange
            ? ['sales' => $prefix.' Sale', 'change' => $prefix.' Change', 'return' => $prefix.($metal === 'diamond' ? ' Sale Return' : ' Return'), 'repurchase' => $prefix.' Repurchase', 'net' => $prefix.' Net Sale']
            : ['sales' => $prefix.' Sale', 'return' => $prefix.' Return', 'repurchase' => $prefix.' Repurchase', 'net' => $prefix.' Net Sale'];
        $totals = $this->kindTotals($movements, $metal, 'sheet_metal');
        $rows = [];
        foreach ($labels as $kind => $label) {
            $cell = $kind === 'net' ? $this->netCell($totals) : ($totals[$kind] ?? $this->zero());
            $rows[] = [
                'branch_id' => $kind,
                'branch' => $label,
                'township' => null,
                'type' => '',
                'groups' => ['value' => $this->presentCell($cell, $units)],
            ];
        }

        return $this->section($id, $metal, $prefix === 'PT' ? 'PT' : 'Diamond', 'measure', 'အကြောင်းအရာ', [
            ['key' => 'value', 'label' => '', 'units' => $units],
        ], $rows, false);
    }

    /**
     * @param  list<array<string, mixed>>  $movements
     * @return array<string, mixed>
     */
    private function goldDensitySection(array $movements, string $metalKey): array
    {
        $labels = self::DENSITY_ROWS;
        if ($metalKey === 'gold') {
            $labels = ['စံချိန်မီရွှေ (၁၆ပဲရည်)', '၁၅ ပဲရည်', '၁၄ ပဲရည် ၂ ပြား', '၁၄ ပဲရည်', '၁၄ ပဲရည်အောက်'];
        } elseif ($metalKey === 'gold-ac') {
            $labels = ['AC အပြား', 'AC အပိုင်း'];
        } elseif ($metalKey === 'gold-nk') {
            $labels = ['Shan Shan (NK) + NK'];
        }

        $buckets = [];
        foreach ($labels as $label) {
            $buckets[$label] = ['sales' => $this->zero(), 'return' => $this->zero(), 'repurchase' => $this->zero()];
        }
        $extra = [];
        foreach ($movements as $movement) {
            if (! in_array($movement['sheet_metal'], ['gold', 'gold-ac', 'gold-nk'], true)) {
                continue;
            }
            if ($metalKey !== 'all' && $movement['sheet_metal'] !== $metalKey) {
                continue;
            }
            $bucket = $this->densityBucket($movement);
            if (! isset($buckets[$bucket])) {
                $extra[$bucket] = true;
                $buckets[$bucket] = ['sales' => $this->zero(), 'return' => $this->zero(), 'repurchase' => $this->zero()];
            }
            $kind = $movement['kind'] === 'change' ? 'return' : $movement['kind'];
            if (! isset($buckets[$bucket][$kind])) {
                continue;
            }
            $this->addCell($buckets[$bucket][$kind], $movement);
        }

        $groups = [
            ['key' => 'sales', 'label' => 'Sales', 'units' => self::GOLD_UNITS],
            ['key' => 'return', 'label' => 'Return', 'units' => self::GOLD_UNITS],
            ['key' => 'repurchase', 'label' => 'Repurchase', 'units' => self::GOLD_UNITS],
            ['key' => 'net', 'label' => 'Net Sales', 'units' => self::GOLD_UNITS],
        ];
        $rows = [];
        foreach (array_merge($labels, array_keys($extra)) as $label) {
            $raw = $buckets[$label];
            $raw['net'] = $this->netCell($raw);
            $rows[] = [
                'branch_id' => $label,
                'branch' => $label,
                'township' => null,
                'type' => '',
                'groups' => $this->presentGroups($raw, $groups),
            ];
        }

        $section = $this->section('ns-gold', 'gold', 'Gold Density', 'measure', 'အကြောင်းအရာ', $groups, $rows, true);
        if ($metalKey === 'all') {
            $goldNet = $section['grand_total']['net'];
            $diamond = $this->netCell($this->kindTotals($movements, 'diamond', 'sheet_metal'));
            $platinum = $this->netCell($this->kindTotals($movements, 'platinum', 'sheet_metal'));
            $section['footer'] = [
                'label' => 'All Net Sale',
                'groups' => [
                    'sales' => $this->presentCell([
                        'qty' => ($goldNet['qty'] ?? 0) + $diamond['qty'] + $platinum['qty'],
                        'gram' => 0,
                        'amount' => ($goldNet['amount'] ?? 0) + $diamond['amount'] + $platinum['amount'],
                    ], self::GOLD_UNITS),
                    'return' => $this->presentCell($this->zero(), self::GOLD_UNITS),
                    'repurchase' => $this->presentCell($this->zero(), self::GOLD_UNITS),
                    'net' => $this->presentCell($this->zero(), self::GOLD_UNITS),
                ],
            ];
        }

        return $section;
    }

    /** @param  array<string, mixed>  $movement */
    private function densityBucket(array $movement): string
    {
        if ($movement['sheet_metal'] === 'gold-nk') {
            return 'Shan Shan (NK) + NK';
        }
        if ($movement['sheet_metal'] === 'gold-ac') {
            $text = $movement['item_category'].' '.$movement['item_name'].' '.$movement['density'];

            return str_contains($text, 'အပြား') ? 'AC အပြား' : 'AC အပိုင်း';
        }
        $density = (string) $movement['density'];
        if (str_contains($density, '၁၄ ပဲရည် ၂ ပြား')) {
            return '၁၄ ပဲရည် ၂ ပြား';
        }
        if (str_contains($density, '၁၄ ပဲရည်အောက်')) {
            return '၁၄ ပဲရည်အောက်';
        }
        if (str_contains($density, '၁၄ ပဲရည်')) {
            return '၁၄ ပဲရည်';
        }
        if (str_contains($density, '၁၅ ပဲရည်')) {
            return '၁၅ ပဲရည်';
        }
        if (str_contains($density, 'စံချိန်မီ') || str_contains($density, '၁၆ ပဲရည်')) {
            return 'စံချိန်မီရွှေ (၁၆ပဲရည်)';
        }
        if (
            str_contains($density, '၁၃ ပဲရည်')
            || str_contains($density, '၁၂ ပဲရည်')
            || str_contains($density, '18 K')
            || str_contains($density, '18K')
        ) {
            return '၁၄ ပဲရည်အောက်';
        }

        return $density !== '' ? $density : '၁၄ ပဲရည်အောက်';
    }

    /**
     * @param  list<array<string, mixed>>  $movements
     * @return list<array<string, mixed>>
     */
    private function keyAccountSections(array $movements, string $metalKey): array
    {
        $movements = array_values(array_filter($movements, fn (array $row) => $row['operation_group'] === 'Key Account Sale'));
        $names = $this->keyAccountNames($movements);
        $metals = $metalKey === 'all'
            ? array_keys(self::KEY_METALS)
            : [$metalKey === 'gold-nk' ? 'shan-shan' : $metalKey];

        $sections = [];
        foreach ($metals as $metal) {
            $sections[] = $this->keyMetalSection($metal, $movements, $names);
        }
        if ($metalKey === 'all') {
            $sections[] = $this->keySalesSummary($movements, $names);
            $sections[] = $this->keyNetSummary($movements, $names, array_keys(self::KEY_METALS), 'Key Account ( Net Sales Report )', 'all');
            $sections[] = $this->keyFamilySummary($movements, $names, true);
            $sections[] = $this->keyFamilySummary($movements, $names, false);
        }

        return $sections;
    }

    /**
     * @param  list<array<string, mixed>>  $movements
     * @return list<string>
     */
    private function keyAccountNames(array $movements): array
    {
        $names = [];
        foreach ($movements as $movement) {
            $name = $movement['sale_name'] !== '' ? $movement['sale_name'] : '—';
            $names[$name] = true;
        }
        $list = array_keys($names);
        sort($list, SORT_NATURAL | SORT_FLAG_CASE);

        return $list;
    }

    /**
     * @param  list<array<string, mixed>>  $movements
     * @param  list<string>  $names
     * @return array<string, mixed>
     */
    private function keyMetalSection(string $metal, array $movements, array $names): array
    {
        $diamond = $metal === 'diamond';
        $platinum = $metal === 'platinum';
        $units = $diamond ? self::QA : ($platinum ? ['qty', 'gram', 'amount'] : self::GOLD_UNITS);
        $kinds = $diamond || $platinum
            ? ['sales' => 'Sales', 'change' => 'Change', 'return' => 'Return', 'repurchase' => 'Repurchase', 'net' => 'Net Sales']
            : ['sales' => 'Sales', 'return' => 'Return', 'repurchase' => 'Repurchase', 'net' => 'Net Sales'];
        $prefix = self::KEY_METALS[$metal];
        $groups = [];
        foreach ($kinds as $key => $label) {
            $groups[] = ['key' => $key, 'label' => $prefix.' '.$label, 'units' => $units];
        }

        $rows = [];
        foreach ($names as $name) {
            $totals = $this->nameTotals($movements, $name, $metal);
            $totals['net'] = $this->netCell($totals);
            $rows[] = $this->nameRow($name, $this->presentGroups($totals, $groups));
        }

        $title = 'Key Account ( '.$prefix.' Net Sale Report )';
        if ($metal === 'gold-nk') {
            $title = 'Key Account ( Gold NK Net Sale Report )';
        }

        return $this->section('ka-'.$metal, $metal === 'shan-shan' ? 'gold-nk' : ($metal === 'gold-nk' ? 'gold-nk' : $metal), $title, 'name', 'Key Account Name', $groups, $rows, true);
    }

    /**
     * @param  list<array<string, mixed>>  $movements
     * @param  list<string>  $names
     * @return array<string, mixed>
     */
    private function keySalesSummary(array $movements, array $names): array
    {
        $groups = [];
        foreach (self::KEY_METALS as $metal => $label) {
            $groups[] = ['key' => $metal, 'label' => $label.' Sales', 'units' => self::QA];
        }
        $groups[] = ['key' => 'total', 'label' => 'Gold All Total Sale', 'units' => self::QA];

        $rows = [];
        foreach ($names as $name) {
            $cells = [];
            foreach (array_keys(self::KEY_METALS) as $metal) {
                $cells[$metal] = $this->nameKind($movements, $name, $metal, 'sales');
            }
            $cells['total'] = $this->sumCells(array_values($cells));
            $rows[] = $this->nameRow($name, $this->presentGroups($cells, $groups));
        }

        return $this->section('ka-sales', 'all', 'Key Account Gold All Sales Report', 'name', 'Key Account Name', $groups, $rows, true);
    }

    /**
     * @param  list<array<string, mixed>>  $movements
     * @param  list<string>  $names
     * @param  list<string>  $metals
     * @return array<string, mixed>
     */
    private function keyNetSummary(array $movements, array $names, array $metals, string $title, string $id): array
    {
        $groups = [
            ['key' => 'sales', 'label' => 'Total Sales', 'units' => self::QA],
            ['key' => 'purchases', 'label' => 'Total Purchases', 'units' => self::QA],
            ['key' => 'net', 'label' => 'Net Sales', 'units' => self::QA],
        ];
        $rows = [];
        foreach ($names as $name) {
            $sales = $this->zero();
            $purchases = $this->zero();
            foreach ($metals as $metal) {
                $totals = $this->nameTotals($movements, $name, $metal);
                $this->addCell($sales, $totals['sales']);
                foreach (['change', 'return', 'repurchase'] as $kind) {
                    $this->addCell($purchases, $totals[$kind]);
                }
            }
            $rows[] = $this->nameRow($name, $this->presentGroups([
                'sales' => $sales,
                'purchases' => $purchases,
                'net' => ['qty' => $sales['qty'] - $purchases['qty'], 'gram' => $sales['gram'] - $purchases['gram'], 'amount' => $sales['amount'] - $purchases['amount']],
            ], $groups));
        }

        return $this->section('ka-net-'.$id, 'all', $title, 'name', 'Key Account Name', $groups, $rows, true);
    }

    /**
     * @param  list<array<string, mixed>>  $movements
     * @param  list<string>  $names
     * @return array<string, mixed>
     */
    private function keyFamilySummary(array $movements, array $names, bool $includeGoldFamily): array
    {
        $goldMetals = $includeGoldFamily ? ['gold', 'gold-nk', 'shan-shan', 'gold-ac'] : ['gold'];
        $goldLabel = $includeGoldFamily
            ? 'Gold (Gold+NK+Shan Shan NK+AC)'
            : '( NK+Shan Shan NK+AC) အရောင်းမပါ Gold ရွှေအရောင်း';
        $families = [
            'diamond' => ['label' => 'Diamond', 'metals' => ['diamond']],
            'platinum' => ['label' => 'Platinum', 'metals' => ['platinum']],
            'gold' => ['label' => $goldLabel, 'metals' => $goldMetals],
            'all' => ['label' => 'Net Sale', 'metals' => array_merge(['diamond', 'platinum'], $goldMetals)],
        ];
        $groups = [];
        foreach ($families as $key => $family) {
            foreach (['sales' => 'Total Sales', 'purchases' => 'Total Purchases', 'net' => 'Net Sales'] as $kind => $label) {
                $groups[] = ['key' => $key.'_'.$kind, 'label' => $label, 'parent' => $family['label'], 'units' => self::QA];
            }
        }

        $rows = [];
        foreach ($names as $name) {
            $cells = [];
            foreach ($families as $key => $family) {
                $sales = $this->zero();
                $purchases = $this->zero();
                foreach ($family['metals'] as $metal) {
                    $totals = $this->nameTotals($movements, $name, $metal);
                    $this->addCell($sales, $totals['sales']);
                    foreach (['change', 'return', 'repurchase'] as $kind) {
                        $this->addCell($purchases, $totals[$kind]);
                    }
                }
                $cells[$key.'_sales'] = $sales;
                $cells[$key.'_purchases'] = $purchases;
                $cells[$key.'_net'] = [
                    'qty' => $sales['qty'] - $purchases['qty'],
                    'gram' => $sales['gram'] - $purchases['gram'],
                    'amount' => $sales['amount'] - $purchases['amount'],
                ];
            }
            $rows[] = $this->nameRow($name, $this->presentGroups($cells, $groups));
        }

        return $this->section(
            $includeGoldFamily ? 'ka-family-all' : 'ka-family-gold',
            'all',
            'Key Account ( Net Sales Report ) For All',
            'name',
            'Key Account Name',
            $groups,
            $rows,
            true,
        );
    }

    /**
     * @param  list<array<string, mixed>>  $movements
     * @return array<string, array{qty: float, gram: float, amount: float}>
     */
    private function nameTotals(array $movements, string $name, string $metal): array
    {
        $totals = ['sales' => $this->zero(), 'change' => $this->zero(), 'return' => $this->zero(), 'repurchase' => $this->zero()];
        foreach ($movements as $movement) {
            $movementName = $movement['sale_name'] !== '' ? $movement['sale_name'] : '—';
            if ($movementName !== $name || $movement['key_metal'] !== $metal) {
                continue;
            }
            $kind = $movement['kind'];
            if (! isset($totals[$kind])) {
                continue;
            }
            $this->addCell($totals[$kind], $movement);
        }

        return $totals;
    }

    /**
     * @param  list<array<string, mixed>>  $movements
     * @return array{qty: float, gram: float, amount: float}
     */
    private function nameKind(array $movements, string $name, string $metal, string $kind): array
    {
        return $this->nameTotals($movements, $name, $metal)[$kind] ?? $this->zero();
    }

    /** @param  array<string, array<string, float>>  $groups */
    private function nameRow(string $name, array $groups): array
    {
        return [
            'branch_id' => $name,
            'branch' => $name,
            'township' => null,
            'type' => '',
            'groups' => $groups,
        ];
    }

    /**
     * @param  \Illuminate\Support\Collection<int, Branch>  $branches
     * @return list<array{branch_id: string, branch: string, township: string|null, type: string, channels: list<string>}>
     */
    private function branchChannels($branches, string $branchId, bool $allBranches): array
    {
        $slots = [];
        foreach ($branches as $branch) {
            if ($this->isDistribution($branch)) {
                continue;
            }
            if (! $allBranches && $branch->id !== $branchId) {
                continue;
            }
            $split = $this->shopNumber($branch) === 1;
            $channels = $split ? ['offline' => 'Offline', 'online' => 'Online'] : ['offline' => 'Offline'];
            foreach ($channels as $channel => $type) {
                $slots[] = [
                    'branch_id' => $branch->id,
                    'branch' => $this->reportBranchLabel($branch),
                    'township' => $branch->township,
                    'type' => $type,
                    'channels' => $split ? [$channel] : ['offline', 'online'],
                ];
            }
        }

        return $slots;
    }

    /**
     * @param  list<array<string, mixed>>  $movements
     * @param  list<string>  $channels
     * @return array{qty: float, gram: float, amount: float}
     */
    private function salesOf(array $movements, string $branchId, array $channels, string $metal, string $field): array
    {
        $cell = $this->zero();
        foreach ($movements as $movement) {
            if ($movement['branch_id'] !== $branchId || ! in_array($movement['channel'], $channels, true)) {
                continue;
            }
            if ($movement[$field] !== $metal || $movement['kind'] !== 'sales') {
                continue;
            }
            $this->addCell($cell, $movement);
        }

        return $cell;
    }

    /**
     * @param  list<array<string, mixed>>  $movements
     * @param  list<string>  $channels
     * @return array{qty: float, gram: float, amount: float}
     */
    private function netOf(array $movements, string $branchId, array $channels, string $metal, string $field): array
    {
        return $this->netCell($this->branchKindTotals($movements, $branchId, $channels, $metal, $field));
    }

    /**
     * @param  list<array<string, mixed>>  $movements
     * @param  list<string>  $channels
     * @return array<string, array{qty: float, gram: float, amount: float}>
     */
    private function branchKindTotals(array $movements, string $branchId, array $channels, string $metal, string $field): array
    {
        $totals = ['sales' => $this->zero(), 'change' => $this->zero(), 'return' => $this->zero(), 'repurchase' => $this->zero()];
        foreach ($movements as $movement) {
            if ($movement['branch_id'] !== $branchId || ! in_array($movement['channel'], $channels, true) || $movement[$field] !== $metal) {
                continue;
            }
            if (! isset($totals[$movement['kind']])) {
                continue;
            }
            $this->addCell($totals[$movement['kind']], $movement);
        }

        return $totals;
    }

    /**
     * @param  list<array<string, mixed>>  $movements
     * @return array<string, array{qty: float, gram: float, amount: float}>
     */
    private function kindTotals(array $movements, string $metal, string $field): array
    {
        $totals = ['sales' => $this->zero(), 'change' => $this->zero(), 'return' => $this->zero(), 'repurchase' => $this->zero()];
        foreach ($movements as $movement) {
            if ($movement[$field] !== $metal || ! isset($totals[$movement['kind']])) {
                continue;
            }
            $this->addCell($totals[$movement['kind']], $movement);
        }

        return $totals;
    }

    /**
     * @param  array<string, array{qty: float, gram: float, amount: float}>  $totals
     * @return array{qty: float, gram: float, amount: float}
     */
    private function netCell(array $totals): array
    {
        $sales = $totals['sales'] ?? $this->zero();

        return [
            'qty' => $sales['qty'] - ($totals['change']['qty'] ?? 0) - ($totals['return']['qty'] ?? 0) - ($totals['repurchase']['qty'] ?? 0),
            'gram' => $sales['gram'] - ($totals['change']['gram'] ?? 0) - ($totals['return']['gram'] ?? 0) - ($totals['repurchase']['gram'] ?? 0),
            'amount' => $sales['amount'] - ($totals['change']['amount'] ?? 0) - ($totals['return']['amount'] ?? 0) - ($totals['repurchase']['amount'] ?? 0),
        ];
    }

    /**
     * @param  list<array{key: string, label: string, units: list<string>, parent?: string}>  $groups
     * @param  list<array<string, mixed>>  $rows
     * @return array<string, mixed>
     */
    private function section(string $id, string $metal, string $title, string $layout, string $nameLabel, array $groups, array $rows, bool $grand): array
    {
        $grandTotal = [];
        foreach ($groups as $group) {
            $sum = $this->zero();
            foreach ($rows as $row) {
                if ($layout === 'measure' && str_ends_with((string) $row['branch_id'], 'net')) {
                    continue;
                }
                $cell = $row['groups'][$group['key']] ?? $this->zero();
                $sum['qty'] += (float) ($cell['qty'] ?? 0);
                $sum['gram'] += (float) ($cell['gram'] ?? 0);
                $sum['amount'] += (float) ($cell['amount'] ?? 0);
            }
            $grandTotal[$group['key']] = $this->presentCell($sum, $group['units']);
        }
        if ($layout === 'measure' && $grand) {
            foreach ($groups as $group) {
                if ($group['key'] !== 'net') {
                    continue;
                }
                $sales = $grandTotal['sales'] ?? $this->presentCell($this->zero(), $group['units']);
                $grandTotal['net'] = $this->presentCell([
                    'qty' => ($sales['qty'] ?? 0) - ($grandTotal['return']['qty'] ?? 0) - ($grandTotal['repurchase']['qty'] ?? 0),
                    'gram' => ($sales['gram'] ?? 0) - ($grandTotal['return']['gram'] ?? 0) - ($grandTotal['repurchase']['gram'] ?? 0),
                    'amount' => ($sales['amount'] ?? 0) - ($grandTotal['return']['amount'] ?? 0) - ($grandTotal['repurchase']['amount'] ?? 0),
                ], $group['units']);
            }
        }

        $units = $groups[0]['units'] ?? self::QA;

        return [
            'id' => $id,
            'metal' => $metal,
            'metal_label' => $title,
            'title' => $title,
            'layout' => $layout,
            'name_label' => $nameLabel,
            'show_grand_total' => $grand,
            'units' => $units,
            'groups' => $groups,
            'rows' => $rows,
            'grand_total' => $grand ? $grandTotal : [],
        ];
    }

    /**
     * @param  array<string, array{qty: float, gram: float, amount: float}>  $cells
     * @param  list<array{key: string, units: list<string>}>  $groups
     * @return array<string, array<string, float>>
     */
    private function presentGroups(array $cells, array $groups): array
    {
        $out = [];
        foreach ($groups as $group) {
            $out[$group['key']] = $this->presentCell($cells[$group['key']] ?? $this->zero(), $group['units']);
        }

        return $out;
    }

    /**
     * @param  array{qty?: float, gram?: float, amount?: float}  $cell
     * @param  list<string>  $units
     * @return array<string, float>
     */
    private function presentCell(array $cell, array $units): array
    {
        $out = [
            'qty' => (float) ($cell['qty'] ?? 0),
            'gram' => (float) ($cell['gram'] ?? 0),
            'amount' => (float) ($cell['amount'] ?? 0),
        ];
        if (in_array('kyat', $units, true)) {
            $out = array_merge($out, $this->kpy($out['gram']));
        }

        return $out;
    }

    /** @return array{qty: float, gram: float, amount: float} */
    private function zero(): array
    {
        return ['qty' => 0.0, 'gram' => 0.0, 'amount' => 0.0];
    }

    /** @param  array{qty: float, gram: float, amount: float}  $cell */
    private function addCell(array &$cell, array $movement): void
    {
        $cell['qty'] += (float) $movement['qty'];
        $cell['gram'] += (float) $movement['gram'];
        $cell['amount'] += (float) $movement['amount'];
    }

    /**
     * @param  list<array{qty: float, gram: float, amount: float}>  $cells
     * @return array{qty: float, gram: float, amount: float}
     */
    private function sumCells(array $cells): array
    {
        $sum = $this->zero();
        foreach ($cells as $cell) {
            $sum['qty'] += $cell['qty'];
            $sum['gram'] += $cell['gram'];
            $sum['amount'] += $cell['amount'];
        }

        return $sum;
    }

    /** @return array{kyat: float, pe: float, ywe: float} */
    private function kpy(float $gram): array
    {
        $d = GoldWeight::decompose($gram) ?? ['kyat' => 0, 'pe' => 0, 'ywe' => 0.0];

        return ['kyat' => (float) $d['kyat'], 'pe' => (float) $d['pe'], 'ywe' => (float) $d['ywe']];
    }

    /** BOD sheets label shops as ဆိုင်အမှတ် (၁) … ဆိုင်အမှတ် (၁၀). */
    private function reportBranchLabel(Branch $branch): string
    {
        $shop = $this->shopNumber($branch);
        if ($shop === null) {
            return trim((string) ($branch->mtl_shop_no ?: $branch->name));
        }
        $digits = strtr((string) $shop, [
            '0' => '၀', '1' => '၁', '2' => '၂', '3' => '၃', '4' => '၄',
            '5' => '၅', '6' => '၆', '7' => '၇', '8' => '၈', '9' => '၉',
        ]);

        return 'ဆိုင်အမှတ် ('.$digits.')';
    }

    private function isDistribution(Branch $branch): bool
    {
        $label = trim((string) ($branch->mtl_shop_no ?: $branch->name));

        return strcasecmp($label, 'Distribution') === 0
            || strcasecmp(trim((string) $branch->name), 'Distribution') === 0;
    }

    private function shopNumber(Branch $branch): ?int
    {
        $label = trim((string) ($branch->mtl_shop_no ?: $branch->name));
        $ascii = strtr($label, [
            '၀' => '0', '၁' => '1', '၂' => '2', '၃' => '3', '၄' => '4',
            '၅' => '5', '၆' => '6', '၇' => '7', '၈' => '8', '၉' => '9',
        ]);
        if (! preg_match('/\d+/', $ascii, $m)) {
            return null;
        }

        return (int) $m[0];
    }

    /** @return array{0: string, 1: string} */
    private function resolveDateRange(Request $request): array
    {
        $fromDate = $this->asDate($request->query('from_date')) ?: now()->toDateString();
        $toDate = $this->asDate($request->query('to_date')) ?: $fromDate;
        if ($fromDate > $toDate) {
            [$fromDate, $toDate] = [$toDate, $fromDate];
        }

        return [$fromDate, $toDate];
    }

    private function asDate(mixed $v): ?string
    {
        $s = trim((string) ($v ?? ''));

        return preg_match('/^\d{4}-\d{2}-\d{2}$/', $s) ? $s : null;
    }

    /**
     * @return array{0: list<list<mixed>>, 1: list<string>}
     */
    private function exportSheet(array $ctx): array
    {
        $report = (string) ($ctx['meta']['report'] ?? '');
        $ids = array_map(fn (array $section) => (string) ($section['id'] ?? ''), $ctx['sections']);
        if ($report === 'key-account' && in_array('ka-diamond', $ids, true) && in_array('ka-gold-nk', $ids, true)) {
            return $this->keyAccountSheet($ctx);
        }
        if ($report === 'ns-density' && in_array('ns-diamond', $ids, true) && in_array('ns-platinum', $ids, true)) {
            return $this->densitySheet($ctx);
        }

        return $this->stackedSheet($ctx);
    }

    /** @return array{0: list<list<mixed>>, 1: list<string>} */
    private function stackedSheet(array $ctx): array
    {
        $width = 1;
        foreach ($ctx['sections'] as $section) {
            $width = max($width, $this->sectionWidth($section));
        }
        [$rows, $merges, $line] = $this->reportHeader($ctx['meta'], $width);
        $single = count($ctx['sections']) === 1;

        foreach ($ctx['sections'] as $section) {
            if (! $single || ($section['title'] ?? '') !== ($ctx['meta']['report_title'] ?? '')) {
                $rows[] = [$section['title']];
                $merges[] = 'A'.($line + 1).':'.$this->colLetter($this->sectionWidth($section)).($line + 1);
                $line++;
            }
            [$block, $blockMerges, $height] = $this->sectionExport($section, $line);
            foreach ($block as $blockRow) {
                $rows[] = $blockRow;
            }
            foreach ($blockMerges as $merge) {
                $merges[] = $merge;
            }
            $line += $height;
            $rows[] = [];
            $line++;
        }
        $rows[] = $this->signatureRow();

        return [$rows, $merges];
    }

    /** @return array{0: list<list<mixed>>, 1: list<string>} */
    private function keyAccountSheet(array $ctx): array
    {
        $metalIds = ['ka-diamond', 'ka-platinum', 'ka-gold', 'ka-shan-shan', 'ka-gold-ac', 'ka-gold-nk'];
        $metals = [];
        $summaries = [];
        foreach ($ctx['sections'] as $section) {
            if (in_array($section['id'] ?? '', $metalIds, true)) {
                $metals[] = $section;
            } else {
                $summaries[] = $section;
            }
        }

        $blocks = [];
        $cursor = 0;
        foreach ($metals as $section) {
            $width = $this->sectionWidth($section);
            $blocks[] = ['section' => $section, 'start' => $cursor, 'width' => $width];
            $cursor += $width + 1;
        }
        $cols = max(1, $cursor - 1);
        [$rows, $merges, $line] = $this->reportHeader($ctx['meta'], $cols);
        $bodyCount = count($metals[0]['rows'] ?? []);
        $blockHeight = 1 + 2 + $bodyCount + 1;
        for ($r = 0; $r < $blockHeight; $r++) {
            $rows[] = array_fill(0, $cols, '');
        }

        foreach ($blocks as $block) {
            $section = $block['section'];
            $start = $block['start'];
            $end = $start + $block['width'] - 1;
            $titleRow = $line;
            $rows[$titleRow][$start] = $section['title'];
            $merges[] = $this->range($start, $titleRow, $end, $titleRow);
            $head = $titleRow + 1;
            $rows[$head][$start] = $section['name_label'] ?? 'Key Account Name';
            $merges[] = $this->range($start, $head, $start, $head + 1);
            $col = $start + 1;
            foreach ($section['groups'] as $group) {
                $units = $group['units'] ?? $section['units'];
                $rows[$head][$col] = $group['label'];
                $merges[] = $this->range($col, $head, $col + count($units) - 1, $head);
                foreach ($units as $unit) {
                    $rows[$head + 1][$col] = $this->unitLabel($unit);
                    $col++;
                }
            }
            foreach ($section['rows'] as $i => $row) {
                $this->writeExportRow($rows, $head + 2 + $i, $start, $section, $row['groups'], [$row['branch']]);
            }
            $totalLine = $head + 2 + $bodyCount;
            $this->writeExportRow($rows, $totalLine, $start, $section, $section['grand_total'], ['Grand Total']);
        }

        $line += $blockHeight;
        $rows[] = [];
        $line++;
        foreach ($summaries as $section) {
            $rows[] = [$section['title']];
            $merges[] = 'A'.($line + 1).':'.$this->colLetter($this->sectionWidth($section)).($line + 1);
            $line++;
            [$block, $blockMerges, $height] = $this->sectionExport($section, $line);
            foreach ($block as $blockRow) {
                $rows[] = $blockRow;
            }
            foreach ($blockMerges as $merge) {
                $merges[] = $merge;
            }
            $line += $height;
            $rows[] = [];
            $line++;
        }
        $rows[] = $this->signatureRow();

        return [$rows, $merges];
    }

    /** @return array{0: list<list<mixed>>, 1: list<string>} */
    private function densitySheet(array $ctx): array
    {
        $byId = [];
        foreach ($ctx['sections'] as $section) {
            $byId[$section['id'] ?? ''] = $section;
        }
        $diamond = $byId['ns-diamond'];
        $platinum = $byId['ns-platinum'];
        $gold = $byId['ns-gold'] ?? null;
        $left = $this->sectionWidth($diamond);
        $rightStart = $left + 1;
        $cols = $rightStart + $this->sectionWidth($platinum);
        if ($gold) {
            $cols = max($cols, $this->sectionWidth($gold));
        }
        [$rows, $merges, $line] = $this->reportHeader($ctx['meta'], $cols);

        $pairHeight = 1 + max(count($diamond['rows']), count($platinum['rows']));
        for ($r = 0; $r < $pairHeight; $r++) {
            $rows[] = array_fill(0, $cols, '');
        }
        foreach ([['section' => $diamond, 'start' => 0], ['section' => $platinum, 'start' => $rightStart]] as $block) {
            $section = $block['section'];
            $start = $block['start'];
            $rows[$line][$start] = $section['name_label'] ?? 'အကြောင်းအရာ';
            $col = $start + 1;
            foreach ($section['groups'][0]['units'] ?? $section['units'] as $unit) {
                $rows[$line][$col] = $this->unitLabel($unit);
                $col++;
            }
            foreach ($section['rows'] as $i => $row) {
                $this->writeExportRow($rows, $line + 1 + $i, $start, $section, $row['groups'], [$row['branch']]);
            }
        }
        $line += $pairHeight;
        $rows[] = [];
        $line++;
        if ($gold) {
            $rows[] = [$gold['title']];
            $line++;
            [$block, $blockMerges, $height] = $this->sectionExport($gold, $line);
            foreach ($block as $blockRow) {
                $rows[] = $blockRow;
            }
            foreach ($blockMerges as $merge) {
                $merges[] = $merge;
            }
            $line += $height;
            $rows[] = [];
        }
        $rows[] = $this->signatureRow();

        return [$rows, $merges];
    }

    /**
     * @return array{0: list<list<mixed>>, 1: list<string>, 2: int}
     */
    private function reportHeader(array $meta, int $width): array
    {
        $header = array_fill(0, max(2, $width), '');
        $header[0] = $meta['company'].' ၊ '.$meta['branch_label'];
        $header[count($header) - 1] = $meta['date_label'];
        $rows = [$header, [$meta['report_title']]];
        if (! empty($meta['operation_group'])) {
            $rows[] = ['Operation Group', $meta['operation_group']];
        }
        $rows[] = [];

        return [$rows, [], count($rows)];
    }

    /** @return list<string> */
    private function signatureRow(): array
    {
        return ['Prepared By', '', '', 'Checked By', '', '', 'Reviewed By', '', '', 'Approved By'];
    }

    /** @param  list<list<mixed>>  $rows */
    private function writeExportRow(array &$rows, int $line, int $start, array $section, array $groups, array $lead): void
    {
        $col = $start;
        foreach ($lead as $value) {
            $rows[$line][$col] = $value;
            $col++;
        }
        foreach ($section['groups'] as $group) {
            foreach ($group['units'] ?? $section['units'] as $unit) {
                $rows[$line][$col] = $this->exportNum($groups[$group['key']][$unit] ?? null);
                $col++;
            }
        }
    }

    private function exportNum(mixed $value): string
    {
        if ($value === null || $value === '' || (float) $value == 0.0) {
            return '';
        }

        return (string) round((float) $value, 2);
    }

    private function sectionWidth(array $section): int
    {
        $lead = ($section['layout'] ?? 'branch') === 'branch' ? 3 : 1;
        $width = $lead;
        foreach ($section['groups'] as $group) {
            $width += count($group['units'] ?? $section['units']);
        }

        return max(1, $width);
    }

    /**
     * @return array{0: list<list<mixed>>, 1: list<string>, 2: int}
     */
    private function sectionExport(array $section, int $startLine): array
    {
        $layout = $section['layout'] ?? 'branch';
        $groups = $section['groups'];
        $hasParent = collect($groups)->contains(fn ($group) => ! empty($group['parent']));
        $flat = count($groups) === 1 && trim((string) ($groups[0]['label'] ?? '')) === '';
        $lead = $layout === 'branch' ? ['Branch', 'Township', 'Type'] : [$section['name_label'] ?? 'Name'];
        $headerRows = $flat ? 1 : ($hasParent ? 3 : 2);
        $grid = [];
        $merges = [];

        if ($flat) {
            $head = $lead;
            foreach ($groups[0]['units'] ?? $section['units'] as $unit) {
                $head[] = $this->unitLabel($unit);
            }
            $grid[] = $head;
        } else {
            $top = $lead;
            $mid = array_fill(0, count($lead), '');
            $bot = array_fill(0, count($lead), '');
            $col = count($lead);
            if ($hasParent) {
                $parentStart = $col;
                $parentLabel = null;
                foreach ($groups as $index => $group) {
                    $span = count($group['units'] ?? $section['units']);
                    $label = (string) ($group['parent'] ?? '');
                    if ($parentLabel !== null && $label !== $parentLabel) {
                        $merges[] = $this->range($parentStart, $startLine, $col - 1, $startLine);
                        $parentStart = $col;
                    }
                    if ($index === 0 || $label !== $parentLabel) {
                        $top[] = $label;
                        for ($i = 1; $i < $span; $i++) {
                            $top[] = '';
                        }
                    } else {
                        for ($i = 0; $i < $span; $i++) {
                            $top[] = '';
                        }
                    }
                    $parentLabel = $label;
                    $col += $span;
                }
                $merges[] = $this->range($parentStart, $startLine, $col - 1, $startLine);
                $col = count($lead);
            }
            foreach ($groups as $group) {
                $units = $group['units'] ?? $section['units'];
                $target = $hasParent ? 'mid' : 'top';
                ${$target}[] = $group['label'];
                for ($i = 1; $i < count($units); $i++) {
                    ${$target}[] = '';
                }
                $merges[] = $this->range($col, $startLine + ($hasParent ? 1 : 0), $col + count($units) - 1, $startLine + ($hasParent ? 1 : 0));
                foreach ($units as $unit) {
                    $bot[] = $this->unitLabel($unit);
                }
                $col += count($units);
            }
            foreach ($lead as $i => $_) {
                $merges[] = $this->range($i, $startLine, $i, $startLine + $headerRows - 1);
            }
            $grid[] = $top;
            if ($hasParent) {
                $grid[] = $mid;
            }
            $grid[] = $bot;
        }

        foreach ($section['rows'] as $row) {
            $grid[] = $this->exportDataRow($section, $row['groups'], $layout === 'branch'
                ? [$row['branch'], $row['township'] ?? '', $row['type']]
                : [$row['branch']]);
        }
        if (! empty($section['show_grand_total'])) {
            $grid[] = $this->exportDataRow($section, $section['grand_total'], $layout === 'branch'
                ? ['Grand Total', '', '']
                : ['Grand Total']);
            if ($layout === 'branch') {
                $totalLine = $startLine + count($grid) - 1;
                $merges[] = $this->range(0, $totalLine, 2, $totalLine);
            }
        }
        if (! empty($section['footer'])) {
            $grid[] = $this->exportDataRow($section, $section['footer']['groups'], [$section['footer']['label']]);
        }

        return [$grid, $merges, count($grid)];
    }

    /** @param  list<string>  $lead */
    private function exportDataRow(array $section, array $groups, array $lead): array
    {
        $line = $lead;
        foreach ($section['groups'] as $group) {
            foreach ($group['units'] ?? $section['units'] as $unit) {
                $line[] = $this->exportNum($groups[$group['key']][$unit] ?? null);
            }
        }

        return $line;
    }

    private function unitLabel(string $unit): string
    {
        return match ($unit) {
            'qty' => 'Qty',
            'kyat' => 'K',
            'pe' => 'P',
            'ywe' => 'Y',
            'gram' => 'Gram',
            'amount' => 'Amount',
            default => $unit,
        };
    }

    private function range(int $c1, int $r1, int $c2, int $r2): string
    {
        $start = Coordinate::stringFromColumnIndex($c1 + 1).($r1 + 1);
        $end = Coordinate::stringFromColumnIndex($c2 + 1).($r2 + 1);

        return $start === $end ? $start : $start.':'.$end;
    }

    private function colLetter(int $width): string
    {
        return Coordinate::stringFromColumnIndex(max(1, $width));
    }
}
