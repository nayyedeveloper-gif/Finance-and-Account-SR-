// Adds bulk delete-check + bulkDestroy, deleted_by stamping, ids export filter,
// and movement-type breakdown to the 3 inventory controllers.
const fs = require("fs");
const path = require("path");

const DIR = path.join(__dirname, "..", "app", "Modules", "FaSr", "Controllers");

const METALS = [
  { file: "DiamondInventoryController.php", model: "DiamondInventory", label: "Diamond", key: "diamond" },
  { file: "PlatinumInventoryController.php", model: "PlatinumInventory", label: "Platinum", key: "platinum" },
  { file: "GoldInventoryController.php", model: "GoldInventory", label: "Gold", key: "gold" },
];

function mustReplace(src, from, to, tag) {
  const idx = src.indexOf(from);
  if (idx === -1) throw new Error(`ANCHOR MISSING [${tag}]: ${JSON.stringify(from.slice(0, 90))}`);
  return src.replace(from, to);
}

for (const m of METALS) {
  const p = path.join(DIR, m.file);
  let src = fs.readFileSync(p, "utf8");

  // 1) AuditService import (alphabetically before Auth import)
  if (!src.includes("AuditService")) {
    src = mustReplace(src,
      "use App\\Modules\\Auth\\Services\\PermissionService;",
      "use App\\Modules\\Audit\\Services\\AuditService;\nuse App\\Modules\\Auth\\Services\\PermissionService;",
      "import");
  }

  // 2) Constructor injection
  src = mustReplace(src,
    "private OrganizationContext $context, private PermissionService $permissions",
    "private OrganizationContext $context, private PermissionService $permissions, private AuditService $audit",
    "ctor");

  // 3) movement_types breakdown in deleteDependencies
  src = mustReplace(src,
    `            ->where('movement_type', '!=', 'purchase')
            ->count();

        $adjustments`,
    `            ->where('movement_type', '!=', 'purchase')
            ->count();

        $movementTypes = StockMovement::query()
            ->where('organization_id', $orgId)
            ->where('inventory_id', $row->id)
            ->where('movement_type', '!=', 'purchase')
            ->selectRaw('movement_type, count(*) as c')
            ->groupBy('movement_type')
            ->pluck('c', 'movement_type')
            ->all();

        $adjustments`,
    "movementTypes");

  src = mustReplace(src,
    `            'is_last_row_for_code' => $isLast,
            'deletable'`,
    `            'is_last_row_for_code' => $isLast,
            'movement_types' => $movementTypes,
            'out_type' => $row->out_type,
            'deletable'`,
    "depsReturn");

  // 4) deleted_by stamps
  src = mustReplace(src,
    `        $row->delete();

        return response()->json([
            'success' => true,
            'message' => '${m.label} inventory row deleted',`,
    `        $row->deleted_by = $request->user()?->id;
        $row->delete();

        return response()->json([
            'success' => true,
            'message' => '${m.label} inventory row deleted',`,
    "destroy");

  src = mustReplace(src,
    `        $row = $this->orgQuery()->withTrashed()->findOrFail($id);
        $row->restore();`,
    `        $row = $this->orgQuery()->withTrashed()->findOrFail($id);
        $row->deleted_by = null;
        $row->restore();`,
    "restore");

  // 5) bulkDeleteCheck + bulkDestroy before canManageDeleted
  const bulk = `    /** Dependency report for the bulk-delete modal — same rules as single delete. */
    public function bulkDeleteCheck(Request $request)
    {
        $validated = $request->validate([
            'ids' => ['required', 'array', 'min:1', 'max:500'],
            'ids.*' => ['required', 'string', 'max:64'],
        ]);

        $items = $this->orgQuery()
            ->whereIn('id', $validated['ids'])
            ->get()
            ->map(fn (${m.model} $row) => [
                'id' => $row->id,
                'item_code' => $row->item_code,
            ] + $this->deleteDependencies($row))
            ->values();

        return response()->json([
            'success' => true,
            'data' => ['items' => $items],
        ]);
    }

    /**
     * Soft-delete multiple rows in one transaction. Never all-or-nothing:
     * protected rows are skipped (returned to the UI) unless Super Admin
     * passes force=1. Item Master, movements, adjustments and GIA records
     * are always preserved.
     */
    public function bulkDestroy(Request $request)
    {
        $validated = $request->validate([
            'ids' => ['required', 'array', 'min:1', 'max:500'],
            'ids.*' => ['required', 'string', 'max:64'],
            'force' => ['nullable', 'boolean'],
        ]);

        $user = $request->user();
        $force = $request->boolean('force') && (bool) $user?->is_super_admin;
        $deleted = [];
        $skipped = [];

        DB::transaction(function () use ($validated, $force, $user, &$deleted, &$skipped) {
            $rows = $this->orgQuery()
                ->whereIn('id', $validated['ids'])
                ->get()
                ->keyBy('id');

            foreach ($validated['ids'] as $id) {
                $row = $rows->get((string) $id);
                if (! $row) {
                    continue; // missing / other org / already deleted
                }

                // Re-verify per row inside the transaction — the modal's
                // pre-check may be stale by the time the user confirms.
                $deps = $this->deleteDependencies($row);
                if (! $deps['deletable'] && ! $force) {
                    $skipped[] = ['id' => $row->id, 'item_code' => $row->item_code] + $deps;
                    continue;
                }

                $row->deleted_by = $user?->id;
                $row->delete();
                $deleted[] = ['id' => $row->id, 'item_code' => $row->item_code];
            }

            if ($deleted !== []) {
                $this->audit->log(
                    'fa_sr.${m.key}_inventory.bulk_delete',
                    'fa_sr',
                    null,
                    null,
                    [
                        'ids' => array_column($deleted, 'id'),
                        'item_codes' => array_values(array_filter(array_column($deleted, 'item_code'))),
                    ],
                    'warning',
                    null,
                    [
                        'message' => sprintf('Bulk deleted %d ${m.label} inventory row(s) by %s', count($deleted), $user?->name ?? 'unknown user'),
                        'deleted_count' => count($deleted),
                        'skipped_count' => count($skipped),
                        'force' => $force,
                    ],
                );
            }
        });

        return response()->json([
            'success' => true,
            'message' => sprintf('Deleted %d row(s). %d protected row(s) were skipped.', count($deleted), count($skipped)),
            'data' => ['deleted' => $deleted, 'skipped' => $skipped, 'force' => $force],
        ]);
    }

    /** Super Admin or a user holding this module's delete permission. */`;

  src = mustReplace(src,
    `    /** Super Admin or a user holding this module's delete permission. */`,
    bulk,
    "bulkMethods");

  // 6) ids filter for export-selected / scoped queries
  src = mustReplace(src,
    `    private function filteredQuery(Request $request)
    {
        $query = $this->orgQuery();
`,
    `    private function filteredQuery(Request $request)
    {
        $query = $this->orgQuery();

        // Comma-separated row ids (bulk "Export Selected").
        if ($request->filled('ids')) {
            $ids = array_values(array_filter(array_map(
                fn ($id) => trim((string) $id),
                explode(',', (string) $request->query('ids')),
            )));
            if ($ids !== []) {
                $query->whereIn('id', $ids);
            }
        }
`,
    "idsFilter");

  fs.writeFileSync(p, src);
  console.log(`${m.file}: patched`);
}
console.log("done");
