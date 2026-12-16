import { LogOut } from "lucide-react";
import type { ReactNode } from "react";
import { signOutAction } from "@/actions/auth";
import { Button } from "@/components/ui/button";

export function LogoutButton(): ReactNode {
  return (
    <form action={signOutAction}>
      <Button type="submit" variant="ghost" className="w-full justify-start text-muted-foreground">
        <LogOut aria-hidden />
        Logout
      </Button>
    </form>
  );
}
