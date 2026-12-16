import type { ReactNode } from "react";
import { ComingSoon } from "@/components/common/ComingSoon";

export default function ProfilePage(): ReactNode {
  return (
    <ComingSoon
      title="Edit profile"
      description="Your contact info, About me and password."
      phase="phase 2"
    />
  );
}
