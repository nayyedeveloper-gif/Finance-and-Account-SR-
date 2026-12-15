"use client";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Users, Shield } from "lucide-react";
import { AccessUsersTab, AccessRolesTab } from "@/modules/auth/components";
import { PageHeader } from "@/components/layout/page-header";
import { useAuthStore } from "@/lib/auth-store";
import { useI18n } from "@/lib/i18n/i18n-store";

export default function AdminPage() {
  const { user } = useAuthStore();
  const { t } = useI18n();

  if (!user?.is_super_admin) {
    return (
      <div className="flex items-center justify-center py-20 text-muted-foreground">
        {t("common.noPermission")}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="User & Access Management"
        subtitle="Manage user accounts, roles, and branch-scoped permissions"
      />

      <Tabs defaultValue="users">
        <TabsList>
          <TabsTrigger value="users">
            <Users className="mr-2 h-4 w-4" />
            Users
          </TabsTrigger>
          <TabsTrigger value="roles">
            <Shield className="mr-2 h-4 w-4" />
            Roles &amp; Permissions
          </TabsTrigger>
        </TabsList>

        <TabsContent value="users">
          <AccessUsersTab />
        </TabsContent>
        <TabsContent value="roles">
          <AccessRolesTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
