<?php

namespace App\Modules\FaSr\Controllers;

use App\Modules\FaSr\Models\LedgerEntry;
use App\Modules\FaSr\Support\StaffStockBranch;
use App\Support\OrganizationContext;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * CRUD over ledger rows flagged source_type='opening_balance'. Books compute
 * their running "Opening Balance" live, so a go-live row entered here becomes
 * the opening balance of every later date window automatically.
 */
class OpeningBalanceController extends Controller
{
    private const SOURCE = 'opening_balance';

    public function __construct(private OrganizationContext $context) {}

    public function index(Request $request)
    {
        $rows = $this->filtered($request)
            ->orderBy('entry_date')->orderBy('created_at')->orderBy('id')
            ->get()
            ->map(fn (LedgerEntry $row) => [
                ...$row->toArray(),
                'branch_name' => $row->branch?->mtl_shop_no ?: $row->branch?->name,
            ])
            ->values();

        $receipt = $rows->sum(fn ($r) => (float) $r['receipt_amount']);
        $payment = $rows->sum(fn ($r) => (float) $r['payment_amount']);

        return response()->json([
            'success' => true,
            'data' => [
                'count' => $rows->count(),
                'summary' => [
                    'total_receipt' => $receipt,
                    'total_payment' => $payment,
                    'net' => $receipt - $payment,
                ],
                'rows' => $rows,
            ],
        ]);
    }

    public function store(Request $request)
    {
        $validated = $this->validated($request);
        $row = LedgerEntry::create([
            ...$validated,
            'organization_id' => $this->context->organizationId(),
            'source_type' => self::SOURCE,
            'descriptions' => $validated['descriptions'] ?? 'Opening Balance',
            'created_by' => $request->user()?->id,
        ]);

        return response()->json([
            'success' => true,
            'data' => $row,
            'message' => 'Opening balance saved',
        ], 201);
    }

    public function update(Request $request, string $id)
    {
        $row = $this->findOwned($id);
        $row->update($this->validated($request));

        return response()->json([
            'success' => true,
            'data' => $row->fresh(),
            'message' => 'Opening balance updated',
        ]);
    }

    public function destroy(string $id)
    {
        $this->findOwned($id)->delete();

        return response()->json([
            'success' => true,
            'message' => 'Opening balance deleted',
        ]);
    }

    private function findOwned(string $id): LedgerEntry
    {
        return LedgerEntry::query()
            ->where('organization_id', $this->context->organizationId())
            ->where('source_type', self::SOURCE)
            ->findOrFail($id);
    }

    private function validated(Request $request): array
    {
        $orgId = $this->context->organizationId();
        $validated = $request->validate([
            'book_type' => ['required', 'string', Rule::in(array_keys(LedgerEntry::BOOK_LABELS))],
            'entry_date' => ['required', 'date'],
            'branch_id' => [
                'nullable', 'uuid',
                Rule::exists('branches', 'id')->where('organization_id', $orgId),
            ],
            'voucher_no' => ['nullable', 'string', 'max:60'],
            'product_code_ref' => ['nullable', 'string', 'max:160'],
            'customer_name' => ['nullable', 'string', 'max:160'],
            'descriptions' => ['nullable', 'string', 'max:2000'],
            'coa_id' => ['nullable', 'string', 'max:120'],
            'coa_name' => ['nullable', 'string', 'max:255'],
            'method' => ['nullable', 'string', Rule::in(['Cash', 'Bank'])],
            'bank_code' => ['nullable', 'string', 'max:60'],
            'bank_name' => ['nullable', 'string', 'max:160'],
            'holder_name' => ['nullable', 'string', 'max:160'],
            'bank_account' => ['nullable', 'string', 'max:120'],
            'receipt_amount' => ['nullable', 'numeric', 'min:0'],
            'payment_amount' => ['nullable', 'numeric', 'min:0'],
            'transaction_type' => ['nullable', 'string', 'max:60'],
            'for_cash_flow' => ['nullable', 'boolean'],
            'remark' => ['nullable', 'string', 'max:2000'],
        ]);

        if (empty($validated['receipt_amount']) && empty($validated['payment_amount'])) {
            throw ValidationException::withMessages([
                'receipt_amount' => ['Enter a receipt or payment amount.'],
            ]);
        }

        return $validated;
    }

    private function filtered(Request $request): Builder
    {
        $query = LedgerEntry::query()
            ->where('organization_id', $this->context->organizationId())
            ->where('source_type', self::SOURCE)
            ->with('branch:id,name,code,mtl_shop_no');

        if (! StaffStockBranch::applyLockedBranch($request, $query) && $request->filled('branch_id')) {
            $query->where('branch_id', $request->query('branch_id'));
        }
        if ($request->filled('book_type')) {
            $query->where('book_type', $request->query('book_type'));
        }
        if ($request->filled('coa_id')) {
            $query->where('coa_id', $request->query('coa_id'));
        }
        if ($request->filled('search')) {
            $search = trim((string) $request->query('search'));
            $query->where(function (Builder $q) use ($search) {
                $q->where('voucher_no', 'like', "%{$search}%")
                    ->orWhere('descriptions', 'like', "%{$search}%")
                    ->orWhere('coa_name', 'like', "%{$search}%")
                    ->orWhere('coa_id', 'like', "%{$search}%")
                    ->orWhere('bank_name', 'like', "%{$search}%")
                    ->orWhere('remark', 'like', "%{$search}%");
            });
        }
        if ($request->filled('date_from')) {
            $query->whereDate('entry_date', '>=', $request->query('date_from'));
        }
        if ($request->filled('date_to')) {
            $query->whereDate('entry_date', '<=', $request->query('date_to'));
        }

        return $query;
    }
}
