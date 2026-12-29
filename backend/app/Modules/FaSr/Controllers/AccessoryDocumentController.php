<?php

namespace App\Modules\FaSr\Controllers;

use App\Modules\FaSr\Models\AccessoryDocument;
use App\Modules\FaSr\Support\AccessoryStockService;
use App\Modules\FaSr\Support\StaffStockBranch;
use App\Support\OrganizationContext;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Csv as CsvWriter;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx as XlsxWriter;
use Symfony\Component\HttpFoundation\StreamedResponse;

class AccessoryDocumentController extends Controller
{
    public function __construct(
        private OrganizationContext $context,
        private AccessoryStockService $stock,
    ) {}

    public function index(Request $request)
    {
        $this->assertDateRange($request);
        $rows = $this->filtered($request)->with('lines')->orderByDesc('doc_date')->orderByDesc('created_at')->get();

        return response()->json(['success' => true, 'data' => $rows]);
    }

    public function show(string $id)
    {
        $row = $this->orgQuery()->with('lines')->findOrFail($id);

        return response()->json(['success' => true, 'data' => $row]);
    }

    public function nextNo(Request $request)
    {
        $validated = $request->validate([
            'doc_type' => ['required', Rule::in(['grn', 'damage', 'issue', 'transfer'])],
            'doc_date' => ['required', 'date'],
        ]);

        return response()->json([
            'success' => true,
            'data' => [
                'doc_no' => $this->stock->nextDocNo(
                    $this->context->organizationId(),
                    $validated['doc_type'],
                    $validated['doc_date'],
                ),
            ],
        ]);
    }

    public function store(Request $request)
    {
        $orgId = $this->context->organizationId();
        $validated = $this->validatePayload($request, $orgId);
        $this->assertBranchScope($request, $validated);
        $lines = $this->stock->normalizeLines($orgId, $request->input('lines', []));

        $doc = DB::transaction(function () use ($orgId, $validated, $lines, $request) {
            $doc = AccessoryDocument::create([
                ...$validated,
                'organization_id' => $orgId,
                'created_by' => $request->user()?->id,
            ]);
            $this->stock->replaceLines($doc, $lines);
            $this->stock->replaceDocumentMovements($doc->fresh('lines'));

            return $doc->fresh('lines');
        });

        return response()->json(['success' => true, 'data' => $doc, 'message' => 'Document saved'], 201);
    }

    public function update(Request $request, string $id)
    {
        $orgId = $this->context->organizationId();
        $doc = $this->orgQuery()->findOrFail($id);
        $this->assertExistingScope($request, $doc);
        $validated = $this->validatePayload($request, $orgId, $doc->id);
        $this->assertBranchScope($request, $validated);
        $lines = $this->stock->normalizeLines($orgId, $request->input('lines', []));

        DB::transaction(function () use ($doc, $validated, $lines) {
            $this->stock->clearDocumentMovements($doc);
            $doc->update($validated);
            $this->stock->replaceLines($doc, $lines);
            $this->stock->replaceDocumentMovements($doc->fresh('lines'));
        });

        return response()->json([
            'success' => true,
            'data' => $doc->fresh('lines'),
            'message' => 'Document updated',
        ]);
    }

    public function destroy(Request $request, string $id)
    {
        $doc = $this->orgQuery()->findOrFail($id);
        $this->assertExistingScope($request, $doc);
        DB::transaction(function () use ($doc) {
            $this->stock->clearDocumentMovements($doc);
            $doc->lines()->delete();
            $doc->delete();
        });

        return response()->json(['success' => true, 'message' => 'Document deleted']);
    }

    public function export(Request $request): StreamedResponse
    {
        $format = strtolower((string) $request->query('format', 'xlsx'));
        abort_unless(in_array($format, ['xlsx', 'csv'], true), 422, 'format must be xlsx or csv');
        $type = (string) $request->query('doc_type', 'grn');
        $data = [[
            'Date', 'Doc No', 'Warehouse', 'From Warehouse', 'To Warehouse',
            'Item Code', 'Item Category', 'Unit', 'Quantity', 'Unit Price', 'Amount', 'Remarks',
        ]];
        foreach ($this->filtered($request)->with('lines')->orderBy('doc_date')->get() as $doc) {
            foreach ($doc->lines as $line) {
                $data[] = [
                    optional($doc->doc_date)?->format('Y-m-d'),
                    $doc->doc_no,
                    $doc->branch_name,
                    $doc->from_branch_name,
                    $doc->to_branch_name,
                    $line->item_code,
                    $line->item_name,
                    $line->unit,
                    $line->quantity,
                    $line->unit_price,
                    $line->amount,
                    $line->remarks ?: $doc->remarks,
                ];
            }
        }

        return $this->streamSheet("Accessories {$type}.{$format}", $data, $format);
    }

    private function validatePayload(Request $request, string $orgId, ?string $ignoreId = null): array
    {
        $validated = $request->validate([
            'doc_type' => ['required', Rule::in(['grn', 'damage', 'issue'])],
            'doc_no' => [
                'required', 'string', 'max:60',
                Rule::unique('fa_sr_accessory_documents', 'doc_no')
                    ->where(fn ($q) => $q->where('organization_id', $orgId)->whereNull('deleted_at'))
                    ->ignore($ignoreId),
            ],
            'doc_date' => ['required', 'date'],
            'branch_id' => ['required', 'uuid'],
            'from_branch_id' => ['nullable', 'uuid'],
            'to_branch_id' => ['nullable', 'uuid'],
            'descriptions' => ['nullable', 'string', 'max:2000'],
            'remarks' => ['nullable', 'string', 'max:2000'],
            'received_by' => ['nullable', 'string', 'max:160'],
            'approved_by' => ['nullable', 'string', 'max:160'],
            'lines' => ['required', 'array', 'min:1'],
        ]);

        $branch = $this->stock->branch($orgId, $validated['branch_id']);
        $from = ! empty($validated['from_branch_id']) ? $this->stock->branch($orgId, $validated['from_branch_id']) : null;
        $toId = $validated['to_branch_id'] ?? $validated['branch_id'];
        $to = $this->stock->branch($orgId, $toId);

        return [
            'doc_type' => $validated['doc_type'],
            'doc_no' => $validated['doc_no'],
            'doc_date' => $validated['doc_date'],
            'branch_id' => $validated['doc_type'] === 'grn' ? $to->id : $branch->id,
            'branch_name' => $validated['doc_type'] === 'grn' ? $to->name : $branch->name,
            'from_branch_id' => $from?->id,
            'from_branch_name' => $from?->name,
            'to_branch_id' => $validated['doc_type'] === 'grn' ? $to->id : null,
            'to_branch_name' => $validated['doc_type'] === 'grn' ? $to->name : null,
            'descriptions' => $validated['descriptions'] ?? null,
            'remarks' => $validated['remarks'] ?? null,
            'received_by' => $validated['received_by'] ?? null,
            'approved_by' => $validated['approved_by'] ?? null,
        ];
    }

    private function filtered(Request $request)
    {
        $query = $this->orgQuery();
        if ($request->filled('doc_type')) {
            $query->where('doc_type', $request->query('doc_type'));
        }
        $locked = StaffStockBranch::lockedId($request);
        if ($locked) {
            $query->where(function ($q) use ($locked) {
                $q->where('branch_id', $locked)
                    ->orWhere('from_branch_id', $locked)
                    ->orWhere('to_branch_id', $locked);
            });
        } elseif ($request->filled('branch_id')) {
            $branchId = $request->query('branch_id');
            $query->where(function ($q) use ($branchId) {
                $q->where('branch_id', $branchId)
                    ->orWhere('from_branch_id', $branchId)
                    ->orWhere('to_branch_id', $branchId);
            });
        }
        if ($request->filled('search')) {
            $search = trim((string) $request->query('search'));
            $query->where(function ($q) use ($search) {
                $q->where('doc_no', 'like', "%{$search}%")
                    ->orWhere('branch_name', 'like', "%{$search}%")
                    ->orWhere('descriptions', 'like', "%{$search}%")
                    ->orWhereHas('lines', fn ($lines) => $lines->where('item_code', 'like', "%{$search}%")
                        ->orWhere('item_name', 'like', "%{$search}%"));
            });
        }
        if ($request->filled('date_from')) {
            $query->whereDate('doc_date', '>=', $request->query('date_from'));
        }
        if ($request->filled('date_to')) {
            $query->whereDate('doc_date', '<=', $request->query('date_to'));
        }

        return $query;
    }

    private function orgQuery()
    {
        return AccessoryDocument::query()->where('organization_id', $this->context->organizationId());
    }

    private function assertBranchScope(Request $request, array $validated): void
    {
        $locked = StaffStockBranch::lockedId($request);
        if (! $locked) {
            return;
        }
        $ids = array_filter([
            $validated['branch_id'] ?? null,
            $validated['from_branch_id'] ?? null,
            $validated['to_branch_id'] ?? null,
        ]);
        if (! in_array($locked, $ids, true)) {
            abort(403, 'You can only save accessory documents for your assigned branch.');
        }
    }

    private function assertExistingScope(Request $request, AccessoryDocument $doc): void
    {
        $locked = StaffStockBranch::lockedId($request);
        if (! $locked) {
            return;
        }
        $ids = array_filter([$doc->branch_id, $doc->from_branch_id, $doc->to_branch_id]);
        if (! in_array($locked, $ids, true)) {
            abort(403, 'You can only edit accessory documents for your assigned branch.');
        }
    }

    private function assertDateRange(Request $request): void
    {
        $from = $request->query('date_from');
        $to = $request->query('date_to');
        if ($from && $to && $to < $from) {
            abort(422, 'To date cannot be earlier than From date.');
        }
    }

    /** @param  list<list<mixed>>  $rows */
    private function streamSheet(string $filename, array $rows, string $format = 'xlsx'): StreamedResponse
    {
        $spreadsheet = new Spreadsheet;
        $sheet = $spreadsheet->getActiveSheet();
        foreach ($rows as $r => $cols) {
            foreach ($cols as $c => $value) {
                $sheet->setCellValue([$c + 1, $r + 1], $value);
            }
        }
        $writer = $format === 'csv' ? new CsvWriter($spreadsheet) : new XlsxWriter($spreadsheet);

        return response()->streamDownload(function () use ($writer) {
            $writer->save('php://output');
        }, $filename, [
            'Content-Type' => $format === 'csv'
                ? 'text/csv'
                : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        ]);
    }
}
