<?php

namespace App\Modules\FaSr\Controllers;

use App\Modules\FaSr\Models\DiamondInventory;
use App\Modules\FaSr\Models\StockMovement;
use App\Modules\FaSr\Support\StaffStockBranch;
use App\Support\OrganizationContext;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Support\Collection;

class DiamondStockTransferController extends Controller
{
    public function __construct(private OrganizationContext $context) {}

    /**
     * Org-wide diamond transfer history: one paired row per transfer_group.
     * Excludes movements confirmed to belong to platinum inventory rows.
     */
    public function index(Request $request)
    {
        return response()->json(['success' => true, 'data' => $this->buildRows($request)]);
    }

    /** Excel/CSV export of the filtered Diamond transfer history rows. */
    public function export(Request $request): StreamedResponse
    {
        $format = strtolower((string) $request->query('format', 'xlsx'));
        if (! in_array($format, ['xlsx', 'csv'], true)) {
            abort(422, 'format must be xlsx or csv');
        }

        $rows = $this->buildRows($request);
        $status = trim((string) $request->query('status', ''));
        if ($status !== '') {
            $rows = array_values(array_filter(
                $rows,
                fn (array $r) => ($r['item_status'] ?? '') === $status,
            ));
        }

        $data = [[
            'Date', 'Transfer Group', 'Item Code', 'From Branch', 'To Branch',
            'Qty', 'Item Status', 'Reference', 'Notes', 'Created At',
        ]];
        foreach ($rows as $r) {
            $data[] = [
                $r['movement_date'] ?? null,
                $r['transfer_group'] ?? null,
                $r['item_code'] ?? null,
                $r['from_branch'] ?? null,
                $r['to_branch'] ?? null,
                $r['quantity'] ?? null,
                $r['item_status'] ?? null,
                $r['reference_no'] ?? null,
                $r['notes'] ?? null,
                $r['created_at'] ?? null,
            ];
        }

        return $this->streamSheet("Diamond Transfer History.{$format}", $data, $format);
    }

    /** @return list<array<string, mixed>> */
    private function buildRows(Request $request): array
    {
        $orgId = $this->context->organizationId();
        $movements = StockMovement::query()
            ->where('organization_id', $orgId)
            ->whereIn('movement_type', ['transfer_out', 'transfer_in'])
            ->whereNotNull('transfer_group')
            ->orderByDesc('movement_date')
            ->orderByDesc('created_at')
            ->get();

        // fa_sr_stock_movements is shared with platinum + gold. Diamond keeps its
        // historical behavior of showing everything except confirmed platinum/gold
        // rows — orphaned movements (deleted inventory rows) predate the other
        // modules and must not disappear from diamond history. withTrashed keeps
        // deleted gold/platinum rows attributed to their own metal so they don't
        // leak into this list when their inventory row is soft-deleted.
        $inventoryIds = $movements->pluck('inventory_id')->filter()->unique()->values();
        $otherIds = $inventoryIds->isEmpty()
            ? []
            : array_merge(
                \App\Modules\FaSr\Models\PlatinumInventory::query()
                    ->withTrashed()
                    ->where('organization_id', $orgId)
                    ->whereIn('id', $inventoryIds->all())
                    ->pluck('id')
                    ->all(),
                \App\Modules\FaSr\Models\GoldInventory::query()
                    ->withTrashed()
                    ->where('organization_id', $orgId)
                    ->whereIn('id', $inventoryIds->all())
                    ->pluck('id')
                    ->all(),
            );
        $otherSet = array_fill_keys(array_map('strval', $otherIds), true);
        $movements = $movements
            ->reject(fn (StockMovement $movement) => isset($otherSet[(string) $movement->inventory_id]))
            ->values();

        $groups = [];
        foreach ($movements as $movement) {
            $group = (string) $movement->transfer_group;
            if ($group === '') {
                continue;
            }
            $groups[$group] ??= [
                'out' => null,
                'in' => null,
            ];
            if ($movement->movement_type === 'transfer_out') {
                $groups[$group]['out'] = $movement;
            } else {
                $groups[$group]['in'] = $movement;
            }
        }

        $search = trim((string) $request->query('search', ''));
        $branch = trim((string) $request->query('branch', ''));
        $fromBranchParam = trim((string) $request->query('from_branch', ''));
        $toBranchParam = trim((string) $request->query('to_branch', ''));
        $fromDate = trim((string) $request->query('from_date', ''));
        $toDate = trim((string) $request->query('to_date', ''));

        // Staff only see transfers involving their assigned shop.
        // direction=all → from OR to; out → from only; in → to only.
        $locked = StaffStockBranch::lockedId($request);
        if ($locked) {
            $direction = strtolower(trim((string) $request->query('direction', 'all')));
            if (! in_array($direction, ['all', 'out', 'in'], true)) {
                $direction = 'all';
            }
            if ($direction === 'out') {
                $branch = '';
                $fromBranchParam = $locked;
                $toBranchParam = '';
            } elseif ($direction === 'in') {
                $branch = '';
                $fromBranchParam = '';
                $toBranchParam = $locked;
            } else {
                $branch = $locked;
                $fromBranchParam = '';
                $toBranchParam = '';
            }
        }

        // A UUID branch param targets one physical branch — duplicate names must not merge.
        $branchId = null;
        $branchNameForId = null;
        if ($branch !== '' && preg_match('/^[0-9a-fA-F-]{36}$/', $branch) === 1) {
            $branchId = strtolower($branch);
            $branchNameForId = \App\Modules\Core\Models\Branch::query()
                ->where('organization_id', $orgId)
                ->where('id', $branch)
                ->value('name');
        }
        $fromSpec = $this->resolveBranchParam($orgId, $fromBranchParam);
        $toSpec = $this->resolveBranchParam($orgId, $toBranchParam);

        $rows = [];
        foreach ($groups as $groupId => $pair) {
            $out = $pair['out'];
            $in = $pair['in'];
            if ($out === null && $in === null) {
                continue;
            }

            $fromBranch = $out?->branch
                ?? (is_array($in?->meta) ? ($in->meta['source_branch'] ?? null) : null);
            $toBranch = $in?->branch
                ?? (is_array($out?->meta) ? ($out->meta['destination_branch'] ?? null) : null);
            $primary = $out ?? $in;
            $date = optional($primary->movement_date)?->format('Y-m-d')
                ?? optional($in?->movement_date)?->format('Y-m-d')
                ?? optional($out?->movement_date)?->format('Y-m-d');

            $row = [
                'transfer_group' => $groupId,
                'movement_date' => $date,
                'item_code' => $primary->item_code,
                'quantity' => (float) ($primary->quantity ?? 1),
                'from_branch' => $fromBranch !== null && $fromBranch !== '' ? (string) $fromBranch : null,
                'to_branch' => $toBranch !== null && $toBranch !== '' ? (string) $toBranch : null,
                'from_branch_id' => $out?->branch_id,
                'to_branch_id' => $in?->branch_id,
                'reference_no' => $primary->reference_no ?? $in?->reference_no ?? $out?->reference_no,
                'notes' => $primary->notes ?? $in?->notes ?? $out?->notes,
                'created_at' => optional($primary->created_at)?->toIso8601String(),
            ];

            if ($fromDate !== '' && ($row['movement_date'] === null || $row['movement_date'] < $fromDate)) {
                continue;
            }
            if ($toDate !== '' && ($row['movement_date'] === null || $row['movement_date'] > $toDate)) {
                continue;
            }
            if ($branch !== '') {
                if ($branchId !== null) {
                    $matchesBranch = in_array(strtolower((string) $row['from_branch_id']), [$branchId], true)
                        || in_array(strtolower((string) $row['to_branch_id']), [$branchId], true);
                    // Unlinked legacy rows join when their stored name matches this branch's name.
                    if (! $matchesBranch && $branchNameForId !== null) {
                        $matchesBranch = ($row['from_branch_id'] === null && strcasecmp((string) $row['from_branch'], (string) $branchNameForId) === 0)
                            || ($row['to_branch_id'] === null && strcasecmp((string) $row['to_branch'], (string) $branchNameForId) === 0);
                    }
                } else {
                    $matchesBranch = strcasecmp((string) $row['from_branch'], $branch) === 0
                        || strcasecmp((string) $row['to_branch'], $branch) === 0;
                }
                if (! $matchesBranch) {
                    continue;
                }
            }
            if ($fromSpec !== null && ! $this->branchMatches($fromSpec, $row['from_branch_id'], $row['from_branch'])) {
                continue;
            }
            if ($toSpec !== null && ! $this->branchMatches($toSpec, $row['to_branch_id'], $row['to_branch'])) {
                continue;
            }
            if ($search !== '') {
                $haystack = mb_strtolower(implode(' ', array_filter([
                    $row['item_code'],
                    $row['from_branch'],
                    $row['to_branch'],
                    $row['reference_no'],
                    $row['notes'],
                ])));
                if (! str_contains($haystack, mb_strtolower($search))) {
                    continue;
                }
            }

            $rows[] = $row;
        }

        $statusByCode = $this->itemStatusesForCodes(
            $orgId,
            array_values(array_unique(array_filter(array_map(
                fn (array $row) => trim((string) ($row['item_code'] ?? '')),
                $rows,
            )))),
        );

        foreach ($rows as &$row) {
            $code = trim((string) ($row['item_code'] ?? ''));
            $row['item_status'] = $statusByCode[$code] ?? 'deleted';
        }
        unset($row);

        usort($rows, function (array $a, array $b) {
            $dateCmp = strcmp((string) ($b['movement_date'] ?? ''), (string) ($a['movement_date'] ?? ''));
            if ($dateCmp !== 0) {
                return $dateCmp;
            }

            return strcmp((string) ($b['created_at'] ?? ''), (string) ($a['created_at'] ?? ''));
        });

        return array_values($rows);
    }


    /**
     * @param  list<string>  $itemCodes
     * @return array<string, 'in_stock'|'sold_out'|'deleted'>
     */
    private function itemStatusesForCodes(string $orgId, array $itemCodes): array
    {
        if ($itemCodes === []) {
            return [];
        }

        /** @var Collection<string, Collection<int, DiamondInventory>> $grouped */
        $grouped = DiamondInventory::query()
            ->where('organization_id', $orgId)
            ->whereIn('item_code', $itemCodes)
            ->get()
            ->groupBy(fn (DiamondInventory $row) => trim((string) ($row->item_code ?? '')));

        $statuses = [];
        foreach ($itemCodes as $code) {
            $statuses[$code] = $this->statusForInventoryRows($grouped->get($code, collect()));
        }

        return $statuses;
    }

    /**
     * @param  Collection<int, DiamondInventory>  $rows
     * @return 'in_stock'|'sold_out'|'deleted'
     */
    private function statusForInventoryRows(Collection $rows): string
    {
        if ($rows->isEmpty()) {
            return 'deleted';
        }

        foreach ($rows as $row) {
            if ($row->closing_qty === null || (float) $row->closing_qty > 0) {
                return 'in_stock';
            }
        }

        foreach ($rows as $row) {
            if ((float) ($row->out_qty ?? 0) > 0) {
                return 'sold_out';
            }
        }

        // Only transferred-out leftovers remain — treat as deleted for history coloring.
        return 'deleted';
    }

    /**
     * A UUID param targets one physical branch; anything else is matched as a name.
     *
     * @return array{id: ?string, name: ?string, raw: string}|null
     */
    private function resolveBranchParam(string $orgId, string $param): ?array
    {
        if ($param === '') {
            return null;
        }
        $spec = ['id' => null, 'name' => null, 'raw' => $param];
        if (preg_match('/^[0-9a-fA-F-]{36}$/', $param) === 1) {
            $spec['id'] = strtolower($param);
            $spec['name'] = \App\Modules\Core\Models\Branch::query()
                ->where('organization_id', $orgId)
                ->where('id', $param)
                ->value('name');
        }
        return $spec;
    }

    /**
     * Match one side of a transfer row against a resolved spec. Legacy rows
     * without branch_id join on the spec's resolved name only.
     *
     * @param  array{id: ?string, name: ?string, raw: string}  $spec
     */
    private function branchMatches(array $spec, ?string $rowId, ?string $rowName): bool
    {
        if ($spec['id'] !== null) {
            if (strtolower((string) $rowId) === $spec['id']) {
                return true;
            }
            return $rowId === null && $rowName !== null && $spec['name'] !== null
                && strcasecmp((string) $rowName, (string) $spec['name']) === 0;
        }
        return $rowName !== null && strcasecmp((string) $rowName, $spec['raw']) === 0;
    }

    private function streamSheet(string $filename, array $rows, string $format = 'xlsx'): StreamedResponse
    {
        $book = new Spreadsheet;
        $sheet = $book->getActiveSheet();
        foreach ($rows as $r => $columns) {
            foreach ($columns as $c => $value) {
                $text = (string) ($value ?? '');
                if ($format === 'csv' && preg_match('/^[=+@-	]/', $text)) {
                    $text = "'".$text;
                }
                $sheet->setCellValueExplicit([$c + 1, $r + 1], $text, DataType::TYPE_STRING);
            }
        }
        $writer = $format === 'csv' ? new CsvWriter($book) : new XlsxWriter($book);

        return response()->streamDownload(function () use ($writer, $book) {
            $writer->save('php://output');
            $book->disconnectWorksheets();
        }, $filename, ['Content-Type' => $format === 'csv' ? 'text/csv' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']);
    }
}
