"use client";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Users, Shield, Boxes, History } from "lucide-react";
import { UserManagement, RoleManagement, ModuleManagement, UpdateHistory } from "@/modules/auth/components";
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
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">User Management</h1>
        <p className="text-muted-foreground">Manage users, roles, permissions, and modules</p>
      </div>

      <Tabs defaultValue="users">
        <TabsList>
          <TabsTrigger value="users">
            <Users className="mr-2 h-4 w-4" />
            Users
          </TabsTrigger>
          <TabsTrigger value="roles">
            <Shield className="mr-2 h-4 w-4" />
            Roles
          </TabsTrigger>
          <TabsTrigger value="modules">
            <Boxes className="mr-2 h-4 w-4" />
            Modules
          </TabsTrigger>
          <TabsTrigger value="update-history">
            <History className="mr-2 h-4 w-4" />
            Update History
          </TabsTrigger>
        </TabsList>

        <TabsContent value="users">
          <UserManagement />
        </TabsContent>
        <TabsContent value="roles">
          <RoleManagement />
        </TabsContent>
        <TabsContent value="modules">
          <ModuleManagement />
        </TabsContent>
        <TabsContent value="update-history">
          <UpdateHistory />
        </TabsContent>
      </Tabs>
    </div>
  );
}
