<?php

namespace App\Support;

use Illuminate\Http\Request;

class OrganizationContext
{
    private ?string $organizationId = null;
    private ?string $branchId = null;

    public function setFromRequest(Request $request): void
    {
        $user = $request->user();
        if ($user) {
            $this->organizationId = $user->organization_id;
        }
        $this->branchId = $request->header('X-Branch-Id') ?? ($user?->branch_id);
    }

    public function organizationId(): ?string
    {
        return $this->organizationId;
    }

    public function branchId(): ?string
    {
        return $this->branchId;
    }

    public function setOrganizationId(?string $id): void
    {
        $this->organizationId = $id;
    }

    public function setBranchId(?string $id): void
    {
        $this->branchId = $id;
    }
}
